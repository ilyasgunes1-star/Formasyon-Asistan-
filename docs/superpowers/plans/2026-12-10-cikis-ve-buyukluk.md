# Çıkış Kuralı ve Pozisyon Büyüklüğü (Proje C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nötr (rastgele) girişlerle 6 çıkış kuralını düz tutmaya karşı ölçmek; değer katan çıkış varsa %20 düşüş sınırında
en çok büyüten risk/slot ayarını seçip SPY + 200 GO'ya karşı bir kez ön sınavdan geçirmek.

**Architecture:** Saf hesaplama `js/exitSizingBacktest.js` (DOM yok), koşucu `scripts/exitSizingBenchmark.mjs`
(`--split tune|pre|forward`), Proje B koşucusunun yükleme/kilit kalıbını izler. İstatistik ve sermaye ölçümü mevcut
yardımcılarla (`clusterBootstrapAvgR`, `calcPeriodStats`, `calcEquityStats`, `buyHoldEquity`).

**Tech Stack:** Saf JS ES modülleri, `node:test`, ESLint.

**Spec:** `docs/superpowers/specs/2026-12-10-cikis-ve-buyukluk-design.md`

## Global Constraints

- `js/` içindeki göreli importlar `?v=20261210a5` taşır; `scripts/` ve `tests/` etiketsiz import eder.
- `npm run lint` `--max-warnings 0`; `npm test` tamamı yeşil; `node scripts/bumpVersion.mjs --check` tutarlı.
- Ücret gidiş-dönüş `0.0015`; R = giriş anındaki `2 × ATR14[i]`; ücret R olarak `entry × feePct / risk` düşülür.
- Yalnız LONG. Kaldıraç yok. Rapor/metinler Türkçe. Proje A ve B dosyalarının davranışı değişmez.
- Ayar verisi: `TUNE_MAX_TIME` (2023-01-01) öncesi; ayar seti `benchmarks/ayar_seti_1d.txt`; dönemler `PERIOD_SETS.tune`
  (2010–15, 2016–19, 2020–22) ve birleşik `TUNE_UNION_PERIOD`.
- Kilitler: ön sınav `1d-buyukluk-on`, ileri test `1d-buyukluk-forward` (`checkFinalLock`/`writeFinalLock`).
- Aday dosyası: `benchmarks/buyukluk_aday_1d.json` = `{ exitId, riskPct, slots, selectedAt }`.

## Review Focus

1. Veri sonunda kapanmamış işlem (çıkış penceresi veri dışına taşıyor) → işlem `null`, istatistiğe girmez (Task 1 testi).
2. Boşluklu (gap) açılışla stopun altına inen bar → çıkış açılıştan, kayıp en çok 2,5R (Task 1 testi, `t_atr`).
3. Nakit yetmezken gelen giriş ve aynı hissede açık pozisyon varken gelen giriş → alınmaz; özsermaye hiçbir gün
   pozisyon değerinin altına inmez, nakit negatif olmaz (Task 4 testi).
4. O gün evrende 2'den az uygun hisse → o günden olan kadar seçilir, hata yok (Task 2 testi).
5. Hiçbir ayar %20 sınırında kalmazsa / hiçbir çıkış değer katmazsa → aday `null`, ön sınav koşucusu açık hata verir
   (Task 3, 5, 6 testleri).

---

### Task 1: Çıkış varyantları ve tek işlem simülasyonu

**Files:**
- Create: `js/exitSizingBacktest.js`
- Test: `tests/exitSizingBacktest.test.mjs`

**Interfaces:**
- Consumes: `prepareSymbol(symbol, bars) → {symbol, bars, atr, st, idxByDay}` (`js/momentumBacktest.js`),
  `simulateBreakoutTradeExits` (`js/tradePlanAndBacktest.js`).
- Produces:
  - `EXIT_VARIANTS`: dondurulmuş dizi `{id, kind, label, holdDays?}`; id sırası
    `['e0_mevcut','h10','h20','h45','t_atr','t_st']`; `kind` ∈ `'stop'|'hold'`.
  - `simulateExit(prep, i, exitId, {feePct=0.0015}) → trade | null`;
    `trade = {symbol, exitId, entryIdx, exitIdx, entryTime, exitTime, entry, risk, r, pctRet, holdDays}`;
    `holdDays = exitIdx - entryIdx + 1`; `pctRet = r × risk / entry` (ücret dahil).

