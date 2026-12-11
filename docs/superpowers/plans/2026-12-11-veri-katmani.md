# Veri Katmanı ve Mum Grafiği — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ana sayfaya gerçek veri bağlamak: yeni ince Worker (Yahoo vekili), ABD/BIST/kripto mum verisi ve yenileme,
Binance öncelikli kripto, lightweight-charts mum grafiği, favori çiplerinde fiyat/değişim, Worker Ayarla penceresi.

**Architecture:** Worker yalnızca iki Yahoo yolunu vekiller (doğrulama, Origin, UA, kısa önbellek). Uygulamada saf
modüller (ayrıştırma, ızgaraya oturtma, 4H toplama, birleştirme, zaman dilimi planı, biçim) birim testli; etkili
modüller (Worker/Binance istemcileri, `feed`, `quotes`) bağımlılıkları parametre olarak alır, böylece Node'da sahte
`fetch`/zamanlayıcıyla test edilir. Arayüz `app.js`'te bağlanır.

**Tech Stack:** Saf JS ES modülleri, `node:test`, ESLint 9, Tailwind 3.4.17 (derlenmiş), lightweight-charts 5.4.0 (repoda), Cloudflare Workers (modül sözdizimi).

**Spec:** `docs/superpowers/specs/2026-12-11-veri-katmani-design.md`

## Global Constraints

- Tüm göreli importlar ve `index.html` bağlantıları `?v=20261211a1` taşır; `node scripts/bumpVersion.mjs --check` geçmeli.
- Yeni Tailwind sınıfı kullanıldıysa `npm run build:css` ve `css/tailwind.css` commit edilir.
- Dış veri (sembol, hata metni, Yahoo/Binance alanları) DOM'a yalnızca `textContent`/`createElement` ile girer; `innerHTML` yok.
- Kullanıcının e-posta adresi hiçbir dosyada, testte, commit'te yer almaz.
- Saf modüller DOM'a ve ağa dokunmaz.
- Commit mesajları Türkçe; her commit sonunda oturumun atıf satırları.
- Yenileme: ABD seans içi (ön/açık/sonra) 5000 ms, kapalı 60000 ms; BIST 09:30–18:10 İST hafta içi 15000 ms, diğer 60000 ms; kripto Binance canlı akış (akış yoksa 5000 ms REST), Yahoo yedeği 5000 ms; favoriler 15000 ms (hiç piyasa aktif değil ve listede kripto yoksa 60000 ms). Gizli sekmede yoklama durur.
- Geçmiş: 1H 1 yıl, 4H 2 yıl, 1D 10 yıl, 1W tümü. İlk görünüm: 1H 30 gün, 4H 90 gün, 1D 182 gün, 1W 1095 gün.
- Worker URL anahtarı `fa_worker_url_v1`, yalnızca `https://`, varsayılan URL yok.
- Binance REST uçları sırası: `https://api.binance.com` → `https://data-api.binance.vision`; WS: `wss://stream.binance.com:9443/ws` → `wss://data-stream.binance.vision/ws`.

## Ortak veri biçimleri

- **Bar**: `{ t: number /* UTC, saniye, mum başlangıcı */, o, h, l, c, v: number }`, `t`'ye göre artan, tekrarsız.
- **Quote**: `{ fiyat: number, oncekiKapanis: number|null, degisim: number|null /* oran: 0.0125 = %1,25 */, zaman: number }`.
- **Kaynak**: `'yahoo' | 'binance'`.
- **Hata kodları** (`err.kod`): `'worker-yok' | 'bulunamadi' | 'ag' | 'http'`.

## Review Focus

1. Sembol hızla değiştirilince (NVDA → THYAO → BTC) eski isteklerin geç yanıtı grafiği/başlığı ezmemeli → Task 8 testi `eski open yanıtı yok sayılır`.
2. Uyku/sekme gizliyken saatlerce bekleyip geri dönünce grafik delikli kalmamalı; ilk iş bir kuyruk çekmek → Task 8 testi `wake kuyruk çeker`.
3. Worker kapalı/yanlış URL iken kripto yine çalışmalı, hisse ise açık bir "Worker'ı ayarlayın" mesajı göstermeli → Task 8 testi `worker yokken kripto binance ile açılır`.
4. Listede Binance'te olmayan bir coin (ör. Yahoo'da olan ama USDT çifti olmayan) tüm kripto fiyatlarını bozmamalı → Task 8 testi `liste dışı coin ticker isteğine girmez`.
5. 0,00001 gibi çok küçük fiyatlar grafikte ve çipte 0 görünmemeli → Task 1 testi `küçük fiyat anlamlı basamak`, Task 9 hassasiyet seçimi.

