"use client";
import {ArrowRight,CheckCircle2,ChevronDown,CircleDashed,ChartNoAxesCombined} from "lucide-react";

const fmt=(v,d=0)=>Number.isFinite(v)?v.toLocaleString("vi-VN",{maximumFractionDigits:d}):"—";
const percent=v=>Number.isFinite(v)?fmt(v,2)+"%":"—";
const signed=(v,suffix)=>Number.isFinite(v)?(v>0?"+":"")+fmt(v,2)+suffix:"—";
const date=d=>d?d.split("-").reverse().join("/"):"—";
const amount=n=>Number.isFinite(n)?fmt(n)+" đ":"—";
const ratio=v=>Number.isFinite(v)?fmt(v,2)+"×":"—";
const tones={SELL:"bg-rose-50 text-rose-800",BUY:"bg-emerald-100 text-emerald-900",HOLD:"bg-sky-50 text-sky-900",ODD:"bg-amber-50 text-amber-900",WAIT:"bg-stone-100 text-stone-600"};

export function actionLabel(item) {
  if(!item.units)return item.signal;
  return (item.action==="SELL"?"Bán":item.signal)+" "+fmt(item.units);
}

function Condition({ok,children}) {
  return <li className={"flex items-start gap-2 "+(ok?"text-emerald-800":"text-stone-700")}>
    {ok?<CheckCircle2 aria-label="Đạt" size={15} className="shrink-0 mt-0.5"/>:
      <CircleDashed aria-label="Chưa đạt" size={15} className="shrink-0 mt-0.5"/>}
    <span>{children}</span>
  </li>;
}

function Checklist({item,board}) {
  const r=item.row,m=board.market;
  const indexOK=!m.issue && board.marketPct>.10;
  const verified=!r.issue;
  return <div>
    <h4 className="font-semibold text-[#183e33] mb-2">{item.action==="BUY"?"Điều kiện mua đã đạt":"Khi nào mua lại?"}</h4>
    <ul className="space-y-1.5 text-xs leading-5">
      <Condition ok={indexOK}>VN-Index đóng trên MA20 hai phiên liên tiếp, khối lượng bình quân 5 phiên đạt ít nhất 90% bình quân 20 phiên trước đó ({ratio(m.volume5Ratio)}).</Condition>
      <Condition ok={verified&&r.above&&r.last?.adjusted>r.ma50}>Giá điều chỉnh trên MA20 hai phiên và phiên mới nhất trên MA50.</Condition>
      <Condition ok={verified&&r.liquid}>Khối lượng 5 phiên so với 20 phiên liền trước đạt từ 0,90×. Hiện tại {verified?ratio(r.volume5Ratio):"—"}.</Condition>
      {!r.fund&&<>
        <Condition ok={verified&&r.rs>0}>Lợi suất 20 phiên cao hơn VN-Index ({verified?signed(r.rs," điểm %"):"—"}).</Condition>
        <Condition ok={verified&&r.flowOK}>Khối ngoại mua ròng 5 phiên ({verified?signed(r.net5," tỷ"):"—"}).</Condition>
      </>}
      <Condition ok={!board.partial&&!board.missingFlow&&!board.riskLevel&&!item.blocked}>Đủ dữ liệu các vị thế và chưa chạm ngưỡng dừng mua.</Condition>
      <Condition ok={item.action==="BUY"}>Còn hạn mức và tiền khả dụng để mua tối thiểu 100 đơn vị sau khi xét các điều kiện trên.</Condition>
    </ul>
    <p className="mt-2 text-xs text-stone-500">Đánh giá lại khi chốt phiên. {r.fund?"ETF dùng xu hướng và thanh khoản, không yêu cầu ngoại ròng dương. ":""}Mỗi lần mua tối đa {r.fund?"5%":"2,5%"} ngân sách.</p>
  </div>;
}

