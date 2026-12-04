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

    // RSI Pivotları (3 bar pencere)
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
        if (isH) pHighs.push({ idx: i, time: bars[i].time, rsi: rv, price: bars[i].high, close: bars[i].close });
        if (isL) pLows.push({ idx: i, time: bars[i].time, rsi: rv, price: bars[i].low, close: bars[i].close });
    }

    // Görüş Hattı (Line-of-Sight) Kontrolü: 5–50 bar penceresinde aradaki mumlar bağlantı doğrusunu delmemeli
    function hasClearLineOfSight(a, b, isHigh) {
        const dx = b.idx - a.idx;
        if (dx < 5 || dx > 50) return false;
        if ((n - 1 - b.idx) > 35) return false;
        for (let k = a.idx + 1; k < b.idx; k++) {
            const t = (k - a.idx) / dx;
            const rLine = a.rsi + (b.rsi - a.rsi) * t;
            const pLine = a.close + (b.close - a.close) * t;
            const rk = rsiArr[k];
            if (!Number.isFinite(rk)) continue;
            if (isHigh) {
                if (rk > rLine + 1.5) return false;
                if (bars[k].close > pLine * 1.006) return false;
            } else {
                if (rk < rLine - 1.5) return false;
                if (bars[k].close < pLine * 0.994) return false;
            }
        }
        return true;
    }

    const signals = [];
    const divConnectors = [];

    // Pozitif & Gizli Pozitif Uyumsuzluk (Dipler)
    if (pLows.length >= 2) {
        const b = pLows[pLows.length - 1];
        for (let i = pLows.length - 2; i >= Math.max(0, pLows.length - 4); i--) {
            const a = pLows[i];
            if (!hasClearLineOfSight(a, b, false)) continue;
            if (b.price < a.price * 0.998 && b.rsi > a.rsi + 2.0) {
                signals.push({
                    dir: 'bull',
                    title: 'Pozitif Uyumsuzluk',
                    desc: `Fiyat daha düşük dip yaparken RSI yükseldi (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
                });
                divConnectors.push({ dir: 'bull', label: 'Poz. Uyum.', a, b });
                break;
            } else if (b.price > a.price * 1.002 && b.rsi < a.rsi - 2.0) {
                signals.push({
                    dir: 'bull',
                    title: 'Gizli Pozitif Uyumsuzluk',
                    desc: `Yükselen dip yapısında RSI soğudu (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
                });
                divConnectors.push({ dir: 'bull', label: 'Gizli Poz.', a, b });
                break;
            }
        }
    }

    // Negatif & Gizli Negatif Uyumsuzluk (Tepeler)
    if (pHighs.length >= 2) {
        const b = pHighs[pHighs.length - 1];
        for (let i = pHighs.length - 2; i >= Math.max(0, pHighs.length - 4); i--) {
            const a = pHighs[i];
            if (!hasClearLineOfSight(a, b, true)) continue;
            if (b.price > a.price * 1.002 && b.rsi < a.rsi - 2.0) {
                signals.push({
                    dir: 'bear',
                    title: 'Negatif Uyumsuzluk',
                    desc: `Fiyat yeni tepe yaparken RSI zayıfladı (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
                });
                divConnectors.push({ dir: 'bear', label: 'Neg. Uyum.', a, b });
                break;
            } else if (b.price < a.price * 0.998 && b.rsi > a.rsi + 2.0) {
                signals.push({
                    dir: 'bear',
                    title: 'Gizli Negatif Uyumsuzluk',
                    desc: `Alçalan tepe yapısında RSI aşırı şişti (${a.rsi.toFixed(1)} → ${b.rsi.toFixed(1)}).`
                });
                divConnectors.push({ dir: 'bear', label: 'Gizli Neg.', a, b });
                break;
            }
        }
    }

    return { rsiArr, rsiData, rsiByTime, lastRSI, zoneLabel, zoneCls, signals, divConnectors };
}
