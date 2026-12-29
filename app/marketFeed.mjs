import {groups} from "./strategyGroups.mjs"
import {trackingFunds} from "./dailyEngine.mjs"

// The account includes watch-only funds. Both the reader and the
// parameter-free backup endpoint must use exactly the same public universe.
export const marketBasket=Object.freeze([...new Set([...Object.keys(groups),...trackingFunds])])

// Browser suspension can delay the timeout callback as well as the response.
// Never let a packet from before sleep wind the market clock back overnight.
export function quoteOffset(asOf,started,received){
  if(!Number.isSafeInteger(asOf)||asOf<=0||received-started>12000||received<started||
      Math.abs(asOf-received)>300000)throw Error("Bảng giá quá hạn")
  return asOf-received
}

// Only fail over on a verified, simultaneous 400 for price and index.
// No retry on authorization, throttling, missing trades or a stale print.
export function marketReader(){
  let until=0
  return async function read(key,signal){
    const symbols=key.split(",")
    const eligible=symbols.length>0&&symbols.every(s=>marketBasket.includes(s))
    const options={method:"POST",headers:{"Content-Type":"application/json"},signal,cache:"no-store"}
    if(!eligible||Date.now()>=until){
      const res=await fetch("/api/live",{...options,body:JSON.stringify({symbols})})
      if(res.ok)return res.json()
      if(!eligible||res.status!==502||!(await res.json())?.unavailable)throw Object.assign(Error(),{status:res.status})
    }
    // The fixed basket accepts no body and returns its own original times.
    try{
      const res=await fetch("/api/market",options)
      if(!res.ok)throw Object.assign(Error(),{status:res.status})
      const data=await res.json()
      const quotes=data?.quotes?.filter(q=>symbols.includes(q.symbol))
      if(!data?.index||!quotes?.length||!Number.isSafeInteger(data.asOf))throw Error()
      if(Date.now()>=until)until=Date.now()+120000
      return {...data,quotes,backup:true}
    }catch(error){
      until=0
      throw error
    }
  }
}
