# Çekirdek Mod Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uygulamayı korunan temel işlevlere indirmek; kaldırılan özelliklerin kodu, arayüzü ve testleri silinir, korunanların davranışı değişmez.

**Architecture:** Yerinde budama (tasarımdaki yaklaşım A). Üç PR: (1) araçlar + bulut daraltma, (2) analiz panelleri, (3) temizlik.
Her PR sonunda uygulama açılır, lint/birim/e2e testleri yeşildir. Saf JS ES modülleri, derleme yok.

**Tech Stack:** Saf JS (ES modülleri), lightweight-charts, Firebase Auth + Firestore, Tailwind (derlenmiş CSS), node:test, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-10-cekirdek-mod-design.md`

## Global Constraints

- Tüm göreli importlarda ve `index.html` bağlantılarında mevcut sürüm etiketi aynen kalır: `?v=20261210a7`. Bu planda etiket atlatılmaz.
- `firestore.rules` değişmez. Bulut ayar belgesinin alan kümesi (`sanitizeSettingsPayload` çıktısı) değişmez.
- Bulutta duran günlük (`users/{uid}/journal/*`) ve öz-denetim (`appdata` audit) verisi hiçbir koşulda silinmez/yazılmaz.
- `WORKER_CODE` (`js/dataService.js`) değişmez.
- `innerHTML`'e giren dış veri `escHtml` ile kaçırılır.
- Commit mesajları Türkçe; kullanıcının e-posta adresi hiçbir metne yazılmaz.
- Korunanlar: ana sayfa düzeni, saatler (`worldClocksWidget`), arama, favoriler barı + modalı, Worker modalı, bulut modalı,
  grafik + HUD + ölçek/mod düğmeleri, çizim araçları, 1W teyidi, lider endeks rüzgarı (`benchRsRow`), etki kartı,
  rejim barı + sektör pusulası, CSV yükleme, mevcut formasyon/mum motoru.
- Tasarımdan tek sapma: bulut daraltma, günlük ve öz-denetimle aynı PR'a (PR1) alındı. Sebep: günlük kaldırılıp bulut
  köprüsü dokunulmadan kalırsa boş yerel günlük, buluttaki günlüğü üç yönlü birleştirmede silebilir (anti-hedef).

## Review Focus

1. Bulutta günlük/denetim verisi olan kullanıcı oturum açtığında hiçbir journal/audit belgesi silinmez veya yazılmaz → Task 1 birim testi.
2. Buluttaki ayarlardaki risk/radar/RSI alanları (uygulama artık kullanmasa da) varsayılanla ezilmez; okunan değer geri yazılır → Task 1 e2e.
3. localStorage'da eski günlük/denetim/radar/risk anahtarları olan tarayıcı açılışta konsol hatası vermez → Task 2 e2e.
4. Sembol yükleme, favori ekle/çıkar, çizimin yeniden yüklemede kalması her PR'dan sonra çalışır → Task 2'de kurulan çekirdek e2e, her görevde genişler.
5. Veri alınamadığında hata katmanı ve Worker/CSV düğmeleri çalışır → Task 2 çekirdek e2e.

---

## PR 1 — Araçlar + bulut daraltma (dal: `claude/cool-hamilton-49jm34`)

### Task 1: Bulut senkronunu favoriler, çizimler ve ayarlarla sınırla

**Files:**
- Modify: `js/cloudSync.js` (journal ve audit dinleyicileri, birleştirmeleri, `scheduleAuditSync`, `syncJournal*`, `deferredAppdataUploads.audit`, "Öz-Denetim için kural güncellemesi" mesajı)
- Modify: `js/cloudSyncUtils.js` (yalnız journal/audit yardımcılarını sil; `OWNER_EMAIL` ve ayar/çizim yardımcılarına dokunma)
- Modify: `js/features/cloudBridge.js` (`applyCloudJournalToApp`, `applyCloudAuditToApp` sil; `collectCurrentSettings` aynı alanları göndermeye devam eder)
- Modify: `js/app.js` (`initCloudSync` çağrısından journal/audit geri çağrıları çıkar)
- Create: `tests/cloudCoreOnly.test.mjs`
- Delete: `tests/cloudJournalOverflow.test.mjs`, `tests/cloudJournalPending.test.mjs`; `tests/cloudSync*.test.mjs` ve `tests/cloudAppdataThreeWay.test.mjs` içinde yalnız journal/audit testleri silinir
- Test: `tests/e2e/app.e2e.test.mjs` bulut testi

**Interfaces:**
- Produces: `initCloudSync({ getLocalSettings, getLocalDrawings, applyCloudSettings, applyCloudDrawings, onStatusChange, onNotice })` — journal/audit anahtarları artık yok sayılır.
- `forcePullSync()`, `forcePushLocalToCloud()`, `scheduleDrawingsSync(map)`, `scheduleSettingsSync(settings)` imzaları aynı.

- [ ] **Step 1:** `tests/cloudCoreOnly.test.mjs` yaz. Mevcut `tests/cloudSyncFull.test.mjs`'teki sahte Firestore kurulumunu kullan.
  `test('bulutta günlük ve denetim varken oturum açmak onlara dokunmaz')`: bulutta 3 journal belgesi + audit appdata belgesi, yerelde hiçbiri yok;
  init + oturum + `forcePushLocalToCloud()` sonrası journal yolunda ve audit belgesinde `set/update/delete` çağrı sayısı `0`, belgeler aynen duruyor.
  `test('ayarlar ve çizimler senkronlanmaya devam eder')`: yerel favori `['AAPL','THYAO.IS']` buluta yazılır; buluttaki çizim haritası `applyCloudDrawings`'e gelir.
- [ ] **Step 2:** `node --test tests/cloudCoreOnly.test.mjs` → ilk test FAIL (journal delete/audit yazımı görülür).
- [ ] **Step 3:** `cloudSync.js`'ten journal/audit yollarını sil; `cloudSyncUtils.js`, `cloudBridge.js`, `app.js` ilgili kısımları sil.
- [ ] **Step 4:** e2e bulut testine (`app.e2e.test.mjs` "bulut senkronizasyonu") ekle: bulut ayarlarında `riskEquity: 25000, riskPct: 2, radarPrefs.universe: 'sp100'` varken
  senkron sonrası sahte bulut ayar belgesinde aynı değerler kalır. `applyCloudSettingsToApp` bu alanları `state`'e yazmaya devam etmeli ki `collectCurrentSettings` geri göndersin.
- [ ] **Step 5:** `npm test` ve `npm run test:e2e -- --test-name-pattern bulut` → PASS.
- [ ] **Step 6:** Commit: `Bulut senkronu favoriler, çizimler ve ayarlarla sınırlandı; günlük/denetim verisine dokunulmuyor`

### Task 2: Sinyal günlüğü ve takip kartlarını kaldır + çekirdek e2e testi

**Files:**
- Delete: `js/features/journal.js`, `js/journalCardRenderer.js`
- Modify: `index.html` (`journalModal`, `openJournalBtn`, `trackedSignalsSection`, `trackedCardExpandModal`, `trackSignalBtn`), `js/app.js`, `js/appState.js` (journal alanları)
- Delete: `tests/journal*.test.mjs`; `tests/e2e/app.e2e.test.mjs` içindeki günlük testinin günlük kısmı (sembol raporu kısmı Task 5'e kadar kalır)
- Create: `tests/e2e/core.e2e.test.mjs`

**Interfaces:**
- Produces: `tests/e2e/core.e2e.test.mjs` içinde `REMOVED_IDS` ve `KEPT_IDS` dizileri; sonraki görevler bunlara ekleme yapar.

- [ ] **Step 1:** `core.e2e.test.mjs` yaz (`support/app.mjs` yardımcılarıyla):
  - `test('çekirdek mod: kaldırılan araçlar yok, korunanlar var')`: `REMOVED_IDS = ['journalModal','openJournalBtn','trackedSignalsSection','trackSignalBtn']` için `page.$('#id') === null`;
    `KEPT_IDS = ['worldClocksWidget','favoritesBarList','openFavModalBtn','openWorkerBtn','openCloudBtn','price-chart','drawingToolbar','usTripleRegimeBar','impactCard','benchRsRow']` görünür.
  - `test('eski yerel veriyle açılış hatasız')`: açılıştan önce localStorage'a eski günlük, `fta_self_audit_v1`, radar ve risk anahtarları yazılır; açılışta `pageerror` ve `console.error` sayısı `0`.
  - `test('sembol, favori ve çizim çalışır')`: MSFT yüklenir, favoriye eklenip `favoritesBarList`'te görünür, bir yatay çizgi çizilir, sayfa yenilenince çizim durur.
  - `test('veri alınamazsa hata katmanı çıkar')`: `extraRoute` ile Yahoo 500 döner; `chartErrorOverlay` görünür, `errWorkerBtn` Worker modalını açar.
- [ ] **Step 2:** `npm run test:e2e -- --test-name-pattern çekirdek` → ilk test FAIL (günlük öğeleri var).
- [ ] **Step 3:** Günlüğü kaldır: dosyalar, HTML, `app.js` importları/çağrıları, `appState` alanları.
- [ ] **Step 4:** `npm run lint && npm test && npm run test:e2e` → PASS.
- [ ] **Step 5:** Commit: `Sinyal günlüğü ve takip kartları kaldırıldı; çekirdek e2e testi eklendi`

### Task 3: Öz-denetim ajanını kaldır

**Files:** Delete `js/selfAuditAgent.js`, `js/features/selfAudit.js`, `tests/selfAuditAgent.test.mjs`, e2e öz-denetim testi; Modify `index.html` (`auditModal`, `openAuditBtn`), `js/app.js`, `js/appState.js`, `tests/e2e/core.e2e.test.mjs`.

- [ ] **Step 1:** `REMOVED_IDS`'e `'auditModal','openAuditBtn'` ekle; çalıştır → FAIL.
- [ ] **Step 2:** Kaldır (grafik ve radar otomatik kayıt çağrıları `autoRecord*` dahil).
- [ ] **Step 3:** `npm run lint && npm test && npm run test:e2e` → PASS.
- [ ] **Step 4:** Commit: `Öz-denetim ajanı kaldırıldı`

### Task 4: Radar ve alarmı kaldır

**Files:** Delete `js/features/radarAlarm.js`, `tests/radar*.test.mjs`, e2e radar testi; Modify `index.html` (`radarModal`, `openRadarBtn`), `js/app.js` (`renderRadarResults`, `runFavoritesRadar`, radar sekmeleri), `js/features/usRegime.js` (`renderRadarResults` importu), `js/appState.js`.
`js/radarUniverses.js` bu görevde silinmez: `prepareMtfBars`, `mtfTfLabel` 1W teyidinde kullanılıyor; Task 6 taşır.

- [ ] **Step 1:** `REMOVED_IDS`'e `'radarModal','openRadarBtn'` ekle; çalıştır → FAIL.
- [ ] **Step 2:** Kaldır. Rejim barı ve sektör pusulası aynı görünmeli.
- [ ] **Step 3:** `npm run lint && npm test && npm run test:e2e` → PASS.
- [ ] **Step 4:** Commit: `Radar ve radar alarmı kaldırıldı`

### Task 5: Sözlük, Raporu Kopyala ve opsiyon rehberini kaldır

**Files:** Delete `js/glossaryData.js`, `js/symbolReport.js`, `js/features/symbolReportCard.js`, `js/optionsPlanner.js`, `tests/glossary.test.mjs`, `tests/symbolReport.test.mjs`, `tests/optionsPlanner.test.mjs`, e2e sembol raporu kısmı;
Modify `index.html` (`glossaryModal`, `conceptModal`, `openGlossaryBtn`, `activePatternHelpBtn`, `activeCandleHelpBtn`, `symbolReportCard`, `copySymbolReportBtn`, `optionsPlannerCard`), `js/app.js`, `js/features/usRegime.js` (`buildOptionsContractPlan`, `renderOptionsPlannerCard`).
`tests/coreBugFixes.test.mjs` Core Fix 10'daki `symbolReport` iddiası silinir.

- [ ] **Step 1:** Bu id'leri `REMOVED_IDS`'e ekle; çalıştır → FAIL.
- [ ] **Step 2:** Kaldır.
- [ ] **Step 3:** `npm run lint && npm test && npm run test:e2e` → PASS. `npm run build:css` çalıştır, `css/tailwind.css` değiştiyse ekle.
- [ ] **Step 4:** Commit: `Kavram sözlüğü, Raporu Kopyala ve opsiyon rehberi kaldırıldı`
- [ ] **Step 5:** Dalı gönder, PR aç (Türkçe başlık: "Çekirdek mod 1/3: araçlar kaldırıldı, bulut daraltıldı"). Worker değişmedi.

---

## PR 2 — Analiz panelleri (PR1 birleştikten sonra güncel `main`'den yeni `claude/...` dalı — kullanıcı onayıyla)

### Task 6: 1W teyidi ve lider endeks fonksiyonlarını kendi modülüne taşı

**Files:**
- Create: `js/mtfBenchmark.js` — `analyzeMtf`, `analyzeBenchmark` (`tradePlanAndBacktest.js`'ten) ve `prepareMtfBars`, `mtfTfLabel` (`radarUniverses.js`'ten) birebir taşınır.
- Modify: `js/app.js` importları; kaynak dosyalardan bu fonksiyonlar silinir.
- Modify: bunları import eden testler (`grep -l "analyzeMtf\|analyzeBenchmark\|prepareMtfBars\|mtfTfLabel" tests`) yeni yolu kullanır.

**Interfaces:**
- Produces: `js/mtfBenchmark.js` dışa aktarımları: `analyzeMtf(mtfBars, refPrice, upperTf)`, `analyzeBenchmark(bars, spec, isSelf)`, `prepareMtfBars(bars, tf)`, `mtfTfLabel(tf, upperTf)` — imzalar değişmez.

- [ ] **Step 1:** Taşı; davranış birebir aynı.
- [ ] **Step 2:** `npm run lint && npm test && npm run test:e2e` → PASS (taşınan fonksiyonların mevcut testleri yeni yoldan geçer).
- [ ] **Step 3:** Commit: `1W teyidi ve lider endeks analizi mtfBenchmark.js'e taşındı`

### Task 7: RSI panelini kaldır

**Files:** Delete `js/rsiEngine.js`; Modify `index.html` (`rsiChartContainer`, `rsi-chart`, `rsiSignalsList`), `js/chartManager.js` (RSI grafiği), `js/app.js` (`analyzeRSI`), `tests/coreEngine.test.mjs` (RSI testleri), `tests/e2e/core.e2e.test.mjs`.
Ayar belgesindeki `rsiPeriod` alanı `state`'te tutulmaya ve geri gönderilmeye devam eder (Global Constraints).

- [ ] **Step 1:** `REMOVED_IDS`'e `'rsiChartContainer','rsiSignalsList'` ekle; çalıştır → FAIL.
- [ ] **Step 2:** Kaldır; fiyat grafiği tüm yüksekliği kullanır, "Grafiği Sığdır" çalışır.
- [ ] **Step 3:** `npm run lint && npm test && npm run test:e2e` → PASS.
- [ ] **Step 4:** Commit: `RSI paneli kaldırıldı`

### Task 8: İşlem planı, risk ve sinyal hattını kaldır; "Sinyal Durumu" sadeleşir

**Files:**
- Delete: `js/tradePlanAndBacktest.js`, `js/features/riskSizing.js`, `js/signalPipeline.js`, `js/radarUniverses.js` (Task 6'dan sonra kalan), ilgili testler (`riskSizingMode`, `remainingRr`, `signalPrecision*`, `signalQualityFixes`, `preBreakoutAtrCapP2`, `portfolioConcentration` vb. — yalnız silinen modülleri test edenler).
- Modify: `tests/bookPatternRules.test.mjs`, `tests/coreEngine.test.mjs`, `tests/coreBugFixes.test.mjs` — `buildTradePlan` kullanan testler silinir, formasyon/mum iddiaları kalır.
- Modify: `index.html` (`planPriceStatusBox`, `planTrailingBox`, `planGuardNotice`, `riskSizingBox`, "İşlem Planı" bölümü), `js/app.js` (`runAnalysis`, `updateUI`).

**Interfaces:**
- Consumes: `evaluateCandidate`, `detectAutoPattern`, `detectCandleConfirm` (`patternEngine.js`, değişmez).
- "Sinyal Durumu" kartı (`verdictNoticeBox`) gösterir: formasyon adı, yön (`Boğa`/`Ayı`), durum (`Oluşuyor` / `Kırıldı` / `Bozuldu`, motorun mevcut kırılım/bozulma alanlarından), mum teyidi adı veya `Mum teyidi yok`. Puan, giriş, stop, hedef, R:R yok.

- [ ] **Step 1:** `REMOVED_IDS`'e `'riskSizingBox','planPriceStatusBox','planTrailingBox','planGuardNotice'` ekle. Yeni test
  `test('Sinyal Durumu formasyon ve mumu gösterir')`: MSFT 1d yüklenir; `verdictNoticeBox` metni `Boğa` veya `Ayı` ya da `Formasyon bulunamadı` içerir, `R:R` ve `Giriş` içermez. Çalıştır → FAIL.
- [ ] **Step 2:** Kaldır ve kartı sadeleştir.
- [ ] **Step 3:** `npm run lint && npm test && npm run test:e2e` → PASS; `npm run build:css`.
- [ ] **Step 4:** Commit: `İşlem planı, risk ve sinyal hattı kaldırıldı; Sinyal Durumu formasyon ve mumu gösteriyor`
- [ ] **Step 5:** PR aç: "Çekirdek mod 2/3: analiz panelleri sadeleşti".

---

## PR 3 — Temizlik (yeni `claude/...` dalı — kullanıcı onayıyla)

### Task 9: Kullanılmayan kod, belgeler ve CSS

**Files:** `js/strategyConfig.js`, `js/indicators.js`, `js/appState.js`, `js/dataService.js` (WORKER_CODE hariç), `js/cloudSyncUtils.js`, `CLAUDE.md`, `docs/mantik-denetimi.md`, `css/tailwind.css`, `tests/moduleImports.test.mjs`.

- [ ] **Step 1:** Her `export` için depo genelinde (js + tests) importu olmayanları listele; yalnız onları sil. `marketRegime.js`'in kullandığı `FLEXIBLE_MACRO_SHIELD`, `isFlexibleMacroShieldPass` kalır.
  `cloudSyncUtils.js`'te ayar şemasını besleyen sabitler (`VALID_RADAR_*`, `VALID_RISK_SIZING_MODES` vb.) kalır.
- [ ] **Step 2:** `CLAUDE.md` proje açıklamasını çekirdek moda göre güncelle (radar, signalPipeline, symbolReport satırları çıkar; `mtfBenchmark.js` eklenir). `docs/mantik-denetimi.md` başına "kaldırılan sistemler" notuna bu adımı ekle.
- [ ] **Step 3:** `npm run build:css`; `npm run lint && npm test && npm run test:e2e && node scripts/bumpVersion.mjs --check` → PASS.
- [ ] **Step 4:** Commit + PR: "Çekirdek mod 3/3: kullanılmayan kod ve belgeler temizlendi".
- [ ] **Step 5:** Üç PR birleşince ayrı PR'da `npm run bump-version`.
