// Recommendations are a projection of the same orders shown by Theo phiên.
// A ceiling is not an order: odd lots, cash limits and tranches affect the result.
export function dailyPlan(board, busy=false) {
  const ready=!busy && board.ready && !board.market.issue
  const weight=amount=>board.nav>0 ? 100*amount/board.nav : null
  const rows=board.rows.map(row=>{
    const blocked=!ready || !!row.issue || row.flowMissing || row.target==null || !row.price
    const action=blocked?"WAIT":row.action
    const units=blocked?0:row.units
    const delta=action==="BUY"?units:action==="SELL"?-units:0
    const afterQty=blocked?null:row.quantity+delta
    const afterPct=blocked?null:weight(afterQty*row.price)
    const ceilingPct=blocked?null:row.targetPct
    const value=blocked?null:row.price*units
    const signal=blocked ? (busy?"Đang tải":row.flowMissing&&!row.issue?"Chờ dòng tiền":"Chờ dữ liệu") :
      action==="SELL" ? (afterQty===0?"Bán hết":"Giảm") :
      action==="BUY" ? (row.quantity?"Mua thêm":"Mua lại") :
      action==="ODD"?"Kiểm tra lô lẻ":action==="HOLD"?"Giữ":"Chờ mua"
    const reason=busy?"Đang kiểm tra phiên":row.reason
    return {symbol:row.symbol,blocked,action,units,afterQty,afterPct,ceilingPct,value,signal,reason,row}
  })
  const afterEquity=ready?board.equity-board.sell+board.buy:null
  const afterPct=ready?weight(afterEquity):null
  const capPct=ready?weight(board.cap):null
  return {rows,ready,afterEquity,afterPct,capPct,over:ready?Math.max(0,afterEquity-board.cap):null}
}
