# Arama Önerileri ve Piyasa Isı Haritası — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Arama kutusuna Yahoo tabanlı öneri listesi ve seçili piyasanın endeks/sektör ısı haritası şeridini (1G/1H/1A) eklemek.

**Architecture:** Worker'a `/search` yolu ve `/spark` için `range` izni eklenir (ince vekil kalır). Uygulamada saf
modüller (`parseSearch`, `parseSparkSeries`, `js/heatmap.js`) hesabı yapar; `js/data/heatmapFeed.js` canlı fiyatı grafik
sıklığında, kıyas kapanışlarını günde bir kez çeker; iki yeni arayüz modülü (`searchSuggest`, `heatmapBar`) DOM'u kurar.

**Tech Stack:** Saf JS ES modülleri, `node:test`, Tailwind (derlenmiş), Cloudflare Worker.

**Spec:** `docs/superpowers/specs/2026-12-11-arama-isi-haritasi-design.md`

## Global Constraints

- Tüm göreli importlar ve `index.html` bağlantıları `?v=20261211a1` etiketini taşır; `node scripts/bumpVersion.mjs --check` geçmeli.
  Testler (`tests/*.test.mjs`) etiketsiz import eder (mevcut düzen).
- Yeni Tailwind sınıfı → `npm run build:css` ve `css/tailwind.css` commit edilir.
- Dış veri (öneri adı, sembol) DOM'a yalnızca `textContent` ile yazılır; `innerHTML` yok.
- Saf modüller DOM'a dokunmaz ve birim testlidir; yan etkili modüller bağımlılıklarını parametreyle alır.
- Worker değişikliği PR açıklamasında "Cloudflare'de yeniden yayınlanmalı" diye belirtilir. `SURUM = '2026-12-11b'`.
- Kullanıcıya görünen metinler Türkçe; commit mesajları Türkçe, attribution satırlarıyla biter.
- Kullanıcının e-posta adresi hiçbir dosyaya yazılmaz.
- Her görev sonunda `npm test` ve `npm run lint` yeşil.

## Review Focus

1. **Eski Worker:** `/search` 400 döner, `/spark?range=3mo` aralığı yok sayıp 1 günlük seri döner → öneriler sessizce
   kapalı, 1H/1A kutuları "—", şerit "1H/1A için Worker'ı güncelleyin" der; hiçbir yerde hata fırlatılıp şerit kırılmaz.
2. **Bugünün çubuğu kıyas olmamalı:** `range=3mo` serisinin son elemanı açık gündür; hafta sonu/tatilde son eleman
   önceki iş günüdür — 1H kıyası her durumda ≥7 takvim günü öncesine düşmeli.
3. **Hızlı yazma:** önceki arama yanıtı sonrakinden geç gelirse eski liste gösterilmemeli (iptal + sıra kontrolü).
4. **Sekme/dönem hızlı değişimi:** önceki piyasanın geç gelen verisi yeni piyasanın şeridine yazılmamalı.
5. **Kripto coini Binance'te yok/Binance erişilemez:** Yahoo `-USD` yedeği; o da yoksa kutu "—", şerit çökmez.

---

### Task 1: Worker — `/search` yolu ve `/spark` `range` izni

**Files:**
- Modify: `worker/index.js`
- Test: `tests/worker.test.mjs`

**Interfaces:**
- Produces: `GET /search?q=` → Yahoo `/v1/finance/search?q=<enc>&quotesCount=15&newsCount=0&listsCount=0&enableFuzzyQuery=false`
  (TTL 60). `GET /spark?symbols=…&range=1d|1mo|3mo` (varsayılan `1d`; `interval=1d` sabit; `1d` TTL 4, diğerleri 60).
  `/health` → `{ ok: true, surum: '2026-12-11b' }`.

