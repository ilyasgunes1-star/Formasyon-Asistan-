// =====================================================================
// RSI GÖRÜŞ HATTI (LINE-OF-SIGHT) UYUMSUZLUK MOTORU
// =====================================================================

import { calcWilderRSI } from './indicators.js';

export function analyzeRSI(bars, period = 14) {
    const n = bars.length;
    const rsiArr = calcWilderRSI(bars, period);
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
    for (let i = period + 3; i < n - 2; i++) {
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

    // Görüş Hattı (Line-of-Sight) Kontrolü: 5–95 bar penceresinde aradaki mumlar RSI bağlantı doğrusunu delmemeli.
    // Klasik uyumsuzlukta (regular) fiyatın b noktası, a'dan beri gerçek en düşük/en yüksek uç olmalı
    // (böylece 3 dipli / 3 tepeli geniş uyumsuzluklar ara dip yüzünden kesilmez).
    function hasClearLineOfSight(a, b, isHigh, useClose = true, isRegular = true) {
        const dx = b.idx - a.idx;
        if (dx < 5 || dx > 95) return false;
        if ((n - 1 - b.idx) > 35) return false;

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

    // Pozitif & Gizli Pozitif Uyumsuzluk (Dipler — son 3 pivot dibine kadar taranır)
    if (pLows.length >= 2) {
        let bestBull = null;
        const bMin = Math.max(1, pLows.length - 3);
        for (let bi = pLows.length - 1; bi >= bMin; bi--) {
            const b = pLows[bi];
            if ((n - 1 - b.idx) > 35) continue;
            for (let i = bi - 1; i >= Math.max(0, bi - 6); i--) {
                const a = pLows[i];
                const closeLower = b.close < a.close * 0.998;
                const wickLower = b.price < a.price * 0.996 && b.close <= a.close * 1.005;

                // 1) Klasik Pozitif Uyumsuzluk (Kapanış öncelikli, tutarlı fitil destekli)
                // İlk yakın dipte durmak yerine tüm penceredeki en güçlü başlangıç dibini seçer
                if (b.rsi >= a.rsi + 2.0 && (closeLower || wickLower)) {
                    const useClose = closeLower;
                    if (hasClearLineOfSight(a, b, false, useClose, true)) {
                        const cand = {
                            kind: 'regular',
                            a,
                            b,
                            rsiDelta: b.rsi - a.rsi,
                            signal: {
                                dir: 'bull',
                                title: 'Pozitif Uyumsuzluk',
                                desc: `Fiyat daha düşük dip yaparken RSI yükseldi (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
                            },
                            connector: { dir: 'bull', label: 'Poz. Uyum.', a, b }
                        };
                        if (!bestBull || bestBull.kind !== 'regular' || cand.rsiDelta > bestBull.rsiDelta + 0.8) {
                            bestBull = cand;
                        }
                    }
                } else if (!bestBull && b.close > a.close * 1.002 && b.price > a.price * 1.002 && b.rsi <= a.rsi - 2.0) {
                    // 2) Gizli Pozitif Uyumsuzluk
                    if (hasClearLineOfSight(a, b, false, true, false)) {
                        bestBull = {
                            kind: 'hidden',
                            a,
                            b,
                            rsiDelta: a.rsi - b.rsi,
                            signal: {
                                dir: 'bull',
                                title: 'Gizli Pozitif Uyumsuzluk',
                                desc: `Yükselen dip yapısında RSI soğudu (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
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

    // Negatif & Gizli Negatif Uyumsuzluk (Tepeler — son 3 pivot tepesine kadar taranır)
    if (pHighs.length >= 2) {
        let bestBear = null;
        const bMin = Math.max(1, pHighs.length - 3);
        for (let bi = pHighs.length - 1; bi >= bMin; bi--) {
            const b = pHighs[bi];
            if ((n - 1 - b.idx) > 35) continue;
            for (let i = bi - 1; i >= Math.max(0, bi - 6); i--) {
                const a = pHighs[i];
                const closeHigher = b.close > a.close * 1.002;
                const wickHigher = b.price > a.price * 1.004 && b.close >= a.close * 0.995;

                // 1) Klasik Negatif Uyumsuzluk (Kapanış öncelikli, tutarlı fitil destekli)
                if (b.rsi <= a.rsi - 2.0 && (closeHigher || wickHigher)) {
                    const useClose = closeHigher;
                    if (hasClearLineOfSight(a, b, true, useClose, true)) {
                        const cand = {
                            kind: 'regular',
                            a,
                            b,
                            rsiDelta: a.rsi - b.rsi,
                            signal: {
                                dir: 'bear',
                                title: 'Negatif Uyumsuzluk',
                                desc: `Fiyat yeni tepe yaparken RSI zayıfladı (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
                            },
                            connector: { dir: 'bear', label: 'Neg. Uyum.', a, b }
                        };
                        if (!bestBear || bestBear.kind !== 'regular' || cand.rsiDelta > bestBear.rsiDelta + 0.8) {
                            bestBear = cand;
                        }
                    }
                } else if (!bestBear && b.close < a.close * 0.998 && b.price < a.price * 0.998 && b.rsi >= a.rsi + 2.0) {
                    // 2) Gizli Negatif Uyumsuzluk
                    if (hasClearLineOfSight(a, b, true, true, false)) {
                        bestBear = {
                            kind: 'hidden',
                            a,
                            b,
                            rsiDelta: b.rsi - a.rsi,
                            signal: {
                                dir: 'bear',
                                title: 'Gizli Negatif Uyumsuzluk',
                                desc: `Alçalan tepe yapısında RSI aşırı şişti (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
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

    return { rsiArr, rsiData, rsiByTime, lastRSI, zoneLabel, zoneCls, signals, divConnectors };
}
