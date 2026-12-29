"use client"
import {useEffect,useRef,useState} from "react"
import DailyCharts from "./DailyCharts"
import {Activity,Bell,ChartNoAxesCombined,RefreshCw,X} from "lucide-react"
import {useMarketFeed} from "./useIntraday"
import LiveChart from "./LiveChart"
import {groups,models} from "./strategyGroups.mjs"

const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString("vi-VN",{maximumFractionDigits:d}):"—"
const signed=(n,unit="")=>Number.isFinite(n)?(n>0?"+":"")+fmt(n,2)+unit:"—"
const percent=n=>Number.isFinite(n)?fmt(n,2)+"%":"—"
const tone=n=>n>0?"text-emerald-700":n<0?"text-rose-700":"text-stone-600"
const date=d=>d?.split("-").reverse().join("/")||"—"
const time=t=>t?new Date(t+7*3600000).toISOString().slice(11,19):"—"
const flow=v=>!Number.isFinite(v)?"—":Math.abs(v)>0&&Math.abs(v)<1e7?(v>0?"+":"−")+"<0,01":signed(v/1e9)
const button="inline-flex gap-2 items-center text-xs font-medium rounded-lg border border-stone-300 px-3 py-2 bg-white hover:bg-stone-50 disabled:opacity-60"
const symbols=Object.keys(groups)
const positive=n=>Number.isFinite(n)&&n>0

function KBSCheck(){
  const [checking,setChecking]=useState(false)
  const [result,setResult]=useState("")
  const request=useRef(null)
  useEffect(()=>()=>request.current?.abort(),[])
  async function check(){
    if(request.current)return
    const controller=new AbortController()
    request.current=controller
    const timeout=setTimeout(()=>controller.abort(),10000)
    setChecking(true)
    setResult("")
    try{
      const response=await fetch("/api/reserve",{cache:"no-store",signal:controller.signal})
      if(!response.ok)throw Error()
      const {quotes}=await response.json()
      const rows=symbols.map(s=>quotes.find(q=>q?.symbol===s&&q.source==="KBS"))
        .filter(q=>q?.date&&positive(q.boardAt)&&[q.price,q.volume,q.value].every(positive))
      if(!rows.length)throw Error()
      const dates=[...new Set(rows.map(q=>date(q.date)))]
      const received=Math.max(...rows.map(q=>q.boardAt))
      const foreign=rows.filter(q=>Number.isFinite(q.foreign)).length
      const foreignVolume=rows.filter(q=>Number.isFinite(q.foreignVolume)).length
      setResult("Phiên "+dates.join(", ")+" · Giờ bảng KBS "+time(received)+
        " · Đủ giá, khối lượng và giá trị khớp "+rows.length+"/"+symbols.length+" mã · Ngoại ròng theo khối lượng "+foreignVolume+"/"+symbols.length+" mã · Theo giá trị đối chiếu VPS "+foreign+"/"+symbols.length+" mã.")
    }catch{
      setResult(controller.signal.aborted?"KBS phản hồi quá chậm. Hãy thử lại.":"Chưa nhận được bảng giá KBS hợp lệ. Hãy thử lại.")
    }finally{
      clearTimeout(timeout)
      request.current=null
      setChecking(false)
    }
  }
  return <div className="px-4 sm:px-5 pb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-stone-600">
    <button type="button" className={button} disabled={checking} onClick={check}>
      {checking?"Đang kiểm tra…":"Kiểm tra dự phòng"}
    </button>
    <span role="status" className="flex-1 min-w-40 leading-5">{result||"Thử KBS và VPS cho 7 mã, không đổi nguồn đang dùng."}</span>
  </div>
}

const previewActions={
  buy:["▲ Mua","bg-emerald-800 text-white"],sell:["▼ Bán","bg-rose-800 text-white"],
  hold:["Giữ","bg-blue-100 text-blue-950"],wait:["Đứng ngoài","bg-white text-slate-800"],
  missing:["Chờ dữ liệu","bg-amber-100 text-amber-950"]
}

