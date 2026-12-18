'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const Q = require('../web/model.js')
const V = require('../web/validation.js')
const P = require('../web/compact.js')
const panel = require('../evidence/panel.js')
const original = require('../evidence/report.json')
const data = P.daily(panel)
const old = data.rows.map(z => Q.score(z))
const candidate = old.map(V.score)

// Returns reconstruct indices at a different scale. Small floating-point error is expected.
function compare(actual, expected, path = '') {
  if (typeof expected === 'number') {
    assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-7,
      path + ': ' + actual + ' vs ' + expected)
  } else if (expected && typeof expected === 'object') {
    if (Array.isArray(expected)) assert.equal(actual.length, expected.length, path)
    for (const k of Object.keys(expected)) compare(actual[k], expected[k], path + '.' + k)
  } else {
    assert.equal(actual, expected, path)
  }
}

test('01 | COR1M direct exposure disappears with the alarm channel held fixed', () => {
  const {example, ...expected} = original.audit
  compare(V.impact(data, old, candidate), expected)
  assert.equal(expected.v6.sensitive, 0)
  assert.equal(expected.v6.changedTarget, 0)
})
for (const [key, start] of [['lab', 252], ['full', 20]]) {
  test('02 | net returns, turnover, exposures, fees and paired bootstrap · ' + key, () => {
    compare(V.study(data, {start}), original[key])
  })
}
test('02 | ten-session Brier scores include settled labels only', () => {
  const result = V.forecastTest(data, old, candidate, old.length)
  compare(result, original.probability)
  assert.ok(result.brier.v6 > result.brier.v5)
  for (const i of [252, 410, 550]) {
    const f = Q.forecast(old, data.prices.SPY, i)
    assert.ok(f.chosen.every(row => row.j + 10 <= i))
    assert.deepEqual(f, Q.forecast(old.slice(0,i+1), data.prices.SPY.slice(0,i+1), i))
  }
})
test('02 | future data cannot change an earlier holding or simulated NAV', () => {
  const curve = stop => V.study(data, {stop, paths:true}).curves.v6
  const a = curve(402)
  const b = curve(data.rows.length)
  assert.deepEqual(a.held, b.held.slice(0, a.held.length))
  assert.deepEqual(a.wealth, b.wealth.slice(0, a.wealth.length))
  assert.equal(a.held[0], 0)
})
for (const sym of ['BTC', 'ETH']) {
  test('03 | 26 weekend rolling cut and ex-post equal alert count · ' + sym, () => {
    const out = P.risk(panel, sym)
    for (const key of ['old','native','sameK']) compare(out[key], original.digital[sym].test[key])
    assert.equal(out.sameK.alerts, out.old.alerts)
  })
  test('04 | debit and round-trip cost from aggregate fills · ' + sym, () => {
    const expected = original.execution[sym]
    for (const k of ['v5','v6']) {
      const result = P.cost(panel.costs[sym][k], expected.order)
      const {qty, spent, round, net} = expected[k]
      compare(result, {qty, spent, round, net})
      if (k === 'v6') assert.ok(result.spent <= expected.order.size)
    }
  })
  test('05 | peak-to-trough labels differ from start-relative losses · ' + sym, () => {
    compare(P.risk(panel, sym).blind, original.blind[sym].common.after)
  })
}
test('04 | synthetic depth fixture exercises lots, budget and insufficient exit depth', () => {
  const rules = {step:.01,tick:.01,minQty:.01,maxQty:100,minimum:1,maximum:10000,limitMin:1,limitMax:10000}
  const book = {sym:'BTC',t:1,rules,a:[[101,1],[102,3]],b:[[99,4]]}
  const order = {type:'market',side:'buy',size:212,unit:'budget',edge:35,fee:29,floor:1.99}
  const ticket = V.ticket(book,order)
  assert.equal(ticket.entry.fills.length,2)
  assert.ok(ticket.entry.net <= order.size && ticket.entry.unspent < 102 * rules.step)
  assert.ok(ticket.roundBp > order.edge)
  assert.equal(V.ticket({...book,b:[[99,1]]},order).after,null)
})
test('05 | SPY full pool, common sample and disjoint outcomes', () => {
  compare(V.blind(data, null, 'SPY', old), original.blind.SPY)
})
