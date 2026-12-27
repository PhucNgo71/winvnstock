"use client";
import {useEffect,useMemo,useState,useRef} from "react";
import {ArrowDownRight, ArrowUpRight, Bell, ChartNoAxesCombined, Check, RefreshCw, Settings2, CircleDashed} from "lucide-react";
import {buildBoard,marketSymbol} from "./dailyEngine.mjs";
import {localSetup,useDaily} from "./useDaily";
import {useStrategies} from "./useStrategies";
import DailyCharts from "./DailyCharts";
import DailyAccount,{OpenButton} from "./DailyAccount";
import HoldingsPanel from "./HoldingsPanel";

const fmt=(n,d=2)=>Number.isFinite(n)?n.toLocaleString("vi-VN",{maximumFractionDigits:d}):"—";
const signed=(n,unit="")=>Number.isFinite(n)?(n>0?"+":"")+fmt(n)+unit:"—";
const date=s=>s?s.split("-").reverse().join("/"):"—";
const money=n=>Number.isFinite(n)?(Math.abs(n)>=1e9?fmt(n/1e9,4)+" tỷ":fmt(n/1e6)+" tr"):"—";
const pct=n=>Number.isFinite(n)?fmt(n)+"%":"—";
const color=n=>n>0?"text-emerald-700":n<0?"text-rose-700":"text-stone-500";
const tile="rounded-2xl border border-stone-300/70 bg-[#fffdf8] p-4 sm:p-5 min-w-0";
const smallBtn="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white/60 px-3 py-2.5 text-sm font-medium hover:border-stone-500 disabled:opacity-60";
const tones={BUY:"bg-emerald-100 text-emerald-900",SELL:"bg-rose-100 text-rose-800",HOLD:"bg-sky-100 text-sky-900",WAIT:"bg-stone-100 text-stone-600",ODD:"bg-amber-100 text-amber-900"};

function CheckLine({ok,children}){
  return <li className={"flex items-start gap-2 py-1.5 "+(ok?"text-emerald-800":"text-stone-600")}>
    {ok?<Check size={16} className="mt-0.5 shrink-0" aria-label="Đạt"/>:<CircleDashed size={15} className="mt-0.5 shrink-0" aria-label="Chưa đạt"/>}
    <span>{children}</span></li>;
}

function Summary({board:b,setup,session}) {
  const m=b.market;
  const weight=b.nav>0?100*b.equity/b.nav:null;
  return <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
    <section className="rounded-2xl p-5 bg-[#183e33] text-white">
      <div className="flex justify-between gap-3 text-sm items-center"><span>VN-Index</span><span className="text-xs bg-white/10 rounded-md px-2 py-1 text-[#f3dda4]">{b.regime}</span></div>
      <div className="flex items-baseline gap-3 my-2"><strong className="text-3xl font-semibold">{fmt(m.last?.close)}</strong>
        <span className={m.change<0?"text-rose-200":"text-emerald-200"}>{signed(m.change,"%")}</span></div>
      <div className="text-xs leading-6 text-emerald-50/90">MA20 {fmt(m.ma20)} · MA50 {fmt(m.ma50)}<br/>Ngoại ròng {signed(m.last?.foreign," tỷ")} · {date(m.last?.date)}</div>
    </section>
    <section className={tile}>
      <div className="text-sm text-stone-600">Tỷ trọng cổ phiếu và ETF</div>
      <div className="flex items-baseline gap-x-3 flex-wrap my-2"><strong className="text-3xl text-[#183e33] font-semibold">{pct(weight)}</strong>
        <span className="text-sm">Trần {b.cap!=null&&b.nav>0?pct(100*b.cap/b.nav):"—"}</span></div>
      <div className="relative h-2 my-3 rounded-full bg-stone-200">
        <div className="h-full bg-[#b67a30] rounded-full" style={{width:(weight||0)+"%"}}/>
        {b.cap!=null&&b.nav>0&&<span className="absolute bg-[#183e33] -top-1 h-4 w-0.5" style={{left:100*b.cap/b.nav+"%"}}/>}
      </div>
      <p className="text-xs text-stone-600 leading-5">Đang giữ {money(b.equity)} · Trần {money(b.cap)}</p>
    </section>
    <section className={tile+" sm:col-span-2 lg:col-span-1"}>
      <div className="flex items-center justify-between gap-2 text-sm text-stone-600"><span>Tài sản {b.partial?"tạm tính":"theo giá đóng cửa"}</span><span>{date(session.date).slice(0,5)}</span></div>
      <div className="flex items-baseline gap-x-3 flex-wrap mt-2 mb-1"><strong className="text-3xl text-[#183e33] font-semibold">{money(b.nav)}</strong></div>
      <div className="text-xs leading-6 text-stone-600">
        So với mốc gốc <strong className={color(-b.loss)}>{b.loss==null?"—":signed(-b.loss/1e6," tr")}</strong> · Khả dụng {money(setup.account.available)}
        <br/>Ngân sách {money(b.budget)} · Ngưỡng lỗ {money(b.limit)}
      </div>
    </section>
  </div>;
}

