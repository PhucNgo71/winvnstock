"use client"
import {useState} from "react"
import {Activity,ArrowRight,ChartNoAxesCombined,ChevronDown,Info} from "lucide-react"
import {day,pct,number} from "./portfolioDisplay.mjs"
import {models} from "./strategyGroups.mjs"
import "./strategyPanel.css"

const actions={buy:"▲ Mua",sell:"▼ Bán",hold:"Giữ",wait:"Đứng ngoài",missing:"Chờ dữ liệu"}
const label=r=>r.signals.map(id=>id+" "+actions[r.data[id].action]+" "+r.symbol+" → "+pct(r.data[id].weight))
const signed=v=>(v>0?"+":"")+number(v,2)+" đpt"
const names=rows=>rows.map(r=>r.symbol).join(", ")

export function StrategyNotice({summary,busy,show}){
  const {over,missing,signals,rows}=summary
  if(!rows.length)return null
  const alerts=signals.flatMap(label)
  return <button className="wn-compare-link" type="button" onClick={show}>
    <Activity size={16}/><b>A56 · B63</b>
    <span role="status">{busy?"Đang kiểm tra tín hiệu cuối phiên…":alerts.length?alerts.join(" · "):
      over.length?<><strong>{over.length} mã trên mốc mô phỏng</strong> · {names(over)}</>:
      missing.length===rows.length?"Đang chờ dữ liệu đã xác minh":"Không có điểm mua bán mới"}</span>
    <b>So sánh <ArrowRight size={14}/></b>
  </button>
}

function Signal({value}){
  if(!value||value.action==="missing")return <span className="sc-paused">Chờ dữ liệu</span>
  return <><b>{pct(value.weight)}</b><small className={"sc-"+value.action}>{actions[value.action]}</small></>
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
function Detail({row,select}){
  const {data,diff,symbol}=row
  return <div className="sc-detail">
    {models.map(id=>{
      const m=data[id]
      return <div key={id}>
        <b>{id} · {actions[m.action]} {pct(m.weight)}{m.date&&" · "+day(m.date)}</b>
        <p>{m.reason}</p>
        {Number.isFinite(diff[id])&&<span>Thực tế so với mốc {signed(diff[id])}</span>}
      </div>
    })}
    <button className="wn-link" type="button" onClick={()=>select(symbol)}><ChartNoAxesCombined size={15}/>Biểu đồ {symbol}</button>
  </div>
}
export default function StrategyPanel({summary,session,select,viewAdvice,busy,refresh}){
  const {rows,valid,live,over,missing,signals}=summary
  const [expanded,setExpanded]=useState("")
  return <section className="wn-comparison" aria-label="So sánh chiến lược">
    <header><div><h3>So sánh tỷ trọng</h3>
      <p>Chốt {day(session.date)} · Tỷ trọng thực tế {live?"trong phiên":"theo giá hiển thị"}</p></div>
      {busy?<span>Đang cập nhật…</span>:<strong>{over.length} mã trên mốc</strong>}
    </header>
    {signals.length>0&&<div role="status" className="sc-notice">{signals.flatMap(label).join(" · ")} · Tín hiệu chờ khớp mô phỏng</div>}
    {!busy&&!valid&&<div className="sc-notice">Tạm dừng so sánh chênh lệch đến khi xác minh được giá và tổng tài sản.</div>}
    <div className="sc-list">
      <div className="sc-grid sc-label"><span>Mã</span><span>Thực tế</span><span>Gốc<small>Sau cơ cấu</small></span>
        <span>A56<small>Quy mô 75%</small></span><span>B63<small>Quy mô 100%</small></span><span>Chênh lệch</span></div>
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
            {models.map(m=><button type="button" className="sc-model" key={m}
              aria-label={m+" "+symbol+" · "+actions[data[m].action]+" "+pct(data[m].weight)}
              aria-expanded={open} onClick={()=>setExpanded(open?"":symbol)}><em>{m}</em><Signal value={data[m]}/></button>)}
            <button type="button" aria-expanded={open} aria-label={"Giải thích tỷ trọng "+symbol} className="sc-diff"
              onClick={()=>setExpanded(open?"":symbol)}><Difference row={row}/><ChevronDown size={14}/></button>
          </div>
          {open&&<Detail row={row} select={select}/>}
        </div>
      })}
    </div>
    <div className="sc-footer">
      <p><Info size={14}/>Mốc 0% nghĩa là mô hình đang đứng ngoài. Chênh lệch tính bằng điểm phần trăm (đpt). Chỉ dấu ▼ Bán mới là tín hiệu thoát vị thế mô phỏng.</p>
      {!busy&&missing.length>0&&<p>Chưa đủ dữ liệu hoặc tạm ngừng · {names(missing)}.
        <button type="button" className="wn-link" onClick={refresh}>Thử lại</button></p>}
      <details><summary>Quy tắc A56, B63 và cách đọc cảnh báo</summary>
        <p><b>Gốc</b> là tỷ trọng sau cơ cấu trong Kế hoạch. Chọn mã để mở biểu đồ ngày, chọn tỷ trọng để xem lý do.</p>
        <p><b>A56</b> cần khối ngoại đảo sang mua ròng và giá vượt nền 20 phiên với khối lượng trên 1,2 lần trung bình. Quy mô bằng 75% mốc phân bổ của mô phỏng.</p>
        <p><b>B63</b> cần lần đầu đủ điều kiện về giá trên MA10, vượt nền, CMF20 dương, thanh khoản và sức mạnh nhóm ngành. Hoạt động ngành ước tính từ giá và khối lượng của 35 mã đối chiếu.</p>
        <p>Chia đều vốn cho 7 mã. Khi VN-Index trên MA20 và MA20 trên MA50, mốc mua là 5,36% với A56 và 7,14% với B63. Khi chỉ vượt MA50, mốc là 2,68% và 3,57%. Giữ mốc lúc mua cho đến tín hiệu thoát.</p>
        <p>Giá đóng cửa không vượt MA20 hoặc VN-Index không vượt MA50 sẽ kích hoạt thoát nếu mô hình đang giữ. Mô phỏng khớp cuối phiên kế tiếp, chờ cổ phiếu về khi cần. Mốc mới áp dụng từ ngày tín hiệu.</p>
        <p>Hai mô hình độc lập, không cộng tỷ trọng. Tín hiệu theo ngày đã chốt từ Vietcap và CafeF. Cảnh báo chỉ hiện trong ứng dụng, không tự đặt lệnh và không bảo đảm giới hạn lỗ 5%.</p>
      </details>
    </div>
  </section>
}