function PreviewStrip({preview}) {
  return <details className="rounded-lg border border-amber-300 bg-amber-50 text-xs text-slate-800">
    <summary className="cursor-pointer list-none flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
      <span className="font-semibold text-amber-950">Tạm tính{preview.time&&" · "+time(preview.time)} · Chốt 16h</span>
      <span className="flex flex-wrap gap-1.5 max-sm:order-last max-sm:w-full" role="status">
        {models.map(id=>{
          const {action,weight}=preview[id]
          const [label,style]=previewActions[action]
          return <span key={id} className={"rounded-md px-2 py-1 font-semibold "+style}>
            {id} · {preview[id].pending?"Chờ T+2":label}{Number.isFinite(weight)&&" "+percent(weight)}
          </span>
        })}
      </span>
      <span className="ml-auto font-semibold underline text-amber-950">Lý do</span>
    </summary>
    <div className="px-3 pb-2 leading-5">
      {preview.issue?<p>{preview.issue}</p>:models.map(id=><p key={id}><b>{id}</b> · {preview[id].reason}</p>)}
      <p>Ước tính cho {date(preview.date)} có thể thay đổi trước 16h. Chỉ tín hiệu đã chốt được ghi vào lịch sử.</p>
    </div>
  </details>
}

export function QuoteDetail({row,feed,market,intraday,close,open,record,advice,strategy,dailyFirst,preview}) {
  const ref=useRef(null)
  const {clock}=feed.view
  const q=row.quote
  const [minute,showMinute]=useState(!dailyFirst&&(intraday||clock.active||!row.daily.bars.length))
  const tape=useMarketFeed(minute?row.symbol:"",true,feed.serverOffset)
  const estimate=preview?.symbol===row.symbol&&preview.date===clock.date?preview:null
  useEffect(()=>{
    const dialog=ref.current
    const focus=document.activeElement
    dialog.showModal()
    return ()=>{dialog.close();focus?.focus({preventScroll:true})}
  },[])
  return <dialog ref={ref} aria-labelledby="wn-quote-title" className="wn-dialog" onCancel={close}
    onClick={e=>{if(e.target===ref.current)close()}}>
    <div>
      <div className="wn-dialog-top">
        <h3 id="wn-quote-title">{row.symbol}</h3>
        <span>{row.quantity?fmt(row.quantity)+" cp":"Theo dõi mua"}</span>
        {minute&&<button type="button" className="wn-button" onClick={tape.reload} disabled={tape.busy} aria-label="Tải lại biểu đồ">
          <RefreshCw size={16} className={tape.busy?"animate-spin":""}/></button>}
        <button type="button" aria-label="Đóng biểu đồ" className="wn-button" onClick={close}><X size={18}/></button>
      </div>
      <div className="wn-detail-kpi">{[
        [q?"Giá khớp · "+(q.source||"Vietcap"):"Giá gần nhất",fmt(row.price)+" đ"],["Ngày giá",date(row.last?.date)],
        ["Giá trị khớp",q?.value!=null?fmt(q.value/1e9,2)+" tỷ":"—"],
        ["Ngoại ròng",q?.foreign!=null?flow(q.foreign)+" tỷ":"—"]
      ].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
      {q?.source==="KBS"&&<p className="mb-2 text-xs leading-5 text-stone-700">
        Giờ nhận bảng KBS {time(q.boardAt)} · Chưa xác minh giờ khớp.
        {Number.isFinite(q.foreignVolume)&&
          <> Khối ngoại mua bán ròng {signed(q.foreignVolume)} cp. {Number.isFinite(q.foreign)?"Giá trị từ VPS.":"Chưa xác nhận được giá trị bằng đồng."}</>}
      </p>}
      {row.status&&<p className="wn-warn">{feed.error?"Đang dùng giá đã lưu":row.status} · Kiểm tra ngày dữ liệu trước khi so sánh.</p>}
      {estimate&&<PreviewStrip preview={estimate}/>}
      <div className="wn-switch wn-chart-switch" role="group" aria-label="Khung biểu đồ">
        <button aria-pressed={!minute} onClick={()=>showMinute(false)}>Dòng tiền theo ngày</button>
        <button aria-pressed={minute} onClick={()=>showMinute(true)}>Trong phiên · 1 phút</button>
      </div>
      {minute?<LiveChart symbol={row.symbol} data={tape.data} busy={tape.busy} error={tape.error} preview={estimate}
        reference={row.quote?.reference} now={feed.now} active={clock.active} expectedDate={clock.date}/>:
        <DailyCharts symbol={row.symbol} bars={row.daily.bars} marketBars={market.bars} strategy={strategy}/>}
      <div className="wn-dialog-actions">
        <button className="wn-button" onClick={()=>{close();open(row.symbol)}}>Xem Theo phiên</button>
        <button className="wn-button wn-primary" onClick={()=>{close();advice(row.symbol)}}>Kế hoạch cơ cấu</button>
        {record&&<button className="wn-link" onClick={()=>{close();record()}}>Ghi đã bán toàn bộ</button>}
      </div>
    </div>
  </dialog>
}

export function Notice({feed,board}) {
  const {view:v,busy,data,error}=feed
  const reserve=data?.backupSymbols||[]
  const indexVPS=v.index?.source==="VPS"
  const waiting=v.rows.filter(r=>r.quantity&&r.status&&!reserve.includes(r.symbol)).map(r=>r.symbol)
  const pending=v.rows.filter(r=>r.pending).map(r=>r.symbol)
  const message=error?"Chưa nhận được bảng giá mới. Tạm dừng cảnh báo."+(v.clock.poll?" Tự thử lại mỗi 15 giây khi đang mở trang.":""):
    !data&&busy?"Đang lấy giá và khối ngoại…":
    !v.clock.active?"Cảnh báo mua bán tạm nghỉ ngoài giờ khớp liên tục.":
    indexVPS?"Chưa xác minh được giờ cập nhật VN-Index từ VPS. Tạm dừng cảnh báo mua bán cho tất cả mã.":
    !v.indexReady?"VN-Index trễ hoặc thiếu dữ liệu. Tạm ngừng cảnh báo mua bán.":
    !v.ready?"Đang xác minh dữ liệu cuối phiên. Tạm ngừng cảnh báo mua bán.":
    v.alerts.length?"Tín hiệu trong phiên":pending.length?"Chờ lượt khớp mới để xác nhận "+pending.join(", ")+".":"Chưa có mã nào xác nhận tín hiệu mua bán."
  const watch=v.clock.active&&v.ready
  return <div className={"wn-notice "+"px-4 sm:px-5 py-3 text-sm border-t border-stone-200 "+(error||v.risk?"bg-amber-50":"bg-[#f1f5ee]")}>
    <div role="status" aria-live="polite">
      <div className="flex gap-2 items-start text-[#183e33]"><Bell className="shrink-0 mt-0.5" size={16}/><span>
        {v.clock.date!==v.clock.closeDate&&<b>Thuật toán gốc · </b>}{message}</span></div>
      {!error&&reserve.length>0&&<p className="text-amber-900 mt-1 text-xs leading-5">
        <b>Đã chuyển sang KBS · {reserve.join(", ")}.</b> Chờ xác minh giờ khớp để bật lại cảnh báo trong phiên và tín hiệu tạm tính A56, B63 cho các mã này.
      </p>}
      {v.risk&&<p className="font-semibold text-rose-800 mt-2">Mức giảm so với mốc gốc đã chạm ngưỡng {fmt(board.limit)} đ. Dừng mua và rà soát rủi ro.</p>}
      {!!v.alerts.length&&<div className="mt-2 flex flex-wrap gap-2">
        {v.alerts.map(a=><p key={a.symbol} className={"rounded-lg bg-white px-3 py-2 "+tone(a.action==="SELL"?-1:1)}>
          <b>{a.symbol} · {a.action==="SELL"?"Cân nhắc bán":"Cân nhắc mua lại"} {fmt(a.units)} cp</b> · Sau điều chỉnh {percent(a.after)}
        </p>)}
      </div>}
    </div>
    {watch&&<p className="mt-1 text-xs text-stone-600 leading-5">
      {!!waiting.length&&"Tạm bỏ qua "+waiting.join(", ")+". "}
      {!board.available?"Chưa mở mua vì tiền khả dụng bằng 0.":!board.canBuy||!v.reliable?"Chưa đủ điều kiện mở mua.":""}
    </p>}
  </div>
}

function Cell({label,children,className=""}){
  return <td className={"min-w-0 text-right lg:px-3 lg:py-2.5 "+className}>
    {label&&<span className="block text-stone-500 lg:hidden text-[11px] mb-0.5">{label}</span>}{children}
  </td>
}
function Row({row:r,clock,selected,onSelect,peak}) {
  const q=r.quote
  const reserve=q?.source==="KBS"
  const net=q?.foreign
  const amount=Number.isFinite(q?.value)?q.value/1e9:null
  const a=r.alert
  const live=clock.active
  const status=r.status||(live&&(r.daily.issue||r.daily.flowMissing)?"Chờ dữ liệu":r.pending?"Chờ xác nhận":live?"Theo dõi":"Ngoài phiên")
  const badge=<span className={"text-xs font-medium rounded-md px-2 py-1 inline-block "+(a?a.action==="SELL"?"text-rose-800 bg-rose-100":"text-emerald-800 bg-emerald-100":r.status?"text-amber-900 bg-amber-50":"text-stone-600 bg-stone-100")}>
    {a?(a.action==="SELL"?"Bán ":"Mua ")+fmt(a.units):status}
  </span>
  return <tr className={"grid grid-cols-3 gap-y-2 gap-x-1 px-4 py-3 lg:table-row border-t border-stone-200 "+(selected?"bg-[#eaf1ec]":"hover:bg-stone-50")}>
    <td className="lg:pl-5 lg:pr-2 lg:py-2">
      <button type="button" aria-expanded={selected} aria-label={"Biểu đồ trong phiên "+r.symbol}
        className="text-left font-bold text-[#183e33] hover:underline" onClick={onSelect}>
        <span className="flex flex-wrap items-center gap-1">{r.symbol}<ChartNoAxesCombined size={14}/>
          {reserve&&<small className="text-amber-900">KBS</small>}
        </span>
        <span className="text-[11px] font-normal text-stone-500">{r.quantity?fmt(r.quantity)+" cp":"Theo dõi mua"}</span>
      </button>
    </td>
    <Cell label="Giá / %"><b>{fmt(q?.price)}</b><span className={"block text-xs "+tone(r.change)}>{signed(r.change,"%")}</span></Cell>
    <Cell label="Giờ khớp">{time(q?.time)}
      {reserve&&<span className="block text-[11px] text-stone-600">Giờ nhận bảng KBS<br/>{time(q.boardAt)}</span>}
      {(live||r.status)&&<span className="block lg:hidden mt-0.5">{badge}</span>}
    </Cell>
    <Cell label="GT khớp · tỷ" className="max-lg:text-left">{fmt(amount,2)}
      <span className="block text-stone-500 text-[11px]">{q?fmt(q.volume)+" cp":"—"}</span>
    </Cell>
    <Cell label="Ngoại ròng · tỷ" className={tone(net)}>
      <b>{flow(net)}</b>
      {reserve&&Number.isFinite(q.foreignVolume)&&<span className={"block text-[11px] "+tone(q.foreignVolume)}>{signed(q.foreignVolume)} cp</span>}
      <span className="block relative mx-auto lg:ml-auto lg:mr-0 my-1 max-lg:mr-0 w-full max-w-24 rounded-sm h-1.5 bg-stone-200">
        {Number.isFinite(net)&&<span className={"absolute block h-full rounded-sm "+(net<0?"bg-rose-500 right-1/2":"bg-emerald-600 left-1/2")} style={{width:50*Math.abs(net)/peak+"%"}}/>}
        <span className="absolute inset-y-0 left-1/2 w-px bg-stone-400"/>
      </span>
    </Cell>
    <Cell label="Tỷ trọng">{r.quantity?percent(r.currentPct):"—"}</Cell>
    <Cell className="max-lg:hidden">{badge}</Cell>
  </tr>
}

export default function LivePanel({feed,select}){
  const {view:v,busy,error,data}=feed
  const {clock,rows,index}=v
  const peak=Math.max(1,...rows.map(r=>Math.abs(r.quote?.foreign||0)))
  const count=rows.filter(r=>r.quantity&&r.quote).length
  const showing=index?.date===clock.date
  const fresh=clock.active&&v.indexReady&&!error
  return <section aria-label="Giá và dòng tiền trong phiên" className="min-w-0 overflow-hidden">
    <div className="p-4 sm:px-5 flex flex-wrap justify-between items-center gap-3">
      <div>
        <div className="flex gap-2 items-center flex-wrap text-[#183e33]">
          <Activity size={18}/><h3 className="font-semibold">Dòng tiền trong phiên</h3>
          <span className={"rounded-md px-2 py-1 text-xs "+(fresh?"bg-emerald-100 text-emerald-900":"bg-stone-100 text-stone-600")}>{clock.phase}</span>
        </div>
        <p className="mt-1 text-xs text-stone-600">{date(clock.date)} · {data?.source||"Vietcap"} · {count}/{v.book.rows.length} mã đang giữ có khớp</p>
      </div>
      <div className="text-sm">
        <span className="text-stone-600">VN-Index </span><b>{showing?fmt(index.price,2):"—"}</b>
        {showing&&<><b className={"ml-2 "+tone(v.ixChange)}>{signed(v.ixChange,"%")}</b>
          <p className="mt-1 text-xs text-stone-600">{index.source==="VPS"?"Giờ bảng VPS "+time(index.boardAt):
            time(index.time)+" · "+fmt(index.up)+" tăng · "+fmt(index.down)+" giảm"}</p></>}
      </div>
      <div className="flex items-center gap-3">
        <span className="text-xs text-stone-600 text-right">{clock.poll?"Tự kiểm tra 15 giây":"Giá phiên gần nhất"}
          <span className="block mt-1">{data?"Máy chủ "+time(data.asOf):"Giờ Việt Nam"}</span>
        </span>

      </div>
    </div>
    <KBSCheck/>
    <div className="overflow-x-auto">
      <table className="w-full text-sm block lg:table">
        <thead className="hidden lg:table-header-group bg-stone-100 text-stone-600 text-xs">
          <tr>{["Mã / Số lượng","Thị giá (đ)","Giờ khớp","Giá trị khớp (tỷ)","Ngoại ròng (tỷ)","Tỷ trọng","Cảnh báo"].map((s,i)=>
            <th key={s} className={"px-3 py-2.5 font-medium "+(i?"text-right":"text-left pl-5")}>{s}</th>)}</tr>
        </thead>
        <tbody className="block lg:table-row-group">{rows.map(r=><Row key={r.symbol} row={r} clock={clock}
          selected={false} peak={peak} onSelect={()=>select(r.symbol)}/>)}</tbody>
      </table>
    </div>
    <div className="px-4 sm:px-5 py-3 border-t border-stone-200 text-xs text-stone-600 leading-5">
      <p>Chọn mã để xem biểu đồ 1 phút và mua bán chủ động. Ngoại ròng là giá trị mua trừ bán của khối ngoại từ đầu phiên. Thanh ngang so sánh giữa các mã.</p>
      <details className="mt-1">
        <summary className="font-semibold text-[#183e33] cursor-pointer">Điều kiện cảnh báo trong phiên</summary>
        <div className="space-y-1 mt-2 max-w-4xl">
          <p>Giờ Việt Nam 09:15–11:30 và 13:00–14:30. Chỉ cảnh báo khi mở My Holdings, có hai lần kiểm tra liên tiếp với giờ khớp mới và khối lượng tăng. Tạm dừng nếu giá mã hoặc VN-Index trễ hơn 90 giây, thiếu dữ liệu hay giá tham chiếu lệch hơn 1% so với giá đóng cửa trước.</p>
          <p><b>Cân nhắc bán</b> khi kế hoạch cuối phiên đã đề xuất giảm, giá giảm ít nhất 0,5% so với tham chiếu, khối ngoại bán ròng và giá dưới MA20 hoặc yếu hơn VN-Index.</p>
          <p><b>Cân nhắc mua lại</b> khi kế hoạch cho phép mua, giá tăng ít nhất 0,5%, không yếu hơn VN-Index, trên MA20 và MA50, khối ngoại mua ròng. Chỉ số phải tăng với số mã tăng nhiều hơn số mã giảm.</p>
          <p>Số lượng tối đa nằm trong kế hoạch cuối phiên, tính theo lô 100. Chỉ dùng tiền khả dụng đã nhập. Cập nhật số dư sau khi giao dịch. Các quy tắc tham khảo chưa được kiểm định lợi nhuận và không tự đặt lệnh.</p>
          <p>Nếu <a className="underline" href="https://trading.vietcap.com.vn/" target="_blank" rel="noreferrer">Vietcap</a> gặp lỗi, bảng tự chuyển sang KBS cho các mã có dữ liệu. KBS cung cấp giá, giá trị khớp và ngoại ròng theo số cổ phiếu. Chỉ hiện ngoại ròng bằng tiền khi dữ liệu VPS khớp với KBS. Giờ bảng khác với giờ khớp. Cảnh báo của mã liên quan tạm dừng đến khi xác minh được giờ khớp. Đối chiếu bảng giá công ty chứng khoán trước khi quyết định.</p>
        </div>
      </details>
    </div>
  </section>
}
