"""Research universe. Grouping and labels are static, time series come from providers."""
from urllib.parse import quote

GROUPS = {
    "美股宽基": "SPY:标普500 QQQ:纳斯达克100 IWM:罗素2000 DIA:道指30 BRK-B:伯克希尔B MTUM:动量风格 QUAL:质量因子 SCHD:股息 VTV:价值 ALLW:多资产",
    "美股行业": "BIZD:BDC信贷 BOAT:航运 IBB:生物科技 ITA:航空航天 ITB:住宅建筑 IYR:地产 JETS:航空 KBWB:大型银行 KRE:区域银行 MOO:农业 PAVE:基建 XAR:航空工业 XBI:等权生科 XLB:材料 XLC:通信 XLE:能源 XLF:金融 XLI:工业 XLK:信息技术 XLP:必选消费 XLU:公用事业 XLV:医疗 XLY:可选消费 XME:金属采矿 XRT:零售 XTL:电信",
    "科技主题": "SOXX:半导体 CIBR:网络安全 AIPO:算力电力 ARKG:基因科技 ARKK:创新成长 BOTZ:机器人 DRAM:存储芯片 EUV:光刻设备 GRID:智能电网 HUMN:人形机器人 ICLN:清洁能源 IGV:软件 LIT:锂电 MAGS:科技七巨头 NASA:太空 NLR:核能 POW:电力设施 TAN:太阳能 URA:铀矿 VOLT:电气化",
    "亚太新兴": "KWEB:中国互联网 ARGT:阿根廷 ASHR:沪深300 ECH:智利 EEM:新兴市场 EIDO:印尼 EIS:以色列 EWA:澳大利亚 EWH:香港 EWJ:日本 EWM:马来西亚 EWT:台湾 EWW:墨西哥 EWY:韩国 EWZ:巴西 EZA:南非 FXI:中国大盘 ILF:拉美 INDA:印度 KSA:沙特 KSTR:科创50 MCHI:中国宽基 THD:泰国 TUR:土耳其 VNM:越南",
    "欧洲发达": "EFA:欧澳远东 ENOR:挪威 EPOL:波兰 EWC:加拿大 EWG:德国 EWI:意大利 EWL:瑞士 EWQ:法国 EWU:英国 FEZ:欧元区 IEFA:发达市场 VGK:欧洲",
    "大宗金属": "GLD:黄金 USO:原油 CANE:原糖 COPX:铜矿 CORN:玉米 CPER:期铜 DBA:农产品 DBB:工业金属 GDX:金矿 HGER:商品组合 PALL:钯金 PDBC:大宗商品 PICK:全球矿业 PPLT:铂金 REMX:稀土 SIL:银矿 SLV:白银 SOYB:大豆 UNG:天然气 WEAT:小麦",
    "债汇加密": "IEF:中期美债 UUP:美元 FXY:日元 IBIT:比特币 HYG:高收益债 LQD:投资级债 EMB:新兴美元债 ETHA:以太坊 FXF:瑞郎 TAGG:综合债券 TIP:通胀保值债 TMF:三倍长债 VIXM:中期波动率",
}
ASSETS = {t.split(':')[0]: [t.split(':')[1], g] for g, items in GROUPS.items() for t in items.split()}
ANCHORS = 'SPY QQQ SOXX IEF UUP FXY GLD IBIT KWEB USO'.split()
# Conservative availability lags in calendar days. Values are observation date + lag.
FRED = dict(WALCL=2, WDTGAL=2, WRESBAL=2, RRPONTSYD=0, DGS10=1, DFII10=1,
            BAMLH0A0HYM2=1, BAMLC0A0CM=1, TOTLL=10, SOFR=1, IORB=0, T10Y2Y=1)
CBOE = ['COR1M', 'VIX', 'VIX3M', 'SKEW']
TICKERS = list(ASSETS) + ['^GSPC', 'RSP', 'BIL']
URLS = {
    **{k: f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={k}' for k in FRED},
    **{k: f'https://cdn.cboe.com/api/global/us_indices/daily_prices/{k}_History.csv' for k in CBOE},
    **{k: f'https://query1.finance.yahoo.com/v8/finance/chart/{quote(k)}?interval=1d&range=5y' for k in TICKERS},
    'FOMC': 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',
    'DTS': 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance?filter=record_date:gte:2022-01-01&sort=-record_date&page%5Bsize%5D=5000',
    'ISSUE': 'https://www.treasurydirect.gov/TA_WS/securities/announced?format=json',
    'COR1M_CHECK': 'https://cdn-api.cboe.com/api/global/us_indices/daily_prices/COR1M_History.csv',
}
