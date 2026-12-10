# Çekirdek Mod — Tasarım (1. adım)

Tarih: 2026-12-10 · Durum: onay bekliyor

## Neden
Yıllar içinde çok şey eklenip çıkarıldı; sistem karıştı, bir kısmı gereksiz kaldı. Hedef, uygulamayı ABD, BIST ve kripto
için kitabi kurallara dayalı bir formasyon + mum formasyonu motoru üzerine yeniden kurmak. Bu belge yalnız **ilk adımı**
kapsar: sistemi korunacak temel işlevlere indirmek. Sonraki adımlar (yeni motor, BIST/kripto, rejim barının genişlemesi)
ayrı ayrı konuşulacak.

## Korunanlar (davranış değişmeyecek)
- Ana sayfa düzeni: üst bar, dünya saatleri, arama (autocomplete), favoriler barı ve yönetimi, grafik + HUD, ölçek/mod düğmeleri
- Cloudflare Worker (Worker Ayarla / Kodu Kopyala), Yahoo veri katmanı (`dataService.js`)
- Bulut senkronizasyonu (giriş/çıkış, senkron)
- Çizim araçları (`chartDrawings.js`)
- Üst zaman dilimi (1W) teyidi ve lider endeks rüzgarı
- Potansiyel Etki Analizi kartı (`impactEngine.js`, `earningsPolicy.js`)
- ABD rejim barı + sektör pusulası (`usRegime.js`, `marketRegime.js`, `sectorRotation.js`)
- Mevcut formasyon + mum motoru (`patternEngine.js`, `patternRules.js`) — **geçici**; yeni motor yazılınca yerine geçer

## Kaldırılanlar
| Özellik | Başlıca dosyalar |
|---|---|
| Radar + alarm | `radarUniverses.js`, `features/radarAlarm.js`, radar modalı, `signalPipeline.js` |
| Sinyal günlüğü + takip kartları | `features/journal.js`, `journalCardRenderer.js`, günlük modalı, takip edilen sinyaller bölümü |
| İşlem planı + risk | `tradePlanAndBacktest.js`, `features/riskSizing.js`, plan/risk kutuları |
| RSI paneli | `rsiEngine.js`, RSI grafiği ve uyumsuzluk listesi |
| Opsiyon rehberi | `optionsPlanner.js`, opsiyon kartı |
| Kavram sözlüğü | `glossaryData.js`, sözlük/kavram modalları ve yardım düğmeleri |
| Raporu Kopyala | `symbolReport.js`, `features/symbolReportCard.js` |
| Öz-denetim ajanı | `selfAuditAgent.js`, `features/selfAudit.js`, denetim modalı |

Kaldırma sonrası hiçbir yerden çağrılmayan modüller (ör. `strategyConfig.js` parçaları) ve ilgili birim testleri de silinir.

## Yaklaşımlar
- **A. Yerinde budama (seçildi):** Kaldırılacaklar silinir, `app.js` bağlantıları temizlenir; korunanlara dokunulmaz.
  Her PR sonunda uygulama çalışır ve mevcut e2e testleri korunanları doğrular. Bedeli: `app.js` iskeleti küçülerek kalır.
- B. Temiz iskelet + taşıma: daha temiz sonuç ama tek büyük PR ve korunan incelikleri (saat, favori, senkron) bozma riski.
  Kullanıcı A'yı seçti; temiz iskelet ihtiyacı yeni motor adımında karşılanacak.

## Kararlar (benim önerim — itiraz edilebilir)
1. **Ekrandaki "Sinyal Durumu":** İşlem planı ve puan gidince kart yalnız bulunan formasyonu ve mum teyidini gösterir
   (adı, yönü, durumu). Kitabi hedef/stop gösterimi yeni motor adımında konuşulacak.
2. **Bulut:** Senkron favoriler, çizimler ve ayarlarla sınırlanır. Bulutta duran eski günlük/denetim verisi **silinmez**,
   yalnız okunmaz/yazılmaz. `firestore.rules` bu adımda değişmez.
3. **CSV yükleme** (veri alınamadığında yedek yol) kalır; istenirse sonra kaldırılır.
4. `usRegime.js`'in opsiyon planlayıcıya ve radar çizimine olan bağımlılığı kesilir; rejim barı aynı görünür.

## PR sırası
1. Araçlar: radar, günlük, öz-denetim, sözlük, Raporu Kopyala, opsiyon rehberi.
2. Analiz: RSI paneli, işlem planı + risk, `signalPipeline`; "Sinyal Durumu" sadeleşir; bulut köprüsü daraltılır.
3. Temizlik: kullanılmayan kod, testler, Tailwind CSS yeniden derleme.
Her PR: `npm run lint`, `npm test`, `npm run test:e2e`. Birleşince sürüm etiketini atlatan ayrı PR.

## Hedef dışı (sonraki adımlar)
Yeni formasyon/mum motoru, BIST ve kripto desteği, rejim barının BIST/kripto için genişlemesi.

## Başarısızlık sayılacaklar
Korunan bir işlevin davranışının değişmesi; buluttaki kullanıcı verisinin silinmesi; ara bir PR'da uygulamanın açılmaması.
