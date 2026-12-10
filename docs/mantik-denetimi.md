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

## C2. İşlem planı modülü (`js/tradePlanAndBacktest.js`) bulguları

### P1. R:R ve "Giriş / Retest Bölgesinde" durumu eski giriş fiyatına göre — ORTA
- Yer: `buildTradePlan` (`entry = bars[breakoutIdx].close`, `lowRR`, `priceStatus`).
- Sorun: R:R ve `lowRR` kırılım kapanışına göre hesaplanıyor; fiyat ilerledikçe güncellenmiyor. `late_entry` ancak
  TP1 yolunun %40'ı aşılınca devreye giriyor. Örnek: plan rr1 = 1,2 iken fiyat TP1 yolunun %40'ında → kalan ödül 0,72R,
  gerçek risk 1,48R → gerçek rr1 ≈ 0,49. Ekran hâlâ "Giriş / Retest Bölgesinde" ve rr1 1,2 gösterir; düşük R:R tavanı çalışmaz.
- Not: Sinyal geri testi R'yi gerçek dolum fiyatına göre ölçtüğü için test sonuçları gerçekçi; sorun canlı filtre/gösterimde.
- Düzeltme önerisi: Canlı durum için son fiyattan "kalan R:R" hesapla; `late_entry` eşiğini ve/veya lowRR'yi buna bağla.
  (Geri testte de aynı filtre uygulanırsa sonuçlar değişir → B grubu gibi önce/sonra karşılaştırma gerekir.)

