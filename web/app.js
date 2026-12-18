'use strict'
const D = SNAPSHOT, Q = Quant
const {last, sum, mean, range, clamp, rounded, rebased, drawdown} = Q
const $ = id => document.getElementById(id)
const row = last(D.rows), end = D.rows.length-1, asof = last(D.dates)
const hosted = false  // Portable offline edition
const quoteCount = Object.values(D.source).filter(v=>v.quote).length
const asofLabel = asof + (quoteCount?'*':'')
const stamp = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Hong_Kong',year:'numeric',
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(D.generated||D.retrieved))
const historyByMode = Object.fromEntries(['adaptive','fixed'].map(mode=>[mode,D.rows.map(r=>Q.score(r,mode))]))
const parity = Q.riskParity(D.prices)
const validation = Q.verify(historyByMode.adaptive,D.prices.SPY)
const fixedValidation = Q.verify(historyByMode.fixed,D.prices.SPY)
const pairCI = Q.blockInterval(fixedValidation.losses.map((loss,i)=>loss-validation.losses[i]))
const presets = [
  {SPY:35, QQQ:15, CIBR:10, IEF:15, GLD:15, CASH:10},
  {SPY:60,IEF:40},{QQQ:40,SOXX:20,CIBR:15,SPY:15,CASH:10},
  {SPY:25,IEF:25,GLD:25,CASH:25},{SCHD:35,XLU:15,IEF:20,GLD:10,CASH:20}
]
const storeKey='polaris-lab-1'
function saved() {
  try {
    const w=JSON.parse(localStorage.getItem(storeKey))
    if(w && Q.validate(w,D)) return w
  } catch {}
  return {...presets[0]}
}
const S = {page:0, lang:0,pref:0, scenario:-1,shock:null,track:0,days:35,fan:true,category:0,
  holdings:saved(),assetGroup:0,keyword:'',duration:252,benchmark:'SPY',layers:false,view:0,
  hist:0,period:1,cost:5,probe:end,portChart:0,tab:0,dialog:'',model:'adaptive'}
