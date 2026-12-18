"""Public USD spot, derivatives and stablecoin data. Portable stdlib-only hourly job."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, date, time as wall_time, timedelta, timezone
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import subprocess
from time import sleep, time
from urllib.parse import urlencode

from engine.calendar_us import NY, session_close
from engine.books import INFO, capture

H = 3_600_000
START = 1727118000000
SYMBOLS = ('BTC', 'ETH')
HK = 'https://api-pro.hashkey.com/quote/v1/'
DER = 'https://www.deribit.com/api/v2/public/'
STABLE = 'https://stablecoins.llama.fi/stablecoincharts/all'
UTC = timezone.utc


def millis() -> int:
    return int(time()*1000)


def request(url: str) -> tuple:
    if url!=INFO and not url.startswith((HK, DER, STABLE)):
        raise ValueError('Unrecognized public source')
    body = subprocess.check_output(['curl','--disable','--proto','=https','--silent','--fail',
                                    '--connect-timeout','8','--max-time','35','--retry','2',url])
    obj = json.loads(body)
    if isinstance(obj, dict) and 'result' in obj:
        obj = obj['result']
    return obj, dict(url=url, retrieved=millis(), sha256=sha256(body).hexdigest())


def parse_bars(rows: list, start: int, stop: int) -> list:
    # Provider field 6 may be zero. A complete hourly bar covers [open, open+1h).
    ticks = {}
    for r in rows:
        t = int(r[0])
        if t in ticks or t % H != 0:
            raise ValueError('Duplicate or misaligned candle')
        value = float(r[4])
        if not (0 < float(r[3]) <= value <= float(r[2]) and isfinite(value) and float(r[5]) > 0):
            raise ValueError('Nonpositive, empty or invalid candle')
        ticks[t] = value
    if sorted(ticks) != list(range(start, stop, H)):
        raise ValueError('Incomplete hour range')
    return [ticks[t] for t in sorted(ticks)]


def advance(symbol: str, old: dict, until: int, cache: Path | None,
            candles: dict | None = None) -> tuple:
    prices = list(old.get('price',{}).get(symbol,[]))
    parts = list(old.get('parts',{}).get(symbol,[]))
    start = START + len(prices)*H
    if start > until or (prices and start != old['asOf']):
        raise ValueError('Stored hour mismatch')
    while start < until:
        stop = min(start+999*H, until)
        # Re-read the current short page as it grows, keeping one source record per
        # 999 bars. Refuse changes to frozen observations rather than rewriting them.
        merge = bool(parts and stop-parts[-1]['start'] <= 999*H)
        lo = parts[-1]['start'] if merge else start
        url = HK+'klines?'+urlencode(dict(symbol=symbol+'USD',interval='1h',site='HK',limit=1000,
                                          startTime=lo,endTime=stop-1))
        file = cache/symbol/f'{lo}.json' if cache else None
        if file and file.exists() and stop-lo==999*H:
            body = file.read_bytes()
            rows = json.loads(body)
            record = dict(url=url,sha256=sha256(body).hexdigest(),retrieved=int(file.stat().st_mtime*1000))
        else:
            rows,record = request(url)
        points = parse_bars(rows,lo,stop)
        if merge:
            overlap=(start-lo)//H
            historical = old.get("low", {}).get(symbol, [])
            overlap_low = [float(r[3]) for r in sorted(rows, key=lambda row: int(row[0]))[:overlap]]
            if (prices[-overlap:] != points[:overlap] or
                    (historical and historical[-overlap:] != overlap_low)):
                # Keep the older immutable vintage and obtain only the new segment.
                lo=start
                url = HK+'klines?'+urlencode(dict(symbol=symbol+'USD',interval='1h',site='HK',limit=1000,
                                                  startTime=lo,endTime=stop-1))
                rows,record = request(url)
                points=parse_bars(rows,lo,stop)
            else:
                parts.pop()
                points=points[overlap:]
        if candles is not None:
            candles[lo] = rows
        prices.extend(points)
        parts.append(dict(**record, start=lo,end=stop))
        start=stop
        if start<until:
            sleep(.4)
    return prices,parts


def expiries(instrument: str) -> float:
    return datetime.strptime(instrument.split('-')[1],'%d%b%y').replace(hour=8,tzinfo=UTC).timestamp()*1000


def horizon(rows: list, now: int) -> tuple:
    series = []
    for r in rows:
        name=r['instrument_name']
        if 'PERPETUAL' in name or '_' in name:
            continue
        days=(expiries(name)-now)/(24*H)
        if 14<=days<=65:
            series.append((days,r))
    days = min((d for d,_ in series),key=lambda d:abs(d-30))
    return days,[r for d,r in series if d==days]


def transform(key: str, rows, end: int) -> tuple:
    if key=='breadth':
        eligible=[r for r in rows if r.get('it')=='SPOT' and r['s'].endswith('USD')
                  and not r['s'].endswith('FDUSD') and r['s'][:-3] not in
                  ('USDT','FDUSD','USDC','USAT','RLUSD','DAI','USDG','USDS','USDE')
                  and float(r['v'])>0 and float(r['o'])>0 and float(r['c'])>0
                  and abs(millis()-int(r['t']))<H]
        if len(eligible)<3:
            raise ValueError('Thin breadth coverage')
        return min(r['t'] for r in eligible),{r['s'][:-3]:round((float(r['c'])/float(r['o'])-1)*100,5) for r in eligible}
    if key=='stable':
        s={int(v['date'])*1000:float(v['totalCirculatingUSD']['peggedUSD'])/1e9 for v in rows
           if int(v['date'])*1000<=millis() and v.get('totalCirculatingUSD',{}).get('peggedUSD')}
        day=max(s)
        ref=max(t for t in s if t<=day-168*H)
        if day-ref>192*H or millis()-day>72*H:
            raise ValueError('Old stablecoin supply')
        return day,dict(bn=s[day],week=(s[day]/s[ref]-1)*100,base=ref)
    sym, what = key.split('_')
    if what=='vol':
        bars=[r for r in rows['data'] if int(r[0])+H<=end]
        if not bars or bars[-1][0]+H!=end:
            raise ValueError('DVOL lagged')
        return end,float(bars[-1][4])
    if what=='perp':
        if rows['instrument_name']!=sym+'-PERPETUAL':
            raise ValueError('Contract mismatch')
        return rows['timestamp'],dict(funding=rows['funding_8h']*100,oi=rows['open_interest']/1e6,
                                      index=rows['index_price'],mark=rows['mark_price'])
    days,selected=horizon(rows,end)
    if what=='future':
        f=selected[0]
        pct=100*(f['mark_price']/f['estimated_delivery_price']-1)
        return f['creation_timestamp'],dict(name=f['instrument_name'],basis=pct,days=days,
                                              annual=pct*365/((expiries(f['instrument_name'])-f['creation_timestamp'])/(24*H)))
    def leg(side: str, target: float) -> dict:
        items=[r for r in selected if r['instrument_name'].endswith('-'+side) and r.get('mark_iv')
               and r.get('underlying_price') and r['mark_iv']>0]
        def moneyness(r: dict) -> float:
            return float(r['instrument_name'].split('-')[2].replace('d','.'))/r['underlying_price']
        r=min(items,key=lambda q: abs(moneyness(q)-target))
        if abs(moneyness(r)-target)>.07:
            raise ValueError('Missing OTM strike')
        return dict(contract=r['instrument_name'],iv=r['mark_iv'],m=moneyness(r))
    put,call=leg('P',.9),leg('C',1.1)
    return selected[0]['creation_timestamp'],dict(put=put,call=call,skew=put['iv']-call['iv'])


def optional(end: int) -> dict:
    urls={'breadth':HK+'ticker/24hr?site=HK','stable':STABLE}
    for sym in SYMBOLS:
        urls.update({sym+'_vol':DER+f'get_volatility_index_data?currency={sym}&start_timestamp={end-48*H}&end_timestamp={end}&resolution=3600',
                     sym+'_perp':DER+'ticker?instrument_name='+sym+'-PERPETUAL',
                     sym+'_future':DER+'get_book_summary_by_currency?currency='+sym+'&kind=future',
                     sym+'_opt':DER+'get_book_summary_by_currency?currency='+sym+'&kind=option'})
    def get(key: str) -> tuple:
        try:
            series,meta=request(urls[key])
            t,value=transform(key,series,end)
            if key!='stable' and abs(millis()-t)>2*H:
                raise ValueError('Expired')
            json.dumps(value,allow_nan=False)
            return key,dict(**meta,time=t,value=value)
        except (ValueError,TypeError,KeyError,IndexError,ZeroDivisionError,subprocess.CalledProcessError) as err:
            return key,dict(url=urls[key],unavailable=type(err).__name__)
    with ThreadPoolExecutor(max_workers=4) as pool:
        return dict(pool.map(get,urls))


def periods(until: int) -> list:
    day=date(2024,9,27)
    result=[]
    while True:
        monday=day+timedelta(days=3)
        b=int(datetime.combine(monday,wall_time(9),NY).timestamp()*1000)
        if b>until:
            break
        t=session_close(day)
        if t and session_close(monday):
            result.append([day.isoformat(),int(t.timestamp()*1000),b])
        day+=timedelta(days=7)
    return result


def holiday_windows(until: int) -> list:
    """Isolate closures that extend across a Friday or a Monday, preserving the legacy cohort."""
    friday = date(2024, 9, 27)
    result = []
    step = timedelta(days=1)
    while True:
        start, stop = friday, friday + 3 * step
        while not session_close(start):
            start -= step
        while not session_close(stop):
            stop += step
        end = int(datetime.combine(stop, wall_time(9), NY).timestamp() * 1000)
        if end > until:
            return result
        if start != friday or stop != friday + 3 * step:
            result.append([start.isoformat(), int(session_close(start).timestamp() * 1000), end])
        friday += 7 * step


def complete_lows(sym: str, data: dict, old: dict, cache: Path | None,
                  candles: dict | None = None) -> list:
    """Keep immutable hourly lows. A price, candle or source mismatch blocks promotion."""
    values = list(old.get("low", {}).get(sym, []))
    prices = data["price"][sym]
    for part in data["parts"][sym]:
        lo, stop = part["start"], part["end"]
        i, j = (lo - START) // H, (stop - START) // H
        if j <= len(values):
            continue
        rows = (candles or {}).get(lo)
        path = cache / sym / f"{lo}.json" if cache else None
        if rows is None and path and path.exists():
            body = path.read_bytes()
            if sha256(body).hexdigest() == part["sha256"]:
                rows = json.loads(body)
        if rows is None:
            expected = HK+"klines?"+urlencode(dict(symbol=sym+"USD",interval="1h",site="HK",limit=1000,
                                                 startTime=lo,endTime=stop-1))
            if part["url"] != expected:
                raise ValueError("Unexpected candle address")
            rows, meta = request(expected)
            if meta["sha256"] != part["sha256"]:
                raise ValueError(f"{sym} source changed when verifying intrahour lows")
        if parse_bars(rows, lo, stop) != prices[i:j]:
            raise ValueError(f"{sym} historical closes do not match")
        lows = [float(r[3]) for r in sorted(rows, key=lambda row: int(row[0]))]
        overlap = len(values) - i
        if overlap < 0 or values[i:] != lows[:overlap]:
            raise ValueError("Historical low mismatch")
        values.extend(lows[overlap:])
    if len(values) != len(prices):
        raise ValueError("Incomplete low coverage")
    return values


def enrich(data: dict, old: dict, cache: Path | None = None, pages: dict | None = None) -> dict:
    def one(sym: str) -> list:
        return complete_lows(sym, data, old, cache, (pages or {}).get(sym))
    with ThreadPoolExecutor(max_workers=2) as pool:
        lows = dict(zip(SYMBOLS, pool.map(one, SYMBOLS)))
    return dict(data, low=lows, extended=holiday_windows(data["asOf"]))


def collect(old: dict, end: int, cache: Path | None = None) -> dict:
    pages = {sym: {} for sym in SYMBOLS}
    with ThreadPoolExecutor(max_workers=4) as pool:
        books=pool.submit(capture,request,old.get("books"))
        extra=pool.submit(optional,end)
        futures={sym:pool.submit(advance,sym,old,end,cache,pages[sym]) for sym in SYMBOLS}
        result={sym:f.result() for sym,f in futures.items()}
    snapshot=dict(schema=1,books=books.result(),start=START,asOf=end,generated=millis(),weekends=periods(end),extra=extra.result(),
                  price={sym:r[0] for sym,r in result.items()},parts={sym:r[1] for sym,r in result.items()})
    return enrich(snapshot, old, cache, pages)


def encode(obj: dict) -> bytes:
    return json.dumps(obj,separators=(',',':'),allow_nan=False).encode()


def main() -> None:
    root = Path(__file__).resolve().parents[1] / 'raw'
    root.mkdir(exist_ok=True)
    target = root / 'digital.json'
    end = millis() // H * H
    old = json.loads(target.read_bytes()) if target.exists() else {}
    data = collect(old, end, root / 'hours')
    temp = target.with_suffix('.tmp')
    temp.write_bytes(encode(data))
    temp.replace(target)
    print('Hour ending (UTC)', datetime.fromtimestamp(end / 1000, UTC).isoformat())
    print('Hours per asset', len(data['price']['BTC']), 'Books', sorted(data['books']))


if __name__ == '__main__':
    main()
