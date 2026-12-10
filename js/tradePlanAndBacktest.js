// =====================================================================
// İŞLEM PLANI (KIRILAN ÇİZGİ + ATR STOP, KIRILIMA SABİT ENTRY/TP1/TP2)
// + MTF / LİDER ENDEKS ANALİZİ
// =====================================================================

import { calcEMA, calcWilderRSI, findPivots, calcSupertrend } from './indicators.js?v=20261210a7';
import { lineValAt } from './patternEngine.js?v=20261210a7';
import { calcBreakoutVolRatio, HYBRID_EXIT_4H_SPEC, MIN_BREAKOUT_VOL_RATIO } from './strategyConfig.js?v=20261210a7';

// TP1 kâr alma (%20) ve TP2 / Supertrend (10,3) taşıma (%80) pozisyon bölüşümü (1.200 piyasa gerçek kod doğrulamalı)
export const TP1_TAKE_PROFIT_WEIGHT = 0.20;
export const RUNNER_POSITION_WEIGHT = 0.80;

export function analyzeMtf(mtfBars, refPrice, upperTf) {
    if (!mtfBars || mtfBars.length < 25) return null;
    const n = mtfBars.length;
    const e50 = calcEMA(mtfBars, 50)[n - 1];
    const e200 = calcEMA(mtfBars, 200)[n - 1];
    const rsi = calcWilderRSI(mtfBars, 14)[n - 1];
    const lastC = mtfBars[n - 1].close;

    let trend = 'NÖTR';
    if (Number.isFinite(e50) && Number.isFinite(e200)) {
        if (lastC > e50 && e50 > e200) trend = 'BOĞA';
        else if (lastC < e50 && e50 < e200) trend = 'AYI';
    } else if (Number.isFinite(e50)) {
        trend = lastC > e50 ? 'BOĞA' : 'AYI';
    }

    const { highs, lows } = findPivots(mtfBars, 4);
    // Destek-direnç polarite dönüşümü: eski kırılan destek direnç, eski kırılan direnç destek olabilir
    const allPivots = [...highs, ...lows].map(x => x.price).filter(Number.isFinite);
    const above = allPivots.filter(p => p > refPrice * 1.005).sort((a, b) => a - b);
    const below = allPivots.filter(p => p < refPrice * 0.995).sort((a, b) => b - a);
    return { upperTf, trend, e50, e200, rsi, nearestRes: above[0] || null, nearestSup: below[0] || null };
}

export function analyzeBenchmark(bars, spec, isSelf) {
    if (!bars || bars.length < 25) return null;
    const n = bars.length;
    const ema50 = calcEMA(bars, 50);
    const ema200 = calcEMA(bars, 200);
    const rsi = calcWilderRSI(bars, 14);
    const lastClose = bars[n - 1].close;
    const prev20 = bars[Math.max(0, n - 21)].close;
    const chg20 = prev20 > 0 ? ((lastClose - prev20) / prev20) * 100 : 0;
    const e50 = ema50[n - 1];
    const e200 = ema200[n - 1];
    const lastRsi = rsi[n - 1];

    let trend = 'NÖTR';
    if (Number.isFinite(e50) && Number.isFinite(e200)) {
        if (lastClose > e50 && e50 > e200 && lastRsi >= 48) trend = 'BOĞA';
        else if (lastClose < e50 && e50 < e200 && lastRsi <= 52) trend = 'AYI';
        else if (lastClose > e50 && chg20 > 1.5) trend = 'BOĞA';
        else if (lastClose < e50 && chg20 < -1.5) trend = 'AYI';
    } else if (Number.isFinite(e50)) {
        trend = lastClose > e50 ? 'BOĞA' : 'AYI';
    }
    return { symbol: spec.symbol, market: spec.market, isSelf, trend, lastRsi, chg20, lastClose };
}

/**
 * Düzeltme 1 & Düzeltme 2:
 * - Kırılım gerçekleşmişse (pat.breakoutIdx !== null):
 *   - ENTRY kırılım mumunun kapanışına (bars[pat.breakoutIdx].close) sabitlenir.
 *   - SL kırılan çizginin kırılım mumundaki değeri (brokenLine) ve kırılım mumunun low/high
 *     değeriyle yapısal anchor oluşturur + 0.5 * atrAtBo (min 0.8 * atrAtBo güvenlik mesafesi).
 *   - TP1 (%61.8) ve TP2 (%100 / Log oranlı) sabit ENTRY üzerinden hesaplanır, canlı fiyatla kaymaz.
 *   - Güncel fiyat (lastClose) ile sabit ENTRY farkına göre canlı durum etiketi üretilir.
 * - Henüz kırılım yoksa (pat.breakoutIdx === null):
 *   - Etiket "BEKLENEN TETİK" olur; ENTRY kırılım eşiğinden (LONG: curRes, SHORT: curSup),
 *     SL ise karşı kenar (curSup / curRes) +/- 0.5 * lastAtr üzerinden hesaplanır.
 */
/**
 * Hedef hesabı (ölçeğe uyumlu: LOG modda oranlar, LIN modda fiyat farkları).
 * Formasyonun kitabi ölçümü (pat.measure, bkz. js/patternRules.js) varsa:
 *  - TP1 = Bulkowski hedefi: (bağlantı fiyatı ya da ENTRY) ± yükseklik × hedefe ulaşma oranı
 *  - TP2 = klasik tam ölçüm: ENTRY ± yükseklik; takozda formasyonun başladığı seviye
 * Ölçüm yoksa eski davranış: TP1 = yüksekliğin %61.8'i, TP2 = %100 (LOG'da en fazla 2.5x oran).
 */
function calcTargets({ entry, dir, initRes, initSup, isLog, measure = null }) {
    const bull = dir === 'bull';
    const hasMeasure = measure && Number.isFinite(measure.height) && measure.height > 0;
    const linH = hasMeasure ? measure.height : Math.abs(initRes - initSup);
    const rawLogRatio = hasMeasure && Number.isFinite(measure.ratio)
        ? Math.max(1.01, measure.ratio)
        : Math.max(1.01, initRes / Math.max(initSup, 1e-9));
    const logRatio = Math.min(rawLogRatio, 2.5);
    const floor = entry * 0.05;
    const project = (base, frac) => {
        if (isLog) return bull ? base * Math.pow(logRatio, frac) : Math.max(floor, base / Math.pow(logRatio, frac));
        return bull ? base + linH * frac : Math.max(floor, base - linH * frac);
    };
    const beyond = (p, ref, eps = 0.003) => (bull ? p > ref * (1 + eps) : p < ref * (1 - eps));

    // TP2: klasik tam ölçüm (takozda başlangıç seviyesi, formasyon yönündeyse)
    let tp2 = project(entry, 1);
    if (hasMeasure && Number.isFinite(measure.level) && measure.level > 0 && beyond(measure.level, entry)) {
        tp2 = measure.level;
    }

    // TP1: Bulkowski hedefi (yükseklik × hedefe ulaşma oranı)
    const meet = hasMeasure && measure.meet ? (bull ? measure.meet.up : measure.meet.down) : null;
    let tp1 = null;
    if (Number.isFinite(meet) && meet > 0) {
        const anchor = bull ? measure.anchorUp : measure.anchorDown;
        const base = Number.isFinite(anchor) && anchor > 0 ? anchor : entry;
        tp1 = project(base, meet);
        // Bağlantı noktası (ör. bayrak dibi) yüzünden hedef girişin gerisinde kalırsa oranı girişe uygula
        if (!beyond(tp1, entry)) tp1 = project(entry, meet);
    }
    if (!Number.isFinite(tp1)) {
        tp1 = isLog
            ? (bull ? entry * Math.pow(tp2 / entry, 0.618) : entry * Math.pow(tp2 / entry, 0.618))
            : entry + (tp2 - entry) * 0.618;
    }
    // TP1 her zaman TP2'den önce gelir
    if (bull ? tp1 > tp2 : tp1 < tp2) {
        const t = tp1;
        tp1 = tp2;
        tp2 = t;
    }
    return { tp1, tp2 };
}

