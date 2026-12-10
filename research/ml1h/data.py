"""1H bar yükleme ve 4H türetme (saf, ağ erişimi yok)."""
import json
from zoneinfo import ZoneInfo

import pandas as pd

NY = ZoneInfo('America/New_York')
COLS = ['time', 'open', 'high', 'low', 'close', 'volume']
# 4H blokları: slot 0-3 (09:30-12:30 barları) ve slot 4-6 (13:30-15:30)
BLOCK_1_SLOTS = 4


def _tag_day_slot(df):
    ny = pd.to_datetime(df['time'], unit='s', utc=True).dt.tz_convert(NY)
    df['day'] = ny.dt.date
    df['slot'] = df.groupby('day').cumcount()
    return df


def load_bars(path):
    """`[[t,o,h,l,c,v],...]` JSON dosyasını zamana göre sıralı DataFrame'e çevirir; `day` (NY tarihi) ve `slot` ekler."""
    with open(path) as f:
        raw = json.load(f)
    df = pd.DataFrame(raw, columns=COLS)
    df['time'] = df['time'].astype('int64')
    df = df.sort_values('time', kind='mergesort').drop_duplicates('time').reset_index(drop=True)
    return _tag_day_slot(df)


def derive_4h(df1h):
    """1H barlardan 4H barlar: blok 1 = günün ilk 4 barı, blok 2 = kalanlar; zaman = bloğun ilk barı."""
    g = df1h.assign(block=(df1h['slot'] >= BLOCK_1_SLOTS).astype(int))
    out = g.groupby(['day', 'block'], sort=True).agg(
        time=('time', 'first'), open=('open', 'first'), high=('high', 'max'),
        low=('low', 'min'), close=('close', 'last'), volume=('volume', 'sum'),
    ).reset_index()
    out = out.sort_values('time').reset_index(drop=True)
    out = out[COLS]
    return _tag_day_slot(out)


def load_daily(path):
    """Günlük arşiv (`final/1D`) dosyası: bar zamanı 00:00 UTC, `day` = UTC tarihi."""
    with open(path) as f:
        raw = json.load(f)
    df = pd.DataFrame(raw, columns=COLS)
    df['time'] = df['time'].astype('int64')
    df = df.sort_values('time', kind='mergesort').drop_duplicates('time').reset_index(drop=True)
    df['day'] = pd.to_datetime(df['time'], unit='s', utc=True).dt.date
    return df
