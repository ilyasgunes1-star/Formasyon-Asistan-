// =====================================================================
// MATEMATİK & İNDİKATÖR MOTORU (EMA 50/200, ATR 14, WILDER RSI, SQUEEZE, PİVOT)
// =====================================================================

export function calcEMA(bars, period) {
    const n = bars.length;
    const out = new Array(n).fill(null);
    if (n < period) return out;
    const k = 2 / (period + 1);
    let sum = 0;
    for (let i = 0; i < period; i++) sum += bars[i].close;
    let ema = sum / period;
    out[period - 1] = ema;
    for (let i = period; i < n; i++) {
        ema = bars[i].close * k + ema * (1 - k);
        out[i] = ema;
    }
    return out;
}

export function calcATR(bars, period = 14) {
    const n = bars.length;
    const out = new Array(n).fill(null);
    if (n < period + 1) return out;
    const tr = new Array(n).fill(0);
    tr[0] = bars[0].high - bars[0].low;
    for (let i = 1; i < n; i++) {
        const pc = bars[i - 1].close;
        tr[i] = Math.max(
            bars[i].high - bars[i].low,
            Math.abs(bars[i].high - pc),
            Math.abs(bars[i].low - pc)
        );
    }
    let sum = 0;
    for (let i = 1; i <= period; i++) sum += tr[i];
    let atr = sum / period;
    out[period] = atr;
    for (let i = period + 1; i < n; i++) {
        atr = ((atr * (period - 1)) + tr[i]) / period;
        out[i] = atr;
    }
    return out;
}

export function calcWilderRSI(bars, period = 14) {
    const n = bars.length;
    const out = new Array(n).fill(null);
    if (n <= period) return out;
    let gains = 0;
    let losses = 0;
    for (let i = 1; i <= period; i++) {
        const d = bars[i].close - bars[i - 1].close;
        if (d >= 0) gains += d;
        else losses -= d;
    }
    let avgG = gains / period;
    let avgL = losses / period;
    out[period] = avgL === 0 ? 100 : 100 - (100 / (1 + avgG / avgL));
    for (let i = period + 1; i < n; i++) {
        const d = bars[i].close - bars[i - 1].close;
        const g = d > 0 ? d : 0;
        const l = d < 0 ? -d : 0;
        avgG = (avgG * (period - 1) + g) / period;
        avgL = (avgL * (period - 1) + l) / period;
        out[i] = avgL === 0 ? 100 : 100 - (100 / (1 + avgG / avgL));
    }
    return out;
}

export function calcVolatilitySqueeze(bars, atrArr) {
    const n = bars.length;
    if (n < 35) return { isSqueeze: false, pct: 50, bbWidth: 0 };
    const widths = [];
    for (let i = 19; i < n; i++) {
        let sum = 0;
        for (let j = i - 19; j <= i; j++) sum += bars[j].close;
        const mean = sum / 20;
        let v = 0;
        for (let j = i - 19; j <= i; j++) v += Math.pow(bars[j].close - mean, 2);
        const sd = Math.sqrt(v / 20);
        const w = mean > 0 ? (4 * sd) / mean : 0;
        widths.push(w);
    }
    const recent = widths.slice(-50);
    const curW = recent[recent.length - 1] || 0;
    const below = recent.filter(w => w <= curW).length;
    const pct = Math.round((below / Math.max(1, recent.length)) * 100);

    // ATR daralma teyidi
    const validAtr = atrArr.slice(-50).filter(Number.isFinite);
    const curAtr = validAtr[validAtr.length - 1] || 0;
    const avgAtr = validAtr.length ? validAtr.reduce((a, b) => a + b, 0) / validAtr.length : curAtr;
    const atrTight = avgAtr > 0 ? (curAtr / avgAtr) < 0.92 : false;

    return { isSqueeze: pct <= 35 || (pct <= 45 && atrTight), pct, bbWidth: curW };
}

export function findPivots(bars, leftRight) {
    const highs = [];
    const lows = [];
    const n = bars.length;
    for (let i = leftRight; i < n - leftRight; i++) {
        let isH = true;
        let isL = true;
        const hi = bars[i].high;
        const lo = bars[i].low;
        for (let j = i - leftRight; j <= i + leftRight; j++) {
            if (j === i) continue;
            if (j < i) {
                if (bars[j].high > hi) isH = false;
                if (bars[j].low < lo) isL = false;
            } else {
                if (bars[j].high >= hi) isH = false;
                if (bars[j].low <= lo) isL = false;
            }
            if (!isH && !isL) break;
        }
        if (isH) highs.push({ idx: i, time: bars[i].time, price: hi });
        if (isL) lows.push({ idx: i, time: bars[i].time, price: lo });
    }
    return { highs, lows };
}

/**
 * Wilder ADX(14) + +DI / -DI + Piyasa Rejimi (TREND / GELİŞEN / YATAY)
 * Yatay/testere piyasalardaki sahte kırılımları filtrelemek için kullanılır.
 */