const WIDE_CHANNEL_KEYS = new Set(['asc_channel', 'desc_channel', 'horiz_channel', 'broadening_wedge']);
const TIGHT_CONT_KEYS = new Set(['bull_flag', 'bear_flag', 'bull_pennant', 'bear_pennant']);
const TRIANGLE_APEX_KEYS = new Set(['asc_triangle', 'desc_triangle', 'sym_triangle']);

function calcWickNoiseBonus(bars, endIdx) {
    if (!Array.isArray(bars) || !bars.length) return { bonus: 0, wickAdjusted: false };
    const end = Math.min(bars.length - 1, Math.max(0, endIdx));
    const start = Math.max(0, end - 9);
    let sumRatio = 0;
    let cnt = 0;
    for (let i = start; i <= end; i++) {
        const b = bars[i];
        if (!b) continue;
        const rng = b.high - b.low;
        if (rng <= 1e-9) continue;
        const body = Math.abs(b.close - b.open);
        sumRatio += (rng - body) / rng;
        cnt++;
    }
    if (cnt < 4) return { bonus: 0, wickAdjusted: false };
    const avgWickRatio = sumRatio / cnt;
    if (avgWickRatio >= 0.55) {
        return { bonus: 0.20, wickAdjusted: true };
    }
    return { bonus: 0, wickAdjusted: false };
}

function getPsychRoundStep(price) {
    if (!Number.isFinite(price) || price <= 0) return 0;
    if (price >= 10000) return 1000;
    if (price >= 1000) return 100;
    if (price >= 100) return 10;
    if (price >= 20) return 5;
    if (price >= 5) return 1;
    if (price >= 1) return 0.5;
    if (price >= 0.1) return 0.05;
    return 0.01;
}

/**
 * Psikolojik yuvarlak sayı stop-avı mıknatısından kaçınır:
 * - Long SL yuvarlak sayının hemen üstündeyse (0..0.35×ATR) o duvarın hafif altına kaydırır.
 * - Short SL yuvarlak sayının hemen altındaysa (ör. 3.99 -> 4.00 duvarının hafif üstüne) kaydırır.
 * Risk tavanını (maxAtrCap × ATR) asla aşmaz.
 */
export function avoidRoundNumberMagnet(sl, dir, entry, refAtr, maxAtrCap = 3.0) {
    if (!Number.isFinite(sl) || !Number.isFinite(entry) || !Number.isFinite(refAtr) || refAtr <= 0) {
        return { sl, roundProtected: null };
    }
    const step = getPsychRoundStep(sl);
    if (step <= 0) return { sl, roundProtected: null };
    const nearest = Number((Math.round(sl / step) * step).toFixed(4));
    if (nearest <= 0) return { sl, roundProtected: null };

    if (dir === 'bull') {
        const aboveDist = sl - nearest;
        if (nearest < entry && aboveDist >= 0 && aboveDist <= 0.35 * refAtr) {
            const candidate = nearest - 0.22 * refAtr;
            if (candidate > 0 && (entry - candidate) <= maxAtrCap * refAtr + 1e-9) {
                return { sl: candidate, roundProtected: nearest };
            }
        }
    } else {
        const belowDist = nearest - sl;
        if (nearest > entry && belowDist >= 0 && belowDist <= 0.35 * refAtr) {
            const candidate = nearest + 0.22 * refAtr;
            if ((candidate - entry) <= maxAtrCap * refAtr + 1e-9) {
                return { sl: candidate, roundProtected: nearest };
            }
        }
    }
    return { sl, roundProtected: null };
}

/**
 * Yüksek isabetli yapısal ve oynaklığa duyarlı Stop Loss (SL) hesaplayıcısı (v2.1).
 * Canlı işlem planında (buildTradePlan) kullanılır:
 * 1) Kırılım sonrası: kırılan çizgi (0.75×ATR tampon) + kırılım mumu + son 4 barlık yerel pivot
 *    + formasyona özel yapısal omurga (Bayrak/Flama, Dar Üçgen kırılım anı karşı kenarı, Kulp/Sağ Omuz) korunur.
 * 2) Fitilli/gürültülü piyasalarda otomatik +0.20×ATR fitil koruma tamponu ekler.
 * 3) En az 1.20×ATR (+fitil bonusu) nefes payı bırakır (erken fitil stop avını azaltır), en fazla 3.0×ATR risk tavanı uygular. Kırılım öncesi planda yapısal stop (kulp/omuz altı) korunur;
 *    3.5×ATR'yi aşarsa stop yapının içine çekilmez, slMeta.wideRisk ile işaretlenir (P2).
 * 4) Psikolojik yuvarlak sayıların (4.00, 50, 100 vb.) hemen önüne düşen stopları duvarın arkasına taşır.
 */