- [ ] **Step 1: Failing testler.** Yapay bar dizisi yardımcıyla (sabit ATR elde etmek için yüksek−düşük = 2, 30 ısınma barı):
  - `simulateExit: h10 girişten itibaren 10. barın kapanışında çıkar` → `exitIdx === entryIdx + 9`, `holdDays === 10`,
    `r ≈ (close[exitIdx] − open[i+1]) / (2×ATR[i]) − open[i+1]×0.0015/(2×ATR[i])`.
  - `simulateExit: çıkış penceresi veri dışına taşarsa null` (h45, veri sonuna 20 bar kala).
  - `simulateExit: e0_mevcut momentumBacktest simulateFixedTrades ile aynı r'yi verir` (aynı i için `r` eşit, 3 hane).
  - `simulateExit: t_atr en yüksek kapanış − 3×ATR iz stopu yalnız yukarı kayar, değince stoptan çıkar`.
  - `simulateExit: t_atr gap ile stop altı açılışta açılıştan çıkar, kayıp en çok 2,5R`.
  - `simulateExit: t_st Supertrend yönü -1 olduğu ilk barın kapanışında çıkar`.
  - `simulateExit: t_atr ve t_st 45 bar dolunca son barın kapanışında çıkar` (`exitIdx === entryIdx + 45`).
  - `EXIT_VARIANTS sırası ve hold günleri sabit`.

- [ ] **Step 2:** `node --test tests/exitSizingBacktest.test.mjs` → FAIL (modül yok).