export function calcADX(bars, period = 14) {
    const n = bars.length;
    const adx = new Array(n).fill(null);
    const plusDI = new Array(n).fill(null);
    const minusDI = new Array(n).fill(null);

    if (n < period * 2 + 2) {
        return {
            adx,
            plusDI,
            minusDI,
            last: { adx: null, plusDI: null, minusDI: null, regime: 'BELİRSİZ', regimeLabel: 'Yetersiz Veri', dir: 'neutral' }
        };
    }

    const tr = new Array(n).fill(0);
    const pdm = new Array(n).fill(0);
    const mdm = new Array(n).fill(0);

    for (let i = 1; i < n; i++) {
        const upMove = bars[i].high - bars[i - 1].high;
        const downMove = bars[i - 1].low - bars[i].low;
        pdm[i] = (upMove > downMove && upMove > 0) ? upMove : 0;
        mdm[i] = (downMove > upMove && downMove > 0) ? downMove : 0;
        const pc = bars[i - 1].close;
        tr[i] = Math.max(
            bars[i].high - bars[i].low,
            Math.abs(bars[i].high - pc),
            Math.abs(bars[i].low - pc)
        );
    }

    let trS = 0;
    let pS = 0;
    let mS = 0;
    for (let i = 1; i <= period; i++) {
        trS += tr[i];
        pS += pdm[i];
        mS += mdm[i];
    }

    const dx = new Array(n).fill(null);
    for (let i = period; i < n; i++) {
        if (i > period) {
            trS = trS - (trS / period) + tr[i];
            pS = pS - (pS / period) + pdm[i];
            mS = mS - (mS / period) + mdm[i];
        }
        const pdi = trS > 0 ? (100 * pS) / trS : 0;
        const mdi = trS > 0 ? (100 * mS) / trS : 0;
        plusDI[i] = pdi;
        minusDI[i] = mdi;
        const diSum = pdi + mdi;
        dx[i] = diSum > 0 ? (100 * Math.abs(pdi - mdi)) / diSum : 0;
    }

    const firstAdxIdx = period * 2 - 1;
    let dxSum = 0;
    for (let i = period; i <= firstAdxIdx; i++) dxSum += dx[i] || 0;
    let adxVal = dxSum / period;
    adx[firstAdxIdx] = adxVal;

    for (let i = firstAdxIdx + 1; i < n; i++) {
        adxVal = ((adxVal * (period - 1)) + (dx[i] || 0)) / period;
        adx[i] = adxVal;
    }

    const lastAdx = adx[n - 1];
    const lastPdi = plusDI[n - 1];
    const lastMdi = minusDI[n - 1];
    let regime = 'YATAY';
    let regimeLabel = 'Yatay / Testere';
    let dir = 'neutral';

    if (Number.isFinite(lastAdx)) {
        const diDir = (lastPdi || 0) >= (lastMdi || 0) ? 'bull' : 'bear';
        if (lastAdx >= 25) {
            regime = 'TREND';
            dir = diDir;
            regimeLabel = diDir === 'bull' ? 'Güçlü Boğa Trendi' : 'Güçlü Ayı Trendi';
        } else if (lastAdx >= 20) {
            regime = 'GELİŞEN';
            dir = diDir;
            regimeLabel = diDir === 'bull' ? 'Gelişen Boğa' : 'Gelişen Ayı';
        } else {
            regime = 'YATAY';
            dir = 'neutral';
            regimeLabel = 'Yatay / Testere';
        }
    }

    return {
        adx,
        plusDI,
        minusDI,
        last: {
            adx: lastAdx,
            plusDI: lastPdi,
            minusDI: lastMdi,
            regime,
            regimeLabel,
            dir
        }
    };
}

/**
 * Hacim Profili (POC / VAH / VAL) & Anchored VWAP
 * - Gün içi (4h/15m): son seans başı veya son majör pivot çapa
 * - Günlük/Haftalık (1d/1w): mevcut yılbaşı (YTD) veya (YTD < 15 bar ise) son 60–90 bar majör pivot çapa
 */
export function calcVolumeProfileAndVWAP(bars, lookback = 120, bins = 24, opts = {}) {
    const n = bars ? bars.length : 0;
    if (n < 15) {
        return {
            hasVolume: false,
            poc: null,
            vah: null,
            val: null,
            pocVolPct: 0,
            lastVwap: null,
            vwapAnchorIdx: 0,
            vwapAnchorLabel: '—',
            vwapSeries: []
        };
    }

    const startIdx = Math.max(0, n - lookback);
    let totalVol = 0;
    let minP = Infinity;
    let maxP = -Infinity;

    for (let i = startIdx; i < n; i++) {
        const b = bars[i];
        const v = Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 0;
        totalVol += v;
        if (b.low < minP) minP = b.low;
        if (b.high > maxP) maxP = b.high;
    }

    if (totalVol <= 0 || !Number.isFinite(minP) || !Number.isFinite(maxP) || maxP <= minP) {
        return {
            hasVolume: false,
            poc: null,
            vah: null,
            val: null,
            pocVolPct: 0,
            lastVwap: null,
            vwapAnchorIdx: startIdx,
            vwapAnchorLabel: '—',
            vwapSeries: bars.map(b => ({ time: b.time }))
        };
    }

    // Anchored VWAP çapa seçimi
    let tfHint = String(opts?.tf || '').toLowerCase().trim();
    if (!tfHint) {
        const diffs = [];
        for (let i = Math.max(1, n - 30); i < n; i++) {
            const d = Number(bars[i].time) - Number(bars[i - 1].time);
            if (Number.isFinite(d) && d > 0) diffs.push(d);
        }
        diffs.sort((a, b) => a - b);
        const med = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 86400;
        if (med <= 1800) tfHint = '15m';
        else if (med <= 16200) tfHint = '4h';
        else if (med <= 3 * 86400) tfHint = '1d';
        else tfHint = '1w';
    }

    const isIntraday = tfHint === '15m' || tfHint === '1h' || tfHint === '4h';
    let vwapAnchorIdx = startIdx;
    let vwapAnchorLabel = 'Pencere (VWAP)';

    const findMajorPivotAnchor = (winStart, winEnd) => {
        let minIdx = winStart;
        let maxIdx = winStart;
        let loVal = Infinity;
        let hiVal = -Infinity;
        for (let i = winStart; i <= winEnd; i++) {
            if (bars[i].low < loVal) { loVal = bars[i].low; minIdx = i; }
            if (bars[i].high > hiVal) { hiVal = bars[i].high; maxIdx = i; }
        }
        const pickLow = minIdx >= maxIdx;
        return {
            idx: pickLow ? minIdx : maxIdx,
            label: pickLow ? 'Majör Dip (AVWAP)' : 'Majör Tepe (AVWAP)'
        };
    };

    if (isIntraday) {
        let sessionIdx = -1;
        if (tfHint === '15m' || tfHint === '1h') {
            const lastDate = new Date(Number(bars[n - 1].time) * 1000).toISOString().slice(0, 10);
            for (let i = n - 1; i >= Math.max(0, n - 80); i--) {
                const curDate = new Date(Number(bars[i].time) * 1000).toISOString().slice(0, 10);
                if (curDate !== lastDate) {
                    sessionIdx = i + 1;
                    break;
                }
            }
        }
        if (sessionIdx >= 0 && (n - sessionIdx) >= 5) {
            vwapAnchorIdx = sessionIdx;
            vwapAnchorLabel = 'Seans Başı (AVWAP)';
        } else {
            const winStart = Math.max(0, n - 60);
            const winEnd = Math.max(winStart, n - 4);
            const piv = findMajorPivotAnchor(winStart, winEnd);
            vwapAnchorIdx = piv.idx;
            vwapAnchorLabel = piv.label;
        }
    } else {
        // Günlük / Haftalık: YTD (>= 15 bar ise) yoksa son 60-90 bar majör pivot
        const lastSec = Number(bars[n - 1].time);
        let ytdIdx = -1;
        let lastYear = 0;
        if (Number.isFinite(lastSec) && lastSec > 946684800) {
            lastYear = new Date(lastSec * 1000).getUTCFullYear();
            for (let i = 0; i < n; i++) {
                const y = new Date(Number(bars[i].time) * 1000).getUTCFullYear();
                if (y === lastYear) {
                    ytdIdx = i;
                    break;
                }
            }
        }
        if (ytdIdx >= 0 && (n - ytdIdx) >= 15) {
            vwapAnchorIdx = ytdIdx;
            vwapAnchorLabel = `YTD ${lastYear} (AVWAP)`;
        } else {
            const winStart = Math.max(0, n - 90);
            const winEnd = Math.max(winStart, n - 4);
            const piv = findMajorPivotAnchor(winStart, winEnd);
            vwapAnchorIdx = piv.idx;
            vwapAnchorLabel = piv.label;
        }
    }

    // 1. Anchored VWAP (vwapAnchorIdx'ten itibaren kümülatif Typical Price * Hacim / Toplam Hacim)
    const vwapSeries = new Array(n);
    let cumPv = 0;
    let cumV = 0;
    let lastVwap = null;

    for (let i = 0; i < n; i++) {
        const b = bars[i];
        if (i < vwapAnchorIdx) {
            vwapSeries[i] = { time: b.time };
        } else {
            const tp = (b.high + b.low + b.close) / 3;
            const v = Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 0;
            cumPv += tp * v;
            cumV += v;
            if (cumV > 0) {
                const val = cumPv / cumV;
                lastVwap = val;
                vwapSeries[i] = { time: b.time, value: val };
            } else {
                vwapSeries[i] = { time: b.time };
            }
        }
    }

    // 2. Hacim Profili (bins adet fiyat kovası)
    const step = (maxP - minP) / bins;
    const buckets = new Array(bins).fill(0);

    for (let i = startIdx; i < n; i++) {
        const b = bars[i];
        const v = Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 0;
        if (v <= 0) continue;
        const loBin = Math.max(0, Math.min(bins - 1, Math.floor((b.low - minP) / step)));
        const hiBin = Math.max(0, Math.min(bins - 1, Math.floor((b.high - minP) / step)));
        const span = hiBin - loBin + 1;
        const share = v / span;
        for (let k = loBin; k <= hiBin; k++) {
            buckets[k] += share;
        }
    }

    let pocBin = 0;
    let maxBucketVol = -1;
    for (let k = 0; k < bins; k++) {
        if (buckets[k] > maxBucketVol) {
            maxBucketVol = buckets[k];
            pocBin = k;
        }
    }

    const poc = minP + (pocBin + 0.5) * step;
    const pocVolPct = Math.round((maxBucketVol / totalVol) * 100);

    // %70 Değer Alanı (Value Area High / Low)
    const targetVaVol = totalVol * 0.70;
    let vaVol = buckets[pocBin];
    let loVa = pocBin;
    let hiVa = pocBin;
    while (vaVol < targetVaVol && (loVa > 0 || hiVa < bins - 1)) {
        const leftV = loVa > 0 ? buckets[loVa - 1] : -1;
        const rightV = hiVa < bins - 1 ? buckets[hiVa + 1] : -1;
        if (rightV >= leftV) {
            hiVa++;
            vaVol += buckets[hiVa];
        } else {
            loVa--;
            vaVol += buckets[loVa];
        }
    }

    const val = minP + loVa * step;
    const vah = minP + (hiVa + 1) * step;

    return {
        hasVolume: true,
        poc,
        vah,
        val,
        pocVolPct,
        lastVwap,
        vwapAnchorIdx,
        vwapAnchorLabel,
        vwapSeries
    };
}

