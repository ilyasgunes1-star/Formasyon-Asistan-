# Momentum / Göreli Güç Testi (Proje B) — Tasarım

Tarih: 2026-12-10 · Durum: onay bekliyor

## Amaç ve neden

Kullanıcı sistemi aktif işlemde (birkaç gün – birkaç hafta, güçlü potansiyelde birkaç ay) karar desteği olarak
kullanıyor: radardaki sinyale bakıp hisse ya da call/put kararı veriyor, kendi bulduğu hisseyi de sistemle
değerlendiriyor. Ana amaç sermayeyi büyütmek.

Proje A'nın son sınavı (`benchmarks/son_sinav_1d_20261210.md`, 364 görülmemiş hisse, 2023–2026) formasyon/mum
skorunun tahmin gücü olmadığını gösterdi. Aynı hissede rastgele günde aynı stop ve çıkışla açılan işlemler sistemden
daha iyiydi. Yani değeri çıkış kuralı (trend takipli koşturma) ve piyasanın yönü üretiyor, giriş sinyali zarar
ettiriyor. SHORT tarafı her dönemde yaklaşık −0,4R/işlem.

Proje B şunu sınar: **doğru hisseyi seçmek (momentum / göreli güç) mevcut çıkış kuralıyla birleşince kalıcı bir
avantaj veriyor mu?** İkincil olarak, yalnız fiyatla ölçülebilen **sert tepki sonrası sürüklenme** sınanır.
Gerçek bilanço sürprizi verisi (PEAD) ücretli veri gerektirdiğinden bu projenin dışındadır.

## Seçilen yaklaşım ve alternatifler

| Yaklaşım | Artısı | Eksisi | Karar |
|---|---|---|---|
| 1. Klasik sıralama portföyü (aylık en güçlü N hisse) | En güvenilir momentum testi | Sinyal üretmez, kullanıcının kullanımına oturmaz | Yalnız karşılaştırma satırı |
| 2. Momentum = giriş sinyali (mevcut motor) | Altyapı hazır | Zamanlamayı test eder; zayıf yanımız o | Hayır |
| **3. Karma: önce hisse seç, sonra basit tetikle gir, mevcut çıkış** | Seçim ve tetik ayrı ölçülür; canlı kullanıma uyar | Kesitsel sıralama ön geçişi gerekir | **Kullanıcı seçti** |

## Kullanıcının verdiği kararlar

- Yaklaşım 3.
- Son sınav planı **(c)**: (1) 2010–2022 ayar verisinde aday seçilir ve dosyaya kilitlenir; (2) aynı 368 görülmemiş
  hissede 2023–2026'da **bir kez** ön sınav koşulur; (3) gerçek parayla kullanmadan önce kilitli sistem, kilit
  tarihinden sonra oluşan 3–6 aylık yeni veride bir kez daha koşulur (ileriye dönük test).
- Ücretli veri yok: bilanço sürprizi testi yapılmaz.

## Hedefler

1. **Kesitsel momentum sıralaması (sıfır lookahead):** Her işlem günü, evrendeki her hisse için momentum puanı ve
   yüzdelik dilimi; t günü kararı yalnız t kapanışına kadarki veriyi kullanır.
2. **Aday aileleri:**
   - **M (momentum + tetik):** Yalnız sıralamada üst dilimdeki hisselerde LONG; tetik varyantları aşağıda.
   - **G (sert tepki sonrası sürüklenme):** Büyük hacimli açılış boşluğundan sonraki gün boşluk yönünde giriş;
     LONG ve SHORT ayrı raporlanır.
3. **İki rastgele taban:**
   - (a) **Rastgele hisse:** Aynı gün, aynı evrenden rastgele bir hisseye aynı giriş/çıkış kuralıyla giriş. Hisse
     seçiminin değerini ölçer. Ayrıca hayatta kalma çarpıklığını (evren bugünkü S&P 500) iki tarafa eşit dağıtır.
   - (b) **Rastgele gün:** Aynı hissede rastgele bir günde giriş (Proje A'daki mevcut taban). Tetiğin değerini ölçer.
4. **Raporlar:** Proje A'nın biçimi korunur (başarı ölçütü tablosu, rastgele karşılaştırma, yön kırılımı, sermaye
   eğrisi vs SPY). Ek olarak klasik aylık sıralama portföyünün (12-1 ay, en güçlü %10, eşit ağırlık) SPY ve rastgele
   aynı sayıda hisse portföyüyle karşılaştırma satırı.
