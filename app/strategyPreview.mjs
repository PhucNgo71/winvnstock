import {marketClock,tradingActive} from "./intraday.mjs"
import {groups,models} from "./strategyGroups.mjs"
import {strategyRules} from "./strategyRules.mjs"
import {followModel} from "./strategyTrack.mjs"

const positive=x=>Number.isFinite(x)&&x>0
const missing=reason=>({action:"missing",weight:null,reason})
const vietnamDate=t=>new Date(t+7*3600000).toISOString().slice(0,10)
const append=(bars,bar)=>[...bars.slice(-55),bar]
const at=(date,time)=>Date.parse(date+"T"+time+":00+07:00")

// A break is a labelled snapshot at the end of the preceding matching period.
// Never carry that snapshot into another matching period or the confirmed view.
function windowAt(now){
  const {date,closeDate,active,phase}=marketClock(now)
  if(date===closeDate)return null
  const after=now>=at(date,"14:45")
  const before=now<at(date,"09:15")
  const morning=now<at(date,"13:00")
  const end=active||after?now:at(date,morning?"11:30":"14:30")
  const start=after?at(date,"14:45")-1000:at(date,morning?"09:15":"13:00")
  const min=after?start:Math.max(start,end-90000)
  const minPacket=after?start:Math.max(start,end-35000)
  const title=before?"Chờ khớp mở cửa":active?phase:after?"Sau ATC · chờ chốt":
    morning?"Nghỉ trưa · giá cuối phiên sáng":"Đang ATC · giá trước ATC"
  return {date,closeDate,active,before,min,end,minPacket,title,now}
}

function recent(q,w){
  return q?.source!=="KBS"&&q?.source!=="VPS"&&q?.date===w.date&&positive(q.time)&&q.time>=w.min&&q.time<=w.end+3000&&
    q.time<=w.now+3000&&vietnamDate(q.time)===w.date&&positive(q.price)&&positive(q.reference)
}
function candle(q,prior,w,stock){
  if(!recent(q,w)||!tradingActive(q.status)||!positive(q.volume)||
    (w.active&&/END|CLOSE|HALT|BREAK|AUCTION|ATO|ATC/i.test(q.session||""))||
    !positive(prior?.c)||Math.abs(q.reference/prior.c-1)>.01||Math.abs(q.price/q.reference-1)>.20)return null
  if(stock&&(!positive(q.low)||!positive(q.high)||q.low>q.price||q.high<q.price))return null
  // Use the actual cumulative volume. Never extrapolate to the end of the day.
  return {date:w.date,c:q.price,v:q.volume,h:q.high,l:q.low,
    f:Number.isFinite(q.foreign)?q.foreign/1e9:null}
}

function projected(symbol,id,row,previous){
  if(!previous)return missing("Chưa xác minh được trạng thái cuối phiên trước")
  const next=followModel(symbol,id,[row],previous).status
  if(!next)return missing(row[id].entry==null?row[id].entryReason:"Chưa đủ dữ liệu để xét thoát")
  if(next.action==="sell"&&next.date!==row.date){
    return {action:"wait",pending:true,weight:0,reason:"Đã báo bán trước đó, chờ cổ phiếu về. Không có tín hiệu bán mới."}
  }
  return next
}

// Replay exactly one hypothetical close from a copy of yesterday's model
// state. No returned checkpoint, history mutation, order or persisted preview.
export function previewStrategies(strategies,packet,now,paused=false){
  const w=windowAt(now)
  if(!w)return null
  const {date,closeDate}=w
  const {input,states}=strategies.basis||{}
  const index=packet?.index
  const received=packet?.asOf
  const issue=w.before?"Chờ khớp lệnh liên tục từ 9h15":
    strategies.busy?"Đang xác minh phiên trước":
    !input||input.dates.at(-1)!==closeDate?strategies.issue||"Chưa xác minh được dữ liệu phiên trước":
    paused||!positive(received)||received<w.minPacket||received>now+5000?"Chờ bảng giá đúng phiên":
    index?.source==="VPS"?"Chờ xác minh giờ cập nhật VN-Index":
    !recent(index,w)||Math.abs(index.price/index.reference-1)>=.15||
      Math.abs(index.reference/input.index.at(-1)-1)>.005?"VN-Index trễ hoặc lệch tham chiếu":""
  const result={date,active:w.active,before:w.before,title:w.title,asOf:issue?null:received,issue,rows:{},peerCount:0}
  const stocks={},series={}
  const lookup=rows=>new Map((Array.isArray(rows)?rows:[]).map(q=>[q?.symbol,q]))
  const quotes=lookup(packet?.quotes)
  const peers=lookup(packet?.peers)
  for(const [s,daily] of Object.entries(strategies.rows)){
    if(!Object.hasOwn(groups,s))continue
    const q=quotes.get(s)
    const prior=input?.stocks[s]
    // MBS skipped exactly two sessions before resumption. The replay anchor
    // on Dec 23 was flat. Do not infer a foreign-flow turn across the gap.
    const transfer=s==="MBS"&&date==="2026-12-28"&&prior?.at(-3)?.date==="2026-12-23"&&states[s]?.A56
    const latest=transfer?prior.at(-3):prior?.at(-1)
    const bar=issue?null:candle(q,latest,w,true)
    const problem=issue||(!transfer&&daily.issue)||(
      q?.status==="TRADING_SUSPENSION"?"Tạm ngừng giao dịch":
      q?.source==="KBS"?"Bảng KBS chưa xác nhận giờ khớp lệnh":
      !recent(q,w)?"Chưa có giá khớp đủ mới":
      !bar?"Chờ xác minh tham chiếu, giá và khối lượng":"")
    result.rows[s]={symbol:s,date,time:problem?null:q.time,issue:problem,
      A56:missing(problem),B63:missing(problem)}
    if(!problem)stocks[s]=append(prior,bar)
  }
  if(!Object.keys(stocks).length)return result
  for(const [s,bars] of Object.entries(input.series)){
    // SHS resumed alongside MBS. Check its reference against Dec 23 only,
    // leaving the two missing sessions unfilled for sector calculations.
    const transfer=s==="SHS"&&date==="2026-12-28"&&!bars.at(-1)&&!bars.at(-2)&&bars.at(-3)?.date==="2026-12-23"
    const bar=candle(peers.get(s),transfer?bars.at(-3):bars.at(-1),w,false)
    if(bar)result.peerCount++
    series[s]=append(bars,bar)
  }
  // 55 prior sessions cover MA50, the previous B63 edge and both missed days
  // in the venue transfer. The same rules evaluate finalized and live bars.
  const rules=strategyRules({dates:append(input.dates,date),index:append(input.index,index.price),stocks,series,groups})
  for(const [s,history] of Object.entries(rules)){
    const row=history.at(-1)
    const slot=result.rows[s]
    for(const id of models){
      slot[id]=projected(s,id,row,states[s]?.[id])
    }
    slot.volume=stocks[s].at(-1).v
    slot.foreign=stocks[s].at(-1).f
    slot.cmf=row.cmf
    slot.rotation=row.rotation
  }
  return result
}
