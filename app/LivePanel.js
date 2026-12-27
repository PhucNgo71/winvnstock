"use client"
import {useState} from "react"
import {Activity,Bell,ChartNoAxesCombined,RefreshCw,X} from "lucide-react"
import {useMarketFeed} from "./useIntraday"
import LiveChart from "./LiveChart"

const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString("vi-VN",{maximumFractionDigits:d}):"—"
const signed=(n,unit="")=>Number.isFinite(n)?(n>0?"+":"")+fmt(n,2)+unit:"—"
const percent=n=>Number.isFinite(n)?fmt(n,2)+"%":"—"
const tone=n=>n>0?"text-emerald-700":n<0?"text-rose-700":"text-stone-600"
const date=d=>d?.split("-").reverse().join("/")||"—"
const time=t=>t?new Date(t+7*3600000).toISOString().slice(11,19):"—"
const flow=v=>!Number.isFinite(v)?"—":Math.abs(v)>0&&Math.abs(v)<1e7?(v>0?"+":"−")+"<0,01":signed(v/1e9)
const button="inline-flex gap-2 items-center text-xs font-medium rounded-lg border border-stone-300 px-3 py-2 bg-white hover:bg-stone-50 disabled:opacity-60"

function Detail({row,clock,now,serverOffset,close}) {
  const tape=useMarketFeed(row.symbol,true,serverOffset)
  return <div className="p-4 bg-stone-50 border-t border-stone-200">
    <div className="flex justify-end gap-2 mb-2">
      <button type="button" className={button} onClick={tape.reload} disabled={tape.busy}>
        <RefreshCw size={13} className={tape.busy?"animate-spin":""}/>Tải lại biểu đồ</button>
      <button type="button" aria-label="Đóng biểu đồ" className={button} onClick={close}><X size={14}/></button>
    </div>
    <LiveChart symbol={row.symbol} data={tape.data} busy={tape.busy} error={tape.error}
      reference={row.quote?.reference} now={now} active={clock.active} expectedDate={clock.date}/>
  </div>
}

function Notice({feed,board}) {
  const {view:v,busy,data,error}=feed
  const waiting=v.rows.filter(r=>r.quantity&&r.status).map(r=>r.symbol)
  const pending=v.rows.filter(r=>r.pending).map(r=>r.symbol)
  const message=error?"Mất kết nối với Vietcap. Tạm dừng cảnh báo và giữ giá gần nhất để đối chiếu.":
    !data&&busy?"Đang lấy giá và khối ngoại từ Vietcap…":
    !v.clock.active?"Cảnh báo tạm nghỉ. Chỉ xét mua bán trong phiên khớp liên tục.":
    !v.indexReady?"VN-Index trễ hoặc thiếu dữ liệu. Tạm ngừng cảnh báo mua bán.":
    !v.ready?"Đang xác minh dữ liệu cuối phiên. Tạm ngừng cảnh báo mua bán.":
    v.alerts.length?"Tín hiệu trong phiên":pending.length?"Chờ lượt khớp mới để xác nhận "+pending.join(", ")+".":"Chưa có mã nào xác nhận tín hiệu mua bán."
  const watch=v.clock.active&&v.ready
  return <div className={"px-4 sm:px-5 py-3 text-sm border-t border-stone-200 "+(error||v.risk?"bg-amber-50":"bg-[#f1f5ee]")}>
    <div role="status" aria-live="polite">
      <div className="flex gap-2 items-start text-[#183e33]"><Bell className="shrink-0 mt-0.5" size={16}/><span>{message}</span></div>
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
        <span className="flex items-center gap-1">{r.symbol}<ChartNoAxesCombined size={14}/></span>
        <span className="text-[11px] font-normal text-stone-500">{r.quantity?fmt(r.quantity)+" cp":"Theo dõi mua"}</span>
      </button>
    </td>
    <Cell label="Giá / %"><b>{fmt(q?.price)}</b><span className={"block text-xs "+tone(r.change)}>{signed(r.change,"%")}</span></Cell>
    <Cell label="Giờ khớp">{time(q?.time)}
      {(live||r.status)&&<span className="block lg:hidden mt-0.5">{badge}</span>}
    </Cell>
    <Cell label="GT khớp · tỷ" className="max-lg:text-left">{fmt(amount,2)}
      <span className="block text-stone-500 text-[11px]">{q?fmt(q.volume)+" cp":"—"}</span>
    </Cell>
    <Cell label="Ngoại ròng · tỷ" className={tone(net)}>
      <b>{flow(net)}</b>
      <span className="block relative mx-auto lg:ml-auto lg:mr-0 my-1 max-lg:mr-0 w-full max-w-24 rounded-sm h-1.5 bg-stone-200">
        {Number.isFinite(net)&&<span className={"absolute block h-full rounded-sm "+(net<0?"bg-rose-500 right-1/2":"bg-emerald-600 left-1/2")} style={{width:50*Math.abs(net)/peak+"%"}}/>}
        <span className="absolute inset-y-0 left-1/2 w-px bg-stone-400"/>
      </span>
    </Cell>
    <Cell label="Tỷ trọng">{r.quantity?percent(r.currentPct):"—"}</Cell>
    <Cell className="max-lg:hidden">{badge}</Cell>
  </tr>
}

