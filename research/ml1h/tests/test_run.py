import json
import os
import tempfile
import unittest
from datetime import date

os.environ['ML1H_FAST'] = '1'

from research.ml1h.run import Ml1hError, main  # noqa: E402
from research.ml1h.tests.synth import write_archive  # noqa: E402

TUNE = [f'T{i:02d}' for i in range(12)]
HOLD = [f'H{i:02d}' for i in range(12)]


class RunTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        root = cls.tmp.name
        cls.d1h, cls.d1d = write_archive(root, TUNE + HOLD + ['SPY'], n_daily=1590, n_intraday_days=1330,
                                         start=date(2017, 3, 1))
        cls.syms = os.path.join(root, 'ayar.txt')
        with open(cls.syms, 'w') as f:
            f.write('\n'.join(TUNE) + '\n')
        cls.out = os.path.join(root, 'rapor')
        cls.cache = os.path.join(root, 'cache')
        cls.tune = main(['--split', 'tune', '--data', cls.d1h, '--daily', cls.d1d, '--symbols-file', cls.syms,
                         '--out', cls.out, '--bootstrap', '50', '--cache', cls.cache])

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def base_pre(self, cand, lock_dir):
        return ['--split', 'pre', '--data', self.d1h, '--daily', self.d1d, '--exclude-file', self.syms,
                '--candidate', cand, '--lock-dir', lock_dir, '--bootstrap', '50', '--cache', self.cache,
                '--out', os.path.join(lock_dir, 'on')]

    def test_tune_report_sections_and_random_baseline(self):
        with open(self.out + '.md') as f:
            md = f.read()
        for sec in ['## Sonuç', '## Hedef × yön tablosu', '## Zaman dilimi katkısı', '## Özellik listesi',
                    '## Ön sınav nasıl koşulur']:
            self.assertIn(sec, md)
        with open(self.out + '.json') as f:
            js = json.load(f)
        self.assertEqual(set(js['summaries']), {'full', 'no4h', 'daily_mkt', 'random'})
        rnd = js['summaries']['random']['h_2g']
        self.assertIn('all', rnd)
        lo, hi = rnd['all']['long']['lo'], rnd['all']['long']['hi']
        self.assertLess(lo, hi)
        self.assertIn('candidates', js)

    def test_write_candidate_refuses_existing_file(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'aday.json')
            with open(p, 'w') as f:
                f.write('{}')
            with self.assertRaisesRegex(Ml1hError, 'zaten var'):
                main(['--split', 'tune', '--data', self.d1h, '--daily', self.d1d, '--symbols-file', self.syms,
                      '--bootstrap', '50', '--cache', self.cache, '--write-candidate', p])

    def test_pre_requires_candidate_file(self):
        with tempfile.TemporaryDirectory() as d:
            args = [a for a in self.base_pre('x', d)]
            i = args.index('--candidate')
            del args[i:i + 2]
            with self.assertRaisesRegex(Ml1hError, 'Aday dosyası gerekli'):
                main(args)

    def test_pre_empty_candidates_errors_without_lock(self):
        with tempfile.TemporaryDirectory() as d:
            cand = os.path.join(d, 'aday.json')
            with open(cand, 'w') as f:
                json.dump({'candidates': [], 'features': 'full'}, f)
            with self.assertRaisesRegex(Ml1hError, 'Aday yok: ön sınav koşulmaz'):
                main(self.base_pre(cand, d))
            self.assertFalse(os.path.exists(os.path.join(d, '.final-1h-ml.lock')))

    def test_pre_runs_once_then_locked(self):
        with tempfile.TemporaryDirectory() as d:
            cand = os.path.join(d, 'aday.json')
            with open(cand, 'w') as f:
                json.dump({'candidates': [{'target': 'h_2g', 'side': 'long'}], 'features': 'full'}, f)
            res = main(self.base_pre(cand, d))
            self.assertTrue(os.path.exists(os.path.join(d, '.final-1h-ml.lock')))
            self.assertEqual(len(res['results']), 1)
            r = res['results'][0]
            self.assertIn(r['pass'], (True, False))
            self.assertEqual(set(r['checks']), {'ci', 'net'})
            self.assertTrue(set(res['symbols']).isdisjoint(TUNE))
            self.assertNotIn('SPY', res['symbols'])
            with open(os.path.join(d, 'on.md')) as f:
                self.assertIn('## Ön sınav sonucu', f.read())
            with self.assertRaisesRegex(Ml1hError, 'zaten koşuldu'):
                main(self.base_pre(cand, d))


if __name__ == '__main__':
    unittest.main()