---

### Task 1: Türkçe sayı biçimi (`js/format.js`)

**Files:**
- Create: `js/format.js`
- Test: `tests/format.test.mjs`

**Interfaces:**
- Produces: `formatPrice(n: number): string`, `pricePrecision(n: number): number`, `formatChange(oran: number|null): { metin: string, yon: 'yukari'|'asagi'|'notr' }`

- [ ] **Step 1: Testleri yaz**

```js
test('fiyat binlik nokta, ondalık virgül', () => {
    assert.equal(formatPrice(1234.5), '1.234,50');
    assert.equal(formatPrice(46297.03), '46.297,03');
    assert.equal(formatPrice(3.2), '3,20');
});
test('küçük fiyat anlamlı basamak', () => {
    assert.equal(formatPrice(0.5432), '0,5432');
    assert.equal(formatPrice(0.00001234), '0,00001234');
    assert.equal(pricePrecision(0.00001234), 8);
    assert.equal(pricePrecision(0.5432), 4);
    assert.equal(pricePrecision(12), 2);
});
test('geçersiz fiyat tire', () => { assert.equal(formatPrice(NaN), '—'); assert.equal(formatPrice(null), '—'); });
test('değişim işaretli yüzde', () => {
    assert.deepEqual(formatChange(0.0125), { metin: '+1,25%', yon: 'yukari' });
    assert.deepEqual(formatChange(-0.0347), { metin: '−3,47%', yon: 'asagi' });
    assert.deepEqual(formatChange(0), { metin: '0,00%', yon: 'notr' });
    assert.deepEqual(formatChange(null), { metin: '—', yon: 'notr' });
});
```

- [ ] **Step 2:** `node --test tests/format.test.mjs` → FAIL (modül yok).
- [ ] **Step 3:** Uygula. `pricePrecision`: ≥1 → 2; <1 → ilk anlamlı basamaktan sonra 4 anlamlı basamak, en az 4, en çok 8. `formatPrice` `Intl.NumberFormat('tr-TR', {minimumFractionDigits: p, maximumFractionDigits: p})`. Eksi işareti `−` (U+2212).
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5:** Commit `Türkçe fiyat ve değişim biçimi`.

---

### Task 2: Yahoo ayrıştırma ve ızgaraya oturtma (`js/data/yahoo.js`)

**Files:**
- Create: `js/data/yahoo.js`, `tests/fixtures/yahoo-thyao-60m.json`, `tests/fixtures/yahoo-spy-60m.json`, `tests/fixtures/yahoo-nvda-1wk.json`, `tests/fixtures/yahoo-spark.json`
- Modify: `js/session.js` (yeni dışa aktarım)
- Test: `tests/yahoo.test.mjs`, `tests/session.test.mjs`

**Interfaces:**
- Produces: `parseChart(json, interval: '60m'|'1d'|'1wk'): { bars: Bar[], meta: { symbol, currency, tz: string, regularStart: number|null, fiyat: number|null } }`; `parseSpark(json): Record<yahooSembol, Quote>`; `session.js` → `localTime(date: Date, tz: string): { weekday: 'Mon'..'Sun', min: number, ymd: 'YYYY-MM-DD' }`.

