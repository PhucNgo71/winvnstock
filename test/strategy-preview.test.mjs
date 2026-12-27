import assert from "node:assert/strict"
import test from "node:test"
import {at,fixture,tickers} from "./preview-fixture.mjs"
import {previewStrategies} from "../app/strategyPreview.mjs"
import {strategyView} from "../app/strategyTrack.mjs"
import {models} from "../app/strategyGroups.mjs"
import {comparison} from "../app/strategyAllocation.mjs"
import {marketClock} from "../app/intraday.mjs"

const read=(f,now=f.now,paused=false)=>previewStrategies(f.strategies,f.packet,now,paused)
const actions=slot=>models.map(m=>slot[m].action)
const unavailable=slot=>assert.deepEqual(actions(slot),["missing","missing"])

test("both provisional entries meet exactly the daily rules for all seven instruments, without writes",()=>{
  const f=fixture()
  const before=structuredClone(f)
  const live=read(f)
  assert.equal(live.peerCount,35)
  assert.deepEqual(Object.keys(live.rows),tickers)
  assert.deepEqual(actions(live.rows.CTD),["buy","buy"])
  assert(Math.abs(live.rows.CTD.A56.weight-37.5/7)<1e-10)
  assert.equal(live.rows.CTD.B63.weight,50/7)
  assert.equal(live.rows.CTD.foreign,2)
  assert.deepEqual(actions(live.rows.MBS),["wait","wait"])
  assert.equal(live.rows.CTD.time,f.now)
  assert.deepEqual(f,before)
  const {snapshot,session,board}=f
  const date=session.current
  for(const q of f.packet.quotes.concat(f.packet.peers)){
    snapshot.series[q.symbol].push({date,c:q.price,l:q.low,h:q.high,v:q.volume})
    const row=board.rows.find(r=>r.symbol===q.symbol)
    if(row){
      row.last={date,close:q.price,foreign:q.foreign/1e9}
      row.bars.push(row.last)
    }
  }
  board.market.last={date,close:f.packet.index.price}
  snapshot.series.VNINDEX.push({date,c:f.packet.index.price})
  snapshot.date=date
  snapshot.fetchedAt=date+"T16:01:00+07:00"
  const daily=strategyView({snapshot,session:{...session,date},board})
  for(const s of tickers)for(const id of models){
    assert.equal(live.rows[s][id].action,daily.rows[s][id].action)
    assert.equal(live.rows[s][id].weight,daily.rows[s][id].weight)
  }
})

test("a print can remove a provisional signal; no volume projection, sticky edge, or synthetic sale",()=>{
  const f=fixture(),q=f.packet.quotes[0]
  assert.deepEqual(actions(read(f).rows.CTD),["buy","buy"])
  q.volume=120000
  assert.deepEqual(actions(read(f).rows.CTD),["wait","wait"])
  q.volume=120001
  q.foreign=-1e8
  assert.deepEqual(actions(read(f).rows.CTD),["wait","buy"])
  q.foreign=0
  assert.deepEqual(actions(read(f).rows.CTD),["wait","buy"])
  q.foreign=null
  assert.deepEqual(actions(read(f).rows.CTD),["missing","buy"])
  q.foreign=1
  q.price=10000
  assert.deepEqual(actions(read(f).rows.CTD),["wait","wait"])
  q.price=10400
  f.packet.index.price=1025
  assert.deepEqual(actions(read(f).rows.CTD),["wait","wait"])
  f.packet.index.price=1075
  assert.deepEqual(actions(read(f).rows.CTD),["buy","buy"])
})

test("unavailable or stale industry data blocks B63 entries independently, not valid exits",()=>{
  const f=fixture()
  for(const q of f.packet.peers.slice(0,3))q.time-=91000
  assert.deepEqual(actions(read(f).rows.CTD),["buy","missing"])
  f.packet.peers=[]
  assert.deepEqual(actions(read(f).rows.CTD),["buy","missing"])
  const sell=fixture(at("10:25","2026-12-29"))
  sell.packet.peers=[]
  sell.packet.quotes[0].foreign=null
  const prior=structuredClone(sell.strategies)
  assert.deepEqual(actions(prior.rows.CTD),["buy","buy"])
  assert.deepEqual(actions(read(sell).rows.CTD),["sell","sell"])
  assert.equal(read(sell).rows.CTD.B63.weight,0)
  sell.packet.quotes[0].price=10400
  assert.deepEqual(actions(read(sell).rows.CTD),["hold","hold"])
  assert.deepEqual(sell.strategies,prior)
})