export function calcStructuralStopLoss({ bars, pat, dir, entry, refAtr, hasBreakout, isLog }) {
    let brokenLine = null;
    let anchor = null;
    let anchorLabel = hasBreakout ? 'Kırılan Çizgi+ATR' : 'Yapısal+ATR';
    let sl;
    const endIdx = hasBreakout ? pat.breakoutIdx : (bars.length - 1);
    const { bonus: wickBonus, wickAdjusted } = calcWickNoiseBonus(bars, endIdx);
    const minAtrFloor = 1.20 + wickBonus;
    let maxAtrCap = 3.0;

    if (hasBreakout) {
        const boIdx = pat.breakoutIdx;
        const winStart = Math.max(0, boIdx - 4);
        const key = pat.conceptKey || '';

        if (dir === 'bull') {
            brokenLine = lineValAt(pat.u1, pat.u2, boIdx, isLog);
            const clampedBoLow = Math.max(bars[boIdx].low, brokenLine - 1.4 * refAtr);
            let swingLow = clampedBoLow;
            for (let k = winStart; k < boIdx; k++) {
                const lo = bars[k].low;
                if (lo < swingLow && (brokenLine - lo) <= 1.25 * refAtr) swingLow = lo;
            }
            anchor = Math.min(brokenLine, clampedBoLow, swingLow);
            sl = Math.min(
                brokenLine - (0.75 + wickBonus * 0.6) * refAtr,
                clampedBoLow - 0.35 * refAtr,
                swingLow - 0.25 * refAtr
            );

            // Formasyona özel yapısal omurga (Kulp / Sağ Omuz / Bayrak / Dar Üçgen kırılım anı alt kenarı)
            if ((key === 'cup_handle' || key === 'inv_head_shoulders') && pat.l2 && Number.isFinite(pat.l2.price)) {
                const spineSl = pat.l2.price - (0.25 + wickBonus * 0.4) * refAtr;
                if (spineSl < sl && (entry - spineSl) <= 2.6 * refAtr) {
                    sl = spineSl;
                    anchor = Math.min(anchor, pat.l2.price);
                    anchorLabel = key === 'cup_handle' ? 'Kulp Altı' : 'Sağ Omuz Altı';
                }
            } else if (TIGHT_CONT_KEYS.has(key)) {
                const oppAtBo = (pat.l1 && pat.l2) ? lineValAt(pat.l1, pat.l2, boIdx, isLog) : pat.curSup;
                if (Number.isFinite(oppAtBo) && oppAtBo < entry) {
                    const flagSl = oppAtBo - (0.28 + wickBonus * 0.4) * refAtr;
                    if (flagSl < sl && (entry - flagSl) <= 2.4 * refAtr) {
                        sl = flagSl;
                        anchor = Math.min(anchor, oppAtBo);
                        anchorLabel = 'Bayrak Altı';
                    }
                }
            } else if (TRIANGLE_APEX_KEYS.has(key) && pat.l1 && pat.l2) {
                const oppAtBo = lineValAt(pat.l1, pat.l2, boIdx, isLog);
                if (Number.isFinite(oppAtBo) && oppAtBo < entry) {
                    const apexSl = oppAtBo - (0.28 + wickBonus * 0.4) * refAtr;
                    if (apexSl < sl && (entry - apexSl) <= 2.25 * refAtr) {
                        sl = apexSl;
                        anchor = Math.min(anchor, oppAtBo);
                        anchorLabel = 'Üçgen Altı';
                    }
                }
            }

            if (sl > entry - minAtrFloor * refAtr) sl = entry - minAtrFloor * refAtr;
            if (entry - sl > maxAtrCap * refAtr) sl = entry - maxAtrCap * refAtr;
            if (sl <= 0) sl = entry * 0.5;
        } else {
            brokenLine = lineValAt(pat.l1, pat.l2, boIdx, isLog);
            const clampedBoHigh = Math.min(bars[boIdx].high, brokenLine + 1.4 * refAtr);
            let swingHigh = clampedBoHigh;
            for (let k = winStart; k < boIdx; k++) {
                const hi = bars[k].high;
                if (hi > swingHigh && (hi - brokenLine) <= 1.25 * refAtr) swingHigh = hi;
            }
            anchor = Math.max(brokenLine, clampedBoHigh, swingHigh);
            sl = Math.max(
                brokenLine + (0.75 + wickBonus * 0.6) * refAtr,
                clampedBoHigh + 0.35 * refAtr,
                swingHigh + 0.25 * refAtr
            );

            if ((key === 'inv_cup_handle' || key === 'head_shoulders') && pat.u2 && Number.isFinite(pat.u2.price)) {
                const spineSl = pat.u2.price + (0.25 + wickBonus * 0.4) * refAtr;
                if (spineSl > sl && (spineSl - entry) <= 2.6 * refAtr) {
                    sl = spineSl;
                    anchor = Math.max(anchor, pat.u2.price);
                    anchorLabel = key === 'inv_cup_handle' ? 'Ters Kulp Üstü' : 'Sağ Omuz Üstü';
                }
            } else if (TIGHT_CONT_KEYS.has(key)) {
                const oppAtBo = (pat.u1 && pat.u2) ? lineValAt(pat.u1, pat.u2, boIdx, isLog) : pat.curRes;
                if (Number.isFinite(oppAtBo) && oppAtBo > entry) {
                    const flagSl = oppAtBo + (0.28 + wickBonus * 0.4) * refAtr;
                    if (flagSl > sl && (flagSl - entry) <= 2.4 * refAtr) {
                        sl = flagSl;
                        anchor = Math.max(anchor, oppAtBo);
                        anchorLabel = 'Bayrak Üstü';
                    }
                }
            } else if (TRIANGLE_APEX_KEYS.has(key) && pat.u1 && pat.u2) {
                const oppAtBo = lineValAt(pat.u1, pat.u2, boIdx, isLog);
                if (Number.isFinite(oppAtBo) && oppAtBo > entry) {
                    const apexSl = oppAtBo + (0.28 + wickBonus * 0.4) * refAtr;
                    if (apexSl > sl && (apexSl - entry) <= 2.25 * refAtr) {
                        sl = apexSl;
                        anchor = Math.max(anchor, oppAtBo);
                        anchorLabel = 'Üçgen Üstü';
                    }
                }
            }

            if (sl < entry + minAtrFloor * refAtr) sl = entry + minAtrFloor * refAtr;
            if (sl - entry > maxAtrCap * refAtr) sl = entry + maxAtrCap * refAtr;
        }
    } else {
        const isReversal = Boolean(pat.chartShape && pat.chartShape.kind === 'reversal');
        const isWideChannel = WIDE_CHANNEL_KEYS.has(pat.conceptKey);
        maxAtrCap = isWideChannel ? 3.2 : 3.5;

        if (dir === 'bull') {
            if (isReversal) {
                if ((pat.conceptKey === 'cup_handle' || pat.conceptKey === 'inv_head_shoulders') && pat.l2 && Number.isFinite(pat.l2.price)) {
                    anchor = pat.l2.price;
                    anchorLabel = pat.conceptKey === 'cup_handle' ? 'Kulp Altı' : 'Sağ Omuz Altı';
                } else {
                    anchor = pat.initSup;
                    anchorLabel = 'Yapı Dibi';
                }
            } else {
                anchor = pat.curSup;
            }
            sl = anchor - (0.75 + wickBonus) * refAtr;
            if (sl > entry - minAtrFloor * refAtr) sl = entry - minAtrFloor * refAtr;
            if (isWideChannel && (entry - sl) > 3.2 * refAtr) sl = entry - 3.2 * refAtr;
            if (sl <= 0) sl = entry * 0.5;
        } else {
            if (isReversal) {
                if ((pat.conceptKey === 'inv_cup_handle' || pat.conceptKey === 'head_shoulders') && pat.u2 && Number.isFinite(pat.u2.price)) {
                    anchor = pat.u2.price;
                    anchorLabel = pat.conceptKey === 'inv_cup_handle' ? 'Ters Kulp Üstü' : 'Sağ Omuz Üstü';
                } else {
                    anchor = pat.initRes;
                    anchorLabel = 'Yapı Tepesi';
                }
            } else {
                anchor = pat.curRes;
            }
            sl = anchor + (0.75 + wickBonus) * refAtr;
            if (sl < entry + minAtrFloor * refAtr) sl = entry + minAtrFloor * refAtr;
            if (isWideChannel && (sl - entry) > 3.2 * refAtr) sl = entry + 3.2 * refAtr;
        }
    }

    // Psikolojik yuvarlak sayı stop avı koruması
    const roundAdj = avoidRoundNumberMagnet(sl, dir, entry, refAtr, maxAtrCap);
    sl = roundAdj.sl;
    const atrMultiple = refAtr > 0 ? Number((Math.abs(entry - sl) / refAtr).toFixed(2)) : 0;

    return {
        sl,
        anchor,
        brokenLine,
        slMeta: {
            atrMultiple,
            roundProtected: roundAdj.roundProtected,
            wickAdjusted,
            anchorLabel,
            // P2: kırılım öncesi planda yapısal stop risk tavanını aşıyor (stop korunur, plan uyarı gösterir)
            wideRisk: !hasBreakout && refAtr > 0 && Math.abs(entry - sl) > maxAtrCap * refAtr + 1e-9
        }
    };
}

