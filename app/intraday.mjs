import {openDay,sessionAt} from "./dailyEngine.mjs"
import {portfolioView} from "./holdings.mjs"

const local = t => new Date(t+7*3600000)
const positive = n => Number.isFinite(n)&&n>0
const pct = q => positive(q?.price)&&positive(q?.reference)?100*(q.price/q.reference-1):null
const sum = (rows,fn) => rows.reduce((v,r)=>v+fn(r),0)
const lots = n => Math.max(0,Math.floor(n/100)*100)

// Vietcap flags live trades on the new venue with a distinct listing status.
// Match exact values so suspensions and unknown statuses remain blocked.
export const tradingActive=status=>status==="TRADING_ACTIVATED"||status==="TRADING_TRANSFERRED_LISTING_ACTIVATED"

export function marketClock(now) {
  const vn=local(now)
  const min=vn.getUTCHours()*60+vn.getUTCMinutes()
  const {date,current}=sessionAt(now)
  const day=openDay(vn)
  const phase=!day?"Ngày nghỉ":min<540?"Trước giờ mở cửa":min<555?"Mở cửa · ATO":
    min<690?"Phiên sáng":min<780?"Nghỉ trưa":min<870?"Phiên chiều":min<885?"Đóng cửa · ATC":"Đã đóng cửa"
  const active=day&&((min>=555&&min<690)||(min>=780&&min<870))
  // Poll through auctions and allow final prints to settle at each break.
  const poll=day&&((min>=540&&min<692)||(min>=780&&min<888))
  return {phase,active,poll,date:day&&min>=540?current:date,closeDate:date}
}

function fresh(q,now,clock) {
  if (q?.source==="KBS"||q?.source==="VPS"||!positive(q?.time)||q.date!==clock.date||!clock.active||now-q.time>90000||q.time>now+3000) return false
  const trade=marketClock(q.time)
  return trade.date===clock.date && trade.phase===clock.phase
}

function quoteState(q,clock,now,valid) {
  if (q?.status==="TRADING_SUSPENSION") return "Tạm ngừng"
  if (!valid) return "Chưa có khớp"
  if (q.source==="KBS") return clock.poll&&now-q.boardAt>35000?"Bảng KBS trễ":"KBS · Chưa có giờ khớp"
  if (!clock.active) return ""
  if (!fresh(q,now,clock)) return "Giá trễ"
  if (!tradingActive(q.status)||/END|CLOSE|HALT|BREAK|AUCTION|ATO|ATC/i.test(q.session||"")) return "Chờ giao dịch"
  if (!positive(q.reference)||!positive(q.value)||!Number.isFinite(q.foreign)) return "Thiếu dữ liệu"
  return ""
}

