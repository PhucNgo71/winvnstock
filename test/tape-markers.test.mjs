import assert from "node:assert/strict"
import test from "node:test"
import {normalizeTape} from "../app/tapeSource.mjs"

const start=Date.parse("2026-12-25T10:00:00+07:00")
const time=seconds=>start+seconds*1000
const bar=seconds=>({
  symbol:"AAA",t:seconds.map(s=>time(s)/1000),c:seconds.map(()=>10000),v:seconds.map(()=>1000)
})
const trade=(second,side,volume=1,price=10000)=>({
  symbol:"AAA",truncTime:String(time(second)/1000),matchType:side,matchPrice:price,matchVol:volume
})
const result=(trades,seconds=[0],at=120)=>normalizeTape("AAA",[bar(seconds)],trades,time(at))

test("markers are ordered and use value by minute including unknowns, with an inclusive 60% threshold",()=>{
  const trades=[trade(62,"s",2,15000),trade(67,"b"),trade(68,"b"),
    trade(1,"b",4),trade(59,"b",2),trade(33,"s",1),trade(42,"unknown",3)]
  const data=result(trades,[60,0])
  assert.deepEqual(data.markers,[
    {time:start,side:"buy",value:60000,total:100000,count:4,classified:3},
    {time:time(60),side:"sell",value:30000,total:50000,count:3,classified:3}
  ])
  assert.deepEqual(data.bars[0],{time:start,price:10000,volume:1000})
  assert.deepEqual(data.tape,{start:time(1),end:time(68),count:7,buy:80000,sell:40000,unknown:30000})
})

test("unknown values dilute the percentage and never count as classified prints",()=>{
  const buy=[trade(3,"b",500),trade(4,"b",99)]
  assert.deepEqual(result([...buy,trade(5,"s"),trade(6,"?",400)]).markers,[])
  assert.deepEqual(result([...buy,trade(6,undefined)]).markers,[])
  assert.deepEqual(result([trade(2,"s",2),trade(5,"b"),trade(6,"b")]).markers,[])
})

test("skip open minutes, unmatched prints, other dates and partial feed outages",()=>{
  const trades=[trade(5,"s"),trade(40,"s"),trade(59,"s")]
  assert.deepEqual(result(trades,[0],59.999).markers,[])
  assert.equal(result(trades,[0],60).markers.length,1)
  assert.deepEqual(result(trades,[60]).markers,[])
  assert.deepEqual(result(trades,[-86400]).markers,[])
  assert.deepEqual(result(trades,[]).markers,[])
  assert.deepEqual(result(null).markers,[])
})

test("only the last 100 valid, distinct prints can contribute, including a partial oldest minute",()=>{
  const old=[trade(1,"s",1500),trade(2,"b"),trade(3,"b"),trade(4,"b")]
  const recent=Array.from({length:97},()=>trade(60,"unknown"))
  assert.equal(result([...old,...recent]).markers[0].value,30000)
  assert.deepEqual(result([...old,...recent,trade(61,"s")]).markers,[])
  const one={...trade(5,"b"),id:5}
  assert.deepEqual(result([one,one,trade(6,"b"),trade(7,"b",0),{...one,symbol:"BBB",id:6}]).markers,[])
})
