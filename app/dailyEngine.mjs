// Completed sessions only. All monetary calculations use VND, except net flows (VND bn).
export const marketSymbol = "VNINDEX"
export const trackingFunds = ["E1VFVN30","FUEVN100"]
export const profileKey = "winvnstock-daily-profile-v1"
export const monthlyKey = "winvnstock-report-v1"
const holidays = new Set([
  "2026-01-01","2026-01-02","2026-02-16","2026-02-17","2026-02-18","2026-02-19","2026-02-20",
  "2026-04-27","2026-04-30","2026-05-01","2026-08-31","2026-09-01","2026-09-02","2026-11-24",
  "2027-01-01","2027-02-04","2027-02-05","2027-02-08","2027-02-09","2027-02-10","2027-04-16",
  "2027-04-30","2027-05-03","2027-07-27","2027-09-02","2027-09-03","2027-11-24"
])
const dateKey = date => date.toISOString().slice(0,10)
export const openDay = d => ![0,6].includes(d.getUTCDay()) && !holidays.has(dateKey(d))
// HNX to HOSE transfer. Several feeds carried forward an indicative price on both days.
const isSession = (symbol,date) => openDay(new Date(date)) &&
  !(symbol==="MBS" && date >= "2026-12-24" && date < "2026-12-28")
function continuous(bars,symbol) {
  let time=Date.parse(bars.at(-1).date)
  for(const bar of bars.slice(-50).reverse()){
    while(!isSession(symbol,dateKey(new Date(time)))) time-=86400000
    if(Date.parse(bar.date)!==time)return false
    time-=86400000
  }
  return true
}
export function sessionAt(now = Date.now()) {
  const vn = new Date(+now + 7*3600000)
  const current = dateKey(vn), minutes = vn.getUTCHours()*60+vn.getUTCMinutes()
  const pending = openDay(vn) && minutes >= 14*60+45 && minutes < 16*60
  if (minutes < 16*60) vn.setUTCDate(vn.getUTCDate()-1)
  while (!openDay(vn)) vn.setUTCDate(vn.getUTCDate()-1)
  return {date:dateKey(vn), current, pending}
}
export const validSymbol = s => typeof s === "string" && /^[A-Z][A-Z0-9]{2,9}$/.test(s) && s !== marketSymbol
export function checkAccount(a) {
  if (!a || a.version !== 1 || !Array.isArray(a.positions) || !a.positions.length || a.positions.length>24)
    throw Error("Cần từ 1 đến 24 mã trong danh sách theo dõi.")
  const seen=new Set()
  for (const p of a.positions) {
    if (!validSymbol(p.symbol) || seen.has(p.symbol)) throw Error("Mã cổ phiếu không hợp lệ hoặc bị trùng.")
    seen.add(p.symbol)
    if (![p.quantity,p.core].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9) || p.core%100)
      throw Error("Số lượng phải là số nguyên không âm. Phần giữ phòng thủ tính theo lô 100.")
    if (p.buyPrice != null && (!Number.isFinite(p.buyPrice) || p.buyPrice<=0 || p.buyPrice>1e9))
      throw Error("Giá vốn phải lớn hơn 0. Có thể để trống nếu chưa biết giá vốn.")
    if (p.buyDate && !validDate(p.buyDate)) throw Error("Ngày mua không hợp lệ.")
  }
  if (![a.budget,a.anchor,a.cash,a.available].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e14)
    || !a.budget || !a.anchor || a.available>a.cash || a.budget>a.anchor)
    throw Error("Kiểm tra ngân sách, tài sản gốc và tiền mặt. Tiền khả dụng không thể vượt tổng tiền mặt.")
  return {version:1, budget:a.budget,anchor:a.anchor,cash:a.cash,available:a.available,
    positions:a.positions.map(p=>({
      symbol:p.symbol,quantity:p.quantity,core:p.core,
      ...(Object.hasOwn(p,"buyPrice") ? {buyPrice:p.quantity ? p.buyPrice??null : null,buyDate:p.quantity ? p.buyDate||"" : ""} : {})
    }))}
}
export function initialAccount(report) {
  const positions = (report?.holdings || []).map(({symbol,quantity,cost})=>({symbol,quantity,core:0,buyPrice:cost??null,buyDate:""}))
  for(const symbol of trackingFunds) if(!positions.some(p=>p.symbol===symbol)) positions.push({symbol,quantity:0,core:0})
  const anchor = report?.holdings.reduce((a,h)=>a+h.price*h.quantity,0)||0
  return {version:1,positions,anchor,budget:anchor,cash:0,available:0}
}
const sum = (arr,fn) => arr.reduce((a,b)=>a+fn(b),0)
const avg = (arr,n,key="adjusted",skip=0) => arr.length<n+skip ? null :
  sum(arr.slice(-n-skip,skip?-skip:undefined),b=>b[key])/n
