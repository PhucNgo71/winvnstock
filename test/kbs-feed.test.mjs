import assert from "node:assert/strict"
import test from "node:test"
import {fetchKbs} from "../app/kbsSource.mjs"

const symbols=["CTD","MBS","MSN","PAN","REE","TCB","VSC"]
const boardAt=Date.parse("2026-12-29T10:16:07+07:00")
const now=()=>boardAt+1100
const kbs={SB:"CTD",EX:"HOSE",ST:"2",MS:"O",TD:"29/12/2026",IT:"10:16:07",t:boardAt-4500,
  CP:66000,RE:65500,HI:67000,LO:65000,CL:70000,FL:61000,TT:50400,TV:3321290000,FB:15310,FS:12000}
const vps={sym:"CTD",boardId:"G1",marketId:"STO",mc:"10",lastPrice:66,r:65.5,highPrice:"67.0",
  lowPrice:"65.0",lot:5040,fBVol:"1531",fSVolume:"1200",fBValue:"1.006803E6",fSValue:"790080.0"}
const response=(rows,at=boardAt)=>Response.json(rows,{headers:at===null?{}:{Date:new Date(at).toUTCString()}})
const index={mc:"10",time:"10:16:05",status:"O",cIndex:1559.78,oIndex:1556.94}
const read=(a,b,c=response([]))=>fetchKbs(async url=>url.includes("kbsec.com.vn")?a:
  url.includes("/getlistindexdetail/")?c:b,now)

test("KBS and VPS request only the seven symbols in parallel and preserve board time, shares and VND",async()=>{
  const calls=[]
  const packet=await fetchKbs(async(url,options)=>{
    calls.push({url,options})
    if(url.includes("kbsec.com.vn"))return response([...symbols.map(SB=>({...kbs,SB})),{...kbs,SB:"VIC"}],boardAt-1000)
    return response(symbols.map(sym=>({...vps,sym})).reverse())
  },now)
  assert.equal(calls.length,3)
  assert.equal(calls[0].options.method,"POST")
  assert.deepEqual(JSON.parse(calls[0].options.body),{code:symbols.join(",")})
  assert.equal(calls[1].options.method,"GET")
  assert.ok(calls[1].url.endsWith("/getliststockdata/"+symbols.join(",")))
  assert.equal(calls[1].options.signal,calls[0].options.signal)
  assert.ok(calls[2].url.endsWith("/getlistindexdetail/10"))
  assert.equal(calls[2].options.signal,calls[0].options.signal)
  for(const {options} of calls){
    assert.equal(options.cache,"no-store")
    assert.equal(options.redirect,"error")
  }
  assert.equal(packet.source,"KBS")
  assert.equal(packet.index,null)
  assert.equal(packet.asOf,now())
  assert.deepEqual(packet.quotes,symbols.map(symbol=>({
    symbol,source:"KBS",date:"2026-12-29",time:null,boardAt,status:null,session:null,
    price:66000,reference:65500,high:67000,low:65000,volume:50400,value:3321290000,
    foreign:216723000,foreignVolume:3310,
  })))
})

test("VPS index uses KBS session date and an independently verified board clock, never an execution",async()=>{
  const packet=await read(response([kbs]),response([vps]),response([index]))
  assert.deepEqual(packet.index,{source:"VPS",date:"2026-12-29",time:null,boardAt:boardAt-2000,
    price:1559.78,reference:1556.94,up:null,down:null})
  const badRows=[{mc:"02"},{time:"10:15:41"},{time:"10:16:09"},{time:"10:16"},{time:null},
    {status:"H"},{cIndex:15000},{oIndex:0},{cIndex:"1559"},{cIndex:null}]
  for(const bad of [...badRows.map(patch=>response([{...index,...patch}])),response([index,index]),
    response([index],null),response([index],boardAt-8000),response([index],boardAt-86400000),
    new Response(null,{status:403})]){
    const data=await read(response([kbs]),response([vps]),bad)
    assert.equal(data.index,null)
    assert.equal(data.quotes[0].foreign,216723000)
  }
})

test("KBS rejects invalid sessions, stale data, crossed price ranges, wrong units and duplicate symbols",async()=>{
  for(const patch of [{TD:"28/12/2026"},{IT:"10:15:00"},{IT:"10:16:24"},{IT:"10:16"},{IT:null},
    {EX:"HNX"},{MS:"H"},{ST:"1"},{SB:"VIC"},{CP:66},{RE:0},{LO:66500},{HI:65900},
    {CL:65600},{FL:66500},{TT:0},{TV:3321290},{TV:3421290000}]){
    await assert.rejects(read(response([{...kbs,...patch}]),response([vps])))
  }
  for(const bad of [response([kbs,kbs]),response([kbs],boardAt-40000),response([kbs],boardAt+12000),
    response([kbs],boardAt-8000),new Response("bad data"),new Response(null,{status:429}),
    Response.json([kbs],{headers:{Age:"26"}}),response([{...kbs,data:"X".repeat(130*1024)}])]){
    await assert.rejects(read(bad,response([vps])))
  }
})

test("missing or unmatched VPS data never changes valid KBS prices or manufactures foreign money",async()=>{
  for(const patch of [{sym:"MBS"},{boardId:"G2"},{marketId:"STX"},{mc:"02"},{lot:5041},{lastPrice:66.1},
    {r:65.4},{highPrice:"66"},{lowPrice:"60"},{fBVol:"1530"},{fSVolume:"1201"},{fSValue:null},
    {fBValue:""},{fBValue:"1.0"},{fBValue:"99e18"},{fSValue:"790080000"},{fBValue:"1.0068031E6abc"}]){
    const {quotes:[q]}=await read(response([kbs]),response([{...vps,...patch}]))
    assert.equal(q.foreign,null)
    assert.equal(q.foreignVolume,3310)
    assert.equal(q.price,66000)
  }
  for(const bad of [response([vps,vps]),response([vps],null),response([vps],boardAt-4000),
    new Response(null,{status:503}),new Response("bad json"),response([{...vps,data:"X".repeat(130*1024)}])]){
    const {quotes:[q]}=await read(response([kbs],null),bad)
    assert.equal(q.foreign,null)
    assert.equal(q.boardAt,boardAt)
  }
})

test("foreign volume stays separate from VND, including zero, negative, odd lots and missing values",async()=>{
  const kb={...kbs,FB:0}
  const vp={...vps,fBVol:"0",fBValue:"0.0"}
  for(const [FB,FS,foreignVolume,foreign] of [[0,12000,-12000,-790080000],[3,12000,-11997,null],
    [null,12000,null,null],[0,52000,null,null],[0,0,0,0]]){
    const data=await read(response([{...kb,FB,FS}]),response([FS===0?{...vp,fSVolume:"0",fSValue:"0.0"}:vp]))
    assert.equal(data.quotes[0].foreignVolume,foreignVolume)
    assert.equal(data.quotes[0].foreign,foreign)
  }
})

test("a stalled VPS call is cancelled within 2.2 seconds and preserves completed KBS quotes",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]})
  let signal
  const data=fetchKbs(async(url,init)=>{
    if(url.includes("kbsec.com.vn"))return response([kbs])
    signal=init.signal
    return new Promise(()=>{})
  },now)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(signal.aborted,false)
  t.mock.timers.tick(2200)
  assert.equal(signal.aborted,true)
  const {quotes:[q]}=await data
  assert.equal(q.foreign,null)
  assert.equal(q.foreignVolume,3310)
})
