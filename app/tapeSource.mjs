import {validSymbol} from "./dailyEngine.mjs";

const base = "https://trading.vietcap.com.vn/api/";
const barLimit = 300;
const tradeLimit = 100;
const byteLimit = 256 * 1024;
const vietnamDate = ms => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);

function positiveInteger(raw) {
  if (typeof raw !== "number" && (typeof raw !== "string" || !/^\d+(?:\.0+)?$/.test(raw))) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function timestamp(seconds, now) {
  const ms = positiveInteger(seconds) * 1000;
  return ms >= Date.UTC(2000, 0, 1) && ms <= now + 5000 ? ms : null;
}

function priceBars(symbol, chart, now) {
  const series = Array.isArray(chart) && chart.find(item => item?.symbol === symbol);
  if (!series || ![series.t, series.c, series.v].every(Array.isArray) ||
      series.t.length !== series.c.length || series.t.length !== series.v.length) return [];
  const unique = new Map();
  for (let i = 0; i < series.t.length; i++) {
    const time = timestamp(series.t[i], now);
    const price = positiveInteger(series.c[i]);
    const volume = positiveInteger(series.v[i]);
    if (time && price && volume) unique.set(time, {time, price, volume});
  }
  return [...unique.values()].sort((a, b) => a.time - b.time).slice(-barLimit);
}

function tradePrints(symbol, trades, now) {
  if (!Array.isArray(trades)) return [];
  const ids = new Set();
  const prints = [];
  for (const row of trades) {
    if (row?.symbol !== symbol) continue;
    const time = timestamp(row.truncTime, now);
    const value = positiveInteger(row.matchPrice) * positiveInteger(row.matchVol);
    if (!time || !Number.isSafeInteger(value) || !value) continue;
    // Several independent trades can share a timestamp and price. Only unique
    // exchange print identifiers can safely be used for deduplication.
    if (row.id != null) {
      const id = String(row.id);
      if (ids.has(id)) continue;
      ids.add(id);
    }
    const side = row.matchType === "b" ? "buy" : row.matchType === "s" ? "sell" : "unknown";
    prints.push({time, side, value});
  }
  return prints.sort((a, b) => b.time - a.time).slice(0, tradeLimit);
}

// The feed is a rolling sample. A completed clock minute may be only
// partially represented, so compare amounts solely within its sampled prints.
function minuteMarkers(bars, prints, now) {
  const minutes = new Map();
  for (const {time, side, value} of prints) {
    const start = time - time % 60000;
    if (start + 60000 > now) continue;
    const group = minutes.get(start) ?? {buy: 0, sell: 0, total: 0, count: 0, classified: 0};
    group.total += value;
    group.count++;
    if (side !== "unknown") {
      group[side] += value;
      group.classified++;
    }
    minutes.set(start, group);
  }
  const markers = [];
  for (const {time} of bars) {
    const group = minutes.get(time);
    if (!group || group.classified < 3) continue;
    const {buy, sell, total, count, classified} = group;
    const side = buy > sell ? "buy" : "sell";
    const value = group[side];
    if (value / total >= 0.6) markers.push({time, side, value, total, count, classified});
  }
  return markers;
}

export function normalizeTape(symbol, chart, trades, now = Date.now()) {
  if (!validSymbol(symbol)) throw Error("Mã chứng khoán không hợp lệ.");
  const allBars = priceBars(symbol, chart, now);
  const allPrints = tradePrints(symbol, trades, now);
  const asOf = Math.max(allBars.at(-1)?.time ?? 0, allPrints[0]?.time ?? 0);
  if (!asOf) throw Error("Chưa có dữ liệu khớp lệnh.");
  const date = vietnamDate(asOf);
  const bars = allBars.filter(bar => vietnamDate(bar.time) === date);
  const prints = allPrints.filter(print => vietnamDate(print.time) === date);
  let tape = null;
  if (prints.length) {
    tape = {start: prints.at(-1).time, end: prints[0].time, count: prints.length, buy: 0, sell: 0, unknown: 0};
    for (const {side, value} of prints) tape[side] += value;
    if (!Number.isSafeInteger(tape.buy + tape.sell + tape.unknown)) tape = null;
  }
  if (!bars.length && !tape) throw Error("Dữ liệu khớp lệnh không hợp lệ.");
  const markers = tape ? minuteMarkers(bars, prints, now) : [];
  return {symbol, asOf, date, bars, tape, markers};
}

async function post(path, payload, signal) {
  const response = await fetch(base + path, {
    method: "POST", cache: "no-store", redirect: "error", signal,
    headers: {"Content-Type": "application/json", Accept: "application/json"},
    body: JSON.stringify(payload),
  });
  if (!response.ok || Number(response.headers.get("Content-Length")) > byteLimit) {
    await response.body?.cancel();
    throw Error("Không đọc được nguồn khớp lệnh.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, text = "";
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > byteLimit) {
      await reader.cancel();
      throw Error("Phản hồi quá lớn.");
    }
    text += decoder.decode(value, {stream:true});
  }
  return JSON.parse(text + decoder.decode());
}

export async function fetchTape(symbol, requestSignal) {
  if (!validSymbol(symbol)) throw Error("Mã chứng khoán không hợp lệ.");
  const timeout = AbortSignal.timeout(9500);
  const signal = requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout;
  const [chart, trades] = await Promise.all([
    post("chart/OHLCChart/gap-chart", {
      timeFrame: "ONE_MINUTE", symbols: [symbol], to: Math.floor(Date.now() / 1000), countBack: barLimit,
    }, signal).catch(() => null),
    post("market-watch/LEData/getAll", {symbol, limit: tradeLimit, truncTime: null}, signal).catch(() => null),
  ]);
  return normalizeTape(symbol, chart, trades);
}