/**
 * POC Hacim Duvarı & VWAP Yön Uyumu değerlendirmesi
 */
export function analyzePocVwapAlignment({ dir, entry, tp1, lastClose, poc, vwap }) {
    if (!dir || !Number.isFinite(entry) || !Number.isFinite(lastClose)) {
        return { pocWallBlocked: false, vwapAligned: false, vwapAgainst: false, mod: 0 };
    }

    let pocWallBlocked = false;
    if (Number.isFinite(poc) && Number.isFinite(tp1)) {
        if (dir === 'bull') {
            if (poc > entry * 1.003 && poc < tp1 * 0.997) pocWallBlocked = true;
        } else {
            if (poc < entry * 0.997 && poc > tp1 * 1.003) pocWallBlocked = true;
        }
    }

    let vwapAligned = false;
    let vwapAgainst = false;
    if (Number.isFinite(vwap) && vwap > 0) {
        if (dir === 'bull') {
            if (lastClose >= vwap * 0.998) vwapAligned = true;
            else if (lastClose < vwap * 0.985) vwapAgainst = true;
        } else {
            if (lastClose <= vwap * 1.002) vwapAligned = true;
            else if (lastClose > vwap * 1.015) vwapAgainst = true;
        }
    }

    let mod = 0;
    if (pocWallBlocked) mod -= 6;
    if (vwapAligned) mod += 4;
    else if (vwapAgainst) mod -= 4;

    return { pocWallBlocked, vwapAligned, vwapAgainst, mod };
}

/**
 * OBV (On-Balance Volume) Akışı & Gizli Birikim / Dağıtım Uyumsuzluğu
 */
/** Y1: OBV uyumsuzluğu için güncel hacim ortalaması penceresi (mum) */
export const OBV_DIV_VOL_WINDOW = 60;
/** Y1: OBV uyumsuzluğu eşik katsayısı (ortalama hacim × √mum farkı × katsayı) */
export const OBV_DIV_SIGMA_MULT = 0.75;

/** Y1: İki dip/tepe arasında "anlamlı" sayılan en küçük OBV farkı */
export function obvDivergenceMinDelta(avgBarVol, gapBars) {
    const g = Math.max(1, Number(gapBars) || 1);
    return Math.max(0, Number(avgBarVol) || 0) * Math.sqrt(g) * OBV_DIV_SIGMA_MULT;
}

