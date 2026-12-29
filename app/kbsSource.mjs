import {marketClock} from "./intraday.mjs"
import {groups} from "./strategyGroups.mjs"

const symbols=Object.keys(groups)
const code=symbols.join(",")
const kbsUrl="https://kbbuddywts.kbsec.com.vn/iis-server/investment/stock/iss"
const vpsUrl="https://bgapidatafeed.vps.com.vn/getliststockdata/"+code
const indexUrl="https://bgapidatafeed.vps.com.vn/getlistindexdetail/10"
const limit=128*1024
const count=n=>Number.isSafeInteger(n)&&n>=0
const positive=n=>count(n)&&n>0
const recent=(ms,now)=>positive(ms)&&ms<=now+3000&&now-ms<=25000

// VPS reports prices and values in thousands of VND, volumes in tens of
// shares. Monetary fields may use scientific notation. Never infer a missing
// value from the number of shares or round a fractional VND into a trade.
function scaled(raw,factor){
  if(typeof raw!=="number"&&(typeof raw!=="string"||!/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)))return null
  const n=Number(raw)*factor
  const rounded=Math.round(n)
  return count(rounded)&&Math.abs(n-rounded)<=Number.EPSILON*Math.abs(n)?rounded:null
}

function foreignValue(kbs,vps,boardAt,now){
  if(!recent(vps?.httpAt,now)||Math.abs(vps.httpAt-boardAt)>3000)return null
  const rows=vps.rows.filter(v=>v?.sym===kbs.SB)
  if(rows.length!==1)return null
  const row=rows[0]
  // Only join simultaneous regular-board snapshots. Truncated odd lots or
  // even one additional fill between calls leave the VND field unavailable.
  if(row.boardId!=="G1"||row.marketId!=="STO"||row.mc!=="10"||
     scaled(row.lastPrice,1000)!==kbs.CP||scaled(row.r,1000)!==kbs.RE||
     scaled(row.highPrice,1000)!==kbs.HI||scaled(row.lowPrice,1000)!==kbs.LO||
     scaled(row.lot,10)!==kbs.TT||scaled(row.fBVol,10)!==kbs.FB||scaled(row.fSVolume,10)!==kbs.FS)return null
  const buy=scaled(row.fBValue,1000),sell=scaled(row.fSValue,1000)
  if(buy===null||sell===null||buy<kbs.LO*kbs.FB||buy>kbs.HI*kbs.FB||
     sell<kbs.LO*kbs.FS||sell>kbs.HI*kbs.FS)return null
  return buy-sell
}

function quotesFor(kbs,vps,now){
  if(!kbs||(kbs.httpAt!==null&&!recent(kbs.httpAt,now)))return []
  const date=marketClock(now).date,day=date.split("-").reverse().join("/")
  const quotes=[]
  for(const symbol of symbols){
    const matches=kbs.rows.filter(row=>row?.SB===symbol)
    if(matches.length!==1)continue
    const row=matches[0]
    if(row.EX!=="HOSE"||row.ST!=="2"||row.MS!=="O"||row.TD!==day||
       typeof row.IT!=="string"||!/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(row.IT))continue
    // TD and IT timestamp the board, not the execution. Never promote the
    // board timestamp, the HTTP Date or the update field t into a print.
    const boardAt=Date.parse(date+"T"+row.IT+"+07:00")
    if(!recent(boardAt,now)||(kbs.httpAt!==null&&Math.abs(kbs.httpAt-boardAt)>3000))continue
    const {CP:price,RE:reference,TT:volume,TV:value,HI:high,LO:low,CL:ceiling,FL:floor,FB,FS}=row
    if(![price,reference,volume,value,high,low,ceiling,floor].every(positive)||
       price<low||price>high||low<floor||high>ceiling||reference<floor||reference>ceiling||
       value<low*volume||value>high*volume)continue
    const foreignVolume=count(FB)&&count(FS)&&FB<=volume&&FS<=volume?FB-FS:null
    const foreign=foreignVolume===null?null:foreignValue(row,vps,boardAt,now)
    quotes.push({symbol,source:"KBS",date,time:null,boardAt,status:null,session:null,
      price,reference,volume,value,high,low,foreign,foreignVolume})
  }
  return quotes
}

// VPS supplies the VN-Index clock without a trading date. Join it only to
// a validated KBS session and a contemporaneous same-day VPS response.
function displayIndex(packet,quote,now){
  const {date}=quote
  if(!recent(packet?.httpAt,now)||Math.abs(packet.httpAt-quote.boardAt)>3000||
     new Date(packet.httpAt+7*3600000).toISOString().slice(0,10)!==date)return null
  const matches=packet.rows.filter(row=>row?.mc==="10")
  if(matches.length!==1)return null
  const {time,status,cIndex:price,oIndex:reference}=matches[0]
  if(status!=="O"||typeof time!=="string"||!/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time)||
     ![price,reference].every(n=>Number.isFinite(n)&&n>0)||Math.abs(price/reference-1)>=.15)return null
  const boardAt=Date.parse(date+"T"+time+"+07:00")
  if(!recent(boardAt,now)||boardAt>now||boardAt>packet.httpAt||
     Math.abs(boardAt-quote.boardAt)>25000)return null
  return {source:"VPS",date,time:null,boardAt,price,reference,up:null,down:null}
}

async function read(url,init,signal,send){
  const res=await send(url,{...init,signal,cache:"no-store",redirect:"error"})
  const date=res.headers.get("date")
  if(!res.ok||Number(res.headers.get("age"))>25||Number(res.headers.get("content-length"))>limit){
    await res.body?.cancel()
    throw Error("Bảng giá không hợp lệ")
  }
  const reader=res.body.getReader(),decoder=new TextDecoder()
  let bytes=0,text=""
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    bytes+=value.byteLength
    if(bytes>limit){await reader.cancel();throw Error("Bảng giá quá lớn")}
    text+=decoder.decode(value,{stream:true})
  }
  const rows=JSON.parse(text+decoder.decode())
  return Array.isArray(rows)?{rows,httpAt:date===null?null:Date.parse(date)}:null
}

export async function fetchKbs(send=fetch,now=Date.now){
  const controller=new AbortController()
  let timer
  // A delayed VPS response cannot block a valid price beyond the shared
  // deadline, including when a transport ignores cancellation.
  const deadline=new Promise(resolve=>{
    timer=setTimeout(()=>{resolve(null);controller.abort()},2100)
  })
  const load=(url,init)=>Promise.race([read(url,init,controller.signal,send),deadline])
  try{
    const [kbs,vps,index]=await Promise.all([
      load(kbsUrl,{method:"POST",headers:{"Content-Type":"application/json","x-lang":"vi",Accept:"application/json"},
        body:JSON.stringify({code})}),
      load(vpsUrl,{method:"GET",headers:{Accept:"application/json"}}).catch(()=>null),
      load(indexUrl,{method:"GET",headers:{Accept:"application/json"}}).catch(()=>null),
    ])
    const asOf=now()
    const quotes=quotesFor(kbs,vps,asOf)
    if(!quotes.length)throw Error("Chưa có bảng giá KBS đúng phiên")
    return {source:"KBS",quotes,index:displayIndex(index,quotes[0],asOf),asOf}
  }finally{
    clearTimeout(timer)
    controller.abort()
  }
}