/**
 * P1: Kalan risk/ödül — kırılım girişine göre değil, güncel fiyattan ölçülür (yalnız canlı gösterim/takip için;
 * sinyal geri testi gerçek dolum fiyatıyla ölçtüğü için kullanmaz). Fiyat stop veya TP1'i aşmışsa null.
 */
export function calcRemainingRR({ dir, price, sl, tp1, tp2 }) {
    if (![price, sl, tp1, tp2].every(Number.isFinite)) return null;
    const bull = dir === 'bull';
    const risk = bull ? price - sl : sl - price;
    const rew1 = bull ? tp1 - price : price - tp1;
    const rew2 = bull ? tp2 - price : price - tp2;
    if (!(risk > 0) || !(rew1 > 0)) return null;
    const rr1 = rew1 / risk;
    const rr2 = Math.max(0, rew2) / risk;
    return { rr1, rr2, lowRr1: rr1 < 1.05, lowRR: rr2 < 1.50 || rr1 < 1.05 };
}

export function buildTradePlan({
    bars,
    pat,
    dir,
    atrArr,
    lastAtr,
    scaleMode = 'log',
    mtfData = null,
    useMtfWalls = true,
    supertrend = null,
    tf = '1d',
    hybridExitMode = false
}) {
    if (!bars || !bars.length || !pat || !dir) return null;

    const n = bars.length;
    const isLog = scaleMode === 'log';
    const lastClose = bars[n - 1].close;
    const hasBreakout = pat.breakoutIdx !== null && pat.breakoutIdx >= 0 && pat.breakoutIdx < n;

    let entry;
    let refAtr;
    let tp1;
    let tp2;
    let mtfCapped = false;

    if (hasBreakout) {
        const boIdx = pat.breakoutIdx;
        entry = bars[boIdx].close;
        refAtr = (atrArr && Number.isFinite(atrArr[boIdx]) && atrArr[boIdx] > 0)
            ? atrArr[boIdx]
            : (Number.isFinite(lastAtr) && lastAtr > 0 ? lastAtr : entry * 0.02);
    } else {
        // Sıkışma aşaması: Beklenen Tetik üzerinden hesaplama
        entry = dir === 'bull' ? pat.curRes : pat.curSup;
        refAtr = (Number.isFinite(lastAtr) && lastAtr > 0) ? lastAtr : (lastClose * 0.02);
    }

    const { sl, anchor, brokenLine, slMeta } = calcStructuralStopLoss({
        bars,
        pat,
        dir,
        entry,
        refAtr,
        hasBreakout,
        isLog
    });

    // Sabit ENTRY (veya Beklenen Tetik) üzerinden ölçeğe uyumlu TP1 (%61.8) ve TP2 (%100)
    const rawTargets = calcTargets({
        entry,
        dir,
        initRes: pat.initRes,
        initSup: pat.initSup,
        isLog,
        // Formasyona özel ölçüm (takozda başlangıca dönüş, bayrakta direk) yalnız formasyonun
        // kendi yönündeki işlemde geçerlidir; ters yönde klasik yükseklik ölçümü kullanılır.
        measure: pat.measure && (!pat.measureDir || pat.measureDir === dir) ? pat.measure : null
    });
    tp1 = rawTargets.tp1;
    tp2 = rawTargets.tp2;
    let mtfWallBlocked = false;

    if (dir === 'bull') {
        if (useMtfWalls && mtfData && mtfData.nearestRes) {
            const wall = mtfData.nearestRes * 0.996;
            if (wall > entry * 1.005 && wall < rawTargets.tp1) {
                mtfWallBlocked = true;
            }
            if (wall > entry * 1.005 && wall < tp2) {
                tp2 = wall;
                mtfCapped = true;
            }
            if (wall > entry * 1.005 && wall < tp1) {
                tp1 = wall;
                mtfCapped = true;
            }
        }
    } else {
        if (useMtfWalls && mtfData && mtfData.nearestSup) {
            const wall = mtfData.nearestSup * 1.004;
            if (wall < entry * 0.995 && wall > rawTargets.tp1) {
                mtfWallBlocked = true;
            }
            if (wall < entry * 0.995 && wall > tp2) {
                tp2 = wall;
                mtfCapped = true;
            }
            if (wall < entry * 0.995 && wall > tp1) {
                tp1 = wall;
                mtfCapped = true;
            }
        }
    }

    const risk = Math.max(Math.abs(entry - sl), 1e-9);
    const rr1 = Math.abs(tp1 - entry) / risk;
    const rr2 = Math.abs(tp2 - entry) / risk;

    // Canlı fiyat vs Sabit Giriş durum etiketi (Düzeltme 2 + Kronolojik SL/TP sırası)
    let priceStatus;
    if (hasBreakout) {
        const boIdx = pat.breakoutIdx;
        let hitSlBeforeTp = false;
        let hitTp1 = false;
        let hitTp1Be = false;
        let hitTp2 = false;

        if (boIdx < n - 1) {
            for (let i = boIdx + 1; i < n; i++) {
                const b = bars[i];
                const slTouch = dir === 'bull' ? (b.low <= sl) : (b.high >= sl);
                const tp1Touch = dir === 'bull' ? (b.high >= tp1) : (b.low <= tp1);
                const tp2Touch = dir === 'bull' ? (b.high >= tp2) : (b.low <= tp2);

                // TP1 henüz görülmeden SL temas ederse (aynı mumda bile muhafazakâr olarak) işlem stopla kapanmış sayılır
                if (!hitTp1 && slTouch) {
                    hitSlBeforeTp = true;
                    break;
                }
                if (hitTp1) {
                    // TP1 görüldükten sonraki mumlarda TP2 görülmeden fiyat entry'ye dönerse başabaş kapanış sayılır
                    const beTouch = dir === 'bull' ? (b.low <= entry) : (b.high >= entry);
                    if (beTouch) {
                        hitTp1Be = true;
                        break;
                    }
                    if (tp2Touch) {
                        hitTp2 = true;
                        break;
                    }
                } else {
                    if (tp2Touch) {
                        hitTp1 = true;
                        hitTp2 = true;
                        break;
                    }
                    if (tp1Touch) {
                        hitTp1 = true;
                    }
                }
            }
        } else {
            // Kırılım son mumda gerçekleştiyse son kapanışa göre değerlendir
            if (dir === 'bull' ? (lastClose <= sl) : (lastClose >= sl)) {
                hitSlBeforeTp = true;
            } else if (dir === 'bull' ? (lastClose >= tp2) : (lastClose <= tp2)) {
                hitTp1 = true;
                hitTp2 = true;
            } else if (dir === 'bull' ? (lastClose >= tp1) : (lastClose <= tp1)) {
                hitTp1 = true;
            }
        }

        const rawDiffPct = ((lastClose - entry) / Math.max(entry, 1e-9)) * 100;
        const favMovePct = dir === 'bull' ? rawDiffPct : -rawDiffPct;
        const tp1Dist = Math.abs(tp1 - entry);
        const favDist = dir === 'bull' ? (lastClose - entry) : (entry - lastClose);
        const progressToTp1 = tp1Dist > 0 ? favDist / tp1Dist : 0;

        if (hitSlBeforeTp) {
            priceStatus = {
                code: 'sl_zone',
                tone: 'rose',
                text: `Stop Seviyesi İhlal Edildi (${rawDiffPct >= 0 ? '+' : ''}${rawDiffPct.toFixed(2)}%)`,
                diffPct: rawDiffPct,
                progressPct: Math.round(progressToTp1 * 100)
            };
        } else if (hitTp2) {
            priceStatus = {
                code: 'tp2_hit',
                tone: 'purple',
                text: 'TP2 Görüldü',
                diffPct: rawDiffPct,
                progressPct: Math.round(progressToTp1 * 100)
            };
        } else if (hitTp1Be) {
            priceStatus = {
                code: 'tp1_be',
                tone: 'slate',
                text: 'TP1 Sonrası Başabaş Kapanış',
                diffPct: rawDiffPct,
                progressPct: Math.round(progressToTp1 * 100)
            };
        } else if (hitTp1) {
            priceStatus = {
                code: 'tp1_hit',
                tone: 'emerald',
                text: 'TP1 Görüldü',
                diffPct: rawDiffPct,
                progressPct: Math.round(progressToTp1 * 100)
            };
        } else if (pat.isExhaustionBreakout) {
            priceStatus = {
                code: 'late_entry',
                tone: 'amber',
                text: 'Tükeniş Kırılımı — Tek mumda aşırı uzadı, Retest bekle',
                diffPct: rawDiffPct,
                progressPct: Math.round(progressToTp1 * 100)
            };
        } else if (progressToTp1 > 0.40) {
            priceStatus = {
                code: 'late_entry',
                tone: 'amber',
                text: `Geç Giriş — Fiyat kırılımdan %${Math.abs(favMovePct).toFixed(2)} ileride, Retest bekle`,
                diffPct: rawDiffPct,
                progressPct: Math.round(progressToTp1 * 100)
            };
        } else {
            priceStatus = {
                code: 'entry_retest',
                tone: 'sky',
                text: 'Giriş / Retest Bölgesinde',
                diffPct: rawDiffPct,
                progressPct: Math.round(progressToTp1 * 100)
            };
        }
    } else {
        const triggerDistPct = ((entry - lastClose) / Math.max(lastClose, 1e-9)) * 100;
        priceStatus = {
            code: 'awaiting_breakout',
            tone: 'slate',
            text: `Kırılım Bekleniyor (Tetik: ${triggerDistPct >= 0 ? '+' : ''}${triggerDistPct.toFixed(2)}%)`,
            diffPct: triggerDistPct,
            progressPct: 0
        };
    }

    // P1: girişe hâlâ uygun durumlarda güncel fiyattan kalan R:R (priceStatus kodu değişmez → geri test etkilenmez)
    const liveRemaining = (hasBreakout && priceStatus && (priceStatus.code === 'entry_retest' || priceStatus.code === 'late_entry'))
        ? calcRemainingRR({ dir, price: lastClose, sl, tp1, tp2 })
        : null;

    // TP1 Sonrası Kalan %80 Kâr Takip Seviyesi (P4: bölüşüm %20 TP1 / %80 takip) — Supertrend (10, 3) + Başabaş Tabanı
    const stObj = (supertrend && supertrend.ready) ? supertrend : (bars.length >= 15 ? calcSupertrend(bars, 10, 3.0) : null);
    let trailingRunner = null;
    if (stObj && stObj.ready && stObj.last && Number.isFinite(stObj.last.value)) {
        const stLine = stObj.last.value;
        const stDir = stObj.last.dir;
        const aligned = stDir === dir;
        const activeStop = dir === 'bull'
            ? (aligned ? Math.max(entry, stLine) : entry)
            : (aligned ? Math.min(entry, stLine) : entry);
        const aboveBreakeven = dir === 'bull'
            ? activeStop > entry * 1.0005
            : activeStop < entry * 0.9995;
        const lockedR = risk > 0
            ? Number((((dir === 'bull' ? (activeStop - entry) : (entry - activeStop)) / risk)).toFixed(2))
            : 0;
        const tp1Reached = Boolean(priceStatus && (priceStatus.code === 'tp1_hit' || priceStatus.code === 'tp2_hit'));
        trailingRunner = {
            method: 'Supertrend (10, 3)',
            ready: true,
            stLine,
            stDir,
            aligned,
            activeStop,
            aboveBreakeven,
            lockedR: Math.max(0, lockedR),
            tp1Reached,
            flippedAgainst: Boolean(stDir !== 'neutral' && stDir !== dir)
        };
    }

    const sigIdx = hasBreakout ? pat.breakoutIdx : (n - 1);
    const volInfo = calcBreakoutVolRatio(bars, sigIdx, 20);
    const normTf = String(tf || '1d').toLowerCase().trim();
    const riskDist = Math.abs(entry - sl);
    const partial2RPrice = dir === 'bull' ? (entry + 2 * riskDist) : (entry - 2 * riskDist);
    const hybridExit = normTf === '4h' ? {
        enabled: Boolean(hybridExitMode),
        code: HYBRID_EXIT_4H_SPEC.code,
        partialR: HYBRID_EXIT_4H_SPEC.partialR,
        partialPct: HYBRID_EXIT_4H_SPEC.partialPct,
        runnerPct: HYBRID_EXIT_4H_SPEC.runnerPct,
        partialTargetPrice: partial2RPrice,
        breakevenPrice: entry,
        supertrendPeriod: HYBRID_EXIT_4H_SPEC.supertrendPeriod,
        supertrendMult: HYBRID_EXIT_4H_SPEC.supertrendMult,
        label: HYBRID_EXIT_4H_SPEC.label
    } : null;

    return {
        dir,
        hasBreakout,
        breakoutIdx: hasBreakout ? pat.breakoutIdx : null,
        entryLabel: hasBreakout ? 'GİRİŞ (ENTRY)' : 'BEKLENEN TETİK',
        entryLineTitle: hasBreakout ? 'GİRİŞ' : 'BEKLENEN TETİK',
        entry,
        lastClose,
        refAtr,
        brokenLine,
        anchor,
        sl,
        slMeta,
        tp1,
        tp2,
        rr1,
        rr2,
        mtfCapped,
        mtfWallBlocked,
        lowRr1: rr1 < 1.05,
        lowRR: rr2 < 1.50 || rr1 < 1.05,
        liveRr1: liveRemaining ? liveRemaining.rr1 : null,
        liveRr2: liveRemaining ? liveRemaining.rr2 : null,
        liveLowRR: Boolean(liveRemaining && liveRemaining.lowRR && !(rr2 < 1.50 || rr1 < 1.05)),
        slPct: ((sl - entry) / Math.max(entry, 1e-9)) * 100,
        tp1Pct: ((tp1 - entry) / Math.max(entry, 1e-9)) * 100,
        tp2Pct: ((tp2 - entry) / Math.max(entry, 1e-9)) * 100,
        volRatio: volInfo.volRatio,
        volRatioReady: volInfo.ready,
        volRatioPasses: volInfo.volRatio >= MIN_BREAKOUT_VOL_RATIO,
        hybridExit,
        priceStatus,
        trailingRunner
    };
}

