# Ana Sayfa İskeleti Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Onaylı koyu tema taslağındaki ana sayfayı kurmak: piyasa seçici, sembol girişi, 1H/4H/1D/1W, grafik köşesinde LOG/LIN, canlı saatler + seans rozeti, izleme listesi (çubuk + düzenleme penceresi), boş grafik ve kart yuvaları.

**Architecture:** Saf modüller (`markets`, `session`, `watchlist`, `prefs`) DOM'a dokunmaz ve birim testlidir. Arayüz `js/ui/*.js` içinde; `js/app.js` durumu tutar ve parçaları bağlar. Kalıcılık localStorage.

**Tech Stack:** Saf JS ES modülleri, Tailwind (derlenmiş), Intl.DateTimeFormat, node:test, doğrulama için Playwright (repoda test olarak değil).

**Spec:** `docs/superpowers/specs/2026-12-11-anasayfa-iskeleti-design.md` · Görsel referans: kullanıcıya gösterilen koyu taslak (ilk taslak + 1H + köşede LOG/LIN).

## Global Constraints

- Tüm göreli importlar ve `index.html` bağlantıları `?v=20261211a1` taşır; `node scripts/bumpVersion.mjs --check` geçer.
- Yeni Tailwind sınıfı → `npm run build:css`, `css/tailwind.css` commit edilir. Renkler `tailwind.config.js`'teki `appbg`, `panel`, `card`, `hoverc`, `borderc`; yazı tipleri Inter + JetBrains Mono (Google Fonts bağlantısı).
- Kullanıcıdan/dışarıdan gelen metin DOM'a `textContent` ile ya da `escHtml` ile girer.
- Sembol büyütme `toUpperCase()` (yerel ayarsız); `toLocaleUpperCase('tr')` kullanılmaz.
- localStorage anahtarları: `fa_watchlist_v1`, `fa_prefs_v1`. Bozuk/eksik veri varsayılana düşer, istisna fırlatmaz.
- Commit mesajları Türkçe. `npm run lint -- --max-warnings 0` ve `npm test` her görev sonunda geçer.

## Review Focus

1. Türkçe yerel ayarlı tarayıcıda `sise` yazılınca `SISE.IS` olmalı (`SİSE` değil) → Task 1 testi.
2. Bozuk JSON, eski biçim veya geçersiz öğeli localStorage → varsayılan/temizlenmiş liste, çökme yok → Task 3 testleri.
3. Yaz/kış saati geçişinde ABD seansı doğru (Temmuz ve Aralık örnekleri), hafta sonu kapalı → Task 2 testleri.
4. Aynı ad iki piyasada (`SOL` ABD ve Kripto) listede ayrı öğeler → Task 3 testi.
5. Geçersiz sembol girişinde durum değişmez, kullanıcıya ne yazması gerektiği söylenir → Task 4 tarayıcı kontrolü.

---

### Task 1: Piyasa tanımları ve sembol çevirme

**Files:** Create `js/markets.js`, `tests/markets.test.mjs`

**Interfaces:**
- Produces:
  - `MARKETS`: `{ us, bist, crypto }`, her biri `{ id, ad, ornek }` — `ad`: `'ABD' | 'BIST' | 'Kripto'`; `ornek`: arama kutusu yer tutucusu (`'ABD hissesi veya ETF (NVDA, AAPL, SPY…)'`, `'BIST hissesi (THYAO, ASELS, SISE…)'`, `'Kripto (BTC, ETH, SOL…)'`).
  - `MARKET_IDS = ['us','bist','crypto']`
  - `normalizeSymbol(market: string, input: string): string | null` — kısa görüntü adı (`'THYAO'`, `'BTC'`, `'BRK-B'`) ya da geçersizse `null`.
  - `toYahooSymbol(market: string, shortSymbol: string): string` — `us`: aynen; `bist`: `+'.IS'`; `crypto`: `+'-USD'`.

- [ ] **Step 1: Testleri yaz** (`tests/markets.test.mjs`)
  - `normalizeSymbol('us',' nvda ') === 'NVDA'`; `normalizeSymbol('us','brk.b') === 'BRK-B'`; `normalizeSymbol('us','^gspc') === '^GSPC'`
  - `normalizeSymbol('bist','thyao') === 'THYAO'`; `normalizeSymbol('bist','THYAO.IS') === 'THYAO'`; `normalizeSymbol('bist','sise') === 'SISE'`
  - `normalizeSymbol('crypto','btc') === 'BTC'`; `'BTC-USD'`, `'btcusd'`, `'BTCUSDT'` → `'BTC'`
  - Geçersiz → `null`: `''`, `'   '`, `'<img>'`, `'A'.repeat(13)`, `normalizeSymbol('bist','THY AO')`, bilinmeyen piyasa `normalizeSymbol('fx','EUR')`
  - `toYahooSymbol('bist','THYAO') === 'THYAO.IS'`; `toYahooSymbol('crypto','BTC') === 'BTC-USD'`; `toYahooSymbol('us','NVDA') === 'NVDA'`
