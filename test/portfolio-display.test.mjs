import test from "node:test"
import assert from "node:assert/strict"
import {flowTurns} from "../app/flowTurns.mjs"
import {weights,orderRows} from "../app/portfolioDisplay.mjs"

const days=["2026-12-18","2026-12-21","2026-12-22","2026-12-23"]
function series(arr){return arr.map((foreign,i)=>({date:days[i],price:100+i,foreign,dealer:foreign==null?null:-foreign}))}
test("direction is signed, matched to the group and keeps the prior close",()=>{
  const s=series([-7,1,2,-4])
  const turns=flowTurns(s,"foreign")
  assert.deepEqual(turns.map(r=>r.up),[true,false])
  assert.equal(turns[1].date,days[3])
  assert.equal(turns[1].from,2)
  assert.deepEqual(flowTurns(s,"dealer").map(r=>r.up),[false,true])
  assert.deepEqual(flowTurns(s,"volume"),[])
  assert.deepEqual(flowTurns(s,"turnover"),[])
})
test("zero, missing, stale and skipped sessions cannot manufacture reversals",()=>{
  for(const v of [null,0,undefined,NaN]){
    assert.deepEqual(flowTurns(series([-7,v,2]),"foreign"),[])
  }
  const [first,,third]=series([-2,-3,1])
  assert.deepEqual(flowTurns([first,third],"foreign"),[])
  assert.deepEqual(flowTurns([third,first],"foreign"),[])
})
test("portfolio projection preserves unpriced positions at the last mark and separates proceeds",()=>{
  const book={nav:1000,cash:100,rows:[{symbol:"AAA",amount:600},{symbol:"BBB",amount:300}]}
  const board={nav:900}
  const plan={ready:true,afterEquity:500,rows:[
    {symbol:"AAA",afterQty:2,row:{price:100,amount:500}},
    {symbol:"BBB",blocked:true,afterQty:null,row:{price:30,amount:300}}
  ]}
  assert.deepEqual(weights(book,board,plan,false).map(p=>p.pct),[60,30,10])
  const after=weights(book,board,plan,true)
  assert.deepEqual(after.map(p=>p.value),[200,300,400])
  assert.ok(Math.abs(100-after.reduce((s,p)=>s+p.pct,0))<1e-8)
  assert.equal(book.cash,100)
  assert.deepEqual(weights(book,board,{...plan,ready:false},true),[])
})
test("sortable columns leave unknown values last and do not change position order",()=>{
  const rows=[{gain:null},{gain:5},{gain:-2}]
  for(const d of [-1,1])assert.equal(orderRows(rows,"gain",d).at(-1).gain,null)
  assert.equal(orderRows(rows,"gain",1)[0].gain,-2)
  assert.equal(rows[0].gain,null)
})
