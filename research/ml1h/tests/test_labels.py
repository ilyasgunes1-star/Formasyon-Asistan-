import math
import unittest
from datetime import date, timedelta

import numpy as np
import pandas as pd

from research.ml1h.labels import HORIZONS, add_excess, forward_returns


def make_df(ndays=12, per_day=7):
    rows = []
    t = 1_600_000_000
    for d in range(ndays):
        for s in range(per_day):
            base = 100 + d * 10 + s
            rows.append({'time': t, 'open': base, 'high': base + 1, 'low': base - 1,
                         'close': base + 0.5, 'volume': 1, 'day': date(2021, 1, 1) + timedelta(days=d), 'slot': s})
            t += 3600
        t += 86400
    return pd.DataFrame(rows)


class LabelTests(unittest.TestCase):
    def test_horizons(self):
        self.assertEqual(HORIZONS, ('h_gun', 'h_2g', 'h_10g'))

    def test_h_gun_enters_next_open_exits_day_close(self):
        df = make_df()
        fr = forward_returns(df)
        # gün 0, slot 2 → giriş slot 3 açılışı (103), çıkış gün 0 son kapanış (106.5)
        self.assertAlmostEqual(fr['raw_h_gun'].iloc[2], 106.5 / 103 - 1)

    def test_h_gun_nan_on_last_bar(self):
        df = make_df()
        fr = forward_returns(df)
        self.assertTrue(math.isnan(fr['raw_h_gun'].iloc[6]))
        # sondan bir önceki bar: giriş son barın açılışı, çıkış onun kapanışı
        self.assertAlmostEqual(fr['raw_h_gun'].iloc[5], 106.5 / 106 - 1)

    def test_h_2g_exits_two_trading_days_later_close(self):
        df = make_df()
        fr = forward_returns(df)
        # gün 1 slot 6 (son bar) → giriş gün 2 slot 0 açılışı (120), çıkış gün 3 son kapanışı (136.5)
        i = 7 + 6
        self.assertAlmostEqual(fr['raw_h_2g'].iloc[i], 136.5 / 120 - 1)
        # gün 1 slot 0 → giriş 111, çıkış gün 3 son kapanış
        self.assertAlmostEqual(fr['raw_h_2g'].iloc[7], 136.5 / 111 - 1)

    def test_h_10g_nan_near_data_end(self):
        df = make_df(ndays=12)
        fr = forward_returns(df)
        # gün 1 → gün 11 mevcut; gün 2 → gün 12 yok
        self.assertFalse(math.isnan(fr['raw_h_10g'].iloc[7]))
        self.assertTrue(math.isnan(fr['raw_h_10g'].iloc[14]))
        self.assertTrue(math.isnan(fr['raw_h_10g'].iloc[len(df) - 1]))

    def test_add_excess_zero_mean_per_time(self):
        panel = pd.DataFrame({'time': [1, 1, 1, 2, 2], 'raw_h_gun': [0.01, 0.03, np.nan, -0.02, 0.04]})
        out = add_excess(panel, ['raw_h_gun'])
        self.assertAlmostEqual(out['ex_h_gun'].iloc[0], -0.01)
        self.assertAlmostEqual(out['ex_h_gun'].iloc[1], 0.01)
        self.assertTrue(math.isnan(out['ex_h_gun'].iloc[2]))
        self.assertAlmostEqual(out['ex_h_gun'].iloc[3], -0.03)


if __name__ == '__main__':
    unittest.main()