test("queued exits are not re-announced as new sell signals the next morning",()=>{
  const f=fixture(at("10:00","2026-12-30"))
  assert.deepEqual(actions(f.strategies.rows.CTD),["sell","sell"])
  const row=read(f).rows.CTD
  for(const id of models){
    assert.equal(row[id].action,"wait")
    assert.equal(row[id].pending,true)
  }
})

test("late or mismatched inputs, connection failures and invalid prices never trigger a trade",()=>{
  const f=fixture()
  for(const patch of [{time:f.now-91000},{time:f.now+4000},{date:"2026-12-25"},{low:null},{high:10000},
    {price:null},{status:"TRADING_SUSPENSION"},{session:"CLOSED"},{reference:9500},{volume:0}]){
    const clone=structuredClone(f)
    Object.assign(clone.packet.quotes[0],patch)
    unavailable(read(clone).rows.CTD)
    assert.deepEqual(actions(read(clone).rows.REE),["wait","wait"])
  }
  unavailable(read(f,f.now,true).rows.CTD)
  unavailable(read(f,f.now+36000).rows.CTD)
  for(const patch of [{index:null},{index:{...f.packet.index,time:f.now-91000}},
    {index:{...f.packet.index,reference:950}},{asOf:f.now+10000},{quotes:[]}]){
    unavailable(read({...f,packet:{...f.packet,...patch}}).rows.CTD)
  }
  unavailable(read({...f,strategies:{...f.strategies,busy:true}}).rows.CTD)
  unavailable(read({...f,strategies:{...f.strategies,basis:null}}).rows.CTD)
})

test("wait for ATO, freeze only near break, require a new print at 13h, drop preview from 16h",()=>{
  const f=fixture(at("11:30")-5000)
  for(const n of [at("08:59"),at("10:30","2026-12-27"),at("16:00"),at("20:00")])assert.equal(read(f,n),null)
  unavailable(read(f,at("09:05")).rows.CTD)
  assert.equal(read(f,at("12:15")).active,false)
  assert.deepEqual(actions(read(f,at("12:15")).rows.CTD),["buy","buy"])
  unavailable(read(f,at("13:00")).rows.CTD)
  unavailable(read(f,at("14:30")).rows.CTD)
  const pm=fixture(at("14:30")-15000)
  assert.deepEqual(actions(read(pm,at("14:35")).rows.CTD),["buy","buy"])
  unavailable(read(pm,at("14:46")).rows.CTD)
  const atc=fixture(at("14:45")+1000)
  atc.packet.quotes[0].session="ENDED"
  assert.deepEqual(actions(read(atc,at("15:59")).rows.CTD),["buy","buy"])
  assert.equal(read(atc,at("16:00")),null)
})

test("resumption needs the last pre-transfer close, and never bridges the foreign-flow gap",()=>{
  const f=fixture()
  const mbs=f.packet.quotes.find(q=>q.symbol==="MBS")
  Object.assign(mbs,{price:10500,high:10500,volume:150000})
  assert.equal(read(f).rows.MBS.A56.action,"wait")
  f.board.rows.find(r=>r.symbol==="MBS").last.close=9000
  f.strategies=strategyView(f)
  unavailable(read(f).rows.MBS)
})

test("post-auction weight gaps require the exact same frozen quote on every holding",()=>{
  const f=fixture(at("14:45")+1000)
  const now=at("15:30")
  const preview=read(f,now)
  const view={clock:marketClock(now),book:{nav:1e6},
    rows:f.packet.quotes.map(q=>({symbol:q.symbol,quantity:1,currentPct:10,quote:q}))}
  const calc=()=>comparison(view,{rows:[],ready:false},preview)
  assert.equal(calc().valid,true)
  assert.equal(calc().rows[0].diff.A56,4.64)
  view.rows.at(-1).quote.time-=1000
  assert.equal(calc().valid,false)
  assert.deepEqual(calc().rows[0].diff,{})
})
