import unittest
from datetime import date, timedelta

import numpy as np
import pandas as pd
from scipy.stats import spearmanr

from research.ml1h.train import (LGB_PARAMS, PURGE_DAYS, TEST_YEARS, fit_predict, fold_split,
                                 random_predictions, walk_forward)


def make_panel(n_syms=20, start=date(2017, 1, 2), end=date(2020, 12, 31), seed=0):
    rng = np.random.default_rng(seed)
    days = [d for d in (start + timedelta(i) for i in range((end - start).days + 1)) if d.weekday() < 5]
    rows = len(days) * n_syms
    p = pd.DataFrame({
        'symbol': np.tile([f'S{i}' for i in range(n_syms)], len(days)),
        'day': np.repeat(days, n_syms),
        'time': np.repeat(np.arange(len(days)) * 86400, n_syms),
    })
    p['year'] = [d.year for d in p['day']]
    p['f_a'] = rng.normal(size=rows)
    p['f_b'] = rng.normal(size=rows)
    p['ex_h_2g'] = p['f_a'] + 0.5 * rng.normal(size=rows)
    return p


class TrainTests(unittest.TestCase):
    def test_constants(self):
        self.assertEqual(TEST_YEARS, (2019, 2020, 2021, 2022))
        self.assertEqual(PURGE_DAYS, 10)
        self.assertEqual(LGB_PARAMS['num_leaves'], 31)
        self.assertEqual(LGB_PARAMS['n_estimators'], 400)
        self.assertEqual(LGB_PARAMS['min_child_samples'], 1000)
        self.assertEqual(LGB_PARAMS['random_state'], 7)

    def test_fold_split_purges_last_10_trading_days(self):
        p = make_panel(n_syms=2)
        tr, te = fold_split(p, 2019, PURGE_DAYS)
        days = sorted(p['day'].unique())
        first = min(d for d in days if d.year == 2019)
        pos = days.index(first)
        last_train = p.loc[tr, 'day'].max()
        self.assertEqual(last_train, days[pos - PURGE_DAYS - 1])
        self.assertTrue((p.loc[te, 'year'] == 2019).all())
        self.assertEqual(len(te), (p['year'] == 2019).sum())

    def test_fold_split_no_test_year_in_train(self):
        p = make_panel(n_syms=2)
        tr, _ = fold_split(p, 2020, PURGE_DAYS)
        self.assertTrue((p.loc[tr, 'year'] < 2020).all())
        self.assertTrue((p.loc[tr, 'year'] == 2019).any())

    def test_walk_forward_covers_only_test_years(self):
        p = make_panel(n_syms=10)
        pred = walk_forward(p, ['f_a', 'f_b'], 'ex_h_2g')
        self.assertEqual(set(p.loc[pred.index, 'year']), {2019, 2020})
        self.assertEqual(len(pred), int(p['year'].isin([2019, 2020]).sum()))
        self.assertFalse(pred.isna().any())

    def test_fit_predict_learns_obvious_signal(self):
        p = make_panel(n_syms=20)
        tr, te = fold_split(p, 2020, PURGE_DAYS)
        pred = fit_predict(p, ['f_a', 'f_b'], 'ex_h_2g', tr, te)
        rho = spearmanr(pred, p.loc[te, 'ex_h_2g']).statistic
        self.assertGreater(rho, 0.5)

    def test_fit_predict_ignores_nan_targets(self):
        p = make_panel(n_syms=20)
        p.loc[p.index[::3], 'ex_h_2g'] = np.nan
        tr, te = fold_split(p, 2020, PURGE_DAYS)
        pred = fit_predict(p, ['f_a', 'f_b'], 'ex_h_2g', tr, te)
        self.assertEqual(len(pred), len(te))
        self.assertFalse(np.isnan(pred).any())

    def test_random_predictions_reproducible(self):
        p = make_panel(n_syms=2)
        a, b = random_predictions(p), random_predictions(p)
        self.assertTrue(a.equals(b))
        self.assertTrue(a.index.equals(p.index))


if __name__ == '__main__':
    unittest.main()