function Advice({item,board,open}) {
  const r=item.row;
  const net=r.issue?null:r.net5;
  const disabled=item.blocked;
  return <details className="group border-t border-stone-200 scroll-mt-3" id={"advice-"+r.symbol}>
    <summary className="grid cursor-pointer list-none items-center grid-cols-[minmax(0,1fr)_auto_16px] sm:grid-cols-[minmax(150px,1fr)_minmax(80px,0.65fr)_minmax(140px,1fr)_16px] gap-x-2 gap-y-1.5 px-3 sm:px-5 py-3 hover:bg-stone-50 group-open:bg-[#eff4ee] [&::-webkit-details-marker]:hidden">
      <span className="flex items-center flex-wrap gap-1.5">
        <b className="text-[#183e33] text-sm min-w-11">{r.symbol}</b>
        <span className={"rounded-md px-2 py-1 text-xs font-semibold "+tones[item.action]}>{actionLabel(item)}</span>
      </span>
      <span className={"text-xs sm:text-right max-sm:row-start-2 "+(net>0?"text-emerald-700":net<0?"text-rose-700":"text-stone-500")}>
        <span className="sm:hidden">Ngoại 5 phiên </span>{signed(net," tỷ")}
      </span>
      <span className="text-right text-xs sm:text-sm max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1">
        <span className="flex justify-end items-center gap-1 text-stone-600">{percent(r.currentPct)}<ArrowRight size={13}/><b className="text-[#183e33]">{percent(item.afterPct)}</b></span>
        <span className="block text-xs text-stone-500 mt-0.5">{disabled?"Chưa tính":(item.action==="BUY"?"Sau mua ":"Giữ ")+fmt(item.afterQty)+" cp"}</span>
      </span>
      <ChevronDown className="max-sm:row-span-2 max-sm:row-start-1 max-sm:col-start-3 text-stone-500 group-open:rotate-180" size={16}/>
    </summary>
    <div className="grid lg:grid-cols-2 gap-4 p-4 sm:px-5 bg-stone-50/60 text-sm leading-6">
      <div>
        <h4 className="font-semibold text-[#183e33]">{r.symbol} · {disabled?"Tạm dừng khuyến nghị":item.signal}</h4>
        <p className="mt-1">{item.reason}</p>
        {!disabled&&<p className="mt-2">Đang có {fmt(r.quantity)} cp. {item.units>0?actionLabel(item)+" cp, khoảng "+amount(item.value)+". ":""}Sau điều chỉnh còn <b>{fmt(item.afterQty)} cp ({percent(item.afterPct)})</b>. Trần phân bổ {percent(item.ceilingPct)}.</p>}
        {!disabled&&item.afterQty%100!==0&&<p className="text-xs text-amber-900">Còn {item.afterQty%100} cp lô lẻ trong số lượng sau điều chỉnh.</p>}
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-stone-600">
          <span>Giá ngày {date(r.last?.date)}<b className="block text-stone-800">{amount(r.price)}</b></span>
          <span>MA20 / MA50<b className="block text-stone-800">{fmt(r.ma20)} / {fmt(r.ma50)}</b></span>
          <span>Ngoại ròng phiên<b className="block text-stone-800">{r.issue?"—":signed(r.last?.foreign," tỷ")}</b></span>
          <span>Giá trị khớp lệnh<b className="block text-stone-800">{!r.issue&&r.last?.turnover!=null?fmt(r.last.turnover,2)+" tỷ":"—"}</b></span>
        </div>
        <button type="button" onClick={()=>open(r.symbol)} className="mt-3 inline-flex items-center gap-2 text-[#183e33] font-medium underline underline-offset-4"><ChartNoAxesCombined size={16}/>Biểu đồ {r.symbol}</button>
      </div>
      <Checklist item={item} board={board}/>
    </div>
  </details>;
}

