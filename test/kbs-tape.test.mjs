import assert from "node:assert/strict";
import test from "node:test";
import {fetchTape} from "../app/tapeSource.mjs";
import {groups} from "../app/strategyGroups.mjs";

const minute = Date.parse("2026-12-29T10:08:00+07:00");
const now = minute + 85000;
const chart = (ms = minute) => [{symbol:"CTD", t:[ms/1000], c:[66500], v:[1200]}];
const prints = (ms = minute) => [{
  symbol:"CTD", truncTime:ms/1000+8, matchPrice:66500, matchVol:100, matchType:"s",
}];
const candle = {t:"2026-12-29 10:08", c:66900, v:1400};
const trade = {
  t:"2026-12-29 10:08:26:03", SB:"CTD", TD:"29/12/2026", FT:"10:08:25",
  LC:"S", FMP:66900, FV:100, AVO:39000,
};

function install(t, {bars, trades, symbol="CTD", kbars=[candle], ktrades=[{...trade, SB:symbol}]} = {}) {
  t.mock.method(Date, "now", () => now);
  return t.mock.method(globalThis, "fetch", async (url, options) => {
    options.signal.throwIfAborted();
    const u = new URL(url);
    const send = body => body instanceof Response ? body :
      body === undefined ? new Response(null,{status:503}) : Response.json(body);
    if (u.hostname === "trading.vietcap.com.vn") {
      return send(u.pathname.endsWith("gap-chart") ? bars : trades);
    }
    if (u.hostname === "kbbuddywts.kbsec.com.vn" && options.method === "GET") {
      if (u.pathname.endsWith("/stocks/"+symbol+"/data_1P")) return send({symbol,data_1P:kbars});
      if (u.pathname.endsWith("/trade/history/"+symbol)) return send({data:ktrades});
    }
    throw Error("Unexpected endpoint");
  });
}

test("healthy Vietcap sample bypasses KBS", async t => {
  const send = install(t, {bars:chart(),trades:prints()});
  const result = await fetchTape("CTD");
  assert.equal(send.mock.callCount(),2);
  assert.equal(result.chartSource,"Vietcap");
  assert.equal(result.tradeSource,"Vietcap");
  assert.equal(result.tape.sell,6650000);
});

test("primary timeout leaves the fallback a budget and the next poll retries Vietcap", async t => {
  const send = install(t,{bars:chart(),trades:prints()});
  const deadlines = [];
  t.mock.method(AbortSignal,"timeout",ms => {
    deadlines.push(ms);
    return deadlines.length === 2 ? AbortSignal.abort() : new AbortController().signal;
  });
  const backup = await fetchTape("CTD");
  assert.equal(backup.chartSource,"KBS");
  assert.equal(backup.tradeSource,"KBS");
  assert.ok(deadlines[0] < 12000 && deadlines[1] < deadlines[0]);
  const recovered = await fetchTape("CTD");
  assert.equal(recovered.chartSource,"Vietcap");
  assert.equal(recovered.tradeSource,"Vietcap");
  assert.equal(send.mock.callCount(),6);
});

test("all seven holdings switch to KBS on outage, with VND prices and actual execution times", async t => {
  for (const symbol of Object.keys(groups)) {
    const send = install(t,{symbol});
    const result = await fetchTape(symbol);
    assert.equal(send.mock.callCount(),4);
    const [bars, trades] = send.mock.calls.slice(2).map(c => c.arguments);
    assert.ok(bars[0].endsWith("/stocks/"+symbol+"/data_1P?sdate=29-12-2026&edate=29-12-2026"));
    assert.ok(trades[0].endsWith("/trade/history/"+symbol+"?page=1&limit=100"));
    assert.equal(bars[1].cache,"no-store");
    assert.equal(trades[1].redirect,"error");
    assert.equal(result.chartSource,"KBS");
    assert.equal(result.tradeSource,"KBS");
    assert.deepEqual(result.bars,[{time:minute,price:66900,volume:1400}]);
    assert.equal(result.asOf,minute+25000);
    assert.equal(result.tape.sell,6690000);
    t.mock.restoreAll();
  }
});

test("a stale day or a stalled component triggers fallback without combining trade samples", async t => {
  for (const [ct,tt,barSource,printSource] of [
    [minute-86400000,minute-86400000,"KBS","KBS"],
    [minute,minute-180000,"Vietcap","KBS"],
    [null,minute,"KBS","Vietcap"],
    [minute,null,"Vietcap","KBS"],
  ]) {
    install(t,{bars:ct&&chart(ct),trades:tt&&prints(tt)});
    const result = await fetchTape("CTD");
    assert.equal(result.date,"2026-12-29");
    assert.equal(result.chartSource,barSource);
    assert.equal(result.tradeSource,printSource);
    assert.equal(result.tape.count,1);
    t.mock.restoreAll();
  }
});

test("KBS ignores wrong dates, symbols, invalid times, future rows and duplicates, keeping unclassified amounts", async t => {
  install(t,{
    kbars:[candle,{...candle,t:"2026-12-28 10:08"},{...candle,t:"2026-12-29 10:10"}],
    ktrades:[trade,trade,{...trade,SB:"PAN",AVO:1},{...trade,TD:"28/12/2026",AVO:2},
      {...trade,FT:"10:42:00",AVO:3},{...trade,FT:"bad",AVO:4},{...trade,FV:-2,AVO:5},
      {...trade,LC:"B",AVO:39100},{...trade,LC:"B",FV:500,AVO:39600},
      {...trade,LC:"?",FV:200,AVO:39800}],
  });
  const result = await fetchTape("CTD");
  assert.equal(result.bars.length,1);
  assert.deepEqual(result.tape,{start:minute+25000,end:minute+25000,count:4,
    buy:40140000,sell:6690000,unknown:13380000});
  assert.equal(result.markers.length,1);
  assert.equal(result.markers[0].classified,3);
  assert.equal(result.markers[0].side,"buy");
});

test("empty or older backup does not overwrite newer data or fabricate missing prints", async t => {
  install(t,{bars:chart(minute-180000),kbars:[{...candle,t:"2026-12-29 10:02"}],ktrades:[]});
  const result = await fetchTape("CTD");
  assert.equal(result.chartSource,"Vietcap");
  assert.equal(result.asOf,minute-180000);
  assert.equal(result.tape,null);
  assert.equal(result.tradeSource,null);
});

test("unsupported symbols and cancelled clients do not contact the backup", async t => {
  const send = install(t);
  await assert.rejects(fetchTape("AAA"));
  await assert.rejects(fetchTape("CTD",AbortSignal.abort()),{name:"AbortError"});
  assert.equal(send.mock.callCount(),2);
});