// Never overwrite the daily bars with incomplete intraday data. A last close
// may value a missing position but cannot trigger an intraday recommendation.
export function intradayView(board,packet,now,previous={},paused=false) {
  const clock=marketClock(now)
  const index=packet?.index
  const timely=positive(packet?.asOf)&&now-packet.asOf<=35000&&packet.asOf<=now+5000
  const ixChange=pct(index)
  const indexReady=timely&&fresh(index,now,clock)&&ixChange!=null&&Math.abs(ixChange)<15
  const ready=clock.active&&!paused&&indexReady&&board.ready&&!board.market.issue&&
    board.market.last?.date===clock.closeDate
  const lookup=new Map((packet?.quotes||[]).map(q=>[q.symbol,q]))
  const rows=board.rows.map(r=>{
    const q=lookup.get(r.symbol)
    const stamp=q?.source==="KBS"
      ? q.time===null&&positive(q.boardAt)&&q.boardAt<=packet.asOf+5000&&packet.asOf-q.boardAt<=30000
      : positive(q?.time)&&q.time<=now+3000&&local(q.time).toISOString().slice(0,10)===q.date
    const valid=q?.date===clock.date&&stamp&&positive(q.price)&&positive(q.volume)&&
      q.status!=="TRADING_SUSPENSION"
    const price=valid?q.price:r.price
    const date=valid?q.date:r.last?.date
    const status=quoteState(q,clock,now,valid)
    const issue=valid?"":date!==clock.date?r.issue||"Dùng giá đóng cửa cũ":r.issue
    const last=valid?{date,ref:q.reference}:r.last
    return {symbol:r.symbol,quantity:r.quantity,buyPrice:r.buyPrice,buyDate:r.buyDate,
      price,amount:price*r.quantity,last,issue,quote:valid?q:null,status,change:valid?pct(q):null,daily:r}
  })
  const held=rows.filter(r=>r.quantity)
  const equity=held.every(r=>positive(r.price))?sum(held,r=>r.amount):null
  const nav=equity==null?null:equity+board.cash
  const partial=held.some(r=>r.issue)
  const marked=rows.map(r=>({...r,currentPct:nav>0&&positive(r.price)?100*r.amount/nav:null}))
  const book=portfolioView({rows:marked,nav,equity,partial,cash:board.cash})
  const reliable=clock.active&&timely&&held.every(r=>!r.status)
  const loss=nav!=null&&board.loss!=null?board.loss+board.nav-nav:null
  const risk=!paused&&reliable&&loss!=null&&loss>=board.limit
  const canBuy=ready&&board.canBuy&&board.available>0&&reliable&&loss!=null&&loss<.3*board.limit&&
    ixChange>0&&index.up>index.down&&index.down!=null
  const riskRoom=loss==null?0:Math.max(0,(board.limit-loss-.005*board.budget)/.40)
  let cashRoom=canBuy?Math.max(0,Math.min(board.available/1.005,Math.min(board.cap,riskRoom)-equity)):0
  const checks={}
  const alerts=[]
  for(const row of marked) {
    const {symbol,quote:q,daily:r,status,change}=row
    if(!ready||!q||status||r.issue||r.flowMissing||!r.units||r.last?.date!==clock.closeDate||
      !positive(r.ma20)||!positive(r.last.adjusted)||!positive(r.price)||Math.abs(q.reference/r.price-1)>.01||
      Math.abs(change)>20)continue
    const adjusted=q.price*r.last.adjusted/r.price
    let units=0
    if (r.action==="SELL"&&row.quantity>0&&change<=-.5&&q.foreign<0&&
        (adjusted<r.ma20||change<ixChange)) {
      units=lots(Math.min(r.units,row.quantity))
    }
    if (r.action==="BUY"&&canBuy&&r.confirm&&change>=.5&&change>=ixChange&&q.foreign>0&&
        adjusted>r.ma20&&adjusted>r.ma50) {
      const maxValue=board.budget*(r.fund ? .1 : .05)
      const tranche=board.budget*(r.fund ? .05 : .025)
      units=lots(Math.min(r.units,Math.min(cashRoom,tranche,maxValue-row.amount)/q.price))
      cashRoom-=units*q.price
    }
    if(!units)continue
    const prior=previous[symbol]
    const source=(q.source||"Vietcap")+"/"+(index.source||"Vietcap")
    const continuous=prior?.source===source&&prior.action===r.action&&prior.phase===clock.phase&&prior.date===clock.date&&
      prior.quantity===r.quantity&&prior.observed<=packet.asOf&&packet.asOf-prior.observed<=35000
    // Re-reading the same print never promotes a first observation.
    const confirmed=continuous&&((q.time>prior.time&&q.volume>prior.volume)||
      (prior.confirmed&&q.time===prior.time&&q.volume===prior.volume))
    const check={source,action:r.action,time:q.time,volume:q.volume,phase:clock.phase,date:clock.date,
      observed:packet.asOf,quantity:r.quantity,confirmed}
    checks[symbol]=check
    row.pending=!confirmed
    if (confirmed) {
      const amount=(r.quantity+(r.action==="BUY"?units:-units))*q.price
      row.alert={symbol,action:r.action,units,after:nav>0?100*amount/nav:null,time:q.time}
      alerts.push(row.alert)
    }
  }
  return {clock,book,rows:marked,index,ixChange,indexReady,ready,timely,reliable,risk,loss,checks,alerts}
}
