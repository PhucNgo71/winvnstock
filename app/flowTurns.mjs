import {openDay} from "./dailyEngine.mjs"

function adjacent(prev,today) {
  const end=Date.parse(today),start=Date.parse(prev)
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>16*86400000)return false
  if(!openDay(new Date(end))||!openDay(new Date(start)))return false
  for(let t=start+86400000;t<end;t+=86400000)if(openDay(new Date(t)))return false
  return true
}

// Signed net value in VND billions, never raw turnover. Compare strictly
// adjacent completed days in the complete series before cropping the chart.
export function flowTurns(rows,metric) {
  if(metric!=="foreign"&&metric!=="dealer")return []
  const signals=[]
  for(let i=1;i<rows.length;i++){
    const prev=rows[i-1],row=rows[i]
    const from=prev[metric],to=row[metric]
    if(!Number.isFinite(from)||!Number.isFinite(to)||from*to>=0||
       !Number.isFinite(row.price)||row.price<=0||!adjacent(prev.date,row.date))continue
    const change=Number.isFinite(prev.price)&&prev.price>0?100*(row.price/prev.price-1):null
    signals.push({date:row.date,prev:prev.date,price:row.price,from,to,change,up:to>0})
  }
  return signals
}
