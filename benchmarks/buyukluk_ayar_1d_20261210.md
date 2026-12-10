# Proje C — Çıkış kuralı ve pozisyon büyüklüğü · Ayar koşusu (1D)

2026-12-10 · 141 hisse · 6142 nötr giriş (her gün 2 rastgele hisse, yalnız LONG) · ücret %0,15 · bootstrap 1000 · 1.5s

## Sonuç

- Aşama 1: **hiçbir çıkış kuralı düz tutmaktan iyi değil.** Aşama 2 koşulmadı; ön sınav yok.

## Aşama 1 — Çıkış teşhisi

Hücre: işlem · kazanç oranı · R/işlem. Fark GA: aynı girişlerde, medyan tutmaya en yakın düz tutmaya göre R/işlem farkının %95 GA'sı (✱ = alt sınır > 0).

| Çıkış | Ayar 1 | Ayar 2 | Ayar 3 | Birleşik | %getiri/işlem | Medyan gün | Ref | Fark GA Ayar 1 | Fark GA Ayar 2 | Fark GA Ayar 3 | Değer katıyor |
|---|---|---|---|---|---|---|---|---|---|---|---|
| e0_mevcut | 1864 · %48 · +0.24 | 1435 · %52 · +0.38 | 1103 · %44 · +0.07 | 4402 · %49 · +0.24 | %1.32 | 23 | h20 | [-0.08, +0.04] | [-0.11, +0.02] | [-0.04, +0.15] | hayır (0/3) |
| h10 | 2302 · %57 · +0.12 | 1766 · %59 · +0.20 | 1327 · %54 · +0.02 | 5395 · %57 · +0.12 | %0.62 | 10 | — | — | — | — | (referans) |
| h20 | 2036 · %60 · +0.26 | 1534 · %64 · +0.42 | 1160 · %55 · +0.01 | 4730 · %60 · +0.25 | %1.29 | 20 | — | — | — | — | (referans) |
| h45 | 1559 · %62 · +0.62 | 1218 · %64 · +0.74 | 878 · %56 · +0.08 | 3655 · %61 · +0.53 | %2.79 | 45 | — | — | — | — | (referans) |
| t_atr | 1991 · %40 · +0.18 | 1520 · %45 · +0.35 | 1172 · %37 · +0.07 | 4683 · %40 · +0.21 | %1.07 | 18 | h20 | [-0.14, -0.03] | [-0.13, +0.01] | [-0.03, +0.16] | hayır (0/3) |
| t_st | 2209 · %42 · +0.13 | 1692 · %43 · +0.18 | 1310 · %38 · -0.03 | 5211 · %41 · +0.11 | %0.53 | 2 | h10 | [-0.05, +0.07] | [-0.07, +0.05] | [-0.11, +0.01] | hayır (0/3) |

## Aşama 2 — Pozisyon büyüklüğü

**Koşulmadı:** çıkış kuralı düz tutmaktan iyi değil; büyüklük var olmayan bir avantajı ölçekleyemez.

## Karşılaştırma

Yıllık getiri / en büyük düşüş / Sharpe. SPY + 200 GO: kapanış 200 günlük ortalamanın üstündeyse ertesi açılışta al/tut, değilse nakit.

| Satır | Ayar 1 | Ayar 2 | Ayar 3 | Birleşik |
|---|---|---|---|---|
| SPY al-tut | %12.5 / %18.6 / +0.96 | %14.3 / %19.3 / +1.22 | %7.6 / %33.7 / +0.45 | %11.9 / %33.7 / +0.83 |
| SPY + 200 GO | %7.5 / %15.1 / +0.82 | %10.0 / %14.4 / +1.10 | %5.7 / %19.6 / +0.45 | %7.9 / %19.6 / +0.77 |

## Ön sınav nasıl koşulur

Aday dosyası (`benchmarks/buyukluk_aday_1d.json`) kilitlendikten sonra **bir kez**:

```bash
node scripts/exitSizingBenchmark.mjs --dir <arşiv>/1D --split pre --exclude-file benchmarks/ayar_seti_1d.txt --min-bars 600 --candidate benchmarks/buyukluk_aday_1d.json --out benchmarks/buyukluk_on_sinav_1d_<tarih>
```

Geçme ölçütü (hepsi): düşüş ≤ %20; Sharpe > SPY + 200 GO; yıllık getiri ≥ SPY + 200 GO'nun %80'i. İleriye dönük test kilit tarihinden 3–6 ay sonra `--split forward --from <kilit tarihi>`, en az 60 işlem.
