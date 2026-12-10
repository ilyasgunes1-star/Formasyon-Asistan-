import math
import os
import tempfile
import unittest

import numpy as np

from research.ml1h.features import ALL_FEATURES
from research.ml1h.labels import HORIZONS
from research.ml1h.panel import CS_RANK_COLS, build_panel
from research.ml1h.tests.synth import write_archive

SYMS = ['AAA', 'BBB', 'CCC']


class PanelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.d1h, cls.d1d = write_archive(cls.tmp.name, SYMS + ['SPY'])
        cls.panel = build_panel(cls.d1h, cls.d1d, SYMS)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_panel_rows_and_columns(self):
        p = self.panel
        self.assertEqual(sorted(p['symbol'].unique()), SYMS)  # SPY yalnız piyasa için
        for c in ['symbol', 'time', 'day', 'year'] + ALL_FEATURES:
            self.assertIn(c, p.columns)
        for h in HORIZONS:
            self.assertIn('raw_' + h, p.columns)
            self.assertIn('ex_' + h, p.columns)
        for c in CS_RANK_COLS:
            self.assertIn('fx_' + c, p.columns)
        self.assertFalse(p[ALL_FEATURES].isna().any().any())
        self.assertFalse(p.duplicated(['symbol', 'time']).any())

    def test_cross_sectional_rank_per_time(self):
        p = self.panel
        self.assertEqual(len(CS_RANK_COLS), 5)
        t = p['time'].iloc[len(p) // 2]
        g = p[p['time'] == t]
        c = CS_RANK_COLS[0]
        order = g.sort_values(c)['fx_' + c].to_numpy()
        self.assertTrue(np.all(np.diff(order) >= 0))
        self.assertAlmostEqual(order.max(), 1.0)
        self.assertTrue(((p['fx_' + c] > 0) & (p['fx_' + c] <= 1)).all())

    def test_max_time_cuts_labels(self):
        times = np.sort(self.panel['time'].unique())
        cut = int(times[len(times) // 2])
        p2 = build_panel(self.d1h, self.d1d, SYMS, max_time=cut)
        self.assertLessEqual(p2['time'].max(), cut)
        last_day = p2['day'].max()
        self.assertTrue(p2.loc[p2['day'] == last_day, 'raw_h_2g'].isna().all())
        self.assertTrue(p2.loc[p2['time'] == cut, 'raw_h_gun'].isna().all())
        early = p2['time'].min()
        a = p2[p2['time'] == early].set_index('symbol')['raw_h_2g']
        b = self.panel[self.panel['time'] == early].set_index('symbol')['raw_h_2g']
        self.assertTrue(np.allclose(a.sort_index(), b.sort_index()))

    def test_min_time_drops_earlier_rows(self):
        times = np.sort(self.panel['time'].unique())
        lo = int(times[len(times) // 3])
        p2 = build_panel(self.d1h, self.d1d, SYMS, min_time=lo)
        self.assertGreaterEqual(p2['time'].min(), lo)

    def test_excess_computed_within_panel_universe(self):
        p = self.panel
        m = p.groupby('time')['ex_h_2g'].mean().dropna()
        self.assertLess(float(m.abs().max()), 1e-12)

    def test_cache_roundtrip(self):
        with tempfile.TemporaryDirectory() as c:
            a = build_panel(self.d1h, self.d1d, SYMS, cache=c)
            self.assertEqual(len(os.listdir(c)), 1)
            b = build_panel(self.d1h, self.d1d, SYMS, cache=c)
            self.assertTrue(a.equals(b))


if __name__ == '__main__':
    unittest.main()