- [ ] **Step 2:** `node --test tests/markets.test.mjs` → FAIL (modül yok).
- [ ] **Step 3: Uygula.** Kurallar: kırp, `toUpperCase()`. `us`: `.`→`-`, desen `^\^?[A-Z0-9][A-Z0-9-=]{0,9}$`. `bist`: sondaki `.IS` atılır, desen `^[A-Z0-9]{2,8}$`. `crypto`: sondaki `-USD`, `USDT`, `USD` atılır, desen `^[A-Z0-9]{2,10}$`.
- [ ] **Step 4:** `npm test` → PASS; `npm run lint` temiz.
- [ ] **Step 5:** Commit: `Piyasa tanımları ve sembol çevirme (ABD, BIST, Kripto)`

### Task 2: Saat ve seans durumu

**Files:** Create `js/session.js`, `tests/session.test.mjs`

**Interfaces:**
- Produces:
  - `formatClock(date: Date, timeZone: string): string` → `'HH:MM:SS'` (24 saat).
  - `getSessionStatus(market: string, date: Date): { durum: 'acik'|'on'|'sonra'|'kapali'|'surekli', etiket: string }`
    - `us` (America/New_York, Pzt–Cum): 04:00–09:30 `on` "ÖN SEANS"; 09:30–16:00 `acik` "AÇIK"; 16:00–20:00 `sonra` "SEANS SONRASI"; diğer `kapali` "KAPALI". Başlangıç dahil, bitiş hariç.
    - `bist` (Europe/Istanbul, Pzt–Cum): 10:00–18:00 `acik` "AÇIK"; diğer `kapali` "KAPALI".
    - `crypto`: her zaman `surekli` "7/24".
  - `TZ = { ny: 'America/New_York', ist: 'Europe/Istanbul' }`

- [ ] **Step 1: Testleri yaz** (UTC anlarıyla):
  - Yaz saati: `2026-07-15T13:35:00Z` (09:35 EDT, Çarşamba) → `us` `acik`; `2026-07-15T13:25:00Z` → `on`; `2026-07-15T20:00:00Z` (16:00) → `sonra`; `2026-07-16T00:00:00Z` (20:00) → `kapali`.
  - Kış saati: `2026-12-16T14:35:00Z` (09:35 EST) → `acik`; `2026-12-16T14:25:00Z` → `on`.
  - Hafta sonu: `2026-12-12T15:00:00Z` (Cumartesi) → `us` `kapali`, `bist` `kapali`.
  - BIST: `2026-12-16T07:00:00Z` (10:00 İST) → `acik`; `2026-12-16T15:00:00Z` (18:00) → `kapali`; `2026-12-16T06:59:00Z` → `kapali`.
  - Kripto: Cumartesi → `{durum:'surekli', etiket:'7/24'}`.
  - `formatClock(new Date('2026-12-16T14:35:07Z'), TZ.ny) === '09:35:07'`; `TZ.ist` → `'17:35:07'`.
- [ ] **Step 2:** `node --test tests/session.test.mjs` → FAIL.
- [ ] **Step 3: Uygula.** `Intl.DateTimeFormat('en-US', { timeZone, hourCycle:'h23', weekday:'short', hour, minute, second })` ve `formatToParts` ile hafta günü + dakika hesapla.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit: `Saat ve seans durumu (ABD, BIST, Kripto)`

### Task 3: İzleme listesi ve tercihler

**Files:** Create `js/watchlist.js`, `js/prefs.js`, `tests/watchlist.test.mjs`, `tests/prefs.test.mjs`

**Interfaces:**
- Consumes: `normalizeSymbol`, `MARKET_IDS` (Task 1).
- Produces (`js/watchlist.js`), öğe tipi `{ market: string, symbol: string }`:
  - `WATCHLIST_KEY = 'fa_watchlist_v1'`, `MAX_WATCHLIST = 60`
  - `DEFAULT_WATCHLIST`: `us NVDA, us AAPL, us SPY, bist THYAO, crypto BTC`
  - `parseWatchlist(raw: string | null): Item[]` — `null` → varsayılanın kopyası; bozuk JSON / dizi değil → varsayılan; geçersiz öğeler atılır, sembol `normalizeSymbol`'dan geçer, tekrarlar (aynı piyasa+sembol) atılır, `MAX_WATCHLIST`'te kesilir. Boş dizi `[]` geçerlidir (kullanıcı listeyi boşaltmış olabilir).
  - `serializeWatchlist(items): string`
  - `hasItem(items, item): boolean`, `toggleItem(items, item): Item[]` (yoksa sona ekler, varsa çıkarır; dolu listeye eklemez), `removeAt(items, index): Item[]`, `moveItem(items, index, delta: -1|1): Item[]` (sınırda aynı dizi). Hepsi yeni dizi döndürür.
