import {flowTurns} from "./flowTurns.mjs"

const positive = value => Number.isFinite(value) && value > 0
const sum = values => values.reduce((a,b) => a+b,0)
const mean = values => sum(values)/values.length
const sma = (values,i,n) => {
  if(i<n-1)return null
  const window = values.slice(i-n+1,i+1)
  return window.every(positive) ? mean(window) : null
}
// A failed gate is definitive even if another gate is unavailable. An
// unknown gate must never create a new rising edge or a spurious sale.
const and = (...values) => values.includes(false) ? false : values.includes(null) ? null : true
const not = value => value===null ? null : !value
const halt = (s,d) => s==="MBS" && (d==="2026-12-24" || d==="2026-12-25")

function validBar(r,date,stock){
  if(!r || (r.date!==undefined && r.date!==date) || !positive(r.c) || !positive(r.v))return false
  return !stock || (positive(r.l) && positive(r.h) && r.l<=r.c && r.c<=r.h)
}

function sectors(dates,groups,series){
  // Compare each of the seven fixed baskets, independently of the user's holdings.
  const pool = Object.entries(groups)
  const peers = new Set(pool.flatMap(([,symbols])=>symbols))
  const history = {}
  for(const sym of peers){
    const bars = series[sym]
    history[sym] = dates.map((date,i)=>{
      const bar = bars?.length===dates.length ? bars[i] : null
      return validBar(bar,date,false) ? bar : null
    })
  }
  const stats = {}
  for(const [symbol,peers] of pool){
    const names = [...new Set(peers)].filter(s=>s!==symbol)
    stats[symbol] = dates.map((_,i)=>{
      const activity=[],returns=[]
      if(i>=24)for(const peer of names){
        const bars=history[peer]
        if(bars[i] && bars[i-20])returns.push(bars[i].c/bars[i-20].c-1)
        const values=bars.slice(i-24,i+1).map(r=>r && r.c*r.v)
        const prior=values.slice(0,20).filter(positive),recent=values.slice(20)
        if(prior.length>=18 && recent.every(positive))activity.push(mean(recent)/mean(prior))
      }
      return {ratio:activity.length>=3?mean(activity):null,rs:returns.length>=3?mean(returns):null}
    })
  }
  const market = dates.map((_,i)=>{
    const ratios = pool.map(([s])=>stats[s][i].ratio)
    return ratios.length===7 && ratios.every(positive) ? mean(ratios) : null
  })
  return {stats,market}
}

function priceStats(recent){
  const quote = recent.at(-1)
  const last20 = recent.slice(-20)
  const prev = recent.slice(-21,-1)
  const ma10 = last20.length>=10 && last20.slice(-10).every(Boolean) ? mean(last20.slice(-10).map(b=>b.c)) : null
  const ma20 = last20.length===20 && last20.every(Boolean) ? mean(last20.map(b=>b.c)) : null
  const cmf = ma20===null ? null : sum(last20.map(b=>b.h===b.l?0:b.v*((b.c-b.l)-(b.h-b.c))/(b.h-b.l)))/sum(last20.map(b=>b.v))
  let breakout=null
  if(quote && prev.length===20 && prev.every(Boolean)){
    const high=Math.max(...prev.map(b=>b.h)),low=Math.min(...prev.map(b=>b.l))
    breakout=quote.c>high && high/low<=1.25 && quote.v>1.2*mean(prev.map(b=>b.v))
  }
  return {ma10,ma20,cmf,breakout}
}

function model(entry,exit,weight,entryReason,exitReason){
  return {entry,exit,weight,entryReason,exitReason,reason:exit===true?exitReason:entryReason}
}

