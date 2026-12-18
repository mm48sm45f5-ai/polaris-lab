from datetime import datetime
import json
from pathlib import Path
import pytest
from engine.digital import H, START, parse_bars, periods, transform

ROOT = Path(__file__).parents[1]


def test_reject_bad_hours() -> None:
    a = [START, 1, 2, 1, 1.2, 3]
    assert parse_bars([a], START, START+H)==[1.2]
    for path in [[], [a,a], [a[:-1]+[0]], [[START+1]+a[1:]], [a[:4]+[4,3]]]:
        with pytest.raises(ValueError):
            parse_bars(path, START, START+H)


def test_closed_weekend_only_and_dst() -> None:
    data = periods(int(datetime.fromisoformat('2026-12-14T14:00:00+00:00').timestamp())*1000)
    assert len(data)==103
    days = {d:(u-t)/H for d,t,u in data}
    assert days['2026-11-27']==68 and days['2025-03-07']==64
    assert len(periods(data[-1][-1]-1))==102


@pytest.mark.skipif(not (ROOT/'raw/snapshot.json').exists(), reason='requires a local build')
def test_trace_aligns_sources_and_excludes_future() -> None:
    s=json.loads((ROOT/'raw/snapshot.json').read_text())
    for i,d in enumerate(s['dates']):
        for k,dates in s['trace']['observed'].items():
            if dates[i]:
                assert dates[i]<=d
        assert s['trace']['inputs'][i][25]==s['rows'][i]['x'][3]
    assert len(s['trace']['pairs'][0])==21
    assert len(s['trace']['series'][0])==len(s['dates'])+252


def test_option_skew_pairs_the_same_maturity() -> None:
    rows=[dict(instrument_name='BTC-31JAN27-'+str(x)+'-'+k,mark_iv=iv,underlying_price=100,creation_timestamp=0)
          for x,k,iv in [(90,'P',50),(110,'C',45),(101,'C',43)]]
    t=int(datetime.fromisoformat('2027-01-01T10:00:00+00:00').timestamp())*1000
    assert transform('BTC_opt',rows,t)[1]['skew']==5


def test_append_new_hour_can_merge_or_keep_a_revised_prefix(monkeypatch) -> None:
    from engine import digital
    old = dict(price={'BTC':[1.0]}, asOf=START+H, parts={'BTC':[dict(start=START,end=START+H)]})
    first = [START, 1, 2, 1, 1.0, 3]
    second = [START+H, 1, 2, 1, 1.25, 4]
    monkeypatch.setattr(digital,'request',lambda url:([first,second],{'url':url}))
    arr,parts = digital.advance('BTC',old,START+2*H,None)
    assert arr==[1.0,1.25] and len(parts)==1
    first[4]=1.1
    monkeypatch.setattr(digital,'request',lambda url:([first,second] if f'startTime={START}&' in url else [second],{'url':url}))
    arr,parts = digital.advance('BTC',old,START+2*H,None)
    assert arr==[1.0,1.25] and len(parts)==2
