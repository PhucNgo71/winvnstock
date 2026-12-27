"use client";
import {useState} from "react";
import {ArrowUpRight, ChartNoAxesCombined} from "lucide-react";
import {useIntraday} from "./useIntraday";
import LivePanel from "./LivePanel";
import {saveSetup} from "./useDaily";
import {dailyPlan} from "./recommendations.mjs";
import DailyPlan,{actionLabel} from "./DailyPlan";

const number = (v,digits=0) => Number.isFinite(v) ? v.toLocaleString("vi-VN",{maximumFractionDigits:digits}) : "—";
const money = v => Number.isFinite(v) ? number(v)+" đ" : "—";
const signed = v => (v>0?"+":"")+money(v);
const pct = v => Number.isFinite(v) ? number(v,2)+"%" : "—";
const change = v => (v>0?"+":"")+pct(v);
const day = d => d?.split("-").reverse().join("/") || "—";
const tone = v => v>0?"text-emerald-700":v<0?"text-rose-700":"text-stone-600";
const card = "min-w-0 rounded-2xl border border-stone-300/70 bg-[#fffdf8] p-4 sm:p-5";
const colors = ["#146954","#467da4","#b7792b","#7f6da7","#bc6971","#6b8a50","#328f97","#9d6746"];

function Allocation({book,open}) {
  if (!(book.nav>0)) return null;
  const parts=book.rows.map((r,i)=>({symbol:r.symbol,pct:r.currentPct,color:colors[i%colors.length]}));
  if(book.cash>0)parts.push({symbol:"Tiền mặt",pct:100*book.cash/book.nav,color:"#b1aba2",cash:true});
  return <section className={card}>
    <div className="flex flex-wrap gap-1 justify-between items-baseline">
      <h3 className="font-semibold text-[#183e33]">Tỷ trọng trong tài sản</h3>
      <span className="text-xs text-stone-600">Cổ phiếu và ETF {pct(100*book.value/book.nav)} · Tiền mặt {pct(100*book.cash/book.nav)}</span>
    </div>
    <div className="flex h-3.5 rounded-md overflow-hidden my-3.5" aria-hidden="true">
      {parts.map(p=><span key={p.symbol} style={{width:p.pct+"%",backgroundColor:p.color}} className="border-r border-white/60"/>)}
    </div>
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
      {parts.map(p=><button key={p.symbol} disabled={p.cash} onClick={()=>open(p.symbol)}
        className="flex items-center gap-1.5 hover:underline disabled:no-underline">
        <span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:p.color}}/>
        <b className="font-semibold">{p.symbol}</b> {pct(p.pct)}
      </button>)}
    </div>
  </section>;
}

function DataCell({label,children,className=""}) {
  return <td className={"text-right min-w-0 lg:table-cell lg:px-3 lg:py-3 "+className}>
    <span className="block lg:hidden text-xs text-stone-500 mb-1">{label}</span>{children}
  </td>;
}

