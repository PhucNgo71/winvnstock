const BASE = "https://cafef.vn/du-lieu/Ajax/PageNew/DataHistory/";
const INDEX = "VNINDEX";
const PAGE_SIZE = 30; // The upstream service caps each page at 30 records.
const PAGES = 3;
const positive = n => Number.isFinite(n) && n > 0;

export function validSymbol(symbol) {
  return typeof symbol === "string" && /^[A-Z][A-Z0-9]{2,9}$/.test(symbol);
}

function dateKey(value) {
  if (typeof value !== "string" || !/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return null;
  const date = value.split("/").reverse().join("-");
  const ts = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(ts) && new Date(ts).toISOString().slice(0, 10) === date ? date : null;
}

function netBillions(row) {
  // Prices are in thousands of VND, matched value in billions and foreign trades in VND.
  const amount = Number.isFinite(row.GtMua) && Number.isFinite(row.GtBan)
    ? row.GtMua - row.GtBan : row.GTDGRong;
  return Number.isFinite(amount) ? amount / 1e9 : null;
}

function dailyFlows(symbol, rows, dateField) {
  const flows = new Map();
  for (const row of rows) {
    if (row?.Symbol !== symbol) continue;
    const date = dateKey(row[dateField]);
    if (date && !flows.has(date)) flows.set(date, netBillions(row));
  }
  return flows;
}

export function normalize(symbol, priceRows, foreignRows = [], dealerRows = []) {
  if (!validSymbol(symbol)) throw new Error("Mã chứng khoán không hợp lệ.");
  const flows = dailyFlows(symbol, foreignRows, "Ngay");
  const dealers = dailyFlows(symbol, dealerRows, "Date");
  const convert = value => symbol === INDEX ? value : Math.round(value * 1000);
  const byDate = new Map();
  for (const row of priceRows) {
    if (row?.Symbol !== symbol) continue;
    const date = dateKey(row.Ngay);
    const volume = row.KhoiLuongKhopLenh;
    if (!date || byDate.has(date) || !Number.isSafeInteger(volume) || volume <= 0) continue;
    if (!positive(row.GiaDongCua) || !positive(row.GiaDieuChinh)) continue;
    const close = convert(row.GiaDongCua);
    const adjusted = convert(row.GiaDieuChinh);
    if (!positive(close) || !positive(adjusted)) continue;
    byDate.set(date, {
      date, close, adjusted, volume,
      turnover: positive(row.GiaTriKhopLenh) ? row.GiaTriKhopLenh : null,
      foreign: flows.get(date) ?? null,
      dealer: dealers.get(date) ?? null,
      ref: positive(row.GiaThamChieu) ? convert(row.GiaThamChieu) : null,
    });
  }
  return [...byDate.values()].sort((a,b) => a.date.localeCompare(b.date)).slice(-PAGE_SIZE * PAGES);
}

function dateRange() {
  const day = new Date(Date.now() + 7 * 3600_000);
  if (day.getUTCDay() === 0 || day.getUTCDay() === 6) {
    day.setUTCDate(day.getUTCDate() - (day.getUTCDay() === 6 ? 1 : 2));
  }
  const [year, month, date] = day.toISOString().slice(0, 10).split("-");
  return { StartDate: "01/01/" + (Number(month) < 6 ? Number(year) - 1 : year), EndDate: month + "/" + date + "/" + year };
}

async function page(symbol, type, number) {
  const url = new URL(type + ".ashx", BASE);
  const dealer = type === "GDTuDoanh";
  for (let attempt = 0; attempt < 2; attempt++) {
    const dated = symbol !== INDEX ? !attempt : attempt;
    const range = dated || dealer ? dateRange() : { StartDate: "", EndDate: "" };
    url.search = new URLSearchParams({
      Symbol: symbol, ...range, PageIndex: String(number), PageSize: String(PAGE_SIZE),
    });
    try {
      const timeout = dealer ? 5500 : attempt ? 10000 : type === "PriceHistory" ? 23000 : 15500;
      const res = await fetch(url, {
        next: { revalidate: 300 }, signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) throw new Error("CafeF không phản hồi thành công.");
      const data = await res.json();
      const rows = dealer ? data?.Data?.Data?.ListDataTudoanh : data?.Data?.Data;
      if (data?.Success !== true || !Array.isArray(rows)) {
        throw new Error("Dữ liệu CafeF không đúng định dạng.");
      }
      return data.Data;
    } catch (err) {
      if (dealer || attempt) throw err;
    }
  }
}

function indexRows(pages) {
  const rows = pages.flatMap(p => p.Data);
  // Some provisional index rows report total volume and zero matched value.
  // Only the header for the identical trading date provides a matched-only breakdown.
  const { DateIndex, Index, TradingReport: report } = pages[0];
  if (Index !== INDEX || !report) return rows;
  const volume = Number(String(report.khoiLuongKhopLenh).replaceAll(",", ""));
  const turnover = Number(String(report.giaTriKhopLenh).replaceAll(",", ""));
  if (!Number.isSafeInteger(volume) || volume < 1 || !positive(turnover)) return rows;
  return rows.map(row =>
    row?.Ngay === DateIndex && row.KhoiLuongKhopLenh > 0 && !positive(row.GiaTriKhopLenh)
      ? { ...row, KhoiLuongKhopLenh: volume, GiaTriKhopLenh: turnover }
      : row
  );
}

export async function fetchDaily(symbol, recentOnly = false) {
  if (!validSymbol(symbol)) throw new Error("Mã chứng khoán không hợp lệ.");
  // Give the only mandatory request a head start before fetching auxiliary pages.
  const current = page(symbol, "PriceHistory", 1);
  let timer;
  try {
    const first = await Promise.race([current, new Promise(resolve => { timer = setTimeout(resolve, 850); })]);
    if (first && !first.Data.length) throw new Error("CafeF không trả về giá.");
  } finally {
    clearTimeout(timer);
  }
  // Prioritize prices and recent foreign flow. Request older pages only on a
  // cold start or if the browser cannot verify overlapping adjusted prices.
  const optional = (type, i) => page(symbol, type, i).catch(() => null);
  const foreignNow = optional("GDKhoiNgoai", 1);
  const history = recentOnly ? [] : [optional("PriceHistory", 2), optional("PriceHistory", 3)];
  const prices = await Promise.all([current, ...history]);
  const other = recentOnly ? [] : [optional("GDKhoiNgoai", 2), optional("GDKhoiNgoai", 3)];
  // Supplementary data should not block a complete price series for a minute.
  const dealer = symbol === INDEX ? null : optional("GDTuDoanh", 1);
  const foreign = [await foreignNow, null, null];
  let dealerRows = [];
  let stop;
  const tasks = other.map((p,i) => p.then(value => { foreign[i+1] = value; }));
  if (dealer) tasks.push(dealer.then(value => { dealerRows = value?.Data.ListDataTudoanh ?? []; }));
  await Promise.race([Promise.all(tasks),new Promise(resolve => {stop = setTimeout(resolve, 5600)})]);
  clearTimeout(stop);
  // Do not bridge missing price pages. Trades are joined by exact calendar date.
  const gap = prices.findIndex(p => !p?.Data.length);
  if (gap === 0) throw new Error("CafeF không trả về giá.");
  const recent = gap < 0 ? prices : prices.slice(0, gap);
  const rows = symbol === INDEX ? indexRows(recent) : recent.flatMap(p => p.Data);
  const bars = normalize(symbol, rows, foreign.flatMap(p => p?.Data ?? []), dealerRows);
  if (!bars.length) throw new Error("CafeF không trả về phiên có giao dịch.");
  return { symbol, fetchedAt: new Date().toISOString(), source: "CafeF", bars };
}
