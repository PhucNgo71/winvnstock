import assert from "node:assert/strict"
import test from "node:test"
import {openDay,sessionAt} from "../app/dailyEngine.mjs"
import {groups,models} from "../app/strategyGroups.mjs"
import {alignMarket,archived,followModel,strategyView} from "../app/strategyTrack.mjs"

const days=["2026-12-24","2026-12-25","2026-12-28","2026-12-29","2026-12-30","2026-12-31","2027-01-04","2027-01-05"]
function signal(i,entry=false,exit=false,weight=5){
  const rule={entry,exit,weight,entryReason:"in",exitReason:"out"}
  return {date:days[i],price:100,A56:rule,B63:rule}
}
const track=(rows,prev)=>followModel("CTD","A56",rows,prev)

test("flat models wait and do not create exits for an actual holding",()=>{
  const flat=track([signal(0,false,true),signal(1,false,true)])
  assert.deepEqual(flat.events,[])
  assert.equal(flat.status.action,"wait")
  assert.equal(flat.status.weight,0)
  const pending=track([signal(0,true)])
  assert.equal(pending.status.action,"buy")
  assert.equal(pending.status.weight,5)
  assert.equal(pending.events[0].fillDate,null)
  const held=track([signal(0,true),signal(1,true,false,2.5),signal(2,true,false,2.5)])
  assert.equal(held.status.action,"hold")
  assert.equal(held.status.weight,5)
  assert.equal(held.events.length,1)
  assert.equal(held.events[0].fillDate,days[1])
})

test("early exit queues through weekend and T+2 despite another buy signal",()=>{
  const rows=[signal(0,true),signal(1,false,true),signal(2,true),signal(3,false,true)]
  const queued=track(rows.slice(0,3))
  assert.equal(queued.status.action,"sell")
  assert.equal(queued.status.date,days[1])
  assert.equal(queued.status.weight,0)
  assert.equal(queued.events[1].fillDate,null)
  const complete=track(rows)
  assert.equal(complete.status.action,"wait")
  assert.deepEqual(complete.events.map(e=>[e.date,e.side,e.fillDate,e.reason]),[
    [days[0],"buy",days[1],"in"],[days[1],"sell",days[3],"out"]
  ])
  assert.equal(complete.checkpoint.date,days[2])
  assert.equal(complete.checkpoint.events[1].fillDate,null)
  assert.deepEqual(track(rows,queued.checkpoint),complete)
  assert.equal(queued.checkpoint.events[1].fillDate,null)
})

test("an exit filled at close allows a fresh signal, with T+2 skipping New Year",()=>{
  const rows=[signal(0),signal(1),signal(2),signal(3,true),signal(4,false,true),signal(5),signal(6,true)]
  const res=track(rows)
  assert.deepEqual(res.events.map(e=>e.fillDate),[days[4],days[6],null])
  assert.equal(res.status.action,"buy")
  assert.equal(res.status.date,days[6])
})

test("unknown state suppresses signals until three valid flat confirmations",()=>{
  const unknown=[signal(0,true),{...signal(1,null,null),price:null},signal(2,true)]
  assert.equal(track(unknown).status,null)
  const flat=unknown.concat([3,4,5].map(i=>signal(i,false,true)))
  assert.equal(track(flat.slice(0,-1)).status,null)
  const reset=track(flat)
  assert.deepEqual(reset.events,[])
  assert.equal(reset.status.action,"wait")
  const fresh=track([...flat,signal(6,true)])
  assert.deepEqual(fresh.events.map(e=>[e.side,e.date]),[["buy",days[6]]])
  assert.equal(track([signal(2,true)]).status,null)
})

test("checkpoint invalidation isolates models and recomputes the newest close",()=>{
  const forged={date:days[0],events:[{model:"B63",side:"buy",date:days[0],reason:"in",weight:5,fillDate:null}]}
  const rows=[signal(0),signal(1,false,true)]
  assert.deepEqual(track(rows,forged),track(rows))
  const event={...forged.events[0],model:"A56"}
  for(const invalid of [{side:"sell",weight:0},{weight:0},{weight:8},{fillDate:days[0]}]){
    assert.deepEqual(track(rows,{...forged,events:[{...event,...invalid}]}),track(rows))
  }
  const buy=track([signal(0),signal(1,true)])
  assert.deepEqual(buy.checkpoint.events,[])
  assert.deepEqual(track(rows,buy.checkpoint),track(rows))
})

// Public, synthetic market candles only, no browser profile or account data.
function market(symbol="CTD",date=days[2]){
  const dates=[]
  for(let t=Date.parse(date);dates.length<70;t-=86400000){
    const d=new Date(t)
    if(openDay(d))dates.unshift(d.toISOString().slice(0,10))
  }
  const series={
    VNINDEX:dates.map((date,i)=>({date,c:1000+i})),
    [symbol]:dates.map(d=>d===date?{date:d,c:102,h:102,l:101,v:150}:{date:d,c:100,h:100,l:99,v:100})
  }
  for(const [s,peers] of Object.entries(groups))for(const p of peers){
    series[p]=dates.map((date,i)=>({date,c:s===symbol?100+i/2:100,v:100}))
  }
  const fetchedAt=date+"T16:10:00+07:00"
  const session=sessionAt(Date.parse(fetchedAt))
  const stock={symbol,bars:dates.map(d=>({date:d,foreign:d===date?1:-1})),last:{date,close:102}}
  const board={market:{last:{date,close:1069}},rows:[stock,{symbol:"ETF"}]}
  return {snapshot:{date,fetchedAt,series},board,session}
}

