"use client"
import {useEffect,useMemo,useState} from "react"
import {groups} from "./strategyGroups.mjs"
import {strategyView} from "./strategyTrack.mjs"

const key="winvnstock-session-models-v1"
function read(){
  try{
    const v=JSON.parse(localStorage.getItem(key))
    if(v&&typeof v==="object"&&!Array.isArray(v))return v
  }catch{}
  return {}
}

export function useStrategies(board,session,busy,stamp){
  const [feed,setFeed]=useState({})
  const enabled=board?.rows.some(r=>Object.hasOwn(groups,r.symbol))||false
  const [attempt,retry]=useState(0)
  useEffect(()=>{
    if(!enabled)return
    const controller=new AbortController()
    let mounted=true
    const timer=setTimeout(()=>controller.abort(),35000)
    const date=session.date
    setFeed({busy:true,date})
    fetch("/api/strategies",{signal:controller.signal,cache:"no-store"}).then(async res=>{
      if(!res.ok)throw Error()
      const snapshot=await res.json()
      if(snapshot.date!==date||!Array.isArray(snapshot.series?.VNINDEX))throw Error()
      if(mounted)setFeed({snapshot,date})
    }).catch(()=>{if(mounted)setFeed({error:true,date})}).finally(()=>clearTimeout(timer))
    return ()=>{mounted=false;clearTimeout(timer);controller.abort()}
  },[enabled,session.date,attempt])
  // Use the daily refresh cycle for later corrections, without coupling the
  // 15-second quote stream to the separate basket requests.
  useEffect(()=>{
    if(stamp&&enabled&&feed.date===session.date&&!feed.busy&&
      (feed.error||+stamp-Date.parse(feed.snapshot?.fetchedAt)>14*60000))retry(n=>n+1)
  },[stamp])
  const loading=busy||!!feed.busy||feed.date!==session.date
  const result=useMemo(()=>{
    if(!enabled)return {rows:{}}
    const params={board,session,busy:loading,stored:read(),error:feed.error}
    try{return strategyView({...params,snapshot:feed.snapshot})}
    catch{return strategyView({...params,stored:{},error:true})}
  },[board,session,enabled,feed,loading])
  useEffect(()=>{
    if(!enabled||loading||!result.save||!Object.keys(result.save).length)return
    try{
      const prior=read()
      for(const [s,models] of Object.entries(result.save)){
        for(const [model,snapshot] of Object.entries(models)){
          if(!(prior[s]?.[model]?.date>snapshot.date))(prior[s]??={})[model]=snapshot
        }
      }
      localStorage.setItem(key,JSON.stringify(prior))
    }catch{}
  },[result,loading,enabled])
  return {rows:result.rows,basis:result.basis,busy:loading,refresh:()=>retry(n=>n+1)}
}