- [ ] **Step 1: Fixture'ları gerçek yanıttan üret.** `curl -A "Mozilla/5.0"` ile `THYAO.IS` `interval=60m&range=5d`, `SPY` `60m&range=5d`, `NVDA` `1wk&range=1mo`, spark `NVDA,THYAO.IS,BTC-USD&range=1d&interval=1d`. Gün içi fixture'larda son 2 işlem gününü bırak, `meta`'dan yalnızca `symbol, currency, exchangeTimezoneName, regularMarketPrice, currentTradingPeriod` kalsın. Fixture'ın son satırının gerçekten ızgara dışı olduğunu doğrula (değilse elle bir ızgara dışı son satır ekle: örn. `11:11:28`, hacim 0).
- [ ] **Step 2: Testleri yaz** — `localTime` (New York yaz/kış, `ymd`); `parseChart`:
  - null OHLC satırı atılır; çıktı artan ve tekrarsız.
  - THYAO 60m: tüm `t`'ler o günün ilk mumundan tam saat katı uzaklıkta; ızgara dışı son satır önceki saat kovasıyla birleşir (`o` ilk, `h`=max, `l`=min, `c` son, `v` toplam).
  - SPY 60m: 16:00 NY satırı ayrı mum olmaz, 15:30 mumuyla birleşir.
  - NVDA 1wk: son satırın `t`'si o haftanın Pazartesi'sine (NY) düşen kovaya birleşir; tüm `t`'ler Pazartesi.
  - Bozuk girdi (`null`, `{}`, `{chart:{result:null}}`) → `{bars: [], meta: {...null'lar}}`, hata fırlatmaz.
  - `parseSpark`: `BTC-USD` → `fiyat 46297.03`, `oncekiKapanis 46875.61`, `degisim ≈ -0.01234`; eksik sembol sonuçta yok.
- [ ] **Step 3:** Test → FAIL.
- [ ] **Step 4: Uygula.** Kova kuralı: `60m` → piyasa saat diliminde her günün ilk satırı çapa, `kova = çapa + floor((t-çapa)/3600)*3600`; ancak `meta.tz` UTC ya da kripto (`exchangeTimezoneName === 'UTC'`) ise `floor(t/3600)*3600`. `1d` → `localTime(...).ymd` aynı olanlar tek kova, `t` = kovanın ilk satırı. `1wk` → ymd'nin Pazartesi'si aynı olanlar tek kova, `t` = kovanın ilk satırı. `localTime` `session.js`'teki `partsOf`'u kullanır (yeni `Intl` formatlayıcı + `year/month/day`).
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6:** Commit `Yahoo mum ve spark ayrıştırma, ızgaraya oturtma`.

---

### Task 3: Mum işlemleri (`js/data/candles.js`)

**Files:**
- Create: `js/data/candles.js`
- Test: `tests/candles.test.mjs`

**Interfaces:**
- Consumes: `localTime` (Task 2).
- Produces: `aggregate4h(bars: Bar[], { tz: string, crypto: boolean }): Bar[]`; `mergeTail(bars: Bar[], tail: Bar[]): Bar[]` (yeni dizi); `toChartTime(t: number, tf: '1h'|'4h'|'1d'|'1w', tz: string): number|string`.

