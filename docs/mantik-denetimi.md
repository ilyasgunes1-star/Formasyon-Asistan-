# Mantık Denetimi — Bulgular ve Düzeltme Planı

Tarih: 2026-12-10 · Kod tabanı: `main` @ 29d3556 (sürüm etiketi `20261209a7`)
Durum: **Bulgular kayıt altında, henüz düzeltilmedi.** Her düzeltmeden önce hatayı yakalayan test yazılacak.

> **Kaldırılan sistemler (2026-12-10):** Birleşik Güven Skoru, Tahmin & Olasılık motoru (`forecastEngine`, Monte Carlo),
> Mini Backtest Karnesi (`runMiniBacktest`), Toplu Geçmiş Testi, Tarihsel Formasyon Karnesi, portföy simülasyonu
> (`portfolioBacktest`), `signalBacktest.js` ve `scripts/archiveBenchmark.mjs` uygulamadan çıkarıldı. Bu modüllere ait
> bulgular (ör. C7, C8 ve skor/tavan/arşiv ablasyonu maddeleri) artık geçersizdir; yalnız tarihsel kayıt olarak duruyor.
> Rejim zaman çizelgeleri `js/marketRegime.js`'e taşındı.

> **Kapsam notu:** Uygulama artık yalnız ABD hisse/ETF, 4H / 1D / 1W ve ABD evrenleriyle çalışıyor. 1H/15m, Binance/kripto ve BIST
> eski sistemden kalma; arayüzden kaldırıldı. Bunlara dayanan bulgular (V2, V3, PB1, PB3) **kapsam dışı** işaretlendi. Kodda hâlâ
> izleri var (bkz. F bölümü, "Ölü kod temizliği"). CSV yükleme arayüzde durduğu için V1 geçerli.

## A. Geri test sonuçlarını DEĞİŞTİRMEYEN düzeltmeler (1. grup)

Geri test R cinsinden ve `liveLastBar: false` ile çalıştığı için bu grup arşiv ablasyon sonuçlarına dokunmaz.

### A1. "Kasa" modunda pozisyon boyutu yanlış — KESİN HATA
- Yer: `js/features/riskSizing.js:86` (`updateRiskSizingUI`)
- Sorun: `calcPositionSizing` her zaman `mode: 'budget'` ile çağrılıyor; `state.riskSizingMode` yok sayılıyor.
  Arayüz Kasa moduna geçiyor (risk % alanı, "Risk (1R)" etiketi) ama hesap Bütçe modunda kalıyor.
- Örnek: Kasa 10.000$, risk %1, giriş 100$, stop 95$ → beklenen 20 adet / 100$ risk; ekranda 100 adet / 500$ risk.
- Düzeltme: `mode: state.riskSizingMode !== 'equity' ? 'budget' : 'equity'` (`journal.js:263` ile aynı).
- Not: Hata `app.js` modülerleştirmesinden (4b2a0e8) önce de vardı.
- ✅ **DÜZELTİLDİ:** ortak `sizingModeOf` yardımcısı; pozisyon kartı, "Raporu Kopyala" (`symbolReportCard.js`, aynı hata
  oradaydı) ve günlük kullanıcının modunu kullanıyor. Test: `tests/riskSizingMode.test.mjs`.

### A2. Kapanmış mum "canlı (kapanmamış)" sayılıyor — ÖNEMLİ
- Yer: `js/app.js:413`, `js/signalPipeline.js:117-119`
- Sorun: `liveLastBar = (now - bar.time) < tfSec` seans kapanışını bilmiyor. Yahoo günlük mum zaman damgası
  seans açılışı (09:30 ET) olduğundan kapanmış günlük mum ~17,5 saat, haftalık mum tüm hafta sonu "canlı" sayılıyor.
- Etki: Kapanışta oluşan kırılım `isPreliminaryBreakout` → 68 tavanı → 70 eşiğine ulaşamaz;
  akşam/hafta sonu taramalarında taze kırılımlar bastırılıyor. Geri test bunu görmediği için canlı ≠ test.
- Düzeltme: Canlılığı seans sonuna göre belirle (1d: o günün 16:00 ET; 1w: o haftanın Cuma 16:00 ET;
  gün içi: mum başlangıcı + süre, ama seans kapanışıyla sınırlı) veya Yahoo `meta.currentTradingPeriod` kullan.
  Not: Yahoo zaman damgası varsayımı canlı veriyle doğrulanmalı.
- ✅ **DÜZELTİLDİ:** `isBarLive` (`js/dataService.js`) seans kapanışını (16:00 ET, yaz/kış saati dahil) biliyor: günlük mum
  o günün 16:00'ında, haftalık mum Cuma 16:00'da, gün içi mum süresi dolunca veya 16:00'da kapanıyor; yalnız tarih damgası
  (00:00 UTC) o günün mumu sayılıyor. Ana analiz ve radar hattı bunu kullanıyor; geri test (`liveLastBar: false`) etkilenmiyor.
  Yarım günler/tatiller ayrıca bilinmiyor. Kilit testindeki eski metin aynı değişiklikle güncellendi.
  Test: `tests/liveBarSession.test.mjs`.

### A3. Kapanmamış son mum kesin kararlarda kullanılıyor — ORTA
- `detectCandleConfirm` (`js/patternEngine.js:2332` civarı): yarım oluşmuş son mum ters dönüş mumu sayılıp skoru 60'ta kesebiliyor.
- `evaluateCandidate` sahte kırılım kontrolü (`js/patternEngine.js:545`): canlı mumda çizgi altına sarkma
  otomatik modda formasyonu tamamen siliyor. Sinyaller gün içinde gelip gidiyor.
- Düzeltme önerisi: Canlı mumu bu iki kararda yok say (veya yalnızca bilgi/uyarı olarak göster).
- ✅ **DÜZELTİLDİ:** sahte kırılım kontrolü son KAPANMIŞ muma bakıyor; canlı mumun içeri sarkması formasyonu silmiyor,
  `liveSlipWarning` olarak işaretleniyor. Canlı mumdaki ters dönüş `postBreakoutWarning.preliminary` (rozet: "mum kapanmadı")
  ve 60 tavanı uygulanmıyor. Kapanmış mumlarda ve geri testte davranış aynı. Test: `tests/liveBarDecisions.test.mjs`.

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
- ✅ **DÜZELTİLDİ:** `buildReversalCandidate` `invalidationLevel` alıyor; OBO/TOBO (baş), İkili ve Üçlü Tepe/Dip (en uç tepe/dip)
  için son tepe/dip sonrasından bugüne %0,5 toleransla baş ötesinde kapanış varsa aday üretilmiyor. Test: `reversalInvalidation`.

### B2. Güçlü Yutan mumlar "Marubozu" etiketi alıyor — ORTA
- Yer: `detectSingleBarPattern`, Marubozu `js/patternEngine.js:2094` kontrolü Yutan `:2112`, Delen Mum ve Kara Bulut'tan önce.
- Etki: Gövdesi mumun ≥%72'si olan yutanlar Marubozu sayılıyor (puan 24 vs 23). `candleBreakdownKey` isim kullandığı için
  ablasyon mum türü kırılımı çarpık. 70 eşiğinin hemen üstündeki birkaç işlem değişebilir.
- Düzeltme: İki mumlu kalıpları (Yutan, Delen, Kara Bulut) Marubozu'dan önce kontrol et.
- ✅ **DÜZELTİLDİ:** Marubozu kontrolü Kara Bulut'tan sonraya taşındı. Test: `candleOrderB2`.

## C. Gevşek tanımlar / küçük notlar — ✅ düzeltildi

- ~~Sabah/Akşam Yıldızı: yıldız gövdesinin ilk mumun gövdesinden ayrılması aranmıyor.~~ ✅ Yıldız gövdesi ilk mumun kapanışının
  altında (Akşam: üstünde) kalmalı (%0,2 tolerans).
- ~~Kayan Yıldız: "önceki yükseliş + yerel tepe" bağlam şartı yok.~~ ✅ Asılı Adam'daki gibi ≥%1,5 önceki yükseliş + 5 mumluk
  yerel tepe şartı aranır (Ters Çekiç dalı değişmedi); bağlamsız fitil sonraki kontrollere düşer.
- ~~Yutan toleransı açıklaması "tamamen yutarak" diyor.~~ ✅ Metin "yutarak (küçük gece boşluğu toleranslı)" oldu; tolerans aynı.
- ~~Ölü kod: üçgen apex `> 0.92` kontrolü.~~ ✅ Kaldırıldı (açıklama yorumu bırakıldı).
- ~~Haftalık grafikte MTF = aynı grafik.~~ ✅ Haftalık grafiğin üst vadesi artık **aylık** (haftalık mumlardan UTC aya göre
  yeniden örneklenir; `prepareMtfBars`, `mtfTfLabel`). Skor hattı, radar doğrulama, MTF kartı ve tazeleme aynı kuralı kullanır.
