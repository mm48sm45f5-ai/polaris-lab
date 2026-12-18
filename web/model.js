'use strict';
// Same deterministic functions power the historical reconstruction and the live sliders.
const Quant = (() => {
  const sum = a => a.reduce((x, y) => x + y, 0)
  const mean = a => a.length ? sum(a) / a.length : null
  const dot = (a, b) => sum(a.map((x, i) => x * b[i]))
  const clamp = (x, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, x))
  const norm = a => a.map(x => x / sum(a))
  const range = n => Array.from({length: n}, (_, i) => i)
  const last = a => a[a.length - 1]
  const returns = a => a.slice(1).map((v, i) => 100 * (v / a[i] - 1))
  const rebased = p => p.map(v => 100 * v / p[0])
  const drawdown = a => {
    let peak = a[0]
    return a.map(x => 100 * (x / (peak = Math.max(x, peak)) - 1))
  }
  const cov = (a, b) => {
    const x = mean(a), y = mean(b)
    return sum(a.map((v, i) => (v-x)*(b[i]-y))) / (a.length - 1)
  }
  const vol = a => Math.sqrt(Math.max(0, 252 * cov(a, a)))
  function qtl(a, q) {
    if (!a.length) return null
    const sorted = [...a].sort((a,b) => a-b), pos = (a.length - 1) * q, i = Math.floor(pos)
    return sorted[i] + (pos-i) * (sorted[Math.ceil(pos)]-sorted[i])
  }
  const rank = (a, x) => 100 * mean(a.map(v => v < x ? 1 : v === x ? .5 : 0))
  function rounded(a, total = 100) {
    const exact = norm(a).map(x => total*x), out = exact.map(Math.floor)
    const order = range(a.length).sort((i,j) => (exact[j]-out[j])-(exact[i]-out[i]))
    for (const i of order.slice(0, total - sum(out))) out[i]++
    return out
  }
  function score(row, mode = 'adaptive', shock = null, data = null, omit = -1) {
    const f = row.f.map(a => a.slice())
    // The compact panel supplies observed brake decisions, never vendor levels.
    if (row.brakes) {
      if (shock) throw new Error('A scenario requires full point-in-time observations')
      return aggregate(row, f, mode, omit, row.brakes[mode])
    }
    const x = shock || row.x, [rate, usd, vix, cor, hy, spx] = x
    const [low, high, v80, c80, h90, support, oldRate, oldHY, cross] = row.limit
    if (shock) {
      // Reprice direct observations. Hold other observations and estimation history fixed.
      const refs = data.refs
      if (rate !== row.x[0]) f[3][1] = 100-rank(refs[0], rate-oldRate)
      if (usd !== row.x[1]) f[0][3] = 100-rank(refs[1], usd)
      if (vix !== row.x[2]) {
        f[6][0] = 100-rank(refs[2], vix)
        f[6][2] = 100-rank(refs[5], vix/data.term)
      }
      if (cor !== row.x[3]) f[6][1] = 100-rank(refs[3], cor)
      if (hy !== row.x[4]) f[1][0] = 100-rank(refs[4], hy)
      if (spx !== row.x[5]) f[5][0] = clamp(f[5][0] + 500*(spx/row.x[5]-1))
    }
    const adaptive = mode === 'adaptive'
    const flags = [
      adaptive ? rate > high && rate-oldRate > .20 : rate > 5.10,
      adaptive ? hy > h90 && hy-oldHY > 25 : hy > 400,
      (vix > 25 && cor > 20) || (adaptive && vix > v80 && cor > c80),
      spx < support && cross < 0
    ]
    return {...aggregate(row, f, mode, omit, flags),x,low,high,v80,c80,h90,support}
  }
  function aggregate(row, f, mode, omit, flags) {
    const p = f.map(a => mean(a.filter(Number.isFinite)))
    const e = p.map(s => Math.abs(s-50)/50), v = p.map((s,i) => clamp(Math.abs(s-row.prev[i])/20,0,1))
    const c = [0,0,0,row.c,0,0,row.c*.5]
    const adaptive = mode === 'adaptive'
    const logits = p.map((_,i) => 1.1*e[i] + .7*v[i] + .65*row.r[i] + .4*c[i] - (adaptive ? .8*row.dup[i] : 0))
    let w = norm(logits.map((s,i) => i===omit?0:Math.exp(s)))
    if (adaptive) w = w.map((x,i) => i===omit?0:.6*x + .4/(omit<0?7:6))
    const macro = dot(p.slice(0,4), norm(w.slice(0,4)))
    const tape = dot(p.slice(4), norm(w.slice(4)))
    const count = flags.filter(Boolean).length
    const multiplier = adaptive ? [1,.90,.82,.76,.72][count] : .90**count
    const raw = dot(w,p), total = raw*multiplier
    const order = range(7).sort((i,j) => w[j]-w[i])
    return {f,p,e,v,c,w,macro,tape,flags,multiplier,count,raw,total,order,
      delta:tape-macro, driver:order[0], runner:order[1]}
  }
  function preset(x, type) {
    const [r,u,v,c,h,s] = x
    if (type === 0) return [Math.max(0,r-.35),u-2,Math.max(10,v*.68),c*.56,Math.max(90,h-60),s*1.055]
    if (type === 1) return [r+.45,u+2,Math.max(32,v+10),Math.max(28,c+9),h+120,s*.92]
    if (type === 2) return [r+.05,u+.4,v+1,Math.max(5,c-4),h+12,s*.993]
    return [...x]
  }
  function scenario(row, type, data, mode = 'adaptive') {
    if (type !== 2) return score(row,mode,preset(row.x,type),data)
    const f = row.f.map(a => a.slice())
    f[5][2] = clamp(f[5][2]-20)
    f[5][1] = clamp(f[5][1]-10)
    return score({...row,f},mode,preset(row.x,type),data)
  }
  const event = x => x >= 2 ? 0 : x <= -2 ? 1 : 2
  // Only fully realized labels. Neighbours are separated by at least 3 sessions.
  function forecast(series, prices, i, current = series[i]) {
    const candidates = range(i-9).map(j => ({
      j, label:event(100*(prices[j+10]/prices[j]-1)),
      d:sum(current.p.map((p,k) => (p-series[j].p[k])**2))+(current.total-series[j].total)**2
    }))
    if (candidates.length < 1) return null
    const prior = range(3).map(k => (1 + candidates.filter(a=>a.label===k).length)/(candidates.length+3))
    const chosen = []
    for (const obj of candidates.sort((a,b)=>a.d-b.d)) {
      if (chosen.every(a=>Math.abs(a.j-obj.j)>=3)) chosen.push(obj)
      if (chosen.length === 45) break
    }
    const counts = range(3).map(k => chosen.filter(a=>a.label===k).length)
    return {prior, chosen, counts, probs:counts.map((v,k)=>(v+15*prior[k])/(chosen.length+15))}
  }
  function blockInterval(differences, length = 20) {
    // Deterministic paired moving-block bootstrap for overlapping 10-day labels.
    let seed = 120216
    const n = differences.length
    if (n < length) return [null, null]
    const estimates = range(1000).map(() => {
      let total = 0
      for (let i=0; i<n; i+=length) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
        const start = Math.floor(seed / 4294967296 * (n - length + 1))
        for (let j=0; j<Math.min(n-i,length); j++) total += differences[start+j]
      }
      return total/n
    })
    return [qtl(estimates,.05), qtl(estimates,.95)]
  }
  function verify(series, prices) {
    const losses = [], baseline = [], observed = [], predicted = []
    for (let t = 252; t+10 < prices.length; t++) {
      const est = forecast(series, prices, t)
      const actual = event(100*(prices[t+10]/prices[t]-1))
      const brier = probs => sum(probs.map((p,k) => (p-Number(actual===k))**2))
      losses.push(brier(est.probs))
      baseline.push(brier(est.prior))
      predicted.push(est.probs); observed.push(actual)
    }
    return {brier:mean(losses), ref:mean(baseline), n:losses.length, losses,
      ci:blockInterval(losses.map((loss,i)=>baseline[i]-loss)),
      pred:range(3).map(k=>mean(predicted.map(a=>a[k]))), obs:range(3).map(k=>mean(observed.map(a=>Number(a===k))))}
  }
  function bins(series, prices, length) {
    const groups = [[],[],[]]
    for (let i=Math.max(0,prices.length-length); i<prices.length-1; i++) {
      const z=series[i].total
      groups[z<45?0:z<60?1:2].push(prices.slice(i,i+21))
    }
    return groups.map(g => {
      const a=g.filter(v=>v.length>=11), b=g.filter(v=>v.length>=21)
      return {n:g.length,n10:a.length,n20:b.length,r10:mean(a.map(v=>100*(v[10]/v[0]-1))),
        r20:mean(b.map(v=>100*(v[20]/v[0]-1))),dd:mean(b.map(v=>Math.min(...drawdown(v)))),
        vol:mean(b.map(v=>vol(returns(v)))),tail:mean(b.map(v=>v[20]/v[0]<=.95?100:0))}
    })
  }
  // Score at t, trade at close t+1, first P&L at t+2. Charge one-way turnover.
  function replay(series, prices, cash, cost = 5) {
    const wealth=[100], allocations=[0]
    let w=0, turnover=0
    for (let i=1;i<prices.length;i++) {
      const equity = w*prices[i]/prices[i-1], fixed = (1-w)*cash[i]/cash[i-1]
      const target = clamp(.5+(series[i-1].total-50)/50, .1, .9)
      const trade = Math.abs(target-equity/(equity+fixed))
      turnover += trade
      wealth.push(last(wealth)*(equity+fixed)*(1-trade*cost/10000))
      allocations.push(target)
      w=target
    }
    return {wealth, allocations, turnover}
  }
  function fan(paths) {
    return [.1,.25,.5,.75,.9].map(q => range(paths[0].length).map(i => qtl(paths.map(a=>a[i]),q)))
  }
  function tide(liq, mechanical = false, focus = -1, spy = null) {
    const i=liq.pipe.length-1
    const past = range(i-34).filter(j=>focus < 0 || event(100*(spy[j+10]/spy[j]-1))===focus)
    const dist = j => (liq.pipe[j]-liq.pipe[i])**2+(liq.broad[j]-liq.broad[i])**2
    const samples = []
    for (const j of past.sort((a,b)=>dist(a)-dist(b))) {
      if (samples.every(k=>Math.abs(k-j)>=4)) samples.push(j)
      if (samples.length===50) break
    }
    if (!samples.length) return null
    const paths = samples.map(j => range(36).map(h => {
      const a = mechanical?1:.65-.35*clamp((h-10)/20,0,1)
      const p = liq.pipe[i]+liq.pipe[j+h]-liq.pipe[j]
      const b = liq.broad[i]+liq.broad[j+h]-liq.broad[j]
      return clamp(a*p+(1-a)*b)
    }))
    const probs = rounded([0,1,2].map(k=>paths.filter(p=>(p[15]<42?0:p[15]>58?2:1)===k).length))
    return {fan:fan(paths),probs,n:samples.length,flow:qtl(samples.map(j=>liq.net[j+15]-liq.net[j]),.5)}
  }
  function riskParity(prices) {
    const r=['SPY','IEF','GLD'].map(k=>returns(prices[k].slice(-127)))
    const covar=r.map((a,i)=>r.map((b,j)=>cov(a,b)*(i===j?1:.85)))
    const w=[1,1,1]
    for (let loop=0;loop<60;loop++) for(let i=0;i<3;i++){
      const a=covar[i][i], b=dot(covar[i],w)-a*w[i]
      w[i]=(-b+Math.sqrt(b*b+4*a))/(2*a)
    }
    return norm(w)
  }
  function strategies(s, pref, parity, rho) {
    const k=clamp(s.total/100+pref*.10,.02,.98)
    const budget = clamp(.28+.75*k, .25, .97)
    let rp = parity.map(w=>w*budget)
    if(rho>.2) rp[1]*=.7
    const core = clamp(.70+.27*k-.035*s.count,.5,.98)
    const watch = s.count>=2 ? 0 : .10
    const hedge=.16+.09*(1-k), us=.22+.40*k, intl=.06+.18*k*(s.x[1]>0 ? .65 : 1)
    const theme=Math.min(k*(s.flags[3] ? .45 : .8),1-watch-hedge)
    const put=.10-.07*k, call=.025+.08*k
    const left=clamp((1-k)*.38*(s.count>=2 ? .5 : 1),.01,.36)
    const right=clamp((k-.35)*1.25,0,.8)*(s.flags[3] ? .25 : 1)
    return [rp,[core],[theme,watch,hedge],[us,intl,.72*(1-us-intl)],[put,call],[left,left*.25],[right,.10*k]]
      .map(a=>rounded([...a,Math.max(0,1-sum(a))]))
  }
  function validate(weights, data) {
    const pairs = Object.entries(weights)
    if (!pairs.length || pairs.some(([k,v])=>!Object.hasOwn(data.prices,k) || !Number.isFinite(v) || v<0 || v>100)) return false
    return Math.abs(sum(Object.values(weights))-100)<1e-6
  }
  function portfolio(data, weights, probs, x) {
    if (!validate(weights,data)) return null
    const keys = Object.keys(weights).filter(k=>weights[k]>0), w=keys.map(k=>weights[k]/100)
    const n=data.dates.length
    const start=Math.max(...keys.map(k=>data.prices[k].findIndex(Number.isFinite)))
    const prices=keys.map(k=>data.prices[k])
    const path=(j,h)=>range(h+1).map(d=>100*dot(w,prices.map(p=>p[j+d]/p[j])))
    const past = path(Math.max(start,n-253),Math.min(252,n-1-start))
    const r = prices.map(p=>returns(p.slice(-127)))
    const mix = range(126).map(i=>dot(w,r.map(a=>a[i])))
    const variance=cov(mix,mix)
    const marginal = r.map((a,j)=>100*w[j]*cov(a,mix)/Math.max(variance,1e-12))
    const losses = range(n-10-start).map(d=>100*(dot(w,prices.map(p=>p[start+d+10]/p[start+d]))-1))
    const var95 = qtl(losses,.05)
    const es=mean(losses.filter(v=>v<=var95))
    const beta=range(6).map(i=>dot(w,keys.map(k=>data.beta[k][i])))
    const [r0,u0,v0,c0,h0,s0]=last(data.rows).x
    const stress=dot(beta,[100*(x[5]/s0-1),100*(x[0]-r0),100*((100+x[1])/(100+u0)-1),x[2]-v0,x[3]-c0,x[4]-h0])
    const groups=[[],[],[]], spy=data.prices.SPY
    for(let i=start;i+20<n;i++) groups[event(100*(spy[i+10]/spy[i]-1))].push(i)
    const scenarios = groups.map(group=>{
      if(!group.length) return null
      const paths=group.map(i=>path(i,20))
      const line=range(21).map(i=>mean(paths.map(p=>p[i])))
      const contrib=prices.map((p,j)=>100*w[j]*mean(group.map(i=>p[i+20]/p[i]-1)))
      return {line,contrib, n:group.length, end:last(line)-100, dd:mean(paths.map(p=>Math.min(...drawdown(p)))),
        floor:qtl(paths.map(p=>last(p)-100),.10),ceil:qtl(paths.map(p=>last(p)-100),.90)}
    })
    const expected=scenarios.every(Boolean)?range(21).map(i=>dot(probs,scenarios.map(g=>g.line[i]))):null
    return {keys,w,past,marginal,vol:vol(mix),div:dot(w,r.map(vol))/Math.max(.00001,vol(mix)),var95,es,
      beta,stress,scenarios,expected, n:losses.length,dd:Math.min(...drawdown(past)),start}
  }
  return {sum,mean,dot,clamp,norm,range,last,returns,rebased,drawdown,cov,vol,qtl,rank,rounded,score,
    preset,scenario,event,forecast,blockInterval,verify,bins,replay,tide,riskParity,strategies,validate,portfolio}
})()
if (typeof module !== 'undefined') module.exports = Quant
