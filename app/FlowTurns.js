"use client"
import {ChevronLeft,ChevronRight} from "lucide-react"
import {day,number,change} from "./portfolioDisplay.mjs"

const net=n=>(n>0?"+":"")+number(n,6)
const amount=n=>Math.abs(n)>=.1?number(Math.abs(n),2)+" tỷ":number(Math.abs(n)*1000,3)+" triệu"
export const direction=point=>point.up?"Chuyển sang mua ròng":"Chuyển sang bán ròng"

export function Marker({cx,cy,point,select,active,compact}){
  if(!Number.isFinite(cx)||!Number.isFinite(cy))return null
  const color=point.up?"#007548":"#bf1c39"
  const size=active?8:compact?4:6
  return <g transform={"translate("+cx+" "+cy+")"} onClick={()=>select(point.date)} style={{cursor:"pointer"}}>
    <title>{day(point.date)+" · "+direction(point)+" "+net(point.to)+" tỷ"}</title>
    {active&&<circle r={11} stroke={color} fill="white" strokeWidth="1.8"/>}
    <path d={"M0 "+(-size)+" L"+size+" "+size*.78+" H"+(-size)+" Z"} transform={point.up?"":"rotate(180)"}
      fill={color} stroke="white" strokeWidth={1.15} strokeLinejoin="round"/>
    <circle r="9" fill="transparent"/>
  </g>
}

export default function FlowTurns({points,point,select,label}){
  if(!point)return <div className="wn-turn-empty">Chưa có hai phiên liền nhau chuyển từ mua ròng sang bán ròng hoặc ngược lại trong khoảng này.</div>
  const i=points.indexOf(point)
  return <div className={"wn-turn "+(point.up?"wn-in":"wn-out")}>
    <div aria-live="polite">
      <b>{point.up?"▲ Vào":"▼ Ra"} · {day(point.date).slice(0,5)} · {label} {point.up?"mua":"bán"} ròng {amount(point.to)}</b>
      <p>Phiên {day(point.prev).slice(0,5)} {point.up?"bán":"mua"} ròng {amount(point.from)}.
        {point.change!=null&&" Giá điều chỉnh "+change(point.change)+" so với phiên đó."}</p>
    </div>
    <div className="wn-turn-nav">
      <button aria-label="Điểm đảo chiều trước" disabled={i===0} onClick={()=>select(points[i-1].date)}><ChevronLeft size={16}/></button>
      <span>{i+1} / {points.length}</span>
      <button aria-label="Điểm đảo chiều tiếp theo" disabled={i===points.length-1} onClick={()=>select(points[i+1].date)}><ChevronRight size={16}/></button>
    </div>
  </div>
}