export function analyzeOBV(bars, lookback = 90) {
    const n = bars ? bars.length : 0;
    if (n < 25) {
        return {
            hasVolume: false,
            obv: [],
            obvTrend: 'neutral',
            bullDiv: null,
            bearDiv: null,
            summary: 'Yetersiz veri'
        };
    }

    let totalVol = 0;
    const obv = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
        const v = Number.isFinite(bars[i].volume) && bars[i].volume > 0 ? bars[i].volume : 0;
        totalVol += v;
        if (bars[i].close > bars[i - 1].close) obv[i] = obv[i - 1] + v;
        else if (bars[i].close < bars[i - 1].close) obv[i] = obv[i - 1] - v;
        else obv[i] = obv[i - 1];
    }

    if (totalVol <= 0) {
        return {
            hasVolume: false,
            obv,
            obvTrend: 'neutral',
            bullDiv: null,
            bearDiv: null,
            summary: 'Hacim verisi yok'
        };
    }

    // 20-bar OBV EMA ile OBV ana trendi
    const k = 2 / 21;
    let ema = 0;
    for (let i = 0; i < 20; i++) ema += obv[i];
    ema /= 20;
    for (let i = 20; i < n; i++) ema = obv[i] * k + ema * (1 - k);
    const obvTrend = obv[n - 1] > ema ? 'bull' : obv[n - 1] < ema ? 'bear' : 'neutral';

    // Son lookback penceresinde pivot bazlı OBV uyumsuzluğu (anlamlı hacim farkı + bozulma koruması)
    const { highs, lows } = findPivots(bars, 3);
    const minIdx = Math.max(0, n - lookback);
    const rL = lows.filter(p => p.idx >= minIdx);
    const rH = highs.filter(p => p.idx >= minIdx);
    // Y1: Eşik güncel hacim rejimine (son 60 mum ortalaması) ve dipler/tepeler arası mum sayısına bağlı.
    // Rastgele yürüyüşte OBV'nin g mumdaki tipik oynaması ≈ ortalama hacim × √g; anlamlı fark bunun 0,75 katı.
    let recentVol = 0;
    let recentCnt = 0;
    for (let i = Math.max(1, n - OBV_DIV_VOL_WINDOW); i < n; i++) {
        const v = Number.isFinite(bars[i].volume) && bars[i].volume > 0 ? bars[i].volume : 0;
        recentVol += v;
        recentCnt++;
    }
    const avgBarVol = recentVol > 0 ? recentVol / Math.max(1, recentCnt) : totalVol / Math.max(1, n - 1);
    const minObvDeltaFor = gap => obvDivergenceMinDelta(avgBarVol, gap);
    const lastClose = bars[n - 1].close;

    let bullDiv = null;
    if (rL.length >= 2) {
        const p2 = rL[rL.length - 1];
        if ((n - 1 - p2.idx) <= 22 && lastClose >= p2.price * 0.985) {
            for (let i = rL.length - 2; i >= Math.max(0, rL.length - 4); i--) {
                const p1 = rL[i];
                if (p2.idx - p1.idx < 5) continue;
                const priceLowerOrEq = p2.price <= p1.price * 1.006;
                const obvHigher = (obv[p2.idx] - obv[p1.idx]) >= minObvDeltaFor(p2.idx - p1.idx);
                if (priceLowerOrEq && obvHigher) {
                    bullDiv = {
                        dir: 'bull',
                        title: 'OBV Pozitif Uyumsuzluk (Gizli Birikim)',
                        desc: 'Fiyat düşük/yatay dip yaparken OBV hacim akışı anlamlı şekilde yükseldi; kurumsal toplama teyidi.',
                        idx1: p1.idx,
                        idx2: p2.idx
                    };
                    break;
                }
            }
        }
    }

    let bearDiv = null;
    if (rH.length >= 2) {
        const p2 = rH[rH.length - 1];
        if ((n - 1 - p2.idx) <= 22 && lastClose <= p2.price * 1.015) {
            for (let i = rH.length - 2; i >= Math.max(0, rH.length - 4); i--) {
                const p1 = rH[i];
                if (p2.idx - p1.idx < 5) continue;
                const priceHigherOrEq = p2.price >= p1.price * 0.994;
                const obvLower = (obv[p1.idx] - obv[p2.idx]) >= minObvDeltaFor(p2.idx - p1.idx);
                if (priceHigherOrEq && obvLower) {
                    bearDiv = {
                        dir: 'bear',
                        title: 'OBV Negatif Uyumsuzluk (Gizli Dağıtım)',
                        desc: 'Fiyat yüksek/yatay tepe yaparken OBV hacim akışı anlamlı şekilde zayıfladı; kurumsal satış baskısı.',
                        idx1: p1.idx,
                        idx2: p2.idx
                    };
                    break;
                }
            }
        }
    }

    const summary = bullDiv
        ? 'Pozitif OBV (Birikim)'
        : bearDiv
        ? 'Negatif OBV (Dağıtım)'
        : obvTrend === 'bull'
        ? 'OBV Yükseliş Eğilimli'
        : obvTrend === 'bear'
        ? 'OBV Düşüş Eğilimli'
        : 'OBV Nötr';

    return {
        hasVolume: true,
        obv,
        obvTrend,
        bullDiv,
        bearDiv,
        summary
    };
}

/**
 * Sembol ve Lider Endeks arasında zaman hizalı 50-bar Pearson Korelasyon (r) ve Beta hesabı
 */
