"use client"
import {useEffect,useRef,useState} from "react"
import {intradayView,marketClock} from "./intraday.mjs"

const idle={key:"",busy:true,data:null,error:false,paused:true}
export function useMarketFeed(key,tape=false,serverOffset=0) {
  const [state,setState]=useState(idle)
  const [revision,refresh]=useState(0)
  const [now,tick]=useState(()=>Date.now())
  const offset=useRef(serverOffset)
  useEffect(()=>{if(tape)offset.current=serverOffset},[tape,serverOffset])
  useEffect(()=>{
    if(!key)return
    let request,stopped=false,next=0,phase="",misses=0
    const run=async()=>{
      if(stopped||document.hidden||request)return
      const time=Date.now()+offset.current
      const c=marketClock(time)
      tick(time)
      const windowKey=c.date+c.phase
      if(windowKey!==phase)misses=0
      const retry=!c.poll&&misses>0&&misses<=2
      if(windowKey===phase&&(!(c.poll||retry)||time<next-250)) return
      phase=windowKey
      next=time+(tape?30000:15000)
      const controller=new AbortController()
      request=controller
      const timeout=setTimeout(()=>controller.abort(),12000)
      setState(old=>({...(old.key===key?old:idle),key,busy:true}))
      try{
        const url=tape?"/api/tape?symbol="+encodeURIComponent(key):"/api/live"
        const options=tape?{}:{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({symbols:key.split(",")})}
        const response=await fetch(url,{...options,signal:controller.signal,cache:"no-store"})
        if(!response.ok)throw Error()
        const data=await response.json()
        if(tape?data.symbol!==key:!Array.isArray(data.quotes)||!Number.isSafeInteger(data.asOf)||data.asOf<=0)throw Error()
        if(!stopped&&request===controller){
          // The quote API stamps the response after fetching both feeds.
          // Tape timestamps are trade times, never a wall clock.
          if(!tape){
            const nextOffset=data.asOf-Date.now()
            next+=nextOffset-offset.current
            offset.current=nextOffset
          }
          // Off-hours the normal poll is paused. Retry incomplete responses
          // twice, then leave the manual refresh available.
          const partial=tape ? !data.bars?.length||!data.tape : !data.index||!data.quotes.length
          misses=partial?misses+1:0
          if(partial&&!c.poll)next=Date.now()+offset.current+5000*misses
          setState({key,busy:false,data,error:false,paused:false})
        }
      }catch{
        if(!stopped&&request===controller){
          misses++
          if(!c.poll)next=Date.now()+offset.current+5000*misses
          setState(old=>({...old,busy:false,error:true,paused:true}))
        }
      }finally{
        clearTimeout(timeout)
        if(!stopped&&request===controller){request=null;tick(Date.now()+offset.current)}
      }
    }
    const visible=()=>{
      phase=""
      request?.abort()
      request=null
      setState(old=>({...old,paused:true}))
      if(!document.hidden)run()
    }
    run()
    const handle=setInterval(run,5000)
    document.addEventListener("visibilitychange",visible)
    return ()=>{
      stopped=true
      clearInterval(handle)
      document.removeEventListener("visibilitychange",visible)
      request?.abort()
    }
  },[key,tape,revision])
  return {...(state.key===key?state:idle),now,serverOffset:offset.current,reload:()=>refresh(n=>n+1)}
}

export function useIntraday(board,busy) {
  const key=board.rows.map(r=>r.symbol).join(",")
  const feed=useMarketFeed(key)
  const last=useRef({})
  const view=intradayView(board,feed.data,feed.now,last.current,busy||feed.paused)
  useEffect(()=>{last.current=view.checks},[view.checks])
  return {...feed,view}
}
