// =====================================================================
// İŞLEM PLANI (KIRILAN ÇİZGİ + ATR STOP, KIRILIMA SABİT ENTRY/TP1/TP2)
// + MTF / LİDER ENDEKS ANALİZİ
// + 300 BARLIK SIFIR LOOKAHEAD MİNİ BACKTEST KARNESİ
// =====================================================================

import { calcEMA, calcWilderRSI, calcADX, findPivots, calcSupertrend, calcMarketChopProfile } from './indicators.js?v=20261210a5';
import { evaluateCandidate, detectReversalPatterns, lineValAt, patternSelectionRank } from './patternEngine.js?v=20261210a5';
import { calcBreakoutVolRatio, HYBRID_EXIT_4H_SPEC, MIN_BREAKOUT_VOL_RATIO } from './strategyConfig.js?v=20261210a5';

// Uyarlanabilir geri bildirim (calcBacktestFeedback) için 750+ barlık grafiklere uygun örneklem eşikleri
export const MIN_FEEDBACK_PATTERN_CLOSED = 8;
export const MIN_FEEDBACK_SYMBOL_CLOSED = 12;
export const FEEDBACK_FULL_WEIGHT_CLOSED = 20;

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
 * Düzeltme 7: Logaritmik ve lineer ölçeğe uygun, gerçekçi TP1 (%61.8) ve TP2 (%100) hedef hesabı.
 * Logaritmik modda formasyonun oransal yüksekliği (en fazla 2.5x oran tavanıyla) kullanılır.
 */
