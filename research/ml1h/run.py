"""Proje D koşucusu: `python3 -m research.ml1h.run --split tune|pre ...`."""
import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone

import pandas as pd

from .evaluate import select_candidates, summarize
from .features import ALL_FEATURES, FEATURE_GROUPS
from .labels import HORIZONS
from .panel import CS_RANK_COLS, build_panel
from .report import format_pre_markdown, format_tune_markdown
from .train import LGB_PARAMS, TEST_YEARS, fit_predict, random_predictions, walk_forward

TUNE_MAX_TIME = int(datetime(2023, 1, 1, tzinfo=timezone.utc).timestamp())
HOLDOUT_MIN_TIME = TUNE_MAX_TIME
LOCK_NAME = '.final-1h-ml.lock'
NON_STOCKS = {'SPY', 'QQQ'}
FX = ['fx_' + c for c in CS_RANK_COLS]
FEATURE_SETS = {
    'full': ALL_FEATURES + FX,
    'no4h': [c for c in ALL_FEATURES if c not in FEATURE_GROUPS['4h']] + FX,
    'daily_mkt': FEATURE_GROUPS['daily'] + FEATURE_GROUPS['market'] + ['fx_fd_ret_20', 'fx_fd_ret_60'],
}
SET_ORDER = ('full', 'no4h', 'daily_mkt', 'random')


class Ml1hError(RuntimeError):
    pass


def model_params():
    p = dict(LGB_PARAMS)
    if os.environ.get('ML1H_FAST') == '1':
        p['n_estimators'] = 30
    return p


def read_symbols(path):
    with open(path) as f:
        return [s.strip().upper() for s in f if s.strip() and not s.startswith('#')]


def parse_args(argv):
    ap = argparse.ArgumentParser(prog='research.ml1h.run', description='1H/4H makine öğrenmesi deneyi (Proje D)')
    ap.add_argument('--split', choices=['tune', 'pre'], required=True)
    ap.add_argument('--data', required=True, help='1H JSON dizini')
    ap.add_argument('--daily', required=True, help='günlük (1D) JSON dizini')
    ap.add_argument('--symbols-file', default='benchmarks/ayar_seti_1d.txt')
    ap.add_argument('--exclude-file', default='benchmarks/ayar_seti_1d.txt')
    ap.add_argument('--candidate', default='')
    ap.add_argument('--write-candidate', default='')
    ap.add_argument('--lock-dir', default='benchmarks')
    ap.add_argument('--out', default='')
    ap.add_argument('--bootstrap', type=int, default=1000)
    ap.add_argument('--cache', default='research/ml1h/cache')
    ap.add_argument('--force-final', action='store_true')
    return ap.parse_args(argv)


def _log(msg):
    print(msg, file=sys.stderr, flush=True)


def _write_outputs(prefix, md, payload):
    if not prefix:
        return
    os.makedirs(os.path.dirname(os.path.abspath(prefix)), exist_ok=True)
    with open(prefix + '.md', 'w') as f:
        f.write(md)
    with open(prefix + '.json', 'w') as f:
        json.dump(payload, f, ensure_ascii=False, indent=2, default=str)


def run_tune(a):
    if a.write_candidate and os.path.exists(a.write_candidate):
        raise Ml1hError(f'Aday dosyası zaten var: {a.write_candidate}')
    syms = read_symbols(a.symbols_file)
    _log(f'panel kuruluyor: {len(syms)} hisse')
    panel = build_panel(a.data, a.daily, syms, max_time=TUNE_MAX_TIME, cache=a.cache)
    params = model_params()
    summaries = {s: {} for s in SET_ORDER}
    rnd = random_predictions(panel)
    for h in HORIZONS:
        target = 'ex_' + h
        for s in SET_ORDER:
            _log(f'{h} / {s}')
            if s == 'random':
                pred = rnd[panel['year'].isin(TEST_YEARS).to_numpy()]
            else:
                pred = walk_forward(panel, FEATURE_SETS[s], target, params=params)
            summaries[s][h] = summarize(panel, pred, h, TEST_YEARS, iterations=a.bootstrap)
    candidates = select_candidates(summaries['full'], TEST_YEARS)
    result = {
        'split': 'tune', 'generatedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'symbols': sorted(panel['symbol'].unique().tolist()), 'rows': int(len(panel)),
        'testYears': list(TEST_YEARS), 'params': params, 'featureSets': FEATURE_SETS,
        'summaries': summaries, 'candidates': candidates, 'bootstrap': a.bootstrap,
    }
    if a.write_candidate and candidates:
        with open(a.write_candidate, 'x') as f:
            json.dump({'candidates': candidates, 'features': 'full', 'params': params,
                       'selectedAt': result['generatedAt']}, f, ensure_ascii=False, indent=2)
        result['candidateFile'] = a.write_candidate
    _write_outputs(a.out, format_tune_markdown(result), result)
    return result


