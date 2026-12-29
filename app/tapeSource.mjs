import {validSymbol} from "./dailyEngine.mjs";
import {marketClock} from "./intraday.mjs";
import {groups} from "./strategyGroups.mjs";

const base = "https://trading.vietcap.com.vn/api/";
const kbsBase = "https://kbbuddywts.kbsec.com.vn/iis-server/investment/";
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

async function readJson(url, options) {
  const response = await fetch(url, {...options, cache: "no-store", redirect: "error"});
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

function post(path, payload, signal) {
  return readJson(base + path, {
    method: "POST", signal,
    headers: {"Content-Type": "application/json", Accept: "application/json"},
    body: JSON.stringify(payload),
  }).catch(() => null);
}

async function kbsTape(symbol, date, signal) {
  const day = date.split("-").reverse().join("-");
  const tradingDate = day.replaceAll("-", "/");
  const get = path => readJson(kbsBase + path, {
    method: "GET", signal, headers: {"x-lang":"vi", Accept:"application/json"},
  }).catch(() => null);
  const [minutes, history] = await Promise.all([
    get(`stocks/${symbol}/data_1P?sdate=${day}&edate=${day}`),
    get(`trade/history/${symbol}?page=1&limit=${tradeLimit}`),
  ]);
  const bars = {symbol, t:[], c:[], v:[]};
  if (minutes?.symbol === symbol && Array.isArray(minutes.data_1P)) {
    for (const bar of minutes.data_1P) {
      if (typeof bar?.t !== "string" || !bar.t.startsWith(date + " ") ||
          !/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d$/.test(bar.t)) continue;
      bars.t.push(Date.parse(bar.t.replace(" ", "T") + ":00+07:00") / 1000);
      bars.c.push(bar.c); // KBS reports VND and shares.
      bars.v.push(bar.v);
    }
  }
  const trades = [];
  if (Array.isArray(history?.data)) {
    for (const row of history.data) {
      // FT is the execution time. The separate t field is a feed timestamp.
      if (row?.SB !== symbol || row.TD !== tradingDate || typeof row.FT !== "string" ||
          !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(row.FT)) continue;
      trades.push({
        symbol, id:positiveInteger(row.AVO), truncTime:Date.parse(date + "T" + row.FT + "+07:00") / 1000,
        matchPrice:row.FMP, matchVol:row.FV,
        matchType:row.LC === "B" ? "b" : row.LC === "S" ? "s" : null,
      });
    }
  }
  return {chart:[bars], trades};
}

export async function fetchTape(symbol, requestSignal) {
  if (!validSymbol(symbol)) throw Error("Mã chứng khoán không hợp lệ.");
  const supported = Object.hasOwn(groups, symbol);
  const timeout = AbortSignal.timeout(9500);
  const signal = requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout;
  signal.throwIfAborted();
  const primary = supported ? AbortSignal.any([signal, AbortSignal.timeout(4500)]) : signal;
  const [chart, trades] = await Promise.all([
    post("chart/OHLCChart/gap-chart", {
      timeFrame: "ONE_MINUTE", symbols: [symbol], to: Math.floor(Date.now() / 1000), countBack: barLimit,
    }, primary),
    post("market-watch/LEData/getAll", {symbol, limit: tradeLimit, truncTime: null}, primary),
  ]);
  requestSignal?.throwIfAborted();
  const now = Date.now(), clock = marketClock(now);
  const stale = time => !time || vietnamDate(time) !== clock.date || (clock.active && now - time > 120000);
  const barTime = priceBars(symbol, chart, now).at(-1)?.time;
  const tradeTime = tradePrints(symbol, trades, now)[0]?.time;
  let reserve, useBars = false, useTrades = false;
  if (supported && !signal.aborted && (stale(barTime) || stale(tradeTime))) {
    reserve = await kbsTape(symbol, clock.date, signal);
    requestSignal?.throwIfAborted();
    const received = Date.now();
    // Choose one complete sample for each component. KBS can group fills,
    // so concatenating its records with Vietcap prints would double-count.
    useBars = stale(barTime) &&
      priceBars(symbol, reserve.chart, received).at(-1)?.time > (barTime ?? 0);
    useTrades = stale(tradeTime) &&
      tradePrints(symbol, reserve.trades, received)[0]?.time > (tradeTime ?? 0);
  }
  const result = normalizeTape(symbol, useBars ? reserve.chart : chart, useTrades ? reserve.trades : trades);
  return {
    ...result,
    chartSource:result.bars.length ? (useBars ? "KBS" : "Vietcap") : null,
    tradeSource:result.tape ? (useTrades ? "KBS" : "Vietcap") : null,
  };
}
