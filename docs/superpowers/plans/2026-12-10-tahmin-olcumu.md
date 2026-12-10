# Tahmin Gücü Ölçümü ve Sadeleştirme (Proje A) — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ablasyon geçmiş testine rastgele giriş eşleşmesi, SPY al-tut sermaye karşılaştırması, LONG/SHORT kırılımı, ayar/son sınav ayrımı ve önceden sabit başarı ölçütü tablosu eklemek; ardından ayar setinde aday sistemi seçip son sınavı bir kez koşmak.

**Architecture:** Yeni saf modül `js/baselineBacktest.js` (rastgele eşleşme, sermaye eğrisi, başarı ölçütü) birim testli; `js/signalBacktest.js` dönem setini parametre olarak alır ve işlem kaydına risk bilgisini ekler; `scripts/archiveBenchmark.mjs` bunları CLI seçenekleriyle bağlar ve raporu üretir. Canlı skor hattı (`signalPipeline.js`, `evaluateRadarBars`) değişmez.

**Tech Stack:** Saf JS (ES modülleri), Node `node:test`, ESLint; derleme yok.

**Spec:** `docs/superpowers/specs/2026-12-10-tahmin-olcumu-design.md`

## Global Constraints

- Tüm göreli importlar mevcut `?v=` etiketini aynen taşır (`node scripts/bumpVersion.mjs --check` geçmeli); yeni modül `js/baselineBacktest.js` de aynı etiketle import edilir.
- `npm run lint` (`--max-warnings 0`) ve `npm test` her görev sonunda yeşil.
- `tests/signalPipelineLock.test.mjs` değişmeden geçmeli (canlı skor davranışı değişmez).
- Rastgelelik sabit tohumlu ve tekrarlanabilir (mevcut `createRng`/mulberry32 tarzı).
- Komisyon varsayılanı `0.0015`; rastgele eşleşme ve gerçek işlemler aynı `feePct` ile, aynı `simulateBreakoutTradeExits` çıkışıyla hesaplanır.
- Rastgele eşleşme: gerçek işlem başına **20**; aynı hisse, aynı yön, giriş günü aynı dönem içinden tekdüze rastgele; stop mesafesi gerçek işlemin ATR(14) katı; TP1/TP2 gerçek işlemin R katları.
- Dönemler — ayar: `t1` 2010–2015, `t2` 2016–2019, `t3` 2020–2022; son sınav: bunlar + `oos` 2023–2026. Varsayılan (bayrak yoksa) mevcut `ABLATION_PERIODS` (dev/crisis/oos) — mevcut çıktı birebir aynı kalır.
- Başarı ölçütü (son sınav): (1) `oos` R/işlem %95 GA alt sınırı > 0; (2) rastgele eşleşmeye göre farkın %95 GA alt sınırı > 0; (3) `oos` sermaye eğrisi Sharpe > SPY al-tut Sharpe, ya da yıllık getiri SPY'nin en az %80'i iken maks düşüş SPY'ninkinin en fazla %70'i; (4) `t1`,`t2`,`t3` R/işlem ortalamalarının en az ikisi > 0.
- Son sınav seti bir kez koşulur: `benchmarks/.final-<tf>.lock` varsa `--split final` reddedilir (`--force-final` hariç).
- Kod içi metinler, commit mesajları Türkçe; kullanıcının e-posta adresi hiçbir yere yazılmaz.

## Review Focus

- Isınma süresinden kısa tarihçeli hisse (ör. 47 bar): rastgele eşleşme ve sermaye eğrisi boş liste döndürmeli, hata atmamalı → Görev 2 testi `kısa seri boş döner`.
- SHORT işlemde rastgele eşleşme: stop girişin üstünde, TP'ler altında olmalı; R işareti LONG ile simetrik → Görev 2 testi `bear eşleşme stopu yukarıda`.
- Bir dönemde hiç işlem yoksa başarı tablosu o koşulu "veri yok → kaldı" saymalı, NaN/çökme olmamalı → Görev 4 testi `boş dönem kaldı sayılır`.
- `--split tune` 2023 ve sonrasını hiç görmemeli (yalnız rapordan gizlemek yetmez; barlar kesilir) → Görev 5 testi `tune 2023 barlarını keser`.
- Son sınav kilidi farklı TF'yi engellememeli, aynı TF'de ikinci koşuyu engellemeli → Görev 5 testi `final kilidi`.

---

### Task 1: Dönem setini parametre yapmak