def _holdout_symbols(a):
    exclude = set(read_symbols(a.exclude_file)) if a.exclude_file else set()
    have = {f[:-5].upper() for f in os.listdir(a.data) if f.endswith('.json')}
    daily = {f[:-5].upper() for f in os.listdir(a.daily) if f.endswith('.json')}
    return sorted((have & daily) - exclude - NON_STOCKS)


def run_pre(a):
    if not a.candidate or not os.path.exists(a.candidate):
        raise Ml1hError('Aday dosyası gerekli (--candidate)')
    with open(a.candidate) as f:
        cand = json.load(f)
    cands = cand.get('candidates') or []
    if not cands:
        raise Ml1hError('Aday yok: ön sınav koşulmaz')
    lock = os.path.join(a.lock_dir, LOCK_NAME)
    if os.path.exists(lock) and not a.force_final:
        raise Ml1hError(f'1H ön sınav zaten koşuldu: {lock}. Yeniden koşmak sonucu ayar verisine çevirir; '
                        'gerçekten gerekiyorsa --force-final.')
    feats = FEATURE_SETS[cand.get('features', 'full')]
    params = model_params()
    tune_syms = read_symbols(a.exclude_file)
    _log('ayar paneli kuruluyor')
    tune = build_panel(a.data, a.daily, tune_syms, max_time=TUNE_MAX_TIME, cache=a.cache)
    hold_syms = _holdout_symbols(a)
    _log(f'görülmemiş panel kuruluyor: {len(hold_syms)} hisse')
    hold = build_panel(a.data, a.daily, hold_syms, min_time=HOLDOUT_MIN_TIME, cache=a.cache)
    joined = pd.concat([tune, hold], ignore_index=True)
    tr = joined.index[:len(tune)].to_numpy()
    te = joined.index[len(tune):].to_numpy()
    results = []
    for c in cands:
        h, side = c['target'], c['side']
        target = 'ex_' + h
        pred = pd.Series(fit_predict(joined, feats, target, tr, te, params), index=te)
        summ = summarize(joined, pred, h, [], iterations=a.bootstrap)['all']
        s = summ[side]
        checks = {'ci': bool(s['lo'] > 0), 'net': bool(s['net'] > 0)}
        digest = hashlib.sha256(pred.to_numpy().tobytes()).hexdigest()[:16]
        results.append({'target': h, 'side': side, 'summary': summ, 'checks': checks,
                        'pass': all(checks.values()), 'predHash': digest})
    result = {
        'split': 'pre', 'generatedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'symbols': hold_syms, 'rows': int(len(hold)), 'params': params, 'results': results,
        'bootstrap': a.bootstrap,
    }
    os.makedirs(a.lock_dir, exist_ok=True)
    with open(lock, 'w') as f:
        json.dump({'generatedAt': result['generatedAt'], 'symbols': len(hold_syms),
                   'candidates': cands}, f, ensure_ascii=False, indent=2)
    _write_outputs(a.out, format_pre_markdown(result), result)
    return result


def main(argv=None):
    a = parse_args(argv)
    return run_tune(a) if a.split == 'tune' else run_pre(a)


if __name__ == '__main__':
    try:
        main()
    except Ml1hError as e:
        print(f'hata: {e}', file=sys.stderr)
        sys.exit(1)