/**
 * Pozisyon Boyutu & TP1 (%20) / Runner (%80) / Breakeven Planı Hesaplayıcı
 * - mode: 'budget' -> Girilen tutar doğrudan bu pozisyon için ayrılan bütçedir (Adet = Bütçe / Giriş, Stop Riski = Adet * |Giriş - SL|)
 * - mode: 'equity' -> Girilen tutar toplam kasadır (Risk = Kasa * R%, Adet = Risk / |Giriş - SL|)
 */
/** Arayüzdeki boyutlama modu → calcPositionSizing modu ('equity' = Kasa, aksi hâlde 'budget' = Bütçe) (A1) */
export function sizingModeOf(uiMode) {
    return uiMode === 'equity' ? 'equity' : 'budget';
}

export function calcPositionSizing({ equity, riskPct, entry, sl, tp1, tp2, dir, mode = 'equity' }) {
    const eq = Number(equity);
    const rp = Number(riskPct);
    const isBudgetMode = mode === 'budget';
    if (!Number.isFinite(eq) || eq <= 0) return null;
    if (!isBudgetMode && (!Number.isFinite(rp) || rp <= 0)) return null;
    if (!Number.isFinite(entry) || !Number.isFinite(sl) || entry <= 0) return null;

    const stopDist = Math.abs(entry - sl);
    if (stopDist <= 1e-9) return null;

    let clampedRiskPct;
    let riskAmount;
    let qty;
    let positionValue;
    let capitalUsagePct;

    if (isBudgetMode) {
        qty = eq / entry;
        positionValue = eq;
        riskAmount = qty * stopDist;
        clampedRiskPct = Number(((stopDist / entry) * 100).toFixed(2));
        capitalUsagePct = 100;
    } else {
        clampedRiskPct = Math.max(0.1, Math.min(25, rp));
        riskAmount = eq * (clampedRiskPct / 100);
        qty = riskAmount / stopDist;
        positionValue = qty * entry;
        capitalUsagePct = (positionValue / eq) * 100;
    }

    const tp1Dist = Number.isFinite(tp1) ? Math.abs(tp1 - entry) : 0;
    const tp2Dist = Number.isFinite(tp2) ? Math.abs(tp2 - entry) : 0;
    const tp1Profit = qty * tp1Dist;
    const tp2Profit = qty * tp2Dist;

    // Geriye uyumlu %50/%50 alanları + Aday 2 (%20 TP1 kâr al / %80 Runner) alanları
    const halfQty = qty / 2;
    const tp1HalfProfit = halfQty * tp1Dist;
    const tp2HalfProfit = halfQty * tp2Dist;
    const splitTotalProfit = tp1HalfProfit + tp2HalfProfit;

    const tp1SplitQty = qty * TP1_TAKE_PROFIT_WEIGHT;
    const runnerQty = qty * RUNNER_POSITION_WEIGHT;
    const tp1SplitProfit = tp1SplitQty * tp1Dist;
    const runnerTp2Profit = runnerQty * tp2Dist;
    const runnerSplitTotalProfit = tp1SplitProfit + runnerTp2Profit;

    return {
        mode: isBudgetMode ? 'budget' : 'equity',
        dir: dir || 'bull',
        equity: eq,
        riskPct: clampedRiskPct,
        riskAmount,
        stopDist,
        qty,
        halfQty,
        tp1SplitQty,
        runnerQty,
        positionValue,
        capitalUsagePct,
        tp1Profit,
        tp2Profit,
        tp1HalfProfit,
        tp2HalfProfit,
        splitTotalProfit,
        tp1SplitProfit,
        runnerTp2Profit,
        runnerSplitTotalProfit,
        breakevenSl: entry
    };
}

