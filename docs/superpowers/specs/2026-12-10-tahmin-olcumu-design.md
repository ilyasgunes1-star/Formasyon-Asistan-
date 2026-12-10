# Tahmin Gücü Ölçümü ve Sadeleştirme (Proje A) — Tasarım

Tarih: 2026-12-10 · Durum: onay bekliyor

## Amaç ve neden

Kullanıcı sistemi aktif işlemde (birkaç gün – birkaç hafta, güçlü potansiyelde birkaç ay) karar desteği olarak
kullanacak: radar sinyaline bakıp hisse al/sat ya da call/put kararı verecek, kendi bulduğu hisseyi de sistemle
değerlendirecek. Ana amaç sermayeyi büyütmek.

10 Aralık 2026 testi (`benchmarks/tahmin_testi_1d_20261210.md`, 150 rastgele hisse, 1D, 2010–2026) canlı sistemin
görülmemiş dönemde (2023–2026) şanstan ayırt edilemediğini gösterdi: +0,11R/işlem, %95 GA [−0,05; +0,30];
4 slotlu portföyde sıralama rastgelenin %9'undan iyi; 2020–2022'de −0,24R. Filtresiz formasyon kırılımı ise
+0,18R [+0,08; +0,28] verdi, yani filtreler katkı vermiyor; Monte Carlo stop-risk tavanı kârlı işlemleri eliyor.

Bu sonuçla neyin işe yaradığını bilmeden yeni özellik eklemek anlamsız. Proje A, sistemin **gerçekten bir avantajı
olup olmadığını dürüstçe ölçecek araçları** kurar ve bu ölçümle sistemi sadeleştirir. B (momentum/göreceli güç,
bilanço sonrası sürüklenme) ve 1 saatlik makine öğrenmesi deneyi bu ölçüm altyapısına dayanır; ayrı projelerdir.

## Hedefler

1. **Rastgele giriş karşılaştırması:** Her gerçek işlem için aynı hissede, aynı yönde, aynı dönemde rastgele bir
   günde, aynı risk mesafesiyle (ATR katı olarak) ve aynı çıkış kurallarıyla açılan eşleşmiş işlemler. Sistem bunu
   anlamlı biçimde geçmiyorsa avantaj formasyondan değil piyasanın genel yönünden geliyor demektir.
2. **Al-tut karşılaştırması:** İşlem başı %1 risk ve slot sınırıyla oluşan sermaye eğrisi; aynı dönemde SPY
   al-tut ile yıllık getiri, maksimum düşüş ve risk-ayarlı getiri (Sharpe) karşılaştırması.
3. **Düşüş (SHORT) yönü:** LONG ve SHORT ayrı ayrı ve birlikte raporlanır; özellikle 2020–2022'de SHORT'un katkısı.
4. **Doğru veri ayrımı (kirlenmemiş son sınav):**
   - Ayar seti: mevcut 150 hisse, yalnız 2010–2022.
   - Son sınav: arşivde hiç kullanılmamış hisseler (1D klasöründe ~368), 2023–2026. Bu sete tasarım boyunca
     **yalnızca bir kez**, en sonda bakılır.
   - 150 hissenin 2023–2026 sonucu bir kez görüldü; artık "görülmemiş" sayılmaz, karar için kullanılmaz.
5. **Sadeleştirme:** Ayar setinde (2010–2022) katkısı ölçülemeyen skor bileşenleri ve filtreler kapatılmaya
   aday olur; Monte Carlo tavanı yeniden değerlendirilir. Değişiklikler canlı sisteme ancak son sınavı geçerse girer.
6. **Kararı kolaylaştıran özet:** Raporun başında üç başarı koşulunun geçti/kaldı tablosu.

## Başarı ölçütü (son sınavda, önceden sabit)

Bir sistem sürümü "avantajlı" sayılır, ancak hepsi tutarsa:
1. İşlem başı R'nin %95 güven aralığının alt sınırı > 0 (sembol kümeli bootstrap).
2. Rastgele giriş eşleşmesinden farkının %95 güven aralığı sıfırın üstünde.
3. Sermaye eğrisinin risk-ayarlı getirisi (Sharpe) SPY al-tut'unkinden yüksek ya da benzer getiride maksimum
   düşüşü belirgin biçimde daha düşük.