const tr=(a,b)=>S.lang?b:a
const fmt=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—'
const sign=(x,n=1,u='')=>Number.isFinite(x)?(x>0?'+':'')+fmt(x,n)+u:'—'
const pct=(x,n=1)=>sign(x,n,'%')
const color=x=>x>0?'green':x<0?'red':'soft'
const zone=x=>x<45?'red':x<60?'gold':'green'
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const paths={
  star:'M12 1L14.2 9.8L23 12L14.2 14.2L12 23L9.8 14.2L1 12L9.8 9.8Z',
  compass:'M12 2a10 10 0 1 0 .01 0M16 8l-2.5 5.5L8 16l2.5-5.5L16 8Z',
  path:'M5 4v13a3 3 0 1 0 3-3H5M5 14c8 0 14-1 14-8M19 2a2 2 0 1 0 .01 0M5 2a2 2 0 1 0 .01 0',
  layers:'M2 7l10-5 10 5-10 5-10-5M2 12l10 5 10-5M2 17l10 5 10-5',
  lab:'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  db:'M3 6a9 3.5 0 1 0 18 0a9 3.5 0 1 0-18 0M3 6v12a9 3.5 0 0 0 18 0V6M3 12a9 3.5 0 0 0 18 0',
  book:'M12 6Q6 3 2 5v15q4-2 10 1 6-3 10-1V5q-5-2-10 1v15',
  chart:'M3 3v17h18M6 15l4-5 4 2 6-7',
  shield:'M12 2l9 4v6q0 6-9 10Q3 18 3 12V6l9-4ZM9 12l2 2 4-5',
  wave:'M2 6q2.5-3 5 0t5 0 5 0 5 0M2 12q2.5-3 5 0t5 0 5 0 5 0M2 18q2.5-3 5 0t5 0 5 0 5 0',
  alert:'M10 4q2-3 4 0l8 14q1 3-2 3H4q-3 0-2-3L10 4ZM12 9v4m0 4h.01',
  sliders:'M3 7h8m4 0h6M3 17h3m4 0h11M13 5a2 2 0 1 0 .01 0M8 15a2 2 0 1 0 .01 0',
  close:'M6 6l12 12M6 18L18 6',plus:'M4 12h16M12 4v16',check:'M4 12l5 5L20 6',
  clock:'M12 2a10 10 0 1 0 .01 0M12 6v6l4 2',grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5', info:'M12 2a10 10 0 1 0 .01 0M12 11v6M12 7h.01'
}
const icon=k=>`<svg aria-hidden="true" class="ic" viewBox="0 0 24 24" fill="${k==='star'?'currentColor':'none'}" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`
const btn=(action,body,cls='btn',attr='')=>`<button type="button" class="${cls}" data-act="${action}" ${attr}>${body}</button>`
const tag=(body,c='')=>`<span class="badge ${c}">${body}</span>`
const cap=(k,title,c='')=>`<div class="cap ${c}">${icon(k)}${title}</div>`
const seg=(id,options,value,values=null)=>`<div class="segments">${options.map((name,i)=>{
  const v=values?values[i]:i
  return btn(id+':'+v,name,value===v?'on':'',`aria-pressed="${value===v}"`)
}).join('')}</div>`
const bar=(v,c)=>`<div class="track"><b style="width:${clamp(v)}%;background:var(--${c})"></b></div>`
const metric=(name,value,note='',c='')=>`<div class="box"><small>${name}</small><div class="metric ${c}">${value}</div>${note?`<small>${note}</small>`:''}</div>`
const line=(name,value,c='')=>`<div class="listRow"><span class="soft">${name}</span><span class="${c} num">${value}</span></div>`
const title=(name,sub,controls='')=>`<div class="pageTop"><div><h1>${name}</h1><p>${sub}</p></div>${controls}</div>`
const table=(heads,rows)=>`<div class="tableWrap"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
const name=k=>k==='CASH'?tr('美元短债','BIL'):S.lang?k:D.assets[k][0]
const colors=['green','red','gold'], ids=['M1','M2','M3','M4','T1','T2','T3']
const pillars=()=>tr(['美元流动性与利率','信用分层与杠杆','增长与实体脉冲','全球套息与政策','全市场动量与广度','跨资产技术结构','期权结构与情绪'],['USD liquidity & rates','Credit & leverage','Growth & real assets','Carry & policy','Market breadth','Cross-asset trend','Options & sentiment'])
const labels=()=>tr([
  ['流动性压力反向','准备金分位','实际利率反向','美元乖离反向'],
  ['高收益利差反向','投资级利差反向','HYG / IEF 动量','KRE / SPY 动量'],
  ['铜金比动量','可选 / 必选消费','小盘相对强度','银行信贷增速'],
  ['日元稳定度','长端升幅反向','10Y − 2Y 曲线','新兴市场相对强度'],
  ['站上 20 日均线','站上 200 日均线','20 日正收益占比','等权相对强度'],
  ['SPY 大盘','QQQ 成长','SOXX 芯片','IEF 美债'],
  ['VIX 反向','COR1M 反向','近远月倒挂反向','SKEW 反向']
],[
  ['Inverse DLI','Reserves','Inverse real yield','Inverse UUP gap'],['Inverse HY OAS','Inverse IG OAS','HYG / IEF','KRE / SPY'],
  ['Copper / gold','XLY / XLP','IWM / SPY','Loan growth'],['Yen stability','Inverse 10Y move','10Y − 2Y','EEM / SPY'],
  ['Above MA20','Above MA200','20D positive','RSP / SPY'],['SPY','QQQ','SOXX','IEF'],['Inverse VIX','Inverse COR1M','Inverse term ratio','Inverse SKEW']
])
const scen=()=>tr(['修复上行','压力下行','震荡分化'],['Recovery','Sell-off','Range'])
const scenarios=()=>tr(['鸽派缓和','鹰派冲击','硬件出清'],['Easing','Rate shock','Chip unwind'])
const flagNames=()=>tr(['利率急升','信用走阔','波动共振','大盘破位与主线死叉'],['Rates surge','Credit widening','Volatility cluster','Breakdown & death cross'])
const strategies=()=>tr(['大类风险平价','美股永久宽基','纯动量主题轮动','战略配置与战术偏移','尾部风险杠铃','短线左侧交易','短线右侧交易'],['Risk parity','Core equities','Thematic momentum','SAA & TAA','Tail barbell','Mean reversion','Breakouts'])
const buckets=()=>tr([['美股','中期美债','黄金','现金短债'],['宽基多头','保护预算'],['强势主题','观察仓','防御资产','现金短债'],['美股','非美','债券','黄金与现金'],['左尾保护','右尾期权','现金短债'],['高底座急洗','小额试探','现金短债'],['趋势主升','突破预留','现金短债']],
  [['SPY','IEF','GLD','T-bills'],['Equities','Protection'],['Leaders','Watch','Defensive','Bills'],['US','Global ex-US','Bonds','Gold & cash'],['Puts','Calls','Bills'],['Pullbacks','Probe','T-bills'],['Momentum','Breakout','Bills']])
const stateLabel=x=>x<35?tr('风暴警戒','Tail alert'):x<45?tr('收缩防守','Defensive'):x<60?tr('中性观望','Neutral'):x<75?tr('顺风扩张','Expansion'):tr('强势进攻','Risk on')
const adaptive=()=>S.model==='adaptive'
const hs=()=>historyByMode[S.model]
function current() {
  if(S.scenario===3) return Q.score(row,S.model,S.shock,D)
  return S.scenario<0 ? last(hs()) : Q.scenario(row,S.scenario,D,S.model)
}
const plans=s=>Q.strategies(s,S.pref,parity,D.stockBond)
const forecast=s=>Q.forecast(hs(),D.prices.SPY,end,s)
const historyButton=()=>btn('history:0',icon('chart')+tr('历史对照','History'),'btn tiny')
let serial=0, plots={}
function sky(){
  const stars=range(176).map(i=>`<circle cx="${(i*239.83)%1440}" cy="${(i*i*31.7)%1000}" r="${i%11===0?1.3:.7}" fill="#b5cafa" opacity="${.08+i%6*.044}"/>`).join('')
  $('sky').innerHTML=`<svg viewBox="0 0 1440 1000" preserveAspectRatio="xMidYMin slice">${stars}<path d="M-50 120 Q715 20 1490 120 M-50 150 Q700 5 1490 150" fill="none" stroke="#f6ce8e" opacity=".09"/><path d="M1350 56l1.5 19 14 2-14 1-1.5 14-2-14-14-1 14-2Z" fill="#ffe5ab" opacity=".8" class="glow"/></svg>`
}
function spark(values,c='gold',area=true) {
  const a=values.filter(Number.isFinite), lo=Math.min(...a), hi=Math.max(...a), id='g'+serial++
  const d=a.map((v,i)=>`${i?'L':'M'}${(i*200/(a.length-1)).toFixed(2)},${(43-39*(v-lo)/(hi-lo||1)).toFixed(2)}`).join(' ')
  return `<svg class="spark" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden="true" style="color:var(--${c})"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".21"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>${area?`<path d="${d} L200,48 L0,48Z" fill="url(#${id})"/>`:''}<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`
}
function plot(lines,dates,opts={}){
  const id='plot'+serial++, small=innerWidth<620, width=small?400:opts.width||880, height=small?234:opts.height||265
  const pad=small?43:53, w=width-pad-13, h=height-42
  const data=lines.flatMap(l=>l.v).concat((opts.bands||[]).flatMap(b=>[...b.a,...b.b])).filter(Number.isFinite)
  const min=Math.min(...data),max=Math.max(...data), extra=(max-min)*.10||1
  const lo=opts.bounds?opts.bounds[0]:min-extra, hi=opts.bounds?opts.bounds[1]:max+extra
  const X=i=>pad+w*i/(dates.length-1), Y=y=>13+h*(1-(y-lo)/(hi-lo))
  const points=(a,offset=0)=>a.map((y,i)=>[X(i+offset).toFixed(2),Y(y).toFixed(2)].join(','))
  const axis=range(5).map(i=>{
    const v=hi-(hi-lo)*i/4
    return `<text x="${pad-8}" y="${Y(v)+4}" text-anchor="end">${fmt(v,opts.dp??1)}</text><path d="M${pad},${Y(v)}h${w}" stroke="#273143" stroke-dasharray="3 4"/>`
  }).join('')
  const tickCount=small?4:6
  const datesText=range(tickCount).map(i=>{
    const j=Math.round(i*(dates.length-1)/(tickCount-1)), d=dates[j]
    return `<text x="${X(j)}" y="${height-5}" text-anchor="${!i?'start':i===tickCount-1?'end':'middle'}">${d.length===10?d.slice(opts.long?2:5,opts.long?7:10):d}</text>`
  }).join('')
  const bands=(opts.bands||[]).map(b=>`<polygon points="${[...points(b.a,b.offset),...points(b.b,b.offset).reverse()].join(' ')}" fill="var(--${b.c})" opacity="${b.o}"/>`).join('')
  const curves=lines.map(l=>`<polyline vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" stroke-width="${l.thin?1.4:2.1}" points="${points(l.v,l.offset).join(' ')}" fill="none" stroke="var(--${l.c})" stroke-dasharray="${l.dash?'5 5':'none'}"/>`).join('')
  plots[id]={dates,lines,width,pad,w}
  return `<svg class="plot" role="img" aria-label="${lines.map(l=>l.name).join(' / ')}" data-plot="${id}" viewBox="0 0 ${width} ${height}">${axis}${datesText}${bands}${curves}<path class="guide" stroke="#d6deed" stroke-opacity=".6" stroke-dasharray="3 3" d="M0 13v${h}"/></svg>
    <div class="legend">${lines.map(l=>`<span><i class="swatch" style="background:var(--${l.c})"></i>${l.name}</span>`).join('')}</div>`
}
function dial(s){
  const val=s.total, c=zone(val), len=2*Math.PI*77, theta=(val/100-.25)*Math.PI*2
  const delta=S.scenario<0?val-hs()[end-1].total:val-last(hs()).total
  const ticks=range(60).map(i=>`<path transform="rotate(${i*6} 100 100)" d="M100 4v${i%5===0?7:3}" stroke="${i%5===0?'#bca371':'#41506c'}" opacity="${i%5===0?.8:.45}" />`).join('')
  return `<div class="dial"><svg viewBox="0 0 200 200" style="color:var(--${c})">${ticks}<circle cx="100" cy="100" r="87" stroke="#293447" fill="none"/><circle cx="100" cy="100" r="77" fill="none" stroke="#1b2537" stroke-width="10"/><circle cx="100" cy="100" r="77" stroke="currentColor" stroke-linecap="round" stroke-width="9" stroke-dasharray="${len*val/100} ${len}" transform="rotate(-90 100 100)" fill="none" style="filter:drop-shadow(0 0 6px currentColor)"/><circle cx="${100+77*Math.cos(theta)}" cy="${100+77*Math.sin(theta)}" r="4.7" fill="#fff9eb"/></svg>
    <div><small>${S.scenario<0?tr('星盘总分','Score'):tr('模拟总分','Simulated')}</small><strong class="${c}">${fmt(val)}</strong><small>${S.scenario<0?tr('日变化','Daily'):tr('较当前','Change')} <span class="${color(delta)} num">${sign(delta)}</span></small></div></div>`
}
function header(){
  const pages=tr(['星盘总览','路径星轨','策略导航','组合沙盘','数据舱','星图手记','数字资产','信号实验室','信号审计','执行模拟','历史盲测','升级验证'],['Overview','Paths','Strategies','Portfolio','Data','Notes','Digital risk','Signal lab','Audit','Execution','Blind test','Validation'])
  const short=tr(['总览','路径','策略','组合','数据','手记','数字资产','实验','审计','执行','盲测','验证'],['Home','Path','Plan','Mix','Data','Notes','Crypto','Lab','Audit','Execution','Blind test','Validation'])
  $('head').innerHTML=`<div class="header">
    ${btn('page:0',`<svg class="logo" viewBox="0 0 42 42"><circle cx="21" cy="21" r="13" stroke="#ebcc834d" fill="none"/><path d="M21 3L24 18L39 21L24 24L21 39L18 24L3 21L18 18Z" fill="#eccd92"/><path d="M21 3V21L18 18ZM39 21H21L24 18ZM21 39V21L24 24ZM3 21H21L18 24Z" fill="#fff3cd"/><circle cx="21" cy="21" r="2" fill="white"/></svg>
      <span><strong>POLARIS <em>LAB</em></strong><small>${tr('收盘','Close')} · ${asofLabel}</small></span>`,'brand')}
    <nav class="nav" aria-label="${tr('主导航','Main')}">${[0,11,6,7,8,9,10,1,2,3,4,5].map(i=>btn('page:'+i,icon(['compass','path','layers','lab','db','book','wave','chart','shield','sliders','clock','grid'][i])+`<span class="longNav">${pages[i]}</span><span class="shortNav">${short[i]}</span>`,S.page===i?'on':'',`aria-label="${pages[i]}" ${S.page===i?'aria-current="page"':''}`)).join('')}</nav>
    <div class="controls">${seg('pref',tr(['保守','均衡','进取'],['Low','Mid','High']),S.pref,[-1,0,1])}${seg('lang',['中','EN'],S.lang)}</div></div>`
  $('foot').innerHTML=`<span>✦ &nbsp; POLARIS LAB &nbsp; · &nbsp; ${tr('独立研究版 · 仅供量化研究与情景模拟','Independent research edition · For simulation only')}</span><span>${quoteCount?tr('* 含临近收盘报价','* Includes near-close quotes')+' · ':''}${hosted&&D.generated?tr('更新','Updated'):tr('快照','Snapshot')} ${stamp} HKT &nbsp; / &nbsp; V6 · Data ${D.version}</span>`
  document.documentElement.lang=S.lang?'en':'zh-CN'
}
function overview(){
  const s=current(), p=forecast(last(hs())), prob=rounded(p.probs), d=s.driver, runner=s.runner, c=zone(s.total)
  const [r,u,v,cor]=s.x, liq=D.liq, l=last(liq.blend), flags=s.flags.map((f,i)=>f?flagNames()[i]:'').filter(Boolean)
  const best = s.f[d].map((x,i)=>[x,i]).sort((a,b)=>Math.abs(b[0]-50)-Math.abs(a[0]-50)).slice(0,2)
  const gear=(label,val,status,arr,a,b)=>btn('what',`<span class="split"><span class="small soft">${label}</span><i class="dot ${status}"></i></span>
    <span class="split"><span class="big">${val}</span>${spark(arr,status,false)}</span><small class="green">${a}</small><small class="red">${b}</small>`,'tile gear selectable')
  const histories=hs().slice(-60).map(r=>r.total)
  const banner = s.count>=2 ? tr('多项风险同时触发，关注信用、波动与趋势的共同变化。','Stress indicators overlap. Check credit, volatility and trend together.') :
    s.count?tr('局部风险升温，检查已触发的预警。','Check the active risk flag.'):tr('未触发尾部预警，继续跟踪主导支柱。','No active tail flags. Track the leading pillar.')
  const allocation=plans(s)
  return `${Pro.mast()}<section class="hero">
    <article class="card scorecard">
      <div class="split">${cap('star',tr('星盘总评分','Market score'))}${historyButton()}</div>
      <div class="scoremid">${dial(s)}<div class="scorestate">
        <div class="row wrap"><h2 class="${c}">${stateLabel(s.total)}</h2>${tag(icon('shield')+'× '+fmt(s.multiplier,2),s.count?'red':'green')}</div>
        <p>${banner}</p>
        <div class="bars">${[s.macro,s.tape].map((v,i)=>`<div><div class="split"><small>${i?tr('盘面动量','Tape'):tr('宏观底色','Macro')}</small><small class="num ${i?'gold':'blue'}">${fmt(v)}</small></div>${bar(v,i?'gold':'blue')}</div>`).join('')}</div>
      </div></div>
      ${btn('history:0',`<div class="split"><small>${tr('近 60 个交易日','60 sessions')}</small><small class="num">${fmt(Math.min(...histories))} – ${fmt(Math.max(...histories))}</small></div>${spark(histories,'gold')}`,'','style="display:grid;gap:6px"')}
      <div class="miniStats">${metric(tr('盘面 − 宏观','Tape − macro'),sign(s.delta),Math.abs(s.delta)<10?tr('两层接近','Aligned'):s.delta>0?tr('盘面领先','Tape leads'):tr('宏观领先','Macro leads'),'gold')}
      ${metric(tr('股债相关性','Stock/bond'),fmt(D.stockBond,2),tr('63 日收益','63 sessions'),'blue')}
      ${metric(tr('尾部熔断','Tail brakes'),s.count+' / 4',s.count?tr('风险触发','Active'):tr('暂无触发','Clear'),s.count?'red':'green')}</div>
    </article>
    <article class="card drivercard">
      <div class="lead">
        <div class="split">${cap('star',tr('当前主导支柱','Dominant pillar'),'gold')}<div class="row">${tag(tr('权重 ','Weight ')+fmt(s.w[d]*100)+'%','gold')}<small>${tr('分值','Score')} <b class="white">${fmt(s.p[d])}</b></small></div></div>
        <h2>${pillars()[d]}</h2><p class="note">${best.map(([v,i])=>labels()[d][i]+' <b class="white num">'+fmt(v)+'</b>').join(' &nbsp; · &nbsp; ')}</p>
        <div class="split rule"><small>${tr('次高权重','Runner-up')} &nbsp;<b class="blue">${pillars()[runner]}</b> &nbsp;${fmt(s.w[runner]*100)}%</small>${btn('data:0',tr('7 支柱拆解','7 pillars')+icon('grid'),'link gold')}</div>
      </div>
      <div class="stack tight">
        <div class="split"><h3>${tr('三大定星齿轮','Market triggers')}</h3>${btn('what',icon('sliders')+tr('压力测试','Stress test'),'link')}</div>
        <div class="gears">
        ${gear(tr('10Y 美债利率','Treasury 10Y'),fmt(r,2)+'%',r<(adaptive()?s.low:4.9)?'green':r>(adaptive()?s.high:5.1)?'red':'gold',D.rows.slice(-45).map(v=>v.x[0]),tr('宽松','Low')+' < '+fmt(adaptive()?s.low:4.9,2)+'%',tr('高压','High')+' > '+fmt(adaptive()?s.high:5.1,2)+'%')}
        ${gear(tr('UUP · 20 日乖离','UUP · MA20 gap'),pct(u,2),s.f[0][3]<25?'red':s.f[0][3]>75?'green':'gold',D.rows.slice(-45).map(v=>v.x[1]),tr('弱势分位 < 25%','Weak < P25'),tr('强势分位 > 75%','Strong > P75'))}
        ${gear('VIX / COR1M',fmt(v)+' / '+fmt(cor),s.flags[2]?'red':v<20?'green':'gold',D.rows.slice(-45).map(v=>v.x[2]),tr('缓和 VIX < 20','Calm VIX < 20'),adaptive()?tr('双超 P80 或 25 / 20','Both > P80 or 25 / 20'):tr('共振 > 25 且 > 20','Risk > 25 & > 20'))}
        </div>
      </div>
      ${btn('data:0',icon(flags.length?'alert':'shield')+(flags.length?tr('触发熔断 · ','Active · ')+flags.join(' / '):tr('四道熔断均未触发','All four brakes clear')),'callout '+(flags.length?'red':'green'),'style="text-align:left"')}
    </article>
  </section>
  <section class="grid cols3 dashBottom">
    <article class="card stack">
      <div class="split">${cap('wave',tr('流动性潮汐前瞻','Liquidity tide'),'blue')}${btn('page:1',tr('看星轨','Paths')+icon('chart'),'link')}</div>
      <div><div class="split"><h2>${l>58?tr('流动性支撑','Supportive'):l<42?tr('资金面承压','Tightening'):tr('中性过渡','Neutral')}</h2><span class="metric blue">${fmt(l)}</span></div>
      <p class="note">${tr('美元净流动性','Net USD liquidity')} $${fmt(last(liq.net)/1000,2)}T &nbsp; · &nbsp; 20D <b class="${color(last(liq.net)-liq.net[end-20])}">${sign(last(liq.net)-liq.net[end-20],0)}B</b></p></div>
      ${spark(liq.blend.slice(-60),'blue')}<div class="split"><small>${tr('流动性压力指数','Liquidity pressure')} · DLI</small><span class="num">${fmt(last(liq.dli))}</span></div>
    </article>
    <article class="card stack tight">
      <div class="split">${cap('path',tr('未来 10 日路径','10D scenarios'),'gold')}${btn('page:1',tr('情景推演','Explore')+icon('sliders'),'link')}</div>
      ${scen().map((name,i)=>btn('scenario:'+i,`<div class="split"><span>${'ABC'[i]} &nbsp; ${name}</span><span class="num ${colors[i]}">${prob[i]}%</span></div>${bar(prob[i],colors[i])}`,'paths')).join('')}
      <small>${tr('基准 · SPY 未来 10 日收益分组','Base · SPY 10D outcome groups')} · ${tr('历史近邻','Peers')} ${p.chosen.length}</small>
    </article>
    <article class="card stack tight">
      <div class="split">${cap('layers',tr('七套策略导航','Strategy guide'),'green')}${btn('page:2',tr('全部 7 套','All seven')+icon('grid'),'link')}</div>
      ${strategies().slice(0,3).map((name,i)=>btn('page:2',name+`<small>${buckets()[i].at(-1)} ${last(allocation[i])}%</small>`,'lineBtn')).join('')}
      <small>${tr('风险偏好只调整策略预算','Risk profile affects allocations only')} · ${tr(['保守','均衡','进取'],['Low','Mid','High'])[S.pref+1]}</small>
    </article>
  </section>`
}

