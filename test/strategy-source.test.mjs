import test from "node:test";
import assert from "node:assert/strict";
import { cacheSeconds, completedBars, createStrategySource } from "../app/api/strategies/strategySource.mjs";
import { groups } from "../app/strategyGroups.mjs";
import { openDay } from "../app/dailyEngine.mjs";

const unix = date => String(Date.parse(date) / 1000);
const feed = (symbol, dates) => ({
  symbol, t: dates.map(unix), c: dates.map(() => 11.25), h: dates.map(() => 12),
  l: dates.map(() => 10), v: dates.map(() => 100),
});
const friday = "2026-12-25";
const monday = "2026-12-28";
const now = Date.parse(monday + "T15:59:42+07:00");
const expected = ["VNINDEX", ...Object.keys(groups), ...Object.values(groups).flat()];

function history(symbol, last) {
  const days = [];
  for (let t = Date.parse(last); days.length < 160; t -= 86400000) {
    if (openDay(new Date(t))) days.unshift(new Date(t).toISOString().slice(0,10));
  }
  return Response.json([feed(symbol, days)]);
}

test("daily OHLCV is chronological, unique and limited to finished, valid trading dates", () => {
  const dates = [monday, friday, "2026-12-26", "2026-12-24", friday, "2026-12-23", "2026-12-22", "2026-12-21"];
  const item = feed("CTD", dates);
  item.v[3] = 0;
  item.c[6] = "12.1"; // Outside the day's high
  item.t[7] = Date.parse("2026-12-21"); // Milliseconds instead of seconds
  const data = [feed("TCB", dates),item];
  assert.deepEqual(completedBars("CTD", data, friday), ["2026-12-23",friday].map(date =>
    ({date, c:11.25, h:12, l:10, v:100})));
  assert.deepEqual(completedBars("PAN", data, friday), []);
  item.v[4] = 101;
  assert.deepEqual(completedBars("CTD", data, friday).map(b => b.date), ["2026-12-23"]);
  item.h.pop();
  assert.deepEqual(completedBars("CTD", data, friday), []);
});

test("transfer days cannot manufacture MBS or SHS trading activity", () => {
  for (const s of ["MBS","SHS"]) {
    const data = [feed(s, ["2026-12-23", "2026-12-24", friday, monday])];
    assert.deepEqual(completedBars(s, data, monday).map(b => b.date), ["2026-12-23", monday]);
  }
});

test("coalesces concurrent calls and does not cache across the Vietnam close", async t => {
  let clock = now;
  t.mock.method(Date, "now", () => clock);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const {symbols, timeFrame, countBack, to} = JSON.parse(init.body);
    calls.push({symbols, timeFrame, countBack, to});
    return history(symbols[0], new Date(to * 1000).toISOString().slice(0,10));
  });
  const get = createStrategySource();
  const [a,b] = await Promise.all([get(),get()]);
  assert.equal(a, b);
  assert.equal(await get(), a);
  assert.equal(calls.length, expected.length);
  assert.equal(a.date, friday);
  assert.deepEqual(Object.keys(a.series).sort(), [...expected].sort());
  assert.equal(cacheSeconds(a), 18);
  assert(calls.every(q => q.countBack === 160 && q.timeFrame === "ONE_DAY" && q.symbols.length === 1 &&
    q.to === Date.parse(friday+"T23:59:59+07:00")/1000));
  clock += 18000;
  assert.equal(cacheSeconds(a), 0);
  const next = await get();
  assert.equal(next.date, monday);
  assert.equal(next.series.MBS.at(-1).date, monday);
  assert.equal(calls.length, expected.length * 2);
  assert.equal(cacheSeconds(next), 900);
});

test("partially available feeds preserve usable candles, retry missing names only, and recover", async t => {
  let clock = now + 60000;
  t.mock.method(Date, "now", () => clock);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const [symbol] = JSON.parse(init.body).symbols;
    calls.push(symbol);
    if (symbol === "CTD" && clock < now+120000) throw Error("timeout");
    return history(symbol, monday);
  });
  const get = createStrategySource();
  const partial = await get();
  assert.equal(partial.series.CTD, undefined);
  assert.equal(partial.series.VNINDEX.length, 160);
  assert.equal(cacheSeconds(partial), 60);
  assert.equal(await get(), partial);
  assert.equal(calls.length, expected.length + 1);
  clock += 60000;
  const fresh = await get();
  assert.equal(fresh.series.CTD.at(-1).date, monday);
  assert.equal(calls.length, expected.length + 2);
  assert.equal(calls.at(-1), "CTD");
  assert.equal(partial.series.CTD, undefined);
});

test("rate limiting stops the current queue and concurrent retry storms", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, {status:429}));
  const get = createStrategySource();
  assert.deepEqual((await get()).series, {});
  await get();
  assert(fetch.mock.callCount() <= 5);
});
