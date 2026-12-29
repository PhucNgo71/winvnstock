"use client";
import {useMemo,useState} from "react";
import {ArrowDown,ArrowUp,ArrowUpDown,ArrowRight,ChartNoAxesCombined,ChevronRight,Rows3,Scale,RefreshCw,Info,TriangleAlert,GitCompareArrows} from "lucide-react";
import StrategyPanel,{StrategyNotice} from "./StrategyPanel";
import {comparison} from "./strategyAllocation.mjs";
import {previewStrategies} from "./strategyPreview.mjs";
import {useIntraday} from "./useIntraday";
import LivePanel,{Notice,QuoteDetail} from "./LivePanel";
import {saveSetup} from "./useDaily";
import {dailyPlan} from "./recommendations.mjs";
import DailyPlan,{actionLabel} from "./DailyPlan";
import {day,time,number,pct,change,tone,swatch,orderRows} from "./portfolioDisplay.mjs";
import {Summary,Allocation} from "./PortfolioSummary";

function Positions({book,plan,session,select,viewAdvice,edit}){
  const [sort,setSort]=useState({field:"",dir:1})
  const rows=orderRows(book.rows,sort.field,sort.dir)
  const columns=[["symbol","Mã","Số lượng"],["price","Thị giá","Giá vốn"],["amount","Giá trị","Lãi lỗ phiên"],["gain","Lãi lỗ","So với vốn"],["currentPct","Tỷ trọng","Hiện tại"],["","Cơ cấu","Chốt "+day(session.date).slice(0,5)]]
  const sortBy=field=>setSort(old=>({field,dir:old.field===field?-old.dir:field==="symbol"?1:-1}))
  const SortIcon=sort.dir===1?ArrowUp:ArrowDown
  if(!rows.length)return <p className="p-5">Chưa có vị thế. <button className="wn-link" onClick={edit}>Thêm mã</button></p>
  return <>
    <div className="wn-table-wrap">
      <table className="wn-positions" aria-label="Lãi lỗ, tỷ trọng và kế hoạch từng mã">
        <thead><tr>{columns.map(([key,label,sub])=>
          <th scope="col" key={label} aria-sort={key&&sort.field===key?(sort.dir===1?"ascending":"descending"):undefined}>
            {key?<button onClick={()=>sortBy(key)} aria-label={"Sắp xếp theo "+label}>
              {label}{sort.field===key?<SortIcon size={12}/>:<ArrowUpDown size={11}/>}
            </button>:label}
            <small>{sub}</small>
          </th>)}</tr></thead>
        <tbody>{rows.map(r=>{
          const item=plan.rows.find(p=>p.symbol===r.symbol)
          const color=swatch(plan.rows.indexOf(item))
          const status=r.issue||(r.quote?r.status:"")
          return <tr key={r.symbol} onClick={()=>select(r.symbol)}>
            <th scope="row">
              <button type="button" aria-label={"Chi tiết "+r.symbol} aria-haspopup="dialog">
                <i style={{background:color}}/><span>{r.symbol}<small>{number(r.quantity)} cp</small></span>
              </button>
            </th>
            <td><b>{number(r.price)}</b>
              <small>{number(r.buyPrice,2)}</small>
              {r.quote?.source==="SSI"?<span className="wn-old" title={"Giờ nhận bảng SSI "+time(r.quote.boardAt)+" · Chưa xác minh giờ khớp"}>SSI</span>:
                status&&<span className="wn-old" title={status+" · "+day(r.last?.date)}>{r.issue?day(r.last?.date).slice(0,5):status}</span>}
            </td>
            <td className="wn-value"><b>{number(r.amount)}</b>
              <small className={tone(r.dayGain)}>{r.dayGain==null?"—":(r.dayGain>0?"+":"")+number(r.dayGain)}</small></td>
            <td className={tone(r.gain)}><b>{r.gain==null?"—":(r.gain>0?"+":"")+number(r.gain)}</b><small>{change(r.gainPct)}</small></td>
            <td className="wn-barcell"><b>{pct(r.currentPct)}</b><span><i style={{width:(r.currentPct||0)+"%",background:color}}/></span></td>
            <td>
              <button type="button" className="wn-advice" aria-label={"Khuyến nghị "+r.symbol}
                onClick={e=>{e.stopPropagation();viewAdvice(r.symbol)}}>
                <span className={"wn-act wn-"+item.action}>{actionLabel(item)}</span>
                <small>{item.afterPct!=null?<><ArrowRight size={12}/>{pct(item.afterPct)}</>:<>Chi tiết <ChevronRight size={12}/></>}</small>
              </button>
            </td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <div className="wn-table-note">
      <span><Info size={14}/>Chọn mã để xem biểu đồ và ghi sổ. Chọn đề xuất để xem lý do.</span>
      <span>Đơn vị VND</span>
    </div>
  </>
}

export default function HoldingsPanel({board,setup,open,edit,update,onSell,CloseDialog,busy,session,refresh,stamp,errors,cached,rules,strategies}) {
  const [closing,setClosing]=useState(null);
  const [error,setError]=useState("");
  const [requestedMode,setMode]=useState("book");
  const [selected,select]=useState("");
  const feed=useIntraday(board,busy);
  const book=feed.view.book;
  const plan=dailyPlan(board,busy);
  const summary=comparison(feed.view,plan,strategies);
  const preview=useMemo(()=>previewStrategies(strategies,feed.data,feed.now,feed.paused||feed.error),
    [strategies,feed.data,feed.now,feed.paused,feed.error]);
  const estimate=preview&&{...comparison(feed.view,plan,preview),preview};
  const compare=summary.rows.length>0;
  const mode=requestedMode==="models"&&!compare?"book":requestedMode;
  const showModels=mode==="models"&&compare;
  const chosen=feed.view.rows.find(r=>r.symbol===selected);
  const current=book.rows.find(r=>r.symbol===selected);
  const viewAdvice=symbol=>{
    setMode("plan");
    requestAnimationFrame(()=>{
      const details=symbol&&document.getElementById("advice-"+symbol);
      if(details){
        details.open=true;
        details.querySelector("summary")?.focus({preventScroll:true});
      }
      (details||document.getElementById("wn-views"))?.scrollIntoView({block:details?"center":"start"});
    });
  };
  const delayed=book.rows.filter(r=>r.issue);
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
  return <div className="wn-dashboard">
    {closing&&<CloseDialog position={closing} account={setup.account} onSell={closePosition} message={error}
      onCancel={()=>setClosing(null)} onRemove={()=>{setClosing(null);edit()}}/>}
    {chosen&&<QuoteDetail key={selected} row={chosen} feed={feed} market={board.market} intraday={mode==="flow"} close={()=>select("")} open={open} advice={viewAdvice}
      dailyFirst={showModels&&!preview} strategy={strategies.rows[selected]} preview={preview?.rows[selected]}
      record={current?.cost!=null?()=>{setError("");setClosing({...current,stock:{price:current.price??""}})}:null}/>}
    <Summary board={board} feed={feed} edit={edit} open={open}/>
    <div className="wn-alerts">
      <Notice feed={feed} board={board}/>
      {!!delayed.length&&!busy&&<div className="wn-delay" role="status"><TriangleAlert size={15}/>
        <span>{delayed.map(r=>r.symbol+" · "+(r.last?"giá "+day(r.last.date).slice(0,5):"thiếu giá")).join(", ")}.
        {" "}{book.nav==null?"Chưa tính được tài sản.":"Chưa tính vào lãi lỗ phiên."}</span>
      </div>}
    </div>
    {!!missing.length&&<p className="wn-warn">Thiếu giá vốn {missing.map(r=>r.symbol).join(", ")}. <button className="underline" onClick={edit}>Bổ sung</button></p>}
    <div className="wn-layout">
      <section className="wn-box wn-main" id="wn-views">
        <div className={"wn-views"+(compare?" wn-tabs-four":"")} role="group" aria-label="Chế độ xem danh mục">
          {[["book","Đang giữ",Rows3],["flow","Dòng tiền",ChartNoAxesCombined],["plan","Kế hoạch",Scale],...(compare?[["models","A56 · B63",GitCompareArrows]]:[])].map(([key,label,Icon])=>
            <button key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}>
              <Icon size={16}/>{label}{key==="book"&&<span>{book.rows.length}</span>}
              {key==="flow"&&!!feed.view.alerts.length&&<span className="wn-ping">{feed.view.alerts.length}</span>}
              {key==="models"&&!!estimate?.signals.length&&<span className="wn-ping">{estimate.signals.length}</span>}
            </button>)}
        </div>
        {compare&&!showModels&&<StrategyNotice summary={summary} estimate={estimate} busy={strategies.busy} show={()=>setMode("models")}/>}
        {showModels&&<StrategyPanel summary={summary} estimate={estimate} session={session} select={select} viewAdvice={viewAdvice} historyIssue={strategies.issue}
          busy={strategies.busy} refresh={()=>{refresh();if(preview)feed.reload()}}/>}
        <div hidden={mode!=="book"}><Positions book={book} plan={plan} session={session} select={select} viewAdvice={viewAdvice} edit={edit}/></div>
        {mode==="flow"&&<LivePanel feed={feed} board={board} select={select}/>}
        <div hidden={mode!=="plan"} className="wn-plan">
          <DailyPlan board={board} plan={plan} open={open} busy={busy} session={session}/>
        </div>
        <div className="wn-daily">
          <span>Chốt {day(session.date)} · CafeF{busy?" · Đang kiểm tra":cached?" · Đã lưu":stamp?" · "+time(stamp):""}</span>
          <button type="button" disabled={busy} onClick={refresh}><RefreshCw size={13} className={busy?"animate-spin":""}/>Cập nhật giá đóng cửa</button>
        </div>
        {errors>0&&!busy&&<p role="alert" className="wn-warn m-3">Chưa tải được {errors} chuỗi giá cuối phiên. Giá đã lưu chỉ dùng để tham khảo.</p>}
      </section>
      <Allocation board={board} book={book} plan={plan} session={session} select={select} showPlan={()=>viewAdvice(null)}/>
    </div>
    {rules}
    <p className="wn-foot">Bảng giá tự cập nhật khoảng 15 giây/lần trong phiên khi trang hiển thị. Nếu Vietcap gặp lỗi, ứng dụng tự chuyển sang SSI cho các mã có dữ liệu. Kế hoạch dùng giá đóng cửa CafeF sau 16h. Lãi lỗ tạm tính theo giá vốn của các mã đang giữ, chưa trừ chi phí bán. Gợi ý tham khảo, không tự đặt lệnh.</p>
  </div>;
}
