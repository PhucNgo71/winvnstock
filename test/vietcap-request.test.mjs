import test from "node:test"
import assert from "node:assert/strict"
import {EventEmitter} from "node:events"
import {Readable} from "node:stream"
import {gzipSync} from "node:zlib"
import {freshPost,recoverPost} from "../app/api/vietcapRequest.mjs"
import {fetchLive} from "../app/quoteSource.mjs"
import {createStrategySource} from "../app/api/strategies/strategySource.mjs"

const url="https://trading.vietcap.com.vn/api/price/marketIndex/getList"
const init={body:JSON.stringify({symbols:["VNINDEX"]}),signal:AbortSignal.timeout(6000)}
test("400 alone permits one repeat with the same target, payload and deadline",async t=>{
  for(const status of [200,400,401,403,429,500,502]){
    t.mock.method(globalThis,"fetch",async()=>new Response(null,{status}))
    const retry=t.mock.fn(async(u,opts)=>{
      assert.equal(u,url)
      assert.equal(opts,init)
      return new Response(null,{status:400})
    })
    const res=await recoverPost(url,init,retry)
    assert.equal(res.status,status)
    assert.equal(retry.mock.callCount(),status===400?1:0)
    t.mock.restoreAll()
  }
})
test("dedicated HTTPS connection frames JSON, rejects unknown hosts and bounds the response",async()=>{
  const send=(size,statusCode=200)=>(target,opts,cb)=>{
    assert.equal(target,url)
    assert.equal(opts.agent,false)
    assert.equal(opts.headers["Content-Length"],Buffer.byteLength(init.body))
    assert.equal(opts.signal,init.signal)
    const req=new EventEmitter()
    req.end=body=>{assert.equal(body,init.body);cb(Object.assign(Readable.from([Buffer.isBuffer(size)?size:Buffer.alloc(size)]),{statusCode}))}
    return req
  }
  assert.equal((await freshPost(url,init,send(40))).headers.get("content-length"),"40")
  assert.equal((await freshPost(url,init,send(0,429))).status,429)
  await assert.rejects(freshPost(url,init,send(1024*1024+1)))
  assert.deepEqual(await (await freshPost(url,init,send(gzipSync("[1,2]")))).json(),[1,2])
  await assert.rejects(freshPost(url,init,send(gzipSync(Buffer.alloc(1024*1024+1)))))
  assert.throws(()=>freshPost("https://unknown.invalid",init))
  assert.throws(()=>freshPost(url,{...init,signal:AbortSignal.abort()}))
})
test("joint 400 on stock and index recovers fresh data, without replacing trade times",async t=>{
  const time="2026-12-28T09:42:00+07:00"
  t.mock.method(Date,"now",()=>Date.parse(time)+1000)
  t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:400}))
  const second=t.mock.fn(async url=>url.includes("marketIndex")?
    Response.json([{symbol:"VNINDEX",time,price:1560,refPrice:1570}]):
    Response.json([{listingInfo:{symbol:"MBS",tradingDate:time.slice(0,10),tradingStatus:"TRADING_TRANSFERRED_LISTING_ACTIVATED"},
      matchPrice:{symbol:"MBS",time,matchPrice:13200,accumulatedVolumeG1:10}}]))
  const packet=await fetchLive(["MBS"],(u,p)=>recoverPost(u,p,second))
  assert.equal(packet.quotes[0].time,Date.parse(time))
  assert.equal(packet.index.time,Date.parse(time))
  assert.equal(second.mock.callCount(),2)
  const bad=t.mock.fn(async()=>new Response(null,{status:400}))
  const get=createStrategySource((u,p)=>recoverPost(u,p,bad))
  const failed=await get()
  assert.equal(failed.indexIssue,400)
  assert.equal(failed.missing.length,43)
  assert.ok(bad.mock.callCount()<=5)
})
