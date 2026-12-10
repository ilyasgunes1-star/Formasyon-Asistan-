# Mantık Denetimi — Bulgular ve Düzeltme Planı

Tarih: 2026-12-10 · Kod tabanı: `main` @ 29d3556 (sürüm etiketi `20261209a7`)
Durum: **Bulgular kayıt altında, henüz düzeltilmedi.** Her düzeltmeden önce hatayı yakalayan test yazılacak.

## A. Geri test sonuçlarını DEĞİŞTİRMEYEN düzeltmeler (1. grup)

Geri test R cinsinden ve `liveLastBar: false` ile çalıştığı için bu grup arşiv ablasyon sonuçlarına dokunmaz.

### A1. "Kasa" modunda pozisyon boyutu yanlış — KESİN HATA
- Yer: `js/features/riskSizing.js:86` (`updateRiskSizingUI`)
- Sorun: `calcPositionSizing` her zaman `mode: 'budget'` ile çağrılıyor; `state.riskSizingMode` yok sayılıyor.
  Arayüz Kasa moduna geçiyor (risk % alanı, "Risk (1R)" etiketi) ama hesap Bütçe modunda kalıyor.
- Örnek: Kasa 10.000$, risk %1, giriş 100$, stop 95$ → beklenen 20 adet / 100$ risk; ekranda 100 adet / 500$ risk.
- Düzeltme: `mode: state.riskSizingMode !== 'equity' ? 'budget' : 'equity'` (`journal.js:263` ile aynı).
- Not: Hata `app.js` modülerleştirmesinden (4b2a0e8) önce de vardı.

### A2. Kapanmış mum "canlı (kapanmamış)" sayılıyor — ÖNEMLİ
- Yer: `js/app.js:413`, `js/signalPipeline.js:117-119`
- Sorun: `liveLastBar = (now - bar.time) < tfSec` seans kapanışını bilmiyor. Yahoo günlük mum zaman damgası
  seans açılışı (09:30 ET) olduğundan kapanmış günlük mum ~17,5 saat, haftalık mum tüm hafta sonu "canlı" sayılıyor.
- Etki: Kapanışta oluşan kırılım `isPreliminaryBreakout` → 68 tavanı → 70 eşiğine ulaşamaz;
  akşam/hafta sonu taramalarında taze kırılımlar bastırılıyor. Geri test bunu görmediği için canlı ≠ test.
- Düzeltme: Canlılığı seans sonuna göre belirle (1d: o günün 16:00 ET; 1w: o haftanın Cuma 16:00 ET;
  gün içi: mum başlangıcı + süre, ama seans kapanışıyla sınırlı) veya Yahoo `meta.currentTradingPeriod` kullan.
  Not: Yahoo zaman damgası varsayımı canlı veriyle doğrulanmalı.

### A3. Kapanmamış son mum kesin kararlarda kullanılıyor — ORTA
- `detectCandleConfirm` (`js/patternEngine.js:2332` civarı): yarım oluşmuş son mum ters dönüş mumu sayılıp skoru 60'ta kesebiliyor.
- `evaluateCandidate` sahte kırılım kontrolü (`js/patternEngine.js:545`): canlı mumda çizgi altına sarkma
  otomatik modda formasyonu tamamen siliyor. Sinyaller gün içinde gelip gidiyor.
- Düzeltme önerisi: Canlı mumu bu iki kararda yok say (veya yalnızca bilgi/uyarı olarak göster).

## B. Geri test sonuçlarını KISMEN DEĞİŞTİRECEK düzeltmeler (2. grup)

Önce/sonra `node scripts/archiveBenchmark.mjs --dir <arşiv> --tf 1d --ablation` çalıştırılıp karşılaştırılacak
(özellikle formasyon kırılımında TOBO / Üçlü Dip / İkili Dip ve mum türü kırılımı). Arşiv verisi bu ortamda yok.

### B1. Dönüş formasyonları sağ omuzdan sonra bozulsa da sinyal veriyor — KESİN HATA (doğrulandı)
- Yer: `detectReversalPatterns` OBO `js/patternEngine.js:1268`, TOBO `:1337`, Üçlü Tepe `:1720`, Üçlü Dip `:1787`;
  ortak yapıcı `buildReversalCandidate` (`:966`).
- Sorun: Döngü son pivot olmayan üçlüleri de deniyor; bozulma kontrolü (`breached`) yalnızca sol omuz–sağ omuz arası.
  Sağ omuzdan bugüne başın ötesine geçiş kontrol edilmiyor.
- Tekrar üretim (pivotN=4, günlük, high/low = kapanış ±0,5, hacim sabit): kapanış ara noktaları
  `[0,130] [15,100] [20,110] [27,90] [34,110] [40,100] [44,105] [50,85] [56,115] [58,117]` arasında doğrusal.
  Sonuç: `Ters OBO (TOBO) | kırılım=bull@56` — oysa 51. mumda dip 84,5 < baş 89,5 (formasyon bozulmuş).