const lots = amount=>Math.floor(Math.max(0,amount)/100)*100
const isNum = n=>Number.isFinite(n)&&n>0
const validDate = d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&dateKey(new Date(d))===d

// Never splice two different adjustment bases or bridge a gap between pages.
export function extendHistory(old, fresh) {
  if (!old?.bars?.length || fresh?.symbol!==old.symbol || !fresh.bars?.length) return fresh
  const first=fresh.bars[0].date
  const overlap=old.bars.filter(b=>b.date>=first && b.date<=fresh.bars.at(-1).date)
  if (overlap.length<5 || !overlap.every((b,i)=>{
    const next=fresh.bars[i]
    return next?.date===b.date && next.close===b.close && next.adjusted===b.adjusted
  })) return fresh
  const bars=[...old.bars.filter(b=>b.date<first),...fresh.bars].slice(-90)
  return {...fresh,bars}
}

export function exchangeHalt(symbol,session,lastDate) {
  return symbol==="MBS" && !isSession(symbol,session.date) && lastDate==="2026-12-23"
}

// Only use dated, completed sessions from a locally restored CafeF export.
// Validate against the original publication time, never the time of import.
export function restoredPrices(quotes,account,now=Date.now()) {
  if(!Array.isArray(quotes) || quotes.length>25)throw Error("Bản sao giá không hợp lệ.")
  const allowed=new Set([marketSymbol,...account.positions.map(p=>p.symbol)])
  const accepted=[]
  for(const item of quotes) {
    const symbol=item?.symbol, time=Date.parse(item?.fetchedAt)
    if(!allowed.delete(symbol)||!Number.isFinite(time)||time>now||item.source!=="CafeF" ||
       !Array.isArray(item.bars)||item.bars.length>90 || item.bars.length<50)continue
    const bars=item.bars.map(b=>({
      date:b?.date,close:b?.close,adjusted:b?.adjusted,volume:b?.volume,
      ref:isNum(b?.ref)?b.ref:null,turnover:isNum(b?.turnover)?b.turnover:null,
      foreign:Number.isFinite(b?.foreign)?b.foreign:null,dealer:Number.isFinite(b?.dealer)?b.dealer:null
    }))
    const value={symbol,fetchedAt:new Date(time).toISOString(),source:"CafeF",bars,imported:true}
    const session=sessionAt(time)
    const check=inspect(value,symbol,session)
    if(check.bars.length!==bars.length)continue
    if(check.issue && !(exchangeHalt(symbol,session,check.last?.date)&&continuous(bars,symbol)))continue
    accepted.push(value)
  }
  return accepted
}

export function inspect(snapshot,symbol,session) {
  const bars = (snapshot?.symbol===symbol && Array.isArray(snapshot.bars) ? snapshot.bars : [])
    .filter(b=>b && validDate(b.date) && b.date<=session.date && isSession(symbol,b.date) &&
      [b.close,b.adjusted,b.volume].every(isNum))
  const sorted = bars.every((b,i)=>i===0||b.date>bars[i-1].date)
  const last=bars.at(-1), prev=bars.at(-2)
  const ma20=avg(bars,20), ma50=avg(bars,50)
  const vol20=avg(bars,20,"volume",1)
  const ratio=vol20 ? last.volume/vol20 : null
  const prior20=avg(bars,20,"volume",5)
  const volume5Ratio=prior20 ? avg(bars,5,"volume")/prior20 : null
  const liquid=volume5Ratio!=null && volume5Ratio>=.9
  const five=bars.slice(-5)
  const net5=five.length===5&&five.every(b=>Number.isFinite(b.foreign)) ? sum(five,b=>b.foreign) : null
  const ret20=bars.length>20 ? 100*(last.adjusted/bars.at(-21).adjusted-1) : null
  const change=prev ? 100*(last.adjusted/prev.adjusted-1) : null
  const above=ma50 && last.adjusted>ma20 && prev.adjusted>avg(bars,20,"adjusted",1)
  const up=above && ma20>ma50 && last.adjusted>ma50 && ma20>avg(bars,20,"adjusted",5)
  const weak=ma50 && last.adjusted<ma20 && prev.adjusted<avg(bars,20,"adjusted",1) && last.adjusted<ma50
  const time=Date.parse(snapshot?.fetchedAt)
  const dated=Number.isFinite(time)&&sessionAt(time).date>=session.date
  let issue=""
  if(!last || !sorted) issue="Thiếu chuỗi giá hợp lệ"
  else if(last.date!==session.date) issue="Chưa có giá đúng phiên"
  else if(snapshot?.error||!dated) issue="Chưa xác minh được phiên"
  else if(session.pending) issue="Đang chờ chốt dữ liệu lúc 16h"
  else if(!ma50) issue="Chưa đủ 50 phiên"
  else if(!continuous(bars,symbol)) issue="Thiếu ngày trong chuỗi 50 phiên"
  else if(Math.abs(change)>22) issue="Cần kiểm tra điều chỉnh giá"
  return {symbol,bars,last,ma20,ma50,ratio,volume5Ratio,liquid,above,up,weak,net5,ret20,change,issue}
}