- [ ] **Step 3: Uygula.** Kurallar (spec tablosu):
  - Giriş `entry = open[i+1]`, `risk = 2 × atr[i]`; geçersizse `null`.
  - `e0_mevcut`: `simulateBreakoutTradeExits({..., sl: entry−risk, tp1: entry+1.5risk, tp2: entry+3risk, stData: st})`;
    `OPEN` → `null`; `r = runnerR`, `exitIdx = max(exitIdx, runnerExitIdx)`.
  - `hN`: `exitIdx = entryIdx + N − 1`, kapanıştan; stop yok.
  - `t_atr`: ilk stop `entry − risk`. Her bar f (entryIdx…entryIdx+45): önce `open[f] < stop` (f > entryIdx) → açılıştan,
    kayıp ≤ 2,5R; sonra `low[f] ≤ stop` → stoptan; değilse kapanış sonrası `stop = max(stop, maxClose − 3×atr[f])`.
    `entryIdx+45` veri dışındaysa ve çıkış yoksa `null`; 45 dolunca `close[entryIdx+45]`.
  - `t_st`: aynı ilk stop ve gap kuralı; stop değmediyse `st.dir[f] === -1` olan ilk barın kapanışında çık
    (mevcut motorun kalan-kısım kuralıyla aynı yön testi); 45 bar ve `null` kuralı `t_atr` gibi.
  - Ücret: `r -= entry × feePct / risk` (e0'da motor zaten düşüyor).

- [ ] **Step 4:** `node --test tests/exitSizingBacktest.test.mjs` → PASS.

- [ ] **Step 5: Commit** `feat: Proje C çıkış varyantları ve tek işlem simülasyonu`.

### Task 2: Rastgele giriş akışı ve hisse başına çakışmasız işlemler

**Files:** Modify `js/exitSizingBacktest.js`, `tests/exitSizingBacktest.test.mjs`

**Interfaces:**
- Consumes: `createRng(seed)` (`js/signalBacktest.js`), Task 1 `simulateExit`.
- Produces:
  - `buildRandomEntryStream(preps: Map<symbol,prep>, calendar: number[] /*gün zamanları*/, {perDay=2, seed=29, warmup=200, fromTime=-Infinity, toTime=Infinity}) → [{time, symbol, i}]`
    — uygun: o gün barı var, `i ≥ warmup`, `i+1 < bars.length`; aday havuzu sembole göre sıralı; seçim tekrarsız.
  - `simulateStream(preps, stream, exitId, {feePct}) → trade[]` (akış sırasıyla, `null`lar atılır).
  - `dropOverlaps(trades) → trade[]` — hisse başına, önceki işlemin `exitIdx`'inden önce ya da aynı gün giren atılır.
  - `medianHoldDays(trades) → number|null`.

- [ ] **Step 1: Failing testler:**
  - `buildRandomEntryStream: aynı tohum aynı akış, gün başına en çok 2, tekrarsız`.
  - `buildRandomEntryStream: o gün 1 uygun hisse varsa 1 seçer`; `ısınması (200 bar) olmayan hisse seçilmez`.
  - `dropOverlaps: aynı hissede açık işlem varken gelen giriş atılır, farklı hissede atılmaz`.
  - `medianHoldDays: [3,10,20] → 10; boş → null`.
- [ ] **Step 2:** testi koş → FAIL.
- [ ] **Step 3:** Uygula.
- [ ] **Step 4:** testi koş → PASS.
- [ ] **Step 5: Commit** `feat: Proje C rastgele giriş akışı`.

### Task 3: Aşama 1 karar kuralı

**Files:** Modify `js/exitSizingBacktest.js`, `tests/exitSizingBacktest.test.mjs`

**Interfaces:**
- Consumes: `clusterBootstrapAvgR` çıktı biçimi `{[variantId]:{[periodId]:{lo,hi,deltaLo,deltaHi}}}`.
- Produces:
  - `nearestHoldId(medianDays) → 'h10'|'h20'|'h45'` (eşitlikte kısa olan).
  - `evaluateExitValue({ medians: {[exitId]:number}, ciByRef: {h10:ci,h20:ci,h45:ci}, unionCiByRef: {...}, periods }) →
    { rows: [{exitId, refId, passCount, adds, unionDeltaLo}], selected: exitId|null }`
    — yalnız `kind === 'stop'` varyantlar; `adds = passCount ≥ 2` (`deltaLo > 0` olan ayar dönemi sayısı);
    birden çoğu katıyorsa `unionDeltaLo` en yüksek seçilir.

- [ ] **Step 1: Failing testler:**
  - `nearestHoldId: 14 → h10, 15 → h10, 16 → h20, 33 → h20, 40 → h45`.
  - `evaluateExitValue: 2/3 dönemde deltaLo > 0 olan değer katar, 1/3 katmaz`.
  - `evaluateExitValue: iki aday katıyorsa birleşik deltaLo yüksek olan seçilir`.
  - `evaluateExitValue: hiçbiri katmazsa selected null`.
- [ ] **Step 2–4:** FAIL → uygula → PASS.
- [ ] **Step 5: Commit** `feat: Proje C çıkış değer kuralı`.

### Task 4: Büyüklüklü portföy simülasyonu ve SPY + 200 GO

**Files:** Modify `js/exitSizingBacktest.js`, `tests/exitSizingBacktest.test.mjs`

**Interfaces:**
- Consumes: Task 1 `trade` alanları (`entryTime`, `exitTime`, `entry`, `risk`, `r`, `symbol`, `entryIdx`, `exitIdx`),
  `prep.bars`/`prep.idxByDay`.
- Produces:
  - `SIZING_GRID`: 20 öğe `{riskPct, slots}`, riskPct ∈ `[0.005,0.01,0.015,0.02,0.03]` × slots ∈ `[4,6,8,12]`.
  - `simulateSizedPortfolio(trades /*akış sırasında, çakışma süzülmemiş*/, preps, calendar, {riskPct, slots, startEquity=1}) →
    {points:[{time,equity}], taken:number, exposureAvg:number}`.
  - `spyTrendEquity(spyBars, {fromTime, toTime, feePct=0.0015, sma=200}) → [{time,equity}]`.

- [ ] **Step 1: Failing testler:**
  - `simulateSizedPortfolio: boyut = özsermaye×risk%/risk, özsermaye/slot ve nakitle sınırlı`.
  - `simulateSizedPortfolio: slot doluyken ve aynı hissede açık pozisyon varken giriş alınmaz`.
  - `simulateSizedPortfolio: nakit hiçbir gün negatif olmaz (kaldıraç yok)` (riskPct 0.03, slots 4, çok sayıda giriş).
  - `simulateSizedPortfolio: kapanışta nakit += adet×(entry + risk×r)`; tek işlemde son özsermaye
    `1 + adet×risk×r` olur.
  - `spyTrendEquity: 200 GO altında nakitte kalır, üstüne çıkınca ertesi açılışta girer, her geçişte ücret düşer`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Uygula.** Gün gün `calendar` üzerinde: önce o gün `exitTime` olan pozisyonları kapat
  (`cash += units×(entry + risk×r)`), sonra o gün `entryTime` olan girişleri akış sırasıyla al:
  `units = min(eq×riskPct/risk, eq/slots/entry, cash/entry)`, `units > 0` değilse atla; `cash −= units×entry`.
  Gün sonu `eq = cash + Σ units×close` (o gün barı yoksa son bilinen kapanış). Not: e0'ın TP1 kısmi satışı
  kapanışa kadar tam adetle değerlenir; gerçekleşen kâr çıkışta `r` ile tam yazılır (uygulayıcı kararı, bkz. spec).
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: Proje C büyüklüklü portföy ve SPY 200 GO`.

### Task 5: Aşama 2 seçimi ve ön sınav ölçütü

**Files:** Modify `js/exitSizingBacktest.js`, `tests/exitSizingBacktest.test.mjs`

**Interfaces:**
- Consumes: `calcEquityStats(points,{fromTime,toTime}) → {cagr, maxDrawdownPct, sharpe}` (maxDrawdownPct yüzde).
- Produces:
  - `MAX_DD_PCT = 20`.
  - `selectSizingCandidate(rows: [{riskPct, slots, perPeriod:{[pid]:stats}, union: stats}]) → row|null`
    — her ayar döneminde `maxDrawdownPct ≤ 20` olanlar içinde `union.cagr` en yüksek; eşitlikte düşük riskPct.
  - `evaluatePreExam({ strat: stats, spyTrend: stats, trades: number, minTrades = 0 }) →
    { pass, checks: [{id:'dd'|'sharpe'|'cagr'|'count', pass, detail}] }` — dd ≤ 20; sharpe > spyTrend.sharpe;
    cagr ≥ 0.8 × spyTrend.cagr (spyTrend.cagr ≤ 0 ise cagr ≥ spyTrend.cagr); `minTrades > 0` ise trades ≥ minTrades,
    değilse `detail: 'yetersiz veri'`.

- [ ] **Step 1: Failing testler:**
  - `selectSizingCandidate: bir dönemde %20'yi aşan ayar elenir, kalanlardan CAGR en yüksek seçilir`.
  - `selectSizingCandidate: hiçbiri sınırda değilse null`.
  - `evaluatePreExam: üç şart da sağlanırsa geçer; CAGR %79 ise kalır`.
  - `evaluatePreExam: minTrades 60, 59 işlem → geçmez, 'yetersiz veri'`.
- [ ] **Step 2–4:** FAIL → uygula → PASS.
- [ ] **Step 5: Commit** `feat: Proje C büyüklük seçimi ve ön sınav ölçütü`.

### Task 6: Koşucu, rapor ve kilitler

**Files:**
- Create: `scripts/exitSizingBenchmark.mjs`, `tests/exitSizingBenchmark.test.mjs`

**Interfaces:**
- Consumes: Task 1–5 dışa aktarımları; `discoverArchiveFiles`, `loadArchiveBars`, `readSymbolList`, `checkFinalLock`,
  `writeFinalLock`, `TUNE_MAX_TIME` (`scripts/archiveBenchmark.mjs`); `PERIOD_SETS`, `calcPeriodStats`,
  `clusterBootstrapAvgR` (`js/signalBacktest.js`); `TUNE_UNION_PERIOD`, `prepareSymbol` (`js/momentumBacktest.js`);
  `buyHoldEquity`, `calcEquityStats` (`js/baselineBacktest.js`).
- Produces: `parseExitSizingArgs(argv)`, `runExitSizingBenchmark(opts) → report`, `formatExitSizingMarkdown(report)`,
  `FORWARD_MIN_TRADES = 60`. CLI bayrakları: `--dir --split tune|pre|forward --symbols-file --exclude-file --min-bars
  --candidate --write-candidate --from --force-final --out --bootstrap --lock-dir`.

Akış:
- Yükleme ve hazırlık B koşucusu gibi (`tune`'da `TUNE_MAX_TIME` sonrası barlar okunmaz). Takvim = SPY bar zamanları.
- **tune:** 6 çıkış için `simulateStream` → `dropOverlaps`; `calcPeriodStats` (tune + birleşik), medyan tutma,
  ortalama `pctRet`; `clusterBootstrapAvgR` her ref (h10/h20/h45) için tune dönemleriyle ve ayrıca `TUNE_UNION_PERIOD`
  ile; `evaluateExitValue`. Seçilen çıkış varsa 20 ayarda `simulateSizedPortfolio` (2010-01-01 → 2022-12-31),
  dönem başına ve birleşik `calcEquityStats`; `selectSizingCandidate`. SPY al-tut ve SPY + 200 GO satırları her durumda.
  `--write-candidate` ve aday varsa aday dosyasını yazar (varsa üzerine yazmaz, hata verir).
- **pre:** aday dosyası zorunlu (`'Aday dosyası gerekli'`), kilit `1d-buyukluk-on` kontrolü; girişler 2023-01-01 →
  veri sonu; tek ayar; `evaluatePreExam` (minTrades 0); sonunda `writeFinalLock`.
- **forward:** `--from` zorunlu; girişler `from` →; `evaluatePreExam` `minTrades: FORWARD_MIN_TRADES`; kilit
  `1d-buyukluk-forward`.
- Rapor bölümleri: `Sonuç`, `Aşama 1 — Çıkış teşhisi` (tablo: çıkış, dönem başına işlem/kazanç oranı/R/%getiri,
  medyan gün, ref, fark GA, değer katıyor mu), `Aşama 2 — Pozisyon büyüklüğü` (20 satır: risk, slot, dönem DD'leri,
  birleşik CAGR/Sharpe, ortalama doluluk), `Karşılaştırma` (SPY al-tut, SPY + 200 GO), `Ön sınav nasıl koşulur`.
  Aşama 1 aday yoksa Aşama 2 bölümünde "koşulmadı: çıkış kuralı düz tutmaktan iyi değil".

- [ ] **Step 1: Failing testler** (B testindeki gibi sahte 25 hisse + SPY arşivi, `--bootstrap 50`):
  - `parseExitSizingArgs: geçersiz split hata verir`.
  - `tune: 6 çıkış satırı, SPY ve SPY + 200 GO satırı, 2023 sonrası işlem yok`.
  - `tune: Aşama 2 yalnız Aşama 1 çıkış seçtiyse koşar` → `(report.stage2 === null) === (report.stage1.selected === null)`;
    `stage2 === null` ise markdown 'koşulmadı' içerir.
  - `pre: aday dosyası yoksa 'Aday dosyası gerekli'; ikinci koşu kilit yüzünden hata verir`.
  - `forward: --from yoksa hata`.
  - `formatExitSizingMarkdown: bölüm başlıkları var`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Uygula; CLI'da `--out` verilirse `.md` ve `.json` yaz.
- [ ] **Step 4:** `node --test tests/exitSizingBenchmark.test.mjs` → PASS; `npm test`, `npm run lint`,
  `node scripts/bumpVersion.mjs --check` → yeşil.
- [ ] **Step 5: Commit** `feat: Proje C koşucusu ve rapor`.

### Task 7: Ayar koşusu (gerçek arşiv) ve gerekiyorsa ön sınav

- [ ] **Step 1:** `node scripts/exitSizingBenchmark.mjs --dir /tmp/claude-0/s/326746100886/scratchpad/final/1D --split tune
  --symbols-file benchmarks/ayar_seti_1d.txt --min-bars 600 --write-candidate --out benchmarks/buyukluk_ayar_1d_20261210`
  Expected: rapor yazılır; aday varsa `benchmarks/buyukluk_aday_1d.json`.
- [ ] **Step 2: Commit** rapor (+ aday) — `bench: Proje C ayar koşusu`.
- [ ] **Step 3 (yalnız aday varsa):** `--split pre --exclude-file benchmarks/ayar_seti_1d.txt --min-bars 600
  --candidate benchmarks/buyukluk_aday_1d.json --out benchmarks/buyukluk_on_sinav_1d_20261210` **bir kez**.
  Commit rapor + `benchmarks/.final-1d-buyukluk-on.lock` — `bench: Proje C ön sınav`.
- [ ] **Step 4:** `git push -u origin claude/youthful-tesla-erpjbe`.