function calcTargets({ entry, dir, initRes, initSup, isLog }) {
    const linH = Math.abs(initRes - initSup);
    const rawLogRatio = Math.max(1.01, initRes / Math.max(initSup, 1e-9));
    const logRatio = Math.min(rawLogRatio, 2.5);

    let tp1;
    let tp2;
    if (isLog) {
        if (dir === 'bull') {
            tp1 = entry * Math.pow(logRatio, 0.618);
            tp2 = entry * logRatio;
        } else {
            tp1 = Math.max(entry * 0.05, entry / Math.pow(logRatio, 0.618));
            tp2 = Math.max(entry * 0.05, entry / logRatio);
        }
    } else {
        if (dir === 'bull') {
            tp1 = entry + linH * 0.618;
            tp2 = entry + linH;
        } else {
            tp1 = Math.max(entry * 0.05, entry - linH * 0.618);
            tp2 = Math.max(entry * 0.05, entry - linH);
        }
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
 * Hem canlı işlem planında (buildTradePlan) hem geçmiş testte (runMiniBacktest) birebir ortak kullanılır:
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
        isLog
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
 * Kırılım işleminin çıkış simülasyonu (runMiniBacktest kuralları):
 * - Giriş mumu (entryIdx) dahil ileri tarama, en fazla 45 bar; TP1 sonrası stop başabaşa çekilir.
 * - rVal: TP1'de %20 kâr al + %80 TP2 (sabit hedef); runnerR: TP1'de %20 + %80 Supertrend(10,3) takibi (60 bar).
 * - Aynı mumda hem başabaş hem TP2 değerse muhafazakâr olarak TP1 (başabaş) yazılır.
 * - Gap'li stoplarda kayıp en fazla 2.5R; gidiş-dönüş komisyon (feePct) R olarak düşülür.
 * Geçmiş testi motoru (scripts/archiveBenchmark.mjs --ablation) aynı kuralları buradan kullanır.
 */
export function simulateBreakoutTradeExits({ bars, entryIdx, dir, entry, sl, tp1, tp2, feePct = 0.0015, stData = null }) {
    const n = bars.length;
    const risk = Math.max(Math.abs(entry - sl), 1e-9);
    const rr1 = Math.abs(tp1 - entry) / risk;
    const rr2 = Math.abs(tp2 - entry) / risk;

    let outcome = 'OPEN';
    let rVal = 0;
    let hitTp1 = false;
    const maxFwd = Math.min(n - 1, entryIdx + 45);
    const reachedTimeoutWindow = (entryIdx + 45) <= (n - 1);

    // İleri tarama giriş mumu (t+1) üzerinden başlar
    let exitIdx = maxFwd;
    for (let f = entryIdx; f <= maxFwd; f++) {
        const fb = bars[f];
        if (dir === 'bull') {
            if (!hitTp1) {
                if (fb.low <= sl) {
                    const gapLoss = (f > entryIdx && fb.open < sl) ? Math.min(2.5, Math.abs(entry - fb.open) / risk) : 1.0;
                    outcome = 'SL';
                    rVal = -gapLoss;
                    exitIdx = f;
                    break;
                }
                if (fb.high >= tp2) {
                    hitTp1 = true;
                    outcome = 'TP2';
                    rVal = TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2;
                    exitIdx = f;
                    break;
                }
                if (fb.high >= tp1) {
                    // TP1 ilk kez bu mumda görüldü; giriş fitili yüzünden aynı mumda BE tetikleme
                    hitTp1 = true;
                }
            } else {
                // TP1 sonrası muhafazakâr kural: aynı mumda hem BE hem TP2 değerse TP1 (BE) yazılır
                if (fb.low <= entry) { outcome = 'TP1'; rVal = TP1_TAKE_PROFIT_WEIGHT * rr1; exitIdx = f; break; }
                if (fb.high >= tp2) { outcome = 'TP2'; rVal = TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2; exitIdx = f; break; }
            }
        } else {
            if (!hitTp1) {
                if (fb.high >= sl) {
                    const gapLoss = (f > entryIdx && fb.open > sl) ? Math.min(2.5, Math.abs(fb.open - entry) / risk) : 1.0;
                    outcome = 'SL';
                    rVal = -gapLoss;
                    exitIdx = f;
                    break;
                }
                if (fb.low <= tp2) {
                    hitTp1 = true;
                    outcome = 'TP2';
                    rVal = TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2;
                    exitIdx = f;
                    break;
                }
                if (fb.low <= tp1) {
                    hitTp1 = true;
                }
            } else {
                if (fb.high >= entry) { outcome = 'TP1'; rVal = TP1_TAKE_PROFIT_WEIGHT * rr1; exitIdx = f; break; }
                if (fb.low <= tp2) { outcome = 'TP2'; rVal = TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2; exitIdx = f; break; }
            }
        }
    }
    if (outcome === 'OPEN' && hitTp1 && reachedTimeoutWindow) {
        // 45 bar dolduğunda TP1 görülmüş işlemin kalanı başabaştan kapanmış sayılır.
        // Veri 45 bar dolmadan bittiyse işlem gerçekten açıktır: OPEN kalır (istatistiğe girmez)
        outcome = 'TP1';
        rVal = TP1_TAKE_PROFIT_WEIGHT * rr1;
        exitIdx = maxFwd;
    } else if (outcome === 'OPEN' && reachedTimeoutWindow) {
        // 45 bar dolmasına rağmen ne hedefe ne stopa ulaşan işlem son bar kapanışından TIMEOUT olarak kapatılır
        outcome = 'TIMEOUT';
        const closePx = bars[maxFwd].close;
        rVal = dir === 'bull' ? (closePx - entry) / risk : (entry - closePx) / risk;
        exitIdx = maxFwd;
    }

    // F) Gerçekçi gidiş-dönüş komisyon ve kayma payı (kırpma olmadan gerçek R maliyeti düşülür)
    const feeR = (outcome !== 'OPEN' && feePct > 0) ? ((entry * feePct) / risk) : 0;
    if (outcome !== 'OPEN' && feeR > 0) {
        rVal -= feeR;
    }

    // G) Paralel Hibrit Supertrend(10,3) Koşucu Kıyaslaması (TP1'de %20 kâr al + kalan %80 trend takibi)
    let runnerR = rVal;
    let runnerExitIdx = exitIdx;
    if (hitTp1 && stData && stData.ready) {
        let trailStop = entry;
        let runnerHit = false;
        const maxRunFwd = Math.min(n - 1, entryIdx + 60);
        let tp1SeenRun = false;
        for (let f = entryIdx; f <= maxRunFwd; f++) {
            const fb = bars[f];
            if (!tp1SeenRun) {
                if (dir === 'bull' ? fb.high >= tp1 : fb.low <= tp1) tp1SeenRun = true;
                continue;
            }
            const prevStDir = stData.dir[f - 1];
            const prevStLine = stData.line[f - 1];
            if (Number.isFinite(prevStLine)) {
                if (dir === 'bull' && prevStDir === 1) trailStop = Math.max(entry, trailStop, prevStLine);
                else if (dir === 'bear' && prevStDir === -1) trailStop = Math.min(entry, trailStop, prevStLine);
            }
            const hitTrail = dir === 'bull' ? (fb.low <= trailStop) : (fb.high >= trailStop);
            if (hitTrail) {
                const fillPx = dir === 'bull'
                    ? (Number.isFinite(fb.open) && fb.open < trailStop ? fb.open : trailStop)
                    : (Number.isFinite(fb.open) && fb.open > trailStop ? fb.open : trailStop);
                const rawPart2R = dir === 'bull' ? (fillPx - entry) / risk : (entry - fillPx) / risk;
                const part2R = Math.max(-2.5, rawPart2R);
                runnerR = (TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * part2R) - feeR;
                runnerExitIdx = f;
                runnerHit = true;
                break;
            }
            if ((dir === 'bull' && stData.dir[f] === -1) || (dir === 'bear' && stData.dir[f] === 1)) {
                const rawPart2R = dir === 'bull' ? (fb.close - entry) / risk : (entry - fb.close) / risk;
                const part2R = Math.max(-2.5, rawPart2R);
                runnerR = (TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * part2R) - feeR;
                runnerExitIdx = f;
                runnerHit = true;
                break;
            }
        }
        if (!runnerHit && tp1SeenRun && (entryIdx + 60) > (n - 1)) {
            // Koşucu veri sonunda hâlâ açık (60 bar dolmadı): son kapanıştan kapatılmaz, işlem OPEN sayılır
            return { outcome: 'OPEN', rVal: 0, runnerR: 0, exitIdx: n - 1, runnerExitIdx: n - 1, hitTp1, risk, rr1, rr2, feeR: 0, maxFwd, reachedTimeoutWindow };
        }
        if (!runnerHit && tp1SeenRun) {
            const lastFb = bars[maxRunFwd];
            const rawPart2R = dir === 'bull' ? (lastFb.close - entry) / risk : (entry - lastFb.close) / risk;
            const part2R = Math.max(-2.5, rawPart2R);
            runnerR = (TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * part2R) - feeR;
            runnerExitIdx = maxRunFwd;
        }
    }

    return { outcome, rVal, runnerR, exitIdx, runnerExitIdx, hitTp1, risk, rr1, rr2, feeR, maxFwd, reachedTimeoutWindow };
}

/**
 * runMiniBacktest işlem listesinden karne özetini (isabet, KF, Net R, formasyon kırılımı…) üretir.
 * Geçmiş testi motoru, yalnızca o ana kadar kapanmış işlemlerle nedensel geri bildirim için de kullanır.
 */
export function summarizeMiniBacktestTrades(trades = [], feePct = 0.0015) {
    const byPattern = {};
    let grossWinR = 0;
    let grossLossR = 0;
    let runnerGrossWinR = 0;
    let runnerGrossLossR = 0;
    let curLossStreak = 0;
    let maxConsecLoss = 0;
    let equityR = 0;
    let peakR = 0;
    let maxDrawdownR = 0;

    for (const tr of trades) {
        const key = tr.conceptKey || 'unknown';
        if (!byPattern[key]) {
            byPattern[key] = { name: tr.name, total: 0, closed: 0, wins: 0, sl: 0, timeout: 0, winRate: 0, netR: 0, grossWinR: 0, grossLossR: 0, profitFactor: 0, expectancyR: 0 };
        }
        const bucket = byPattern[key];
        bucket.total++;
        if (tr.outcome === 'TP2' || tr.outcome === 'TP1') {
            bucket.closed++;
            bucket.wins++;
        } else if (tr.outcome === 'SL') {
            bucket.closed++;
            bucket.sl++;
        } else if (tr.outcome === 'TIMEOUT') {
            bucket.closed++;
            bucket.timeout++;
            if (tr.rVal > 0) bucket.wins++;
        }
        if (tr.outcome !== 'OPEN') {
            if (tr.rVal > 0) {
                grossWinR += tr.rVal;
                bucket.grossWinR += tr.rVal;
                curLossStreak = 0;
            } else if (tr.rVal < 0) {
                grossLossR += Math.abs(tr.rVal);
                bucket.grossLossR += Math.abs(tr.rVal);
                curLossStreak++;
                if (curLossStreak > maxConsecLoss) maxConsecLoss = curLossStreak;
            }
            if (tr.runnerR > 0) runnerGrossWinR += tr.runnerR;
            else if (tr.runnerR < 0) runnerGrossLossR += Math.abs(tr.runnerR);
            equityR += tr.rVal;
            if (equityR > peakR) peakR = equityR;
            const dd = peakR - equityR;
            if (dd > maxDrawdownR) maxDrawdownR = dd;
        }
        bucket.netR = Number((bucket.netR + tr.rVal).toFixed(2));
    }
    Object.values(byPattern).forEach(b => {
        b.winRate = b.closed > 0 ? Math.round((b.wins / b.closed) * 100) : 0;
        b.profitFactor = b.grossLossR > 0
            ? Number((b.grossWinR / b.grossLossR).toFixed(2))
            : (b.grossWinR > 0 ? 9.99 : 0);
        b.expectancyR = b.closed > 0 ? Number((b.netR / b.closed).toFixed(2)) : 0;
    });

    const tp2 = trades.filter(x => x.outcome === 'TP2').length;
    const tp1 = trades.filter(x => x.outcome === 'TP1').length;
    const sl = trades.filter(x => x.outcome === 'SL').length;
    const timeout = trades.filter(x => x.outcome === 'TIMEOUT').length;
    const timeoutWins = trades.filter(x => x.outcome === 'TIMEOUT' && x.rVal > 0).length;
    const open = trades.filter(x => x.outcome === 'OPEN').length;
    const closed = tp2 + tp1 + sl + timeout;
    const winRate = closed > 0 ? Math.round(((tp2 + tp1 + timeoutWins) / closed) * 100) : 0;
    const netR = Number(trades.reduce((acc, x) => acc + (x.outcome !== 'OPEN' ? x.rVal : 0), 0).toFixed(2));
    const profitFactor = grossLossR > 0
        ? Number((grossWinR / grossLossR).toFixed(2))
        : (grossWinR > 0 ? 9.99 : 0);
    const expectancyR = closed > 0 ? Number((netR / closed).toFixed(2)) : 0;
    const runnerNetR = Number(trades.reduce((acc, x) => acc + (x.outcome !== 'OPEN' ? x.runnerR : 0), 0).toFixed(2));
    const runnerProfitFactor = runnerGrossLossR > 0
        ? Number((runnerGrossWinR / runnerGrossLossR).toFixed(2))
        : (runnerGrossWinR > 0 ? 9.99 : 0);
    const earlyProtectNetR = Number(trades.reduce((acc, x) => acc + (x.outcome !== 'OPEN' ? x.earlyProtectR : 0), 0).toFixed(2));

    const out = {
        total: trades.length,
        closed,
        tp2,
        tp1,
        sl,
        timeout,
        open,
        sampleWarning: closed < MIN_RELIABLE_SAMPLE_CLOSED,
        winRate,
        netR,
        profitFactor,
        expectancyR,
        runnerNetR,
        runnerProfitFactor,
        earlyProtectNetR,
        maxConsecLoss,
        maxDrawdownR: Number(maxDrawdownR.toFixed(2)),
        feePct,
        byPattern,
        trades: trades.slice(-6).reverse(),
        allTrades: trades
    };
    return out;
}

const MINI_BACKTEST_CACHE = new Map();
const MINI_BACKTEST_CACHE_MAX = 160;
const MIN_RELIABLE_SAMPLE_CLOSED = 20;

function buildBacktestCacheKey(bars, pivotN, scaleMode, strictTouches, feePct, maxLookback = 750) {
    const n = bars.length;
    const first = bars[0];
    const last = bars[n - 1];
    const prev = bars[n - 2];
    const lbTag = (!Number.isFinite(maxLookback) || maxLookback <= 0) ? 'ALL' : Math.floor(maxLookback);
    return `${n}|${first ? first.time : 0}|${last ? last.time : 0}|${last ? last.close : 0}|${prev ? prev.close : 0}|${pivotN}|${scaleMode}|${strictTouches ? 1 : 0}|${feePct}|${lbTag}`;
}

/**
 * Sıfır Lookahead Mini Backtest Karnesi
 * - Sinyal yalnızca tam kırılım mumunda (breakoutIdx === t) yakalanır (step = 1).
 * - Giriş bir sonraki mumun açılışından (bars[t + 1].open) alınır; ileri tarama t + 1'den başlar.
 * - Komisyon kırpılmaz; 45 bar sonunda hâlâ kapanmamış işlemler TIMEOUT olarak kapanıştan yazılır.
 * - Aynı mumda hem başabaş hem TP2 değerse muhafazakâr olarak TP1 (başabaş) kapanışı yazılır.
 * - P3: sinyal geri testiyle (js/signalBacktest.js) aynı plan/giriş kuralı — aday seçimi canlı gibi
 *   patternSelectionRank ile, SL/TP canlı plandan (buildTradePlan, kırılım kapanışı; MTF duvarı yok),
 *   açılış boşluğu stopu veya TP1'i geçtiyse işlem yok, işlemler üst üste binmez (önceki çıkıştan sonra).
 */
export function runMiniBacktest(bars, pivotN, atrArr, scaleMode = 'log', strictTouches = false, feePct = 0.0015, options = {}) {
    const n = Array.isArray(bars) ? bars.length : 0;
    if (n < 70) {
        return {
            total: 0,
            closed: 0,
            tp2: 0,
            tp1: 0,
            sl: 0,
            timeout: 0,
            open: 0,
            sampleWarning: true,
            winRate: 0,
            netR: 0,
            profitFactor: 0,
            expectancyR: 0,
            runnerNetR: 0,
            runnerProfitFactor: 0,
            earlyProtectNetR: 0,
            maxConsecLoss: 0,
            maxDrawdownR: 0,
            feePct,
            byPattern: {},
            trades: [],
            allTrades: []
        };
    }

    const rawMaxLookback = options && options.maxLookback !== undefined ? Number(options.maxLookback) : 750;
    const effectiveMaxLookback = (!Number.isFinite(rawMaxLookback) || rawMaxLookback <= 0)
        ? Infinity
        : Math.floor(rawMaxLookback);

    const cacheKey = buildBacktestCacheKey(bars, pivotN, scaleMode, strictTouches, feePct, effectiveMaxLookback);
    const cached = MINI_BACKTEST_CACHE.get(cacheKey);
    if (cached) {
        // LRU yenilemesi
        MINI_BACKTEST_CACHE.delete(cacheKey);
        MINI_BACKTEST_CACHE.set(cacheKey, cached);
        return cached;
    }

    const isLog = scaleMode === 'log';
    const { highs, lows } = findPivots(bars, pivotN);
    const adxData = calcADX(bars, 14);
    const ema50Arr = calcEMA(bars, 50);
    const stData = calcSupertrend(bars, 10, 3.0);
    const trades = [];
    // Sembol bir işlemdeyken yeni sinyal alınmaz (sinyal geri testindeki busyUntil ile aynı)
    let busyUntilIdx = -1;

    const lookbackSpan = effectiveMaxLookback === Infinity
        ? (n - 45)
        : Math.min(n - 45, effectiveMaxLookback);
    const startT = Math.max(45, n - lookbackSpan);
    const endT = n - 6;

    for (let t = startT; t <= endT; t += 1) {
        if (t <= busyUntilIdx) continue;

        const causalH = [];
        for (let i = 0; i < highs.length; i++) {
            if (highs[i].idx <= t - pivotN) causalH.push(highs[i]);
            else break;
        }
        const causalL = [];
        for (let i = 0; i < lows.length; i++) {
            if (lows[i].idx <= t - pivotN) causalL.push(lows[i]);
            else break;
        }
        const rH = causalH.slice(-5);
        const rL = causalL.slice(-5);
        if (rH.length < 2 && rL.length < 2) continue;

        const subBars = bars.slice(0, t + 1);
        const subAtr = atrArr.slice(0, t + 1);

        let best = null;
        if (rH.length >= 2 && rL.length >= 2) {
            for (let i = 0; i < rH.length; i++) {
                for (let j = i + 1; j < rH.length; j++) {
                    for (let k = 0; k < rL.length; k++) {
                        for (let m = k + 1; m < rL.length; m++) {
                            const cand = evaluateCandidate(
                                subBars,
                                rH[i],
                                rH[j],
                                rL[k],
                                rL[m],
                                false,
                                subAtr,
                                null,
                                false,
                                scaleMode,
                                strictTouches
                            );
                            // Sıfır Lookahead: yalnızca tam t anında kırılan sinyalleri kabul et
                            if (cand && cand.breakoutDir && cand.breakoutIdx === t) {
                                if (!best || patternSelectionRank(cand) > patternSelectionRank(best)) best = cand;
                            }
                        }
                    }
                }
            }
        }

        const revCand = detectReversalPatterns(subBars, causalH, causalL, subAtr, null, false, scaleMode, strictTouches);
        if (revCand && revCand.breakoutDir && revCand.breakoutIdx === t) {
            if (!best || patternSelectionRank(revCand) > patternSelectionRank(best)) best = revCand;
        }

        if (!best) continue;
        // Sinyal t kapanışında görülür; temkinli giriş bir sonraki mumun (t+1) açılışından yapılır
        const entryIdx = t + 1;
        if (entryIdx >= n - 2) continue;

        // Kalite filtresi (Yalın-5 canlı motoruyla hizalı): tuzak mum, hacim < 1.05x, ADX < 20, EMA50 tersi ve testere kalkanı
        if (best.isWeakCloseTrap || best.isWeakBreakout || best.isExhaustionBreakout) continue;
        if (best.rvol > 0 && best.rvol < 1.05) continue;
        const isRevOrRange = Boolean(
            (best.chartShape && best.chartShape.kind === 'reversal') ||
            best.conceptKey === 'horiz_channel' ||
            best.conceptKey === 'asc_channel' ||
            best.conceptKey === 'desc_channel'
        );
        const adxAtBo = adxData && adxData.adx ? adxData.adx[t] : null;
        if (!isRevOrRange && Number.isFinite(adxAtBo) && adxAtBo < 20) continue;

        const entry = Number(bars[entryIdx] && bars[entryIdx].open);
        if (!Number.isFinite(entry) || entry <= 0) continue;
        const atrAtBo = (atrArr && Number.isFinite(atrArr[t]) && atrArr[t] > 0)
            ? atrArr[t]
            : (entry * 0.02);
        const dir = best.breakoutDir;

        // t+1 Açılış Boşluğu (Gap) Geçerlilik Filtresi:
        // 1) Kırılan çizginin içine geri dönen negatif gap'i ele
        const brokenLineAtT = dir === 'bull'
            ? lineValAt(best.u1, best.u2, t, isLog)
            : lineValAt(best.l1, best.l2, t, isLog);
        if (Number.isFinite(brokenLineAtT)) {
            if (dir === 'bull' ? entry < brokenLineAtT : entry > brokenLineAtT) continue;
        }
        // 2) bars[t].close bazlı ilk TP1 mesafesinin %40'ından fazlasını açılışta zaten tüketen kovalama gap'ini ele
        const boClose = Number(bars[t] && bars[t].close);
        if (Number.isFinite(boClose) && boClose > 0) {
            const initTargets = calcTargets({
                entry: boClose,
                dir,
                initRes: best.initRes,
                initSup: best.initSup,
                isLog
            });
            const initTp1Dist = Math.abs(initTargets.tp1 - boClose);
            const favOpenGap = dir === 'bull' ? (entry - boClose) : (boClose - entry);
            if (initTp1Dist > 1e-9 && favOpenGap > initTp1Dist * 0.40) continue;
        }

        // Devam formasyonlarında EMA50 ana trend zemini ve testere kalkanı (Yalın-5 uyumu)
        if (!isRevOrRange) {
            const e50 = ema50Arr[t];
            if (Number.isFinite(e50)) {
                if (dir === 'bull' ? entry < e50 : entry > e50) continue;
            }
            if (!best.isStrongBreakoutClose) {
                const chop = calcMarketChopProfile(subBars);
                if (chop && (chop.isMeanReverting || (Number.isFinite(chop.er) && chop.er < 0.16 && Number.isFinite(adxAtBo) && adxAtBo < 22))) {
                    continue;
                }
            }
        }

        // P3: SL/TP canlı plandan (kırılım kapanışı bazlı); R:R eşiği de canlı planın lowRR kuralı
        const plan = buildTradePlan({
            bars: subBars,
            pat: best,
            dir,
            atrArr: subAtr,
            lastAtr: atrAtBo,
            scaleMode,
            useMtfWalls: false
        });
        if (!plan || plan.lowRR) continue;
        const { sl, tp1, tp2 } = plan;
        if (![sl, tp1, tp2].every(Number.isFinite)) continue;
        // Açılış boşluğu stopu veya TP1'i zaten geçtiyse işleme girilmez (sinyal geri testiyle aynı)
        if (dir === 'bull' ? (entry <= sl || entry >= tp1) : (entry >= sl || entry <= tp1)) continue;

        // R hesabı gerçek dolum (t+1 açılışı) üzerinden
        const risk = Math.max(Math.abs(entry - sl), 1e-9);
        const rr1 = Math.abs(tp1 - entry) / risk;
        const rr2 = Math.abs(tp2 - entry) / risk;

        const {
            outcome,
            rVal,
            runnerR,
            exitIdx,
            runnerExitIdx,
            feeR,
            maxFwd,
            reachedTimeoutWindow
        } = simulateBreakoutTradeExits({ bars, entryIdx, dir, entry, sl, tp1, tp2, feePct, stData });

        // H) Paralel Erken Koruma A/B Ölçümü (TP1 mesafesinin %75'ine ulaşınca stopu -0.25R'ye çek)
        let earlyProtectR = rVal;
        if (outcome !== 'OPEN') {
            const tp75 = dir === 'bull' ? (entry + 0.75 * (tp1 - entry)) : (entry - 0.75 * (entry - tp1));
            const earlySl = dir === 'bull' ? (entry - 0.25 * risk) : (entry + 0.25 * risk);
            let epArmed = false;
            let epHitTp1 = false;
            let epDone = false;
            let epVal = 0;
            for (let f = entryIdx; f <= maxFwd; f++) {
                const fb = bars[f];
                const curSl = epArmed ? earlySl : sl;
                if (dir === 'bull') {
                    if (!epHitTp1) {
                        if (fb.low <= curSl) {
                            if (epArmed) {
                                epVal = -0.25;
                            } else {
                                const gapLoss = (f > entryIdx && fb.open < sl) ? Math.min(2.5, Math.abs(entry - fb.open) / risk) : 1.0;
                                epVal = -gapLoss;
                            }
                            epDone = true;
                            break;
                        }
                        if (fb.high >= tp2) { epHitTp1 = true; epVal = TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2; epDone = true; break; }
                        if (fb.high >= tp1) { epHitTp1 = true; }
                        else if (fb.high >= tp75) { epArmed = true; }
                    } else {
                        if (fb.low <= entry) { epVal = TP1_TAKE_PROFIT_WEIGHT * rr1; epDone = true; break; }
                        if (fb.high >= tp2) { epVal = TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2; epDone = true; break; }
                    }
                } else {
                    if (!epHitTp1) {
                        if (fb.high >= curSl) {
                            if (epArmed) {
                                epVal = -0.25;
                            } else {
                                const gapLoss = (f > entryIdx && fb.open > sl) ? Math.min(2.5, Math.abs(fb.open - entry) / risk) : 1.0;
                                epVal = -gapLoss;
                            }
                            epDone = true;
                            break;
                        }
                        if (fb.low <= tp2) { epHitTp1 = true; epVal = TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2; epDone = true; break; }
                        if (fb.low <= tp1) { epHitTp1 = true; }
                        else if (fb.low <= tp75) { epArmed = true; }
                    } else {
                        if (fb.high >= entry) { epVal = TP1_TAKE_PROFIT_WEIGHT * rr1; epDone = true; break; }
                        if (fb.low <= tp2) { epVal = TP1_TAKE_PROFIT_WEIGHT * rr1 + RUNNER_POSITION_WEIGHT * rr2; epDone = true; break; }
                    }
                }
            }
            if (!epDone) {
                if (epHitTp1) {
                    epVal = TP1_TAKE_PROFIT_WEIGHT * rr1;
                } else if (reachedTimeoutWindow) {
                    const closePx = bars[maxFwd].close;
                    epVal = dir === 'bull' ? (closePx - entry) / risk : (entry - closePx) / risk;
                }
            }
            earlyProtectR = epVal - feeR;
        }

        // H2) Paralel 4H C5 Hibrit Çıkışı (+2R'de %40 kısmi kâr al, kalan %60 başabaş tabanlı Supertrend 10,3 takip)
        let hybridC5R = rVal;
        let hybridC5ExitIdx = exitIdx;
        if (outcome !== 'OPEN') {
            const c5PartialW = HYBRID_EXIT_4H_SPEC.partialPct;
            const c5RunnerW = HYBRID_EXIT_4H_SPEC.runnerPct;
            const c5PartialR = HYBRID_EXIT_4H_SPEC.partialR;
            const partial2R = dir === 'bull' ? (entry + c5PartialR * risk) : (entry - c5PartialR * risk);
            const maxC5Fwd = Math.min(n - 1, entryIdx + 60);
            let c5Hit2R = false;
            let c5Done = false;
            let c5TrailStop = entry;

            for (let f = entryIdx; f <= maxC5Fwd; f++) {
                const fb = bars[f];
                if (!c5Hit2R) {
                    const hitSl = dir === 'bull' ? (fb.low <= sl) : (fb.high >= sl);
                    if (hitSl) {
                        const gapLoss = dir === 'bull'
                            ? ((f > entryIdx && Number.isFinite(fb.open) && fb.open < sl) ? Math.min(2.5, Math.abs(entry - fb.open) / risk) : 1.0)
                            : ((f > entryIdx && Number.isFinite(fb.open) && fb.open > sl) ? Math.min(2.5, Math.abs(fb.open - entry) / risk) : 1.0);
                        hybridC5R = -gapLoss - feeR;
                        hybridC5ExitIdx = f;
                        c5Done = true;
                        break;
                    }
                    const hit2R = dir === 'bull' ? (fb.high >= partial2R) : (fb.low <= partial2R);
                    if (hit2R) {
                        c5Hit2R = true;
                        continue;
                    }
                    if (f >= maxFwd) {
                        const rawR = dir === 'bull' ? (fb.close - entry) / risk : (entry - fb.close) / risk;
                        hybridC5R = rawR - feeR;
                        hybridC5ExitIdx = f;
                        c5Done = true;
                        break;
                    }
                } else {
                    if (stData && stData.ready) {
                        const prevStDir = stData.dir[f - 1];
                        const prevStLine = stData.line[f - 1];
                        if (Number.isFinite(prevStLine)) {
                            if (dir === 'bull' && prevStDir === 1) c5TrailStop = Math.max(entry, c5TrailStop, prevStLine);
                            else if (dir === 'bear' && prevStDir === -1) c5TrailStop = Math.min(entry, c5TrailStop, prevStLine);
                        }
                    }
                    const hitTrail = dir === 'bull' ? (fb.low <= c5TrailStop) : (fb.high >= c5TrailStop);
                    if (hitTrail) {
                        const fillPx = dir === 'bull'
                            ? (Number.isFinite(fb.open) && fb.open < c5TrailStop ? fb.open : c5TrailStop)
                            : (Number.isFinite(fb.open) && fb.open > c5TrailStop ? fb.open : c5TrailStop);
                        const rawPart2R = dir === 'bull' ? (fillPx - entry) / risk : (entry - fillPx) / risk;
                        const part2R = Math.max(-2.5, rawPart2R);
                        hybridC5R = (c5PartialW * c5PartialR + c5RunnerW * part2R) - feeR;
                        hybridC5ExitIdx = f;
                        c5Done = true;
                        break;
                    }
                    if (stData && stData.ready && ((dir === 'bull' && stData.dir[f] === -1) || (dir === 'bear' && stData.dir[f] === 1))) {
                        const rawPart2R = dir === 'bull' ? (fb.close - entry) / risk : (entry - fb.close) / risk;
                        const part2R = Math.max(-2.5, rawPart2R);
                        hybridC5R = (c5PartialW * c5PartialR + c5RunnerW * part2R) - feeR;
                        hybridC5ExitIdx = f;
                        c5Done = true;
                        break;
                    }
                }
            }
            if (!c5Done) {
                const lastIdx = c5Hit2R ? maxC5Fwd : maxFwd;
                const lastFb = bars[lastIdx];
                if (c5Hit2R) {
                    const rawPart2R = dir === 'bull' ? (lastFb.close - entry) / risk : (entry - lastFb.close) / risk;
                    const part2R = Math.max(-2.5, rawPart2R);
                    hybridC5R = (c5PartialW * c5PartialR + c5RunnerW * part2R) - feeR;
                } else {
                    const rawR = dir === 'bull' ? (lastFb.close - entry) / risk : (entry - lastFb.close) / risk;
                    hybridC5R = rawR - feeR;
                }
                hybridC5ExitIdx = lastIdx;
            }
        }

        const volInfo = calcBreakoutVolRatio(subBars, t, 20);
        // Veri sonunda açık kalan işlem sembolü sonuna kadar meşgul tutar
        busyUntilIdx = outcome === 'OPEN' ? n : Math.max(exitIdx, runnerExitIdx);
        const exitBarTime = bars[exitIdx] ? bars[exitIdx].time : bars[entryIdx].time;
        const runnerExitBarTime = bars[runnerExitIdx] ? bars[runnerExitIdx].time : exitBarTime;
        const hybridC5ExitBarTime = bars[hybridC5ExitIdx] ? bars[hybridC5ExitIdx].time : runnerExitBarTime;
        trades.push({
            time: bars[entryIdx].time,
            exitTime: exitBarTime,
            runnerExitTime: runnerExitBarTime,
            hybridC5ExitTime: hybridC5ExitBarTime,
            dir,
            entry: Number(entry.toFixed(4)),
            sl: Number(sl.toFixed(4)),
            planEntry: Number(plan.entry.toFixed(4)),
            tp1: Number(tp1.toFixed(4)),
            tp2: Number(tp2.toFixed(4)),
            name: best.name,
            conceptKey: best.conceptKey || 'unknown',
            quality: Math.round(Number(best.quality) || 0),
            volRatio: Number((volInfo && Number.isFinite(volInfo.volRatio) ? volInfo.volRatio : 0).toFixed(2)),
            outcome,
            rVal: Number(rVal.toFixed(2)),
            runnerR: Number(runnerR.toFixed(2)),
            hybridC5R: Number(hybridC5R.toFixed(2)),
            earlyProtectR: Number(earlyProtectR.toFixed(2))
        });
    }

    const out = summarizeMiniBacktestTrades(trades, feePct);

    if (MINI_BACKTEST_CACHE.size >= MINI_BACKTEST_CACHE_MAX) {
        const oldestKey = MINI_BACKTEST_CACHE.keys().next().value;
        MINI_BACKTEST_CACHE.delete(oldestKey);
    }
    MINI_BACKTEST_CACHE.set(cacheKey, out);
    return out;
}

/**
 * Birden fazla sembolün geçmiş test (runMiniBacktest) sonuçlarını tek bir piyasa karnesinde birleştirir.
 * Genel isabet, Kâr Faktörü, Net R, LONG/SHORT ayrımı, formasyon bazlı başarı tablosu
 * ve en iyi/en zayıf sembolleri üretir.
 */
export function aggregateBatchBacktest(entries = []) {
    const list = Array.isArray(entries) ? entries : [];
    const allClosed = [];
    const byPatternMap = new Map();
    const symbolSummaries = [];
    const byDir = {
        bull: { closed: 0, wins: 0, sl: 0, netR: 0, winRate: 0 },
        bear: { closed: 0, wins: 0, sl: 0, netR: 0, winRate: 0 }
    };

    let symbolsTested = 0;
    let symbolsWithTrades = 0;
    let total = 0;
    let tp2 = 0;
    let tp1 = 0;
    let sl = 0;
    let timeout = 0;
    let timeoutWins = 0;
    let open = 0;
    let grossWinR = 0;
    let grossLossR = 0;
    let runnerGrossWinR = 0;
    let runnerGrossLossR = 0;
    let runnerTotalR = 0;
    let earlyProtectTotalR = 0;

    for (const entry of list) {
        if (!entry || entry.error || !entry.backtest) continue;
        symbolsTested++;
        const bt = entry.backtest;
        const trades = Array.isArray(bt.allTrades) ? bt.allTrades : (Array.isArray(bt.trades) ? bt.trades : []);
        if (trades.length > 0) symbolsWithTrades++;
        total += trades.length;

        let symClosed = 0;
        let symWins = 0;
        let symNetR = 0;

        for (const tr of trades) {
            if (tr.outcome === 'OPEN') {
                open++;
                continue;
            }
            const rVal = Number(tr.rVal) || 0;
            const runnerR = Number.isFinite(Number(tr.runnerR)) ? Number(tr.runnerR) : rVal;
            const earlyProtectR = Number.isFinite(Number(tr.earlyProtectR)) ? Number(tr.earlyProtectR) : rVal;
            allClosed.push({ ...tr, symbol: entry.symbol, rVal, runnerR, earlyProtectR });

            const isWin = tr.outcome === 'TP2' || tr.outcome === 'TP1' || (tr.outcome === 'TIMEOUT' && rVal > 0);
            if (tr.outcome === 'TP2') tp2++;
            else if (tr.outcome === 'TP1') tp1++;
            else if (tr.outcome === 'SL') sl++;
            else if (tr.outcome === 'TIMEOUT') {
                timeout++;
                if (rVal > 0) timeoutWins++;
            }

            symClosed++;
            if (isWin) symWins++;
            symNetR += rVal;

            if (rVal > 0) grossWinR += rVal;
            else if (rVal < 0) grossLossR += Math.abs(rVal);

            runnerTotalR += runnerR;
            earlyProtectTotalR += earlyProtectR;
            if (runnerR > 0) runnerGrossWinR += runnerR;
            else if (runnerR < 0) runnerGrossLossR += Math.abs(runnerR);

            // Yön kırılımı (LONG / SHORT)
            const dBucket = tr.dir === 'bear' ? byDir.bear : byDir.bull;
            dBucket.closed++;
            if (isWin) dBucket.wins++;
            else dBucket.sl++;
            dBucket.netR = Number((dBucket.netR + rVal).toFixed(2));

            // Formasyon kırılımı
            const pKey = tr.conceptKey || tr.name || 'unknown';
            if (!byPatternMap.has(pKey)) {
                byPatternMap.set(pKey, {
                    conceptKey: pKey,
                    name: tr.name || pKey,
                    closed: 0,
                    wins: 0,
                    sl: 0,
                    netR: 0,
                    grossWinR: 0,
                    grossLossR: 0,
                    winRate: 0,
                    profitFactor: 0,
                    expectancyR: 0
                });
            }
            const pb = byPatternMap.get(pKey);
            pb.closed++;
            if (isWin) pb.wins++;
            else pb.sl++;
            pb.netR = Number((pb.netR + rVal).toFixed(2));
            if (rVal > 0) pb.grossWinR += rVal;
            else if (rVal < 0) pb.grossLossR += Math.abs(rVal);
        }

        if (symClosed > 0) {
            symbolSummaries.push({
                symbol: entry.symbol,
                closed: symClosed,
                wins: symWins,
                winRate: Math.round((symWins / symClosed) * 100),
                netR: Number(symNetR.toFixed(2))
            });
        }
    }

    // Kronolojik portföy eğrisi üzerinden üst üste kayıp ve en büyük düşüş
    allClosed.sort((a, b) => (a.time || 0) - (b.time || 0));
    let curLossStreak = 0;
    let maxConsecLoss = 0;
    let equityR = 0;
    let peakR = 0;
    let maxDrawdownR = 0;
    for (const tr of allClosed) {
        if (tr.rVal < 0) {
            curLossStreak++;
            if (curLossStreak > maxConsecLoss) maxConsecLoss = curLossStreak;
        } else if (tr.rVal > 0) {
            curLossStreak = 0;
        }
        equityR += tr.rVal;
        if (equityR > peakR) peakR = equityR;
        const dd = peakR - equityR;
        if (dd > maxDrawdownR) maxDrawdownR = dd;
    }

    const closed = tp2 + tp1 + sl + timeout;
    const wins = tp2 + tp1 + timeoutWins;
    const winRate = closed > 0 ? Math.round((wins / closed) * 100) : 0;
    const netR = Number(allClosed.reduce((acc, x) => acc + x.rVal, 0).toFixed(2));
    const profitFactor = grossLossR > 0
        ? Number((grossWinR / grossLossR).toFixed(2))
        : (grossWinR > 0 ? 9.99 : 0);
    const expectancyR = closed > 0 ? Number((netR / closed).toFixed(2)) : 0;
    const runnerNetR = Number(runnerTotalR.toFixed(2));
    const runnerProfitFactor = runnerGrossLossR > 0
        ? Number((runnerGrossWinR / runnerGrossLossR).toFixed(2))
        : (runnerGrossWinR > 0 ? 9.99 : 0);
    const runnerExpectancyR = closed > 0 ? Number((runnerNetR / closed).toFixed(2)) : 0;
    const earlyProtectNetR = Number(earlyProtectTotalR.toFixed(2));

    byDir.bull.winRate = byDir.bull.closed > 0 ? Math.round((byDir.bull.wins / byDir.bull.closed) * 100) : 0;
    byDir.bear.winRate = byDir.bear.closed > 0 ? Math.round((byDir.bear.wins / byDir.bear.closed) * 100) : 0;

    const byPatternList = Array.from(byPatternMap.values()).map(pb => ({
        ...pb,
        winRate: pb.closed > 0 ? Math.round((pb.wins / pb.closed) * 100) : 0,
        profitFactor: pb.grossLossR > 0
            ? Number((pb.grossWinR / pb.grossLossR).toFixed(2))
            : (pb.grossWinR > 0 ? 9.99 : 0),
        expectancyR: pb.closed > 0 ? Number((pb.netR / pb.closed).toFixed(2)) : 0
    })).sort((a, b) => (b.netR - a.netR) || (b.closed - a.closed));

    const qualifiedSyms = symbolSummaries.filter(s => s.closed >= 2);
    const topSymbols = [...qualifiedSyms].sort((a, b) => b.netR - a.netR).slice(0, 5);
    const weakSymbols = [...qualifiedSyms].filter(s => s.netR < 0).sort((a, b) => a.netR - b.netR).slice(0, 3);

    return {
        symbolsTested,
        symbolsWithTrades,
        total,
        closed,
        wins,
        tp2,
        tp1,
        sl,
        timeout,
        open,
        sampleWarning: closed < MIN_RELIABLE_SAMPLE_CLOSED,
        winRate,
        netR,
        profitFactor,
        expectancyR,
        runnerNetR,
        runnerProfitFactor,
        runnerExpectancyR,
        earlyProtectNetR,
        maxConsecLoss,
        maxDrawdownR: Number(maxDrawdownR.toFixed(2)),
        byDir,
        byPatternList,
        topSymbols,
        weakSymbols
    };
}

/**
 * Sembole ve Aktif Formasyona Özel Adaptive Backtest Geri Beslemesi (İsabet + Kâr Faktörü + Beklenti)
 */
export function calcBacktestFeedback(bt, conceptKey) {
    if (!bt || bt.total === 0) {
        return { mod: 0, status: 'neutral', scope: 'none', winRate: 0, closed: 0, netR: 0, profitFactor: 0, expectancyR: 0, label: '' };
    }

    const patStat = conceptKey && bt.byPattern ? bt.byPattern[conceptKey] : null;
    let stat = null;
    let scope = 'none';

    if (patStat && patStat.closed >= MIN_FEEDBACK_PATTERN_CLOSED) {
        stat = patStat;
        scope = 'pattern';
    } else if (bt.closed >= MIN_FEEDBACK_SYMBOL_CLOSED) {
        stat = {
            name: 'Sembol Geneli',
            closed: bt.closed,
            winRate: bt.winRate,
            netR: bt.netR,
            profitFactor: bt.profitFactor,
            expectancyR: bt.expectancyR
        };
        scope = 'symbol';
    }

    if (!stat) {
        return {
            mod: 0,
            status: 'neutral',
            scope: 'low_sample',
            winRate: patStat ? patStat.winRate : bt.winRate,
            closed: patStat ? patStat.closed : bt.closed,
            netR: patStat ? patStat.netR : bt.netR,
            profitFactor: patStat ? (patStat.profitFactor || 0) : (bt.profitFactor || 0),
            expectancyR: patStat ? (patStat.expectancyR || 0) : (bt.expectancyR || 0),
            label: ''
        };
    }

    const pf = Number.isFinite(stat.profitFactor) ? stat.profitFactor : null;
    const exp = Number.isFinite(stat.expectancyR) ? stat.expectancyR : null;
    const tagPrefix = scope === 'pattern' ? 'Formasyon Geçmişi' : 'Sembol Geçmişi';
    const strongByPf = pf !== null && pf >= 1.6 && (exp === null || exp >= 0.20) && stat.netR > 0;
    const weakByPf = pf !== null && pf > 0 && pf < 0.85 && stat.netR < 0;
    const sampleScale = Math.min(1, stat.closed / FEEDBACK_FULL_WEIGHT_CLOSED);

    if ((stat.winRate >= 62 && stat.netR > 0) || strongByPf) {
        const pfTxt = pf !== null && pf > 0 ? ` • KF ${pf.toFixed(2)}` : '';
        const scaledMod = Math.max(1, Math.min(4, Math.round(4 * sampleScale)));
        return {
            mod: scaledMod,
            status: 'strong',
            scope,
            winRate: stat.winRate,
            closed: stat.closed,
            netR: stat.netR,
            profitFactor: pf || 0,
            expectancyR: exp || 0,
            label: `✓ ${tagPrefix} Güçlü (%${stat.winRate}${pfTxt})`
        };
    }
    if (stat.winRate <= 38 || stat.netR <= -1.5 || weakByPf) {
        const pfTxt = pf !== null && pf > 0 ? ` • KF ${pf.toFixed(2)}` : '';
        const scaledMod = Math.min(-1, Math.max(-4, Math.round(-4 * sampleScale)));
        return {
            mod: scaledMod,
            status: 'weak',
            scope,
            winRate: stat.winRate,
            closed: stat.closed,
            netR: stat.netR,
            profitFactor: pf || 0,
            expectancyR: exp || 0,
            label: `⚠ ${tagPrefix} Zayıf (%${stat.winRate}${pfTxt})`
        };
    }

    return {
        mod: 0,
        status: 'neutral',
        scope,
        winRate: stat.winRate,
        closed: stat.closed,
        netR: stat.netR,
        profitFactor: pf || 0,
        expectancyR: exp || 0,
        label: ''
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
 * Aday 2 (1.200 piyasa gerçek kod doğrulamalı) Akıllı Risk Ölçekleme Önerisi:
 * - Çifte Onaylı (70+ & Tahmin A/B) veya 80+ & MTF Uyumlu elit kurulumlarda -> 1.25R
 * - Üst zaman dilimi trendi işlem yönüne tersken (mtfMod < 0) MTF Ters Freni -> 0.65R
 * - İkisi aynı anda varsa 0.65 × 1.25 = 0.813R (temkinli çifte onay)
 * Not: Oynaklık farkı stop mesafesi (ATR) üzerinden adet hesabına zaten yansıdığı için ek ATR% freni uygulanmaz.
 */
export function calcAdaptiveRiskSuggestion({
    baseRiskPct = 1,
    lastClose = null,
    lastAtr = null,
    totalScore = 0,
    mtfMod = 0,
    doubleConfirmed = false
} = {}) {
    const base = Number.isFinite(Number(baseRiskPct)) && Number(baseRiskPct) > 0 ? Number(baseRiskPct) : 1;
    const closePx = Number(lastClose);
    const atrVal = Number(lastAtr);
    const atrPct = (Number.isFinite(closePx) && closePx > 0 && Number.isFinite(atrVal) && atrVal > 0)
        ? Number(((atrVal / closePx) * 100).toFixed(2))
        : null;
    const mtfBrake = Boolean(Number(mtfMod) < 0);
    const volBrake = false;
    const eliteBoost = Boolean(doubleConfirmed || (Number(totalScore) >= 80 && Number(mtfMod) > 0));
    const multiplier = Number(((mtfBrake ? 0.65 : 1.0) * (eliteBoost ? 1.25 : 1.0)).toFixed(3));
    const suggestedRiskPct = Number((base * multiplier).toFixed(2));

    let badgeLabel = '1.0R Standart';
    let reasonTr = 'Üst vade çelişkisi yok, standart kurulum — temel risk yüzdeniz uygundur.';
    let tone = 'slate';
    if (mtfBrake && eliteBoost) {
        badgeLabel = '0.81R Temkinli Çifte Onay';
        reasonTr = 'Çifte Onaylı kurulum ancak üst zaman dilimi (MTF) ters yönde — temkinli risk ölçeklemesi önerilir.';
        tone = 'amber';
    } else if (mtfBrake) {
        badgeLabel = '0.65R MTF Ters Freni';
        reasonTr = 'Üst zaman dilimi (MTF) işlem yönüne ters — %65 temkinli riskle işlem önerilir.';
        tone = 'amber';
    } else if (eliteBoost) {
        badgeLabel = '1.25R Elit Kurulum';
        reasonTr = doubleConfirmed
            ? 'Çifte Onaylı (70+ & Tahmin Uyumlu) güçlü kurulum — 1.25R ölçekleme uygun.'
            : '80+ Elit skor ve Üst Vade (MTF) uyumlu kurulum — 1.25R ölçekleme uygun.';
        tone = 'emerald';
    }

    return {
        baseRiskPct: base,
        multiplier,
        suggestedRiskPct,
        atrPct,
        mtfBrake,
        volBrake,
        eliteBoost,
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

