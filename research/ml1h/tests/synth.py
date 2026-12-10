"""Testler için sentetik 1H + günlük arşiv dizini üretir."""
import json
import os
from datetime import datetime, timedelta, timezone, date

import numpy as np

from research.ml1h.data import NY


def business_days(start, n):
    out, d = [], start
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d += timedelta(days=1)
    return out


def write_archive(root, symbols, *, seed=3, n_daily=300, n_intraday_days=30, start=date(2019, 6, 3)):
    """`root/1H/<SYM>.json` ve `root/1D/<SYM>.json` yazar; (1H dizini, 1D dizini) döner."""
    rng = np.random.default_rng(seed)
    d1h, d1d = os.path.join(root, '1H'), os.path.join(root, '1D')
    os.makedirs(d1h, exist_ok=True)
    os.makedirs(d1d, exist_ok=True)
    days = business_days(start, n_daily)
    for sym in symbols:
        c = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, n_daily)))
        daily = []
        for d, px in zip(days, c):
            t = int(datetime(d.year, d.month, d.day, tzinfo=timezone.utc).timestamp())
            daily.append([t, px, px * 1.01, px * 0.99, px, 1000])
        hourly = []
        px = 100.0
        for d in days[-n_intraday_days:]:
            for s in range(7):
                t = int(datetime(d.year, d.month, d.day, 9 + s, 30, tzinfo=NY).timestamp())
                o = px
                px = px * float(np.exp(rng.normal(0, 0.004)))
                hourly.append([t, o, max(o, px) * 1.001, min(o, px) * 0.999, px, int(rng.integers(100, 200))])
        with open(os.path.join(d1h, sym + '.json'), 'w') as f:
            json.dump(hourly, f)
        with open(os.path.join(d1d, sym + '.json'), 'w') as f:
            json.dump(daily, f)
    return d1h, d1d