- Produces (`js/prefs.js`):
  - `PREFS_KEY = 'fa_prefs_v1'`, `TIMEFRAMES = ['1h','4h','1d','1w']`
  - `DEFAULT_PREFS = { market:'us', symbol:'NVDA', tf:'1d', scale:'log' }`
  - `parsePrefs(raw: string | null): Prefs` — alan alan doğrular; geçersiz alan varsayılana döner; `symbol` geçersizse o piyasanın varsayılanı yerine `DEFAULT_PREFS` piyasa+sembolü kullanılır.
  - `serializePrefs(prefs): string`

- [ ] **Step 1: Testleri yaz**
  - `parseWatchlist(null)` varsayılana eşit ve aynı nesne değil; `parseWatchlist('{bozuk')` → varsayılan; `parseWatchlist('"x"')` → varsayılan; `parseWatchlist('[]')` → `[]`.
  - `parseWatchlist(JSON.stringify([{market:'bist',symbol:'thyao.is'},{market:'bist',symbol:'THYAO'},{market:'fx',symbol:'EUR'},{market:'us',symbol:'<b>'}]))` → `[{market:'bist',symbol:'THYAO'}]`.
  - `SOL` ABD + `SOL` Kripto → iki öğe kalır; `hasItem` piyasaya duyarlı.
  - `toggleItem` ekler/çıkarır; 60 öğeli listeye eklemez. `moveItem(l,0,-1)` değişmez; `moveItem(l,0,1)` ilk ikiyi yer değiştirir. `removeAt` doğru öğeyi siler.
  - `parsePrefs(null)` → `DEFAULT_PREFS`; `parsePrefs('{"market":"bist","symbol":"asels","tf":"1h","scale":"lin"}')` → `{market:'bist',symbol:'ASELS',tf:'1h',scale:'lin'}`; `tf:'15m'` → `'1d'`; `market:'fx'` → `us`/`NVDA`; bozuk JSON → varsayılan.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Uygula.
- [ ] **Step 4:** `npm test` → PASS; lint temiz.
- [ ] **Step 5:** Commit: `İzleme listesi ve tercih saklama (saf modüller)`

### Task 4: Sayfa düzeni, üst bar ve kontroller

**Files:** Modify `index.html`, `js/app.js`; Create `js/ui/dom.js`, `js/ui/header.js`, `js/ui/controls.js`; Modify `css/tailwind.css` (derleme).

**Interfaces:**
- Consumes: Task 1–3 dışa aktarımları.
- Produces:
  - `js/ui/dom.js`: `$(id)`, `escHtml(s)`, `showToast(msg)` (alt köşede 2,5 sn görünen tek bildirim kutusu `#toast`).
  - `js/ui/header.js`: `startClocks(getMarket: () => string)` — `#clockNy`, `#clockIst`, `#sessionBadge` her saniye; rozet metni `"<piyasa adı> · <etiket>"`, renk durumdan: `acik` yeşil, `on`/`sonra` amber, `kapali` slate, `surekli` sky.
  - `js/ui/controls.js`: `renderControls(prefs)` ve `bindControls({ onMarket(id), onSubmit(text), onTf(tf), onScale(scale) })`.
  - `js/app.js`: `state = { prefs, watchlist }`; `setPrefs(patch)` kaydeder + yeniden çizer.
- Düzen (taslakla aynı): üst bar (logo + "Formasyon Asistanı"; sağda saat kutusu, `#cloudBtn` "Bulut Giriş", `#workerBtn` "Worker Ayarla"), kontrol satırı (`[data-market]` × 3 bayraklı: 🇺🇸 ABD, 🇹🇷 BIST, ₿ Kripto; `#symbolInput`; `#openBtn` "Tara"; `[data-tf]` × 4: 1H 4H 1D 1W), izleme listesi satırı (Task 5 doldurur), `main` 12 sütun: grafik kartı `lg:col-span-7` (başlıkta `#activeSymbol` + `#activeMeta` "ABD · Günlük", sağda "Veri bağlantısı sonraki adımda"; içte kesikli çerçeveli alan, sağ üst köşede yüzen `[data-scale]` LOG/LIN), sağda `lg:col-span-5` kart yuvaları: Fiyat Formasyonu, Mum Formasyonu, Üst Zaman Dilimi · Endeks, Piyasa Rejimi, Potansiyel Etki Analizi (son kart `md:col-span-2`).
  - Zaman dilimi etiketleri: `1h` "Saatlik", `4h` "4 Saatlik", `1d` "Günlük", `1w` "Haftalık".
  - Dar ekran (<768px): üst bar iki satıra bölünür, hiçbir öğe yatay taşmaz.
