"""Uç dilim getirileri, güne göre kümeli bootstrap, sıra korelasyonu ve önceden sabit aday kuralı."""
import math

import numpy as np
import pandas as pd

TAIL = 0.10
MIN_UNIVERSE = 10
FEE = 0.0015
SIDES = ('long', 'short')


def _frame(panel, pred, target):
    ex, raw = 'ex_' + target, 'raw_' + target
    f = panel.loc[pred.index, ['time', 'day', ex, raw]].copy()
    f['pred'] = pred.to_numpy()
    f = f[f[ex].notna() & f[raw].notna()]
    f['n'] = f.groupby('time')['pred'].transform('size')
    return f[f['n'] >= MIN_UNIVERSE].rename(columns={ex: 'ex', raw: 'raw'})


def tail_returns(panel, pred, target):
    """Her karar anı: en yüksek/en düşük `max(1, floor(n·TAIL))` tahminin fazla ve net getirisi."""
    f = _frame(panel, pred, target)
    k = np.maximum(1, np.floor(f['n'] * TAIL + 1e-9)).astype(int)
    r_desc = f.groupby('time')['pred'].rank(method='first', ascending=False)
    r_asc = f.groupby('time')['pred'].rank(method='first', ascending=True)
    lg, sh = f[r_desc <= k], f[r_asc <= k]
    out = pd.DataFrame({
        'long_ex': lg.groupby('time')['ex'].mean(),
        'short_ex': -sh.groupby('time')['ex'].mean(),
        'long_net': lg.groupby('time')['raw'].mean() - FEE,
        'short_net': -sh.groupby('time')['raw'].mean() - FEE,
        'n': f.groupby('time')['n'].first(),
        'day': f.groupby('time')['day'].first(),
    })
    return out


def day_bootstrap_ci(per_time, days, iterations=1000, seed=7):
    """Günleri yerine koyarak çeker (gün içindeki anlar birlikte); anlar ortalamasının %95 GA'sı."""
    v = pd.Series(np.asarray(per_time, dtype=float))
    d = pd.Series(np.asarray(days))
    ok = v.notna().to_numpy()
    g = v[ok].groupby(d[ok].to_numpy())
    sums, cnts = g.sum().to_numpy(), g.size().to_numpy().astype(float)
    if len(sums) == 0:
        return math.nan, math.nan
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(sums), size=(iterations, len(sums)))
    stats = sums[idx].sum(axis=1) / cnts[idx].sum(axis=1)
    return float(np.quantile(stats, 0.025)), float(np.quantile(stats, 0.975))


def spearman_by_time(panel, pred, target):
    """Karar anı başına tahmin–fazla getiri Spearman korelasyonu; anların ortalaması."""
    f = _frame(panel, pred, target)
    f['rp'] = f.groupby('time')['pred'].rank()
    f['re'] = f.groupby('time')['ex'].rank()
    f['rpe'] = f['rp'] * f['re']
    f['rp2'] = f['rp'] ** 2
    f['re2'] = f['re'] ** 2
    m = f.groupby('time')[['rp', 're', 'rpe', 'rp2', 're2']].mean()
    cov = m['rpe'] - m['rp'] * m['re']
    var_p = m['rp2'] - m['rp'] ** 2
    var_e = m['re2'] - m['re'] ** 2
    den = np.sqrt(var_p * var_e)
    rho = (cov / den.where(den > 1e-12)).clip(-1, 1)
    return float(rho.mean())


def _side_stats(tr, side, iterations=1000):
    lo, hi = day_bootstrap_ci(tr[side + '_ex'], tr['day'], iterations=iterations)
    return {'mean': float(tr[side + '_ex'].mean()), 'lo': lo, 'hi': hi, 'net': float(tr[side + '_net'].mean())}


def summarize(panel, pred, target, years, iterations=1000):
    """`{yıl: {long, short, ic, n_times}, 'all': {...}}`."""
    yr = panel.loc[pred.index, 'year']
    out = {}
    for y in list(years) + ['all']:
        p = pred if y == 'all' else pred[(yr == y).to_numpy()]
        if y != 'all' and p.empty:
            continue
        tr = tail_returns(panel, p, target)
        out[y] = {s: _side_stats(tr, s, iterations) for s in SIDES}
        out[y]['ic'] = spearman_by_time(panel, p, target)
        out[y]['n_times'] = int(len(tr))
    return out


def select_candidates(summaries, years):
    """Aday: GA alt > 0 en az 3/4 yılda, birleşik net > 0, IC > 0 en az 3/4 yılda."""
    need = math.ceil(0.75 * len(years))
    got = []
    for target, s in summaries.items():
        ic_ok = sum(1 for y in years if y in s and s[y]['ic'] > 0) >= need
        for side in SIDES:
            ci_ok = sum(1 for y in years if y in s and s[y][side]['lo'] > 0) >= need
            net_ok = s['all'][side]['net'] > 0
            if ci_ok and net_ok and ic_ok:
                got.append({'target': target, 'side': side})
    return got
