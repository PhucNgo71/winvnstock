const positive = n => Number.isFinite(n) && n > 0

// Older daily profiles did not store a cost basis. Join by ticker and total
// quantity, never by row order. Never take a market price from the old ledger.
export function withBasis(account, ledger = [], report = null) {
  const lots = Array.isArray(ledger) ? ledger : []
  const positions = account.positions.map(p => {
    if (Object.hasOwn(p, "buyPrice")) return p
    const saved = lots.filter(l => l?.symbol === p.symbol)
    const snapshot = report?.holdings.find(h => h.symbol === p.symbol && h.quantity === p.quantity)
    let buyPrice = null, buyDate = ""
    if (p.quantity && saved.length && saved.every(l => Number.isSafeInteger(l.quantity) && l.quantity > 0 &&
        positive(l.buyPrice) && l.buyPrice <= 1e9) && saved.reduce((n,l) => n + l.quantity, 0) === p.quantity) {
      buyPrice = saved.reduce((n,l) => n + l.quantity * l.buyPrice, 0) / p.quantity
      if (saved.length === 1 && typeof saved[0].buyDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(saved[0].buyDate)) {
        buyDate = saved[0].buyDate
      }
    } else if (snapshot) buyPrice = snapshot.cost
    return {...p, buyPrice, buyDate}
  })
  return {...account,positions}
}

function total(rows,key) {
  return rows.every(r => Number.isFinite(r[key])) ? rows.reduce((n,r) => n+r[key],0) : null
}

// Reuse the same closes, asset denominator and stale-price flags as Theo phiên.
export function portfolioView(board) {
  const rows = board.rows.filter(r => r.quantity > 0).map(r => {
    const cost = positive(r.buyPrice) ? r.quantity * r.buyPrice : null
    const amount = positive(r.price) ? r.amount : null
    const gain = cost !== null && amount !== null ? amount - cost : null
    const ref = r.last?.ref
    const today = !r.issue && positive(ref) && positive(r.price)
    return {
      ...r, amount, cost, gain, gainPct: gain !== null ? 100 * gain / cost : null,
      dayGain: today ? (r.price - ref) * r.quantity : null,
      dayPct: today ? (r.price / ref - 1) * 100 : null,
    }
  })
  const value = board.equity, cost = total(rows,"cost")
  const gain = value !== null && cost !== null ? value - cost : null
  return {
    rows,cost,value,gain,gainPct: gain !== null && cost > 0 ? 100 * gain / cost : null,
    dayGain: total(rows,"dayGain"), nav: board.nav, partial: board.partial,
    cash: board.cash ?? (board.nav === null ? null : board.nav - value),
  }
}