5. **Kilit dosyası:** Ön sınav ve ileriye dönük test için ayrı kilitler; ikinci koşu reddedilir.

## Ölçülecek şey (önceden sabit)

**Momentum puanı:** `getiri(t−L … t−21)`, L ∈ {126 (6-1 ay), 252 (12-1 ay)} işlem günü. Kesitsel yüzdelik,
o gün geçerli verisi olan hisseler arasında hesaplanır; en az 252+21 bar geçmişi olmayan hisse o gün sıralamaya
girmez.

**Üst dilim:** ∈ {%10, %20}.

**Tetikler (M ailesi):**
- `enter`: Hisse üst dilime **girdiği** gün (önceki gün dilimde değildi).
- `high52`: Hisse üst dilimdeyken kapanış önceki 252 günün en yükseğini aşar.
- `pullback`: Hisse üst dilimdeyken kapanış EMA20'nin altından üstüne döner ve kapanış EMA50 üstündedir.

Ayar ızgarası: 2 × 2 × 3 = **12 M varyantı**. Izgara dışında varyant eklenmez.

**G ailesi:** Açılış boşluğu |açılış / önceki kapanış − 1| ≥ {%4, %7} ve hacim ≥ 3 × 50 günlük ortalama hacim;
giriş ertesi gün kapanışında, boşluk yönünde. **2 varyant** × 2 yön.

