import test from "node:test"
import assert from "node:assert/strict"
import {createStrategySource} from "../app/api/strategies/strategySource.mjs"
import {fetchStrategyFeed,retryHistory} from "../app/strategyFeed.mjs"
import {previewStrategies} from "../app/strategyPreview.mjs"
import {fixture} from "./preview-fixture.mjs"

const date="2026-12-25"
const fetchedAt="2026-12-28T02:20:00Z"
const snapshot={date,fetchedAt,series:{VNINDEX:[{date,c:1000}]}}
test("a rejected benchmark stops the basket, transient service errors get a bounded retry",async t=>{
  for(const status of [400,429,403,401,503]){
    t.mock.method(Date,"now",()=>Date.parse(fetchedAt))
    const calls=[]
    t.mock.method(globalThis,"fetch",async (_,params)=>{
      calls.push(JSON.parse(params.body).symbols[0])
      return new Response("",{status})
    })
    const get=createStrategySource()
    const result=await get()
    assert.equal(result.missing.length,43)
    assert.equal(result.indexIssue,status)
    assert.equal(await get(),result)
    assert.equal(calls.filter(x=>x==="VNINDEX").length,status===503?2:1)
    assert.ok(calls.length<=(status===503?44:5))
    t.mock.restoreAll()
  }
})
test("failed or partial daily inputs trigger recovery, complete sessions stop and earlier dates are rejected",async t=>{
  let response
  t.mock.method(globalThis,"fetch",async url=>{assert.equal(url,"/api/strategies");return response})
  for(const r of [Response.json({indexIssue:400},{status:502}),new Response("bad gateway",{status:502}),
      Response.json({...snapshot,date:"2026-12-24"}),Response.json({...snapshot,fetchedAt:"2026-12-28T09:01:00Z"}),
      Response.json({...snapshot,series:{}}),Response.json({...snapshot,series:{VNINDEX:[{date:"2026-12-23"}]}})]){
    response=r
    const feed=await fetchStrategyFeed(date)
    assert.equal(feed.snapshot,undefined)
    assert.ok(feed.error)
    assert.equal(retryHistory(feed),true)
    const f=fixture()
    const res=previewStrategies({rows:f.strategies.rows,issue:feed.error},f.packet,f.now)
    assert.equal(res.issue,feed.error)
    for(const row of Object.values(res.rows))for(const m of ["A56","B63"]){
      assert.equal(row[m].action,"missing")
      assert.equal(row[m].weight,null)
    }
  }
  response=Response.json({...snapshot,missing:["SHS"]})
  const partial=await fetchStrategyFeed(date)
  assert.ok(partial.snapshot)
  assert.equal(retryHistory(partial),true)
  response=Response.json(snapshot)
  const ok=await fetchStrategyFeed(date)
  assert.deepEqual(ok.snapshot,snapshot)
  assert.equal(retryHistory(ok),false)
  assert.equal(retryHistory({busy:true,error:true}),false)
})
