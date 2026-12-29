import test from "node:test"
import assert from "node:assert/strict"
import {fetchSsi,ssiQuotes} from "../app/ssiSource.mjs"
import {resilientReader,selectFeed} from "../app/feedFailover.mjs"
import {intradayView} from "../app/intraday.mjs"
import {previewStrategies} from "../app/strategyPreview.mjs"
import {at,fixture,tickers} from "./preview-fixture.mjs"

const now=at("10:30","2026-12-29")
const {packet,strategies}=fixture(now)
const date=packet.index.date
const key=[...tickers,"E1VFVN30","FUEVN100"].join(",")
const row={stockSymbol:"CTD",boardId:"MAIN",exchange:"hose",tradingCurrencyISOCode:"VND",
  tradingDate:"20261229",adminStatus:"NRM",tradingStatus:"N",permaHalt:false,isPreSessionPrice:false,
  refPrice:10000,matchedPrice:9900,highest:10100,lowest:9800,floor:9300,ceiling:10700,
  nmTotalTradedQty:170000,nmTotalTradedValue:1700000000,stockBUVol:70000,stockSDVol:100000,
  buyForeignValue:12345678,sellForeignValue:98765432,expectedLastUpdate:now-5000}
const raw=tickers.map(stockSymbol=>({...row,stockSymbol}))
const spare={asOf:now,source:"SSI",quotes:ssiQuotes(raw,now,now),
  index:{source:"SSI",date,price:1075,reference:1074,boardAt:now,time:null,up:null,down:null}}
const response=(data,ms=now)=>Response.json({code:"SUCCESS",data},{headers:{Date:new Date(ms).toUTCString()}})
const chart={s:"ok",t:[Date.parse("2026-12-28")/1000,Date.parse(date)/1000],c:[1074,1075]}

test("SSI uses a fixed board, whole shares, VND and separate HTTP/market dates",async()=>{
  const paths=[]
  const data=await fetchSsi(async(url,init)=>{
    assert.equal(init.cache,"no-store")
    assert.equal(init.redirect,"error")
    assert.equal(init.body,undefined)
    paths.push(url)
    return url.includes("/HOSE")?response([...raw,{...row,stockSymbol:"ABC"}]):response(chart)
  },()=>now)
  assert.equal(paths.length,2)
  assert.deepEqual(data,spare)
  assert.equal(data.quotes.length,7)
  assert.deepEqual(data.quotes[0],{symbol:"CTD",date,time:null,source:"SSI",boardAt:now,status:null,session:null,
    price:9900,reference:10000,volume:170000,value:1700000000,high:10100,low:9800,
    foreign:-86419754,buyVolume:70000,sellVolume:100000})
  const partial=ssiQuotes([{...row,sellForeignValue:undefined,stockBUVol:0}],now,now)[0]
  assert.equal(partial.foreign,null)
  assert.equal(partial.buyVolume,null)
  assert.equal(partial.sellVolume,null)
})

test("stale, suspended, wrong board, wrong units, duplicate and inconsistent rows are rejected",async()=>{
  for(const patch of [{tradingDate:"20261228"},{isPreSessionPrice:true},{tradingStatus:"H"},
    {permaHalt:true},{boardId:"ODD"},{nmTotalTradedQty:0},{nmTotalTradedValue:1700},
    {matchedPrice:9.9},{matchedPrice:10750},{refPrice:null},{tradingCurrencyISOCode:"USD"}]){
    assert.deepEqual(ssiQuotes([{...row,...patch}],now,now),[])
  }
  assert.deepEqual(ssiQuotes([row,row],now,now),[])
  for(const ms of [now-30000,now+10000,null])assert.deepEqual(ssiQuotes(raw,ms,now),[])
  await assert.rejects(fetchSsi(async()=>response(raw,now-40000),()=>now))
  await assert.rejects(fetchSsi(async()=>new Response("bad data"),()=>now))
  const data=await fetchSsi(async u=>u.includes("/HOSE")?response(raw):response({...chart,t:[1,2]}),()=>now)
  assert.equal(data.index,null)
  assert.equal(data.quotes.length,7)
})

test("no SSI traffic for healthy core names even if both watch funds are absent",async t=>{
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
    if(path==="/api/ssi"){
      assert.equal(opts.body,undefined)
      assert.equal(opts.cache,"no-store")
      return Response.json(spare)
    }
    return Response.json(packet)
  })
  const read=resilientReader()
  const result=await read(key)
  assert.equal(result.source,"SSI")
  assert.deepEqual(result.ssiSymbols,tickers)
  assert.deepEqual(result.quotes,spare.quotes)
  assert.deepEqual(await read(key),packet)
  assert.deepEqual(paths,["/api/live","/api/market","/api/ssi","/api/live"])
})

test("network errors, bad JSON, primary timeout and index-only HTTP 200 fail over",async t=>{
  t.mock.method(Date,"now",()=>now)
  let variant
  t.mock.method(globalThis,"fetch",async path=>path==="/api/ssi"?Response.json(spare):variant())
  for(variant of [()=>{throw Error("network")},()=>new Response("bad json"),
    ()=>{throw new DOMException("timeout","TimeoutError")},()=>Response.json({...packet,quotes:[]})]){
    const data=await resilientReader()(key)
    assert.deepEqual(data.ssiSymbols,tickers)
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
    assert.equal(result.source,"Vietcap + SSI")
    assert.deepEqual(result.ssiSymbols,["CTD"])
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

test("SSI marks NAV, daily gains and weights, never confirmations or A56/B63",()=>{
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
  assert.match(preview.rows.CTD.issue,/SSI/)
  assert.equal(preview.rows.CTD.A56.action,"missing")
  assert.equal(preview.rows.CTD.B63.action,"missing")
  assert.equal(intradayView(board,spare,now).indexReady,false)
  assert.match(previewStrategies(strategies,spare,now).issue,/VN-Index/)
})