- Düzeltme: `buildReversalCandidate`'e sağ omuz/son tepe-dip sonrasından bugüne "baş (veya en uç tepe/dip) ötesinde kapanış"
  kontrolü ekle; varsa adayı ele. Geri test `longOnly` olduğu için yalnızca boğa dönüşleri sonuçları etkiler.

### B2. Güçlü Yutan mumlar "Marubozu" etiketi alıyor — ORTA
- Yer: `detectSingleBarPattern`, Marubozu `js/patternEngine.js:2094` kontrolü Yutan `:2112`, Delen Mum ve Kara Bulut'tan önce.
- Etki: Gövdesi mumun ≥%72'si olan yutanlar Marubozu sayılıyor (puan 24 vs 23). `candleBreakdownKey` isim kullandığı için
  ablasyon mum türü kırılımı çarpık. 70 eşiğinin hemen üstündeki birkaç işlem değişebilir.
- Düzeltme: İki mumlu kalıpları (Yutan, Delen, Kara Bulut) Marubozu'dan önce kontrol et.

## C. Gevşek tanımlar / küçük notlar (karar gerektirir)

- Sabah/Akşam Yıldızı (`:2034`): yıldız gövdesinin ilk mumun gövdesinden boşlukla ayrılması aranmıyor (`p2.open` ile kıyas).
- Kayan Yıldız (`:2231`): Asılı Adam'daki "önceki yükseliş + yerel tepe" bağlam şartı yok; taban puan 19 olduğundan
  kırılım sonrası ters mum uyarısını (60 tavanı) tetikleyebiliyor.
- Yutan toleransı: açılış önceki kapanışın %0,8 ötesinde olabiliyor (tam yutma değil); açıklama metni "tamamen yutarak" diyor.
- Ölü kod: üçgen apex `> 0.92` kontrolü (`:774`) hiç çalışmaz (daralma %88'i geçince aday zaten eleniyor).
- Haftalık grafikte MTF = aynı grafik (`getUpperTf('1w') === '1w'`): +12/−18 MTF puanı EMA bileşeniyle çift sayım.
- Yönsüz/kırılımsız formasyonda yön mum teyidinden alınıp aynı mum "uyumlu" sayılıyor (68 tavanı nedeniyle etkisi sınırlı).
- Mum teyidi hacim ortalaması sıfır hacimli mumları sayıyor, `analyzeBreakoutQuality` saymıyor (aynı mum için iki RVOL).
- Supertrend yön dönüşü mevcut mumun bandıyla kontrol ediliyor (TradingView önceki bandı kullanır; küçük farklar).
- Geri testte veri sonunda açık kalan runner son kapanıştan kapanmış sayılıyor (son tarihleri hafifçe etkiler).

## D. İncelendi, sorun bulunmadı

İndikatörler (EMA, ATR, Wilder RSI, ADX/DI, SMA, korelasyon/beta, RS), geri test sıfır-lookahead yapısı ve çıkış kuralları,
güvenlik tavanları, RSI puanlaması, trend bütçesi / POC-VWAP ayrıştırması, kanal/üçgen/takoz/bayrak sınıflandırması,
kırılım + sahte kırılım + retest, Fincan & Kulp, İkili Tepe/Dip, Fakey / Kicker / Üç İçten / Harami / Üç Beyaz Asker.

## E. Sıradaki denetim alanları (öncelik sırasıyla)

1. İşlem planı: `buildTradePlan`, `calcStructuralStopLoss`, `calcTargets`, `avoidRoundNumberMagnet`, `priceStatus`
   (`js/tradePlanAndBacktest.js`) — her sinyalin SL/TP/R:R'si; `lowRR` ve `sl_zone` tavanları ile geri test sonuçları buna bağlı.
2. Veri katmanı: `parseYahooJson` düzeltilmiş kapanış oranı, `resampleBars` 4H ABD seans kovaları ve yaz saati,
   eksik kova (`_expectedCount`) davranışı (`js/dataService.js`).
3. Günlük takibi: `evaluateJournalEntry`, `calcJournalSummary` — aynı mumda TP/SL belirsizliği, R hesabı.
4. Canlı radar döngüsü (`app.js` içinde `evaluateRadarBars` ve 2 adımlı doğrulama, sıralama, alarm).
5. RSI motoru (uyumsuzluk / momentum kayması) ve piyasa yapısı (BOS/CHoCH), OBV, hacim profili / çapalı VWAP.
6. Tahmin motoru (Monte Carlo, ileri-yürüme kalibrasyonu) — MC stop-risk tavanını besliyor; lookahead riski.
7. Portföy geri testi ve rejim zaman çizelgeleri (`portfolioBacktest.js`) — giriş anında rejim/VIX lookahead'i.
8. Bulut senkronizasyonu birleştirme mantığı (`cloudSyncUtils.js`) — veri kaybı riski.
9. Opsiyon planlayıcı, sektör rotasyonu, etki motoru (bilanço gün hesabı).
