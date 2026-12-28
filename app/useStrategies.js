"use client"
import {useEffect,useMemo,useState} from "react"
import {groups} from "./strategyGroups.mjs"
import {strategyView} from "./strategyTrack.mjs"
import {fetchStrategyFeed,retryHistory} from "./strategyFeed.mjs"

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
    setFeed(prior=>prior.date===date&&prior.snapshot?{...prior,refreshing:true}:{busy:true,date})
    fetchStrategyFeed(date,controller.signal).then(next=>{
      if(mounted)setFeed(next)
    }).finally(()=>clearTimeout(timer))
    return ()=>{mounted=false;clearTimeout(timer);controller.abort()}
  },[enabled,session.date,attempt])
  useEffect(()=>{
    if(!enabled||feed.date!==session.date||feed.refreshing||!retryHistory(feed))return
    const timer=setInterval(()=>{if(!document.hidden)retry(n=>n+1)},65000)
    return ()=>clearInterval(timer)
  },[feed,enabled,session.date])
  // Use the daily refresh cycle for later corrections, without coupling the
  // 15-second quote stream to the separate basket requests.
  useEffect(()=>{
    if(stamp&&enabled&&feed.date===session.date&&!feed.busy&&!feed.refreshing&&
      (feed.error||+stamp-Date.parse(feed.snapshot?.fetchedAt)>14*60000))retry(n=>n+1)
  },[stamp])
  const loading=busy||!!feed.busy||feed.date!==session.date
  const result=useMemo(()=>{
    if(!enabled)return {rows:{}}
    const params={board,session,busy:loading,stored:read(),error:feed.error}
    try{return strategyView({...params,snapshot:feed.snapshot})}
    catch{return {...strategyView({...params,stored:{},error:true}),invalid:true}}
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
  const issue=loading?"":feed.error?feed.error+" · Tự thử lại sau khoảng 1 phút":
    result.invalid?"Không đọc được dữ liệu mô hình":""
  return {rows:result.rows,basis:result.basis,issue,busy:loading,refresh:()=>retry(n=>n+1)}
}
