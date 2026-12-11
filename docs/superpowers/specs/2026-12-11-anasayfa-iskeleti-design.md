# Ana Sayfa İskeleti — Tasarım

Tarih: 2026-12-11 · Durum: onaylandı (görsel taslak üzerinden; 1H eklendi, LOG/LIN grafik köşesine taşındı)

## Neden
Sistem sıfırdan kuruluyor. Diğer her parça (veri, grafik, formasyon motoru, rejim, etki, bulut) bu sayfanın üzerine oturacak.
Düzen eski uygulamanınki korunarak kurulur; ABD'nin yanına BIST ve kripto eklenir.

## Düzen
```
┌───────────────────────────────────────────────────────────────────┐
│ ◆ Formasyon Asistanı      🇺🇸 NY 09:41 [Seans] | 🇹🇷 İST 17:41        │
│                                        [Bulut Giriş] [Worker Ayarla] │
├───────────────────────────────────────────────────────────────────┤
│ [ABD|BIST|Kripto] [ Sembol ara...        ] [Tara]  1H 4H 1D 1W      │
├───────────────────────────────────────────────────────────────────┤
│ İzleme Listesi: [NVDA] [AAPL] [THYAO·BIST] [BTC·Kripto] [☆ Ekle] [⚙] │
├────────────────────────────────────────┬──────────────────────────┤
│  NVDA  ABD · Günlük          [LOG|LIN] │  boş kart yuvaları        │
│              GRAFİK ALANI (boş)        │                           │
└────────────────────────────────────────┴──────────────────────────┘
```
Görsel taslak: koyu tema (ilk taslak). Grafik kartının başlığında aktif sembol ve "piyasa · zaman dilimi" yazar.
Geniş ekranda grafik 7/12, kartlar 5/12 sütun (eski düzen); dar ekranda alt alta. Renkler ve yazı tipleri eskisiyle aynı
(`appbg`, `panel`, `card`, `borderc`; Inter + JetBrains Mono).

## Bu adımda çalışanlar
- **Piyasa seçici (ABD | BIST | Kripto):** arama ve seans rozeti seçili piyasaya göre çalışır.
- **Sembol girişi:** kullanıcı kısa adı yazar; uygulama Yahoo sembolüne çevirir: ABD `NVDA` → `NVDA`, BIST `THYAO` → `THYAO.IS`,
  Kripto `BTC` → `BTC-USD`. Uzun biçim (`THYAO.IS`, `BTC-USD`) yazılırsa da kabul edilir. "Tara" seçili sembolü aktif yapar
  (veri çekme sonraki parça); aktif sembol başlıkta/grafik alanında yazar.
- **Saatler:** NY ve İstanbul saatleri her saniye. Seans rozeti seçili piyasaya göre:
  - ABD (NY saati, hafta içi): Ön seans 04:00–09:30, Açık 09:30–16:00, Seans sonrası 16:00–20:00, diğer zaman Kapalı.
  - BIST (İST saati, hafta içi): Açık 10:00–18:00, diğer zaman Kapalı.
  - Kripto: her zaman "7/24".
  Resmi tatiller ve yarım günler bilinmez (sonra eklenebilir).
- **İzleme listesi:** favoriler `{piyasa, sembol}` çifti olarak saklanır; çipte ABD dışındakiler küçük piyasa rozeti taşır.
  Her çip sembol, son fiyat ve günlük değişimi gösterir (yükseliş yeşil ▲, düşüş kırmızı ▼). Bu adımda veri olmadığı için
  fiyat ve değişim yerinde "—" yazar; veri katmanı adımında dolar (hisse: önceki kapanışa göre günlük %, kripto: 24 saat;
  açık seansta 30 sn'de bir yenileme; Türkçe ondalık virgül; para birimi gösterilmez).
  Çipe tıklamak piyasayı ve sembolü seçer. "☆ Ekle / ★ Çıkar" aktif sembol için; "⚙" düzenleme penceresi: listeyi görme, silme,
  sırayı değiştirme (yukarı/aşağı), varsayılana dönme. Liste tarayıcıda (localStorage) saklanır.
- **Zaman dilimi (1H/4H/1D/1W):** arama satırında. **Ölçek (LOG/LIN):** grafik alanının sağ üst köşesinde, grafiğin üstünde yüzer.
  Seçimler görünür ve hatırlanır; etkileri grafik parçasında.
- **Bulut ve Worker düğmeleri:** yerinde durur, tıklanınca "yakında" bildirimi verir.

## Kararlar (benim önerim)
1. Varsayılan izleme listesi: ABD NVDA, AAPL, SPY · BIST THYAO · Kripto BTC.
2. Son seçim (piyasa, sembol, zaman dilimi, ölçek) tarayıcıda hatırlanır; ilk açılış: ABD · NVDA · 1D · LOG.
3. Arama önerisi (yazarken açılan liste) bu adımda yok; Worker/Yahoo ile birlikte veri parçasında gelir.
4. Kod düzeni: saf modüller DOM'a dokunmaz ve birim testlidir —
   `js/markets.js` (piyasa tanımları, sembol çevirme), `js/session.js` (seans durumu hesabı),
   `js/watchlist.js` (liste işlemleri, saklama biçimi). Arayüz: `js/ui/*.js`, giriş `js/app.js`.
5. Sayfa son hali Playwright ile tarayıcıda açılıp ekran görüntüsüyle doğrulanır; kalıcı tarayıcı testi altyapısı
   ilk etkileşimli parça ağırlaşınca (grafik) yeniden kurulur.

## Yaklaşımlar
- **A. Piyasa seçici (seçildi):** aynı adlı sembollerde (ör. SOL) karışıklık yok; seans rozeti piyasaya göre.
- B. Tek arama, otomatik tanıma: daha sade ama yanlış piyasaya düşme riski.

## Sağ kart yuvaları (boş)
Fiyat Formasyonu, Mum Formasyonu (yan yana), Üst Zaman Dilimi · Endeks, Piyasa Rejimi (yan yana), Potansiyel Etki Analizi (tam genişlik).
Dar ekranda hepsi alt alta. Üst bar dar ekranda iki satıra bölünür (saat/düğmeler taşmaz).

## Hedef dışı
Veri çekme, grafik, arama önerileri, Worker ayarı, bulut senkronu, sağ kart içerikleri.
