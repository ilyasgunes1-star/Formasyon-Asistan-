# Arama önerileri ve piyasa ısı haritası — tasarım

**Tarih:** 2026-12-11 · **Durum:** onay bekliyor · **Önceki adım:** veri katmanı (birleşti: PR #54)

## Amaç ve neden

İki ekleme:

1. **Arama önerileri.** Arama kutusuna yazarken altında eşleşen semboller listelenir (ör. "thy" → THYAO · Türk Hava
   Yolları). Kullanıcı sembolün tam adını bilmek zorunda kalmadan açabilir.
2. **Piyasa ısı haritası.** Seçili piyasa sekmesinin (ABD / BIST / Kripto) ana endeksleri ve sektörleri, favoriler
   satırı ile grafik alanı arasında renkli kutular hâlinde görünür. **Kullanıcının amacı:** o piyasada hangi endekslerin
   ve sektörlerin yükselişte, hangilerinin düşüşte olduğunu tek bakışta görmek. Dönem seçici (1G / 1H / 1A) ile
   gün içi rotasyon ve haftalık/aylık sektör trendi görülür.

**Hedefler:** hızlı ve okunaklı bir piyasa özeti; grafikle aynı tazelikte fiyat; tıklayınca ilgili grafiğe geçiş.
**Hedef dışı:** piyasa değerine göre boyutlanan kutular (treemap), endeks bileşeni (hisse) bazında ısı haritası, haber,
sektör pusulası/rejim yorumu (ayrı bir adım). **Başarısızlık sayılır:** şerit grafiği yavaşlatır ya da Worker'ı/Yahoo'yu
fark edilir biçimde yorarsa (sık 429), renkler yanlış yön gösterirse, öneriler desteklemediğimiz bir sembolü açmaya
çalışırsa.

## Kullanıcıyla kararlaştırılanlar

| Konu | Karar |
|---|---|
| Öneri kaynağı | **Yahoo araması**, Worker'a eklenen yeni `/search` yolu üzerinden. Worker yeniden yayınlanacak. |
| Öneri kapsamı | Aktif sekmeyle sınırlanmaz; **ABD, BIST ve kripto sonuçları birlikte**, piyasa etiketiyle. Seçilen öneri başka piyasadaysa sekme kendiliğinden ona geçer. |
| Şerit içeriği | Seçili sekmenin **ana endeksleri + sektörleri**; kriptoda endeks yok → **büyük coinler**. |
| Şerit yeri | Favoriler satırı ile grafik alanı arasında. |
| Yenileme | Grafikle aynı sıklık: ABD seansta 5 sn / kapalıyken 1 dk; BIST 09:30–18:10 İST arası 15 sn / dışında 1 dk; kripto 5 sn. |
| Dönem | **1G / 1H / 1A** seçici. |
| Veri yaklaşımı | **B — canlı fiyat + günde bir çekilen kıyas kapanışları** (aşağıda). |

## Yaklaşımlar (ısı haritası verisi)

- **A — her yenilemede seçili dönemin tüm verisini çekmek.** Her 5/15 sn'de ~20 sembolün 1–3 aylık günlük kapanışı yeniden
  iner. Basit; ama geçmiş kapanışlar gün içinde değişmediği için israf, Worker/Yahoo yükü 1H/1A'da katlanır.
- **B — canlı fiyat + kıyas kapanışları (seçildi).** Canlı fiyat bugünkü hafif `spark range=1d` (kripto: Binance
  `ticker/24hr`) ile grafik sıklığında gelir. 1H/1A için kıyas kapanışları ayrı bir istekle **bir kez** çekilir, piyasa
  günü değişene kadar bellekte saklanır; değişim tarayıcıda hesaplanır. 1H/1A da canlı akar, ağ yükü 1G ile neredeyse aynı.
- **C — Worker'da hesaplamak** (Worker değişimleri hazır döner). Reddedildi: veri katmanında "ince Worker, mantık
  uygulamada ve testli" kararı alındı; her mantık değişikliği yeniden yayın ister.

## Keşif bulguları (bu ortamdan, 2026-12-11)

- `GET query1.finance.yahoo.com/v1/finance/search?q=…&quotesCount=…&newsCount=0` → 200. Her sonuçta `symbol`,
  `exchange`, `quoteType`, `shortname`/`longname`. Örnekler: "thy" → `THYAO.IS` (IST, EQUITY); "aselsan" → `ASELS.IS`;
  "s&p 500" → `^GSPC` (SNP, INDEX), `SPY` (PCX, ETF), `ES=F` (CME, FUTURE); "btc" → `BTC-USD` (CCC, CRYPTOCURRENCY);
  "bist 100" → `XU100.IS` ve `XU100_CFNNTLUS.IS` gibi türev endeksler; "garan" → `GARAN.IS`, `TKGBY` (OQX), Frankfurt fonları.
- `spark?range=3mo&interval=1d` → 200; her sembol için `timestamp[]` ve `indicators.quote[0].close[]` (~64 işlem günü
  hisse, ~92 gün kripto) + `meta.regularMarketPrice`. Son eleman bugünün (henüz kapanmamış) çubuğudur.
- Aşağıdaki tüm sembollere `spark` 200 ve fiyat döndü: `^GSPC ^IXIC ^DJI ^RUT ^VIX`, `XU100.IS XU030.IS XU050.IS` ve
  BIST sektör endeksleri (listede).

## Şerit içeriği (sabit listeler, `js/heatmapSets.js` gibi saf bir modülde)

Kısa sembol + Türkçe kısa etiket; sıra burada yazıldığı gibi.

**ABD** — endeksler: `^GSPC` S&P 500 · `^IXIC` Nasdaq · `^DJI` Dow · `^RUT` Russell 2000 · `^VIX` VIX.
Sektörler (SPDR sektör ETF'leri): `XLK` Teknoloji · `XLF` Finans · `XLV` Sağlık · `XLY` Zorunlu Olmayan Tüketim ·
`XLP` Temel Tüketim · `XLE` Enerji · `XLI` Sanayi · `XLB` Malzeme · `XLU` Kamu Hizmetleri · `XLRE` Gayrimenkul ·
`XLC` İletişim. (16 sembol)

**BIST** — endeksler: `XU100` BIST 100 · `XU030` BIST 30 · `XU050` BIST 50.
Sektörler: `XBANK` Banka · `XUSIN` Sınai · `XHOLD` Holding · `XELKT` Elektrik · `XGIDA` Gıda · `XULAS` Ulaştırma ·
`XTCRT` Ticaret · `XMANA` Metal Ana · `XKMYA` Kimya · `XINSA` İnşaat · `XILTM` İletişim · `XUTEK` Teknoloji ·
`XSGRT` Sigorta · `XGMYO` GYO · `XTEKS` Tekstil. (18 sembol)

**Kripto** — endeks yok: `BTC ETH SOL BNB XRP DOGE ADA AVAX LINK TRX` (10 coin, tek grup "Büyük coinler").

Her liste ≤ 20 → hisse tarafı tek `spark` isteğine sığar.

## Değişim hesabı

- **1G (hisse/endeks):** `fiyat / oncekiKapanis − 1` — mevcut `parseSpark` çıktısı (`chartPreviousClose`).
- **1G (kripto, Binance):** Binance `ticker/24hr` → **son 24 saatlik** değişim (kriptoda gün kapanışı yok). Yahoo
  yedeğinde Yahoo'nun `chartPreviousClose`'u. Kutu ipucunda "24 saat" yazılır.
- **1H / 1A:** `fiyat / kiyas − 1`. `kiyas` = **takvimle** hesaplanır: bugünün piyasa-yerel tarihinden 7 gün (1H) ya da
  1 takvim ayı (1A) geriye gidilir; o tarihte **ya da öncesinde** kapanmış son günlük çubuğun kapanışı. Hafta sonu ve
  tatiller kendiliğinden çözülür. Bugünün çubuğu kıyas olarak asla kullanılmaz.
  - Ay geriye: 31 Mart → 28/29 Şubat (ayın son günü sınırlanır).
  - Kıyas bulunamazsa (veri yok/eksik) kutu "—" gösterir, gri kalır.
- Piyasa-yerel tarih: ABD → New York, BIST → İstanbul, kripto → UTC (Binance günlük mumları UTC 00:00'da açılır).

## Veri akışı

### Worker (`worker/index.js`) — değişir, **yeniden yayın gerekir**

1. **`GET /search?q=…`** → Yahoo `v1/finance/search?q=<q>&quotesCount=15&newsCount=0&listsCount=0&enableFuzzyQuery=false`.
   `q` doğrulaması: trim sonrası 1–40 karakter; harf (Türkçe harfler dahil), rakam, boşluk ve `. - & ^ '` dışında karakter
   → 400. Önbellek TTL 60 sn. Diğer kurallar (origin, User-Agent, query1→query2 yedeği, `no-store`) mevcut yollarla aynı.
2. **`/spark`** isteğe bağlı `range` parametresi alır: `1d` (varsayılan, şimdiki davranış), `1mo`, `3mo`; `interval`
   her zaman `1d`. `1mo`/`3mo` TTL 60 sn. Başka değer → 400.
3. `SURUM` `'2026-12-11b'` olur; Worker Ayarla → Test et yeni sürümü gösterir. Eski Worker'la çalışan kullanıcıda öneriler ve
   1H/1A görünmez ama uygulama bozulmaz (aşağıda "Hatalar").

### Uygulama

- **`js/data/yahoo.js`**: `parseSearch(json)` → `[{market, symbol, ad, tur}]`. Eşleme:
  - `quoteType === 'CRYPTOCURRENCY'` ve sembol `-USD` ile biterse → `crypto`;
  - `exchange === 'IST'` ve `quoteType` `EQUITY`/`INDEX`/`ETF` → `bist` (varant/sertifika elenir — benim kararım);
  - ABD borsaları (`NMS NGM NCM NYQ ASE PCX BTS`) ve `^` ile başlayan `INDEX` sonuçları (`SNP DJI NIM WCB` gibi)
    → `us`. **OTC (`PNK`, `OQX` vb.) hariç** (benim kararım: gürültüyü azaltır; ör. "garan" aramasında `TKGBY` çıkmaz);
  - Geri kalan her şey (Frankfurt, Toronto, vadeli `=F`, fonlar) atılır.
  - Son süzgeç: `normalizeSymbol(market, kısaSembol)` null dönen her sonuç atılır (ör. `XU100_CFNNTLUS.IS`).
  - En çok 8 öneri, Yahoo'nun sırası korunur; aynı `market:symbol` tekrar etmez.
  - `ad` = `shortname || longname || symbol`, kırpılmış. **Ekrana `textContent` ile yazılır.**
- **`js/data/yahoo.js`**: `parseSparkSeries(json)` → `{ [yahooSym]: { t: number[], c: number[] } }` (null kapanışlar
  atılır).
- **`js/data/workerClient.js`**: `search(q, signal)` ve `sparkSeries(yahooSyms, range)` eklenir. `spark()` aynen kalır.
- **`js/data/binanceClient.js`**: mevcut `history`/`ticker24h` kullanılır; kripto 1H/1A kıyası için günlük mumlar
  (`1d`, son ~35 gün) çekilir. Gerekirse küçük bir yardımcı eklenir; yeni uç yok.
- **Saf hesap modülü** (ör. `js/heatmap.js`): `referenceClose({t, c}, now, tz, period)` ve
  `changeFor(period, quote, ref)`; renk kademesi `heatColor(degisim, period)`. DOM'a dokunmaz, birim testli.
- **Veri modülü** `js/data/heatmapFeed.js`: `createHeatmapFeed({worker, binance, now, timers, isHidden, onData})` →
  `{ setMarket(market), setPeriod(period), refresh(), stop() }`.
  - Canlı fiyat: hisse piyasası → `worker.spark(semboller)`; kripto → Binance `ticker24h` (listede olanlar), olmazsa
    Yahoo `spark` (`-USD`). `quotes.js`'teki kripto kolu mantığıyla aynı.
  - Kıyas kapanışları: 1H/1A seçildiğinde ve henüz yoksa **bir kez** çekilir (hisse: `sparkSeries(…, '3mo')`; kripto:
    Binance günlük mumlar, yedek `sparkSeries(…, '3mo')`), piyasa başına bellekte tutulur; piyasa-yerel tarih
    değişince yenilenir. 1G'de kıyas çekilmez.
  - Yenileme aralığı: grafikle aynı kurallar — `refreshMs(market, …)`'ın şerit için uygun bir karşılığı (kripto 5 sn,
    ABD seansta 5 sn / kapalı 1 dk, BIST 15 sn / 1 dk). Sekme gizliyken zamanlayıcı durur, görünür olunca hemen yenilenir.
  - Eski istek sonuçları (piyasa/dönem değiştikten sonra gelenler) yok sayılır (`gen` sayacı, `quotes.js`'teki gibi).
  - Çağrı sayısı: canlı fiyat için hisse piyasasında tek `spark`, kriptoda tek `ticker24h`. Grafik ve favorilerden
    bağımsızdır; aynı sembol iki yerde olsa da ayrı çekilir (basitlik; Worker önbelleği 4 sn tekrarı karşılar).
- **Tercih**: seçili dönem `fa_prefs_v1` içinde `heatPeriod` alanında saklanır (`'1d' | '1w' | '1m'`, varsayılan `'1d'`);
  `parsePrefs` doğrular.

## Arayüz

### Arama önerileri (`js/ui/searchSuggest.js`)

- Mevcut `#symbolInput` altında açılan liste (`role="listbox"`, girişte `aria-expanded`, `aria-activedescendant`).
- Yazmayı bıraktıktan **250 ms** sonra sorgu; 1 karakterden itibaren. Yeni tuş vuruşu önceki isteği iptal eder
  (`AbortController`); yalnızca son sorgunun yanıtı gösterilir.
- Satır: `[piyasa rozeti] SEMBOL  ad`, ör. `BIST  THYAO  Türk Hava Yolları`.
- **Klavye:** ↑/↓ gezinir; Enter seçili öneriyi açar (öneri seçili değilse mevcut "Tara" davranışı: aktif sekmede
  sembol olarak açar); Esc listeyi kapatır; odak dışına tıklayınca kapanır. Fareyle tıklama açar.
- Seçilen öneri `openSymbol(market, symbol)` ile açılır; piyasa farklıysa sekme de değişir.
- Worker yoksa ya da `/search` hata verirse liste hiç açılmaz; Tara her zamanki gibi çalışır (sessiz düşüş).
- Sonuç yoksa listede tek satır: "Eşleşme yok".

### Isı haritası şeridi (`js/ui/heatmapBar.js`)

- Yeri: `<header>` içindeki favoriler satırının hemen altı, `<main>`'den önce; tam genişlik.
- Sol üstte küçük dönem seçici: `1G · 1H · 1A` (basılı düğme stili, mevcut TF düğmeleriyle aynı görünüm).
- Kutular eşit boyutlu; iki grup: **Endeksler** | **Sektörler** (kriptoda tek grup). Masaüstünde satıra sarar (~2 satır);
  dar ekranda yatay kaydırma.
- Kutu içeriği: kısa Türkçe etiket + değişim yüzdesi (`formatChange`). İpucu (`title`): sembol, fiyat, dönem açıklaması.
- **Renk:** değişimin işaretine göre yeşil/kırmızı, büyüklüğüne göre 4 koyuluk kademesi. Doyma eşiği döneme göre:
  1G ±%3, 1H ±%6, 1A ±%12 (bu eşiklerde ve üstünde en koyu). Kademeler eşiğin %25 / %50 / %75 / %100'ünde (benim kararım). |değişim| < %0,1 → nötr gri. Veri yok → gri + "—".
- Tıklama: `openSymbol(market, symbol)` (endeks/sektör ETF'i/coin grafikte açılır).
- Kaynak/tazelik: şeridin sağ ucunda küçük metin, ör. "Yahoo · 15 sn · ~15 dk gecikmeli" ya da "Binance · 5 sn"
  (mevcut `sourceLabel` mantığına paralel) ve son güncelleme saati.
- Worker yoksa (hisse sekmeleri): şerit tek satır mesaj gösterir: "Endeks verisi için Worker'ı ayarlayın" + Worker Ayarla
  düğmesi. Kripto sekmesi Worker olmadan Binance'le çalışır.
- Sekme değişince şerit o piyasaya geçer (`state.viewMarket` izlenir, `prefs.market` değil).

## Hatalar ve uç durumlar

- Eski Worker (yeni yolları bilmiyor) → `/search` 400 "Bilinmeyen yol", `/spark?range=3mo` eski Worker'da `range`'i
  yok sayıp 1 günlük veri döner. Uygulama bunu fark etmeli: `/health` yanıtındaki `surum` eskiyse ya da seri uzunluğu kıyası bulmaya yetmezse 1H/1A kutuları "—"
  gösterir ve şerit ipucunda "1H/1A için Worker'ı güncelleyin" yazar. Öneriler sessizce kapalı kalır.
- Yahoo 429/5xx → mevcut kurallar (Worker query2'ye düşer; uygulamada son değerler kalır, bir sonraki turda tekrar).
- `^VIX` normal renk kuralıyla boyanır (yükseliş yeşil) — etiketi "VIX" olduğundan yanlış okunma riski kabul edildi (benim kararım).
- Kripto coini Binance'te yoksa Yahoo yedeği; o da yoksa kutu "—".

## Test

- Saf modüller `node:test` ile: `parseSearch` (gerçek, kırpılmış Yahoo arama yanıtı fixture'ları: thy, s&p 500, btc,
  bist 100, garan), `parseSparkSeries`, `referenceClose` (hafta sonu, tatil, ay sonu 31→28, bugünün çubuğu hariç,
  eksik veri), `changeFor`, `heatColor` eşikleri, `parsePrefs` `heatPeriod`.
- Worker: `/search` doğrulama (geçerli/geçersiz `q`, Türkçe harf, uzunluk), `/spark` `range` izin listesi.
- `heatmapFeed` ve arama: sahte `worker`/`binance`/`timers` ile — yenileme aralıkları, eski yanıtın yok sayılması,
  kıyasın bir kez çekilmesi ve gün değişince yenilenmesi, gizli sekmede durma, Worker yokken davranış.
- Playwright (sahte veri) ile görsel kontrol: şerit üç sekmede, dönem değişimi, öneri listesi klavye ile.

## Kurucuya bırakılanlar

Dosya/fonksiyon adlarının kesin hâli, renk kademelerinin tam Tailwind tonları, kutu genişliği ve tipografi, öneri
listesinin görsel ayrıntıları — mevcut koyu temayla uyumlu olmak şartıyla.
