# Çıkış Kuralı ve Pozisyon Büyüklüğü (Proje C) — Tasarım

Tarih: 2026-12-10 · Durum: onay bekliyor

## Amaç ve neden

Kullanıcı aktif işlemle sermayesini büyütmek istiyor; risk algısı yüksek, **en büyük geçici düşüş sınırı %20**.

Proje A ve B'de giriş sinyalleri (formasyon/mum skoru, momentum, sert tepki) aynı gün ya da aynı hissedeki
rastgele girişten iyi değildi; buna karşın rastgele girişler mevcut çıkış kuralıyla (stop 2×ATR, TP1 1,5R'de %20
kâr, kalan Supertrend ile, en çok 45 bar) pozitif R üretti. Bu iki şeyden biri olabilir: çıkış kuralı değer katıyor,
ya da 2010–2026 yükseliş piyasasında bugünkü S&P 500 hisselerini tutmak zaten kazandırıyor. Ayrıca bugünkü
büyüklük ayarı (işlem başı %0,85–1 risk, 4 slot) sermayenin çoğunu nakitte bırakıyor.

Proje C iki soruyu sırayla cevaplar:
1. **Çıkış teşhisi:** Mevcut çıkış kuralı, aynı girişlerde düz tutmaktan iyi mi?
2. **Büyüklük:** Değer katan bir çıkış varsa, %20 düşüş sınırı içinde en çok büyüten risk/slot ayarı hangisi ve bu,
   "SPY'yi 200 günlük ortalamanın üstündeyken tut" kuralını geçiyor mu?

Pozisyon büyüklüğü avantaj yaratmaz, var olanı ölçekler; bu yüzden 2. aşama yalnız 1. aşama bir değer gösterirse koşulur.

## Yaklaşımlar

| Yaklaşım | Artısı | Eksisi | Karar |
|---|---|---|---|
| **1. İki aşama: önce çıkış teşhisi, sonra büyüklük** | Değer yoksa erken durur; gerçek çıtayı (SPY + 200 GO) koyar | İki koşu | **Kullanıcı seçti** |
| 2. Doğrudan büyüklük taraması (mevcut sistem) | Hızlı | Giriş avantajı yok; gürültüyü ölçekler | Hayır |
| 3. Çıkış × büyüklük birlikte tarama | Tek koşu | Çok parametre, aşırı uyum riski | Hayır |

## Kullanıcının verdiği kararlar

- Yaklaşım 1.
- En büyük geçici düşüş sınırı **%20**; agresif olabilir, amaç büyüme.

## Ortak girişler (her iki aşama)

Giriş sinyali kasıtlı olarak nötrdür, böylece yalnız çıkış ve büyüklük ölçülür:
- **Rastgele giriş akışı:** Her işlem günü evrenden (o gün barı ve ≥ 200 bar geçmişi olan hisseler) sabit tohumla
  **2 hisse** seçilir; sinyal o günün kapanışı, giriş ertesi gün açılışı; **yalnız LONG** (SHORT Proje A'da her
  dönemde zararlıydı). Aynı giriş listesi bütün çıkış varyantlarına verilir (eşleşmiş karşılaştırma).
- Aynı hissede açık pozisyon varken o hisseye yeni giriş yok (her çıkış varyantında ayrı uygulanır).
- Ücret: gidiş-dönüş %0,15. Risk birimi (R): giriş anındaki 2 × ATR14 (stopsuz varyantlarda da aynı tanımla
  ölçülür, karşılaştırma tek birimde olsun diye).

## Aşama 1 — Çıkış teşhisi

**Çıkış varyantları (önceden sabit, 6 adet):**
| id | Kural |
|---|---|
| `e0_mevcut` | Mevcut: stop 2×ATR, TP1 1,5R'de %20, TP2 3R, kalan Supertrend(10,3), en çok 45 bar (`simulateBreakoutTradeExits`) |
| `h10`, `h20`, `h45` | Düz tutma: stop yok, N işlem günü sonra kapanışta çık |
| `t_atr` | İz süren stop: en yüksek kapanış − 3 × ATR14 (yalnız yukarı kayar), ilk stop 2×ATR, en çok 45 bar |
| `t_st` | Yalnız Supertrend(10,3) çıkışı, ilk stop 2×ATR, TP yok, en çok 45 bar |

**Ölçüm (ayar verisi, 2010–2022, ayar seti 150 hisse):** dönem bazında (2010–15, 2016–19, 2020–22) işlem sayısı,
kazanç oranı, R/işlem, işlem başı % getiri, medyan tutma günü; sembol kümeli bootstrap ile %95 GA.

**"Değer katıyor" kuralı (önceden sabit):** Bir stoplu/izli çıkış (`e0_mevcut`, `t_atr`, `t_st`), medyan tutma
süresine en yakın düz tutma varyantına göre (10/20/45) **R/işlem farkının GA alt sınırı > 0** ve bunu en az 2/3
ayar döneminde sağlıyorsa değer katar. Birden çoğu katıyorsa birleşik dönem farkı alt sınırı en yüksek olan seçilir.