export function calcCorrelationAndBeta(symBars, benchBars, lookback = 50) {
    if (!Array.isArray(symBars) || !Array.isArray(benchBars) || symBars.length < 20 || benchBars.length < 20) {
        return null;
    }

    // Günlük ve üstü zaman dilimlerinde UTC gün anahtarıyla, intraday'de tam saniye zaman damgasıyla hizala
    const symStep = symBars.length > 2 ? Math.abs(symBars[symBars.length - 1].time - symBars[symBars.length - 2].time) : 86400;
    const useDayBucket = symStep >= 43200;
    const keyFn = t => (useDayBucket ? Math.floor(t / 86400) : t);

    const benchMap = new Map();
    for (let i = 0; i < benchBars.length; i++) {
        const b = benchBars[i];
        if (b && Number.isFinite(b.time) && Number.isFinite(b.close) && b.close > 0) {
            benchMap.set(keyFn(b.time), b.close);
        }
    }

    const aligned = [];
    for (let i = 0; i < symBars.length; i++) {
        const s = symBars[i];
        if (!s || !Number.isFinite(s.time) || !Number.isFinite(s.close) || s.close <= 0) continue;
        const bc = benchMap.get(keyFn(s.time));
        if (Number.isFinite(bc) && bc > 0) {
            aligned.push({ s: s.close, b: bc });
        }
    }

    const slice = aligned.slice(-(lookback + 1));
    if (slice.length < 16) return null;

    const rS = [];
    const rB = [];
    for (let i = 1; i < slice.length; i++) {
        const ds = Math.log(slice[i].s / slice[i - 1].s);
        const db = Math.log(slice[i].b / slice[i - 1].b);
        if (Number.isFinite(ds) && Number.isFinite(db)) {
            rS.push(ds);
            rB.push(db);
        }
    }
    const m = rS.length;
    if (m < 15) return null;

    const meanS = rS.reduce((a, x) => a + x, 0) / m;
    const meanB = rB.reduce((a, x) => a + x, 0) / m;

    let cov = 0;
    let varS = 0;
    let varB = 0;
    for (let i = 0; i < m; i++) {
        const ds = rS[i] - meanS;
        const db = rB[i] - meanB;
        cov += ds * db;
        varS += ds * ds;
        varB += db * db;
    }
    if (varS <= 1e-12 || varB <= 1e-12) return null;

    const r = Math.max(-1, Math.min(1, cov / Math.sqrt(varS * varB)));
    const beta = cov / varB;
    const strength = r >= 0.65 ? 'Güçlü Pozitif'
        : r >= 0.40 ? 'Orta Pozitif'
        : r <= -0.55 ? 'Güçlü Ters'
        : r <= -0.35 ? 'Orta Ters'
        : 'Zayıf / Bağımsız';

    return {
        r: Number(r.toFixed(2)),
        beta: Number(beta.toFixed(2)),
        sampleCount: m,
        strength
    };
}

export function calcSMA(bars, period) {
    const n = bars ? bars.length : 0;
    const out = new Array(n).fill(null);
    if (n < period || period <= 0) return out;
    let sum = 0;
    for (let i = 0; i < n; i++) {
        sum += bars[i].close;
        if (i >= period) sum -= bars[i - period].close;
        if (i >= period - 1) out[i] = sum / period;
    }
    return out;
}

/**
 * A) Mark Minervini Trend Şablonu (Stage 2 Boğa / Stage 4 Ayı) & VCP (Daralan Oynaklık Kalıbı)
 */
export function analyzeTrendTemplateAndVCP(bars) {
    const n = bars ? bars.length : 0;
    if (n < 50) {
        return {
            ready: false,
            stage: 'NEUTRAL',
            stageLabel: 'Yetersiz Veri',
            bullScore: 0,
            bearScore: 0,
            isVcp: false,
            volDryUp: false,
            contractions: []
        };
    }

    const lastC = bars[n - 1].close;
    const sma50 = calcSMA(bars, 50);
    const sma150 = calcSMA(bars, 150);
    const sma200 = calcSMA(bars, 200);
    const s50 = sma50[n - 1];
    const s150 = sma150[n - 1];
    const s200 = sma200[n - 1];

    let stage = 'NEUTRAL';
    let stageLabel = 'Geçiş / Nötr';
    let bullScore = 0;
    let bearScore = 0;

    if (Number.isFinite(s50) && Number.isFinite(s150) && Number.isFinite(s200)) {
        const winStart = Math.max(0, n - 250);
        let hi250 = -Infinity;
        let lo250 = Infinity;
        for (let i = winStart; i < n; i++) {
            if (bars[i].high > hi250) hi250 = bars[i].high;
            if (bars[i].low < lo250) lo250 = bars[i].low;
        }
        const prev200Idx = Math.max(199, n - 21);
        const prev200 = sma200[prev200Idx];
        const sma200Rising = Number.isFinite(prev200) && s200 > prev200 * 1.001;
        const sma200Falling = Number.isFinite(prev200) && s200 < prev200 * 0.999;

        // Stage 2 Boğa Şablonu (6 kriter)
        if (lastC > s50) bullScore++;
        if (lastC > s150 && lastC > s200) bullScore++;
        if (s50 > s150 && s150 > s200) bullScore++;
        if (sma200Rising) bullScore++;
        if (lo250 > 0 && lastC >= lo250 * 1.25) bullScore++;
        if (hi250 > 0 && lastC >= hi250 * 0.75) bullScore++;

        // Stage 4 Ayı Şablonu (5 kriter)
        if (lastC < s50) bearScore++;
        if (lastC < s150 && lastC < s200) bearScore++;
        if (s50 < s150 && s150 < s200) bearScore++;
        if (sma200Falling) bearScore++;
        if (hi250 > 0 && lastC <= hi250 * 0.80) bearScore++;

        if (bullScore >= 5) {
            stage = 'STAGE2_BULL';
            stageLabel = `Güçlü Boğa Trendi (${bullScore}/6)`;
        } else if (bearScore >= 4) {
            stage = 'STAGE4_BEAR';
            stageLabel = `Güçlü Düşüş Trendi (${bearScore}/5)`;
        } else {
            stage = 'NEUTRAL';
            stageLabel = bullScore > bearScore ? `Gelişen Yapı (${bullScore}/6)` : 'Karışık / Geçiş';
        }
    } else if (Number.isFinite(s50)) {
        const prev50 = sma50[Math.max(49, n - 11)];
        if (lastC > s50 && Number.isFinite(prev50) && s50 > prev50) {
            stageLabel = 'Kısa Yükseliş (200 Bar Eksik)';
        } else if (lastC < s50 && Number.isFinite(prev50) && s50 < prev50) {
            stageLabel = 'Kısa Düşüş (200 Bar Eksik)';
        }
    }

    // VCP (Daralan Oynaklık Kalıbı): Son 45 barı 3 sıralı 15 barlık pencereye böl
    let isVcp = false;
    let volDryUp = false;
    const contractions = [];
    if (n >= 48) {
        const segLen = 15;
        const vols = [];
        for (let seg = 0; seg < 3; seg++) {
            const st = n - segLen * (3 - seg);
            const en = st + segLen;
            let mx = -Infinity;
            let mn = Infinity;
            let vSum = 0;
            for (let i = st; i < en; i++) {
                if (bars[i].high > mx) mx = bars[i].high;
                if (bars[i].low < mn) mn = bars[i].low;
                vSum += Number.isFinite(bars[i].volume) && bars[i].volume > 0 ? bars[i].volume : 0;
            }
            const depthPct = mx > 0 ? ((mx - mn) / mx) * 100 : 0;
            contractions.push(Number(depthPct.toFixed(1)));
            vols.push(vSum / segLen);
        }

        const [d1, d2, d3] = contractions;
        const hasVol = vols[0] > 0 && vols[2] > 0;
        volDryUp = hasVol ? vols[2] <= vols[0] * 0.88 : true;
        const shrinking = d1 >= 4.0 && d1 > d2 * 1.15 && d2 > d3 * 1.15 && d3 <= 12.5 && d3 >= 0.4;
        if (shrinking && volDryUp) {
            isVcp = true;
        }
    }

    return {
        ready: Number.isFinite(s200),
        stage,
        stageLabel,
        bullScore,
        bearScore,
        isVcp,
        volDryUp,
        contractions
    };
}

