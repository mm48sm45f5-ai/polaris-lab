"""Causal rolling transforms, technical cross-section and liquidity indicators."""
import warnings
import numpy as np
from numpy.lib.stride_tricks import sliding_window_view

from engine.catalog import ASSETS, ANCHORS


def lag(a: np.ndarray, n: int = 1) -> np.ndarray:
    return np.concatenate([np.full(n, np.nan), a[:-n]])


def change(a: np.ndarray, n: int = 1) -> np.ndarray:
    return 100 * (a / lag(a, n) - 1)


def window(a: np.ndarray, n: int) -> np.ndarray:
    return sliding_window_view(np.pad(a, (n-1, 0), constant_values=np.nan), n)


def ma(a: np.ndarray, n: int) -> np.ndarray:
    return window(a, n).mean(axis=1)


def quantile(a: np.ndarray, q: float, n: int = 252, minimum: int = 126) -> np.ndarray:
    past = window(lag(a), n)
    valid = np.isfinite(past).sum(1) >= minimum
    result = np.full(len(a), np.nan)
    result[valid] = np.nanquantile(past[valid], q, axis=1)
    return result


def rank(a: np.ndarray, n: int = 252, minimum: int = 126) -> np.ndarray:
    past = window(lag(a), n)
    valid = np.isfinite(past).sum(axis=1)
    hits = (past < a[:, None]).sum(1) + .5 * (past == a[:, None]).sum(1)
    return np.where((valid >= minimum) & np.isfinite(a), 100 * hits / np.maximum(valid, 1), np.nan)


def corr(x: np.ndarray, y: np.ndarray, n: int = 63) -> np.ndarray:
    a, b = window(x, n), window(y, n)
    a, b = a - a.mean(1)[:, None], b - b.mean(1)[:, None]
    scale = np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1)
    return np.sum(a * b, axis=1) / np.maximum(scale, 1e-12)


def technical(px: np.ndarray) -> dict:
    m5, m20, m50, m200 = [ma(px, n) for n in (5, 20, 50, 200)]
    dev = (px / m20 - 1) * 100
    p5, p20 = rank(px / m5 - 1, minimum=60), rank(dev, minimum=60)
    pos = rank(px, minimum=100)
    structure = (25.*(px > m20) + 25.*(m20 > m50) + 25.*(m50 > m200) + 25.*(px > m200))
    score = np.where(np.isfinite(m200), structure * .5 + p20 * .25 + pos * .25, np.nan)
    return dict(p5=p5, p20=p20, pos=pos, score=score, r5=change(px, 5), r20=change(px, 20),
                m20=m20, m50=m50, m200=m200, dev=dev, gap=100*(m50/m200-1))


def liquidity(s: dict) -> dict:
    # $bn. Prefer daily Treasury closing balance. Weekly H.4.1 is an explicit fallback.
    tga = np.where(np.isfinite(s['DTS']), s['DTS'], s['WDTGAL']/1000)
    net = s['WALCL']/1000 - tga - s['RRPONTSYD']
    reserve = rank(s['WRESBAL'])
    funding = 100 - rank(s['SOFR'] - s['IORB'])
    lending = rank(change(s['TOTLL'], 63))
    pipe = .65 * rank(net-lag(net, 20)) + .35 * reserve
    broad = .40 * lending + .35 * funding + .25 * (100-rank(s['DFII10']))
    return dict(net=net, tga=tga, reserve=reserve, funding=funding, lending=lending, pipe=pipe,
                broad=broad, blend=.65 * pipe + .35 * broad, dli=100-(pipe+broad)/2)


