import { marketSymbol, openDay, sessionAt } from "../../dailyEngine.mjs";
import { groups } from "../../strategyGroups.mjs";

const endpoint = "https://trading.vietcap.com.vn/api/chart/OHLCChart/gap-chart";
const count = 160;
const baskets = Object.values(groups);
// Request the benchmark and traded names first. Round-robin the peers so that
// a slow provider doesn't systematically starve the last sector.
const peers = Array.from({length: Math.max(...baskets.map(a => a.length))},
  (_, i) => baskets.map(a => a[i]).filter(Boolean)).flat();
const symbols = [...new Set([marketSymbol, ...Object.keys(groups), ...peers])];
const number = x => typeof x === "number" ? x :
  typeof x === "string" && /^\d+(\.\d+)?$/.test(x) ? Number(x) : NaN;
// Both the focal broker and peer SHS had a two-session venue transfer.
const transfer = (symbol, date) => (symbol === "MBS" || symbol === "SHS") &&
  (date === "2026-12-24" || date === "2026-12-25");

export function completedBars(symbol, data, through) {
  const feed = Array.isArray(data) && data.find(item => item?.symbol === symbol);
  if (!feed || ![feed.t, feed.c, feed.h, feed.l, feed.v].every(a =>
    Array.isArray(a) && a.length === feed.t.length)) return [];
  const days = new Map();
  for (let i = 0; i < feed.t.length; i++) {
    const t = number(feed.t[i]);
    if (!Number.isSafeInteger(t) || t < 946684800 || t > 4102444800) continue;
    const vn = new Date(t * 1000 + 7 * 3600000);
    const date = vn.toISOString().slice(0, 10);
    if (date > through || !openDay(vn) || transfer(symbol, date)) continue;
    const c = number(feed.c[i]), h = number(feed.h[i]), l = number(feed.l[i]), v = number(feed.v[i]);
    if (!Number.isFinite(c + h + l) || !(0 < l && l <= c && c <= h) ||
        !Number.isSafeInteger(v) || v <= 0) continue;
    // Drop conflicting duplicates instead of arbitrarily selecting a candle.
    const prior = days.get(date);
    if (!days.has(date)) days.set(date, {date, c, h, l, v});
    else if (prior && (prior.c !== c || prior.h !== h || prior.l !== l || prior.v !== v)) days.set(date, null);
  }
  return [...days.values()].filter(Boolean).sort((a,b) => a.date.localeCompare(b.date)).slice(-count);
}

async function candles(symbol, date, budget, failures, send) {
  const response = await send(endpoint, {
    method: "POST", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      timeFrame: "ONE_DAY", symbols: [symbol], countBack: count,
      to: Date.parse(date + "T23:59:59+07:00") / 1000,
    }),
    signal: AbortSignal.any([budget, AbortSignal.timeout(6000)]),
  });
  if (!response.ok || Number(response.headers.get("Content-Length")) > 128 * 1024) {
    failures[symbol] = response.ok ? "size" : response.status;
    await response.body?.cancel();
    if ([401, 403, 429].includes(response.status)) return null;
    return [];
  }
  const bars = completedBars(symbol, await response.json(), date);
  if (!bars.length) failures[symbol] = "empty";
  return bars;
}

const current = (s, bars, date) => bars?.length >= 60 &&
  bars.at(-1).date === (transfer(s, date) ? "2026-12-23" : date);

// Vietcap's daily chart endpoint returns an empty list for multi-symbol POSTs.
// Bound both concurrency and total work. All browsers share these public bars.
async function populate(state, send) {
  const {date, series} = state;
  const budget = AbortSignal.timeout(23000);
  const queue = symbols.filter(s => !current(s, series[s], date));
  const failed = [], failures = {};
  let throttled = false;
  async function worker() {
    while (!budget.aborted && !throttled && queue.length) {
      const symbol = queue.shift();
      const bars = await candles(symbol, date, budget, failures, send).catch(error => {
        failures[symbol] = error?.name === "TimeoutError" ? "timeout" : "network";
        return [];
      });
      if (bars === null) { throttled = true; return; }
      // No stock can produce a verified model without its benchmark.
      // Stop the queue if even the independent retry of VNINDEX failed.
      if (symbol === marketSymbol && !bars.length && failures[symbol] === 400) {
        throttled = true;
        return;
      }
      if (bars.length) series[symbol] = bars;
      else failed.push(symbol);
    }
  }
  const batch = () => Promise.all(Array.from({length: 5}, worker));
  await batch();
  if (failed.length && !throttled && !budget.aborted) {
    // A single missed benchmark disables every model. Prioritise that one
    // request, without replaying a whole basket during a provider outage.
    queue.push(...(failed.length <= 5 ? failed : failed.filter(s => s === marketSymbol)));
    await batch();
  }
  state.snapshot = {date, series: {...series}, fetchedAt: new Date(Date.now()).toISOString()};
  const missing = symbols.filter(s => !current(s, series[s], date));
  if (missing.length) {
    state.snapshot.missing = missing;
    if (missing.includes(marketSymbol)) state.snapshot.indexIssue = failures[marketSymbol] ?? "date";
    if (failures[marketSymbol] === 400 && Object.values(failures).every(code => code === 400))
      state.snapshot.unavailable = true;
  }
  state.retryAt = missing.length ? Date.now() + 60000 : state.expiresAt;
}

export function createStrategySource(send = fetch) {
  let saved;
  return async function snapshot() {
    const now = Date.now();
    const {date} = sessionAt(now);
    if (saved?.date !== date || now >= saved.expiresAt) {
      saved = {date, series: {}, expiresAt: now + 900000, retryAt: 0};
    }
    const state = saved;
    if (now >= state.retryAt && !state.job) {
      state.job = populate(state, send).finally(() => {state.job = null;});
    }
    await state.job;
    return state.snapshot;
  };
}

export function cacheSeconds({date, series, fetchedAt}, now = Date.now()) {
  if (sessionAt(now).date !== date) return 0;
  const ttl = symbols.every(s => current(s, series[s], date)) ? 900 : 60;
  const remaining = Math.max(0, ttl - Math.ceil((now - Date.parse(fetchedAt)) / 1000));
  // A new completed session becomes eligible at 16:00 in Vietnam.
  const cutoff = Date.parse(sessionAt(now).current + "T16:00:00+07:00");
  return now < cutoff ? Math.min(remaining, Math.floor((cutoff - now) / 1000)) : remaining;
}
