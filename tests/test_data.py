import json
from datetime import datetime
import numpy as np
import pytest

from engine.catalog import ASSETS, ANCHORS, URLS
from engine.evidence import abs_corr, bootstrap, covariance, fdr, hac
from engine.features import feature_panel, liquidity, rank
from engine.feed import NY, align, load_inputs, market_day, parse_price, parse_series
from engine.fetch import RAW, read


def test_catalog_is_independent() -> None:
    assert len(ASSETS) == 126 and len(ANCHORS) == 10 and set(ANCHORS) <= set(ASSETS)
    assert all(url.startswith('https://') and 'polaris' not in url for url in URLS.values())


def test_no_backfill_no_use_after_expiry() -> None:
    obs = {'2026-03-04': 20, '2026-03-11': 70}
    a, d = align(obs, ['2026-03-05', '2026-03-06', '2026-03-12', '2026-03-13', '2026-04-04'], 2, 10)
    np.testing.assert_equal(a, [np.nan, 20, 20, 70, np.nan])
    assert d == '2026-03-11'


def test_quote_fallback_excludes_intraday_and_other_days() -> None:
    def at(hour: int, day: int = 15) -> int:
        return int(datetime(2026, 12, day, hour, 0, tzinfo=NY).timestamp())
    for ts, used in [(at(15), False), (at(16, 14), False), (at(16), True)]:
        obj = dict(timestamp=[at(10)], meta=dict(regularMarketTime=ts, regularMarketPrice=103),
                   indicators=dict(quote=[dict(close=[None])], adjclose=[dict(adjclose=[None])]))
        blob = json.dumps(dict(chart=dict(result=[obj]))).encode()
        raw, prices, flag = parse_price(blob, '2026-12-15')
        assert flag == used and bool(prices) == used and raw == prices
        assert parse_price(blob, '2026-12-14')[0] == {}


def test_tga_closing_row_and_dollar_units() -> None:
    data = [{'record_date': '2026-07-01', 'account_type': 'Treasury (TGA) '+k+' Balance',
             'open_today_bal': v} for k, v in [('Opening','800000'), ('Closing','901000')]]
    assert parse_series('DTS', json.dumps({'data': data}).encode())['2026-07-01'] == 901
    fields = dict(WALCL=6700000, DTS=901, WDTGAL=810000, RRPONTSYD=.25, WRESBAL=3000,
                  SOFR=4, IORB=3, TOTLL=50, DFII10=2)
    s = {k: np.full(300, x, dtype=float) for k, x in fields.items()}
    s['DTS'][0] = np.nan
    l = liquidity(s)
    assert l['net'][-1] == 5798.75 and l['net'][0] == 5889.75


def test_prior_midrank_is_causal() -> None:
    known = np.array([3., 1., 2., 2., 5.])
    np.testing.assert_equal(rank(known, 3, 3), [np.nan, np.nan, np.nan, 50, 100])
    np.testing.assert_equal(rank(np.r_[known, -999], 3, 3)[:-1], rank(known, 3, 3))


def test_evidence_math() -> None:
    rng = np.random.default_rng(42)
    a = rng.normal(size=(90, 8))
    assert np.linalg.eigvalsh(covariance(a, np.ones(90))).min() > 0
    assert np.isclose(abs_corr(a), abs(np.corrcoef(a.T)[np.triu_indices(8, 1)]).mean())
    np.testing.assert_allclose(fdr([.04, .01, .5]), [.06, .03, .5])
    x = np.column_stack([np.ones(90), a[:, 0]])
    coef, t, p = hac(x, .8*a[:, 0] + a[:, 1]*.03)
    assert abs(coef-.8)<.03 and t>10 and p<.01
    indices = bootstrap(83)
    assert indices.min()>=0 and indices.max()<83 and np.all(np.diff(indices[:, :10], axis=1)==1)


@pytest.mark.skipif(not (RAW/'snapshot.json').exists(), reason='requires a local build')
def test_snapshot_lineage_and_truncation() -> None:
    package = json.loads((RAW/'snapshot.json').read_text())
    for key in URLS:
        assert package['source'][key]['sha256'] == read(key)[0]['sha256']
    cutoff = package['dates'][-8]
    d = load_inputs(cutoff)
    rebuilt = feature_panel(d)
    row = package['rows'][-8]
    for k in ('f','prev','r','dup','x','limit','c'):
        np.testing.assert_allclose(rebuilt['rows'][-1][k], row[k], atol=1e-6)
    assert package['dates'][-1] <= market_day()
