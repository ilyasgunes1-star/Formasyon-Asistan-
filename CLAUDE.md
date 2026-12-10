# Formasyon Asistanı — Claude için çalışma notları

Kullanıcıyla **Türkçe** konuş. Commit mesajları, PR başlık/açıklamaları ve kod içi Türkçe metinler de Türkçe.

## Proje nedir

ABD hisse/opsiyon formasyon ve mum teyit asistanı. **Derleme adımı olmayan, saf JS (ES modülleri) statik uygulama**;
GitHub Pages'te `main` dalından doğrudan yayınlanır. Bundler, TypeScript, framework yok.

- `index.html` — tek sayfa; `js/app.js`'i modül olarak yükler.
- `js/app.js` — uygulama iskeleti ve olay bağlama (~6.000 satır, parça parça küçültülüyor).
- `js/features/*.js` — app.js'ten ayrılmış UI özellikleri (rejim barı, sembol raporu kartı, günlük, radar alarmı, öz-denetim, bulut köprüsü…).
- `js/*Engine.js`, `indicators.js`, `patternEngine.js` vb. — saf hesaplama modülleri (DOM'a dokunmaz, birim testli).
- `js/appState.js` — paylaşılan durum (`state`). `js/ui/dom.js` (`$`), `js/ui/format.js` (`escHtml`, `fmtPrice`…).
- `js/dataService.js` — veri çekme + **Cloudflare Worker kaynak kodu** (`WORKER_CODE`, bkz. aşağıda).
- `js/signalPipeline.js` — Birleşik Güven Skoru hattı (saf); `evaluateRadarBars` bunu çağırır. Bileşenler `components`
  ile kapatılabilir (varsayılan = canlı davranış). `tests/signalPipelineLock.test.mjs` taşıma öncesi fonksiyon metnini
  (`tests/fixtures/evaluateRadarBars.legacy.js.txt`) app.js'teki güncel fonksiyonla karşılaştırır; skor davranışını
  bilerek değiştiriyorsan bu eski metni de aynı değişiklikle güncelle.
- `js/signalBacktest.js` — skor hattının sıfır-lookahead geçmiş testi + ablasyon ve eşik hassasiyeti varyantları,
  formasyon/mum türü kırılımı (`breakdownTradesByKey`);
  `node scripts/archiveBenchmark.mjs --dir <arşiv> --tf 1d --ablation` ile yerel arşivde çalışır.
- `js/symbolReport.js` — açık sembolün tüm verilerini "Raporu Kopyala" için talimat + okunur metin + JSON'a döker (saf modül).
- `js/cloudSync.js`, `cloudSyncUtils.js` — Firebase Auth + Firestore senkronizasyonu; `firestore.rules` kuralları.
- `css/tailwind.input.css` → `css/tailwind.css` (derlenmiş, repoda tutulur), `tailwind.config.js`.
- `scripts/bumpVersion.mjs` — sürüm etiketi aracı.

## Kesin kurallar

1. **Sürüm etiketi (`?v=`)**: Tüm göreli importlar ve `index.html`'deki script/CSS bağlantıları aynı etiketi taşır
   (ör. `'../appState.js?v=20261209a1'`). Yeni modül/import eklerken **mevcut etiketi aynen kullan**.
   Yayına gidecek bir değişiklik birleştikten sonra `npm run bump-version` ile etiket atlatılır (ayrı PR).
   CI `node scripts/bumpVersion.mjs --check` ile tutarlılığı denetler.
2. **Tailwind**: CDN yok. HTML/JS'te yeni bir Tailwind sınıfı kullandıysan `npm run build:css` çalıştır ve
   `css/tailwind.css`'i commit et; CI güncel olmayan CSS'i reddeder.
3. **WORKER_CODE** (`js/dataService.js`) bir template literal içindeki Worker kaynağıdır: içinde kaçışsız
   ters tırnak, `${` veya ters eğik çizgi kullanma. Kullanıcı Worker'ı uygulamadaki "Worker Ayarla → Kodu Kopyala"
   ile Cloudflare'e elle deploy eder; Worker değiştiyse PR açıklamasında yeniden deploy gerektiğini belirt.
   - Worker yalnızca veri köprüsüdür (fiyat, arama, haber); yapay zeka ucu yoktur.
   - Veri uçlarında Origin koruması ve bellek içi LRU önbellek var.
4. **XSS**: `innerHTML`'e giren her dış veri (haber başlığı, sembol adı, yayıncı…) `escHtml` ile kaçırılmalı.
   `tests/e2e/xss.e2e.test.mjs` bunu denetler.
5. **Kişisel veri**: Kullanıcının e-posta adresini kod, test, commit veya PR metnine yazma.
6. `app.js`'ten kod taşırken davranış birebir aynı kalmalı; taşınan fonksiyonu kullanan diğer modüllerin
   importlarını da güncelle (ör. `cloudBridge.js`). Döngüsel import kullanılıyor (`features/*` → `app.js`
   export'ları); yalnızca çalışma anında çağrılan fonksiyonlarda güvenli.

## Komutlar

```bash
npm ci                     # kök bağımlılıklar (eslint, tailwind)
npm run lint               # ESLint, CI'da --max-warnings 0
npm test                   # node:test birim testleri (tests/*.test.mjs)
npm run test:e2e           # Playwright uçtan uca testler; önce: (cd tests/e2e && npm ci)
npm run test:rules         # Firestore kural testleri (emülatör, Java gerekir); önce: (cd tests/rules && npm ci)
npm run build:css          # Tailwind derle
npm run bump-version       # tüm ?v= etiketlerini atlat (--check: yalnız denetle)
```

E2E testleri (`tests/e2e/support/app.mjs`) uygulamayı yerel sunucuda açar; piyasa verisi ve Firebase sahte
yanıtlarla taklit edilir (`fakeMarket.mjs`, `fakeFirebase.mjs`), internet gerekmez.
`extraRoute` seçeneği test özelinde ek yanıt tanımlar; `chartLib` lightweight-charts'ı yerelden sunar.

## Çalışma düzeni

- Her iş kendi `claude/...` dalında yapılır ve PR ile `main`'e gelir; doğrudan `main`'e push yok, force-push yok.
- PR açmadan önce: `npm run lint`, `npm test`, UI'a dokunduysan `npm run test:e2e`, kurallara dokunduysan
  `npm run test:rules`. Hata düzeltmelerinde önce hatayı yakalayan testi yaz.
- Birleştirme yalnızca kullanıcı açıkça isterse, CI yeşilken ve "merge commit" yöntemiyle yapılır.
  Birden çok PR sırayla birleştirilecekse her birinden önce dalı güncel `main` ile birleştir, testleri tekrar çalıştır.
- Birleştirmeden sonra yayına çıkacaksa sürüm etiketini atlatan ayrı bir PR aç.
