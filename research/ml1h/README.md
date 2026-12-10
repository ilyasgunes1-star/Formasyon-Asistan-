# Proje D — 1H/4H makine öğrenmesi deneyi

Tasarım: `docs/superpowers/specs/2026-12-10-ml-1h-4h-design.md`. Uygulama koduna (`js/`) dokunmaz.

## Kurulum

```bash
pip install -r research/ml1h/requirements.txt
```

Ham veri repoya girmez. Gerekenler: 1H JSON dizini (Drive `1H/`, `[[t,o,h,l,c,v],...]`, SPY dahil) ve günlük arşiv
dizini (`1D`, SPY dahil). Panel önbelleği `research/ml1h/cache/` altına yazılır (git-ignore).

## Ayar koşusu (2016–2022, 150 hisse)

```bash
python3 -m research.ml1h.run --split tune --data <1H> --daily <1D> --out benchmarks/ml_1h_ayar_1h_20261210
```

Aday çıkarsa `--write-candidate benchmarks/ml_1h_aday.json` ile aday dosyası yazılır (dosya varsa hata).

## Ön sınav (yalnız aday varsa, bir kez)

```bash
python3 -m research.ml1h.run --split pre --data <1H> --daily <1D> --candidate benchmarks/ml_1h_aday.json --out benchmarks/ml_1h_on_sinav
```

Görülmemiş hisseler = veri dizinindeki hisseler − ayar seti − SPY/QQQ; dönem 2023-01-01 → veri sonu.
`benchmarks/.final-1h-ml.lock` yazılır; ikinci koşu reddedilir (`--force-final` yalnız bilerek).

## Testler

```bash
python3 -m unittest discover -s research/ml1h/tests -t .
```

`ML1H_FAST=1` ağaç sayısını 30'a düşürür (yalnız testler için).
