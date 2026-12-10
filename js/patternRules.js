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

// Bulkowski sayfa adresleri (thepatternsite.com) — kuralların doğrulandığı kaynaklar
const BUL = (page) => `[BUL] thepatternsite.com/${page}`;

export const PATTERN_RULES = {
    // Yatay çizgi: çizginin formasyon boyunca kayması, formasyon yüksekliğinin bu oranından
    // küçükse çizgi "yatay" sayılır. [BUL] yükselen/alçalan üçgende ve dikdörtgende "yatay
    // (near horizontal)" kenar ister ama sayı vermez; oran yüksekliğe göre tanımlandı (yorum).
    flatRel: 0.20,

    flag: {
        // [BUL]: "Flags are short, less than 3 weeks long. Patterns longer than that are rectangles
        // or channels." Pennants: "3 weeks long or less." Direk "unusually steep".
        maxDays: 3 * W,
        // [EM]: bayrak direğin en fazla yarısını geri alır (yarı direk).
        maxPoleRetrace: 0.50,
        src: `${BUL('flags.html')}, ${BUL('pennants.html')}; [EM] Bayrak/Flama`
    },
    wedge: {
        // [BUL]: "3 weeks is the minimum duration, otherwise it's a pennant." Dokunuş: "at least five
        // times ... 3 touches of one trendline and 2 of the opposite."
        minDays: 3 * W,
        minTouches: 5,
        src: `${BUL('risewedge.html')}, ${BUL('fallwedge.html')}`
    },
    triangle: {
        // [BUL]: "Price must touch one trendline at least three times, the other at least twice."
        // Kırılım yolun ortalama %64 (yükselen) – %74'ünde (simetrik); [EM]: 3/4'ten sonra güç kaybı.
        minTouches: 5,
        lateApex: 0.75,
        src: `${BUL('at.html')}, ${BUL('dt.html')}, ${BUL('st.html')}; [EM] Üçgenler`
    },
    rectangle: {
        // [BUL]: "touch one trendline at least three times and the other trendline twice (5-touch minimum)".
        minTouches: 5,
        src: `${BUL('rectbots.html')}, ${BUL('recttops.html')}`
    },
    broadening: {
        // [BUL]: "At least five touches total, three peaks or three valleys ... with two or more
        // touches of the other trendline." Broadening top: "Upward leading to the pattern."
        // Broadening bottom: "Downward leading to the pattern"; kırılım her iki yöne (%60 yukarı).
        minTouches: 5,
        src: `${BUL('bt.html')}, ${BUL('broadb.html')}; [EM] Genişleyen Formasyon`
    },
    channel: {
        // [BUL]: "Price should touch each trendline at least twice as distinct peaks or valleys";
        // iki çizgi paralel ve aynı yöne eğimli (yatay olan dikdörtgendir).
        minTouches: 4,
        src: BUL('channels.html')
    },
    doubleTop: {
        // [BUL]: "valley drop between the tops should measure at least 10%, but allow exceptions";
        // "variation between price peaks is small, usually less than 3%"; tepeler "several weeks
        // apart", çoğu 2–7 hafta (dip medyanı 16 gün). Onay: vadinin kapanışla kırılması.
        maxPeakDiff: 0.03,
        minValleyPct: 0.10,
        minDays: 2 * W,
        maxDays: 26 * W,
        src: `${BUL('aadt.html')}, ${BUL('eedb.html')} (Adam/Eve türleri)`
    },
    tripleTop: {
        // [BUL]: "Three peaks near the same price"; onay "closes below the lowest valley in the
        // pattern" (üçlü dipte "above the highest peak between the valleys").
        maxPeakDiff: 0.03,
        minValleyPct: 0.10,
        minDays: 3 * W,
        maxDays: 26 * W,
        src: `${BUL('tt.html')}, ${BUL('tb.html')}`
    },
    headShoulders: {
        // [BUL]: omuzlar "near the same price, nearly the same distance from the head"; onay:
        // tepe OBO'da yukarı eğimli boyunun, aşağı eğimli boyunda ise sağ koltuk altının altında kapanış.
        minDays: 3 * W,
        maxDays: 26 * W,
        src: `${BUL('hst.html')}, ${BUL('hsb.html')}`
    },
    cupHandle: {
        // [BUL]: "Cup duration: From 7 to 65 weeks"; "Handle: 1 week minimum with no maximum, forming
        // in the upper half of the cup"; "U-shaped, not V-shaped". Öncül yükseliş için Bulkowski:
        // "I don't pay much attention to this guideline". Derinlik [BUL]'da yok → [ON]: %12–33 (en çok %50).
        minCupDays: 7 * W,
        maxCupDays: 65 * W,
        minDepthPct: 0.12,
        normalMaxDepthPct: 0.33,
        hardMaxDepthPct: 0.50,
        minHandleDays: 1 * W,
        maxHandleOfDepth: 0.50,
        // Ters fincan [BUL]: kulp "often retrace 30% to 60% up the height of the cup", tepeyi aşmaz.
        invMaxHandleOfHeight: 0.60,
        src: `${BUL('cup.html')}, ${BUL('icup.html')}; [ON] derinlik`
    },
    highTightFlag: {
        // [BUL]: "Price must rise at least 90% (shoot for a double) in 2 months or less"; bayrak
        // biçimi serbest; onay "closes above the highest peak in the pattern". Bayrak süresi ve
        // derinliği [BUL]'da yok → [ON]: 3–5 hafta, en fazla %25 düzeltme.
        minPoleRise: 0.90,
        maxPoleDays: 8 * W,
        minFlagDays: 3 * W,
        maxFlagDays: 5 * W,
        maxFlagDropPct: 0.25,
        src: `${BUL('htf.html')}; [ON] bayrak süresi/derinliği`
    },
    diamond: {
        // [EM] "Elmas": genişleyen bir sol yarı + daralan (simetrik üçgen benzeri) sağ yarı.
        // [BUL]: "Prices form higher peaks and lower valleys ... then price action narrows";
        // her çizgiye 1–2 temas yeterli. Ölçüm: (en yüksek tepe − en düşük dip) × oran, kırılım fiyatından.
        minDays: 4 * W,
        maxDays: 26 * W,
        maxSideWidthOfHeight: 0.75,
        src: `[EM] Elmas; ${BUL('diamondt.html')}, ${BUL('diamondb.html')}`
    },
    rounding: {
        // [EM] "Çanak / Yuvarlak Dönüş": haftalar–aylar süren, kademeli eğrisel dönüş;
        // hacim de çanak biçimlidir. [BUL] Rounding Bottoms: onay "a close above the left peak";
        // ölçüm sol kenar − en düşük dip, sağ kenara eklenir. Rounding Tops: aşağı kırılım "a close
        // below the lower of the two rims"; ölçüm en yüksek tepe − sağ kenar, sağ kenardan çıkarılır.
        minDays: 7 * W,
        maxDays: 65 * W,
        minDepthPct: 0.10,
        maxDepthPct: 0.50,
        minR2: 0.75,
        src: `[EM] Çanak/Yuvarlak Dönüş; ${BUL('roundb.html')}, ${BUL('roundingtop.html')}`
    }
};

