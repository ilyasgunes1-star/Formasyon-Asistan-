// =====================================================================
// KİTABİ FORMASYON KURALLARI (saf modül — DOM'a dokunmaz)
// ---------------------------------------------------------------------
// Formasyon motorundaki tanım eşikleri ve hedef (ölçüm) kuralları tek yerde,
// kaynağıyla birlikte tutulur. Kaynak kısaltmaları:
//
//  [BUL] Thomas N. Bulkowski — Encyclopedia of Chart Patterns, 3. baskı (Wiley, 2021).
//        Formasyon tanımları ve ölçüm kuralları için dünyada en çok başvurulan
//        istatistiksel kaynak; temel referans budur.
//  [EM]  Robert D. Edwards & John Magee — Technical Analysis of Stock Trends, 11. baskı (2018).
//        Klasik formasyon tanımlarının (üçgen, takoz, bayrak, elmas, çanak…) kaynağı.
//  [ON]  William J. O'Neil — How to Make Money in Stocks, 4. baskı (2009).
//        Fincan & kulp ve "yüksek ve sıkı bayrak" ölçüleri.
//
// Süre kuralları kitaplarda TAKVİM süresiyle (gün / hafta) verilir ve günlük
// grafiğe göre yazılmıştır. Motor bunları zaman dilimine göre bara çevirir:
//  - 1d: 1 bar = 1 işlem günü, 1w: 1 bar = 5 işlem günü.
//  - Gün içi (15m / 1h / 4h): kitaplar gün içi grafiğe ayrı süre vermez. Formasyon
//    geometrisi ölçekten bağımsız kabul edilir (1 bar ≈ 1 "gün"); yüzde eşikleri ise
//    bar başına oynaklık farkı kadar küçültülür: ölçek = √(bar saati / 6.5 saatlik seans).
//    Bu, oynaklığın zamanın karekökü ile büyümesi (rassal yürüyüş) varsayımıdır.
// =====================================================================

const SESSION_HOURS = 6.5;

const TF_PROFILES = {
    '15m': { daysPerBar: 1, pctScale: Math.sqrt(0.25 / SESSION_HOURS) },
    '1h': { daysPerBar: 1, pctScale: Math.sqrt(1 / SESSION_HOURS) },
    '4h': { daysPerBar: 1, pctScale: Math.sqrt(4 / SESSION_HOURS) },
    '1d': { daysPerBar: 1, pctScale: 1 },
    '1w': { daysPerBar: 5, pctScale: 1 },
    '1mo': { daysPerBar: 21, pctScale: 1 }
};

export function tfProfile(tf) {
    return TF_PROFILES[tf] || TF_PROFILES['1d'];
}

/** Kitaptaki işlem günü süresini seçili zaman diliminde bar sayısına çevirir (en az 1). */
export function barsFor(tradingDays, tf) {
    const { daysPerBar } = tfProfile(tf);
    return Math.max(1, Math.round(tradingDays / daysPerBar));
}

/** Günlük grafik için verilmiş yüzde eşiğini (0.10 = %10) zaman dilimine uyarlar. */
export function pctFor(pct, tf) {
    return pct * tfProfile(tf).pctScale;
}

/**
 * Yüzde artış eşiğini (0.90 = %90 yükseliş) logaritmik olarak ölçekler; büyük
 * oranlarda doğrusal ölçekleme anlamsız kalacağı için (1 + p)^ölçek − 1 kullanılır.
 */
export function risePctFor(pct, tf) {
    return Math.pow(1 + pct, tfProfile(tf).pctScale) - 1;
}

/** 1 hafta = 5 işlem günü. */
const W = 5;