function scenarioBar(){
  const s=current()
  return `<div class="toolbar">${seg('case',[tr('当下基准','Base'),...scenarios().map((n,i)=>'ABC'[i]+' · '+n),tr('自定义压力','What-if')],S.scenario,[-1,0,1,2,3])}<div class="row"><small>${tr('星盘','Score')}</small><b class="metric ${zone(s.total)}">${fmt(s.total)}</b>${tag(s.count+' / 4 '+tr('熔断','brakes'),s.count?'red':'green')}</div></div>`
}
const sliders=()=>tr(['10 年美债利率','UUP 对 MA20 乖离','VIX 波动率','COR1M 隐含相关','高收益债利差','标普 500 指数'],['10Y yield','UUP vs MA20','VIX','COR1M','High yield OAS','S&P 500'])
const units=['%','%','','',' bp','']
function stressControls(){
  const x=current().x
  const limits=[[Math.max(0,row.x[0]-1.5),row.x[0]+1.5,.01],[-8,8,.01],[8,60,.1],[0,80,.1],[100,1000,1],[row.x[5]*.75,row.x[5]*1.25,1]]
  return `<div class="split"><h3>${tr('自定义压力测试','Stress inputs')}</h3>${btn('reset',tr('重置','Reset'),'btn tiny')}</div>
    ${sliders().map((k,i)=>`<label class="slider"><span class="split"><span>${k}</span><b class="num gold" id="v${i}">${fmt(x[i],i<2?2:i<4?1:0)}${units[i]}</b></span>
    <input type="range" min="${limits[i][0]}" max="${limits[i][1]}" step="${limits[i][2]}" value="${x[i]}" data-slider="${i}"><small>${tr('基准','Base')} ${fmt(row.x[i],i<2?2:i<4?1:0)}${units[i]}</small></label>`).join('')}`
}
function calendar(){
  return `<h3>${tr('已公布日历','Announcements')}</h3>${D.events.slice(0,4).map(e=>line(e.date,e.event==='FOMC'?tr('美联储议息','FOMC'):tr('美债发行','Treasury issue')+' · $'+fmt(e.amount,0)+'B','gold')).join('')}
    <small>${tr('财政部公告金额为发行总额。未扣到期与滚续，不能当作净抽水。','Gross offerings exclude maturity offsets and are not net liquidity drains.')}</small>`
}
function stressResult(){
  const s=current()
  return `<div class="wrap">${tag(tr('模拟总分 ','Score ')+fmt(s.total),zone(s.total))}${tag(tr('较当前 ','Change ')+sign(s.total-last(hs()).total))}${tag(tr('熔断 ','Brakes ')+s.count+' / 4',s.count?'red':'green')}</div>
    <div class="note">${s.flags.some(Boolean)?s.flags.map((f,i)=>f?flagNames()[i]:'').filter(Boolean).join(' · '):tr('当前无熔断','No active brake')}</div>
    <div>${plans(s).map((w,i)=>line(strategies()[i],buckets()[i][0]+' '+w[0]+'% <small>('+sign(w[0]-plans(last(hs()))[i][0],0)+' pp)</small>')).join('')}</div>`
}
function tideChart(){
  const focus = S.scenario<3?S.scenario:-1
  const t=Q.tide(D.liq,S.track===1,focus,D.prices.SPY)
  const past=(S.track?D.liq.pipe:D.liq.blend).slice(-35)
  const dates=[...D.dates.slice(-35),...range(S.days).map(i=>'T+'+(i+1))]
  const lines=[{v:past,name:tr('历史','History'),c:'blue'},{v:t.fan[2].slice(0,S.days+1),offset:34,name:tr('中位路径','Median'),c:'gold',dash:true}]
  const bands=S.fan?[0,1].map(i=>({a:t.fan[i].slice(0,S.days+1),b:t.fan[4-i].slice(0,S.days+1),offset:34,c:'blue',o:i?.22:.11})):[]
  return `<div class="toolbar"><h2>${tr('流动性潮汐 · 双轨前瞻','Liquidity projection')}</h2>${seg('track',tr(['综合潮汐','机械管道'],['Blend','Mechanical']),S.track)}</div>
    <div class="split wrap">${seg('days',['10D','15D','30D','35D'],S.days,[10,15,30,35])}${btn('fan',(S.fan?icon('check'):'')+tr('扇形带','Bands')+' P10–90 / 25–75','btn tiny')}</div>
    <div class="even">${plot(lines,dates,{bounds:[0,100],bands,width:790,height:280,dp:0})}</div>
    <div class="miniStats even">${[0,5,S.days].map(i=>metric(i?'T+'+i:tr('当前','Now'),fmt(t.fan[2][i]),i?fmt(t.fan[0][i],0)+' – '+fmt(t.fan[4][i],0):tr('流动性评分','Liquidity'),zone(t.fan[2][i]))).join('')}</div>
    <div class="rule stack tight"><div class="split"><h3>${tr('T+15 状态频率','T+15 frequencies')}</h3><small>${t.n} ${tr('段历史路径','historical paths')}</small></div>
    ${allocationBar(t.probs,['red','gold','green'])}
    <div class="split">${tr(['承压 <42','过渡','支撑 >58'],['Tight','Neutral','Support']).map((s,i)=>`<small class="${['red','gold','green'][i]}">${s} · ${t.probs[i]}%</small>`).join('')}</div>
    <p class="note">${tr('历史相似窗口的 15 日净流动变化中位数','Median 15D net liquidity change')} <b class="${color(t.flow)}">${sign(t.flow,0)}B</b> · ${tr('按两轨距离筛选，窗口可能重叠。','Similar dual-track states. Windows can overlap.')}</p>
    </div>`
}
function pathPage(){
  const l=D.liq,p=forecast(last(hs())), prob=rounded(p.probs)
  return title(tr('路径星轨','Scenario paths'),tr('观察流动性，再假设一组冲击，比较七套策略的变化。','Explore liquidity and stress all seven allocations.'),btn('page:2',icon('layers')+tr('查看策略变化','View allocations'),'btn gold'))+
    `<div id="caseBar">${scenarioBar()}</div>
    <div class="scGrid">
      <article class="card">${S.scenario===3?`<div class="stack" id="stressResult">${stressResult()}</div><p class="note rule">${tr('仅重估直接受冲击的因子。SPX 每变动 1%，SPY 技术分变动 5 分。其余价格、均线和历史相关性保持不变。','Only direct exposures change. Each 1% SPX shock moves the SPY trend score by five points. Moving averages and historical correlations remain fixed.')}</p>`:tideChart()}</article>
      <aside class="card stack">${S.scenario===3?stressControls():`<div><div class="split"><h3>${tr('美元流动性','USD liquidity')}</h3>${tag('DLI '+fmt(last(l.dli)))}</div>
      ${line(tr('美元净流动','Net liquidity'),'$'+fmt(last(l.net)/1000,3)+'T','blue')}
      ${line(tr('财政部 TGA','TGA'),'$'+fmt(last(l.tga))+'B')}
      ${line(tr('隔夜逆回购','ON RRP'),'$'+fmt(D.source.RRPONTSYD.value,3)+'B')}
      ${line(tr('准备金分位','Reserve rank'),fmt(last(l.reserve))+'%')}
      ${line(tr('机械管道 / 广义代理','Pipe / broad proxy'),fmt(last(l.pipe))+' / '+fmt(last(l.broad)))}</div><div class="rule">${calendar()}</div>`}</aside>
    </div>
    <div class="split even wrap"><h2>${tr('10 日收益情景与压力预设','10D outcomes & shock presets')}</h2>${btn('what',icon('sliders')+tr('打开滑块','Open sliders'),'btn')}</div>
    <div class="grid cols3 scOptions even">${scenarios().map((k,i)=>{
      const test=Q.scenario(row,i,D,S.model)
      return btn('case:'+i,`<div class="split"><b class="${colors[i]}">${'ABC'[i]} · ${scen()[i]}</b><span class="big">${prob[i]}%</span></div>
      <div class="even">${bar(prob[i],colors[i])}</div><p class="even">SPY 10D ${['≥ +2%','≤ −2%','(−2%, +2%)'][i]} · ${p.counts[i]} / ${p.chosen.length}</p>
      <div class="rule split"><b>${k}</b>${tag(tr('模拟 ','Score ')+fmt(test.total),zone(test.total))}</div>
      <p class="even">10Y ${fmt(test.x[0],2)}% · VIX ${fmt(test.x[2])} · SPX ${pct((test.x[5]/row.x[5]-1)*100)}</p>`,'card scBtn selectable '+(S.scenario===i?'on':''))
    }).join('')}</div>
    <div class="card even"><h3>${tr('滚动检验','Walk-forward check')} · Brier</h3><p class="note even">${tr('上方比例是收益分组的平滑历史频率。每组附带一个独立的压力假设，频率不代表该政策事件发生的概率。','Percentages estimate return buckets. The attached shocks have no assigned policy-event probability.')}</p>
    ${table([tr('有效窗口','Windows'),tr('近邻模型','Peers'),tr('历史频率基线','Prior'),tr('验证区间','Period')],[[validation.n,fmt(validation.brier,4),fmt(validation.ref,4),D.dates[252]+' / '+D.dates[end-10]]])}
    <p class="note">${tr('多类 Brier 越小越好。模型训练只用当日已走完 10 日的标签，评价窗口重叠。','Lower multiclass Brier is better. Only mature labels train the model. Test windows overlap.')}</p>
    <details class="even"><summary>${tr('查看配对检验与概率偏差','Paired tests & calibration')}</summary>
      ${table(tr(['对照','Brier','对照减升级版','90% 分块区间'],['Control','Brier','Control − adaptive','90% block CI']),
        [[tr('历史频率','Prior'),validation.ref,validation.ci],[tr('固定阈值','Fixed'),fixedValidation.brier,pairCI]].map(([k,b,ci])=>[k,fmt(b,5),sign(b-validation.brier,5),ci.map(x=>fmt(x,5)).join(' — ')]))}
      <p>${tr('采用 20 日配对时间块，重抽 1,000 次。区间跨零时，不作模型更优的判断。','1,000 paired moving-block resamples of length 20. An interval crossing zero is inconclusive.')}</p>
      ${table(tr(['情景','平均预测','实际频率','偏差'],['Bucket','Predicted','Observed','Gap']),scen().map((k,i)=>[k,fmt(validation.pred[i]*100)+'%',fmt(validation.obs[i]*100)+'%',sign(100*(validation.pred[i]-validation.obs[i]))+' pp']))}
    </details></div>`
}
function allocationBar(w,cols=['blue','violet','green','gold']){
  return `<div class="allocation">${w.map((v,i)=>`<i style="width:${v}%;background:var(--${cols[i]})"></i>`).join('')}</div>`
}
function strategiesPage(){
  const s=current(), weights=plans(s), base=plans(last(hs()))
  const cats=tr(['全部 7 套','大类配置','趋势轮动','交易风控'],['All 7','Allocation','Rotation','Trading'])
  const kind=[1,1,2,1,3,3,3]
  const notes=tr([
    '用 SPY、IEF、GLD 的 126 日协方差迭代求等风险贡献。股债相关高于 0.2 时，债券预算削减 30% 并转入现金。',
    '把核心权益与保护预算分开。每触发一道预警，权益预算额外下降 3.5 个百分点。',
    '趋势破位时下调主升预算。两道以上熔断触发后，观察仓归零。',
    '按总分调整战略权益中枢。UUP 高于 20 日均线时，将非美预算乘以 0.65。',
    '把左右尾的风险预算与短债分开。期权预算不等同于合约名义本金或已买入的保护。',
    '跟踪 20 日乖离高分位且短期回落的标的。两道以上熔断下，试探总预算减半。',
    '偏好调整后的评分低于 35 时，主升预算为零。趋势破位时只保留四分之一主升预算。'
  ],['Equal risk using a shrunk 126D covariance. Cut bonds by 30% when stock/bond correlation exceeds 0.2.',
    'Each active brake reduces equity exposure by another 3.5 percentage points.',
    'A trend break reduces momentum exposure. Two brakes clear the watch sleeve.',
    'Scale non-US assets by 0.65 when UUP exceeds its 20-day average.',
    'Option budgets are illustrative. They do not measure notional exposure.',
    'Two or more flags halve the pullback allocation.','The trend sleeve is zero below 35 after risk preferences. A breakdown cuts it by 75%.'])
  return title(tr('策略导航','Strategy guide'),tr('对比不同情景与风险偏好下的研究预算。变动单位为百分点。','Compare allocation budgets. Deltas are in percentage points.'),btn('what',icon('sliders')+tr('压力测试','Stress test'),'btn gold'))+
    scenarioBar()+`<div class="toolbar">${seg('category',cats,S.category)}<small>${tr('偏好只影响仓位，分数与概率保持一致。','Preferences affect allocations only.')}</small></div>
    <section class="grid cols3">${weights.map((w,i)=>{
      if(S.category && kind[i]!==S.category)return ''
      const cols=i===4?['red','blue','gold']:['blue','violet','green','gold'].slice(0,w.length-1).concat('gold')
      return `<article class="card stack"><div class="split"><h2>${strategies()[i]}</h2>${tag(cats[kind[i]])}</div>
        <div class="split"><span class="small">${buckets()[i][0]}</span><b class="big blue">${w[0]}%</b></div>
        ${allocationBar(w,cols)}<div>${w.map((v,j)=>line(`<i class="swatch" style="background:var(--${cols[j]})"></i>${buckets()[i][j]}`,v+'% &nbsp; <small class="'+color(v-base[i][j])+'">'+sign(v-base[i][j],0)+' pp</small>')).join('')}</div>
        <p class="note">${notes[i]}</p>${i===0?btn('useParity',tr('在组合沙盘检验','Test in portfolio'),'btn'):i===2||i===5||i===6?btn('data:2',tr('查看动量分组','See momentum groups'),'btn'):''}
      </article>`
    }).join('')}</section>`
}

