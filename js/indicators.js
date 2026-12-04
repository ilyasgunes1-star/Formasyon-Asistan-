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
            if (bars[j].high >= hi) isH = false;
            if (bars[j].low <= lo) isL = false;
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
 * Hacim Profili (POC / VAH / VAL) & Pencereli Kurumsal VWAP
 * Sıfır ek API çağrısı ile görünür fiyat aralığındaki kurumsal hacim duvarlarını hesaplar.
 */
export function calcVolumeProfileAndVWAP(bars, lookback = 120, bins = 24) {
    const n = bars ? bars.length : 0;
    if (n < 15) {
        return {
            hasVolume: false,
            poc: null,
            vah: null,
            val: null,
            pocVolPct: 0,
            lastVwap: null,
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
            vwapSeries: bars.map(b => ({ time: b.time }))
        };
    }

    // 1. Pencereli VWAP (startIdx'ten itibaren kümülatif Typical Price * Hacim / Toplam Hacim)
    const vwapSeries = new Array(n);
    let cumPv = 0;
    let cumV = 0;
    let lastVwap = null;

    for (let i = 0; i < n; i++) {
        const b = bars[i];
        if (i < startIdx) {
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

    // Son lookback penceresinde pivot bazlı OBV uyumsuzluğu
    const { highs, lows } = findPivots(bars, 3);
    const minIdx = Math.max(0, n - lookback);
    const rL = lows.filter(p => p.idx >= minIdx);
    const rH = highs.filter(p => p.idx >= minIdx);

    let bullDiv = null;
    if (rL.length >= 2) {
        const p2 = rL[rL.length - 1];
        if ((n - 1 - p2.idx) <= 28) {
            for (let i = rL.length - 2; i >= Math.max(0, rL.length - 4); i--) {
                const p1 = rL[i];
                if (p2.idx - p1.idx < 5) continue;
                const priceLowerOrEq = p2.price <= p1.price * 1.006;
                const obvHigher = obv[p2.idx] > obv[p1.idx];
                if (priceLowerOrEq && obvHigher) {
                    bullDiv = {
                        dir: 'bull',
                        title: 'OBV Pozitif Uyumsuzluk (Gizli Birikim)',
                        desc: 'Fiyat düşük/yatay dip yaparken OBV hacim akışı yükseldi; kurumsal toplama teyidi.',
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
        if ((n - 1 - p2.idx) <= 28) {
            for (let i = rH.length - 2; i >= Math.max(0, rH.length - 4); i--) {
                const p1 = rH[i];
                if (p2.idx - p1.idx < 5) continue;
                const priceHigherOrEq = p2.price >= p1.price * 0.994;
                const obvLower = obv[p2.idx] < obv[p1.idx];
                if (priceHigherOrEq && obvLower) {
                    bearDiv = {
                        dir: 'bear',
                        title: 'OBV Negatif Uyumsuzluk (Gizli Dağıtım)',
                        desc: 'Fiyat yüksek/yatay tepe yaparken OBV hacim akışı zayıfladı; kurumsal satış baskısı.',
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



