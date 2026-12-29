"use client"
import {useState} from "react"
import {Activity,ArrowRight,ChartNoAxesCombined,ChevronDown,Info} from "lucide-react"
import {day,pct,number,time} from "./portfolioDisplay.mjs"
import {models} from "./strategyGroups.mjs"
import {closeStatus} from "./strategyAllocation.mjs"
import "./strategyPanel.css"

const actions={buy:"▲ Mua",sell:"▼ Bán",hold:"Giữ",wait:"Đứng ngoài",missing:"Chờ dữ liệu"}
const action=m=>m.pending?"Chờ T+2":actions[m.action]
const label=r=>r.signals.map(id=>id+" "+actions[r.data[id].action]+" "+r.symbol+" → "+pct(r.data[id].weight))
const signed=v=>(v>0?"+":"")+number(v,2)+" đpt"
const names=rows=>rows.map(r=>r.symbol).join(", ")

function Estimates({signals}){
  return <>{signals.flatMap(r=>r.signals.map(id=>{
    const m=r.data[id]
    return <strong key={id+r.symbol} className={"sc-pill sc-"+m.action}>{r.symbol} · {id} {action(m)} {pct(m.weight)}</strong>
  }))}</>
}

export function StrategyNotice({summary,estimate,busy,show}){
  const {over,missing,signals,rows,preview}=estimate||summary
  if(!rows.length)return null
  const alerts=signals.flatMap(label)
  return <button className={"wn-compare-link"+(preview?" sc-intraday":"")} type="button" onClick={show}>
    <Activity size={16}/><b>A56 · B63</b>
    <span role="status">{preview?<><b>Tạm tính</b> · {preview.issue||
      (signals.length?<Estimates signals={signals}/>:missing.length===rows.length?"Chờ dữ liệu":
        "Chưa có tín hiệu mua bán mới"+(missing.length?" · Chờ "+names(missing):""))}</>:
      busy?"Đang kiểm tra tín hiệu cuối phiên…":alerts.length?alerts.join(" · "):
      over.length?<><strong>{over.length} mã trên mốc mô phỏng</strong> · {names(over)}</>:
      missing.length===rows.length?"Đang chờ dữ liệu đã xác minh":"Không có điểm mua bán mới"}</span>
    <b>So sánh <ArrowRight size={14}/></b>
  </button>
}

