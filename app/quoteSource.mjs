const BASE = "https://trading.vietcap.com.vn/api/price/";
const INDEX = "VNINDEX";
const positive = value => Number.isFinite(value) && value > 0 ? value : null;
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const tag = value => typeof value === "string" && value.length <= 64 ? value : null;

export function validSymbols(symbols) {
  return Array.isArray(symbols) && symbols.length > 0 && symbols.length <= 24 &&
    symbols.every(s => typeof s === "string" && /^[A-Z][A-Z0-9]{2,9}$/.test(s) && s !== INDEX) &&
    new Set(symbols).size === symbols.length;
}

// Trade times are offset-aware timestamps. Never substitute receipt or server time.
function tradeTime(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function marketDate(time) {
  return new Date(time + 7 * 3600_000).toISOString().slice(0, 10);
}

export function normalizeQuotes(rows, symbols) {
  const bySymbol = new Map();
  for (const row of rows) {
    const listing = row?.listingInfo, match = row?.matchPrice;
    const symbol = listing?.symbol;
    if (!symbols.includes(symbol) || match?.symbol !== symbol || bySymbol.has(symbol)) continue;
    const time = tradeTime(match.time);
    const date = listing.tradingDate;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (time !== null && marketDate(time) !== date) continue;
    const buy = count(match.foreignBuyValue), sell = count(match.foreignSellValue);
    // G1 reports regular-board matched value in millions of VND. Foreign
    // amounts and stock prices are already in VND.
    const turnover = match.accumulatedValueG1 ?? match.accumulatedValue;
    const value = Number.isFinite(turnover) && turnover >= 0 ? count(Math.round(turnover * 1e6)) : null;
    bySymbol.set(symbol, {
      symbol, date, time, status: tag(listing.tradingStatus), session: tag(match.session),
      price: positive(match.matchPrice), reference: positive(match.referencePrice) ?? positive(listing.refPrice),
      volume: count(match.accumulatedVolumeG1 ?? match.accumulatedVolume), value,
      foreign: buy !== null && sell !== null ? buy - sell : null,
      high: positive(match.highest), low: positive(match.lowest),
    });
  }
  return symbols.map(s => bySymbol.get(s)).filter(Boolean);
}

export function normalizeIndex(rows) {
  const row = rows.find(item => item?.symbol === INDEX);
  const time = tradeTime(row?.time);
  if (time === null || !positive(row.price)) return null;
  return {
    date: marketDate(time), time, price: row.price, reference: positive(row.refPrice),
    up: count(row.totalStockIncrease), down: count(row.totalStockDecline),
  };
}

async function load(path, symbols, signal) {
  const response = await fetch(BASE + path, {
    method: "POST", cache: "no-store", redirect: "error", signal,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ symbols }),
  });
  if (!response.ok) throw Error("Vietcap không phản hồi thành công.");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw Error("Định dạng bảng giá không hợp lệ.");
  return rows;
}

export async function fetchLive(symbols) {
  if (!validSymbols(symbols)) throw Error("Danh sách mã không hợp lệ.");
  const signal = AbortSignal.timeout(7000);
  const [quotes, index] = await Promise.all([
    load("symbols/getList", symbols, signal).then(rows => normalizeQuotes(rows, symbols)).catch(() => []),
    load("marketIndex/getList", [INDEX], signal).then(normalizeIndex).catch(() => null),
  ]);
  return { asOf: Date.now(), quotes, index };
}