function assetList(){
  const groups=[...new Set(Object.values(D.assets).map(x=>x[1]))]
  const ids=Object.keys(D.prices).filter(k=>(!S.assetGroup||D.assets[k]?.[1]===groups[S.assetGroup-1]) &&
    (k+' '+(D.assets[k]?.[0]||'现金')).toLowerCase().includes(S.keyword.toLowerCase()))
  return ids.map(k=>btn('add:'+k,(Object.hasOwn(S.holdings,k)?icon('check'):icon('plus'))+k+(S.lang?'':' <small>'+name(k)+'</small>'),'btn',Object.hasOwn(S.holdings,k)?'disabled':'')).join('') || `<small>${tr('未找到标的','No match')}</small>`
}
const weightTotal=()=>sum(Object.values(S.holdings))
function portfolioPage(){
  const groups=tr(['全部标的','美股宽基','美股行业','科技主题','亚太新兴','欧洲发达','大宗金属','债汇加密'],['All','US indices','US sectors','Tech','Asia & EM','Developed','Commodities','Rates, FX & crypto'])
  return title(tr('自选组合沙盘','Portfolio lab'),tr('127 个标的 · 持仓只保存在当前浏览器。现金用 BIL 的复权回报近似。','127 instruments · Stored in this browser only. BIL proxies cash.'),btn('code',icon('grid')+tr('配置码','Allocation code')))+
  `<div class="wrap">${tr(['核心组合','经典 60 / 40','科技成长','股债金现','防御红利'],['Core','60 / 40','Growth','Four assets','Dividends']).map((v,i)=>btn('preset:'+i,v,'btn')).join('')}</div>
  <div class="portGrid even"><article class="card stack">
    <div class="split"><h2>${tr('我的持仓','Weights')}</h2><span id="sumWeights" class="metric ${Math.abs(weightTotal()-100)<1e-6?'green':'red'}">${fmt(weightTotal(),2)}%</span></div>
    <div>${Object.entries(S.holdings).map(([k,v])=>`<div class="listRow"><div class="fluid"><b>${k}</b> <small>${name(k)}</small>
      ${D.tech[k]?.gap<0?`<div class="small red">${tr('50 日线低于 200 日线','MA50 below MA200')}</div>`:''}</div>
      <input type="number" step=".01" min="0" max="100" aria-label="${k} %" data-weight="${k}" value="${v}">% ${btn('remove:'+k,icon('close'),'link',`aria-label="${tr('移除','Remove')} ${k}"`)}</div>`).join('')}</div>
    <div class="split"><div class="wrap">${btn('normalize',tr('归一到 100%','Normalize'),'btn tiny')}${btn('balance',tr('差额补现金','Balance cash'),'btn tiny')}</div>${btn('clear',tr('清空','Clear'),'link')}</div>
    <div class="rule stack tight"><h3>${tr('添加标的','Add assets')}</h3>
      <div class="row"><input class="fluid" type="text" id="search" placeholder="${tr('代码或名称','Search ticker')}" value="${esc(S.keyword)}" aria-label="${tr('查找标的','Search assets')}">
      <select id="group" aria-label="${tr('资产类别','Group')}">${groups.map((g,i)=>`<option value="${i}" ${S.assetGroup===i?'selected':''}>${g}</option>`).join('')}</select></div>
      <div class="chips" id="assetList">${assetList()}</div>
    </div></article><div id="portOut" class="stack">${portResult()}</div></div>`
}
function portResult(){
  const s=current(), p=forecast(last(hs())), a=Q.portfolio(D,S.holdings,p.probs,s.x)
  if(!a) return `<article class="card stack"><h2>${tr('检查权重','Check weights')}</h2><p>${tr('每项权重需在 0 到 100% 之间，合计为 100% 后再计算。可调整持仓、补齐现金或归一化。','Weights must be between 0 and 100% and sum to 100%. Adjust, balance cash or normalize.')}</p></article>`
  const chart=S.portChart===0
  const lines=chart?[...(a.expected?[{name:tr('加权路径','Weighted'),v:a.expected,c:'blue'}]:[]),...a.scenarios.map((obj,i)=>obj?{name:scen()[i],v:obj.line,c:colors[i],thin:true}:null).filter(Boolean)]:
    [{name:tr('组合','Portfolio'),v:a.past,c:'gold'},{name:'SPY',v:rebased(D.prices.SPY.slice(-a.past.length)),c:'blue'}]
  const timeline=chart?range(21).map(i=>'T+'+i):D.dates.slice(-a.past.length)
  const sensitivity=tr(['标普 +1%','10Y +10 bp','美元 +1%','VIX +1','COR1M +1','HY +10 bp'],['SPX +1%','10Y +10 bp','UUP +1%','VIX +1','COR1M +1','HY +10 bp'])
  return `<article class="card stack"><div class="split wrap"><h2>${tr('组合风险与情景','Portfolio risk')}</h2>${tag(tr('持仓 ','Holdings ')+a.keys.length)}</div>
    <div class="grid cols4">
      ${metric(tr('年化波动','Annual vol'),fmt(a.vol)+'%','126D','blue')}
      ${metric(tr('分散比','Diversification'),fmt(a.div,2)+'×',tr('加权波动 / 组合','Weighted / portfolio'))}
      ${metric('10D · P05',pct(a.var95),a.n+tr(' 个窗口',' windows'),color(a.var95))}
      ${metric('10D · ES 95%',pct(a.es),tr('尾部均值','Tail mean'),color(a.es))}
    </div>
    <div class="split wrap">${seg('portChart',tr(['未来 20D 情景','近一年回看'],['20D scenarios','1Y history']),S.portChart)}<small>${chart?tr('起点净值 100','Base 100'):tr('固定初始权重','Buy & hold')+' · '+(a.past.length-1)+'D'}</small></div>
    ${plot(lines,timeline,{width:800,height:285,dp:1})}
    ${chart?table(tr(['10D 分组','频率','样本','20D 收益','10% – 90%','平均最大回撤'],['Bucket','Weight','N','20D return','P10 – P90','Avg max DD']),a.scenarios.map((obj,i)=>[
      scen()[i],rounded(p.probs)[i]+'%',obj?.n||0,`<b class="${color(obj?.end)}">${pct(obj?.end)}</b>`,pct(obj?.floor)+' / '+pct(obj?.ceil),pct(obj?.dd)
    ])):`<div class="miniStats">${metric(tr('组合收益','Return'),pct(last(a.past)-100))}${metric(tr('最大回撤','Max drawdown'),pct(a.dd),'','red')}${metric(tr('几何超额','Relative'),pct(100*(last(a.past)/last(lines[1].v)-1)))}</div>`}
    <p class="note">${tr('用当前持仓回看共同有数据的交易日。按前 10 日 SPY 收益分组，统计持有 20 日的完整路径。各窗口可能重叠，区间是经验分位数。','Uses common history of current holdings. First 10D SPY return assigns each complete 20D path. Intervals are empirical and windows overlap.')} ${D.dates[a.start]} – ${asof}</p>
  </article>
  <article class="card stack"><div class="split wrap"><h2>${tr('六因子敏感度','Six-factor sensitivities')}</h2>${btn('what',icon('sliders')+tr('自定义冲击','What-if'),'btn tiny')}</div>
    ${seg('case',[tr('当下','Base'),...scenarios()],S.scenario,[-1,0,1,2])}
    <div class="callout">${tr('线性压力损益','Linear stress P&L')} · ${S.scenario===3?tr('自定义','Custom'):scenarios()[S.scenario]||tr('基准','Base')} <strong class="${color(a.stress)}">${pct(a.stress,2)}</strong></div>
    <div class="grid cols3">${a.beta.map((b,i)=>metric(sensitivity[i],pct(b*[1,10,1,1,1,10][i],3),'',color(b))).join('')}</div>
    <small>${tr('126 日岭回归，其他因子不变。冲击损益单独计算，不叠加到历史路径。','126-day ridge estimates, holding other factors constant. Stress P&L is separate from historical scenarios.')}</small></article>
  <article class="card"><h2>${tr('持仓贡献','Holdings attribution')}</h2>
    ${table(tr(['标的','权重','方差贡献','情景 A','情景 B','情景 C'],['Ticker','Weight','Risk share','Case A','Case B','Case C']),a.keys.map((k,i)=>[k,fmt(a.w[i]*100,2)+'%',fmt(a.marginal[i])+'%',...a.scenarios.map(t=>pct(t?.contrib[i],2))]))}
    <small>${tr('方差贡献可以为负。后三列是对情景终点平均收益的贡献。','Negative risk share indicates hedging. Scenario columns attribute mean endpoint returns.')}</small>
  </article>`
}
function factors(){
  const s=current()
  const hints=tr(['10Y 高于过去一年 P90，且 20 日升幅超过 20 bp','HY OAS 高于 P90，且 20 日走阔超过 25 bp','VIX 与 COR1M 分别超过 25、20，或两者均高于各自 P80','SPX 跌破此前 60 日低点，且 QQQ 或 SOXX 的 50 日线低于 200 日线'],['10Y above P90 and up over 20 bp in 20D','HY OAS above P90 and up over 25 bp in 20D','VIX > 25 and COR1M > 20, or both above P80','SPX below 60D low with QQQ or SOXX MA50 below MA200'])
  if(!adaptive()) hints.splice(0,3,'10Y > 5.10%','HY OAS > 400 bp','VIX > 25 & COR1M > 20')
  const thresholds=[fmt(s.x[0],2)+'% / '+fmt(adaptive()?s.high:5.1,2)+'%',fmt(s.x[4],0)+' / '+fmt(adaptive()?s.h90:400,0)+' bp',fmt(s.x[2])+' / '+fmt(s.x[3]),fmt(s.x[5],0)+' / '+fmt(s.support,0)]
  return `<div class="toolbar">${seg('model',tr(['升级模型','固定阈值对照'],['Adaptive','Fixed control']),S.model,['adaptive','fixed'])}
    <div class="wrap">${tag(tr('加权 ','Raw ')+fmt(s.raw))}${tag('× '+fmt(s.multiplier,2))}${tag(tr('总分 ','Score ')+fmt(s.total),zone(s.total))}${btn('history:2',tr('因子检验','Evidence'),'btn gold')}</div></div>
  <div class="grid cols3 factors">${s.p.map((p,i)=>`<article class="card factor stack ${i>3?'tape':''} ${s.driver===i?'active':''}">
    <div class="split"><span class="cap ${i>3?'gold':'blue'}">${ids[i]} · ${i>3?tr('盘面','Tape'):tr('宏观','Macro')}</span>${tag(tr('权重 ','Weight ')+fmt(s.w[i]*100,2)+'%',s.driver===i?'gold':'')}</div>
    <div class="split"><h3>${pillars()[i]}</h3><span class="big ${zone(p)}">${fmt(p)}</span></div>
    ${bar(p,i>3?'gold':'blue')}
    <div class="four">${[s.e[i],s.v[i],row.r[i],s.c[i]].map((v,j)=>`<div><small>${tr(['张力','斜率','关联','日历'],['Level','Slope','Link','Event'])[j]}</small><br>${fmt(v,2)}</div>`).join('')}</div>
    <div>${s.f[i].map((v,j)=>line(labels()[i][j],fmt(v),zone(v))).join('')}</div>
    <div class="split"><small>${tr('平均绝对相关','Mean |ρ|')} ${fmt(row.dup[i],2)}</small><small>${tr('加权贡献','Contribution')} ${fmt(s.w[i]*p,2)}</small></div>
  </article>`).join('')}<article class="card stack"><h2>${tr('尾部熔断','Tail brakes')}</h2>
    ${hints.map((h,i)=>`<div><div class="split"><b class="${s.flags[i]?'red':'green'}">${flagNames()[i]}</b><span class="num small">${thresholds[i]}</span></div><p class="note">${h}</p></div>`).join('')}</article></div>`
}
function technicalGrid(){
  const roles=tr(['大盘','成长','半导体','中期美债','美元','日元','黄金','比特币','中概互联网','原油'],['Market','Growth','Chips','Bonds','USD','JPY','Gold','Bitcoin','China internet','Oil'])
  return `<article class="card"><div class="split wrap"><h2>${tr('十锚技术网格','Ten asset anchors')}</h2>${tag(tr('收盘价'+(quoteCount?' *':'')+' · 复权指标','Close'+(quoteCount?' *':'')+' · adjusted signals'))}</div>
    ${table(tr(['资产锚','收盘价','60D','5D / 20D 涨跌','均线结构','50D / 200D','20D 乖离','乖离分位','52 周分位','技分'],['Ticker','Close','60D','5D / 20D','Trend','50D vs 200D','Gap','Gap rank','1Y rank','Score']),D.anchors.map((k,i)=>{
      const a=D.tech[k], t=a.close>a.m20&&a.m20>a.m50&&a.gap>0?tr('多头排列','Bullish'):a.close<a.m20&&a.m20<a.m50&&a.gap<0?tr('空头排列','Bearish'):tr('均线交错','Mixed')
      const cross=a.prevGap*a.gap<0?(a.gap<0?tr('新死叉','New bear'):tr('新金叉','New bull')):a.gap<0?'50 < 200':'50 ≥ 200'
      return ['<b>'+k+'</b> <small>'+roles[i]+'</small>',fmt(a.close,2),spark(a.spark,a.r20>0?'green':'red'),pct(a.r5)+' / '+pct(a.r20),t,`<span class="${color(a.gap)}">${cross} (${pct(a.gap)})</span>`,pct(a.dev),fmt(a.p20)+'%',fmt(a.pos)+'%',`<b class="${zone(a.score)}">${fmt(a.score)}</b>`]
    }))}
    <p class="note even">${tr('* 标明含临近收盘报价，详见数据来源。乖离是价格相对 20 日均线的百分比，分位是在自身过去 252 日中的位置。新交叉比较今日与 5 个交易日前的均线关系。','* indicates near-close quotes. See data sources. Gap measures distance from MA20. Rank compares with 252 past sessions. New crosses compare today with five sessions ago.')}</p></article>`
}
function momentum(){
  const a=Object.entries(D.tech)
  const groups=[a.filter(([,v])=>v.p20>=75&&v.p5>=65),a.filter(([,v])=>v.p20>=75&&v.p5<35),
    a.filter(([,v])=>v.p20<50&&v.gap>0&&v.dev<0),a.filter(([,v])=>v.p20<25&&v.p5>=65)]
  return `<div class="scGrid"><div class="grid">${groups.map((g,i)=>`<article class="card"><div class="split"><h3>${tr(['多周期领跑','高底座急洗','长线强、短线破位','低底座急弹'],['Leaders','Pullbacks','Trend breaks','Short squeeze'])[i]}</h3>${tag(g.length)}</div>
    <small>${['20D ≥ 75 · 5D ≥ 65','20D ≥ 75 · 5D < 35','20D < 50 · MA50 > MA200 · P < MA20','20D < 25 · 5D ≥ 65'][i]}</small>
    <div class="chips even">${g.sort((a,b)=>b[1].p20-a[1].p20).map(([k,v])=>btn('inspect:'+k,`${k} <small>${fmt(v.p5,0)} / ${fmt(v.p20,0)}</small>`,'btn')).join('')||tag(tr('暂无符合项','No matches'))}</div></article>`).join('')}</div>
    <aside class="card stack"><div><h2>${tr('市场广度','Market breadth')}</h2>${line(tr('高于 20 日均线','Above MA20'),fmt(D.breadth)+'%','gold')}
    ${line(tr('可用股票类标的','Covered equity series'),D.eligible+' / '+D.universe)}
    ${line(tr('期权情绪代理 T3','Sentiment proxy T3'),fmt(last(hs()).p[6]))}
    <small>${tr('按钮列出 5 日 / 20 日乖离分位。点击可加入沙盘。','Buttons show 5D / 20D deviation ranks. Select to model.')}</small></div><div>${calendar()}</div></aside></div>`
}
function sources(){
  const items=Object.entries(D.source)
  return `<article class="card stack"><div class="split wrap"><h2>${tr('来源与可用时点','Data lineage')}</h2>${btn('exportSource',icon('download')+tr('下载来源清单','Manifest'))}</div>
    <div class="split wrap">${tag(hosted&&D.generated?tr('美股收盘后自动更新','Automatic US close updates'):tr('固定快照','Static snapshot'))}
      <small>${tr('交易日','Session')} ${asof} &nbsp; · &nbsp; ${tr('快照生成','Snapshot')} ${stamp} HKT &nbsp; · &nbsp; ${tr('临近收盘报价','Near-close quotes')} ${quoteCount}</small></div>
    <p class="note">${tr('日期为实际采用的观测日。滞后指模型预设的最少日历天数。带 * 的行情末行缺少日线收盘，采用同日常规时段临近收盘报价，可能与最终修订价不同。','Dates reflect observations used. Lags are assumed minimum calendar days. * Missing final bar, using same-session near-close quote. Final prices can differ.')}</p>
    ${table(tr(['序列与原始链接','来源','观测日','滞后','原值','SHA-256 摘要'],['Series & source','Provider','Observed','Lag','Value','SHA-256']),items.map(([k,a])=>{
      const q=Object.hasOwn(a,'quote')
      const vendor=q?'Yahoo Finance':a.url.includes('cboe')?'Cboe':a.url.includes('fred.')?'FRED':k==='FOMC'?'Federal Reserve':'US Treasury'
      const url=vendor==='FRED'?'https://fred.stlouisfed.org/series/'+k:q?'https://finance.yahoo.com/quote/'+encodeURIComponent(k)+'/history/':a.url
      return [`<a href="${esc(url)}" target="_blank" rel="noreferrer">${k}${a.quote?' *':''}</a>`,vendor,a.date||'—',a.lag!=null?a.lag+'D':'—',fmt(a.value??D.tech[k]?.close,3),`<small title="${a.sha256}">${a.sha256.slice(0,12)}</small>`]
    }))}</article>`
}
function dataPage(){
  return title(tr('数据舱','Data room'),tr('七支柱由 28 个因子计算。技术网格与来源表保留实际观测值。','28 inputs across seven pillars. Technical grid and lineage retain actual observations.'),historyButton())+
    `<div class="toolbar">${seg('tab',tr(['7 支柱权重','10 锚技术网格','动量生态与日历','数据来源'],['Pillars','Anchors','Momentum & events','Sources']),S.tab)}
    <small>${D.sessions} ${tr('个交易日','sessions')} · ${D.dates.length} ${tr('个可评分日','scored dates')}</small></div>`+[factors,technicalGrid,momentum,sources][S.tab]()
}

