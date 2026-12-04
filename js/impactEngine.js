// =====================================================================
// VARLIK BAZLI OLUMLU / OLUMSUZ POTANSİYEL ETKİ MOTORU (SAF MANTIK)
// =====================================================================

import { calcCorrelationAndBeta } from './indicators.js';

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
    'DX-Y.NYB', 'DXY'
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
            macroSpecs: [
                { key: 'vix', symbol: '^VIX', label: 'VIX Korku Endeksi' }
            ]
        };
    }

    const looksCrypto = source === 'binance' || (
        !s.includes('.') && !s.includes('=') && !s.startsWith('^') &&
        /(USDT|USDC|BUSD|FDUSD|BTC|ETH|TRY)$/.test(s) && s.length >= 5
    );
    if (looksCrypto) {
        const baseCoin = s.replace(/(USDT|USDC|BUSD|FDUSD|TRY)$/, '') || 'BTC';
        return {
            assetClass: 'crypto',
            subClass: baseCoin === 'BTC' ? 'leader' : 'alt',
            labelTr: 'Kripto Para',
            baseCoin,
            isCryptoBacked: true,
            macroSpecs: []
        };
    }

    if (s.endsWith('.IS')) {
        return {
            assetClass: 'bist',
            subClass: 'equity',
            labelTr: 'BIST Hisse',
            baseCoin: null,
            isCryptoBacked: false,
            macroSpecs: [
                { key: 'usdtry', symbol: 'TRY=X', label: 'USD/TRY Kuru' }
            ]
        };
    }

    return {
        assetClass: 'global_stock',
        subClass: 'equity',
        labelTr: 'ABD / Global Hisse',
        baseCoin: null,
        isCryptoBacked: false,
        macroSpecs: [
            { key: 'vix', symbol: '^VIX', label: 'VIX Korku Endeksi' }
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

const POSITIVE_RULES = [
    {
        weight: 2,
        re: /\b(beats?|surpass(?:es|ed)?|record (?:profit|revenue|earnings|sales|high)|strong (?:earnings|quarter|demand)|raises? (?:guidance|outlook|forecast)|dividend (?:hike|increase)|buyback|stock split)\b|rekor k[aâ]r|beklenti(?:yi)? a[sş]t[iı]|beklenti [uü]st[uü]|g[uü][cç]l[uü] bilan[cç]o|temett[uü]|bedelsiz/i,
        reasonBull: 'Kâr / büyüme beklentiyi aştı → Fiyatı destekler',
        reasonBear: 'Pozitif bilanço / büyüme haberi → Düşüş işlemine ters baskı'
    },
    {
        weight: 2,
        re: /\b(etf (?:approval|approved|inflows?)|spot etf|upgrade[sd]?|price target (?:raised|hiked|boosted)|buy rating|outperform|overweight|partnership|major contract|deal signed|acquisition|approved by fda|adoption|institutional (?:buying|inflow))\b|hedef fiyat(?:[iı])? y[uü]kselt|al tavsiyesi|yeni s[oö]zle[sş]me|ihale kazand[iı]|i[sş] birli[gğ]i|kurumsal al[iı]m|etf giri[sş]/i,
        reasonBull: 'Kurumsal talep, yeni anlaşma veya hedef artışı → Olumlu',
        reasonBear: 'Kurumsal talep / hedef artışı → Düşüş beklentisini zorlaştırır'
    },
    {
        weight: 1,
        re: /\b(rate cut|fed cuts?|dovish|cooling inflation|stimulus|rall(?:y|ies|ied)|surges?|soars?|jumps?|rebounds?|breakout|bullish|optimism|expands?)\b|faiz indirimi|enflasyon geriledi|te[sş]vik|g[uü][cç]l[uü] y[uü]kseli[sş]|toparlanma/i,
        reasonBull: 'Makro destek veya pozitif piyasa ivmesi → Destekleyici',
        reasonBear: 'Pozitif piyasa ivmesi → Short yönü için riskli'
    }
];

const NEGATIVE_RULES = [
    {
        weight: 2,
        re: /\b(lawsuit|sec (?:charges|sues|lawsuit)|indicted|fraud|hack(?:ed|s)?|exploit(?:ed)?|breach|bankrupt(?:cy)?|default(?:s|ed)?|insolvency|delist(?:ed|ing)?|investigation|subpoena|fine[sd]?|penalty|ban(?:ned|s)?)\b|dava|soru[sş]turma|sald[iı]r[iı]|iflas|temerr[uü]t|para cezas[iı]|yasak/i,
        reasonBull: 'Hukuki, güvenlik veya kurumsal kriz riski → Satış baskısı',
        reasonBear: 'Kriz / soruşturma haberi → Düşüş yönünü destekleyebilir'
    },
    {
        weight: 2,
        re: /\b(miss(?:es|ed)?|disappoint(?:s|ed|ing)?|cuts? (?:guidance|outlook|forecast)|lowers? (?:guidance|outlook)|downgrade[sd]?|sell rating|underperform|underweight|price target (?:cut|lowered)|layoffs?|job cuts?|recall|warning|loss widens)\b|zarar a[cç][iı]klad[iı]|beklenti alt[iı]|hedef fiyat d[uü][sş][uü]r|sat tavsiyesi|i[sş]ten [cç][iı]karma|[uü]retim durdur/i,
        reasonBull: 'Zayıf beklenti, not indirimi veya zarar uyarısı → Olumsuz',
        reasonBear: 'Zayıf beklenti / not indirimi → Düşüş yönünü destekler'
    },
    {
        weight: 1,
        re: /\b(rate hike|hawkish|inflation (?:surges?|rises?|hot)|tariff(?:s)?|sanction(?:s|ed)?|war escalat|recession|plunges?|crashes?|slumps?|tumbles?|sell-?off|outflows?|bearish|fears?|warning)\b|faiz art[iı][sş][iı]|enflasyon y[uü]kseldi|yapt[iı]r[iı]m|tarife|resesyon|sert d[uü][sş][uü][sş]|fon [cç][iı]k[iı][sş]/i,
        reasonBull: 'Makro baskı, tarife veya fon çıkışı → Baskı oluşturabilir',
        reasonBear: 'Makro baskı / fon çıkışı → Düşüş yönünü destekler'
    }
];

/**
 * Tek bir gerçek haber başlığını şeffaf kurallarla OLUMLU / OLUMSUZ / NÖTR olarak puanlar.
 */
export function scoreHeadline(item, dir = 'bull') {
    const title = String((item && item.title) || '').trim();
    const effectiveDir = dir === 'bear' ? 'bear' : 'bull';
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
        assetRaw,
        polarity,
        points: alignedPts,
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
 * Net Etki Puanı (-10..+10), Güven Skoru Katkısı (-10..+6),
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
    macroMap = null,
    fearGreed = null,
    fundingRate = null,
    newsData = null,
    journal = [],
    isCsv = false
}) {
    const asset = classifyAsset(symbol, source);
    const effectiveDir = dir === 'bear' ? 'bear' : 'bull';
    const dirPerspectiveTr = dir
        ? (dir === 'bull' ? 'Yükseliş (Long) yönüne göre' : 'Düşüş (Short) yönüne göre')
        : 'Alış (Yükseliş) bakış açısına göre';

    const factors = [];
    const shields = [];

    // 1. 50-Bar Korelasyon & Beta (Lider Endeks ile)
    const corr = (benchData && !benchData.isSelf && Array.isArray(benchBars) && benchBars.length >= 20)
        ? calcCorrelationAndBeta(bars, benchBars, 50)
        : null;

    if (corr && benchData) {
        const leaderAligned = (effectiveDir === 'bull' && benchData.trend === 'BOĞA') ||
            (effectiveDir === 'bear' && benchData.trend === 'AYI');
        const leaderOpposed = (effectiveDir === 'bull' && benchData.trend === 'AYI') ||
            (effectiveDir === 'bear' && benchData.trend === 'BOĞA');

        if (corr.r >= 0.45 && leaderAligned) {
            factors.push({
                id: 'leader_corr',
                title: `${benchData.symbol} Korelasyonu`,
                polarity: 'positive',
                points: 2,
                badgeTr: 'OLUMLU',
                detailVal: `r=${corr.r.toFixed(2)} · β=${corr.beta.toFixed(2)}`,
                reasonTr: `Ürün ${benchData.symbol} ile güçlü uyumlu ve lider aynı yönde → Hareketi destekler`
            });
        } else if (corr.r >= 0.45 && leaderOpposed) {
            factors.push({
                id: 'leader_corr',
                title: `${benchData.symbol} Korelasyonu`,
                polarity: 'negative',
                points: -3,
                badgeTr: 'OLUMSUZ',
                detailVal: `r=${corr.r.toFixed(2)} · β=${corr.beta.toFixed(2)}`,
                reasonTr: `Ürün ${benchData.symbol} ile yüksek bağlı ama lider ters yönde → Ters rüzgar baskısı`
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
            if (dxyDown) {
                const pts = effectiveDir === 'bull' ? 2 : -2;
                factors.push({
                    id: 'macro_dxy',
                    title: 'ABD Dolar Endeksi (DXY)',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? 'Dolar Endeksi zayıflıyor → Emtia fiyatlarını yukarı destekler'
                        : 'Dolar Endeksi zayıflıyor → Emtiada düşüş işlemine ters destek oluşur'
                });
            } else if (dxyUp) {
                const pts = effectiveDir === 'bull' ? -2 : 2;
                factors.push({
                    id: 'macro_dxy',
                    title: 'ABD Dolar Endeksi (DXY)',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? 'Dolar Endeksi güçleniyor → Emtia üzerinde ters korelasyon satış baskısı yaratır'
                        : 'Dolar Endeksi güçleniyor → Emtiada düşüş beklentisini destekler'
                });
            } else {
                factors.push({
                    id: 'macro_dxy',
                    title: 'ABD Dolar Endeksi (DXY)',
                    polarity: 'neutral',
                    points: 0,
                    badgeTr: 'NÖTR',
                    detailVal: detail,
                    reasonTr: 'Dolar Endeksi yatay seyrediyor → Emtia üzerinde belirgin kur baskısı yok'
                });
            }
        }

        if (macroMap.tnx) {
            const m = macroMap.tnx;
            const tnxUp = m.chg5 >= 2.5 || (m.trend === 'UP' && m.chg20 >= 3);
            const tnxDown = m.chg5 <= -2.5 || (m.trend === 'DOWN' && m.chg20 <= -3);
            const detail = `%${m.lastClose.toFixed(2)} (${m.chg5 >= 0 ? '+' : ''}${m.chg5}%)`;
            if (tnxDown) {
                const pts = effectiveDir === 'bull' ? 2 : -1;
                factors.push({
                    id: 'macro_tnx',
                    title: 'ABD 10Y Tahvil Faizi',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? 'Tahvil faizleri geriliyor → Altın ve değerli metaller için güçlü destek'
                        : 'Tahvil faizleri geriliyor → Değerli metallerde aşağı yönü zorlaştırabilir'
                });
            } else if (tnxUp) {
                const pts = effectiveDir === 'bull' ? -2 : 1;
                factors.push({
                    id: 'macro_tnx',
                    title: 'ABD 10Y Tahvil Faizi',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? 'Tahvil faizleri yükseliyor → Faizsiz değerli metaller üzerinde baskı yaratır'
                        : 'Tahvil faizleri yükseliyor → Değerli metallerde geri çekilmeyi destekler'
                });
            } else {
                factors.push({
                    id: 'macro_tnx',
                    title: 'ABD 10Y Tahvil Faizi',
                    polarity: 'neutral',
                    points: 0,
                    badgeTr: 'NÖTR',
                    detailVal: detail,
                    reasonTr: 'ABD 10Y faizleri dengeli → Ek reel faiz şoku bulunmuyor'
                });
            }
        }

        if (macroMap.vix) {
            const m = macroMap.vix;
            const vixHigh = m.lastClose >= 24 || m.chg5 >= 15;
            const vixCalm = m.lastClose <= 16.5 && m.chg5 <= 5;
            const detail = `${m.lastClose.toFixed(1)} (${m.chg5 >= 0 ? '+' : ''}${m.chg5}%)`;
            if (vixHigh) {
                const pts = effectiveDir === 'bull' ? -2 : 2;
                factors.push({
                    id: 'macro_vix',
                    title: 'VIX Korku Endeksi',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? 'Küresel oynaklık ve korku yüksek → Hisse alımlarında ani satış dalgası riski'
                        : 'Küresel oynaklık yüksek → Düşüş yönlü kurulumları destekleyen ortam'
                });
                if (effectiveDir === 'bull') {
                    shields.push({ tone: 'amber', text: `⚠ Yüksek VIX (${m.lastClose.toFixed(1)})` });
                }
            } else if (vixCalm) {
                const pts = effectiveDir === 'bull' ? 1 : -1;
                factors.push({
                    id: 'macro_vix',
                    title: 'VIX Korku Endeksi',
                    polarity: pts > 0 ? 'positive' : 'negative',
                    points: pts,
                    badgeTr: pts > 0 ? 'OLUMLU' : 'OLUMSUZ',
                    detailVal: detail,
                    reasonTr: effectiveDir === 'bull'
                        ? 'VIX sakin ve düşük → Risk iştahı hisse piyasalarını destekliyor'
                        : 'Piyasa sakin ve risk iştahı güçlü → Short işlemlerde yükseliş direnci olabilir'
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
                factors.push({
                    id: 'macro_usdtry',
                    title: 'USD/TRY Kur Hareketi',
                    polarity: 'negative',
                    points: -1,
                    badgeTr: 'DİKKAT',
                    detailVal: detail,
                    reasonTr: 'Kurda hızlı yükseliş var → İhracatçı hisseleri desteklerken iç piyasa hisselerinde oynaklık yaratabilir'
                });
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
    if (earningsDays !== null && earningsDays >= 0 && earningsDays <= 5) {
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
    } else if (earningsDays !== null && earningsDays > 5 && earningsDays <= 14) {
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

    // 6. Canlı Haber Başlıkları & Otomatik Olumlu/Olumsuz Ton Özeti
    const rawHeadlines = (newsData && Array.isArray(newsData.headlines)) ? newsData.headlines : [];
    const headlines = rawHeadlines
        .filter(h => h && h.title)
        .slice(0, 8)
        .map(h => scoreHeadline(h, effectiveDir));

    const newsStatus = isCsv
        ? 'csv_mode'
        : (newsData && newsData.status) ? newsData.status : (headlines.length ? 'ok' : 'empty');

    if (headlines.length > 0) {
        const posCount = headlines.filter(h => h.polarity === 'positive').length;
        const negCount = headlines.filter(h => h.polarity === 'negative').length;
        const rawNewsSum = headlines.reduce((acc, h) => acc + h.points, 0);
        const newsPts = Math.max(-3, Math.min(3, Math.round(rawNewsSum * 0.6)));
        const polarity = newsPts > 0 ? 'positive' : newsPts < 0 ? 'negative' : 'neutral';
        const badgeTr = newsPts > 0 ? 'OLUMLU' : newsPts < 0 ? 'OLUMSUZ' : 'NÖTR';
        const reasonTr = newsPts > 0
            ? `Son ${headlines.length} haberde olumlu başlıklar baskın (${posCount} olumlu / ${negCount} olumsuz) → Yönü destekliyor`
            : newsPts < 0
            ? `Son ${headlines.length} haberde olumsuz başlıklar baskın (${negCount} olumsuz / ${posCount} olumlu) → Baskı oluşturabilir`
            : `Son ${headlines.length} haberde olumlu ve olumsuz tonlar dengede (${posCount} olumlu / ${negCount} olumsuz)`;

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

    // Toplam Net Etki Puanı (-10..+10) ve Güven Skoru Katkısı (-10..+6)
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
        shields
    };
}