/**
 * Risk Ölçekleme Önerisi: risk her zaman kullanıcının girdiği sabit yüzdedir.
 * Tek istisna MTF Ters Freni: üst zaman dilimi trendi işlem yönüne tersken (mtfMod < 0) 0.65R önerilir.
 * Not: Oynaklık farkı stop mesafesi (ATR) üzerinden adet hesabına zaten yansıdığı için ek ATR% freni uygulanmaz.
 */
export function calcAdaptiveRiskSuggestion({
    baseRiskPct = 1,
    lastClose = null,
    lastAtr = null,
    mtfMod = 0
} = {}) {
    const base = Number.isFinite(Number(baseRiskPct)) && Number(baseRiskPct) > 0 ? Number(baseRiskPct) : 1;
    const closePx = Number(lastClose);
    const atrVal = Number(lastAtr);
    const atrPct = (Number.isFinite(closePx) && closePx > 0 && Number.isFinite(atrVal) && atrVal > 0)
        ? Number(((atrVal / closePx) * 100).toFixed(2))
        : null;
    const mtfBrake = Boolean(Number(mtfMod) < 0);
    const multiplier = mtfBrake ? 0.65 : 1.0;
    const suggestedRiskPct = Number((base * multiplier).toFixed(2));

    let badgeLabel = '1.0R Standart';
    let reasonTr = 'Üst vade çelişkisi yok — temel risk yüzdeniz uygulanır.';
    let tone = 'slate';
    if (mtfBrake) {
        badgeLabel = '0.65R MTF Ters Freni';
        reasonTr = 'Üst zaman dilimi (MTF) işlem yönüne ters — %65 temkinli riskle işlem önerilir.';
        tone = 'amber';
    }

    return {
        baseRiskPct: base,
        multiplier,
        suggestedRiskPct,
        atrPct,
        mtfBrake,
        badgeLabel,
        reasonTr,
        tone
    };
}

/**
 * Sinyal Günlüğü (Trade Journal) kayıtlarını canlı fiyata göre günceller
 */
