import {models} from "./strategyGroups.mjs"

const rounded=x=>Math.round(x*100)

// The scheduled closing date alone does not confirm any model output.
// Count the models separately, as one may have enough data while the other waits.
export function closeStatus(rows,busy,issue){
  if(busy)return "Đang cập nhật"
  const total=rows.length*models.length
  if(issue||!total)return "Chưa xác minh"
  let confirmed=0
  for(const {data} of rows)for(const id of models){
    const m=data?.[id]
    if(!data?.issue&&Number.isFinite(m?.weight)&&["buy","sell","wait","hold"].includes(m.action))confirmed++
  }
  return !confirmed?"Chưa xác minh":confirmed===total?"Đã chốt":"Chốt một phần ("+confirmed+"/"+total+")"
}

export function comparison(view,plan,strategies){
  const {clock,book}=view
  // Never generate a discrepancy from a mixture of live and stale quotes.
  // A halted name can retain its last valuation in the official closing book.
  const live=clock.active&&view.reliable
  const closing=!clock.active&&clock.date===clock.closeDate&&plan.ready
  // For a break or post-ATC snapshot every held name must be covered by
  // that same observation. Unverified or unrelated positions block the NAV.
  const frozen=!clock.active&&clock.date!==clock.closeDate&&strategies.date===clock.date&&
    !!strategies.asOf&&view.rows.every(p=>!p.quantity||(!p.issue&&p.quote?.time>0&&
      p.quote.date===clock.date&&p.quote.time===strategies.rows[p.symbol]?.time))
  const valid=Number.isFinite(book.nav)&&book.nav>0&&!!(live||closing||frozen)
  const rows=[]
  for(const position of view.rows){
    const {symbol,currentPct}=position
    const data=strategies.rows[symbol]
    if(!data)continue
    const reference=plan.rows.find(x=>x.symbol===symbol)
    const actual=position.quantity===0?0:currentPct
    const compare=valid&&!position.issue&&(!live||!position.status)&&Number.isFinite(actual)&&!strategies.busy
    const signals=[],diff={}
    for(const id of models){
      const m=data[id]
      if(!m)continue
      if(!strategies.busy&&Number.isFinite(m.weight)&&(m.action==="buy"||m.action==="sell"))signals.push(id)
      if(compare&&Number.isFinite(m.weight))diff[id]=(rounded(actual)-rounded(m.weight))/100
    }
    const excess=models.filter(id=>diff[id]>0)
    const below=models.filter(id=>diff[id]<0)
    rows.push({symbol,actual,reference,data,diff,excess,below,signals})
  }
  return {rows,valid,live,over:rows.filter(r=>r.excess.length),signals:rows.filter(r=>r.signals.length),
    missing:rows.filter(r=>models.some(m=>!Number.isFinite(r.data[m]?.weight)))}
}