- ~~Yön mum teyidinden alınıp aynı mum "uyumlu" sayılıyor.~~ ✅ Bu durumda mum puanının yarısı verilir, uyum bonusu yok
  (`evaluateCandleAlignment(candle, dir, dirFromCandle)` → `selfDirected`).
- ~~Mum teyidi hacim ortalaması sıfır hacimli mumları sayıyor.~~ ✅ Geçersiz/sıfır hacim ortalamaya katılmaz.
- ~~Supertrend yön dönüşü mevcut mumun bandıyla kontrol ediliyor.~~ ✅ Önceki mumun bandıyla (TradingView gibi).
- ~~Geri testte veri sonunda açık kalan runner son kapanıştan kapanmış sayılıyor.~~ ✅ `simulateBreakoutTradeExits`: TP1 görülmüş ama
  veri 45 bar dolmadan bitmiş işlem ve 60 bar dolmadan veri sonunda hâlâ açık koşucu artık `OPEN` (istatistiğe girmez, sembol
  sonuna kadar meşgul). Süre penceresi dolan işlemler değişmedi. Test: `openRunnerAtDataEnd`; sahte arşiv testi OOS sonrasına
  pay bırakacak şekilde uzatıldı.
- Test: `tests/cNotes.test.mjs` (6 test, hepsi eski kodda başarısız). Skor hattını değiştirir: arşiv öncesi/sonrası kıyası
  (`node scripts/archiveBenchmark.mjs --dir <arşiv> --tf 1d --ablation`, haftalık için `--tf 1w`) kullanıcıda.

## C2. İşlem planı modülü (`js/tradePlanAndBacktest.js`) bulguları

### P1. R:R ve "Giriş / Retest Bölgesinde" durumu eski giriş fiyatına göre — ORTA
- Yer: `buildTradePlan` (`entry = bars[breakoutIdx].close`, `lowRR`, `priceStatus`).
- Sorun: R:R ve `lowRR` kırılım kapanışına göre hesaplanıyor; fiyat ilerledikçe güncellenmiyor. `late_entry` ancak
  TP1 yolunun %40'ı aşılınca devreye giriyor. Örnek: plan rr1 = 1,2 iken fiyat TP1 yolunun %40'ında → kalan ödül 0,72R,
  gerçek risk 1,48R → gerçek rr1 ≈ 0,49. Ekran hâlâ "Giriş / Retest Bölgesinde" ve rr1 1,2 gösterir; düşük R:R tavanı çalışmaz.
- Not: Sinyal geri testi R'yi gerçek dolum fiyatına göre ölçtüğü için test sonuçları gerçekçi; sorun canlı filtre/gösterimde.
- Düzeltme önerisi: Canlı durum için son fiyattan "kalan R:R" hesapla; `late_entry` eşiğini ve/veya lowRR'yi buna bağla.
  (Geri testte de aynı filtre uygulanırsa sonuçlar değişir → B grubu gibi önce/sonra karşılaştırma gerekir.)
- ✅ **DÜZELTİLDİ (canlı gösterim):** `calcRemainingRR` ile güncel fiyattan kalan R:R (`liveRr1/liveRr2/liveLowRR`) hesaplanıyor.
  Plan kartında "kalan 1:x", kalan R:R düşükse uyarı notu + radar rozeti, günlüğe takip engeli, opsiyon "uygulanabilir"
  kapısı ve "Raporu Kopyala" bunu kullanıyor. `priceStatus` kodu ve skor tavanları değişmedi → sinyal geri testi etkilenmez.
  Geri teste aynı filtreyi uygulamak 3. tura (arşiv kıyası) bırakıldı.