**Files:**
- Modify: `js/signalBacktest.js` (`ABLATION_PERIODS` yanına `PERIOD_SETS`; `calcPeriodStats`, `clusterBootstrapAvgR`)
- Modify: `scripts/archiveBenchmark.mjs` (`computePortfolioComparison`, `formatAblationMarkdown`, `formatBreakdownSection`, `aggregateAblationResults`)
- Test: `tests/signalBacktest.test.mjs`

**Interfaces:**
- Produces: `export const PERIOD_SETS = { legacy: ABLATION_PERIODS, tune: [...], final: [...] }` (her öğe `{ id, label, minYear, maxYear }`, donmuş); `calcPeriodStats(list, periods = ABLATION_PERIODS)`; `clusterBootstrapAvgR(symbolTrades, variantIds, { refId, iterations, seed, periods = ABLATION_PERIODS })`; `computePortfolioComparison(entries, { slots, seeds, pools, periods = ABLATION_PERIODS })`; `aggregateAblationResults(entries, variants, periods = ABLATION_PERIODS)`; Markdown biçimleyiciler dönemleri `report.meta.periods`'tan okur (yoksa `ABLATION_PERIODS`).

- [ ] **Step 1: Failing test** — `test('signalBacktest: dönem seti parametresi — tune t1/t2/t3, final +oos, varsayılan birebir')`: `PERIOD_SETS.tune.map(p=>p.id)` → `['t1','t2','t3']`, yıllar 2010–2015/2016–2019/2020–2022; `PERIOD_SETS.final` son öğe `{id:'oos',minYear:2023,maxYear:2026}`; 2012, 2017, 2021, 2024 girişli dört işlemle `calcPeriodStats(list, PERIOD_SETS.final)` her dönemde 1 işlem; `calcPeriodStats(list)` çıktısı `{dev,crisis,oos,all}` anahtarlı ve önceki davranışla aynı; `clusterBootstrapAvgR(..., {periods: PERIOD_SETS.tune})` çıktısında `t1..t3` anahtarları var, `oos` yok.
- [ ] **Step 2:** `node --test tests/signalBacktest.test.mjs` → yeni test FAIL (`PERIOD_SETS` tanımsız).
- [ ] **Step 3:** Parametreyi ekle; `computePortfolioComparison` içindeki sabit `['dev','crisis','oos','all']` listesini `[...periods.map(p=>p.id), 'all']` yap; Markdown başlıklarındaki "Δ R/işlem Gel / Kriz / İleri" etiketini dönem etiketlerinden üret; "İleri R/işlem %95 GA" sütunu son dönemin GA'sını göstersin.
- [ ] **Step 4:** `npm test` → tümü PASS (mevcut `archiveBenchmark --ablation` uçtan uca testi dahil, çıktı birebir).
- [ ] **Step 5:** `npm run lint` temiz; commit: `Geri test: dönem seti parametresi (tune/final/legacy)`.

### Task 2: Rastgele giriş eşleşmesi

**Files:**
- Modify: `js/signalBacktest.js` (`runSignalBacktest` işlem kaydına alan ekler)
- Create: `js/baselineBacktest.js`
- Test: `tests/baselineBacktest.test.mjs`

**Interfaces:**
- Consumes: `simulateBreakoutTradeExits` (`js/tradePlanAndBacktest.js`), `calcATR`, `calcSupertrend`, `ABLATION_PERIODS`/`PERIOD_SETS`.
- Produces:
  - İşlem kaydı yeni alanlar: `riskAtr` (|entry−sl| / ATR14[t], 3 ondalık), `tp1R`, `tp2R` (|tp−entry| / |entry−sl|), `entryIdx`. Var olan alanlar ve işlem seçimi değişmez.
  - `export const RANDOM_MATCHES_PER_TRADE = 20`
  - `export function buildRandomMatchedTrades(bars, realTrades, { periods = ABLATION_PERIODS, matches = 20, feePct = 0.0015, warmup = 200, seed = 11, symbol = '' } = {})` → `[{ symbol, entryTime, exitTime, dir, r, matchOf }]` (`matchOf` = gerçek işlemin `entryTime`). Açık kalan (`OUTCOME 'OPEN'`) ve ATR'si olmayan çekilişler atlanır, yeniden çekilmez. Giriş indeksi `[max(warmup, 15), n−2]` içinden ve gerçek işlemin dönemi içinden seçilir; giriş = `bars[i+1].open`.

