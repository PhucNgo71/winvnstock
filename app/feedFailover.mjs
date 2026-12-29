import {marketReader,quoteOffset} from "./marketFeed.mjs"
import {marketClock} from "./intraday.mjs"
import {groups} from "./strategyGroups.mjs"

const positive=n=>Number.isFinite(n)&&n>0
const held=s=>Object.hasOwn(groups,s)
const halted=q=>/SUSPEN|HALT|DEACTIVATED/i.test(q?.status||"")
const valid=(q,date)=>q?.date===date&&positive(q.price)&&positive(q.reference)
const current=(q,clock,now)=>valid(q,clock.date)&&positive(q.time)&&q.time<=now+3000&&
  new Date(q.time+7*3600000).toISOString().slice(0,10)===clock.date&&
  (!clock.active||(now-q.time<=90000&&marketClock(q.time).phase===clock.phase))
const complete=(q,clock,now)=>current(q,clock,now)&&positive(q.volume)&&positive(q.value)&&Number.isFinite(q.foreign)

function needsBackup(data,symbols){
  if(!data)return true
  const clock=marketClock(data.asOf)
  if(!current(data.index,clock,data.asOf))return true
  return symbols.some(s=>{
    const q=data.quotes.find(q=>q.symbol===s)
    return held(s)&&!halted(q)&&!complete(q,clock,data.asOf)
  })
}

// Merge whole observations only. Never splice a foreign figure or execution
// time from another snapshot into a quote. A suspension overrides both feeds.
export function selectFeed(primary,backup,symbols){
  if(!backup)return primary
  const now=backup.asOf,clock=marketClock(now)
  const good=(q,source)=>q?.source===source&&q.time===null&&valid(q,clock.date)&&positive(q.boardAt)&&
    q.boardAt<=now+3000&&now-q.boardAt<=30000
  const original=new Map(primary?.quotes.map(q=>[q.symbol,q]))
  const standby=new Map(backup.quotes.map(q=>[q.symbol,q]))
  const backupSymbols=[]
  const quotes=[]
  for(const symbol of symbols){
    const a=original.get(symbol),b=standby.get(symbol)
    let use=false
    if(held(symbol)&&!halted(a)&&!complete(a,clock,now)&&good(b,"KBS")&&positive(b.volume)&&positive(b.value)){
      const comparable=valid(a,clock.date)&&positive(a.volume)
      const missing=!positive(a?.time)||!positive(a?.value)||(!Number.isFinite(a?.foreign)&&(Number.isFinite(b.foreign)||Number.isFinite(b.foreignVolume)))
      // An old last trade can mean an illiquid stock. Only switch an intact
      // stale row on evidence of more volume, not just a newer HTTP date.
      use=!comparable||b.volume>a.volume||(b.volume===a.volume&&missing&&a.price===b.price)
    }
    if(use){quotes.push(b);backupSymbols.push(symbol)}
    else if(a)quotes.push(a)
  }
  const useIndex=!current(primary?.index,clock,now)&&good(backup.index,"VPS")
  if(!useIndex&&!backupSymbols.length)return primary
  const index=useIndex?backup.index:primary?.index??null
  const mixed=quotes.length>backupSymbols.length||!!(index&&!useIndex)
  // Keep the original server stamp for any retained Vietcap observations.
  return {...(mixed?primary:{}),asOf:mixed?primary.asOf:now,quotes,index,backupSymbols,
    source:[mixed&&"Vietcap",backupSymbols.length&&"KBS",
      (useIndex||quotes.some(q=>q.source==="KBS"&&Number.isFinite(q.foreign)))&&"VPS"].filter(Boolean).join(" + ")}
}

function validate(data,started,expectedOffset){
  const received=Date.now()
  const delta=quoteOffset(data?.asOf,started,received)
  if((expectedOffset!=null&&Math.abs(delta-expectedOffset)>35000)||!Array.isArray(data.quotes)||
    data.quotes.some(q=>typeof q?.symbol!=="string"))throw Error("Bảng giá không hợp lệ")
  return data
}

// The two Vietcap regions share a 6s budget. Leave time for an independent
// KBS request inside the page's 12s deadline. Retry Vietcap on every poll.
export function resilientReader(read=marketReader()){
  let offset=null
  return async function readFeed(key,signal){
    const symbols=key.split(",")
    if(!symbols.some(held))return read(key,signal)
    const started=Date.now()
    const timeout=AbortSignal.timeout(6000)
    let primary=null,backup=null
    try{
      const packet=await read(key,signal?AbortSignal.any([signal,timeout]):timeout)
      primary=validate(packet,started,offset)
    }catch(error){
      if(signal?.aborted||[400,401,403,429].includes(error?.status))throw error
    }
    signal?.throwIfAborted()
    if(needsBackup(primary,symbols)){
      try{
        const res=await fetch("/api/reserve",{cache:"no-store",signal})
        if(res.ok)backup=validate(await res.json(),started,offset)
      }catch{
        signal?.throwIfAborted()
      }
    }
    signal?.throwIfAborted()
    const data=selectFeed(primary,backup,symbols)
    if(!data?.quotes.length)throw Error("Chưa nhận được bảng giá")
    offset=quoteOffset(data.asOf,started,Date.now())
    return data
  }
}
