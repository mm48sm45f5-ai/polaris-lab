'use strict'
const Practice=(()=>{
  const M=Simulation
  const money=(x,n=2)=>Number.isFinite(x)?'$'+x.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n}):'—'
  const hkt=t=>new Date(+new Date(t)+28800000).toISOString().slice(0,19).replace('T',' ')
  const bp=x=>Number.isFinite(x)?fmt(x,x>0&&x<.01?4:2)+' bp':'—'
  const note=v=>`<p class="note">${v}</p>`
  const small=v=>`<small>${v}</small>`
  function save(name,data){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    a.download='POLARIS-'+name+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),2000)
  }
  const defaults={side:'buy',type:'market',size:10000,unit:'budget',fee:29,floor:1.99,edge:35,limit:0}
  const ticket={...defaults}
  let symbol='BTC',frozen=null
  const fresh={},busy={},failed={},lastAttempt={}
  const base=(sym=symbol)=>Pro.hour()?.books?.[sym]
  function book(){
    if(frozen)return frozen
    const saved=base(),live=fresh[symbol]
    return saved&&live?.t>=saved.t?{...saved,...live}:saved
  }
  let socket=null,retryAt=0,wsTime=0
  const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  function accept(s,quote){
    if(quote.t<(fresh[s]?.t||0))return
    fresh[s]=quote
    failed[s]=false
    if(quote.channel==='WS'&&S.page===9&&s===symbol&&!frozen)reprice()
  }
  function disconnect(){
    const old=socket
    socket=null
    if(old)old.close()
  }
  function sync(force=false){
    if(!hosted)return
    if(S.page!==9||document.hidden||frozen){
      disconnect()
      return
    }
    const now=Date.now(),s=symbol
    if(socket&&(socket.market!==s||now-wsTime>12000)){
      retryAt=socket.market===s?now+15000:0
      disconnect()
    }
    if(!socket&&now>=retryAt){
      try{
        const channel=new WebSocket(M.streamURL)
        socket=channel
        channel.market=s
        channel.heartbeat=now
        wsTime=now
        channel.onopen=()=>{
          if(socket===channel)channel.send(JSON.stringify({topic:'depth',event:'sub',site:'HK',params:{symbol:s+'USD'}}))
        }
        channel.onclose=()=>{
          if(socket===channel){socket=null;retryAt=Date.now()+15000;refresh()}
        }
        let sampled=0
        channel.onmessage=async e=>{
          const retrieved=Date.now()
          if(socket!==channel||typeof e.data!=='string'||e.data.length>100000||retrieved-sampled<950)return
          try{
            const msg=JSON.parse(e.data)
            if(!msg.data)return
            const current=M.streamBook(msg,s,retrieved)
            sampled=wsTime=retrieved
            const sha256=await sha(new TextEncoder().encode(e.data))
            if(socket===channel)accept(s,{...current,retrieved,sha256})
          }catch{ /* Ignore incomplete updates. The watchdog retries with REST. */ }
        }
      }catch{socket=null;retryAt=now+15000}
    }
    if(socket&&socket.readyState===1&&now-socket.heartbeat>=10000){
      socket.heartbeat=now
      socket.send(JSON.stringify({ping:now}))
    }
    const streaming=socket&&fresh[s]?.channel==='WS'&&now-fresh[s].retrieved<5000
    if(force||(!streaming&&(!socket||now-wsTime>4500)))refresh(force)
  }
  function streamingLive(b){
    return b.channel==='WS'&&socket&&socket.market===symbol&&Date.now()-b.retrieved<5000
  }
  async function direct(sym){
    const source='https://api-pro.hashkey.com/quote/v1/depth?symbol='+sym+'USD&limit=200&site=HK'
    const res=await fetch(source,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(7000)})
    if(!res.ok)throw Error('Depth')
    const bytes=await res.arrayBuffer(),retrieved=Date.now()
    const clean=M.decode(JSON.parse(new TextDecoder().decode(bytes)),sym,retrieved)
    const sha256=await sha(bytes)
    return {...clean,sha256,retrieved}
  }
  async function refresh(force=false){
    const s=symbol
    if(!hosted||S.page!==9||document.hidden||frozen||busy[s]||(!force&&Date.now()-(lastAttempt[s]||0)<14500))return
    busy[s]=true
    lastAttempt[s]=Date.now()
    try{
      let current
      try{
        const res=await fetch('/api/book?symbol='+s+'USD',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})
        if(!res.ok)throw Error('Depth')
        current=await res.json()
        if(current.mode!=='live')throw Error('Cached')
        current={...current,...M.decode(current,s,Date.now())}
      }catch{current=await direct(s)}
      if(!streamingLive(fresh[s]||{}))accept(s,{...current,channel:'REST'})
    }catch{if(!streamingLive(fresh[s]||{}))failed[s]=true}
    finally{
      busy[s]=false
      if(S.page===9&&s===symbol&&!frozen)reprice()
    }
  }
  function status(b){
    const age=Math.max(0,Math.floor((Date.now()-b.t)/1000))
    const cached=!hosted||b.t!==fresh[symbol]?.t||age>60||failed[symbol]
    const mode=frozen?tr('已冻结','Frozen'):!hosted?tr('离线快照','Offline snapshot'):
      cached?tr('历史快照','Saved snapshot'):tr('实时盘口','Live depth')
    return `<div class="wrap">${tag(mode,cached||frozen?'gold':'green')}${small(hkt(b.t)+' HKT · '+
      (age<60?age+'s':age<3600?Math.floor(age/60)+'m':Math.floor(age/3600)+'h')+tr(' 前',' ago'))}
      ${small(tr('买','B ')+b.b.length+' / '+tr('卖','A ')+b.a.length)}
      ${hosted&&!frozen?small(streamingLive(b)?tr('推送 · 每秒采样','WS · 1s sample'):failed[symbol]?tr('实时源延迟，自动重试中','Delayed. Retrying'):fresh[symbol]?.channel==='REST'?tr('REST · 每 15 秒刷新','REST · 15s refresh'):tr('正在连接','Connecting')):''}</div>`
  }
  function field(key,label,step='any',min='0'){
    return `<label class="pControl"><span>${label}</span><input data-exec="${key}" type="number" step="${step}" min="${min}" value="${Number.isFinite(ticket[key])?ticket[key]:''}"></label>`
  }
  const quick=[1000,10000,50000,200000]
  function execution(){
    const b=book()
    if(hosted)queueMicrotask(()=>sync())
    const header=title(tr('真实盘口交易执行模拟器','Order book execution simulator'),
      tr('按 HashKey 香港站公开挂单逐档试算。只读行情，无账户连接或委托发送。','Walk HashKey HK public depth. Read-only simulation with no account or routing.'),
      seg('ePair',['BTC / USD','ETH / USD'],symbol,['BTC','ETH']))
    if(!b)return header+loading()
    const r=b.rules,buy=ticket.side==='buy',ioc=ticket.type==='ioc'
    const buttons=`<div class="wrap">${hosted?btn('eReload',icon('wave')+tr('刷新','Refresh'),'btn tiny')+btn('eFreeze',frozen?tr('恢复更新','Resume'):tr('冻结盘口','Freeze'),'btn tiny gold'):''}${btn('eSave',icon('download')+tr('导出试算','Export'),'btn tiny')}</div>`
    return header+`<div class="stack">
      <div class="split wrap"><div id="bookStamp">${status(b)}</div>${buttons}</div>
      <div class="executionGrid">
        <section class="card stack orderCard">
          <div class="split">${cap('sliders',tr('模拟委托','Order ticket'),'gold')}${btn('eReset',tr('恢复默认','Defaults'),'link')}</div>
          <div class="split wrap">${seg('eSide',tr(['买入','卖出'],['Buy','Sell']),ticket.side,['buy','sell'])}
          ${seg('eType',tr(['市价','限价 IOC'],['Market','Limit IOC']),ticket.type,['market','ioc'])}</div>
          <div class="stack tight">
            <div class="split wrap">${small(tr('委托规模','Target size'))}${seg('eUnit',buy?tr(['含费上限','名义 USD',symbol],['Budget','USD',symbol]):['USD',symbol],ticket.unit,buy?['budget','USD','base']:['USD','base'])}</div>
            ${field('size',ticket.unit==='budget'?tr('含费预算 · USD','Cash cap · USD'):ticket.unit==='USD'?tr('中间价名义金额 · USD','Mid notional · USD'):tr('数量 · ','Quantity · ')+symbol,ticket.unit!=='base'?'any':r.step)}
            <div class="quick">${quick.map(n=>btn('eSize:'+n,'$'+n/1000+'k','btn tiny'+(ticket.unit!=='base'&&ticket.size===n?' gold':''))).join('')}</div>
            ${ioc?field('limit',tr('限价 · USD','Limit · USD'),r.tick)+`<div class="wrap">${btn('eBest',tr('对手最优价','Cross at touch'),'btn tiny')}${btn('eMid',tr('中间价','Midpoint'),'btn tiny')}</div>`:''}
          </div>
          <div class="grid feeFields">${field('fee',tr('手续费 · bp','Fee · bp'))}${field('floor',tr('最低费 · USD','Min fee · USD'))}</div>
          ${field('edge',tr('假设整笔毛收益 · bp','Assumed edge · bp'),'any','-10000')}
          ${small(tr('含费上限按数量步长反算，名义金额按中间价折算。1 bp = 0.01%。','Budget includes fees. USD sizes at mid. 1 bp = 0.01%.'))}
        </section>
        <div class="stack" id="executionResults">${results(b)}</div>
      </div>
      <div class="grid executionLower" id="executionTables">${tables(b)}</div>
      <section class="card stack tight">${cap('info',tr('假设与数据出处','Assumptions & provenance'))}
        ${note(tr('市价单仅消耗可见深度。限价 IOC 只成交当前可接受的价格，剩余撤销。忽略排队、延迟、撤单、补单和后续价格变化。按一次模拟委托的合计成交额计费，默认 29 bp、最低 1.99 美元，均为可修改的情景假设。实际费用以账户为准。','Market orders consume visible liquidity only. Limit IOC cancels the uncrossed remainder. No queue, latency, cancellations, replenishment or further price moves. The editable 29 bp and $1.99 floor are scenario assumptions charged once on aggregate fills. Account rates may differ.'))}
        <div id="bookSource">${source(b)}</div>
        <div class="wrap"><a target="_blank" rel="noreferrer" href="https://docs.hashkey.com/hk/en/restapi/public-market-data/get-order-book">HashKey · REST</a><a target="_blank" rel="noreferrer" href="https://docs.hashkey.com/hk/en/websocket/public-market-data-stream/websocket-v2/depth">HashKey · WebSocket</a>
        <a target="_blank" rel="noreferrer" href="https://docs.hashkey.com/hk/en/restapi/public-market-data/get-exchange-information">Exchange Info</a>
        <a target="_blank" rel="noreferrer" href="https://exchange.hashkey.com/zh-CN/support-fee">${tr('官方费率','Fee schedule')}</a></div>
      </section>
    </div>`
  }
  function source(b){
    const r=b.rules
    return small(tr('数量步长 ','Lot step ')+r.step+' · '+tr('价格步长 ','Tick ')+r.tick+' USD · '+tr('市价范围 ','Market ')+money(r.minimum,0)+' – '+money(r.maximum,0)+' · '+tr('限价范围 ','Limit ')+money(r.limitMin,0)+' – '+money(r.limitMax,0))+
      `<div>${small(tr('参数采集 ','Rules captured ')+hkt(b.info.retrieved)+' HKT · '+tr('盘口指纹 ','Book SHA-256 ')+esc(b.sha256.slice(0,16)))}</div>`
  }
  function quote(b){
    const ask=b.a[0][0],bid=b.b[0][0],mid=(ask+bid)/2
    return `<div class="tape card"><div>${small(tr('买一','Bid'))}<strong class="green">${money(bid)}</strong></div>
    <div>${small(tr('中间价','Mid'))}<strong>${money(mid,3)}</strong></div>
    <div>${small(tr('卖一','Ask'))}<strong class="red">${money(ask)}</strong></div>
    <div>${small(tr('买卖价差','Spread'))}<strong class="gold">${bp((ask-bid)/mid*1e4)}</strong></div></div>`
  }
  function results(b){
    let x,cycle
    const header=quote(b)
    try{cycle=Validation.ticket(b,ticket);x=cycle.entry}catch{
      return header+`<div class="card gold">${tr('预算不足或参数无效。请检查最低成交额、限价和费用。数量步长为 ','Check size, tick and fees. Lot step ')+b.rules.step+' '+symbol+tr('，价格步长为 ',' · tick ')+b.rules.tick+tr(' 美元。费率范围 0 至 1000 bp。',' USD. Fee range 0 to 1,000 bp.')}</div>`
    }
    const buy=ticket.side==='buy',dec=symbol==='BTC'?5:4
    const why=x.reason==='full'?tr('全部成交','Filled'):x.reason==='limit'?tr('限价阻止剩余成交','Limit reached'):tr('可见深度耗尽','Depth exhausted')
    const msg=x.outside?tag(tr('超出公开参数，仅作压力试算','Outside order filters · stress only'),'red'):''
    const splitCosts=[x.half,x.impact,x.commission]
    const labels=tr(['半价差','逐档冲击','手续费'],['Half-spread','Book impact','Commission'])
    const markers=['blue','gold','dim']
    const detail=x.filled?`<div class="costStrip">${splitCosts.map((c,i)=>`<i style="width:${100*c/x.cost}%;background:var(--${markers[i]})"></i>`).join('')}</div>
      ${splitCosts.map((v,i)=>line(`<i class="swatch" style="background:var(--${markers[i]})"></i>`+labels[i],money(v,3)+' · '+bp(v/(x.mid*x.filled)*1e4))).join('')}
      ${line(tr('合计交易成本','Implementation cost'),money(x.cost)+' · '+bp(x.bps),'gold')}`:note(tr('没有可成交的挂单，不计手续费。','No crossing fills. No fee charged.'))
    const flat=cycle.roundBp!==null
    const capMode=ticket.unit==='budget'
    const original=capMode?M.execute(b,{...ticket,unit:'USD'}):null
    const reverse=tr('同量反向市价','Opposite market order')
    return header+`<div class="grid cols4 kpi">
      ${metric(tr('成交比例','Filled'),fmt(x.pct,2)+'%',x.fills.length+tr(' 档',' levels'),x.unfilled?'gold':'green')}
      ${metric(tr('成交均价','VWAP'),money(x.avg),tr('冲击 ','Impact ')+bp(x.slip))}
      ${metric(tr('单边成本','One-way cost'),bp(x.bps),money(x.cost),'gold')}
      ${metric(tr('往返后余额','Round-trip edge'),flat?sign(cycle.after,2,' bp'):'—',tr('静态往返 ','Static cost ')+bp(cycle.roundBp),flat?color(cycle.after):'soft')}
      </div><div class="card stack tight">
      <div class="wrap">${cap('chart',tr('模拟成交','Fill report'),'gold')}${tag(why,x.unfilled?'gold':'green')}${msg}</div>
      <div class="grid costGrid"><div>
        ${line(tr('目标数量','Target'),fmt(x.target,dec)+' '+symbol)}
        ${line(tr('已成交','Filled'),fmt(x.filled,dec))}
        ${line(tr('未成交','Unfilled'),fmt(x.unfilled,dec),x.unfilled?'gold':'soft')}
        ${line(tr('成交金额','Gross value'),money(x.gross))}
        ${line(buy?tr('含费支出','Net debit'):tr('扣费实收','Net credit'),money(x.net),'white')}
      </div><div>${detail}</div></div>
      <div class="vcycle">
      <div class="split wrap">${cap('shield',tr('V6 · 现金与往返检查','V6 · cash and exit'),'gold')}${Compare.route()}</div>
      ${capMode?line(tr('旧版名义单含费支出','V5 nominal debit'),money(original.net),original.net>ticket.size?'red':'soft')+
        line(tr('未用预算','Cash remaining'),money(x.unspent),'green')+
        (x.capped?small(tr('已按交易对公开上限缩小目标。','Target reduced to published limits.')):''):''}
      ${line(tr('仅扣进场后的余额','Entry-only edge'),sign(x.surplus,2,' bp'))}
      ${line(reverse,cycle.exit?fmt(cycle.exit.filled,dec)+' '+symbol+' · '+bp(cycle.exit.bps):'—')}
      ${line(tr('静态往返成本','Round-trip cost'),flat?money(cycle.roundUSD)+' · '+bp(cycle.roundBp):'—','gold')}
      ${small(flat?tr('仅按已成交数量，在同一张盘口反向试算。真实退出时的价格和深度未知。未成交部分不计机会损失。','Same-book reversal on filled quantity only. Future price, depth and missed-trade costs are unknown.'):tr('未成交、超出交易限制或反向深度不足，无法给出完整往返结果。','No full round trip due to no fill, filters or insufficient exit depth.'))}
      </div>
      </div>`
  }
  function depth(b){
    const digits=symbol==='BTC'?5:4,n=Math.min(10,Math.max(b.a.length,b.b.length))
    const max=Math.max(...[...b.a.slice(0,n),...b.b.slice(0,n)].map(r=>r[1]))
    function side(k,i){
      const level=b[k][i]
      if(!level)return '<span>—</span>'
      const [price,qty]=level
      return `<span class="${k==='b'?'bid':'ask'}"><i style="width:${qty/max*100}%"></i><b>${fmt(price,2)}</b><em>${fmt(qty,digits)}</em></span>`
    }
    return `<div class="depth"><div class="depthHead"><span>${tr('数量','Size')}<b>${tr('买价','Bid')}</b></span><span><b>${tr('卖价','Ask')}</b>${tr('数量','Size')}</span></div>
      ${range(n).map(i=>`<div>${side('b',i)}${side('a',i)}</div>`).join('')}</div>`
  }
  function tables(b){
    const dec=symbol==='BTC'?5:4
    let x=null
    try{x=Validation.execute(b,ticket)}catch{}
    const trades=x?.fills.length?table(tr(['档位','价格','数量','本档 USD','累计 USD'],['Level','Price','Size','USD','Total USD']),
      x.fills.map((r,i)=>[i+1,fmt(r.px,2),fmt(r.qty,dec),money(r.usd),money(r.running)])):note(tr('暂无模拟成交','No simulated fills'))
    const grid=quick.map(n=>{
      try{
        const z=Validation.ticket(b,{...ticket,size:n,unit:ticket.unit==='budget'?'budget':'USD'}),y=z.entry
        return [money(n,0)+(y.outside?' *':''),fmt(y.pct,1)+'%',money(y.avg),bp(y.bps),`<b class="${color(z.after)}">${sign(z.after,2,' bp')}</b>`]
      }catch{return [money(n,0),'—','—','—','—']}
    })
    return `<section class="card stack depthCard"><div class="split wrap">${cap('layers',tr('双向深度 · 前十档','First ten levels'),'gold')}${small(symbol+' / USD')}</div>
      ${depth(b)}
      ${small(tr('横条按单档挂单量缩放，试算使用本次返回的全部可见档位。','Bars show size at each price. All returned levels enter the simulation.'))}
    </section>
    <div class="stack"><section class="card stack tight">
      ${cap('chart',tr('同一盘口下的规模比较','Size comparison at the same instant'),'gold')}
      ${table(tr([ticket.unit==='budget'?'含费上限':'名义规模','成交','均价','单边成本','往返余额'],[ticket.unit==='budget'?'Budget':'Notional','Fill','VWAP','Entry','Round trip']),grid)}
      ${small(tr('沿用当前方向、委托类型和费用。* 超出交易参数。','Same side, type and fees. * Outside order filters.'))}
    </section><section class="card stack tight">${cap('book',tr('逐档成交明细','Fill ledger'))}<div class="ledger">${trades}</div></section></div>`
  }
  function reprice(){
    const b=book()
    if(!b||S.page!==9)return
    if(!$('executionResults')){render();return}
    $('bookStamp').innerHTML=status(b)
    $('executionResults').innerHTML=results(b)
    const scroller=$('executionTables').querySelector('.ledger')
    const scroll=scroller?.scrollTop||0
    $('executionTables').innerHTML=tables(b)
    $('executionTables').querySelector('.ledger').scrollTop=scroll
    $('bookSource').innerHTML=source(b)
  }
  function autoLimit(mid=false){
    const b=book()
    if(!b){ticket.limit=0;return}
    const bid=b.b[0][0],ask=b.a[0][0]
    const x=mid?(bid+ask)/2:ticket.side==='buy'?ask:bid
    ticket.limit=+(Math.round(x/b.rules.tick)*b.rules.tick).toFixed(8)
  }
  function execAction(key,v){
    switch(key){
      case 'ePair':
        if(symbol===v)return false
        symbol=v;frozen=null
        if(ticket.unit==='base'){ticket.unit=ticket.side==='buy'?'budget':'USD';ticket.size=10000}
        autoLimit();break
      case 'eType':ticket.type=v;if(v==='ioc')autoLimit();break
      case 'eSide':ticket.side=v;if(v==='sell'&&ticket.unit==='budget')ticket.unit='USD';if(ticket.type==='ioc')autoLimit();break
      case 'eSize':if(ticket.unit==='base')ticket.unit='USD';ticket.size=+v;break
      case 'eReset':
        Object.assign(ticket,defaults)
        break
      case 'eUnit':{
        const b=book()
        if(!b||ticket.unit===v)return false
        const mid=(b.a[0][0]+b.b[0][0])/2
        if(ticket.unit==='base'||v==='base')ticket.size=v==='base'?+(Math.floor(ticket.size/mid/b.rules.step+1e-8)*b.rules.step).toFixed(8):+(ticket.size*mid).toFixed(4)
        ticket.unit=v
        break
      }
      case 'eMid':case 'eBest':autoLimit(key==='eMid');break
      case 'eFreeze':frozen=frozen?null:book();sync();break
      case 'eReload':frozen=null;sync(true);break
      case 'eSave':
        try{
          const b=book()
          save('depth-'+symbol+'-'+b.t,{book:b,order:ticket,result:Validation.ticket(b,ticket),method:'v6-static-round-trip',simulationOnly:true})
        }catch{toast(tr('请先检查委托参数','Check order inputs'))}
        return false
      default:return false
    }
    return true
  }
  let feedError=false
  function loading(){
    return `<div id="noHour" class="card stack tight">${note(feedError||Pro.hour()?tr('缺少可核验的盘口或行情，请重试。','Verified depth or prices are unavailable.'):tr('正在校验小时快照…','Verifying hourly snapshot…'))}
      ${hosted?btn('pFetch',tr('重新读取','Reload'),'btn'):''}</div>`
  }
  const store='polaris-replay-v1'
  let market='SPY',log=[],persistent=true,protocol='isolated'
  function poolFor(data,sym){
    const pool=M.cases(data,sym)
    if(protocol!=='isolated')return pool
    let edge=-1
    return pool.filter(c=>{if(c.i<edge)return false;edge=c.j;return true})
  }
  const rounds={}
  const answer=()=>({direction:null,risk:null,weight:null})
  const dirNames=()=>tr(['上涨','下跌','震荡'],['Up','Down','Range'])
  const riskNames=()=>tr(['小于 5%','至少 5%'],['Under 5%','5% or more'])
  const dataFor=s=>s==='SPY'?D:Pro.hour()
  const chance=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296
  function round(){
    const data=dataFor(market)
    if(!data)return null
    if(rounds[market])return rounds[market]
    const used=new Set(log.map(v=>v.key))
    const pool=poolFor(data,market).filter(v=>!used.has(v.key))
    if(!pool.length)return null
    const c=pool[Math.floor(chance()*pool.length)]
    return rounds[market]={c,data,protocol,view:M.preview(data,c,Q,historyByMode.adaptive),pick:answer()}
  }
  function persist(){
    try{localStorage.setItem(store,JSON.stringify(log));persistent=true}catch{persistent=false}
  }
  function chart(v,r,spy){
    const n=v.path.length-1,units=spy?'D':'h'
    const names=range(n+1).map(i=>i===n?'T':'T−'+(n-i)+units)
    const lines=[{v:v.path,name:tr('已知走势','Observed'),c:'blue'}]
    if(r){
      const start=last(v.path)
      lines.push({v:r.path.map(x=>start*x/100),offset:n,name:tr('揭晓区间','Realized'),c:'gold'})
      for(let i=1;i<r.path.length;i++)names.push('T+'+i+units)
    }
    return plot(lines,names,{height:280,width:820})
  }
  function vote(key,values,selected){
    return `<div class="choices">${values.map(([id,text])=>btn(key+':'+id,text,'choice'+(id===selected?' selected':''),`aria-pressed="${id===selected}"`)).join('')}</div>`
  }
  function ballot(pick){
    const ok=Object.values(pick).every(x=>x!=null)
    return `<section class="card stack ballot">
      <div class="split">${cap('compass',tr('锁定你的判断','Make your call'),'gold')}${tag(tr('未揭晓','Blind'),'blue')}</div>
      <div class="stack tight">
        <h3>${tr('区间收益','Terminal return')}</h3>
        ${vote('bDir',dirNames().map((t,i)=>[i,t+small(['≥ +2%','≤ −2%','(−2%, +2%)'][i])]),pick.direction)}
      </div>
      <div class="stack tight"><h3>${tr('最大回撤幅度','Peak-to-trough loss')}</h3>
        ${vote('bRisk',riskNames().map((t,i)=>[i,t]),pick.risk)}
      </div>
      <div class="stack tight"><h3>${tr('模拟持仓比例','Risk allocation')}</h3>
        ${vote('bWeight',[0,25,50,75,100].map(x=>[x,x+'%']),pick.weight)}
        ${small(tr('余额为无息现金。揭晓时另列进出各 5 bp 的敏感性试算。','Cash earns zero. A 5 bp per-side sensitivity follows.'))}
      </div>
      ${btn('bSubmit',icon('check')+tr('提交并揭晓','Submit & reveal'),'btn primary submit',ok?'':'disabled')}
      ${small(tr('方向和回撤各计 1 分，仓位单独复盘。提交后不能修改。','One point each for return and risk. Exposure is reviewed separately. Answers lock on submission.'))}
    </section>`
  }
  function report({summary:x},spy){
    const instant=t=>spy?t:hkt(t).slice(0,16)
    const good=(a,b)=>a===b?'green':'red'
    const dirs=dirNames(),risks=riskNames()
    return `<section class="card stack tight ballot">
      <div class="split">${cap('check',tr('本题复盘','Review'),'gold')}${tag(x.correct+' / 2',x.correct===2?'green':'gold')}</div>
      ${small(instant(x.start)+' → '+instant(x.finish)+(spy?' · NY':' · HKT'))}
      <div class="grid feeFields">${metric(tr('实际收益','Return'),pct(x.ret,2),dirs[x.actual],color(x.ret))}${metric(tr('最大回撤','Max drawdown'),pct(x.dd,2),risks[x.high],color(x.dd))}</div>
      <div>
        ${line(tr('起止价格','Start / end'),money(x.startPrice)+' → '+money(x.endPrice))}
        ${line(tr('你的方向 → 实际','Call → actual'),dirs[x.direction]+' → '+dirs[x.actual],good(x.actual,x.direction))}
        ${line(tr('你的回撤 → 实际','Risk → actual'),risks[x.risk]+' → '+risks[x.high],good(x.risk,x.high))}
        ${line(tr('基准方向 → 实际','Baseline → actual'),dirs[x.model]+' → '+dirs[x.actual],good(x.model,x.actual))}
        ${line(x.weight+'% '+tr('持仓收益','allocation P&L'),pct(x.portfolio,2),color(x.portfolio))}
        ${line(tr('双边各 5 bp 后收益','After 5 bp each side'),pct(x.netAt5bp,2))}
        ${line(tr('持仓回撤','Allocation DD'),pct(x.portfolioDD,2))}
        ${line(tr('相对满仓','Versus full exposure'),pct(x.portfolio-x.ret,2),color(x.portfolio-x.ret))}
      </div>
      ${btn('bNext',tr('下一题','Next case'),'btn primary submit')}
    </section>`
  }
  function profile(game,spy){
    const v=game.view,r=game.result
    const basis=spy?tr('回看 60 个交易日','60 sessions'):tr('回看 72 小时','72 hours')
    const risk=spy?tr('过去 5 日','Trailing 5D'):tr('过去 24 小时','Trailing 24h')
    const top=v.probs.indexOf(Math.max(...v.probs))
    const type=spy?tr('相似信号','Similar signals'):tr('过往周末','Past weekends')
    return `<section class="card stack tight replayChart">
      <div class="split wrap">${cap('wave',market+' · '+basis,'blue')}${tag(r?tr('金色为实际走势','Gold shows outcome'):tr('日期与价格已隐藏','Dates and prices hidden'),r?'gold':'dim')}</div>
      ${chart(v,r,spy)}
      <div class="grid cols4 kpi">
        ${metric(risk,pct(v.short,2),'',color(v.short))}
        ${metric(tr('区间涨跌','Trailing return'),pct(v.move,2),'',color(v.move))}
        ${metric(tr('区间最大回撤','Trailing DD'),pct(v.dd,2),'','red')}
        ${metric(tr('年化波动率','Annualized vol'),fmt(v.vol,1)+'%')}
      </div>
      ${r||game.protocol==='assisted'?`<div class="wrap">${spy?tag(tr('当日综合分 ','Adaptive score ')+fmt(v.score,1),'gold'):tag(tr('距近期高点 ','Off high ')+pct(v.below,2),'gold')}
      ${small(type+' · '+tr('基准分布','Baseline'))}
      ${rounded(v.probs).map((n,i)=>tag(dirNames()[i]+' '+n+'%',i===top?'blue':'dim')).join('')}</div>`:small(tr('不展示基准或综合分，提交后揭晓。','Scores and hints are hidden until submission.'))}
      ${r?note(analysis(r.summary)):small(tr('图表从 100 起算，T 为决策点。基准仅统计 T 时刻已结束的样本。','Rebased at 100. T marks the decision. The baseline uses only outcomes known at T.'))}
    </section>`
  }
  function analysis(x){
    const total=x.ret,delta=x.portfolio-total,protect=x.portfolioDD-x.dd
    const path=tr('从决策点到区间最低收盘价为 ','Lowest close relative to entry was ')+pct(x.low,2)+tr('，从区间峰值到随后低点的最大回撤为 ',' and peak-to-trough drawdown was ')+pct(x.dd,2)+tr('。','. ')
    const comp=tr('与满仓相比，所选仓位的收益差为 ','Versus full exposure, return changed by ')+sign(delta,2)+tr(' 个百分点，回撤减少 ',' pp and drawdown fell by ')+fmt(protect,2)+tr(' 个百分点。',' pp.')
    return path+comp
  }
  function scoreboard(pool){
    const records=log.filter(x=>x.sym===market&&(x.protocol||'assisted')===protocol),n=records.length
    const ratio=f=>n?fmt(records.filter(f).length/n*100,1)+'%':'—'
    const score=sum(records.map(v=>v.correct))
    const dirs=dirNames()
    const rows=records.slice(-10).reverse().map(x=>[esc(x.key.slice(4)),dirs[x.direction]+' → '+dirs[x.actual],pct(x.ret,2),pct(x.dd,2),x.weight+'%',pct(x.portfolio,2),x.correct+' / 2'])
    const controls=n?`<div class="wrap">${btn('bSave',icon('download')+tr('导出成绩','Export'),'btn tiny')}${btn('bClear',tr('重置本组','Reset set'),'btn tiny')}</div>`:''
    return `<section class="card stack">
      <div class="split wrap">${cap('book',market+' · '+tr('盲测记录','Scorecard'),'gold')}${controls}</div>
      <div class="grid cols4 kpi">
        ${metric(tr('已完成 / 题库','Done / pool'),n+' / '+pool,tr('得分 ','Points ')+score+' / '+n*2)}
        ${metric(tr('方向命中','Direction'),ratio(x=>x.direction===x.actual),tr('同期基准 ','Baseline ')+ratio(x=>x.model===x.actual))}
        ${metric(tr('回撤命中','Risk'),ratio(x=>x.risk===x.high),tr('阈值 5%','5% threshold'))}
        ${metric(tr('平均持仓收益','Mean allocation P&L'),n?pct(mean(records.map(x=>x.portfolio)),2):'—',tr('单题算术均值','Mean per case'))}
      </div>
      ${Compare.myScore(records)}
      ${n?table(tr(['最近 10 题','判断 → 实际','区间收益','最大回撤','仓位','持仓收益','得分'],['Latest 10','Call → actual','Return','Drawdown','Weight','Position P&L','Score']),rows):''}
      ${small((persistent?tr('成绩仅保存在当前浏览器。','Saved in this browser only. '):tr('浏览器存储不可用，成绩只在当前页面保留。','No browser storage. Session only. '))+tr('题目随机无放回抽取。成绩用于练习，不能视作独立样本的策略回测。','Random sampling without replacement. Practice results are not an independent backtest.'))}
    </section>`
  }
  function blind(){
    const spy=market==='SPY',data=dataFor(market)
    const header=title(tr('历史行情盲测','Blind market replay'),spy?
      tr('观察匿名走势，判断接下来 10 个美股交易日的方向和回撤。','Judge return and drawdown over the next 10 US sessions.'):
      tr('从美股周五收盘到下周一纽约时间 09:00，判断周末方向和回撤。','Predict the weekend from Friday close to Monday 09:00 New York time.'),
      seg('bMarket',tr(['SPY · 10 日','BTC · 周末','ETH · 周末'],['SPY · 10D','BTC · Weekend','ETH · Weekend']),market,['SPY','BTC','ETH']))
    if(!data)return header+loading()
    const g=round(),size=poolFor(data,market).filter(c=>!log.some(x=>x.key===c.key&&(x.protocol||'assisted')!==protocol)).length
    const intro=spy?tr('SPY 使用复权日收盘价，排除尚未确认的末日行情。基准按当期自适应信号寻找已知 10 日结果的历史近邻，结合当时的总体分布平滑。','SPY uses adjusted daily closes excluding the provisional tail. The baseline uses nearest adaptive signals with mature 10-day outcomes, shrunk toward the observed distribution.'):
      tr('BTC/USD、ETH/USD 使用 HashKey 香港站完整小时收盘价。基准为决策前已结束周末的三类频率，每类加 1 平滑。','HashKey HK BTC/USD and ETH/USD use completed hourly closes. The baseline uses only prior completed weekends with add-one smoothing.')
    return header+`<div class="stack">
      <section class="card tight stack">
        <div class="split wrap"><div class="wrap">${seg('bMode',tr(['无提示 · 不重叠','有提示 · 全题库'],['Unassisted · disjoint','Assisted · full pool']),protocol,['isolated','assisted'])}${Compare.route()}</div>
          ${(hosted||globalThis.POLARIS_PREVIEW)?`<a class="btn tiny gold" href="/exam?market=${market}&lang=${S.lang}">${tr('进入服务端盲测','Server-side test')}</a>`:''}</div>
        ${small(protocol==='isolated'?tr('按时间先后保留互不重叠的结算区间，再随机抽题。已在其他模式见过的题目不重复发放。','Randomly sampled from disjoint outcome windows. Previously answered cases stay excluded.'):tr('辅助模式显示基准，区间可能重叠。各组成绩分开。','Shows hints. Windows may overlap. Scores are separate.'))}
      </section>
      ${g?`<div class="grid replayGrid">${profile(g,spy)}${g.result?report(g.result,spy):ballot(g.pick)}</div>`:
        `<div class="card">${tr('已完成本组全部题目，可重置本组或切换市场。','Set complete. Reset the set or switch markets.')}</div>`}
      ${scoreboard(size)}
      ${Compare.blindPanel(market)}
      <div class="card stack tight">${cap('info',tr('题库口径','Case construction'))}
        ${note(intro+tr('每次更新时加入完整窗口。回撤按收盘路径从此前峰值计算，忽略盘中极值。基准取最高概率方向，同概率按上涨、下跌、震荡依次选取。','New complete windows enter on refresh. Drawdown uses closes only. Baseline ties break in up, down, range order.'))}
        ${small(tr('历史数据可能经过修订。网页隐藏答案，适合自测，不提供防作弊隔离。','Historical data may be revised. Outcomes are hidden in the interface for self-study, without anti-cheat isolation.'))}
      </div></div>`
  }
  function action(key,v){
    if(key==='deskBook'||key==='deskReplay'){
      if(!['BTC','ETH'].includes(v))return false
      if(key==='deskBook'){
        execAction('ePair',v)
        frozen=null
        navigate(9)
      }else{
        market=v
        navigate(10)
      }
      return true
    }
    if(key.startsWith('e'))return execAction(key,v)
    if(key==='bMode'){
      if(protocol===v)return false
      protocol=v
      for(const sym of Object.keys(rounds))delete rounds[sym]
      return true
    }
    if(key==='bMarket'){market=v;return true}
    if(!key.startsWith('b'))return false
    const g=round()
    switch(key){
      case 'bDir':case 'bRisk':case 'bWeight':
        if(!g||g.result)return false
        g.pick[{bDir:'direction',bRisk:'risk',bWeight:'weight'}[key]]=+v
        break
      case 'bSubmit':
        if(!g||g.result||Object.values(g.pick).some(x=>x===null))return false
        g.result=M.settle(g.data,g.c,g.view,g.pick,Q)
        g.result.summary.protocol=g.protocol
        g.result.summary.netAt5bp=g.result.summary.portfolio-g.result.summary.weight/100*.05*(2+g.result.summary.ret/100)
        if(!log.some(x=>x.key===g.c.key))log.push(g.result.summary)
        persist();window.scrollTo(0,0)
        break
      case 'bNext':
        if(!g?.result)return false
        delete rounds[market];window.scrollTo(0,0)
        break
      case 'bClear':
        if(!confirm(tr('清空当前市场两种本地模式的全部成绩？','Clear both local modes for this market?')))return false
        log=log.filter(x=>x.sym!==market);delete rounds[market];persist()
        break
      case 'bSave':save('replay-'+market,{method:'blind-replay-v6',market,summary:Validation.blind(D,Pro.hour(),market,historyByMode.adaptive),results:log.filter(x=>x.sym===market)});return false
      default:return false
    }
    return true
  }
  function init(){
    try{
      const data=JSON.parse(localStorage.getItem(store)||'[]')
      if(Array.isArray(data))log=data.filter(x=>x&&['BTC','ETH','SPY'].includes(x.sym)&&
        typeof x.key==='string'&&/^(SPY|BTC|ETH)-\d{4}-\d{2}-\d{2}$/.test(x.key)&&
        ['direction','risk','actual','high','weight','model','ret','dd','portfolio','correct'].every(k=>Number.isFinite(x[k])))
    }catch{persistent=false}
    document.addEventListener('input',e=>{
      const k=e.target.dataset.exec
      if(S.page!==9||!['fee','floor','edge','limit','size'].includes(k))return
      ticket[k]=e.target.valueAsNumber
      if(k==='size')document.querySelectorAll('.quick .btn').forEach(el=>el.classList.toggle('gold',ticket.unit==='USD'&&+el.dataset.act.split(':')[1]===ticket.size))
      reprice()
    })
    if(hosted){
      setInterval(()=>sync(),1000)
      setInterval(()=>{if(S.page===9&&book()&&$('bookStamp'))$('bookStamp').innerHTML=status(book())},5000)
      document.addEventListener('visibilitychange',()=>sync())
      window.addEventListener('pagehide',disconnect)
    }
  }
  function onSnapshot(err){
    feedError=err
    if(S.page===9&&$('noHour')&&book()&&ticket.type==='ioc'&&!ticket.limit)autoLimit()
    if(S.page===9&&$('executionResults'))reprice()
    else if((S.page===10&&market!=='SPY')||$('noHour'))render()
  }
  return {page:i=>i===9?execution():blind(),action,init,onSnapshot}
})()
