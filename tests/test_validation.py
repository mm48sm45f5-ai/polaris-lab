from datetime import datetime
import json

import pytest

from engine import digital
from engine.fetch import RAW


def test_holiday_cohort_disjoint_and_closed() -> None:
    end = int(datetime.fromisoformat('2026-12-14T14:00+00:00').timestamp() * 1000)
    extra = digital.holiday_windows(end)
    regular = digital.periods(end)
    assert len(extra) == 13
    assert all(68* digital.H < u-t <= 100*digital.H and u <= end for _,t,u in extra)
    assert not {x[0] for x in regular}.intersection(x[0] for x in extra)
    assert digital.holiday_windows(extra[-1][2]-1) == extra[:-1]


@pytest.mark.skipif(not (RAW/'digital.json').exists(), reason='requires a local build')
def test_both_frozen_lower_series_match_closes() -> None:
    data = json.loads((RAW/'digital.json').read_bytes())
    for sym in digital.SYMBOLS:
        assert len(data['low'][sym]) == len(data['price'][sym])
        assert all(0 < x <= y for x,y in zip(data['low'][sym], data['price'][sym]))
        assert digital.complete_lows(sym, data, data, None) == data['low'][sym]


def test_changed_bar_low_preserves_original_vintage(monkeypatch) -> None:
    start, step = digital.START, digital.H
    old = dict(price={'BTC':[1.0]}, asOf=start+step, low={'BTC':[.8]},
               parts={'BTC':[dict(start=start,end=start+step)]})
    first = [start, 1, 2, .7, 1., 5]
    second = [start+step, 1, 2, .9, 1.2, 5]
    monkeypatch.setattr(digital, 'request', lambda url:
                        ([first,second] if f'startTime={start}&' in url else [second],{'url':url}))
    pages = {}
    px,parts = digital.advance('BTC',old,start+2*step,None,pages)
    assert len(parts)==2
    data = dict(price={'BTC':px}, parts={'BTC':parts})
    assert digital.complete_lows('BTC',data,old,None,pages) == [.8,.9]
    pages[start+step][0][4] = 1.5
    with pytest.raises(ValueError):
        digital.complete_lows('BTC',data,old,None,pages)