- Davranış: piyasa değişince arama kutusu boşalır, yer tutucu `MARKETS[id].ornek` olur, rozet güncellenir (aktif sembol değişmez). "Tara"/Enter: `normalizeSymbol` geçerliyse `prefs.market` + `prefs.symbol` güncellenir ve kutu kısa adı gösterir; geçersizse durum değişmez ve `showToast('Geçerli bir <piyasa> sembolü yazın, ör. <ornek ilk sembol>')`. Bulut/Worker düğmeleri `showToast('Bu bölüm sonraki adımlarda kurulacak.')`.

- [ ] **Step 1:** Düzeni ve UI modüllerini yaz; `npm run build:css`.
- [ ] **Step 2:** `npm run lint -- --max-warnings 0 && npm test && node scripts/bumpVersion.mjs --check` → PASS.
- [ ] **Step 3: Tarayıcı kontrolü** (scratch'te Playwright betiği, `npx http-server` yerine `python3 -m http.server`): 1440×860 ve 390×844 ekran görüntüsü; konsol hatası 0; BIST seç → `thyao` yaz → Enter → başlık `THYAO`, meta `BIST · Günlük`; `xx yy` → bildirim çıkar, başlık değişmez; 1H tıkla → meta `BIST · Saatlik`; LIN tıkla → seçili; sayfayı yenile → BIST/THYAO/1H/LIN korunur; Kripto seçince rozet `Kripto · 7/24`; 390px'te `document.documentElement.scrollWidth <= 390`.
- [ ] **Step 4:** Commit: `Ana sayfa düzeni: üst bar, saatler, piyasa seçici, zaman dilimi ve ölçek`

### Task 5: İzleme listesi çubuğu ve düzenleme penceresi

**Files:** Create `js/ui/watchlistBar.js`; Modify `index.html`, `js/app.js`, `css/tailwind.css`.

**Interfaces:**
- Consumes: `watchlist.js` (Task 3), `setPrefs`, `showToast` (Task 4).
- Produces: `renderWatchlist(state)` ve `bindWatchlist({ onSelect(item), onToggleCurrent(), onRemove(i), onMove(i, delta), onReset() })`.
- Çubuk: "İzleme Listesi:" + çipler (sembol; ABD dışında rozet: BIST kırmızı, KRİPTO amber; ardından `[data-price]` ve `[data-change]` alanları, bu adımda ikisi de "—" (slate); aktif sembol sky çerçeve) + `#toggleFavBtn` ("☆ Ekle" / "★ Çıkar", aktif sembol için) + `#editListBtn` "⚙". Liste boşsa "Liste boş — ☆ ile ekleyin" yazar. Dar ekranda çipler yatay kayar.
- Pencere `#watchlistModal`: her satırda sembol, piyasa, ↑ ↓ ve Sil düğmeleri; altta "Varsayılana dön" ve "Kapat". Esc ve arka plan tıklaması kapatır; açılınca odak pencereye gider.
- Her değişiklik `serializeWatchlist` ile `fa_watchlist_v1`'e yazılır. Çipe tıklamak piyasa + sembol seçer.

- [ ] **Step 1:** Uygula; `npm run build:css`.
- [ ] **Step 2:** `npm run lint -- --max-warnings 0 && npm test && node scripts/bumpVersion.mjs --check` → PASS.
- [ ] **Step 3: Tarayıcı kontrolü:** varsayılan 5 çip görünür, her birinde fiyat ve değişim "—"; THYAO çipi → piyasa BIST, başlık THYAO; Kripto'da `sol` aç → ☆ Ekle → çip `SOL KRİPTO`; ABD'de `SOL` ekle → iki ayrı çip; pencerede ilk öğeyi aşağı taşı, birini sil, yenile → sıra korunur; Varsayılana dön → 5 çip; localStorage'a `{bozuk` yazıp yenile → varsayılan liste, konsol hatası 0. Masaüstü ve mobil ekran görüntüsü al, kullanıcıya göster.
- [ ] **Step 4:** Commit: `İzleme listesi çubuğu ve düzenleme penceresi`
- [ ] **Step 5:** `CLAUDE.md` dosya listesine yeni modülleri ekle; commit; dalı gönder. PR, kullanıcı isterse açılır.
