// =====================================================================
// VARLIK BAZLI OLUMLU / OLUMSUZ POTANSİYEL ETKİ MOTORU (OPTİMİZE SÜRÜM)
// =====================================================================

import { calcCorrelationAndBeta } from './indicators.js?v=20261210a6';
import { resolveStockSectorEtf } from './sectorRotation.js?v=20261210a6';
import { isEarningsGapRisk, isEarningsWatch } from './earningsPolicy.js?v=20261210a6';

const PRECIOUS_METALS = new Set([
    'GC=F', 'SI=F', 'PL=F', 'PA=F', 'GLD', 'SLV', 'IAU', 'SGOL', 'PPLT', 'PALL',
    'XAUUSD=X', 'XAGUSD=X', 'XAUUSD', 'XAGUSD', 'PAXGUSDT', 'XAUTUSDT'
]);

const OTHER_COMMODITIES = new Set([
    'CL=F', 'BZ=F', 'NG=F', 'HG=F', 'RB=F', 'HO=F', 'ZC=F', 'ZW=F', 'ZS=F',
    'KC=F', 'SB=F', 'CT=F', 'USO', 'BNO', 'UNG', 'CPER', 'DBC', 'GSG', 'WEAT', 'CORN'
]);

const INDEX_ETFS = new Set([
    'SPY', 'QQQ', 'DIA', 'IWM', 'VOO', 'VTI', 'XU100.IS', 'XU030.IS', 'XBANK.IS',
    'DX-Y.NYB', 'DXY',
    'SMH', 'XLK', 'XLF', 'XLE', 'XLV', 'XLI', 'XLY', 'XLP', 'XLU', 'XLB', 'XLRE', 'XLC',
    'GDX', 'TLT', 'SGOV', 'IBIT'
]);

// Döviz gelir oranı yüksek başlıca BIST ihracatçı / döviz bazlı şirketleri
const BIST_EXPORTERS = new Set([
    'THYAO.IS', 'PGSUS.IS', 'TAVHL.IS', 'FROTO.IS', 'TOASO.IS', 'OTKAR.IS',
    'TUPRS.IS', 'SISE.IS', 'ARCLK.IS', 'VESTL.IS', 'EREGL.IS', 'KRDMD.IS',
    'ASELS.IS', 'SASA.IS', 'ENKAI.IS', 'KCHOL.IS', 'SAHOL.IS', 'CCOLA.IS',
    'AEFES.IS', 'KORDS.IS', 'AKSA.IS', 'MAVI.IS', 'DOAS.IS', 'BRISA.IS'
]);

/**
 * Seçili sembolün varlık sınıfını ve izlenecek makro referanslarını otomatik belirler.
 */
export function classifyAsset(symbol, source = 'auto') {
    const s = String(symbol || '').toUpperCase().trim();

    // Kripto altın token'ları emtia + kripto hibrit ama fiyat hareketi altın bazlı
    if (PRECIOUS_METALS.has(s)) {
        const isCryptoGold = s.endsWith('USDT') || s.endsWith('USDC');
        return {
            assetClass: 'commodity',
            subClass: 'precious',
            labelTr: 'Değerli Metal / Emtia',
            baseCoin: isCryptoGold ? s.replace(/(USDT|USDC)$/, '') : null,
            isCryptoBacked: isCryptoGold,
            isExporter: false,
            macroSpecs: [
                { key: 'dxy', symbol: 'DX-Y.NYB', label: 'ABD Dolar Endeksi (DXY)' },
                { key: 'tnx', symbol: '^TNX', label: 'ABD 10Y Tahvil Faizi' }
            ]
        };
    }

    if (OTHER_COMMODITIES.has(s) || s.endsWith('=F')) {
        return {
            assetClass: 'commodity',
            subClass: 'energy_industrial',
            labelTr: 'Emtia',
            baseCoin: null,
            isCryptoBacked: false,
            isExporter: false,
            macroSpecs: [
                { key: 'dxy', symbol: 'DX-Y.NYB', label: 'ABD Dolar Endeksi (DXY)' }
            ]
        };
    }

    if (INDEX_ETFS.has(s) || s.startsWith('^') || s.endsWith('=X')) {
        return {
            assetClass: 'fx_index',
            subClass: s.endsWith('=X') ? 'fx' : 'index',
            labelTr: s.endsWith('=X') ? 'Döviz Paritesi' : 'Endeks / ETF',
            baseCoin: null,
            isCryptoBacked: false,
            isExporter: false,
            macroSpecs: [
                { key: 'vix', symbol: '^VIX', label: 'VIX Korku Endeksi' }
            ]
        };
    }

    const yahooCrypto = /^[A-Z0-9]{2,15}-(USD|USDT|USDC|EUR|TRY|GBP|JPY|BTC|ETH)$/.test(s);
    const looksCrypto = source === 'binance' || yahooCrypto || (
        !s.includes('.') && !s.includes('=') && !s.startsWith('^') &&
        /(USDT|USDC|BUSD|FDUSD|BTC|ETH|TRY)$/.test(s) && s.length >= 5
    );
    if (looksCrypto) {
        const baseCoin = (yahooCrypto ? s.slice(0, s.lastIndexOf('-')) : s.replace(/(USDT|USDC|BUSD|FDUSD|TRY)$/, '')) || 'BTC';
        return {
            assetClass: 'crypto',
            subClass: baseCoin === 'BTC' ? 'leader' : 'alt',
            labelTr: 'Kripto Para',
            baseCoin,
            isCryptoBacked: true,
            isExporter: false,
            macroSpecs: [
                { key: 'dxy', symbol: 'DX-Y.NYB', label: 'ABD Dolar Endeksi (DXY)' },
                { key: 'vix', symbol: '^VIX', label: 'VIX Korku Endeksi' }
            ]
        };
    }

    if (s.endsWith('.IS')) {
        const isExporter = BIST_EXPORTERS.has(s);
        return {
            assetClass: 'bist',
            subClass: isExporter ? 'exporter' : 'equity',
            labelTr: isExporter ? 'BIST Hisse (İhracatçı)' : 'BIST Hisse',
            baseCoin: null,
            isCryptoBacked: false,
            isExporter,
            macroSpecs: [
                { key: 'usdtry', symbol: 'TRY=X', label: 'USD/TRY Kuru' },
                { key: 'vix', symbol: '^VIX', label: 'VIX Korku Endeksi' }
            ]
        };
    }

    return {
        assetClass: 'global_stock',
        subClass: 'equity',
        labelTr: 'ABD / Global Hisse',
        baseCoin: null,
        isCryptoBacked: false,
        isExporter: false,
        macroSpecs: [
            { key: 'vix', symbol: '^VIX', label: 'VIX Korku Endeksi' },
            { key: 'tnx', symbol: '^TNX', label: 'ABD 10Y Tahvil Faizi' }
        ]
    };
}

