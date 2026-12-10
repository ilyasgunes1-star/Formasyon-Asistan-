"""Türkçe Markdown raporları (ayar ve ön sınav)."""
from .features import FEATURE_GROUPS
from .labels import HORIZONS

SIDE_TR = {'long': 'LONG (en iyi %10)', 'short': 'SHORT (en kötü %10)'}
SET_TR = {'full': 'Tümü (1H+4H+günlük+piyasa)', 'no4h': '4H çıkarılmış', 'daily_mkt': 'Yalnız günlük + piyasa',
          'random': 'Rastgele (taban)'}
HORIZON_TR = {'h_gun': 'gün içi (gün sonuna kadar)', 'h_2g': '2 işlem günü', 'h_10g': '10 işlem günü'}


def _bp(v):
    """Getiriyi baz puan (1 bp = %0,01) olarak yazar."""
    return '—' if v is None or v != v else f'{v * 1e4:+.1f}'


def _ic(v):
    return '—' if v is None or v != v else f'{v:+.3f}'


def _year_keys(summ):
    return [k for k in summ if k != 'all']


def format_tune_markdown(r):
    L = ['# Proje D — 1H/4H makine öğrenmesi ayar koşusu', '',
         f"Üretim: {r['generatedAt']} · {len(r['symbols'])} hisse · {r['rows']:,} satır · test yılları "
         f"{', '.join(map(str, r['testYears']))} · bootstrap {r['bootstrap']}", '',
         'Getiriler baz puan (bp, 1 bp = %0,01) cinsinden. "Fazla" = aynı anda evren ortalamasına göre fark; '
         '"net" = ham getiri − %0,15 maliyet (SHORT için −ham − %0,15). GA = güne göre kümeli bootstrap %95.', '',
         '## Sonuç', '']
    if r['candidates']:
        L.append('Aday çıktı: ' + ', '.join(f"{c['target']} / {c['side']}" for c in r['candidates'])
                 + '. Ön sınav (368 görülmemiş hisse, 2023 →) bir kez koşulabilir.')
    else:
        L.append('**Aday yok.** Hiçbir (hedef, yön) çifti önceden sabitlenen kuralı (GA alt > 0 en az 3/4 yılda, '
                 'birleşik net > 0, IC > 0 en az 3/4 yılda) geçmedi; ön sınav koşulmaz.')
    L += ['', '## Hedef × yön tablosu', '']
    full = r['summaries']['full']
    for h in HORIZONS:
        s = full[h]
        L += [f'### {h} — {HORIZON_TR[h]}', '',
              '| Dönem | LONG fazla | LONG GA | LONG net | SHORT fazla | SHORT GA | SHORT net | IC |',
              '|---|---|---|---|---|---|---|---|']
        for y in _year_keys(s) + ['all']:
            row = s[y]
            lg, sh = row['long'], row['short']
            L.append(f"| {'Birleşik' if y == 'all' else y} | {_bp(lg['mean'])} | {_bp(lg['lo'])} … {_bp(lg['hi'])} | "
                     f"{_bp(lg['net'])} | {_bp(sh['mean'])} | {_bp(sh['lo'])} … {_bp(sh['hi'])} | {_bp(sh['net'])} | "
                     f"{_ic(row['ic'])} |")
        L.append('')
    L += ['## Zaman dilimi katkısı', '',
          'Birleşik (tüm test yılları) LONG/SHORT fazla getiri ve IC; seçimde kullanılmaz, yalnız hangi zaman '
          'diliminin katkı verdiğini gösterir.', '',
          '| Özellik seti | Hedef | LONG fazla | SHORT fazla | IC |', '|---|---|---|---|---|']
    for sname in ('full', 'no4h', 'daily_mkt', 'random'):
        for h in HORIZONS:
            a = r['summaries'][sname][h]['all']
            L.append(f"| {SET_TR[sname]} | {h} | {_bp(a['long']['mean'])} | {_bp(a['short']['mean'])} | "
                     f"{_ic(a['ic'])} |")
    L += ['', 'Rastgele taban satırlarının GA\'ları sıfırı kapsamalıdır (hat doğrulaması).', '',
          '## Özellik listesi', '']
    for g, cols in FEATURE_GROUPS.items():
        L.append(f"- **{g}**: {', '.join(cols)}")
    L.append(f"- **kesitsel yüzdelik**: {', '.join(c for c in r['featureSets']['full'] if c.startswith('fx_'))}")
    L += ['', 'Model parametreleri (sabit, taranmadı): `' + ', '.join(f'{k}={v}' for k, v in r['params'].items())
          + '`', '',
          '## Ön sınav nasıl koşulur', '',
          'Yalnız aday varsa ve bir kez:', '', '```bash',
          'python3 -m research.ml1h.run --split tune --data <1H> --daily <1D> --write-candidate benchmarks/ml_1h_aday.json',
          'python3 -m research.ml1h.run --split pre --data <1H> --daily <1D> --candidate benchmarks/ml_1h_aday.json '
          '--out benchmarks/ml_1h_on_sinav', '```', '',
          'Ön sınav `benchmarks/.final-1h-ml.lock` kilidini yazar; ikinci koşu reddedilir. Not: evren bugünkü S&P 500 '
          '(hayatta kalanlar); fazla getiri etiketi bu yanlılığı büyük ölçüde nötrler.', '']
    return '\n'.join(L)


def format_pre_markdown(r):
    L = ['# Proje D — 1H/4H makine öğrenmesi ön sınavı', '',
         f"Üretim: {r['generatedAt']} · {len(r['symbols'])} görülmemiş hisse · {r['rows']:,} satır · 2023 → veri sonu",
         '', '## Ön sınav sonucu', '',
         '| Hedef | Yön | Fazla (bp) | GA | Net (bp) | IC | GA alt > 0 | Net > 0 | Sonuç |',
         '|---|---|---|---|---|---|---|---|---|']
    for x in r['results']:
        s = x['summary'][x['side']]
        ok = {True: 'evet', False: 'hayır'}
        L.append(f"| {x['target']} | {SIDE_TR[x['side']]} | {_bp(s['mean'])} | {_bp(s['lo'])} … {_bp(s['hi'])} | "
                 f"{_bp(s['net'])} | {_ic(x['summary']['ic'])} | {ok[x['checks']['ci']]} | {ok[x['checks']['net']]} | "
                 f"**{'GEÇTİ' if x['pass'] else 'KALDI'}** |")
    L += ['', 'Bu hisselerin 1H verisi ayar sırasında hiç görülmedi. Geçen aday bile kesin karar için 3–6 ay ileriye '
          'dönük (canlı) testle doğrulanmalıdır.', '']
    return '\n'.join(L)