export default function HoldingsPanel({board,setup,open,edit,update,onSell,CloseDialog,busy,session}) {
  const [closing,setClosing]=useState(null);
  const [error,setError]=useState("");
  const feed=useIntraday(board,busy);
  const book=feed.view.book;
  const plan=dailyPlan(board,busy);
  const advice=new Map(plan.rows.map(item=>[item.symbol,item]));
  const viewAdvice=symbol=>{
    const details=document.getElementById("advice-"+symbol);
    if(!details)return;
    details.open=true;
    details.querySelector("summary")?.focus({preventScroll:true});
    details.scrollIntoView({block:"start"});
  };
  const delayed=book.rows.filter(r=>r.issue);
  const covered=book.rows.filter(r=>r.dayGain!=null);
  const subtotal=covered.reduce((n,r)=>n+r.dayGain,0);
  const missing=book.rows.filter(r=>r.cost==null);
  const closePosition=(p,sellPrice,sellDate,cash)=>{
    try{
      const current=setup.account.positions.find(r=>r.symbol===p.symbol);
      if(!current||current.quantity!==p.quantity||current.buyPrice!==p.buyPrice)
        throw Error("Số dư đã thay đổi. Hãy kiểm tra lại vị thế.");
      const account={...setup.account,cash,positions:setup.account.positions.map(row=>
        row.symbol===p.symbol ? {...row,quantity:0,buyPrice:null,buyDate:""} : row)};
      const next=saveSetup(account);
      const proceeds=p.quantity*sellPrice,realizedPnl=proceeds-p.cost;
      onSell({symbol:p.symbol,quantity:p.quantity,buyDate:p.buyDate,buyPrice:p.buyPrice,cost:p.cost,
        sellDate,sellPrice,proceeds,realizedPnl,roiPct:100*realizedPnl/p.cost});
      update(next);
      setClosing(null);
    }catch(e){setError(e.message)}
  };
  return <>
    {closing&&<CloseDialog position={closing} account={setup.account} onSell={closePosition} message={error}
      onCancel={()=>setClosing(null)} onRemove={()=>{setClosing(null);edit()}}/>}
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
      <section className="min-w-0 rounded-2xl bg-[#183e33] text-white p-5 sm:col-span-2 xl:col-span-1">
        <div className="flex items-center justify-between gap-2 text-sm">
          <h3>Tổng tài sản{book.partial||!feed.view.reliable?" tạm tính":""}</h3>
          <span className="text-[#f3dda4] bg-white/10 px-2 py-1 text-xs rounded-md">{book.rows.length} mã</span>
        </div>
        <strong className="block text-2xl tracking-tight font-semibold my-2">{money(book.nav)}</strong>
        <p className="text-xs leading-5 text-emerald-50">Chứng khoán {money(book.value)} · Tiền mặt {money(book.cash)}</p>
      </section>
      <section className={card}>
        <h3 className="text-sm text-stone-600">Lãi lỗ so với giá vốn</h3>
        <strong className={"block text-2xl tracking-tight font-semibold my-2 "+tone(book.gain)}>{signed(book.gain)}</strong>
        <p className="text-xs text-stone-600 leading-5"><b className={tone(book.gainPct)}>{change(book.gainPct)}</b> · Vốn {money(book.cost)}</p>
      </section>
      <section className={card}>
        <h3 className="text-sm text-stone-600">Lãi lỗ phiên {day(feed.view.clock.date).slice(0,5)}{covered.length<book.rows.length?" · "+covered.length+"/"+book.rows.length+" mã":""}</h3>
        <strong className={"block text-2xl tracking-tight font-semibold my-2 "+tone(subtotal)}>{covered.length?signed(book.dayGain??subtotal):"—"}</strong>
        <p className="text-xs text-stone-600 leading-5">{covered.length<book.rows.length?"Chỉ cộng các mã có giá đúng phiên và giá tham chiếu.":"So với giá tham chiếu, theo số lượng đang giữ."}</p>
      </section>
    </div>
    {!!delayed.length&&!busy&&<p role="status" className="text-amber-900 bg-amber-50 border border-amber-200 px-4 py-2.5 rounded-xl text-xs">
      {delayed.map(r=>r.symbol+" · "+(r.last?"giá ngày "+day(r.last.date):"thiếu giá")).join(", ")}.
      {" "}{book.nav==null?"Chưa đủ giá để tính tổng tài sản và tỷ trọng.":"Dùng giá gần nhất để tính tài sản. Các mã này chưa tính vào lãi lỗ phiên."}
    </p>}
    <LivePanel feed={feed} board={board}/>
    {!!missing.length&&<p className="text-sm text-amber-900">Chưa có giá vốn cho {missing.map(r=>r.symbol).join(", ")}. <button className="underline" onClick={edit}>Bổ sung giá vốn</button></p>}
    <Allocation book={book} open={open}/>
    <section className="min-w-0 rounded-2xl border border-stone-300/70 bg-[#fffdf8] overflow-hidden">
      <div className="flex flex-wrap gap-2 items-center justify-between px-4 py-4">
        <div><h3 className="font-semibold text-[#183e33]">Danh mục đang nắm giữ</h3>
          <p className="text-xs text-stone-600 mt-1">Dùng giá khớp gần nhất hoặc giá đóng cửa khi thiếu dữ liệu. Cột kế hoạch theo phiên chốt {day(session.date)}. Đơn vị tiền là đồng.</p></div>
        <button onClick={edit} className="text-sm text-[#183e33] font-medium underline underline-offset-4">Thêm hoặc sửa vị thế</button>
      </div>
      {book.rows.length===0?<p className="text-sm text-stone-500 px-4 pb-5">Chưa có mã nào đang nắm giữ.</p>:
      <div className="overflow-x-auto">
        <table className="block lg:table w-full text-sm lg:whitespace-nowrap">
          <thead className="hidden lg:table-header-group bg-stone-100 text-xs text-stone-600">
            <tr>{["Mã / ngày giá","Số lượng","Giá vốn","Thị giá","Giá trị","Tỷ trọng","Lãi lỗ phiên","Lãi lỗ tạm tính","Kế hoạch cuối phiên","Sổ bán"].map((h,i)=>
              <th key={h} className={"px-3 py-3 font-medium "+(i?"text-right":"text-left")}>{h}</th>)}</tr>
          </thead>
          <tbody className="block lg:table-row-group">{book.rows.map(r=>
            <tr key={r.symbol} className="grid grid-cols-3 gap-x-2 gap-y-3 px-4 py-4 border-t border-stone-200 lg:table-row hover:bg-stone-50">
              <td className="lg:px-3 lg:py-3">
                <button className="inline-flex items-center gap-0.5 font-bold text-[#183e33] hover:underline" onClick={()=>open(r.symbol)}>
                  {r.symbol}<ArrowUpRight size={13}/></button>
                <span className={"block text-xs "+(r.issue?"text-amber-800":"text-stone-500")}>{day(r.last?.date)}</span>
              </td>
              <DataCell label="Số lượng">{number(r.quantity)}</DataCell>
              <DataCell label="Giá vốn">{number(r.buyPrice,2)}</DataCell>
              <DataCell label="Thị giá" className="max-lg:text-left"><b>{number(r.price)}</b></DataCell>
              <DataCell label="Giá trị">{number(r.amount)}</DataCell>
              <DataCell label="Tỷ trọng"><b className="text-[#183e33]">{pct(r.currentPct)}</b></DataCell>
              <DataCell label="Lãi lỗ phiên" className={"max-lg:text-left "+tone(r.dayGain)}>
                {r.dayGain==null?"—":(r.dayGain>0?"+":"")+number(r.dayGain)}<span className="block text-xs">{change(r.dayPct)}</span>
              </DataCell>
              <DataCell label="Lãi lỗ tạm tính" className={tone(r.gain)}>
                {r.gain==null?"—":(r.gain>0?"+":"")+number(r.gain)}<span className="block text-xs">{change(r.gainPct)}</span>
              </DataCell>
              <DataCell label="Kế hoạch cuối phiên">
                {plan.ready?<button type="button" aria-label={"Khuyến nghị "+r.symbol} onClick={()=>viewAdvice(r.symbol)}
                  className={"text-xs font-semibold underline underline-offset-4 "+tone(advice.get(r.symbol).action==="BUY"?1:advice.get(r.symbol).action==="SELL"?-1:0)}>
                  {actionLabel(advice.get(r.symbol))}<span className="block pt-1">{pct(advice.get(r.symbol).afterPct)}</span>
                </button>:"—"}
              </DataCell>
              <td className="text-right self-center max-lg:col-span-3 lg:px-3 lg:py-3">
                {r.cost!=null?<button className="text-xs text-stone-600 underline underline-offset-4" aria-label={"Ghi nhận đã bán "+r.symbol}
                  onClick={()=>{setError("");setClosing({...r,stock:{price:r.price??""}})}}>Ghi đã bán</button>:<button onClick={edit} className="underline text-xs">Sửa</button>}
              </td>
            </tr>
          )}</tbody>
        </table>
      </div>}
    </section>
    <DailyPlan board={board} plan={plan} open={open} busy={busy} session={session}/>
    <p className="flex gap-2 text-xs text-stone-600 leading-5"><ChartNoAxesCombined size={16} className="shrink-0"/>
      Kế hoạch cuối phiên đồng bộ với Theo phiên sau 16h Việt Nam, kiểm tra mỗi 15 phút khi trang hiển thị. Lãi lỗ tạm tính theo giá vốn bình quân, chưa trừ chi phí bán. Cập nhật số dư sau giao dịch hoặc chia quyền.</p>
  </>;
}