def feature_panel(data: dict) -> dict:
    p, s = data['price'], data['series']
    tech = {k: technical(p[k]) for k in ASSETS}
    liq = liquidity(s)
    spy = p['SPY']
    # Unlevered equity groups only. No fixed 2026 divisor before an ETF is listed.
    universe = [k for k, (_, g) in ASSETS.items() if g not in ['大宗金属', '债汇加密'] and k != 'ALLW']
    above = np.stack([p[k] - tech[k]['m20'] for k in universe])
    breadth = 100 * (above > 0).sum(0) / np.maximum(np.isfinite(above).sum(0), 1)
    newhigh = np.stack([p[k] - tech[k]['m200'] for k in universe])
    long_breadth = 100 * (newhigh > 0).sum(0) / np.maximum(np.isfinite(newhigh).sum(0), 1)
    impulse = np.stack([tech[k]['r20'] for k in universe])
    positive = 100 * (impulse > 0).sum(0) / np.maximum(np.isfinite(impulse).sum(0), 1)
    hy = 100 * s['BAMLH0A0HYM2']
    rates = s['DGS10']
    vix, cor, spx = s['VIX'], s['COR1M'], p['^GSPC']
    usd = tech['UUP']['dev']
    vterm = vix/s['VIX3M']
    # A missing SKEW print is excluded, never converted into a low-stress reading.
    factors = [
        [100-liq['dli'], liq['reserve'], 100-rank(s['DFII10']), 100-tech['UUP']['p20']],
        [100-rank(hy), 100-rank(s['BAMLC0A0CM']), rank(change(p['HYG']/p['IEF'], 20)),
         rank(change(p['KRE']/spy, 20))],
        [rank(change(p['CPER']/p['GLD'], 20)), rank(change(p['XLY']/p['XLP'], 20)),
         rank(change(p['IWM']/spy, 20)), liq['lending']],
        [100-rank(abs(change(p['FXY'], 5))), 100-rank(rates-lag(rates, 20)),
         rank(s['T10Y2Y']), rank(change(p['EEM']/spy, 20))],
        [breadth, long_breadth, positive, rank(change(p['RSP']/spy, 20))],
        [tech[k]['score'] for k in ANCHORS[:4]],
        [100-rank(vix), 100-rank(cor), 100-rank(vterm), 100-rank(s['SKEW'])],
    ]
    cube = np.stack([np.stack(group, axis=1) for group in factors], axis=1)
    # First valid synchronized history. No future rows are needed for eligibility.
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', RuntimeWarning)
        level = np.nanmean(cube, axis=2)
    ret = change(spy)
    strength = np.stack([abs(corr(x-lag(x), ret)) for x in level.T], axis=1)
    duplicate = np.stack([np.mean([abs(corr(x, y)) for j, y in enumerate(level.T) if j != i], axis=0)
                          for i, x in enumerate(level.T)], axis=1)
    calendar_days = np.array(data['days'], dtype='datetime64[D]')
    dates = np.array(data['fomc'], dtype='datetime64[D]')
    offsets = (dates[None, :] - calendar_days[:, None]).astype(int)
    proximity = np.maximum(0., 1 - np.where(offsets >= 0, offsets, 999).min(1) / 7)
    shocks = np.stack([rates, usd, vix, cor, hy, spx], axis=1)
    levels = np.stack([quantile(rates, .1), quantile(rates, .9), quantile(vix, .8),
                       quantile(cor, .8), quantile(hy, .9), window(lag(spx), 60).min(1),
                       lag(rates, 20), lag(hy, 20), np.minimum(tech['QQQ']['gap'], tech['SOXX']['gap'])], axis=1)
    # Warm up on at least 126 prior observations of the shortest macro series.
    start = int(np.flatnonzero(np.isfinite(level).all(1) & np.isfinite(levels).all(1))[0]) + 64
    if len(spy) - start < 300 or not np.isfinite(shocks[start:]).all() or not np.isfinite(levels[start:]).all():
        raise ValueError('Missing synchronized feature history')
    if not (np.isfinite(cube[start:]).sum(2) >= 3).all():
        raise ValueError('Insufficient feature coverage')
    rows = [dict(f=cube[i], prev=level[i-5], r=strength[i], dup=duplicate[i],
                 c=proximity[i], x=shocks[i], limit=levels[i]) for i in range(start, len(spy))]
    grid = {}
    for k, v in tech.items():
        grid[k] = {name: a[-1] for name, a in v.items()}
        grid[k].update(close=data['close'][k], prevGap=v['gap'][-6], count=np.isfinite(p[k]).sum(),
                       spark=p[k][-60:], vol=np.std(change(p[k])[-63:], ddof=1)*np.sqrt(252))
    refs = [rates-lag(rates, 20), usd, vix, cor, hy, vterm]
    # Audit evidence is separate from the model. Each rank window ends before the inspected day.
    raw = [
        [liq['dli'],s['WRESBAL'],s['DFII10'],usd],
        [hy,100*s['BAMLC0A0CM'],change(p['HYG']/p['IEF'],20),change(p['KRE']/spy,20)],
        [change(p['CPER']/p['GLD'],20),change(p['XLY']/p['XLP'],20),change(p['IWM']/spy,20),change(s['TOTLL'],63)],
        [abs(change(p['FXY'],5)),rates-lag(rates,20),s['T10Y2Y'],change(p['EEM']/spy,20)],
        [breadth,long_breadth,positive,change(p['RSP']/spy,20)],
        [p[k] for k in ANCHORS[:4]],
        [vix,cor,vterm,s['SKEW']],
    ]
    # Off-diagonal pairs in upper triangular order let the lab remove a pillar's correlation penalty too.
    pairs = np.column_stack([abs(corr(level[:,i],level[:,j])) for i in range(7) for j in range(i+1,7)])
    trace = dict(pairs=pairs[start:],series=[v[start-252:] for v in refs], terms=s['VIX3M'][start:],
                 inputs=np.column_stack([a for group in raw for a in group])[start:],
                 observed={k: v[start:] for k,v in data['observed'].items()},
                 values={k:v[start:] for k,v in s.items()})
    refs = [np.sort(a[-253:-1][np.isfinite(a[-253:-1])]) for a in refs]
    return dict(rows=rows, trace=trace, start=start, tech=grid, liq=liq, breadth=breadth[-1], universe=len(universe),
                stockBond=corr(ret, change(p['IEF']))[-1], refs=refs,
                term=s['VIX3M'][-1], eligible=int(np.isfinite(above[:, -1]).sum()))


def regressions(data: dict) -> dict:
    """Ridge on standardized six daily shocks. Coefficients returned in natural units."""
    p, s = data['price'], data['series']
    x = np.column_stack([change(p['^GSPC']), 100*(s['DGS10'] - lag(s['DGS10'])), change(p['UUP']),
                         s['VIX']-lag(s['VIX']), s['COR1M']-lag(s['COR1M']),
                         100*(s['BAMLH0A0HYM2']-lag(s['BAMLH0A0HYM2']))])[-126:]
    scale = np.maximum(x.std(axis=0), 1e-8)
    z = (x - x.mean(axis=0))/scale
    keys = [*ASSETS, 'CASH']
    y = np.column_stack([change(p[k if k != 'CASH' else 'BIL'])[-126:] for k in keys])
    coef = np.linalg.solve(z.T @ z + np.eye(6)*6, z.T @ (y-y.mean(axis=0))) / scale[:, None]
    if not np.isfinite(coef).all():
        raise ValueError('Regression missing data')
    return dict(zip(keys, coef.T))
