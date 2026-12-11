# Veri katmanı ve mum grafiği — tasarım

**Tarih:** 2026-12-11 · **Durum:** onay bekliyor · **Önceki adım:** ana sayfa iskeleti (birleşti: PR #53)

## Amaç

Ana sayfa iskeletine gerçek veriyi bağlamak:

1. Yeni, ince bir **Cloudflare Worker** (Yahoo vekili).
2. Uygulama tarafında **mum verisi** (ABD, BIST, kripto; 1H / 4H / 1D / 1W) ve **sık yenileme**.
3. Kripto için **Binance öncelikli, Yahoo yedekli** kaynak seçimi ve canlı akış.
4. **Mum grafiği** (lightweight-charts, repoda sabit sürüm).
5. **Favoriler barında fiyat ve değişim**.
6. **Worker Ayarla** penceresi (URL + test + kodu kopyala).

Kapsam dışı (sonraki adımlar): sembol arama önerileri, haberler, bulut senkronu, çizim araçları,
formasyon/mum motoru, üst zaman dilimi, etki analizi, rejim barı. Sola kaydırınca daha eski veri yükleme (lazy load) yok.

## Kullanıcıyla kararlaştırılanlar

| Konu | Karar |
|---|---|
| Worker | Sıfırdan yeni Worker yazılır; eski Worker kodu taşınmaz. |
| Yaklaşım | **A — ince Worker**: Worker yalnızca vekil + kısa önbellek; tüm mantık uygulamada, saf ve testli modüllerde. |
| ABD yenileme | Seans içinde (ön seans / açık / seans sonrası dahil) **5 sn**, kapalıyken **1 dk**. |
| BIST yenileme | Açıkken **15 sn**, kapalıyken 1 dk. Grafik başlığında "Yahoo verisi ~15 dk gecikmeli" notu. |
| Kripto | **Binance** (canlı akış + geçmiş) birincil; coin Binance'te yoksa ya da Binance'e ulaşılamazsa **Yahoo** (`BTC-USD`) 5 sn yenileme ile yedek. Grafik başlığında kaynak etiketi. |
| Geçmiş | 1H: son 1 yıl · 4H: son 2 yıl · 1D: son 10 yıl · 1W: tüm geçmiş. |
| İlk görünüm | Grafik son kısımla açılır (ör. 1D'de ~6 ay); kullanıcı geri kaydırarak tüm yüklü geçmişi görür. |

## Keşif bulguları (bu ortamdan, 2026-12-11)

- Yahoo `v8/finance/chart` → 200 (ABD, `.IS`, `-USD` hepsi çalışıyor).
- Yahoo `v7/finance/spark?symbols=…&range=1d&interval=1d` → 200; her sembol için `regularMarketPrice` ve
  `chartPreviousClose` geliyor → **favori fiyatları ve günlük % için yeterli**. Tek istekte **en çok 20 sembol**.
- Yahoo `v7/finance/quote` → **401** (crumb ister) → **kullanılmayacak**.
- `api.binance.com` → **451 "restricted location"** (bu sunucunun bölgesinden). Türkiye'den tarayıcıda büyük ihtimalle
  çalışır ama garanti değil.
- `data-api.binance.vision` (Binance'in herkese açık piyasa verisi aynası) → 200 (klines, ticker/24hr, exchangeInfo).
  → Binance REST için uç sırası: önce `api.binance.com`, hata/451'de `data-api.binance.vision`.
  WebSocket için: önce `wss://stream.binance.com:9443`, olmazsa `wss://data-stream.binance.vision`.
- Binance herkese açık uçları CORS'a izin verir → **kripto Worker olmadan da çalışır**; Worker yalnızca Yahoo için gerekir.

## Mimari

```
Tarayıcı (GitHub Pages)                                  Dış servisler
┌───────────────────────────────────────────┐
│ app.js ── feed.js (orkestra, zamanlayıcı) │──► Worker ──► Yahoo v8 chart / v7 spark
│              │                            │
│              ├─ binanceClient.js ─────────┼──► api.binance.com → data-api.binance.vision
│              │                            │    (REST + WebSocket)
│              ├─ saf modüller (testli)     │
│              └─ ui/chart.js (lightweight-charts)
└───────────────────────────────────────────┘
```

### 1. Worker (`worker/index.js`)

Cloudflare modül sözdizimi (`export default { fetch }`), bağımlılıksız, tek dosya. Repoda durur; uygulama
"Kodu kopyala" düğmesinde bu dosyayı `fetch` ile metin olarak okuyup panoya kopyalar (kodu JS içine gömme yok →
ters tırnak/`${` kaçırma derdi yok). Kullanıcı Cloudflare panosunda yapıştırıp yayınlar.

Uçlar (hepsi `GET`):

| Uç | Parametreler | Yahoo karşılığı |
|---|---|---|
| `/health` | — | yok; `{ok:true, surum:"…"}` döner |
| `/chart` | `symbol`, `interval` (`60m`,`1d`,`1wk`), `range` (`1d`,`5d`,`1mo`,`1y`,`2y`,`10y`,`max`) | `v8/finance/chart/{encodeURIComponent(symbol)}?interval&range&includePrePost=false` |
| `/spark` | `symbols` (virgüllü, en çok 20) | `v7/finance/spark?symbols&range=1d&interval=1d` |

Kurallar:

- **Girdi doğrulama**: sembol `^[A-Z0-9^.=-]{1,20}$`, interval/range beyaz liste; aykırıysa 400.
  Worker serbest URL vekili değildir; yalnızca bu iki Yahoo yoluna gider.
- **Origin koruması**: `Origin` başlığı izinli değilse 403. İzinli: tam eşitlikle `https://ilyasgunes1-star.github.io`;
  yerel deneme için `new URL(origin)` ile `protocol === 'http:'` ve `hostname` ∈ {`localhost`, `127.0.0.1`} (port serbest).
  Önek/regex eşleşmesi yok (`http://localhost.evil.com` geçmemeli). Ek origin için isteğe bağlı `ALLOWED_ORIGINS`
  (virgüllü, tam eşitlik). Origin'siz istek yalnızca `/health`'e izinli.
  Not: Origin tarayıcı dışından taklit edilebilir; bu yalnızca başka sitelerin Worker'ı kullanmasını engeller, kimlik
  doğrulama değildir. Asıl koruma, Worker'ın yalnızca beyaz listedeki iki Yahoo yoluna gitmesidir.
- **CORS**: izinli origin'e `Access-Control-Allow-Origin` aynen yansıtılır; `OPTIONS` ön uçuşu yanıtlanır.
- **User-Agent**: Yahoo, UA'sız isteğe 429 veriyor → Worker her istekte sabit bir tarayıcı `User-Agent` gönderir.
- **Yahoo yedek ana makinesi**: önce `query1`, ağ hatası / 5xx / 429'da `query2`.
- **Önbellek (yalnızca özel alan adında etkili)**: Cloudflare Cache API `*.workers.dev` üzerinde çalışmaz; Yahoo ayrıca
  `cache-control: private, no-store` ve `vary: Origin` döner. Bu yüzden: yanıt yeni bir `Response`'a kopyalanır,
  `Cache-Control: public, max-age=N` yazılır, `Set-Cookie`/`Vary` silinir, `ctx.waitUntil(cache.put(…))` ile saklanır;
  `caches` yoksa ya da hata verirse sessizce atlanır. Süreler: `/spark` 4 sn; `/chart` kısa aralık (`range ≤ 5d`) 4 sn;
  diğer `/chart` 60 sn. Tarayıcıya giden yanıtta `Cache-Control: no-store` (yenileme her zaman taze sorar).
  workers.dev'de önbellek olmadan da tasarım çalışır; bu yalnızca "olsa iyi olur" katmanıdır.
- Yahoo'nun JSON gövdesi **dönüştürülmeden** iletilir (ince Worker). Yahoo 404 → 404 aynen.
- Hata gövdesi her zaman `{hata:"…"}` JSON.

Worker birim testlenir: Node 20'de `Request`/`Response`/`fetch` global; test `globalThis.fetch`'i sahteyle değiştirir,
`caches` yoksa önbellek atlanır.

### 2. Saf modüller (DOM'a dokunmaz, birim testli)

| Modül | Sorumluluk |
|---|---|
| `js/data/timeframes.js` | TF planı: her (piyasa, kaynak, TF) için `{interval, range}` ya da Binance `{interval, gün}`; 4H'nin 60m'den mi toplanacağı; kuyruk yenilemede kullanılacak kısa `range`; **yenileme aralığı** `refreshMs(market, seansDurumu, kaynak)`. |
| `js/data/yahoo.js` | `parseChart(json, interval)` → `{bars:[{t,o,h,l,c,v}], meta:{currency, exchangeTz, regularStart, …}}` (null OHLC satırları atılır, zamana göre sıralı, tekrarsız; **zamanlar ızgaraya indirilir**, aşağıya bkz.). `parseSpark(json)` → `{[yahooSembol]: {fiyat, oncekiKapanis, zaman}}`. Bozuk/eksik girdide hata fırlatmaz, boş döner. |
| `js/data/binance.js` | `toBinanceSymbol('BTC')` → `BTCUSDT` (WS akış adı için küçük harf: `btcusdt@kline_1h`); `parseKlines(arr)`; `parseKlineMessage(ws)` → `{bar, kapandi}`; `parseTicker24h(arr)`; `planKlineRequests(baslangic, bitis, interval)` → 1000'lik sayfa listesi. |
| `js/data/candles.js` | `aggregate4h(bars, market)` (aşağıda); `mergeTail(bars, tail)` → aynı zamanlı mumu değiştirir, yenileri ekler, eskileri bozmaz; `toChartTime(bar, tf, tz)` (aşağıda). |
| `js/format.js` | Türkçe sayı biçimi: `formatPrice(1234.5)` → `1.234,50`; büyüklüğe göre ondalık (≥1000: 2, ≥1: 2, <1: 4–6 anlamlı); `formatChange(-0.0347)` → `−3,47%` ve yön (`yukari/asagi/notr`). |

**Yahoo mumlarını ızgaraya oturtma** (`parseChart` içinde): Yahoo'nun son satırı mumun başlangıcı değil, son işlem
anıdır (ör. BIST 60m'de 11:11:28; SPY'de 15:30 mumundan sonra ayrı bir 16:00 satırı; 1wk'da son satır Pazartesi değil
son işlem günü). Her satırın zamanı kendi kovasının başına indirilir — 60m: o günün ilk mumundan (ya da
`currentTradingPeriod.regular.start`'tan) itibaren 1 saatlik ızgara; 1d: piyasa saat diliminde gün; 1wk: haftanın
Pazartesi'si. Aynı kovaya düşen satırlar birleştirilir (o = ilk, h/l genişletilir, c = son, v toplanır). Böylece
`mergeTail` her yoklamada sahte mum üretmez.

**4H toplama** (yalnızca Yahoo kaynağında; Binance zaten yerel `4h` verir):
- ABD ve BIST: sınırlar sabit saatten değil **veriden** türetilir: her işlem gününün ilk 60m mumundan başlayarak 4'er
  mumluk demetler (ABD: 09:30–13:30 + 13:30–16:00; BIST'te Yahoo mumları 09:30'da başlar → 09:30–13:30 + 13:30–18:00).
- Kripto (Yahoo yedeği): UTC 00:00'dan itibaren 4 saatlik dilimler (Binance ile aynı hizalama).
- Demet: `o` = ilk açılış, `h`/`l` = en yüksek/düşük, `c` = son kapanış, `v` = toplam.

**Grafik zamanı**: lightweight-charts zamanı UTC gösterir. Gün içi (1H/4H) mumlar piyasanın saat dilimine kaydırılır
(ABD → New York, BIST → İstanbul, kripto → İstanbul); 1D/1W mumlar piyasa saat diliminde `YYYY-MM-DD` iş günü
dizgisine çevrilir. Böylece eksende görünen saat, borsanın kendi saatidir. Yaz/kış saati geçişleri `Intl` ile hesaplanır.

### 3. Etkili modüller (ağ, zamanlayıcı)

| Modül | Sorumluluk |
|---|---|
| `js/data/workerClient.js` | Worker URL'si (`fa_worker_url_v1`, yalnızca `https://` kabul); `getChart`, `getSpark` (20'lik parçalara böler), `health`; 10 sn zaman aşımı, `AbortSignal` desteği. **Varsayılan URL yok**: ayarlanmamışsa açık bir "Worker ayarlanmadı" hatası. |
| `js/data/binanceClient.js` | REST uç yedeği: `api.binance.com` 451'i CORS'suz döndüğü için tarayıcıda yalnızca `TypeError` görünür → **her ağ hatasında** `data-api.binance.vision`'a geçilir ve çalışan uç oturum boyunca hatırlanır. Sembolün listede olup olmadığı `exchangeInfo?symbol=XUSDT` ile (parametresiz hali 18 MB!) denetlenir, `status === 'TRADING'` aranır, sonuç oturum boyunca hatırlanır; geçmişi sayfalayarak çeker (sayfalar sırayla), WebSocket `@kline_<tf>` akışı; kopunca artan beklemeyle (1, 2, 4… en çok 30 sn) yeniden bağlanır, birincil WS iki kez açılamazsa yedek WS'e geçer. **Her yeniden bağlanmada** (Binance bağlantıları en geç 24 saatte kapanır) ve sekme yeniden görünür olunca önce REST ile kısa bir kuyruk çekilip `mergeTail` yapılır, böylece kopukluk süresindeki mumlar eksik kalmaz. |
| `js/data/feed.js` | Orkestra. `open({market, symbol, tf})`: önceki akışı/zamanlayıcıyı durdurur, geçmişi yükler, sonra yenilemeyi başlatır; olayları dinleyiciye iletir: `onHistory(bars, kaynak)`, `onBar(bar)`, `onStatus({kaynak, etiket, durum, hata})`. Her `open` bir **istek kimliği** alır; eski isteğin geç gelen yanıtı yok sayılır. Sekme gizliyken (`document.hidden`) yoklama durur, görünür olunca hemen bir yenileme yapılıp devam edilir. |
| `js/data/quotes.js` | Fiyat ve değişimin **tek kaynağı** (hem favori çipleri hem grafik başlığı): hisseler için Worker `/spark` (`regularMarketPrice`, `chartPreviousClose` — `range=1d`), kripto için Binance `ticker/24hr` (tek istek, sembol dizisi; **yalnızca listede olduğu bilinen semboller** gönderilir, çünkü tek geçersiz sembol tüm isteği 400 yapar) — Binance'te olmayan coin ya da Binance hatasında Yahoo spark. Grafik verisinin `chartPreviousClose`'u isteğin aralığına göre değiştiği için değişim **grafik verisinden hesaplanmaz**; başlıktaki son fiyat ise canlı mumdan güncellenir. Açık olan sembol listede olmasa da sorguya eklenir. Her 15 sn (tüm piyasalar kapalıysa ve listede kripto yoksa 1 dk), gizli sekmede durur. |

**Kaynak seçimi (kripto)**: `binanceClient.isListed(sym)` doğruysa Binance; değilse ya da Binance REST'in iki ucu da
başarısızsa Yahoo (Worker gerekir). Binance geçmişi gelip akış kurulamazsa, grafik Binance'te kalır ve 5 sn REST
kuyruk yoklamasına düşer (etiket "Binance · 5 sn").

**Yenileme (Yahoo)**: geçmiş bir kez yüklenir; sonra her aralıkta kısa bir kuyruk istenir (60m → `range=1d`,
4H → 60m `range=5d` ve son demetler yeniden toplanır, 1D → `range=5d`, 1W → `range=1mo`) ve `mergeTail` ile birleştirilir.
Seans durumu her yenilemede `session.js`'ten yeniden okunur; seans açılınca aralık kendiliğinden 5 sn'ye iner.
BIST'te Yahoo mumları 09:30'da başladığı için `refreshMs` BIST'i 09:30–18:10 arasında "aktif" sayar (rozetteki
`session.js` 10:00 açılışı değişmez).

### 4. Arayüz

- **Grafik** (`js/ui/chart.js`): lightweight-charts **5.4.0**, `vendor/lightweight-charts/lightweight-charts.standalone.production.mjs`
  olarak repoya konur (CDN yok; Apache-2.0 lisans dosyası yanında; kütüphanenin kendi atıf logosu açık kalır).
  İçe aktarma: `import { createChart, CandlestickSeries, HistogramSeries, PriceScaleMode } from '../../vendor/…/lightweight-charts.standalone.production.mjs?v=…'`;
  seriler v5 API'siyle `chart.addSeries(CandlestickSeries, …)`.
  Mum serisi + altta hacim histogramı: hacim `priceScaleId: ''` bindirme ölçeğinde, `scaleMargins {top: 0.8, bottom: 0}`.
  Koyu tema renkleri mevcut tasarımla uyumlu (yükselen yeşil, düşen kırmızı).
  LOG/LIN yalnızca `chart.priceScale('right').applyOptions({mode})` ile değişir (hacim ölçeği etkilenmez, yeniden yükleme yok).
  Fiyat hassasiyeti sembole göre: seriye `priceFormat {precision, minMove}` verilir (1'in altındaki coinlerde 4–8 ondalık);
  eksen etiketleri `localization.priceFormatter` ile `format.js`'e bağlanır (Türkçe ondalık virgül).
  Boyut: grafik, göreli konumlu kabın içinde `absolute inset-0` bir div'e kurulur, `autoSize: true` (içeriğe göre büyüme
  döngüsü olmasın); LOG/LIN düğmeleri bu div'in üstünde durur.
  İlk görünüm: 1H ~1 ay, 4H ~3 ay, 1D ~6 ay, 1W ~3 yıl.
- **Grafik başlığı**: `#activeSymbol`, son fiyat + günlük değişim, kaynak etiketi:
  `Binance · canlı` · `Binance · 5 sn` · `Yahoo · 5 sn` · `Yahoo · 15 sn · ~15 dk gecikmeli` · `Yahoo · 1 dk · piyasa kapalı`.
  Etiket yanında son güncelleme saati.
- **Boş/hata durumları** (grafik alanında ortada metin, gerekirse düğme):
  - Worker ayarlı değil ve sembol hisse → "Hisse verisi için Worker'ı ayarlayın" + **Worker Ayarla** düğmesi.
  - Sembol bulunamadı (Yahoo 404 / boş sonuç, Binance'te yok ve Yahoo'da da yok) → "SEMBOL bulunamadı".
  - Ağ hatası → son veriler ekranda kalır, etiket kırmızı "bağlantı hatası · yeniden deneniyor", sonraki aralıkta tekrar.
  - Yükleniyor → ince bir "Yükleniyor…" yazısı.
- **Favori çipleri**: `[data-price]` → `1.234,50`, `[data-change]` → `+1,25%` yeşil / `−0,80%` kırmızı; veri yoksa "—".
  Hisselerde değişim = önceki kapanışa göre günlük; kriptoda 24 saatlik (Binance) ya da UTC gününe göre (Yahoo yedeği).
  Para birimi yazılmaz.
- **Worker Ayarla penceresi** (`js/ui/workerModal.js`, `#workerBtn` açar): URL alanı, **Test et** (`/health` + bir
  `/chart?symbol=SPY` denemesi; sonucu "Çalışıyor (sürüm …)" ya da hatanın açıklaması), **Kaydet**, **Kodu kopyala**
  (`worker/index.js` pencere açılırken önceden okunur; tıklamada beklemeden `navigator.clipboard.writeText` çağrılır —
  Safari/iOS gecikmeli yazmayı reddeder; olmazsa kod seçilebilir bir `<textarea>`'da gösterilir),
  kısa kurulum adımları (Cloudflare → Workers → Create → kodu yapıştır → Deploy → URL'yi buraya yaz).
  Esc / dış tıklama kapatır. Tüm dış metin `textContent` ile basılır.

### 5. Hata ve sınır durumları

- Yahoo bazen son mumu null alanlarla ya da yinelenen zamanla verir → `parseChart` atar/tekilleştirir.
- Sembol değişirken eski istek dönerse → istek kimliğiyle yok sayılır, eski WS kapatılır.
- Binance sayfalamada bir sayfa düşerse → bir kez tekrar; yine olmazsa o ana kadar gelenle devam (etiket uyarır).
- Spark'ta geçersiz sembol hata vermez, sonuçta yer almaz → o çip "—" kalır.
- Spark 20 sembol sınırı → `getSpark` parçalara böler; bir parça başarısız olursa diğerleri yine işlenir.
- localStorage'daki bozuk Worker URL'si → yok sayılır, "ayarlanmadı" sayılır.
- Kripto sembolü Binance'te `USDT` çifti olmayan bir coin ise (ör. yalnızca BTC çifti) → Yahoo'ya düşer.

### 6. Test

- Saf modüller: `tests/timeframes.test.mjs`, `tests/yahoo.test.mjs`, `tests/binance.test.mjs`, `tests/candles.test.mjs`,
  `tests/format.test.mjs` — gerçek yanıtlardan kısaltılmış örnek JSON'lar `tests/fixtures/` altında.
  Kapsanacaklar: null satırlar, son satırın ızgaraya indirilip birleştirilmesi (BIST 11:11:28, SPY 16:00, 1wk son gün),
  4H veriden türetilen demetler (ABD 13:30–16:00 yarım demet, BIST 09:30 başlangıcı), yaz saati geçişi haftası,
  `mergeTail` (aynı zaman değiştir / yeni ekle / boş kuyruk), sayfa planı sınırları, Türkçe biçim, `refreshMs` tablosu.
- Worker: `tests/worker.test.mjs` — origin reddi (`localhost.evil.com` dahil), `/health` origin'siz, doğrulama 400'leri,
  sembolün yolda kaçırılması (`^GSPC` → `%5EGSPC`), User-Agent gönderimi, query1→query2 yedeği, spark 20 sınırı, CORS başlıkları.
- Tarayıcı denetimi (Playwright, yerel sunucu, ağ istekleri sahte yanıtlarla): grafik çiziliyor, TF ve LOG/LIN
  değişiyor, kaynak etiketi doğru, favori çiplerinde fiyat görünüyor, Worker penceresi açılıp kapanıyor, 320 px taşma yok.
- CI'ya yeni iş eklenmez; yeni testler mevcut `node --test tests/*.test.mjs` ile koşar. `vendor/` ESLint dışında tutulur;
  `worker/**/*.js` için ayrı bir ESLint bloğu eklenir (modül, Worker globalleri `caches` vb., `no-undef`).

### 7. Teslim ve kurulum

- Tek PR. PR açıklamasında **"Worker yeni: Cloudflare'de yeni Worker olarak yayınlanmalı ve URL'si Worker Ayarla
  penceresine girilmeli"** notu bulunur.
- Sürüm etiketi aynı kalır (`20261211a1`) — yeni dosyalar mevcut etiketle içe aktarılır; birleştirmeden sonra gerekirse
  `npm run bump-version`.
- Yeni dosyalar: `worker/index.js`, `vendor/lightweight-charts/*` (+ LICENSE), `js/data/*.js`, `js/format.js`,
  `js/ui/chart.js`, `js/ui/workerModal.js`, testler ve fixture'lar. Değişenler: `index.html`, `js/app.js`,
  `js/ui/watchlistBar.js`, `eslint.config.mjs`, `CLAUDE.md` (modül listesi), `css/tailwind.css`.

## Açık bırakılan (bilerek)

- Sola kaydırınca daha eski veri yükleme.
- Yahoo ön/son seans mumları (yalnızca normal seans gösterilir; ABD'de 5 sn yenileme ön/son seansta da çalışır ama
  grafik normal seans mumlarını gösterir, başlıktaki fiyat Yahoo'nun `regularMarketPrice`'ıdır).
- Worker URL'sinin cihazlar arası taşınması → bulut senkronu adımında.