export function evaluateJournalEntry(item, latestPrice, highPrice = null, lowPrice = null, openPrice = null, feePct = 0.0015) {
    if (!item || !Number.isFinite(latestPrice)) return item;
    // Daha önce kapanmış kayıtların realizedR değerlerine geriye dönük dokunma
    if (item.status === 'TP2' || item.status === 'SL' || item.status === 'CLOSED' || item.status === 'CANCELLED') {
        return { ...item, lastPrice: latestPrice };
    }
    // Beklenen tetik (G2): emir henüz dolmadı. Tetik görülürse aynı mumla OPEN olarak değerlendirmeye devam
    // edilir (aynı mumda SL de varsa muhafazakâr olarak SL); tetik görülmeden SL bölgesine inilirse İPTAL.
    if (item.status === 'PENDING') {
        const e0 = Number(item.entry);
        const s0 = Number(item.sl);
        const hiP = Number.isFinite(highPrice) ? Math.max(highPrice, latestPrice) : latestPrice;
        const loP = Number.isFinite(lowPrice) ? Math.min(lowPrice, latestPrice) : latestPrice;
        const triggered = item.dir === 'bull' ? hiP >= e0 : loP <= e0;
        if (!triggered) {
            const slZone = item.dir === 'bull' ? loP <= s0 : hiP >= s0;
            return {
                ...item,
                status: slZone ? 'CANCELLED' : 'PENDING',
                hitTp1: false,
                realizedR: null,
                lastPrice: latestPrice,
                liveR: 0,
                updatedAt: Date.now()
            };
        }
        return evaluateJournalEntry({ ...item, status: 'OPEN' }, latestPrice, highPrice, lowPrice, null, feePct);
    }

    const entry = Number(item.entry);
    const sl = Number(item.sl);
    const tp1 = Number(item.tp1);
    const tp2 = Number(item.tp2);
    const risk = Math.max(Math.abs(entry - sl), 1e-9);
    const rr1 = Math.abs(tp1 - entry) / risk;
    const rr2 = Math.abs(tp2 - entry) / risk;
    const hi = Number.isFinite(highPrice) ? Math.max(highPrice, latestPrice) : latestPrice;
    const lo = Number.isFinite(lowPrice) ? Math.min(lowPrice, latestPrice) : latestPrice;
    const op = Number.isFinite(openPrice) ? openPrice : null;
    const feeR = feePct > 0 ? ((entry * feePct) / risk) : 0;

    let status = item.status || 'OPEN';
    let hitTp1 = Boolean(item.hitTp1 || status === 'TP1');
    let realizedR = Number.isFinite(item.realizedR) ? item.realizedR : null;

    if (item.dir === 'bull') {
        if (!hitTp1) {
            if (lo <= sl) {
                const gapLoss = (op !== null && op < sl)
                    ? Math.min(2.5, Math.abs(entry - op) / risk)
                    : 1.0;
                status = 'SL';
                realizedR = Number((-gapLoss - feeR).toFixed(2));
            } else if (hi >= tp2) {
                hitTp1 = true;
                status = 'TP2';
                realizedR = Number((TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2 - feeR).toFixed(2));
            } else if (hi >= tp1) {
                // TP1 bu mumda yeni görüldü; aynı mumun alt fitili yüzünden BE tetikleme
                hitTp1 = true;
                status = 'TP1';
            }
        } else {
            // TP1 sonrası muhafazakâr kural: Aynı mumda hem başabaş hem TP2 değerse başabaş (CLOSED) yazılır
            if (lo <= entry) {
                status = 'CLOSED';
                realizedR = Number((TP1_TAKE_PROFIT_WEIGHT * rr1 - feeR).toFixed(2));
            } else if (hi >= tp2) {
                status = 'TP2';
                realizedR = Number((TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2 - feeR).toFixed(2));
            }
        }
    } else {
        if (!hitTp1) {
            if (hi >= sl) {
                const gapLoss = (op !== null && op > sl)
                    ? Math.min(2.5, Math.abs(op - entry) / risk)
                    : 1.0;
                status = 'SL';
                realizedR = Number((-gapLoss - feeR).toFixed(2));
            } else if (lo <= tp2) {
                hitTp1 = true;
                status = 'TP2';
                realizedR = Number((TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2 - feeR).toFixed(2));
            } else if (lo <= tp1) {
                hitTp1 = true;
                status = 'TP1';
            }
        } else {
            if (hi >= entry) {
                status = 'CLOSED';
                realizedR = Number((TP1_TAKE_PROFIT_WEIGHT * rr1 - feeR).toFixed(2));
            } else if (lo <= tp2) {
                status = 'TP2';
                realizedR = Number((TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2 - feeR).toFixed(2));
            }
        }
    }

    const curRawR = item.dir === 'bull'
        ? ((latestPrice - entry) / risk)
        : ((entry - latestPrice) / risk);
    // TP1 sonrası %20 kilitlendiği için canlı R ağırlıklı (%20 TP1 + %80 kalan) hesaplanır
    const liveR = status === 'TP1'
        ? Number((TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * Math.max(0, curRawR)).toFixed(2))
        : Number(curRawR.toFixed(2));

    return {
        ...item,
        status,
        hitTp1,
        lastPrice: latestPrice,
        liveR,
        realizedR,
        updatedAt: Date.now()
    };
}

/**
 * Günlük kaydını takip anından itibaren mevcut mumlar üzerinde BAŞTAN değerlendirir (G1/G3).
 * - Her çağrıda aynı sonuç üretilir: canlı (kapanmamış) mum tekrar gelse de TP1 mumu başabaşa çevrilmez,
 *   TP1 mumu geri testle aynı sırayla (önce SL, sonra TP2/TP1) bütün olarak ele alınır.
 * - Takibin başladığı mum: yalnız takip anındaki yüksek/düşüğün ÖTESİNE geçen hareket sayılır
 *   (trackBarTime/High/Low). Bu bilgi yoksa (eski kayıt) o mumdan yalnız kapanış kullanılır.
 * - Kapanmış kayıtlar değişmez; elimizdeki mumlar kaydın bilinen TP1 durumunu açıklamıyorsa (ör. başka
 *   cihazda daha uzun veriyle TP1 görülmüş) TP1 geri alınmaz, son kapanışla güncellenir.
 */
export function replayJournalEntry(item, bars, tfSec = null) {
    if (!item || !Array.isArray(bars) || !bars.length) return item;
    if (!isJournalActiveStatus(item.status)) return item;
    const tfS = Number(tfSec) > 0 ? Number(tfSec) : (JOURNAL_TF_SECONDS[item.tf || '1d'] || 86400);
    const createdSec = Math.floor(Number(item.createdAt || 0) / 1000);
    const sorted = bars.filter(b => b && Number.isFinite(Number(b.time)) && Number.isFinite(Number(b.close)))
        .slice().sort((a, b) => Number(a.time) - Number(b.time));
    const seq = sorted.filter(b => Number(b.time) + tfS > createdSec);
    const lastBar = sorted[sorted.length - 1];
    if (!seq.length) {
        return lastBar ? evaluateJournalEntry(item, Number(lastBar.close)) : item;
    }

    const trackTime = Number(item.trackBarTime);
    const trackHi = Number(item.trackBarHigh);
    const trackLo = Number(item.trackBarLow);
    const startStatus = item.pendingTrigger ? 'PENDING' : 'OPEN';
    let acc = { ...item, status: startStatus, hitTp1: false, realizedR: null };
    delete acc.exitReason;
    const nowSec = Date.now() / 1000;
    let fillPos = startStatus === 'PENDING' ? -1 : 0;
    for (let k = 0; k < seq.length; k++) {
        const b = seq[k];
        const t = Number(b.time);
        const close = Number(b.close);
        if (t <= createdSec) {
            // Takibin başladığı mum
            const known = t === trackTime && Number.isFinite(trackHi) && Number.isFinite(trackLo);
            const hi = known && Number(b.high) > trackHi ? Number(b.high) : null;
            const lo = known && Number(b.low) < trackLo ? Number(b.low) : null;
            acc = evaluateJournalEntry(acc, close, hi, lo, null);
        } else {
            acc = evaluateJournalEntry(acc, close, Number(b.high), Number(b.low), Number(b.open));
        }
        if (acc.status === 'TP2' || acc.status === 'SL' || acc.status === 'CLOSED' || acc.status === 'CANCELLED') break;
        if (fillPos < 0 && acc.status !== 'PENDING') fillPos = k;
        // Zaman aşımı (G4): geri testteki gibi dolum mumundan itibaren 45 mum içinde sonuçlanmayan işlem,
        // pencerenin son (kapanmış) mumunun kapanışından kapatılır; TP1 alınmışsa TP1 payıyla.
        if (fillPos >= 0 && k >= fillPos + JOURNAL_TIMEOUT_BARS && t + tfS <= nowSec) {
            acc = closeJournalOnTimeout(acc, close);
            break;
        }
    }

    // Elimizdeki mumlar kaydın bilinen ilerlemesini açıklamıyorsa (başka cihazda daha uzun veri) geri alma
    if (item.status === 'OPEN' && acc.status === 'PENDING') {
        return evaluateJournalEntry(item, Number(lastBar.close));
    }
    const knownTp1 = Boolean(item.hitTp1 || item.status === 'TP1');
    if (knownTp1 && acc.status === 'OPEN') {
        return evaluateJournalEntry(item, Number(lastBar.close));
    }
    return acc;
}

