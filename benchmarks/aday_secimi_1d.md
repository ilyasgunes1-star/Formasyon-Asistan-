# Aday seçimi — 1D (yalnız ayar verisi: 150 hisse, 2010–2022)

Kaynak: `ayar_1d_20261210.md`. 2023 ve sonrası barlar bu koşuda hiç okunmadı. Kurallar sonuçları görmeden
plan dosyasında (Görev 7, Adım 3) sabitlendi.

## Uygulanan kurallar ve sonuçlar

**Yön.** SHORT ancak ayar dönemlerinin en az ikisinde artıysa açık kalır.
- Tam sistem SHORT: −0,27 / −0,54 / −0,04 R/işlem.
- Yalın formasyon SHORT: üç dönemde de yaklaşık −0,5.
- Sonuç: **SHORT kapalı** (`dirs: "long"`).

**Bileşenler.** Tek tek çıkarma (LOO) farkı hiçbir dönemde ✱ ile bileşen lehine olmayan ve ortalama katkısı
≤ 0 olanlar kapatılır.

| Bileşen | Δ (çıkarınca) Ayar 1 / 2 / 3 | Karar |
|---|---|---|
| Mum Teyidi | +0,02 / +0,14✱ / −0,11 | kapat |
| RSI | +0,03✱ / +0,03✱ / −0,05✱ | tut (Ayar 3'te ✱ katkı) |
| MTF | −0,02 / −0,04✱ / +0,04 | tut |
| Endeks Rüzgarı | −0,01 / −0,01 / +0,03 | kapat (ort. katkı ≤ 0) |
| ADX Rejimi | +0,01 / 0,00 / −0,02 | tut (ort. katkı > 0, sınırda) |
| Likidite Süpürme | 0 / 0 / 0 | kapat |
| CLV/RVOL | +0,01 / +0,02✱ / −0,02 | kapat |
| POC/VWAP | 0 / −0,01 / +0,01 | kapat |
| OBV | 0 / 0 / 0 | kapat |
| Trend Şablonu/VCP | −0,00 / −0,01 / −0,00 | tut |
| EMA50/200 | 0 / 0 / 0 | kapat |
| BOS/CHoCH | 0 / +0,01 / −0,01 | kapat |
| Göreceli Güç (RS) | 0 / +0,01 / −0,01 | kapat |
| Trend Bütçesi | −0,01 / 0 / −0,00 | tut |
| Güvenlik Tavanları | −0,06 / −0,00 / +0,04 | tut |
| 1.2x Kırılım Hacmi (filtre) | 0 / −0 / −0 | kapat |

**Eşik ve Monte Carlo tavanı** (`thr_*` satırları):
- 70+, 75+ ve 80+ (MC tavanlı) üçü de 2/3 dönemde artı. Eşitlik ortalama R ile bozuldu: 80+ (−0,02) > 75+ (−0,03) > 70+ (−0,03).
- MC tavansız seriler Ayar 1–2'de daha kötü.
- Sonuç: **MC tavanı açık, eşik 80+**.

Aday tanımı: `aday_1d.json`.

## Adayın ayar verisindeki görünümü (bilgi amaçlı)

Kaynak: `ayar_1d_aday_20261210.md`.

| | Ayar 1 | Ayar 2 | Ayar 3 |
|---|---:|---:|---:|
| Aday R/işlem (işlem) | +0,07 (65) | +0,16 (30) | −0,07 (19) |
| Rastgele giriş, aynı risk/çıkış | +0,25 | +0,37 | +0,22 |
| Tam sistem R/işlem | +0,10 | +0,02 | −0,22 |
| Tam sistem rastgele eşleşmesi | +0,13 | +0,27 | +0,01 |

## Dikkat çeken bulgu

Ayar verisinde ne canlı sistem ne aday, aynı hissede ve aynı yönde rastgele bir günde aynı stop/hedef/çıkışla
açılan işlemleri geçiyor. Canlı sistem Ayar 2 ve 3'te rastgeleden **anlamlı biçimde kötü** (✱).

Buna göre kârın kaynağı formasyon girişi değil; çıkış kuralı (TP1 %20 + Supertrend runner) ve LONG yönün
piyasa rüzgârı. Aday ayrıca 13 yılda 150 hissede yalnızca 114 işlem üretiyor. Son sınavda istatistiksel güç
düşük olacak.