/**
 * [BUL] "Percentage meeting price target" (boğa piyasası, yukarı / aşağı kırılım).
 * Bulkowski'nin ölçüm kuralı: hedef = kırılım fiyatı ± formasyon yüksekliği × bu oran.
 * İkili tepe/dip için 4 Adam/Eve türünün ortalaması alındı.
 */
export const MEET_PCT = {
    asc_triangle: { up: 0.70, down: 0.44 },
    desc_triangle: { up: 0.64, down: 0.50 },
    sym_triangle: { up: 0.58, down: 0.36 },
    horiz_channel: { up: 0.78, down: 0.54 }, // dikdörtgen tepe/dip (78–79 / 54–55)
    rising_wedge: { up: 0.63, down: 0.32 },
    falling_wedge: { up: 0.62, down: 0.29 },
    broadening_wedge: { up: 0.66, down: 0.42 }, // genişleyen tepe
    broadening_bottom: { up: 0.65, down: 0.41 }, // genişleyen dip (aynı conceptKey, öncül düşüşle)
    bull_flag: { up: 0.46, down: 0.46 },
    bear_flag: { up: 0.46, down: 0.46 },
    bull_pennant: { up: 0.35, down: 0.32 },
    bear_pennant: { up: 0.35, down: 0.32 },
    double_top: { down: 0.54 }, // AA 64, AE 54, EA 55, EE 43
    double_bottom: { up: 0.70 }, // AA 73, AE 69, EA 72, EE 65
    triple_top: { down: 0.49 },
    triple_bottom: { up: 0.74 },
    head_shoulders: { down: 0.51 },
    inv_head_shoulders: { up: 0.71 },
    cup_handle: { up: 0.61 },
    diamond_top: { up: 0.65, down: 0.63 },
    diamond_bottom: { up: 0.73, down: 0.55 },
    rounding_bottom: { up: 0.65 },
    rounding_top: { up: 0.58, down: 0.14 },
    high_tight_flag: { up: 0.50 } // [BUL] "take half of it" (yarım direk; hedefe ulaşma %82)
};