export const PATTERN_RULES = {
    // Yatay çizgi: çizginin formasyon boyunca kayması, formasyon yüksekliğinin bu oranından
    // küçükse çizgi "yatay" sayılır. [BUL] ve [EM] yükselen/alçalan üçgende "yatay (veya yataya
    // yakın)" kenar ister; oran tanımı yüksekliğe göredir, böylece dar ve geniş formasyonlar
    // aynı ölçüyle değerlendirilir.
    flatRel: 0.20,

    flag: {
        // [EM] böl. "Bayraklar ve Flamalar": kısa süreli, nadiren 3 haftayı aşar; [BUL] Flags: 3 haftadan kısa.
        maxDays: 3 * W,
        // Bayrak, direğin en fazla yarısını geri alır (yarı direkte dalgalanan bayrak).
        maxPoleRetrace: 0.50,
        src: '[EM] Bayrak/Flama; [BUL] Flags, Pennants'
    },
    wedge: {
        // [EM] böl. "Takoz": takoz genellikle 3 haftadan uzun sürer; daha kısa olan flamadır.
        minDays: 3 * W,
        src: '[EM] Takoz; [BUL] Rising/Falling Wedges'
    },
    triangle: {
        // [EM]: kırılım, tabandan tepe noktasına (apex) giden yolun 1/2 ile 3/4'ü arasında gelmeli;
        // 3/4'ten sonraki kırılımlar gücünü yitirir. [BUL]: kırılımlar ortalama yolun ~%70–75'inde.
        lateApex: 0.75,
        src: '[EM] Üçgenler; [BUL] Triangles'
    },
    broadening: {
        // [EM] "Genişleyen Formasyon": en az 3 tepe + 2 dip (ya da tersi) = 5 dönüş noktası.
        minTouches: 5,
        src: '[EM] Genişleyen Formasyon; [BUL] Broadening Tops/Bottoms'
    },
    doubleTop: {
        // [BUL] Double Tops/Bottoms: tepeler (dipler) aynı fiyata yakın (~%3), aradaki düşüş
        // (yükseliş) en az ~%10; [EM]: iki tepe arasında belirgin zaman (haftalar) olmalı.
        maxPeakDiff: 0.03,
        minValleyPct: 0.10,
        minDays: 2 * W,
        maxDays: 26 * W,
        src: '[BUL] Double Tops/Bottoms; [EM] İkili Tepe/Dip'
    },
    tripleTop: {
        maxPeakDiff: 0.03,
        minValleyPct: 0.10,
        minDays: 3 * W,
        maxDays: 26 * W,
        src: '[BUL] Triple Tops/Bottoms; [EM] Üçlü Tepe/Dip'
    },
    headShoulders: {
        // [EM]/[BUL]: omuzlar yaklaşık aynı fiyatta ve zamanda simetrik, baş belirgin şekilde
        // yüksekte; öncesinde trend olmalı. Ölçüm: baştan, başın altındaki boyun çizgisi noktasına.
        minDays: 3 * W,
        maxDays: 26 * W,
        src: '[EM] Omuz-Baş-Omuz; [BUL] Head-and-Shoulders'
    },
    cupHandle: {
        // [ON]: fincan 7–65 hafta, derinlik %12–33 (zayıf piyasada %50'ye kadar), kulp en az
        // 1 hafta, fincanın üst yarısında ve en fazla ~%15 geri çekilme; kulpta hacim kurur.
        minCupDays: 7 * W,
        maxCupDays: 65 * W,
        minDepthPct: 0.12,
        normalMaxDepthPct: 0.33,
        hardMaxDepthPct: 0.50,
        minHandleDays: 1 * W,
        maxHandleDays: 5 * W,
        maxHandleOfDepth: 0.50,
        maxHandleDropPct: 0.15,
        // [ON]: fincandan önce en az %30'luk bir yükseliş trendi olmalı.
        minPriorRisePct: 0.30,
        priorLookbackDays: 26 * W,
        src: "[ON] Fincan & Kulp; [BUL] Cup with Handle"
    },
    highTightFlag: {
        // [ON]: fiyat 4–8 haftada %100–120 yükselir, ardından 3–5 hafta boyunca en fazla
        // %10–25 düzelir. [BUL] High and Tight Flag: 2 aydan kısa sürede en az %90 yükseliş.
        minPoleRise: 0.90,
        maxPoleDays: 8 * W,
        minFlagDays: 3 * W,
        maxFlagDays: 5 * W,
        maxFlagDropPct: 0.25,
        src: "[ON] High Tight Flag; [BUL] High and Tight Flags"
    },
    diamond: {
        // [EM] "Elmas": genişleyen bir sol yarı + daralan (simetrik üçgen benzeri) sağ yarı.
        // Ölçüm: en geniş yerdeki yükseklik kırılım noktasından.
        minDays: 4 * W,
        maxDays: 26 * W,
        maxSideWidthOfHeight: 0.75,
        src: '[EM] Elmas; [BUL] Diamond Tops/Bottoms'
    },
    rounding: {
        // [EM] "Çanak / Yuvarlak Dönüş": haftalar–aylar süren, kademeli eğrisel dönüş;
        // hacim de çanak biçimlidir. [BUL] Rounding Bottoms/Tops: onay, sol kenarın aşılmasıdır.
        minDays: 7 * W,
        maxDays: 65 * W,
        minDepthPct: 0.10,
        maxDepthPct: 0.50,
        minR2: 0.75,
        src: '[EM] Çanak/Yuvarlak Dönüş; [BUL] Rounding Bottoms/Tops'
    }
};

/**
 * Formasyona özel hedef (ölçüm) kuralları — [BUL]/[EM]:
 *  height   : formasyon yüksekliği kırılım noktasına eklenir (üçgen, dikdörtgen, kanal,
 *             ikili/üçlü tepe-dip, elmas, fincan, çanak, genişleyen formasyon).
 *  pole     : "yarı direkte dalgalanan bayrak" — direk boyu kırılım noktasına eklenir
 *             (bayrak, flama, yüksek ve sıkı bayrak).
 *  level    : takoz — fiyat takozun başladığı seviyeye geri döner.
 *  head     : OBO/TOBO — baştan, başın altındaki boyun çizgisi noktasına olan dikey mesafe.
 */
export const MEASURE_RULES = {
    height: '[BUL]/[EM] Formasyon yüksekliği kırılım noktasından',
    pole: '[EM] Yarı direk kuralı: direk boyu kırılım noktasından',
    level: '[BUL]/[EM] Takoz başlangıç seviyesine dönüş',
    head: '[EM]/[BUL] Baş ile boyun çizgisi arası dikey mesafe'
};

/**
 * Ölçüm nesnesi üretir. hi > lo fiyatlarıyla yükseklik hem doğrusal fark hem oran
 * olarak tutulur; işlem planı seçili ölçeğe (LOG/LIN) uygun olanı kullanır.
 */
export function heightMeasure(rule, hi, lo) {
    const h = Math.max(0, hi - lo);
    const ratio = lo > 0 ? Math.max(1, hi / lo) : 1;
    return { rule, height: h, ratio, src: MEASURE_RULES[rule] || '' };
}

export function levelMeasure(level) {
    return { rule: 'level', level, src: MEASURE_RULES.level };
}