/**
 * B) Gerçek Piyasa Yapısı (BOS / CHoCH) & Doldurulmamış Fiyat Boşlukları (FVG)
 */
export function analyzeMarketStructure(bars, pivotN = 4, atrArr = null) {
    const n = bars ? bars.length : 0;
    if (n < 25) {
        return {
            trend: 'neutral',
            event: null,
            eventDir: null,
            eventIdx: null,
            eventPrice: null,
            label: 'Yetersiz Veri',
            nearestBullFvg: null,
            nearestBearFvg: null
        };
    }

    const pWin = Math.max(2, Math.min(6, Math.round(pivotN) || 4));
    const { highs, lows } = findPivots(bars, pWin);

    // Önceki yapısal trend (son iki teyitli tepe ve dip)
    let priorTrend = 'neutral';
    if (highs.length >= 2 && lows.length >= 2) {
        const h1 = highs[highs.length - 2].price;
        const h2 = highs[highs.length - 1].price;
        const l1 = lows[lows.length - 2].price;
        const l2 = lows[lows.length - 1].price;
        if (h2 > h1 && l2 > l1) priorTrend = 'bull';
        else if (h2 < h1 && l2 < l1) priorTrend = 'bear';
    }

    // Son 12 mum içinde teyitli bir yapısal tepe/dip kırılımı (BOS veya CHoCH) ara
    const lookStart = Math.max(pWin + 2, n - 12);
    let event = null;
    let eventDir = null;
    let eventIdx = null;
    let eventPrice = null;

    // Son kırılımı (en güncel olanı) yakalamak için geriye doğru değil ileri doğru en taze olayı bul
    for (let i = lookStart; i < n; i++) {
        // i mumundan önce tam pWin sağ bar ile teyit edilmiş en son tepe ve dip (sıfır look-ahead)
        let refH = null;
        for (let k = highs.length - 1; k >= 0; k--) {
            if (highs[k].idx <= i - pWin) { refH = highs[k]; break; }
        }
        let refL = null;
        for (let k = lows.length - 1; k >= 0; k--) {
            if (lows[k].idx <= i - pWin) { refL = lows[k]; break; }
        }

        const c = bars[i].close;
        const prevC = bars[i - 1].close;
        if (refH && prevC <= refH.price && c > refH.price * 1.001) {
            // Bu tepe öncesinde düşüş yapısı varsa CHoCH, yükseliş/nötrse BOS
            const prevH = highs.filter(x => x.idx < refH.idx).slice(-1)[0];
            const wasDowntrend = Boolean(prevH && refH.price < prevH.price);
            event = wasDowntrend ? 'CHOCH' : 'BOS';
            eventDir = 'bull';
            eventIdx = i;
            eventPrice = refH.price;
        } else if (refL && prevC >= refL.price && c < refL.price * 0.999) {
            const prevL = lows.filter(x => x.idx < refL.idx).slice(-1)[0];
            const wasUptrend = Boolean(prevL && refL.price > prevL.price);
            event = wasUptrend ? 'CHOCH' : 'BOS';
            eventDir = 'bear';
            eventIdx = i;
            eventPrice = refL.price;
        }
    }

    // Kırılım sonrası fiyat tekrar kırılan seviyenin derin içine geri dönmüşse olayı geçersiz say
    const lastClose = bars[n - 1].close;
    if (event && eventPrice) {
        if (eventDir === 'bull' && lastClose < eventPrice * 0.992) {
            event = null; eventDir = null; eventIdx = null; eventPrice = null;
        } else if (eventDir === 'bear' && lastClose > eventPrice * 1.008) {
            event = null; eventDir = null; eventIdx = null; eventPrice = null;
        }
    }

    // Doldurulmamış Fiyat Boşlukları (FVG — son 25 bar; fiyata en yakın olan seçilir)
    let nearestBullFvg = null;
    let nearestBearFvg = null;
    const fvgStart = Math.max(2, n - 25);
    for (let i = fvgStart; i < n; i++) {
        const refAtr = (atrArr && Number.isFinite(atrArr[i]) && atrArr[i] > 0)
            ? atrArr[i]
            : (bars[i].close * 0.015);
        const minGap = refAtr * 0.25;

        // Boğa FVG: bars[i].low > bars[i-2].high
        const bullGap = bars[i].low - bars[i - 2].high;
        if (bullGap >= minGap) {
            let filled = false;
            for (let j = i + 1; j < n; j++) {
                if (bars[j].low <= bars[i - 2].high) { filled = true; break; }
            }
            if (!filled && lastClose >= bars[i - 2].high) {
                // Y2: fiyata en yakın boşluk (fiyat içindeyse mesafe 0); eşitlikte en yenisi
                const cand = { dir: 'bull', idx: i - 1, bottom: bars[i - 2].high, top: bars[i].low };
                const dist = Math.max(0, lastClose - cand.top);
                if (!nearestBullFvg || dist <= Math.max(0, lastClose - nearestBullFvg.top)) nearestBullFvg = cand;
            }
        }

        // Ayı FVG: bars[i].high < bars[i-2].low
        const bearGap = bars[i - 2].low - bars[i].high;
        if (bearGap >= minGap) {
            let filled = false;
            for (let j = i + 1; j < n; j++) {
                if (bars[j].high >= bars[i - 2].low) { filled = true; break; }
            }
            if (!filled && lastClose <= bars[i - 2].low) {
                const cand = { dir: 'bear', idx: i - 1, bottom: bars[i].high, top: bars[i - 2].low };
                const dist = Math.max(0, cand.bottom - lastClose);
                if (!nearestBearFvg || dist <= Math.max(0, nearestBearFvg.bottom - lastClose)) nearestBearFvg = cand;
            }
        }
    }

    const trend = eventDir || priorTrend;
    const label = event
        ? `${eventDir === 'bull' ? 'Boğa' : 'Ayı'} ${event === 'CHOCH' ? 'Yapı Değişimi (CHoCH)' : 'Trend Kırılımı (BOS)'}`
        : trend === 'bull'
        ? 'Yükselen Yapı (HH/HL)'
        : trend === 'bear'
        ? 'Düşen Yapı (LH/LL)'
        : 'Karışık Yapı';

    return {
        trend,
        event,
        eventDir,
        eventIdx,
        eventPrice,
        label,
        nearestBullFvg,
        nearestBearFvg
    };
}