### P2. Kırılım öncesi planlarda 3,5×ATR risk tavanı uygulanmıyor — KÜÇÜK
- Yer: `calcStructuralStopLoss`, kırılım yok dalı: `maxAtrCap = 3.5` atanıyor ama yalnızca geniş kanallarda (3,2) uygulanıyor;
  üçgen, takoz, dönüş formasyonlarında stop sınırsız uzaklaşabiliyor (ör. TOBO'da sağ omuz altı). Yorum "en fazla 3.0×ATR" diyor.
- Etki: Yalnızca "Beklenen Tetik" planı (skor ≤68, geri testte işlem yok); kırılım gelince plan 3,0 tavanıyla yeniden hesaplanıyor.

### P3. Üç farklı giriş/plan kuralı — TUTARSIZLIK
- Canlı plan: giriş = kırılım kapanışı, SL/TP oradan, MTF duvarı TP'yi kırpıyor.
- Sinyal geri testi: SL/TP canlı plandan, dolum t+1 açılışı.
- Mini geri test (`runMiniBacktest`, arayüzdeki karne): SL/TP t+1 açılışından yeniden hesaplanıyor, MTF duvarı yok,
  aday seçimi `quality` ile (canlı: `patternSelectionRank`), işlemler üst üste binebiliyor (8 bar aralık, 45 bar tutma).
- Etki: Arayüzdeki mini karne ile ablasyon sonuçları birebir kıyaslanamaz.

### P4. Küçük
- `trailingRunner` açıklaması "Kalan %50" diyor; gerçek bölüşüm %20 / %80.
- `calcTargets` ölçülen hareketi kırılan çizgiden değil giriş (kırılım kapanışı) fiyatından yansıtıyor (tasarım tercihi; değişirse sonuçlar değişir).

## C3. Veri katmanı (`js/dataService.js`) bulguları

### V1. Türkçe CSV (ondalık virgül) sessizce bozuk mumlara dönüşüyor — KESİN HATA (doğrulandı)
- Yer: `parseCsvText` — sütunlar `/[;,]/` ile bölünüyor; `123,45` iki sütuna ayrılıyor.
- Tekrar üretim: `2026-01-02;123,45;124,10;122,50;123,90;1000` →
  `{open:123, high:45, low:124, close:10, volume:122}` — hata vermeden kabul ediliyor.
- Ek: OHLC tutarlılık denetimi yok (high ≥ max(open, close), low ≤ min(open, close)); `GG.AA.YYYY` tarihleri tanınmıyor
  (bu durumda en azından "en az 25 geçerli satır" hatası veriyor).
- Düzeltme: Ayırıcıyı satırdan tespit et (`;` varsa yalnız `;` ile böl ve sayılarda `,` → `.`), OHLC tutarlılığı denetle,
  `GG.AA.YYYY` / `GG/AA/YYYY` biçimlerini destekle.

### V2. 4H birleştirme ABD dışı Yahoo sembollerini ABD seansına göre grupluyor — KESİN HATA (doğrulandı)
- Yer: `isUsEquityYahooSymbol` yalnızca `.IS`, `USDT`, `=F`, `=X` dışlıyor; Avrupa (`.DE`, `.L`, `.PA`…), endeksler
  (`^GDAXI`…) ve Yahoo kripto (`BTC-USD`, Binance yedeği) "ABD hissesi" sayılıyor.
- Tekrar üretim: `SAP.DE` 9 saatlik mum → tek "4H" mum (aslında günlük); `BTC-USD` 24 saatlik mum → 3 mum [5, 14, 5] saat.
  ABD (`AAPL`) doğru: [4, 3].
- Düzeltme: ABD dışı sonekleri, `^` ile başlayan ABD dışı endeksleri ve `-USD` kripto çiftlerini dışla; tercihen
  Yahoo `meta.exchangeTimezoneName` / `currentTradingPeriod` ile seans tespiti yap.

### V3. 1H grafikte MTF (4H) farklı kovalarla üretiliyor — KÜÇÜK
- `resampleToUpperTf` 1h→4h UTC 4 saatlik kovalar kullanıyor; ABD seansında yazın [3, 4], kışın [2, 4, 1] saatlik
  düzensiz mumlar çıkıyor. 4H grafiğin kendisi ve radar 2. adım doğrulaması ise seans hizalı (4 + 3) kullanıyor.

### V4. Doğrulanamadı: Yahoo günlük mum zaman damgası (A2'nin dayanağı)
- Bu ortamdan Yahoo'ya erişim kapalı. A2 düzeltmesinden önce Worker üzerinden gerçek yanıtta günlük/haftalık mumların
  `timestamp` değeri (seans açılışı mı, son işlem saati mi) kontrol edilmeli; düzeltme iki durumu da doğru ele almalı.

### V5. Küçük
- Endeks (benchmark) verisi 15 dk önbellekleniyor; 15m grafikte endeksin son mumu sembolden geride kalabilir (RS/korelasyon hizalaması etkilenir).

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

### G2. Tetiklenmemiş "Beklenen Tetik" planları dolmuş pozisyon gibi izleniyor — KESİN HATA (doğrulandı)
- Yer: `trackActiveSignal` (`js/features/journal.js:236`); takip butonu yalnız `!a.plan` ise kapalı (`js/app.js:1674`).
- Sorun: Kırılım olmayan planda giriş = beklenen tetik seviyesi; fiyat tetiğe hiç ulaşmasa da SL/TP değerlendiriliyor.
- Tekrar üretim: tetik 105, SL 96; fiyat 105'i hiç görmeden 95,8'e iniyor → `SL`, realizedR −1,02 (gerçekte emir hiç dolmazdı).
- Düzeltme: Kırılımsız planlarda kayda `PENDING` durumu ver; tetik görülünce `OPEN`'a geç (giriş mumu dahil), görülmeden
  SL bölgesine inerse "iptal" say. Alternatif: kırılımsız planlarda takip butonunu kapat.

### G3. Takibin başladığı mum yanlış ele alınıyor — ORTA
- Takip anında içinde bulunulan mum (`b.time < createdAt`) yeni mum filtresine hiç girmiyor; yeni mum yoksa yedek olarak
  `bars[bars.length - 1]` tam yüksek/düşük değeriyle değerlendiriliyor. Sonuç: (a) takipten ÖNCEKİ gün içi dip/tepe anında SL/TP
  sayılabiliyor; (b) uygulama o gün yeniden açılmazsa takipten SONRA o mumda olan SL/TP hiç görülmüyor.
- Düzeltme: Başlangıç mumunu takip anındaki fiyattan itibaren değerlendir (en azından sonraki senkronlarda yalnız kapanışı veya
  kayıt anındaki yüksek/düşükten sonraki genişlemeyi kullan).

### G4. Küçük
- Takip, durumu bayat (`sl_zone`, `tp1_hit`, `late_entry`) planlara da izin veriyor; giriş geçmişteki kırılım kapanışı olarak kaydediliyor.
- Geri testteki 45 mumluk zaman aşımı günlükte yok; TP1 sonrası kayıtlar süresiz açık kalabiliyor (geri testle kıyas bozulur).
- Günlük 80 kayıtla sınırlı; en eski kayıtlar (kapanmış geçmiş dahil) silinip özet istatistikten düşüyor.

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

### Rd2. Sesli alarm aynı kırılım için tekrar tekrar çalıyor — ORTA
- Yer: `checkRadarAudioAlerts` anahtarı `pat.breakoutIdx` (dizi indeksi) içeriyor.
- Sorun: Veri penceresi 1000 mumla sınırlı (`slice(-MAX_HISTORY_BARS)`, Binance `limit=1000`). Yeni mum gelince aynı kırılımın
  indeksi bir kayıyor → yeni anahtar → aynı sinyal için yeniden alarm. Kripto ve 15m'de her yeni mumda, 1d'de her gün.
- Düzeltme: Anahtarda indeks yerine kırılım mumunun zaman damgasını (`bars[breakoutIdx].time`) kullan.

### Rd3. Doğrulama aşamasında kaynak uyuşmazlığı → doğrulama sessizce atlanıyor — KÜÇÜK
- İlk tarama kaynağı `u.sourceHint` ile, doğrulama `resolveSource(sym, state.sourceMode)` ile seçiliyor. Kaynak modu "binance"
  seçili iken Yahoo evrenlerinde önbellek anahtarı eşleşmiyor, mum bulunamıyor ve aday doğrulanmadan geçiyor.

### Rd4. Öz-denetim kaydı doğrulama öncesi sonuçtan alınıyor — KÜÇÜK
- `autoRecordRadarSignalToAudit` ilk tarama sonucunu kaydediyor; 2. aşamada bilanço/MTF ile düşen skor denetim kaydına yansımıyor.

## C6. RSI motoru ve piyasa yapısı bulguları (kesin hata yok)

### Y1. OBV uyumsuzluk eşiği çok düşük — KALİBRASYON
- Yer: `analyzeOBV` (`js/indicators.js`), `minObvDelta = ortalama mum hacmi × 0,5`.
- OBV iki dip arasında (en az 5 mum) genelde birkaç mum hacmi kadar oynadığı için yarım mumluk fark neredeyse her eşit/alçak dipte
  "anlamlı birikim" üretir; skora ±5 puan ekliyor. Ortalama da tüm geçmişten (≈1000 mum) hesaplanıyor, güncel hacim rejimini yansıtmıyor.
- Öneri: Eşiği dipler arası mum sayısına ve son 50–100 mumluk ortalamaya bağla; değişiklik skoru etkiler → ablasyonla ölç.

### Y2. "En yakın FVG" aslında en son FVG — KÜÇÜK
- `analyzeMarketStructure` son 25 mumda ileri tararken her bulunan boşlukla üzerine yazıyor; fiyata en yakın değil en son boşluk
  dönüyor. Tahmin motoru bunu Monte Carlo'da mıknatıs seviye olarak kullanıyor (`forecastEngine.js:584`).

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

### F2. Stop-risk tavanının ölçüldüğü vade plana göre değil, yön netliğine göre seçiliyor — ORTA (doğrulandı)
- Tavan `forecast.horizons[forecast.bestHorizon]` kullanıyor. `bestHorizon` (`:950-956`) yön olasılığı + asimetri puanı en yüksek
  vade (5/10/20); planla ilgisi yok. Uzun vadede senaryoların çoğu bir seviyeye değdiği için SL−TP1 farkı vadeyle büyüyor.
- Aynı örnekte 5 mum seçildiğinde fark 13 (tavan yok), 10 mum seçilseydi 30 (tavan var). Yani tavanın takılıp takılmaması,
  yön tahmininin hangi vadede daha "net" göründüğüne bağlı.
- Öneri: plan için sabit bir vade (ör. 20 mum ya da planın beklenen süresi) kullanılmalı. **Geri testi etkiler**
  (MC tavanı skor hattında, `signalPipeline.js:381`).

### F3. Aynı mumda TP1 ve SL'ye değme hep SL sayılıyor + fitiller rastgele — KALİBRASYON
- `:631-634` muhafazakâr seçim; fitil payı (`wickPad`) yola bağlı değil, her iki yönde bağımsız rastgele. Geniş oynaklıkta
  "ikisine birden değdi → SL" oranı yükselip slPct'yi şişiriyor. Çıkış simülasyonu da aynı kuralı kullandığı için tutarlı, ama
  15 puanlık eşiğin bu yanlılıkla birlikte kalibre edildiği unutulmamalı.

### F4. Mevsimsellik pratikte hiç çalışmıyor — KÜÇÜK (aritmetik)
- `calcCalendarSeasonality` en az **8 önceki yıl** istiyor. Veri `MAX_HISTORY_BARS = 1000` ile kesildiği için günlükte
  yaklaşık 4 yıl var → hiçbir zaman aktif olmuyor.
- Haftalıkta ~19 yıl var ama her yıl o ayda **en az 5 haftalık mum** şartı (`rec.count >= 5`) aranıyor; ayda çoğunlukla 4 mum
  olduğundan yalnız 31 günlük aylarda sınırda 8 yıla ulaşabiliyor, şubatta asla.
- Ayrıca aylık getiri ayın ilk kapanışından son kapanışına ölçülüyor (ilk günün getirisi kayıp; önceki ayın son kapanışı alınmalı).

### F5. Doğruluk karnesi gerçek modeli ölçmüyor — KÜÇÜK / ŞEFFAFLIK
- `runWalkForwardCalibration` "yön isabeti"ni yalnız 3 hızlı alt model + **sabit varsayılan ağırlıklarla** ölçüyor. Asıl tahminde
  bulunan analog modeli, ADX/MTF/RS zenginleştirmesi, mum/mevsim eğimi ve öğrenilmiş ağırlıklar ölçülmüyor. Karttaki
  "%X yön isabeti" ve A/B güven derecesi bu farklı modelden geliyor.
- Analog ağırlığı (0,30) hiç doğrulanmadığı hâlde ölçeklenmiyor; diğer üç model %50 isabette 0,55 ile çarpıldığından analogun
  payı ~%44'e çıkıyor.

### F6. Küçük
- İptal eşiği: boğada `lastClose * 0.5` tabanı var, ayıda tavan yok (asimetri).
- `memoryRegime` kalibrasyona geçiriliyor ama kullanılmıyor (yorumla uyumlu, ölü parametre).
- `dailyDrift` adı yanıltıcı; her zaman diliminde mum başına uygulanıyor (ATR/fiyat ölçeğiyle tutarlı, hata değil).

## C8. Portföy geri testi ve rejim zaman çizelgeleri (`js/portfolioBacktest.js`)

Giriş anındaki rejim/VIX araması ana durumda doğru: işlem `bars[entryIdx].time` (t+1 açılışı) ile kaydediliyor, endeks mumu
`closeTime = time + 0,95 × mum süresi` ile "kapandı" sayılıyor ve yalnız `closeTime <= giriş` olan mum kullanılıyor. ABD/BIST
günlük, haftalık ve günlük endeksle 1H/4H hisse işlemlerinde bu sinyal gününün kapanışını ya da daha öncesini veriyor (lookahead yok).

### PB1. Kripto 1H işlemlerinde günlük BTC rejiminde ~1 saatlik lookahead — KÜÇÜK (aritmetik doğrulandı)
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

### PB3. Esnek kalkan / VIX filtresi ABD dışı evrenlere de ABD VIX'i uyguluyor — TASARIM
- `regimeGate: 'flexible'` ve `vixMax`, evren BIST, kripto ya da Avrupa olsa da `^VIX`'e bakıyor; esnek kalkandaki "SPY" aslında
  evrenin endeksi (XU100, BTC, STOXX50). Etiket ve mantık ABD'ye göre; diğer evrenlerde VIX ya muaf tutulmalı ya da raporda açıkça
  belirtilmeli.

### PB4. Çıkış ve giriş aynı mumdaysa kapasite/aynı sembol kalkanı iyimser — KÜÇÜK
- `exitTime` çıkışın gerçekleştiği mumun **açılış** damgası. `settleClosedUpTo(tr.entryTime)` `exitTime <= entryTime` ile o mumun
  açılışında giren yeni işlem için yer açıyor; oysa yeni işlem açılışta giriyor, eski pozisyon mum içinde çıkıyor (kısa süre üst üste).
  Aynı sembolde de "çıkış mumunda yeniden giriş" kabul ediliyor. Etkisi küçük ama sistematik olarak iyimser.

### PB5. Bileşik getiri, pozisyonun açılışındaki değil kapanışındaki bakiyeyle ölçekleniyor — KÜÇÜK
- `equity *= 1 + risk × R` kapanış anında uygulanıyor. Eşzamanlı 5 pozisyonda risk, girişteki bakiyenin %1'i olmalı; arada kapanan
  kazançlı işlemler sonraki kapanışların etkisini büyütüyor (kayıpta tersi). Sıralama etkisi küçük; toplam R değişmiyor.
- `computeSegmentStats` ise eşzamanlılığı yok sayıp giriş sırasına göre ardışık bileşikliyor; İlk/Son %50 ve yıllık tablolardaki
  `returnPct`/`maxDrawdownPct`, ana portföy eğrisiyle aynı yöntemle hesaplanmıyor (ana eğri çıkış sırası, segmentler giriş sırası).

### PB6. "İleri Test (OOS)" adı yanıltıcı — ŞEFFAFLIK
- Son %50 yalnızca zaman bölmesi; hiçbir parametre ilk yarıda öğrenilmiyor. Kullanıcı filtreleri (kalite, hacim, rejim, VIX) tüm
  dönemin sonucuna bakarak seçtiği için ikinci yarı da "görülmüş" veri. "✅ İleri Test Onaylı" ifadesi gerçek dışı örneklem
  güvencesi gibi okunuyor; "Son yarı tutarlılığı" daha doğru olur.
- Açık (`OPEN`) işlemler havuza hiç girmiyor; son ~45 mumdaki kaybeden/kazanan açık pozisyonlar hem sonuçta hem kapasitede yok.

### PB7. Not
- Al-Tut kıyası ilk girişten son çıkışa kadar, doğru. Yıllık ve 12 aylık kayan pencere giriş tarihine göre, tutarlı.
- `hybrid_c5` çıkışı "4H" adını taşıyor ama her zaman diliminde uygulanıyor (bilgi).

## C9. Bulut senkronizasyonu (`js/cloudSync.js`, `js/cloudSyncUtils.js`)

### S1. Bulutta 100'den fazla günlük kaydı birikince YENİ sinyaller görünmez oluyor — KESİN HATA (emülatörde doğrulandı)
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
- `syncJournalCreate` hata alırsa kayıt yalnız yerelde kalıyor (yeniden deneme kuyruğu yok). Sonra:
  - bir sonraki günlük anlık görüntüsü yerel listeyi bulut listesiyle **değiştiriyor** → kayıt o oturumda bile siliniyor;
  - `markDeviceSynced` her anlık görüntüde ve her başarılı yazımda `lastSyncedAt = şimdi` yapıyor; bir sonraki açılışta kaydın
    `createdAt < lastSyncedAt` olduğu için "başka cihazda silinmiş" sayılıp atılıyor (`mergeJournalLists`, `cloudSyncUtils.js:542-549`).
- Tetikleyen durumlar: kural reddi (ör. yeni alan için kural güncellenmemiş), kota dolması, geçici ağ hatası.
- Öneri: yazılamayan kimlikleri kalıcı bir "bekleyen yükleme" listesinde tut; birleştirme ve dinleyici bunları silmesin.

### S3. Öz-denetim defteri ve çizimler tüm-belge "son yazan kazanır" — ÖNEMLİ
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

### S5. Durum birleştirmesi ve kilit tutarsızlığı — KÜÇÜK
- Yerel durum buluttan "ileri" olsa da bulut terminal (`TP2/SL/CLOSED`) ise `buildJournalUpdatePatch` yama üretmiyor ve kural da
  reddediyor; ama birleştirilmiş yerel liste yerel durumu gösteriyor → cihazlar arası kalıcı farklılık (ör. biri CLOSED, öteki SL).
  G1 hatası (canlı mumun yeniden değerlendirilmesi) bu farkı tetikleyebiliyor.
- Öz-denetim parmak izi (`auditFingerprint`) `committee` ve `lastVerifiedAt` alanlarını içermiyor; yalnız bunlar değişirse
  bulut yazımı tetiklenmiyor.
- Çizimler kimliksizse JSON imzasıyla anahtarlanıyor; taşınan bir çizim yeni anahtar alıp birleştirmede eskisiyle birlikte
  (çift) kalıyor.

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
9. Opsiyon planlayıcı, sektör rotasyonu, etki motoru (bilanço gün hesabı).
