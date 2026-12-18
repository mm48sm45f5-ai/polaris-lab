'use strict'
// Lightweight replays start with factors, realised returns, and aggregate fills.
const Compact = ((q, v) => {
  function daily(panel) {
    const index = changes => {
      const path = [100]
      for (const x of changes) path.push(path.at(-1) * (1 + x / 100))
      return path
    }
    const {dates, rows, returns} = panel
    const prices = {SPY: index(returns.SPY), CASH: index(returns.CASH)}
    if ([prices.SPY, prices.CASH, rows].some(a => a.length !== dates.length)) {
      throw new Error('Mismatched samples')
    }
    return {dates, rows, prices}
  }
  function risk(panel, sym, threshold = 5) {
    const weeks = panel.weekends[sym]
    const samples = weeks.slice(26).map((w, i) => {
      const rv = weeks.slice(i, i + 26).map(p => p.rv)
      const decision = panel.dates.indexOf(w.day) - 1
      if (decision < 0) throw new Error('Missing prior close')
      const macro = q.score(panel.rows[decision]).count > 0
      return {...w, macro, native: w.rv >= q.qtl(rv, .75)}
    })
    const truth = z => z.low <= -threshold
    const old = v.classification(samples, truth, z => z.macro)
    const ranked = [...samples].sort((a, b) => b.rv - a.rv)
    const chosen = new Set(ranked.slice(0, old.alerts))
    return {
      old, native: v.classification(samples, truth, z => z.native),
      sameK: v.classification(samples, truth, z => chosen.has(z)),
      blind: v.classification(samples, z => z.dd <= -threshold + 1e-10, z => z.native),
    }
  }
  function cost(fill, order) {
    const commission = gross => Math.max(order.floor, gross * order.fee / 1e4)
    const buy = fill.grossBuy + commission(fill.grossBuy)
    const sell = fill.grossSell - commission(fill.grossSell)
    const round = (buy - sell) / fill.midValue * 1e4
    return {qty: fill.quantity, spent: buy, round, net: order.edge - round}
  }
  return {daily, risk, cost}
})(...(typeof module !== 'undefined' ? [require('./model.js'), require('./validation.js')] : [Quant, Validation]))
if (typeof module !== 'undefined') module.exports = Compact
