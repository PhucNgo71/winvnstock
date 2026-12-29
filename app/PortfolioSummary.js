"use client"
import {useState} from "react"
import {ArrowRight,ArrowUpRight,Wallet,TrendingUp,TrendingDown,ChartPie,SlidersHorizontal,RefreshCw,ChartNoAxesCombined,Scale} from "lucide-react"
import {day,time,number,money,signed,pct,change,tone,weights} from "./portfolioDisplay.mjs"

function Contours(){
  return <svg viewBox="0 0 250 135" preserveAspectRatio="none" className="wn-contours" fill="none" aria-hidden="true">
    {Array.from({length:22},(_,i)=><path key={i} stroke="currentColor" strokeWidth=".75"
      d={"M 0 "+(145+i*2)+" C 112 "+(110-i*4)+", 145 "+(205-i*5)+", 213 "+(35-i*3)+" S 283 "+(39-i*5)+", 300 0"}/>)}
  </svg>
}

function IndexTrace({bars}){
  const values=bars.slice(-20).map(b=>b.close)
  if(values.length<20)return null
  const low=Math.min(...values),high=Math.max(...values)
  const coords=values.map((n,i)=>[i*6,high===low?19:35-32*(n-low)/(high-low)])
  const line=coords.map(p=>p.join(",")).join(" ")
  return <svg className="wn-trace" viewBox="-2 -1 120 44" aria-label="Giá đóng cửa VN-Index 20 phiên" role="img">
    <defs><linearGradient id="wn-trace-fill" x1="0" x2="0" y1="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".22"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    <polygon points={"0,43 "+line+" 114,43"} fill="url(#wn-trace-fill)"/>
    <polyline fill="none" points={line} stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round"/>
    <circle cx="114" cy={coords.at(-1)[1]} fill="currentColor" r="2.6"/>
  </svg>
}

export function Summary({board,feed,edit,open}){
  const {view:v,data,error,busy}=feed
  const {book,clock,index}=v
  const covered=book.rows.filter(r=>r.dayGain!=null)
  const sessionGain=covered.length?covered.reduce((sum,r)=>sum+r.dayGain,0):null
  const base=covered.reduce((sum,r)=>sum+r.quantity*r.last.ref,0)
  const visibleIndex=index?.date===clock.date
  const Trend=book.gain<0?TrendingDown:TrendingUp
  const intraday=clock.active&&v.indexReady&&!error
  const lastUpdate=data?.asOf
  const stale=error||(clock.active&&data&&!v.timely)
  const source=data?.source||"Vietcap"
  return <>
    <header className="wn-title">
      <div>
        <h2 id="portfolio-title">Danh mục của tôi</h2>
        <span className={"wn-phase"+(intraday?" wn-active":"")}>{clock.phase}</span>
      </div>
      <span className={"wn-source"+(stale?" wn-disconnected":"")}>
        {day(clock.date)} · {source}{data?.backup&&source==="Vietcap"?" dự phòng":""}
        {lastUpdate?" · "+(stale?"Lần cuối ":"Nhận lúc ")+time(lastUpdate):error?" · Chưa có bảng giá":" · Đang kết nối"}
        {clock.poll&&(stale?" · Tự thử lại":" · Mỗi 15 giây")}
      </span>
      <div className="wn-tools">
        <button className="wn-button" title="Cập nhật bảng giá" aria-label="Tải giá" onClick={feed.reload} disabled={busy}><RefreshCw size={16} className={busy?"animate-spin":""}/></button>
        <button className="wn-button wn-primary" onClick={edit} aria-label="Số dư & giới hạn"><SlidersHorizontal size={15}/><span>Số dư &amp; giới hạn</span></button>
      </div>
    </header>
    <div className="wn-metrics">
      <section className="wn-metric wn-nav">
        <Contours/>
        <h3><Wallet size={16}/>Tổng tài sản{book.partial||!v.reliable?" tạm tính":""}</h3>
        <strong>{money(book.nav)}</strong>
        <p>{book.rows.length} mã<span className="wn-sep"/>Tiền mặt {money(book.cash)}</p>
      </section>
      <section className="wn-metric">
        <h3><Trend size={17}/>Lãi lỗ so với giá vốn</h3>
        <strong className={tone(book.gain)}>{signed(book.gain)}</strong>
        <p><span className={"wn-pct "+tone(book.gainPct)}>{change(book.gainPct)}</span>Vốn {money(book.cost)}</p>
      </section>
      <section className="wn-metric">
        <h3><ChartNoAxesCombined size={16}/>Lãi lỗ phiên {day(clock.date).slice(0,5)}</h3>
        <strong className={tone(sessionGain)}>{signed(sessionGain)}</strong>
        <p><span className={"wn-pct "+tone(sessionGain)}>{change(base?sessionGain/base*100:null)}</span>{covered.length}/{book.rows.length} mã có giá</p>
      </section>
      <button type="button" className="wn-metric wn-market" onClick={()=>open(board.market.symbol)} aria-label="Xem biểu đồ VN-Index">
        <span className="wn-market-label">VN-Index <ArrowUpRight size={16}/></span>
        <strong>{visibleIndex?number(index.price,2):"—"}</strong>
        <span className="wn-index-line"><span className={"wn-pct "+tone(visibleIndex?v.ixChange:0)}>{visibleIndex?change(v.ixChange):"—"}</span>
          {visibleIndex?index.source==="SSI"?<span title={"Giờ nhận bảng SSI "+time(index.boardAt)}>SSI</span>:time(index.time):"Chờ chỉ số"}</span>
        {!board.market.issue&&board.market.bars.length>=20&&<span className="wn-trace-box"><IndexTrace bars={board.market.bars}/>20 phiên</span>}
      </button>
    </div>
  </>
}

export function Allocation({board,book,plan,select,showPlan,session}){
  const [after,setAfter]=useState(false)
  const [hover,highlight]=useState(null)
  const projected=after&&plan.ready
  const parts=weights(book,board,plan,projected)
  const focus=parts.find(p=>p.symbol===hover)
  const stocks=projected?plan.afterPct:book.nav>0?book.value/book.nav*100:null
  const blocked=plan.rows.filter(p=>p.blocked&&p.row.quantity).map(p=>p.symbol)
  return <aside className="wn-side">
    <section className="wn-box wn-weight">
      <h3><ChartPie size={18}/>Tỷ trọng tài sản</h3>
      <div className="wn-switch" role="group" aria-label="So sánh tỷ trọng">
        <button aria-pressed={!projected} onClick={()=>setAfter(false)}>Hiện tại</button>
        <button aria-pressed={projected} disabled={!plan.ready} onClick={()=>setAfter(true)}>Sau cơ cấu</button>
      </div>
      {parts.length?<div className="wn-donut-grid">
        <div className="wn-donut">
          <svg aria-hidden="true" viewBox="0 0 128 128">
            {parts.map(p=>{
              const span=p.pct-(parts.length>1?Math.min(.65,p.pct*.12):0)
              return <circle key={p.symbol} cx="64" cy="64" r="53" pathLength="100" fill="none"
                strokeWidth={p.symbol===hover?19:16} stroke={p.color} strokeDasharray={span+" "+(100-span)}
                strokeDashoffset={-p.offset} transform="rotate(-90 64 64)" opacity={focus&&focus.symbol!==p.symbol?0.45:1}
                onMouseEnter={()=>highlight(p.symbol)} onMouseLeave={()=>highlight(null)}/>
            })}
          </svg>
          <div><b>{pct(focus?.pct??stocks)}</b><span>{focus?.symbol||"Chứng khoán"}</span></div>
        </div>
        <div className="wn-legend">{parts.map(p=><button key={p.symbol} type="button"
          onClick={()=>!p.cash&&select(p.symbol)} aria-disabled={!!p.cash}
          onMouseEnter={()=>highlight(p.symbol)} onMouseLeave={()=>highlight(null)}
          onFocus={()=>highlight(p.symbol)} onBlur={()=>highlight(null)} title={money(p.value)+(p.blocked?" · Giữ nguyên khi thiếu dữ liệu":"")}>
          <i style={{background:p.color}}/>{p.symbol}<b>{pct(p.pct)}</b>
        </button>)}</div>
      </div>:<p>Đợi đủ dữ liệu để tính tỷ trọng.</p>}
      {projected&&<p className="wn-fine">Ước tính theo giá chốt {day(session.date)}, trước phí và thuế. {blocked.length?"Giữ nguyên số lượng "+blocked.join(", ")+".":""}</p>}
    </section>
    <section className="wn-box wn-rebalance">
      <h3><Scale size={18}/>Kế hoạch cơ cấu</h3>
      {plan.ready?<><div className="wn-recap"><span>Giá đóng cửa {day(session.date).slice(0,5)}</span><b>{board.regime}</b></div>
        <dl>
          <div><dt>Dự kiến bán</dt><dd>{money(board.sell)}</dd></div>
          <div><dt>Dự kiến mua</dt><dd>{money(board.buy)}</dd></div>
          <div><dt>Chứng khoán sau cơ cấu</dt><dd>{pct(plan.afterPct)}</dd></div>
        </dl>
        {plan.over>0&&<p className="wn-warn">Vẫn vượt trần {pct(plan.capPct)} khoảng {money(plan.over)}.</p>}
      </>:<p className="wn-fine">Chờ xác minh dữ liệu cuối phiên trước khi tính số lượng.</p>}
      <button type="button" className="wn-link" onClick={showPlan}>Xem chi tiết kế hoạch <ArrowRight size={15}/></button>
    </section>
  </aside>
}