export function buildBoard(account, feed, session, configured=true) {
  const market=inspect(feed[marketSymbol],marketSymbol,session)
  const rows=account.positions.map(p=>{
    const r=inspect(feed[p.symbol],p.symbol,session)
    const base=market.bars.find(b=>b.date===r.bars.at(-21)?.date)
    const rs = r.ret20!=null && base && market.last?.date===r.last?.date ?
      r.ret20-100*(market.last.adjusted/base.adjusted-1) : null
    const strength = rs!=null && rs>0
    const fund=trackingFunds.includes(p.symbol)
    const flowOK = r.net5!=null && r.net5>0
    const flowMissing = !fund && r.net5==null
    const exit = !!r.weak && (fund || r.net5<0)
    const confirm = r.above && r.last.adjusted>r.ma50 && (fund||strength) && r.liquid && (fund||flowOK)
    return {...r,...p,rs,fund,flowOK,flowMissing,exit,confirm,price:r.last?.close,amount:r.last?.close*p.quantity||0}
  })
  const gap=rows.some(r=>r.quantity&&!r.last)
  const partial=rows.some(r=>r.quantity&&r.issue)
  const equity=gap ? null : sum(rows,r=>r.amount)
  const nav=gap ? null : equity+account.cash
  const budget=account.budget
  const loss=nav==null?null:account.anchor-nav
  const limit=.05*budget
  const used=limit&&loss!=null ? loss/limit : 0
  const marketPct=market.issue ? null : market.up&&market.liquid ? .20 : market.above&&market.liquid ? .15 : .10
  const regime=market.issue?"Chờ dữ liệu":marketPct===.2?"Xu hướng tăng":marketPct===.15?"Hồi phục":"Phòng thủ"
  const riskLevel=used>=1?4:used>=.75?3:used>=.5?2:used>=.3?1:0
  const riskRule=["Theo dõi","Dừng tăng tỷ trọng","Giảm về tối đa 5%","Phòng thủ cao · tối đa 2,5%","Dừng mua · rà soát toàn bộ"][riskLevel]
  const guard=[1,1,.05,.025,0][riskLevel]
  // Leave 0.5% for costs and gaps in a hypothetical simultaneous 40% fall.
  const room=Math.max(0,(limit-(loss??0)-.005*budget)/.40)
  // An unverified closing price can change the loss bracket for every holding.
  // During an announced exchange transfer only the halted position stays frozen.
  const unverified=rows.some(r=>r.quantity && r.issue && !(exchangeHalt(r.symbol,session,r.last?.date) &&
    !feed[r.symbol]?.error && Number.isFinite(Date.parse(feed[r.symbol]?.fetchedAt)) &&
    sessionAt(Date.parse(feed[r.symbol].fetchedAt)).date>=session.date))
  const ready=!!configured && !market.issue && !gap && !unverified && budget>0
  const cap=ready ? Math.floor(Math.min(nav,room,marketPct*budget,guard*budget)) : null
  const missingFlow=rows.some(r=>r.quantity&&r.flowMissing)
  const canBuy=ready && !partial && !missingFlow && !riskLevel && marketPct>.10 && equity<cap
  // Entry conditions are stricter than hold conditions. Absent inflow or an
  // account-wide pause on adding risk is not, by itself, an exit signal.
  const nameCap=r=>budget*(r.fund ? .1 : .05)
  const reserve=r=>{
    const qty=marketPct===.10||r.exit ? Math.min(r.core,r.quantity) : r.quantity
    return Math.min(nameCap(r),qty*(r.price||0))
  }
  // Keep an unavailable symbol's usual allocation. Do not reassign its
  // untradeable excess as extra sell orders on the remaining symbols.
  const capacity=ready?cap:0
  const gross=sum(rows,reserve)
  const scale=gross>0?Math.min(1,capacity/gross):1
  const free=Math.max(0,capacity-gross)
  const qualified=rows.filter(r=>!r.issue&&r.confirm)
  const names=qualified.length
  // Do not spend pending sale proceeds. Buy tranches compete for settled cash.
  let cashRoom=canBuy ? Math.min(account.available/1.005,cap-equity) : 0
  for (const r of rows) {
    const held=r.quantity
    r.currentPct=nav>0&&r.last?r.amount/nav*100:null
    r.action="WAIT"; r.actionText="Chờ"; r.units=0; r.target=null;r.targetPct=null
    r.reason=r.issue||market.issue||(!configured?"Cần xác nhận danh mục":!ready?"Chờ xác minh giá các vị thế":
      r.flowMissing?"Thiếu dữ liệu khối ngoại trong 5 phiên":"")
    if(r.reason)continue
    const core=reserve(r)*scale
    const pool=names&&r.confirm&&marketPct>.10&&riskLevel===0?free/names:0
    const maxPerName=nameCap(r)
    const targetValue=Math.min(maxPerName,core+pool)
    let target=lots(targetValue/r.price+1e-8)
    if(held>target && held-target<100 && held*r.price<=targetValue)target=held
    r.target=target;r.targetPct=nav>0?target*r.price/nav*100:0
    if (held>target) {
      r.units=lots(held-target)
      r.action=r.units?"SELL":"ODD"
      r.actionText=!r.units?"Lô lẻ":target?"Giảm":"Bán"
      const reasons=[]
      if(riskLevel>=2)reasons.push(riskRule)
      if(r.exit)reasons.push("Hai phiên dưới MA20 và giá dưới MA50"+(r.fund?"":" cùng khối ngoại bán ròng 5 phiên"))
      if(marketPct===.10 && held>r.core)reasons.push("Vượt phần giữ phòng thủ")
      if(held*r.price>maxPerName)reasons.push("Vượt trần từng mã")
      if(scale<1)reasons.push("Phân bổ theo trần rủi ro toàn danh mục")
      r.reason=reasons.join(" · ")||"Vượt tỷ trọng theo quy tắc"
      if((held-target)%100)r.reason+=" · kiểm tra lô lẻ"
    } else if (target>held && canBuy && r.confirm) {
      r.units=lots(Math.min(target-held,cashRoom/r.price,budget*(r.fund ? .05 : .025)/r.price))
      if(r.units){
        cashRoom=Math.max(0,cashRoom-r.units*r.price)
        r.action="BUY";r.actionText=held?"Tăng":"Mua lại"
        r.reason=r.fund?"ETF xác nhận xu hướng và thanh khoản":"Giá, thanh khoản, sức mạnh và ngoại ròng cùng xác nhận"
      }else {
        if(held){r.action="HOLD";r.actionText="Giữ"}
        r.reason="Chưa đủ tiền khả dụng hoặc hạn mức cho một lô"
      }
    } else {
      r.action=held?"HOLD":"WAIT";r.actionText=held?"Giữ":"Chờ"
      r.reason=riskLevel?riskRule:marketPct===.10?"Chưa mở mua trong chế độ phòng thủ":
        partial||missingFlow?"Còn vị thế thiếu dữ liệu":!r.confirm?"Chưa đủ điều kiện mua lại":equity>=cap?"Đã hết hạn mức cổ phiếu":"Đúng tỷ trọng hoặc dưới một lô"
    }
  }
  return {rows,market,equity,nav,cash:account.cash,available:account.available,missingFlow,loss,limit,riskRule,riskLevel,regime,marketPct,partial,ready,canBuy,cap,budget,
    sell:sum(rows,r=>r.action==="SELL"?r.units*r.price:0),buy:sum(rows,r=>r.action==="BUY"?r.units*r.price:0)}
}