export default function DailyPlan({board:b,plan,open,busy,session}) {
  const held=plan.rows.filter(p=>p.row.quantity>0);
  const watch=plan.rows.filter(p=>!p.row.quantity);
  const pending=plan.rows.filter(p=>p.blocked&&p.row.quantity>0);
  return <section className="min-w-0 rounded-2xl border border-stone-300/70 bg-[#fffdf8] overflow-hidden">
    <div className="flex flex-wrap justify-between items-center gap-2 px-4 sm:px-5 pt-4">
      <h3 className="font-semibold text-[#183e33]">Khuyến nghị cuối phiên · {date(session.date)}</h3>
      {!busy&&<span className="rounded-md bg-[#e9f0e7] text-[#183e33] px-2.5 py-1 text-xs font-semibold">{b.regime}</span>}
    </div>
    {!plan.ready?<p role="status" className="p-4 text-sm text-amber-900">{busy?"Đang kiểm tra dữ liệu. Tạm ẩn khuyến nghị.":(b.market.issue?"VN-Index · "+b.market.issue:"Chưa xác minh đủ giá các vị thế")+". Tạm dừng đề xuất mua bán và tỷ trọng."}</p>:<>
      <div className="px-4 sm:px-5 pt-3 pb-4 text-sm text-stone-700 space-y-2">
        <p>VN-Index {fmt(b.market.last?.close,2)} · MA20 {fmt(b.market.ma20,2)} · Ngoại ròng 5 phiên {signed(b.market.net5," tỷ")}</p>
        <div className="grid sm:grid-cols-3 grid-cols-2 gap-3">
          <div><p className="text-xs text-stone-500">Tổng bán dự kiến</p><b className="text-rose-800">{amount(b.sell)}</b></div>
          <div><p className="text-xs text-stone-500">Tổng mua dự kiến</p><b className="text-emerald-800">{b.buy?amount(b.buy):"Chưa mua"}</b></div>
          <div className="max-sm:col-span-2"><p className="text-xs text-stone-500">Cổ phiếu và ETF sau điều chỉnh</p><b>{percent(plan.afterPct)}</b> · Trần {percent(plan.capPct)}</div>
        </div>
        {b.riskLevel>0&&<p className="text-rose-800">{b.riskRule} · Giảm {amount(b.loss)} so với mốc gốc.</p>}
        {!!pending.length&&<p className="text-amber-900 text-xs">Chờ dữ liệu {pending.map(p=>p.symbol).join(", ")}. Chưa mở mua mới. Tỷ trọng tổng vẫn tính các vị thế này theo giá gần nhất.</p>}
        {plan.over>0&&<p className="text-amber-900 text-xs">Sau phần giảm dự kiến còn {amount(plan.afterEquity)}, vượt trần {amount(b.cap)}. Kiểm tra mã chờ dữ liệu và lô lẻ.</p>}
        <p className="text-xs text-stone-600">Bấm vào từng dòng để xem lý do và điều kiện mua lại. Tỷ trọng hiện tại → đề xuất tính trên tổng tài sản.</p>
      </div>
      <div className="hidden sm:grid grid-cols-[minmax(150px,1fr)_minmax(80px,0.65fr)_minmax(140px,1fr)_16px] gap-2 px-5 py-2 bg-stone-100 text-xs text-stone-600">
        <span>Mã · Hành động</span><span className="text-right">Ngoại ròng 5 phiên</span><span className="text-right">Tỷ trọng → Đề xuất</span>
      </div>
      {held.map(p=><Advice key={p.symbol} item={p} board={b} open={open}/>)}
      {!!watch.length&&<div className="bg-stone-100 px-4 sm:px-5 py-2 text-xs font-medium text-stone-600">Theo dõi mua lại · Chưa nắm giữ</div>}
      {watch.map(p=><Advice key={p.symbol} item={p} board={b} open={open}/>)}
      <div className="px-4 sm:px-5 py-3 text-xs leading-5 text-stone-500 border-t border-stone-200">
        <p>Đề xuất theo lô 100, trước phí, thuế và trượt giá. Sức mua chỉ dùng tiền khả dụng ({amount(b.available)}). Giữ mã có số lượng 0 trong danh sách để tiếp tục theo dõi mua lại.</p>
        <p>Trong chế độ phòng thủ, số lượng giữ tối đa theo cài đặt và trần rủi ro. Khối ngoại mua ròng vẫn có thể đi kèm đề xuất giảm. Tín hiệu tham khảo, chưa kiểm định hiệu quả và không tự đặt lệnh.</p>
      </div>
    </>}
  </section>;
}