- [ ] **Step 1: Failing tests** (`tests/baselineBacktest.test.mjs`, `makeSeries` benzeri deterministik seri):
  - `eşleşmeler aynı dönem, yön ve risk katını taşır`: 2012'deki tek bull gerçek işlem (`riskAtr: 1.5, tp1R: 1, tp2R: 2`) için çıktı ≤20 işlem, hepsi `dir==='bull'`, giriş yılı 2010–2019 aralığında, `matchOf` gerçek girişe eşit.
  - `aynı tohum aynı sonuç, farklı tohum farklı`.
  - `bear eşleşme stopu yukarıda`: bear gerçek işlem için `simulateBreakoutTradeExits`'e giden `sl > entry`, `tp1 < entry` (fonksiyonu sarmalayıp ya da sonuç R'leriyle: stop vurursa r ≈ −1 − komisyon payı).
  - `kısa seri boş döner`: 47 barlık seri → `[]`.
  - `runSignalBacktest işlem kaydı riskAtr/tp1R/tp2R içerir` (mevcut `BT_OPTS` ile; değerler sonlu ve >0).
- [ ] **Step 2:** `node --test tests/baselineBacktest.test.mjs` → FAIL (modül yok).
- [ ] **Step 3:** Alanları `runSignalBacktest`'e ekle (`calcATR(bars,14)` döngü öncesi bir kez); `buildRandomMatchedTrades`'i yaz; yerel tohumlu RNG (`createRng` ile aynı algoritma; dışa aktarmak gerekirse `signalBacktest.js`'ten `export` et).
- [ ] **Step 4:** `npm test` → PASS; `tests/signalPipelineLock.test.mjs` PASS.
- [ ] **Step 5:** Lint; commit: `Geri test: rastgele giriş eşleşmesi (aynı risk ve çıkış kuralı)`.

### Task 3: Sermaye eğrisi ve SPY al-tut karşılaştırması

**Files:**
- Modify: `js/baselineBacktest.js`
- Test: `tests/baselineBacktest.test.mjs`

**Interfaces:**
- Produces:
  - `export function simulateEquityCurve(trades, { riskPct = 0.01, startEquity = 1 } = {})` → `[{ time, equity }]`; işlemler çıkış zamanına göre sıralanır, her çıkışta `equity *= 1 + riskPct * r`.
  - `export function buyHoldEquity(bars, { fromTime, toTime })` → `[{ time, equity }]` (ilk kapanışa normalize).
  - `export function calcEquityStats(points, { fromTime, toTime })` → `{ cagr, maxDrawdownPct, sharpe, months }`; aylık getirilerden yıllıklandırılmış Sharpe (risksiz faiz 0, `√12`), ay sonunda değer yoksa son bilinen değer taşınır; nokta < 2 → tüm alanlar `null`.

- [ ] **Step 1: Failing tests:** `sermaye eğrisi bileşik büyür` (r = [+1, −1, +2], %1 risk → son değer `1.01*0.99*1.02`); `al-tut ilk kapanışa normalize`; `istatistikler` (sabit %1 aylık büyüyen 25 aylık seri → `cagr≈0.1268` (±0.001), `maxDrawdownPct===0`, `sharpe===null` ya da çok büyük değil — std 0 ise `null`); `tek nokta null döner`.
- [ ] **Step 2:** FAIL doğrula.
- [ ] **Step 3:** Uygula.
- [ ] **Step 4:** `npm test` PASS.
- [ ] **Step 5:** Lint; commit: `Geri test: sermaye eğrisi ve SPY al-tut karşılaştırması`.

### Task 4: Başarı ölçütü değerlendirmesi

**Files:**
- Modify: `js/baselineBacktest.js`
- Test: `tests/baselineBacktest.test.mjs`

**Interfaces:**
- Consumes: Task 1 GA biçimi (`ci[periodId] = { lo, hi, deltaLo, deltaHi }`), Task 3 `calcEquityStats` çıktısı.
- Produces: `export function evaluateSuccessCriteria({ stats, ci, ciVsRandom, equity, spy, periods })` → `{ passed: boolean, checks: [{ id: 'ci'|'random'|'spy'|'consistency', pass: boolean, detail: string }] }`.
  - `stats`: `calcPeriodStats` çıktısı; `ci`: varyantın GA'sı; `ciVsRandom`: rastgele eşleşmeye göre GA (`deltaLo` kullanılır); `equity`/`spy`: `oos` dönemi `calcEquityStats`.
  - Koşul eşikleri Global Constraints'teki gibi; `consistency` yalnız `t1,t2,t3` mevcutsa değerlendirilir, yoksa `pass:false, detail:'ayar dönemleri yok'`.

- [ ] **Step 1: Failing tests:** `dört koşul geçer` (lo 0.05, deltaLo 0.02, Sharpe 1.2 vs 0.9, t1..t3 avgR [0.1, −0.05, 0.2]) → `passed:true`; `GA sıfırı içerirse kalır`; `SPY alternatif kuralı` (Sharpe düşük ama cagr 0.09 vs 0.10 ve maksDD 0.10 vs 0.20 → `spy.pass:true`); `boş dönem kaldı sayılır` (`stats.oos.trades===0`, `ci.oos.lo===null` → `ci.pass:false`, `passed:false`, istisna yok).
- [ ] **Step 2:** FAIL doğrula.
- [ ] **Step 3:** Uygula; `detail` Türkçe ve sayılı (ör. `"GA [−0,05; +0,30] sıfırı içeriyor"`).
- [ ] **Step 4:** PASS. **Step 5:** Lint; commit: `Geri test: önceden sabit başarı ölçütü değerlendirmesi`.

### Task 5: Arşiv aracına bağlama (CLI, yön kırılımı, rapor)

**Files:**
- Modify: `scripts/archiveBenchmark.mjs`
- Test: `tests/signalBacktest.test.mjs` (mevcut sahte arşiv uçtan uca testinin yanına)

**Interfaces:**
- Consumes: Task 1–4.
- Produces (CLI, `parseCliArgs`): `--split <tune|final>` (yoksa legacy), `--symbols-file <txt>` (satır başı sembol, yalnız bunlar), `--exclude-file <txt>`, `--min-bars <N>` (varsayılan 0), `--force-final`, `--candidate <json-dosyası>` (Task 6). `--split final` varsayılan olarak `--all-dirs` açar; tune'da da `--all-dirs` kullanıcı verirse açıktır.
  - `tune`: işçiye `maxTime = Date.UTC(2023,0,1)/1000` geçer; `loadArchiveBars` sonrası `time < maxTime` barlar tutulur (SPY/VIX zaman çizelgeleri de kesilir).
  - `final`: başlamadan `benchmarks/.final-<tf>.lock` kontrolü; yoksa koşu sonunda `{ generatedAt, tf, symbols }` JSON olarak yazılır.
  - İşçide, `full` ve `add_base` (ve varsa `candidate`) için `trades['random_<id>'] = buildRandomMatchedTrades(...)`.
  - Rapor (`report`): `meta.periods`, `meta.split`, `baselines: [{ id, randomId, ci, ciVsRandom }]`, `directions: { [variantId]: { bull: periodStats, bear: periodStats } }`, `equity: { [variantId]: stats }`, `spy: stats`, `verdict: { [variantId]: evaluateSuccessCriteria(...) }` (son sınav ve tune'da hesaplanır; tune'da `oos` yok → yalnız `consistency` anlamlı, tablo "ayar koşusu" notuyla basılır).
  - Markdown başına "Başarı ölçütü" tablosu (varyant × 4 koşul, ✅/❌ + detail), ardından "Rastgele girişe göre", "Yön kırılımı (LONG/SHORT)", "Sermaye eğrisi vs SPY al-tut" bölümleri; mevcut bölümler korunur.

- [ ] **Step 1: Failing tests** (mevcut `archiveBenchmark --ablation: sahte arşivde uçtan uca` testindeki geçici arşiv kurulumunu yardımcıya çıkararak):
  - `parseCliArgs yeni bayrakları ayrıştırır`.
  - `tune 2023 barlarını keser`: 2010–2025 sentetik arşivle `runAblationBenchmark({split:'tune', silent:true, bootstrap:50, ...})` → hiçbir işlemin `entryTime` ya da `exitTime`'ı 2023 ve sonrası değil; `report.meta.periods` id'leri `t1,t2,t3`.
  - `final kilidi`: geçici `benchmarks` klasörü (kilit yolu seçenekle verilebilir: `lockDir`) ile ilk `final` koşusu kilidi yazar; ikinci koşu `Error` (mesajda "son sınav zaten koşuldu"); `forceFinal:true` geçer; farklı `tf` engellenmez.
  - `rapor rastgele eşleşme, yön ve sermaye bölümlerini içerir`: Markdown'da `## Başarı ölçütü`, `## Rastgele girişe göre`, `## Yön kırılımı`, `## Sermaye eğrisi` başlıkları; `report.baselines[0].randomId === 'random_full'`.
  - Legacy: bayraksız koşunun Markdown'ı mevcut testteki beklentilerle aynı kalır.
- [ ] **Step 2:** FAIL doğrula.
- [ ] **Step 3:** Uygula; `--help` metnine yeni seçenekleri Türkçe ekle.
- [ ] **Step 4:** `npm test` PASS; `npm run lint` temiz; `node scripts/bumpVersion.mjs --check` temiz.
- [ ] **Step 5:** Commit: `Arşiv aracı: ayar/son sınav ayrımı, rastgele giriş, yön ve SPY karşılaştırması`.

### Task 6: Aday sistem tanımı

**Files:**
- Modify: `js/signalBacktest.js` (`buildAblationVariants`)
- Modify: `scripts/archiveBenchmark.mjs` (`--candidate`)
- Test: `tests/signalBacktest.test.mjs`

**Interfaces:**
- Produces: `buildAblationVariants(tf, { candidate = null } = {})`; `candidate` = `{ label, components: {key:false,...}, filters: {...}, minScore? }` → listeye `{ id: 'candidate', group: 'candidate', ... }` olarak eklenir; `--candidate dosya.json` bunu okur. Aday varsa rapor tablolarında, rastgele eşleşmede, başarı tablosunda ve portföy havuzlarında yer alır.

- [ ] **Step 1: Failing test:** `aday varyant eklenir ve bileşen kapatmaları uygulanır` (candidate `{components:{forecastCap:false}, filters:{...live}}` → id `candidate`, mevcut varyantların sırası ve sayısı aday hariç değişmez).
- [ ] **Step 2–4:** FAIL → uygula → PASS.
- [ ] **Step 5:** Lint; commit: `Geri test: aday sistem varyantı (--candidate)`.

### Task 7: Ayar koşusu, aday seçimi ve tek seferlik son sınav (operasyon)

**Files:**
- Create: `benchmarks/ayar_seti_1d.txt` (10 Aralık testindeki 150 hisse; sıra: `pick.json`'daki tohumlu karıştırma, 20261210)
- Create: `benchmarks/aday_secimi_1d.md`
- Create: `benchmarks/ayar_1d_<tarih>.md/.json`, `benchmarks/son_sinav_1d_<tarih>.md/.json`, `benchmarks/.final-1d.lock`

- [ ] **Step 1:** Ayar setini yaz; arşivi `piyasa_arsiv/arsiv/1D`'den indir (Drive bağlayıcısı; kullanıcı klasörü zip'lerse tek dosya). 150 ayar hissesi + SPY/QQQ/VIX + kalan tüm hisseler.
- [ ] **Step 2:** `node scripts/archiveBenchmark.mjs --dir <arşiv> --tf 1d --ablation --split tune --all-dirs --symbols-file benchmarks/ayar_seti_1d.txt --out benchmarks/ayar_1d_<tarih>` → rapor üretildi, işlem yok ≥2023.
- [ ] **Step 3:** Aday seçimi (yalnız ayar raporuna bakarak), `benchmarks/aday_secimi_1d.md`'ye gerekçeyle yaz. Kural: tam sistemden, LOO farkı ayar dönemlerinin hiçbirinde ✱ ile olumlu olmayan ve ortalama farkı ≤ 0 olan bileşen/filtreler kapatılır; Monte Carlo tavanı ve eşik için `thr_*` satırlarından üç dönemde en tutarlı olan seçilir; SHORT, ayar dönemlerinin en az ikisinde artıysa açık kalır. Aday JSON'u `benchmarks/aday_1d.json`.
- [ ] **Step 4:** Kullanıcıya aday seçimini göster ve son sınav için onay al (tek seferlik olduğu için).
- [ ] **Step 5:** `node scripts/archiveBenchmark.mjs --dir <arşiv> --tf 1d --ablation --split final --exclude-file benchmarks/ayar_seti_1d.txt --min-bars 600 --candidate benchmarks/aday_1d.json --out benchmarks/son_sinav_1d_<tarih>` — **bir kez**. Kilit dosyası oluştu.
- [ ] **Step 6:** Yalnız rapor: aynı ayar koşusunu `--tf 4h` ve `--tf 1h` için çalıştır (ayar yapılmaz, son sınav yok).
- [ ] **Step 7:** Commit ve push (`benchmarks/`); sonuçları kullanıcıya özetle. Canlı sistemi aday ile değiştirmek ayrı PR ve ayrı onay konusudur.