/** Geri testle aynı zaman aşımı penceresi (dolum mumu + 45 mum) */
export const JOURNAL_TIMEOUT_BARS = 45;

function closeJournalOnTimeout(acc, closePx, feePct = 0.0015) {
    const entry = Number(acc.entry);
    const risk = Math.max(Math.abs(entry - Number(acc.sl)), 1e-9);
    const rr1 = Math.abs(Number(acc.tp1) - entry) / risk;
    const feeR = feePct > 0 ? (entry * feePct) / risk : 0;
    const rawR = acc.hitTp1
        ? TP1_TAKE_PROFIT_WEIGHT * rr1
        : (acc.dir === 'bull' ? (closePx - entry) / risk : (entry - closePx) / risk);
    return {
        ...acc,
        status: 'CLOSED',
        exitReason: 'timeout',
        realizedR: Number((rawR - feeR).toFixed(2)),
        lastPrice: closePx,
        updatedAt: Date.now()
    };
}

/**
 * Plan durumu artık takibe uygun değilse nedenini döndürür (G4): kurulum zaten sonuçlanmış (SL bölgesi,
 * TP1/TP2 görülmüş, TP1 sonrası başabaş) ya da giriş geç (fiyat kırılımdan uzaklaşmış). Aksi hâlde null.
 */
export function journalTrackBlockReason(plan) {
    const code = plan && plan.priceStatus ? plan.priceStatus.code : null;
    if (code === 'sl_zone') return 'Bu kurulumda stop seviyesi zaten ihlal edildi; takibe alınamaz.';
    if (code === 'tp2_hit') return 'Bu kurulum TP2 ile zaten sonuçlandı; takibe alınamaz.';
    if (code === 'tp1_be') return 'Bu kurulum TP1 sonrası başabaşla zaten kapandı; takibe alınamaz.';
    if (code === 'tp1_hit') return 'Bu kurulumda TP1 zaten görüldü; geçmiş girişle takip sonucu şişirir.';
    if (code === 'late_entry') return 'Geç giriş: fiyat kırılımdan uzaklaştı. Retest bekleyin; fiyat girişe dönünce takibe alın.';
    if (plan && plan.liveLowRR) {
        const rrTxt = Number.isFinite(plan.liveRr1) ? ` (TP1 1:${plan.liveRr1.toFixed(2)})` : '';
        return `Kalan R:R düşük${rrTxt}: fiyat girişten uzaklaştı. Retest bekleyin; fiyat girişe dönünce takibe alın.`;
    }
    return null;
}

/** Günlük kaydı hâlâ izleniyor mu? (PENDING: tetik bekleniyor, OPEN: açık, TP1: kısmi kâr alındı) */
export function isJournalActiveStatus(status) {
    return status === 'OPEN' || status === 'TP1' || status === 'PENDING';
}

const JOURNAL_TF_SECONDS = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800 };

/**
 * Sinyal Günlüğü özet performans karnesi
 */
/**
 * Aynı işlem kurulumunun hâlâ açık (OPEN / TP1) bir günlük kaydı var mı?
 * Sembol, vade, yön ve formasyon aynı; giriş ve stop seviyeleri %0,1 tolerans içinde
 * eşitse aynı kurulum sayılır. Kapanmış (TP2 / SL / CLOSED) kayıtlar yeniden takibe
 * almayı engellemez.
 * @returns {object|null} Eşleşen açık kayıt veya null
 */
export function findOpenDuplicateJournalEntry(journal, candidate, tolerancePct = 0.001) {
    if (!Array.isArray(journal) || !candidate) return null;
    const norm = v => String(v == null ? '' : v).toUpperCase().trim();
    const near = (a, b) => {
        const x = Number(a);
        const y = Number(b);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        return Math.abs(x - y) <= Math.max(Math.abs(x), Math.abs(y)) * tolerancePct;
    };
    return journal.find(item => item
        && isJournalActiveStatus(item.status)
        && norm(item.symbol) === norm(candidate.symbol)
        && norm(item.tf) === norm(candidate.tf)
        && item.dir === candidate.dir
        && norm(item.patName) === norm(candidate.patName)
        && near(item.entry, candidate.entry)
        && near(item.sl, candidate.sl)) || null;
}

export function calcJournalSummary(entries, archive = null) {
    const list = Array.isArray(entries) ? entries : [];
    let open = 0;
    let pending = 0;
    let cancelled = 0;
    let wins = 0;
    let losses = 0;
    let realizedNetR = 0;
    let openUnrealizedR = 0;

    for (const e of list) {
        if (e.status === 'CANCELLED') {
            // Emir hiç dolmadı: isabet ve net R hesabına girmez
            cancelled++;
            continue;
        }
        if (e.status === 'PENDING') {
            open++;
            pending++;
            continue;
        }
        if (e.status === 'TP2' || (e.status === 'CLOSED' && (e.realizedR || 0) > 0)) {
            wins++;
            realizedNetR += Number(e.realizedR || 0);
        } else if (e.status === 'SL' || (e.status === 'CLOSED' && (e.realizedR || 0) <= 0)) {
            losses++;
            realizedNetR += Number(e.realizedR !== null && e.realizedR !== undefined ? e.realizedR : -1);
        } else {
            open++;
            if (e.status === 'TP1' || e.status === 'OPEN') {
                const r = Number.isFinite(e.liveR) ? e.liveR : 0;
                openUnrealizedR += r;
            }
        }
    }

    // Sınırdan düşmüş kapanmış kayıtların arşiv özeti (G4)
    const archived = archive ? (Number(archive.wins) || 0) + (Number(archive.losses) || 0) : 0;
    if (archive) {
        wins += Number(archive.wins) || 0;
        losses += Number(archive.losses) || 0;
        realizedNetR += Number(archive.netR) || 0;
    }
    const closed = wins + losses;
    const winRate = closed > 0 ? Math.round((wins / closed) * 100) : 0;
    const cleanRealized = Number(realizedNetR.toFixed(2));
    const cleanOpen = Number(openUnrealizedR.toFixed(2));

    return {
        total: list.length,
        open,
        pending,
        cancelled,
        archived,
        closed,
        wins,
        losses,
        winRate,
        netR: cleanRealized,
        realizedNetR: cleanRealized,
        openUnrealizedR: cleanOpen
    };
}

