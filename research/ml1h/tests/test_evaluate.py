import math
import unittest
from datetime import date, timedelta

import numpy as np
import pandas as pd

from research.ml1h.evaluate import (FEE, MIN_UNIVERSE, TAIL, day_bootstrap_ci, select_candidates,
                                    spearman_by_time, summarize, tail_returns)
from research.ml1h.train import random_predictions


def make_panel(n_syms=30, n_days=60, per_day=3, seed=0, start=date(2019, 1, 1)):
    rng = np.random.default_rng(seed)
    rows = []
    t = 0
    for d in range(n_days):
        day = start + timedelta(days=d)
        for _ in range(per_day):
            t += 1
            ex = rng.normal(0, 0.01, n_syms)
            ex -= ex.mean()
            for i in range(n_syms):
                rows.append((f'S{i}', t, day, day.year, ex[i] + 0.001, ex[i]))
    return pd.DataFrame(rows, columns=['symbol', 'time', 'day', 'year', 'raw_h_2g', 'ex_h_2g'])


class EvaluateTests(unittest.TestCase):
    def test_constants(self):
        self.assertEqual((TAIL, MIN_UNIVERSE, FEE), (0.10, 10, 0.0015))

    def test_tail_returns_long_short_signs(self):
        p = make_panel(n_syms=20, n_days=5)
        pred = p['ex_h_2g'].copy()  # mükemmel tahmin
        tr = tail_returns(p, pred, 'h_2g')
        self.assertTrue((tr['n'] == 20).all())
        self.assertTrue((tr['long_ex'] > 0).all())
        self.assertTrue((tr['short_ex'] > 0).all())
        t0 = p[p['time'] == tr.index[0]]
        top2 = t0.nlargest(2, 'ex_h_2g')
        self.assertAlmostEqual(tr['long_ex'].iloc[0], top2['ex_h_2g'].mean())
        self.assertAlmostEqual(tr['long_net'].iloc[0], top2['raw_h_2g'].mean() - FEE)
        bot2 = t0.nsmallest(2, 'ex_h_2g')
        self.assertAlmostEqual(tr['short_ex'].iloc[0], -bot2['ex_h_2g'].mean())
        self.assertAlmostEqual(tr['short_net'].iloc[0], -bot2['raw_h_2g'].mean() - FEE)
        self.assertIn('day', tr.columns)

    def test_tail_skips_small_universe(self):
        p = make_panel(n_syms=12, n_days=2)
        p.loc[(p['time'] == 1) & (p['symbol'].isin(['S0', 'S1', 'S2'])), 'ex_h_2g'] = np.nan
        tr = tail_returns(p, p['ex_h_2g'].fillna(0), 'h_2g')
        self.assertNotIn(1, tr.index)
        self.assertIn(2, tr.index)
        self.assertTrue((tr['n'] == 12).all())

    def test_day_bootstrap_ci_brackets_mean_and_widens_with_noise(self):
        rng = np.random.default_rng(1)
        days = pd.Series(np.repeat(np.arange(100), 5))
        small = pd.Series(0.01 + rng.normal(0, 0.001, 500))
        big = pd.Series(0.01 + rng.normal(0, 0.05, 500))
        lo1, hi1 = day_bootstrap_ci(small, days)
        lo2, hi2 = day_bootstrap_ci(big, days)
        self.assertLess(lo1, small.mean())
        self.assertGreater(hi1, small.mean())
        self.assertGreater(hi2 - lo2, hi1 - lo1)

    def test_spearman_perfect_prediction_is_one(self):
        p = make_panel(n_syms=15, n_days=3)
        self.assertAlmostEqual(spearman_by_time(p, p['ex_h_2g'], 'h_2g'), 1.0)
        self.assertAlmostEqual(spearman_by_time(p, -p['ex_h_2g'], 'h_2g'), -1.0)

    def test_random_predictions_ci_includes_zero(self):
        p = make_panel(n_syms=30, n_days=80, per_day=3, seed=4)
        s = summarize(p, random_predictions(p), 'h_2g', [2019])
        self.assertLess(s[2019]['long']['lo'], 0)
        self.assertGreater(s[2019]['long']['hi'], 0)
        self.assertLess(abs(s[2019]['ic']), 0.05)
        self.assertIn('all', s)
        self.assertEqual(set(s[2019]['short']), {'mean', 'lo', 'hi', 'net'})

    def test_select_candidates_requires_3_of_4_and_positive_net(self):
        years = [2019, 2020, 2021, 2022]

        def side(lo, net=0.001):
            return {'mean': lo + 0.001, 'lo': lo, 'hi': lo + 0.002, 'net': net}

        def summ(los, ics, net_all):
            s = {y: {'long': side(lo), 'short': side(-0.01), 'ic': ic} for y, lo, ic in zip(years, los, ics)}
            s['all'] = {'long': side(0.001, net_all), 'short': side(-0.01, -0.001), 'ic': 0.01}
            return s

        sums = {
            'h_gun': summ([0.001, 0.001, 0.001, -0.001], [0.01, 0.01, 0.01, -0.01], 0.001),  # aday (long)
            'h_2g': summ([0.001, 0.001, -0.001, -0.001], [0.01] * 4, 0.001),  # 2/4 GA → değil
            'h_10g': summ([0.001] * 4, [0.01] * 4, -0.0001),  # net ≤ 0 → değil
        }
        got = select_candidates(sums, years)
        self.assertEqual(got, [{'target': 'h_gun', 'side': 'long'}])
        sums['h_2g'] = summ([0.001] * 4, [0.01, 0.01, -0.01, -0.01], 0.001)  # IC 2/4 → değil
        self.assertEqual(select_candidates(sums, years), [{'target': 'h_gun', 'side': 'long'}])


if __name__ == '__main__':
    unittest.main()