/**
 * Formasyona özel hedef (ölçüm) kuralları:
 *  height : formasyon yüksekliği (en yüksek tepe − en düşük dip, OBO'da baş − boyun).
 *  pole   : bayrak/flama — direğin başlangıcından sonuna fiyat salınımı.
 *  level  : takoz — yukarı kırılan alçalan takozda formasyonun en yüksek tepesi, aşağı kırılan
 *           yükselen takozda en düşük dibi ([BUL]).
 *  head   : OBO/TOBO — baştan, "directly below/above" boyun çizgisi noktasına.
 *
 * İşlem planında:
 *  TP1 = [BUL] hedefi: (anchor yoksa kırılım fiyatı) ± yükseklik × hedefe ulaşma oranı
 *  TP2 = klasik tam ölçüm: kırılım ± yükseklik (takozda başlangıç seviyesi)
 */
export const MEASURE_RULES = {
    height: '[BUL] Yükseklik × hedefe ulaşma oranı, kırılım fiyatından',
    pole: '[BUL] Direk salınımı × hedefe ulaşma oranı, bayrağın dibinden/tepesinden',
    level: '[BUL] Takozda formasyonun en yüksek tepesi / en düşük dibi',
    head: '[BUL] Baş ile hemen altındaki boyun noktası arası × hedefe ulaşma oranı'
};

/**
 * Ölçüm nesnesi üretir. hi > lo fiyatlarıyla yükseklik hem doğrusal fark hem oran olarak
 * tutulur; işlem planı seçili ölçeğe (LOG/LIN) uygun olanı kullanır.
 *  opts.meet     : { up, down } — [BUL] hedefe ulaşma oranları
 *  opts.anchorUp / opts.anchorDown : hedefin ekleneceği fiyat (yoksa kırılım fiyatı)
 */
export function heightMeasure(rule, hi, lo, opts = {}) {
    const h = Math.max(0, hi - lo);
    const ratio = lo > 0 ? Math.max(1, hi / lo) : 1;
    return {
        rule,
        height: h,
        ratio,
        meet: opts.meet || null,
        anchorUp: Number.isFinite(opts.anchorUp) ? opts.anchorUp : null,
        anchorDown: Number.isFinite(opts.anchorDown) ? opts.anchorDown : null,
        level: Number.isFinite(opts.level) ? opts.level : null,
        src: MEASURE_RULES[rule] || ''
    };
}