// Input arrays share the VN-Index calendar, with null placeholders for missing
// sessions. Signals refer to the completed bar only. Weights are entry ceilings
// in percentage points of the original seven-way split, not position balances.
export function strategyRules({dates,index=[],stocks={},groups={},series={}}){
  const calendarOK = dates.every((d,i)=>typeof d==="string" && /^\d{4}-\d{2}-\d{2}$/.test(d)
    && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d && (!i || d>dates[i-1]))
  const {stats,market} = sectors(dates,groups,series)
  const closes = dates.map((_,i)=>index?.length===dates.length && positive(index[i]) ? index[i] : null)
  const benchmark = closes.map((price,i)=>{
    const ma20 = sma(closes,i,20),ma50 = sma(closes,i,50)
    const share = !positive(price) || ma50===null ? null
      : price<=ma50 ? 0 : price>ma20 && ma20>ma50 ? 0.5 : 0.25
    const ret = positive(price) && positive(closes[i-20]) ? price/closes[i-20]-1 : null
    return {ma20,ma50,share,ret}
  })
  const signals={}
  for(const [symbol,bars] of Object.entries(stocks)){
    const aligned = calendarOK && (bars?.length===dates.length ||
      (symbol==="MBS" && bars?.length<dates.length && dates.slice(bars.length).every(d=>halt(symbol,d))))
    const stock = dates.map((d,i)=>aligned && !halt(symbol,d) && validBar(bars[i],d,true) ? bars[i] : null)
    const up = new Set(flowTurns(dates.map((date,i)=>({date,price:stock[i]?.c,foreign:stock[i]?.f})),"foreign")
      .filter(turn=>turn.up).map(turn=>turn.date))
    const recent=[]
    let previousB=null
    signals[symbol] = dates.map((date,i)=>{
      const r=stock[i],m=benchmark[i]
      const missing = !r || i<49
      if(!halt(symbol,date)){
        recent.push(r)
        if(recent.length>21)recent.shift()
      }
      const {ma10,ma20,cmf,breakout}=priceStats(r ? recent : [])
      const basket=stats[symbol]?.[i]
      const rotation = !positive(basket?.ratio) || !positive(market[i]) ? null
        : basket.ratio>1 && basket.ratio>market[i]
      const sectorStrong = !Number.isFinite(basket?.rs) || m.ret===null ? null : basket.rs>m.ret
      const trend10 = !r || ma10===null ? null : r.c>ma10
      // A56 uses adjacent market days, even when a stock's rolling windows
      // legitimately skip its known transfer suspension.
      const foreignUp = halt(symbol,dates[i-1]) ? false
        : Number.isFinite(r?.f) && Number.isFinite(stock[i-1]?.f) ? up.has(date) : null
      const values={date,price:r?.c??null,ma10,ma20,indexMA20:m.ma20,indexMA50:m.ma50,cmf,breakout,rotation,
        sectorStrong,sectorRatio:basket?.ratio??null,marketRatio:market[i],sectorReturn:basket?.rs??null,
        marketReturn:m.ret,trend10,foreignUp}
      if(missing){
        const reason=halt(symbol,date)?"Tạm ngừng giao dịch":"Chưa đủ dữ liệu giá"
        if(!halt(symbol,date))previousB=null
        return {...values,A56:model(null,null,null,reason,reason),B63:model(null,null,null,reason,reason)}
      }
      const marketOn=m.share===null?null:m.share>0
      const limit=m.share===null?null:100*m.share/7
      const exit = not(and(marketOn,ma20===null?null:r.c>ma20))
      const exitReason = marketOn===false?"VN-Index không vượt MA50":exit===true?"Giá không vượt MA20"
        : exit===null?"Chưa đủ dữ liệu để xét bán":"Giá trên MA20 và VN-Index trên MA50"
      const a=and(marketOn,breakout,foreignUp)
      const base=and(marketOn,trend10,breakout,cmf===null?null:cmf>0,rotation,sectorStrong)
      const b=and(base,not(previousB))
      const common = marketOn===false ? exitReason : breakout===false?"Chưa vượt nền giá kèm khối lượng":null
      const whyA=a===true?"Khối ngoại đảo sang mua ròng, giá vượt nền với khối lượng cao"
        : common || (foreignUp===false?"Khối ngoại chưa đảo sang mua ròng":foreignUp===null?"Thiếu dữ liệu khối ngoại":"Thiếu dữ liệu giá hoặc VN-Index")
      const whyB=b===true?"Vượt nền, CMF dương và ngành mạnh hơn thị trường"
        : common || (trend10===false?"Giá chưa vượt MA10":cmf!==null && cmf<=0?"CMF20 chưa dương"
          : rotation===false?"Thanh khoản ngành chưa vượt ngưỡng":sectorStrong===false?"Ngành chưa vượt VN-Index trong 20 phiên"
          : base===null?"Thiếu dữ liệu giá, ngành hoặc VN-Index":previousB===null?"Thiếu điều kiện phiên trước":"Chưa có tín hiệu mới")
      previousB=base
      return {...values,A56:model(a,exit,limit===null?null:limit*0.75,whyA,exitReason),B63:model(b,exit,limit,whyB,exitReason)}
    })
  }
  return signals
}
