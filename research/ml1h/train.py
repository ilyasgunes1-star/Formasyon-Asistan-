"""Genişleyen pencereli ileri yürüyüş: test yılından önceki yıllarla eğit, arınma ile etiket sızıntısını kes."""
import lightgbm as lgb
import numpy as np
import pandas as pd

LGB_PARAMS = {
    'num_leaves': 31, 'learning_rate': 0.05, 'n_estimators': 400, 'min_child_samples': 1000,
    'subsample': 0.8, 'subsample_freq': 1, 'colsample_bytree': 0.8, 'random_state': 7, 'verbose': -1,
}
TEST_YEARS = (2019, 2020, 2021, 2022)
PURGE_DAYS = 10


def fold_split(panel, test_year, purge_days=PURGE_DAYS):
    """Eğitim: test yılının ilk işlem gününden en az `purge_days` işlem günü önceki günler; test: o yıl."""
    days = np.array(sorted(panel['day'].unique()))
    years = np.array([d.year for d in days])
    test_pos = np.flatnonzero(years == test_year)
    test_idx = panel.index[panel['year'] == test_year].to_numpy()
    if len(test_pos) == 0:
        return np.array([], dtype=int), test_idx
    cutoff = test_pos[0] - purge_days
    train_days = set(days[:max(cutoff, 0)])
    train_idx = panel.index[panel['day'].isin(train_days)].to_numpy()
    return train_idx, test_idx


def fit_predict(panel, features, target, train_idx, test_idx, params=LGB_PARAMS):
    tr = panel.loc[train_idx]
    tr = tr[tr[target].notna()]
    native = {k: v for k, v in params.items() if k != 'n_estimators'}
    native['objective'] = 'regression'
    ds = lgb.Dataset(tr[features].to_numpy(dtype=np.float32), tr[target].to_numpy(dtype=np.float64),
                     params={'verbose': -1})
    booster = lgb.train(native, ds, num_boost_round=params['n_estimators'])
    return booster.predict(panel.loc[test_idx, features].to_numpy(dtype=np.float32))


def walk_forward(panel, features, target, test_years=TEST_YEARS, params=LGB_PARAMS):
    """Her test yılı için ayrı model; çıktı yalnız test satırlarının tahmini (index = panel index)."""
    out = []
    for y in test_years:
        tr, te = fold_split(panel, y)
        if len(te) == 0 or len(tr) == 0:
            continue
        out.append(pd.Series(fit_predict(panel, features, target, tr, te, params), index=te))
    return pd.concat(out).sort_index() if out else pd.Series(dtype=float)


def random_predictions(panel, seed=11):
    """Taban: rastgele tahmin (hat doğrulaması; GA sıfırı kapsamalı)."""
    rng = np.random.default_rng(seed)
    return pd.Series(rng.random(len(panel)), index=panel.index)
