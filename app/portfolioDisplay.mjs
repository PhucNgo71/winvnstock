export const number=(n,d=0)=>Number.isFinite(n)?n.toLocaleString("vi-VN",{maximumFractionDigits:d}):"—"
export const money=n=>Number.isFinite(n)?number(n)+" đ":"—"
export const signed=n=>(n>0?"+":"")+money(n)
export const pct=n=>Number.isFinite(n)?number(n,2)+"%":"—"
export const change=n=>(n>0?"+":"")+pct(n)
export const day=d=>d?.split("-").reverse().join("/")||"—"
export const time=t=>t?new Date(+t+7*3600000).toISOString().slice(11,19):"—"
export const tone=n=>n>0?"wn-up":n<0?"wn-down":""
const palette=["#087d74","#5580db","#e9a546","#ad77d1","#29acba","#ea8070","#669458","#506883"]
export const swatch=i=>palette[i%palette.length]

export function orderRows(rows,field,dir){
  if(!field)return rows
  return rows.slice().sort((a,b)=>{
    const x=a[field],y=b[field]
    if(x==null||y==null)return (x==null)-(y==null)
    return dir*(field==="symbol"?x.localeCompare(y):x-y)
  })
}

// Compare live values with the existing close-based plan. A blocked position
// stays in the projection at its last valuation, including suspended shares.
export function weights(book,board,plan,projected){
  const nav=projected?board.nav:book.nav
  if(!(nav>0)||projected&&!plan.ready)return []
  const parts=plan.rows.map(({symbol,afterQty,row,blocked},i)=>{
    const current=book.rows.find(r=>r.symbol===symbol)
    const amount=projected ? blocked ? row.amount : (afterQty||0)*(row.price||0) : current?.amount
    return {symbol,value:amount,pct:amount/nav*100,color:swatch(i),blocked}
  }).filter(p=>p.value>0)
  const cash=projected?board.nav-plan.afterEquity:book.cash
  if(cash>0)parts.push({symbol:"Tiền mặt",value:cash,pct:cash/nav*100,color:"#99a8b7",cash:true})
  let start=0
  return parts.map(p=>{
    const offset=start
    start+=p.pct
    return {...p,offset}
  })
}
