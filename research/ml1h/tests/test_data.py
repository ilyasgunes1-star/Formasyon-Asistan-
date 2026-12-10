import json
import os
import tempfile
import unittest
from datetime import date, datetime, timezone

from research.ml1h.data import derive_4h, load_bars

DATA_ROOT = os.environ.get('ML1H_DATA_ROOT', '/tmp/claude-0/s/326746100886/scratchpad/ml1h')


def ny_ts(y, m, d, hh, mm):
    # Ocak ayı: NY = UTC-5
    return int(datetime(y, m, d, hh + 5, mm, tzinfo=timezone.utc).timestamp())


def synthetic_bars():
    bars = []
    # 1. gün: tam 7 bar
    for k in range(7):
        t = ny_ts(2021, 1, 4, 9 + k, 30)
        bars.append([t, 100 + k, 101 + k, 99 + k, 100.5 + k, 1000 + k])
    # 2. gün: 4 barlık yarım gün
    for k in range(4):
        t = ny_ts(2021, 1, 5, 9 + k, 30)
        bars.append([t, 200 + k, 202 + k, 198 + k, 201 + k, 10 * (k + 1)])
    return bars


def write_tmp(bars):
    fd, path = tempfile.mkstemp(suffix='.json')
    with os.fdopen(fd, 'w') as f:
        json.dump(bars, f)
    return path


class DataTests(unittest.TestCase):
    def test_load_bars_sorts_and_tags_day_slot(self):
        bars = synthetic_bars()
        path = write_tmp(list(reversed(bars)))
        df = load_bars(path)
        os.unlink(path)
        self.assertEqual(list(df.columns[:6]), ['time', 'open', 'high', 'low', 'close', 'volume'])
        self.assertTrue(df['time'].is_monotonic_increasing)
        self.assertEqual(len(df), 11)
        self.assertEqual(df['day'].iloc[0], date(2021, 1, 4))
        self.assertEqual(df['day'].iloc[7], date(2021, 1, 5))
        self.assertEqual(list(df['slot'][:7]), list(range(7)))
        self.assertEqual(list(df['slot'][7:]), list(range(4)))

    def test_derive_4h_two_blocks_ohlcv(self):
        path = write_tmp(synthetic_bars())
        df4 = derive_4h(load_bars(path))
        os.unlink(path)
        d1 = df4[df4['day'] == date(2021, 1, 4)]
        self.assertEqual(len(d1), 2)
        b1, b2 = d1.iloc[0], d1.iloc[1]
        self.assertEqual(b1['time'], ny_ts(2021, 1, 4, 9, 30))
        self.assertEqual((b1['open'], b1['high'], b1['low'], b1['close']), (100, 104, 99, 103.5))
        self.assertEqual(b1['volume'], 1000 + 1001 + 1002 + 1003)
        self.assertEqual(b2['time'], ny_ts(2021, 1, 4, 13, 30))
        self.assertEqual((b2['open'], b2['high'], b2['low'], b2['close']), (104, 107, 103, 106.5))
        self.assertEqual(b2['volume'], 1004 + 1005 + 1006)

    def test_derive_4h_half_day_single_block(self):
        path = write_tmp(synthetic_bars())
        df4 = derive_4h(load_bars(path))
        os.unlink(path)
        d2 = df4[df4['day'] == date(2021, 1, 5)]
        self.assertEqual(len(d2), 1)
        b = d2.iloc[0]
        self.assertEqual((b['open'], b['high'], b['low'], b['close'], b['volume']), (200, 205, 198, 204, 100))

    def test_derive_4h_matches_drive_jpm(self):
        p1 = os.path.join(DATA_ROOT, '1H', 'JPM.json')
        p4 = os.path.join(DATA_ROOT, '4H_check', 'JPM.json')
        if not (os.path.exists(p1) and os.path.exists(p4)):
            self.skipTest('JPM 1H/4H dosyası yok')
        ours = derive_4h(load_bars(p1)).reset_index(drop=True)
        theirs = load_bars(p4).reset_index(drop=True)
        self.assertEqual(len(ours), len(theirs))
        self.assertTrue((ours['time'].values == theirs['time'].values).all())
        for col in ['open', 'high', 'low', 'close']:
            self.assertLess(float((ours[col] - theirs[col]).abs().max()), 1e-4, col)
        self.assertTrue((ours['volume'].values == theirs['volume'].values).all())


if __name__ == '__main__':
    unittest.main()