- [ ] **Step 1: Failing testler** (`tests/worker.test.mjs`'e ekle; health testindeki beklenen sürümü `'2026-12-11b'` yap):
  - `'search geçerli sorguyu Yahoo aramasına iletir'`: `req('/search?q=thy')` → 200; `calls[0].url` şunu içerir:
    `'/v1/finance/search?q=thy&quotesCount=15&newsCount=0&listsCount=0&enableFuzzyQuery=false'` ve `query1` ile başlar.
  - `'search Türkçe harf ve boşluk kabul eder'`: `q='türk hava'` ve `q='s&p 500'` (URL'de `encodeURIComponent` ile) → 200;
    iletilen URL'de `q=` sonrası `encodeURIComponent(trimmed)`.
  - `'search geçersiz sorguyu reddeder'`: `''`, `'   '`, 41 karakter `'a'.repeat(41)`, `'<script>'`, `'a/b'` → 400, `calls.length === 0`.
  - `'spark range izin listesi'`: `range=3mo` → iletilen URL `&range=3mo&interval=1d`; range yok → `&range=1d&interval=1d`;
    `range=10y` → 400.
- [ ] **Step 2:** `npm test -- tests/worker.test.mjs` → yeni testler FAIL (400 "Bilinmeyen yol" / sürüm farkı).
- [ ] **Step 3: Uygula.** `searchPath(params)`: `q = (params.get('q')||'').trim()`; geçerlilik
  `/^[\p{L}\p{N} .&^'-]{1,40}$/u`; `sparkPath` `range` okur, izin listesi `['1d','1mo','3mo']`. Router'a `/search`.
  `SURUM='2026-12-11b'`. Dosya başındaki "Uçlar" yorumunu güncelle.
- [ ] **Step 4:** `npm test -- tests/worker.test.mjs` → PASS; `npm run lint` temiz.
- [ ] **Step 5: Commit** — `git commit -m "Worker: /search yolu ve spark range izni"` (+ attribution).

### Task 2: Yahoo ayrıştırıcıları — `parseSearch`, `parseSparkSeries`

**Files:**
- Modify: `js/data/yahoo.js`
- Create: `tests/fixtures/yahoo-search-thy.json`, `yahoo-search-sp500.json`, `yahoo-search-btc.json`,
  `yahoo-search-bist100.json`, `yahoo-search-garan.json`, `yahoo-spark-3mo.json`
- Test: `tests/yahoo.test.mjs`

**Interfaces:**
- Produces: `parseSearch(json) → Array<{ market: 'us'|'bist'|'crypto', symbol: string, ad: string, tur: string }>`
  (en çok 8, Yahoo sırası, tekrarsız). `parseSparkSeries(json) → { [yahooSym]: { t: number[], c: number[] } }`.

- [ ] **Step 1: Fixture'lar.** Gerçek yanıtları indir (curl, Chrome User-Agent, `quotesCount=15&newsCount=0&listsCount=0&enableFuzzyQuery=false`;
  sorgular `thy`, `s%26p%20500`, `btc`, `bist%20100`, `garan`); her sonuçta yalnız `symbol exchange quoteType shortname longname`
  alanlarını bırak (`quotes` dizisi). `spark?symbols=XLK,XU100.IS,BTC-USD&range=3mo&interval=1d` yanıtını olduğu gibi kaydet.
- [ ] **Step 2: Failing testler:**
  - `'parseSearch piyasaları eşler ve desteklenmeyenleri atar'`: thy → ilk BIST öğesi `{market:'bist', symbol:'THYAO'}`;
    `TKA.DE`, `TKAMY` (PNK) yok. sp500 → `{market:'us', symbol:'^GSPC'}`, `SPY`, `^SPX` var; `ES=F` yok.
    btc → `{market:'crypto', symbol:'BTC'}` var; `BTC=F`, `.TO` yok. bist100 → `XU100` var; `XU100_CFNNTLUS` yok.
    garan → `GARAN` var; `TKGBY` (OQX), `.F`, `.SN` yok.
  - `'parseSearch en çok 8 ve tekrarsız'`: 12 geçerli ABD sonucu + bir tekrar içeren elle kurulmuş json → uzunluk 8, tekrar yok.
  - `'parseSearch BIST varantlarını atar'`: `{symbol:'XYZ1V.IS', exchange:'IST', quoteType:'WARRANT'}` → yok.
  - `'parseSearch ad yoksa sembolü kullanır, bozuk girdide boş dizi'`: `parseSearch(null)` → `[]`.
  - `'parseSparkSeries t/c dizileri, null kapanış atılır'`: fixture → `XLK.t.length === XLK.c.length > 50`;
    elle kurulmuş `{close:[1,null,3]}` → `c` `[1,3]`, `t` 2 eleman.
- [ ] **Step 3:** `npm test -- tests/yahoo.test.mjs` → FAIL (export yok).
- [ ] **Step 4: Uygula.** Eşleme kuralları spec'teki gibi: `quoteType==='CRYPTOCURRENCY'` ve `-USD` sonu → crypto;
  `exchange==='IST'` ve `quoteType∈{EQUITY,INDEX,ETF}` → bist; `exchange∈{NMS,NGM,NCM,NYQ,ASE,PCX,BTS}` ya da
  (`quoteType==='INDEX'` ve sembol `^` ile başlıyor) → us; sonra kısa sembol `normalizeSymbol(market, ham)` (BIST `.IS`,
  kripto `-USD` zaten temizlenir) null değilse kabul. `ad = (shortname||longname||symbol).trim()`, 40 karakterde kırp.
- [ ] **Step 5:** PASS; lint.
- [ ] **Step 6: Commit** — `"Yahoo arama ve seri ayrıştırıcıları"`.

### Task 3: Worker istemcisi — `search`, `sparkSeries`

**Files:**
- Modify: `js/data/workerClient.js`
- Test: `tests/workerClient.test.mjs`

**Interfaces:**
- Consumes: Task 2 `parseSearch`, `parseSparkSeries`.
- Produces: `worker.search(q: string, signal?) → Promise<ReturnType<parseSearch>>` (istek `/search?q=${encodeURIComponent(q)}`);
  `worker.sparkSeries(yahooSyms: string[], range: '1mo'|'3mo') → Promise<{[sym]:{t,c}}>` (20'lik parçalar,
  `allSettled`, hepsi düşerse ilk hata; boş dizi → `{}`). Hatalar mevcut `DataError` kodlarıyla.

- [ ] **Step 1: Failing testler:** `'search URL ve ayrıştırma'` (fetchFn URL'i `${BASE}/search?q=t%C3%BCrk` için kontrol,
  thy fixture'ı döndür → ilk BIST öğesi THYAO); `'search signal iletir'` (verilen signal abort edilince fetch'e gelen signal
  aborted); `'sparkSeries range parametresi ve parçalar'` (25 sembol → 2 istek, URL'de `&range=3mo`); `'worker yokken
  search ve sparkSeries worker-yok'`.
- [ ] **Step 2:** FAIL. **Step 3:** Uygula (`spark` parça mantığını ortak bir iç yardımcıya taşı). **Step 4:** PASS, lint.
- [ ] **Step 5: Commit** — `"Worker istemcisi: search ve sparkSeries"`.

### Task 4: Saf ısı haritası modülü + `heatPeriod` tercihi

**Files:**
- Create: `js/heatmap.js`
- Modify: `js/prefs.js`
- Test: `tests/heatmap.test.mjs`, `tests/prefs.test.mjs`

**Interfaces:**
- Produces (`js/heatmap.js`):
  - `HEAT_PERIODS = ['1d','1w','1m']`, `PERIOD_LABELS = {'1d':'1G','1w':'1H','1m':'1A'}`.
  - `HEAT_TZ = { us: 'America/New_York', bist: 'Europe/Istanbul', crypto: 'UTC' }`.
  - `HEATMAP_SETS[market] → Array<{ symbol, etiket, grup: 'endeks'|'sektor' }>` — spec'teki listeler, aynı sırada
    (ABD 16, BIST 18, kripto 10; kripto `grup:'sektor'` değil `'coin'`).
  - `shiftDate(ymd: 'YYYY-MM-DD', period: '1w'|'1m') → 'YYYY-MM-DD'` (1w: −7 gün; 1m: −1 ay, ay sonu sınırlanır).
  - `referenceClose(series: {t:number[],c:number[]}|undefined, now: Date, tz: string, period) → number|null`:
    `today = localTime(now,tz).ymd`, `target = shiftDate(today, period)`; serinin ilk çubuğunun tarihi `> target` ise null
    (seri yetersiz — eski Worker); aksi hâlde tarihi `<= target` olan son çubuğun kapanışı.
  - `changeFor(period, quote: {fiyat, degisim}|undefined, ref: number|null) → number|null`:
    `'1d'` → `quote?.degisim ?? null`; diğer → `quote && ref ? quote.fiyat / ref - 1 : null`.
  - `heatLevel(degisim: number|null, period) → null | -4..4`: null → null; `|d| < 0.001` → 0; eşik `T = {1d:.03, 1w:.06, 1m:.12}`;
    seviye = `min(4, ceil(|d| / (T/4) − 1e-9))`, işaretli (ε kayan nokta için).
- Produces (`js/prefs.js`): `DEFAULT_PREFS.heatPeriod = '1d'`; `parsePrefs` `HEAT_PERIODS` dışını varsayılana çevirir;
  `serializePrefs` alanı yazar. (`prefs.js` `heatmap.js`'ten `HEAT_PERIODS` import eder.)

- [ ] **Step 1: Failing testler** (`tests/heatmap.test.mjs`):
  - `shiftDate`: `('2026-12-11','1w')→'2026-12-04'`, `('2026-03-31','1m')→'2026-02-28'`, `('2028-03-31','1m')→'2028-02-29'`,
    `('2026-01-15','1m')→'2025-12-15'`.
  - `referenceClose` — seri: `t` = NY'de 09:30 açılışlı iş günleri `2026-11-02 … 2026-12-11` (hafta sonları yok),
    `c[i] = i+1`. `now = 2026-12-11T18:00Z`: 1w → `2026-12-04` çubuğunun kapanışı. `now = 2026-12-13T18:00Z` (Pazar):
    1w hedef `2026-12-06` (Cumartesi) → `2026-12-04` kapanışı. 1m (`now`=12-11) hedef `2026-11-11` → o günün kapanışı.
    Bugünün çubuğu (12-11) 1w için asla seçilmez. Tek çubuklu (yalnız bugün) seri → null. `undefined` → null.
  - `referenceClose` kripto UTC: günlük `t` = UTC 00:00; `now=2026-12-11T01:00Z`, tz `'UTC'`, 1w → `2026-12-04` kapanışı.
  - `changeFor`: `('1d',{fiyat:110,degisim:0.1},null)→0.1`; `('1w',{fiyat:110},100)≈0.1`; `('1w',{fiyat:110},null)→null`.
  - `heatLevel`: `(null)→null`, `(0.0005,'1d')→0`, `(0.0075,'1d')→1`, `(0.0076,'1d')→2`, `(0.03,'1d')→4`, `(0.2,'1d')→4`,
    `(-0.045,'1w')→-3`, `(0.12,'1m')→4`.
  - `HEATMAP_SETS`: uzunluklar 16/18/10; her sembol `normalizeSymbol(market, symbol)` ile aynen döner.
  - `tests/prefs.test.mjs`: `parsePrefs('{"heatPeriod":"1w"}').heatPeriod === '1w'`, `'5y'` → `'1d'`, serialize/parse gidiş-dönüş.
- [ ] **Step 2:** FAIL. **Step 3:** Uygula (`localTime` `js/session.js`'ten; tarihleri UTC `Date` ile kaydır).
  **Step 4:** PASS, lint, `bumpVersion --check`.
- [ ] **Step 5: Commit** — `"Isı haritası hesap modülü ve dönem tercihi"`.

### Task 5: `heatmapFeed` veri modülü

**Files:**
- Create: `js/data/heatmapFeed.js`
- Test: `tests/heatmapFeed.test.mjs`

**Interfaces:**
- Consumes: `worker.spark`, `worker.sparkSeries` (Task 3); `binance.isListed`, `binance.ticker24h`,
  `binance.klines(pair,'1d',{limit:40})` (mevcut; çubuk `{t (sn), c}`); Task 4 `HEATMAP_SETS`, `HEAT_TZ`,
  `referenceClose`, `changeFor`; `toYahooSymbol`, `toBinanceSymbol`; `refreshMs`, `sourceLabel` (`timeframes.js`).
- Produces: `createHeatmapFeed({ worker, binance, now = () => new Date(), timers, isHidden = () => false, onData })`
  → `{ setMarket(market), setPeriod(period), refresh(), stop() }`. `onData(view)`:
  ```
  { market, period,
    items: [{ symbol, etiket, grup, fiyat: number|null, degisim: number|null }],   // HEATMAP_SETS sırası
    kaynak: 'yahoo'|'binance', etiket: string /* sourceLabel */, guncelleme: Date|null,
    hata: null|'worker-yok'|'ag'|'http', kiyasEksik: boolean /* 1H/1A seçili ve hiçbir kutuda kıyas yok, ama fiyat var */ }
  ```
  - Aralık: `refreshMs(market, 'yahoo', now(), { live: false })` (kripto → 5000, ABD 5000/60000, BIST 15000/60000).
  - Canlı fiyat: hisse → `worker.spark(yahooSyms)`; kripto → `isListed` olanlar `ticker24h`, diğerleri (ya da ticker hatasında
    hepsi) `worker.spark('-USD')`. `kaynak` kriptoda en az bir coin Binance'ten geldiyse `'binance'`.
  - Kıyas: `period !== '1d'` iken `refs[market]` yoksa ya da `refs[market].gun !== localTime(now(), HEAT_TZ[market]).ymd`
    ise çekilir: hisse → `worker.sparkSeries(yahooSyms,'3mo')`; kripto → listedeki coinler için `binance.klines` (paralel),
    olmayanlar/hata → `worker.sparkSeries('-USD','3mo')`. Kıyas çekimi hata verirse `refs` yazılmaz, sonraki turda yeniden.
  - Eski yanıt koruması: her `setMarket`/`setPeriod`/`refresh` `gen`'i artırır; `my !== gen` olan sonuç atılır.
  - Gizli sekmede zamanlayıcı kurulmaz; `refresh()` çağrısı (app, `visibilitychange`'de) yeniden başlatır.
  - Worker yokken hisse piyasası: `hata:'worker-yok'`, `items` fiyatsız; zamanlayıcı yine kurulur (Worker sonradan ayarlanabilir).

- [ ] **Step 1: Failing testler** (`quotes.test.mjs`'teki `fakeTimers` ve sahte istemci düzeniyle):
  - `'us: spark tek istek, 1G değişimi, 5 sn aralık'` (`now` = ABD seans içi `2026-12-11T15:00Z`): `spark` çağrısı 16 sembol,
    `^GSPC` dahil; `onData.items[0].degisim` sahte değer; `timers.pending()[0].ms === 5000`; `sparkSeries` hiç çağrılmaz.
  - `'bist kapalıyken 60 sn'` (`now`=`2026-12-12T16:00Z` Cumartesi) → `ms === 60000`; semboller `XU100.IS` biçiminde.
  - `'1H seçilince kıyas bir kez çekilir, aynı gün tekrar çekilmez'`: `setPeriod('1w')` → `sparkSeries` 1 çağrı `'3mo'`;
    iki `refresh` daha → hâlâ 1; `now` ertesi güne ilerletilince → 2.
  - `'1H değişimi kıyastan hesaplanır'`: seri + fiyat → `degisim ≈ fiyat/ref − 1`.
  - `'eski Worker: kısa seri → kiyasEksik true, degisim null'`: `sparkSeries` yalnız bugünü döndürür.
  - `'kripto: listedekiler ticker24h, olmayan Yahoo -USD'`: `isListed` `'TRXUSDT'` için false → `spark(['TRX-USD'])`;
    `kaynak==='binance'`; aralık 5000.
  - `'kripto kıyası Binance günlük mumlarından'`: `klines` 9 çağrı `('…USDT','1d',{limit:40})`, TRX için `sparkSeries`.
  - `'piyasa hızlı değişince geç gelen eski yanıt atılır'`: ilk `spark` elle çözülen promise; `setMarket('bist')` sonrası
    çözülünce `onData` `market:'us'` ile çağrılmaz.
  - `'worker yokken hisse: hata worker-yok, şerit fiyatsız'` (`spark` `DataError('worker-yok')` fırlatır).
  - `'gizliyken zamanlayıcı kurulmaz'`; `'stop sonrası onData yok, zamanlayıcı yok'`.
- [ ] **Step 2:** FAIL. **Step 3:** Uygula. **Step 4:** PASS, lint, `bumpVersion --check`.
- [ ] **Step 5: Commit** — `"Isı haritası veri akışı"`.

### Task 6: Arama önerileri arayüzü

**Files:**
- Create: `js/ui/searchSuggest.js`
- Modify: `index.html` (form `relative`; `#symbolInput`'a `role="combobox" aria-autocomplete="list" aria-controls="suggestList" aria-expanded="false"`;
  altına `<ul id="suggestList" role="listbox" class="hidden absolute …">`), `js/app.js`, `css/tailwind.css`
- Test: yok (DOM); Task 8 Playwright kontrolü.

**Interfaces:**
- Consumes: `worker.search` (Task 3), `openSymbol(market, symbol)` (`js/app.js`).
- Produces: `bindSearchSuggest({ input, list, search: (q, signal) => Promise<items>, onPick: item => void, delayMs = 250 })`
  → `{ close() }`.
  - Girdi olayında: zamanlayıcıyı sıfırla, önceki `AbortController`'ı iptal et; boş metin → kapat. 250 ms sonra
    `search(q, signal)`; yanıt gelince `q` hâlâ güncel girdi değilse at.
  - Hata (worker-yok, 400, ağ) → liste kapalı kalır, konsola hata yazılmaz.
  - Boş sonuç → tek satır "Eşleşme yok" (seçilemez).
  - Satır: piyasa rozeti (ABD/BIST/KRİPTO, `watchlistBar` rozet renkleri; ABD için `bg-sky-500/20 text-sky-300`) +
    sembol (mono, kalın) + ad (gri, kırpılmış). Hepsi `textContent`.
  - Klavye: ↓/↑ etkin satırı değiştirir (`aria-activedescendant`, vurgulu arka plan); Enter etkin satır varsa
    `preventDefault` + `onPick`; yoksa form'un mevcut submit'i çalışır; Esc kapatır. `mousedown` ile seçim (blur'dan önce);
    odak dışı tıklama/blur → kapat.
- `js/app.js`: `bindSearchSuggest({ input: $('symbolInput'), list: $('suggestList'), search: (q, s) => worker.search(q, s),
  onPick: it => openSymbol(it.market, it.symbol) })`; form submit'te listeyi kapat.

- [ ] **Step 1:** Uygula; `npm run build:css`.
- [ ] **Step 2:** `npm test`, `npm run lint`, `node scripts/bumpVersion.mjs --check` → yeşil.
- [ ] **Step 3: Commit** — `"Arama önerileri listesi"`.

### Task 7: Isı haritası şeridi arayüzü

**Files:**
- Create: `js/ui/heatmapBar.js`
- Modify: `index.html` (favoriler satırından sonra, `</header>` öncesi: `<div id="heatmapBar">` — içinde dönem
  düğmeleri `[data-heat-period]`, `#heatTiles`, `#heatSource`), `js/app.js`, `css/tailwind.css`
- Test: yok (DOM); Task 8.

**Interfaces:**
- Consumes: Task 4 `PERIOD_LABELS`, `heatLevel`; Task 5 `createHeatmapFeed`; `formatChange`, `formatPrice`; `openSymbol`; `workerModal.open`.
- Produces: `renderHeatmap(view)`, `renderHeatPeriod(period)`, `bindHeatmap({ onPeriod(period), onPick(market, symbol), onWorker() })`.
  - Gruplar: "Endeksler" | "Sektörler" (kripto: "Büyük coinler"); grup başlığı küçük gri metin.
  - Kutu: `button`, eşit genişlik (~ `w-[88px]`), etiket + yüzde; `title` = `SEMBOL · fiyat · dönem açıklaması`
    (kripto 1G: "son 24 saat").
  - Renk tablosu (Tailwind sınıfları dosyada sabit yazılır, derleyici görsün): seviye +1..+4 → `bg-emerald-900/60`,
    `bg-emerald-800/70`, `bg-emerald-700/80`, `bg-emerald-600`; −1..−4 → aynı tonlarda `rose`; 0 → `bg-slate-700/50`;
    null → `bg-card text-slate-500` ve yüzde "—".
  - Sağ uç: `view.etiket` + `formatClock(guncelleme, TZ.ist)`; `kiyasEksik` → amber "1H/1A için Worker'ı güncelleyin".
  - `hata === 'worker-yok'` → kutular yerine "Endeks verisi için Worker'ı ayarlayın" + `Worker Ayarla` düğmesi (`onWorker`).
  - Dar ekranda kutu satırı `overflow-x-auto`, `sm:` üstünde `flex-wrap`.
- `js/app.js`: `heat = createHeatmapFeed({ worker, binance, timers, isHidden, onData: renderHeatmap })`;
  başlangıçta `heat.setPeriod(state.prefs.heatPeriod)` + `heat.setMarket(state.viewMarket)`;
  `onMarket` içinde `heat.setMarket(id)`; `openSymbol` sekmeyi değiştirdiğinde de `heat.setMarket(market)`;
  dönem düğmesi → `setPrefs({ heatPeriod })` + `heat.setPeriod(p)`; `visibilitychange` görünür → `heat.refresh()`;
  Worker kaydedilince `heat.refresh()`.

- [ ] **Step 1:** Uygula; `npm run build:css`.
- [ ] **Step 2:** `npm test`, `npm run lint`, `bumpVersion --check` → yeşil.
- [ ] **Step 3: Commit** — `"Piyasa ısı haritası şeridi"`.

### Task 8: Belgeler ve uçtan uca kontrol

**Files:**
- Modify: `CLAUDE.md` (modül listesine `js/heatmap.js`, `js/data/heatmapFeed.js`, `js/ui/searchSuggest.js`, `js/ui/heatmapBar.js`;
  Worker uçları `/search` ve `spark range`).
- Scratch (repoya girmez): Playwright betiği, ekran görüntüleri scratchpad'de.

- [ ] **Step 1:** Playwright (sahte veri, `page.route` ile Worker ve Binance yanıtları; desen `^https:\/\/[^/]*binance` gibi
  dar tutulur) ile kontrol et ve her birinin çıktısını oku:
  - ABD sekmesinde şerit 16 kutu, iki grup; BIST'e geçince 18 kutu ve `XU100` etiketi "BIST 100"; kriptoda 10 kutu.
  - 1H'ye basınca `sparkSeries` isteği (`range=3mo`) bir kez gider; kutu yüzdeleri değişir; sayfa yenilenince 1H seçili kalır.
  - Kutuya tıklayınca grafik başlığı o sembol olur.
  - "thy" yazınca 250 ms sonra liste; ↓ + Enter → BIST sekmesine geçer, THYAO açılır; Esc kapatır.
  - Worker URL'i silinince ABD şeridinde Worker Ayarla mesajı; kripto şeridi Binance'le dolu.
  - Eski Worker benzetimi (`/search` 400, `range=3mo` → 1 günlük seri): öneri listesi açılmaz, 1H'de amber uyarı.
  - `pageerror` yok; 320 px genişlikte şerit yatay kayar, üst bar taşmaz.
- [ ] **Step 2:** `npm test`, `npm run lint`, `bumpVersion --check`, `npm run build:css` sonrası `git diff --exit-code css/tailwind.css`.
- [ ] **Step 3: Commit** — `"Belgeler: arama ve ısı haritası modülleri"`.