function Signal({value}){
  if(!value||value.action==="missing")return <span className="sc-paused">Chờ dữ liệu</span>
  return <><b>{pct(value.weight)}</b><small className={"sc-"+value.action}>{action(value)}</small></>
}
function Difference({row}){
  const {excess,below,diff,data}=row
  if(!Object.keys(diff).length)return <span className="sc-paused">{data.issue==="Tạm ngừng giao dịch"?"Tạm ngừng":"Chờ xác nhận"}</span>
  if(excess.length&&below.length)return <div className="sc-over">
    <b>Trên {excess[0]} {signed(diff[excess[0]])}</b>
    <small>Dưới {below[0]} {signed(diff[below[0]])}</small>
  </div>
  const use=excess.length?excess:below
  if(!use.length)return <span>Đúng mốc</span>
  return <div className={excess.length?"sc-over":"sc-under"}>
    <b>{excess.length?"Trên":"Dưới"} {use.length===2?"cả hai":use[0]}</b>
    <small>{use.length===2&&diff.A56!==diff.B63?"Xem chênh lệch":signed(diff[use[0]])}</small>
  </div>
}
function Detail({row,select,closed}){
  const {data,diff,symbol}=row
  return <div className="sc-detail">
    {closed&&<div className="sc-stats">{data.issue||<>
      Khớp {time(data.time)} · {number(data.volume)} cp · Ngoại ròng {number(data.foreign,2)} tỷ đ · CMF20 {number(data.cmf,3)}
    </>}</div>}
    {models.map(id=>{
      const m=data[id]
      return <div key={id}>
        <b>{id} · {action(m)} {pct(m.weight)}{!closed&&m.date&&" · "+day(m.date)}</b>
        <p>{m.reason}</p>
        {closed&&<p>Phiên {day(closed.date)} · {action(closed[id])} {pct(closed[id].weight)}</p>}
        {Number.isFinite(diff[id])&&<span>Thực tế so với mốc {signed(diff[id])}</span>}
      </div>
    })}
    <button className="wn-link" type="button" onClick={()=>select(symbol)}><ChartNoAxesCombined size={15}/>Biểu đồ {symbol}</button>
  </div>
}
export default function StrategyPanel({summary,estimate,session,select,viewAdvice,busy,refresh,historyIssue}){
  const [expanded,setExpanded]=useState("")
  const [closedDate,setClosedDate]=useState("")
  const showing=estimate&&closedDate!==estimate.preview.date
  const {rows,valid,live,over,missing,signals,preview}=showing?estimate:summary
  const closed=showing&&Object.fromEntries(summary.rows.map(r=>[r.symbol,r.data]))
  const status=closeStatus(summary.rows,busy,historyIssue)
  return <section className="wn-comparison" aria-label="So sánh chiến lược">
    <header><div><h3>So sánh tỷ trọng</h3>
      <p>{showing?"Tạm tính "+day(preview.date):status+" "+day(session.date)} · Tỷ trọng thực tế {live?"trong phiên":"theo giá hiển thị"}</p></div>
      {busy?<span>Đang cập nhật…</span>:valid&&missing.length<rows.length&&<strong>{over.length} mã trên mốc</strong>}
    </header>
    {estimate?<div className="sc-views">
      <div role="group" aria-label="Phiên tín hiệu">
        <button type="button" aria-pressed={showing} onClick={()=>setClosedDate("")}>Tạm tính</button>
        <button type="button" aria-pressed={!showing} onClick={()=>setClosedDate(estimate.preview.date)}>{status} {day(session.date).slice(0,5)}</button>
      </div>
      <span>{estimate.preview.title}{estimate.preview.asOf&&" · Kiểm tra "+time(estimate.preview.asOf)}</span>
    </div>:<div className="sc-schedule">Tạm tính trong phiên · Tự cập nhật khoảng 15 giây/lần khi mở trang. Chốt từ 16h.</div>}
      {!showing&&historyIssue&&<div role="status" className="sc-notice">{historyIssue}</div>}
      {showing&&<div className="sc-preview">
      <div role="status">{preview.issue||(
        signals.length?<Estimates signals={signals}/>:missing.length===rows.length?"Chờ giá khớp hợp lệ":"Chưa có tín hiệu mua bán mới")}</div>
      <p>{!preview.issue&&<>Đối chiếu ngành {preview.peerCount}/35 mã · </>}Có thể thay đổi đến 16h. Tỷ trọng là tổng mức mô phỏng sau giao dịch.</p>
    </div>}
    {!showing&&signals.length>0&&<div role="status" className="sc-notice">{signals.flatMap(label).join(" · ")} · Tín hiệu chờ khớp mô phỏng</div>}
    {!busy&&!valid&&!preview?.issue&&<div className="sc-notice">Tạm dừng so sánh chênh lệch đến khi xác minh được giá và tổng tài sản.</div>}
    <div className="sc-list">
      <div className="sc-grid sc-label"><span>Mã</span><span>Thực tế</span><span>Gốc<small>Sau cơ cấu</small></span>
        <span>A56<small>{showing?"Tạm tính":"Quy mô 75%"}</small></span><span>B63<small>{showing?"Tạm tính":"Quy mô 100%"}</small></span><span>Chênh lệch</span></div>
      {rows.map(row=>{
        const {symbol,data,actual,reference}=row
        const open=expanded===symbol
        return <div key={symbol} className="sc-item">
          <div className="sc-grid">
            <button type="button" className="sc-ticker" aria-label={"Biểu đồ tín hiệu "+symbol} onClick={()=>select(symbol)}>
              <b>{symbol}</b><ChartNoAxesCombined size={14}/></button>
            <div className="sc-current"><small>Thực tế</small><b>{pct(actual)}</b></div>
            <button type="button" className="sc-model" onClick={()=>viewAdvice(symbol)} aria-label={"Kế hoạch gốc "+symbol}>
              <em>Gốc</em><b>{pct(reference?.afterPct)}</b><small>{reference?.signal||"—"}</small></button>
            {models.map(m=><button type="button" className={"sc-model"+(showing?" sc-est-"+data[m].action:"")} key={m}
              aria-label={m+" "+symbol+(showing?" · Tạm tính":"")+" · "+action(data[m])+" "+pct(data[m].weight)}
              aria-expanded={open} onClick={()=>setExpanded(open?"":symbol)}><em>{m}</em><Signal value={data[m]}/></button>)}
            <button type="button" aria-expanded={open} aria-label={"Giải thích tỷ trọng "+symbol} className="sc-diff"
              onClick={()=>setExpanded(open?"":symbol)}><Difference row={row}/><ChevronDown size={14}/></button>
          </div>
          {open&&<Detail row={row} select={select} closed={closed?.[symbol]}/>}
        </div>
      })}
    </div>
    <div className="sc-footer">
      <p><Info size={14}/>Mốc 0% nghĩa là mô hình đang đứng ngoài. Chênh lệch tính bằng điểm phần trăm (đpt). Chỉ dấu ▼ Bán mới là tín hiệu thoát vị thế mô phỏng.</p>
      {!busy&&missing.length>0&&!preview?.before&&<p>Chưa đủ dữ liệu hoặc tạm ngừng · {names(missing)}.
        <button type="button" className="wn-link" onClick={refresh}>Thử lại</button></p>}
      <details><summary>Quy tắc A56, B63 và cách đọc cảnh báo</summary>
        <p><b>Gốc</b> là tỷ trọng sau cơ cấu trong Kế hoạch. Chọn mã để mở biểu đồ, chọn tỷ trọng để xem lý do.</p>
        <p><b>Tạm tính</b> giả định phiên kết thúc ở mức giá hiện tại, với khối lượng và giao dịch khối ngoại đã ghi nhận. Hai mô hình dùng cùng quy tắc như khi chốt. Khi giá trễ hoặc thiếu dữ liệu cần thiết, ứng dụng tạm ngừng phát tín hiệu liên quan.</p>
        <p>Trong giờ khớp liên tục, bảng kiểm tra khoảng 15 giây/lần khi trang hiển thị. Lúc nghỉ trưa và đấu giá đóng cửa, bảng hiển thị mức gần nhất của phiên liên tục nếu đủ dữ liệu. Sau ATC, ứng dụng chờ dữ liệu ngày từ 16h để xác nhận. Tín hiệu tạm tính không ghi vào lịch sử.</p>
        <p><b>A56</b> cần khối ngoại đảo sang mua ròng và giá vượt nền 20 phiên với khối lượng trên 1,2 lần trung bình. Quy mô bằng 75% mốc phân bổ của mô phỏng.</p>
        <p><b>B63</b> cần lần đầu đủ điều kiện về giá trên MA10, vượt nền, CMF20 dương, thanh khoản và sức mạnh nhóm ngành. Hoạt động ngành ước tính từ giá và khối lượng của 35 mã đối chiếu.</p>
        <p>Chia đều vốn cho 7 mã. Khi VN-Index trên MA20 và MA20 trên MA50, mốc mua là 5,36% với A56 và 7,14% với B63. Khi chỉ vượt MA50, mốc là 2,68% và 3,57%. Giữ mốc lúc mua cho đến tín hiệu thoát.</p>
        <p>Giá đóng cửa không vượt MA20 hoặc VN-Index không vượt MA50 sẽ kích hoạt thoát nếu mô hình đang giữ. Mô phỏng khớp cuối phiên kế tiếp, chờ cổ phiếu về khi cần. Mốc mới áp dụng từ ngày tín hiệu.</p>
        <p>Khi Vietcap gặp lỗi, ứng dụng có thể hiển thị bảng giá KBS. A56 và B63 tạm dừng tín hiệu trong phiên cho mã chưa xác minh được giờ khớp hoặc cho tất cả mã nếu thiếu giờ cập nhật VN-Index.</p>
        <p>Hai mô hình độc lập, không cộng tỷ trọng. Dữ liệu ngày từ Vietcap và CafeF. Cảnh báo chỉ hiện trong ứng dụng, không tự đặt lệnh và không bảo đảm giới hạn lỗ 5%.</p>
      </details>
    </div>
  </section>
}