/**
 * Makro sembol barlarından (DXY, TNX, VIX, USD/TRY) 5-bar / 20-bar yön özeti üretir.
 */
export function summarizeMacroBars(bars, key, label) {
    if (!Array.isArray(bars) || bars.length < 10) return null;
    const n = bars.length;
    const last = bars[n - 1].close;
    const p5 = bars[Math.max(0, n - 6)].close;
    const p20 = bars[Math.max(0, n - 21)].close;
    if (!Number.isFinite(last) || last <= 0) return null;
    const chg5 = p5 > 0 ? ((last - p5) / p5) * 100 : 0;
    const chg20 = p20 > 0 ? ((last - p20) / p20) * 100 : 0;
    let trend = 'FLAT';
    if (chg5 > 0.45 || (chg5 > 0.15 && chg20 > 1.2)) trend = 'UP';
    else if (chg5 < -0.45 || (chg5 < -0.15 && chg20 < -1.2)) trend = 'DOWN';
    return {
        key,
        label,
        lastClose: last,
        chg5: Number(chg5.toFixed(2)),
        chg20: Number(chg20.toFixed(2)),
        trend
    };
}

// Olumsuz kelimelerin olumlu bağlamda kullanıldığı durumları (olumsuzlama / rahatlama) yakalar
const RELIEF_POSITIVE_RULES = [
    {
        re: /\b(lawsuit dismissed|charges dropped|investigation (?:closed|dropped|ended)|(?:drops?|dismisses?|closes?|ends?) (?:investigation|lawsuit|charges|probe)|avoids? (?:bankruptcy|default)|smaller[- ]than[- ]expected loss|loss narrows?|fears? eas(?:e|ing)|ban lifted|sanctions? lifted|penalty (?:dropped|reduced|overturned))\b|dava(?:s[iı])? (?:d[uü][sş]t[uü]|reddedildi|kazand[iı])|soru[sş]turma (?:kapand[iı]|sona erdi)|beraat|ceza(?:s[iı])? iptal|yasak kalkt[iı]|zarar(?:[iı])? azald[iı]|beklenenden az zarar/i,
        reasonBull: 'Önceki risk/belirsizlik ortadan kalktı (rahatlama haberi) → Olumlu',
        reasonBear: 'Riskin kalkması kısa pozisyonlar için ters tepki yaratabilir'
    }
];

// Olumlu kelimelerin olumsuz bağlamda kullanıldığı durumları (iptal / erteleme / sulandırma) yakalar
const REVERSAL_NEGATIVE_RULES = [
    {
        re: /\b(fails? to beat|dividend (?:cut|suspended|eliminated|slashed)|cancels? buyback|no rate cut|delays? rate cut|deal (?:collapses?|falls? through|canceled)|partnership ends?|approval (?:delayed|rejected|denied)|etf (?:rejected|denied))\b|temett[uü] (?:iptal|da[gğ][iı]tmayacak|vermeyecek)|faiz indirimi ertelendi|ihale iptal|anla[sş]ma (?:bozuldu|iptal)|bedelli sermaye|br[uü]t takas|kredili i[sş]lem yasa[gğ][iı]|tedbir karar[iı]/i,
        reasonBull: 'Olumlu beklentinin iptali veya sermaye/tedbir baskısı → Satış riski',
        reasonBear: 'İptal / tedbir / sulandırma haberi → Düşüş yönünü destekler'
    }
];

const POSITIVE_RULES = [
    {
        weight: 2,
        re: /\b(beats?|surpass(?:es|ed)?|record (?:profit|revenue|earnings|sales|high)|strong (?:earnings|quarter|demand)|raises? (?:guidance|outlook|forecast)|dividend (?:hike|increase)|buyback|stock split)\b|rekor k[aâ]r|beklenti(?:yi)? a[sş]t[iı]|beklenti [uü]st[uü]|g[uü][cç]l[uü] bilan[cç]o|temett[uü] da[gğ][iı]t|temett[uü] karar[iı]|bedelsiz|geri al[iı]m|k[aâ]r[iı]n[iı] art[iı]rd[iı]|net k[aâ]r(?:da)? art[iı][sş]/i,
        reasonBull: 'Kâr / büyüme / geri alım desteği → Fiyatı destekler',
        reasonBear: 'Pozitif bilanço / büyüme haberi → Düşüş işlemine ters baskı'
    },
    {
        weight: 2,
        re: /\b(etf (?:approval|approved|inflows?)|spot etf|upgrade[sd]?|price target (?:raised|hiked|boosted)|buy rating|outperform|overweight|partnership|major contract|deal signed|acquisition|approved by fda|adoption|institutional (?:buying|inflow))\b|hedef fiyat(?:[iı])? y[uü]kselt|al tavsiyesi|yeni s[oö]zle[sş]me|yeni i[sş] ili[sş]kisi|ihale kazand[iı]|sipari[sş] ald[iı]|i[sş] birli[gğ]i|kurumsal al[iı]m|etf giri[sş]|yat[iı]r[iı]m te[sş]vik|kapasite art[iı][sş]/i,
        reasonBull: 'Kurumsal talep, yeni iş/ihale veya hedef artışı → Olumlu',
        reasonBear: 'Kurumsal talep / yeni sözleşme → Düşüş beklentisini zorlaştırır'
    },
    {
        weight: 1,
        re: /\b(rate cut|fed cuts?|dovish|cooling inflation|stimulus|rall(?:y|ies|ied)|surges?|soars?|jumps?|rebounds?|breakout|bullish|optimism|expands?)\b|faiz indirimi|enflasyon geriledi|te[sş]vik|g[uü][cç]l[uü] y[uü]kseli[sş]|toparlanma|tavan yapt[iı]|rekor k[iı]rd[iı]/i,
        reasonBull: 'Makro destek veya pozitif piyasa ivmesi → Destekleyici',
        reasonBear: 'Pozitif piyasa ivmesi → Short yönü için riskli'
    }
];

