"""Hisse başına sızıntısız özellikler (1H, türetilmiş 4H, tamamlanmış günlük, piyasa).

Liste ayar koşusundan önce sabittir; sonuca bakıp eklenmez.
"""
import numpy as np
import pandas as pd

from .data import derive_4h

MIN_1H_BARS = 35
MIN_DAILY_BARS = 252
VOL_LOOKBACK_DAYS = 20

FEATURE_GROUPS = {
    '1h': ['f1h_ret_1', 'f1h_ret_3', 'f1h_ret_7', 'f1h_ret_14', 'f1h_ret_35', 'f1h_rsi14', 'f1h_atrp14',
           'f1h_ema20_dist', 'f1h_ema50_dist', 'f1h_vol_ratio', 'f1h_range_pos', 'f1h_gap', 'f1h_slot'],
    '4h': ['f4h_ret_1', 'f4h_ret_2', 'f4h_ret_5', 'f4h_ret_10', 'f4h_rsi14', 'f4h_atrp14', 'f4h_ema20_dist'],
    'daily': ['fd_ret_1', 'fd_ret_5', 'fd_ret_20', 'fd_ret_60', 'fd_ret_252_21', 'fd_sma50_dist', 'fd_sma200_dist',
              'fd_high52_dist', 'fd_atrp14'],
    'market': ['fm_spy_ret_1', 'fm_spy_ret_7', 'fm_spy_atrp14', 'fm_spy_above200'],
}
ALL_FEATURES = [c for g in FEATURE_GROUPS.values() for c in g]


def _rsi(close, n=14):
    d = close.diff()
    up = d.clip(lower=0).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    dn = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    rs = up / dn
    return 100 - 100 / (1 + rs)


def _atrp(df, n=14):
    prev = df['close'].shift(1)
    tr = pd.concat([df['high'] - df['low'], (df['high'] - prev).abs(), (df['low'] - prev).abs()], axis=1).max(axis=1)
    return tr.ewm(alpha=1 / n, adjust=False, min_periods=n).mean() / df['close']


def _ema_dist(close, n):
    return close / close.ewm(span=n, adjust=False, min_periods=n).mean() - 1


def _hourly(df):
    c = df['close']
    f = pd.DataFrame(index=df.index)
    for k in (1, 3, 7, 14, 35):
        f[f'f1h_ret_{k}'] = c / c.shift(k) - 1
    f['f1h_rsi14'] = _rsi(c)
    f['f1h_atrp14'] = _atrp(df)
    f['f1h_ema20_dist'] = _ema_dist(c, 20)
    f['f1h_ema50_dist'] = _ema_dist(c, 50)
    prev_mean = df.groupby('slot')['volume'].transform(
        lambda v: v.shift(1).rolling(VOL_LOOKBACK_DAYS, min_periods=VOL_LOOKBACK_DAYS).mean())
    f['f1h_vol_ratio'] = df['volume'] / prev_mean
    hi = df.groupby('day')['high'].cummax()
    lo = df.groupby('day')['low'].cummin()
    rng = hi - lo
    f['f1h_range_pos'] = np.where(rng > 0, (c - lo) / rng.where(rng > 0, 1), 0.5)
    day_open = df.groupby('day')['open'].transform('first')
    last_close = df.groupby('day')['close'].last()
    prev_close = df['day'].map(last_close.shift(1))
    f['f1h_gap'] = day_open / prev_close - 1
    f['f1h_slot'] = df['slot'].astype(float)
    return f