/**
 * D) William O'Neil / Mansfield Göreceli Güç (Relative Strength — Piyasayı Yenen Liderlik)
 */
export function calcRelativeStrength(symBars, benchBars, lookback = 50) {
    if (!Array.isArray(symBars) || !Array.isArray(benchBars) || symBars.length < 22 || benchBars.length < 22) {
        return null;
    }

    const symStep = symBars.length > 2 ? Math.abs(symBars[symBars.length - 1].time - symBars[symBars.length - 2].time) : 86400;
    const useDayBucket = symStep >= 43200;
    const keyFn = t => (useDayBucket ? Math.floor(t / 86400) : t);

    const benchMap = new Map();
    for (let i = 0; i < benchBars.length; i++) {
        const b = benchBars[i];
        if (b && Number.isFinite(b.time) && Number.isFinite(b.close) && b.close > 0) {
            benchMap.set(keyFn(b.time), b.close);
        }
    }

    const aligned = [];
    for (let i = 0; i < symBars.length; i++) {
        const s = symBars[i];
        if (!s || !Number.isFinite(s.time) || !Number.isFinite(s.close) || s.close <= 0) continue;
        const bc = benchMap.get(keyFn(s.time));
        if (Number.isFinite(bc) && bc > 0) {
            aligned.push({ s: s.close, b: bc, ratio: s.close / bc });
        }
    }

    if (aligned.length < 21) return null;

    const m = aligned.length;
    const cur = aligned[m - 1];
    const ref20 = aligned[Math.max(0, m - 21)];
    const symChg20 = ((cur.s - ref20.s) / ref20.s) * 100;
    const benchChg20 = ((cur.b - ref20.b) / ref20.b) * 100;
    const rsChg20Pct = symChg20 - benchChg20;

    const maWin = aligned.slice(-Math.min(lookback, m));
    const rsMa = maWin.reduce((acc, x) => acc + x.ratio, 0) / maWin.length;
    const rsRatioVsMaPct = rsMa > 0 ? ((cur.ratio - rsMa) / rsMa) * 100 : 0;
    const rsAboveMa = cur.ratio > rsMa;

    let status = 'INLINE';
    let label = 'Piyasayla Paralel';
    if (rsAboveMa && (rsChg20Pct >= 2.0 || rsRatioVsMaPct >= 2.0)) {
        status = 'LEADER';
        label = 'Piyasa Lideri';
    } else if (!rsAboveMa && (rsChg20Pct <= -2.0 || rsRatioVsMaPct <= -2.0)) {
        status = 'LAGGARD';
        label = 'Piyasadan Zayıf';
    }

    return {
        status,
        label,
        rsChg20Pct: Number(rsChg20Pct.toFixed(2)),
        rsRatioVsMaPct: Number(rsRatioVsMaPct.toFixed(2)),
        rsAboveMa
    };
}

/**
 * Piyasa Hafızası Ölçümü (Lo-MacKinlay Varyans Oranı / Hurst Benzeri Kalıcılık)
 * VR >= 1.15 -> Trend Hafızalı, VR <= 0.85 -> Geri Dönüşlü/Testere, Arası -> Rastgele
 */
export function calcMarketMemory(logRets, lookback = 100) {
    if (!Array.isArray(logRets) || logRets.length < 30) {
        return { regime: 'RANDOM', vr: 1.0, hurstApprox: 0.50, label: 'Yetersiz Veri' };
    }
    const slice = logRets.slice(-Math.min(lookback, logRets.length));
    const mLen = slice.length;
    if (mLen < 30) {
        return { regime: 'RANDOM', vr: 1.0, hurstApprox: 0.50, label: 'Yetersiz Veri' };
    }
    const mean1 = slice.reduce((a, x) => a + x, 0) / mLen;
    let var1 = 0;
    for (let i = 0; i < mLen; i++) var1 += (slice[i] - mean1) ** 2;
    var1 /= Math.max(1, mLen - 1);
    if (var1 <= 1e-12) {
        return { regime: 'RANDOM', vr: 1.0, hurstApprox: 0.50, label: 'Düşük Hareket' };
    }

    const q = 5;
    const qRets = [];
    for (let i = q - 1; i < mLen; i++) {
        let sum = 0;
        for (let k = i - q + 1; k <= i; k++) sum += slice[k];
        qRets.push(sum);
    }
    const meanQ = qRets.reduce((a, x) => a + x, 0) / qRets.length;
    let varQ = 0;
    for (let i = 0; i < qRets.length; i++) varQ += (qRets[i] - meanQ) ** 2;
    // Lo-MacKinlay serbestlik derecesi düzeltmesi (örtüşen q-bar getirileri için)
    const dof = Math.max(1, (mLen - q + 1) * (1 - q / mLen));
    varQ /= dof;

    const vr = Math.max(0.35, Math.min(2.2, varQ / (q * var1)));
    const hurstApprox = Number(Math.max(0.20, Math.min(0.82, 0.5 + Math.log(vr) / (2 * Math.log(q)))).toFixed(2));

    let regime = 'RANDOM';
    let label = 'Rastgele / Karışık Hafıza';
    if (vr >= 1.15) {
        regime = 'TREND';
        label = 'Trend Hafızalı (Kalıcı)';
    } else if (vr <= 0.85) {
        regime = 'MEAN_REV';
        label = 'Geri Dönüşlü (Testere)';
    }
    return { regime, vr: Number(vr.toFixed(2)), hurstApprox, label };
}

/**
 * Yatay / Testere Piyasa Kalkanı Profili:
 * - Kaufman Verimlilik Oranı (ER): Net yol / toplam kat edilen yol (düşük ER = yönsüz testere)
 * - Choppiness Index (CHOP): 61.8+ sıkışma/yatay, 38.2- güçlü trend
 * - Lo-MacKinlay Varyans Oranı (VR): <= 0.85 geri dönüşlü (mean-reverting) testere hafızası
 */