**Hiçbiri katmazsa:** Aşama 2 koşulmaz; rapor "çıkış kuralı düz tutmaktan iyi değil" sonucunu ve SPY + 200 GO
karşılaştırmasını verir, proje biter.

## Aşama 2 — Pozisyon büyüklüğü (yalnız Aşama 1 bir çıkış seçerse)

**Portföy simülasyonu:** Gün gün; aynı rastgele giriş akışı ve seçilen çıkış. Boş slot varsa o günün girişleri
(akış sırasıyla) alınır. Pozisyon büyüklüğü = özsermaye × risk% / (2 × ATR); tek pozisyon özsermayenin
1/slot'unu, toplam pozisyon değeri özsermayenin %100'ünü aşamaz (**kaldıraç yok**). Özsermaye günlük kapanışla
değerlenir (açık pozisyonlar dahil).

**Izgara (önceden sabit, 20 ayar):** risk% ∈ {0,5, 1, 1,5, 2, 3} × slot ∈ {4, 6, 8, 12}.

**Seçim kuralı (ayar verisi):** Üç ayar döneminin **her birinde** en büyük düşüş ≤ %20 olan ayarlar içinde
2010–2022 birleşik yıllık getirisi en yüksek olan. Hiçbiri sınır içinde kalmazsa aday yok, ön sınav koşulmaz.

**Karşılaştırma satırları:** SPY al-tut; **SPY + 200 GO**: SPY kapanışı 200 günlük basit ortalamanın üstündeyse
ertesi açılışta al/tut, altındaysa ertesi açılışta nakde geç (ücret %0,15 gidiş-dönüş).

## Doğrulama

- Seçilen ayar (çıkış + risk + slot) `benchmarks/buyukluk_aday_1d.json` dosyasına kilitlenir.
- **Ön sınav:** 368 görülmemiş hisse, 2023–2026, **bir kez** (ayrı kilit dosyası). Not: mevcut çıkış kuralı bu
  veride rastgele girişlerle Proje A'da bir kez görüldü; bu yüzden ön sınav "kirlenmemiş" sayılmaz, karar için
  ileriye dönük test şarttır.
- **Ön sınav başarı ölçütü (önceden sabit, hepsi):** (1) en büyük düşüş ≤ %20; (2) Sharpe > SPY + 200 GO
  Sharpe'ı; (3) yıllık getiri ≥ SPY + 200 GO yıllık getirisinin %80'i.
- **İleriye dönük test:** Kilit tarihinden 3–6 ay sonra, aynı ölçütlerle bir kez; en az 60 işlem yoksa "yetersiz veri".

## Hedef dışı

- Yeni giriş sinyali aramak; SHORT; kaldıraç, opsiyon.
- Canlı uygulamaya entegrasyon (portföy profili değişikliği ayrı iş; ileriye dönük test sonrası).
- 4H/1H zaman dilimleri.

## Anti-hedefler

- Sonuca bakıp çıkış varyantı ya da ızgara ayarı eklemek.
- Ayarı ön sınav sonucuna göre seçmek ya da değiştirip yeniden koşmak.
- Kaldıraçla düşüş sınırını "geçmiş gibi" göstermek.

## Kısıtlar

- Saf JS (ES modülleri), `node:test`, ESLint `--max-warnings 0`, `js/` göreli importlarında `?v=20261210a5`.
- Hesaplama `js/` içinde saf modülde, koşucu `scripts/` altında; Proje A ve B çıktıları değişmez.
- Mevcut yardımcılar yeniden kullanılır: `simulateBreakoutTradeExits`, `calcATR`, `calcSupertrend`,
  `clusterBootstrapAvgR`, `calcPeriodStats`, `calcEquityStats`, arşiv keşfi/yükleme/kilit fonksiyonları.
- Rapor ve metinler Türkçe.

## Uygulayıcıya bırakılanlar

- Modül/betik adları (ör. `js/exitSizingBacktest.js`, `scripts/exitSizingBenchmark.mjs`), CLI bayrakları.
- Portföy simülasyonunda aynı gün birden çok giriş varken sıra (akış sırası önerilir) ve kesirli hisse (izinli).
- Rapor bölümlerinin düzeni (Proje A/B biçimine yakın).

## Benim verdiğim kararlar (kullanıcı onayı bekleyen)

- Nötr giriş: her gün 2 rastgele hisse, yalnız LONG.
- R birimi stopsuz varyantlarda da 2×ATR; ayrıca işlem başı % getiri raporlanır.
- "Değer katıyor" karşılaştırması medyan tutma süresine en yakın düz tutmaya göre (daha uzun tutmanın piyasa
  yükselişinden fazla kazanmasını ayıklamak için).
- Kaldıraç yok; tek pozisyon en çok özsermaye/slot.
- Düşüş sınırı her ayar döneminde ayrı ayrı uygulanır (2020 çöküşü dahil).
- İleriye dönük testte en az 60 işlem şartı.
