'use strict'
// Both the README and the local evaluator use this drawing function.
function figure(study) {
  const {curves, cost} = study
  const items = [['half','50 / 50','#8595af'], ['v5','V5','#f7bd77'], ['v6','V6','#63dfc1']]
  const x = i => 72 + i * 884 / (study.n - 1)
  const values = items.flatMap(([key]) => curves[key].wealth)
  const low = Math.min(96, 4 * Math.floor(Math.min(...values) / 4))
  const high = Math.max(112, 4 * Math.ceil(Math.max(...values) / 4))
  const y = wealth => 106 + 238 * (high - wealth) / (high - low)
  const pieces = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 406" width="1000" height="406" role="img" aria-labelledby="title">',
    '<title id="title">Net wealth, SPY and BIL, initial value 100</title>',
    '<rect width="1000" height="406" rx="16" fill="#101d31"/>',
    '<g font-family="Arial, Helvetica, sans-serif" fill="#f4f7fb">',
    '<text x="34" y="50" font-size="26" font-weight="bold">SPY / BIL</text>',
    '<text x="34" y="76" font-size="15" fill="#a9bcd1">NET WEALTH   ·   BASE 100   ·   ' + cost + ' BP ONE WAY</text>',
  ]
  for (let v = low; v <= high; v += 4) {
    pieces.push('<path d="M72 ' + y(v) + 'H956" stroke="' + (v === 100 ? '#536b88' : '#2a3b53') + '"/>')
    pieces.push('<text x="56" y="' + (y(v)+5) + '" font-size="16" text-anchor="end" fill="#a9bcd1">' + v + '</text>')
  }
  for (let i = 0; i <= 4; ++i) {
    const j = Math.round(i * (study.n-1)/4)
    pieces.push('<text x="' + x(j) + '" y="380" fill="#a9bcd1" font-size="16" text-anchor="' +
      (i===0 ? 'start' : i===4 ? 'end' : 'middle') + '">' + curves.dates[j] + '</text>')
  }
  items.forEach(([key, name, color], i) => {
    const series = curves[key], pos = 821 - i * 174
    const line = series.wealth.map((v,j) => (j?'L':'M') + x(j).toFixed(1) + ' ' + y(v).toFixed(2)).join('')
    pieces.push('<g fill="' + color + '"><text x="' + pos + '" y="39" font-size="16">' + name + '</text>' +
      '<text x="' + pos + '" y="72" font-size="26" font-weight="bold">' + (series.ret >= 0 ? '+' : '') +
      series.ret.toFixed(2) + '%</text><path d="' + line + '" stroke="' + color + '" fill="none" ' +
      'stroke-width="' + (key==='v6' ? 2.7 : 1.9) + '" stroke-linejoin="round"/>' +
      '<circle cx="956" cy="' + y(series.wealth.at(-1)) + '" r="3.8"/></g>')
  })
  return pieces.join('\n') + '\n</g></svg>\n'
}
if (typeof module !== 'undefined') module.exports = figure