def _four_hour(df):
    """4H özellikleri; her 1H satırına yalnız o anda tamamlanmış son blok eşlenir."""
    df4 = derive_4h(df)
    c = df4['close']
    g = pd.DataFrame(index=df4.index)
    for k in (1, 2, 5, 10):
        g[f'f4h_ret_{k}'] = c / c.shift(k) - 1
    g['f4h_rsi14'] = _rsi(c)
    g['f4h_atrp14'] = _atrp(df4)
    g['f4h_ema20_dist'] = _ema_dist(c, 20)
    # 1H satırının bloğu: (gün, blok) → df4 sırası
    block = (df['slot'] >= 4).astype(int)
    key4 = pd.MultiIndex.from_arrays([df4['day'], (df4['slot']).astype(int)])
    pos = pd.Series(np.arange(len(df4)), index=key4)
    own = pos.reindex(pd.MultiIndex.from_arrays([df['day'], block])).to_numpy()
    completed = df['slot'].isin([3, 6]).to_numpy()
    avail = np.where(completed, own, own - 1)
    out = pd.DataFrame(np.nan, index=df.index, columns=g.columns)
    ok = avail >= 0
    out.loc[ok, :] = g.to_numpy()[avail[ok].astype(int)]
    return out


def _daily_table(daily):
    c = daily['close']
    t = pd.DataFrame({'day': daily['day']})
    for k in (1, 5, 20, 60):
        t[f'fd_ret_{k}'] = c / c.shift(k) - 1
    t['fd_ret_252_21'] = c.shift(21) / c.shift(252) - 1
    t['fd_sma50_dist'] = c / c.rolling(50).mean() - 1
    t['fd_sma200_dist'] = c / c.rolling(200).mean() - 1
    t['fd_high52_dist'] = c / daily['high'].rolling(252).max() - 1
    t['fd_atrp14'] = _atrp(daily)
    t['n_daily'] = np.arange(1, len(daily) + 1)
    return t


def _prev_day_lookup(days, table):
    """Her karar günü için tablodaki `day < karar günü` olan son satır (o günün kapanışı kullanılmaz)."""
    tdays = pd.to_datetime(pd.Series(table['day'].to_numpy()))
    q = pd.to_datetime(pd.Series(np.asarray(days)))
    idx = np.searchsorted(tdays.to_numpy(), q.to_numpy(), side='left') - 1
    vals = table.drop(columns='day').to_numpy(dtype=float)
    out = np.full((len(q), vals.shape[1]), np.nan)
    ok = idx >= 0
    out[ok] = vals[idx[ok]]
    return pd.DataFrame(out, columns=table.columns.drop('day'))


def _market(df, spy1h, spy_daily):
    s = spy1h.set_index('time')
    sc = s['close']
    m = pd.DataFrame({'fm_spy_ret_1': sc / sc.shift(1) - 1, 'fm_spy_ret_7': sc / sc.shift(7) - 1,
                      'fm_spy_atrp14': _atrp(spy1h).to_numpy()}, index=s.index)
    out = m.reindex(df['time'].to_numpy())
    out.index = df.index
    sd = pd.DataFrame({'day': spy_daily['day'],
                       'above': (spy_daily['close'] > spy_daily['close'].rolling(200).mean()).astype(float)
                       .where(spy_daily['close'].rolling(200).mean().notna())})
    out['fm_spy_above200'] = _prev_day_lookup(df['day'], sd)['above'].to_numpy()
    return out


def symbol_features(df1h, daily, spy1h, spy_daily):
    """Bir hissenin her 1H satırı için özellikler; geçmiş yetersizse satır tümüyle NaN."""
    orig_index = df1h.index
    df1h = df1h.reset_index(drop=True)
    f = pd.concat([_hourly(df1h), _four_hour(df1h)], axis=1)
    dl = _prev_day_lookup(df1h['day'], _daily_table(daily))
    dl.index = df1h.index
    f = pd.concat([f, dl.drop(columns='n_daily'), _market(df1h, spy1h, spy_daily)], axis=1)
    f = f[ALL_FEATURES].astype(float)
    short = (np.arange(len(df1h)) + 1 < MIN_1H_BARS) | ~(dl['n_daily'].to_numpy() >= MIN_DAILY_BARS)
    f.loc[short, :] = np.nan
    f.index = orig_index
    return f
