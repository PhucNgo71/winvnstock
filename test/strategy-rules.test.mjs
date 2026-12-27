import assert from "node:assert/strict"
import test from "node:test"
import {strategyRules} from "../app/strategyRules.mjs"
import {openDay} from "../app/dailyEngine.mjs"

function fixture(symbol="AAA",end="2026-12-23"){
  const dates=[]
  for(let t=Date.parse(end);dates.length<68;t-=86400000){
    const d=new Date(t)
    if(openDay(d))dates.unshift(d.toISOString().slice(0,10))
  }
  const index=dates.map((_,i)=>1000+i)
  const bars=dates.map(()=>({c:100,h:100,l:98,v:100,f:-1}))
  bars[67]={c:102,h:102,l:100,v:150,f:1}
  const groups={},series={}
  for(let j=0;j<7;j++){
    const basket=Array.from({length:5},(_,k)=>"P"+j+k)
    groups[j===0?symbol:"Q"+j]=basket
    for(const p of basket)series[p]=dates.map((_,i)=>({c:j===0?100+i/2:100,v:100}))
  }
  return {dates,index,stocks:{[symbol]:bars},groups,series}
}
const latest=data=>strategyRules(data).AAA.at(-1)

test("both enter on a qualifying breakout and use different scales for the same market regime",()=>{
  const data=fixture(),strong=latest(data)
  assert.equal(strong.A56.entry,true)
  assert.equal(strong.B63.entry,true)
  assert.equal(strong.A56.exit,false)
  assert.equal(strong.B63.exit,false)
  assert(Math.abs(strong.A56.weight-37.5/7)<1e-10)
  assert.equal(strong.B63.weight,50/7)
  assert.equal(strong.cmf,1)
  assert.equal(strong.ma20,100.1)
  data.index[67]=1047
  const medium=latest(data)
  assert(Math.abs(medium.A56.weight-18.75/7)<1e-10)
  assert.equal(medium.B63.weight,25/7)
  data.index[67]=950
  for(const rule of ["A56","B63"]){
    const risk=latest(data)[rule]
    assert.equal(risk.weight,0)
    assert.equal(risk.entry,false)
    assert.equal(risk.exit,true)
    assert.match(risk.exitReason,/VN-Index/)
  }
})

test("A56 needs a real foreign sign reversal, while B63 is independent of foreign data",()=>{
  const data=fixture()
  for(const [f,expected] of [[0,false],[1,false],[null,null],[NaN,null],[-1,true]]){
    data.stocks.AAA[66].f=f
    const row=latest(data)
    assert.equal(row.A56.entry,expected)
    assert.equal(row.B63.entry,true)
  }
  data.stocks.AAA[67].f=0
  assert.equal(latest(data).A56.entry,false)
})

test("breakout compares strict price and volume against previous 20 sessions and limits base width",()=>{
  const data=fixture(),bars=data.stocks.AAA
  bars[67].v=120
  assert.equal(latest(data).breakout,false)
  bars[67].v=121
  assert.equal(latest(data).breakout,true)
  bars[47].l=80
  assert.equal(latest(data).breakout,true)
  bars[47].l=79.99
  assert.equal(latest(data).breakout,false)
  bars[47].l=98
  bars[47].h=102
  assert.equal(latest(data).breakout,false)
  bars[47].h=100
  bars[46].h=999
  assert.equal(latest(data).breakout,true)
})

test("B63 only triggers at the start of a sequence and CMF must be positive",()=>{
  const data=fixture(),bars=data.stocks.AAA
  bars[66]={c:101,h:101,l:100,v:140,f:-1}
  const rows=strategyRules(data).AAA
  assert.equal(rows[66].B63.entry,true)
  assert.equal(rows[67].B63.entry,false)
  assert.equal(rows[67].A56.entry,true)
  bars[66]={c:100,h:100,l:99,v:100,f:-1}
  for(let i=48;i<68;i++)bars[i].l=bars[i].h
  assert.equal(latest(data).cmf,0)
  assert.equal(latest(data).B63.entry,false)
  assert.equal(latest(data).A56.entry,true)
})

