// =====================================================================
// KAVRAM SÖZLÜĞÜ (6 KATEGORİ)
// =====================================================================

export const GLOSSARY_CATS = [
    'Tümü',
    'Grafik & Ölçek',
    'Formasyonlar',
    'Mum & Hacim',
    'RSI & MTF',
    'Karar & Skorlama',
    'Piyasa & Araçlar'
];

export const CONCEPTS = {
    log_lin: {
        title: 'Logaritmik (LOG) vs Lineer (LIN) Ölçek',
        category: 'Grafik & Ölçek',
        nedir: 'LOG ölçek fiyat eksenini eşit yüzdesel değişimlere göre, LIN ölçek ise eşit fiyat birimlerine göre böler.',
        neSoyler: 'Sert yükselmiş veya düşmüş grafiklerde LOG ölçek gerçek trend eğimini korur; yapay sıkışma yanılsamasını engeller.',
        nasil: '• Günlük (1D) ve Haftalık (1W) grafiklerde LOG kullanın.\n• Tüm trend çizgileri ve kırılım hesabı seçili ölçeğe göre dinamik çalışır.'
    },
    manual_4pt: {
        title: 'Manuel 4 Nokta Teyit Modu',
        category: 'Grafik & Ölçek',
        nedir: 'Grafik üzerinde 2 üst direnç tepesi (U1, U2) ve 2 alt destek dibi (L1, L2) seçerek kendi formasyonunuzu çizmenizi sağlar.',
        neSoyler: 'Kendi çizdiğiniz kanal veya üçgenin mum teyidi, RSI uyumu, MTF ve ATR işlem planını otomatik puanlar.',
        nasil: '• Önce soldan sağa 2 tepeye (U1 → U2), sonra 2 dibe (L1 → L2) tıklayın.'
    },
    pivot_sensitivity: {
        title: 'Pivot Hassasiyeti (3–10)',
        category: 'Grafik & Ölçek',
        nedir: 'Bir mumun tepe veya dip (pivot) sayılması için sağında ve solunda kaç mumdan daha yüksek/düşük olması gerektiğini belirler.',
        neSoyler: 'Düşük değer (3–4) kısa vadeli küçük sıkışmaları, yüksek değer (7–10) büyük ana formasyonları yakalar.',
        nasil: '• Varsayılan 5 dengeli çalışır.\n• "Formasyon Yok" görüyorsanız 3–4 veya 6–7 deneyebilirsiniz.'
    },
    body_wick_breach: {
        title: 'Gövde İhlali & Fitil Toleransı + Apex Koruması',
        category: 'Formasyonlar',
        nedir: 'U1–U2 ve L1–L2 dahil kırılım öncesi tüm mumlarda gövde kapanışlarının trend çizgisini kesmesini tamamen yasaklar; yalnızca küçük fitil taşmalarına (%4.5 yükseklik, en fazla 2 fitil) izin verir.',
        neSoyler: 'Mumların içinden geçen hayali çizgileri ve kesişim noktasını (Apex) aşmış süresi dolmuş üçgenleri eler.',
        nasil: '• Kartta İhlal: G0/F1 görünüyorsa 0 gövde ihlali, 1 küçük fitil taşması vardır.'
    },
    vol_squeeze: {
        title: 'Volatilite Sıkışması (BB / ATR Squeeze)',
        category: 'Formasyonlar',
        nedir: 'Bollinger Bant genişliğinin ve ATR(14) volatilitesinin son 50 barlık tarihsel dağılım içindeki daralma yüzdeliğini ölçer.',
        neSoyler: 'Enerjisi gerçekten sıkışmış (düşük volatiliteli) formasyonlar kırıldığında çok daha güçlü ve hedefe giden hareketler üretir.',
        nasil: '• ⚡ Squeeze rozeti (%35 altı daralma) formasyon kalitesine ekstra güç katar.'
    },
    retest_confirm: {
        title: 'Kırılım + Retest (Onay) Tespiti',
        category: 'Formasyonlar',
        nedir: 'Fiyatın kırılımdan 1–6 bar sonra kırılan direnç/destek çizgisine geri dönüp çizgi üzerinde tutunmasını kontrol eder.',
        neSoyler: 'İlk kırılımdaki stop avından kaçınmak isteyen kurumsal traderların en yüksek isabetli giriş modelidir.',
        nasil: '• Grafikte "Retest ✓" etiketi ve skor kartında mavi rozet görünüyorsa kırılım geri dönüşle onaylanmıştır.'
    },
    sym_triangle: {
        title: 'Simetrik Üçgen',
        category: 'Formasyonlar',
        nedir: 'Alçalan tepeler ve yükselen diplerle fiyatın daralan bir üçgen içine sıkışmasıdır.',
        neSoyler: 'Alıcı ve satıcı dengededir; yönü kırılım mumu ve hacim belirler.',
        nasil: '• Kırılım gelmeden yön tahmini yapmayın; hacimli kapanış ve RSI/MTF uyumu bekleyin.'
    },
    asc_triangle: {
        title: 'Yükselen Üçgen',
        category: 'Formasyonlar',
        nedir: 'Yatay bir direnç çizgisine karşı sürekli daha yüksek dipler oluşturan boğa eğilimli sıkışmadır.',
        neSoyler: 'Alıcıların her geri çekilmede daha yüksek fiyattan devreye girdiğini gösterir.',
        nasil: '• Yatay direncin üzerinde güçlü yeşil gövde ve yüksek hacimle kapanış arayın.'
    },
    desc_triangle: {
        title: 'Alçalan Üçgen',
        category: 'Formasyonlar',
        nedir: 'Yatay bir destek tabanına karşı giderek alçalan tepeler oluşturan ayı eğilimli sıkışmadır.',
        neSoyler: 'Satış baskısının her tepkide daha aşağıdan geldiğini gösterir.',
        nasil: '• Yatay desteğin altında hacimli kırmızı kapanış ayı teyididir.'
    },
    falling_wedge: {
        title: 'Alçalan Takoz (Falling Wedge)',
        category: 'Formasyonlar',
        nedir: 'Hem direnç hem destek çizgisinin aşağı eğimli olduğu ancak aşağı doğru daralan boğa dönüş/devam formasyonudur.',
        neSoyler: 'Düşüş ivmesinin zayıfladığını ve yukarı kırılım potansiyelinin arttığını gösterir.',
        nasil: '• Üst direncin yukarı kırılması ve pozitif RSI uyumsuzluğu ile güçlü Long teyidi verir.'
    },
    rising_wedge: {
        title: 'Yükselen Takoz (Rising Wedge)',
        category: 'Formasyonlar',
        nedir: 'İki çizginin de yukarı eğimli olup yukarı doğru daraldığı ayı eğilimli sıkışmadır.',
        neSoyler: 'Yükseliş momentumunun tükendiğini ve aşağı kırılım riskinin arttığını gösterir.',
        nasil: '• Alt desteğin aşağı kırılması ve negatif RSI uyumsuzluğu ile Short/kâr al sinyali üretir.'
    },
    horiz_channel: {
        title: 'Yatay Kanal / Dikdörtgen',
        category: 'Formasyonlar',
        nedir: 'Fiyatın birbirine paralel yatay destek ve direnç bantları arasında konsolide olmasıdır.',
        neSoyler: 'Birikim (akümülasyon) veya dağıtım (distribüsyon) bölgesini temsil eder.',
        nasil: '• Kanal dışına hacimli kapanış yönü belirler.'
    },
    asc_channel: {
        title: 'Yükselen Paralel Kanal',
        category: 'Formasyonlar',
        nedir: 'Fiyatın birbirine paralel yukarı eğimli destek ve direnç çizgileri arasında düzenli olarak yükselmesidir.',
        neSoyler: 'Sağlıklı bir yükseliş trendini gösterir; kanal alt bandı destek, üst bandı kâr al/direnç bölgesidir.',
        nasil: '• Alt bandın hacimli kırılması trend dönüşü (Short), üst bandın aşılması ise ivmelenme (Long) sinyali verir.'
    },
    desc_channel: {
        title: 'Alçalan Paralel Kanal',
        category: 'Formasyonlar',
        nedir: 'Fiyatın birbirine paralel aşağı eğimli iki trend çizgisi arasında düşüş eğiliminde hareket etmesidir.',
        neSoyler: 'Kontrollü bir düşüş trendini temsil eder.',
        nasil: '• Üst kanal direncinin hacimli kırılması güçlü yükseliş dönüşü (Long) başlatabilir.'
    },
    bull_flag: {
        title: 'Boğa Bayrağı (Bull Flag)',
        category: 'Formasyonlar',
        nedir: 'Sert bir yükseliş direğinin ardından kısa süreli, aşağı eğimli dar bir paralel kanal içinde nefes alma formasyonudur.',
        neSoyler: 'Ana yükseliş trendinin güçlü olduğunu ve kâr realizasyonunun ardından devam etme olasılığının yüksek olduğunu gösterir.',
        nasil: '• Bayrak üst bandının yüksek hacimle yukarı kırılması güçlü Long devam teyididir.'
    },
    bear_flag: {
        title: 'Ayı Bayrağı (Bear Flag)',
        category: 'Formasyonlar',
        nedir: 'Sert bir düşüş direğinin ardından kısa süreli, yukarı eğimli dar bir düzeltme kanalıdır.',
        neSoyler: 'Düşüş baskısının sürdüğünü ve tepki alımlarının zayıf kaldığını gösterir.',
        nasil: '• Bayrak alt desteğinin hacimli aşağı kırılması düşüşün devamını (Short) teyit eder.'
    },
    bull_pennant: {
        title: 'Boğa Flaması (Bull Pennant)',
        category: 'Formasyonlar',
        nedir: 'Güçlü bir yükseliş hareketinden sonra fiyatın kısa süreli küçük bir simetrik üçgen içinde sıkışmasıdır.',
        neSoyler: 'Trendin hızla enerji topladığını ve yukarı yönlü devam potansiyelini gösterir.',
        nasil: '• Daralan flama üst çizgisinin hacimli kırılmasıyla işleme girilir.'
    },
    bear_pennant: {
        title: 'Ayı Flaması (Bear Pennant)',
        category: 'Formasyonlar',
        nedir: 'Sert bir düşüş hareketinden sonra fiyatın kısa süreli daralan üçgen içinde dinlenmesidir.',
        neSoyler: 'Satış dalgasının ikinci ayağı öncesindeki kısa duraklamayı temsil eder.',
        nasil: '• Flama alt çizgisinin aşağı kırılmasıyla Short yönlü teyit alınır.'
    },
    double_top: {
        title: 'İkili Tepe (Double Top / M)',
        category: 'Formasyonlar',
        nedir: 'Fiyatın benzer direnç bölgesini iki kez test edip aşamaması ve aradaki vadi (boyun çizgisi) altına inmesiyle oluşan dönüş yapısıdır.',
        neSoyler: 'Alıcı gücünün tükendiğini ve yükseliş trendinin düşüşe dönme riskini gösterir.',
        nasil: '• Boyun çizgisi altında hacimli kapanışla aktif olur; hedef tepe-boyun mesafesi kadardır.'
    },
    double_bottom: {
        title: 'İkili Dip (Double Bottom / W)',
        category: 'Formasyonlar',
        nedir: 'Fiyatın benzer destek bölgesinden iki kez güçlü alıcı tepkisi alıp aradaki tepeyi (boyun çizgisi) yukarı kırmasıdır.',
        neSoyler: 'Satış baskısının sona erdiğini ve güçlü bir yükseliş dönüşünün başladığını gösterir.',
        nasil: '• Boyun çizgisi üzerinde hacimli kapanış ve varsa pozitif RSI uyumsuzluğu ile yüksek güven verir.'
    },
    head_shoulders: {
        title: 'Omuz Baş Omuz (OBO / H&S)',
        category: 'Formasyonlar',
        nedir: 'Ortada en yüksek tepe (Baş) ve iki yanında daha alçak iki tepe (Sol/Sağ Omuz) ile bunları bağlayan boyun çizgisinden oluşur.',
        neSoyler: 'Kurumsal dağıtımın tamamlandığını ve ana yükseliş trendinin düşüşe döndüğünü gösteren en klasik ayı dönüş formasyonudur.',
        nasil: '• Boyun çizgisi kırılmadan Short açmayın; kırılım sonrası Stop-Loss kırılan boyun çizgisi üzerinde konumlanır.'
    },
    inv_head_shoulders: {
        title: 'Ters Omuz Baş Omuz (TOBO)',
        category: 'Formasyonlar',
        nedir: 'Ortada en derin dip (Baş) ve iki yanında daha sığ iki dip (Sol/Sağ Omuz) ile üstteki boyun çizgisinden oluşan boğa dönüş formasyonudur.',
        neSoyler: 'Düşüş trendinin dip yaptığını ve güçlü bir yükseliş trendinin başlamak üzere olduğunu gösterir.',
        nasil: '• Boyun çizgisi üzerinde hacimli kapanışla aktif olur; TP2 hedefi Baş–Boyun yüksekliği kadardır.'
    },
    cup_handle: {
        title: 'Fincan & Kulp (Cup & Handle)',
        category: 'Formasyonlar',
        nedir: 'Yuvarlak tabanlı bir toparlanmanın (Fincan) ardından direnç altında sığ bir geri çekilme (Kulp) ve direnç kırılımıyla oluşan güçlü boğa yapısıdır.',
        neSoyler: 'Uzun süreli birikimin ardından son zayıf ellerin kulpla elendiğini ve güçlü ralliye hazır olunduğunu gösterir.',
        nasil: '• Fincan kenar direncinin hacimli aşılmasıyla aktif olur; kulp derinliği fincanın yarısını geçmemelidir.'
    },
    inv_cup_handle: {
        title: 'Ters Fincan & Kulp (Inverted Cup & Handle)',
        category: 'Formasyonlar',
        nedir: 'Kubbe şeklinde yuvarlak bir tepe (Ters Fincan) oluşumunun ardından destek üzerinde zayıf bir tepki yükselişi (Kulp) ve desteğin aşağı kırılmasıyla oluşan güçlü ayı yapısıdır.',
        neSoyler: 'Yükseliş ivmesinin tamamen söndüğünü, dağıtımın tamamlandığını ve sert bir düşüş dalgasının başlamak üzere olduğunu gösterir.',
        nasil: '• Kulp sonrası alt destek çizgisinin hacimli aşağı kırılmasıyla Short teyidi alınır; sıkışma aşamasında SL ters kulp tepesinin üzerinde konumlanır.'
    },
    triple_top: {
        title: 'Üçlü Tepe (Triple Top)',
        category: 'Formasyonlar',
        nedir: 'Fiyatın aynı direnç bölgesini üç kez test edip her defasında reddedilmesi ve aradaki destek (boyun çizgisi) altına sarkmasıyla oluşan nadir ama yüksek güvenli ayı dönüş formasyonudur.',
        neSoyler: 'Kurumsal satıcıların direnç bölgesinde güçlü arz yığdığını ve alıcıların üç denemede de tükendiğini kanıtlar.',
        nasil: '• Boyun çizgisi altında hacimli kapanışla aktif olur; hedef direnç–boyun mesafesi kadardır.'
    },
    triple_bottom: {
        title: 'Üçlü Dip (Triple Bottom)',
        category: 'Formasyonlar',
        nedir: 'Fiyatın aynı destek bölgesinden üç kez güçlü alıcı tepkisi alıp aradaki direnç (boyun çizgisi) üzerine kırmasıyla oluşan yüksek güvenli boğa dönüş formasyonudur.',
        neSoyler: 'Düşüş baskısının üçlü testte tamamen emildiğini ve güçlü bir kurumsal birikim tabanının kurulduğunu gösterir.',
        nasil: '• Boyun çizgisi üzerinde hacimli kapanışla aktif olur; pozitif RSI uyumsuzluğu ve yüksek RVOL ile başarısı artar.'
    },
    broadening_wedge: {
        title: 'Genişleyen Takoz (Megafon / Broadening)',
        category: 'Formasyonlar',
        nedir: 'Zirvelerin giderek yükseldiği, diplerin ise giderek alçaldığı (birbirinden uzaklaşan trend çizgileri) yüksek volatiliteli genişleme formasyonudur.',
        neSoyler: 'Piyasada kararsızlık ve sert stop patlatmalarının arttığını, genellikle büyük bir kırılım veya trend dönüşü öncesinde oluştuğunu gösterir.',
        nasil: '• Çizgi içi oynaklık yüksek olduğu için erken pozisyon açmayın; dış bandın hacimli ve yüksek CLV ile kırılmasını bekleyin.'
    },
    volume_confirm: {
        title: 'Mum & Hacim Teyidi',
        category: 'Mum & Hacim',
        nedir: 'Kırılım veya çizgi teması anındaki mum gövdesinin gücü ile son 20 bar ortalamasına göre hacim katsayısını ölçer.',
        neSoyler: 'Hacimsiz kırılımlar sıklıkla sahte (fakeout) kalır; 1.3x–1.5x+ hacim kurumsal katılımı gösterir.',
        nasil: '• 1.5x üzeri hacimli Marubozu, Yutan veya Yıldız formasyonları en güçlü teyittir.'
    },
    live_candle_guard: {
        title: 'Kapanmamış Mum Koruması',
        category: 'Mum & Hacim',
        nedir: 'Canlı güncellenen en sağdaki mumun süresi henüz dolmadıysa kırılımı kesin sinyal yerine "Ön Sinyal" olarak işaretler.',
        neSoyler: 'Mum içi anlık sıçramalarda (fitil bırakıp geri dönecek hareketlerde) erken işleme girmenizi önler.',
        nasil: '• "⏳ Ön Sinyal (Mum Kapanmadı)" rozeti varken güven skoru en fazla 68 ile sınırlanır; kapanışı bekleyin.'
    },
    candle_marubozu: {
        title: 'Boğa / Ayı Marubozu',
        category: 'Mum & Hacim',
        nedir: 'Fitilleri neredeyse hiç olmayan, gövdesi toplam mum boyunun %72\'sinden fazlasını kaplayan güçlü momentum mumudur.',
        neSoyler: 'Seans boyunca tek tarafın (alıcı veya satıcı) tam kontrol kurduğunu gösterir.',
        nasil: '• Kırılım çizgisinin hemen dışında yüksek hacimli Marubozu en temiz kırılım teyididir.'
    },
    candle_engulfing: {
        title: 'Boğa / Ayı Yutan (Engulfing)',
        category: 'Mum & Hacim',
        nedir: 'İkinci mumun gövdesinin önceki ters renkli mumun gövdesini tamamen içine alıp yuttuğu 2 mumlu dönüş/kırılım kalıbıdır.',
        neSoyler: 'Piyasa psikolojisinin ani ve sert biçimde yön değiştirdiğini gösterir.',
        nasil: '• Destek/direnç kırılımında 1.2x+ hacimle geldiğinde yüksek başarı oranına sahiptir.'
    },
    candle_morning_star: {
        title: 'Sabah Yıldızı (Morning Star)',
        category: 'Mum & Hacim',
        nedir: 'Uzun kırmızı mum, ardından küçük gövdeli kararsızlık mumu (yıldız) ve ilk mumun ortasını aşan güçlü yeşil mumdan oluşan 3 mumlu boğa dönüşüdür.',
        neSoyler: 'Satış dalgasının durduğunu ve alıcıların güçlü şekilde devraldığını teyit eder.',
        nasil: '• Destek veya alt trend çizgisi bölgesinde görüldüğünde güçlü Long teyidi verir.'
    },
    candle_evening_star: {
        title: 'Akşam Yıldızı (Evening Star)',
        category: 'Mum & Hacim',
        nedir: 'Uzun yeşil mum, ardından küçük gövdeli kararsızlık mumu ve ilk mumun ortasının altına inen güçlü kırmızı mumdan oluşan 3 mumlu ayı dönüşüdür.',
        neSoyler: 'Alım momentumunun tükendiğini ve sert satış dalgasının başladığını gösterir.',
        nasil: '• Direnç veya yükselen takoz kırılımında güçlü Short / kâr al teyididir.'
    },
    candle_three_soldiers: {
        title: 'Üç Beyaz Asker (Three White Soldiers)',
        category: 'Mum & Hacim',
        nedir: 'Her biri önceki mumun gövdesi içinde açılıp daha yüksek seviyede kapanan 3 ardışık güçlü yeşil mum dizisidir.',
        neSoyler: 'Kurumsal ve istikrarlı alım baskısının başladığını kanıtlar.',
        nasil: '• RSI aşırı alıma (75+) dayanmadıysa trend devamı açısından çok güçlüdür.'
    },
    candle_three_crows: {
        title: 'Üç Kara Karga (Three Black Crows)',
        category: 'Mum & Hacim',
        nedir: 'Her biri önceki mumun gövdesi içinde açılıp daha düşük seviyede kapanan 3 ardışık güçlü kırmızı mum dizisidir.',
        neSoyler: 'Sürekli ve agresif satış baskısının hakim olduğunu gösterir.',
        nasil: '• Destek veya boyun çizgisi kırılımında düşüş trendini güçlü şekilde doğrular.'
    },
    candle_piercing: {
        title: 'Delen Mum (Piercing Line)',
        category: 'Mum & Hacim',
        nedir: 'Uzun bir kırmızı mumun ardından düşük seviyeden açılıp kırmızı gövdenin %50\'sinden yukarıda kapanan 2 mumlu boğa dönüş kalıbıdır.',
        neSoyler: 'Satıcıların açılıştaki baskısının alıcılar tarafından sertçe kırıldığını gösterir.',
        nasil: '• Destek veya retest bölgesinde Yutan Muma yakın güçte boğa teyidi sunar.'
    },
    candle_dark_cloud: {
        title: 'Kara Bulut Örtüsü (Dark Cloud Cover)',
        category: 'Mum & Hacim',
        nedir: 'Uzun bir yeşil mumun ardından yüksek açılıp yeşil gövdenin %50\'sinden aşağıda kapanan 2 mumlu ayı dönüş kalıbıdır.',
        neSoyler: 'Yukarı yönlü alım denemesinin dirençte sert satışla karşılandığını gösterir.',
        nasil: '• Direnç tepelerinde veya yükselen kanal üst bandında ayı uyarısı verir.'
    },
    candle_harami: {
        title: 'Boğa / Ayı Harami (Inside Bar)',
        category: 'Mum & Hacim',
        nedir: 'Önceki büyük gövdeli mumun gövde sınırları içinde tamamen hapsolmuş ters renkli küçük gövdeli mumdur.',
        neSoyler: 'Önceki sert hareketin ivme kaybettiğini ve yön değişimi için sıkıştığını gösterir.',
        nasil: '• Tek başına orta düzey teyittir; bir sonraki mumun yön kırılımıyla güçlenir.'
    },
    candle_fakey: {
        title: 'Boğa / Ayı Fakey (Inside Bar Sahte Kırılım)',
        category: 'Mum & Hacim',
        nedir: 'Ana mum içinde oluşan bir Inside Bar\'ın önce bir yöne tuzak fitille kırılıp ardından aynı mumda ters yöne sert kapanmasıdır.',
        neSoyler: 'Ters yöndeki stop emirlerinin süpürüldüğünü ve kurumsal akışın kırılım yönüne döndüğünü gösteren en yüksek R:R\'lı mum yapılarındandır.',
        nasil: '• Tuzak fitilinin ucu doğal stop noktasıdır; trend veya boyun kırılımlarında çok güçlü teyit verir.'
    },
    candle_three_inside: {
        title: 'Üç İçten Yukarı / Aşağı (Three Inside Up / Down)',
        category: 'Mum & Hacim',
        nedir: 'Harami (Inside Bar) ikilisinin ardından gelen 3. mumun ilk ana mumun gövdesini aşarak yön değişimini kesinleştirdiği 3 mumlu dönüş kalıbıdır.',
        neSoyler: 'Tekil Harami\'deki belirsizliği ortadan kaldırarak dönüşün teyit edildiğini gösterir.',
        nasil: '• Destek/direnç veya formasyon sınırında yüksek güvenilirlikli teyit olarak kullanılır.'
    },
    candle_kicker: {
        title: 'Boğa / Ayı Kicker (Sert Yön Değişimi)',
        category: 'Mum & Hacim',
        nedir: 'Güçlü bir mumun ardından fiyatın ters yönde önceki açılış seviyesinden (veya gece boşluğuyla) açılıp aksi yöne güçlü gövdeyle patladığı 2 mumlu kalıptır.',
        neSoyler: 'Piyasa psikolojisinin ani ve agresif biçimde tersine döndüğünü gösterir; özellikle ABD hisse seans açılışlarında çok etkilidir.',
        nasil: '• Yüksek hacim (RVOL) eşlik ettiğinde en sert momentum başlangıçlarından biridir.'
    },
    candle_tweezer: {
        title: 'Cımbız Dip / Cımbız Tepe (Tweezer)',
        category: 'Mum & Hacim',
        nedir: 'Ardışık iki ters renkli mumun neredeyse aynı dip (Cımbız Dip) veya aynı tepe (Cımbız Tepe) seviyesinden geri dönmesidir.',
        neSoyler: 'O fiyat seviyesinde güçlü bir alıcı duvarı (veya satıcı duvarı) bulunduğunu gösterir.',
        nasil: '• Trend çizgisi veya MTF desteği/direnci üzerinde oluştuğunda yüksek güvenilirlik sağlar.'
    },
    candle_hammer: {
        title: 'Çekiç / Pin Bar & Ters Çekiç',
        category: 'Mum & Hacim',
        nedir: 'Küçük gövdeye karşılık gövdenin en az 2 katı uzunlukta tek yönlü fitil bırakan reddedilme mumudur.',
        neSoyler: 'Çekiç destekten sert alım tepkisini, Ters Çekiç ise düşüş sonrası alıcı yoklamasını gösterir.',
        nasil: '• Destek veya kırılım retestinde oluştuğunda yüksek R:R\'lı giriş fırsatı sunar.'
    },
    candle_shooting_star: {
        title: 'Kayan Yıldız (Shooting Star)',
        category: 'Mum & Hacim',
        nedir: 'Direnç bölgesinde uzun üst fitil (gövdenin en az 2 katı) ve tabanda küçük gövde bırakan ayı reddedilme mumudur.',
        neSoyler: 'Yukarı itilen fiyatın satıcılar tarafından sert biçimde geri bastırıldığını gösterir.',
        nasil: '• Direnç temaslarında veya sahte yukarı kırılım tuzaklarında erken uyarı verir.'
    },
    candle_doji: {
        title: 'Yusufçuk & Mezar Taşı Doji',
        category: 'Mum & Hacim',
        nedir: 'Açılış ve kapanışın neredeyse aynı olduğu, ancak tek yönde çok uzun fitil bırakan yüksek gerilimli dönüş mumlarıdır.',
        neSoyler: 'Yusufçuk Doji (uzun alt fitil) alıcı savunmasını, Mezar Taşı Doji (uzun üst fitil) satıcı reddedişini gösterir.',
        nasil: '• Trend çizgisi, boyun çizgisi veya aşırı RSI bölgelerinde dönüş teyidi olarak kullanılır.'
    },
    line_of_sight: {
        title: 'RSI Görüş Hattı (Line-of-Sight) Kuralı',
        category: 'RSI & MTF',
        nedir: 'RSI uyumsuzluğunda bağlanan iki tepe veya dip arasında, başka bir RSI veya fiyat mumunun bağlantı doğrusunu delmemesini zorunlu kılar.',
        neSoyler: 'Birbirinden kopuk veya araya başka dalgaların girdiği sahte uyumsuzlukları tamamen eler.',
        nasil: '• Uyumsuzluklar 5–95 bar dalga penceresi içinde, kapanış öncelikli (fitil tutarlı) ve temiz görüş hattıyla onaylanır.'
    },
    mtf: {
        title: 'Üst Zaman Dilimi (MTF) Filtresi',
        category: 'RSI & MTF',
        nedir: 'İncelediğiniz grafiğin bir üst periyodundaki (örn. 4H → 1D, 1D → 1W) ana trendi kontrol eder.',
        neSoyler: 'Ana akıntıya karşı işlem açma riskini azaltır; aynı sembolde çoklu vade çakışmasında 1W > 1D > 4H önceliği uygulanır.',
        nasil: '• Üst periyot yönüyle uyumlu kırılım +12 puan, ters kırılım -18 puan alır.'
    },
    ema_50_200: {
        title: 'EMA 50 & EMA 200 Trend Çizgileri',
        category: 'RSI & MTF',
        nedir: '50 ve 200 periyotluk üssel hareketli ortalamalardır.',
        neSoyler: 'EMA50 > EMA200 boğa piyasası yapısını, EMA50 < EMA200 ayı piyasası yapısını temsil eder.',
        nasil: '• Fiyat her iki ortalamanın üzerindeyken Long kurulumların başarı oranı belirgin şekilde yükselir.'
    },
    mtf_wall: {
        title: 'MTF Direnç / Destek Duvarı Koruması',
        category: 'RSI & MTF',
        nedir: 'Üst zaman dilimindeki en yakın majör swing tepe ve dip seviyelerini grafiğe yatay duvar olarak çizer.',
        neSoyler: 'Kırılım hedefinize (TP1/TP2) giden yolda büyük bir üst periyot engeli olup olmadığını gösterir.',
        nasil: '• Hedefin önünde yakın bir MTF duvarı varsa uygulama hedefi otomatik olarak duvarın hemen önüne çeker.'
    },
    adx_regime: {
        title: 'ADX(14) Trend & Yatay Piyasa Rejimi',
        category: 'RSI & MTF',
        nedir: 'Wilder ADX(14) ile piyasanın güçlü trend (ADX ≥ 25), gelişen trend (20–25) veya yatay/testere (ADX < 20) rejiminde olduğunu ölçer; +DI ve -DI trend yönünü gösterir.',
        neSoyler: 'Yatay/testere piyasalarda (ADX < 20) kırılım tuzakları sık yaşanır; güçlü trend rejiminde yön uyumlu kırılımların başarı oranı belirgin şekilde artar.',
        nasil: '• Devam/kırılım formasyonlarında güçlü uyumlu trend (+6 puan), yatay testere piyasası (-8 puan) olarak skora yansır.\n• Dönüş formasyonları (OBO/TOBO/İkili Tepe-Dip) ve Yatay Kanallar rejim cezasından muaftır.'
    },
    liquidity_sweep: {
        title: 'Likidite Süpürme (Stop Hunt / Fakeout)',
        category: 'Formasyonlar',
        nedir: 'Kırılım öncesinde fiyatın karşı trend çizgisini fitille delip stopları temizledikten sonra aynı mumda formasyon içine geri kapanmasıdır.',
        neSoyler: 'Ters yöndeki zayıf ellerin elendiğini ve kurumsal emirlerin kırılım yönünde toplandığını gösterir.',
        nasil: '• Kırılım yönünün karşı kenarında oluşan temiz likidite süpürmesi (+6 puan) güçlü kurumsal onay olarak işaretlenir.'
    },
    clv_rvol: {
        title: 'Kapanış Gücü (CLV) & Göreceli Hacim (RVOL)',
        category: 'Mum & Hacim',
        nedir: 'CLV (Close Location Value) kırılım mumunun gün içi aralığının neresinde kapandığını (0–100%), RVOL ise kırılım hacminin son 20 bar ortalamasına oranını ölçer.',
        neSoyler: 'LONG kırılımda mumun en üst %28\'inde (CLV ≥ 0.72, SHORT\'ta en alt %28\'inde) ve ≥ 1.4x hacimle kapanış gerçek katılımı kanıtlar; tersi fitilli zayıf kapanış tuzak kırılım uyarısıdır.',
        nasil: '• Güçlü Kapanış + Yüksek RVOL (≥ 1.4x) formasyon ve mum kalitesini destekler.\n• Uzun reddedilme fitilli zayıf kırılım kapanışı (-8 puan) tuzak riski olarak işaretlenir.'
    },
    atr_stop: {
        title: 'Kırılan Çizgi + ATR(14) Stop-Loss & Minimum R:R',
        category: 'Karar & Skorlama',
        nedir: 'Kırılım sonrası Stop-Loss\'u karşıdaki uzaklaşan çizgiye değil, doğrudan kırılan trend çizgisinin kırılım mumundaki değerine, kırılım fitiline ve ATR(14) tamponuna (0.75x ATR, min. 1.20x ATR mesafe + yuvarlak sayı koruması) bağlar.',
        neSoyler: 'Özellikle Yükselen/Alçalan Takoz kırılımlarında stopun boşluğa doğru açılmasını engelleyip fitil avına karşı koruma ve gerçekçi R:R sunar.',
        nasil: '• İlk hedef R:R 1:1.05 veya ana hedef R:R 1:1.50 altındaysa sistem uyarı verir ve yüksek güven skorunu kilitler.'
    },
    tp1_tp2: {
        title: 'Kırılıma Sabitlenen Hedefler: TP1 (%61.8) & TP2 (Ana Hedef)',
        category: 'Karar & Skorlama',
        nedir: 'Kırılım gerçekleştiğinde Giriş (ENTRY) kırılım mumunun kapanışına sabitlenir; TP1 (%61.8) ve TP2 (%100 / Log oranlı) canlı fiyat oynadıkça kaymadan bu sabit giriş üzerinden hesaplanır.',
        neSoyler: 'Fiyat hedefin büyük kısmını zaten gitmişse "Geç Giriş / Retest bekle" uyarısıyla tepe/dip kovalamanızı engeller.',
        nasil: '• Fiyat TP1\'e ulaştığında pozisyonun %20\'sinde kâr alıp Stop-Loss\'u giriş fiyatına (Breakeven) çekmek, kalan %80\'i ise Supertrend (10, 3) veya TP2 ile taşımak kâr faktörünü ve trend yakalama gücünü en üst düzeye çıkarır.'
    },
    confidence_score: {
        title: 'Birleşik Güven Skoru (0–100)',
        category: 'Karar & Skorlama',
        nedir: 'Formasyon kalitesi (%35), mum & hacim teyidi (%35), RSI uyumu (%30), MTF katsayısı (-18/+12) ve Lider Endeks Rüzgarının (-10/+5) toplamıdır.',
        neSoyler: 'Sinyalin tek bir göstergeye değil, çoklu teknik ve makro katmanlara ne kadar dayandığını gösterir.',
        nasil: '• 80–100: Elit kurulum; MTF uyumlu veya Çifte Onaylıysa 1.25R ölçekleme değerlendirilebilir.\n• 70–79: İşleme hazır onaylı kırılım; standart 1.0R (MTF tersse 0.65R) işlem planı uygundur.\n• 55–69: Eksik teyit veya izleme/gölge bölgesi; ek onay bekleyin.\n• 0–54: Çelişkili veya zayıf kurulum; pas geçin.'
    },
    market_tailwind: {
        title: 'Lider Endeks Rüzgarı (SPY / QQQ)',
        category: 'Karar & Skorlama',
        nedir: 'İncelenen ABD hissesinin veya ETF\'inin bağlı olduğu ana endeks liderinin (S&P 500 — SPY veya Nasdaq-100 — QQQ) trend yönünü kontrol eder.',
        neSoyler: 'Ana ABD endeksleri düşerken tekil hissede çıkan Long tuzaklarını (veya boğa piyasasındaki Short tuzaklarını) erken uyarır.',
        nasil: '• İşlem yönü lider endeksle aynıysa +5 puan rüzgar desteği eklenir.\n• Lider endeks ters yöndeyse -10 puan kesilir ve kalkan uyarısı çıkar.'
    },
    mini_backtest: {
        title: '1000 Barlık Mini Backtest Karnesi',
        category: 'Karar & Skorlama',
        nedir: 'Ekrandaki 1000 barın geçmişinde aynı formasyon + Kırılan Çizgi ATR Stop + kademeli %20 TP1 / %80 TP2-Runner kurallarının geleceği görmeden (sıfır lookahead) simüle edilmesidir.',
        neSoyler: 'Algoritmanın bu spesifik ABD hissesi / ETF\'i ve zaman diliminde tarihsel olarak yüzde kaç başarı ve kaç R getiri ürettiğini rakamla gösterir.',
        nasil: '• TP2: Tam hedefe ulaşan işlem (+R).\n• TP1: %61.8 hedefe ulaşıp kalan %80\'i Breakeven kapanan güvenli kâr.\n• SL: Stop-Loss olan işlem (-1.0R).'
    },
    poc_vwap: {
        title: 'Hacim Profili (POC) & Anchored VWAP',
        category: 'Mum & Hacim',
        nedir: 'POC (Point of Control) son 120 barda en yoğun işlemin döndüğü fiyat seviyesini; Anchored VWAP ise 1D/1W grafiklerde yılbaşı (YTD) veya son 120 barın en düşük/yüksek majör pivotundan (4H\'de son seans/pivot) başlayan kurumsal hacim ağırlıklı ortalama maliyeti gösterir.',
        neSoyler: 'Fiyatın önünde (Giriş ile TP1 arasında) kalın bir POC hacim düğümü varsa o bölge gizli satış/alış duvarı gibi çalışabilir; Anchored VWAP üstünde Long, altında Short kurulumlar kurumsal akışla uyumludur.',
        nasil: '• Kırılım önünde POC duvarı tespit edilirse -6 puan uyarısı çıkar.\n• Fiyat Anchored VWAP ile yön uyumluysa Trend Rejimi bütçesi içinde kurumsal destek sağlar.'
    },
    obv_divergence: {
        title: 'OBV (Hacim Akışı) Uyumsuzluğu',
        category: 'Mum & Hacim',
        nedir: 'On-Balance Volume (OBV) yükselen mumların hacmini ekleyip düşen mumların hacmini çıkararak gizli para giriş-çıkışını ölçer.',
        neSoyler: 'Fiyat yeni dip veya yatay dip yaparken OBV yükseliyorsa (Pozitif Uyumsuzluk) büyük oyuncular sessizce toplama yapıyor demektir; tersi gizli dağıtım işaretidir.',
        nasil: '• Formasyon yönüyle uyumlu OBV uyumsuzluğu +5 puan bonus, ters OBV uyumsuzluğu -5 puan uyarı verir.'
    },
    adaptive_backtest: {
        title: 'Sembole Özel Uyarlanabilir Geçmiş Puanı',
        category: 'Karar & Skorlama',
        nedir: '1000 barlık Mini Backtest sonuçlarını (önce aktif formasyon bazında en az 8, yeterli örnek yoksa sembol genelinde en az 12 kapanmış işlemle) Birleşik Güven Skoruna geri besler.',
        neSoyler: 'Aynı kurulumun bu spesifik varlıkta geçmişte gerçekten para kazandırıp kazandırmadığını örneklem büyüklüğüne göre ölçekleyerek skora yansıtır.',
        nasil: '• Geçmiş isabeti ≥ %62 ve net R pozitifse örneklem ağırlığına göre en fazla +4 puan bonus, isabet ≤ %38 veya net R ≤ -1.5R ise en fazla -4 puan kesinti uygulanır.'
    },
    position_sizing: {
        title: 'R-Bazlı Pozisyon Boyutu & Akıllı Risk Ölçekleme',
        category: 'Karar & Skorlama',
        nedir: 'Kasa tutarınız ve işlem başı maksimum risk yüzdeniz (%1–%2) ile Giriş–Stop mesafesine göre tam kaç adet/lot almanız gerektiğini hesaplar; ayrıca üst zaman dilimi (MTF) ve kurulum kalitesine göre Akıllı Risk önerisi sunar.',
        neSoyler: 'Stop mesafesi ne kadar geniş veya dar olursa olsun stop olduğunuzda yalnızca sabit risk tutarınızı kaybetmenizi sağlar; Çifte Onaylı / 80+ MTF uyumlu elit kurulumlarda 1.25R, üst zaman dilimi (MTF) ters yönlü kurulumlarda 0.65R temkinli risk önerir.',
        nasil: '• TP1\'e ulaşıldığında pozisyonun %20\'sinde kâr alıp kalan %80\'in stopunu Giriş fiyatına (Breakeven) çekerek işlemi risksiz biçimde Supertrend (10, 3) trend takibine taşıyın.'
    },
    trade_journal: {
        title: 'Sinyal Günlüğü (Takibe Al)',
        category: 'Karar & Skorlama',
        nedir: 'Beğendiğiniz kurulumları tek tıkla tarayıcınıza (localStorage) kaydedip canlı fiyat güncellemeleriyle TP1, TP2 ve Stop sonuçlarını takip etmenizi sağlar.',
        neSoyler: 'Kendi gerçek takip geçmişinizde hangi formasyon, zaman dilimi ve skorda en yüksek Net R elde ettiğinizi ölçmenize yardım eder.',
        nasil: '• İşlem Planı kartındaki "📌 Takibe Al" ile ekleyin, üst menüdeki "📒 Günlük" penceresinden tek tıkla canlı fiyatları güncelleyin.'
    },
    potential_impact: {
        title: 'Olumlu / Olumsuz Potansiyel Etki Analizi',
        category: 'Karar & Skorlama',
        nedir: 'Seçili ABD hissesini veya ETF\'ini etkileyen makro göstergeleri (SPY, QQQ, VIX, ABD 10Y), bilanço takvimini (0–5 gün kala -3, 6–14 gün kala -1 puan), sektör/portföy yoğunlaşmasını ve canlı haber başlıklarını tek bir -10 / +10 etki puanında toplar.',
        neSoyler: 'Her dış etkenin ve her haber başlığının seçili formasyon yönüne göre (Long/Short) fiyatı destekleyip desteklemediğini doğrudan OLUMLU / OLUMSUZ / NÖTR etiketi ve sade Türkçe gerekçeyle gösterir.',
        nasil: '• Üst araç çubuğundaki "Dış Etki" kutusu açıkken Birleşik Güven Skoruna kontrollü (-10 ile +6 puan) katkı sağlar; kapatıldığında yalnızca bilgi amaçlı görünür.\n• ABD hisse/ETF haber ve bilanço takvimi için Worker kodunun güncel (/news destekli) olması gerekir.'
    },
    rsi_period: {
        title: 'RSI Periyodu (5–30)',
        category: 'RSI & MTF',
        nedir: 'Alt paneldeki Wilder RSI momentum göstergesinin kaç mumluk pencere üzerinden hesaplanacağını belirler (varsayılan 14).',
        neSoyler: 'Daha düşük değerler (7–10) hızlı tepki verip kısa vadeli dönüşleri erken gösterir; daha yüksek değerler (14–21) gürültüyü azaltır.',
        nasil: '• Standart ve en dengeli ayar 14\'tür.\n• Değiştirdiğinizde hem alt RSI grafiği hem de uyumsuzluk taraması anında yeni periyoda göre güncellenir.'
    },
    opt_trend: {
        title: 'Trend / Formasyon Çizgileri Katmanı',
        category: 'Grafik & Ölçek',
        nedir: 'Tespit edilen fiyat formasyonunun (üçgen, takoz, kanal, bayrak, OBO/TOBO, ikili/üçlü tepe-dip, çanak) destek/direnç çizgilerini ve kırılım okunu grafikte gösterir.',
        neSoyler: 'Fiyatın hangi sınır içinde sıkıştığını ve kırılımın tam hangi mumda gerçekleştiğini görsel olarak netleştirir.',
        nasil: '• İşaret kutusunu kapatarak yalnızca çıplak mum grafiğini inceleyebilirsiniz; arka plandaki analiz ve skorlama çalışmaya devam eder.'
    },
    opt_candle: {
        title: 'Mum & Hacim Teyit İşaretleri Katmanı',
        category: 'Mum & Hacim',
        nedir: 'Kırılım veya dönüş bölgesinde tespit edilen 22 kurumsal mum formasyonunu (Marubozu, Yutan, Çekiç, Sabah/Akşam Yıldızı, Fakey vb.) grafikte ok ve etiketle işaretler.',
        neSoyler: 'Kırılımın veya dönüşün güçlü gövde ve hacimle mi yoksa zayıf bir fitille mi gerçekleştiğini tek bakışta görmenizi sağlar.',
        nasil: '• Grafikte kalabalık istemediğinizde kapatabilirsiniz; sağdaki "Mum & Hacim Teyidi" kartı ayrıntıyı göstermeye devam eder.'
    },
    opt_rsi_div: {
        title: 'RSI Uyumsuzluk Çizgileri Katmanı',
        category: 'RSI & MTF',
        nedir: 'Fiyat tepeleri/dipleri ile RSI tepeleri/dipleri arasındaki uyuşmazlıkları (Boğa/Ayı ve Gizli Uyumsuzluk) hem fiyat hem RSI grafiğine çizgi olarak ekler.',
        neSoyler: 'Görüş hattı (Line-of-Sight) kuralıyla sahte dalgaları eleyerek gerçek momentum zayıflamasını veya trend devam gücünü gösterir.',
        nasil: '• Kesikli çizgiler fiyat ve RSI grafiğinde aynı mumları birbirine bağlar; istemediğinizde bu kutudan gizleyebilirsiniz.'
    },
    opt_trade_plan: {
        title: 'Giriş / Stop-Loss / TP1 / TP2 Çizgileri',
        category: 'Karar & Skorlama',
        nedir: 'İşlem Planı kartında hesaplanan Giriş (veya kırılım öncesi Beklenen Tetik), Kırılan Çizgi + ATR Stop-Loss, TP1 (%61.8) ve TP2 (Ana Hedef) seviyelerini grafiğe yatay çizgi olarak çizer.',
        neSoyler: 'Risk/ödül mesafesini ve hedeflerin geçmiş destek-direnç bölgeleriyle hizalanmasını grafik üzerinde doğrudan görmenizi sağlar.',
        nasil: '• Sadece formasyonu incelemek istediğinizde kutuyu kapatıp yatay plan çizgilerini geçici olarak gizleyebilirsiniz.'
    },
    strict_touches: {
        title: '5+ Temas Filtresi (Sıkı Formasyon Modu)',
        category: 'Formasyonlar',
        nedir: 'Çizgileri yine 4 noktayla (U1–U2 ve L1–L2) kurar, ancak iki sınırda toplam en az 5 ayrı temas (3+2 veya 2+3) taşımayan formasyonları eler; dönüş yapılarında OBO/TOBO, Üçlü Tepe/Dip ve Çanak&Kulp kalır, 4 temaslı İkili Tepe/Dip elenir.',
        neSoyler: 'Tesadüfi iki tepe veya dipten doğan zayıf çizgileri temizleyerek piyasa tarafından en az bir kenarda 3. kez test edilip kanıtlanmış güçlü kırılımları öne çıkarır.',
        nasil: '• Üst çubuktan açıp kapatarak hem canlı formasyon taramasında hem de 1000 barlık Mini Backtest Karnesindeki isabet oranı ve Net R farkını anında karşılaştırabilirsiniz.'
    },
    cloud_sync: {
        title: 'Bulut Senkronizasyonu (Google + Firestore)',
        category: 'Karar & Skorlama',
        nedir: 'Sinyal Günlüğü, Favori Listesi, Kasa/Risk ayarları, Worker adresi ve araç çubuğu tercihlerini Firebase Firestore üzerinden tüm cihazlarınız arasında anlık olarak senkronize eder.',
        neSoyler: 'Bilgisayarda takibe aldığınız bir hisseyi telefonunuzdan açtığınızda aynı giriş, stop, hedef ve canlı R karnesiyle görmenizi sağlar.',
        nasil: '• Google girişi yalnızca kimlik doğrulama için kullanılır; Gmail/Drive erişimi istemez.\n• Güvenlik kuralları yalnızca hesap sahibinin doğrulanmış Google hesabına kilitlidir; giriş yapmazsanız uygulama yerel (localStorage) modda çalışmaya devam eder.'
    },
    trend_vcp: {
        title: 'Trend Şablonu & Daralan Oynaklık (Minervini VCP)',
        category: 'Formasyonlar',
        nedir: 'Mark Minervini\'nin dünyaca ünlü Trend Şablonu (50, 150 ve 200 periyotluk ortalamaların sıralı duruşu) ile geri çekilmelerin soldan sağa daralıp hacmin kuruduğu VCP sıkışmasını ölçer.',
        neSoyler: 'Fiyat güçlü bir yükseliş trendinin içinde mi yoksa "düşen bıçak" gibi sert düşüş trendinde mi bunu ayırır; geri çekilmeler daralıyorsa büyük kırılım öncesi enerji biriktiğini gösterir.',
        nasil: '• Güçlü yükseliş trendinde gelen yükseliş kurulumlarına +5 puan destek verir, sert düşüş trendindeki ters yükseliş tuzaklarından -7 puan kırar.\n• VCP daralma teyidi varsa ekstra +5 puan ekler.'
    },
    market_structure: {
        title: 'Gerçek Piyasa Yapısı (BOS / CHoCH) & Fiyat Boşluğu',
        category: 'Formasyonlar',
        nedir: 'Fiyatın bir önceki anlamlı tepe veya dibini kırarak trendi devam ettirmesini (BOS) ya da tersine çevirmesini (CHoCH) ve sert hareketlerde geride kalan doldurulmamış fiyat boşluklarını (FVG) tespit eder.',
        neSoyler: 'Sadece çizgi kırılımına değil, piyasanın gerçek tepe/dip yapısının kırılıp kırılmadığına bakarak sahte kırılımları ayıklar.',
        nasil: '• Formasyon yönüyle uyumlu bir yapı kırılımı (BOS/CHoCH) +5 puan güç katar; ters yöndeki yapı kırılımı -6 puan uyarı verir.\n• Doldurulmamış fiyat boşlukları geri çekilmelerde mıknatıs destek/direnç bölgesi olarak izlenir.'
    },
    relative_strength: {
        title: 'Piyasayı Yenen Göreceli Güç (William O\'Neil RS)',
        category: 'RSI & MTF',
        nedir: 'Seçili ABD hissesinin veya ETF\'inin kendi lider endeksine (SPY / QQQ) göre son 20 ve 50 mumda ne kadar güçlü ya da zayıf performans gösterdiğini ölçer.',
        neSoyler: 'Genel piyasa yükselirken geride kalan zayıf hisselerle, endeksten daha hızlı güçlenen gerçek sektör liderlerini birbirinden ayırır.',
        nasil: '• Piyasa Lideri konumundaki hisselerde yükseliş kurulumları Trend Rejimi bütçesi içinde destek alır.\n• Piyasadan Zayıf hisselerde yükseliş denemeleri temkinli değerlendirilir.'
    },
    profit_factor: {
        title: 'Kâr Faktörü, Beklenti & Maksimum Düşüş',
        category: 'Karar & Skorlama',
        nedir: '1000 barlık geçmiş testinde komisyon ve kayma payı düşüldükten sonra toplam kazancın toplam kayba oranını (Kâr Faktörü), işlem başı ortalama R getirisini (Beklenti) ve en kötü düşüş serisini hesaplar.',
        neSoyler: 'Tek başına kazanma yüzdesi yanıltıcı olabilir; Kâr Faktörü 1.5 üzerinde ve Beklenti pozitifse strateji o üründe gerçekten kârlı çalışıyor demektir.',
        nasil: '• Kâr Faktörü 1.6+ ve pozitif beklenti güçlü geçmiş olarak puanlanır; 0.85 altı zayıf geçmiş uyarısı verir.\n• Maksimum düşüş ve ardışık stop sayısı, o üründe psikolojik riskin ne kadar yüksek olduğunu gösterir.'
    },
    forecast_engine: {
        title: 'Tahmin & Olasılık Motoru (Bağımsız 2. Görüş)',
        category: 'Karar & Skorlama',
        nedir: 'Formasyon yönünden, birleşik skordan ve dış etkiden tamamen bağımsız olarak yalnızca saf fiyat, oynaklık, analog tarih tekerrürü, trend/yapı ve üst vade verisiyle 4 modeli birleştirir ve 500 gerçekçi gelecek senaryosu çalıştırır.',
        neSoyler: 'Döngüsel "çifte onay" yanlılığı olmadan önümüzdeki 5, 10 ve 20 mum için Yükseliş/Düşüş olasılığını, Temkinli–Orta–İyimser fiyat koridorunu (1D\'de hafta sonlarını atlayan iş günü zaman damgalarıyla), Asimetri avantajını, önce TP1\'e mi Stop\'a mı değme şansının yüksek olduğunu ve İptal Eşiğini gösterir.',
        nasil: '• Güven A ve B dereceleri 4 bağımsız modelin uzlaştığını ve üst zaman dilimiyle uyumlu olduğunu gösterir; D derecesi veya %45–%55 aralığı piyasanın kararsız olduğuna işarettir.\n• En verimli vade yanında yıldız (★) ile işaretlenir; üst çubuktaki "Projeksiyon" kutusundan grafik çizimini açıp kapatabilirsiniz.\n• Alt satırdaki Doğruluk Karnesi, motorun o hissedeki geçmiş yön isabetini ve koridor başarısını şeffaf biçimde verir.\n• İptal Eşiği seviyesi kırılırsa senaryonun erken bozulduğunu bilerek temkinli olun.'
    },
    self_audit: {
        title: 'Sistem Öz-Denetim Ajanı (Canlı Sinyal Karnesi)',
        category: 'Karar & Skorlama',
        nedir: 'Sistemin hem ana grafikte hem de Sinyal Radarında ürettiği tüm taze 70+ onaylı kırılım sinyallerini insan seçimine bırakmadan arka planda otomatik kaydeden ve aradaki gerçek mumlarla kronolojik doğrulayan bağımsız denetim ajanıdır.',
        neSoyler: 'Sistemin gerçek piyasada kaç sinyal ürettiğini, kaçının TP2 / TP1+Başabaş / Stop / Süre Aşımı olduğunu, kıl payı fitille patlayan stop (Stop Avı) oranını, Çifte Onay ve diğer rozetlerin gerçek A/B katkısını, Tahmin Motorunun canlı isabetini ve son dönem performans kaymasını (Drift) gösterir.',
        nasil: '• Siz grafikleri veya Radarı kullandıkça taze 70+ kırılımlar otomatik olarak mühürlenir (aynı sinyal tekrar yazılmaz).\n• Tarayıcı günlerce kapalı kalsa bile "🔄 Mumlarla Doğrula" dediğinizde aradaki tüm mumlar sırayla okunup önce Stop mu yoksa Hedef mi gerçekleştiği %100 eksiksiz işlenir.\n• "Excel (CSV)" ve "Yedekle" ile defterinizi güvenle saklayabilirsiniz.'
    },
    supertrend_runner: {
        title: 'TP1 Sonrası Kâr Takibi — Supertrend (10, 3)',
        category: 'Karar & Skorlama',
        nedir: 'ATR (10 periyot × 3 çarpan) oynaklığına göre fiyatı alttan (yeşil) veya üstten (kırmızı) takip eden dinamik trend çizgisidir. Giriş skorunu değiştirmez; yalnızca TP1\'de %20 kâr alındıktan sonra kalan %80 pozisyonu yönetmek için kullanılır.',
        neSoyler: 'TP1\'de pozisyonun %20\'si kârla kapatılıp kalan %80\'in stopu en kötü ihtimalle Giriş fiyatına (Başabaş) çekilir. Supertrend çizgisi kâr bölgesine çıktıkça takip stopunu otomatik yukarı (SHORT\'ta aşağı) sürükleyerek büyük trend koşularını TP2\'de erken kesmeden yakalamanızı sağlar.',
        nasil: '• Üst araç çubuğundaki "Supertrend" kutusundan grafik çizgisini dilediğiniz zaman açıp kapatabilirsiniz.\n• İşlem Planı kartındaki "TP1 Sonrası Kalan %80 Takip" kutusu canlı takip stopunu ve kilitlenen kârı (R) anlık gösterir.\n• Mini Backtest Karnesindeki karşılaştırma satırı, sabit TP2 yerine TP1 sonrası Supertrend takibi yapılsaydı geçmiş kârın (Net R ve Kâr Faktörü) nasıl değişeceğini şeffafça gösterir.'
    },
    flexible_macro_shield: {
        title: 'Esnek Makro Kalkan (SPY + VIX)',
        category: 'Karar & Skorlama',
        nedir: 'Yeni Long kırılımlara izin vermeden önce ABD ana piyasasının sağlıklı rejimde olduğunu doğrulayan canlı makro filtredir: SPY > EMA50 VE (VIX < 30 VEYA VIX < VIX_EMA20).',
        neSoyler: 'Endeks düşüş trendindeyken veya volatilite panik seviyesinde yükselmeye devam ederken oluşan sahte Long kırılımlarını ve seri stopları engeller; VIX yüksek olsa bile düşüşe (VIX < VIX_EMA20) geçtiyse toparlanma kırılımlarını kaçırmaz.',
        nasil: '• Ana sayfadaki "ABD Rejim Kalkanı" çubuğunda "🟢 ESNEK KALKAN: LONG AÇIK" görünüyorsa yeni Long girişler uygundur; "🛑 ESNEK KALKAN: LONG KAPALI" görünüyorsa yeni Long açmak yerine nakitte veya korumada kalın.\n• Sinyal Radarı bu kalkanı listeye otomatik uygulamaz; kalkan kapalıyken de Long sinyalleri listelenir, kararı rozete bakarak siz verirsiniz.\n• Rozet sayfa açılışında ve rejim çubuğundaki 🔄 düğmesiyle yenilenir; günlük kapanışa göre hesaplanır.'
    },
    options_planner: {
        title: 'ABD Opsiyon Kontrat Rehberi',
        category: 'Karar & Skorlama',
        nedir: 'ABD hisse/ETF kurulumundan HV20/HV60 volatilite sıkışması, ^VIX korku endeksi, bilanço takvimi ve Tahmin Motoru TP1 medyan süresini (medianBarsToTp1) kullanarak yönlü CALL/PUT veya Debit Spread çerçevesi üreten planlayıcıdır.',
        neSoyler: 'Bilançoya 0–7 gün kala IV Crush riskini engeller, 8 gün ile vade (DTE) arasında kalan bilançolar için "vade içi bilanço" uyarısı verir ve ucuz primde aracı kurumda IV Rank ile Bid-Ask makası (<%5–8) teyidini hatırlatır.',
        nasil: '• Hedef süresine göre 21–30 / 30–45 / 45–60 / 60–90 DTE ve Delta bandını seçer.\n• Opsiyonda hisse Supertrend (10,3) yerine Theta korumalı çıkış uygulanır: TP1\'de %50 kâr al + kalan için Zaman Stopu / 21 DTE (veya bilanço öncesi) çıkışı.'
    },
    hybrid_exit_4h: {
        title: '4H Opsiyonel Hibrit Çıkış (C5)',
        category: 'Karar & Skorlama',
        nedir: '4H ABD seans hizalı (2 blok/gün) kurulumlar için isteğe bağlı sunulan hibrit kâr alma stratejisidir: fiyat +2R seviyesine ulaştığında pozisyonun %40\'ında kâr realize edilir, kalan %60 ise Başabaş (BE) tabanı ve Supertrend (10, 3) ile taşınır.',
        neSoyler: '4H vadede orta vadeli dalgalanmalarda +2R kârı cebinize erken kilitleyip kalan büyük parçayla ana trend koşusunu yakalamanızı dengeler.',
        nasil: '• Varsayılan çıkış standart %20 TP1 / %80 Supertrend (10, 3) kuralıdır; 4H\'de daha erken kâr kilitlemek istediğinizde Hibrit C5 modunu seçebilirsiniz.'
    },
    portfolio_profiles: {
        title: 'Faz 4 Portföy Profilleri (P1 Dengeli & P2 Büyüme)',
        category: 'Karar & Skorlama',
        nedir: 'Çoklu zaman diliminde (1W, 1D, 4H) toplam 12 eşzamanlı slot (TF başı maks. 4 slot) ve aynı sembolde üst TF öncelikli (1W > 1D > 4H) tek pozisyon kuralıyla çalışan iki hazır risk profilidir.',
        neSoyler: 'P1 Dengeli profili tüm vadelerde eşit %0.85R riskle düşük dalgalanma hedefler; P2 Büyüme profili ise haftalık kırılımlara %1.25R, günlük ve 4H kırılımlara %1.0R ağırlık vererek trend getirisini büyütür.',
        nasil: '• Portföy ve Pozisyon Boyutu hesaplamalarında kendi risk iştahınıza göre P1 Dengeli veya P2 Büyüme profilini temel alın; aynı sektör ETF\'inde aşırı yoğunlaşmadan kaçının.'
    },
    us_triple_regime: {
        title: 'Üçlü ABD Rejim Kalkanı (SPY + QQQ + ^VIX)',
        category: 'Piyasa & Araçlar',
        nedir: 'S&P 500 (SPY) ve Nasdaq-100 (QQQ) günlük kapanışlarının EMA50\'ye göre konumunu ve ^VIX korku endeksini birleştirerek ABD piyasasının genel rejimini tek rozette özetler.',
        neSoyler: 'Long kırılımların ve Call opsiyonlarının piyasa genelinden destek alıp almadığını gösterir: iki endeks de EMA50 altındayken tekil hisselerdeki Long kırılımlar sık sık tuzağa dönüşür, VIX yükseldikçe opsiyon primleri pahalanır.',
        nasil: '• 🟢 ABD BOĞA REJİMİ: SPY ve QQQ EMA50 üstünde, VIX sakin — Long kırılımlar ve Call opsiyonları için en verimli zemin.\n• ⚠️ BOĞA AMA YÜKSEK VIX: endeksler EMA50 üstünde ama VIX ≥ 25 — boyut küçültün, çıplak Call yerine Debit Spread kullanın.\n• ⚠️ ABD SEÇİCİ / KARMA: SPY ve QQQ ayrışıyor — yalnızca 80+ / taze kırılımlarda yarım riskle işlem alın.\n• 🛑 ABD AYI REJİMİ: KALKAN DEVREDE: SPY ve QQQ EMA50 altında — nakitte kalın veya seçici Put/Spread değerlendirin.\n• SPY ▲/▼ ve QQQ ▲/▼ rozetleri endeksin EMA50\'ye yüzde uzaklığını; VIX rozeti 18 altı ucuz prim, 18–25 normal, 25 ve üstü yüksek korku bandını gösterir.\n• Rozet otomatik hesaplanır, açma/kapama ayarı yoktur; sayfa açılışında ve 🔄 düğmesiyle yenilenir.'
    },
    sector_rotation: {
        title: 'ABD Sektör Liderliği Pusulası & Sektör Genişliği (Breadth)',
        category: 'Piyasa & Araçlar',
        nedir: '11 resmî S&P 500 sektör ETF\'i ile Yarı İletken (SMH) ETF\'ini SPY\'a göre 20 ve 60 günlük göreceli güç (RS) ve EMA50 konumuyla puanlayıp sıralar; her hisseyi bağlı olduğu sektöre eşler.',
        neSoyler: 'İlk 3 sıradaki, EMA50 üstünde ve pozitif puanlı sektörler "🔥 Lider", son sıralardaki veya EMA50 altında zayıflayanlar "🧊 Zayıf" sayılır. Lider sektördeki Long kırılımlar kurumsal akış desteği alır; zayıf sektördeki Long kırılımlarda sahte kırılım riski yüksektir (Short\'ta tersi geçerlidir).',
        nasil: '• Hisse kartında ve radar satırında sektör rozeti (ör. 🔥 SMH #1) görünür; "Sektör Pusulası" düğmesi 12 sektörün ısı haritasını açar.\n• Sektör Genişliği (Breadth): taranan hisselerden kaçının EMA50 üstünde olduğunu ölçer. 1W ve 4H stratejilerinde sektör genişliği %50\'nin altındaysa "İşleme Hazır" listesi o sektörün sinyallerini eler.'
    },
    double_confirm: {
        title: 'Çifte Onay (Kırılım + Bağımsız Tahmin Uyumu)',
        category: 'Karar & Skorlama',
        nedir: 'Birleşik Güven Skoru 70+ olan onaylı bir kırılımın, Tahmin & Olasılık Motoru tarafından da aynı yönde ve A veya B güven derecesiyle desteklenmesidir.',
        neSoyler: 'Formasyon/skor motoru ile ondan bağımsız çalışan tahmin motoru aynı sonuca vardığında sinyalin güvenilirliği artar; tahmin çelişkisi veya yüksek stop riski (simülasyonda önce Stop\'a değme ihtimali) varsa çifte onay verilmez.',
        nasil: '• Radarın "🎯 Çifte Onaylı" sekmesi yalnızca bu kurulumları listeler.\n• Çifte onaylı kurulumlarda Akıllı Risk önerisi 1.25R\'ye çıkabilir; üst zaman dilimi tersse 0.65 × 1.25 ≈ 0.81R\'ye iner.'
    },
    tf_strategy: {
        title: 'Zaman Dilimi Stratejileri (1W / 1D / 4H) & Kırılım Hacmi Eşiği',
        category: 'Karar & Skorlama',
        nedir: 'Her zaman dilimi için ayrı canlı strateji kuralı uygulanır: 1W (C4) ve 4H (C4) Esnek Kalkan + ≥1.2x kırılım hacmi + sektör genişliği (>%50) + hacme göre sıralama; 1D (C2) Esnek Kalkan + ≥1.2x hacim, sektör engeli olmadan. 4H\'de isteğe bağlı Hibrit C5 çıkışı seçilebilir.',
        neSoyler: 'Kırılım mumunun hacmi son 20 mumun ortalamasının en az 1.2 katı değilse kırılım kurumsal katılım göstermiyor sayılır. Aynı sembolde birden çok vadede sinyal varsa üst vade önceliklidir (1W > 1D > 4H).',
        nasil: '• Hacim ve sektör genişliği eşikleri radarın "🔥 İşleme Hazır" ve "🎯 Çifte Onaylı" sekmelerinde otomatik uygulanır; "Tümü" sekmesinde uygulanmaz.\n• 1W ve 4H\'de akıllı sıralama kırılım hacmine (Vol/SMA20) göre yapılır.\n• Esnek Kalkan radar listesine otomatik uygulanmaz; rejim çubuğundaki rozeti ayrıca kontrol edin.'
    },
    signal_radar: {
        title: 'ABD Hisse & Opsiyon Sinyal Radarı',
        category: 'Piyasa & Araçlar',
        nedir: 'Seçtiğiniz evrendeki (Favoriler, Nasdaq 100/200, S&P 100/500, Mid/Small 250, Tematik & Momentum 120, Sektör & Makro ETF 28) tüm hisseleri seçili zaman diliminde tarayıp formasyon, skor, işlem planı ve opsiyon uygunluğunu tek listede sunar.',
        neSoyler: '🔥 İşleme Hazır: 70+ puanlı onaylı kırılımlar (strateji hacim/sektör kurallarıyla). 🎯 Çifte Onaylı: 70+ ve tahmin motoru A/B aynı yönde. 👀 Kırılım Eşiğinde: henüz kırılmamış, 58+ puanlı temiz yapılar. Tümü: filtresiz liste.',
        nasil: '• "Sadece 70+ Güçlü" ve "Sadece Taze (TP1/Geç/Stop Hariç)" kutuları zayıf ve süresi geçmiş sinyalleri gizler; LONG / Tümü / SHORT düğmeleri yönü seçer.\n• Sıralama: Akıllı Öncelik (R:R + avantaj), kırılım hacmi, R:R, TP1−SL avantajı, güven skoru veya asimetri.\n• 🔔 75+ Alarm kapanmış mumdaki 75+ sinyalde sesli uyarı verir; ⏱ Oto Tara radar açıkken her 2 dakikada yeniden tarar.\n• "📋 İlk 5\'i Sohbete Kopyala" en güçlü 5 adayı karşılaştırma için panoya kopyalar; "📊 Toplu Geçmiş Testi" seçili evrenin geçmişini test eder.'
    },
    pattern_report_card: {
        title: 'Tarihsel Formasyon Karnesi (A / B / C / D)',
        category: 'Karar & Skorlama',
        nedir: 'Radarın "Toplu Geçmiş Testi" sonuçlarından beslenen ve her formasyon için piyasa geneli ile hisse özelinde kalite notu veren karnedir.',
        neSoyler: 'A: Kâr Faktörü ≥ 1.60 ve pozitif net getiri. B: PF 1.25–1.59 ve pozitif. C: PF 0.95–1.24 (başa baş / seçici). D: PF < 0.95 (zayıf). En az 15 geçmiş işlem yoksa "örneklem düşük" sayılır ve not verilmez.',
        nasil: '• Radar satırındaki ve formasyon kartındaki karne rozetine tıklayarak ayrıntılı karneyi açın.\n• Karne bulut senkronizasyonu açıksa tüm cihazlarınıza aktarılır; daha çok evren tarandıkça notlar güçlenir.'
    },
    batch_backtest: {
        title: 'Toplu Geçmiş Testi & Portföy Simülasyonu',
        category: 'Karar & Skorlama',
        nedir: 'Seçili radar evrenindeki tüm sembollerin geçmişini aynı kurallarla tarayıp genel isabet oranını, Kâr Faktörünü ve formasyon bazlı başarıyı çıkarır; ardından sinyalleri zaman sırasıyla portföy kurallarına (slot sınırı, risk profili, rejim kalkanı) göre simüle eder.',
        neSoyler: 'Tek tek hisselerin değil, stratejinin bir bütün olarak geçmişte nasıl sonuç verdiğini ve rejim kalkanının (Esnek Kalkan, EMA50, EMA50+200 veya kapalı) getiriye ve düşüşe etkisini gösterir.',
        nasil: '• Radarda "📊 Toplu Geçmiş Testi" düğmesiyle başlatın; sonuçlar Tarihsel Formasyon Karnesini de günceller.\n• Portföy simülasyonunda kalkan seçeneklerini karşılaştırarak kalkanlı ve kalkansız sonucu yan yana görün.'
    },
    symbol_report: {
        title: 'Sembol Raporu (📋 Raporu Kopyala)',
        category: 'Piyasa & Araçlar',
        nedir: 'Açık sembolün formasyon, skor, işlem planı, risk, opsiyon, rejim, sektör, tahmin ve haber verilerini tek bir metin raporunda toplayan kopyalama aracıdır.',
        neSoyler: 'Raporu istediğiniz yapay zeka sohbetine yapıştırarak sistemin sonuçlarına bağımsız bir ikinci görüş, itiraz ve risk listesi alabilirsiniz; uygulama kendisi yapay zeka çağrısı yapmaz.',
        nasil: '• Bir grafik yüklendikten sonra "Sembol Raporu" kartındaki "📋 Raporu Kopyala" düğmesine basın ve panodaki metni sohbete yapıştırın.\n• Rapor talimat, okunur özet ve ham veri (JSON) bölümlerinden oluşur.'
    },
    data_source: {
        title: 'Veri Kaynağı, Worker & Fiyat Gecikmesi',
        category: 'Piyasa & Araçlar',
        nedir: 'ABD hisse/ETF fiyatları, sembol araması, haberler ve bilanço takvimi sizin Cloudflare Worker adresiniz üzerinden Yahoo Finance\'tan alınır.',
        neSoyler: 'Fiyatlar yalnızca normal seansı (New York 09:30–16:00) kapsar; açılış öncesi (pre-market) ve kapanış sonrası işlemler gösterilmez. Bu yüzden seans dışında görünen fiyat son normal seans kapanışıdır ve seans dışı fiyat gösteren aracı kurum uygulamalarından farklı olabilir. Worker fiyat yanıtları kısa süre önbelleğe alınır (gün içi mumlarda 20 sn, günlük mumlarda 60 sn).',
        nasil: '• "Worker Ayarla" penceresinden Worker adresini kaydedin; Worker kodu güncellendiğinde "Kodu Kopyala" ile Cloudflare\'e yeniden yükleyin.\n• Sistem ABD odaklıdır ama arama kutusundan BIST hissesi (ör. THYAO → THYAO.IS) veya kripto (ör. bitcoin → BTC-USD) da bulunup grafiği açılabilir; tarama listeleri ve ABD rejim kalkanları bu varlıklar için ayarlanmamıştır, sonuçları yalnızca bilgi amaçlı değerlendirin.\n• Seans içinde fiyat birkaç saniye gecikmeli olabilir; kesin emir fiyatı için aracı kurumunuzu esas alın.'
    }
};