- [ ] **Step 1: Testleri yaz**
  - `aggregate4h` ABD: bir günün 7 mumu (09:30…15:30 NY) → 2 demet: 09:30 (4 mum) ve 13:30 (3 mum); OHLCV kuralı.
  - BIST: 09:30…17:30 İST 9 mum → 3 demet 09:30, 13:30, 17:30 (veriden türetilir; gün başına 4'erli).
  - Kripto: `floor(t/14400)*14400` demetleri.
  - Yaz saati geçiş haftası (2026-03-06 → 2026-03-09 NY) için demet başları yine 09:30 yerel.
  - `mergeTail`: aynı `t` değiştirilir; yeni `t` eklenir; boş kuyruk aynı içerik; kuyruktaki en eski `t`'den eski mumlar korunur; girdi dizisi değişmez.
  - `toChartTime`: `1h` NY yaz saatinde `t + (-4*3600)`; `1d` → `'2026-12-10'` (piyasa saat diliminde); `1w` aynı biçim.
- [ ] **Step 2:** FAIL → **Step 3:** uygula (gün içi kaydırma `Intl` ile o andaki ofset; günlük/haftalık `localTime(...).ymd`) → **Step 4:** PASS.
- [ ] **Step 5:** Commit `4 saatlik toplama, kuyruk birleştirme, grafik zamanı`.

---

### Task 4: Binance ayrıştırma (`js/data/binance.js`)

**Files:**
- Create: `js/data/binance.js`, `tests/fixtures/binance-klines.json`, `tests/fixtures/binance-ticker24h.json`
- Test: `tests/binance.test.mjs`

**Interfaces:**
- Produces: `toBinanceSymbol(sym: string): string` (`'BTC'` → `'BTCUSDT'`); `streamName(pair: string, interval: string): string` (`'btcusdt@kline_1h'`); `BINANCE_INTERVAL = {'1h':'1h','4h':'4h','1d':'1d','1w':'1w'}`; `parseKlines(arr): Bar[]` (ms → s, dizgiler → sayı); `parseKlineMessage(msg): { bar: Bar, kapandi: boolean } | null`; `parseTicker24h(arr): Record<pair, Quote>` (`degisim = priceChangePercent/100`, `oncekiKapanis = prevClosePrice`); `planKlineRequests(startMs: number, endMs: number, interval: string): { startTime: number, endTime: number, limit: 1000 }[]`.

- [ ] **Step 1:** Fixture'ları `data-api.binance.vision`'dan al (klines 3 satır, ticker 2 sembol).
- [ ] **Step 2: Testleri yaz** — dönüşümler; bozuk mesaj → `null`; `planKlineRequests(0, 1000*3600e3 + 1, '1h')` → 2 istek, sayfalar boşluksuz ve örtüşmesiz; `365` gün 1h → 9 istek.
- [ ] **Step 3:** FAIL → uygula → PASS.
- [ ] **Step 4:** Commit `Binance mum ve ticker ayrıştırma`.

---

### Task 5: Zaman dilimi planı ve yenileme (`js/data/timeframes.js`)

**Files:**
- Create: `js/data/timeframes.js`
- Test: `tests/timeframes.test.mjs`

**Interfaces:**
- Consumes: `getSessionStatus`, `localTime`, `TZ` (session.js).
- Produces:
  - `marketTz(market): string` (us → NY, bist/crypto → İstanbul).
  - `historyPlan(source, tf)`: yahoo → `{interval:'60m',range:'1y',aggregate:false}` (1h), `{interval:'60m',range:'2y',aggregate:true}` (4h), `{interval:'1d',range:'10y'}`, `{interval:'1wk',range:'max'}`; binance → `{interval, days: 365|730|3650|null}`.
  - `tailPlan(source, tf)`: yahoo → 1h `{interval:'60m',range:'1d'}`, 4h `{interval:'60m',range:'5d',aggregate:true}`, 1d `{interval:'1d',range:'5d'}`, 1w `{interval:'1wk',range:'1mo'}`; binance → `{interval, limit: 3}`.
  - `refreshMs(market, source, now: Date, { live: boolean }): number|null` — `null` yalnızca binance + live.
  - `quotesRefreshMs(markets: string[], now): number`.
  - `initialRangeDays(tf): number`.
  - `sourceLabel({ market, source, ms, live, closed }): string` → `'Binance · canlı'`, `'Binance · 5 sn'`, `'Yahoo · 5 sn'`, `'Yahoo · 15 sn · ~15 dk gecikmeli'`, `'Yahoo · 1 dk · piyasa kapalı'`.
- [ ] **Step 1: Testleri yaz** — Global Constraints'teki her yenileme satırı için bir tarih (ör. ABD Salı 05:00 NY → 5000; Cumartesi → 60000; BIST Salı 09:35 İST → 15000; 18:15 → 60000); her etiket; plan tabloları.
- [ ] **Step 2:** FAIL → uygula → PASS. → **Step 3:** Commit `Zaman dilimi planı ve yenileme aralıkları`.

---

### Task 6: Worker (`worker/index.js`)

**Files:**
- Create: `worker/index.js`
- Modify: `eslint.config.mjs` (ignores'a `vendor/**`; `worker/**/*.js` bloğu: `sourceType:'module'`, `globals.serviceworker`, Task'teki kurallar)
- Test: `tests/worker.test.mjs`

**Interfaces:**
- Produces: `export default { fetch(request, env, ctx) }`; `const SURUM = '2026-12-11'`. Uçlar ve kurallar spec §1'deki gibi.

- [ ] **Step 1: Testleri yaz** (`globalThis.fetch` sahte, çağrılan URL ve başlıklar kaydedilir; `caches` tanımsız):
  - `GET /health` Origin'siz → 200 `{ok:true, surum:'2026-12-11'}`.
  - `/chart` Origin `https://evil.example` → 403; `http://localhost.evil.com` → 403; `http://localhost:8765` → 200 ve `Access-Control-Allow-Origin: http://localhost:8765`.
  - `OPTIONS /chart` izinli origin → 204 + CORS başlıkları.
  - `symbol=<script>` → 400; `interval=5m` → 400; `range=50y` → 400; `/spark` 21 sembol → 400; bilinmeyen yol → 404. Gövdeler `{hata}`.
  - `symbol=^GSPC` → Yahoo URL'sinde `/chart/%5EGSPC?`; istekte `User-Agent` `Mozilla/5.0` ile başlar; URL'de `includePrePost=false`.
  - query1 429 → query2 çağrılır ve 200 iletilir; ikisi de 500 → 502 `{hata}`.
  - Yahoo 404 → 404 aynen; yanıtta `Cache-Control: no-store`.
  - `env.ALLOWED_ORIGINS = 'https://a.example'` → o origin kabul.
- [ ] **Step 2:** FAIL → **Step 3:** uygula. Önbellek: `typeof caches !== 'undefined'` ise spec §1'deki kopyala-başlık-yaz-`ctx.waitUntil` akışı, hata yutulur. → **Step 4:** `npm test` ve `npm run lint` → PASS.
- [ ] **Step 5:** Commit `Yeni ince Cloudflare Worker (Yahoo vekili)`.

---

### Task 7: İstemciler (`js/data/workerClient.js`, `js/data/binanceClient.js`)

**Files:**
- Create: `js/data/workerClient.js`, `js/data/binanceClient.js`
- Test: `tests/workerClient.test.mjs`, `tests/binanceClient.test.mjs`

**Interfaces:**
- Consumes: Task 2 `parseChart/parseSpark`, Task 4 ayrıştırıcılar ve `planKlineRequests`.
- Produces:
  - `WORKER_URL_KEY = 'fa_worker_url_v1'`; `parseWorkerUrl(text): string|null` (yalnız `https:`, sondaki `/` atılır).
  - `createWorkerClient({ getUrl: () => string|null, fetchFn, timeoutMs = 10000 })` → `{ chart(yahooSym, interval, range, signal?): Promise<{bars, meta}>, spark(yahooSyms: string[]): Promise<Record<string, Quote>>, health(): Promise<{ok, surum}> }`. URL yoksa `kod:'worker-yok'`; 404 → `'bulunamadi'`; ağ/zaman aşımı → `'ag'`; diğer → `'http'`. `spark` 20'lik parçalar, `Promise.allSettled`, başarılıları birleştirir.
  - `createBinanceClient({ fetchFn, WebSocketCtor, timers })` → `{ isListed(pair): Promise<boolean>, klines(pair, interval, {startTime?, endTime?, limit}): Promise<Bar[]>, history(pair, interval, days|null): Promise<Bar[]>, ticker24h(pairs): Promise<Record<pair, Quote>>, stream(pair, interval, { onBar(bar, kapandi), onState('acik'|'koptu') }): { close() } }`.
- [ ] **Step 1: Testleri yaz**
  - `parseWorkerUrl`: `http://x` → null, `javascript:..` → null, `https://a.workers.dev/` → `https://a.workers.dev`.
  - Worker: URL yokken `chart` → `kod 'worker-yok'`; 404 → `'bulunamadi'`; 45 sembollü spark → 3 istek, biri 500 olsa da diğerleri dönüyor.
  - Binance: ilk uç `TypeError` atınca ikinci uç denenir ve **sonraki istek doğrudan ikinci uca** gider; `isListed` `exchangeInfo?symbol=` kullanır (parametresiz değil), 400 → false, `status !== 'TRADING'` → false, sonuç önbellekte (ikinci çağrı fetch yapmaz); `history` sayfaları sırayla çeker, bir sayfa iki kez düşerse elde olanla döner; `ticker24h` tek istek `symbols=[...]`.
  - Stream (sahte WebSocket): mesaj → `onBar`; `close` olayı → 1 sn sonra yeniden bağlanır (sahte zamanlayıcı), beklemeler 1,2,4…30; iki ardışık açılamama → yedek WS adresi; `close()` sonrası yeniden bağlanmaz.
- [ ] **Step 2:** FAIL → uygula → PASS. → **Step 3:** Commit `Worker ve Binance istemcileri`.

---

### Task 8: Orkestra (`js/data/feed.js`, `js/data/quotes.js`)

**Files:**
- Create: `js/data/feed.js`, `js/data/quotes.js`
- Test: `tests/feed.test.mjs`, `tests/quotes.test.mjs`

**Interfaces:**
- Consumes: Task 3, 5, 7.
- Produces:
  - `createFeed({ worker, binance, now, timers: {set, clear}, isHidden, onHistory(bars, {source, tf, market}), onBar(bar), onStatus(status) })` → `{ open({market, symbol, tf}): Promise<void>, close(), wake() }`. `status = { durum: 'yukleniyor'|'hazir'|'hata', source, etiket, hata?: kod, guncelleme?: Date }`.
  - `createQuotes({ worker, binance, now, timers, isHidden, onQuotes(map: Record<'market:SYMBOL', Quote>) })` → `{ setSymbols(items: {market, symbol}[]), refresh(): Promise<void>, stop() }`.
- Akış kuralları (spec §3): kripto → `isListed(toBinanceSymbol)` doğruysa Binance geçmiş + akış, değilse/Binance düşerse Yahoo (`toYahooSymbol`); Yahoo yolunda `historyPlan` + gerekiyorsa `aggregate4h`, sonra `refreshMs` ile `tailPlan` yoklama + `mergeTail`; her `open` artan istek kimliği alır; gizliyken zamanlayıcı kurulmaz; `wake()` hemen kuyruk çeker; akış `koptu → acik` geçişinde kuyruk çekilir; akış kurulamazsa 5000 ms REST yoklaması.
- [ ] **Step 1: Testleri yaz** (sahte istemciler ve zamanlayıcı):
  - `eski open yanıtı yok sayılır`: NVDA geçmişi geciktirilir, THYAO açılır, NVDA sonradan çözülür → `onHistory` yalnız THYAO için.
  - `worker yokken kripto binance ile açılır`; aynı durumda hisse → `onStatus({durum:'hata', hata:'worker-yok'})`.
  - Binance'te olmayan coin → Yahoo; `etiket 'Yahoo · 5 sn'`.
  - ABD kapalı saatte ilk zamanlayıcı 60000 ms; seans içinde 5000 ms.
  - `wake kuyruk çeker`; gizliyken zamanlayıcı yok.
  - Akış yeniden bağlanınca `binance.klines(..., {limit:3})` çağrılır.
  - Kuyruk hatası → son veri korunur, `onStatus` `hata:'ag'`, sonraki aralık yine kurulur.
  - Quotes: hisseler `worker.spark`'a Yahoo sembolüyle; `liste dışı coin ticker isteğine girmez` (yalnız `isListed` doğrular); Binance hatasında kripto Yahoo spark'a düşer; anahtar `'crypto:BTC'`.
- [ ] **Step 2:** FAIL → uygula → PASS. → **Step 3:** Commit `Veri akışı ve fiyat yoklaması`.

---

### Task 9: Grafik (`vendor/`, `js/ui/chart.js`, `index.html`)

**Files:**
- Create: `vendor/lightweight-charts/lightweight-charts.standalone.production.mjs`, `vendor/lightweight-charts/LICENSE` (paketten, 5.4.0), `js/ui/chart.js`
- Modify: `index.html` (grafik kartı), `css/tailwind.css`

**Interfaces:**
- Consumes: Task 1 `formatPrice/pricePrecision`, Task 3 `toChartTime`, Task 5 `initialRangeDays`.
- Produces: `mountChart(el: HTMLElement)` → `{ setBars(bars, { tf, tz }), updateBar(bar), setScale('log'|'lin'), showMessage(text: string|null, action?: { label, onClick }) }`.
- DOM: başlıktaki "Veri bağlantısı sonraki adımda" yerine `#activePrice`, `#activeChange`, `#sourceLabel`, `#sourceTime`; grafik kutusu `relative flex-1 m-3` içinde `#chartHost` (`absolute inset-0`) ve `#chartMessage` (ortalanmış, gizlenebilir); LOG/LIN grubu `z-10` ile üstte. Kesik çizgili "Grafik alanı" yer tutucusu kalkar.
- [ ] **Step 1:** `npm pack lightweight-charts@5.4.0`'dan iki dosyayı kopyala; dosyanın başında sürüm yorumu olduğunu doğrula.
- [ ] **Step 2:** `chart.js`'i yaz: spec §4'teki seçenekler (koyu tema, `autoSize`, `attributionLogo` açık, `localization.priceFormatter: formatPrice`, hacim bindirme ölçeği `scaleMargins {top:0.8,bottom:0}`, LOG/LIN yalnız sağ ölçek, `priceFormat {type:'price', precision: pricePrecision(son kapanış), minMove: 10**-precision}`); `setBars` sonrası görünür aralık son `initialRangeDays(tf)` gün.
- [ ] **Step 3:** `index.html`'i düzenle; `npm run build:css`.
- [ ] **Step 4:** `npm run lint`, `node scripts/bumpVersion.mjs --check` → temiz.
- [ ] **Step 5:** Commit `Mum grafiği (lightweight-charts 5.4.0)`.

---

### Task 10: Bağlama, Worker penceresi, favori fiyatları ve tarayıcı denetimi

**Files:**
- Create: `js/ui/workerModal.js`
- Modify: `js/app.js`, `js/ui/watchlistBar.js`, `index.html` (`#workerModal`), `CLAUDE.md` (modül listesi + Worker yeniden yayın notu), `css/tailwind.css`

**Interfaces:**
- Consumes: Task 7–9.
- Produces: `openWorkerModal({ getUrl, onSave(url), client })`; `updateWatchlistQuotes(map)` (çiplerde `[data-price]`/`[data-change]` doldurur, renk `text-emerald-400`/`text-rose-400`/`text-slate-500`).
- [ ] **Step 1:** `app.js`: `state.workerUrl` (`fa_worker_url_v1`'den `parseWorkerUrl`), `feed` ve `quotes` kurulumu; `openSymbol`/TF değişimi `feed.open`; LOG/LIN `chart.setScale`; `visibilitychange` → `feed.wake()` + `quotes.refresh()`; `onStatus` → `#sourceLabel`, `#sourceTime` (`HH:MM:SS`), hata mesajları spec §4 metinleriyle (`worker-yok` → "Hisse verisi için Worker'ı ayarlayın" + Worker Ayarla düğmesi; `bulunamadi` → "SEMBOL bulunamadı"); başlıktaki fiyat/değişim `quotes`'tan, son fiyat canlı mumdan; watchlist değişince `quotes.setSymbols(watchlist + açık sembol)`. `workerBtn` toast yerine pencereyi açar; `cloudBtn` toast'u kalır.
- [ ] **Step 2:** `workerModal.js` + `#workerModal` (spec §4: URL alanı, Test et, Kaydet, Kodu kopyala — kod pencere açılınca `new URL('../../worker/index.js', import.meta.url)`'den okunur, tıklamada beklemeden `writeText`; başarısızsa `<textarea readonly>` gösterilir; kurulum adımları; Esc/dış tıklama kapatır). Kaydedince `feed.open` yeniden.
- [ ] **Step 3:** `npm run build:css`, `npm run lint`, `npm test`, `node scripts/bumpVersion.mjs --check` → temiz.
- [ ] **Step 4: Tarayıcı denetimi** (scratchpad'de Playwright betiği, `python3 -m http.server 8765`, Yahoo/Binance/Worker istekleri `page.route` ile fixture'lardan yanıtlanır, WebSocket engellenir → REST yoklamasına düşüş): (a) NVDA 1D grafiği çizilir, etiket `Yahoo · …`; (b) 1H/4H/1W geçişi hata vermez; (c) LOG/LIN `aria-pressed` ve ölçek değişir; (d) BTC → `Binance · 5 sn`; (e) çiplerde fiyat `—` değil; (f) Worker URL'si yokken NVDA → mesaj ve düğme, düğme pencereyi açar, Esc kapatır; (g) 320 px'te `scrollWidth ≤ 320`; (h) konsolda hata yok. Ekran görüntüsü kullanıcıya gönderilir.
- [ ] **Step 5:** Commit `Veri katmanını arayüze bağla; Worker penceresi ve favori fiyatları`.
- [ ] **Step 6:** Push; kullanıcı isterse PR (açıklamada "Worker yeni: Cloudflare'de yayınlanmalı ve URL'si Worker Ayarla'ya girilmeli" notu).
