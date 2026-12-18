"""Build the portable static research application from independently captured inputs."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import numpy as np

from engine.catalog import ANCHORS, ASSETS
from engine.feed import load_inputs, market_day
from engine.fetch import RAW
from engine.features import feature_panel, regressions
from engine.evidence import evaluate

ROOT = Path(__file__).resolve().parents[1]


def plain(obj):
    if isinstance(obj, dict):
        return {k: plain(v) for k, v in obj.items()}
    if isinstance(obj, (tuple, list, np.ndarray)):
        return [plain(v) for v in obj]
    if isinstance(obj, (float, np.floating)):
        return round(float(obj), 7) if math.isfinite(obj) else None
    if isinstance(obj, np.integer):
        return int(obj)
    return obj


def snapshot(cutoff: str, root: Path = RAW) -> dict:
    data = load_inputs(cutoff, root)
    panel = feature_panel(data)
    evidence = evaluate(data, panel)
    first = panel.pop('start')
    for k in panel['liq']:
        panel['liq'][k] = panel['liq'][k][first:]
    prices = {k: data['price'][k][first:] for k in ASSETS}
    prices['CASH'] = data['price']['BIL'][first:]
    return plain(dict(**panel, evidence=evidence, prices=prices, assets=ASSETS, anchors=ANCHORS,
                      dates=data['days'][first:], source=data['source'], events=data['events'],
                      beta=regressions(data), retrieved=data['retrieved'], sessions=len(data['days']),
                      first=data['days'][0], version='1.2'))


def package(standalone: str = '', source: Path = RAW) -> None:
    dist = ROOT / 'offline'
    dist.mkdir(exist_ok=True)
    payload = (source / 'snapshot.json').read_text()
    (dist / 'data.js').write_text('const SNAPSHOT=' + payload.replace('<', r'\u003c') + ';\n')
    with (dist / 'data.js').open('a') as js:
        js.write('globalThis.POLARIS_HOUR=' + (source / 'digital.json').read_text().replace('<', r'\u003c') + ';\n')
    for src in (ROOT / 'web').iterdir():
        if src.suffix in {'.js', '.html', '.css', '.svg'}:
            (dist / src.name).write_bytes(src.read_bytes())
    if standalone:
        html = (dist / 'index.html').read_text()
        for js in ['data.js', 'model.js', 'research.js', 'simulation.js', 'validation.js', 'compare.js', 'training.js', 'modules.js', 'app.js']:
            html = html.replace(f'<script src="{js}"></script>',
                                '<script>' + (dist / js).read_text() + '</script>')
        html = html.replace('<link rel="stylesheet" href="style.css">',
                            '<style>' + (dist / 'style.css').read_text() + '</style>')
        Path(standalone).write_text(html)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--as-of', default=market_day())
    parser.add_argument('--web-only', action='store_true')
    parser.add_argument('--standalone', default='')
    args = parser.parse_args()
    if not args.web_only:
        result = snapshot(args.as_of)
        out = ROOT / 'raw/snapshot.json'
        tmp = out.with_suffix('.tmp')
        tmp.write_text(json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(',', ':')))
        stamp = result['dates'][-1]
        fingerprint = hashlib.sha256(tmp.read_bytes()).hexdigest()[:16]
        archive = ROOT / 'raw' / 'snapshots' / stamp
        archive.mkdir(parents=True, exist_ok=True)
        version = archive / (fingerprint + '.json')
        if not version.exists():
            version.write_bytes(tmp.read_bytes())
        tmp.replace(out)
        print(result['dates'][0], result['dates'][-1], len(result['dates']), len(result['prices']))
        print('Snapshot', fingerprint, 'OOS sessions', result['evidence']['n'])
    package(args.standalone)
