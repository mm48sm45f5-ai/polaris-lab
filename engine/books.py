"""Read-only, two-sided HashKey HK depth and order constraints. No trading API."""
from concurrent.futures import ThreadPoolExecutor
from math import isfinite
import subprocess
from typing import Callable

INFO = 'https://api-pro.hashkey.com/api/v1/exchangeInfo?site=HK'
DEPTH = 'https://api-pro.hashkey.com/quote/v1/depth?symbol={sym}USD&limit=200&site=HK'
PAIRS = ('BTC', 'ETH')


def parameters(info: dict, sym: str) -> dict:
    match = next(x for x in info['symbols'] if x['symbol'] == sym+'USD')
    f = {x['filterType']:x for x in match['filters']}
    lot, trade = f['LOT_SIZE'], f['TRADE_AMOUNT']
    rules = dict(step=float(lot['stepSize']), tick=float(f['PRICE_FILTER']['tickSize']),
                 minQty=float(lot['minQty']), maxQty=float(lot['maxQty']),
                 minimum=float(trade['marketOrderMinAmount']), maximum=float(trade['marketOrderMaxAmount']),
                 limitMin=float(trade['minAmount']), limitMax=float(trade['maxAmount']))
    if (not all(isfinite(x) and x>0 for x in rules.values()) or
            any(rules[a] > rules[b] for a, b in [('minQty','maxQty'), ('minimum','maximum'), ('limitMin','limitMax')])):
        raise ValueError('Bad trading increments')
    return rules


def levels(payload: dict, now: int) -> dict:
    stamp = int(payload['t'])
    if stamp < now-60000 or stamp > now+10000:
        raise ValueError('Expired depth')
    sides = {}
    for key, direction in [('a',1),('b',-1)]:
        side = [[float(x[0]),float(x[1])] for x in payload[key]]
        if not 1<=len(side)<=200 or not all(isfinite(x) and x>0 for r in side for x in r):
            raise ValueError('Invalid price or size')
        if any((y[0]-x[0])*direction<=0 for x,y in zip(side,side[1:])):
            raise ValueError('Unsorted depth')
        sides[key]=side
    if sides['a'][0][0]<=sides['b'][0][0]:
        raise ValueError('Crossed book')
    return dict(t=stamp,**sides)


def capture(request: Callable, old: dict | None = None) -> dict:
    errors=(ValueError,TypeError,KeyError,StopIteration,IndexError,OSError,subprocess.SubprocessError)
    with ThreadPoolExecutor(max_workers=3) as pool:
        info=pool.submit(request,INFO)
        jobs={sym:pool.submit(request,DEPTH.format(sym=sym)) for sym in PAIRS}
        books={}
        for sym,job in jobs.items():
            previous=(old or {}).get(sym)
            try:
                raw,meta=job.result()
                book=levels(raw,meta['retrieved'])
                try:
                    definition,source=info.result()
                    rules=parameters(definition,sym)
                except errors:
                    if not previous:
                        continue
                    rules,source=previous['rules'],previous['info']
                if previous and book['t']<previous['t']:
                    raise ValueError('Stale replacement')
                books[sym]=dict(sym=sym,**book,**meta,rules=rules,info=source)
            except errors:
                if previous:
                    books[sym]=previous
    return books
