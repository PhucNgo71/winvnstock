import test from "node:test";
import assert from "node:assert/strict";
import {fetchLive} from "../app/quoteSource.mjs";
import {groups} from "../app/strategyGroups.mjs";

const peers = Object.values(groups).flat();
const tickers = Object.keys(groups);
const time = "2026-12-28T10:30:00+07:00";
const quote = symbol => ({
  listingInfo: {symbol, tradingDate:"2026-12-28", tradingStatus:"TRADING_ACTIVATED"},
  matchPrice: {symbol, time, session:"CONTINUOUS", matchPrice:11100, highest:11200, lowest:10900,
    referencePrice:11000, accumulatedVolumeG1:10000, accumulatedVolume:12000, accumulatedValueG1:110,
    foreignBuyValue:15000000, foreignSellValue:25000000},
});
const response = names => Response.json(names.map(quote).reverse());

function mockLive(t, prices = response) {
  let now = Date.parse(time);
  const batches = [];
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async (url, {body}) => {
    const {symbols} = JSON.parse(body);
    if (url.endsWith("/marketIndex/getList")) return Response.json([{symbol:"VNINDEX",time, price:1500}]);
    batches.push(symbols);
    return prices(symbols);
  });
  return {batches, setTime:(hhmm, date="2026-12-28") => {now = Date.parse(date+"T"+hhmm+":00+07:00");}};
}

test("requested and fixed peer names share one batch, retain units and never mix holdings", async t => {
  const {batches} = mockLive(t);
  const requested = [...tickers, "VCG", "ABC"];
  const r = await fetchLive(requested);
  assert.deepEqual(batches, [[...new Set([...requested, ...peers])]]);
  assert.deepEqual(r.quotes.map(q=>q.symbol), requested);
  assert.deepEqual(r.peers.map(q=>q.symbol), peers);
  assert.equal(r.peers.length, 35);
  assert.equal(r.peers[0], r.quotes.find(q=>q.symbol==="VCG"));
  assert.equal(r.index.price, 1500);
  assert.deepEqual(r.peers[0], {symbol:"VCG", date:"2026-12-28", time:Date.parse(time),
    status:"TRADING_ACTIVATED", session:"CONTINUOUS", price:11100, reference:11000,
    volume:10000, high:11200, low:10900, value:110000000, foreign:-10000000});
});

test("include peers only before the 16h cut on trading days with at least one model name", async t => {
  const {batches, setTime} = mockLive(t);
  assert.equal((await fetchLive(["VCG"])).peers, undefined);
  for (const [hhmm, d] of [["08:59"], ["16:00"], ["10:10","2026-12-27"], ["13:15","2027-01-01"]]) {
    setTime(hhmm, d);
    assert.equal((await fetchLive(["MSN"])).peers, undefined);
  }
  assert(batches.every(b => b.length === 1));
  for (const hhmm of ["09:00", "12:00", "14:30", "15:59"]) {
    setTime(hhmm);
    assert.equal((await fetchLive(["MSN"])).peers.length, 35);
  }
  await assert.rejects(fetchLive(peers));
  await assert.rejects(fetchLive(["MSN","MSN"]));
  await assert.rejects(fetchLive(["MSN","VNINDEX"]));
});

test("a truncated batch recovers missing requested names without inventing peer data", async t => {
  const {batches} = mockLive(t, names => names.length>2 ? response(["PAN","ACB","XYZ"]) : response(names));
  const r = await fetchLive(["TCB","PAN"]);
  assert.deepEqual(batches[1], ["TCB"]);
  assert.deepEqual(r.quotes.map(q=>q.symbol), ["TCB","PAN"]);
  assert.deepEqual(r.peers.map(q=>q.symbol), ["ACB"]);
  assert.equal(batches.length, 2);
});

test("a rejected large request falls back to holdings, but never retries a throttle", async t => {
  let status = 400;
  const {batches} = mockLive(t, names => names.length>1 ? new Response(null,{status}) : response(names));
  const fallback = await fetchLive(["CTD"]);
  assert.deepEqual(fallback.peers, []);
  assert.equal(fallback.quotes[0].symbol, "CTD");
  assert.equal(batches.length, 2);
  status = 429;
  const limited = await fetchLive(["CTD"]);
  assert.deepEqual(limited.quotes, []);
  assert.equal(limited.index.price, 1500);
  assert.equal(batches.length, 3);
});

test("a request completing after the daily cutoff does not expose the prior preview",async t => {
  const {setTime} = mockLive(t, names => {
    setTime("16:00");
    return response(names);
  });
  setTime("15:59");
  const r = await fetchLive(["REE"]);
  assert.equal(r.peers, undefined);
  assert.equal(r.quotes[0].symbol, "REE");
});
