"""İleri getiri etiketleri: giriş t+1 barın açılışı, çıkış ilgili günün son bar kapanışı."""
import numpy as np
import pandas as pd

HORIZONS = ('h_gun', 'h_2g', 'h_10g')
HORIZON_DAYS = {'h_gun': 0, 'h_2g': 2, 'h_10g': 10}


def forward_returns(df1h):
    """Her bar için `raw_<h>` basit ileri getirisi; tanımsızsa NaN. İşlem günleri = verideki günler."""
    day = df1h['day'].to_numpy()
    days, day_idx = np.unique(day, return_inverse=True)
    last_close = df1h.groupby(day_idx)['close'].last().to_numpy()
    opens = df1h['open'].to_numpy(dtype=float)
    n = len(df1h)
    entry = np.full(n, np.nan)
    entry[:-1] = opens[1:]
    same_day_next = np.zeros(n, dtype=bool)
    same_day_next[:-1] = day_idx[1:] == day_idx[:-1]
    out = {}
    for h in HORIZONS:
        k = HORIZON_DAYS[h]
        target = day_idx + k
        ok = target < len(days)
        exit_px = np.full(n, np.nan)
        exit_px[ok] = last_close[target[ok]]
        r = exit_px / entry - 1
        if k == 0:
            r = np.where(same_day_next, r, np.nan)
        out['raw_' + h] = r
    return pd.DataFrame(out, index=df1h.index)


def add_excess(panel, cols):
    """`ex_<h>` = raw − aynı `time` anındaki (değeri olan hisseler) ortalaması."""
    panel = panel.copy()
    for c in cols:
        mean = panel.groupby('time')[c].transform('mean')
        panel['ex_' + c.removeprefix('raw_')] = panel[c] - mean
    return panel
