# Formasyon Asistanı — Claude için çalışma notları

Kullanıcıyla **Türkçe** konuş. Commit mesajları, PR başlık/açıklamaları ve kod içi Türkçe metinler de Türkçe.

## Proje nedir

ABD, BIST ve kripto için, kitabi kurallara dayalı fiyat formasyonu ve mum formasyonu asistanı. Yalnızca kullanıcının
kendi kullanımı içindir. **Derleme adımı olmayan, saf JS (ES modülleri) statik uygulama**; GitHub Pages'te `main`
dalından doğrudan yayınlanır. Bundler, TypeScript, framework yok.

**Durum (2026-12-11):** Sistem sıfırdan yeniden kuruluyor. Eski uygulamanın tamamı silindi; parçalar kullanıcıyla tek tek
konuşularak yeniden eklenecek. Eski kod git geçmişinde duruyor (silme öncesi son `main` commit'i: `857ed86`).
Gerektiğinde oradan bakılır (ör. `git show 857ed86:js/dataService.js`), ama körü körüne geri getirilmez.

Yeniden kurulacağı konuşulan parçalar: ana sayfa düzeni (üst bar, saatler, arama, favoriler barı, grafik),
Cloudflare Worker + Yahoo veri katmanı, bulut senkronizasyonu (Firebase), çizim araçları, üst zaman dilimi teyidi,
etki analizi, rejim barı + sektör pusulası ve merkezde kitabi formasyon + mum formasyonu motoru.

- `index.html` — tek sayfa; `js/app.js`'i modül olarak yükler.
- `js/app.js` — uygulama girişi: durumu (`state`: tercihler, izleme listesi, seçili sekme) tutar, parçaları bağlar.
- Saf modüller (DOM'a dokunmaz, birim testli): `js/markets.js` (piyasalar, sembol çevirme: THYAO → THYAO.IS,
  BTC → BTC-USD), `js/session.js` (NY/İST saatleri, seans durumu), `js/watchlist.js` (izleme listesi, `fa_watchlist_v1`),
  `js/prefs.js` (son piyasa/sembol/zaman dilimi/ölçek, `fa_prefs_v1`).
- Arayüz: `js/ui/dom.js` (`$`, `escHtml`, `showToast`), `js/ui/header.js` (saatler, seans rozeti),
  `js/ui/controls.js` (piyasa sekmeleri, sembol, zaman dilimi, ölçek), `js/ui/watchlistBar.js` (çipler, düzenleme penceresi).
- `css/tailwind.input.css` → `css/tailwind.css` (derlenmiş, repoda tutulur), `tailwind.config.js`.
- `scripts/bumpVersion.mjs` — sürüm etiketi aracı.

## Kesin kurallar

1. **Sürüm etiketi (`?v=`)**: Tüm göreli importlar ve `index.html`'deki script/CSS bağlantıları aynı etiketi taşır.
   Yeni modül/import eklerken **mevcut etiketi aynen kullan**. CI `node scripts/bumpVersion.mjs --check` ile denetler.
2. **Tailwind**: CDN yok. Yeni bir Tailwind sınıfı kullandıysan `npm run build:css` çalıştır ve `css/tailwind.css`'i
   commit et; CI güncel olmayan CSS'i reddeder.
3. **XSS**: `innerHTML`'e giren her dış veri (haber başlığı, sembol adı…) kaçırılmalı.
4. **Kişisel veri**: Kullanıcının e-posta adresini kod, test, commit veya PR metnine yazma.
5. Saf hesaplama modülleri (formasyon, mum, göstergeler) DOM'a dokunmaz ve birim testlidir.

## Komutlar

```bash
npm ci                     # kök bağımlılıklar (eslint, tailwind)
npm run lint               # ESLint, CI'da --max-warnings 0
npm test                   # node:test birim testleri (tests/*.test.mjs)
npm run build:css          # Tailwind derle
npm run bump-version       # tüm ?v= etiketlerini atlat (--check: yalnız denetle)
```

## Çalışma düzeni

- Her iş kendi `claude/...` dalında yapılır ve PR ile `main`'e gelir; doğrudan `main`'e push yok, force-push yok.
- PR açmadan önce: `npm run lint`, `npm test`. Hata düzeltmelerinde önce hatayı yakalayan testi yaz.
- Birleştirme yalnızca kullanıcı açıkça isterse, CI yeşilken ve "merge commit" yöntemiyle yapılır.
