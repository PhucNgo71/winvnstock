import {sessionAt} from "./dailyEngine.mjs"
import {marketClock} from "./intraday.mjs"
import {groups} from "./strategyGroups.mjs"

const universe=Object.keys(groups)
const boardUrl="https://iboard-query.ssi.com.vn/stock/exchange/HOSE"
const indexUrl="https://iboard-api.ssi.com.vn/statistics/charts/history?resolution=1D&symbol=VNINDEX"
const positive=n=>Number.isSafeInteger(n)&&n>0
const count=n=>Number.isSafeInteger(n)&&n>=0
const dateOf=t=>Number.isSafeInteger(t)&&t>0&&t<4e12?new Date(t+7*3600000).toISOString().slice(0,10):null
const recent=(boardAt,now)=>positive(boardAt)&&now-boardAt<=25000&&boardAt<=now+3000

// SSI publishes an exchange trading date but no execution timestamp on this
// board. The HTTP Date describes the response only. Never use sessionStart,
// expectedLastUpdate or the time of the HTTP response as a trade.
export function ssiQuotes(rows,boardAt,now){
  if(!Array.isArray(rows)||!recent(boardAt,now))return []
  const date=marketClock(now).date
  const quotes=[]
  for(const symbol of universe){
    const matches=rows.filter(r=>r?.stockSymbol===symbol&&r.boardId==="MAIN")
    if(matches.length!==1)continue
    const row=matches[0]
    if(row.exchange!=="hose"||row.tradingCurrencyISOCode!=="VND"||row.tradingDate!==date.replaceAll("-","")||
        row.permaHalt!==false||row.isPreSessionPrice!==false||row.tradingStatus!=="N"||row.adminStatus!=="NRM")continue
    const {matchedPrice:price,refPrice:reference,nmTotalTradedQty:volume,nmTotalTradedValue:value,
      highest:high,lowest:low,ceiling,floor,buyForeignValue:buy,sellForeignValue:sell,
      stockBUVol:bu,stockSDVol:sd}=row
    // Whole shares and VND, without scaling. Reject unit errors and crossed
    // ranges rather than substituting a calculated approximation of turnover.
    if(![price,reference,volume,value,high,low,ceiling,floor].every(positive)||
        low>price||high<price||low<floor||high>ceiling||reference<floor||reference>ceiling||
        value<low*volume||value>high*volume)continue
    const sides=count(bu)&&count(sd)&&bu+sd===volume
    quotes.push({symbol,source:"SSI",date,time:null,boardAt,status:null,session:null,
      price,reference,volume,value,high,low,foreign:count(buy)&&count(sell)?buy-sell:null,
      buyVolume:sides?bu:null,sellVolume:sides?sd:null})
  }
  return quotes
}

function ssiIndex(result,now){
  if(!result||!recent(result.boardAt,now))return null
  const {t,c,s}=result.data||{}
  if(s!=="ok"||!Array.isArray(t)||!Array.isArray(c)||t.length!==c.length||t.length<2)return null
  const date=marketClock(now).date
  const previous=sessionAt(Date.parse(date+"T10:00:00+07:00")).date
  if(dateOf(t.at(-1)*1000)!==date||dateOf(t.at(-2)*1000)!==previous)return null
  const price=c.at(-1),reference=c.at(-2)
  if(![price,reference].every(n=>Number.isFinite(n)&&n>0)||Math.abs(price/reference-1)>=.15)return null
  return {source:"SSI",date,time:null,boardAt:result.boardAt,price,reference,up:null,down:null}
}

async function read(url,limit,signal,send){
  const res=await send(url,{cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal})
  const boardAt=Date.parse(res.headers.get("date"))
  if(!res.ok||!boardAt||Number(res.headers.get("content-length"))>limit||Number(res.headers.get("age"))>25){
    await res.body?.cancel()
    throw Error("Bảng giá SSI không hợp lệ")
  }
  const reader=res.body.getReader(),decoder=new TextDecoder()
  let bytes=0,text=""
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    bytes+=value.byteLength
    if(bytes>limit){await reader.cancel();throw Error("Bảng giá SSI quá lớn")}
    text+=decoder.decode(value,{stream:true})
  }
  const packet=JSON.parse(text+decoder.decode())
  return packet?.code==="SUCCESS"?{data:packet.data,boardAt}:null
}

export async function fetchSsi(send=fetch,now=Date.now){
  const to=Math.floor(now()/1000)
  const [board,index]=await Promise.all([
    read(boardUrl,3*1024*1024,AbortSignal.timeout(3500),send).catch(()=>null),
    read(indexUrl+"&from="+(to-14*86400)+"&to="+to,64*1024,AbortSignal.timeout(2100),send).catch(()=>null)
  ])
  const asOf=now()
  const quotes=ssiQuotes(board?.data,board?.boardAt,asOf)
  if(!quotes.length)throw Error("Chưa có bảng giá SSI đúng phiên")
  return {source:"SSI",quotes,index:ssiIndex(index,asOf),asOf}
}
