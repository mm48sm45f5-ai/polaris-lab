"""Fetch only allowlisted public sources. Atomic per-source refresh, immutable local vintages."""
import argparse
import csv
import hashlib
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from time import sleep

from engine.catalog import CBOE, FRED, TICKERS, URLS

RAW = Path(__file__).resolve().parents[1] / 'raw'


def validate(key: str, data: bytes) -> None:
    if key in TICKERS:
        obj = json.loads(data)['chart']['result'][0]
        if obj['meta']['symbol'] != key or len(obj['timestamp']) < 2:
            raise ValueError('symbol/history mismatch')
    elif key in FRED or key in CBOE or key == 'COR1M_CHECK':
        lines = data.decode('utf-8-sig').splitlines()
        header = next(csv.reader(lines))
        if (key in FRED and key not in header) or len(lines) < 60 or len(header) < 2:
            raise ValueError('bad CSV')
    elif key == 'FOMC':
        if b'fomc-meeting' not in data:
            raise ValueError('bad calendar')
    elif key == 'ISSUE':
        if not isinstance(json.loads(data), list):
            raise ValueError('bad announcement list')
    elif not json.loads(data)['data']:
        raise ValueError('empty Treasury feed')


def fetch(key: str, refresh: bool = False, root: Path = RAW) -> str:
    location = root / key
    pointer = location / 'latest.json'
    if pointer.exists() and not refresh:
        return 'cached'
    for attempt in range(3):
        try:
            result = subprocess.run(['curl', '--disable', '--fail', '--location', '--silent', '--show-error',
                                     '--proto', '=https', '--max-time', '45', '--connect-timeout', '10',
                                     *(['-A', 'Mozilla/5.0'] if key in TICKERS else ['--http1.1']),
                                     URLS[key]], check=True, capture_output=True)
            data = result.stdout
            validate(key, data)
            sha = hashlib.sha256(data).hexdigest()
            location.mkdir(parents=True, exist_ok=True)
            content = location / sha
            if not content.exists():
                tmp = location / 'payload.tmp'
                tmp.write_bytes(data)
                tmp.replace(content)
            stamp = datetime.now(timezone.utc).isoformat(timespec='seconds')
            record = json.dumps(dict(key=key, url=URLS[key], sha256=sha, retrieved=stamp))
            (location / (stamp.replace(':', '') + '.json')).write_text(record)
            tmp = location / 'latest.tmp'
            tmp.write_text(record)
            tmp.replace(pointer)
            return 'updated'
        except (ValueError, KeyError, TypeError, IndexError, subprocess.CalledProcessError) as exc:
            if attempt == 2:
                print(key, 'failed', type(exc).__name__, getattr(exc, 'returncode', ''), flush=True)
                return 'failed'
            sleep(2**attempt)
    raise RuntimeError


def read(key: str, root: Path = RAW) -> tuple[dict, bytes]:
    d = root / key
    meta = json.loads((d / 'latest.json').read_text())
    content = (d / meta['sha256']).read_bytes()
    if hashlib.sha256(content).hexdigest() != meta['sha256']:
        raise ValueError(f'Corrupt series {key}')
    return meta, content


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', action='store_true')
    parser.add_argument('keys', nargs='*')
    args = parser.parse_args()
    keys = args.keys or list(URLS)
    if set(keys) - URLS.keys():
        parser.error('unknown series')
    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(lambda name: fetch(name, args.refresh), keys))
    print({result: results.count(result) for result in set(results)})
    if 'failed' in results:
        raise SystemExit(1)