export default function LivePanel({feed,board}){
  const {view:v,busy,error,data}=feed
  const [selected,pick]=useState("")
  const {clock,rows,index}=v
  const chosen=rows.find(r=>r.symbol===selected)
  const peak=Math.max(1,...rows.map(r=>Math.abs(r.quote?.foreign||0)))
  const count=rows.filter(r=>r.quantity&&r.quote).length
  const showing=index?.date===clock.date
  const fresh=clock.active&&v.indexReady&&!error
  return <section aria-label="Giá và dòng tiền trong phiên" className="min-w-0 rounded-2xl bg-[#fffdf8] border border-stone-300/70 overflow-hidden">
    <div className="p-4 sm:px-5 flex flex-wrap justify-between items-center gap-3">
      <div>
        <div className="flex gap-2 items-center flex-wrap text-[#183e33]">
          <Activity size={18}/><h3 className="font-semibold">Dòng tiền trong phiên</h3>
          <span className={"rounded-md px-2 py-1 text-xs "+(fresh?"bg-emerald-100 text-emerald-900":"bg-stone-100 text-stone-600")}>{clock.phase}</span>
        </div>
        <p className="mt-1 text-xs text-stone-600">{date(clock.date)} · Vietcap · {count}/{v.book.rows.length} mã đang giữ có khớp</p>
      </div>
      <div className="text-sm">
        <span className="text-stone-600">VN-Index </span><b>{showing?fmt(index.price,2):"—"}</b>
        {showing&&<><b className={"ml-2 "+tone(v.ixChange)}>{signed(v.ixChange,"%")}</b>
          <p className="mt-1 text-xs text-stone-600">{time(index.time)} · {fmt(index.up)} tăng · {fmt(index.down)} giảm</p></>}
      </div>
      <div className="flex items-center gap-3">
        <span className="text-xs text-stone-600 text-right">{clock.poll?"Tự kiểm tra 15 giây":"Giá phiên gần nhất"}
          <span className="block mt-1">{data?"Máy chủ "+time(data.asOf):"Giờ Việt Nam"}</span>
        </span>
        <button type="button" className={button} disabled={busy} onClick={feed.reload}><RefreshCw size={14} className={busy?"animate-spin":""}/>Tải giá</button>
      </div>
    </div>
    <Notice board={board} feed={feed}/>
    <div className="overflow-x-auto">
      <table className="w-full text-sm block lg:table">
        <thead className="hidden lg:table-header-group bg-stone-100 text-stone-600 text-xs">
          <tr>{["Mã / Số lượng","Thị giá (đ)","Giờ khớp","Giá trị khớp (tỷ)","Ngoại ròng (tỷ)","Tỷ trọng","Cảnh báo"].map((s,i)=>
            <th key={s} className={"px-3 py-2.5 font-medium "+(i?"text-right":"text-left pl-5")}>{s}</th>)}</tr>
        </thead>
        <tbody className="block lg:table-row-group">{rows.map(r=><Row key={r.symbol} row={r} clock={clock}
          selected={r===chosen} peak={peak} onSelect={()=>{
            pick(chosen===r?"":r.symbol)
            if(chosen!==r)requestAnimationFrame(()=>document.getElementById("intraday-chart")?.scrollIntoView({block:"start"}))
          }}/>)}</tbody>
      </table>
    </div>
    {chosen&&<div id="intraday-chart"><Detail key={chosen.symbol} row={chosen} clock={clock} now={feed.now} serverOffset={feed.serverOffset} close={()=>pick("")}/></div>}
    <div className="px-4 sm:px-5 py-3 border-t border-stone-200 text-xs text-stone-600 leading-5">
      <p>Chọn mã để xem biểu đồ 1 phút và mua bán chủ động. Ngoại ròng là giá trị mua trừ bán của khối ngoại từ đầu phiên. Thanh ngang so sánh giữa các mã.</p>
      <details className="mt-1">
        <summary className="font-semibold text-[#183e33] cursor-pointer">Điều kiện cảnh báo trong phiên</summary>
        <div className="space-y-1 mt-2 max-w-4xl">
          <p>Giờ Việt Nam 09:15–11:30 và 13:00–14:30. Chỉ cảnh báo khi mở My Holdings, có hai lần kiểm tra liên tiếp với giờ khớp mới và khối lượng tăng. Tạm dừng nếu giá mã hoặc VN-Index trễ hơn 90 giây, thiếu dữ liệu hay giá tham chiếu lệch hơn 1% so với giá đóng cửa trước.</p>
          <p><b>Cân nhắc bán</b> khi kế hoạch cuối phiên đã đề xuất giảm, giá giảm ít nhất 0,5% so với tham chiếu, khối ngoại bán ròng và giá dưới MA20 hoặc yếu hơn VN-Index.</p>
          <p><b>Cân nhắc mua lại</b> khi kế hoạch cho phép mua, giá tăng ít nhất 0,5%, không yếu hơn VN-Index, trên MA20 và MA50, khối ngoại mua ròng. Chỉ số phải tăng với số mã tăng nhiều hơn số mã giảm.</p>
          <p>Số lượng tối đa nằm trong kế hoạch cuối phiên, tính theo lô 100. Chỉ dùng tiền khả dụng đã nhập. Cập nhật số dư sau khi giao dịch. Các quy tắc tham khảo chưa được kiểm định lợi nhuận và không tự đặt lệnh.</p>
          <p>Dữ liệu <a className="underline" href="https://trading.vietcap.com.vn/" target="_blank" rel="noreferrer">Vietcap</a> có thể trễ và khác nguồn cuối phiên. Đối chiếu bảng giá công ty chứng khoán trước khi quyết định.</p>
        </div>
      </details>
    </div>
  </section>
}