export function calcMarketChopProfile(bars, { erPeriod = 30, chopPeriod = 14, memoryLookback = 100 } = {}) {
    const n = Array.isArray(bars) ? bars.length : 0;
    if (n < 32) {
        return {
            ready: false,
            er: null,
            chop: null,
            vr: 1.0,
            memRegime: 'RANDOM',
            memLabel: 'Yetersiz Veri',
            isMeanReverting: false,
            isLowEfficiency: false
        };
    }

    // 1) Kaufman Efficiency Ratio (erPeriod bar)
    const effLen = Math.min(erPeriod, n - 1);
    const netMove = Math.abs(bars[n - 1].close - bars[n - 1 - effLen].close);
    let pathLen = 0;
    for (let i = n - effLen; i < n; i++) {
        pathLen += Math.abs(bars[i].close - bars[i - 1].close);
    }
    const er = pathLen > 1e-9 ? Number((netMove / pathLen).toFixed(3)) : 0;

    // 2) Choppiness Index (chopPeriod bar)
    let chop = 50;
    if (n > chopPeriod + 1) {
        let sumTr = 0;
        let maxH = -Infinity;
        let minL = Infinity;
        for (let i = n - chopPeriod; i < n; i++) {
            const pc = bars[i - 1].close;
            const tr = Math.max(
                bars[i].high - bars[i].low,
                Math.abs(bars[i].high - pc),
                Math.abs(bars[i].low - pc)
            );
            sumTr += tr;
            if (bars[i].high > maxH) maxH = bars[i].high;
            if (bars[i].low < minL) minL = bars[i].low;
        }
        const rng = maxH - minL;
        if (rng > 1e-9 && sumTr > 1e-9) {
            chop = Number(Math.max(0, Math.min(100, (100 * Math.log10(sumTr / rng)) / Math.log10(chopPeriod))).toFixed(1));
        }
    }

    // 3) Piyasa Hafızası (Varyans Oranı)
    const startIdx = Math.max(1, n - memoryLookback);
    const logRets = [];
    for (let i = startIdx; i < n; i++) {
        const prev = bars[i - 1].close;
        const cur = bars[i].close;
        if (prev > 0 && cur > 0) logRets.push(Math.log(cur / prev));
    }
    const mem = calcMarketMemory(logRets, memoryLookback);

    return {
        ready: true,
        er,
        chop,
        vr: mem.vr,
        memRegime: mem.regime,
        memLabel: mem.label,
        isMeanReverting: mem.regime === 'MEAN_REV',
        isLowEfficiency: er < 0.16
    };
}

/**
 * Supertrend (10, 3.0) — Oynaklığa Uyarlı Trend & TP1 Sonrası Kalan %80 Kâr Takip Çizgisi
 * - Yükselişte yeşil destek (bullSeries), düşüşte kırmızı direnç (bearSeries) üretir.
 * - Yön değişimlerinde çirkin çapraz çizgi oluşmaması için boşluk (whitespace) ile ayrılır.
 */
export function calcSupertrend(bars, period = 10, mult = 3.0) {
    const n = Array.isArray(bars) ? bars.length : 0;
    if (n < period + 2) {
        return {
            ready: false,
            period,
            mult,
            dir: new Array(n).fill(0),
            line: new Array(n).fill(null),
            bullSeries: [],
            bearSeries: [],
            segments: [],
            last: { dir: 'neutral', value: null, prevDir: 'neutral', flipped: false }
        };
    }

    const atrArr = calcATR(bars, period);
    const dir = new Array(n).fill(0);
    const line = new Array(n).fill(null);
    const bullSeries = new Array(n);
    const bearSeries = new Array(n);
    const segments = [];
    let activeSeg = null;

    let finalUpper = null;
    let finalLower = null;
    let curDir = 1;

    for (let i = 0; i < n; i++) {
        const b = bars[i];
        const a = atrArr[i];
        if (i < period || !Number.isFinite(a) || a <= 0) {
            bullSeries[i] = { time: b.time };
            bearSeries[i] = { time: b.time };
            activeSeg = null;
            continue;
        }

        const hl2 = (b.high + b.low) / 2;
        const basicUpper = hl2 + mult * a;
        const basicLower = hl2 - mult * a;
        const prevClose = bars[i - 1].close;

        if (finalUpper === null) {
            finalUpper = basicUpper;
            finalLower = basicLower;
            curDir = b.close >= hl2 ? 1 : -1;
        } else {
            // C: yön dönüşü TradingView'deki gibi ÖNCEKİ mumun bandıyla kontrol edilir
            const prevUpper = finalUpper;
            const prevLower = finalLower;
            finalUpper = (basicUpper < finalUpper || prevClose > finalUpper) ? basicUpper : finalUpper;
            finalLower = (basicLower > finalLower || prevClose < finalLower) ? basicLower : finalLower;
            if (curDir === 1 && b.close < prevLower) curDir = -1;
            else if (curDir === -1 && b.close > prevUpper) curDir = 1;
        }

        const val = curDir === 1 ? finalLower : finalUpper;
        const segDir = curDir === 1 ? 'bull' : 'bear';
        dir[i] = curDir;
        line[i] = val;
        if (curDir === 1) {
            bullSeries[i] = { time: b.time, value: val };
            bearSeries[i] = { time: b.time };
        } else {
            bullSeries[i] = { time: b.time };
            bearSeries[i] = { time: b.time, value: val };
        }
        if (!activeSeg || activeSeg.dir !== segDir) {
            activeSeg = { dir: segDir, points: [{ time: b.time, value: val }] };
            segments.push(activeSeg);
        } else {
            activeSeg.points.push({ time: b.time, value: val });
        }
    }

    const lastDirNum = dir[n - 1];
    const prevDirNum = n >= 2 ? dir[n - 2] : 0;
    const toLabel = d => (d === 1 ? 'bull' : d === -1 ? 'bear' : 'neutral');
    const lastDir = toLabel(lastDirNum);
    const prevDir = toLabel(prevDirNum);

    return {
        ready: lastDirNum !== 0 && Number.isFinite(line[n - 1]),
        period,
        mult,
        dir,
        line,
        bullSeries,
        bearSeries,
        segments,
        last: {
            dir: lastDir,
            value: Number.isFinite(line[n - 1]) ? line[n - 1] : null,
            prevDir,
            flipped: lastDirNum !== 0 && prevDirNum !== 0 && lastDirNum !== prevDirNum
        }
    };
}