test("sector strength is measured against VN-Index, rotation against all seven groups",()=>{
  const data=fixture()
  for(const peer of data.groups.AAA){
    data.series[peer][47].c=140
    data.series[peer][67].v=200
  }
  assert.equal(latest(data).sectorStrong,false)
  assert.equal(latest(data).rotation,true)
  assert.equal(latest(data).B63.entry,false)
  for(const peer of data.groups.AAA)data.series[peer][47].c=100
  for(const peer of data.groups.Q1)data.series[peer][67].v=5000
  assert.equal(latest(data).sectorStrong,true)
  assert.equal(latest(data).rotation,false)
  assert.equal(latest(data).B63.entry,false)
})

test("B63 requires three peers per group with 5 recent and at least 18 prior observations",()=>{
  const data=fixture()
  for(const p of ["P10","P11"])data.series[p][67]=null
  for(const i of [43,44])data.series.P12[i]=null
  assert.equal(latest(data).B63.entry,true)
  data.series.P12[45]=null
  const missing=latest(data)
  assert.equal(missing.marketRatio,null)
  assert.equal(missing.B63.entry,null)
  assert.equal(missing.A56.entry,true)
  data.series.P12[45]={c:100,v:100}
  data.series.P12[63]=null
  assert.equal(latest(data).B63.entry,null)
  data.stocks.AAA[67].v=100
  assert.equal(latest(data).B63.entry,false)
})

test("previous unknown sector state on a breakout cannot create a B63 rising edge",()=>{
  const data=fixture()
  data.stocks.AAA[66]={c:101,h:101,l:100,v:135,f:-1}
  for(const p of ["P00","P01","P02"])data.series[p][62]=null
  const rows=strategyRules(data).AAA
  assert.equal(rows[66].B63.entry,null)
  assert.equal(rows[67].rotation,true)
  assert.equal(rows[67].B63.entry,null)
})

test("equal MA20 triggers both exits independently from missing foreign or peer data",()=>{
  const data=fixture()
  data.series={}
  data.stocks.AAA[67]={c:100,h:100,l:100,v:100,f:null}
  for(const rule of ["A56","B63"]){
    const signal=latest(data)[rule]
    assert.equal(signal.exit,true)
    assert.match(signal.exitReason,/MA20/)
  }
  data.stocks.AAA[59]=null
  assert.equal(latest(data).A56.exit,null)
  assert.equal(latest(data).B63.exit,null)
})

test("reject misaligned series, missing index price and corrupted stock bars",()=>{
  for(const change of [
    x=>{x.stocks.AAA[67].date=x.dates[66]},
    x=>{x.dates[66]=x.dates[67]},
    x=>{x.stocks.AAA.shift()},
    x=>{x.index[20]=null},
    x=>{delete x.index[20]},
    x=>{x.stocks.AAA[67].h=10},
    x=>{x.stocks.AAA[67].v=0}
  ]){
    const data=fixture()
    change(data)
    const row=latest(data)
    for(const rule of ["A56","B63"]){
      assert.equal(row[rule].entry,null)
      assert.equal(row[rule].exit,null)
      assert.equal(row[rule].weight,null)
    }
  }
})

test("MBS transfer ignores placeholder bars, retains prior B63 condition and blocks foreign gap",()=>{
  const data=fixture("MBS","2026-12-28"),bars=data.stocks.MBS
  assert.deepEqual(data.dates.slice(-4),["2026-12-23","2026-12-24","2026-12-25","2026-12-28"])
  bars[64]={c:101,h:101,l:100,v:140,f:-1}
  bars[65]=null
  bars[66]={c:500,h:500,l:500,v:100,f:-1}
  const rows=strategyRules(data).MBS
  assert.equal(rows[64].B63.entry,true)
  assert.equal(rows[65].B63.entry,null)
  assert.equal(rows[66].A56.exit,null)
  assert.equal(rows[67].ma20,100.15)
  assert.equal(rows[67].breakout,true)
  assert.equal(rows[67].B63.entry,false)
  assert.equal(rows[67].A56.entry,false)
  bars[64].v=100
  assert.equal(strategyRules(data).MBS[67].B63.entry,true)
})
