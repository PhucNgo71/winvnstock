"use client";
import {useEffect,useState} from "react";
import {parseReport} from "./report.mjs";
import {sessionAt,initialAccount,checkAccount,monthlyKey,profileKey,marketSymbol} from "./dailyEngine.mjs";

const prefix="winvnstock-session-v1-";
function read(key) {try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
export function localSetup() {
  let report=null, account=null, warning="";
  try {
    const data=localStorage.getItem(monthlyKey);
    if(data)report=parseReport(data);
    const snapshot=localStorage.getItem(profileKey);
    if(snapshot)account=checkAccount(JSON.parse(snapshot));
  } catch {warning="Không đọc được dữ liệu đã lưu. Kiểm tra bản sao trước khi lưu lại."}
  return {report,account:account||initialAccount(report),configured:!!account,warning};
}
export function saveSetup(account,report=null) {
  const clean=checkAccount(account);
  if(report)parseReport(JSON.stringify(report));
  const old=localStorage.getItem(profileKey);
  try {
    localStorage.setItem(profileKey,JSON.stringify(clean));
    if(report)localStorage.setItem(monthlyKey,JSON.stringify(report));
  } catch {
    try {
      if(old===null)localStorage.removeItem(profileKey);
      else localStorage.setItem(profileKey,old);
    } catch {}
    throw Error("Không thể lưu. Kiểm tra quyền lưu trữ hoặc dung lượng trình duyệt.");
  }
  return localSetup();
}
export function clearSetup() {
  for (let i=localStorage.length-1;i>=0;i--) {
    const key=localStorage.key(i);
    if(key?.startsWith(prefix)||key===profileKey)localStorage.removeItem(key);
  }
}
export function exportSetup({account,report}) {
  const blob=new Blob([JSON.stringify({type:"winvnstock-private-v1",account,report})],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="WinVNstock-theo-doi.json";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
export async function openSetup(file) {
  if(file.size>6*1024*1024)throw Error("Giới hạn 6 MB cho một bản sao.");
  const text=(await file.text()).replace(/^\uFEFF/,"");
  const parsed=JSON.parse(text);
  const full=parsed?.type==="winvnstock-private-v1";
  const account=full?checkAccount(parsed.account):null;
  const report=full ? (parsed.report?parseReport(JSON.stringify(parsed.report)):null) : parseReport(text);
  if((localStorage.getItem(profileKey)||localStorage.getItem(monthlyKey))&&
     !window.confirm(full?"Thay số dư, trọng số phòng thủ và báo cáo đi kèm trên trình duyệt này?":"Chỉ thay báo cáo tháng. Số dư đã xác nhận trong mục Theo phiên vẫn được giữ."))return null;
  if(full)return saveSetup(account,report);
  localStorage.setItem(monthlyKey,JSON.stringify(report));
  return localSetup();
}

function cached(symbol) {
  const r=read(prefix+symbol);
  return r?.symbol===symbol && Array.isArray(r.bars)?r:null;
}
async function loadSymbol(symbol, signal, force, session) {
  const old=cached(symbol);
  const stamp=Date.parse(old?.fetchedAt);
  if(!force && old && sessionAt(stamp||0).date===session.date &&
    stamp<=Date.now() && Date.now()-stamp<300000)return old;
  try{
    const res=await fetch("/api/daily?symbol="+encodeURIComponent(symbol),{cache:"no-store",signal});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(data.symbol!==symbol || !Array.isArray(data.bars)||!data.bars.length)throw Error();
    const end=data.bars.at(-1).date;
    if(old?.bars.at(-1)?.date>end)throw Error();
    if(sessionAt(Date.parse(data.fetchedAt)).date<session.date)throw Error();
    // Do not replace a longer set with a partial download of the same session.
    if(old && end===old.bars.at(-1)?.date && old.bars.length>=50 && data.bars.length<50)throw Error();
    try{localStorage.setItem(prefix+symbol,JSON.stringify(data))}catch{}
    return data;
  }catch{
    return {...(old||{symbol,bars:[]}),error:true};
  }
}

export function useDaily(account) {
  const key=account?[marketSymbol,...account.positions.map(p=>p.symbol)].join(","):"";
  const [session,setSession]=useState(()=>sessionAt());
  const [cycle,setCycle]=useState(0);
  const [state,setState]=useState({key:"",feed:{},busy:true,stamp:null});
  useEffect(()=>{
    const check=()=>{
      const next=sessionAt();
      setSession(s=>s.date===next.date&&s.pending===next.pending&&s.current===next.current?s:next);
    };
    const focus=()=>{check();if(document.visibilityState==="visible")setCycle(n=>n+1)};
    const timer=setInterval(check,30000);
    const auto=setInterval(()=>{if(document.visibilityState==="visible")setCycle(n=>n+1)},15*60000);
    document.addEventListener("visibilitychange",focus);
    return ()=>{clearInterval(timer);clearInterval(auto);document.removeEventListener("visibilitychange",focus)};
  },[]);
  useEffect(()=>{
    if(!key)return;
    let live=true;
    const ctrl=new AbortController();
    const symbols=key.split(",");
    const feed=Object.fromEntries(symbols.map(symbol=>[symbol,cached(symbol)]));
    setState({key,feed,busy:true,stamp:null});
    let cursor=0;
    async function worker(){
      while(live&&cursor<symbols.length){
        const symbol=symbols[cursor++];
        const data=await loadSymbol(symbol,ctrl.signal,cycle>0,session);
        if(!live)return;
        feed[symbol]=data;
        setState({key,feed:{...feed},busy:true,stamp:null});
      }
    }
    const timeout=setTimeout(()=>ctrl.abort(),40000);
    Promise.all([worker(),worker(),worker()]).then(()=>{
      clearTimeout(timeout);
      if(live)setState({key,feed:{...feed},busy:false,stamp:new Date()});
    });
    return ()=>{live=false;clearTimeout(timeout);ctrl.abort()};
  },[key,session,cycle]);
  return {feed:state.key===key?state.feed:{},session,stamp:state.stamp,
    busy:state.busy||state.key!==key,refresh:()=>{setSession(sessionAt());setCycle(n=>n+1)}};
}
