"""Point-in-time alignment on closed US sessions. No interpolation across missing prices."""
import calendar
import csv
import json
import re
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
import numpy as np

from engine.catalog import CBOE, FRED, TICKERS
from engine.fetch import RAW, read
from engine.calendar_us import NY, session_close, target_session



def market_day() -> str:
    return target_session().isoformat()


def parse_price(blob: bytes, cutoff: str) -> tuple[dict, dict, bool]:
    obj = json.loads(blob)['chart']['result'][0]
    meta = obj['meta']
    times = obj['timestamp']
    close = obj['indicators']['quote'][0]['close']
    adjusted = obj['indicators']['adjclose'][0]['adjclose']
    raw, adj, used_quote = {}, {}, False
    if not len(times) == len(close) == len(adjusted):
        raise ValueError('OHLC length mismatch')
    for ts, val, px in zip(times, close, adjusted):
        day = datetime.fromtimestamp(ts, NY).date().isoformat()
        if day > cutoff:
            continue
        if ts == times[-1] and (val is None or px is None):
            seen = datetime.fromtimestamp(meta['regularMarketTime'], NY)
            closing = session_close(seen.date())
            if closing and seen.date().isoformat() == day and seen >= closing - timedelta(minutes=5):
                val = px = meta['regularMarketPrice']
                used_quote = True
        if val and px and val > 0 and px > 0 and np.isfinite(val + px):
            raw[day], adj[day] = val, px
    return raw, adj, used_quote


def parse_series(key: str, data: bytes) -> dict:
    if key == 'DTS':
        return {r['record_date']: float(r['open_today_bal']) / 1000
                for r in json.loads(data)['data'] if 'TGA) Closing Balance' in r['account_type']}
    rows = csv.reader(data.decode('utf-8-sig').splitlines())
    header = next(rows)
    col = header.index('CLOSE') if 'CLOSE' in header else 1
    out = {}
    for r in rows:
        if not r or r[col] in ('', '.', 'N/A', 'null'):
            continue
        d = datetime.strptime(r[0], '%m/%d/%Y').date().isoformat() if '/' in r[0] else r[0]
        v = float(r[col])
        if np.isfinite(v):
            out[d] = v
    return out


def align(values: dict, days: list[str], lag: int, expiry: int) -> tuple[np.ndarray, str]:
    obs = sorted(values)
    dates = np.array(obs, dtype='datetime64[D]')
    targets = np.array(days, dtype='datetime64[D]')
    idx = np.searchsorted(dates + np.timedelta64(lag, 'D'), targets, side='right') - 1
    valid = (idx >= 0) & ((targets - dates[idx]).astype(int) <= expiry)
    arr = np.array([values[k] for k in obs], float)[idx]
    return np.where(valid, arr, np.nan), obs[idx[-1]] if idx[-1] >= 0 else ''


def meetings(data: bytes) -> list[str]:
    parts = re.split(r'(20\d\d) FOMC Meetings', data.decode('utf-8-sig'))
    ends = set()
    for year, block in zip(parts[1::2], parts[2::2]):
        for row in block.split('row fomc-meeting')[1:]:
            m = re.search(r'meeting__month[^>]*><strong>([^<]+)', row)
            d = re.search(r'meeting__date[^>]*>([^<]+)', row)
            if not m or not d:
                continue
            month = m[1].split('/')[-1].strip()[:3]
            numbers = re.findall(r'\d+', d[1])
            if numbers and month in calendar.month_abbr and 'unscheduled' not in row[:500].lower():
                ends.add(date(int(year), list(calendar.month_abbr).index(month), int(numbers[-1])).isoformat())
    return sorted(ends)


def calendar_events(asof: str, sessions: list[str], offers: bytes) -> list[dict]:
    items = defaultdict(list)
    for row in json.loads(offers):
        issue = row['issueDate'][:10]
        if issue > asof >= row['announcementDate'][:10] and row.get('offeringAmount'):
            items[issue].append(float(row['offeringAmount']) / 1e9)
    events = [dict(date=k, event='Treasury', amount=sum(v), n=len(v)) for k, v in items.items()]
    events.extend(dict(date=d, event='FOMC') for d in sessions if d > asof)
    return sorted(events, key=lambda x: x['date'])[:6]


def load_inputs(cutoff: str, root: Path = RAW) -> dict:
    if cutoff > market_day():
        raise ValueError('Only completed sessions can be used')
    price, close, source, meta = {}, {}, {}, {}
    for key in TICKERS:
        meta[key], blob = read(key, root)
        close[key], price[key], fallback = parse_price(blob, cutoff)
        source[key] = dict(date=max(price[key]), n=len(price[key]), quote=fallback, value=close[key][max(price[key])])
    days = sorted(price['SPY'])
    if not days or days[-1] != cutoff:
        raise ValueError(f'SPY close not available for {cutoff}')
    panel = {}
    for key, values in price.items():
        arr = np.array([values.get(day, np.nan) for day in days])
        usable = np.flatnonzero(np.isfinite(arr))
        history = arr[usable[0]:] if usable.size else arr
        if len(history) < 127 or not np.isfinite(history).all() or np.any(abs(history[1:]/history[:-1] - 1) > .6):
            raise ValueError(f'{key} missing, stale or extreme daily move in risk window')
        panel[key] = arr
    series, observed = {}, {}
    for key in [*FRED, *CBOE, 'DTS']:
        meta[key], blob = read(key, root)
        lag = FRED.get(key, 1 if key == 'DTS' else 0)
        expiry = 19 if key == 'TOTLL' else 11 if lag == 2 else 0 if key in CBOE else 6
        parsed = parse_series(key, blob)
        series[key], obs = align(parsed, days, lag, expiry)
        dates = np.array(sorted(parsed), dtype='datetime64[D]')
        pos = np.searchsorted(dates + np.timedelta64(lag,'D'), np.array(days,dtype='datetime64[D]'), side='right') - 1
        observed[key] = [str(dates[ix]) if ix >= 0 and np.isfinite(v) else None for ix,v in zip(pos, series[key])]
        if not np.isfinite(series[key][-1]):
            raise ValueError(f'{key} stale or missing value')
        source[key] = dict(date=obs, lag=lag, value=float(series[key][-1]))
    for key in ['COR1M_CHECK', 'FOMC', 'ISSUE']:
        meta[key], blob = read(key, root)
        if key == 'COR1M_CHECK':
            if parse_series(key, blob).get(days[-1]) != series['COR1M'][-1]:
                raise ValueError('Cboe COR1M published files disagree')
        elif key == 'FOMC':
            fomc = meetings(blob)
            if not fomc or fomc[-1] < days[-1]:
                raise ValueError('No FOMC dates parsed')
        else:
            events = calendar_events(days[-1], fomc, blob)
            if not any(item['event'] == 'Treasury' for item in events):
                print('No announced future Treasury issues in this feed. Check the vintage.')
    for key, provenance in meta.items():
        source.setdefault(key, {}).update(provenance)
    return dict(days=days, observed=observed, price=panel, close={k: v[days[-1]] for k, v in close.items()},
                series=series, fomc=fomc, events=events, source=source,
                retrieved=max(v['retrieved'] for v in meta.values()))