function AlertSummary({board:b,configured,busy}){
  const waiting=b.rows.filter(r=>r.issue||r.flowMissing);
  const sells=b.rows.filter(r=>r.action==="SELL"),buys=b.rows.filter(r=>r.action==="BUY");
  const volume=arr=>arr.map(r=>r.symbol+" "+fmt(r.units,0)).join(" · ");
  return <section aria-live="polite" className={tile+" space-y-2 text-sm leading-6"}>
    <div className="flex items-center gap-2 text-[#183e33]"><Bell size={17}/><h3 className="font-semibold text-base">Cảnh báo cuối phiên</h3></div>
    {busy?<p>Đang kiểm tra giá và dòng tiền. Tạm ẩn gợi ý giao dịch.</p>:<>
      {!configured&&<p>Cần xác nhận số dư và phần giữ phòng thủ trước khi tính số lượng.</p>}
      {b.market.issue&&<p className="text-amber-900">VN-Index · {b.market.issue}. Tạm dừng tính mua và bán.</p>}
      {!b.market.issue&&configured&&b.nav==null&&<p>Thiếu giá để định giá cả danh mục. Tạm dừng tính số lượng.</p>}
      {!b.market.issue&&configured&&b.nav!=null&&!b.ready&&<p>Chưa xác minh đủ các vị thế. Tài sản chỉ là ước tính, tạm dừng tính số lượng mua và bán.</p>}
      {b.ready&&<>
        {b.riskLevel>0&&<p className="text-rose-800 font-medium">{b.riskRule} · Mức giảm tạm tính {money(b.loss)}</p>}
        {sells.length>0&&<p><strong className="text-rose-800">Cân nhắc giảm {money(b.sell)}</strong> · {volume(sells)}</p>}
        {b.equity-b.sell>b.cap&&<p className="text-amber-900">Sau phần giảm trên, cổ phiếu và ETF vẫn còn khoảng {money(b.equity-b.sell)}, vượt trần {money(b.cap)}. Kiểm tra các mã chờ giá và lô lẻ trước khi quyết định.</p>}
        {buys.length>0?<p><strong className="text-emerald-800">Cân nhắc mua {money(b.buy)}</strong> · {volume(buys)}</p>:
          <p><b>Chưa mở mua.</b> {b.regime==="Phòng thủ"?"Chờ chỉ số vượt MA20 hai phiên và thanh khoản xác nhận.":b.partial||b.missingFlow?"Đợi đủ giá và dòng tiền các vị thế.":b.riskLevel?"Đã chạm ngưỡng quản trị rủi ro.":b.equity>=b.cap?"Tỷ trọng đã chạm trần.":!b.canBuy||!b.rows.some(r=>r.confirm)?"Chưa đủ tín hiệu kết hợp.":"Kiểm tra tiền khả dụng và hạn mức từng lô."}</p>}
        {!sells.length&&!buys.length&&<p>Chưa có đề xuất thay đổi theo lô chẵn.</p>}
      </>}
      {waiting.length>0&&<p className="text-amber-900">Tạm dừng từng mã · {waiting.map(r=>r.symbol+" ("+(r.issue?date(r.last?.date):"thiếu ngoại ròng")+")").join(", ")}. {b.partial||b.missingFlow?"Có vị thế thiếu dữ liệu, tạm khóa mua mới.":""}</p>}
      {b.ready&&<p className="text-xs text-stone-500">Số lượng tham khảo làm tròn theo lô 100. Giá trị trước phí, thuế và trượt giá. Không tính tiền bán dự kiến vào sức mua.</p>}
    </>}
  </section>;
}

