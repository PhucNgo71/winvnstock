import {openDay,sessionAt} from "./dailyEngine.mjs"
import {archive} from "./strategyArchive.mjs"
import {groups,models} from "./strategyGroups.mjs"
import {strategyRules} from "./strategyRules.mjs"

const anchor="2026-12-23" // Both simulations were flat at this close, before the two-session transfer.
const supported=s=>Object.hasOwn(groups,s)
const ms=86400000
const halted=(s,d)=>s==="MBS"&&(d==="2026-12-24"||d==="2026-12-25")
const iso=t=>new Date(t).toISOString().slice(0,10)
const validDay=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(Date.parse(d))===d
function shift(date,count,symbol){
  let t=Date.parse(date)
  while(count>0){
    t+=ms
    if(openDay(new Date(t))&&!halted(symbol,iso(t)))count--
  }
  return iso(t)
}
function calendar(date){
  const result=[]
  for(let t=Date.parse(date);result.length<160;t-=ms)if(openDay(new Date(t)))result.push(iso(t))
  return result.reverse()
}
const historical={}
for(const symbol of Object.keys(groups)){
  const events=archive.events[symbol].flatMap(([model,date,fillDate,share,sell,exit,market])=>[
    {date,model,side:"buy",weight:share*100/7,fillDate,reason:model==="A56"
      ?"Khối ngoại đảo sang mua ròng và giá vượt nền với khối lượng cao"
      :"Vượt nền, CMF dương và ngành mạnh hơn thị trường"},
    {date:sell,model,side:"sell",weight:0,fillDate:exit,reason:market?"VN-Index không vượt MA50":"Giá không vượt MA20"}
  ]).sort((a,b)=>a.date.localeCompare(b.date))
  const history=archive.closes[symbol].map((price,i)=>({date:archive.dates[i],price}))
  historical[symbol]={symbol,history,events}
}
export function archived(symbol,date){
  if(!supported(symbol))return null
  const x=historical[symbol]
  if(date>=archive.dates.at(-1))return x
  const events=x.events.filter(e=>e.date<=date).map(e=>e.fillDate>date?{...e,fillDate:null}:e)
  return {symbol,events,history:x.history.filter(e=>e.date<=date)}
}
export function alignMarket(snapshot,rows){
  const dates=calendar(snapshot.date)
  const byDate=bars=>new Map((bars||[]).map(b=>[b.date,b]))
  const align=s=>{
    const map=byDate(snapshot.series[s])
    return dates.map(d=>map.get(d)??null)
  }
  const index=align("VNINDEX").map(x=>x?.c??null)
  const series=Object.fromEntries(Object.values(groups).flat().map(s=>[s,align(s)]))
  const stocks={}
  for(const {symbol,bars} of rows){
    if(!supported(symbol))continue
    const flows=byDate(bars)
    stocks[symbol]=align(symbol).map(b=>b?{...b,f:flows.get(b.date)?.foreign??null}:null)
  }
  return {dates,index,stocks,groups,series}
}

