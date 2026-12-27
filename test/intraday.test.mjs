import assert from "node:assert/strict"
import test from "node:test"
import {intradayView,marketClock} from "../app/intraday.mjs"

const date="2026-12-28"
const at=(hhmm,d=date)=>Date.parse(d+"T"+hhmm+":00+07:00")
const now=at("10:15")
const closeDate="2026-12-25"
const last={date:closeDate,close:10000,adjusted:10000,ref:9900}
const stock={last,price:10000,symbol:"AAA",quantity:500,buyPrice:8000,ma20:9980,ma50:9950,
  units:300,action:"SELL"}
const base={market:{last:{date:closeDate}},rows:[stock],ready:true,nav:6000000,loss:0,
  budget:6000000,cash:1000000,available:1000000,limit:300000,cap:500000,canBuy:false}
function packet(t=now,fields={}) {
  return {asOf:t,index:{date,time:t,price:1502,reference:1500,up:200,down:100},
    quotes:[{date,time:t,symbol:"AAA",price:9900,reference:10000,status:"TRADING_ACTIVATED",session:"CONTINUOUS",
      volume:1e6+(t-now)/100,value:1e10,foreign:-10e6,...fields}]}
}
const run=(t,prev={},fields={},board=base)=>intradayView(board,packet(t,fields),t,prev)

test("VN local time, breaks, holidays, boundary and end-of-day",()=>{
  for(const time of ["09:15","11:29","13:00","14:29"])assert.ok(marketClock(at(time)).active)
  for(const time of ["08:59","09:14","11:30","12:59","14:30","14:45","15:00"])
    assert.equal(marketClock(at(time)).active,false)
  for(const day of ["2026-12-27","2027-01-01"])assert.equal(marketClock(at("10:00",day)).poll,false)
  assert.equal(marketClock(at("08:30")).date,closeDate)
  assert.equal(marketClock(at("14:45")).date,date)
  assert.equal(marketClock(at("10:00","2026-12-27")).date,closeDate)
})
test("live values and weights use current prices without mutating daily data",()=>{
  const v=run(now)
  assert.equal(v.book.nav,5950000)
  assert.equal(v.book.dayGain,-50000)
  assert.equal(v.book.gain,950000)
  assert.equal(v.book.rows[0].currentPct,4950000/5950000*100)
  assert.equal(stock.last.close,10000)
})
test("confirm at the second fresh trade only and keep exactly one active sell",()=>{
  const a=run(now)
  assert.equal(a.alerts.length,0)
  const repeat=run(now+15000,a.checks,{time:now,volume:1e6})
  assert.equal(repeat.alerts.length,0)
  assert.equal(run(now+15000,a.checks,{volume:1e6}).alerts.length,0)
  const b=run(now+30000,repeat.checks)
  assert.equal(b.alerts.length,1)
  assert.equal(b.alerts[0].action,"SELL")
  assert.equal(b.alerts[0].units,300)
  assert.equal(run(now+30000,b.checks).alerts.length,1)
  assert.equal(run(now+45000,b.checks,{foreign:10}).alerts.length,0)
  assert.equal(run(now+45000,b.checks,{price:10000}).alerts.length,0)
  assert.equal(run(now+60000,a.checks).alerts.length,0)
})
test("no fresh signal on stale data, changed basis, halt or previous market phase",()=>{
  const prev=run(now).checks
  const t=now+15000
  for(const patch of [{status:"TRADING_SUSPENSION"},{volume:0},{price:0},{session:"ENDED"},
    {date:closeDate},{reference:10150},{foreign:null},{time:now-120000},{time:t+60000}])
    assert.deepEqual(run(t,prev,patch).checks,{})
  const lost=run(t,prev,{status:"TRADING_SUSPENSION"})
  assert.equal(lost.book.nav,base.nav)
  assert.equal(lost.book.dayGain,null)
  assert.equal(lost.book.partial,true)
  for(const ix of [null,{...packet(t).index,time:t-91000}])
    assert.deepEqual(intradayView(base,{...packet(t),index:ix},t,prev).checks,{})
  assert.equal(intradayView(base,packet(t),t,prev,true).alerts.length,0)
  assert.equal(intradayView(base,packet(t),t+50000,prev).alerts.length,0)
  const open=at("13:00")
  assert.deepEqual(run(open,prev,{time:open-1000}).checks,{})
})
test("buy limited by available cash, tranche, breadth and prior close authorization",()=>{
  const r={...stock,action:"BUY",quantity:0,units:600,confirm:true}
  const board={...base,rows:[r],canBuy:true,nav:1e8,budget:1e8,limit:5e6,cash:1e8,available:1500000,cap:15e6}
  const tick={foreign:10e6,price:10100}
  const a=run(now,{},tick,board)
  const t=now+15000
  const one=run(t,a.checks,tick,board)
  assert.equal(one.alerts[0].action,"BUY")
  assert.equal(one.alerts[0].units,100)
  assert.equal(run(t,a.checks,tick,{...board,available:5e6}).alerts[0].units,200)
  for(const patch of [{available:0},{canBuy:false},{loss:1.6e6},{cap:1e6},{ready:false},{rows:[{...r,confirm:false}]}])
    assert.deepEqual(run(t,a.checks,tick,{...board,...patch}).alerts,[])
  const p=packet(t,tick)
  p.index.up=90
  assert.deepEqual(intradayView(board,p,t,a.checks).alerts,[])
})
test("stop and flag portfolio risk using live NAV",()=>{
  assert.ok(run(now,{}, {price:9350}).risk)
  assert.equal(run(now,{}, {price:9350,time:now-100000}).risk,false)
})
