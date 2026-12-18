'use strict'
// Convert a locally collected pair into a compact research dataset.
// By default output goes under raw/ so refreshing never changes the published sample.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const Q = require('../web/model.js')
const V = require('../web/validation.js')
const source = path.resolve(process.argv[2] || 'raw')
const dest = path.resolve(process.argv[3] || 'raw/derived')
const input = ['snapshot', 'digital'].map(name => fs.readFileSync(path.join(source, name + '.json')))
const [d, h] = input.map(buf => JSON.parse(buf))
const [day, hour] = input.map(buf => createHash('sha256').update(buf).digest('hex'))
const report = V.report(d, h)
if (report.provisional) throw new Error('This export requires confirmed closes')
report.inputs = {day, hour}
const rows = d.rows.map(row => {
  const {f, prev, r, dup, c} = row
  const brakes = {adaptive: Q.score(row).flags, fixed: Q.score(row, 'fixed').flags}
  return {f, prev, r, dup, c, brakes}
})
const weekends = {}
const costs = {}
for (const sym of ['BTC', 'ETH']) {
  const capture = report.digital[sym]
  weekends[sym] = capture.rows.map(({day, rv, low, dd, end, intrabar}) => ({day, rv, low, dd, end, intrabar}))
  delete capture.rows
  const book = h.books[sym]
  const order = report.execution[sym].order
  // Aggregate transaction amounts, no raw depth, order identifiers or account fees.
  const fills = {}
  for (const [key, unit] of [['v5','USD'], ['v6','budget']]) {
    const {entry, exit} = V.ticket(book, {...order, unit})
    if (!exit || exit.unfilled) throw new Error('Requires both sides of the simulated fill')
    fills[key] = {quantity: entry.filled, midValue: entry.filled * entry.mid,
      grossBuy: entry.gross, grossSell: exit.gross}
  }
  costs[sym] = fills
}
const panel = {
  dates: d.dates, rows, returns: {SPY: Q.returns(d.prices.SPY), CASH: Q.returns(d.prices.CASH)},
  weekends, costs,
}
fs.mkdirSync(dest, {recursive: true})
const js = "const Panel = " + JSON.stringify(panel) + "\nif (typeof module !== 'undefined') module.exports = Panel\n"
fs.writeFileSync(path.join(dest, 'panel.js'), js)
fs.writeFileSync(path.join(dest, 'report.json'), JSON.stringify(report, null, 2) + '\n')
console.log('Derived', rows.length, 'sessions and', weekends.BTC.length, 'regular weekends')