test("source rows align by date, leaving gaps null and filtering unsupported and future rows",()=>{
  const {snapshot,board}=market()
  const rows=board.rows
  rows[0].bars.reverse()
  rows[0].bars.splice(1,1)
  snapshot.series.CTD.reverse()
  snapshot.series.CTD.push({date:days[3],c:999})
  snapshot.series.VNINDEX.splice(-3,1)
  snapshot.series[groups.CTD[0]].pop()
  const a=alignMarket(snapshot,rows)
  assert.equal(a.dates.length,160)
  assert.deepEqual(a.dates.slice(-3),days.slice(0,3))
  assert.deepEqual(Object.keys(a.stocks),["CTD"])
  assert.equal(a.stocks.CTD.at(-1).c,102)
  assert.equal(a.stocks.CTD.at(-1).f,1)
  assert.equal(a.stocks.CTD.at(-2).f,null)
  assert.equal(a.index.at(-3),null)
  assert.equal(a.series[groups.CTD[0]].at(-1),null)
})

test("new close schedules both models independently, without account edits or fabricated fills",()=>{
  const props=market()
  const original=structuredClone(props)
  const {rows,save}=strategyView(props)
  assert.deepEqual(original,props)
  assert.deepEqual(Object.keys(rows),["CTD"])
  const view=rows.CTD
  assert.equal(view.issue,"")
  assert.equal(view.A56.action,"buy")
  assert.equal(view.B63.action,"buy")
  assert(Math.abs(view.A56.weight-37.5/7)<1e-9)
  assert(Math.abs(view.B63.weight-50/7)<1e-9)
  assert.equal(view.history.at(-1).date,days[2])
  assert.equal(view.history.at(-1).price,102)
  assert.deepEqual(view.events.slice(-2).map(e=>[e.model,e.side,e.date,e.fillDate]),[
    ["A56","buy",days[2],null],["B63","buy",days[2],null]
  ])
  assert.equal(save.CTD.A56.date,days[1])
  assert.equal(save.CTD.B63.date,days[1])
  assert.deepEqual(strategyView({...props,stored:save}).rows,rows)
  props.board.rows[0].bars.pop()
  const partial=strategyView(props).rows.CTD
  assert.equal(partial.A56.action,"missing")
  assert.equal(partial.B63.action,"buy")
})

test("stale snapshots, pending sessions, stale quotes or insufficient history suppress both models",()=>{
  for(const change of [
    x=>{x.busy=true},
    x=>{x.error=true},
    x=>{x.session.pending=true},
    x=>{x.snapshot=null},
    x=>{x.snapshot.date=days[1]},
    x=>{x.snapshot.fetchedAt=days[2]+"T15:59:59+07:00"},
    x=>{x.board.market.last.close=1000},
    x=>{x.board.rows[0].last.date=days[1]},
    x=>{x.board.rows[0].last.close=110},
    x=>{x.board.rows[0].last.close=undefined},
    x=>{x.snapshot.series.CTD.pop()},
    x=>{x.snapshot.series.CTD=x.snapshot.series.CTD.slice(-15)},
    x=>{x.snapshot.series.VNINDEX=x.snapshot.series.VNINDEX.slice(-30)}
  ]){
    const props=market()
    change(props)
    const view=strategyView(props).rows.CTD
    assert(view.issue)
    for(const model of models){
      assert.equal(view[model].action,"missing")
      assert.equal(view[model].weight,null)
    }
    assert.deepEqual(view.events,archived("CTD",days[2]).events)
  }
})

test("MBS pause blocks actions and resumption does not bridge foreign turns",()=>{
  const paused=strategyView(market("MBS",days[1])).rows.MBS
  assert.match(paused.issue,/Tạm ngừng/)
  assert.equal(paused.A56.action,"missing")
  const open=market("MBS")
  open.snapshot.series.MBS.splice(-3,2)
  const view=strategyView(open).rows.MBS
  assert.equal(view.issue,"")
  assert.equal(view.A56.action,"wait")
  assert.equal(view.B63.action,"buy")
  assert.equal(view.history.at(-2).date,"2026-12-23")
  assert.equal(view.history.at(-1).date,"2026-12-28")
})

test("archived events match completed backtest rounds and plotted trading dates",()=>{
  assert.equal(archived("ETF",days[1]),null)
  const totals={A56:0,B63:0}
  for(const s of Object.keys(groups)){
    const {history,events}=archived(s,days[1])
    const byDate=new Set(history.map(r=>r.date))
    assert.equal(byDate.size,history.length)
    assert(history.every((r,i)=>r.price>0&&(!i||r.date>history[i-1].date)))
    assert.equal(history.at(-1).date,s==="MBS"?"2026-12-23":days[1])
    for(const model of models){
      const marks=events.filter(e=>e.model===model)
      assert.equal(marks.length%2,0)
      for(const [i,e] of marks.entries()){
        assert(byDate.has(e.date)&&byDate.has(e.fillDate))
        assert(e.date<e.fillDate)
        const then=archived(s,e.date).events.find(p=>p.date===e.date&&p.model===model)
        assert.equal(then.fillDate,null)
        assert.equal(e.side,i%2?"sell":"buy")
        if(i%2)assert.equal(e.weight,0)
        else assert(e.weight>0&&e.weight<8)
      }
      totals[model]+=marks.length/2
    }
  }
  assert.deepEqual(totals,{A56:41,B63:37})
})