const NEGATIVE_RULES = [
    {
        weight: 2,
        re: /\b(lawsuit|sec (?:charges|sues|lawsuit)|indicted|fraud|hack(?:ed|s)?|exploit(?:ed)?|breach|bankrupt(?:cy)?|default(?:s|ed)?|insolvency|delist(?:ed|ing)?|investigation|subpoena|fine[sd]?|penalty|ban(?:ned|s)?)\b|dava|soru[sş]turma|sald[iı]r[iı]|iflas|temerr[uü]t|para cezas[iı]|yasak|spk cezas[iı]|haciz|konkordato/i,
        reasonBull: 'Hukuki, güvenlik veya kurumsal kriz riski → Satış baskısı',
        reasonBear: 'Kriz / soruşturma haberi → Düşüş yönünü destekleyebilir'
    },
    {
        weight: 2,
        re: /\b(miss(?:es|ed)?|disappoint(?:s|ed|ing)?|cuts? (?:guidance|outlook|forecast)|lowers? (?:guidance|outlook)|downgrade[sd]?|sell rating|underperform|underweight|price target (?:cut|lowered)|layoffs?|job cuts?|recall|warning|loss widens)\b|zarar a[cç][iı]klad[iı]|net zarar|beklenti alt[iı]|hedef fiyat d[uü][sş][uü]r|sat tavsiyesi|i[sş]ten [cç][iı]karma|[uü]retim durdur|hisse sat[iı][sş][iı]|ortak sat[iı][sş][iı]/i,
        reasonBull: 'Zayıf beklenti, ortak satışı, not indirimi veya zarar → Olumsuz',
        reasonBear: 'Zayıf beklenti / not indirimi → Düşüş yönünü destekler'
    },
    {
        weight: 1,
        re: /\b(rate hike|hawkish|inflation (?:surges?|rises?|hot)|tariff(?:s)?|sanction(?:s|ed)?|war escalat|recession|plunges?|crashes?|slumps?|tumbles?|sell-?off|outflows?|bearish|fears?|warning)\b|faiz art[iı][sş][iı]|enflasyon y[uü]kseldi|yapt[iı]r[iı]m|tarife|resesyon|sert d[uü][sş][uü][sş]|fon [cç][iı]k[iı][sş]|taban oldu/i,
        reasonBull: 'Makro baskı, tarife veya fon çıkışı → Baskı oluşturabilir',
        reasonBear: 'Makro baskı / fon çıkışı → Düşüş yönünü destekler'
    }
];

/**
 * Haberin yayınlanma zamanına göre tazelik ağırlığı (son 24 saat en etkili, 7+ gün düşük).
 */
export function calcHeadlineRecency(publishedAt, nowSec = Math.floor(Date.now() / 1000)) {
    const ts = Number(publishedAt) || 0;
    if (ts <= 0 || !Number.isFinite(nowSec)) {
        return { weight: 1.0, tag: '' };
    }
    const ageHours = Math.max(0, (nowSec - ts) / 3600);
    if (ageHours <= 24) return { weight: 1.35, tag: 'Taze' };
    if (ageHours <= 72) return { weight: 1.0, tag: 'Güncel' };
    if (ageHours <= 168) return { weight: 0.65, tag: 'Eski' };
    return { weight: 0.35, tag: 'Arşiv' };
}

/**
 * Tek bir gerçek haber başlığını bağlam/olumsuzlama koruması + tazelik ağırlığıyla
 * OLUMLU / OLUMSUZ / NÖTR olarak puanlar.
 */
export function scoreHeadline(item, dir = 'bull', nowSec = Math.floor(Date.now() / 1000)) {
    const title = String((item && item.title) || '').trim();
    const effectiveDir = dir === 'bear' ? 'bear' : 'bull';
    const recency = calcHeadlineRecency(item && item.publishedAt, nowSec);
    const speculativeDamped = title.includes('?') || /\b(could|may|might|preview|vs\.?|versus|stocks? to)\b/i.test(title);
    const headlineWeight = recency.weight * (speculativeDamped ? 0.5 : 1.0);

    // 1) Önce bağlam/olumsuzlama istisnalarını kontrol et ("dava düştü", "temettü iptal" vb.)
    for (const r of RELIEF_POSITIVE_RULES) {
        if (r.re.test(title)) {
            const alignedPts = effectiveDir === 'bear' ? -2 : 2;
            const polarity = alignedPts > 0 ? 'positive' : 'negative';
            return {
                title,
                publisher: String((item && item.publisher) || 'Piyasa'),
                url: String((item && item.url) || ''),
                publishedAt: Number(item && item.publishedAt) || 0,
                recencyWeight: recency.weight,
                recencyTag: recency.tag,
                speculativeDamped,
                assetRaw: 2,
                polarity,
                points: alignedPts,
                weightedPoints: Number((alignedPts * headlineWeight).toFixed(2)),
                badgeTr: alignedPts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                reasonTr: effectiveDir === 'bull' ? r.reasonBull : r.reasonBear
            };
        }
    }
    for (const r of REVERSAL_NEGATIVE_RULES) {
        if (r.re.test(title)) {
            const alignedPts = effectiveDir === 'bear' ? 2 : -2;
            const polarity = alignedPts > 0 ? 'positive' : 'negative';
            return {
                title,
                publisher: String((item && item.publisher) || 'Piyasa'),
                url: String((item && item.url) || ''),
                publishedAt: Number(item && item.publishedAt) || 0,
                recencyWeight: recency.weight,
                recencyTag: recency.tag,
                speculativeDamped,
                assetRaw: -2,
                polarity,
                points: alignedPts,
                weightedPoints: Number((alignedPts * headlineWeight).toFixed(2)),
                badgeTr: alignedPts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                reasonTr: effectiveDir === 'bull' ? r.reasonBull : r.reasonBear
            };
        }
    }

    // 2) Standart olumlu / olumsuz finansal kural taraması
    let posHit = null;
    let negHit = null;
    let posW = 0;
    let negW = 0;

    for (const r of POSITIVE_RULES) {
        if (r.re.test(title)) {
            posW += r.weight;
            if (!posHit) posHit = r;
        }
    }
    for (const r of NEGATIVE_RULES) {
        if (r.re.test(title)) {
            negW += r.weight;
            if (!negHit) negHit = r;
        }
    }

    const assetRaw = Math.max(-2, Math.min(2, posW - negW));
    const alignedPts = effectiveDir === 'bear' ? -assetRaw : assetRaw;

    let polarity = 'neutral';
    let badgeTr = 'NÖTR';
    let reasonTr = 'Doğrudan yön belirleyen sert bir finansal tetikleyici yok';

    if (alignedPts > 0) {
        polarity = 'positive';
        badgeTr = 'OLUMLU';
        if (effectiveDir === 'bull') {
            reasonTr = posHit ? posHit.reasonBull : 'Olumlu haber tonu → Fiyatı destekleyebilir';
        } else {
            reasonTr = negHit ? negHit.reasonBear : 'Olumsuz ürün haberi → Düşüş yönünü destekleyebilir';
        }
    } else if (alignedPts < 0) {
        polarity = 'negative';
        badgeTr = 'OLUMSUZ';
        if (effectiveDir === 'bull') {
            reasonTr = negHit ? negHit.reasonBull : 'Olumsuz haber tonu → Satış baskısı yaratabilir';
        } else {
            reasonTr = posHit ? posHit.reasonBear : 'Pozitif ürün haberi → Düşüş işlemine ters baskı';
        }
    } else if (posW > 0 && negW > 0) {
        reasonTr = 'Haberde hem olumlu hem olumsuz ifadeler dengede';
    }

    return {
        title,
        publisher: String((item && item.publisher) || 'Piyasa'),
        url: String((item && item.url) || ''),
        publishedAt: Number(item && item.publishedAt) || 0,
        recencyWeight: recency.weight,
        recencyTag: recency.tag,
        speculativeDamped,
        assetRaw,
        polarity,
        points: alignedPts,
        weightedPoints: Number((alignedPts * headlineWeight).toFixed(2)),
        badgeTr,
        reasonTr
    };
}

