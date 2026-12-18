'use strict'
// V6 candidate is fixed in advance of future observations. V5 functions remain unchanged.
const Validation = ((q,r,m)=>{
  const {mean,sum,range,last,returns,clamp,drawdown,vol,qtl}=q
  const H=3600000, version='6.0.0', ratio=(x,n)=>n?x/n:null
  const valid=Number.isFinite
  const check=ok=>{if(!ok)throw new Error('Invalid paired experiment')}
  const rate=(x,n)=>n?100*x/n:null
  function score(s){
    // Isolate reserves, real yields and lending from the M1 composite. COR1M is brake-only.
    const [basket,reserve,real,usd]=s.f[0], lending=s.f[2][3]
    const remainder=[basket,reserve,real,lending].every(valid)?
      clamp((basket-.175*reserve-.125*real-.20*lending)/.50):null
    const components=s.f.map(a=>a.slice())
    components[0]=[remainder,reserve,real,usd]
    components[6][1]=null
    const p=components.map(a=>mean(a.filter(valid)))
    check(p.every(valid))
    const raw=mean(p)
    return {p,raw,total:raw*s.multiplier,flags:s.flags,count:s.count,multiplier:s.multiplier}
  }
  function audit(before,after){
    function split(b,a){
      const raw=(a.raw-b.raw)*(a.multiplier+b.multiplier)/2
      const risk=(a.multiplier-b.multiplier)*(a.raw+b.raw)/2
      const w=r.weight(a),delta=100*(w-r.weight(b))
      return {raw,risk,change:a.total-b.total,base:b.total,score:a.total,from:100*r.weight(b),to:100*w,
        delta,zone:w===.1?'floor':w===.9?'cap':'inside',flags:a.count}
    }
    return {v5:split(before,after),v6:split(score(before),score(after))}
  }
  function impact(d,v5,v6){
    const summary=arr=>({floor:arr.filter(s=>r.weight(s)===.1).length,cap:arr.filter(s=>r.weight(s)===.9).length})
    let paired=0,oldRaw=0,newRaw=0,oldMove=0,newMove=0
    // Remove the direct COR1M component by neutralizing its rank, leave the brake unchanged.
    d.rows.forEach((row,i)=>{
      if(!valid(row.f[6][1]))return
      const f=row.f.slice();f[6]=f[6].slice();f[6][1]=50
      const modified=q.score({...row,f})
      const b=score(modified)
      paired++
      oldRaw+=Math.abs(modified.raw-v5[i].raw)>1e-8
      newRaw+=Math.abs(b.raw-v6[i].raw)>1e-8
      oldMove+=Math.abs(r.weight(v5[i])-r.weight(modified))>1e-8
      newMove+=Math.abs(r.weight(v6[i])-r.weight(b))>1e-8
    })
    const i=d.dates.indexOf('2026-12-15')
    let example=null
    if(i>=0&&d.trace){
      const shock=d.rows[i].x.slice();shock[3]=7.6
      const a=r.inspect(d,v5,i,shock)
      example=audit(a.base,a.after)
    }
    return {paired,v5:{...summary(v5),sensitive:oldRaw,changedTarget:oldMove},
      v6:{...summary(v6),sensitive:newRaw,changedTarget:newMove},example}
  }

  // Trade at the next close. Lock the order decision at t. Execution drift at t+1 affects fill size only.
  function replay(series,px,cash,cost=5,band=0){
    check(series.length===px.length&&px.length===cash.length&&px.length>=3&&valid(cost)&&cost>=0)
    const wealth=[100],held=[0]
    let turnover=0,trades=0,fees=0
    for(let i=1;i<px.length;i++){
      const leg=last(held)*px[i]/px[i-1],safe=(1-last(held))*cash[i]/cash[i-1]
      const drift=leg/(leg+safe),s=series[i-1],goal=r.weight(s)
      const prior=last(held)
      const emergency=s.count>0&&goal<prior
      const rebalance=emergency||prior<.1||prior>.9||Math.abs(goal-prior)>=band
      const next=rebalance?goal:drift,trade=Math.abs(next-drift)
      const gross=last(wealth)*(leg+safe)
      turnover+=trade;fees+=gross*trade*cost/10000;trades+=trade>1e-10
      held.push(next);wealth.push(gross*(1-trade*cost/10000))
    }
    const daily=returns(wealth)
    return {ret:last(wealth)-100,dd:Math.min(...drawdown(wealth)),vol:vol(daily),avg:100*mean(held.slice(1,-1)),
      turnover,trades,fees,wealth,daily,held}
  }
  const compact=({wealth,daily,held,...s})=>s
  const fixed=w=>({total:25+50*w,count:0})
  function study(d,{start=252,stop=d.dates.length,asset='SPY',cost=5,band=.05,paths=false}={},known=null){
    start=Math.max(start,20)
    const rows=d.rows.slice(start,stop),px=d.prices[asset].slice(start,stop),cash=d.prices.CASH.slice(start,stop)
    check(px.every(x=>x>0)&&cash.every(x=>x>0)&&rows.length>40)
    const old=known?known.slice(start,stop):rows.map(x=>q.score(x))
    const orig=rows.map(x=>q.score(x,'fixed'))
    const candidate=old.map(score)
    const mix=(a,b)=>a.map((s,i)=>({...s,total:s.raw*b[i].multiplier,count:b[i].count}))
    const target=px.map((_,j)=>{
      const v=vol(returns(d.prices[asset].slice(start+j-20,start+j+1)))
      return fixed(clamp(8/Math.max(1e-8,v),.1,.9))
    })
    const run=(arr,w=0,fee=cost)=>replay(arr,px,cash,fee,w)
    const v5=run(old),v6=run(candidate,band),half=run(px.map(()=>fixed(.5))),risk=run(target)
    const compare=(x,y)=>({ret:x.ret-y.ret,dd:x.dd-y.dd,turnover:x.turnover-y.turnover,
      daily90bp:q.blockInterval(x.daily.map((z,j)=>100*(z-y.daily[j])))})
    const strategies={fixed:run(orig),weightsOnly:run(mix(old,orig)),brakesOnly:run(mix(orig,old)),
      v5,bandOnly:run(old,band),dedup:run(candidate),v6,half,risk}
    const results=Object.fromEntries(Object.entries(strategies).map(([k,x])=>[k,compact(x)]))
    const fees=[...new Set([0,5,10,20,cost])].sort((a,b)=>a-b).map(fee=>({fee,v5:run(old,0,fee).ret,
      v6:run(candidate,band,fee).ret,half:run(px.map(()=>fixed(.5)),0,fee).ret}))
    const out={start:d.dates[start],end:d.dates[stop-1],n:rows.length,cost,asset,band,results,
      vsOld:compare(v6,v5),vsHalf:compare(v6,half),vsVol:compare(v6,risk),fees}
    if(paths)out.curves={v5,v6,half,risk,dates:d.dates.slice(start,stop)}
    return out
  }
  // Score only labels fully observed by the cut. Equal-weight shrinkage specified without fitting outcomes.
  const blend=f=>f.probs.map((x,j)=>.5*(x+f.prior[j]))
  function forecastTest(d,old,cand,n){
    const px=d.prices.SPY,losses=[],pred=[],up=[]
    const fixedSeries=d.rows.map(row=>q.score(row,'fixed'))
    for(let i=252;i+10<n;i++){
      const prior=q.forecast(old,px,i),actual=q.event(100*(px[i+10]/px[i]-1))
      const fitted=q.forecast(cand,px,i)
      const vector=[prior.prior,q.forecast(fixedSeries,px,i).probs,prior.probs,fitted.probs,blend(fitted)]
      losses.push(vector.map(a=>sum(a.map((p,j)=>(p-Number(actual===j))**2))))
      pred.push(vector.map(z=>z[0]));up.push(Number(actual===0))
    }
    const diff=(a,b)=>losses.map(row=>row[a]-row[b])
    const intervals=(a,b)=>[10,20,40].map(k=>q.blockInterval(diff(a,b),k))
    const offsets=range(10).map(i=>{
      const gap=diff(2,4).filter((_,j)=>j%10===i)
      return {start:d.dates[252+i],n:gap.length,v5MinusV6:mean(gap)}
    })
    const keys=['prior','fixed','v5','unshrunk','v6']
    const byKey=arr=>Object.fromEntries(keys.map((k,j)=>[k,mean(arr.map(a=>a[j]))]))
    return {n:losses.length,brier:byKey(losses),meanUp:byKey(pred),actualUp:mean(up),blocks:[10,20,40],
      v5MinusV6:intervals(2,4),fixedMinusV6:intervals(1,4),priorMinusV6:intervals(0,4),
      offsets,wins:offsets.filter(o=>o.v5MinusV6>0).length,
      latest:blend(q.forecast(cand,px,n-1))}
  }
  function classification(rows,truth,flag){
    let tp=0,fp=0,tn=0,fn=0
    for(const z of rows){
      if(truth(z)){if(flag(z))tp++;else fn++}
      else if(flag(z))fp++;else tn++
    }
    const recall=rate(tp,tp+fn),specificity=rate(tn,tn+fp)
    return {n:rows.length,tp,fp,tn,fn,events:tp+fn,alerts:tp+fp,accuracy:rate(tp+tn,rows.length),
      precision:rate(tp,tp+fp),recall,specificity,balanced:recall==null||specificity==null?null:(recall+specificity)/2,
      expected:ratio((tp+fp)*(tp+fn),rows.length)}
  }
  function weekends(d,h,sym,threshold=5,known=null){
    const labels=r.weekends(h,sym),px=h.price[sym],lows=h.low?.[sym]
    const path=(t,u)=>{
      if(!lows)return null
      const i=(t-h.start)/H-1,j=(u-h.start)/H-1
      // Exclude the bar that ended at the decision point.
      return 100*(Math.min(...lows.slice(i+1,j+1))/px[i]-1)
    }
    const rows=[]
    for(const z of labels){
      const k=d.dates.indexOf(z.day),i=(z.t-h.start)/H-1
      if(k<1||i<72)continue
      const window=px.slice(i-72,i+1)
      const rv=vol(returns(window))*Math.sqrt(365*24/252)
      const macro=(known?known[k-1]:q.score(d.rows[k-1])).count>0
      const combo=rv*(macro?1.25:1)
      const past=rows.slice(-26),eligible=past.length===26
      const cut=key=>eligible?qtl(past.map(v=>v[key]),.75):null
      const bound=cut('rv'),hybrid=cut('combo')
      rows.push({day:z.day,previous:d.dates[k-1],macro,rv,combo,eligible,bound,hybrid,
        native:eligible?rv>=bound:null,mixed:eligible?combo>=hybrid:null,
        low:z.low,intrabar:path(z.t,z.u),dd:z.dd,end:z.end})
    }
    const test=rows.filter(z=>z.eligible),truth=x=>x.low<=-threshold
    const classify=(a,key)=>classification(a,truth,x=>x[key])
    const old=classify(test,'macro'),native=classify(test,'native'),mixed=classify(test,'mixed')
    // Ex-post equal-count diagnostic, excluded from deployable alerts.
    const topK=key=>{
      const chosen=new Set(test.slice().sort((x,y)=>y[key]-x[key]).slice(0,old.alerts))
      return classification(test,truth,x=>chosen.has(x))
    }
    const tail=a=>a.reduce((x,y)=>!x||x.low>y.low?y:x,null)
    const holiday=(h.extended||[]).map(([day,t,u])=>({day,hours:(u-t)/H,intrabar:path(t,u),
      low:100*(Math.min(...px.slice((t-h.start)/H-1,(u-h.start)/H))/px[(t-h.start)/H-1]-1)}))
    const profile=a=>({n:a.length,events:a.filter(truth).length,
      intrabar:lows?a.filter(z=>z.intrabar<=-threshold).length:null,worst:tail(a)})
    const cur=vol(returns(px.slice(-73)))*Math.sqrt(365*24/252)
    const liveCut=rows.length>=26?qtl(rows.slice(-26).map(x=>x.rv),.75):null
    return {sym,threshold,all:{...profile(rows),old:classify(rows,'macro'),dd:rows.filter(x=>x.dd<=-threshold).length,
      recovered:rows.filter(x=>truth(x)&&x.end>-threshold).length},extended:profile(holiday),holidays:holiday,
      test:{start:test[0]?.day,end:last(test)?.day,old,native,mixed,sameK:topK('rv'),mixedK:topK('combo'),
        worstMiss:tail(test.filter(z=>truth(z)&&!z.native))},now:{rv:cur,cut:liveCut},rows}
  }

  // Buy budget is a debit ceiling. Walk integer lots with commission, not a division by midpoint.
  function execute(book,order){
    if(order.unit!=='budget')return m.execute(book,order)
    check(order.side==='buy'&&valid(order.size)&&order.size>0&&order.size<=1e9&&m.rulesOK(book.rules))
    const r=book.rules,step=r.step,ask=book.a[0][0]
    const maxGross=Math.min(order.size-order.floor,order.size/(1+order.fee/1e4))
    const byQty=Math.floor(r.maxQty/step+1e-8)
    const mid=(book.a[0][0]+book.b[0][0])/2
    const byRef=order.type==='ioc'?r.limitMax/order.limit:r.maximum/mid
    const room=Math.floor(maxGross/(ask*step)+1e-8)
    let hi=Math.min(room,byQty,Math.floor(byRef/step+1e-8)),lo=0
    check(hi>=1&&Number.isSafeInteger(hi))
    const fill=k=>m.execute(book,{...order,unit:'base',size:k*step})
    while(lo<hi){
      const k=Math.ceil((lo+hi)/2),x=fill(k)
      if(x.net<=order.size)lo=k
      else hi=k-1
    }
    check(lo>0)
    const x=fill(lo)
    check(!x.outside&&x.net<=order.size)
    return {...x,budget:order.size,unspent:order.size-x.net,capped:room>Math.min(byQty,Math.floor(byRef/step+1e-8))}
  }
  function ticket(book,order){
    const entry=execute(book,order),empty={entry,exit:null,roundBp:null,after:null}
    if(!entry.filled||entry.outside)return empty
    const exit=m.execute(book,{...order,type:'market',unit:'base',size:entry.filled,
      side:order.side==='buy'?'sell':'buy'})
    if(exit.outside||exit.unfilled>0)return {...empty,exit}
    const roundBp=entry.bps+exit.bps
    return {entry,exit,roundBp,after:order.edge-roundBp,roundUSD:entry.cost+exit.cost}
  }
  function execution(b){
    if(!b)return null
    const order={side:'buy',type:'market',unit:'USD',size:10000,fee:29,floor:1.99,edge:35}
    const old=ticket(b,order), next=ticket(b,{...order,unit:'budget'})
    const ioc=ticket(b,{...order,type:'ioc',limit:b.a[0][0]})
    const row=z=>({qty:z.entry.filled,fill:z.entry.pct,spent:z.entry.net,entry:z.entry.bps,
      oneWayEdge:z.entry.surplus,exit:z.exit?.bps??null,round:z.roundBp,net:z.after,
      remaining:z.entry.unfilled,outside:z.entry.outside})
    return {time:b.t,sha256:b.sha256,order,v5:row(old),sameQuantityCost:old.roundBp,
      v6:row(next),ioc:row(ioc),left:next.entry.unspent}
  }

  function blind(d,h,sym,old=null){
    const data=sym==='SPY'?d:h,px=sym==='SPY'?d.prices.SPY:h.price[sym]
    const history=old||d.rows.map(x=>q.score(x))
    const cases=m.cases(data,sym),rows=[]
    for(const c of cases){
      const v=m.preview(data,c,q,history)
      const equity=px.slice(c.i,c.j+1)
      const high=Math.min(...drawdown(equity))<=-5+1e-10
      const ret=100*(last(equity)/equity[0]-1)
      const label=ret>=2-1e-10?0:ret<=-2+1e-10?1:2
      const past=rows.slice(-26)
      const cut=past.length===26?qtl(past.map(x=>x.vol),.75):null
      // A reference classifier uses decision-time volatility only, never the revealed outcome.
      rows.push({i:c.i,j:c.j,vol:v.vol,signal:cut===null?null:v.vol>=cut,high,label,
        model:v.probs.indexOf(Math.max(...v.probs)),loss:sum(v.probs.map((x,k)=>(x-Number(k===label))**2))})
    }
    const group=a=>({low:classification(a,x=>x.high,()=>false),
      range:rate(a.filter(x=>x.label===2).length,a.length),model:rate(a.filter(x=>x.model===x.label).length,a.length),
      brier:mean(a.map(x=>x.loss))})
    const test=rows.filter(x=>x.signal!==null)
    let lastEnd=-1
    const separated=test.filter(x=>{if(x.i<lastEnd)return false;lastEnd=x.j;return true})
    const pair=a=>({before:classification(a,x=>x.high,()=>false),after:classification(a,x=>x.high,x=>x.signal)})
    return {sym,all:group(rows),common:pair(test),separated:pair(separated)}
  }
  function report(d,h){
    const provisional=Object.values(d.source).some(x=>x.quote)
    const n=d.dates.length-Number(provisional)
    const old=d.rows.map(row=>q.score(row)),candidate=old.map(score)
    const stable={...d,rows:d.rows.slice(0,n)}
    const pair=fn=>Object.fromEntries(['BTC','ETH'].map(k=>[k,fn(k)]))
    const out={version,asOf:last(d.dates),generated:d.generated,asOfHour:h.asOf,hourGenerated:h.generated,
      provisional,confirmed:d.dates[n-1],audit:impact(stable,old.slice(0,n),candidate.slice(0,n)),
      lab:study(d,{stop:n},old),full:study(d,{start:20,stop:n},old),
      probability:forecastTest(d,old,candidate,n),digital:pair(k=>weekends(d,h,k,5,old)),
      execution:pair(k=>execution(h.books?.[k])),blind:{SPY:blind(d,h,'SPY',old),...pair(k=>blind(d,h,k,old))}}
    check(out.audit.v6.sensitive===0&&out.lab.n===n-252&&out.probability.n===n-262)
    check(out.lab.results.v6.vol>=0&&out.lab.results.v5.ret>-100&&out.probability.brier.v6>=0)
    for(const k of ['BTC','ETH']){
      check(out.execution[k]===null||out.execution[k].left>=0)
      check(out.digital[k].all.dd<=out.blind[k].all.low.events)
      if(out.digital[k].all.n===out.blind[k].all.low.n)check(out.digital[k].all.dd===out.blind[k].all.low.events)
    }
    return out
  }
  return {version,score,audit,impact,replay,study,forecastTest,weekends,classification,execute,ticket,execution,blind,report}
})(...(typeof module!=='undefined'&&typeof require==='function'?[require('./model.js'),require('./research.js'),require('./simulation.js')]:[Quant,Research,Simulation]))
if(typeof module!=='undefined')module.exports=Validation
