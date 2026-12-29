import test from "node:test"
import assert from "node:assert/strict"
import {resilientReader,selectFeed} from "../app/feedFailover.mjs"
import {intradayView} from "../app/intraday.mjs"
import {previewStrategies} from "../app/strategyPreview.mjs"
import {at,fixture,tickers} from "./preview-fixture.mjs"

const now=at("10:30","2026-12-29")
const {packet,strategies}=fixture(now)
const date=packet.index.date
const key=[...tickers,"E1VFVN30","FUEVN100"].join(",")
const spare={asOf:now,source:"KBS",quotes:tickers.map(symbol=>({
  symbol,date,source:"KBS",time:null,boardAt:now,price:9900,reference:10000,volume:170000,
  value:1700000000,foreign:-86419754,foreignVolume:-8670,high:10100,low:9800
})),index:{source:"VPS",date,price:1075,reference:1074,boardAt:now,time:null,up:null,down:null}}

test("no reserve traffic for healthy core names even if both watch funds are absent",async t=>{
  t.mock.method(Date,"now",()=>now)
  const send=t.mock.method(globalThis,"fetch",async()=>Response.json(packet))
  assert.deepEqual(await resilientReader()(key),packet)
  assert.equal(send.mock.callCount(),1)
})

test("Vietcap failure, alternate region failure, automatic switch and recovery",async t=>{
  t.mock.method(Date,"now",()=>now)
  const paths=[]
  t.mock.method(globalThis,"fetch",async(path,opts)=>{
    paths.push(path)
    if(paths.length===1)return Response.json({unavailable:true},{status:502})
    if(path==="/api/market")return new Response(null,{status:502})
    if(path==="/api/reserve"){
      assert.equal(opts.body,undefined)
      assert.equal(opts.cache,"no-store")
      return Response.json(spare)
    }
    return Response.json(packet)
  })
  const read=resilientReader()
  const result=await read(key)
  assert.equal(result.source,"KBS + VPS")
  assert.deepEqual(result.backupSymbols,tickers)
  assert.deepEqual(result.quotes,spare.quotes)
  assert.deepEqual(await read(key),packet)
  assert.deepEqual(paths,["/api/live","/api/market","/api/reserve","/api/live"])
})

test("network errors, bad JSON, primary timeout and index-only HTTP 200 fail over",async t=>{
  t.mock.method(Date,"now",()=>now)
  let variant
  t.mock.method(globalThis,"fetch",async path=>path==="/api/reserve"?Response.json(spare):variant())
  for(variant of [()=>{throw Error("network")},()=>new Response("bad json"),
    ()=>{throw new DOMException("timeout","TimeoutError")},()=>Response.json({...packet,quotes:[]})]){
    const data=await resilientReader()(key)
    assert.deepEqual(data.backupSymbols,tickers)
    assert.equal(data.quotes.length,7)
  }
})

test("caller cancellation, throttling and denied access do not issue a second request",async t=>{
  t.mock.method(Date,"now",()=>now)
  let code
  const send=t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:code}))
  for(code of [400,401,403,429])await assert.rejects(resilientReader()(key))
  const controller=new AbortController()
  const read=resilientReader(async()=>{controller.abort();throw Error()})
  await assert.rejects(read(key,controller.signal))
  assert.equal(send.mock.callCount(),4)
})

test("partial 200 and degraded flows only replace the affected ticker, preserve suspensions and peers",async t=>{
  t.mock.method(Date,"now",()=>now)
  const send=t.mock.method(globalThis,"fetch",async()=>Response.json(spare))
  const original=packet.quotes[0]
  for(const patch of [null,{date:"2026-12-28"},{price:0},{foreign:null},{volume:0},{value:null},{time:now-120000}]){
    const quotes=packet.quotes.slice(1)
    if(patch)quotes.push({...original,...patch})
    const result=await resilientReader(async()=>({...packet,quotes}))(key)
    assert.equal(result.source,"Vietcap + KBS + VPS")
    assert.deepEqual(result.backupSymbols,["CTD"])
    assert.deepEqual(result.quotes[0],spare.quotes[0])
    assert.equal(result.quotes[1],packet.quotes[1])
    assert.equal(result.peers,packet.peers)
    assert.equal(result.index,packet.index)
  }
  const halted={...packet,quotes:[{...original,status:"TRADING_SUSPENSION",price:null},...packet.quotes.slice(1)]}
  assert.equal(await resilientReader(async()=>halted)(key),halted)
  assert.equal(send.mock.callCount(),7)
  const old={...packet,quotes:[{...original,volume:175000,time:now-120000},...packet.quotes.slice(1)]}
  assert.equal(selectFeed(old,spare,tickers),old)
})

test("failure of both feeds reports an error, valid partial primary data survives a bad backup",async t=>{
  t.mock.method(Date,"now",()=>now)
  t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:502}))
  await assert.rejects(resilientReader()(key))
  const partial={...packet,quotes:packet.quotes.slice(1)}
  assert.equal(await resilientReader(async()=>partial)(key),partial)
  const invalid={...spare,asOf:now+40000}
  assert.equal(selectFeed(null,invalid,tickers),null)
})

test("KBS marks NAV, daily gains and weights, never confirmations or A56/B63",()=>{
  const board={market:{last:{date:"2026-12-28"}},ready:true,cash:50000,nav:1050000,loss:0,limit:50000,
    rows:[{symbol:"CTD",buyPrice:8000,price:10000,quantity:100,action:"SELL",units:100,
      ma20:10000,last:{date:"2026-12-28",adjusted:10000}}]}
  const mixed={...packet,quotes:[spare.quotes[0],...packet.quotes.slice(1)]}
  const view=intradayView(board,mixed,now)
  assert.equal(view.book.nav,1040000)
  assert.equal(view.book.dayGain,-10000)
  assert.equal(view.book.rows[0].currentPct,990000/1040000*100)
  assert.equal(view.reliable,false)
  assert.deepEqual(view.checks,{})
  assert.deepEqual(view.alerts,[])
  const preview=previewStrategies(strategies,mixed,now)
  assert.match(preview.rows.CTD.issue,/KBS/)
  assert.equal(preview.rows.CTD.A56.action,"missing")
  assert.equal(preview.rows.CTD.B63.action,"missing")
  assert.equal(intradayView(board,spare,now).indexReady,false)
  assert.match(previewStrategies(strategies,spare,now).issue,/VN-Index/)
})
