'use strict'
const Pro=(()=>{
  let hour=globalThis.POLARIS_HOUR||null, failed=false, digitalStatus=null, marketStatus=null, previous=null
  const p={sym:'BTC',span:168,week:'2026-12-04',reveal:1,limit:5,asset:'SPY',cost:5,
    bench:'avg',omit:-1,brakes:1,n:0,curve:0,idx:-1,shock:null,pillar:6,sourceIndex:3}
  const keys=['overview','paths','strategies','portfolio','data','notes','digital','lab','audit','execution','blind','validation']
  const money=n=>Number.isFinite(n)?'$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'—'
  const hkt=t=>new Date(+new Date(t)+28800000).toISOString().slice(0,16).replace('T',' ')
  const pctN=(x,n=2)=>Number.isFinite(x)?fmt(x,n)+'%':'—'
  const diff=(x,n=2)=>Number.isFinite(x)?`<b class="${color(x)}">${sign(x,n)}</b>`:'—'
  const select=(key,label,values,selected)=>`<label class="pControl"><span>${label}</span><select data-pro="${key}">${values.map(([value,name])=>`<option value="${value}" ${value===selected?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`
  const field=(label,value,note,c='')=>metric(label,value,note,c)
  const group=(a,k)=>a.map((v,i)=>[i,k?k[i]+' · '+v:v])
  const actionLink=(id,label)=>btn(id,label,'btn tiny')
  const download=(what)=>btn('pSave:'+what,icon('download')+tr('导出底稿','Export'),'btn tiny')
  const activeIdx=()=>p.idx===-1?end:p.idx
  const seen=()=>hour&&Date.now()-hour.asOf<7200000&&!failed
  const riskTag=x=>tag(x===null?tr('无数据','No data'):x?tr('已触发','Triggered'):tr('未触发','Clear'),x===null?'dim':x?'red':'green')
  function mast(){
    const a=hour&&Research.hourly(hour,'BTC')
    return `<section class="researchBar">
      ${btn('page:11',icon('grid')+`<b>${tr('升级验证','Validation')}</b><span>${tr('V5 与 V6 同期对照','Compare V5 and V6')}</span>`,'portal vportal')}
      ${btn('page:6',icon('wave')+`<b>${tr('数字资产风险','Digital risk')}</b><span>${a?'BTC '+money(a.now)+'　'+pct(a.d1,2):'BTC / ETH'}</span>`,'portal')}
      ${btn('page:7',icon('lab')+`<b>${tr('信号实验室','Signal lab')}</b><span>${tr('对照回测与剔除检验','Matched backtests')}</span>`,'portal')}
      ${btn('page:8',icon('shield')+`<b>${tr('信号审计','Signal audit')}</b><span>${tr('追溯与反事实','Trace & replay')}</span>`,'portal')}
      ${btn('page:9',icon('sliders')+`<b>${tr('执行模拟','Execution')}</b><span>${tr('盘口深度与成交成本','Depth & fill cost')}</span>`,'portal')}
      ${btn('page:10',icon('clock')+`<b>${tr('历史盲测','Blind test')}</b><span>${tr('先决策，再看走势','Decide, then reveal')}</span>`,'portal')}
    </section>`
  }
  function digitalPage(){
    if(!hour)return title(tr('数字资产风险','Digital asset risk'),failed?tr('行情读取失败，可重试。','Snapshot unavailable. Retry.'):tr('正在校验站点小时快照…','Verifying hourly data…'),actionLink('pFetch',tr('重新读取','Reload')))
    const s=p.sym,a=Research.hourly(hour,s)
    const m=last(hs()).macro, positive=m>=50, up=a.d7>=0
    const regime=tr(['同步承压','数字资产走强','数字资产走弱','同步走强'],['Both weak','Digital leads','Digital lags','Both strong'])[Number(positive)*2+Number(up)]
    const ticks=range(p.span+1).map(i=>hkt(hour.asOf-(p.span-i)*3600000).slice(5))
    const path=k=>rebased(hour.price[k].slice(-p.span-1)).map(x=>x-100)
    const w=Object.values(hour.extra).filter(v=>v.unavailable).length
    const status=!hosted?tr('离线快照','Offline'):!seen()?tr('快照延迟','Delayed'):w?tr('部分缺数','Partial'):tr('整点已核验','Hour verified')
    const hh=x=>hour.extra[x]?.time?hkt(hour.extra[x].time).slice(5):tr('本次缺失','Unavailable')
    const ruleNames=tr(['24 小时跌幅 ≥ 5%','7 日最大回撤幅度 ≥ 10%','上涨币种 ≤ 25%','DVOL ≥ 80'],['24h loss ≥ 5%','7d drawdown ≥ 10%','Advancers ≤ 25%','DVOL ≥ 80'])
    const values=[pct(a.d1,2),pct(a.dd,2),pctN(a.pct,1),fmt(a.vol,2)]
    const links=Object.entries(hour.extra).map(([k,v])=>[`<a href="${esc(v.url)}" rel="noreferrer" target="_blank">${esc(k)}</a>`,v.time?hkt(v.time):'—',v.retrieved?hkt(v.retrieved):'—',v.sha256?esc(v.sha256.slice(0,12)):tr('未通过校验','Unavailable')])
    for(const k of ['BTC','ETH']){
      const part=last(hour.parts[k])
      links.unshift([`<a href="${esc(part.url)}" rel="noreferrer" target="_blank">${k}USD · 1h</a>`,hkt(part.end),hkt(part.retrieved),part.sha256.slice(0,12)])
    }
    return `${title(tr('数字资产风险','Digital asset risk'),`HashKey HK · ${tr('整点收盘','Hourly close')} ${hkt(hour.asOf)} HKT　·　${tr('美股收盘','US close')} ${asof}`,
      `<div class="wrap">${tag(status,seen()&&hosted&&!w?'green':'gold')}${seg('pSym',['BTC','ETH'],s,['BTC','ETH'])}${download('hour')}</div>`)}
      <div class="stack">
      ${hosted&&!seen()?`<div class="callout split wrap">${tr('当前为上次可读快照，部分数据可能过期。','Showing an older snapshot.')}${actionLink('pFetch',tr('重新读取','Reload'))}</div>`:''}
      <section class="grid cols4 kpi">
        ${field(s+' / USD',money(a.now),'24h　'+pct(a.d1,2),color(a.d1))}
        ${field(tr('7 日实现波动率','7d realized vol'),pctN(a.rv,1),tr('按 365 × 24 年化','Annualized · 24 × 365'))}
        ${field(tr('7 日最大回撤','7d max drawdown'),pctN(a.dd),tr('小时收盘路径','Hourly closes'),'red')}
        ${field(tr('宏观与数字资产','Macro × digital'),regime,tr('宏观分','Macro')+' '+fmt(m)+'　/　7d '+pct(a.d7),'gold')}
      </section>
      <section class="grid mainSplit">
        <article class="card">
          <div class="split wrap"><h2>${tr('现货累计涨跌幅','Spot returns')} · %</h2>${seg('pSpan',['24h','7D','30D'],p.span,[24,168,720])}</div>
          ${plot([{v:path(s),name:s,c:'gold'},{v:path(s==='BTC'?'ETH':'BTC'),name:s==='BTC'?'ETH':'BTC',c:'blue'}],ticks,{height:252,width:830,dp:2})}
          <p class="note">${tr('宏观分以 50 为界，数字资产方向按所选币种近 7 日收益正负划分。两个市场按各自的更新时间展示。','Macro above or below 50 vs the sign of the selected 7d return. Markets use separate clocks.')}</p>
        </article>
        <aside class="card">
          <div class="split wrap"><h2>${tr('风险观察','Risk watch')}</h2>${tag(a.count+' / '+a.risk.filter(x=>x!==null).length,a.count?'red':'green')}</div>
          <div class="stack tight even">${ruleNames.map((x,i)=>`<div class="riskRow"><span>${x}</span><b class="num">${values[i]}</b>${riskTag(a.risk[i])}</div>`).join('')}</div>
          <div class="rule">${line(tr('美股独立预警','US flags'),last(hs()).count+' / 4','gold')}
          <small>${tr('阈值用于监测已发生的风险。两组预警独立计算，不合并为买卖建议。','Descriptive triggers only. Digital and US flags are independent.')}</small></div>
          <div class="wrap even">${actionLink('deskBook:'+s,s+' · '+tr('试算执行成本','Test execution'))}${actionLink('deskReplay:'+s,s+' · '+tr('周末盲测','Weekend replay'))}</div>
        </aside>
      </section>
      <section class="grid cols3">
        <article class="card"><h2>${tr('杠杆与期现','Leverage & basis')}</h2>
          ${line(tr('8 小时资金费率','8h funding'),pct(a.perp?.funding,4))}
          ${line(tr('永续未平仓 · 百万美元','Perpetual OI · $m'),fmt(a.perp?.oi,2))}
          ${line(tr('期现基差','Futures basis'),pct(a.future?.basis,3))}
          ${line(tr('基差单利年化','Annualized basis'),pct(a.future?.annual,2))}
          <small>Deribit · ${esc(a.future?.name||'—')} · ${hh(s+'_perp')} HKT</small></article>
        <article class="card"><h2>${tr('波动率与偏斜','Volatility & skew')}</h2>
          ${line('DVOL',fmt(a.vol,2))}
          ${line(tr('虚值看跌 IV','OTM put IV'),pctN(a.opt?.put.iv))}
          ${line(tr('虚值看涨 IV','OTM call IV'),pctN(a.opt?.call.iv))}
          ${line(tr('看跌减看涨 · 波动率点','Put − call · vol pts'),sign(a.opt?.skew,2))}
          <small class="break">${esc(a.opt?.put.contract||'—')} / ${esc(a.opt?.call.contract||'—')}</small></article>
        <article class="card"><h2>${tr('资金与市场广度','Liquidity & breadth')}</h2>
          ${line(tr('美元稳定币流通市值 · 十亿美元','USD stablecoins · $bn'),fmt(a.stable?.bn,2))}
          ${line(tr('近 7 日变化','7d change'),pct(a.stable?.week,2))}
          ${line(tr('24h 上涨币种','24h advancers'),a.breadth?a.positive+' / '+Object.keys(a.breadth).length:'—')}
          ${line(tr('市场广度','Breadth'),pctN(a.pct,1))}
          <small>DefiLlama · ${hh('stable')} HKT<br>HashKey HK · ${hh('breadth')} HKT</small></article>
      </section>
      <details class="card"><summary>${tr('市场广度成分与数据来源','Breadth constituents & sources')}</summary>
        <div class="chips even">${Object.entries(a.breadth||{}).sort((a,b)=>b[1]-a[1]).map(([k,v])=>tag(esc(k)+' '+pct(v),color(v))).join('')}</div>
        <p class="note even">${tr('广度取有成交的美元现货对，排除已识别的稳定币。Deribit 选择 14–65 天内最接近 30 天的期限，期货标记价相对估计交割价计算基差。偏斜为最接近远期价 90% 与 110% 行权价的看跌、看涨标记 IV 之差。缺失来源不补零。','Breadth uses traded USD spot pairs excluding known stablecoins. Deribit contracts use the tenor closest to 30 days within 14–65 days. Basis uses estimated delivery price. Skew compares marked IV near 90% and 110% of forward. No zero filling.')}</p>
        ${table(tr(['序列','观测时间 HKT','抓取时间 HKT','摘要'],['Source','Observed HKT','Retrieved HKT','SHA-256']),links)}
      </details>
      ${weekendPage()}
      ${Compare.risk(Validation.weekends(D,hour,p.sym,p.limit,historyByMode.adaptive),{day:p.week})}
      </div>`
  }
  function weekendPage(){
    const windows=Research.weekends(hour,p.sym)
    const item=windows.find(x=>x.day===p.week)||last(windows)
    const threshold=p.limit
    const hits=windows.filter(v=>v.low<=-threshold), back=hits.filter(v=>v.end>-threshold)
    const labels=item.curve.map((_,i)=>hkt(item.t+i*3600000).slice(5))
    const prior=windows.map(v=>[D.dates.indexOf(v.day),v]).filter(([i])=>i>0)
    const events=prior.filter(([,v])=>v.low<=-threshold)
    const flagged=events.filter(([i])=>historyByMode.adaptive[i-1].count>0)
    const lines=p.reveal?[{v:item.curve,c:'gold',name:p.sym+' / USD'}]:[]
    lines.push({v:labels.map(()=>-threshold),c:'red',dash:true,name:tr('观察线','Threshold')})
    return `<article class="card stack">
      <div class="split wrap"><div><h2>${tr('周末风险回放','Weekend replay')} · ${p.sym}</h2><small>${tr('美股周五实际收盘至周一美东 09:00，剔除长周末','Friday US close to Monday 09:00 ET, excluding long weekends')}</small></div>
      <div class="wrap">${select('week',tr('周五','Friday'),windows.slice().reverse().map(v=>[v.day,v.day]),item.day)}${seg('pLimit',['−3%','−5%','−10%'],p.limit,[3,5,10])}${seg('pReveal',tr(['只看首尾','逐小时'],['Endpoints','Hourly']),p.reveal)}</div></div>
      <div class="grid cols4">
      ${field(tr('周一开盘前','Monday pre-open'),pct(item.end,2),hkt(item.u)+' HKT',color(item.end))}
      ${field(tr('相对起点最低收益','Low vs start'),p.reveal?pct(item.low,2):'?',p.reveal?hkt(item.at)+' HKT':tr('期间是否触线？','Threshold crossed?'),'red')}
      ${field(tr('小时路径最大回撤','Path drawdown'),p.reveal?pct(item.dd,2):'?',tr('按先峰后谷','Peak to trough'))}
      ${field(tr('触线周末','Weekends crossing'),hits.length+' / '+windows.length,tr('周一已收复','Recovered by Monday')+' '+back.length,'gold')}</div>
      ${p.reveal?plot(lines,labels,{width:1160,height:228}):`<p class="callout">${tr('周五以 100 为起点，周一为','Friday starts at 100. Monday ends at')} ${fmt(100+item.end,2)}${tr('。仅凭终点能排除期间曾触线吗？',' — can the endpoints rule out a breach?')}</p>`}
      <p class="note">${tr('以周五之前一个交易日任一美股预警亮灯作事前标记，覆盖','Prior-session US flags preceded')} ${flagged.length} / ${events.length} ${tr('个触线周末。能对齐宏观记录的窗口为','breaches. Matched weekends')} ${prior.length} / ${windows.length}。${tr('仅为历史迁移检验，整点之间的最低成交价未纳入。','Exploratory transfer only. Intrahour lows are excluded.')}</p>
    </article>`
  }
  function runLab(){
    return Research.lab(D,{asset:p.asset,n:p.n,cost:p.cost,omit:p.omit,brakes:p.brakes===1,mode:S.model,bench:p.bench})
  }
  const pp=()=>tr(' 个百分点',' pp')
  function laboratory(){
    const a=runLab(), x=a.dyn, y=a.ref
    const benchmarks=tr(['等平均仓位','等年化波动','固定 50%','完整七支柱'],['Matched exposure','Matched volatility','Fixed 50%','All pillars'])
    const benchValues=['avg','vol','half','full'], label=benchmarks[benchValues.indexOf(p.bench)]
    const c=p.curve,values=v=>c===0?v.wealth:c===1?v.dd:v.allocations.map(w=>w*100)
    const row=(name,v)=>[name,pct(v.ret,2),pctN(v.trough),pctN(v.annual),pctN(v.avg),fmt(v.turnover,2)+'×',a.dates[v.low]]
    const profile=p.omit<0?tr('完整模型','All pillars'):tr('移除 ','Drop ')+ids[p.omit]
    return `${title(tr('信号实验室','Signal lab'),`${a.dates[0]} — ${asof}　·　${a.dates.length} ${tr('个收盘点','closes')}　·　${tr('研究回放','Historical simulation')}`,
      `<div class="wrap">${seg('model',tr(['升级模型','固定阈值'],['Adaptive','Fixed rules']),S.model,['adaptive','fixed'])}${download('lab')}</div>`)}
      <div class="stack">
        <article class="card wrap labFilters">
          ${select('asset',tr('风险资产','Risk asset'),['SPY','QQQ','IBIT','ETHA','GLD','IEF','SOXX'].map(k=>[k,k+' / BIL']),p.asset)}
          ${select('bench',tr('对照','Benchmark'),benchValues.map((k,i)=>[k,benchmarks[i]]),p.bench)}
          ${select('omit',tr('评分支柱','Score pillars'),[[-1,tr('全部保留','All')],...group(pillars(),ids).map(([i,s])=>[i,tr('移除 ','Drop ')+s])],p.omit)}
          ${select('brakes',tr('预警乘数','Brakes'),[[1,tr('启用','On')],[0,tr('关闭','Off')]],p.brakes)}
          ${select('n',tr('观察区间','Window'),[[0,tr('全部','Full')],[252,'252D'],[126,'126D'],[66,'66D']],p.n)}
          <label class="pControl"><span>${tr('单边成本','One-way cost')} · bp</span><input type="number" min="0" max="200" step="0.5" data-pro="cost" value="${p.cost}"></label>
          ${actionLink('pDefault',tr('还原','Reset'))}
        </article>
        ${Compare.labPanel(p)}
        <div class="split wrap"><h2>${tr('V5 自定义实验','V5 custom study')}</h2><small>${tr('等仓位、等波动仅用于事后归因。','Exposure and volatility matching use hindsight.')}</small></div>
        <section class="grid cols4 kpi">
          ${field(tr('累计收益差','Return gap'),sign(a.gap,2)+pp(),p.asset+' · '+label,color(a.gap))}
          ${field(tr('回撤改善','Drawdown improvement'),sign(a.ddGap,2)+pp(),tr('正值表示回撤减轻','Positive means smaller loss'),color(a.ddGap))}
          ${field(tr('实际年化波动','Realized volatility'),pctN(x.annual),tr('对照 ','Control ')+pctN(y.annual))}
          ${field(tr('日均超额 90% 区间','90% daily excess interval'),fmt(100*a.ci[0],2)+' ~ '+fmt(100*a.ci[1],2)+' bp',a.ci[0]<=0&&a.ci[1]>=0?tr('区间含零，优势未确认','Spans zero · inconclusive'):tr('探索性估计','Exploratory'), 'gold')}
        </section>
        <section class="grid mainSplit">
          <article class="card">
            <div class="split wrap"><h2>${profile} · ${p.asset}</h2>${seg('pCurve',tr(['净值','回撤 %','仓位 %'],['Wealth','Drawdown %','Weight %']),c)}</div>
            ${plot([{v:values(x),name:profile,c:'gold'},{v:values(y),name:label,c:'blue',dash:true}],a.dates,{width:800,height:250,long:a.dates.length>252})}
          </article>
          <article class="card"><h2>${tr('成本敏感性','Cost sensitivity')}</h2>
            <small>${tr('相同持仓路径，不同费用下的累计收益差','Total return gap at alternative fees')} · pp</small>
            <div class="even">${a.fees.map(f=>`<div class="feeRow"><span>${f.fee} bp</span><div><i style="width:${Math.abs(f.gap)*49/Math.max(.0001,...a.fees.map(t=>Math.abs(t.gap)))}%;${f.gap<0?'right':'left'}:50%;background:var(--${color(f.gap)})"></i></div>${diff(f.gap)}</div>`).join('')}</div>
            <div class="rule">${tr('按前 20 日波动分组的日均超额','Mean daily excess by prior 20d volatility')}
            ${a.regime.map((g,i)=>line((i?'≥ 20%':'< 20%')+'　·　'+g.n+'D',g.n?sign(g.delta*100,2,' bp'):'—',g.n?color(g.delta):'dim')).join('')}</div>
          </article>
        </section>
        <article class="card">
          ${table(tr(['组合','累计收益','最大回撤','年化波动','平均仓位','单边换手','回撤谷底'],['Portfolio','Return','Drawdown','Volatility','Avg weight','Turnover','Trough']),[row(profile,x),row(label,y)])}
          <p class="note even">${tr('信号在下一交易日收盘调仓，随后才计入风险资产收益。BIL 代替现金，按漂移后的单边换手收费，计入首笔建仓。等平均仓位、等波动率对照使用全段事后匹配，仅作归因。20 日分块配对重抽 1,000 次，区间未校正多重比较。','Next-close execution. BIL proxies cash. One-way cost on drifted turnover including opening trade. Full-period matches are retrospective controls only. Paired 20-day blocks, 1,000 draws, unadjusted intervals.')}</p>
        </article>
        <article class="card">
          <div class="split wrap"><h2>${tr('逐个移除支柱','Leave-one-pillar-out')}</h2>${actionLink('pOmit:-1',tr('恢复全部','Restore all'))}</div>
          <p class="note even">${tr('保留相同预警规则，移除该支柱并重算其余六项的相关惩罚和权重。贡献为完整模型减剔除后的结果，正值表示该支柱在本段样本有帮助。','Hold risk rules fixed. Recompute six-pillar penalties and weights. Positive contributions favor the complete model.')}</p>
          ${table(tr(['支柱','移除后收益','移除后回撤','收益贡献 · pp','回撤改善 · pp','实验'],['Pillar','Excl. return','Excl. drawdown','Return gain · pp','Risk gain · pp','Compare']),a.without.map(z=>[ids[z.i]+'　'+pillars()[z.i],pct(z.ret,2),pctN(z.dd),diff(z.change),diff(z.protection),actionLink('pOmit:'+z.i,z.i===p.omit?tr('已移除','Selected'):tr('对照','Compare'))]))}
        </article>
        <div class="split wrap"><span class="note">${tr('现有成分与修订版历史。IBIT 和 ETHA 为上市产品，结果不代表现货收益。','Current universe and revised data. IBIT and ETHA are listed instruments, distinct from spot.')}</span>
        ${actionLink('history:2',tr('查看样本外因子检验','Out-of-sample factor tests'))}</div>
      </div>`
  }
  const dependencies=[
    ['WALCL DTS WDTGAL RRPONTSYD WRESBAL SOFR IORB TOTLL DFII10','WRESBAL','DFII10','UUP'],
    ['BAMLH0A0HYM2','BAMLC0A0CM','HYG IEF','KRE SPY'],
    ['CPER GLD','XLY XLP','IWM SPY','TOTLL'],['FXY','DGS10','T10Y2Y','EEM SPY'],
    ['*','*','*','RSP SPY'],['SPY','QQQ','SOXX','IEF'],['VIX','COR1M','VIX VIX3M','SKEW']
  ]
  function auditRun(){
    const i=activeIdx()
    return Research.inspect(D,hs(),i,p.shock,S.model)
  }
  const missingTrace=()=>title(tr('数据校验中','Awaiting validated data'),tr('当前为旧版数据，详细底稿将在新快照写入后可用。','The active snapshot predates the audit schema.'))
  function inspector(){
    const i=activeIdx(), r=D.rows[i], a=auditRun(), l=r.limit
    const sources=['DGS10','UUP','VIX','COR1M','BAMLH0A0HYM2','^GSPC']
    const increment=[.01,.1,.1,.1,1,1], x=a.after.x
    const selectDate=select('idx',tr('观察日','Session'),D.dates.map((v,j)=>[j,v]).reverse(),i)
    const presets=`<div class="wrap">${actionLink('pYesterday',tr('上一日','Previous'))}${selectDate}${actionLink('pTomorrow',tr('下一日','Next'))}${actionLink('pToday',tr('最新','Latest'))}</div>`
    const aRow=(j)=>`<label class="auditField"><span>${sliders()[j]} · ${sources[j]}</span><input aria-label="${sliders()[j]}" type="number" data-pro="shock" data-index="${j}" min="${j===1||j===0?-25:0}" max="${[30,100,250,100,5000,200000][j]}" step="${increment[j]}" value="${fmt(x[j],j===4?0:3)}">
      <small>${tr('原值','Base')} ${fmt(r.x[j],j===4?0:3)}${units[j]}<br>${tr('观测','Observed')} ${D.trace.observed[sources[j]]?.[i]||D.dates[i]}</small></label>`
    const pg=p.pillar, original=a.base, s=a.after
    const data=dependencies[pg].flatMap(item=>item==='*'?Object.keys(D.assets).filter(k=>!['大宗金属','债汇加密'].includes(D.assets[k][1])&&k!=='ALLW'):item.split(' '))
    const rules=[
      adaptive()?`10Y > ${fmt(l[1],2)}% ∧ Δ20 > 20bp`:'10Y > 5.10%',
      adaptive()?`HY > ${fmt(l[4])}bp ∧ Δ20 > 25bp`:'HY > 400bp',
      'VIX > 25 ∧ COR1M > 20'+(adaptive()?` ∨ VIX > ${fmt(l[2])} ∧ COR1M > ${fmt(l[3])}`:''),
      `SPX < ${fmt(l[5])} ∧ min(MA50/200 gap) < 0`
    ]
    const rulesAt=[fmt(x[0],2)+'% / '+sign((x[0]-l[6])*100,1,'bp'),fmt(x[4])+' / '+sign(x[4]-l[7],1,'bp'),fmt(x[2],2)+' / '+fmt(x[3],2),fmt(x[5])+' / '+pct(l[8])]
    if(pg===5)data.push("^GSPC")
    const priceValue=k=>D.trace.values[k]?.[i]??D.prices[k]?.[i]??(k==='^GSPC'?r.x[5]:null)
    const treatment=tr([
      ['100 − DLI','历史分位','反向分位','反向分位'],['反向分位','反向分位','20 日动量分位','20 日动量分位'],
      ['20 日动量分位','20 日动量分位','20 日动量分位','63 日增速分位'],['反向分位','反向分位','历史分位','20 日动量分位'],
      ['有效占比','有效占比','有效占比','20 日动量分位'],Array(4).fill('均线与分位'),Array(4).fill('反向分位')
    ],[
      ['100 − DLI','Rank','Inverse rank','Inverse rank'],['Inverse rank','Inverse rank','20d rank','20d rank'],
      ['20d rank','20d rank','20d rank','63d growth rank'],['Inverse rank','Inverse rank','Rank','20d rank'],
      ['Breadth','Breadth','Breadth','20d rank'],Array(4).fill('MA & ranks'),Array(4).fill('Inverse rank')
    ])
    const showProb=probs=>probs?pctN(probs[1]*100):'—'
    return `${title(tr('信号审计','Signal audit'),tr('从原始观测追到组合约束，修改输入进行单日反事实检验。','Trace data to the portfolio constraint and test a different input.'),download('audit'))}
    <div class="stack">
      <div class="split wrap">${presets}${seg('model',tr(['升级模型','固定规则'],['Adaptive','Fixed']),S.model,['adaptive','fixed'])}</div>
      <article class="card">
        <div class="split wrap"><h2>${tr('六项观测','Six observations')}</h2><div class="wrap">
          ${tag(p.shock?tr('本地假设','Local scenario'):tr('原始观测','Observed'),p.shock?'gold':'green')}
          ${actionLink('pExample',tr('重演 COR1M 分歧','Replay COR1M case'))}
          ${actionLink('pClear',tr('重置输入','Reset inputs'))}
        </div></div>
        ${p.shock&&a.date==='2026-12-15'&&p.shock[3]===7.6?`<div class="callout even">${tr('案例将 COR1M 改为参考网站当时显示的 7.60。Cboe 同日收盘为 27.37，原站取样时点待核实。','Replay uses the reference display of 7.60 versus the Cboe close of 27.37. The reference timestamp is unconfirmed.')}</div>`:''}
        <div class="auditInputs even">${range(6).map(aRow).join('')}</div>
        <p class="note even">${tr('回车或移出输入框生效。采用所选日前最多 252 个有效观测的分位分布，固定历史相关性与其余输入。SPX 冲击对技术分使用局部近似。模拟仅在当前浏览器生效。','Press Enter or leave a field to apply. Uses the preceding 252 sessions with historical correlations held fixed. SPX technical response is a local approximation. Simulations stay in the browser.')}</p>
      </article>
      ${Compare.audit(adaptive()?a:Research.inspect(D,historyByMode.adaptive,i,p.shock))}
      <div class="grid cols4 kpi">
        ${metric(tr('预警数量','Flags'),original.count+' → '+s.count,tr('风险乘数','Multiplier')+' × '+fmt(s.multiplier,3),s.count?'red':'green')}
        ${metric(tr('综合评分','Score'),fmt(original.total,2)+' → '+fmt(s.total,2),tr('乘数前','Pre-brake')+' '+fmt(s.raw,2),'gold')}
        ${metric(tr('10 日跌幅 ≥ 2% 的概率','10d loss ≥ 2%'),showProb(a.original)+' → '+showProb(a.probabilities),a.probabilities?'SPY · '+tr('近邻估计','K-nearest estimate'):tr('不足 252 日','Warm-up'))}
        ${metric(tr('模拟 SPY 仓位','SPY target'),pctN(a.beforeTarget*100,1)+' → '+pctN(a.target*100,1),a.target===.1?tr('触及 10% 下限','10% floor'):a.target===.9?tr('触及 90% 上限','90% cap'):tr('下次收盘调仓','Next close'),'blue')}
      </div>
      <article class="card"><h2>${tr('预警判定','Risk rules')}</h2>
        ${table(tr(['规则','门槛','情景值','原始','修改后'],['Rule','Threshold','Inputs','Base','Scenario']),rules.map((rule,j)=>[flagNames()[j],rule,rulesAt[j],riskTag(original.flags[j]),riskTag(s.flags[j])]))}
        <p class="note">${tr('SPY 仓位取 50% 加评分偏离 50 的两倍百分点，限制在 10% 至 90%。预警改变不一定引起调仓。','SPY target is 50% plus twice the score gap from 50, bounded at 10–90%. A flag may change without a trade.')}</p>
      </article>
      <section class="grid">
        <article class="card">
          <h2>${tr('支柱贡献','Pillar contributions')}</h2>
          ${table(tr(['点击展开','原分','新分','新权重','加权分'],['Inspect','Base','New','Weight','Points']),ids.map((k,j)=>[btn('pPillar:'+j,k+' '+pillars()[j],pg===j?'link gold':'link'),fmt(original.p[j]),fmt(s.p[j]),pctN(100*s.w[j],1),fmt(s.p[j]*s.w[j],2)]))}
          ${line(tr('合计 × 风险乘数','Sum × multiplier'),fmt(s.raw,2)+' × '+fmt(s.multiplier,3)+' = '+fmt(s.total,2),'gold')}
        </article>
        <article class="card">
          <h2>${ids[pg]} · ${pillars()[pg]}</h2>
          ${table(tr(['指标','观测值','转换','原分','新分'],['Metric','Observed','Mapping','Base','New']),labels()[pg].map((k,j)=>[k,fmt(D.trace.inputs[i][4*pg+j],3),treatment[pg][j],fmt(original.f[pg][j]),fmt(s.f[pg][j])]))}
          <div class="rule">
          ${line(tr('强度 / 五日变化项','Strength / speed'),fmt(s.e[pg],3)+' / '+fmt(s.v[pg],3))}
          ${line(tr('关联度 / 重复度','Linkage / redundancy'),fmt(r.r[pg],3)+' / '+fmt(r.dup[pg],3))}
          ${line(tr('日历项 / 权重','Calendar / weight'),fmt(s.c[pg],3)+' / '+pctN(s.w[pg]*100,2))}
          <p class="note even">${tr('每项支柱取有效子分均值。复合指标的观测值为计算后的输入，技术面列示复权价格。','Pillars average valid subscores. Derived indicators show their transformed values. Technical inputs use adjusted prices.')}</p>
          </div>
        </article>
      </section>
      <article class="card">
        <div class="split wrap"><h2>${tr('来源与版本','Sources & revision')} · ${ids[pg]}</h2>${tag(i===end?tr('当前快照','Active snapshot'):tr('历史重建','Reconstructed'))}</div>
        ${table(tr(['来源','观测日','原值 / 复权价','假设滞后','采集时间 HKT','SHA-256'],['Source','Observed','Input / adj.','Lag','Fetched HKT','Digest']),[...new Set(data)].map(k=>{
          const m=D.source[k]
          return [`<a href="${esc(m.url)}" target="_blank" rel="noreferrer">${k}${i===end&&m.quote?' *':''}</a>`,D.trace.observed[k]?.[i]||(priceValue(k)!=null?D.dates[i]:'—'),fmt(priceValue(k),4),m.lag==null?'—':m.lag+'D',hkt(m.retrieved),`<small title="${m.sha256}">${m.sha256.slice(0,12)}</small>`]
        }))}
        <p class="note even">${tr('发布时间按预设滞后近似。历史日采用当前抓取的历史版本，无法还原当时所有初值。星号为临近收盘报价。','Lags approximate availability. History uses the current data vintage. Stars denote near-close quotes.')} ${tr('版本','Version')} ${D.version} · ${stamp} HKT</p>
        ${revisionPanel()}
      </article>
    </div>`
  }
  function revisionPanel(){
    if(!marketStatus||marketStatus.asOf!==asof)return ''
    return `<div class="rule break">
      <div class="split wrap"><small>${tr('当前提交','Published')} · r${marketStatus.revision||1} · ${esc(marketStatus.sha256.slice(0,16))}</small>
      ${marketStatus.previous?actionLink('pPrevious',tr('对比上一版收盘','Compare prior release')):''}</div>
      ${previous?table(tr(['交易日','版本','临近报价数','评分','触发数'],['Session','Version','Near-close','Score','Flags']),[previous,D].map(v=>{
        const z=Q.score(last(v.rows),S.model)
        return [last(v.dates),v.version+' · '+hkt(v.generated||v.retrieved),Object.values(v.source).filter(r=>r.quote).length,fmt(z.total,4),z.count]
      })):''}
    </div>`
  }
  async function get(url,expected){
    const res=await fetch(url,{cache:'no-store',redirect:'error'})
    if(!res.ok)throw Error('Storage')
    const raw=await res.arrayBuffer()
    if(expected){
      const hash=await crypto.subtle.digest('SHA-256',raw)
      if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==expected)throw Error('Digest')
    }
    return JSON.parse(new TextDecoder().decode(raw))
  }
  let busy=false
  async function refresh(){
    if(!hosted||busy||document.hidden)return
    busy=true
    const old=hour, priorError=failed
    try {
      const state=await get('/api/digital/status')
      if(!hour||state.sha256!==digitalStatus?.sha256){
        const d=await get('/api/digital',state.sha256)
        if(d.asOf!==state.asOf)throw Error('Uncommitted hour')
        hour=d
        digitalStatus=state
      }
      failed=false
    }catch{failed=true}
    busy=false
    if(S.page===11){Compare.sync();return}
    if((old!==hour||failed!==priorError||!seen())&&!S.dialog){
      if(S.page>=9)Practice.onSnapshot(failed)
      else if(S.page===6&&!document.activeElement?.dataset.pro)render()
      else if(S.page===0){
        const bar=document.querySelector('.researchBar')
        if(bar)bar.outerHTML=mast()
      }
    }
  }
  function page(i){
    if(i===11)return Compare.page()
    if(i>=9)return Practice.page(i)
    if(i===6)return digitalPage()
    if(!D.trace)return missingTrace()
    return i===7?laboratory():inspector()
  }
  function action(key,v){
    if(key.startsWith("v"))return Compare.action(key,v)
    const idx=activeIdx()
    switch(key){
      case 'pSpan':p.span=+v;break
      case 'pSym':p.sym=v;break
      case 'pReveal':p.reveal=+v;break
      case 'pLimit':p.limit=+v;break
      case 'pCurve':p.curve=+v;break
      case 'pFetch':refresh();return false
      case 'pDefault':Object.assign(p,{asset:'SPY',n:0,cost:5,brakes:1,omit:-1,bench:'avg',curve:0});break
      case 'pOmit':p.omit=+v;p.bench=+v===-1?'avg':'full';window.scrollTo(0,0);break
      case 'pPillar':p.pillar=+v;break
      case 'pToday':p.idx=-1;p.shock=null;break
      case 'pYesterday':p.idx=Math.max(idx-1,0);p.shock=null;break
      case 'pTomorrow':p.idx=Math.min(idx+1,end);p.shock=null;break
      case 'pClear':p.shock=null;break
      case 'pExample':{
        const j=D.dates.indexOf('2026-12-15')
        if(j<0){toast(tr('案例日期不在本期样本','Case outside current sample'));return false}
        p.idx=j;p.pillar=6;p.shock=D.rows[j].x.slice();p.shock[3]=7.6
        break
      }
      case 'pPrevious':
        get('/api/previous',marketStatus.previous).then(v=>{previous=v;if(S.page===8)render()}).catch(()=>toast(tr('无法核对历史版本','Revision unavailable')))
        return false
      case 'pSave':{
        const report=v==='hour'?{...hour,comparison:Validation.weekends(D,hour,p.sym,p.limit,historyByMode.adaptive)}:v==='lab'?{asof,mode:S.model,config:p,...runLab(),comparison:Compare.study(p)}:{
          ...auditRun(),comparison:Validation.audit(historyByMode.adaptive[idx],Research.inspect(D,historyByMode.adaptive,idx,p.shock).after),version:D.version,generated:D.generated||D.retrieved,
          limits:D.rows[idx].limit,inputs:D.trace.inputs[idx],observed:Object.fromEntries(Object.entries(D.trace.observed).map(([k,a])=>[k,a[idx]])),
          rawSeries:Object.fromEntries(Object.entries(D.trace.values).map(([k,a])=>[k,a[idx]])),
          source:D.source,ledger:marketStatus}
        exportFile('polaris-'+v+'-'+(v==='hour'?hour.asOf:v==='lab'?asof:D.dates[idx])+'.json',JSON.stringify(report,null,2),'application/json')
        return false
      }
      default:return Practice.action(key,v)
    }
    return true
  }
  function route(i){
    try{history.replaceState(null,'','#'+keys[i])}catch{}
  }
  function init(){
    const read=()=>{const i=keys.indexOf(location.hash.slice(1));return i===-1?0:i}
    S.page=read()
    window.addEventListener('hashchange',()=>{navigate(read());render()})
    document.addEventListener('change',ev=>{
      const el=ev.target, key=el.dataset.pro
      if(!key)return
      if(key==='shock'||key==='cost'){
        const v=el.valueAsNumber
        if(!Number.isFinite(v)||v<+el.min||v>+el.max){
          toast(tr('数值超出范围','Outside range')+' '+el.min+' – '+el.max);render();return
        }
        if(key==='shock'){
          const i=+el.dataset.index
          if(!p.shock)p.shock=D.rows[activeIdx()].x.slice()
          p.shock[i]=v
          p.pillar=[3,0,6,6,1,5][i]
        }else p.cost=v
      }else if(['asset','bench','week'].includes(key))p[key]=el.value
      else if(['n','idx','brakes','omit'].includes(key)){
        p[key]=+el.value
        if(key==='idx')p.shock=null
      }
      render()
    })
    document.addEventListener('keydown',ev=>{
      if(ev.key==='Enter'&&ev.target.dataset.pro&&ev.target.type==='number')ev.target.blur()
    })
    if(hosted){
      refresh()
      setInterval(refresh,180000)
      document.addEventListener('visibilitychange',refresh)
    }
  }
  function setStatus(v){
    if(v.asOf===asof&&v.generated===D.generated&&!marketStatus){
      marketStatus=v
      if(S.page===8&&!S.dialog&&!document.activeElement?.dataset.pro)render()
    }
  }
  return {mast,page,action,init,route,setStatus,hour:()=>hour}
})()
