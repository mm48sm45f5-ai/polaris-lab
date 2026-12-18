'use strict'
;(() => {
  const byId = id => document.getElementById(id)
  const format = x => x.toFixed(2)
  const signed = x => (x > 0 ? '+' : '') + format(x)
  const daily = Compact.daily(Panel)
  const old = daily.rows.map(row => Quant.score(row))
  const audit = Validation.impact(daily, old, old.map(Validation.score))
  const cases = Validation.blind(daily, null, 'SPY', old)
  function update() {
    const study = Validation.study(daily, {paths:true, cost:Number(byId('fee').value)})
    const {v5, v6} = study.results
    const [lo, hi] = study.vsOld.daily90bp
    byId('chart').innerHTML = figure(study)
    byId('outcome').innerHTML = '调仓从 <b>' + v5.trades + ' 次降至 ' + v6.trades +
      ' 次</b>，累计收益差为 <b>' + signed(study.vsOld.ret) + ' 个百分点</b>。配对分块重抽样得到日均收益差的 90% 区间为 [' +
      signed(lo) + ', ' + signed(hi) + '] bp，' + (lo <= 0 && hi >= 0 ? '包含零。' : '未包含零。') +
      ' 这是同一历史区间的成本敏感性检验，无法证明未来超额收益。'
  }
  function risk() {
    const z = Compact.risk(Panel, byId('asset').value)
    byId('risk').innerHTML = z.native.n + ' 个周末有 ' + z.native.events + ' 次事件。波动率规则命中 <b>' +
      z.native.tp + ' 次</b>、误报 ' + z.native.fp + ' 次。将报警数限制为 ' + z.old.alerts + ' 次后，命中 ' +
      z.sameK.tp + ' 次。'
  }
  byId('audit').innerHTML = '在 ' + audit.paired + ' 个交易日中，中和单个因子后，目标仓位发生变化的天数由 <b>' +
    audit.v5.changedTarget + ' 天降至 ' + audit.v6.changedTarget + ' 天</b>。其他因子之间仍可能相关。'
  const cost = Compact.cost(Panel.costs.BTC.v6, {fee:29,floor:1.99,edge:35})
  byId('cost').innerHTML = '1 万美元预算下，含费支出为 ' + format(cost.spent) +
    ' 美元。假定毛优势为 35 bp，扣除 ' + format(cost.round) + ' bp 静态往返成本后为 <b>' + signed(cost.net) + ' bp</b>。'
  byId('blind').innerHTML = '在 ' + cases.all.low.n + ' 道题中，一律猜低风险能答对 <b>' +
    format(cases.all.low.accuracy) + '%</b>，同时漏掉全部 ' + cases.all.low.fn +
    ' 次高风险事件。预热后，波动率规则的平衡准确率为 ' + format(cases.common.after.balanced) + '%。'
  byId('fee').addEventListener('change', update)
  byId('asset').addEventListener('change', risk)
  update()
  risk()
})()
