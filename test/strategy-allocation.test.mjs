import test from "node:test"
import assert from "node:assert/strict"
import {comparison,closeStatus} from "../app/strategyAllocation.mjs"

function sample(){
  const view={clock:{active:false,date:"2026-12-25",closeDate:"2026-12-25"},book:{nav:10000},
    rows:[{symbol:"CTD",quantity:10,currentPct:6},{symbol:"XYZ",quantity:10,currentPct:4}]}
  const plan={ready:true,rows:[{symbol:"CTD",afterPct:4}]}
  const strategies={rows:{CTD:{A56:{action:"wait",weight:0},B63:{action:"wait",weight:0}}}}
  return {view,plan,strategies}
}
const run=({view,plan,strategies})=>comparison(view,plan,strategies)

test("the scheduled session date cannot confirm fourteen missing signals after an index failure",()=>{
  const missing={action:"missing",weight:null}
  const rows=Array.from({length:7},()=>({data:{date:"2026-12-28",A56:missing,B63:missing}}))
  assert.equal(closeStatus(rows,true),"Đang cập nhật")
  assert.equal(closeStatus(rows,false,"Vietcap trả mã 400 khi tải VN-Index"),"Chưa xác minh")
  assert.equal(closeStatus(rows,false),"Chưa xác minh")
  assert.equal(closeStatus([],false),"Chưa xác minh")
  rows[0].data.A56={action:"wait",weight:0}
  assert.equal(closeStatus(rows,false),"Chốt một phần (1/14)")
  for(const {data} of rows)Object.assign(data,{A56:{action:"wait",weight:0},B63:{action:"sell",weight:0}})
  assert.equal(closeStatus(rows,false),"Đã chốt")
  assert.equal(closeStatus(rows,false,"Mất kết nối"),"Chưa xác minh")
  rows[6].data.issue="Chờ dữ liệu đúng phiên"
  assert.equal(closeStatus(rows,false),"Chốt một phần (12/14)")
})

test("flat models flag the difference on a holding but never issue a sell",()=>{
  const props=sample(),copy=structuredClone(props)
  const summary=run(props)
  assert.equal(summary.rows.length,1)
  assert.equal(summary.rows[0].reference.afterPct,4)
  assert.equal(summary.over.length,1)
  assert.deepEqual(summary.rows[0].diff,{A56:6,B63:6})
  assert.deepEqual(summary.signals,[])
  assert.deepEqual(copy,props)
})

test("compare entry limits separately with visible rounded weights and keep both directions",()=>{
  const p=sample()
  p.strategies.rows.CTD={A56:{action:"buy",weight:37.5/7},B63:{action:"hold",weight:50/7}}
  const r=run(p).rows[0]
  assert.deepEqual(r.excess,["A56"])
  assert.deepEqual(r.below,["B63"])
  assert.deepEqual(r.signals,["A56"])
  assert.deepEqual(r.diff,{A56:.64,B63:-1.14})
  p.view.rows[0].currentPct=5.36
  assert.equal(run(p).rows[0].diff.A56,0)
})

test("a missing model does not become a zero allocation or hide the other model",()=>{
  const p=sample()
  p.strategies.rows.CTD={A56:{action:"missing",weight:null},B63:{action:"sell",weight:0}}
  const r=run(p)
  assert.deepEqual(r.rows[0].diff,{B63:6})
  assert.deepEqual(r.rows[0].signals,["B63"])
  assert.equal(r.missing.length,1)
  p.strategies.busy=true
  assert.deepEqual(run(p).signals,[])
  assert.deepEqual(run(p).over,[])
})

test("no comparison for stale data or unverified NAV, resume on a reliable live snapshot",()=>{
  for(const invalidate of [
    p=>{p.view.clock.active=true},
    p=>{p.view.clock.date="2026-12-28"},
    p=>{p.view.book.nav=null},
    p=>{p.plan.ready=false},
    p=>{p.view.rows[0].issue="pending"},
    p=>{p.view.rows[0].currentPct=null}
  ]){
    const p=sample()
    invalidate(p)
    assert.deepEqual(run(p).rows[0].diff,{})
  }
  const p=sample()
  p.view.clock.active=true
  p.view.reliable=true
  assert.equal(run(p).rows[0].diff.B63,6)
  p.view.rows[0].quantity=0
  assert.equal(run(p).rows[0].actual,0)
  p.view.rows[0].status="stale"
  assert.deepEqual(run(p).rows[0].diff,{})
})