**Giriş, stop ve çıkış (tüm aileler ve rastgele tabanlar için aynı):**
- Giriş, sinyal gününün kapanışı (G'de ertesi gün kapanışı).
- Stop = giriş − 2 × ATR14 (SHORT'ta +).
- TP1 = 1,5R, TP2 = 3R; mevcut `simulateBreakoutTradeExits`: TP1'de %20 kâr alma, kalanı Supertrend ile
  koşturma, en çok 45 bar, ücret %0,15.
- Bu değerler ayarlanmaz (çıkış kuralı Proje A'da değer üreten parçaydı; onu ayarlamak aşırı uyum riskini artırır).
- Aynı hissede açık işlem varken yeni giriş yok.

**Portföy:** %1 risk, 4 slot; aynı gün birden çok sinyal varsa momentum puanı yüksek olan önce alınır.

## Başarı ölçütü (ön sınavda ve ileriye dönük testte, önceden sabit)

Aday "avantajlı" sayılır, ancak hepsi tutarsa:
1. R/işlem %95 GA alt sınırı > 0 (sembol kümeli bootstrap).
2. **Rastgele hisse tabanına (a)** göre fark GA alt sınırı > 0.
3. Sermaye eğrisi SPY al-tut'u geçer: Sharpe > SPY Sharpe, ya da yıllık getiri ≥ SPY'nin %80'i iken maks düşüş
   ≤ SPY'ninkinin %70'i.
4. Tutarlılık: ayar dönemlerinin (2010–15, 2016–19, 2020–22) en az ikisinde R/işlem > 0.

Rastgele gün tabanı (b) bilgi amaçlıdır; geçemezse "seçim çalışıyor, tetik değer katmıyor" diye raporlanır.
İleriye dönük testte işlem sayısı 30'un altındaysa sonuç "yetersiz veri" sayılır, karar verilmez.

## Aday seçimi (ayar verisinde)

Ayar seti: Proje A'nın 150 hissesi (`benchmarks/ayar_seti_1d.txt`) + SPY/QQQ/VIX, yalnız 2010–2022.
Seçim kuralı (koşudan önce sabit):
1. Ölçüt 1, 2 ve 4'ü ayar dönemlerinin birleşiminde geçen M varyantları arasında,
2. rastgele hisse tabanına göre farkın GA alt sınırı en yüksek olan seçilir;
3. hiçbiri geçmezse aday "yok" kaydedilir ve ön sınav **koşulmaz** (sonuç kullanıcıya raporlanır).

G ailesi aynı kuralla ayrı değerlendirilir; geçen varsa ikinci aday olarak aynı ön sınava girer.
Seçilen aday(lar) `benchmarks/momentum_aday_1d.json` dosyasına yazılır ve commit edilir; ön sınav bu dosyayı okur.

## Hedef dışı

- Canlı uygulamaya (radar, sembol raporu, UI) entegrasyon. İleriye dönük test geçmeden canlıya girmez; ayrı proje.
- Bilanço sürprizi (PEAD) verisi ve ücretli veri kaynakları.
- 4H/1H zaman dilimleri, makine öğrenmesi.
- Çıkış kuralının ve stop/hedef katsayılarının ayarlanması.
- Momentum SHORT (en zayıf hisseleri açığa satma): yalnız bilgi satırı olarak raporlanır, aday olamaz.

## Anti-hedefler (çalışsa bile başarısızlık sayılır)

- Ayar sonucuna bakıp ızgaraya yeni varyant ya da yeni tetik eklemek.
- Ön sınav sonucuna bakıp adayı değiştirip yeniden koşmak.
- Kesitsel sıralamada t gününden sonraki veriyi (ör. ileride listeden çıkan hisseyi bilmek) kullanmak.
- Mevcut Proje A koşularının (legacy, `--split tune|final`) çıktısını değiştirmek.

## Kısıtlar

- Saf JS (ES modülleri), `node:test`, ESLint `--max-warnings 0`, `?v=` etiketi (`20261210a5`) tüm `js/` göreli
  importlarında; `scripts/` etiketsiz import eder.
- Hesaplama modülleri DOM'a dokunmaz ve birim testlidir.
- Arşiv biçimi: `[[time, open, high, low, close, volume], …]` günlük; sembol başına bir dosya.
- Kesitsel sıralama, mevcut sektör genişliği ön geçişi (`mode: 'breadth'`) gibi tüm evrende bir ön geçişle yapılır;
  sonra sembol işçileri bu indeksi okur.
- Commit, rapor ve kod metinleri Türkçe.

## Uygulayıcıya bırakılanlar

- Modül sınırları (ör. yeni `js/momentumBacktest.js`), CLI bayrak adları (ör. `--family momentum`).
- Rastgele hisse tabanında eşleşme sayısı (Proje A'daki gibi işlem başı 20 önerilir) ve tohum türetme.
- Rapor bölümlerinin tam düzeni (Proje A'nın biçimine yakın kalmak şartıyla).
- Kilit dosyası adları (ör. `benchmarks/.final-1d-momentum.lock`, `benchmarks/.forward-1d-momentum.lock`).

## Benim verdiğim kararlar (kullanıcı onayı bekleyen)

- Momentum ölçüsü 12-1 / 6-1 ay getirisi (literatürdeki standart); RS vs SPY ayrıca kullanılmaz (aynı evrende sıralama
  zaten SPY'ye göreli).
- Stop 2 × ATR14, TP1 1,5R, TP2 3R, sabit ve ayarsız.
- Başarı için rastgele **hisse** tabanını (a) şart, rastgele **gün** tabanını (b) bilgi amaçlı tuttum.
- Yalnız LONG aday (SHORT Proje A'da her dönemde zararlıydı); G ailesinde SHORT yalnız bilgi.
- İleriye dönük testte en az 30 işlem şartı.
- Sıralama evreni koşunun kendi hisseleridir: ayarda 150 hisse, ön sınavda 364 görülmemiş hisse (ayar hisseleri
  ön sınav sıralamasına girmez). Rastgele hisse tabanı da aynı evrenden, o gün verisi ve 200 bar ısınması olan
  hisselerden çekilir.
- Klasik portföy satırı: her ayın ilk işlem günü yeniden dengeleme; rastgele portföy aynı sayıda hisseyle 100 kez
  çekilir, medyanı raporlanır.
- En çok 45 bar (~2 ay) tutma mevcut çıkış motorundan gelir; "birkaç aya kadar" tutma bu testte ölçülmez.
