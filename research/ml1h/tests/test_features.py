import unittest
from datetime import date, datetime, timedelta

import numpy as np
import pandas as pd

from research.ml1h.data import NY
from research.ml1h.features import FEATURE_GROUPS, MIN_1H_BARS, MIN_DAILY_BARS, symbol_features


def business_days(start, n):
    out, d = [], start
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d += timedelta(days=1)
    return out


def make_inputs(seed=1, n_daily=320, n_intraday_days=40):
    rng = np.random.default_rng(seed)
    days = business_days(date(2020, 1, 1), n_daily)

    def daily_df(scale):
        c = 100 * np.exp(np.cumsum(rng.normal(0, 0.01 * scale, n_daily)))
        o = c * (1 + rng.normal(0, 0.003, n_daily))
        return pd.DataFrame({'time': np.arange(n_daily), 'open': o, 'high': np.maximum(o, c) * 1.01,
                             'low': np.minimum(o, c) * 0.99, 'close': c,
                             'volume': rng.integers(1000, 2000, n_daily).astype(float), 'day': days})

    def intraday_df(scale):
        rows = []
        px = 100.0
        for d in days[-n_intraday_days:]:
            for s in range(7):
                t = int(datetime(d.year, d.month, d.day, 9 + s, 30, tzinfo=NY).timestamp())
                o = px
                px = px * np.exp(rng.normal(0, 0.004 * scale))
                rows.append({'time': t, 'open': o, 'high': max(o, px) * 1.002, 'low': min(o, px) * 0.998,
                             'close': px, 'volume': float(rng.integers(100, 200)), 'day': d, 'slot': s})
        return pd.DataFrame(rows)

    return intraday_df(1.0), daily_df(1.0), intraday_df(0.7), daily_df(0.7)


def same(a, b):
    return bool(np.all((a == b) | (pd.isna(a) & pd.isna(b))))


class FeatureTests(unittest.TestCase):
    def setUp(self):
        self.df, self.daily, self.spy, self.spy_daily = make_inputs()
        self.full = symbol_features(self.df, self.daily, self.spy, self.spy_daily)

    def test_constants(self):
        self.assertEqual(MIN_1H_BARS, 35)
        self.assertEqual(MIN_DAILY_BARS, 252)

    def test_no_lookahead_truncation_invariance(self):
        rng = np.random.default_rng(5)
        rows = rng.choice(np.arange(MIN_1H_BARS + 5, len(self.df)), 20, replace=False)
        for t in rows:
            cut = self.df.iloc[:t + 1]
            tt = self.df['time'].iloc[t]
            spy_cut = self.spy[self.spy['time'] <= tt]
            part = symbol_features(cut, self.daily, spy_cut, self.spy_daily)
            a, b = part.iloc[t].to_numpy(), self.full.iloc[t].to_numpy()
            self.assertTrue(np.allclose(a, b, equal_nan=True, rtol=1e-9, atol=1e-12), f'satır {t}')

    def test_daily_features_use_previous_day_only(self):
        d = self.df['day'].iloc[200]
        daily2 = self.daily.copy()
        k = daily2.index[daily2['day'] == d][0]
        daily2.loc[k, ['open', 'high', 'low', 'close']] *= 10
        f2 = symbol_features(self.df, daily2, self.spy, self.spy_daily)
        fd = FEATURE_GROUPS['daily']
        today = self.df['day'] == d
        self.assertTrue(same(f2.loc[today, fd].to_numpy(), self.full.loc[today, fd].to_numpy()))
        nxt = self.df.index[self.df['day'] > d][0]
        self.assertFalse(same(f2.loc[nxt, fd].to_numpy(), self.full.loc[nxt, fd].to_numpy()))

    def test_4h_features_use_completed_blocks_only(self):
        d = self.df['day'].iloc[200]
        df2 = self.df.copy()
        m = (df2['day'] == d) & (df2['slot'] >= 4)
        df2.loc[m, ['open', 'high', 'low', 'close']] *= 1.5
        f2 = symbol_features(df2, self.daily, self.spy, self.spy_daily)
        f4 = FEATURE_GROUPS['4h']
        for slot in (4, 5):
            i = self.df.index[(self.df['day'] == d) & (self.df['slot'] == slot)][0]
            self.assertTrue(same(f2.loc[i, f4].to_numpy(), self.full.loc[i, f4].to_numpy()), f'slot {slot}')
        nxt = self.df.index[self.df['day'] > d][0]
        self.assertFalse(same(f2.loc[nxt, f4].to_numpy(), self.full.loc[nxt, f4].to_numpy()))

    def test_volume_ratio_excludes_today(self):
        df2 = self.df.copy()
        df2['volume'] = 100.0
        d = df2['day'].iloc[-1]
        i = df2.index[(df2['day'] == d) & (df2['slot'] == 2)][0]
        df2.loc[i, 'volume'] = 300.0
        f2 = symbol_features(df2, self.daily, self.spy, self.spy_daily)
        self.assertAlmostEqual(f2.loc[i, 'f1h_vol_ratio'], 3.0)

    def test_short_history_rows_are_nan(self):
        self.assertTrue(self.full.iloc[:MIN_1H_BARS - 1].isna().all().all())
        self.assertFalse(self.full.iloc[-1].isna().any())

    def test_keeps_input_index(self):
        df = self.df.copy()
        df.index = df.index + 1000
        f = symbol_features(df, self.daily, self.spy, self.spy_daily)
        self.assertTrue(f.index.equals(df.index))

    def test_feature_groups_cover_all_columns(self):
        cols = [c for g in FEATURE_GROUPS.values() for c in g]
        self.assertEqual(len(cols), len(set(cols)))
        self.assertEqual(set(cols), set(self.full.columns))
        self.assertEqual(set(FEATURE_GROUPS), {'1h', '4h', 'daily', 'market'})


if __name__ == '__main__':
    unittest.main()
