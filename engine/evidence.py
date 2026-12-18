"""Matched rolling evaluation of predictive and contemporaneous evidence.

All hypotheses and windows are fixed in the module, not selected by the evaluation.
The contemporaneous residual diagnostic never enters a forecast.
"""
from math import erfc, sqrt
import numpy as np

from engine.catalog import ANCHORS
from engine.features import change, window

TRAIN = 126
BLOCK = 10
REPEATS = 500


def hac(x: np.ndarray, y: np.ndarray, lags: int = 5) -> tuple[float, float, float]:
    gram = np.linalg.pinv(x.T @ x)
    coef = gram @ x.T @ y
    u = x * (y - x @ coef)[:, None]
    meat = u.T @ u
    for j in range(1, lags + 1):
        cross = u[j:].T @ u[:-j]
        meat += (1 - j/(lags + 1)) * (cross + cross.T)
    se = sqrt(max(1e-14, (gram @ meat @ gram)[-1, -1]))
    t = coef[-1]/se
    return float(coef[-1]), t, erfc(abs(t)/sqrt(2))


def fdr(values: list[float]) -> np.ndarray:
    order = np.argsort(values)
    q = np.empty(len(order))
    adjusted = np.asarray(values)[order] * len(order) / np.arange(1, len(order)+1)
    q[order] = np.minimum(1, np.minimum.accumulate(adjusted[::-1])[::-1])
    return q


def covariance(y: np.ndarray, w: np.ndarray) -> np.ndarray:
    second = (y.T * (w / w.sum())) @ y
    return .85 * second + .15 * np.diag(np.diag(second)) + np.eye(y.shape[1])*1e-6


def log_score(y: np.ndarray, cov: np.ndarray) -> float:
    return -.5 * (np.linalg.slogdet(cov)[1] + y @ np.linalg.solve(cov, y))


def abs_corr(y: np.ndarray) -> np.ndarray:
    # Each resampled path uses the same eight return series and the same 28 pairs.
    z = y - y.mean(-2, keepdims=True)
    z = z / np.maximum(np.linalg.norm(z, axis=-2, keepdims=True), 1e-10)
    r = z.swapaxes(-2, -1) @ z
    a, b = np.triu_indices(y.shape[-1], 1)
    return abs(r[..., a, b]).mean(-1)


def bootstrap(n: int) -> np.ndarray:
    rng = np.random.default_rng(20261216)
    starts = rng.integers(0, n-BLOCK+1, (REPEATS, (n+BLOCK-1)//BLOCK))
    return (starts[:, :, None] + np.arange(BLOCK)).reshape(REPEATS, -1)[:, :n]


def test_candidate(y: np.ndarray, state: np.ndarray, ctrl: np.ndarray, indices: np.ndarray) -> dict:
    # Day t state predicts t+1 returns. Last training label is known on t.
    delta = np.diff(state)
    ll, base, extra = [], [], []
    factors = np.column_stack([np.ones(len(y)), y[:, 0], y[:, 3]])
    other = np.delete(y, [0, 3], axis=1)
    for t in range(TRAIN, len(y)):
        past = slice(t-TRAIN, t)
        weights = np.exp(-np.arange(TRAIN-1, -1, -1)*np.log(2)/42)
        kernel = np.exp(-.5*((state[past]-state[t])/15)**2)
        b = covariance(y[past], weights)
        a = covariance(y[past], weights * (.4 + .6*kernel))
        ll.append(log_score(y[t], a)-log_score(y[t], b))
        # Estimate on past observations, apply to realized simultaneous factors.
        for design, buf in [(factors, base), (np.column_stack([factors, delta]), extra)]:
            beta = np.linalg.lstsq(design[past], other[past], rcond=1e-10)[0]
            buf.append(other[t] - design[t] @ beta)
    ll = np.array(ll)
    base, extra = np.array(base), np.array(extra)
    ll_ci = np.quantile(ll[indices].mean(1), [.05, .95])
    change_corr = abs_corr(base[indices]) - abs_corr(extra[indices])
    corr_ci = np.quantile(change_corr, [.05, .95])
    wins = sum(group.mean() > 0 for group in np.array_split(ll, 5))
    # Coefficients in percentage points per +10 score. This is inference, not a P&L.
    x = np.column_stack([ctrl, (state[:-1]-50)/10])
    coef, t, p = hac(x[TRAIN:], y[TRAIN:, 0])
    return dict(ll=ll.mean(), llCI=ll_ci, residual=abs_corr(base)-abs_corr(extra),
                resCI=corr_ci, wins=wins, t=t, coef=coef, p=p,
                risk=bool(ll_ci[0] > 0 and corr_ci[0] > 0 and wins >= 4))


def evaluate(data: dict, panel: dict) -> dict:
    start = panel['start']
    days = data['days']
    spy = data['price']['SPY']
    levels = np.nanmean(np.array([r['f'] for r in panel['rows']]), axis=2)
    y = np.column_stack([change(data['price'][k])[start+1:] for k in ANCHORS])
    ctrl = np.column_stack([np.ones(len(spy)), change(spy, 20),
                            window(change(spy), 20).std(1)])[start:-1]
    if not np.isfinite(y).all():
        raise ValueError('Ten anchors must share the same historical window')
    indices = bootstrap(len(y)-TRAIN)
    tests = [test_candidate(y, column, ctrl, indices) for column in levels.T]
    for entry, q in zip(tests, fdr([e['p'] for e in tests])):
        entry['q'] = q
    rng = np.random.default_rng(971)
    noise = [test_candidate(y, rng.normal(50, 15, len(levels)), ctrl, indices) for _ in range(10)]
    return dict(first=days[start+TRAIN+1], last=days[-1], n=len(y)-TRAIN, tests=tests,
                noiseRisk=sum(e['risk'] for e in noise), noiseT=sum(abs(e['t']) > 1.96 for e in noise))
