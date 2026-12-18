'use strict'
// Shared read-only depth validation and offline execution / blind-replay engine.
const Simulation=(()=>{
  const H=3600000, pairs=['BTC','ETH']
  const valid=x=>Number.isFinite(x)&&x>0
  function requireValid(x){if(!x)throw new RangeError('Invalid simulation input')}
  const url=s=>'https://api-pro.hashkey.com/quote/v1/depth?symbol='+s+'USD&limit=200&site=HK'
  function decode(raw,sym,now){
    requireValid(pairs.includes(sym)&&Number.isSafeInteger(raw.t)&&raw.t>0)
    if(now!==undefined)requireValid(raw.t>=now-60000&&raw.t<=now+10000)
    const read=(key,d)=>{
      const side=raw[key]
      requireValid(Array.isArray(side)&&side.length>0&&side.length<=200)
      return side.map((r,i)=>{
        requireValid(Array.isArray(r)&&r.length>=2&&r.slice(0,2).every(x=>
          (typeof x==='string'||typeof x==='number')&&valid(+x)))
        requireValid(!i||(+r[0]-side[i-1][0])*d>0)
        return [+r[0],+r[1]]
      })
    }
    const a=read('a',1),b=read('b',-1)
    requireValid(a[0][0]>b[0][0])
    return {sym,a,b,t:raw.t,url:url(sym)}
  }
  const streamURL='wss://stream-pro.hashkey.com/quote/ws/v2'
  function streamBook(message,sym,now){
    const d=message.data
    requireValid(message.topic==='depth'&&message.site?.toLowerCase()==='hk'&&
      message.params?.symbol===sym+'USD'&&d?.s===sym+'USD'&&typeof d.v==='string')
    return {...decode(d,sym,now),url:streamURL,sequence:d.v,channel:'WS'}
  }
  function rulesOK(r){
    return r&&['step','tick','minQty','maxQty','minimum','maximum','limitMin','limitMax'].every(k=>valid(r[k]))&&
      r.minQty<=r.maxQty&&r.minimum<=r.maximum&&r.limitMin<=r.limitMax
  }
  const whole=x=>Math.abs(x-Math.round(x))<=1e-7
  function execute(book,order){
    const {sym,rules:r}=book, {a,b}=decode(book,sym)
    const {side,type,size,unit,limit,fee,floor,edge}=order
    requireValid(rulesOK(r)&&['buy','sell'].includes(side)&&['market','ioc'].includes(type)&&
      ['USD','base'].includes(unit)&&valid(size)&&size<=1e9&&
      [fee,floor,edge].every(Number.isFinite)&&fee>=0&&fee<=1000&&floor>=0&&floor<=1e5&&Math.abs(edge)<=1e4)
    if(type==='ioc')requireValid(valid(limit)&&limit<=1e9&&whole(limit/r.tick))
    const buy=side==='buy',levels=buy?a:b,dir=buy?1:-1
    const best=levels[0][0],mid=(a[0][0]+b[0][0])/2
    // USD denotes target notional at the snapshot midpoint. It is not a debit cap.
    const lots=Math.floor((unit==='USD'?size/mid:size)/r.step+1e-8)
    requireValid(lots>0&&Number.isSafeInteger(lots)&&(unit==='USD'||whole(size/r.step)))
    const target=lots*r.step,reference=target*(type==='ioc'?limit:mid)
    const outside=target<r.minQty-1e-10||target>r.maxQty+1e-10||
      reference<(type==='ioc'?r.limitMin:r.minimum)||reference>(type==='ioc'?r.limitMax:r.maximum)
    let rest=lots,gross=0,reason='depth'
    const fills=[]
    for(const [px,available] of levels){
      if(type==='ioc'&&dir*(px-limit)>1e-9){reason='limit';break}
      const take=Math.min(rest,Math.floor(available/r.step+1e-8))
      if(!take)continue
      const qty=take*r.step
      rest-=take
      gross+=qty*px
      fills.push({px,available,qty,usd:qty*px,running:gross,impact:dir*(px-best)*qty})
      if(!rest){reason='full';break}
    }
    const filled=(lots-rest)*r.step,unfilled=rest*r.step
    const result={mid,best,spread:(a[0][0]-b[0][0])/mid*1e4,target,filled,unfilled,
      pct:100*(lots-rest)/lots,reference,outside,gross,fills,reason}
    if(!filled)return {...result,commission:0,net:0,avg:null,bps:null,surplus:null}
    const avg=gross/filled,commission=Math.max(floor,gross*fee/1e4),basis=mid*filled
    const half=dir*(best-mid)*filled,impact=fills.reduce((a,x)=>a+x.impact,0)
    const cost=half+impact+commission,bps=cost/basis*1e4
    return {...result,avg,commission,net:gross+dir*commission,half,impact,cost,bps,
      surplus:edge-bps,slip:impact/basis*1e4}
  }
  const index=(data,t)=>(t-data.start)/H-1
  const label=x=>x>=2-1e-10?0:x<=-2+1e-10?1:2
  const change=(x,y)=>(y/x-1)*100
  // Only indexes are drawn. A case contains no realised outcomes or future chart data.
  function cases(data,sym){
    if(sym==='SPY'){
      const end=data.dates.length-1-Number(!!data.source?.SPY?.quote)
      const list=[]
      for(let i=252;i+10<=end;i++)list.push({sym,key:sym+'-'+data.dates[i],i,j:i+10})
      return list
    }
    requireValid(pairs.includes(sym))
    return data.weekends.map(([day,t,u])=>({sym,key:sym+'-'+day,i:index(data,t),j:index(data,u)}))
      .filter(c=>c.i>=72&&c.j>c.i&&c.j<data.price[sym].length&&data.start+(c.j+1)*H<=data.asOf)
  }
  const prices=(data,sym)=>sym==='SPY'?data.prices.SPY:data.price[sym]
  // Everything visible before submit is a function of the prefix ending at i.
  function preview(data,{sym,i},q,history){
    const spy=sym==='SPY',n=spy?60:72,step=spy?5:24
    const p=prices(data,sym).slice(i-n,i+1)
    requireValid(p.length===n+1&&p.every(valid))
    const x=q.returns(p),vol=Math.sqrt(q.cov(x,x)*(spy?252:365*24))
    const v={path:q.rebased(p),short:change(p[n-step],p[n]),move:change(p[0],p[n]),vol,
      dd:Math.min(...q.drawdown(p)),below:change(Math.max(...p),p[n])}
    if(spy){
      const h=history.slice(0,i+1),f=q.forecast(h,prices(data,sym).slice(0,i+1),i)
      v.score=h[i].total
      v.probs=f.probs
    }else{
      const counts=[1,1,1],px=prices(data,sym)
      for(const [,t,u] of data.weekends){
        const a=index(data,t),b=index(data,u)
        if(a>=0&&b<=i&&b>a)counts[label(change(px[a],px[b]))]++
      }
      v.probs=counts.map(x=>x/q.sum(counts))
    }
    return v
  }
  function settle(data,c,view,answer,q){
    const {sym,i,j,key}=c,{direction,risk,weight}=answer
    requireValid([0,1,2].includes(direction)&&[0,1].includes(risk)&&[0,25,50,75,100].includes(weight))
    const spy=sym==='SPY',px=prices(data,sym).slice(i,j+1)
    requireValid(j>i&&px.length===j-i+1&&px.every(valid))
    const path=q.rebased(px),ret=change(px[0],px.at(-1)),dd=Math.min(...q.drawdown(px))
    const actual=label(ret),high=Number(dd<=-5+1e-10),model=view.probs.indexOf(Math.max(...view.probs))
    const dates=spy?data.dates.slice(i,j+1):px.map((_,k)=>new Date(data.start+(i+1+k)*H).toISOString())
    const portfolio=path.map(v=>100+(v-100)*weight/100)
    return {path,dates,summary:{key,sym,start:dates[0],finish:dates.at(-1),startPrice:px[0],endPrice:px.at(-1),
      direction,risk,weight,actual,high,ret,dd,low:Math.min(...path)-100,model,probs:view.probs,
      portfolio:ret*weight/100,portfolioDD:Math.min(...q.drawdown(portfolio)),
      correct:Number(actual===direction)+Number(risk===high)}}
  }
  return {decode,streamBook,streamURL,rulesOK,execute,cases,preview,settle}
})()
if(typeof module!=='undefined')module.exports=Simulation
