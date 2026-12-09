// =====================================================================
// RSI GÖRÜŞ HATTI (LINE-OF-SIGHT) UYUMSUZLUK MOTORU
// =====================================================================

import { calcWilderRSI, calcEMA } from './indicators.js?v=20261209a1';

export function analyzeRSI(bars, period = 14) {
    const n = bars.length;
    const rsiArr = calcWilderRSI(bars, period);
    const ema50 = calcEMA(bars, 50);
    const rsiData = [];
    const rsiByTime = new Map();

    for (let i = 0; i < n; i++) {
        const v = rsiArr[i];
        if (Number.isFinite(v)) {
            rsiData.push({ time: bars[i].time, value: v });
            rsiByTime.set(bars[i].time, v);
        } else {
            // 1:1 Yatay hizalama için WhitespaceData
            rsiData.push({ time: bars[i].time });
        }
    }

    const lastRSI = rsiArr[n - 1];
    let zoneLabel = 'Nötr';
    let zoneCls = 'text-slate-300';
    if (Number.isFinite(lastRSI)) {
        if (lastRSI >= 70) {
            zoneLabel = 'Aşırı Alım (70+)';
            zoneCls = 'text-rose-400';
        } else if (lastRSI <= 30) {
            zoneLabel = 'Aşırı Satım (30-)';
            zoneCls = 'text-emerald-400';
        } else if (lastRSI >= 50) {
            zoneLabel = 'Boğa Momentum';
            zoneCls = 'text-emerald-300';
        } else {
            zoneLabel = 'Ayı Momentum';
            zoneCls = 'text-rose-300';
        }
    }

    // RSI Pivotları (3 bar pencere) + ±2 bar yerel fiyat kapanış/fitil eşlemesi
    const pHighs = [];
    const pLows = [];
    for (let i = period + 3; i < n - 3; i++) {
        const rv = rsiArr[i];
        if (!Number.isFinite(rv)) continue;
        let isH = true;
        let isL = true;
        for (let j = i - 3; j <= i + 3; j++) {
            if (j === i || !Number.isFinite(rsiArr[j])) continue;
            if (rsiArr[j] >= rv) isH = false;
            if (rsiArr[j] <= rv) isL = false;
        }
        if (isH) {
            let localHigh = bars[i].high;
            let localClose = bars[i].close;
            for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) {
                if (bars[k].high > localHigh) localHigh = bars[k].high;
                if (bars[k].close > localClose) localClose = bars[k].close;
            }
            pHighs.push({ idx: i, time: bars[i].time, rsi: rv, price: localHigh, close: localClose });
        }
        if (isL) {
            let localLow = bars[i].low;
            let localClose = bars[i].close;
            for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) {
                if (bars[k].low < localLow) localLow = bars[k].low;
                if (bars[k].close < localClose) localClose = bars[k].close;
            }
            pLows.push({ idx: i, time: bars[i].time, rsi: rv, price: localLow, close: localClose });
        }
    }

    const MAX_DIV_AGE = 26;

    // Görüş Hattı (Line-of-Sight) Kontrolü: 5–95 bar penceresinde aradaki mumlar RSI bağlantı doğrusunu delmemeli.
    function hasClearLineOfSight(a, b, isHigh, useClose = true, isRegular = true) {
        const dx = b.idx - a.idx;
        if (dx < 5 || dx > 95) return false;
        if ((n - 1 - b.idx) > MAX_DIV_AGE) return false;

        // Eğer b en son bar değilse, b sonrasında b'yi bozan yeni bir kırılım yaşanmamış olmalı
        for (let k = b.idx + 3; k < n; k++) {
            const rk = rsiArr[k];
            if (isHigh) {
                if (bars[k].close > b.close * 1.015) return false;
                if (Number.isFinite(rk) && rk > b.rsi + 2.5) return false;
            } else {
                if (bars[k].close < b.close * 0.985) return false;
                if (Number.isFinite(rk) && rk < b.rsi - 2.5) return false;
            }
        }

        const pStart = useClose ? a.close : a.price;
        const pEnd = useClose ? b.close : b.price;
        for (let k = a.idx + 2; k <= b.idx - 2; k++) {
            const t = (k - a.idx) / dx;
            const rLine = a.rsi + (b.rsi - a.rsi) * t;
            const pLine = pStart + (pEnd - pStart) * t;
            const rk = rsiArr[k];
            if (!Number.isFinite(rk)) continue;
            const pk = useClose ? bars[k].close : (isHigh ? bars[k].high : bars[k].low);
            if (isHigh) {
                if (rk > rLine + 2.0) return false;
                const priceCap = isRegular ? Math.max(pStart, pEnd) * 1.008 : pLine * 1.008;
                if (pk > priceCap) return false;
            } else {
                if (rk < rLine - 2.0) return false;
                const priceFloor = isRegular ? Math.min(pStart, pEnd) * 0.992 : pLine * 0.992;
                if (pk < priceFloor) return false;
            }
        }
        return true;
    }

    const signals = [];
    const divConnectors = [];

    // Pozitif & Gizli Pozitif Uyumsuzluk (Dipler — aşırı bölge eğilimi + ≥3.5 puan fark + 26 bar tazelik)
    if (pLows.length >= 2) {
        let bestBull = null;
        const bMin = Math.max(1, pLows.length - 3);
        for (let bi = pLows.length - 1; bi >= bMin; bi--) {
            const b = pLows[bi];
            const ageBars = n - 1 - b.idx;
            if (ageBars > MAX_DIV_AGE) continue;
            for (let i = bi - 1; i >= Math.max(0, bi - 6); i--) {
                const a = pLows[i];
                const closeLower = b.close < a.close * 0.998;
                const wickLower = b.price < a.price * 0.996 && b.close <= a.close * 1.005;

                // 1) Klasik Pozitif Uyumsuzluk: ilk dip aşırı satım eğiliminde (<= 44) ve RSI artışı >= 3.5 puan
                if (a.rsi <= 44 && b.rsi >= a.rsi + 3.5 && (closeLower || wickLower)) {
                    const useClose = closeLower;
                    if (hasClearLineOfSight(a, b, false, useClose, true)) {
                        const isFresh = ageBars <= 14;
                        const confirmedTurn = Number.isFinite(lastRSI) && lastRSI >= b.rsi + 2.0;
                        const cand = {
                            kind: 'regular',
                            a,
                            b,
                            rsiDelta: b.rsi - a.rsi,
                            signal: {
                                dir: 'bull',
                                kind: 'regular',
                                ageBars,
                                freshness: isFresh ? 'Taze' : 'Olgun',
                                weight: isFresh ? 1.0 : 0.65,
                                confirmedTurn,
                                title: 'Pozitif Uyumsuzluk',
                                desc: `Fiyat daha düşük dip yaparken RSI yükseldi (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)})${isFresh ? '' : ' • Olgun'}.`
                            },
                            connector: { dir: 'bull', label: 'Poz. Uyum.', a, b }
                        };
                        if (!bestBull || bestBull.kind !== 'regular' || cand.rsiDelta > bestBull.rsiDelta + 0.8) {
                            bestBull = cand;
                        }
                    }
                } else if (!bestBull && b.close > a.close * 1.002 && b.price > a.price * 1.002 && b.rsi <= a.rsi - 3.5) {
                    // 2) Gizli Pozitif Uyumsuzluk — yalnızca yükseliş trendi bağlamında geçerli
                    const e50b = ema50[b.idx];
                    const inUptrend = Number.isFinite(e50b)
                        ? bars[b.idx].close >= e50b * 0.985
                        : b.close > bars[Math.max(0, a.idx - 10)].close;
                    if (inUptrend && hasClearLineOfSight(a, b, false, true, false)) {
                        const isFresh = ageBars <= 14;
                        const confirmedTurn = Number.isFinite(lastRSI) && lastRSI >= b.rsi + 2.0;
                        bestBull = {
                            kind: 'hidden',
                            a,
                            b,
                            rsiDelta: a.rsi - b.rsi,
                            signal: {
                                dir: 'bull',
                                kind: 'hidden',
                                ageBars,
                                freshness: isFresh ? 'Taze' : 'Olgun',
                                weight: isFresh ? 0.9 : 0.6,
                                confirmedTurn,
                                title: 'Gizli Pozitif Uyumsuzluk',
                                desc: `Yükseliş trendinde yüksek dip yaparken RSI soğudu (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
                            },
                            connector: { dir: 'bull', label: 'Gizli Poz.', a, b }
                        };
                    }
                }
            }
            if (bestBull && bestBull.kind === 'regular') break;
        }
        if (bestBull) {
            signals.push(bestBull.signal);
            divConnectors.push(bestBull.connector);
        }
    }

    // Negatif & Gizli Negatif Uyumsuzluk (Tepeler — aşırı bölge eğilimi + ≥3.5 puan fark + 26 bar tazelik)
    if (pHighs.length >= 2) {
        let bestBear = null;
        const bMin = Math.max(1, pHighs.length - 3);
        for (let bi = pHighs.length - 1; bi >= bMin; bi--) {
            const b = pHighs[bi];
            const ageBars = n - 1 - b.idx;
            if (ageBars > MAX_DIV_AGE) continue;
            for (let i = bi - 1; i >= Math.max(0, bi - 6); i--) {
                const a = pHighs[i];
                const closeHigher = b.close > a.close * 1.002;
                const wickHigher = b.price > a.price * 1.004 && b.close >= a.close * 0.995;

                // 1) Klasik Negatif Uyumsuzluk: ilk tepe aşırı alım eğiliminde (>= 56) ve RSI düşüşü >= 3.5 puan
                if (a.rsi >= 56 && b.rsi <= a.rsi - 3.5 && (closeHigher || wickHigher)) {
                    const useClose = closeHigher;
                    if (hasClearLineOfSight(a, b, true, useClose, true)) {
                        const isFresh = ageBars <= 14;
                        const confirmedTurn = Number.isFinite(lastRSI) && lastRSI <= b.rsi - 2.0;
                        const cand = {
                            kind: 'regular',
                            a,
                            b,
                            rsiDelta: a.rsi - b.rsi,
                            signal: {
                                dir: 'bear',
                                kind: 'regular',
                                ageBars,
                                freshness: isFresh ? 'Taze' : 'Olgun',
                                weight: isFresh ? 1.0 : 0.65,
                                confirmedTurn,
                                title: 'Negatif Uyumsuzluk',
                                desc: `Fiyat yeni tepe yaparken RSI zayıfladı (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)})${isFresh ? '' : ' • Olgun'}.`
                            },
                            connector: { dir: 'bear', label: 'Neg. Uyum.', a, b }
                        };
                        if (!bestBear || bestBear.kind !== 'regular' || cand.rsiDelta > bestBear.rsiDelta + 0.8) {
                            bestBear = cand;
                        }
                    }
                } else if (!bestBear && b.close < a.close * 0.998 && b.price < a.price * 0.998 && b.rsi >= a.rsi + 3.5) {
                    // 2) Gizli Negatif Uyumsuzluk — yalnızca düşüş trendi bağlamında geçerli
                    const e50b = ema50[b.idx];
                    const inDowntrend = Number.isFinite(e50b)
                        ? bars[b.idx].close <= e50b * 1.015
                        : b.close < bars[Math.max(0, a.idx - 10)].close;
                    if (inDowntrend && hasClearLineOfSight(a, b, true, true, false)) {
                        const isFresh = ageBars <= 14;
                        const confirmedTurn = Number.isFinite(lastRSI) && lastRSI <= b.rsi - 2.0;
                        bestBear = {
                            kind: 'hidden',
                            a,
                            b,
                            rsiDelta: b.rsi - a.rsi,
                            signal: {
                                dir: 'bear',
                                kind: 'hidden',
                                ageBars,
                                freshness: isFresh ? 'Taze' : 'Olgun',
                                weight: isFresh ? 0.9 : 0.6,
                                confirmedTurn,
                                title: 'Gizli Negatif Uyumsuzluk',
                                desc: `Düşüş trendinde alçalan tepe yaparken RSI aşırı şişti (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
                            },
                            connector: { dir: 'bear', label: 'Gizli Neg.', a, b }
                        };
                    }
                }
            }
            if (bestBear && bestBear.kind === 'regular') break;
        }
        if (bestBear) {
            signals.push(bestBear.signal);
            divConnectors.push(bestBear.connector);
        }
    }

    // RSI Başarısız Salınım (Failure Swing) & 50-Merkez Çizgisi Momentum Kırılımı
    let momentumShift = null;
    if (Number.isFinite(lastRSI)) {
        // 1) Boğa Failure Swing: dip1 <= 36 -> ara tepe -> dip2 > dip1 + 2 -> lastRSI ara tepeyi yukarı kırdı
        if (pLows.length >= 2) {
            const l2 = pLows[pLows.length - 1];
            const l1 = pLows[pLows.length - 2];
            if ((n - 1 - l2.idx) <= 14 && (l2.idx - l1.idx) >= 4 && l1.rsi <= 36 && l2.rsi > l1.rsi + 2.0) {
                let midPeak = -Infinity;
                for (let k = l1.idx + 1; k < l2.idx; k++) {
                    if (Number.isFinite(rsiArr[k]) && rsiArr[k] > midPeak) midPeak = rsiArr[k];
                }
                if (Number.isFinite(midPeak) && lastRSI > midPeak + 1.0 && midPeak < 62) {
                    momentumShift = { dir: 'bull', type: 'failure_swing', label: 'RSI Boğa Başarısız Salınım' };
                }
            }
        }
        // 2) Ayı Failure Swing: tepe1 >= 64 -> ara dip -> tepe2 < tepe1 - 2 -> lastRSI ara dibi aşağı kırdı
        if (!momentumShift && pHighs.length >= 2) {
            const h2 = pHighs[pHighs.length - 1];
            const h1 = pHighs[pHighs.length - 2];
            if ((n - 1 - h2.idx) <= 14 && (h2.idx - h1.idx) >= 4 && h1.rsi >= 64 && h2.rsi < h1.rsi - 2.0) {
                let midValley = Infinity;
                for (let k = h1.idx + 1; k < h2.idx; k++) {
                    if (Number.isFinite(rsiArr[k]) && rsiArr[k] < midValley) midValley = rsiArr[k];
                }
                if (Number.isFinite(midValley) && lastRSI < midValley - 1.0 && midValley > 38) {
                    momentumShift = { dir: 'bear', type: 'failure_swing', label: 'RSI Ayı Başarısız Salınım' };
                }
            }
        }
        // 3) Son 5 barda 50 orta çizgisini net yukarı/aşağı kırma
        if (!momentumShift && n >= period + 7) {
            let minRecent = Infinity;
            let maxRecent = -Infinity;
            for (let k = Math.max(0, n - 6); k < n - 1; k++) {
                if (Number.isFinite(rsiArr[k])) {
                    if (rsiArr[k] < minRecent) minRecent = rsiArr[k];
                    if (rsiArr[k] > maxRecent) maxRecent = rsiArr[k];
                }
            }
            if (minRecent < 47 && lastRSI >= 51.5) {
                momentumShift = { dir: 'bull', type: 'midline_cross', label: 'RSI 50 Yukarı Kırılımı' };
            } else if (maxRecent > 53 && lastRSI <= 48.5) {
                momentumShift = { dir: 'bear', type: 'midline_cross', label: 'RSI 50 Aşağı Kırılımı' };
            }
        }
    }

    return { rsiArr, rsiData, rsiByTime, lastRSI, zoneLabel, zoneCls, signals, divConnectors, momentumShift };
}