// Checkpoints record public signals only. A missed or invalid interval cannot
// become a new buy. Three consecutive exit bars after a gap establish flatness.
function checkpointOK(prev,model,date,symbol){
  const traded=d=>validDay(d)&&openDay(new Date(d))&&!halted(symbol,d)
  return prev&&traded(prev.date)&&prev.date>=anchor&&prev.date<date&&Array.isArray(prev.events)&&
    prev.events.every((e,i,a)=>e?.model===model&&traded(e.date)&&e.date>anchor&&e.date<=prev.date&&
      (!i||a[i-1].date<e.date&&a[i-1].fillDate&&a[i-1].fillDate<=e.date)&&
      (i%2?e.side==="sell"&&e.weight===0:e.side==="buy"&&Number.isFinite(e.weight)&&e.weight>0&&e.weight<=50/7)&&
      typeof e.reason==="string"&&(e.fillDate===null||traded(e.fillDate)&&e.fillDate>e.date&&e.fillDate<=prev.date))
}
export function followModel(symbol,model,series,prev){
  const date=series.at(-1).date
  const saved=checkpointOK(prev,model,date,symbol)?prev:null
  const from=saved?.date??anchor
  const events=saved?saved.events.map(e=>({...e})):[]
  let uncertain=series[0].date>shift(from,1,symbol),flatCount=0
  let status=null,checkpoint=saved
  for(const row of series){
    if(row.date<=from||halted(symbol,row.date))continue
    const rule=row[model]
    const last=events.at(-1)
    // Record a model fill only on a subsequent completed close. An early
    // exit stays queued until the shares settle, even if conditions reverse.
    if(!uncertain&&last&&!last.fillDate){
      const available=last.side==="sell"?shift(events.at(-2)?.fillDate||last.date,2):last.date
      if(row.date>=available){
        if(row.price>0)last.fillDate=row.date
        else uncertain=true
      }
    }
    const position=last?.side==="buy"&&last.fillDate
    const pending=last&&!last.fillDate
    if(!pending&&(position?rule.exit:rule.entry)==null)uncertain=true
    if(uncertain){
      flatCount=rule.exit===true&&rule.entry===false?flatCount+1:0
      if(flatCount<3){status=null;continue}
      // Remove the unresolved leg only; do not backfill imaginary sales.
      if(events.at(-1)?.side==="sell"&&!events.at(-1).fillDate)events.pop()
      if(events.at(-1)?.side==="buy")events.pop()
      uncertain=false
      status={action:"wait",weight:0,reason:rule.entryReason}
    }else{
      if(!pending&&(position?rule.exit:rule.entry)){
        const side=position?"sell":"buy"
        events.push({date:row.date,side,model,weight:position?0:rule.weight,
          reason:position?rule.exitReason:rule.entryReason,fillDate:null})
      }
      const e=events.at(-1)
      status=e&&!e.fillDate?{action:e.side,weight:e.weight,reason:e.reason,date:e.date}:
        e?.side==="buy"?{action:"hold",weight:e.weight,reason:rule.exitReason,date:e.date}:
        {action:"wait",weight:0,reason:rule.entryReason}
    }
    if(row.date<date)checkpoint={date:row.date,events:events.map(e=>({...e}))}
  }
  return {events,checkpoint,status}
}
const disabled=reason=>({action:"missing",weight:null,reason})
export function strategyView({snapshot,board,session,stored={},busy=false,error=false}){
  const result={},save={},states={}
  const {date}=session
  const feedOK=snapshot?.date===date&&snapshot.series&&validDay(date)&&Number.isFinite(Date.parse(snapshot.fetchedAt))&&
    sessionAt(Date.parse(snapshot.fetchedAt)).date===date
  const input=feedOK&&!busy&&!error&&!session.pending?alignMarket(snapshot,board.rows):null
  const currentIndex=input?.index.at(-1)
  const marketOK=currentIndex>0&&board.market.last?.date===date&&Math.abs(currentIndex/board.market.last.close-1)<.005
  const rules=input&&strategyRules(input)
  for(const row of board.rows){
    const s=row.symbol
    if(!supported(s))continue
    const base=archived(s,date)
    const slot=result[s]={...base,events:[...base.events],date}
    const signals=rules?.[s],latest=signals?.at(-1)
    const issue=halted(s,date)?"Tạm ngừng giao dịch":session.pending?"Chờ chốt phiên lúc 16h":
      busy?"Đang cập nhật":error||!feedOK?"Chưa xác minh dữ liệu Vietcap":
      board.market.issue||!marketOK?"Chờ xác nhận VN-Index":
      row.issue||row.last?.date!==date||!Number.isFinite(row.last.close)||row.last.close<=0||!latest?.price?"Chờ dữ liệu đúng phiên":
      Math.abs(latest.price/row.last.close-1)>.005?"Giá hai nguồn chưa khớp":
      !(latest.indexMA50>0&&latest.ma20>0)?"Thiếu lịch sử giá":""
    slot.issue=issue
    states[s]={}
    // On resumption only the verified last trading day can seed a preview.
    if(input&&halted(s,date)&&row.last?.date===anchor&&row.last.close>0){
      const price=input.stocks[s]?.find(bar=>bar?.date===anchor)?.c
      if(price>0&&Math.abs(price/row.last.close-1)<=.005){
        for(const model of models)states[s][model]={date:anchor,events:[]}
      }
    }
    if(!issue){
      slot.metrics=latest
      const fresh=input.stocks[s].filter(b=>b&&b.date>archive.dates.at(-1)).map(b=>({date:b.date,price:b.c}))
      if(fresh.length){
        const overlap=input.stocks[s].find(b=>b?.date===base.history.at(-1)?.date)
        const factor=overlap?overlap.c/base.history.at(-1).price:1
        slot.history=base.history.map(x=>({...x,price:Math.round(x.price*factor)})).concat(fresh)
      }
    }
    for(const model of models){
      const prior=stored[s]?.[model]
      if(issue){
        slot[model]=disabled(issue)
        if(checkpointOK(prior,model,date,s))slot.events.push(...prior.events)
        continue
      }
      const {status,events,checkpoint}=followModel(s,model,signals,prior)
      slot[model]=status||disabled("Thiếu dữ liệu để xác minh trạng thái")
      // Keep today's verified state in memory for independent what-if bars.
      // The persisted checkpoint above still ends one session earlier.
      if(status)states[s][model]={date,events}
      slot.events.push(...events)
      if(checkpoint)(save[s]??={})[model]=checkpoint
    }
    slot.events.sort((a,b)=>a.date.localeCompare(b.date)||a.model.localeCompare(b.model))
  }
  return {rows:result,save,basis:marketOK&&!board.market.issue?{input,states}:null}
}
