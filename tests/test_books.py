from copy import deepcopy
from pathlib import Path
import json

import pytest

from engine.books import DEPTH, INFO, capture, levels, parameters

NOW = 1_800_000_000_000
VALID = {'t': NOW, 'a': [['101', '1'], ['102', '3']], 'b': [['99', '1'], ['98', '2']]}
FILTERS = [
    dict(filterType='LOT_SIZE', stepSize='0.001', minQty='0.001', maxQty='400'),
    dict(filterType='PRICE_FILTER', tickSize='0.01'),
    dict(filterType='TRADE_AMOUNT', marketOrderMinAmount='10', marketOrderMaxAmount='200000',
         minAmount='10', maxAmount='400000'),
]
EXCHANGE = dict(symbols=[dict(symbol=s+'USD', filters=FILTERS) for s in ('BTC', 'ETH')])


def test_depth_requires_positive_monotone_uncrossed_recent_quotes() -> None:
    assert levels(VALID, NOW)['b'][0] == [99, 1]
    for invalid in [dict(t=NOW-60001), dict(t=NOW+10001), dict(a=[]), dict(b=[[102, 3]]),
                    dict(a=[[100, 'NaN']]), dict(b=[[99, 2], [99, 1]]),
                    dict(b=[[98, 1], [99, 1]]), dict(b=[[99, -1]]), dict(a=[[101, 2]]*201)]:
        with pytest.raises(ValueError):
            levels({**VALID, **invalid}, NOW)


def test_rules_are_from_symbol_filters() -> None:
    result = parameters(EXCHANGE, 'BTC')
    assert result['maximum'] == 200000 and result['limitMax'] == 400000
    assert result['step'] == .001 and result['tick'] == .01
    broken = deepcopy(EXCHANGE)
    broken['symbols'][0]['filters'][0]['stepSize'] = '0'
    with pytest.raises(ValueError):
        parameters(broken, 'BTC')


def test_capture_keeps_verified_copy_on_outage_and_labels_its_real_time() -> None:
    def source(url: str) -> tuple:
        assert url in [INFO, DEPTH.format(sym='BTC'), DEPTH.format(sym='ETH')]
        return EXCHANGE if url == INFO else VALID, dict(url=url, retrieved=NOW, sha256='3'*64)

    old = capture(source)
    assert set(old) == {'BTC', 'ETH'}
    assert old['BTC']['info']['url'] == INFO

    def missing(url: str) -> tuple:
        if url == INFO or 'ETH' in url:
            raise OSError
        return dict(VALID, t=NOW+5000), dict(url=url, retrieved=NOW+5000, sha256='4'*64)

    assert capture(missing) == {}
    new = capture(missing, old)
    assert new['BTC']['t'] == NOW+5000 and new['BTC']['info']['retrieved'] == NOW
    assert new['ETH'] == old['ETH']
    assert capture(source, new)['BTC'] == new['BTC']


@pytest.mark.skipif(not (Path(__file__).parents[1]/'raw/digital.json').exists(), reason='requires a local build')
def test_real_hourly_seed_contains_consistent_public_market_info() -> None:
    payload = json.loads((Path(__file__).parents[1]/'raw/digital.json').read_bytes())
    for sym in ('BTC', 'ETH'):
        book = payload['books'][sym]
        assert levels(book, book['retrieved'])['t'] <= payload['generated']+10000
        assert book['url'] == DEPTH.format(sym=sym)