/**
 * Sinyal Günlüğü'ndeki açık işlemlerle aynı piyasa & yönde risk yoğunlaşmasını kontrol eder.
 */
export function analyzePortfolioConcentration(journal, symbol, assetClass, dir) {
    if (!Array.isArray(journal) || !journal.length || !dir) {
        return { sameDirPeers: 0, sameMarketPeers: 0, factor: null };
    }
    const cleanSym = String(symbol || '').toUpperCase().trim();
    const openPeers = journal.filter(j => {
        if (!j || (j.status !== 'OPEN' && j.status !== 'TP1')) return false;
        if (String(j.symbol || '').toUpperCase().trim() === cleanSym) return false;
        const cls = classifyAsset(j.symbol).assetClass;
        return cls === assetClass;
    });
    const sameDirPeers = openPeers.filter(j => j.dir === dir).length;
    if (sameDirPeers >= 2) {
        return {
            sameDirPeers,
            sameMarketPeers: openPeers.length,
            factor: {
                id: 'portfolio_concentration',
                title: 'Portföy Yoğunlaşması',
                polarity: 'negative',
                points: -2,
                badgeTr: 'OLUMSUZ',
                detailVal: `${sameDirPeers} açık işlem`,
                reasonTr: `Günlüğünüzde aynı piyasada aynı yönde ${sameDirPeers} açık işlem var → Tek yönlü risk birikmesi`
            }
        };
    }
    if (sameDirPeers === 1) {
        return {
            sameDirPeers,
            sameMarketPeers: openPeers.length,
            factor: {
                id: 'portfolio_concentration',
                title: 'Portföy Yoğunlaşması',
                polarity: 'negative',
                points: -1,
                badgeTr: 'DİKKAT',
                detailVal: '1 açık işlem',
                reasonTr: 'Günlüğünüzde aynı piyasada aynı yönde 1 açık işlem zaten var → Toplam riski bölün'
            }
        };
    }
    return { sameDirPeers: 0, sameMarketPeers: openPeers.length, factor: null };
}

/**
 * Seçili ürün için tüm gerçek dış etkenleri ve haberleri birleştirip
 * Net Etki Puanı (-10..+10), scoreMod alanı (-10..+6; bilgi amaçlı),
 * Türkçe karar cümlesi ve faktör listesini üretir.
 */
