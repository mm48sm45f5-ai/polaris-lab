'use strict'
// Every headline is derived from the exact daily and hourly pair loaded by this tab.
const Compare=(()=>{
  let pair=null,saved=null,status='',activeHour=null,mode='late',chart='wealth',band=5,trial='base'
  const f=(v,d=2)=>Number.isFinite(v)?fmt(v,d):'—'
  const percent=(v,d=2)=>Number.isFinite(v)?f(v,d)+'%':'—'
  const mark=x=>Number.isFinite(x)?sign(x,2):'—'
  const span=(v,c='')=>`<strong class="${c} num">${v}</strong>`
  const timestamp=t=>new Date(+new Date(t)+28800000).toISOString().slice(0,16).replace('T',' ')
  const interval=(a,n=2)=>'['+a.map(x=>f(x,n)).join(', ')+']'
  const ptxt=s=>`<p class="vnote">${s}</p>`
  const detail=(s,t)=>`<details class="vmore"><summary>${s}</summary><div class="stack tight">${t}</div></details>`
  const go=(i,t)=>btn('page:'+i,t,'btn tiny')
  const download=()=>btn('vSave',icon('download')+tr('导出验证结果','Export report'),'btn tiny')
  const by=(a,metric,d=2,unit='%')=>f(a.v5[metric],d)+unit+' / '+f(a.v6[metric],d)+unit
  function report(){
    const h=Pro.hour()
    if(!h)return null
    if(h!==activeHour){
      pair=Validation.report(D,h)
      activeHour=h
      saved=null
      status=''
      if(hosted)readback(h)
    }
    return pair
  }
  async function readback(h){
    try{
      const res=await fetch('/api/validation',{cache:'no-store',redirect:'error'})
      if(!res.ok)throw Error('pending')
      const a=await res.json()
      if(h!==activeHour)return
      if(a.generated!==D.generated||a.asOf!==asof||a.asOfHour!==h.asOf||a.hourGenerated!==h.generated||
          a.version!==Validation.version||a.lab.n!==pair.lab.n||a.blind.SPY.all.low.n!==pair.blind.SPY.all.low.n||
          Math.abs(a.lab.results.v6.ret-pair.lab.results.v6.ret)>1e-6||a.audit.v6.sensitive!==pair.audit.v6.sensitive||
          a.digital.BTC.test.native.tp!==pair.digital.BTC.test.native.tp||
          a.execution.BTC?.sha256!==pair.execution.BTC?.sha256)throw Error('version')
      saved=a;status='verified'
    }catch{if(h===activeHour)status='pending'}
    if(S.page===11&&$('vReceipt'))$('vReceipt').innerHTML=receipt()
  }
  function receipt(){
    if(!saved)return ptxt(hosted?(status==='pending'?tr('此页面已按当前数据复算，云端配对结果尚未匹配。','Calculated here. Published pair not matched yet.'):tr('正在核对云端版本…','Checking published pair…')):tr('离线复算 · 打开私有站点可查看前瞻记录。','Offline calculation. Open the hosted site for forward records.'))
    const z=saved.forward
    return `<div class="split wrap">${tag(tr('云端配对已核对','Published pair verified'),'green')}
      <small>${timestamp(saved.built)} HKT · SHA-256　${esc(saved.inputs.day.slice(0,12))} / ${esc(saved.inputs.hour.slice(0,12))}</small></div>
      ${ptxt(tr('前瞻记录自 ','Forward log since ')+(z.first||'—')+tr(' 起，每个正式收盘锁定一次两版概率。10 个交易日后按届时的复权价格结算。',' · One probability pair locked per confirmed close. Scored 10 sessions later using then-current adjusted prices.'))}
      ${line(tr('锁定预测 / 已结算 / 基准价格修订','Locked / scored / price revised'),z.count+' / '+z.matured+' / '+z.revised)}
      ${line(tr('未来样本 Brier · V5 / V6','Forward Brier · V5 / V6'),z.matured?f(z.v5,5)+' / '+f(z.v6,5):tr('尚无成熟标签','No mature labels'),'gold')}`
  }
  const route=()=>go(11,tr('五项验证','Validation'))
  const modeSeg=()=>seg('vMode',tr(['预热 252 日','预热 20 日'],['252D warm-up','20D warm-up']),mode,['late','full'])
  const endIndex=()=>D.dates.length-Number(quoteCount>0)
  function audit(a){
    const c=Validation.audit(a.base,a.after)
    const row=(name,z)=>[name,f(z.base),f(z.score),mark(z.raw),mark(z.risk),percent(z.from,1),percent(z.to,1),
      Math.abs(z.delta)<1e-8?tag(tr('目标不变','Unchanged'),'dim'):span(mark(z.delta)+' pp','blue')]
    return `<section class="card verify stack tight">
      <div class="split wrap">${cap('shield',tr('输入变化怎样传到仓位','From input to target'),'gold')}${route()}</div>
      ${table(tr(['口径','初始分','情景分','评分贡献','预警贡献','初始目标','情景目标','仓位变化'],['Basis','Before','After','Score effect','Brake effect','From','To','Change']),
        [row('V5',c.v5),row(tr('V6 去重','V6 isolated'),c.v6)])}
      ${ptxt(tr('两条路径按先后两种顺序的平均贡献分解。V6 采用七支柱等权，M1 拆出重复的准备金、实际利率与信贷，COR1M 仅通过预警生效。目标受 10% 至 90% 限制，实际交易还要考虑持仓漂移和容忍区间。','Effects average the two possible decomposition orders. V6 uses equal pillars, separates overlapping inputs in M1 and keeps COR1M in brakes only. Targets are capped at 10–90%. Drift and the trading band determine trades.'))}
      ${ptxt(tr('下方保留所选旧模型的完整底稿。可点“重演 COR1M 分歧”，或修改六项观测。','The selected legacy model is audited below. Replay the case or edit the six inputs.'))}
      </section>`
  }
  function labTable(z,all=false){
    const labels=tr({fixed:'固定规则对照',weightsOnly:'仅换 V5 权重',brakesOnly:'仅换 V5 预警',v5:'V5 原模型',
       bandOnly:'V5 加容忍区间',dedup:'V6 等权去重',v6:'V6 去重与调仓',half:'恒定半仓',risk:'目标波动 8%'},
      {fixed:'Fixed rules',weightsOnly:'V5 weights',brakesOnly:'V5 brakes',v5:'V5 original',bandOnly:'V5 + band',dedup:'V6 equalized',v6:'V6 + band',half:'50% constant',risk:'8% vol target'})
    return table(tr(['规则','累计收益','最大回撤','年化波动','平均仓位','单边换手','交易次数'],['Rule','Return','Drawdown','Volatility','Mean weight','Turnover','Trades']),
      (all?Object.keys(z.results):['v5','v6','half','risk']).map(k=>{
        const a=z.results[k]
        return [span(labels[k],k==='v6'?'gold':k==='v5'?'blue':''),pct(a.ret,2),percent(a.dd),percent(a.vol),percent(a.avg),f(a.turnover)+'×',a.trades]
      }))
  }
  function labNote(z){
    return ptxt(tr('起止日 ','Dates ')+z.start+' – '+z.end+' · '+z.n+tr(' 个收盘点。初始持有 BIL，收盘产生信号，下一收盘调仓，单边换手成本 ',' closes. Start in BIL. Signal at close, rebalance at next close. One-way cost ')+z.cost+' bp。'+
      tr('V6 保留 V5 预警，七支柱去重等权。信号当日收盘的目标与当日持仓相差不足 ','V6 retains V5 brakes, using equal weights after de-duplication. Skips trades within ')+f(z.band*100,0)+tr(' 个百分点时不交易，预警减仓与越界除外。波动率对照只用过去 20 日收益，仓位限制在 10% 至 90%。',' pp of signal-day weight unless de-risking on an alert or outside bounds. Volatility control uses the trailing 20 returns with 10–90% bounds.'))
  }
  function study(p){
    const stop=endIndex(),start=mode==='late'?252:20
    return Validation.study(D,{asset:p.asset,start,stop,cost:p.cost,band:band/100,paths:true},historyByMode.adaptive)
  }
  function labPanel(p){
    const z=study(p)
    const a=z.curves
    const series=k=>chart==='wealth'?a[k].wealth:chart==='dd'?drawdown(a[k].wealth):a[k].held.map(x=>100*x)
    const chartData=[['v5','blue','V5'],['v6','gold','V6'],['half','dim',tr('半仓','50%')],['risk','violet',tr('波动目标','Vol target')]].map(([k,c,name])=>({v:series(k),name,c}))
    return `<article class="card stack verify">
      <div class="split wrap">${cap('chart',tr('升级前后 · 同期回放','Paired replay')+'　'+p.asset+' / BIL','gold')}<div class="wrap">${modeSeg()}${route()}</div></div>
      <div class="split wrap"><div class="wrap"><small>${tr('调仓容忍区间','Band')}</small>${seg('vBand',['0 pp','5 pp','10 pp'],band,[0,5,10])}</div>
      ${seg('vChart',tr(['净值','回撤','仓位'],['Wealth','Drawdown','Exposure']),chart,['wealth','dd','weight'])}</div>
      ${plot(chartData,a.dates,{width:1140,height:244})}
      <div class="wrap">${chartData.map(x=>tag(x.name,x.c)).join('')}</div>
      ${labTable(z)}
      ${labNote(z)}
      ${detail(tr('拆解权重、预警和交易成本','Isolate weights, brakes and costs'),labTable(z,true)+feeTable(z)+ptxt(tr('上方仅联动风险资产和成本。下方保留 V5 自定义实验，区间、剔除与预警开关独立生效。','Only asset and cost are shared. Custom window, omission and brakes apply to the legacy controls below.')))}
    </article>`
  }
  function feeTable(z){
    return table(tr(['单边成本','V5 收益','V6 收益','半仓收益','V6 减 V5'],['One way','V5 return','V6 return','Half return','V6 less V5']),
      z.fees.map(a=>[a.fee+' bp',pct(a.v5,2),pct(a.v6,2),pct(a.half,2),mark(a.v6-a.v5)+' pp']))
  }
  function alertTable(z,extras=true){
    const t=z.test, labels=tr(['V5 美股预警','V6 本币波动','本币与宏观','同次数 · 本币','同次数 · 混合'],['V5 US flags','V6 local vol','Local + macro','Same count · local','Same count · blended'])
    return table(tr(['规则','报警','命中','误报','漏报','精确率','召回率','随机期望命中'],['Rule','Alerts','Hits','False','Misses','Precision','Recall','Random hits']),
      [t.old,t.native,t.mixed,t.sameK,t.mixedK].slice(0,extras?5:3).map((a,j)=>[span(labels[j],j===1?'gold':''),
        a.alerts,a.tp,a.fp,a.fn,percent(a.precision,1),percent(a.recall,1),f(a.expected)]))
  }
  const alertNote=z=>ptxt(z.test.start+' – '+z.test.end+' · '+z.test.old.n+tr(' 个可比周末，',' matched weekends, ')+z.test.old.events+
    tr(' 次整点收盘相对起点下跌至少 ',' hourly-close losses of at least ')+z.threshold+'%。'+tr('每个周五取截至当时 72 小时波动，与此前 26 个常规周末的第 75 分位比较。混合规则在前一美股交易日有预警时将波动放大 25%，再用各自历史定门槛。同次数按事后排名选取，仅用于控制报警数量。','Compare 72h realized volatility at the Friday close with its prior 26-weekend 75th percentile. The blend boosts volatility 25% after a prior-session flag before ranking. Equal-count ranks are retrospective diagnostics only.'))
  function risk(z,item){
    const t=z.test,r=z.rows.find(x=>x.day===item?.day),riskFlag=x=>x==null?'—':x?tr('预警','Alert'):tr('未触发','Clear')
    const levels=z.extended
    return `<section class="card verify stack">
      <div class="split wrap">${cap('shield',z.sym+tr(' 周末预警 · 同期检验',' weekend alerts · matched sample'),'gold')}${route()}</div>
      <div class="grid cols4 kpi">
        ${metric(tr('当前 72 小时波动','Current 72h vol'),percent(z.now.rv),tr('前 26 周门槛 ','Prior cutoff ')+percent(z.now.cut),'blue')}
        ${metric(tr('整点收盘触线','Close breaches'),z.all.events+' / '+z.all.n,tr('相对起点','Relative to start'))}
        ${metric(tr('小时内最低价触线','Intrahour breaches'),(z.all.intrabar??'—')+' / '+z.all.n,tr('不含决策前的最低价','Decision bar excluded'),'gold')}
        ${metric(tr('长周末单列','Holiday gaps'),(levels.intrabar??'—')+' / '+levels.n,tr('按最低价统计','Intrahour lows'))}
      </div>
      ${r?ptxt(r.day+' · '+tr('周五 72 小时波动 ','Friday 72h vol ')+percent(r.rv)+tr('，事前门槛 ',' · prior cutoff ')+percent(r.bound)+'　V5 '+riskFlag(r.macro)+' / V6 '+riskFlag(r.native)+tr('　最低价相对起点 ','　Low vs entry ')+pct(r.intrabar,2)):''}
      ${alertTable(z)}
      ${alertNote(z)}
      ${detail(tr('逐个复核触线、漏报与长周末','Review events, misses and holiday closures'),
        table(tr(['起始日','起点至最低收盘','至小时最低价','峰谷回撤','V5','V6'],['Start','Close low','Intrabar','Max DD','V5','V6']),
          z.rows.filter(x=>x.low<=-z.threshold||x.intrabar<=-z.threshold).map(x=>[x.day,pct(x.low,2),pct(x.intrabar,2),pct(x.dd,2),riskFlag(x.macro),riskFlag(x.native)]))+
        ptxt(tr('长周末按休市前最后一个收盘到复市日纽约时间 09:00 单列，未混入常规预警检验。','Holiday closures run from the final close to 09:00 New York on reopening day, outside the ordinary test.'))+
        table(tr(['起始日','小时','最低收盘','小时最低价'],['Start','Hours','Close low','Intrabar']),z.holidays.map(x=>[x.day,x.hours,pct(x.low,2),pct(x.intrabar,2)])))}
    </section>`
  }
  function riskTable(z){
    const cols=tr(['规则','样本','命中','漏报','误报','准确率','召回率','平衡准确率'],['Rule','N','Hits','Misses','False','Accuracy','Recall','Balanced'])
    const row=(k,x)=>[k,x.n,x.tp,x.fn,x.fp,percent(x.accuracy,1),percent(x.recall,1),percent(x.balanced,1)]
    return table(cols,[row(tr('始终低风险','Always low'),z.before),row(tr('波动率参照','Vol reference'),z.after)])
  }
  function blindPanel(market){
    const v=Validation.blind(D,Pro.hour(),market,historyByMode.adaptive)
    return `<section class="card verify stack tight">
      <div class="split wrap">${cap('chart',tr('盲测校验 · 同题比较','Blind audit · matched questions')+'　'+market,'gold')}${route()}</div>
      ${ptxt(tr('全部题目一直猜低风险，正确率达 ','Always low risk scores ')+percent(v.all.low.accuracy,1)+tr('，却漏掉 ',' yet misses ')+v.all.low.events+tr(' 次高回撤。方向题全猜震荡为 ',' high drawdowns. Always flat on direction ')+percent(v.all.range)+tr('，原方向基准为 ',' · original direction baseline ')+percent(v.all.model)+'。')}
      ${riskTable(v.common)}
      ${ptxt(tr('剔除前 26 题预热。波动率参照只比较当时的历史波动和前 26 道题的第 75 分位，不使用未来答案。平衡准确率是两类召回率的平均值。下表和上表都是规则测验，个人成绩另记。','After a 26-case warm-up, compare trailing volatility with its prior 26-case upper quartile. Balanced accuracy averages recall across both classes. Rule tests are distinct from personal scores.'))}
      ${detail(tr('仅保留不重叠的结算窗口','Non-overlapping labels only'),riskTable(v.separated))}
    </section>`
  }
  function myScore(rows){
    const z=Validation.classification(rows,x=>x.high,x=>x.risk)
    const separate=rows.filter(x=>x.protocol==='isolated')
    const iso=Validation.classification(separate,x=>x.high,x=>x.risk)
    return `<div class="grid cols4 kpi">
      ${metric(tr('高回撤召回率','High DD recall'),percent(z.recall,1),z.tp+' / '+z.events,'gold')}
      ${metric(tr('误报 / 漏报','False / missed'),z.fp+' / '+z.fn,tr('风险题','Risk labels'))}
      ${metric(tr('平衡准确率','Balanced accuracy'),percent(z.balanced,1),tr('需两类都有样本','Both classes required'))}
      ${metric(tr('无提示独立组','Unassisted set'),percent(iso.balanced,1),separate.length+tr(' 题 · 平衡准确率',' cases · balanced'))}
    </div>`
  }
  function executionTable(a){
    if(!a)return ptxt(tr('暂无有效盘口。','No validated depth.'))
    return table(tr(['买入方式','成交量','含费支出','进场成本','静态往返','按各版口径的余额'],['Method','Quantity','Debit','Entry bp','Round trip','Edge shown']),
      [[tr('V5 名义金额','V5 mid notional'),a.v5,a.v5.oneWayEdge],[tr('V6 含费上限','V6 debit cap'),a.v6,a.v6.net]].map(([k,x,y])=>
        [k,f(x.qty,5),'$'+f(x.spent),f(x.entry)+' bp',x.round==null?'—':f(x.round)+' bp',y==null?'—':span(mark(y)+' bp',color(y))]))
  }
  function probability(p){
    return `<div class="stack tight">
      ${table(tr(['口径','Brier 越小越好','平均上涨概率','实际上涨频率'],['Forecast','Brier · lower is better','Mean P(up)','Observed up']),
        ['prior','fixed','v5','unshrunk','v6'].map((k,i)=>[tr(['历史频率','固定规则','V5 默认','V6 去重未收缩','V6 向频率收缩 50%'],['Prior','Fixed','V5 default','V6 unshrunk','V6 50% prior'])[i],f(p.brier[k],5),percent(100*p.meanUp[k]),percent(100*p.actualUp)]))}
      ${ptxt(p.n+tr(' 个十日预测。每次只使用已经结算的近邻。按十个起始位置分别每十日取样，V6 胜 V5 的分组数为 ',' rolling 10-day forecasts use mature neighbors only. V6 beats V5 across ')+p.wins+tr(' / 10。各组之间仍有重叠。',' / 10 offsets. Groups still overlap.'))}
      ${table(tr(['重抽块长','V5 减 V6 · 90% 区间','固定减 V6','频率减 V6'],['Block days','V5 − V6 · 90% CI','Fixed − V6','Prior − V6']),
        p.blocks.map((n,j)=>[n,interval(p.v5MinusV6[j],5),interval(p.fixedMinusV6[j],5),interval(p.priorMinusV6[j],5)]))}
      ${ptxt(tr('保留 V5 概率为默认。配对误差差值为正才有利于 V6。跨零表示尚无法排除无改善。','V5 remains the probability default. Positive paired loss differences favor V6. A zero-crossing interval leaves the benefit uncertain.'))}
    </div>`
  }
  function page(){
    const a=report()
    const heading=title(tr('五项验证','Validation'),tr('第 5 版与第 6 版使用同一批数据。候选规则只参与研究，不连接账户。','V5 and V6 share the same data. Research candidates only, no account connection.'),a?download():'')
    if(!a)return heading+`<div class="card wrap">${tr('等待已核验的小时数据','Waiting for validated hourly data')}${btn('pFetch',tr('重新读取','Reload'))}</div>`
    const z=mode==='late'?a.lab:a.full,old=z.results.v5,rev=z.results.v6,c=a.audit
    const d=a.digital[trial==='base'?'BTC':'ETH'],b=a.execution[d.sym],p=a.probability,s=a.blind.SPY
    const dd=old.dd-rev.dd
    const headline=(name,from,to,note,col)=>`<div class="vstat"><span>${name}</span><div class="vpair"><i>${from}</i><strong>${to}</strong></div>
        <small class="${col}">${note}</small></div>`
    const CI=z.vsOld.daily90bp
    return heading+`<div class="stack vwrap">
      <article class="card verify stack">
        <div class="split wrap"><div class="wrap">${tag('V5','blue')}${tag('V6','gold')}<b>SPY + BIL</b><small>${z.start} – ${z.end} · ${z.cost} bp</small></div>${modeSeg()}</div>
        <div class="vstats">
          ${headline(tr('累计收益','Return'),pct(old.ret,2),pct(rev.ret,2),mark(z.vsOld.ret)+' pp',color(z.vsOld.ret))}
          ${headline(tr('最大回撤','Max drawdown'),percent(old.dd),percent(rev.dd),mark(-dd)+' pp',color(-dd))}
          ${headline(tr('累计单边换手','One-way turnover'),f(old.turnover)+'×',f(rev.turnover)+'×',mark(z.vsOld.turnover)+'×',color(-z.vsOld.turnover))}
          ${headline(tr('十日概率误差','10-day Brier'),f(p.brier.v5,4),f(p.brier.v6,4),sign(p.brier.v6-p.brier.v5,5)+tr(' · 越小越好',' · lower is better'),color(p.brier.v5-p.brier.v6))}
        </div>
        ${ptxt(tr('V6 减 V5 的日均收益差，20 日分块配对重抽的 90% 区间为 ','V6 less V5 daily return, paired 20-day block bootstrap 90% interval ')+interval(CI)+' bp。'+(CI[0]<=0&&CI[1]>=0?tr('区间跨零，当前样本无法确认存在超额收益。','The interval crosses zero. No reliable excess return established.'):'')+tr('十日概率检验固定预热 252 日。','Forecasts always use a 252-day warm-up.'))}
        <div class="vdate"><span>${tr('正式日线','Confirmed close')}　${a.confirmed}</span><span>${tr('完整小时','Last hour')}　${timestamp(a.asOfHour)} HKT</span><span>${tr('临时报价已排除','Excluded provisional tail')}　${Number(a.provisional)}</span></div>
      </article>
      <article class="card stack">
        <div class="split wrap">${cap('chart',tr('信号实验室 · 收益来自哪里','Signal lab · return attribution'),'gold')}${go(7,tr('调整交易假设','Change assumptions'))}</div>
        ${labTable(z)}${labNote(z)}
        ${detail(tr('逐项拆分与费用敏感性','Ablations and cost sensitivity'),labTable(z,true)+feeTable(z))}
        ${detail(tr('概率校准与重叠样本','Probability calibration and overlap'),probability(p))}
      </article>
      <article class="card stack tight">
        <div class="split wrap">${cap('shield',tr('信号审计 · COR1M 重复计分','Signal audit · COR1M double counting'),'gold')}${go(8,tr('逐项重演','Replay inputs'))}</div>
        ${table(tr(['口径','验证天数','加权评分受影响','目标仓位受影响','触及下限','触及上限'],['Version','Days','Raw changed','Weight changed','Floor','Cap']),['v5','v6'].map(k=>[k.toUpperCase(),c.paired,c[k].sensitive,c[k].changedTarget,c[k].floor,c[k].cap]))}
        ${ptxt(tr('把直接计入评分的 COR1M 分位逐日替换为 50，保持预警不变。V6 只保留预警通道。这里检验输入有没有被重复计入，不衡量预测收益。','Replace the direct COR1M rank with 50 each day, keeping flags fixed. V6 retains the brake channel. This tests de-duplication, not predictive returns.'))}
      </article>
      <article class="card stack tight">
        <div class="split wrap">${cap('wave',tr('周末风险 · 跌幅达到 5%','Weekend risk · 5% loss'),'gold')}<div class="wrap">${seg('vCoin',['BTC','ETH'],trial,['base','eth'])}${go(6,tr('核对路径','Inspect paths'))}</div></div>
        ${alertTable(d)}${alertNote(d)}
        ${ptxt(tr('常规周末按小时收盘触线 ','Ordinary weekend breaches by close ')+d.all.events+' / '+d.all.n+tr('，按小时内最低价 ',' · intrahour lows ')+(d.all.intrabar??'—')+' / '+d.all.n+tr('。长周末另有 ',' · holiday window lows ')+(d.extended.intrabar??'—')+' / '+d.extended.n+'。')}
      </article>
      <article class="card stack tight">
        <div class="split wrap">${cap('sliders',tr('执行模拟 · ','Execution · ')+d.sym+'/USD','gold')}<div class="wrap">${seg('vCoin',['BTC','ETH'],trial,['base','eth'])}${go(9,tr('打开模拟器','Simulate'))}</div></div>
        ${executionTable(b)}
        ${ptxt((b?timestamp(b.time)+' HKT · ':'')+tr('同一张盘口，1 万美元，假设毛收益 35 bp，单边费率 29 bp，每笔最低 1.99 美元。V5 余额仅扣进场费与滑点，V6 按同量静态反向卖出再扣一次。退出时的真实盘口未知。','Same book, $10k, 35 bp assumed edge, 29 bp per side and a $1.99 fee floor. V5 subtracts entry costs only. V6 includes a static reverse sale. Future liquidity is unknown.'))}
      </article>
      <article class="card stack tight">
        <div class="split wrap">${cap('clock',tr('历史盲测 · 当心高准确率','Blind test · accuracy traps'),'gold')}${go(10,tr('开始自测','Start a test'))}</div>
        ${table(tr(['题组','完整题数','全猜低风险','漏掉高回撤','全猜震荡','原方向基准','方向 Brier'],['Market','Cases','Always low','Missed DD','Always flat','Direction model','Brier']),
          Object.values(a.blind).map(x=>[x.sym,x.all.low.n,percent(x.all.low.accuracy),x.all.low.fn,percent(x.all.range),percent(x.all.model),f(x.all.brier,4)]))}
        ${ptxt(tr('风险题按峰谷回撤至少 5% 计，方向题按终点 ±2% 分类。下列比较剔除 26 题预热，用波动参照和总猜低风险对比。表内没有个人答题数据。','Risk uses peak-to-trough loss of at least 5%. Direction uses ±2% terminal returns. Compare a volatility reference with always-low after 26 cases. No personal records.'))}
        ${Object.values(a.blind).map(v=>detail(v.sym+' · '+tr('召回率与误报','Recall and false positives'),riskTable(v.common)+ptxt(tr('仅保留不重叠窗口','Non-overlapping windows'))+riskTable(v.separated))).join('')}
      </article>
      <article class="card stack tight">
        <div class="split wrap">${cap('db',tr('更新与前瞻检验','Update receipt and forward log'),'gold')}${download()}</div>
        <div id="vReceipt" class="stack tight">${receipt()}</div>
        ${ptxt(tr('历史实验使用当前可得的修订数据，属于事后探索。V5 是本站上一个版本，固定规则由本站构建，不能代表参考站收益。所有差值按未舍入值计算。','Historical tests use the current vintage and are exploratory. V5 is the previous in-house version. Controls do not represent returns of the reference site. Differences use unrounded values.'))}
      </article>
    </div>`
  }
  function action(k,v){
    if(k==='vMode')mode=v
    else if(k==='vBand')band=+v
    else if(k==='vChart')chart=v
    else if(k==='vCoin')trial=v
    else if(k==='vSave'){
      const model=report()
      if(model)exportFile('POLARIS-V6-'+model.asOf+'.json',JSON.stringify(saved||model,null,2),'application/json')
      return false
    }else return false
    return true
  }
  function sync(){
    if(S.page!==11)return
    if(activeHour!==Pro.hour())render()
    else if(status==='pending')readback(activeHour)
  }
  return {page,action,sync,study,labPanel,audit,risk,myScore,blindPanel,executionTable,route}
})()
