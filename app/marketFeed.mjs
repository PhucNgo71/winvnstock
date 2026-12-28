import {groups} from "./strategyGroups.mjs"

// Only fail over on a verified, simultaneous 400 for price and index.
// No retry on authorization, throttling, missing trades or a stale print.
export function marketReader(){
  let until=0
  return async function read(key,signal){
    const symbols=key.split(",")
    const eligible=symbols.length>0&&symbols.every(s=>Object.hasOwn(groups,s))
    const options={method:"POST",headers:{"Content-Type":"application/json"},signal,cache:"no-store"}
    if(!eligible||Date.now()>=until){
      const res=await fetch("/api/live",{...options,body:JSON.stringify({symbols})})
      if(res.ok)return res.json()
      if(!eligible||res.status!==502||!(await res.json())?.unavailable)throw Error()
    }
    // The fixed basket accepts no body and returns its own original times.
    const res=await fetch("/api/market",options)
    if(!res.ok){until=0;throw Error()}
    const data=await res.json()
    if(!data.index||!Array.isArray(data.quotes)||!data.quotes.length){until=0;throw Error()}
    if(Date.now()>=until)until=Date.now()+120000
    return {...data,quotes:data.quotes.filter(q=>symbols.includes(q.symbol))}
  }
}