function methods(){
  const ev=D.evidence, audit=ev.tests.filter(t=>t.risk).length
  const articles=[
    [tr('同日读数会改变预警','Same-date readings alter a trigger'),
      tr('原站 2026-12-16 快照标注前一日收盘，列出 VIX 25.42、COR1M 7.6。Cboe 12 月 15 日两个历史文件的 COR1M 收盘均为 27.37，VIX 收盘为 25.40。按页面显示的 25 与 20 联合门槛，结果从未触发变为触发。原站字段与采样时点待确认。','The Dec 16 snapshot listed VIX 25.42 and COR1M 7.6. Dec 15 Cboe files show 25.40 and 27.37. The displayed joint threshold changes state. Original timing and field remain unconfirmed.')],
    [tr('区分收益与回撤','Separate return and drawdown'),
      tr('原站默认组合的压力文案把 +1.38% 到 +1.63% 称为回撤收窄。终点收益提高 0.25 个百分点，单凭两个终点无法推断路径上的峰谷损失。这里逐条计算最大回撤，另列 10 日最差 5% 窗口的平均收益。','A change from +1.38% to +1.63% in the reference default portfolio describes an endpoint improvement. Drawdown requires the intervening path. The lab separates peak loss and the worst 5% of 10D returns.')],
    [tr('把样本分母写清楚','Show mature observation counts'),
      tr('原站一年历史分组显示 89、127、37 天，合计 253 天，却没有分别列出已走完 10 日与 20 日的样本数。无法由此判定原站用了未来数据。这里每个期限单列有效数，近端未到期样本不参加计算。','The reference lists 253 dates in three bins without separate mature counts for 10D and 20D. This does not establish leakage. Here each horizon excludes unfinished windows.')],
    [tr('避免把相关性当成因果','Avoid causal overstatement'),
      tr('原站把宏观与盘面称作因果两层，但 HYG、KRE 和美元 ETF 也来自盘面。这里称作两组观测。相似支柱会降权，同时保留原始分、历史关联与权重，允许切换到固定阈值对照。','Macro groups also contain market prices such as HYG and KRE. The model discounts redundant groups and shows their unadjusted scores, correlations and weights.')],
    [tr('固定点位会过期','Fixed levels can age'),
      tr('原站用 4.90% 与 5.10% 标记长端利率区间。新版同时检查过去一年分位与升幅，保留固定阈值作为独立对照。两种模型使用同一份底稿，可在数据舱切换。','The reference uses 4.90% and 5.10% yield boundaries. The adaptive control uses prior quantiles and changes. Both versions use the same inputs.')],
    [tr('把概率变成可验证的命题','Testable probability definitions'),
      tr('宏观叙事可能同时出现。这里以 SPY 未来 10 日收益的互斥区间定义 A、B、C，另设压力假设。原版路径频率、事件预期与敞口都没有用作模型输入。','Policy narratives can coincide. Mutually exclusive 10D return buckets are scored separately from user-defined stress narratives.')]
  ]
  const method=tr([
    ['评分怎样计算？','每个支柱等权汇总四项 0–100 分的因子。分位使用当日之前至多 252 个交易日，相同值取中秩。张力 E 是偏离 50 的绝对值除以 50，斜率 V 为 5 日分差绝对值除以 20、封顶 1。R 是 63 日支柱变化与 SPY 日收益相关系数的绝对值，C 在 FOMC 前 7 个自然日线性上升，只影响 M4 和半权 T3。'],
    ['怎样抑制重复信息？','Softmax 输入为 1.1E + 0.7V + 0.65R + 0.4C − 0.8ρ。ρ 取过去 63 日该支柱与其余六个支柱分值的平均绝对相关。权重向等权收缩 40%。总分等于七项加权和乘以风控系数。触发 0 至 4 项时系数依次为 1、0.90、0.82、0.76、0.72。固定对照移除相关惩罚与收缩，每项乘 0.9。'],
    ['流动性有哪些代理？','净流动性为联储总资产减财政部账户和隔夜逆回购，统一为十亿美元。机械轨按 65% 净变化分位与 35% 准备金分位计算，广义轨用贷款增速、资金利差与实际利率代理。DLI 是 100 减两轨均值。综合路径机械权重在 T+10 到 T+30 从 65% 降至 30%。没有复原专有 G3、回购流或 CNN 情绪指数。'],
    ['如何计算情景和组合？','以七项分值及总分的欧氏距离选 45 个相似日，间隔至少 3 个交易日，结果向既往频率收缩 15 个样本。组合用共同历史中固定初始权重的实际收益路径计算。六因子线性压力测试使用标准化岭回归，惩罚系数为 6。近 126 日同步日收益用于协方差。'],
    ['哪些结论需要保留？','这是基于当次抓取版本的历史重建。已模拟发布滞后，未还原每次初值和历史成分变化。存活偏差、修订、收盘报价偏差和重叠窗口都会限制结论。预设分数变化和策略比例是研究假设。线上版在美股收盘后自动更新，数据未通过校验时保留上次快照。离线文件只包含导出时的数据。']
  ],[
    ['How is the score built?','Four equal-weight factors per pillar. Ranks use up to 252 previous observations. E is distance from 50 divided by 50. V is the absolute five-day change divided by 20, capped at one. R measures absolute 63-day correlation with SPY returns. C rises in the week before FOMC.'],
    ['How is overlap reduced?','Softmax uses 1.1E + 0.7V + 0.65R + 0.4C − 0.8ρ with 40% shrinkage to equal weights. The brake multipliers are 1, 0.90, 0.82, 0.76 and 0.72. The fixed control omits overlap and shrinkage and uses 0.9 per flag.'],
    ['How is liquidity measured?','Net Fed assets subtract TGA and overnight reverse repo. The mechanical leg uses net changes and reserves. The broad proxy uses lending, funding and real rates. DLI is 100 less the two-leg average. G3 and proprietary sentiment are not replicated.'],
    ['What do scenarios measure?','45 nearest states in seven scores plus the composite, at least three sessions apart, shrink to the historical prior with 15 pseudo-observations. Portfolio paths hold initial units fixed. Stress betas use 126 days and ridge penalty 6.'],
    ['What are the limitations?','Historical reconstruction uses the downloaded revision and assumed availability lags. Potential biases include survivorship, data revisions, quote differences and overlapping outcomes. The live site refreshes after US closes and keeps the last verified snapshot on failure. Offline files are static.']
  ])
  return `<div class="manual stack"><div class="card"><div class="split wrap"><h1>${tr('星图手记','Research notes')}</h1>${tag('POLARIS LAB · v1.0','gold')}</div>
    <p class="even">${tr('这是一份独立研究实现，保留原站的六页分析动线。数据采集、因子计算、情景估计和组合检验均独立开发。原站未披露的公式和私有输入，采用可检验的替代定义。','Independent six-page research implementation using original data pipelines, signal definitions, scenario estimation and portfolio tests.')}</p>
    <div class="wrap even">${btn('history:2',tr('查看因子检验','Factor tests'),'btn gold')}${btn('data:3',tr('核验数据来源','Inspect sources'))}<a href="https://polaris-macro.pages.dev/" target="_blank" rel="noreferrer" class="link">${tr('参考站','Reference site')}</a></div></div>
    <h2>${tr('原站可见问题与修订','Audit and changes')}</h2><section class="grid">${articles.map(([h,p])=>`<article class="tile"><h3 class="gold">${h}</h3><p>${p}</p></article>`).join('')}</section>
    <div class="wrap">${btn('data:3',tr('查看全部数据来源','Data sources'))}<a class="link" href="https://cdn.cboe.com/api/global/us_indices/daily_prices/COR1M_History.csv" target="_blank" rel="noreferrer">Cboe · COR1M</a><a href="https://www.cboe.com/tradable-products/vix/vix-historical-data" class="link" target="_blank" rel="noreferrer">Cboe · VIX</a></div>
    <article class="card"><h2>${tr('引擎说明','Model notes')}</h2>${method.map(([h,p])=>`<details><summary>${h}</summary><p>${p}</p></details>`).join('')}</article>
    <article class="card"><h2>${tr('分开验证收益与风险','Return and risk evidence')}</h2><p>${ev.first} – ${ev.last} · ${ev.n} ${tr('个样本外交易日，','out-of-sample dates. ')}${audit} / 7 ${tr('项通过联合风险检验。分值用于追踪市场状态，不构成收益承诺。','pillars pass the joint risk screen. Scores describe state, not promised returns.')}</p></article></div>`
}
const durationSeg=()=>seg('duration',['3M','6M','1Y',tr('全部','All')],S.duration,[63,126,252,D.dates.length])
function probeView(){
  const i=S.probe, s=hs()[i], p=D.prices[S.benchmark]
  const after=n=>i+n<=end?pct(100*(p[i+n]/p[i]-1),2):tr('未到期','Pending')
  return `<div class="wrap">${tag(tr('评分 ','Score ')+fmt(s.total),zone(s.total))}${tag(tr('熔断 ','Brakes ')+s.count+' / 4')}<small>${S.benchmark} · +10D ${after(10)} · +20D ${after(20)}</small></div>
    <div class="dateProbe even">${ids.map((k,j)=>`<div class="box"><small>${k} · ${fmt(s.w[j]*100,0)}%</small><div class="num ${zone(s.p[j])}">${fmt(s.p[j])}</div></div>`).join('')}</div>`
}
function seriesView(){
  S.probe=Math.max(S.probe,D.dates.length-S.duration)
  const p=D.prices[S.benchmark], n=S.duration, hist=hs().slice(-n), bench=rebased(p.slice(-n))
  const lines=[{name:tr('总分','Score'),v:hist.map(a=>a.total),c:'gold'}, {name:S.benchmark+' · '+tr('相对起点 50','base 50'),v:bench.map(x=>x-50),c:'blue'}]
  if(S.layers) lines.push({name:tr('宏观','Macro'),v:hist.map(a=>a.macro),c:'violet',thin:true},{name:tr('盘面','Tape'),v:hist.map(a=>a.tape),c:'green',thin:true})
  const bins=Q.bins(hs(),p,n)
  return `<div class="toolbar"><div class="wrap">${seg('benchmark',['SPY','QQQ'],S.benchmark,['SPY','QQQ'])}${btn('layers',(S.layers?icon('check'):'')+tr('宏观 / 盘面','Macro / tape'),'btn tiny')}</div>${durationSeg()}</div>
    ${plot(lines,D.dates.slice(-n),{bounds:[0,Math.max(100,Math.ceil(Math.max(...bench)-50))],long:n>252,dp:0,width:980})}
    <p class="small even">${tr('价格曲线为 50 加区间累计收益百分点。历史评分为收盘后重建，未使用情景输入。','Price line equals 50 plus cumulative return in percentage points. Reconstructed close scores exclude stress inputs.')}</p>
    <div class="tile even">
      <div class="split wrap"><h3>${tr('逐日复盘','Date explorer')}</h3><span class="num gold" id="probeDate">${D.dates[S.probe]}</span></div>
      <input type="range" min="${D.dates.length-n}" max="${end}" value="${S.probe}" step="1" id="probe" aria-label="${tr('复盘日期','Replay date')}">
      <div id="probeOutput">${probeView()}</div>
    </div>
    <h3 class="rule">${S.benchmark} · ${tr('按当日评分分组的后续表现','Forward outcomes by score')}</h3>
    ${table(tr(['分组','有效 10D / 20D','后 10D','后 20D','平均最大回撤','年化波动','终点 ≤ −5%'],['Score','N 10D / 20D','10D','20D','Avg max DD','Ann. vol','End ≤ −5%']),bins.map((a,i)=>[['< 45','45 – <60','≥ 60'][i],a.n10+' / '+a.n20,pct(a.r10,2),pct(a.r20,2),pct(a.dd),a.vol==null?'—':fmt(a.vol)+'%',a.tail==null?'—':fmt(a.tail)+'%']))}
    <small>${tr('各期只计完整窗口。最后三列使用 20 日窗口，样本存在重叠。','Only complete windows. The final three columns use overlapping 20D paths.')}</small>`
}
function replayView(){
  const n=S.duration, indices=range(n).filter(i=>i===0||i===n-1||(n-1-i)%S.period===0)
  const data=['adaptive','fixed','SPY'].map(k=>{
    const a=k==='SPY'?D.prices.SPY:Q.replay(historyByMode[k],D.prices.SPY,D.prices.CASH,S.cost).wealth
    return rebased(indices.map(i=>a[a.length-n+i]))
  })
  const names=tr(['升级模型','固定阈值','SPY 基准'],['Adaptive','Fixed rules','SPY'])
  const lines=data.map((p,i)=>{
    const rel=p.map((v,j)=>100*v/data[2][j])
    return {name:names[i],v:[p,rel.map(v=>v-100),drawdown(p),drawdown(rel)][S.view],c:['gold','violet','blue'][i]}
  })
  return `<div class="toolbar">${seg('view',tr(['净值','几何超额','回撤','超额回撤'],['Wealth','Excess','Drawdown','Relative DD']),S.view)}${durationSeg()}</div>
    <div class="toolbar">${seg('period',tr(['日频','每 5 日','每 21 日'],['Daily','5D','21D']),S.period,[1,5,21])}
      <div class="wrap"><small>${tr('单边换手成本','Cost per turnover')}</small>${seg('cost',['0 bp','5 bp','10 bp','25 bp'],S.cost,[0,5,10,25])}</div></div>
    ${plot(lines,indices.map(i=>D.dates[D.dates.length-n+i]),{width:980,long:n>252})}
    ${table(tr(['模型','区间收益','几何超额','最大回撤','超额回撤','年化波动'],['Model','Return','Excess','Max DD','Relative DD','Ann. vol']),data.map((v,i)=>{
      const rel=v.map((x,j)=>100*x/data[2][j])
      return [names[i],pct(last(v)-100,2),pct(last(rel)-100,2),pct(Math.min(...drawdown(v)),2),pct(Math.min(...drawdown(rel)),2),fmt(Q.vol(Q.returns(v.slice((n-1)%S.period?1:0)))/Math.sqrt(S.period),2)+'%']
    }))}
    <p class="note even">${tr('用统一 SPY / BIL 组合检验评分。t 日收盘评分在 t+1 收盘调仓，权益权重为 50% 加分差的两倍，限制在 10%–90%。超额为两条净值的比值减 1。回撤按所选采样计算，降频可能遗漏日内或日间低点。','Identical SPY / BIL allocation rule for both scores. Rebalance at next close. Equity = 50% + twice score distance from 50, bounded at 10–90%. Excess uses wealth ratios. Coarser sampling can miss drawdowns.')}</p>`
}
function evidenceView(){
  const ev=D.evidence, ci=arr=>`<small>[${fmt(arr[0],4)}, ${fmt(arr[1],4)}]</small>`
  return `<div class="split wrap"><div><h3>${tr('收益预测与共同风险分开评估','Return and shared risk diagnostics')}</h3><small>${ev.first} – ${ev.last} · ${ev.n} ${tr('个样本外交易日','out-of-sample sessions')}</small></div>${btn('exportTests',icon('download')+tr('下载检验','Export tests'),'btn tiny')}</div>
    ${table(tr(['支柱','收益 HAC t','BH q','ΔLL · 90% 区间','残差相关降幅 · 90% 区间','正向分段','风险证据'],['Pillar','HAC t','BH q','ΔLL · 90% CI','Residual drop · 90% CI','Wins','Risk']),ev.tests.map((a,i)=>[ids[i],fmt(a.t,2),fmt(a.q,3),fmt(a.ll,4)+'<br>'+ci(a.llCI),fmt(a.residual,4)+'<br>'+ci(a.resCI),a.wins+' / 5',tag(a.risk?tr('通过','Pass'):tr('不足','Weak'),a.risk?'green':'')]))}
    <p class="note even">${tr('收益检验控制 SPY 的 20 日动量与波动。对七次检验做 BH 校正，q < 0.05 的支柱为','Next-day returns control for 20D momentum and volatility. BH q < 0.05 for')} ${ev.tests.filter(t=>t.q<.05).length} / 7 · ${tr('噪声通过风险检验','Risk passes for noise')} ${ev.noiseRisk} / 10</p>
    <details><summary>${tr('如何判定风险证据？','Joint screen details')}</summary><p>${tr('对十锚日收益使用 126 日同窗、零均值协方差。比较指数衰减基线与按支柱状态相似度再加权的次日高斯对数评分。另以 SPY 和 IEF 对其余八锚归因，加入支柱当日变化后，比较残差平均绝对相关。该诊断不能用于事前预测。两项改进的 90% 分块重抽区间下限都须大于零，且五段中至少四段对数评分改善。块长 10 日，重抽 500 次。','Ten-anchor 126D covariance forecasts compare EWMA against state-conditioned weights. Separate contemporaneous residual tests use SPY, IEF and changes in the candidate. Both 90% lower bounds must exceed zero, with positive likelihood gains in four of five blocks. 500 resamples with 10-day blocks.')}</p></details>`
}
function modal(){
  const el=$('modal')
  if(!S.dialog){el.close();return}
  const code=S.dialog==='code'
  el.innerHTML=`<div class="toolbar"><h2>${code?tr('本地组合配置码','Local portfolio code'):tr('历史对照与因子检验','Historical research')}</h2>${btn('dismiss',icon('close'),'close',`aria-label="${tr('关闭','Close')}"`)}</div>
  ${code?`<div class="stack"><p class="note">${tr('可复制代码备份组合。导入前校验标的和权重，总计须为 100%。','Copy for backup. Import checks tickers and weights totalling 100%.')}</p><textarea id="code" rows="6" aria-label="JSON">${esc(JSON.stringify(S.holdings))}</textarea><div id="codeMsg" class="red"></div><div class="wrap">${btn('import',tr('导入组合','Import'),'btn primary')}${btn('copy',tr('复制配置','Copy'))}</div></div>`:
    `<div class="toolbar">${seg('hist',tr(['评分对照','超额与回撤','因子检验'],['Scores','Excess & risk','Factor tests']),S.hist)}
    ${btn('exportHistory',icon('download')+tr('评分 CSV','Score CSV'),'btn tiny')}</div>${[seriesView,replayView,evidenceView][S.hist]()}`}`
  if(!el.open)el.showModal()
  el.append($('tip'))
}
function toast(msg){
  $('notice').textContent=msg;$('notice').hidden=false
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('notice').hidden=true,2400)
}
function exportFile(file,text,type='text/csv'){
  const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a')
  a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function record(){
  if(!Q.validate(S.holdings,D))return
  try{localStorage.setItem(storeKey,JSON.stringify(S.holdings))}catch{toast(tr('浏览器限制了本地保存','Local storage unavailable'))}
}
function render(){
  const tip=$('tip');tip.hidden=true;document.body.append(tip)
  plots={};serial=0
  header()
  const simulated=S.scenario>=0 && S.page!==1 && S.page!==2
  const alert=simulated?`<div class="toolbar callout"><div class="row">${icon('lab')}${tr('压力测试中','Simulating')} · ${scenarios()[S.scenario]||tr('自定义','Custom')}</div>${btn('reset',tr('返回当下','Reset'),'btn tiny')}</div>`:''
  const legacy=!adaptive()?`<div class="toolbar callout">${tr('固定阈值对照 · 独立假设','Fixed-rule control · research assumptions')}${btn('model:adaptive',tr('切回升级模型','Use adaptive model'),'btn tiny')}</div>`:''
  $('main').innerHTML=S.page>=6?Pro.page(S.page):legacy+alert+[overview,pathPage,strategiesPage,portfolioPage,dataPage,methods][S.page]()
  modal()
  const active=$('head').querySelector('.nav .on')
  if(active)active.parentElement.scrollLeft=active.offsetLeft-active.parentElement.offsetWidth/2+active.offsetWidth/2
}
function navigate(page){
  S.page=page;S.dialog='';Pro.route(page);window.scrollTo(0,0)
}
function choose(i){
  if(i===3) S.shock=current().x.slice()
  S.scenario=i
}
document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-act]')
  if(!button)return
  const [action,value]=button.dataset.act.split(':'), i=Number(value)
  switch(action){
    case 'page':if(i===2)S.category=0;navigate(i);break
    case 'data':S.tab=i;navigate(4);break
    case 'what':choose(3);navigate(1);break
    case 'scenario':choose(i);S.category=0;navigate(2);break
    case 'case':if(i===3&&S.page!==1)navigate(1);choose(i);break
    case 'reset':S.scenario=-1;S.shock=null;break
    case 'history':S.hist=i;S.dialog='history';break
    case 'code':S.dialog='code';break
    case 'copy':{
      $('code').select()
      try{await navigator.clipboard.writeText($('code').value);$('codeMsg').textContent=tr('配置已复制','Copied')}
      catch{$('codeMsg').textContent=tr('请复制已选内容','Copy the selected text')}
      return
    }
    case 'import':{
      let w
      try{w=JSON.parse($('code').value)}catch{}
      if(!w||Array.isArray(w)||typeof w!=='object'||!Q.validate(w,D)){
        $('codeMsg').textContent=tr('格式、标的或权重有误','Invalid format, ticker or weight');return
      }
      S.holdings=w;record();S.dialog='';break
    }
    case 'dismiss':S.dialog='';break
    case 'fan':case 'layers':S[action]=!S[action];break
    case 'model':case 'benchmark':S[action]=value;break
    case 'category':case 'tab':case 'pref':case 'lang':case 'track':case 'days':case 'hist':
    case 'view':case 'duration':case 'cost':case 'period':case 'portChart':S[action]=i;break
    case 'preset':S.holdings={...presets[i]};record();break
    case 'add':case 'inspect':
      if(!Object.hasOwn(S.holdings,value)) S.holdings[value]=0
      if(action==='inspect')navigate(3)
      record();break
    case 'remove':delete S.holdings[value];record();break
    case 'clear':S.holdings={};try{localStorage.removeItem(storeKey)}catch{}break
    case 'balance':{
      const cash=100-weightTotal()+(S.holdings.CASH||0)
      if(!Number.isFinite(cash)||cash<0||cash>100){toast(tr('请先降低其他持仓权重','Reduce other weights first'));return}
      S.holdings.CASH=+cash.toFixed(6);record();break
    }
    case 'normalize':{
      if(!(weightTotal()>0)||Object.values(S.holdings).some(v=>v<0)){toast(tr('请先输入非负权重','Enter nonnegative weights first'));return}
      const targets=rounded(Object.values(S.holdings),10000)
      Object.keys(S.holdings).forEach((k,i)=>S.holdings[k]=targets[i]/100);record();break
    }
    case 'useParity':{
      const w=plans(current())[0];S.holdings=Object.fromEntries(['SPY','IEF','GLD','CASH'].map((k,i)=>[k,w[i]]));record();navigate(3);break
    }
    case 'exportSource':return exportFile('sources-'+asof+'.json',JSON.stringify(D.source,null,2),'application/json')
    case 'exportTests':return exportFile('factor-tests-'+asof+'.json',JSON.stringify({...D.evidence,ids},null,2),'application/json')
    case 'exportHistory':return exportFile('scores-'+S.model+'-'+asof+'.csv',[
      ['date','score','macro','tape','brakes',...ids,...ids.map(x=>'weight_'+x),'SPY_adj','QQQ_adj'].join(','),
      ...hs().map((a,i)=>[D.dates[i],a.total,a.macro,a.tape,a.count,...a.p,...a.w,D.prices.SPY[i],D.prices.QQQ[i]].join(','))
    ].join('\n'))
    default:if(!Pro.action(action,value))return
  }
  render()
})
$('modal').addEventListener('cancel',()=>{S.dialog='';document.body.append($('tip'));$('tip').hidden=true})
$('modal').addEventListener('click',e=>{
  if(e.target!==$('modal'))return
  const r=e.target.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){S.dialog='';render()}
})
document.addEventListener('input',e=>{
  const el=e.target
  if(el.id==='probe'){
    S.probe=el.valueAsNumber
    $('probeDate').textContent=D.dates[S.probe]
    $('probeOutput').innerHTML=probeView()
  }
  if(el.dataset.slider!==undefined){
    const i=+el.dataset.slider
    S.shock[i]=el.valueAsNumber
    $('v'+i).textContent=fmt(S.shock[i],i<2?2:i<4?1:0)+units[i]
    $('stressResult').innerHTML=stressResult();$('caseBar').innerHTML=scenarioBar()
  }
  if(el.dataset.weight){
    S.holdings[el.dataset.weight]=el.valueAsNumber
    $('sumWeights').textContent=fmt(weightTotal(),2)+'%'
    $('sumWeights').className='metric '+(Q.validate(S.holdings,D)?'green':'red')
    $('portOut').innerHTML=portResult();record()
  }
  if(el.id==='search'){S.keyword=el.value;$('assetList').innerHTML=assetList()}
  if(el.id==='group'){S.assetGroup=+el.value;$('assetList').innerHTML=assetList()}
})
document.addEventListener('pointermove',e=>{
  const svg=e.target.closest('[data-plot]'),tip=$('tip')
  if(!svg){tip.hidden=true;return}
  const a=plots[svg.dataset.plot],box=svg.getBoundingClientRect()
  const j=Math.round(clamp(((e.clientX-box.left)/box.width*a.width-a.pad)/a.w,0,1)*(a.dates.length-1))
  const x=a.pad+j*a.w/(a.dates.length-1)
  svg.querySelector('.guide').setAttribute('transform','translate('+x+' 0)')
  tip.innerHTML=`<strong>${a.dates[j]}</strong>`+a.lines.map(l=>{
    const v=l.v[j-(l.offset||0)]
    return Number.isFinite(v)?`<div class="${l.c}">${l.name} &nbsp; ${fmt(v,2)}</div>`:''
  }).join('')
  tip.hidden=false;tip.style.left=Math.max(5,Math.min(innerWidth-tip.offsetWidth-8,e.clientX+15))+'px'
  tip.style.top=Math.max(5,Math.min(innerHeight-tip.offsetHeight-8,e.clientY+15))+'px'
})
sky()
Pro.init()
Practice.init()
render()

// A new snapshot is ready on the server. Keep an open simulation intact until confirmed.
if(hosted){
  let pending=false, checkedAt=0
  async function checkForClose(){
    if(pending||document.hidden||Date.now()-checkedAt<60000) return
    checkedAt=Date.now()
    try {
      const r=await fetch('/api/status',{cache:'no-store',redirect:'error'})
      if(!r.ok)return
      const state=await r.json()
      if(!state.persisted || !/^\d{4}-\d{2}-\d{2}$/.test(state.asOf))return
      Pro.setStatus(state)
      if(state.asOf<asof || (state.asOf===asof && D.generated===state.generated))return
      const action=document.createElement('button')
      action.id='newClose'
      action.className='btn'
      action.textContent=state.asOf+tr(' · 收盘数据已更新，点击刷新',' · New close available. Refresh')
      action.onclick=()=>location.reload()
      document.body.append(action)
      pending=true
    } catch { /* The loaded snapshot stays usable during an outage. */ }
  }
  document.addEventListener('visibilitychange',checkForClose)
  setInterval(checkForClose,10*60*1000)
  checkForClose()
}
