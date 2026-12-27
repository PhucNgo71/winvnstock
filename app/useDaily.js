"use client";
import {useEffect,useState} from "react";
import {parseReport} from "./report.mjs";
import {withBasis} from "./holdings.mjs";
import {sessionAt,initialAccount,checkAccount,monthlyKey,profileKey,marketSymbol,extendHistory,inspect,restoredPrices,exchangeHalt} from "./dailyEngine.mjs";

const prefix="winvnstock-session-v1-";
function read(key) {try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
export function localSetup() {
  let report=null, account=null, warning="";
  try {
    const data=localStorage.getItem(monthlyKey);
    if(data)report=parseReport(data);
    const snapshot=localStorage.getItem(profileKey);
    if(snapshot){
      const checked=checkAccount(JSON.parse(snapshot));
      account=checkAccount(withBasis(checked,read("ledger-holdings"),report));
      // Keep the original ledger intact. Persist only the previously missing
      // basis fields so that a different monthly report cannot reprice them.
      if(checked.positions.some(p=>!Object.hasOwn(p,"buyPrice"))){
        try {localStorage.setItem(profileKey,JSON.stringify(account))}
        catch {warning="Đã đọc giá vốn cũ nhưng chưa lưu được trên trình duyệt."}
      }
    }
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
  const quotes=[marketSymbol,...account.positions.map(p=>p.symbol)].map(cached).filter(Boolean);
  const blob=new Blob([JSON.stringify({type:"winvnstock-private-v1",account,report,quotes})],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="WinVNstock-theo-doi.json";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
export async function openSetup(file) {
  if(file.size>6*1024*1024)throw Error("Giới hạn 6 MB cho một bản sao.");
  const text=(await file.text()).replace(/^\uFEFF/,"");
  const parsed=JSON.parse(text);
  const full=parsed?.type==="winvnstock-private-v1";
  if(parsed?.type==="winvnstock-prices-v1"){
    const setup=localSetup();
    if(!setup.configured)throw Error("Mở danh mục riêng trước khi bổ sung lịch sử giá.");
    const prices=restoredPrices(parsed.quotes,setup.account);
    if(!prices.length)throw Error("Không tìm thấy chuỗi giá hợp lệ trong danh mục này.");
    restoreQuotes(prices);
    return {...setup,quotesChanged:true};
  }
  const account=full?checkAccount(parsed.account):null;
  const report=full ? (parsed.report?parseReport(JSON.stringify(parsed.report)):null) : parseReport(text);
  const prices=full?restoredPrices(parsed.quotes??[],account):[];
  if((localStorage.getItem(profileKey)||localStorage.getItem(monthlyKey))&&
     !window.confirm(full?"Thay số dư, trọng số phòng thủ và báo cáo đi kèm trên trình duyệt này?":"Chỉ thay báo cáo tháng. Số dư đã xác nhận trong mục Theo phiên vẫn được giữ."))return null;
  if(full){
    const next=saveSetup(withBasis(account,[],report),report);
    restoreQuotes(prices);
    return {...next,quotesChanged:!!prices.length};
  }
  localStorage.setItem(monthlyKey,JSON.stringify(report));
  return localSetup();
}

function restoreQuotes(prices) {
  for(const value of prices){
    const old=cached(value.symbol);
    const end=old?.bars.at(-1)?.date, incoming=value.bars.at(-1).date;
    if(end>incoming)continue;
    if(end===incoming && Date.parse(old.fetchedAt)>=Date.parse(value.fetchedAt)){
      if(old.bars.length>=value.bars.length)continue;
      const joined=extendHistory(value,old);
      if(joined.bars.length>old.bars.length)localStorage.setItem(prefix+value.symbol,JSON.stringify({...joined,imported:true}));
      continue;
    }
    localStorage.setItem(prefix+value.symbol,JSON.stringify(value));
  }
}

function cached(symbol) {
  const r=read(prefix+symbol);
  return r?.symbol===symbol && Array.isArray(r.bars)?r:null;
}
async function loadSymbol(symbol, signal, force, session) {
  const old=cached(symbol);
  const stamp=Date.parse(old?.fetchedAt);
  const complete=old && (!inspect(old,symbol,session).issue ||
    (exchangeHalt(symbol,session,old.bars.at(-1)?.date) && sessionAt(stamp||0).date===session.date));
  const overnight=session.date<session.current && stamp>=Date.parse(session.date+"T18:00:00+07:00");
  if(!force && complete && Number.isFinite(stamp) && stamp<=Date.now() &&
    (Date.now()-stamp<300000 || overnight))return {...old,fromCache:true};
  const fetchQuote=async(recent)=>{
    const url="/api/daily?symbol="+encodeURIComponent(symbol)+(recent?"&recent=1":"");
    const res=await fetch(url,{cache:"no-store",signal});
    if(!res.ok)throw Error();
    const value=await res.json();
    if(value.symbol!==symbol || !Array.isArray(value.bars)||!value.bars.length)throw Error();
    return value;
  };
  try{
    const recent=old?.bars.length>=60 && Date.parse(session.date)-Date.parse(old.bars.at(-1).date)<25*86400000;
    let data=extendHistory(old,await fetchQuote(recent));
    if(recent && (data.bars.length<60 || inspect(data,symbol,session).issue==="Thiếu ngày trong chuỗi 50 phiên")){
      data=await fetchQuote(false);
    }
    const end=data.bars.at(-1).date;
    if(old?.bars.at(-1)?.date>end)throw Error();
    if(!Number.isFinite(Date.parse(data.fetchedAt)) || sessionAt(Date.parse(data.fetchedAt)).date<session.date)throw Error();
    // Do not replace a longer set with a partial download of the same session.
    if(old && end===old.bars.at(-1)?.date && old.bars.length>=50 && data.bars.length<50)throw Error();
    try{localStorage.setItem(prefix+symbol,JSON.stringify(data))}catch{}
    return data;
  }catch{
    return {...(old||{symbol,bars:[]}),error:true};
  }
}

export function useDaily(account,revision) {
  const key=account?[marketSymbol,...account.positions.map(p=>p.symbol)].join(","):"";
  const [session,setSession]=useState(()=>sessionAt());
  const [cycle,setCycle]=useState(0);
  const [manual,setManual]=useState(false);
  const [state,setState]=useState({key:"",feed:{},busy:true,stamp:null});
  useEffect(()=>{
    const check=()=>{
      const next=sessionAt();
      setSession(s=>s.date===next.date&&s.pending===next.pending&&s.current===next.current?s:next);
    };
    const focus=()=>{check();if(document.visibilityState==="visible"){setManual(false);setCycle(n=>n+1)}};
    const timer=setInterval(check,30000);
    const auto=setInterval(()=>{if(document.visibilityState==="visible")focus()},15*60000);
    document.addEventListener("visibilitychange",focus);
    return ()=>{clearInterval(timer);clearInterval(auto);document.removeEventListener("visibilitychange",focus)};
  },[]);
  useEffect(()=>{
    if(!key)return;
    let live=true;
    const ctrl=new AbortController();
    const symbols=key.split(",");
    const feed=Object.fromEntries(symbols.map(symbol=>[symbol,cached(symbol)]));
    setState({key,feed,busy:true,stamp:null,done:0});
    let cursor=0,done=0;
    async function worker(){
      while(live&&cursor<symbols.length){
        const symbol=symbols[cursor++];
        const data=await loadSymbol(symbol,ctrl.signal,manual,session);
        if(!live)return;
        feed[symbol]=data;
        setState({key,feed:{...feed},busy:true,stamp:null,done:++done});
      }
    }
    const timeout=setTimeout(()=>ctrl.abort(),Math.min(240000,45000*Math.ceil(symbols.length/3)));
    Promise.all([worker(),worker(),worker()]).then(()=>{
      clearTimeout(timeout);
      if(live)setState({key,feed:{...feed},busy:false,stamp:new Date(),done});
    });
    return ()=>{live=false;clearTimeout(timeout);ctrl.abort()};
  },[key,session,cycle,manual,revision]);
  return {feed:state.key===key?state.feed:{},session,stamp:state.stamp,
    done:state.done||0,busy:state.busy||state.key!==key,refresh:()=>{setManual(true);setSession(sessionAt());setCycle(n=>n+1)}};
}