4. Yön tutarlılığı: ayar setindeki üç alt dönemin (2010–2015, 2016–2019, 2020–2022) en az ikisinde artı.

## Yaklaşımlar (seçilen: önce ölç, sonra sadeleştir)

- **A — Önce ölçümü düzelt, sonra sadeleştir (seçildi).** Düşük risk; neyin işe yaradığı kesinleşir.
  Kazanç sınırlı olabilir (en iyi ihtimalle filtresiz kırılım seviyesi). B'nin ve makine öğrenmesinin ön koşulu.
- B — A'nın üstüne momentum/göreceli güç ve bilanço sonrası sürüklenme: sonraki proje.
- C — Makine öğrenmesi (1 saatlik grafikte ayrı deney; günlükte ancak kurallı sistem avantaj gösterirse
  meta-etiketleme olarak): sonraki proje. Şimdi değil: az bağımsız örnek, düşük sinyal/gürültü, rejim değişimi,
  gizli lookahead riski, açıklanamaz karar.

## Hedef dışı

- Yeni gösterge/formasyon eklemek (B'nin işi).
- Canlı uygulama arayüzünde değişiklik (sadeleştirme kararı son sınavdan sonra ayrı PR).
- 4H/1H tam analiz: ölçüm aracı TF'den bağımsız yazılır; 4H/1H çalıştırmaları bu projenin sonunda yalnız
  rapor olarak yapılır, ayar yapılmaz.

## Hedef karşıtı (bu olursa proje başarısız sayılır)

- Son sınav setine birden çok kez bakıp ona göre ayar yapmak.
- Rastgele giriş karşılaştırmasının gerçek işlemlerden farklı çıkış kuralı, maliyet ya da risk mesafesi kullanması.
- Canlı skor davranışının (`evaluateRadarBars` / `signalPipeline`) bu projede kazara değişmesi
  (`signalPipelineLock` testi korur).

## Kısıtlar

- Saf JS, derleme yok; yeni kod `js/signalBacktest.js` (saf, birim testli) ve `scripts/archiveBenchmark.mjs`'e.
  Proje kuralları: `?v=` etiketi, ESLint `--max-warnings 0`, `node:test`.
- Rastgelelik sabit tohumlu (tekrarlanabilir).
- Veri Google Drive'da (`piyasa_arsiv/arsiv/{1D,4H,1H,1W}`); repoya eklenmez. Bulut oturumunda dosya dosya
  indirilir.
- Sonuçlar komisyon dahil (mevcut %0,15).

## Kullanıcının kararları

- Sıra: A → B, paralelinde 1H makine öğrenmesi deneyi.
- Zaman ufku: birkaç gün – birkaç hafta (ana TF 1D); LONG ve SHORT/put birlikte düşünülüyor.
- Başarı = aktif işlemle sermaye büyütmek; al-tut uzun vadeli plan şimdilik yok.

## Uygulayıcıya bırakılanlar (Claude'un kararları, düzeltilebilir)

- Rastgele eşleşme tanımı: gerçek işlem başına 20 eşleşme; aynı hisse, aynı yön, giriş günü aynı dönem
  (2010–2019 / 2020–2022 / 2023–2026) içinden tekdüze rastgele, giriş = ertesi barın açılışı; stop mesafesi
  gerçek işlemin ATR(14) katı, TP1/TP2 gerçek işlemin R katları; çıkış `simulateBreakoutTradeExits` ile aynen.
- Sermaye eğrisi için mevcut `simulateSlotPortfolio` / `simulatePortfolioWalkForward` yeniden kullanılır.
- Alt dönem sınırları (2010–2015, 2016–2019, 2020–2022) ve rapor yerleşimi.
- Son sınav setinin seçimi: 1D klasöründe ilk 150'ye girmeyen, en az 600 barı olan tüm hisseler.
