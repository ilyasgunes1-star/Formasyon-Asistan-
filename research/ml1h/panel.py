"""Hisse panelini kurar: özellikler + etiketler + kesitsel sıralar (aynı karar anı içinde)."""
import hashlib
import os
import pickle
import sys

import numpy as np
import pandas as pd

from .data import load_bars, load_daily
from .features import ALL_FEATURES, symbol_features
from .labels import HORIZONS, add_excess, forward_returns

CS_RANK_COLS = ['f1h_ret_7', 'f1h_ret_35', 'fd_ret_20', 'fd_ret_60', 'f1h_vol_ratio']
MARKET_SYMBOL = 'SPY'


def _cut(df, max_time):
    return df if max_time is None else df[df['time'] <= max_time].reset_index(drop=True)


def _cache_path(cache, data_dir, daily_dir, symbols, min_time, max_time):
    key = repr((os.path.abspath(data_dir), os.path.abspath(daily_dir), list(symbols), min_time, max_time))
    return os.path.join(cache, 'panel_' + hashlib.sha256(key.encode()).hexdigest()[:16] + '.pkl')


def build_panel(data_dir, daily_dir, symbols, *, min_time=None, max_time=None, cache=None):
    """Satır = (sembol, karar anı). `max_time` sonrası barlar okunmaz; çıkışı sınırı aşan etiket NaN olur."""
    if cache is not None:
        os.makedirs(cache, exist_ok=True)
        path = _cache_path(cache, data_dir, daily_dir, symbols, min_time, max_time)
        if os.path.exists(path):
            with open(path, 'rb') as f:
                return pickle.load(f)
    spy1h = _cut(load_bars(os.path.join(data_dir, MARKET_SYMBOL + '.json')), max_time)
    spy_daily = _cut(load_daily(os.path.join(daily_dir, MARKET_SYMBOL + '.json')), max_time)
    parts = []
    for sym in symbols:
        p1, pd_ = os.path.join(data_dir, sym + '.json'), os.path.join(daily_dir, sym + '.json')
        if not (os.path.exists(p1) and os.path.exists(pd_)):
            print(f'uyarı: {sym} verisi eksik, atlandı', file=sys.stderr)
            continue
        df = _cut(load_bars(p1), max_time)
        if df.empty:
            continue
        daily = _cut(load_daily(pd_), max_time)
        f = symbol_features(df, daily, spy1h, spy_daily).astype('float32')
        fr = forward_returns(df)
        part = pd.concat([df[['time', 'day']], f, fr], axis=1)
        part.insert(0, 'symbol', sym)
        part = part.dropna(subset=ALL_FEATURES)
        if min_time is not None:
            part = part[part['time'] >= min_time]
        parts.append(part)
    panel = pd.concat(parts, ignore_index=True)
    panel['year'] = pd.to_datetime(pd.Series(panel['day'])).dt.year.astype('int16')
    panel = add_excess(panel, ['raw_' + h for h in HORIZONS])
    for c in CS_RANK_COLS:
        panel['fx_' + c] = panel.groupby('time')[c].rank(pct=True).astype('float32')
    panel = panel.sort_values(['time', 'symbol'], kind='mergesort').reset_index(drop=True)
    if cache is not None:
        with open(path, 'wb') as f:
            pickle.dump(panel, f, protocol=pickle.HIGHEST_PROTOCOL)
    return panel
