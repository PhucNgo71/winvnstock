import {groups} from "../app/strategyGroups.mjs"
import {openDay,sessionAt} from "../app/dailyEngine.mjs"
import {strategyView} from "../app/strategyTrack.mjs"

export const tickers=Object.keys(groups)
export const at=(time="10:30",date="2026-12-28")=>Date.parse(date+"T"+time+":00+07:00")

// Simulated prices only. CTD's basket leads and CTD breaks out on Dec 28.
export function fixture(now=at()){
  const session={...sessionAt(now),pending:false}
  const date=session.current
  const dates=[]
  for(let t=Date.parse(session.date);dates.length<75;t-=86400000){
    const d=new Date(t)
    if(openDay(d))dates.unshift(d.toISOString().slice(0,10))
  }
  const series={VNINDEX:dates.map((date,i)=>({date,c:1000+i}))}
  const peers=Object.values(groups).flat()
  for(const symbol of [...tickers,...peers]){
    series[symbol]=dates.filter(d=>!(symbol==="MBS"&&["2026-12-24","2026-12-25"].includes(d)))
      .map((date,i)=>{
        const breakout=symbol==="CTD"&&date==="2026-12-28"
        const c=breakout?10400:groups.CTD.includes(symbol)?10000+40*i:10000
        return {date,c,h:c,l:c-100,v:breakout?145000:100000}
      })
  }
  const fetchedAt=session.date+"T18:00:00+07:00"
  const snapshot={date:session.date,series,fetchedAt}
  const daily=symbol=>{
    const bars=series[symbol].map(r=>({date:r.date,close:r.c,adjusted:r.c,ref:r.c,
      volume:r.v||100000,foreign:symbol==="CTD"&&r.date==="2026-12-28"?2:-1}))
    return {symbol,bars,last:bars.at(-1),fetchedAt,source:"CafeF"}
  }
  const board={market:daily("VNINDEX"),rows:tickers.map(daily)}
  const quote=symbol=>{
    const reference=series[symbol].at(-1).c
    const price=symbol==="CTD"?(date==="2026-12-28"?10400:9900):reference
    const volume=symbol==="CTD"?145000:100000
    return {symbol,date,time:now,price,high:Math.max(price,reference),low:Math.min(reference,price)-100,
      reference,volume,value:price*volume,foreign:2e9,session:"CONTINUOUS",status:"TRADING_ACTIVATED"}
  }
  const packet={asOf:now,quotes:tickers.map(quote),peers:peers.map(quote),
    index:{date,time:now,price:1075,reference:1074,up:200,down:100}}
  const strategies=strategyView({snapshot,board,session})
  return {packet,strategies,session,board,snapshot,now}
}
