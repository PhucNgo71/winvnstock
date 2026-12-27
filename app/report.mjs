const MAX_BYTES = 5 * 1024 * 1024;
const MAX_SYMBOLS = 100;
const MAX_MONTHS = 120;
const INDEX = "VNINDEX";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function fields(record, keys, label) {
  check(
    record !== null && typeof record === "object" && !Array.isArray(record) &&
      Object.keys(record).length === keys.length && keys.every(key => Object.hasOwn(record, key)),
    `${label} không đúng cấu trúc báo cáo.`
  );
}

function inRange(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max;
}

function registerSymbol(symbol, seen, label) {
  check(typeof symbol === "string" && /^[A-Z0-9]{1,15}$/.test(symbol),
    `${label} có mã không hợp lệ. Chỉ dùng chữ in hoa và chữ số.`);
  check(!seen.has(symbol), `Mã ${symbol} xuất hiện nhiều lần trong ${label}.`);
  seen.add(symbol);
}

function monthNumber(day) {
  check(typeof day === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day),
    "Ngày chốt phải có dạng YYYY-MM-DD.");
  const date = new Date(day + "T00:00:00Z");
  check(Number.isFinite(date.getTime()) && date.getUTCFullYear() > 0 &&
    date.toISOString().slice(0, 10) === day, "Ngày chốt không tồn tại.");
  return 12 * date.getUTCFullYear() + date.getUTCMonth();
}

function monthKey(number) {
  const year = String(Math.floor(number / 12)).padStart(4, "0");
  const month = String(number % 12 + 1).padStart(2, "0");
  return year + "-" + month;
}

function checkMonth(row, expected, symbol) {
  const label = `${symbol} tháng ${expected}`;
  fields(row, ["month", "returnPct", "foreign", "proprietary", "turnover"], label);
  check(row.month === expected, `Chuỗi ${symbol} phải liên tiếp, theo thứ tự tăng dần và khớp ngày chốt. Cần tháng ${expected}.`);
  check(inRange(row.returnPct, -100, 10000), `${label} có tỷ suất không hợp lệ.`);
  for (const key of ["foreign", "proprietary"]) {
    check(row[key] === null || inRange(row[key], -1e12, 1e12),
      `${label} có giá trị giao dịch ròng không hợp lệ.`);
  }
  check(row.turnover === null || inRange(row.turnover, 0, 1e12),
    `${label} có giá trị khớp lệnh không hợp lệ.`);
}

export function parseReport(text) {
  check(typeof text === "string" && text.length > 0, "Chưa có nội dung báo cáo.");
  check(text.length <= MAX_BYTES && new TextEncoder().encode(text).byteLength <= MAX_BYTES,
    "Tệp báo cáo vượt giới hạn 5 MiB.");
  let report;
  try {
    report = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("Tệp không chứa JSON hợp lệ.");
  }
  fields(report, ["version", "asOf", "holdings", "series", "sources"], "Tệp");
  check(report.version === 1, "Phiên bản báo cáo chưa được hỗ trợ.");
  const { asOf, holdings, series, sources } = report;
  const end = monthNumber(asOf);
  check(Array.isArray(holdings) && holdings.length >= 1 && holdings.length <= MAX_SYMBOLS,
    "Danh mục phải có từ 1 đến 100 mã.");
  const held = new Set();
  for (const holding of holdings) {
    fields(holding, ["symbol", "quantity", "cost", "price"], "Vị thế");
    const { symbol, quantity, cost, price } = holding;
    registerSymbol(symbol, held, "danh mục");
    check(symbol !== INDEX, "VNINDEX chỉ dùng làm chỉ số tham chiếu.");
    check(Number.isSafeInteger(quantity) && inRange(quantity, 1, 1e10),
      `Số lượng ${symbol} phải là số nguyên dương trong giới hạn cho phép.`);
    check(inRange(cost, 1, 1e9) && inRange(price, 1, 1e9),
      `Giá vốn hoặc thị giá của ${symbol} không hợp lệ.`);
  }
  check(Array.isArray(series) && series.length >= 2 && series.length <= MAX_SYMBOLS + 1,
    "Cần chuỗi VNINDEX và chuỗi theo tháng cho tối đa 100 mã.");
  const covered = new Set();
  let count;
  for (const item of series) {
    fields(item, ["symbol", "months"], "Chuỗi theo tháng");
    const { symbol, months } = item;
    registerSymbol(symbol, covered, "dữ liệu theo tháng");
    check(Array.isArray(months) && months.length >= 1 && months.length <= MAX_MONTHS,
      `Chuỗi ${symbol} phải có từ 1 đến 120 tháng.`);
    count ??= months.length;
    check(months.length === count, "Tất cả các mã và VNINDEX phải có cùng số tháng.");
    const start = end - count + 1;
    check(start >= 12, "Ngày bắt đầu chuỗi nằm ngoài khoảng thời gian hợp lệ.");
    months.forEach((row, i) => checkMonth(row, monthKey(start + i), symbol));
  }
  check(covered.has(INDEX), "Thiếu chuỗi tham chiếu VNINDEX.");
  for (const symbol of held) {
    check(covered.has(symbol), `Thiếu dữ liệu theo tháng của ${symbol}.`);
  }
  check(Array.isArray(sources) && sources.length <= 500 &&
    sources.every(s => typeof s === "string" && s.length <= 2048 && s.trim().length > 0),
    "Nguồn phải là danh sách tối đa 500 chuỗi văn bản, mỗi chuỗi dài từ 1 đến 2.048 ký tự.");
  return report;
}

// Use log returns to retain precision for small monthly changes.
export function growth(months) {
  let sum = 0;
  for (const { returnPct } of months) {
    if (returnPct === -100) return -100;
    sum += Math.log1p(returnPct / 100);
  }
  return Math.expm1(sum) * 100;
}