### P2. Kırılım öncesi planlarda 3,5×ATR risk tavanı uygulanmıyor — KÜÇÜK
- Yer: `calcStructuralStopLoss`, kırılım yok dalı: `maxAtrCap = 3.5` atanıyor ama yalnızca geniş kanallarda (3,2) uygulanıyor;
  üçgen, takoz, dönüş formasyonlarında stop sınırsız uzaklaşabiliyor (ör. TOBO'da sağ omuz altı). Yorum "en fazla 3.0×ATR" diyor.
- Etki: Yalnızca "Beklenen Tetik" planı (skor ≤68, geri testte işlem yok); kırılım gelince plan 3,0 tavanıyla yeniden hesaplanıyor.
- ✅ **DÜZELTİLDİ (uyarı olarak):** stopu tavana çekmek onu yapının (kulp/omuz) içine taşıyacağı için stop korunuyor; tavan aşılırsa `slMeta.wideRisk` ve plan kartında uyarı. Test: `preBreakoutAtrCapP2`.

### P3. Üç farklı giriş/plan kuralı — TUTARSIZLIK
- Canlı plan: giriş = kırılım kapanışı, SL/TP oradan, MTF duvarı TP'yi kırpıyor.
- Sinyal geri testi: SL/TP canlı plandan, dolum t+1 açılışı.
- Mini geri test (`runMiniBacktest`, arayüzdeki karne): SL/TP t+1 açılışından yeniden hesaplanıyor, MTF duvarı yok,
  aday seçimi `quality` ile (canlı: `patternSelectionRank`), işlemler üst üste binebiliyor (8 bar aralık, 45 bar tutma).
- Etki: Arayüzdeki mini karne ile ablasyon sonuçları birebir kıyaslanamaz.
- ✅ **DÜZELTİLDİ (mekanik kural birleştirildi):** mini karne artık aday seçiminde `patternSelectionRank`, SL/TP için canlı
  `buildTradePlan` (kırılım kapanışı bazlı, `lowRR` eşiği), dolumda t+1 açılışı (boşluk SL veya TP1'i geçtiyse işlem yok)
  kullanıyor; işlemler üst üste binmiyor (önceki çıkıştan sonra yeni giriş, açık kalan işlem sembolü sonuna kadar meşgul).
  Bilerek kalan farklar: mini karnede MTF duvarı yok (üst vade verisi yok) ve skor eşiği yerine Yalın-5 formasyon filtreleri
  kullanılıyor; yani mini karne "formasyon kalitesi", sinyal geri testi "birleşik skor" karnesidir. Test: `miniBacktestP3`.

### P4. Küçük
- `trailingRunner` açıklaması "Kalan %50" diyor; gerçek bölüşüm %20 / %80.
- `calcTargets` ölçülen hareketi kırılan çizgiden değil giriş (kırılım kapanışı) fiyatından yansıtıyor (tasarım tercihi; değişirse sonuçlar değişir).
- ✅ Takip seviyesi açıklaması %20/%80 bölüşümle düzeltildi; `calcTargets` tasarım tercihi olarak kaldı.

## C3. Veri katmanı (`js/dataService.js`) bulguları

### V1. Türkçe CSV (ondalık virgül) sessizce bozuk mumlara dönüşüyor — KESİN HATA (doğrulandı)
- Yer: `parseCsvText` — sütunlar `/[;,]/` ile bölünüyor; `123,45` iki sütuna ayrılıyor.
- Tekrar üretim: `2026-01-02;123,45;124,10;122,50;123,90;1000` →
  `{open:123, high:45, low:124, close:10, volume:122}` — hata vermeden kabul ediliyor.
- Ek: OHLC tutarlılık denetimi yok (high ≥ max(open, close), low ≤ min(open, close)); `GG.AA.YYYY` tarihleri tanınmıyor
  (bu durumda en azından "en az 25 geçerli satır" hatası veriyor).
- Düzeltme: Ayırıcıyı satırdan tespit et (`;` varsa yalnız `;` ile böl ve sayılarda `,` → `.`), OHLC tutarlılığı denetle,
  `GG.AA.YYYY` / `GG/AA/YYYY` biçimlerini destekle.
- ✅ **DÜZELTİLDİ:** ayırıcı satırdan tespit ediliyor (`;` veya sekme varsa ondalık virgül, binlik nokta: `1.234,56`);
  yüksek/düşük tutarsız satırlar atlanıyor; `GG.AA.YYYY` / `GG/AA/YYYY [SS:DD]` (UTC) tanınıyor. Arşiv betiğinin ayrı ayrıştırıcısı
  (`parseArchiveCsv`) etkilenmiyor. Test: `tests/csvParseTr.test.mjs`.

### V2. 4H birleştirme ABD dışı Yahoo sembollerini ABD seansına göre grupluyor — KAPSAM DIŞI (ABD dışı semboller kaldırıldı)
- Yer: `isUsEquityYahooSymbol` yalnızca `.IS`, `USDT`, `=F`, `=X` dışlıyor; Avrupa (`.DE`, `.L`, `.PA`…), endeksler
  (`^GDAXI`…) ve Yahoo kripto (`BTC-USD`, Binance yedeği) "ABD hissesi" sayılıyor.
- Tekrar üretim: `SAP.DE` 9 saatlik mum → tek "4H" mum (aslında günlük); `BTC-USD` 24 saatlik mum → 3 mum [5, 14, 5] saat.
  ABD (`AAPL`) doğru: [4, 3].
- Düzeltme: ABD dışı sonekleri, `^` ile başlayan ABD dışı endeksleri ve `-USD` kripto çiftlerini dışla; tercihen
  Yahoo `meta.exchangeTimezoneName` / `currentTradingPeriod` ile seans tespiti yap.

### V3. 1H grafikte MTF (4H) farklı kovalarla üretiliyor — KAPSAM DIŞI (1H kaldırıldı)
- `resampleToUpperTf` 1h→4h UTC 4 saatlik kovalar kullanıyor; ABD seansında yazın [3, 4], kışın [2, 4, 1] saatlik
  düzensiz mumlar çıkıyor. 4H grafiğin kendisi ve radar 2. adım doğrulaması ise seans hizalı (4 + 3) kullanıyor.

### V4. Doğrulanamadı: Yahoo günlük mum zaman damgası (A2'nin dayanağı)
- Bu ortamdan Yahoo'ya erişim kapalı. A2 düzeltmesinden önce Worker üzerinden gerçek yanıtta günlük/haftalık mumların
  `timestamp` değeri (seans açılışı mı, son işlem saati mi) kontrol edilmeli; düzeltme iki durumu da doğru ele almalı.

### V5. Küçük
- Endeks (benchmark) verisi 15 dk önbellekleniyor; 15m grafikte endeksin son mumu sembolden geride kalabilir (RS/korelasyon hizalaması etkilenir).
- ✅ **DÜZELTİLDİ:** endeks önbelleği mum süresinin üçte birini aşmıyor (`benchCacheTtlMs`, 15m'de 5 dk). Test: `benchCacheV5`.

## C4. Sinyal günlüğü takibi bulguları

### G1. Aynı canlı mum her yenilemede yeniden değerlendiriliyor → TP1 sonucu başabaşa dönüyor — KESİN HATA (doğrulandı)
- Yer: `evaluateJournalWithBars` (`js/features/journal.js:194`) + `evaluateJournalEntry` (`js/tradePlanAndBacktest.js:1759`).
- Sorun: `(b.time + tfSec) > updatedAt` filtresi henüz kapanmamış mumu her senkronizasyonda yeniden seçiyor.
  `evaluateJournalEntry` "TP1 bu mumda yeni görüldü, aynı mumun fitiliyle başabaş tetikleme" kuralını uyguluyor, ama ikinci
  çağrıda `hitTp1` zaten true olduğu için aynı mumun dibi başabaş sayılıyor.
- Tekrar üretim: giriş 100, SL 95, TP1 106; mum {açılış 101, yüksek 107, düşük 99,5}. 1. değerlendirme → `TP1`;
  aynı mumla 2. değerlendirme (sayfa yenileme) → `CLOSED`, realizedR 0,21. Geri test aynı durumda TP1'i korur.
- Düzeltme: Değerlendirilen son mumun zamanını ve "TP1'in görüldüğü mum" bilgisini kayda yaz; aynı mumu yeniden
  değerlendirirken başabaş kontrolünü atla (veya yalnız kapanmış mumları kesin sonuca çevir).
- ✅ **DÜZELTİLDİ (G3 ile birlikte):** `replayJournalEntry` (`js/tradePlanAndBacktest.js`) kaydı her güncellemede takip
  anından itibaren tüm mumlar üzerinde baştan, geri testle aynı sırayla değerlendiriyor; aynı canlı mum kaç kez gelirse gelsin
  sonuç aynı. Not: TP1 mumunun sonradan SL'ye de değdiği durumda geri test gibi muhafazakâr olarak SL yazılır.
  Test: `tests/journalReplay.test.mjs`.

### G2. Tetiklenmemiş "Beklenen Tetik" planları dolmuş pozisyon gibi izleniyor — KESİN HATA (doğrulandı)
- Yer: `trackActiveSignal` (`js/features/journal.js:236`); takip butonu yalnız `!a.plan` ise kapalı (`js/app.js:1674`).
- Sorun: Kırılım olmayan planda giriş = beklenen tetik seviyesi; fiyat tetiğe hiç ulaşmasa da SL/TP değerlendiriliyor.
- Tekrar üretim: tetik 105, SL 96; fiyat 105'i hiç görmeden 95,8'e iniyor → `SL`, realizedR −1,02 (gerçekte emir hiç dolmazdı).
- Düzeltme: Kırılımsız planlarda kayda `PENDING` durumu ver; tetik görülünce `OPEN`'a geç (giriş mumu dahil), görülmeden
  SL bölgesine inerse "iptal" say. Alternatif: kırılımsız planlarda takip butonunu kapat.
- ✅ **DÜZELTİLDİ:** kırılımsız planlar `PENDING` (TETİK BEKLENİYOR) olarak kaydediliyor (`pendingTrigger`, buluta
  `coachMetaJson` içinde). Tetik görülünce `OPEN` olup aynı mumdan itibaren normal kurallarla değerlendiriliyor (aynı mumda SL de
  varsa muhafazakâr olarak SL); tetik görülmeden SL bölgesine inilirse `CANCELLED` (İPTAL, dolmadı) — isabet ve net R dışında.
  `firestore.rules` yeni durumları ve geçişleri (OPEN/TP1 → PENDING yok, İPTAL yalnız PENDING'den) tanıyor; **kuralların yeniden
  deploy edilmesi gerekir**. Testler: `tests/journalPending.test.mjs`, kural testi.

### G3. Takibin başladığı mum yanlış ele alınıyor — ORTA
- Takip anında içinde bulunulan mum (`b.time < createdAt`) yeni mum filtresine hiç girmiyor; yeni mum yoksa yedek olarak
  `bars[bars.length - 1]` tam yüksek/düşük değeriyle değerlendiriliyor. Sonuç: (a) takipten ÖNCEKİ gün içi dip/tepe anında SL/TP
  sayılabiliyor; (b) uygulama o gün yeniden açılmazsa takipten SONRA o mumda olan SL/TP hiç görülmüyor.
- Düzeltme: Başlangıç mumunu takip anındaki fiyattan itibaren değerlendir (en azından sonraki senkronlarda yalnız kapanışı veya
  kayıt anındaki yüksek/düşükten sonraki genişlemeyi kullan).
- ✅ **DÜZELTİLDİ:** takip anındaki mumun zamanı ve yüksek/düşüğü kayda (`trackBarTime/High/Low`, buluta `coachMetaJson`
  içinde) yazılıyor; o mumda yalnız bu seviyelerin ötesine geçen hareket sayılıyor. Bu bilgisi olmayan eski kayıtlarda başlangıç
  mumundan yalnız kapanış kullanılıyor.

### G4. Küçük
- Takip, durumu bayat (`sl_zone`, `tp1_hit`, `late_entry`) planlara da izin veriyor; giriş geçmişteki kırılım kapanışı olarak kaydediliyor.
- Geri testteki 45 mumluk zaman aşımı günlükte yok; TP1 sonrası kayıtlar süresiz açık kalabiliyor (geri testle kıyas bozulur).
- Günlük 80 kayıtla sınırlı; en eski kayıtlar (kapanmış geçmiş dahil) silinip özet istatistikten düşüyor.
- ✅ **DÜZELTİLDİ:** (1) `journalTrackBlockReason`: SL bölgesi, TP1/TP2 görülmüş, TP1 sonrası başabaş ve geç giriş durumundaki
  planlar takibe alınamıyor (uyarı gösteriliyor). (2) Günlükte geri testle aynı zaman aşımı: dolum mumundan itibaren 45 mum
  içinde sonuçlanmayan kayıt pencerenin son kapanmış mumunun kapanışından `CLOSED` (etiket "SÜRE ⏱"), TP1 alınmışsa TP1 payıyla
  kapanıyor. (3) Sınırda önce en eski kapanmış kayıtlar düşüyor, izlenen kayıtlar korunuyor; düşen kapanmış kayıtların sonucu
  yerel arşiv özetine (`fta_journal_archive_v1`) ekleniyor ve isabet/net R'ye katılıyor ("kapalıları temizle" arşivi de sıfırlar).
  Sınır: arşiv yalnız bu cihazda tutulur; "SÜRE" etiketi de buluta taşınmaz (öteki cihazda "KAPALI" görünür).
  Test: `tests/journalG4.test.mjs`.

## C5. Canlı radar döngüsü bulguları (`js/app.js` `runMarketRadar`, `js/features/radarAlarm.js`)

### Rd1. 2. aşama doğrulama yalnız ilk 12 adayda; geri kalanlar "doğrulanmış" sayılıyor — ÖNEMLİ
- Yer: `runMarketRadar` 2. aşama (`topReady ... .slice(0, 12)`), bitiş metni `freshCount doğrulanmış fırsat`.
- Sorun: İlk taramada `extraCtx` yok → bilanço tavanı (0–4 gün → 65) ve gerçek üst vade verisi uygulanmıyor. Bunlar
  yalnız skora göre ilk 12 adaya uygulanıyor. 13. ve sonraki 70+ adaylar bilanço kontrolünden geçmeden "hazır" listede kalıyor
  ve bitiş mesajında "doğrulanmış fırsat" olarak sayılıyor.
- Ek: Doğrulama listesi skora göre seçiliyor, radar ise varsayılan olarak "akıllı öncelik"e göre sıralanıyor; listenin tepesindeki
  adaylar doğrulanmamış olabiliyor. 60–69 adaylar hiç doğrulanmadığı için olumlu etki (+6) / gerçek MTF ile 70'i geçebilecek
  kurulumlar kaçıyor; ana grafik ise etki ve bilançoyu her sembolde uyguluyor (radar ↔ grafik farkı).
- Düzeltme: Bilanço tarihini tüm 70+ (ve 64–69 sınır) adaylar için çek ya da doğrulanmamışları "doğrulanmadı" diye işaretleyip
  sayaçta ayrı göster; bitiş metnini `radarVerified` sayısına göre yaz.
- ✅ **DÜZELTİLDİ:** `selectRadarVerifyCandidates` 70+ ve 64–69 sınır adayları skora göre en fazla 40'a kadar doğruluyor
  (`RADAR_VERIFY_MAX`); bitiş metni `summarizeRadarReady` ile "N fırsat — X doğrulandı, Y doğrulanamadı" yazıyor.
  Testler: `tests/radarVerify.test.mjs`, radar e2e testi.

### Rd2. Sesli alarm aynı kırılım için tekrar tekrar çalıyor — ORTA
- Yer: `checkRadarAudioAlerts` anahtarı `pat.breakoutIdx` (dizi indeksi) içeriyor.
- Sorun: Veri penceresi 1000 mumla sınırlı (`slice(-MAX_HISTORY_BARS)`, Binance `limit=1000`). Yeni mum gelince aynı kırılımın
  indeksi bir kayıyor → yeni anahtar → aynı sinyal için yeniden alarm. Kripto ve 15m'de her yeni mumda, 1d'de her gün.
- Düzeltme: Anahtarda indeks yerine kırılım mumunun zaman damgasını (`bars[breakoutIdx].time`) kullan.
- ✅ **DÜZELTİLDİ:** `radarAlertKey` kırılım mumunun zamanını kullanıyor (taramadaki mumlardan).

### Rd3. Doğrulama aşamasında kaynak uyuşmazlığı → doğrulama sessizce atlanıyor — KÜÇÜK
- İlk tarama kaynağı `u.sourceHint` ile, doğrulama `resolveSource(sym, state.sourceMode)` ile seçiliyor. Kaynak modu "binance"
  seçili iken Yahoo evrenlerinde önbellek anahtarı eşleşmiyor, mum bulunamıyor ve aday doğrulanmadan geçiyor.
- ✅ **DÜZELTİLDİ:** doğrulama ilk taramanın kaynağını ve mumlarını kullanıyor.

### Rd4. Öz-denetim kaydı doğrulama öncesi sonuçtan alınıyor — KÜÇÜK
- `autoRecordRadarSignalToAudit` ilk tarama sonucunu kaydediyor; 2. aşamada bilanço/MTF ile düşen skor denetim kaydına yansımıyor.
- ✅ **DÜZELTİLDİ:** doğrulama adayları öz-denetime doğrulama sonrası sonuçla kaydediliyor (tarama iptal edilirse kaydedilmez).

## C6. RSI motoru ve piyasa yapısı bulguları (kesin hata yok)

### Y1. OBV uyumsuzluk eşiği çok düşük — KALİBRASYON
- Yer: `analyzeOBV` (`js/indicators.js`), `minObvDelta = ortalama mum hacmi × 0,5`.
- OBV iki dip arasında (en az 5 mum) genelde birkaç mum hacmi kadar oynadığı için yarım mumluk fark neredeyse her eşit/alçak dipte
  "anlamlı birikim" üretir; skora ±5 puan ekliyor. Ortalama da tüm geçmişten (≈1000 mum) hesaplanıyor, güncel hacim rejimini yansıtmıyor.
- Öneri: Eşiği dipler arası mum sayısına ve son 50–100 mumluk ortalamaya bağla; değişiklik skoru etkiler → ablasyonla ölç.
- ✅ **DÜZELTİLDİ:** eşik = son 60 mum ortalama hacmi × √(mum farkı) × 0,75 (`obvDivergenceMinDelta`). Katsayı kalibrasyondur,
  ablasyonla doğrulanmalı. Test: `obvThresholdY1`.

### Y2. "En yakın FVG" aslında en son FVG — KÜÇÜK
- `analyzeMarketStructure` son 25 mumda ileri tararken her bulunan boşlukla üzerine yazıyor; fiyata en yakın değil en son boşluk
  dönüyor. Tahmin motoru bunu Monte Carlo'da mıknatıs seviye olarak kullanıyor (`forecastEngine.js:584`).
- ✅ **DÜZELTİLDİ:** fiyata en yakın doldurulmamış boşluk seçiliyor (fiyat içindeyse mesafe 0). Test: `nearestFvgY2`.

### Y3. Not
- RSI uyumsuzlukları, başarısız salınım ve 50 kırılımı tanımları tutarlı; pivotlar sağ tarafta 3 mum teyitli (geleceği görmüyor).
- BOS/CHoCH yalnız `i - pWin` öncesinde teyitli pivotlarla aranıyor; kırılan seviyeye derin geri dönüş olayı iptal ediyor.
- Çapalı VWAP: gün içi seans başı (UTC tarihi; ABD/BIST seansları tek UTC gününde kaldığı için doğru), günlükte YTD/majör pivot.
- Hacim profili (POC, %70 değer alanı) doğru.

## C7. Tahmin motoru bulguları (`js/forecastEngine.js`)

Geleceği görme (lookahead) taraması temiz: tarih tekerrürü (analog) adayları `endIdx - 24`'te bitiyor ve sonuçları `endIdx` içinde
kalıyor; ileri-yürüme kalibrasyonunda her kontrol noktası yalnız kendi anına kadarki EMA/RSI/ATR'yi kullanıyor ve sonucu
`n - 1`'i aşmıyor; senaryo havuzu yalnız geçmiş getirilerden. Sorunlar, simülasyonun **planı ölçme biçiminde**:

### F1. Bekleyen tetik planında stop riski girişten değil bugünkü fiyattan ölçülüyor — ÖNEMLİ (doğrulandı)
- `runScenarioSimulation` (`:600-648`) TP1/SL temasını her senaryoda `lastClose`'tan başlatıyor; planın girişine (tetik seviyesine)
  hiç dokunulup dokunulmadığına bakmıyor. Kırılım öncesi "Beklenen Tetik" planında fiyat tetiğe çıkmadan stopa inse bile senaryo
  "önce SL" sayılıyor (G2 ile aynı hata, bu kez simülasyonda).
- Örnek (sentetik veri, `mc.mjs`): tetik fiyatın %5 üstünde, SL %3 altında, TP1 %12 üstünde:
  hesaplanan 10 mum → TP1 %0 / SL %30, 20 mum → TP1 %0 / SL %47. Aynı plan girişten başlasaydı: 10 mum → %1 / %0, 20 mum → %11 / %6.
- Etki: `applyForecastSafetyCap` (`patternEngine.js:2584`) `slPct - tp1Pct >= 15` ile **66 tavanını** takıyor ve
  "Yüksek Stop Riski" uyarısı gösteriyor. Ama bekleyen planlar zaten 64/68 "kırılım bekliyor" tavanında olduğundan skora etkisi
  çoğunlukla görünmez; asıl yanıltıcı olan karttaki TP1/SL yüzdeleri, tahmini süre (`medianBarsToTp1`) ve opsiyon planlayıcının
  bu süreyi kullanması (`optionsPlanner.js:105`).
- Öneri: senaryo önce girişe temas etmeli (`entry` ile `lastClose` farklıysa); temas yoksa "tetiklenmedi" sayılmalı.
- ✅ **DÜZELTİLDİ:** kırılımsız planda (`plan.hasBreakout === false`) her senaryo önce tetiğe temas etmeli; temas etmeden stop
  bölgesine inen senaryo SL değil "dolmadan iptal" (`notFilledPct`) sayılıyor (aynı mumda tetik + SL → SL). Örnek veride
  20 mum: eski SL %54 → yeni SL %1, dolmadan iptal %53. Kart ve rapor iptal oranını gösteriyor. Geri testi etkilemez
  (`signalBacktest` tahmin motorunu kullanmıyor). Test: `tests/forecastPendingTrigger.test.mjs`.

### F2. Stop-risk tavanının ölçüldüğü vade plana göre değil, yön netliğine göre seçiliyor — ORTA (doğrulandı)
- Tavan `forecast.horizons[forecast.bestHorizon]` kullanıyor. `bestHorizon` (`:950-956`) yön olasılığı + asimetri puanı en yüksek
  vade (5/10/20); planla ilgisi yok. Uzun vadede senaryoların çoğu bir seviyeye değdiği için SL−TP1 farkı vadeyle büyüyor.
- Aynı örnekte 5 mum seçildiğinde fark 13 (tavan yok), 10 mum seçilseydi 30 (tavan var). Yani tavanın takılıp takılmaması,
  yön tahmininin hangi vadede daha "net" göründüğüne bağlı.
- Öneri: plan için sabit bir vade (ör. 20 mum ya da planın beklenen süresi) kullanılmalı. **Geri testi etkiler**
  (MC tavanı skor hattında, `signalPipeline.js:381`).
- ✅ **DÜZELTİLDİ:** `MC_STOP_RISK_HORIZON = 20` ve `mcCapPlanOutcome`; skor hattı ve `applyForecastSafetyCap` aynı sabit vadeyi
  kullanıyor, gösterim alanları en verimli vadede kaldı. Kilit fikstürü aynı değişiklikle güncellendi. Test: `mcCapHorizon`.

### F3. Aynı mumda TP1 ve SL'ye değme hep SL sayılıyor + fitiller rastgele — KALİBRASYON
- `:631-634` muhafazakâr seçim; fitil payı (`wickPad`) yola bağlı değil, her iki yönde bağımsız rastgele. Geniş oynaklıkta
  "ikisine birden değdi → SL" oranı yükselip slPct'yi şişiriyor. Çıkış simülasyonu da aynı kuralı kullandığı için tutarlı, ama
  15 puanlık eşiğin bu yanlılıkla birlikte kalibre edildiği unutulmamalı.
- ✅ **DÜZELTİLDİ:** aynı simüle mumda ikisine birden değilirse sıra artık mumun yönünden belirleniyor (`sameBarFirstEvent`:
  yükselen mum açılış → dip → tepe, düşen mum açılış → tepe → dip). Seviyeler mum aralığına yakınken eski kural SL%'yi %70–100'e
  çıkarıyordu; simetrik planda artık ~50/50. Fitiller hâlâ bağımsız rastgele (yolun sırası düzeldi, fitil boyu değişmedi).
  Geri test çıkış simülasyonu gerçek mumlarla çalıştığından muhafazakâr "aynı mum → SL" kuralını koruyor.
  15 puanlık Yüksek Stop Riski eşiği (`applyForecastSafetyCap`) değişmedi; artık daha seyrek tetiklenir — arşiv kıyasında
  kontrol edilmeli. Test: `forecastSameBarF3`.

### F4. Mevsimsellik pratikte hiç çalışmıyor — KÜÇÜK (aritmetik)
- `calcCalendarSeasonality` en az **8 önceki yıl** istiyor. Veri `MAX_HISTORY_BARS = 1000` ile kesildiği için günlükte
  yaklaşık 4 yıl var → hiçbir zaman aktif olmuyor.
- Haftalıkta ~19 yıl var ama her yıl o ayda **en az 5 haftalık mum** şartı (`rec.count >= 5`) aranıyor; ayda çoğunlukla 4 mum
  olduğundan yalnız 31 günlük aylarda sınırda 8 yıla ulaşabiliyor, şubatta asla.
- Ayrıca aylık getiri ayın ilk kapanışından son kapanışına ölçülüyor (ilk günün getirisi kayıp; önceki ayın son kapanışı alınmalı).
- ✅ **DÜZELTİLDİ:** aylık getiri önceki ayın son kapanışından; ayda en az mum şartı haftalıkta 3, günlükte 15. 8 yıl şartı korundu → haftalıkta çalışıyor, günlükte (~4 yıl veri) bilinçli olarak kapalı. Test: `seasonalityF4`.

### F5. Doğruluk karnesi gerçek modeli ölçmüyor — KÜÇÜK / ŞEFFAFLIK
- `runWalkForwardCalibration` "yön isabeti"ni yalnız 3 hızlı alt model + **sabit varsayılan ağırlıklarla** ölçüyor. Asıl tahminde
  bulunan analog modeli, ADX/MTF/RS zenginleştirmesi, mum/mevsim eğimi ve öğrenilmiş ağırlıklar ölçülmüyor. Karttaki
  "%X yön isabeti" ve A/B güven derecesi bu farklı modelden geliyor.
- Analog ağırlığı (0,30) hiç doğrulanmadığı hâlde ölçeklenmiyor; diğer üç model %50 isabette 0,55 ile çarpıldığından analogun
  payı ~%44'e çıkıyor.
- ✅ **ŞEFFAFLIK:** karne metni ölçülenin hızlı 3 alt model olduğunu ve asıl tahminin isabeti olmadığını yazıyor. Analog ağırlığının ölçeklenmesi tahmini (ve MC tavanı üzerinden skoru) değiştireceği için yapılmadı.

### F6. Küçük
- İptal eşiği: boğada `lastClose * 0.5` tabanı var, ayıda tavan yok (asimetri).
- `memoryRegime` kalibrasyona geçiriliyor ama kullanılmıyor (yorumla uyumlu, ölü parametre).
- `dailyDrift` adı yanıltıcı; her zaman diliminde mum başına uygulanıyor (ATR/fiyat ölçeğiyle tutarlı, hata değil).

## C8. Portföy geri testi ve rejim zaman çizelgeleri (`js/portfolioBacktest.js`)

Giriş anındaki rejim/VIX araması ana durumda doğru: işlem `bars[entryIdx].time` (t+1 açılışı) ile kaydediliyor, endeks mumu
`closeTime = time + 0,95 × mum süresi` ile "kapandı" sayılıyor ve yalnız `closeTime <= giriş` olan mum kullanılıyor. ABD/BIST
günlük, haftalık ve günlük endeksle 1H/4H hisse işlemlerinde bu sinyal gününün kapanışını ya da daha öncesini veriyor (lookahead yok).

### PB1. Kripto 1H işlemlerinde günlük BTC rejiminde ~1 saatlik lookahead — KAPSAM DIŞI (kripto/1H kaldırıldı)
- Binance günlük mumu 00:00 UTC damgalı; `closeTime` = 22:48 UTC, gerçek kapanış 24:00 UTC. 23:00 UTC'de açılan 1H işlem,
  henüz kapanmamış günün kapanışıyla (BTC > EMA50) süzülüyor. 4H'de (20:00 açılışı < 22:48) sorun yok.
- Öneri: `closeTime = time + medDiff` (tam süre) yeterli; 0,95 payına gerek yok, çünkü giriş zaten bir sonraki mumun açılışı.

### PB2. Rejim/VIX verisi yoksa veya henüz hazır değilse işlem sessizce geçiyor — ORTA
- `lookupRegimeAtTime` EMA50 oluşmamış (ilk 50 endeks mumu) ya da endeks verisi başlamadan önceki girişlerde `null` döndürüyor;
  kalkan bu durumda işlemi **kabul ediyor** ve "rejimle elendi" sayacına da yazmıyor. `strict` modda EMA200 yokken
  (`above200 === null`) "boğa" kabul ediliyor.
- Endeks çekimi başarısız olursa (`benchmarkTimelines[sym]` boş) kalkan o evrende tamamen kapanıyor, ama Markdown raporu
  (`formatPortfolioReportMarkdown`, `:1004`) yine "Esnek Kalkan (SPY>EMA50 …)" yazıyor (varsayılan 'SPY'). "Kalkanlı vs kalkansız"
  kıyası aynı sonucu verip kalkanın işe yaramadığı izlenimi yaratabiliyor.
- Öneri: kapsanmayan işlem sayısını ayrı göster (ör. `uncoveredByRegime`), endeks yoksa uyarı ver.
- ✅ **DÜZELTİLDİ:** kalkan açıkken rejim verisi olmadan geçen işlemler `uncoveredByRegime` ile ayrı sayılıyor (Sıkı modda EMA200 yokken de); endeks hiç yoksa `regimeBenchmarkMissing` ve rapor/arayüz "kalkan uygulanmadı" diyor. İşlemler yine kabul ediliyor (davranış aynı, görünür hâle geldi). Test: `portfolioRound4`.

### PB3. Esnek kalkan / VIX filtresi ABD dışı evrenlere de ABD VIX'i uyguluyor — KAPSAM DIŞI (yalnız ABD evrenleri kaldı)
- `regimeGate: 'flexible'` ve `vixMax`, evren BIST, kripto ya da Avrupa olsa da `^VIX`'e bakıyor; esnek kalkandaki "SPY" aslında
  evrenin endeksi (XU100, BTC, STOXX50). Etiket ve mantık ABD'ye göre; diğer evrenlerde VIX ya muaf tutulmalı ya da raporda açıkça
  belirtilmeli.

### PB4. Çıkış ve giriş aynı mumdaysa kapasite/aynı sembol kalkanı iyimser — KÜÇÜK
- `exitTime` çıkışın gerçekleştiği mumun **açılış** damgası. `settleClosedUpTo(tr.entryTime)` `exitTime <= entryTime` ile o mumun
  açılışında giren yeni işlem için yer açıyor; oysa yeni işlem açılışta giriyor, eski pozisyon mum içinde çıkıyor (kısa süre üst üste).
  Aynı sembolde de "çıkış mumunda yeniden giriş" kabul ediliyor. Etkisi küçük ama sistematik olarak iyimser.
- ✅ **DÜZELTİLDİ:** pozisyon `exitTime < entryTime` ise kapanmış sayılıyor; çıkış mumunun açılışında giren işlem kapasite/aynı sembol kalkanına takılıyor.

### PB5. Bileşik getiri, pozisyonun açılışındaki değil kapanışındaki bakiyeyle ölçekleniyor — KÜÇÜK
- `equity *= 1 + risk × R` kapanış anında uygulanıyor. Eşzamanlı 5 pozisyonda risk, girişteki bakiyenin %1'i olmalı; arada kapanan
  kazançlı işlemler sonraki kapanışların etkisini büyütüyor (kayıpta tersi). Sıralama etkisi küçük; toplam R değişmiyor.
- `computeSegmentStats` ise eşzamanlılığı yok sayıp giriş sırasına göre ardışık bileşikliyor; İlk/Son %50 ve yıllık tablolardaki
  `returnPct`/`maxDrawdownPct`, ana portföy eğrisiyle aynı yöntemle hesaplanmıyor (ana eğri çıkış sırası, segmentler giriş sırası).
- ✅ **DÜZELTİLDİ:** risk pozisyonun açıldığı andaki bakiyeyle ölçülüyor; İlk/Son %50 ve yıllık tablolar ana eğriyle aynı yöntemle (`simulateEquityPath`) hesaplanıyor.

### PB6. "İleri Test (OOS)" adı yanıltıcı — ŞEFFAFLIK
- Son %50 yalnızca zaman bölmesi; hiçbir parametre ilk yarıda öğrenilmiyor. Kullanıcı filtreleri (kalite, hacim, rejim, VIX) tüm
  dönemin sonucuna bakarak seçtiği için ikinci yarı da "görülmüş" veri. "✅ İleri Test Onaylı" ifadesi gerçek dışı örneklem
  güvencesi gibi okunuyor; "Son yarı tutarlılığı" daha doğru olur.
- Açık (`OPEN`) işlemler havuza hiç girmiyor; son ~45 mumdaki kaybeden/kazanan açık pozisyonlar hem sonuçta hem kapasitede yok.
- ✅ **DÜZELTİLDİ:** portföy zaman bölmesi "İleri Test / OOS" yerine "Son %50 dilim / Son yarıda tutarlı" olarak sunuluyor ve arayüzde gerçek ileri test olmadığı yazıyor. (Sinyal geri testindeki 2023–2026 dönemi gerçek ayrık doğrulama olduğu için adı korundu.) Açık işlemlerin havuza girmemesi değişmedi (not).

### PB7. Not
- Al-Tut kıyası ilk girişten son çıkışa kadar, doğru. Yıllık ve 12 aylık kayan pencere giriş tarihine göre, tutarlı.
- `hybrid_c5` çıkışı "4H" adını taşıyor ama her zaman diliminde uygulanıyor (bilgi).

## C9. Bulut senkronizasyonu (`js/cloudSync.js`, `js/cloudSyncUtils.js`)

### S1. Bulutta 100'den fazla günlük kaydı birikince YENİ sinyaller görünmez oluyor — KESİN HATA (emülatörde doğrulandı)
- ✅ **DÜZELTİLDİ:** sorgulardan `limit(100)` kaldırıldı; açılışta 80 sınırını aşan eski bulut kayıtları siliniyor
  (`cloudOverflowToDelete`), yerel kırpmada düşen kayıtlar buluttan da siliniyor (`trimJournalToMax`). Test: `tests/cloudJournalOverflow.test.mjs`.
  `orderBy` kullanılmadı (bileşik indeks gerektirirdi).
- Günlük sorgusu `where('ownerId','==',uid), limit(100)` (`cloudSync.js:342-346`, `:1103-1107`) sıralama belirtmiyor; Firestore
  bu durumda **belge kimliğine göre artan** sıralar. Kimlikler `${Date.now()}_xxxx` (`journal.js:272`) → sorgu **en eski 100**
  kaydı döndürüyor.
- Bulut hiç budanmıyor: yerel liste 80'e kırpılırken (`journal.js:309`) 81. kayıt buluttan silinmiyor. Silinmeyen kayıt sayısı
  100'ü geçince (aktif kullanımda birkaç ay):
  - canlı dinleyici (`:519-538`) en eski 100'ü alıp yerel listeyi onunla **değiştiriyor** → yeni takip edilen sinyal, kendi
    yazımının anlık görüntüsü gelir gelmez listeden kayboluyor;
  - açılış birleştirmesinde bulutta "görünmeyen" yeni yerel kayıtlar, son eşitlemeden önce oluşturulduysa silinmiş sayılıp atılıyor;
  - "Buluta Zorla Yaz" yalnız dönen 100 kaydı görüyor.
- Emülatör denemesi: 120 kayıt yazıldı, sorgu n = 0..99'u döndürdü; en yeni 20 kayıt (100..119) hiç gelmedi.
- Öneri: `orderBy('createdAtMs','desc'), limit(100)` (bileşik indeks gerekebilir) ve yerel kırpmada buluttan da silme.

### S2. Buluta yazılamayan günlük kaydı sessizce kayboluyor — KESİN HATA
- ✅ **DÜZELTİLDİ:** yazılamayan kayıt kimlikleri `fta_cloud_pending_journal_v1` (uid bazlı) içinde tutuluyor; açılış birleştirmesi
  (`pendingUploadIds`) ve canlı dinleyici (`mergePendingLocalJournal`) bunları düşürmüyor, açılışta yeniden yükleniyor; bulutta görününce
  ya da kullanıcı silince listeden çıkıyor. Test: `tests/cloudJournalPending.test.mjs`.
- `syncJournalCreate` hata alırsa kayıt yalnız yerelde kalıyor (yeniden deneme kuyruğu yok). Sonra:
  - bir sonraki günlük anlık görüntüsü yerel listeyi bulut listesiyle **değiştiriyor** → kayıt o oturumda bile siliniyor;
  - `markDeviceSynced` her anlık görüntüde ve her başarılı yazımda `lastSyncedAt = şimdi` yapıyor; bir sonraki açılışta kaydın
    `createdAt < lastSyncedAt` olduğu için "başka cihazda silinmiş" sayılıp atılıyor (`mergeJournalLists`, `cloudSyncUtils.js:542-549`).
- Tetikleyen durumlar: kural reddi (ör. yeni alan için kural güncellenmemiş), kota dolması, geçici ağ hatası.
- Öneri: yazılamayan kimlikleri kalıcı bir "bekleyen yükleme" listesinde tut; birleştirme ve dinleyici bunları silmesin.

### S3. Öz-denetim defteri ve çizimler tüm-belge "son yazan kazanır" — ÖNEMLİ
- ✅ **DÜZELTİLDİ:** yazım artık `runTransaction` içinde güncel bulut belgesini okuyup **üç yönlü birleştirme** yapıyor
  (`threeWayMergeAudit`, `threeWayMergeDrawings`; taban = bu cihazın son eşitlediği bulut durumu). Eşzamanlı eklemeler korunuyor,
  yerelde ya da uzakta silinenler dirilmiyor; canlı dinleyici de yerel bekleyen değişiklikleri koruyarak uyguluyor.
  Testler: `tests/cloudAppdataThreeWay.test.mjs`, iki cihaz simülasyonu `tests/cloudSyncTwoDevices.test.mjs` (eski kodda başarısız).
  Not: işlem çevrimdışıyken başarısız olur; değişiklik yerelde kalır ve bir sonraki değişiklikte yeniden denenir.
- `appdata/self_audit` ve `appdata/drawings` her yazımda `setDoc` ile **tamamen** değiştiriliyor; dinleyici gelen belgeyi yerel
  duruma birleştirmeden **koyuyor** (`applyCloudAuditToApp`).
- İki cihaz aynı anda açıksa (ör. telefon + bilgisayarda radar), A'nın kayıtları yazılır, B'nin bekleyen (800 ms) yazımı A'nınkiler
  olmadan gönderilir ve A'nın kayıtlarını siler; A'nın dinleyicisi de B'nin listesini alır. Öz-denetim kayıtları radar taramasında
  **otomatik** oluştuğu için bu yarış sık yaşanabilir.
- Öneri: yazmadan önce bulutla `mergeAuditLists` / `mergeDrawingsMaps` ile birleştir (ya da işlem/transaction kullan).

### S4. Bağlı cihazda açılışta bulut her zaman kazanıyor → kapanış/çevrimdışı değişiklikleri kayboluyor — ORTA
- Firestore kalıcı önbellek olmadan başlatılıyor (`getFirestore`, `:607`); bekleyen yazımlar yalnız bellekte. Ayarlar 300 ms,
  öz-denetim 800 ms, çizimler 600 ms gecikmeli; `pagehide` üzerindeki temizleme asenkron ve sekme kapanınca tamamlanmayabilir.
- Bir sonraki açılışta öz-denetim ve çizimler için `authoritativeCloud` → yerel değişiklik hiç birleştirilmeden bulut sürümü
  yazılıyor (`:448-450`, `:478-480`). Günlükteki "son eşitlemeden sonra oluşturulan" istisnası burada yok.
- Ayarlar: `mergeSettingsWithCloud` bulut belgesi varsa **her alanda** bulutu seçiyor; çevrimdışı ya da oturum açmadan önce
  eklenen favoriler, risk ayarları vb. girişte siliniyor.
- ✅ **DÜZELTİLDİ:** her cihaz son eşitlendiği bulut durumunu (taban) `fta_cloud_sync_bases_v1` içinde uid bazlı saklıyor
  (öz-denetim için yalnız kimlikler, çizimler ve ayarların kanonik biçimi). Açılışta taban varsa öz-denetim, çizimler ve
  ayarlar **üç yönlü** birleştiriliyor (ayarlarda alan/favori/`opts` anahtarı bazında); yalnız bu cihazda tabana göre değişen
  kısım korunup buluta yazılıyor, öteki cihazın değişiklikleri de kaybolmuyor. Ayar dinleyicisi de bekleyen yerel değişikliği
  ezmiyor. Taban yoksa (ilk giriş) eski davranış sürüyor. Testler: `tests/cloudSettingsThreeWay.test.mjs`,
  `tests/cloudSyncRestart.test.mjs` (gerçek `cloudSync.js` ile kapan-aç senaryosu).

### S5. Durum birleştirmesi ve kilit tutarsızlığı — KÜÇÜK
- Yerel durum buluttan "ileri" olsa da bulut terminal (`TP2/SL/CLOSED`) ise `buildJournalUpdatePatch` yama üretmiyor ve kural da
  reddediyor; ama birleştirilmiş yerel liste yerel durumu gösteriyor → cihazlar arası kalıcı farklılık (ör. biri CLOSED, öteki SL).
  G1 hatası (canlı mumun yeniden değerlendirilmesi) bu farkı tetikleyebiliyor.
- Öz-denetim parmak izi (`auditFingerprint`) `committee` ve `lastVerifiedAt` alanlarını içermiyor; yalnız bunlar değişirse
  bulut yazımı tetiklenmiyor.
- Çizimler kimliksizse JSON imzasıyla anahtarlanıyor; taşınan bir çizim yeni anahtar alıp birleştirmede eskisiyle birlikte
  (çift) kalıyor.

## C10. Opsiyon planlayıcı, bilanço gün hesabı, sektör rotasyonu, etki motoru

### O1. 45–90 günlük opsiyon vadelerinde bilanço uyarısı hiç çıkmıyor — KESİN HATA (doğrulandı)
- `fetchNewsData` (`dataService.js:1054-1057`) `earningsDaysAway`'i yalnız **0–30 gün** aralığında dolduruyor, dışında `null`.
- Opsiyon planlayıcı ise `dteMax` 45 (1D), 60 (ETA > 11 mum), 90 (1W) ile `earningsDaysAway <= dteMax` kontrolü yapıyor
  (`optionsPlanner.js:160`). Bilanço 31–90 gün sonraysa değer `null` → "Bilanço vade içinde" uyarısı ve "bilanço öncesi zorunlu
  çıkış" notu hiç gösterilmiyor; önerilen kontrat bilançoyu (IV crush) içinden geçiriyor.
- Örnek: 1D kurulum, bilanço 37 gün sonra, öneri "30–45 DTE" → uyarı yok.
- Öneri: ham gün farkını (ör. 0–120) sakla; skor tavanı ve etki faktörleri kendi eşiklerini zaten uyguluyor.
- ✅ **DÜZELTİLDİ (O2 ile birlikte):** `calcEarningsDaysAway` (`js/dataService.js`) 0–120 gün döndürüyor. Test: `tests/earningsDays.test.mjs`.

### O2. Bilanço açıklandıktan sonra da aynı gün "BUGÜN" sayılıyor — ORTA (aritmetik doğrulandı)
- `Math.ceil((ts - now) / gün)`: açıklama birkaç saat önce olduysa sonuç `-0` → `-0 >= 0` ve `-0 === 0` doğru.
  Sabah açıklanan bilançodan sonra gün boyunca: 65 skor tavanı, −3 etki puanı ve opsiyonda "🚫 IV Crush (BUGÜN)" engeli sürüyor;
  oysa IV çöküşü gerçekleşmiş, bilanço sonrası kurulum tam da o an aranıyor.
- Yahoo'nun `calendarEvents.earningsDate` damgası saat yerine yalnız tarih (00:00 UTC) taşıyorsa, ABD akşamı yarınki bilanço da
  negatif fark → "BUGÜN" çıkabilir (damga biçimi bu ortamdan doğrulanamadı).
- ✅ **DÜZELTİLDİ:** gün farkı ABD Doğu saatine göre takvim günüyle hesaplanıyor; saati bilinen ve geçmişte kalan bilanço `null`
  (bugün sabah açıklandıysa "BUGÜN" değil), bugün kapanış sonrası olan 0. Yalnız tarih taşıyan (00:00 UTC) damga o takvim
  gününün bilançosu sayılıyor; ABD akşamı yarınki bilanço artık 1 gün.

### O3. Bilanço eşikleri modüller arasında farklı — TUTARSIZLIK
- Skor tavanı 0–4 gün (65), etki motoru 0–5 gün (−3) ve 6–14 gün (−1), opsiyon engeli 0–7 gün, opsiyon uyarısı 8+ gün.
  Hepsi takvim günü; hafta sonları işlem günü sayısını değiştiriyor (Cuma'dan bakınca 4 takvim günü = 2 işlem günü).
- ✅ **DÜZELTİLDİ:** eşikler tek kaynakta (`js/earningsPolicy.js`). Gap riski **işlem günüyle**: ≤4 işlem günü → skor tavanı 65,
  etki −3, radarda kırmızı etiket; 5–10 işlem günü → etki −1. Opsiyon IV kilidi vade (DTE) takvim günüyle sayıldığından
  takvim günüyle kaldı (≤7 gün). Resmî tatiller bilinmiyor (hafta içi sayılıyor).

### O4. Opsiyon vadesi (DTE) tahmini süreye sansürlü veriyle bağlı — KÜÇÜK
- `etaBars` = `bestHorizon` vadesinde TP1'e değen senaryoların medyanı (`medianBarsToTp1`). `bestHorizon` 5 seçildiyse ETA en fazla
  5 olur → "45–60 DTE" hiçbir zaman seçilmez; 10'da da 10'u aşamaz (eşik 11). Ayrıca yalnız vade içinde değenler sayıldığından
  medyan aşağı yanlı. F1/F2 (bekleyen tetik ve vade seçimi) da bu değeri etkiliyor.
- ✅ **DÜZELTİLDİ:** DTE süresi 20 mum vadesinde TÜM senaryoların medyanından (`etaBarsAll`); senaryoların yarısı 20 mumda TP1 görmüyorsa (`etaBeyondHorizon`) uzun vade seçiliyor. Test: `optionsEtaO4`.

### O5. Sektör rotasyonu ve breadth — KÜÇÜK
- `rankUsSectors` getirileri tarih hizalamadan "son mumdan N mum geri" ile ölçüyor; bir ETF'nin son mumu (canlı / eksik gün) SPY'den
  farklıysa farklı pencereler kıyaslanıyor. ETF 60 mumdan kısaysa `ret60` daha kısa pencereyle, SPY ise 60 ile ölçülüyor.
- `isSectorBreadthBullish`: yalnız **2 hisse** ölçülmüşse karar veriyor ve eşik katı `> %50` → 2'de 1 (%50) kalkanı kapatıyor.
- Yarı iletkenler `SMH`, yazılım/donanım `XLK` ayrı sektör sayılıyor; portföy geri testindeki "sektör başına en fazla N" sınırı
  NVDA + MSFT + AAPL'ı farklı sektör kabul ediyor (tasarım notu).
- ✅ **DÜZELTİLDİ:** RS ETF ile SPY'nin ortak son tarihine kadar ve aynı mum sayısıyla ölçülüyor; breadth en az 3 hisse ya da oybirlikli 2 hisseyle karar veriyor (1/1 bölünmede ETF EMA50). Sektör eşlemesi (SMH/XLK) tasarım notu olarak kaldı. Test: `sectorAlignO5`.

### O6. Portföy yoğunlaşması faktörü eski/tetiklenmemiş kayıtları açık sayıyor — KÜÇÜK
- `analyzePortfolioConcentration` günlükte `OPEN`/`TP1` olan her kaydı açık pozisyon sayıyor. G2 (tetiklenmemiş "Beklenen Tetik")
  ve G4 (zaman aşımı yok) nedeniyle aylarca kapanmayan kayıtlar yeni sinyallere kalıcı −1/−2 etki puanı yazdırıyor.
- ✅ **ÇÖZÜLDÜ (G2/G4 ile):** tetiklenmemiş kayıt `PENDING` (açık sayılmıyor), süre aşımı 45 mumda kapanıyor;
  `tests/portfolioConcentration.test.mjs` doğruluyor.

### O7. Not
- Haber puanlamasında olumsuzlama istisnaları önce, sonra olumlu/olumsuz kurallar; tazelik ağırlığı saniye cinsinden tutarlı
  (RSS ve Yahoo yolu ikisi de saniyeye çeviriyor). Spekülatif başlık (?, may, could…) yarı ağırlık. Mantık hatası görülmedi.
- HV yıllıklandırma katsayıları ABD seansına göre (4H = günde 2 blok, 1H = 6,5) tutarlı.

## D. İncelendi, sorun bulunmadı

İndikatörler (EMA, ATR, Wilder RSI, ADX/DI, SMA, korelasyon/beta, RS), geri test sıfır-lookahead yapısı ve çıkış kuralları,
güvenlik tavanları, RSI puanlaması, trend bütçesi / POC-VWAP ayrıştırması, kanal/üçgen/takoz/bayrak sınıflandırması,
kırılım + sahte kırılım + retest, Fincan & Kulp, İkili Tepe/Dip, Fakey / Kicker / Üç İçten / Harami / Üç Beyaz Asker.
İşlem planı: hedef hesabı (log/lineer, boğa/ayı), kırılım sonrası yapısal stop (çizgi, kırılım mumu, salınım, kulp/omuz/bayrak/üçgen
omurgası, 1,2–3,0×ATR sınırları), yuvarlak sayı kaydırması, kronolojik TP/SL durum sırası (çıkış simülasyonuyla tutarlı),
mini geri testte sıfır-lookahead pivot filtresi, erken koruma ve 4H hibrit çıkış simülasyonları, karne özeti, uyarlanabilir risk önerisi.
Veri katmanı: ABD hisseleri için seans hizalı 4H birleştirme (yaz saati dahil), Yahoo düzeltilmiş kapanış oranı (yalnız günlük/haftalık),
yinelenen zaman damgası temizliği, Binance mum dönüşümü ve Worker yedeği, MTF/endeks önbelleği.
Tahmin motoru: analog tarayıcı ve ileri-yürüme kalibrasyonunda sıfır lookahead, tohumlu (tekrarlanabilir) rastgele sayı,
kalın kuyruklu artık örnekleme, oynaklık kümelenmesi, üst zaman dilimi yön puanı, iş günü bazlı projeksiyon zamanları.

## E. Sıradaki denetim alanları (öncelik sırasıyla)

1. ~~İşlem planı~~ — tarandı (bkz. C2).
2. ~~Veri katmanı~~ — tarandı (bkz. C3).
3. ~~Günlük takibi~~ — tarandı (bkz. C4).
4. ~~Canlı radar döngüsü~~ — tarandı (bkz. C5).
5. ~~RSI motoru ve piyasa yapısı~~ — tarandı (bkz. C6).
6. ~~Tahmin motoru~~ — tarandı (bkz. C7).
7. ~~Portföy geri testi ve rejim zaman çizelgeleri~~ — tarandı (bkz. C8).
8. ~~Bulut senkronizasyonu birleştirme mantığı~~ — tarandı (bkz. C9).
9. ~~Opsiyon planlayıcı, sektör rotasyonu, etki motoru~~ — tarandı (bkz. C10).

## F. Toplu düzeltme planı (denetim tamamlandı)

Her grup ayrı commit; her hata için önce onu yakalayan test, sonra düzeltme.

**1. tur — veri kaybı ve kesin hatalar (geri testi etkilemez)**
- Bulut: ~~S1 (günlük sorgusu en eski 100)~~ ✅, ~~S2 (yazılamayan kayıt kayboluyor)~~ ✅, ~~S3 (öz-denetim/çizim yarışı)~~ ✅, ~~S4 (açılışta bulut kazanır)~~ ✅.
- Günlük: ~~G1 (canlı mum yeniden değerlendirme)~~ ✅, ~~G2 (tetiklenmemiş plan)~~ ✅, ~~G3 (başlangıç mumu)~~ ✅, ~~G4 (zaman aşımı)~~ ✅.
- Veri: ~~V1 (Türkçe CSV)~~ ✅.
- Bilanço/opsiyon: ~~O1 (31–90 gün bilanço görünmüyor)~~ ✅, ~~O2 (açıklama sonrası "BUGÜN")~~ ✅.
- Risk: ~~A1 (kasa modu pozisyon boyutu)~~ ✅.
- Tahmin: ~~F1 (bekleyen tetikte simülasyon girişten başlamalı)~~ ✅.

**2. tur — canlı davranış (geri testi etkilemez, canlı skoru değiştirir)**
- ~~A2/A3 (kapanmış/kapanmamış mum ayrımı)~~ ✅ (Yahoo damga varsayımı canlı veriyle doğrulanmalı), ~~Rd1–Rd4 (radar doğrulama ve alarm)~~ ✅, ~~P1 (R:R güncel fiyattan)~~ ✅,
  ~~O3 (bilanço eşiklerini tek yerde topla)~~ ✅, ~~O6~~ ✅.

**3. tur — skor hattı / sinyal geri testini değiştirenler (öncesi-sonrası arşiv kıyası gerekir)**
- ~~B1 (dönüş formasyonu geçersizleşme)~~ ✅, ~~B2 (Marubozu/yutan sırası)~~ ✅, ~~F2 (MC tavanı için sabit vade)~~ ✅, ~~Y1 (OBV eşiği)~~ ✅
  (öncesi/sonrası arşiv kıyası kullanıcıda bekliyor), ~~C notları~~ ✅.
- Arşiv verisi bu ortamda yok: `node scripts/archiveBenchmark.mjs --dir <arşiv> --tf 1d --ablation` her alt grup için
  öncesi/sonrası çalıştırılmalı. `tests/fixtures/evaluateRadarBars.legacy.js.txt` gerekiyorsa aynı değişiklikle güncellenmeli.

**4. tur — portföy geri testi ve şeffaflık**
- ~~PB2, PB4–PB6, F4, F5, O4, O5, P2, P4, V5, Y2~~ ✅; ~~F3~~ ✅ ve ~~P3~~ ✅ ayrı PR'larda.

**Ölü kod temizliği (ayrı PR)** ✅
- ~~`dataService.js`: Binance uçları / `resolveSource`'un `binance` dalı~~ ✅ `fetchBinanceBars`, `fetchBinanceFundingCached`,
  `REFRESH_MS_CRYPTO` ve `getBenchmarkSpec` kripto dalı kaldırıldı; `resolveSource` her zaman `yahoo` (arayüzde tek kaynak zaten buydu).
- ~~`radarUniverses.js` `getRadarScanThrottle` Binance dalı; `getUniverseRegimeBenchmark` BIST/kripto/Avrupa dalları~~ ✅ (bu evrenler yok).
- ~~`optionsPlanner.js` 1H/15m yıllıklandırma ve DTE dalı~~ ✅.
- **Bilerek bırakıldı:** elle yazılan ABD dışı semboller Yahoo'dan hâlâ yüklenebildiği için `isUsEquityYahooSymbol` dışı 4H
  birleştirme yolu, `getBenchmarkSpec` BIST/Avrupa dalları ve `classifyAsset` BIST/kripto sınıfları (saf etki motoru ve testleri)
  korunuyor; otomatik tamamlamadaki boş `binanceCatalog` parametresi de zararsız olduğu için kaldı.
- Dikkat: `cloudSyncUtils.js` `VALID_TFS` ve `firestore.rules` içindeki `15m`/`1h` değerleri **kaldırılmamalı** (ya da göç planıyla
  kaldırılmalı); buluttaki eski 1H günlük kayıtları aksi hâlde doğrulamadan geçemez ve güncellenemez.