export function buildImpactReport({
    symbol,
    source = 'auto',
    dir = null,
    hasPattern = false,
    bars = [],
    benchData = null,
    benchBars = null,
    benchAlreadyScored = false,
    macroMap = null,
    fearGreed = null,
    fundingRate = null,
    newsData = null,
    journal = [],
    isCsv = false,
    nowSec = Math.floor(Date.now() / 1000)
}) {
    const asset = classifyAsset(symbol, source);
    const effectiveDir = dir === 'bear' ? 'bear' : 'bull';
    const dirPerspectiveTr = dir
        ? (dir === 'bull' ? 'Yükseliş (Long) yönüne göre' : 'Düşüş (Short) yönüne göre')
        : 'Alış (Yükseliş) bakış açısına göre';

    const factors = [];
    const shields = [];

    // 1. 50-Bar Korelasyon & Beta (Lider Endeks ile — çifte puanlama korumalı)
    const corr = (benchData && !benchData.isSelf && Array.isArray(benchBars) && benchBars.length >= 20)
        ? calcCorrelationAndBeta(bars, benchBars, 50)
        : null;

    if (corr && benchData) {
        const leaderAligned = (effectiveDir === 'bull' && benchData.trend === 'BOĞA') ||
            (effectiveDir === 'bear' && benchData.trend === 'AYI');
        const leaderOpposed = (effectiveDir === 'bull' && benchData.trend === 'AYI') ||
            (effectiveDir === 'bear' && benchData.trend === 'BOĞA');

        if (corr.r >= 0.45 && leaderAligned) {
            // Ana skorda Endeks Rüzgarı zaten puanlandıysa çifte ödülü önle (+1 beta/bağlılık teyidi ver)
            const pts = benchAlreadyScored ? (corr.r >= 0.6 ? 1 : 0) : 2;
            factors.push({
                id: 'leader_corr',
                title: `${benchData.symbol} Korelasyonu`,
                polarity: 'positive',
                points: pts,
                badgeTr: 'OLUMLU',
                detailVal: `r=${corr.r.toFixed(2)} · β=${corr.beta.toFixed(2)}`,
                reasonTr: benchAlreadyScored
                    ? `Ürün ${benchData.symbol} ile güçlü uyumlu ve lider aynı yönde (çifte puanlamayı önlemek için dengeli etki)`
                    : `Ürün ${benchData.symbol} ile güçlü uyumlu ve lider aynı yönde → Hareketi destekler`
            });
        } else if (corr.r >= 0.45 && leaderOpposed) {
            // Ana skorda Endeks Rüzgarı zaten kırıldıysa sadece yüksek bağlılık/beta farkını ekle
            const pts = benchAlreadyScored ? (corr.r >= 0.6 || corr.beta >= 1.2 ? -1 : 0) : -3;
            factors.push({
                id: 'leader_corr',
                title: `${benchData.symbol} Korelasyonu`,
                polarity: 'negative',
                points: pts,
                badgeTr: 'OLUMSUZ',
                detailVal: `r=${corr.r.toFixed(2)} · β=${corr.beta.toFixed(2)}`,
                reasonTr: benchAlreadyScored
                    ? `Ürün ${benchData.symbol} ile yüksek bağlı ama lider ters yönde (çifte cezayı önlemek için dengeli etki)`
                    : `Ürün ${benchData.symbol} ile yüksek bağlı ama lider ters yönde → Ters rüzgar baskısı`
            });
        } else if (corr.r <= -0.35 && leaderOpposed) {
            factors.push({
                id: 'leader_corr',
                title: `${benchData.symbol} Ters Korelasyonu`,
                polarity: 'positive',
                points: 1,
                badgeTr: 'OLUMLU',
                detailVal: `r=${corr.r.toFixed(2)}`,
                reasonTr: `Ürün liderle ters hareket ediyor; liderdeki ters yön bu kurulumu destekleyebilir`
            });
        } else {
            factors.push({
                id: 'leader_corr',
                title: `${benchData.symbol} Korelasyonu`,
                polarity: 'neutral',
                points: 0,
                badgeTr: 'NÖTR',
                detailVal: `r=${corr.r.toFixed(2)} · β=${corr.beta.toFixed(2)}`,
                reasonTr: corr.r < 0.45
                    ? `${benchData.symbol} ile korelasyon zayıf → Ürün kendi dinamikleriyle hareket ediyor`
                    : `${benchData.symbol} şu an yatay/nötr bölgede → Belirgin dış baskı yok`
            });
        }
    }

    // 2. Kripto Korku & Açgözlülük Endeksi
    if (asset.assetClass === 'crypto' && fearGreed && Number.isFinite(fearGreed.value)) {
        const v = fearGreed.value;
        if (v <= 25) {
            const pts = effectiveDir === 'bull' ? 2 : -1;
            factors.push({
                id: 'crypto_fng',
                title: 'Kripto Korku & Açgözlülük',
                polarity: pts > 0 ? 'positive' : 'negative',
                points: pts,
                badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                detailVal: `${v}/100 · Aşırı Korku`,
                reasonTr: effectiveDir === 'bull'
                    ? 'Piyasada aşırı korku hakim → Tarihsel olarak tepki alımı ve dip fırsat bölgesi'
                    : 'Piyasada aşırı korku var → Ani yukarı tepki (short sıkışması) riski taşır'
            });
        } else if (v >= 75) {
            const pts = effectiveDir === 'bull' ? -2 : 2;
            factors.push({
                id: 'crypto_fng',
                title: 'Kripto Korku & Açgözlülük',
                polarity: pts > 0 ? 'positive' : 'negative',
                points: pts,
                badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                detailVal: `${v}/100 · Aşırı Açgözlülük`,
                reasonTr: effectiveDir === 'bull'
                    ? 'Piyasada aşırı coşku hakim → Kâr satışı ve ani geri çekilme riski yüksek'
                    : 'Aşırı açgözlülük bölgesi → Düzeltme / düşüş yönlü kurulumu destekler'
            });
            if (effectiveDir === 'bull') {
                shields.push({ tone: 'amber', text: `⚠ Aşırı Açgözlülük (${v})` });
            }
        } else {
            const clsTr = v < 45 ? 'Korku' : v > 55 ? 'Açgözlülük' : 'Nötr';
            factors.push({
                id: 'crypto_fng',
                title: 'Kripto Korku & Açgözlülük',
                polarity: 'neutral',
                points: 0,
                badgeTr: 'NÖTR',
                detailVal: `${v}/100 · ${clsTr}`,
                reasonTr: 'Kripto piyasa psikolojisi dengeli bölgede → Aşırılık baskısı yok'
            });
        }
    }

    // 3. Binance Vadeli Fonlama Oranı (Kripto)
    if (asset.assetClass === 'crypto' && fundingRate && Number.isFinite(fundingRate.ratePct)) {
        const rPct = fundingRate.ratePct;
        const fmtR = `${rPct >= 0 ? '+' : ''}${rPct.toFixed(4)}%`;
        if (rPct >= 0.04) {
            const pts = effectiveDir === 'bull' ? -2 : 2;
            factors.push({
                id: 'crypto_funding',
                title: 'Vadeli Fonlama Oranı',
                polarity: pts > 0 ? 'positive' : 'negative',
                points: pts,
                badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                detailVal: fmtR,
                reasonTr: effectiveDir === 'bull'
                    ? 'Kaldıraçlı alıcı yığılması çok yüksek → Ani long tasfiyesi / düzeltme riski'
                    : 'Aşırı long yığılması var → Düşüş yönlü hareketi hızlandırabilir'
            });
            if (effectiveDir === 'bull') {
                shields.push({ tone: 'rose', text: `⚠ Aşırı Fonlama (${fmtR})` });
            }
        } else if (rPct <= -0.02) {
            const pts = effectiveDir === 'bull' ? 2 : -2;
            factors.push({
                id: 'crypto_funding',
                title: 'Vadeli Fonlama Oranı',
                polarity: pts > 0 ? 'positive' : 'negative',
                points: pts,
                badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                detailVal: fmtR,
                reasonTr: effectiveDir === 'bull'
                    ? 'Negatif fonlama (short yığılması) → Yukarı sert short sıkışması potansiyeli'
                    : 'Negatif fonlama çok derin → Short sıkışmasıyla ani yukarı sıçrama riski'
            });
            if (effectiveDir === 'bear') {
                shields.push({ tone: 'rose', text: `⚠ Short Sıkışma Riski (${fmtR})` });
            }
        } else {
            factors.push({
                id: 'crypto_funding',
                title: 'Vadeli Fonlama Oranı',
                polarity: 'neutral',
                points: 0,
                badgeTr: 'NÖTR',
                detailVal: fmtR,
                reasonTr: 'Vadeli kaldıraç oranı dengeli → Aşırı yığılma kaynaklı ani tasfiye riski düşük'
            });
        }
    }

    // 4. Varlık Sınıfına Özel Makro Sürücüler (DXY, TNX, VIX, USD/TRY)
    if (macroMap && typeof macroMap === 'object') {
        if (macroMap.dxy) {
            const m = macroMap.dxy;
            const dxyUp = m.trend === 'UP' || m.chg5 >= 0.6;
            const dxyDown = m.trend === 'DOWN' || m.chg5 <= -0.6;
            const detail = `${m.lastClose.toFixed(2)} (${m.chg5 >= 0 ? '+' : ''}${m.chg5}%)`;
            const isCrypto = asset.assetClass === 'crypto';
            const mag = isCrypto ? 1 : 2;
            const targetName = isCrypto ? 'Kripto likiditesi' : 'Emtia fiyatları';
            if (dxyDown) {
                const pts = effectiveDir === 'bull' ? mag : -mag;
                factors.push({
                    id: 'macro_dxy',
                    title: 'ABD Dolar Endeksi (DXY)',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? `Dolar Endeksi zayıflıyor → ${targetName} için destekleyici rüzgar`
                        : `Dolar Endeksi zayıflıyor → Düşüş işlemine ters destek oluşturabilir`
                });
            } else if (dxyUp) {
                const pts = effectiveDir === 'bull' ? -mag : mag;
                factors.push({
                    id: 'macro_dxy',
                    title: 'ABD Dolar Endeksi (DXY)',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? `Dolar Endeksi güçleniyor → ${targetName} üzerinde ters korelasyon baskısı yaratır`
                        : `Dolar Endeksi güçleniyor → Düşüş beklentisini destekler`
                });
            } else {
                factors.push({
                    id: 'macro_dxy',
                    title: 'ABD Dolar Endeksi (DXY)',
                    polarity: 'neutral',
                    points: 0,
                    badgeTr: 'NÖTR',
                    detailVal: detail,
                    reasonTr: 'Dolar Endeksi yatay seyrediyor → Belirgin küresel dolar baskısı yok'
                });
            }
        }

        if (macroMap.tnx) {
            const m = macroMap.tnx;
            const isStock = asset.assetClass === 'global_stock';
            const sectorEtf = isStock ? resolveStockSectorEtf(symbol) : null;
            const isRateBeneficiary = sectorEtf === 'XLF' || sectorEtf === 'XLE';
            const tnxUp = isStock
                ? (m.chg5 >= 3.0 || (m.trend === 'UP' && m.chg20 >= 4.0))
                : (m.chg5 >= 2.5 || (m.trend === 'UP' && m.chg20 >= 3));
            const tnxDown = isStock
                ? (m.chg5 <= -3.0 || (m.trend === 'DOWN' && m.chg20 <= -4.0))
                : (m.chg5 <= -2.5 || (m.trend === 'DOWN' && m.chg20 <= -3));
            const detail = `%${m.lastClose.toFixed(2)} (${m.chg5 >= 0 ? '+' : ''}${m.chg5}%)`;
            if (tnxDown) {
                const pts = isStock
                    ? (isRateBeneficiary ? 0 : (effectiveDir === 'bull' ? 1 : -1))
                    : (effectiveDir === 'bull' ? 2 : -1);
                factors.push({
                    id: 'macro_tnx',
                    title: 'ABD 10Y Tahvil Faizi',
                    polarity: pts > 0 ? 'positive' : pts < 0 ? 'negative' : 'neutral',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : pts < 0 ? 'OLUMSUZ' : 'NÖTR',
                    detailVal: detail,
                    reasonTr: isStock
                        ? (isRateBeneficiary
                            ? `Tahvil faizleri geriliyor → ${sectorEtf} (Finans/Enerji) için nötr etki`
                            : (effectiveDir === 'bull'
                                ? 'Tahvil faizleri geriliyor → Hisse değerlemeleri için nefes ve destek'
                                : 'Tahvil faizleri geriliyor → Hisselerde alış iştahını artırarak düşüşü zorlaştırabilir'))
                        : (effectiveDir === 'bull'
                            ? 'Tahvil faizleri geriliyor → Altın ve değerli metaller için güçlü destek'
                            : 'Tahvil faizleri geriliyor → Değerli metallerde aşağı yönü zorlaştırabilir')
                });
            } else if (tnxUp) {
                const pts = isStock
                    ? (isRateBeneficiary ? (effectiveDir === 'bull' ? 1 : 0) : (effectiveDir === 'bull' ? -1 : 1))
                    : (effectiveDir === 'bull' ? -2 : 1);
                factors.push({
                    id: 'macro_tnx',
                    title: 'ABD 10Y Tahvil Faizi',
                    polarity: pts > 0 ? 'positive' : pts < 0 ? 'negative' : 'neutral',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : pts < 0 ? 'OLUMSUZ' : 'NÖTR',
                    detailVal: detail,
                    reasonTr: isStock
                        ? (isRateBeneficiary
                            ? `Tahvil faizleri yükseliyor → ${sectorEtf} (Finans/Enerji) marjları için nötr/hafif destekleyici`
                            : (effectiveDir === 'bull'
                                ? 'Tahvil faizleri sert yükseliyor → Özellikle büyüme/teknoloji hisselerinde değerleme baskısı'
                                : 'Tahvil faizlerindeki sert yükseliş → Hisse satış baskısını destekliyor'))
                        : (effectiveDir === 'bull'
                            ? 'Tahvil faizleri yükseliyor → Faizsiz değerli metaller üzerinde baskı yaratır'
                            : 'Tahvil faizleri yükseliyor → Değerli metallerde geri çekilmeyi destekler')
                });
            } else {
                factors.push({
                    id: 'macro_tnx',
                    title: 'ABD 10Y Tahvil Faizi',
                    polarity: 'neutral',
                    points: 0,
                    badgeTr: 'NÖTR',
                    detailVal: detail,
                    reasonTr: 'ABD 10Y faizleri dengeli → Ek faiz şoku bulunmuyor'
                });
            }
        }

        if (macroMap.vix) {
            const m = macroMap.vix;
            const vixHigh = m.lastClose >= 24 || (m.lastClose >= 18 && m.chg5 >= 15);
            const vixCalm = m.lastClose <= 16.5 && m.chg5 <= 5;
            const detail = `${m.lastClose.toFixed(1)} (${m.chg5 >= 0 ? '+' : ''}${m.chg5}%)`;
            const isLightVix = asset.assetClass === 'crypto' || asset.assetClass === 'bist';
            const highMag = isLightVix ? 1 : 2;
            if (vixHigh) {
                const pts = effectiveDir === 'bull' ? -highMag : highMag;
                factors.push({
                    id: 'macro_vix',
                    title: 'VIX Korku Endeksi',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? 'Küresel oynaklık ve korku yüksek → Riskli varlıklarda ani satış dalgası riski'
                        : 'Küresel oynaklık yüksek → Düşüş yönlü kurulumları destekleyen ortam'
                });
                if (effectiveDir === 'bull') {
                    shields.push({ tone: 'amber', text: `⚠ Yüksek VIX (${m.lastClose.toFixed(1)})` });
                }
            } else if (vixCalm) {
                const pts = isLightVix ? 0 : (effectiveDir === 'bull' ? 1 : -1);
                factors.push({
                    id: 'macro_vix',
                    title: 'VIX Korku Endeksi',
                    polarity: pts > 0 ? 'positive' : pts < 0 ? 'negative' : 'neutral',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : pts < 0 ? 'OLUMSUZ' : 'NÖTR',
                    detailVal: detail,
                    reasonTr: isLightVix
                        ? 'Küresel VIX sakin → Dışarıdan ani panik baskısı görünmüyor'
                        : (effectiveDir === 'bull'
                            ? 'VIX sakin ve düşük → Risk iştahı hisse piyasalarını destekliyor'
                            : 'Piyasa sakin ve risk iştahı güçlü → Short işlemlerde yükseliş direnci olabilir')
                });
            } else {
                factors.push({
                    id: 'macro_vix',
                    title: 'VIX Korku Endeksi',
                    polarity: 'neutral',
                    points: 0,
                    badgeTr: 'NÖTR',
                    detailVal: detail,
                    reasonTr: 'Küresel oynaklık normal aralıkta → Piyasa paniği yok'
                });
            }
        }

        if (macroMap.usdtry) {
            const m = macroMap.usdtry;
            const detail = `${m.lastClose.toFixed(2)} (${m.chg5 >= 0 ? '+' : ''}${m.chg5}%)`;
            if (m.chg5 >= 2.0) {
                if (asset.isExporter) {
                    const pts = effectiveDir === 'bull' ? 1 : -1;
                    factors.push({
                        id: 'macro_usdtry',
                        title: 'USD/TRY Kur Hareketi',
                        polarity: pts > 0 ? 'positive' : 'negative',
                        points: pts,
                        badgeTr: pts > 0 ? 'OLUMLU' : 'DİKKAT',
                        detailVal: detail,
                        reasonTr: effectiveDir === 'bull'
                            ? 'Kurda yükseliş var → Döviz gelirli ihracatçı şirket için gelir/marj desteği sağlar'
                            : 'Kur yükselirken ihracatçı hisseler TL bazlı dirençli kalabilir'
                    });
                } else {
                    factors.push({
                        id: 'macro_usdtry',
                        title: 'USD/TRY Kur Hareketi',
                        polarity: 'negative',
                        points: -1,
                        badgeTr: 'DİKKAT',
                        detailVal: detail,
                        reasonTr: 'Kurda hızlı yükseliş var → İç piyasa/TL gelirli hisselerde maliyet ve oynaklık baskısı yaratabilir'
                    });
                }
            } else {
                factors.push({
                    id: 'macro_usdtry',
                    title: 'USD/TRY Kur Hareketi',
                    polarity: 'neutral',
                    points: 0,
                    badgeTr: 'NÖTR',
                    detailVal: detail,
                    reasonTr: 'Kur hareketi kontrollü → BIST üzerinde ani kur şoku görünmüyor'
                });
            }
        }
    }

    // 5. Yaklaşan Bilanço Riski (Hisseler)
    const earningsDays = (newsData && Number.isFinite(newsData.earningsDaysAway))
        ? newsData.earningsDaysAway
        : null;
    const earningsStatus = (newsData && (newsData.earningsStatus === 'ok' || newsData.earningsStatus === 'none' || newsData.earningsStatus === 'unavailable'))
        ? newsData.earningsStatus
        : (earningsDays !== null ? 'ok' : null);
    const earningsUnavailable = earningsStatus === 'unavailable';
    // O3: eşikler earningsPolicy.js'te (işlem günüyle)
    if (earningsDays !== null && isEarningsGapRisk(earningsDays)) {
        const dayTxt = earningsDays === 0 ? 'Bugün' : `${earningsDays} gün sonra`;
        factors.push({
            id: 'earnings_risk',
            title: 'Yaklaşan Bilanço Riski',
            polarity: 'negative',
            points: -3,
            badgeTr: 'OLUMSUZ',
            detailVal: dayTxt,
            reasonTr: `Şirket bilançosu ${dayTxt} açıklanıyor → Sert açılış boşluğu (gap) ve stop atlama riski çok yüksek`
        });
        shields.push({ tone: 'rose', text: `⚠ Bilanço ${dayTxt}` });
    } else if (earningsDays !== null && isEarningsWatch(earningsDays)) {
        factors.push({
            id: 'earnings_risk',
            title: 'Yaklaşan Bilanço Takvimi',
            polarity: 'negative',
            points: -1,
            badgeTr: 'DİKKAT',
            detailVal: `${earningsDays} gün sonra`,
            reasonTr: `Bilanço ${earningsDays} gün içinde açıklanacak → Pozisyon vadenizi bilanço öncesine göre planlayın`
        });
    }

    // 6. Canlı Haber Başlıkları & Tazelik Ağırlıklı Ton Özeti
    const rawHeadlines = (newsData && Array.isArray(newsData.headlines)) ? newsData.headlines : [];
    const headlines = rawHeadlines
        .filter(h => h && h.title)
        .slice(0, 8)
        .map(h => scoreHeadline(h, effectiveDir, nowSec));

    const newsStatus = isCsv
        ? 'csv_mode'
        : (newsData && newsData.status) ? newsData.status : (headlines.length ? 'ok' : 'empty');

    if (headlines.length > 0) {
        const posCount = headlines.filter(h => h.polarity === 'positive').length;
        const negCount = headlines.filter(h => h.polarity === 'negative').length;
        const freshCount = headlines.filter(h => h.recencyTag === 'Taze').length;
        const weightedNewsSum = headlines.reduce((acc, h) => acc + (Number(h.weightedPoints) || h.points || 0), 0);
        const newsPts = Math.max(-3, Math.min(3, Math.round(weightedNewsSum * 0.6)));
        const polarity = newsPts > 0 ? 'positive' : newsPts < 0 ? 'negative' : 'neutral';
        const badgeTr = newsPts > 0 ? 'OLUMLU' : newsPts < 0 ? 'OLUMSUZ' : 'NÖTR';
        const freshNote = freshCount > 0 ? ` (${freshCount} taze)` : '';
        const reasonTr = newsPts > 0
            ? `Son ${headlines.length} haberde${freshNote} olumlu başlıklar baskın (${posCount} olumlu / ${negCount} olumsuz) → Yönü destekliyor`
            : newsPts < 0
            ? `Son ${headlines.length} haberde${freshNote} olumsuz başlıklar baskın (${negCount} olumsuz / ${posCount} olumlu) → Baskı oluşturabilir`
            : `Son ${headlines.length} haberde${freshNote} olumlu ve olumsuz tonlar dengede (${posCount} olumlu / ${negCount} olumsuz)`;

        factors.push({
            id: 'news_sentiment',
            title: 'Canlı Haber Akışı Tonu',
            polarity,
            points: newsPts,
            badgeTr,
            detailVal: `${posCount} Olumlu · ${negCount} Olumsuz`,
            reasonTr
        });
    }

    // 7. Portföy / Sinyal Günlüğü Yoğunlaşması
    const conc = analyzePortfolioConcentration(journal, symbol, asset.assetClass, effectiveDir);
    if (conc.factor) {
        factors.push(conc.factor);
        if (conc.sameDirPeers >= 2) {
            shields.push({ tone: 'amber', text: `⚠ Portföy Yoğunlaşması (${conc.sameDirPeers})` });
        }
    }

    // Toplam Net Etki Puanı (-10..+10) ve scoreMod alanı (-10..+6; bilgi amaçlı, sinyal kararına girmez)
    const rawSum = factors.reduce((acc, f) => acc + (Number(f.points) || 0), 0);
    const netScore = Math.max(-10, Math.min(10, rawSum));
    const rawMod = Math.round(netScore * 0.8);
    const scoreMod = hasPattern ? Math.max(-10, Math.min(6, rawMod)) : 0;

    if (netScore >= 4) {
        shields.push({ tone: 'emerald', text: `✓ Dış Etki Destekli (+${netScore})` });
    } else if (netScore <= -4) {
        shields.push({ tone: 'rose', text: `⚠ Dış Etki Baskılı (${netScore})` });
    }

    let verdictLabel = 'NÖTR / DENGELİ';
    let verdictTone = 'neutral';
    let summaryTr = 'Dış etkenler genel olarak dengede; karar için teknik formasyon ve işlem planı ön planda.';

    if (factors.length === 0) {
        verdictLabel = 'VERİ BEKLENİYOR';
        verdictTone = 'neutral';
        summaryTr = isCsv
            ? 'CSV modunda yalnızca lokal portföy ve teknik veriler izlenir.'
            : 'Seçili ürün için dış piyasa ve haber verileri toplanıyor...';
    } else if (netScore >= 5) {
        verdictLabel = 'GÜÇLÜ OLUMLU ETKİ';
        verdictTone = 'positive';
        summaryTr = `${dirPerspectiveTr} makro, piyasa ve haber akışı güçlü biçimde destekleyici görünüyor.`;
    } else if (netScore >= 2) {
        verdictLabel = 'OLUMLU ETKİ';
        verdictTone = 'positive';
        summaryTr = `${dirPerspectiveTr} dış etkenler genel olarak olumlu destek sağlıyor.`;
    } else if (netScore <= -5) {
        verdictLabel = 'YÜKSEK OLUMSUZ BASKI';
        verdictTone = 'negative';
        summaryTr = `${dirPerspectiveTr} birden fazla dış risk ve baskı etkeni var; pozisyon boyutunda temkinli olun.`;
    } else if (netScore <= -2) {
        verdictLabel = 'OLUMSUZ BASKI';
        verdictTone = 'negative';
        summaryTr = `${dirPerspectiveTr} dış etkenler fiyat üzerinde baskı oluşturuyor; ek teknik teyit arayın.`;
    }

    return {
        asset,
        effectiveDir,
        dirPerspectiveTr,
        netScore,
        scoreMod,
        verdictLabel,
        verdictTone,
        summaryTr,
        corr,
        factors,
        posCount: factors.filter(f => f.polarity === 'positive').length,
        negCount: factors.filter(f => f.polarity === 'negative').length,
        headlines,
        newsStatus,
        earningsDaysAway: earningsDays,
        earningsStatus,
        earningsUnavailable,
        shields
    };
}