function SignalTable({board:b,selected,pick,busy}){
  return <section className="rounded-2xl border border-stone-300/70 bg-[#fffdf8] min-w-0 overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-4">
      <div><h3 className="font-semibold text-[#183e33]">Dòng tiền và tỷ trọng từng mã</h3><p className="text-xs text-stone-500 mt-1">Chọn mã để xem điều kiện và biểu đồ. Dòng tiền tính bằng tỷ đồng.</p></div>
      <button className={smallBtn} onClick={()=>pick(marketSymbol)}><ChartNoAxesCombined size={15}/>VN-Index</button>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-right text-sm whitespace-nowrap">
        <thead className="text-xs text-stone-600 bg-stone-100"><tr>
          {["Mã","Cân nhắc","Giá (đ)","Tỷ trọng → Trần mã","Ngoại phiên","Ngoại 5 phiên","Tự doanh","Khớp lệnh","KL / TB20"].map((v,i)=>
            <th key={v} className={"font-medium px-3 py-3 "+(!i?"text-left sticky left-0 bg-stone-100 z-10":"")}>{v}</th>)}
        </tr></thead>
        <tbody>{b.rows.map(r=>{
          const active=selected===r.symbol;
          const tone=active?"bg-[#e9f0e7]":"bg-[#fffdf8]";
          const status=busy?"WAIT":r.action;
          return <tr key={r.symbol} className={tone+" border-t border-stone-200 cursor-pointer hover:bg-stone-50"} onClick={()=>pick(r.symbol)}>
            <td className={"sticky left-0 text-left px-3 "+tone}><button aria-pressed={active} className="text-left py-3 font-bold text-[#183e33]" onClick={e=>{e.stopPropagation();pick(r.symbol)}}>
              {r.symbol}<span className="block text-[11px] text-stone-500 font-normal">{date(r.last?.date).slice(0,5)}</span>
            </button></td>
            <td className="px-3"><span className={"inline-flex gap-1 items-center text-xs font-medium px-2 py-1.5 rounded-lg "+tones[status]}>
              {status==="SELL"?<ArrowDownRight size={13}/>:status==="BUY"?<ArrowUpRight size={13}/>:null}
              {busy?"Đang tải":r.issue?"Chờ giá":r.flowMissing?"Chờ dòng tiền":r.actionText}{!busy&&r.units>0?" "+fmt(r.units):""}</span>
            </td>
            <td className="px-3">{fmt(r.price)}<span className={"block text-xs "+color(r.change)}>{signed(r.change,"%")}</span></td>
            <td className="px-3">{pct(r.currentPct)} <span className="text-stone-400">→</span> <strong>{busy?"—":pct(r.targetPct)}</strong></td>
            {[r.last?.foreign,r.net5,r.last?.dealer].map((n,i)=><td key={i} className={color(n)+" px-3"}>{signed(n)}</td>)}
            <td className="px-3">{fmt(r.last?.turnover)}</td><td className="px-3">{r.ratio!=null?fmt(r.ratio)+"×":"—"}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <p className="px-4 py-3 text-xs text-stone-500 border-t border-stone-200">Dấu — là thiếu số liệu. Tỷ trọng tính trên tài sản gồm tiền mặt. Trần mã là tỷ trọng tối đa theo quy tắc, có thể cao hơn mức mua được ngay.</p>
  </section>;
}

function Details({r,board:b,busy,strategy}){
  const ix=r.symbol===marketSymbol;
  return <div className="grid lg:grid-cols-[minmax(0,1.9fr)_minmax(270px,1fr)] gap-4 items-start">
    <DailyCharts bars={r.bars} symbol={r.symbol} marketBars={b.market.bars} strategy={strategy}/>
    <section className={tile+" text-sm leading-6"}>
      <h3 className="text-lg font-semibold text-[#183e33]">{ix?"VN-Index":r.symbol} · {date(r.last?.date)}</h3>
      <div className="grid grid-cols-2 gap-3 mt-4">
        {[[ix?"Điểm đóng cửa":"Giá đóng cửa",fmt(r.last?.close)],["Thay đổi",signed(r.change,"%")],["MA20",fmt(r.ma20)],["MA50",fmt(r.ma50)],["Ngoại ròng 5 phiên",signed(r.net5," tỷ")],["Khớp phiên gần nhất",fmt(r.last?.turnover)+(r.last?.turnover?" tỷ":"")]].map(([k,v])=>
          <div key={k}><p className="text-xs text-stone-500">{k}</p><strong className="font-medium">{v}</strong></div>)}
      </div>
      {!ix&&<div className="mt-4 border-y py-3 border-stone-200">
        <div>Đang giữ <b>{fmt(r.quantity)}</b> · Trần <b>{busy?"—":fmt(r.target)}</b></div>
        <p className="text-stone-600">{busy?"Đang kiểm tra":r.reason}</p>
        {!busy&&r.units>0&&<p className="mt-1 font-semibold">{r.actionText} {fmt(r.units)} · khoảng {money(r.units*r.price)}</p>}
      </div>}
      <h4 className="font-semibold pt-4">{ix?"Tín hiệu thị trường":"Điều kiện mở mua"}</h4>
      <ul className="text-sm">
        <CheckLine ok={!r.issue&&!b.market.issue&&!busy}>Dữ liệu đủ 50 phiên và đúng ngày</CheckLine>
        {!ix&&<CheckLine ok={b.marketPct>.1&&!b.market.issue}>Thị trường qua giai đoạn phòng thủ</CheckLine>}
        <CheckLine ok={r.above}>Hai phiên liên tiếp trên MA20</CheckLine>
        <CheckLine ok={ix?r.up:r.last?.adjusted>r.ma50&&r.ma50}>{ix?"MA20 tăng và trên MA50":"Giá điều chỉnh trên MA50"}</CheckLine>
        <CheckLine ok={r.liquid}>Khối lượng bình quân 5 phiên đạt 90% trung bình 20 phiên trước</CheckLine>
        {!ix&&!r.fund&&<>
          <CheckLine ok={r.rs>0}>Mạnh hơn chỉ số trong 20 phiên · {signed(r.rs," điểm %")}</CheckLine>
          <CheckLine ok={r.flowOK}>Khối ngoại mua ròng sau 5 phiên</CheckLine>
        </>}
        {!ix&&<CheckLine ok={b.canBuy&&!busy&&b.buy>0&&r.action==="BUY"}>Đủ tiền, hạn mức và điều kiện cho một lô</CheckLine>}
      </ul>
      <a className="text-xs text-stone-500 underline block mt-3" href={"https://cafef.vn/du-lieu/lich-su-giao-dich-"+r.symbol.toLowerCase()+(ix?"-7.chn":"-1.chn")} target="_blank" rel="noreferrer">Đối chiếu trên CafeF</a>
    </section>
  </div>;
}

function Rules({budget}){
  return <details className={tile+" text-sm leading-6"}>
    <summary className="cursor-pointer font-semibold text-[#183e33]">Khi nào giảm, khi nào mua lại?</summary>
    <div className="grid md:grid-cols-2 gap-5 mt-4">
      <div className="space-y-2">
        <h4 className="font-semibold">Tỷ trọng theo xu hướng</h4>
        <p>Phòng thủ tối đa 10% ngân sách. Giảm phần vượt số lượng phòng thủ hoặc trần từng mã. Hồi phục tối đa 15% khi VN-Index đóng trên MA20 hai phiên và thanh khoản xác nhận. Nâng trần lên 20% nếu MA20 tăng so với 5 phiên trước và nằm trên MA50. Đây là trần trước khi áp dụng giới hạn rủi ro bên dưới.</p>
        <p>Khi thị trường hồi phục hoặc tăng, giữ vị thế trong giới hạn. Giảm về phần phòng thủ khi giá dưới MA20 hai phiên, dưới MA50 và khối ngoại bán ròng 5 phiên. ETF chỉ cần điều kiện giá để giảm. Nếu tổng vượt trần, thu nhỏ theo tỷ lệ.</p>
        <p>Phần còn lại chia đều cho mã đủ điều kiện. Trần mỗi cổ phiếu là 5%, mỗi ETF theo dõi là 10% ngân sách. Mỗi lần cân nhắc mua tối đa 2,5% hoặc 5% tương ứng, theo thứ tự danh mục. Dự phòng 0,5% chi phí mua. So sánh khối lượng bình quân 5 phiên với 20 phiên ngay trước nhóm này.</p>
        <p>ETF chỉ số theo dõi không bắt buộc vượt VN-Index hoặc có ngoại mua ròng. Xem các điều kiện bên cạnh biểu đồ. Cảnh báo là gợi ý theo quy tắc, chưa được kiểm định khả năng sinh lời.</p>
      </div>
      <div className="space-y-2">
        <h4 className="font-semibold">Giới hạn khi tài sản giảm</h4>
        <p>Mốc lỗ so với tài sản gốc, tính theo ngân sách đã đặt. Trần thực tế có thể thấp hơn do giả định phần cổ phiếu giảm đồng loạt 40% và chừa 0,5% ngân sách cho biến động và chi phí. Mức lỗ thực tế có thể cao hơn ngưỡng.</p>
        {[[.015,"Dừng tăng tỷ trọng"],[.025,"Giảm trần còn 5%"],[.0375,"Giảm trần còn 2,5%"],[.05,"Dừng mua và rà soát toàn bộ"]].map(([n,label])=>
          <div className="flex justify-between gap-2 border-b border-stone-200" key={n}><span>{label}</span><b>{budget?money(n*budget):pct(n*100)}</b></div>)}
        <p className="text-xs text-stone-600">Thời điểm kiểm tra sau 16h Việt Nam theo <a className="underline" href="https://www.hsx.vn/lich-giao-dich/hose--thong-bao-ve-viec-cong-bo-lich-nghi-giao-dich-trong-nam-2027/2520608" target="_blank" rel="noreferrer">lịch HOSE đến hết 2027</a>. Tự doanh có thể trễ. Không tự đặt lệnh hay gửi thông báo ra ngoài.</p>
      </div>
    </div>
  </details>;
}

export default function DailyBoard({holdingsMode=false,showDaily,onSell,CloseDialog,legacy}){
  const [setup,setSetup]=useState(null);
  const [editing,setEditing]=useState(false);
  const [selected,setSelected]=useState(marketSymbol);
  const [saved,setSaved]=useState(false);
  const [revision,setRevision]=useState(0);
  const scrollToChart=useRef(false);
  const live=useDaily(setup?.account,revision);
  const {feed,session,busy,stamp}=live;
  const board=useMemo(()=>setup&&buildBoard(setup.account,feed,session,setup.configured),[feed,setup,session]);
  // Between ATC and 16h the plan stays paused. A preview can still use the
  // preceding complete session, verified independently of today's prints.
  const modelSession=useMemo(()=>session.pending?{...session,pending:false}:session,[session]);
  const modelBoard=useMemo(()=>setup&&session.pending?
    buildBoard(setup.account,feed,modelSession,setup.configured):board,[board,session,modelSession,setup,feed]);
  const strategies=useStrategies(modelBoard,modelSession,busy,stamp);
  const refresh=()=>{live.refresh();strategies.refresh()};
  useEffect(()=>{
    setSetup(localSetup());
    const changed=e=>{if(e.key?.startsWith("winvnstock-")&&!e.key.includes("session"))setSetup(localSetup())};
    window.addEventListener("storage",changed);
    return ()=>window.removeEventListener("storage",changed);
  },[]);
  useEffect(()=>{
    if(!holdingsMode&&scrollToChart.current){
      scrollToChart.current=false;
      document.getElementById("daily-inspect")?.scrollIntoView({block:"start"});
    }
  },[holdingsMode]);
  if(!board)return <p className="py-8 text-center text-stone-500">Đang đọc sổ theo phiên…</p>;
  const active=board.rows.find(r=>r.symbol===selected)||board.market;
  const done=live.done;
  const errors=Object.values(feed).filter(r=>r?.error).length;
  const pick=s=>{setSelected(s);document.getElementById("daily-inspect")?.scrollIntoView({block:"start"})};
  const open=s=>{setSelected(s);setEditing(false);scrollToChart.current=true;showDaily()};
  const edit=()=>{setEditing(true);setSaved(false);document.getElementById("portfolio-title")?.scrollIntoView({block:"start"})};
  const update=next=>{setSetup(next);setEditing(false);setSaved(true);if(next.quotesChanged)setRevision(n=>n+1)};
  const dashboard=holdingsMode&&setup.configured;
  const cached=Object.values(feed).some(s=>s?.fromCache);
  return <main className="space-y-4 tabular-nums min-w-0">
    {(!dashboard||editing)&&<div className="flex justify-between items-center flex-wrap gap-3">
      <div><h2 id="portfolio-title" className="text-2xl font-semibold tracking-tight text-[#183e33]">{holdingsMode?"My Holdings":"Dòng tiền theo phiên"}</h2>
        <p className="text-xs sm:text-sm text-stone-600 mt-1">{holdingsMode?"Dữ liệu cuối phiên ":"Phiên "}{date(session.date)} · CafeF · {busy?"Đang kiểm tra "+done+"/"+(setup.account.positions.length+1):"Kiểm tra "+(stamp?.toLocaleTimeString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",hour:"2-digit",minute:"2-digit"})||"—")+" giờ Việt Nam"}</p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <button className={smallBtn} onClick={refresh} disabled={busy}><RefreshCw className={busy?"animate-spin":""} size={15}/>{holdingsMode?"Cập nhật giá đóng cửa":"Cập nhật"}</button>
        <button className={smallBtn} onClick={()=>{setEditing(!editing);setSaved(false)}} aria-expanded={editing}><Settings2 size={16}/>Số dư &amp; giới hạn</button>
      </div>
    </div>}
    {setup.warning&&<p className="text-amber-800" role="alert">{setup.warning}</p>}
    {editing?<DailyAccount setup={setup} onChange={update} onClose={()=>setEditing(false)}/>:
      !setup.configured?<section className={tile+" flex flex-wrap gap-4 justify-between items-center"}>
        <div className="max-w-xl"><h3 className="font-semibold text-[#183e33]">{setup.report?"Đã đọc danh mục tháng · Chưa xác nhận số dư":"Theo dõi danh mục trên thiết bị này"}</h3>
          <p className="text-sm text-stone-600 mt-1">{setup.report?"Xác nhận số dư và phần giữ phòng thủ để mở gợi ý theo lô.":"Trình duyệt này chưa có số dư. Chọn tệp WinVNstock-theo-doi.json từ máy của bạn. Nếu đổi thiết bị, hãy xuất bản sao từ mục Số dư & giới hạn trên máy cũ. Khi tra giá, ứng dụng chỉ gửi mã chứng khoán."}</p>
        </div>
        {setup.report&&<button onClick={()=>setEditing(true)} className={smallBtn}>Thiết lập số dư</button>}
        <OpenButton onChange={update}/>
      </section>:saved&&<p role="status" className="text-sm text-emerald-800">Đã lưu trên trình duyệt này. Báo cáo tháng vẫn là ảnh chụp theo thời điểm.</p>}
    {!dashboard&&errors>0&&!busy&&<p role="alert" className="text-sm text-amber-900">Chưa tải được {errors} chuỗi giá. Nếu có, bản lưu cũ chỉ dùng để xem. Bấm Cập nhật để thử lại.</p>}
    {!dashboard&&!busy&&cached&&<p className="text-xs text-stone-600">Có dùng giá đóng cửa CafeF {Object.values(feed).some(s=>s?.imported)?"từ bản sao riêng":"đã lưu"} cho phiên này. Bấm Cập nhật để kiểm tra lại nguồn.</p>}
    {holdingsMode ? (setup.configured?<div hidden={editing}><HoldingsPanel board={board} session={session} busy={busy} setup={setup} open={open} edit={edit} update={update}
        onSell={onSell} CloseDialog={CloseDialog} refresh={refresh} stamp={stamp} errors={errors} cached={cached} strategies={strategies} rules={<Rules budget={board.budget}/>}/></div>:
      legacy && <details className={tile}><summary className="cursor-pointer">Sổ thủ công cũ · Chưa đồng bộ, giá có thể là dữ liệu mẫu</summary>{legacy}</details>
    ) : <>
    {setup.configured&&<Summary board={board} setup={setup} session={session}/>}
    {setup.configured&&<AlertSummary board={board} configured={setup.configured} busy={busy}/>}
    {setup.configured&&<SignalTable board={board} selected={selected} pick={pick} busy={busy}/>}
    <div id="daily-inspect" className="scroll-mt-3 space-y-3">
      <div className="flex gap-2 flex-wrap items-center">
        {[board.market,...board.rows].map(r=><button type="button" key={r.symbol} aria-pressed={r.symbol===active.symbol} onClick={()=>setSelected(r.symbol)}
          className={"rounded-lg px-3 py-2 text-xs font-semibold "+(r.symbol===active.symbol?"bg-[#183e33] text-white":"text-stone-600 bg-stone-100 hover:bg-white")}>
          {r.symbol===marketSymbol?"VN-Index":r.symbol}</button>)}
      </div>
      <Details r={active} board={board} busy={busy} strategy={strategies.rows[active.symbol]}/>
    </div>
    <Rules budget={board.budget}/>
    <p className="text-xs leading-5 text-stone-600">Chỉ xem các phiên đã chốt. Tự kiểm tra khi mở trang và mỗi 15 phút khi trang hiển thị. Dữ liệu giá điều chỉnh dùng để so xu hướng, giá đóng cửa dùng tính tài sản. Sau khi bán, cập nhật số dư trước khi dùng lại gợi ý.</p>
    </>}
  </main>;
}
