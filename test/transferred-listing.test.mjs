import assert from "node:assert/strict"
import test from "node:test"
import {intradayView} from "../app/intraday.mjs"
import {previewStrategies} from "../app/strategyPreview.mjs"
import {at,fixture} from "./preview-fixture.mjs"

const active="TRADING_TRANSFERRED_LISTING_ACTIVATED"
const preview=f=>previewStrategies(f.strategies,f.packet,f.now)

function transfer(){
  const f=fixture()
  const q=f.packet.quotes.find(q=>q.symbol==="MBS")
  const peer=f.packet.peers.find(q=>q.symbol==="SHS")
  for(const quote of [q,peer])Object.assign(quote,{status:active,session:"LO_MORNING"})
  const bars=f.strategies.basis.input.series.SHS
  bars.splice(-2,2,null,null)
  const stock=f.board.rows.find(row=>row.symbol==="MBS")
  const board={market:f.board.market,rows:[{...stock,quantity:100,price:q.reference}],cash:0,ready:true}
  const view=()=>intradayView(board,f.packet,f.now)
  return {f,q,peer,bars,view}
}

test("an active transferred listing receives estimates without bridging a foreign-flow gap",()=>{
  const {f,q,view}=transfer()
  Object.assign(q,{price:10400,high:10400,volume:150000,foreign:3e9})
  const v=view()
  assert.equal(v.rows[0].status,"")
  assert.equal(v.reliable,true)
  assert.equal(v.book.nav,1040000)
  assert.deepEqual(v.alerts,[])
  const row=preview(f).rows.MBS
  assert.equal(row.issue,"")
  assert.equal(row.A56.action,"wait")
  assert.equal(row.B63.action,"wait")
})

test("unknown status, halt, non-continuous session and stale prints cannot trigger either engine",()=>{
  const {f,q,view}=transfer()
  const initial={...q}
  for(const patch of [{status:"TRADING_SUSPENSION"},{status:"UNKNOWN"},{status:active+"_PENDING"},
    {status:null},{session:"ATC"},{session:"ENDED"},{time:f.now-91000},{volume:0}]){
    Object.assign(q,initial,patch)
    const v=view()
    assert.ok(v.rows[0].status)
    assert.equal(v.reliable,false)
    assert.deepEqual(v.alerts,[])
    const row=preview(f).rows.MBS
    assert.equal(row.A56.action,"missing")
    assert.equal(row.B63.action,"missing")
  }
})

test("SHS can use Dec 23 to check the reference on Dec 28 only, without backfilling volume",()=>{
  const {f,peer,bars}=transfer()
  const before=structuredClone(bars)
  assert.equal(preview(f).peerCount,35)
  assert.deepEqual(bars,before)
  peer.reference*=1.03
  assert.equal(preview(f).peerCount,34)
  peer.reference=bars.at(-3).c
  peer.status="UNKNOWN"
  assert.equal(preview(f).peerCount,34)
  peer.status=active
  bars[bars.length-3]=null
  assert.equal(preview(f).peerCount,34)
  const next=fixture(at("10:30","2026-12-29"))
  next.strategies.basis.input.series.SHS.splice(-2,2,null,null)
  assert.equal(preview(next).peerCount,34)
})
