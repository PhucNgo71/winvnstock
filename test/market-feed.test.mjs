import test from "node:test"
import assert from "node:assert/strict"
import {marketReader} from "../app/marketFeed.mjs"
import {fetchStrategyFeed} from "../app/strategyFeed.mjs"
import {fetchLive} from "../app/quoteSource.mjs"

test("a whole feed failing with 400 recovers through the fixed basket only; no account or replaced clocks",async t=>{
  let now=Date.parse("2026-12-28T10:20:00+07:00")
  t.mock.method(Date,"now",()=>now)
  const reject=async()=>new Response(null,{status:400})
  const failed=await fetchLive(["MBS"],reject)
  assert.equal(failed.unavailable,true)
  for(const status of [401,403,429,503]){
    const res=await fetchLive(["MBS"],async url=>url.includes("marketIndex")?reject():new Response(null,{status}))
    assert.equal(res.unavailable,undefined)
  }
  const paths=[]
  const data={index:{time:now-3000},quotes:[{symbol:"MBS",time:now-4000},{symbol:"TCB",time:now-1000}],asOf:now-50,peers:[]}
  t.mock.method(globalThis,"fetch",async (path,opts)=>{
    paths.push(path)
    if(path==="/api/live")return Response.json(failed,{status:502})
    assert.equal(opts.body,undefined)
    assert.equal(opts.cache,"no-store")
    return Response.json(data)
  })
  const read=marketReader()
  assert.deepEqual(await read("MBS"),{...data,quotes:data.quotes.slice(0,1)})
  now+=15000
  assert.equal((await read("MBS")).asOf,data.asOf)
  await assert.rejects(read("ABC"))
  now+=120000
  await read("MBS")
  assert.deepEqual(paths,["/api/live","/api/market","/api/market","/api/live","/api/live","/api/market"])
})
test("never retry a throttle, denied or incomplete quote as a total 400 failure",async t=>{
  let code
  const f=t.mock.method(globalThis,"fetch",async()=>Response.json({error:true},{status:code}))
  for(code of [400,401,403,429,502])await assert.rejects(marketReader()("MBS"))
  assert.equal(f.mock.callCount(),5)
})
test("backup history remains subject to date and benchmark gates",async t=>{
  const date="2026-12-25"
  let current=false
  t.mock.method(globalThis,"fetch",async path=>path==="/api/strategies"?
    Response.json({unavailable:true,indexIssue:400},{status:502}):
    Response.json({date,fetchedAt:"2026-12-28T02:30:00Z",series:{VNINDEX:[{date:current?date:"2026-12-23"}]}}))
  assert.ok((await fetchStrategyFeed(date)).error)
  current=true
  assert.ok((await fetchStrategyFeed(date)).snapshot)
})
