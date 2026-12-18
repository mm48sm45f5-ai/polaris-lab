'use strict'
// Pure functions shared between the hosted validation path, offline page and tests.
const Research = (q => {
  const {last,mean,sum,returns,drawdown,vol,clamp,range}=q
  const H=3600000
  const weight=s=>clamp(.5+(s.total-50)/50,.1,.9)
  function inspect(d,history,i,shock,mode='adaptive'){
    if(!Number.isInteger(i)||i<0||i>=d.rows.length)throw Error('Session')
    const r=d.rows[i], x=shock||r.x
    if(!Array.isArray(x)||x.length!==6||!x.every(Number.isFinite))throw Error('Inputs')
    const refs=d.trace.series.map(s=>s.slice(i,i+252).filter(Number.isFinite))
    const s=q.score(r,mode,x,{refs,term:d.trace.terms[i]})
    const base=history[i]
    const projection=a=>i>=252?q.forecast(history,d.prices.SPY,i,a).probs:null
    return {i,date:d.dates[i],mode,base,after:s,beforeTarget:weight(base),target:weight(s),
      probabilities:projection(s),original:projection(base),sample:refs.map(a=>a.length)}
  }
  function exclude(r,pairs,omit,mode,brakes){
    if(omit>=0){
      const dup=Array(7).fill(0)
      let k=0
      for(let i=0;i<7;i++)for(let j=i+1;j<7;j++){
        const val=pairs[k++]
        if(i!==omit&&j!==omit){dup[i]+=val/5;dup[j]+=val/5}
      }
      r={...r,dup}
    }
    const s=q.score(r,mode,null,null,omit)
    if(!brakes)s.total=s.raw
    return s
  }
  function summary(replay){
    const dd=drawdown(replay.wealth), trough=Math.min(...dd)
    return {...replay,avg:mean(replay.allocations.slice(1,-1))*100,ret:last(replay.wealth)-100,
      dd,trough,low:dd.indexOf(trough),annual:vol(returns(replay.wealth)),daily:returns(replay.wealth)}
  }
  function lab(d,{asset='SPY',n=0,cost=5,omit=-1,mode='adaptive',brakes=true,bench='avg'}={}){
    const start=Math.max(0,d.dates.length-(n||d.dates.length))
    const dates=d.dates.slice(start),px=d.prices[asset].slice(start),cash=d.prices.CASH.slice(start)
    if(![...px,...cash].every(x=>Number.isFinite(x)&&x>0)||px.length<65)throw Error('History')
    const sample=d.rows.slice(start)
    const series=j=>sample.map((r,i)=>exclude(r,d.trace.pairs[start+i],j,mode,brakes))
    const sim=(s,fee=cost)=>summary(q.replay(s,px,cash,fee))
    const current=series(omit), dyn=sim(current)
    function flat(w){return dates.map(()=>({total:25+w/2}))}
    let w=dyn.avg
    if(bench==='vol'){
      let lo=10,hi=90
      for(let k=0;k<23;k++){
        const mid=(lo+hi)/2
        if(sim(flat(mid)).annual<dyn.annual)lo=mid
        else hi=mid
      }
      w=(lo+hi)/2
    }
    const control=bench==='full'?series(-1):flat(bench==='half'?50:w)
    const ref=sim(control)
    const diff=dyn.daily.map((v,i)=>v-ref.daily[i])
    const fees=[0,5,10,20].map(fee=>({fee,gap:sim(current,fee).ret-sim(control,fee).ret}))
    const regime=[[],[]]
    for(let i=21;i<px.length;i++){
      const rv=vol(returns(px.slice(i-21,i)))
      regime[rv>=20?1:0].push(diff[i-1])
    }
    const full=omit<0?dyn:sim(series(-1))
    const without=range(7).map(i=>{
      const a=i===omit?dyn:sim(series(i))
      return {i,ret:a.ret,dd:a.trough,change:full.ret-a.ret,protection:full.trough-a.trough}
    })
    return {dyn,ref,dates,full,fees,without,regime:regime.map(arr=>({n:arr.length,delta:mean(arr)})),
      ci:q.blockInterval(diff),gap:dyn.ret-ref.ret,ddGap:dyn.trough-ref.trough,signal:last(current)}
  }
  function hourly(d,sym){
    const prices=d.price[sym], now=last(prices)
    const ret=h=>100*(now/prices[prices.length-1-h]-1)
    const path=prices.slice(-169), rv=vol(returns(path))*Math.sqrt(365*24/252)
    const extra=k=>d.extra[sym+'_'+k]?.value
    const breadth=d.extra.breadth?.value, positive=breadth?Object.values(breadth).filter(r=>r>0).length:null
    const pct=breadth?100*positive/Object.keys(breadth).length:null
    const risk=[ret(24)<=-5, Math.min(...drawdown(path))<=-10,
      pct===null?null:pct<=25,extra('vol')==null?null:extra('vol')>=80]
    return {now,d1:ret(24),d7:ret(168),rv,dd:Math.min(...drawdown(path)),risk,
      count:risk.filter(Boolean).length,pct,breadth,positive,vol:extra('vol'),perp:extra('perp'),
      opt:extra('opt'),future:extra('future'),stable:d.extra.stable?.value}
  }
  function weekends(d,sym){
    return d.weekends.map(([day,t,u])=>{
      const path=d.price[sym].slice((t-d.start)/H-1,(u-d.start)/H)
      const curve=path.map(v=>100*(v/path[0]-1)), low=Math.min(...curve)
      return {day,t,u,curve,low,end:last(curve),dd:Math.min(...drawdown(path)),at:t+curve.indexOf(low)*H}
    })
  }
  return {weight,inspect,lab,hourly,weekends,exclude}
})(typeof module!=='undefined'&&typeof require==='function'?require('./model.js'):Quant)
if(typeof module!=='undefined')module.exports=Research
