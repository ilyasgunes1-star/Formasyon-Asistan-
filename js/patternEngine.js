// =====================================================================
// SIKI FORMASYON TARAYICI (26 OTOMATİK FORMASYON + MANUEL 4 NOKTA) — kitabi kurallar: js/patternRules.js
// + 22 MUM TEYİT FORMASYONU + RETEST + KAPANMAMIŞ MUM KORUMASI
// =====================================================================

import { findPivots } from './indicators.js?v=20261210a7';
import { PATTERN_RULES as R, MEET_PCT, barsFor, pctFor, risePctFor, heightMeasure } from './patternRules.js?v=20261210a7';

export function lineValAt(p1, p2, idx, isLog) {
    const dx = p2.idx - p1.idx;
    if (dx === 0) return p1.price;
    const t = (idx - p1.idx) / dx;
    if (isLog) {
        const y1 = Math.log(Math.max(p1.price, 1e-9));
        const y2 = Math.log(Math.max(p2.price, 1e-9));
        return Math.exp(y1 + (y2 - y1) * t);
    }
    return p1.price + (p2.price - p1.price) * t;
}

export function getBreakoutClearance(lineVal, atrVal) {
    if (!Number.isFinite(lineVal) || lineVal <= 0) return 0;
    const pctMargin = lineVal * 0.002;
    const atrMargin = (Number.isFinite(atrVal) && atrVal > 0)
        ? Math.min(atrVal * 0.14, lineVal * 0.015)
        : 0;
    return Math.max(pctMargin, atrMargin);
}

/**
 * Kırılım mumunun Kapanış Gücü (CLV: 0..1) ve Göreceli Hacmini (RVOL) ölçer.
 * - LONG kırılımda kapanış mumun en üst %28'indeyse (clv >= 0.72) ve RVOL >= 1.4 ise Güçlü Kırılım.
 * - Kapanış ters yönde derin fitil bırakmışsa (clv < 0.38) veya ters renkli zayıf kapanışsa Fitilli Zayıf Kapanış (tuzak riski).
 */
export function analyzeBreakoutQuality(bars, breakoutIdx, breakoutDir) {
    if (breakoutIdx === null || breakoutIdx < 0 || breakoutIdx >= bars.length || !breakoutDir) {
        return { clv: null, rvol: 0, isStrongBreakoutClose: false, isWeakCloseTrap: false };
    }
    const b = bars[breakoutIdx];
    const range = Math.max(b.high - b.low, 1e-9);
    const rawClv = (b.close - b.low) / range;
    const clv = breakoutDir === 'bull' ? rawClv : (1 - rawClv);
    const wrongColor = breakoutDir === 'bull' ? (b.close < b.open) : (b.close > b.open);

    let vSum = 0;
    let vCnt = 0;
    const vStart = Math.max(0, breakoutIdx - 20);
    for (let i = vStart; i < breakoutIdx; i++) {
        if (bars[i].volume > 0) {
            vSum += bars[i].volume;
            vCnt++;
        }
    }
    const avgVol = vCnt > 0 ? vSum / vCnt : 0;
    const rvol = avgVol > 0 ? b.volume / avgVol : 1;

    const isStrongBreakoutClose = !wrongColor && clv >= 0.72 && rvol >= 1.4;
    const isWeakCloseTrap = clv < 0.38 || (wrongColor && clv < 0.50);

    return {
        clv: Number(clv.toFixed(2)),
        rvol: Number(rvol.toFixed(2)),
        isStrongBreakoutClose,
        isWeakCloseTrap
    };
}

/**
 * Likidite Süpürme (Stop Hunt / Fakeout):
 * Kırılım öncesi son 8 barda fiyatın karşı kenarı fitille delip aynı mumda içeri geri kapanmasını yakalar.
 */
function detectLiquiditySweep(bars, u1, u2, l1, l2, searchStart, searchEnd, isLog, preferredDir) {
    const start = Math.max(searchStart, searchEnd - 8);
    let bullSweep = null;
    let bearSweep = null;
    for (let i = start; i <= searchEnd; i++) {
        const b = bars[i];
        const r = lineValAt(u1, u2, i, isLog);
        const s = lineValAt(l1, l2, i, isLog);
        if (r <= s) continue;
        // Destek altına fitille inip tekrar destek üzerinde kapanma -> Boğa likidite süpürmesi
        if (b.low < s * 0.9985 && b.close > s && Math.min(b.open, b.close) >= s * 0.996) {
            bullSweep = { dir: 'bull', idx: i, time: b.time, price: b.low };
        }
        // Direnç üstüne fitille çıkıp tekrar direnç altında kapanma -> Ayı likidite süpürmesi
        if (b.high > r * 1.0015 && b.close < r && Math.max(b.open, b.close) <= r * 1.004) {
            bearSweep = { dir: 'bear', idx: i, time: b.time, price: b.high };
        }
    }
    if (preferredDir === 'bull') return bullSweep;
    if (preferredDir === 'bear') return bearSweep;
    if (bullSweep && bearSweep) return bullSweep.idx >= bearSweep.idx ? bullSweep : bearSweep;
    return bullSweep || bearSweep || null;
}

/**
 * Bayrak (Flag) ve Flama (Pennant) için formasyon öncesi sert hareket direğini (pole) kontrol eder.
 */
function detectImpulsePole(bars, patStartIdx, atrArr) {
    if (patStartIdx < 6) return null;
    const lookbackStart = Math.max(0, patStartIdx - 18);
    const endIdx = Math.max(lookbackStart + 4, patStartIdx);
    const refAtr = (atrArr && Number.isFinite(atrArr[endIdx]) && atrArr[endIdx] > 0)
        ? atrArr[endIdx]
        : (bars[endIdx].close * 0.02);

    let minLo = Infinity;
    let minIdx = lookbackStart;
    let maxHi = -Infinity;
    let maxIdx = lookbackStart;

    for (let i = lookbackStart; i <= endIdx; i++) {
        if (bars[i].low < minLo) { minLo = bars[i].low; minIdx = i; }
        if (bars[i].high > maxHi) { maxHi = bars[i].high; maxIdx = i; }
    }

    const bullMove = maxHi - minLo;
    const bullPct = minLo > 0 ? (bullMove / minLo) * 100 : 0;
    if (minIdx < maxIdx && (maxIdx - minIdx) >= 3 && (endIdx - maxIdx) <= 4) {
        if (bullPct >= 4.0 && bullMove >= refAtr * 2.5) {
            return { dir: 'bull', startIdx: minIdx, endIdx: maxIdx, height: bullMove, pct: bullPct, poleHigh: maxHi, poleLow: minLo };
        }
    }

    const bearMove = maxHi - minLo;
    const bearPct = maxHi > 0 ? (bearMove / maxHi) * 100 : 0;
    if (maxIdx < minIdx && (minIdx - maxIdx) >= 3 && (endIdx - minIdx) <= 4) {
        if (bearPct >= 4.0 && bearMove >= refAtr * 2.5) {
            return { dir: 'bear', startIdx: maxIdx, endIdx: minIdx, height: bearMove, pct: bearPct, poleHigh: maxHi, poleLow: minLo };
        }
    }

    return null;
}

function countDistinctTouches(indices, minGap = 3) {
    if (!indices.length) return 0;
    const sorted = indices.slice().sort((a, b) => a - b);
    let count = 1;
    let last = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] - last >= minGap) {
            count++;
            last = sorted[i];
        }
    }
    return count;
}

// [BUL] en az dokunuş (3 + 2) şartı olan iki çizgili formasyonlar
const TOUCH_RULE_KEYS = {
    asc_triangle: R.triangle.minTouches,
    desc_triangle: R.triangle.minTouches,
    sym_triangle: R.triangle.minTouches,
    horiz_channel: R.rectangle.minTouches,
    rising_wedge: R.wedge.minTouches,
    falling_wedge: R.wedge.minTouches,
    asc_channel: R.channel.minTouches,
    desc_channel: R.channel.minTouches
};

/**
 * 2 çizgili sıkışma / kanal / bayrak / flama adayını değerlendirir.
 */
export function evaluateCandidate(
    bars,
    u1,
    u2,
    l1,
    l2,
    isManual,
    atrArr,
    squeeze,
    liveLastBar,
    scaleMode = 'log',
    strictTouches = false,
    timeframe = '1d'
) {
    const n = bars.length;
    if (u2.idx <= u1.idx || l2.idx <= l1.idx) return null;
    const isLog = scaleMode === 'log';

    const startCommon = Math.max(u1.idx, l1.idx);
    const minStart = Math.min(u1.idx, l1.idx);
    const endLine = Math.max(u2.idx, l2.idx);
    const totalSpan = Math.max(1, endLine - minStart);
    const overlapSpan = endLine - startCommon;
    const overlapRatio = overlapSpan / totalSpan;

    if (!isManual) {
        if (overlapRatio < 0.50) return null;
        if (endLine < n - 30) return null;
        if ((n - 1 - minStart) < 12) return null;
    }

    const initRes = lineValAt(u1, u2, startCommon, isLog);
    const initSup = lineValAt(l1, l2, startCommon, isLog);
    if (initRes <= initSup * 1.004) return null;
    const initH = initRes - initSup;

    // Kırılım arama (son 8 bar — ATR'ye uyarlı gürültü filtresiyle)
    let breakoutDir = null;
    let breakoutIdx = null;
    let failedBreakout = false;
    const searchFrom = Math.max(endLine, n - 8);
    for (let i = searchFrom; i < n; i++) {
        const r = lineValAt(u1, u2, i, isLog);
        const s = lineValAt(l1, l2, i, isLog);
        if (r <= s) break;
        const atrAtI = (atrArr && Number.isFinite(atrArr[i]) && atrArr[i] > 0) ? atrArr[i] : null;
        const clrR = getBreakoutClearance(r, atrAtI);
        const clrS = getBreakoutClearance(s, atrAtI);
        if (bars[i].close > r + clrR) {
            breakoutDir = 'bull';
            breakoutIdx = i;
            break;
        }
        if (bars[i].close < s - clrS) {
            breakoutDir = 'bear';
            breakoutIdx = i;
            break;
        }
    }

    // Düzeltme 5: Sahte Kırılım (İçeri Geri Dönüş / Failed Breakout) Koruması
    const curRes = lineValAt(u1, u2, n - 1, isLog);
    const curSup = lineValAt(l1, l2, n - 1, isLog);
    // A3: kapanmamış (canlı) son mum bu kesin karara girmez; yalnız canlı mumun içeri sarkması uyarı olarak işaretlenir
    let liveSlipWarning = false;
    const lastClosedIdx = liveLastBar ? n - 2 : n - 1;
    if (breakoutIdx !== null && liveLastBar && breakoutIdx < n - 1) {
        const lc = bars[n - 1].close;
        const tolR = Math.max(curRes * 0.004, 0);
        const tolS = Math.max(curSup * 0.004, 0);
        liveSlipWarning = (breakoutDir === 'bull' && lc < curRes - tolR) || (breakoutDir === 'bear' && lc > curSup + tolS);
    }
    if (breakoutIdx !== null && breakoutIdx < lastClosedIdx) {
        const lastC = bars[lastClosedIdx].close;
        const lastAtrVal = (atrArr && Number.isFinite(atrArr[lastClosedIdx]) && atrArr[lastClosedIdx] > 0) ? atrArr[lastClosedIdx] : null;
        const resAtLast = lineValAt(u1, u2, lastClosedIdx, isLog);
        const supAtLast = lineValAt(l1, l2, lastClosedIdx, isLog);
        const slipTolR = Math.max(resAtLast * 0.004, lastAtrVal ? lastAtrVal * 0.20 : 0);
        const slipTolS = Math.max(supAtLast * 0.004, lastAtrVal ? lastAtrVal * 0.20 : 0);
        let deepInsideCount = 0;
        for (let k = breakoutIdx + 1; k <= lastClosedIdx; k++) {
            const rk = lineValAt(u1, u2, k, isLog);
            const sk = lineValAt(l1, l2, k, isLog);
            if (breakoutDir === 'bull' && bars[k].close < rk - slipTolR) deepInsideCount++;
            else if (breakoutDir === 'bear' && bars[k].close > sk + slipTolS) deepInsideCount++;
        }
        const slippedBack =
            (breakoutDir === 'bull' && lastC < resAtLast - slipTolR) ||
            (breakoutDir === 'bear' && lastC > supAtLast + slipTolS) ||
            deepInsideCount >= 2;
        if (slippedBack) {
            if (!isManual) return null;
            failedBreakout = true;
            breakoutDir = null;
            breakoutIdx = null;
        }
    }

    // Apex (Kesişim) Koruması — Logaritmik / Lineer Ölçekle Tutarlı
    const checkEnd = breakoutIdx !== null ? breakoutIdx - 1 : n - 1;
    const preIdx = Math.max(startCommon, checkEnd);
    const preRes = lineValAt(u1, u2, preIdx, isLog);
    const preSup = lineValAt(l1, l2, preIdx, isLog);

    const initVisualH = isLog
        ? Math.log(Math.max(initRes, 1e-9) / Math.max(initSup, 1e-9))
        : (initRes - initSup);
    const preVisualH = isLog
        ? Math.log(Math.max(preRes, 1e-9) / Math.max(preSup, 1e-9))
        : (preRes - preSup);

    if (!isManual) {
        if (preRes <= preSup || preVisualH < initVisualH * 0.12) return null;
        if (breakoutIdx === null && curRes <= curSup) return null;
    }

    // Tam Aralık Gövde İhlali & Fitil Toleransı (U1'den / L1'den checkEnd'e)
    let bodyBreach = 0;
    let wickBreach = 0;
    const rawUTouches = [u1.idx, u2.idx];
    const rawLTouches = [l1.idx, l2.idx];
    const wickTol = 0.045;
    const touchTol = 0.035;

    for (let i = u1.idx; i <= checkEnd; i++) {
        const r = lineValAt(u1, u2, i, isLog);
        const s = lineValAt(l1, l2, i, isLog);
        const locH = Math.max(r - s, initH * 0.25);
        const bodyHi = Math.max(bars[i].open, bars[i].close);
        if (bodyHi > r + locH * 0.008) bodyBreach++;
        else if (bars[i].high > r + locH * wickTol) wickBreach++;
        if (Math.abs(bars[i].high - r) <= locH * touchTol) rawUTouches.push(i);
    }

    for (let i = l1.idx; i <= checkEnd; i++) {
        const r = lineValAt(u1, u2, i, isLog);
        const s = lineValAt(l1, l2, i, isLog);
        const locH = Math.max(r - s, initH * 0.25);
        const bodyLo = Math.min(bars[i].open, bars[i].close);
        if (bodyLo < s - locH * 0.008) bodyBreach++;
        else if (bars[i].low < s - locH * wickTol) wickBreach++;
        if (Math.abs(bars[i].low - s) <= locH * touchTol) rawLTouches.push(i);
    }

    const upperTouch = Math.max(2, countDistinctTouches(rawUTouches, 3));
    const lowerTouch = Math.max(2, countDistinctTouches(rawLTouches, 3));

    if (!isManual) {
        if (bodyBreach > 0) return null;
        if (wickBreach > 2) return null;
        if (strictTouches && (upperTouch + lowerTouch) < 5) return null;

        // Düzeltme 2: Havada Kalan Çizgiler & Dengesiz Temas Yayılımı Koruması
        const activeSpan = Math.max(1, checkEnd - startCommon);
        const firstUTouch = Math.min(...rawUTouches);
        const lastUTouch = Math.max(...rawUTouches);
        const firstLTouch = Math.min(...rawLTouches);
        const lastLTouch = Math.max(...rawLTouches);

        // Her iki çizginin son teması formasyonun son %62'lik kısmında tamamen kaybolmamış olmalı
        if (activeSpan >= 16) {
            if ((checkEnd - lastUTouch) / activeSpan > 0.62) return null;
            if ((checkEnd - lastLTouch) / activeSpan > 0.62) return null;
        }
        // Bir çizginin temasları yalnızca en başa sıkışıp kalan sürede havada kalmamalı
        if (activeSpan >= 20) {
            if ((lastUTouch - firstUTouch) / activeSpan < 0.25) return null;
            if ((lastLTouch - firstLTouch) / activeSpan < 0.25) return null;
        }
        // Boş / Tek Kenara Yaslı Kanal Koruması: fiyat iki kenar arasında gerçekten salınım yapmalı
        if (activeSpan >= 16) {
            let upZoneBars = 0;
            let loZoneBars = 0;
            let spanCnt = 0;
            for (let i = startCommon; i <= checkEnd; i++) {
                const r = lineValAt(u1, u2, i, isLog);
                const s = lineValAt(l1, l2, i, isLog);
                const mid = (r + s) * 0.5;
                if (bars[i].high >= mid) upZoneBars++;
                if (bars[i].low <= mid) loZoneBars++;
                spanCnt++;
            }
            if (spanCnt >= 16 && (upZoneBars / spanCnt < 0.15 || loZoneBars / spanCnt < 0.15)) {
                return null;
            }
        }
    }

    // Kitabi sınıflandırma (12 iki-çizgili yapı) — kurallar ve kaynaklar: js/patternRules.js
    // Eğimler formasyon YÜKSEKLİĞİNE oranla ölçülür (uRel/lRel): çizginin formasyon boyunca kayması /
    // başlangıç yüksekliği. Böylece "yatay" tanımı dar ve geniş formasyonlarda aynı anlamı taşır.
    const visDrift = (a, b) => (isLog
        ? Math.log(Math.max(b, 1e-9) / Math.max(a, 1e-9))
        : (b - a));
    const uRel = visDrift(initRes, preRes) / Math.max(initVisualH, 1e-9);
    const lRel = visDrift(initSup, preSup) / Math.max(initVisualH, 1e-9);
    const flat = R.flatRel;
    const widthRatio = preVisualH / Math.max(initVisualH, 1e-9);
    const converging = widthRatio < 0.88;
    const parallel = widthRatio >= 0.84 && widthRatio <= 1.22;
    const formDuration = checkEnd - minStart;
    const flagMaxBars = barsFor(R.flag.maxDays, timeframe);
    const wedgeMinBars = barsFor(R.wedge.minDays, timeframe);
    const pole = !isManual ? detectImpulsePole(bars, minStart, atrArr) : null;

    // Bayrak / Flama geri çekilme & yön tutarlılığı ([EM] yarı direk; [BUL] Flags):
    // Bayrak içi geri çekilme direğin en fazla %50'si olmalı VE direğe ters kırılan bayrak, bayrak sayılmaz.
    let flagValidBull = false;
    let flagValidBear = false;
    if (pole && pole.height > 0 && formDuration <= flagMaxBars) {
        let segLo = Infinity;
        let segHi = -Infinity;
        for (let i = minStart; i <= checkEnd; i++) {
            if (bars[i].low < segLo) segLo = bars[i].low;
            if (bars[i].high > segHi) segHi = bars[i].high;
        }
        if (pole.dir === 'bull') {
            const retr = (pole.poleHigh - segLo) / pole.height;
            flagValidBull = retr >= 0 && retr <= R.flag.maxPoleRetrace && breakoutDir !== 'bear';
        } else if (pole.dir === 'bear') {
            const retr = (segHi - pole.poleLow) / pole.height;
            flagValidBear = retr >= 0 && retr <= R.flag.maxPoleRetrace && breakoutDir !== 'bull';
        }
    }

    let name = 'Simetrik Üçgen';
    let bias = 'NÖTR';
    let conceptKey = 'sym_triangle';
    // [BUL] yükseklik: formasyondaki en yüksek tepe − en düşük dip (kırılım öncesi)
    let patHi = -Infinity;
    let patLo = Infinity;
    for (let i = minStart; i <= checkEnd; i++) {
        if (bars[i].high > patHi) patHi = bars[i].high;
        if (bars[i].low < patLo) patLo = bars[i].low;
    }
    let measure = null;
    let measureDir = null;
    // Bayrak/flama [BUL]: direk salınımı × oran, bayrağın dibine (yukarı) / tepesine (aşağı) eklenir;
    // TP2 için [EM] yarı direk: direk boyu kırılım noktasından.
    const poleMeasure = (dir) => {
        measure = heightMeasure('pole', pole.poleHigh, pole.poleLow, { anchorUp: patLo, anchorDown: patHi });
        measureDir = dir;
    };
    const isUp = (v) => v > flat;
    const isDown = (v) => v < -flat;
    const isFlat = (v) => Math.abs(v) <= flat;

    if (isFlat(uRel) && isUp(lRel)) {
        name = 'Yükselen Üçgen';
        bias = 'BOĞA';
        conceptKey = 'asc_triangle';
    } else if (isDown(uRel) && isFlat(lRel)) {
        name = 'Alçalan Üçgen';
        bias = 'AYI';
        conceptKey = 'desc_triangle';
    } else if (isDown(uRel) && isDown(lRel) && parallel) {
        if (flagValidBull) {
            name = 'Boğa Bayrağı';
            bias = 'BOĞA';
            conceptKey = 'bull_flag';
            poleMeasure('bull');
        } else {
            name = 'Alçalan Kanal';
            bias = 'NÖTR';
            conceptKey = 'desc_channel';
        }
    } else if (isUp(uRel) && isUp(lRel) && parallel) {
        if (flagValidBear) {
            name = 'Ayı Bayrağı';
            bias = 'AYI';
            conceptKey = 'bear_flag';
            poleMeasure('bear');
        } else {
            name = 'Yükselen Kanal';
            bias = 'NÖTR';
            conceptKey = 'asc_channel';
        }
    } else if (isDown(uRel) && isDown(lRel) && converging) {
        // Alçalan Takoz: iki çizgi de iner, üst çizgi daha dik iner (daralma). [EM]: 3 haftadan kısası flamadır.
        if (flagValidBull) {
            name = 'Boğa Bayrağı';
            bias = 'BOĞA';
            conceptKey = 'bull_flag';
            poleMeasure('bull');
        } else if (formDuration >= wedgeMinBars || isManual) {
            name = 'Alçalan Takoz';
            bias = 'BOĞA';
            conceptKey = 'falling_wedge';
            // [BUL]: yukarı kırılımda hedef formasyonun en yüksek tepesidir.
            measure = heightMeasure('level', patHi, patLo, { level: patHi });
        } else if (!isManual) {
            return null;
        }
    } else if (isUp(uRel) && isUp(lRel) && converging) {
        // Yükselen Takoz: iki çizgi de yükselir, alt çizgi daha dik çıkar (daralma).
        if (flagValidBear) {
            name = 'Ayı Bayrağı';
            bias = 'AYI';
            conceptKey = 'bear_flag';
            poleMeasure('bear');
        } else if (formDuration >= wedgeMinBars || isManual) {
            name = 'Yükselen Takoz';
            bias = 'AYI';
            conceptKey = 'rising_wedge';
            // [BUL]: aşağı kırılımda hedef formasyonun en düşük dibidir.
            measure = heightMeasure('level', patHi, patLo, { level: patLo });
        } else if (!isManual) {
            return null;
        }
    } else if (isFlat(uRel) && isFlat(lRel)) {
        name = 'Yatay Kanal (Dikdörtgen)';
        bias = 'NÖTR';
        conceptKey = 'horiz_channel';
    } else if (isDown(uRel) && isUp(lRel)) {
        if (flagValidBull) {
            name = 'Boğa Flaması';
            bias = 'BOĞA';
            conceptKey = 'bull_pennant';
            poleMeasure('bull');
        } else if (flagValidBear) {
            name = 'Ayı Flaması';
            bias = 'AYI';
            conceptKey = 'bear_pennant';
            poleMeasure('bear');
        } else {
            name = 'Simetrik Üçgen';
            bias = 'NÖTR';
            conceptKey = 'sym_triangle';
        }
    } else if (isUp(uRel) && isDown(lRel) && widthRatio > 1.12 && widthRatio <= 3.4) {
        // [EM] Genişleyen formasyon: en az 5 dönüş noktası (3 tepe + 2 dip ya da tersi).
        if (!isManual && (upperTouch < 2 || lowerTouch < 2 || (upperTouch + lowerTouch) < R.broadening.minTouches)) {
            return null;
        }
        // [EM]: genişleyen formasyon çoğunlukla yükseliş sonundaki tepelerde görülür ve ayı eğilimlidir.
        let priorMinBw = Infinity;
        for (let k = Math.max(0, minStart - 45); k <= minStart; k++) {
            if (bars[k].low < priorMinBw) priorMinBw = bars[k].low;
        }
        const bwHeight = Math.max(initRes - initSup, 1e-9);
        let priorMaxBw = -Infinity;
        for (let k = Math.max(0, minStart - 45); k <= minStart; k++) {
            if (bars[k].high > priorMaxBw) priorMaxBw = bars[k].high;
        }
        const priorUp = Number.isFinite(priorMinBw) && (initSup - priorMinBw) >= bwHeight * 0.55;
        // [BUL] Broadening Bottom: formasyona düşüşle gelinir; kırılım her iki yöne olabilir.
        const priorDown = !priorUp && Number.isFinite(priorMaxBw) && (priorMaxBw - initRes) >= bwHeight * 0.55;
        name = priorUp ? 'Genişleyen Tepe (Megafon)' : priorDown ? 'Genişleyen Dip (Megafon)' : 'Genişleyen Formasyon (Megafon)';
        bias = priorUp ? 'AYI' : 'NÖTR';
        conceptKey = 'broadening_wedge';
        // [BUL]: yükseklik (en yüksek tepe − en düşük dip) × oran; yukarıda en yüksek tepeye,
        // aşağıda en düşük dibe eklenir.
        measure = heightMeasure('height', patHi, patLo, {
            anchorUp: patHi,
            anchorDown: patLo,
            meet: priorDown ? MEET_PCT.broadening_bottom : undefined
        });
    } else if (!isManual) {
        return null;
    }

    // [BUL] dokunuş şartı: üçgen, dikdörtgen ve takozda bir çizgiye en az 3, diğerine en az 2 temas
    const touchRule = TOUCH_RULE_KEYS[conceptKey];
    if (!isManual && touchRule && (upperTouch < 2 || lowerTouch < 2 || (upperTouch + lowerTouch) < touchRule)) {
        return null;
    }
    if (!measure) measure = heightMeasure('height', patHi, patLo);
    if (!measure.meet && MEET_PCT[conceptKey]) measure.meet = MEET_PCT[conceptKey];

    // Üçgen Tepe (Apex) Sıkışma Zamanlaması (kalite puanında kullanılır). Not: "%92+ uca yapışmış" eleme kontrolü
    // kaldırıldı — daralma %88'i geçen adaylar yukarıda zaten eleniyor, kontrol hiç çalışmıyordu (ölü kod).
    const isTriangle = conceptKey === 'asc_triangle' || conceptKey === 'desc_triangle' || conceptKey === 'sym_triangle';
    const apexProgress = 1 - widthRatio;

    // Hacim Daralması
    const midIdx = Math.floor((startCommon + checkEnd) / 2);
    let volFirst = 0;
    let volSecond = 0;
    let c1 = 0;
    let c2 = 0;
    for (let i = startCommon; i <= checkEnd; i++) {
        if (i <= midIdx) {
            volFirst += bars[i].volume;
            c1++;
        } else {
            volSecond += bars[i].volume;
            c2++;
        }
    }
    const vAvg1 = c1 ? volFirst / c1 : 0;
    const vAvg2 = c2 ? volSecond / c2 : 0;
    const volContractPct = vAvg1 > 0 ? Math.round(((vAvg1 - vAvg2) / vAvg1) * 100) : 0;

    // Paket 1: Kapanmamış Mum Koruması, ATR Kırılım Gücü, Tükeniş Kırılımı (EP İstisnası) & Retest Onayı
    const boQual = analyzeBreakoutQuality(bars, breakoutIdx, breakoutDir);
    const isPreliminaryBreakout = Boolean(liveLastBar && breakoutIdx === n - 1);
    let breakoutAtrRatio = 0;
    let isWeakBreakout = false;
    let isExhaustionBreakout = false;
    let isBreakawayGapEp = false;
    let retestConfirmed = false;
    let retestIdx = null;

    if (breakoutIdx !== null) {
        const bb = bars[breakoutIdx];
        const atrV = (atrArr && atrArr[breakoutIdx]) || (bb.close * 0.02);
        breakoutAtrRatio = atrV > 0 ? Math.abs(bb.close - bb.open) / atrV : 1;
        if (breakoutAtrRatio < 0.35) isWeakBreakout = true;

        const boLineVal = breakoutDir === 'bull'
            ? lineValAt(u1, u2, breakoutIdx, isLog)
            : lineValAt(l1, l2, breakoutIdx, isLog);
        const boRange = bb.high - bb.low;
        const boClearDist = breakoutDir === 'bull' ? (bb.close - boLineVal) : (boLineVal - bb.close);
        if (atrV > 0 && boRange >= atrV * 2.6 && boClearDist >= atrV * 1.6) {
            const epClvOk = Number.isFinite(boQual.clv) && boQual.clv >= 0.72;
            const epRvolOk = Number.isFinite(boQual.rvol) && boQual.rvol >= 2.0;
            let preTightBase = Boolean((squeeze && squeeze.isSqueeze) || volContractPct >= 10);
            if (!preTightBase && breakoutIdx >= 5) {
                const winStart = Math.max(0, breakoutIdx - 10);
                let hi10 = -Infinity, lo10 = Infinity, sumR10 = 0, cnt10 = 0;
                for (let k = winStart; k < breakoutIdx; k++) {
                    if (bars[k].high > hi10) hi10 = bars[k].high;
                    if (bars[k].low < lo10) lo10 = bars[k].low;
                    sumR10 += (bars[k].high - bars[k].low);
                    cnt10++;
                }
                const avgR10 = cnt10 > 0 ? sumR10 / cnt10 : atrV;
                const refC = bars[breakoutIdx - 1].close || bb.open || 1;
                const baseSpreadPct = (hi10 - lo10) / refC;
                if (avgR10 <= atrV * 1.15 || baseSpreadPct <= 0.12) preTightBase = true;
            }
            if (epClvOk && epRvolOk && preTightBase) {
                isBreakawayGapEp = true;
            } else {
                isExhaustionBreakout = true;
            }
        }

        // Retest: kırılımdan 1–6 bar sonra kırılan çizgiye geri dönüp çizgi üzerinde tutunma
        if (breakoutIdx < n - 1) {
            for (let r = breakoutIdx + 1; r < Math.min(n, breakoutIdx + 7); r++) {
                const rb = bars[r];
                const rLine = lineValAt(u1, u2, r, isLog);
                const sLine = lineValAt(l1, l2, r, isLog);
                if (breakoutDir === 'bull' && rb.low <= rLine * 1.008 && rb.close > rLine) {
                    retestConfirmed = true;
                    retestIdx = r;
                    break;
                }
                if (breakoutDir === 'bear' && rb.high >= sLine * 0.992 && rb.close < sLine) {
                    retestConfirmed = true;
                    retestIdx = r;
                    break;
                }
            }
        }
    }

    const sweepEnd = breakoutIdx !== null ? breakoutIdx - 1 : n - 1;
    const liquiditySweep = detectLiquiditySweep(
        bars,
        u1,
        u2,
        l1,
        l2,
        startCommon,
        sweepEnd,
        isLog,
        breakoutDir
    );

    // Kalite Puanı (0–100) ve Formasyon Skoru (0–35)
    let quality = 46;
    quality += Math.min(20, Math.round((overlapRatio - 0.45) * 40));
    quality += Math.min(18, (Math.min(upperTouch, 4) + Math.min(lowerTouch, 4)) * 2.5);
    if (volContractPct > 10) quality += 8;
    if (squeeze && squeeze.isSqueeze) quality += 8;
    if (retestConfirmed) quality += 8;
    if (liquiditySweep) quality += 6;
    if (boQual.isStrongBreakoutClose) quality += 5;
    if (conceptKey === 'bull_flag' || conceptKey === 'bear_flag' || conceptKey === 'bull_pennant' || conceptKey === 'bear_pennant') {
        quality += 4;
    }
    if (isTriangle) {
        // [EM]: kırılım tabandan apex'e giden yolun 1/2–3/4'ü arasında en güvenilirdir; 3/4'ten sonra güç kaybeder.
        if (apexProgress >= 0.5 && apexProgress <= R.triangle.lateApex) quality += 5;
        else if (apexProgress > R.triangle.lateApex) quality -= 10;
    }
    if (conceptKey === 'broadening_wedge') {
        if ((upperTouch + lowerTouch) >= 5) quality += 6;
        else quality -= 10;
    }
    // Takozlarda doğal yöne ters kırılımlara temkin cezası (hacimli güçlü kırılım hariç)
    const counterBiasWedge =
        (conceptKey === 'falling_wedge' && breakoutDir === 'bear') ||
        (conceptKey === 'rising_wedge' && breakoutDir === 'bull');
    if (counterBiasWedge && !boQual.isStrongBreakoutClose) {
        quality -= 6;
    }
    quality -= wickBreach * 5;
    quality -= bodyBreach * 14;
    if (isWeakBreakout) quality -= 10;
    if (boQual.isWeakCloseTrap) quality -= 10;
    if (isExhaustionBreakout) quality -= 8;
    quality = Math.max(15, Math.min(98, Math.round(quality)));

    let score = Math.round((quality / 100) * 35);
    if (breakoutDir && !isWeakBreakout && !boQual.isWeakCloseTrap && !isExhaustionBreakout) score = Math.min(35, score + 3);

    return {
        name,
        bias,
        conceptKey,
        u1,
        u2,
        l1,
        l2,
        startCommon,
        initRes,
        initSup,
        measure,
        measureDir,
        isLateApex: isTriangle && apexProgress > R.triangle.lateApex,
        curRes,
        curSup,
        overlapPct: Math.round(overlapRatio * 100),
        upperTouch,
        lowerTouch,
        bodyBreach,
        wickBreach,
        volContractPct,
        breakoutDir,
        breakoutIdx,
        failedBreakout,
        liveSlipWarning,
        isPreliminaryBreakout,
        breakoutAtrRatio,
        isWeakBreakout,
        isExhaustionBreakout,
        isBreakawayGapEp,
        isSqueeze: Boolean(squeeze && squeeze.isSqueeze),
        clv: boQual.clv,
        rvol: boQual.rvol,
        isStrongBreakoutClose: boQual.isStrongBreakoutClose,
        isWeakCloseTrap: boQual.isWeakCloseTrap,
        liquiditySweep,
        retestConfirmed,
        retestIdx,
        quality,
        score,
        barCount: n - minStart,
        chartShape: pole && (conceptKey === 'bull_flag' || conceptKey === 'bear_flag' || conceptKey === 'bull_pennant' || conceptKey === 'bear_pennant')
            ? {
                kind: 'flagpole',
                polePoints: [
                    { time: bars[pole.startIdx].time, value: pole.dir === 'bull' ? bars[pole.startIdx].low : bars[pole.startIdx].high },
                    { time: bars[pole.endIdx].time, value: pole.dir === 'bull' ? bars[pole.endIdx].high : bars[pole.endIdx].low }
                ],
                dir: pole.dir
            }
            : null
    };
}

/**
 * Boyun çizgili dönüş formasyonu adayını (OBO, TOBO, İkili Tepe/Dip, Fincan & Kulp) ortak veri yapısına dönüştürür.
 * Düzeltme 1 ve Düzeltme 2 ile 1:1 uyumlu: kırılan boyun çizgisi u1/u2 (BOĞA) veya l1/l2 (AYI) olarak tanımlanır.
 */
function buildReversalCandidate({
    bars,
    name,
    bias,
    conceptKey,
    dir,
    u1,
    u2,
    l1,
    l2,
    initRes,
    initSup,
    searchStartIdx,
    startIdx,
    contour,
    markers,
    atrArr,
    squeeze,
    liveLastBar,
    scaleMode,
    symmetryBonus = 0,
    touchCount = 3,
    invalidationLevel = null,
    measure = null,
    requirePriorTrend = null
}) {
    const n = bars.length;
    const isLog = scaleMode === 'log';

    // B1: Son tepe/dip (sağ omuz) sonrasından bugüne baş (en uç tepe/dip) ötesinde kapanış formasyonu bozar
    if (Number.isFinite(invalidationLevel)) {
        for (let k = Math.max(0, searchStartIdx); k < n; k++) {
            if (dir === 'bull' ? bars[k].close < invalidationLevel * 0.995 : bars[k].close > invalidationLevel * 1.005) return null;
        }
    }

    const curRes = lineValAt(u1, u2, n - 1, isLog);
    const curSup = lineValAt(l1, l2, n - 1, isLog);
    const patHeight = Math.max(initRes - initSup, 1e-9);

    // Düzeltme 6: Dönüş formasyonlarında öncül trend şartı
    // (OBO/İkili-Üçlü Tepe öncesinde yükseliş; TOBO/İkili-Üçlü Dip öncesinde düşüş olmalı)
    const needsPriorTrend = requirePriorTrend !== null
        ? Boolean(requirePriorTrend)
        : (conceptKey !== 'cup_handle' && conceptKey !== 'inv_cup_handle');
    if (needsPriorTrend) {
        if (startIdx < 6) return null;
        const lookStart = Math.max(0, startIdx - 45);
        if (dir === 'bear') {
            let priorMin = Infinity;
            for (let k = lookStart; k <= startIdx; k++) {
                if (bars[k].low < priorMin) priorMin = bars[k].low;
            }
            const priorRise = initRes - priorMin;
            if (priorRise < Math.max(patHeight * 0.55, initRes * 0.03)) return null;
        } else {
            let priorMax = -Infinity;
            for (let k = lookStart; k <= startIdx; k++) {
                if (bars[k].high > priorMax) priorMax = bars[k].high;
            }
            const priorDrop = priorMax - initSup;
            if (priorDrop < Math.max(patHeight * 0.55, initSup * 0.03)) return null;
        }
    }

    let breakoutDir = null;
    let breakoutIdx = null;
    const searchFrom = Math.max(0, searchStartIdx);

    for (let i = searchFrom; i < n; i++) {
        const atrAtI = (atrArr && Number.isFinite(atrArr[i]) && atrArr[i] > 0) ? atrArr[i] : null;
        if (dir === 'bull') {
            const neck = lineValAt(u1, u2, i, isLog);
            if (bars[i].close > neck + getBreakoutClearance(neck, atrAtI)) {
                breakoutDir = 'bull';
                breakoutIdx = i;
                break;
            }
        } else {
            const neck = lineValAt(l1, l2, i, isLog);
            if (bars[i].close < neck - getBreakoutClearance(neck, atrAtI)) {
                breakoutDir = 'bear';
                breakoutIdx = i;
                break;
            }
        }
    }

    const lastClose = bars[n - 1].close;

    // Düzeltme 5: Boyun kırılımı sonrası içeri geri dönen sahte kırılımı (fakeout) ele
    if (breakoutIdx !== null && breakoutIdx < n - 1) {
        const lastAtrVal = (atrArr && Number.isFinite(atrArr[n - 1]) && atrArr[n - 1] > 0) ? atrArr[n - 1] : null;
        const slipTol = dir === 'bull'
            ? Math.max(curRes * 0.004, lastAtrVal ? lastAtrVal * 0.20 : 0)
            : Math.max(curSup * 0.004, lastAtrVal ? lastAtrVal * 0.20 : 0);
        let deepInsideCount = 0;
        for (let k = breakoutIdx + 1; k < n; k++) {
            const neckK = dir === 'bull' ? lineValAt(u1, u2, k, isLog) : lineValAt(l1, l2, k, isLog);
            if (dir === 'bull' && bars[k].close < neckK - slipTol) deepInsideCount++;
            else if (dir === 'bear' && bars[k].close > neckK + slipTol) deepInsideCount++;
        }
        const slippedBack =
            (dir === 'bull' && lastClose < curRes - slipTol) ||
            (dir === 'bear' && lastClose > curSup + slipTol) ||
            deepInsideCount >= 2;
        if (slippedBack) return null;
    }

    // Boyun kırılımı yoksa fiyat boyun çizgisine makul mesafede olmalı (erken sahte dönüşleri önle)
    if (breakoutIdx === null) {
        const neckNow = dir === 'bull' ? curRes : curSup;
        const distToNeck = dir === 'bull' ? (neckNow - lastClose) : (lastClose - neckNow);
        if (distToNeck < -patHeight * 0.1 || distToNeck > patHeight * 0.58) return null;
    } else if (n - 1 - breakoutIdx > 8) {
        return null;
    }

    // Hacim daralması
    const endCheck = breakoutIdx !== null ? breakoutIdx - 1 : n - 1;
    const midIdx = Math.floor((startIdx + endCheck) / 2);
    let v1 = 0, v2 = 0, c1 = 0, c2 = 0;
    for (let i = startIdx; i <= endCheck; i++) {
        if (i <= midIdx) { v1 += bars[i].volume; c1++; }
        else { v2 += bars[i].volume; c2++; }
    }
    const volContractPct = (c1 && v1 > 0) ? Math.round(((v1 / c1 - (c2 ? v2 / c2 : 0)) / (v1 / c1)) * 100) : 0;

    const boQual = analyzeBreakoutQuality(bars, breakoutIdx, breakoutDir);

    // Kırılım sonrası ATR gücü, Tükeniş Kırılımı (EP İstisnası) & Retest kontrolü
    const isPreliminaryBreakout = Boolean(liveLastBar && breakoutIdx === n - 1);
    let breakoutAtrRatio = 0;
    let isWeakBreakout = false;
    let isExhaustionBreakout = false;
    let isBreakawayGapEp = false;
    let retestConfirmed = false;
    let retestIdx = null;

    if (breakoutIdx !== null) {
        const bb = bars[breakoutIdx];
        const atrV = (atrArr && atrArr[breakoutIdx]) || (bb.close * 0.02);
        breakoutAtrRatio = atrV > 0 ? Math.abs(bb.close - bb.open) / atrV : 1;
        if (breakoutAtrRatio < 0.35) isWeakBreakout = true;

        const neckAtBo = dir === 'bull' ? lineValAt(u1, u2, breakoutIdx, isLog) : lineValAt(l1, l2, breakoutIdx, isLog);
        const boRange = bb.high - bb.low;
        const boClearDist = dir === 'bull' ? (bb.close - neckAtBo) : (neckAtBo - bb.close);
        if (atrV > 0 && boRange >= atrV * 2.6 && boClearDist >= atrV * 1.6) {
            const epClvOk = Number.isFinite(boQual.clv) && boQual.clv >= 0.72;
            const epRvolOk = Number.isFinite(boQual.rvol) && boQual.rvol >= 2.0;
            let preTightBase = Boolean((squeeze && squeeze.isSqueeze) || volContractPct >= 10);
            if (!preTightBase && breakoutIdx >= 5) {
                const winStart = Math.max(0, breakoutIdx - 10);
                let hi10 = -Infinity, lo10 = Infinity, sumR10 = 0, cnt10 = 0;
                for (let k = winStart; k < breakoutIdx; k++) {
                    if (bars[k].high > hi10) hi10 = bars[k].high;
                    if (bars[k].low < lo10) lo10 = bars[k].low;
                    sumR10 += (bars[k].high - bars[k].low);
                    cnt10++;
                }
                const avgR10 = cnt10 > 0 ? sumR10 / cnt10 : atrV;
                const refC = bars[breakoutIdx - 1].close || bb.open || 1;
                const baseSpreadPct = (hi10 - lo10) / refC;
                if (avgR10 <= atrV * 1.15 || baseSpreadPct <= 0.12) preTightBase = true;
            }
            if (epClvOk && epRvolOk && preTightBase) {
                isBreakawayGapEp = true;
            } else {
                isExhaustionBreakout = true;
            }
        }

        if (breakoutIdx < n - 1) {
            for (let r = breakoutIdx + 1; r < Math.min(n, breakoutIdx + 7); r++) {
                const rb = bars[r];
                if (dir === 'bull') {
                    const neck = lineValAt(u1, u2, r, isLog);
                    if (rb.low <= neck * 1.008 && rb.close > neck) {
                        retestConfirmed = true;
                        retestIdx = r;
                        break;
                    }
                } else {
                    const neck = lineValAt(l1, l2, r, isLog);
                    if (rb.high >= neck * 0.992 && rb.close < neck) {
                        retestConfirmed = true;
                        retestIdx = r;
                        break;
                    }
                }
            }
        }
    }

    let quality = 56 + symmetryBonus;
    if (breakoutDir) quality += 10;
    if (retestConfirmed) quality += 8;
    if (squeeze && squeeze.isSqueeze) quality += 6;
    if (volContractPct > 8) quality += 5;
    if (boQual.isStrongBreakoutClose) quality += 5;
    if (isWeakBreakout) quality -= 10;
    if (boQual.isWeakCloseTrap) quality -= 10;
    if (isExhaustionBreakout) quality -= 8;
    quality = Math.max(25, Math.min(96, Math.round(quality)));

    let score = Math.round((quality / 100) * 35);
    if (breakoutDir && !isWeakBreakout && !boQual.isWeakCloseTrap && !isExhaustionBreakout) score = Math.min(35, score + 3);

    return {
        name,
        bias,
        conceptKey,
        u1,
        u2,
        l1,
        l2,
        startCommon: startIdx,
        initRes,
        initSup,
        measure: (() => {
            const m = measure || heightMeasure('height', initRes, initSup);
            if (!m.meet && MEET_PCT[conceptKey]) m.meet = MEET_PCT[conceptKey];
            return m;
        })(),
        measureDir: dir,
        curRes,
        curSup,
        overlapPct: 100,
        upperTouch: dir === 'bear' ? touchCount : 2,
        lowerTouch: dir === 'bull' ? touchCount : 2,
        bodyBreach: 0,
        wickBreach: 0,
        volContractPct,
        breakoutDir,
        breakoutIdx,
        isPreliminaryBreakout,
        breakoutAtrRatio,
        isWeakBreakout,
        isExhaustionBreakout,
        isBreakawayGapEp,
        isSqueeze: Boolean(squeeze && squeeze.isSqueeze),
        clv: boQual.clv,
        rvol: boQual.rvol,
        isStrongBreakoutClose: boQual.isStrongBreakoutClose,
        isWeakCloseTrap: boQual.isWeakCloseTrap,
        liquiditySweep: null,
        retestConfirmed,
        retestIdx,
        quality,
        score,
        barCount: n - startIdx,
        chartShape: {
            kind: 'reversal',
            dir,
            contour,
            markers
        }
    };
}

/**
 * Boyun çizgili klasik dönüş formasyonlarını tarar:
 * - Omuz Baş Omuz (OBO / H&S)
 * - Ters Omuz Baş Omuz (TOBO / Inverse H&S)
 * - İkili Tepe (Double Top / M)
 * - İkili Dip (Double Bottom / W)
 * - Fincan & Kulp (Cup & Handle)
 */
export function patternSelectionRank(cand) {
    if (!cand) return -1;
    let rank = cand.quality || 0;
    if (cand.breakoutDir && !cand.isWeakBreakout && !cand.isWeakCloseTrap && !cand.isExhaustionBreakout) {
        rank += 9;
    }
    if (cand.retestConfirmed) rank += 4;
    return rank;
}

export function detectReversalPatterns(bars, highs, lows, atrArr, squeeze, liveLastBar, scaleMode = 'log', strictTouches = false, timeframe = '1d') {
    const n = bars.length;
    if (n < 35) return null;
    const rH = highs.slice(-8);
    const rL = lows.slice(-8);
    const lastAtr = (atrArr && Number.isFinite(atrArr[n - 1])) ? atrArr[n - 1] : (bars[n - 1].close * 0.02);
    let best = null;

    // Kitabi eşikler (js/patternRules.js) — süreler zaman dilimine göre bara çevrilir
    const tf = timeframe;
    const hsMin = barsFor(R.headShoulders.minDays, tf);
    const hsMax = barsFor(R.headShoulders.maxDays, tf);
    const dtMin = barsFor(R.doubleTop.minDays, tf);
    const dtMax = barsFor(R.doubleTop.maxDays, tf);
    const dtDiff = R.doubleTop.maxPeakDiff;
    const dtDepth = pctFor(R.doubleTop.minValleyPct, tf);
    const ttMin = barsFor(R.tripleTop.minDays, tf);
    const ttMax = barsFor(R.tripleTop.maxDays, tf);
    const ttDiff = R.tripleTop.maxPeakDiff;
    const ttDepth = pctFor(R.tripleTop.minValleyPct, tf);
    const CH = R.cupHandle;
    const cupMin = barsFor(CH.minCupDays, tf);
    const cupMax = barsFor(CH.maxCupDays, tf);
    const handleMin = barsFor(CH.minHandleDays, tf);
    const cupMinDepth = pctFor(CH.minDepthPct, tf);
    const cupNormDepth = pctFor(CH.normalMaxDepthPct, tf);
    // Uzun fincanlar için daha geriye uzanan pivot listesi
    const cH = highs.slice(-16);
    const cL = lows.slice(-16);

    function consider(cand) {
        if (!cand) return;
        if (strictTouches && ((cand.upperTouch || 0) + (cand.lowerTouch || 0)) < 5) return;
        if (!best || patternSelectionRank(cand) > patternSelectionRank(best)) best = cand;
    }

    function avgVolAround(centerIdx) {
        let sum = 0;
        let cnt = 0;
        for (let i = Math.max(0, centerIdx - 2); i <= Math.min(n - 1, centerIdx + 2); i++) {
            const v = bars[i].volume;
            if (Number.isFinite(v) && v > 0) { sum += v; cnt++; }
        }
        return cnt > 0 ? sum / cnt : 0;
    }

    function minBarBetween(aIdx, bIdx) {
        let minP = Infinity;
        let idx = aIdx;
        for (let i = aIdx + 1; i < bIdx; i++) {
            if (bars[i].low < minP) { minP = bars[i].low; idx = i; }
        }
        return { idx, time: bars[idx].time, price: minP };
    }

    function maxBarBetween(aIdx, bIdx) {
        let maxP = -Infinity;
        let idx = aIdx;
        for (let i = aIdx + 1; i < bIdx; i++) {
            if (bars[i].high > maxP) { maxP = bars[i].high; idx = i; }
        }
        return { idx, time: bars[idx].time, price: maxP };
    }

    // 1. OMUZ BAŞ OMUZ (OBO / Head & Shoulders - AYI)
    if (rH.length >= 3) {
        for (let i = rH.length - 3; i >= Math.max(0, rH.length - 5); i--) {
            const ls = rH[i], h = rH[i + 1], rs = rH[i + 2];
            if (rs.idx < n - 25 || (rs.idx - ls.idx) < hsMin || (rs.idx - ls.idx) > hsMax) continue;
            // Omuz zaman simetrisi: sol ve sağ omuz genişlikleri aşırı orantısız olmamalı
            const leftSpan = h.idx - ls.idx;
            const rightSpan = rs.idx - h.idx;
            if (leftSpan < 4 || rightSpan < 4) continue;
            if (Math.max(leftSpan, rightSpan) / Math.min(leftSpan, rightSpan) > 2.4) continue;
            if (h.price <= ls.price * 1.022 || h.price <= rs.price * 1.022) continue;
            const shoulderDiff = Math.abs(ls.price - rs.price) / Math.max(h.price, 1e-9);
            if (shoulderDiff > 0.065) continue;

            const n1 = minBarBetween(ls.idx, h.idx);
            const n2 = minBarBetween(h.idx, rs.idx);
            if (!Number.isFinite(n1.price) || !Number.isFinite(n2.price) || n2.idx <= n1.idx) continue;

            const neckAvg = (n1.price + n2.price) / 2;
            const headHeight = h.price - neckAvg;
            if (headHeight < Math.max(neckAvg * 0.035, lastAtr * 1.8)) continue;
            // Boyun çizgisi aşırı dik eğimli olmamalı (<= %35 baş yüksekliği)
            if (Math.abs(n1.price - n2.price) / headHeight > 0.35) continue;
            if (ls.price <= n1.price + headHeight * 0.35 || rs.price <= n2.price + headHeight * 0.35) continue;

            // Baş'tan yüksek ara bar olmamalı
            let breached = false;
            for (let k = ls.idx; k <= rs.idx; k++) {
                if (bars[k].close > h.price * 1.005) { breached = true; break; }
            }
            if (breached) continue;

            // Sağ omuzda hacim zayıflaması klasik OBO teyidi (+4 bonus)
            let lsVol = 0, rsVol = 0;
            for (let k = ls.idx; k <= h.idx; k++) lsVol += bars[k].volume;
            for (let k = h.idx + 1; k <= rs.idx; k++) rsVol += bars[k].volume;
            const volBonus = (lsVol > 0 && (rsVol / Math.max(1, rs.idx - h.idx)) < (lsVol / Math.max(1, h.idx - ls.idx + 1)) * 0.92) ? 4 : 0;

            const symBonus = Math.round((1 - shoulderDiff / 0.065) * 14) + volBonus;
            // [BUL] onay: yukarı eğimli boyun çizgisinin altında kapanış; boyun aşağı eğimliyse
            // sağ koltuk altının (n2) altında kapanış.
            const neckL1 = n2.price < n1.price ? { idx: n1.idx, time: n1.time, price: n2.price } : n1;
            consider(buildReversalCandidate({
                bars,
                name: 'Omuz Baş Omuz (OBO)',
                bias: 'AYI',
                conceptKey: 'head_shoulders',
                dir: 'bear',
                u1: ls,
                u2: rs,
                l1: neckL1,
                l2: n2,
                initRes: h.price,
                initSup: neckAvg,
                // [EM]/[BUL] ölçüm: baştan, başın altındaki boyun çizgisi noktasına dikey mesafe
                measure: heightMeasure('head', h.price, lineValAt(n1, n2, h.idx, scaleMode === 'log')),
                searchStartIdx: rs.idx + 1,
                invalidationLevel: h.price,
                startIdx: ls.idx,
                contour: [ls, n1, h, n2, rs],
                markers: [
                    { time: ls.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'SO' },
                    { time: h.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'BAŞ' },
                    { time: rs.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'SA' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: symBonus,
                touchCount: 3
            }));
        }
    }

    // 2. TERS OMUZ BAŞ OMUZ (TOBO / Inverse Head & Shoulders - BOĞA)
    if (rL.length >= 3) {
        for (let i = rL.length - 3; i >= Math.max(0, rL.length - 5); i--) {
            const ls = rL[i], h = rL[i + 1], rs = rL[i + 2];
            if (rs.idx < n - 25 || (rs.idx - ls.idx) < hsMin || (rs.idx - ls.idx) > hsMax) continue;
            const leftSpan = h.idx - ls.idx;
            const rightSpan = rs.idx - h.idx;
            if (leftSpan < 4 || rightSpan < 4) continue;
            if (Math.max(leftSpan, rightSpan) / Math.min(leftSpan, rightSpan) > 2.4) continue;
            if (h.price >= ls.price * 0.978 || h.price >= rs.price * 0.978) continue;
            const shoulderDiff = Math.abs(ls.price - rs.price) / Math.max(ls.price, 1e-9);
            if (shoulderDiff > 0.065) continue;

            const n1 = maxBarBetween(ls.idx, h.idx);
            const n2 = maxBarBetween(h.idx, rs.idx);
            if (!Number.isFinite(n1.price) || !Number.isFinite(n2.price) || n2.idx <= n1.idx) continue;

            const neckAvg = (n1.price + n2.price) / 2;
            const headHeight = neckAvg - h.price;
            if (headHeight < Math.max(neckAvg * 0.035, lastAtr * 1.8)) continue;
            if (Math.abs(n1.price - n2.price) / headHeight > 0.35) continue;
            if (ls.price >= n1.price - headHeight * 0.35 || rs.price >= n2.price - headHeight * 0.35) continue;

            let breached = false;
            for (let k = ls.idx; k <= rs.idx; k++) {
                if (bars[k].close < h.price * 0.995) { breached = true; break; }
            }
            if (breached) continue;

            let lsVol = 0, rsVol = 0;
            for (let k = ls.idx; k <= h.idx; k++) lsVol += bars[k].volume;
            for (let k = h.idx + 1; k <= rs.idx; k++) rsVol += bars[k].volume;
            const volBonus = (lsVol > 0 && (rsVol / Math.max(1, rs.idx - h.idx)) < (lsVol / Math.max(1, h.idx - ls.idx + 1)) * 0.92) ? 4 : 0;

            const symBonus = Math.round((1 - shoulderDiff / 0.065) * 14) + volBonus;
            // [BUL] onay: aşağı eğimli boyunun üstünde kapanış; boyun yukarı eğimliyse sağ koltuk altının üstünde.
            const neckU1 = n2.price > n1.price ? { idx: n1.idx, time: n1.time, price: n2.price } : n1;
            consider(buildReversalCandidate({
                bars,
                name: 'Ters OBO (TOBO)',
                bias: 'BOĞA',
                conceptKey: 'inv_head_shoulders',
                dir: 'bull',
                u1: neckU1,
                u2: n2,
                l1: ls,
                l2: rs,
                initRes: neckAvg,
                initSup: h.price,
                measure: heightMeasure('head', lineValAt(n1, n2, h.idx, scaleMode === 'log'), h.price),
                searchStartIdx: rs.idx + 1,
                invalidationLevel: h.price,
                startIdx: ls.idx,
                contour: [ls, n1, h, n2, rs],
                markers: [
                    { time: ls.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'SO' },
                    { time: h.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'BAŞ' },
                    { time: rs.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'SA' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: symBonus,
                touchCount: 3
            }));
        }
    }

    // 3. İKİLİ TEPE (Double Top / M - AYI)
    if (rH.length >= 2) {
        const p2 = rH[rH.length - 1];
        if (p2.idx >= n - 22) {
            for (let i = rH.length - 2; i >= Math.max(0, rH.length - 4); i--) {
                const p1 = rH[i];
                const span = p2.idx - p1.idx;
                if (span < dtMin || span > dtMax) continue;
                const peakDiff = Math.abs(p1.price - p2.price) / Math.max(p1.price, p2.price);
                if (peakDiff > dtDiff) continue;

                const valley = minBarBetween(p1.idx, p2.idx);
                const topAvg = (p1.price + p2.price) / 2;
                const depth = topAvg - valley.price;
                if (depth < Math.max(topAvg * dtDepth, lastAtr * 1.8)) continue;

                let breached = false;
                for (let k = p1.idx + 1; k < p2.idx; k++) {
                    if (bars[k].close > Math.max(p1.price, p2.price) * 1.005) { breached = true; break; }
                }
                if (breached) continue;

                const neckRight = { idx: p2.idx, time: p2.time, price: valley.price };
                const v1Peak = avgVolAround(p1.idx);
                const v2Peak = avgVolAround(p2.idx);
                const volConfirmMod = (v1Peak > 0 && v2Peak > 0)
                    ? (v2Peak <= v1Peak * 0.88 ? 5 : v2Peak > v1Peak * 1.30 ? -4 : 0)
                    : 0;
                const symBonus = Math.round((1 - peakDiff / dtDiff) * 10) + volConfirmMod;
                consider(buildReversalCandidate({
                    bars,
                    name: 'İkili Tepe (M)',
                    bias: 'AYI',
                    conceptKey: 'double_top',
                    dir: 'bear',
                    u1: p1,
                    u2: p2,
                    l1: valley,
                    l2: neckRight,
                    initRes: topAvg,
                    initSup: valley.price,
                    // [BUL]: en yüksek tepeden vadiye yükseklik × oran, kırılım fiyatından
                    measure: heightMeasure('height', Math.max(p1.price, p2.price), valley.price),
                    searchStartIdx: p2.idx + 1,
                    invalidationLevel: Math.max(p1.price, p2.price),
                    startIdx: p1.idx,
                    contour: [p1, valley, p2],
                    markers: [
                        { time: p1.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T1' },
                        { time: valley.time, position: 'belowBar', color: '#f59e0b', shape: 'circle', text: 'Boyun' },
                        { time: p2.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T2' }
                    ],
                    atrArr,
                    squeeze,
                    liveLastBar,
                    scaleMode,
                    symmetryBonus: symBonus,
                    touchCount: 2
                }));
            }
        }
    }

    // 4. İKİLİ DİP (Double Bottom / W - BOĞA)
    if (rL.length >= 2) {
        const p2 = rL[rL.length - 1];
        if (p2.idx >= n - 22) {
            for (let i = rL.length - 2; i >= Math.max(0, rL.length - 4); i--) {
                const p1 = rL[i];
                const span = p2.idx - p1.idx;
                if (span < dtMin || span > dtMax) continue;
                const botDiff = Math.abs(p1.price - p2.price) / Math.max(p1.price, p2.price);
                if (botDiff > dtDiff) continue;

                const peak = maxBarBetween(p1.idx, p2.idx);
                const botAvg = (p1.price + p2.price) / 2;
                const height = peak.price - botAvg;
                // [BUL]: dipler arası yükseliş en az ~%10 (tepeden ölçülür)
                if (height < Math.max(peak.price * dtDepth, lastAtr * 1.8)) continue;

                let breached = false;
                for (let k = p1.idx + 1; k < p2.idx; k++) {
                    if (bars[k].close < Math.min(p1.price, p2.price) * 0.995) { breached = true; break; }
                }
                if (breached) continue;

                const neckRight = { idx: p2.idx, time: p2.time, price: peak.price };
                const v1Bot = avgVolAround(p1.idx);
                const v2Bot = avgVolAround(p2.idx);
                const volConfirmMod = (v1Bot > 0 && v2Bot > 0)
                    ? (v2Bot <= v1Bot * 0.88 ? 5 : v2Bot > v1Bot * 1.30 ? -4 : 0)
                    : 0;
                const symBonus = Math.round((1 - botDiff / dtDiff) * 10) + volConfirmMod;
                consider(buildReversalCandidate({
                    bars,
                    name: 'İkili Dip (W)',
                    bias: 'BOĞA',
                    conceptKey: 'double_bottom',
                    dir: 'bull',
                    u1: peak,
                    u2: neckRight,
                    l1: p1,
                    l2: p2,
                    initRes: peak.price,
                    initSup: botAvg,
                    measure: heightMeasure('height', peak.price, Math.min(p1.price, p2.price)),
                    searchStartIdx: p2.idx + 1,
                    invalidationLevel: Math.min(p1.price, p2.price),
                    startIdx: p1.idx,
                    contour: [p1, peak, p2],
                    markers: [
                        { time: p1.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D1' },
                        { time: peak.time, position: 'aboveBar', color: '#f59e0b', shape: 'circle', text: 'Boyun' },
                        { time: p2.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D2' }
                    ],
                    atrArr,
                    squeeze,
                    liveLastBar,
                    scaleMode,
                    symmetryBonus: symBonus,
                    touchCount: 2
                }));
            }
        }
    }

    // 5. FİNCAN & KULP (Cup & Handle - BOĞA) — [ON]/[BUL], kurallar: R.cupHandle
    const cupHardDepth = pctFor(CH.hardMaxDepthPct, tf);
    const avgVolRange = (a, b) => {
        let sum = 0;
        let cnt = 0;
        for (let k = Math.max(0, a); k <= Math.min(n - 1, b); k++) {
            const v = bars[k].volume;
            if (Number.isFinite(v) && v > 0) { sum += v; cnt++; }
        }
        return cnt > 0 ? sum / cnt : 0;
    };
    if (cH.length >= 2) {
        const rightRim = cH[cH.length - 1];
        const afterRim = n - 1 - rightRim.idx;
        // [BUL] kulp en az 1 hafta, üst sınırı yok (fincandan uzun olamaz); kırılım sonrası en fazla 8 bar izlenir
        if (afterRim >= handleMin) {
            for (let i = cH.length - 2; i >= Math.max(0, cH.length - 10); i--) {
                const leftRim = cH[i];
                if (leftRim.idx < 6) continue;
                const cupSpan = rightRim.idx - leftRim.idx;
                // [ON]: fincan 7–65 hafta
                if (cupSpan < cupMin || cupSpan > cupMax) continue;
                // İki kenar birbirine yakın hizada olmalı (en fazla %2.5 fark)
                const rimDiff = Math.abs(leftRim.price - rightRim.price) / Math.max(leftRim.price, rightRim.price);
                if (rimDiff > 0.025) continue;

                const cupBottom = minBarBetween(leftRim.idx, rightRim.idx);
                // Dip fincanın orta bölgesinde (yuvarlak "U" taban) olmalı
                const bottomRelPos = (cupBottom.idx - leftRim.idx) / cupSpan;
                if (bottomRelPos < 0.22 || bottomRelPos > 0.78) continue;

                const rimPrice = Math.max(leftRim.price, rightRim.price);
                const cupDepth = rimPrice - cupBottom.price;
                const depthPct = cupDepth / rimPrice;
                // [ON]: derinlik %12–33 (zayıf piyasada %50'ye kadar); %50+ çöküş fincan sayılmaz
                if (depthPct < cupMinDepth || cupDepth < lastAtr * 2.2) continue;
                if (depthPct > cupHardDepth) continue;

                // [BUL] "Price rises into the start of the cup" (Bulkowski bu kurala fazla önem vermez):
                // sol kenara doğru belirgin bir yükseliş aranır.
                let priorMin = Infinity;
                for (let k = Math.max(0, leftRim.idx - 45); k <= leftRim.idx; k++) {
                    if (bars[k].low < priorMin) priorMin = bars[k].low;
                }
                if (leftRim.price - priorMin < Math.max(cupDepth * 0.45, leftRim.price * 0.03)) continue;

                // Sol kenarın hemen öncesinde ondan belirgin yüksek bir tepe olmamalı (kenar gerçek tepe olmalı)
                let priorMax = -Infinity;
                for (let k = Math.max(0, leftRim.idx - 25); k < leftRim.idx; k++) {
                    if (bars[k].high > priorMax) priorMax = bars[k].high;
                }
                if (priorMax > rimPrice * 1.04) continue;

                // Fincan içi kapanışlar kenarı delmemeli + keskin V-dibi yerine yuvarlak taban kontrolü
                let rimBreach = false;
                let baseBars35 = 0;
                let baseBars20 = 0;
                const thresh35 = cupBottom.price + cupDepth * 0.35;
                const thresh20 = cupBottom.price + cupDepth * 0.20;
                for (let k = leftRim.idx + 1; k < rightRim.idx; k++) {
                    if (bars[k].close > rimPrice * 1.005) { rimBreach = true; break; }
                    if (bars[k].low <= thresh35) baseBars35++;
                    if (bars[k].low <= thresh20) baseBars20++;
                }
                if (rimBreach) continue;
                if (baseBars35 < Math.max(4, Math.floor(cupSpan * 0.22))) continue;
                if (baseBars20 < Math.max(2, Math.floor(cupSpan * 0.10))) continue;

                // Kulp: sağ kenardan kırılıma (ya da bugüne) kadar
                let handleLow = Infinity;
                let handleIdx = rightRim.idx + 1;
                let handleEnd = n - 1;
                for (let k = rightRim.idx + 1; k < n; k++) {
                    if (bars[k].close > rimPrice * 1.002 && k > rightRim.idx + 2) { handleEnd = k; break; }
                    if (bars[k].low < handleLow) { handleLow = bars[k].low; handleIdx = k; }
                }
                const handleLen = handleEnd - rightRim.idx;
                // [BUL]: kulp en az 1 hafta; üst sınırı yok (fincandan uzun olamaz); kırılım en fazla 8 bar önce
                if (handleLen < handleMin || handleLen > cupSpan || (n - 1 - handleEnd) > 8) continue;
                // [BUL]: kulp fincanın üst yarısında (geri çekilme ≤ derinliğin %50'si);
                // belirgin bir kulp için en az derinliğin %12'si kadar geri çekilme aranır.
                const handlePullback = (rimPrice - handleLow) / cupDepth;
                if (handlePullback < 0.12 || handlePullback > CH.maxHandleOfDepth) continue;

                // [ON]: kulpta hacim kurur (+); [ON]: %33'ten derin fincan daha risklidir (−)
                const cupVol = avgVolRange(leftRim.idx, rightRim.idx);
                const handleVol = avgVolRange(rightRim.idx + 1, handleEnd - 1);
                const volDryUp = cupVol > 0 && handleVol > 0 && handleVol < cupVol * 0.85;
                const handlePt = { idx: handleIdx, time: bars[handleIdx].time, price: handleLow };
                const symBonus = Math.round((1 - rimDiff / 0.025) * 12)
                    + (volDryUp ? 4 : 0)
                    - (depthPct > cupNormDepth ? 6 : 0);
                consider(buildReversalCandidate({
                    bars,
                    name: 'Fincan & Kulp',
                    bias: 'BOĞA',
                    conceptKey: 'cup_handle',
                    dir: 'bull',
                    u1: { idx: leftRim.idx, time: leftRim.time, price: rimPrice },
                    u2: { idx: rightRim.idx, time: rightRim.time, price: rimPrice },
                    l1: cupBottom,
                    l2: handlePt,
                    initRes: rimPrice,
                    initSup: cupBottom.price,
                    // [BUL]: sağ kenardan en düşük dibe yükseklik × oran, kırılım fiyatından
                    measure: heightMeasure('height', rightRim.price, cupBottom.price),
                    searchStartIdx: handleIdx + 1,
                    startIdx: leftRim.idx,
                    contour: [leftRim, cupBottom, rightRim, handlePt],
                    markers: [
                        { time: leftRim.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'Fincan' },
                        { time: cupBottom.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'Taban' },
                        { time: rightRim.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'Kenar' },
                        { time: handlePt.time, position: 'belowBar', color: '#38bdf8', shape: 'circle', text: 'Kulp' }
                    ],
                    atrArr,
                    squeeze,
                    liveLastBar,
                    scaleMode,
                    symmetryBonus: symBonus,
                    touchCount: 3
                }));
            }
        }
    }

    // 6. TERS FİNCAN & KULP (Inverted Cup & Handle - AYI) — fincan kurallarının aynası ([BUL])
    if (cL.length >= 2) {
        const rightRim = cL[cL.length - 1];
        const afterRim = n - 1 - rightRim.idx;
        if (afterRim >= handleMin) {
            for (let i = cL.length - 2; i >= Math.max(0, cL.length - 10); i--) {
                const leftRim = cL[i];
                if (leftRim.idx < 6) continue;
                const cupSpan = rightRim.idx - leftRim.idx;
                if (cupSpan < cupMin || cupSpan > cupMax) continue;
                const rimDiff = Math.abs(leftRim.price - rightRim.price) / Math.max(leftRim.price, rightRim.price);
                if (rimDiff > 0.025) continue;

                const cupTop = maxBarBetween(leftRim.idx, rightRim.idx);
                const topRelPos = (cupTop.idx - leftRim.idx) / cupSpan;
                if (topRelPos < 0.22 || topRelPos > 0.78) continue;

                const rimPrice = Math.min(leftRim.price, rightRim.price);
                const cupHeight = cupTop.price - rimPrice;
                const heightPct = cupHeight / cupTop.price;
                if (heightPct < cupMinDepth || cupHeight < lastAtr * 2.2) continue;
                if (heightPct > cupHardDepth) continue;

                // Sol kenara doğru belirgin düşüş (fincandaki öncül yükselişin aynası)
                let priorMax = -Infinity;
                for (let k = Math.max(0, leftRim.idx - 45); k <= leftRim.idx; k++) {
                    if (bars[k].high > priorMax) priorMax = bars[k].high;
                }
                if (priorMax - leftRim.price < Math.max(cupHeight * 0.45, leftRim.price * 0.03)) continue;

                let priorMin = Infinity;
                for (let k = Math.max(0, leftRim.idx - 25); k < leftRim.idx; k++) {
                    if (bars[k].low < priorMin) priorMin = bars[k].low;
                }
                if (priorMin < rimPrice * 0.96) continue;

                let rimBreach = false;
                let domeBars35 = 0;
                let domeBars20 = 0;
                const thresh35 = cupTop.price - cupHeight * 0.35;
                const thresh20 = cupTop.price - cupHeight * 0.20;
                for (let k = leftRim.idx + 1; k < rightRim.idx; k++) {
                    if (bars[k].close < rimPrice * 0.995) { rimBreach = true; break; }
                    if (bars[k].high >= thresh35) domeBars35++;
                    if (bars[k].high >= thresh20) domeBars20++;
                }
                if (rimBreach) continue;
                if (domeBars35 < Math.max(4, Math.floor(cupSpan * 0.22))) continue;
                if (domeBars20 < Math.max(2, Math.floor(cupSpan * 0.10))) continue;

                let handleHigh = -Infinity;
                let handleIdx = rightRim.idx + 1;
                let handleEnd = n - 1;
                for (let k = rightRim.idx + 1; k < n; k++) {
                    if (bars[k].close < rimPrice * 0.998 && k > rightRim.idx + 2) { handleEnd = k; break; }
                    if (bars[k].high > handleHigh) { handleHigh = bars[k].high; handleIdx = k; }
                }
                const handleLen = handleEnd - rightRim.idx;
                if (handleLen < handleMin || handleLen > cupSpan || (n - 1 - handleEnd) > 8) continue;
                // [BUL]: kulp tepeyi aşmaz, çoğunlukla fincan yüksekliğinin %30–60'ını geri alır
                const handleBounce = (handleHigh - rimPrice) / cupHeight;
                if (handleBounce < 0.12 || handleBounce > CH.invMaxHandleOfHeight) continue;

                const handlePt = { idx: handleIdx, time: bars[handleIdx].time, price: handleHigh };
                const symBonus = Math.round((1 - rimDiff / 0.025) * 12) - (heightPct > cupNormDepth ? 6 : 0);
                consider(buildReversalCandidate({
                    bars,
                    name: 'Ters Fincan & Kulp',
                    bias: 'AYI',
                    conceptKey: 'inv_cup_handle',
                    dir: 'bear',
                    u1: cupTop,
                    u2: handlePt,
                    l1: { idx: leftRim.idx, time: leftRim.time, price: rimPrice },
                    l2: { idx: rightRim.idx, time: rightRim.time, price: rimPrice },
                    initRes: cupTop.price,
                    initSup: rimPrice,
                    // [BUL] ölçüm: kulp yüksekliği sağ kenar dibinden çıkarılır (TP1); TP2 fincan yüksekliği
                    measure: heightMeasure('height', cupTop.price, rimPrice, {
                        meet: { down: Math.min(1, (handleHigh - rimPrice) / cupHeight) },
                        anchorDown: rightRim.price
                    }),
                    searchStartIdx: handleIdx + 1,
                    startIdx: leftRim.idx,
                    contour: [leftRim, cupTop, rightRim, handlePt],
                    markers: [
                        { time: leftRim.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'Fincan' },
                        { time: cupTop.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'Tavan' },
                        { time: rightRim.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'Kenar' },
                        { time: handlePt.time, position: 'aboveBar', color: '#38bdf8', shape: 'circle', text: 'Kulp' }
                    ],
                    atrArr,
                    squeeze,
                    liveLastBar,
                    scaleMode,
                    symmetryBonus: symBonus,
                    touchCount: 3
                }));
            }
        }
    }

    // 7. ÜÇLÜ TEPE (Triple Top - AYI)
    if (rH.length >= 3) {
        for (let i = rH.length - 3; i >= Math.max(0, rH.length - 5); i--) {
            const p1 = rH[i], p2 = rH[i + 1], p3 = rH[i + 2];
            if (p3.idx < n - 24 || (p3.idx - p1.idx) < ttMin || (p3.idx - p1.idx) > ttMax) continue;
            // Tepeler arası zaman dengesi: iki aralık birbirine aşırı orantısız olmamalı
            const span1 = p2.idx - p1.idx;
            const span2 = p3.idx - p2.idx;
            if (span1 < 5 || span2 < 5) continue;
            if (Math.max(span1, span2) / Math.min(span1, span2) > 2.5) continue;
            const maxTop = Math.max(p1.price, p2.price, p3.price);
            const minTop = Math.min(p1.price, p2.price, p3.price);
            const topDiff = (maxTop - minTop) / Math.max(maxTop, 1e-9);
            if (topDiff > ttDiff) continue;

            const v1 = minBarBetween(p1.idx, p2.idx);
            const v2 = minBarBetween(p2.idx, p3.idx);
            if (!Number.isFinite(v1.price) || !Number.isFinite(v2.price) || v2.idx <= v1.idx) continue;

            const topAvg = (p1.price + p2.price + p3.price) / 3;
            const neckAvg = (v1.price + v2.price) / 2;
            const depth = topAvg - neckAvg;
            if (depth < Math.max(topAvg * ttDepth, lastAtr * 1.8)) continue;
            if (Math.abs(v1.price - v2.price) / depth > 0.35) continue;

            let breached = false;
            for (let k = p1.idx + 1; k < p3.idx; k++) {
                if (bars[k].close > maxTop * 1.005) { breached = true; break; }
            }
            if (breached) continue;

            const v1T = avgVolAround(p1.idx);
            const v3T = avgVolAround(p3.idx);
            const volConfirmMod = (v1T > 0 && v3T > 0)
                ? (v3T <= v1T * 0.88 ? 4 : v3T > v1T * 1.30 ? -4 : 0)
                : 0;
            const symBonus = 4 + Math.round((1 - topDiff / ttDiff) * 12) + volConfirmMod;
            consider(buildReversalCandidate({
                bars,
                name: 'Üçlü Tepe',
                bias: 'AYI',
                conceptKey: 'triple_top',
                dir: 'bear',
                u1: p1,
                u2: p3,
                // [BUL] onay: formasyondaki en düşük vadinin altında kapanış (yatay çizgi)
                l1: { idx: v1.idx, time: v1.time, price: Math.min(v1.price, v2.price) },
                l2: { idx: v2.idx, time: v2.time, price: Math.min(v1.price, v2.price) },
                initRes: topAvg,
                initSup: neckAvg,
                measure: heightMeasure('height', maxTop, Math.min(v1.price, v2.price)),
                searchStartIdx: p3.idx + 1,
                invalidationLevel: maxTop,
                startIdx: p1.idx,
                contour: [p1, v1, p2, v2, p3],
                markers: [
                    { time: p1.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T1' },
                    { time: p2.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T2' },
                    { time: p3.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T3' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: symBonus,
                touchCount: 3
            }));
        }
    }

    // 8. ÜÇLÜ DİP (Triple Bottom - BOĞA)
    if (rL.length >= 3) {
        for (let i = rL.length - 3; i >= Math.max(0, rL.length - 5); i--) {
            const p1 = rL[i], p2 = rL[i + 1], p3 = rL[i + 2];
            if (p3.idx < n - 24 || (p3.idx - p1.idx) < ttMin || (p3.idx - p1.idx) > ttMax) continue;
            const span1 = p2.idx - p1.idx;
            const span2 = p3.idx - p2.idx;
            if (span1 < 5 || span2 < 5) continue;
            if (Math.max(span1, span2) / Math.min(span1, span2) > 2.5) continue;
            const maxBot = Math.max(p1.price, p2.price, p3.price);
            const minBot = Math.min(p1.price, p2.price, p3.price);
            const botDiff = (maxBot - minBot) / Math.max(maxBot, 1e-9);
            if (botDiff > ttDiff) continue;

            const pk1 = maxBarBetween(p1.idx, p2.idx);
            const pk2 = maxBarBetween(p2.idx, p3.idx);
            if (!Number.isFinite(pk1.price) || !Number.isFinite(pk2.price) || pk2.idx <= pk1.idx) continue;

            const botAvg = (p1.price + p2.price + p3.price) / 3;
            const neckAvg = (pk1.price + pk2.price) / 2;
            const height = neckAvg - botAvg;
            if (height < Math.max(neckAvg * ttDepth, lastAtr * 1.8)) continue;
            if (Math.abs(pk1.price - pk2.price) / height > 0.35) continue;

            let breached = false;
            for (let k = p1.idx + 1; k < p3.idx; k++) {
                if (bars[k].close < minBot * 0.995) { breached = true; break; }
            }
            if (breached) continue;

            const v1B = avgVolAround(p1.idx);
            const v3B = avgVolAround(p3.idx);
            const volConfirmMod = (v1B > 0 && v3B > 0)
                ? (v3B <= v1B * 0.88 ? 4 : v3B > v1B * 1.30 ? -4 : 0)
                : 0;
            const symBonus = 4 + Math.round((1 - botDiff / ttDiff) * 12) + volConfirmMod;
            consider(buildReversalCandidate({
                bars,
                name: 'Üçlü Dip',
                bias: 'BOĞA',
                conceptKey: 'triple_bottom',
                dir: 'bull',
                // [BUL] onay: vadiler arasındaki en yüksek tepenin üstünde kapanış (yatay çizgi)
                u1: { idx: pk1.idx, time: pk1.time, price: Math.max(pk1.price, pk2.price) },
                u2: { idx: pk2.idx, time: pk2.time, price: Math.max(pk1.price, pk2.price) },
                l1: p1,
                l2: p3,
                initRes: neckAvg,
                initSup: botAvg,
                measure: heightMeasure('height', Math.max(pk1.price, pk2.price), minBot),
                searchStartIdx: p3.idx + 1,
                invalidationLevel: minBot,
                startIdx: p1.idx,
                contour: [p1, pk1, p2, pk2, p3],
                markers: [
                    { time: p1.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D1' },
                    { time: p2.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D2' },
                    { time: p3.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D3' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: symBonus,
                touchCount: 3
            }));
        }
    }

    // 9–10. ELMAS TEPE / ELMAS DİP (Diamond) — [EM] Elmas; [BUL] Diamond Tops/Bottoms
    // Sol yarı genişler (yükselen tepeler + alçalan dipler), sağ yarı daralır (alçalan tepeler +
    // yükselen dipler). Kırılım sağ alt (tepe) / sağ üst (dip) kenarın kapanışla aşılmasıdır.
    // Tepe mi dip mi olduğuna öncül trend karar verir (buildReversalCandidate).
    {
        const DM = R.diamond;
        const dmMin = barsFor(DM.minDays, tf);
        const dmMax = barsFor(DM.maxDays, tf);
        const dH = highs.slice(-10);
        const dL = lows.slice(-10);
        const isLogD = scaleMode === 'log';
        for (const T of dH) {
            for (const B of dL) {
                const midA = Math.min(T.idx, B.idx);
                const midB = Math.max(T.idx, B.idx);
                const Hl = dH.filter(p => p.idx < midA).pop();
                const Ll = dL.filter(p => p.idx < midA).pop();
                const Hr = dH.find(p => p.idx > midB);
                const Lr = dL.find(p => p.idx > midB);
                if (!Hl || !Ll || !Hr || !Lr) continue;
                if (Hl.price >= T.price || Hr.price >= T.price || Ll.price <= B.price || Lr.price <= B.price) continue;
                const start = Math.min(Hl.idx, Ll.idx);
                const end = Math.max(Hr.idx, Lr.idx);
                const span = end - start;
                if (span < dmMin || span > dmMax) continue;
                if (end < n - 25) continue;
                // En geniş nokta ortada: tepe ve dip birbirine yakın zamanda, iki yarı zaman olarak dengeli
                if ((midB - midA) > span * 0.35) continue;
                const leftSpan = midA - start;
                const rightSpan = end - midB;
                if (leftSpan < 2 || rightSpan < 2 || Math.max(leftSpan, rightSpan) / Math.min(leftSpan, rightSpan) > 3) continue;
                const height = T.price - B.price;
                if (height < lastAtr * 2.5) continue;
                // Uçlar dar, orta geniş: iki yandaki genişlik en geniş yüksekliğin en fazla %75'i
                if ((Hl.price - Ll.price) > height * DM.maxSideWidthOfHeight) continue;
                if ((Hr.price - Lr.price) > height * DM.maxSideWidthOfHeight) continue;
                // Formasyon içinde T en yüksek, B en düşük olmalı
                let outside = false;
                for (let k = start; k <= end; k++) {
                    if (bars[k].high > T.price * 1.001 || bars[k].low < B.price * 0.999) { outside = true; break; }
                }
                if (outside) continue;
                // Sağ kenarlar formasyon bitiminde henüz kesişmemiş olmalı
                if (lineValAt(T, Hr, end, isLogD) <= lineValAt(B, Lr, end, isLogD)) continue;

                const pts = [Hl, Ll, T, B, Hr, Lr].slice().sort((a, b) => a.idx - b.idx);
                const contour = pts.filter((p, i) => i === 0 || p.idx > pts[i - 1].idx);
                for (const dir of ['bear', 'bull']) {
                    const isTop = dir === 'bear';
                    consider(buildReversalCandidate({
                        bars,
                        name: isTop ? 'Elmas Tepe' : 'Elmas Dip',
                        bias: isTop ? 'AYI' : 'BOĞA',
                        conceptKey: isTop ? 'diamond_top' : 'diamond_bottom',
                        dir,
                        u1: T,
                        u2: Hr,
                        l1: B,
                        l2: Lr,
                        initRes: T.price,
                        initSup: B.price,
                        measure: heightMeasure('height', T.price, B.price),
                        searchStartIdx: (isTop ? Lr.idx : Hr.idx) + 1,
                        invalidationLevel: isTop ? T.price : B.price,
                        startIdx: start,
                        contour,
                        markers: [
                            { time: T.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'Tepe' },
                            { time: B.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'Dip' }
                        ],
                        atrArr,
                        squeeze,
                        liveLastBar,
                        scaleMode,
                        symmetryBonus: 4,
                        touchCount: 3
                    }));
                }
            }
        }
    }

    // 11–12. ÇANAK DİP / YUVARLAK TEPE (Rounding Bottom/Top, Saucer) — [EM] Çanak; [BUL] Rounding Bottoms/Tops
    // Kademeli, eğrisel dönüş: kapanışlara (LOG modda log fiyata) ikinci derece eğri (parabol) uydurulur;
    // eğrinin yönü doğru, tepe/dip noktası ortada ve uyum (R²) yüksek olmalı. Onay: kenarın kapanışla aşılması.
    {
        const RD = R.rounding;
        const rdMin = barsFor(RD.minDays, tf);
        const rdMax = barsFor(RD.maxDays, tf);
        const rdMinDepth = pctFor(RD.minDepthPct, tf);
        const rdMaxDepth = pctFor(RD.maxDepthPct, tf);
        const useLog = scaleMode === 'log';
        const valOf = (v) => (useLog ? Math.log(Math.max(v, 1e-9)) : v);
        const unVal = (v) => (useLog ? Math.exp(v) : v);
        const tryRounding = (rim, isBottom) => {
            // Çanak penceresi: kenardan, kenarın kapanışla aşıldığı bara (yoksa bugüne) kadar
            let bowlEnd = n - 1;
            for (let k = rim.idx + 3; k < n; k++) {
                if (isBottom ? bars[k].close > rim.price * 1.002 : bars[k].close < rim.price * 0.998) { bowlEnd = k - 1; break; }
            }
            const span = bowlEnd - rim.idx;
            if (span < rdMin || span > rdMax) return;
            const ext = isBottom ? minBarBetween(rim.idx, bowlEnd + 1) : maxBarBetween(rim.idx, bowlEnd + 1);
            if (!Number.isFinite(ext.price)) return;
            const relPos = (ext.idx - rim.idx) / span;
            if (relPos < 0.3 || relPos > 0.7) return;
            const depth = isBottom ? rim.price - ext.price : ext.price - rim.price;
            const depthPct = depth / Math.max(isBottom ? rim.price : ext.price, 1e-9);
            if (depthPct < rdMinDepth || depthPct > rdMaxDepth || depth < lastAtr * 2.5) return;
            // Kenar, çanağın en uç noktası olmalı (çanak içinde kenar aşılmamalı)
            for (let k = rim.idx + 1; k <= bowlEnd; k++) {
                if (isBottom ? bars[k].high > rim.price * 1.005 : bars[k].low < rim.price * 0.995) return;
            }
            const fit = fitParabola(bars, rim.idx, bowlEnd, valOf);
            if (!fit) return;
            if (isBottom ? fit.a <= 0 : fit.a >= 0) return;
            if (fit.vertexT < 0.3 || fit.vertexT > 0.7 || fit.r2 < RD.minR2) return;
            // [EM] kademeli dönüş — keskin V yerine geniş taban: kapanışların en az 1/3'ü tabanın
            // derinliğin %25'lik uç bölgesinde olmalı (parabolde ~%50, V dönüşünde ~%25 olur).
            const zone = isBottom ? ext.price + depth * 0.25 : ext.price - depth * 0.25;
            let zoneBars = 0;
            for (let k = rim.idx + 1; k < bowlEnd; k++) {
                if (isBottom ? bars[k].close <= zone : bars[k].close >= zone) zoneBars++;
            }
            if (zoneBars < Math.max(6, Math.ceil(span / 3))) return;
            // [EM]: hacim de çanak biçimlidir (uçlarda yüksek, ortada düşük)
            const third = Math.floor(span / 3);
            const vMid = avgVolRange(rim.idx + third, rim.idx + 2 * third);
            const vEdges = (avgVolRange(rim.idx, rim.idx + third) + avgVolRange(rim.idx + 2 * third, bowlEnd)) / 2;
            const volBonus = vMid > 0 && vEdges > 0 && vMid < vEdges * 0.85 ? 4 : 0;

            const rimL = { idx: rim.idx, time: rim.time, price: rim.price };
            const rimR = { idx: bowlEnd, time: bars[bowlEnd].time, price: rim.price };
            const ext2 = { idx: ext.idx + 1, time: bars[Math.min(n - 1, ext.idx + 1)].time, price: ext.price };
            const contour = [];
            for (let j = 0; j <= 8; j++) {
                const t = j / 8;
                const idx = rim.idx + Math.round(t * span);
                if (contour.length && idx <= contour[contour.length - 1].idx) continue;
                contour.push({ idx, time: bars[idx].time, price: unVal(fit.a * t * t + fit.b * t + fit.c) });
            }
            consider(buildReversalCandidate({
                bars,
                name: isBottom ? 'Çanak Dip (Yuvarlak Dip)' : 'Yuvarlak Tepe (Ters Çanak)',
                bias: isBottom ? 'BOĞA' : 'AYI',
                conceptKey: isBottom ? 'rounding_bottom' : 'rounding_top',
                dir: isBottom ? 'bull' : 'bear',
                u1: isBottom ? rimL : ext,
                u2: isBottom ? rimR : ext2,
                l1: isBottom ? ext : rimL,
                l2: isBottom ? ext2 : rimR,
                initRes: isBottom ? rim.price : ext.price,
                initSup: isBottom ? ext.price : rim.price,
                // [BUL]: çanak dipte hedef sağ kenardan, yuvarlak tepede aşağı hedef sağ kenardan ölçülür
                measure: isBottom
                    ? heightMeasure('height', rim.price, ext.price, { anchorUp: rim.price })
                    : heightMeasure('height', ext.price, rim.price, { anchorDown: rim.price }),
                searchStartIdx: ext.idx + 1,
                startIdx: rim.idx,
                contour,
                markers: [
                    { time: rim.time, position: isBottom ? 'aboveBar' : 'belowBar', color: '#f59e0b', shape: 'circle', text: 'Kenar' },
                    { time: ext.time, position: isBottom ? 'belowBar' : 'aboveBar', color: isBottom ? '#10b981' : '#f43f5e', shape: 'circle', text: isBottom ? 'Taban' : 'Tavan' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: Math.round((fit.r2 - RD.minR2) * 40) + volBonus,
                touchCount: 3,
                // [BUL]: çanaklar hem dönüş hem devam formasyonu olabilir; öncül trend şartı yok
                requirePriorTrend: false
            }));
        };
        for (const rim of cH.slice(-10)) tryRounding(rim, true);
        for (const rim of cL.slice(-10)) tryRounding(rim, false);
    }

    // 13. YÜKSEK VE SIKI BAYRAK (High Tight Flag - BOĞA) — [ON]; [BUL] High and Tight Flags
    // En fazla 8 haftada en az %90 yükselişin (direk) ardından 3–5 hafta süren, en fazla %25 derinlikte
    // sıkı konsolidasyon. Kırılım: bayrak tepesinin kapanışla aşılması. Ölçüm: yarı direk kuralı.
    {
        const HT = R.highTightFlag;
        const poleBars = barsFor(HT.maxPoleDays, tf);
        const flagMin = barsFor(HT.minFlagDays, tf);
        const flagMax = barsFor(HT.maxFlagDays, tf);
        const poleRise = risePctFor(HT.minPoleRise, tf);
        const flagDrop = pctFor(HT.maxFlagDropPct, tf);
        for (const P of highs.slice(-6)) {
            if (P.idx < n - 1 - (flagMax + 8)) continue;
            let flagEnd = n - 1;
            let broke = false;
            for (let k = P.idx + 1; k < n; k++) {
                if (bars[k].close > P.price * 1.002) { flagEnd = k; broke = true; break; }
            }
            const flagLen = flagEnd - P.idx;
            if (flagLen < flagMin || flagLen > flagMax) continue;
            const flagLow = minBarBetween(P.idx, broke ? flagEnd : n);
            if (!Number.isFinite(flagLow.price)) continue;
            const drop = (P.price - flagLow.price) / P.price;
            if (drop > flagDrop || drop <= 0) continue;
            const poleLow = minBarBetween(Math.max(0, P.idx - poleBars) - 1, P.idx);
            if (!Number.isFinite(poleLow.price) || poleLow.price <= 0) continue;
            if (P.price / poleLow.price - 1 < poleRise) continue;

            const flagTop = { idx: P.idx, time: P.time, price: P.price };
            const flagTopR = { idx: flagEnd, time: bars[flagEnd].time, price: P.price };
            const flagLow2 = { idx: flagLow.idx + 1, time: bars[Math.min(n - 1, flagLow.idx + 1)].time, price: flagLow.price };
            consider(buildReversalCandidate({
                bars,
                name: 'Yüksek ve Sıkı Bayrak',
                bias: 'BOĞA',
                conceptKey: 'high_tight_flag',
                dir: 'bull',
                u1: flagTop,
                u2: flagTopR,
                l1: flagLow,
                l2: flagLow2,
                initRes: P.price,
                initSup: flagLow.price,
                // [BUL]: direk yüksekliğinin yarısı bayrağın dibine eklenir (TP1); TP2 [EM] yarı direk
                measure: heightMeasure('pole', P.price, poleLow.price, { anchorUp: flagLow.price }),
                searchStartIdx: P.idx + 1,
                startIdx: P.idx,
                contour: [poleLow, flagTop, flagLow],
                markers: [
                    { time: poleLow.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'Direk' },
                    { time: P.time, position: 'aboveBar', color: '#f59e0b', shape: 'circle', text: 'Bayrak' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: 8,
                touchCount: 3,
                requirePriorTrend: false
            }));
        }
    }

    return best;
}

/**
 * En küçük kareler ile [fromIdx, toIdx] aralığındaki kapanışlara y = a·t² + b·t + c parabolü uydurur
 * (t ∈ [0, 1]). Dönüş: { a, b, c, r2, vertexT } — vertexT parabolün tepe/dip noktasının konumu.
 */
export function fitParabola(bars, fromIdx, toIdx, valOf = (v) => v) {
    const m = toIdx - fromIdx;
    if (m < 4) return null;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
    const ys = [];
    for (let k = fromIdx; k <= toIdx; k++) {
        const t = (k - fromIdx) / m;
        const y = valOf(bars[k].close);
        ys.push(y);
        const t2 = t * t;
        s0 += 1; s1 += t; s2 += t2; s3 += t2 * t; s4 += t2 * t2;
        y0 += y; y1 += y * t; y2 += y * t2;
    }
    // Normal denklemler: [s4 s3 s2; s3 s2 s1; s2 s1 s0] · [a b c] = [y2 y1 y0]
    const A = [[s4, s3, s2, y2], [s3, s2, s1, y1], [s2, s1, s0, y0]];
    for (let col = 0; col < 3; col++) {
        let piv = col;
        for (let r = col + 1; r < 3; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
        if (Math.abs(A[piv][col]) < 1e-12) return null;
        [A[col], A[piv]] = [A[piv], A[col]];
        for (let r = 0; r < 3; r++) {
            if (r === col) continue;
            const f = A[r][col] / A[col][col];
            for (let c2 = col; c2 < 4; c2++) A[r][c2] -= f * A[col][c2];
        }
    }
    const a = A[0][3] / A[0][0];
    const b = A[1][3] / A[1][1];
    const c = A[2][3] / A[2][2];
    const mean = y0 / s0;
    let ssTot = 0;
    let ssRes = 0;
    for (let j = 0; j < ys.length; j++) {
        const t = j / m;
        const pred = a * t * t + b * t + c;
        ssTot += (ys[j] - mean) ** 2;
        ssRes += (ys[j] - pred) ** 2;
    }
    const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
    const vertexT = Math.abs(a) > 1e-12 ? -b / (2 * a) : NaN;
    return { a, b, c, r2, vertexT };
}

export function detectAutoPattern(bars, pivotN, atrArr, squeeze, liveLastBar, scaleMode = 'log', strictTouches = false, timeframe = '1d') {
    const { highs, lows } = findPivots(bars, pivotN);
    const rH = highs.slice(-6);
    const rL = lows.slice(-6);

    let best = null;
    if (rH.length >= 2 && rL.length >= 2) {
        for (let i = 0; i < rH.length; i++) {
            for (let j = i + 1; j < rH.length; j++) {
                for (let k = 0; k < rL.length; k++) {
                    for (let m = k + 1; m < rL.length; m++) {
                        const cand = evaluateCandidate(
                            bars,
                            rH[i],
                            rH[j],
                            rL[k],
                            rL[m],
                            false,
                            atrArr,
                            squeeze,
                            liveLastBar,
                            scaleMode,
                            strictTouches,
                            timeframe
                        );
                        if (cand && (!best || patternSelectionRank(cand) > patternSelectionRank(best))) best = cand;
                    }
                }
            }
        }
    }

    const revCand = detectReversalPatterns(bars, highs, lows, atrArr, squeeze, liveLastBar, scaleMode, strictTouches, timeframe);
    if (revCand && (!best || patternSelectionRank(revCand) > patternSelectionRank(best))) {
        best = revCand;
    }

    return best;
}

function detectSingleBarPattern(bars, idx, pat, allowBreakoutFallback = true) {
    const b = bars[idx];
    const p = bars[idx - 1];
    const p2 = idx >= 2 ? bars[idx - 2] : null;

    const body = Math.abs(b.close - b.open);
    const range = Math.max(b.high - b.low, 1e-9);
    const upWick = b.high - Math.max(b.open, b.close);
    const loWick = Math.min(b.open, b.close) - b.low;
    const isGreen = b.close > b.open;
    const isRed = b.close < b.open;

    const pBody = Math.abs(p.close - p.open);
    const pRange = Math.max(p.high - p.low, 1e-9);
    const pGreen = p.close > p.open;
    const pRed = p.close < p.open;

    const p2Body = p2 ? Math.abs(p2.close - p2.open) : 0;
    const p2Range = p2 ? Math.max(p2.high - p2.low, 1e-9) : 1;
    const p2Green = p2 ? p2.close > p2.open : false;
    const p2Red = p2 ? p2.close < p2.open : false;

    // Yerel 14-bar ATR tabanı: cılız/ölü mikro mumların güçlü mum formasyonu sayılmasını engelle
    let trSum = 0;
    let trCnt = 0;
    const trStart = Math.max(1, idx - 14);
    for (let i = trStart; i < idx; i++) {
        const pc = bars[i - 1].close;
        const tr = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - pc), Math.abs(bars[i].low - pc));
        if (Number.isFinite(tr) && tr > 0) { trSum += tr; trCnt++; }
    }
    const refAtr = trCnt > 0 ? trSum / trCnt : range;
    const hasMinRange = range >= refAtr * 0.55;
    const hasPowerBody = hasMinRange && body >= refAtr * 0.45;
    const hasReversalWick = range >= refAtr * 0.65;

    // Kısa vadeli önceki hareket & yerel tepe/dip bağlamı (Çekiç vs Asılı Adam ayrımı)
    const ctxRef = bars[Math.max(0, idx - 5)];
    const prevMovePct = ctxRef && ctxRef.close > 0 ? (p.close - ctxRef.close) / ctxRef.close : 0;
    let max5High = b.high;
    for (let k = Math.max(0, idx - 5); k < idx; k++) {
        if (bars[k].high > max5High) max5High = bars[k].high;
    }
    const isLocalHigh5 = b.high >= max5High * 0.997;
    const nearPatSup = Boolean(
        pat && Number.isFinite(pat.curRes) && Number.isFinite(pat.curSup) &&
        b.low <= pat.curSup + Math.max(pat.curRes - pat.curSup, b.close * 0.01) * 0.30
    );

    let found = false;
    let name = 'Henüz Bölgesel Teyit Yok';
    let conceptKey = 'volume_confirm';
    let dir = null;
    let desc = 'Kırılım veya çizgi temas bölgesinde teyit mumu kapanışı bekleniyor.';
    let baseScore = 0;
    let maxScoreCap = 35;

    // 1. Boğa Fakey (Inside Bar Sahte Aşağı Kırılım -> Yukarı Patlama)
    if (
        hasPowerBody &&
        p2 && (p.high <= p2.high * 1.001 && p.low >= p2.low * 0.999) &&
        b.low < p.low * 0.9985 && isGreen && b.close > p.high && (body / range >= 0.42)
    ) {
        found = true;
        name = 'Boğa Fakey (Inside Bar Tuzağı)';
        conceptKey = 'candle_fakey';
        dir = 'bull';
        baseScore = 26;
        desc = 'Inside Bar altına sahte kırılım fitili atıp üstünde güçlü yeşil kapanışla kurumsal boğa tuzağı teyit edildi.';
    }
    // 2. Ayı Fakey (Inside Bar Sahte Yukarı Kırılım -> Aşağı Patlama)
    else if (
        hasPowerBody &&
        p2 && (p.high <= p2.high * 1.001 && p.low >= p2.low * 0.999) &&
        b.high > p.high * 1.0015 && isRed && b.close < p.low && (body / range >= 0.42)
    ) {
        found = true;
        name = 'Ayı Fakey (Inside Bar Tuzağı)';
        conceptKey = 'candle_fakey';
        dir = 'bear';
        baseScore = 26;
        desc = 'Inside Bar üstüne sahte kırılım fitili atıp altında sert kırmızı kapanışla kurumsal ayı tuzağı teyit edildi.';
    }
    // 3. Boğa Kicker (Sert Boşluklu / Ani Boğa Dönüşü)
    else if (
        hasPowerBody &&
        pRed && (pBody / pRange >= 0.55) &&
        isGreen && (body / range >= 0.55) &&
        b.open >= p.open * 0.999 && loWick <= range * 0.16
    ) {
        found = true;
        name = 'Boğa Kicker';
        conceptKey = 'candle_kicker';
        dir = 'bull';
        baseScore = 26;
        desc = 'Güçlü kırmızı mumun hemen ardından önceki açılış üzerinde başlayıp sert yükselen ani boğa dönüşü onaylandı.';
    }
    // 4. Ayı Kicker (Sert Boşluklu / Ani Ayı Dönüşü)
    else if (
        hasPowerBody &&
        pGreen && (pBody / pRange >= 0.55) &&
        isRed && (body / range >= 0.55) &&
        b.open <= p.open * 1.001 && upWick <= range * 0.16
    ) {
        found = true;
        name = 'Ayı Kicker';
        conceptKey = 'candle_kicker';
        dir = 'bear';
        baseScore = 26;
        desc = 'Güçlü yeşil mumun hemen ardından önceki açılış altında başlayıp sert düşen ani ayı dönüşü onaylandı.';
    }
    // 5. Üç İçten Yukarı (Three Inside Up - Teyitli Harami Boğa)
    else if (
        hasPowerBody &&
        p2 && p2Red && (p2Body / p2Range >= 0.45) &&
        pGreen && p.open > p2.close && p.close < p2.open &&
        isGreen && b.close > p2.open && (body / range >= 0.42)
    ) {
        found = true;
        name = 'Üç İçten Yukarı';
        conceptKey = 'candle_three_inside';
        dir = 'bull';
        baseScore = 25;
        desc = 'Boğa Harami ikilisinin 3. yeşil mumla ana kırmızı gövde üzerinde kırılmasıyla dönüş kesinleştirildi.';
    }
    // 6. Üç İçten Aşağı (Three Inside Down - Teyitli Harami Ayı)
    else if (
        hasPowerBody &&
        p2 && p2Green && (p2Body / p2Range >= 0.45) &&
        pRed && p.open < p2.close && p.close > p2.open &&
        isRed && b.close < p2.open && (body / range >= 0.42)
    ) {
        found = true;
        name = 'Üç İçten Aşağı';
        conceptKey = 'candle_three_inside';
        dir = 'bear';
        baseScore = 25;
        desc = 'Ayı Harami ikilisinin 3. kırmızı mumla ana yeşil gövde altında kırılmasıyla satış dönüşü kesinleştirildi.';
    }
    // 7. Sabah Yıldızı (Morning Star — 3 mumlu güçlü boğa dönüşü)
    else if (
        hasPowerBody &&
        p2 && p2Red && (p2Body / p2Range >= 0.45) &&
        (pBody / pRange <= 0.35) && (Math.max(p.open, p.close) <= p2.close * 1.002) && // C: yıldız gövdesi ilk gövdenin altında
        
        isGreen && (body / range >= 0.45) && b.close > (p2.open + p2.close) / 2
    ) {
        found = true;
        name = 'Sabah Yıldızı (Morning Star)';
        conceptKey = 'candle_morning_star';
        dir = 'bull';
        baseScore = 25;
        desc = 'Uzun kırmızı sonrası kararsızlık yıldızı ve güçlü yeşil kapanışla 3 mumlu boğa dönüşü teyit edildi.';
    }
    // 8. Akşam Yıldızı (Evening Star — 3 mumlu güçlü ayı dönüşü)
    else if (
        hasPowerBody &&
        p2 && p2Green && (p2Body / p2Range >= 0.45) &&
        (pBody / pRange <= 0.35) && (Math.min(p.open, p.close) >= p2.close * 0.998) && // C: yıldız gövdesi ilk gövdenin üstünde
        
        isRed && (body / range >= 0.45) && b.close < (p2.open + p2.close) / 2
    ) {
        found = true;
        name = 'Akşam Yıldızı (Evening Star)';
        conceptKey = 'candle_evening_star';
        dir = 'bear';
        baseScore = 25;
        desc = 'Uzun yeşil sonrası kararsızlık yıldızı ve sert kırmızı kapanışla 3 mumlu ayı dönüşü teyit edildi.';
    }
    // 9. Üç Beyaz Asker (Three White Soldiers — ABD gece boşluğu toleranslı)
    else if (
        hasPowerBody &&
        p2 && p2Green && pGreen && isGreen &&
        (p2Body / p2Range >= 0.55) && (pBody / pRange >= 0.55) && (body / range >= 0.55) &&
        p.close > p2.close && b.close > p.close &&
        p.open >= p2.open && p.open <= p2.close * 1.012 &&
        b.open >= p.open && b.open <= p.close * 1.012
    ) {
        found = true;
        name = 'Üç Beyaz Asker';
        conceptKey = 'candle_three_soldiers';
        dir = 'bull';
        baseScore = 25;
        desc = 'Üç ardışık güçlü yeşil mumla kesintisiz kurumsal alım baskısı teyit edildi.';
    }
    // 10. Üç Kara Karga (Three Black Crows — ABD gece boşluğu toleranslı)
    else if (
        hasPowerBody &&
        p2 && p2Red && pRed && isRed &&
        (p2Body / p2Range >= 0.55) && (pBody / pRange >= 0.55) && (body / range >= 0.55) &&
        p.close < p2.close && b.close < p.close &&
        p.open <= p2.open && p.open >= p2.close * 0.988 &&
        b.open <= p.open && b.open >= p.close * 0.988
    ) {
        found = true;
        name = 'Üç Kara Karga';
        conceptKey = 'candle_three_crows';
        dir = 'bear';
        baseScore = 25;
        desc = 'Üç ardışık güçlü kırmızı mumla yoğun ve sürekli satış baskısı teyit edildi.';
    }
    // 13. Boğa Yutan (Bullish Engulfing — ABD küçük gece boşluğu toleransı %0.8)
    else if (hasPowerBody && isGreen && pRed && b.close > p.open && b.open <= p.close * 1.008 && body > pBody) {
        found = true;
        name = 'Boğa Yutan (Engulfing)';
        conceptKey = 'candle_engulfing';
        dir = 'bull';
        baseScore = 23;
        desc = 'Yeşil mum önceki kırmızı gövdeyi yutarak (küçük gece boşluğu toleranslı) güçlü dönüş verdi.';
    }
    // 14. Ayı Yutan (Bearish Engulfing — ABD küçük gece boşluğu toleransı %0.8)
    else if (hasPowerBody && isRed && pGreen && b.close < p.open && b.open >= p.close * 0.992 && body > pBody) {
        found = true;
        name = 'Ayı Yutan (Engulfing)';
        conceptKey = 'candle_engulfing';
        dir = 'bear';
        baseScore = 23;
        desc = 'Kırmızı mum önceki yeşil gövdeyi yutarak (küçük gece boşluğu toleranslı) satış baskısını onayladı.';
    }
    // 15. Delen Mum (Piercing Line - Boğa)
    else if (
        hasPowerBody &&
        isGreen && pRed && (pBody / pRange >= 0.5) &&
        b.open <= p.close * 1.002 && b.close > (p.open + p.close) / 2 && b.close < p.open
    ) {
        found = true;
        name = 'Delen Mum (Piercing Line)';
        conceptKey = 'candle_piercing';
        dir = 'bull';
        baseScore = 22;
        desc = 'Düşük açılış sonrası önceki kırmızı gövdenin yarısından fazlası geri alınarak güçlü boğa tepkisi verildi.';
    }
    // 16. Kara Bulut Örtüsü (Dark Cloud Cover - Ayı)
    else if (
        hasPowerBody &&
        isRed && pGreen && (pBody / pRange >= 0.5) &&
        b.open >= p.close * 0.998 && b.close < (p.open + p.close) / 2 && b.close > p.open
    ) {
        found = true;
        name = 'Kara Bulut Örtüsü';
        conceptKey = 'candle_dark_cloud';
        dir = 'bear';
        baseScore = 22;
        desc = 'Yüksek açılış sonrası önceki yeşil gövdenin yarısının altına inilerek sert satıcı müdahalesi teyit edildi.';
    }
    // 11. Boğa Marubozu (anlamlı oynaklık büyüklüğü şartıyla) — B2: iki mumlu Yutan/Delen/Kara Bulut'tan sonra kontrol edilir
    else if (hasPowerBody && isGreen && body / range >= 0.72) {
        found = true;
        name = 'Boğa Marubozu';
        conceptKey = 'candle_marubozu';
        dir = 'bull';
        baseScore = 24;
        desc = 'Fitilsiz güçlü yeşil gövdeyle alıcı hakimiyeti teyit edildi.';
    }
    // 12. Ayı Marubozu (anlamlı oynaklık büyüklüğü şartıyla)
    else if (hasPowerBody && isRed && body / range >= 0.72) {
        found = true;
        name = 'Ayı Marubozu';
        conceptKey = 'candle_marubozu';
        dir = 'bear';
        baseScore = 24;
        desc = 'Fitilsiz güçlü kırmızı gövdeyle satıcı hakimiyeti teyit edildi.';
    }
    // 17. Cımbız Dip (Tweezer Bottom - Boğa)
    else if (
        hasMinRange &&
        isGreen && pRed &&
        Math.abs(b.low - p.low) / Math.max(range, pRange) <= 0.08 &&
        body / range >= 0.22
    ) {
        found = true;
        name = 'Cımbız Dip (Tweezer)';
        conceptKey = 'candle_tweezer';
        dir = 'bull';
        baseScore = 20;
        desc = 'Ardışık iki mum aynı dip tabanını savunarak destek bölgesinde alıcı duvarını onayladı.';
    }
    // 18. Cımbız Tepe (Tweezer Top - Ayı)
    else if (
        hasMinRange &&
        isRed && pGreen &&
        Math.abs(b.high - p.high) / Math.max(range, pRange) <= 0.08 &&
        body / range >= 0.22
    ) {
        found = true;
        name = 'Cımbız Tepe (Tweezer)';
        conceptKey = 'candle_tweezer';
        dir = 'bear';
        baseScore = 20;
        desc = 'Ardışık iki mum aynı direnç tavanından reddedilerek satıcı baskısını doğruladı.';
    }
    // 19. Yusufçuk Doji (Dragonfly Doji - Boğa) vs Tepede Asılı Adam Doji (Ayı Uyarısı)
    else if (hasReversalWick && body / range <= 0.12 && loWick >= range * 0.62 && upWick <= range * 0.18) {
        if (prevMovePct >= 0.015 && isLocalHigh5 && !nearPatSup && (!pat || pat.breakoutDir !== 'bull')) {
            found = true;
            name = 'Asılı Adam (Ayı Uyarısı)';
            conceptKey = 'candle_shooting_star';
            dir = 'bear';
            baseScore = 17;
            maxScoreCap = 24;
            desc = 'Yükselişin zirvesinde uzun alt fitilli tepe doji / Asılı Adam oluştu; satış uyarısı.';
        } else {
            found = true;
            name = 'Yusufçuk Doji (Boğa)';
            conceptKey = 'candle_doji';
            dir = 'bull';
            baseScore = 19;
            desc = 'Gövdesiz açılış-kapanış ve çok uzun alt fitille sert alıcı savunması oluştu.';
        }
    }
    // 20. Mezar Taşı Doji (Gravestone Doji - Ayı)
    else if (hasReversalWick && body / range <= 0.12 && upWick >= range * 0.62 && loWick <= range * 0.18) {
        found = true;
        name = 'Mezar Taşı Doji (Ayı)';
        conceptKey = 'candle_doji';
        dir = 'bear';
        baseScore = 19;
        desc = 'Gövdesiz açılış-kapanış ve çok uzun üst fitille tepeden sert reddedilme gerçekleşti.';
    }
    // 21. Çekiç / Pin Bar (Boğa) vs Tepede Asılı Adam (Ayı Uyarısı)
    else if (hasReversalWick && loWick >= body * 2 && upWick <= body * 0.6) {
        if (prevMovePct >= 0.015 && isLocalHigh5 && !nearPatSup && (!pat || pat.breakoutDir !== 'bull')) {
            found = true;
            name = 'Asılı Adam (Ayı Uyarısı)';
            conceptKey = 'candle_shooting_star';
            dir = 'bear';
            baseScore = 17;
            maxScoreCap = 24;
            desc = 'Yükselişin zirvesinde uzun alt fitilli Asılı Adam oluştu; tepe yorgunluğu ve satış uyarısı.';
        } else {
            found = true;
            name = 'Çekiç / Pin Bar (Boğa)';
            conceptKey = 'candle_hammer';
            dir = 'bull';
            baseScore = prevMovePct <= -0.01 ? 21 : 19;
            desc = 'Uzun alt fitille destek bölgesinden güçlü alıcı tepkisi geldi.';
        }
    }
    // 22. Kayan Yıldız (Shooting Star - Ayı) vs Ters Çekiç (Inverted Hammer - Boğa)
    // C: bağlamsız (yükseliş/yerel tepe yok) uzun üst fitil Kayan Yıldız sayılmaz; sonraki kontrollere düşer
    else if (
        hasReversalWick && upWick >= body * 2 && loWick <= body * 0.6 &&
        ((pRed && b.close <= p.close && (!pat || pat.breakoutDir !== 'bear')) || (prevMovePct >= 0.015 && isLocalHigh5))
    ) {
        if (pRed && b.close <= p.close && (!pat || pat.breakoutDir !== 'bear')) {
            found = true;
            name = 'Ters Çekiç (Boğa)';
            conceptKey = 'candle_hammer';
            dir = 'bull';
            baseScore = 15;
            maxScoreCap = 21;
            desc = 'Düşüş mumu ardından uzun üst fitille alıcıların tabanı yoklamaya başladığı görüldü.';
        } else {
            // C: Kayan Yıldız yalnız önceki yükseliş + yerel tepe bağlamında (Asılı Adam ile aynı şart)
            found = true;
            name = 'Kayan Yıldız (Ayı)';
            conceptKey = 'candle_shooting_star';
            dir = 'bear';
            baseScore = 19;
            desc = 'Uzun üst fitille direnç bölgesinden sert reddedilme gerçekleşti.';
        }
    }
    // 23. Boğa / Ayı Harami (Inside Bar — tek mumluk orta güçlü teyit, tavanlı)
    else if (hasMinRange && isGreen && pRed && (pBody / pRange >= 0.45) && b.open > p.close && b.close < p.open && body < pBody * 0.65) {
        found = true;
        name = 'Boğa Harami (Inside Bar)';
        conceptKey = 'candle_harami';
        dir = 'bull';
        baseScore = 14;
        maxScoreCap = 20;
        desc = 'Büyük kırmızı gövde içinde sıkışan yeşil mum, satış ivmesinin durduğunu işaret ediyor.';
    } else if (hasMinRange && isRed && pGreen && (pBody / pRange >= 0.45) && b.open < p.close && b.close > p.open && body < pBody * 0.65) {
        found = true;
        name = 'Ayı Harami (Inside Bar)';
        conceptKey = 'candle_harami';
        dir = 'bear';
        baseScore = 14;
        maxScoreCap = 20;
        desc = 'Büyük yeşil gövde içinde sıkışan kırmızı mum, yükseliş ivmesinin yavaşladığını işaret ediyor.';
    }
    // Kırılım Kapanışı Fallback (kapanış gücüne göre tavanlı)
    else if (allowBreakoutFallback && pat && pat.breakoutDir) {
        found = true;
        dir = pat.breakoutDir;
        conceptKey = 'volume_confirm';
        name = dir === 'bull' ? 'Kırılım Kapanışı (Boğa)' : 'Kırılım Kapanışı (Ayı)';
        const rawClv = (b.close - b.low) / range;
        const dirClv = dir === 'bull' ? rawClv : (1 - rawClv);
        baseScore = dirClv >= 0.55 ? 14 : 10;
        maxScoreCap = dirClv < 0.45 ? 12 : 22;
        desc = 'Trend çizgisi veya boyun çizgisi dışında kırılım kapanışı gerçekleşti.';
    }

    return { found, name, conceptKey, dir, desc, baseScore, maxScoreCap };
}

/**
 * 22+ Mum & Hacim Teyit Formasyonu (ATR büyüklük şartı, konum bağlamı, zayıf kalıp tavanı
 * ve kırılım sonrası ters dönüş mumu alarmı dahil)
 */
export function detectCandleConfirm(bars, pat, liveLastBar = false) {
    const n = bars.length;
    if (n < 25) {
        return {
            found: false,
            idx: null,
            name: 'Henüz Bölgesel Teyit Yok',
            conceptKey: 'volume_confirm',
            dir: null,
            volRatio: 0,
            score: 0,
            desc: 'Yeterli veri yok.',
            postBreakoutWarning: null,
            retestCandleConfirmed: false
        };
    }

    const idx = pat && pat.breakoutIdx !== null ? pat.breakoutIdx : n - 1;
    const b = bars[idx];

    // C: sıfır/eksik hacimli mumlar ortalamaya katılmaz (analyzeBreakoutQuality ile aynı RVOL)
    let vSum = 0;
    let vCnt = 0;
    const vStart = Math.max(0, idx - 20);
    for (let i = vStart; i < idx; i++) {
        const v = bars[i].volume;
        if (Number.isFinite(v) && v > 0) { vSum += v; vCnt++; }
    }
    const vAvg = vCnt > 0 ? vSum / vCnt : 0;
    const volRatio = vAvg > 0 ? b.volume / vAvg : 1;

    const primary = detectSingleBarPattern(bars, idx, pat, true);
    let { found, name, conceptKey, dir, desc, baseScore, maxScoreCap } = primary;

    let volBonus = 0;
    if (found) {
        if (volRatio >= 1.5) volBonus = 11;
        else if (volRatio >= 1.2) volBonus = 7;
        else if (volRatio >= 0.9) volBonus = 3;
        else volBonus = -4;
    }
    let score = found ? Math.max(4, Math.min(maxScoreCap, baseScore + volBonus)) : 0;

    // Kırılım sonrası son mumda ters güçlü dönüş mumu (alarm) veya retest mumunda uyumlu teyit kontrolü
    let postBreakoutWarning = null;
    let retestCandleConfirmed = false;
    if (pat && pat.breakoutIdx !== null && pat.breakoutDir && pat.breakoutIdx < n - 1) {
        const latestSig = detectSingleBarPattern(bars, n - 1, null, false);
        if (latestSig.found && latestSig.dir && latestSig.dir !== pat.breakoutDir && latestSig.baseScore >= 19) {
            // A3: canlı (kapanmamış) mumdaki ters dönüş yalnız ön uyarıdır; skor tavanı uygulanmaz
            postBreakoutWarning = { name: latestSig.name, dir: latestSig.dir, idx: n - 1, preliminary: Boolean(liveLastBar) };
            desc = liveLastBar
                ? `${desc} ⚠ Son (kapanmamış) mumda olası ters dönüş: ${latestSig.name} — kapanış bekleniyor.`
                : `${desc} ⚠ Son mumda ters dönüş uyarısı: ${latestSig.name}.`;
        } else if (pat.retestConfirmed && pat.retestIdx !== null && pat.retestIdx > pat.breakoutIdx && pat.retestIdx < n) {
            const retSig = detectSingleBarPattern(bars, pat.retestIdx, null, false);
            if (retSig.found && retSig.dir === pat.breakoutDir && retSig.baseScore >= 18) {
                retestCandleConfirmed = true;
                score = Math.min(35, score + 4);
                desc = `${desc} ✓ Retest mumunda ek onay: ${retSig.name}.`;
            }
        }
    }

    // Düzeltme 4: Kırılım henüz yokken mum teyidi yalnızca destek/direnç yakınında tam puan alır
    let inZone = true;
    if (found && pat && pat.breakoutIdx === null && Number.isFinite(pat.curRes) && Number.isFinite(pat.curSup)) {
        const locH = Math.max(pat.curRes - pat.curSup, b.close * 0.01);
        const nearSupport = b.low <= pat.curSup + locH * 0.30;
        const nearResistance = b.high >= pat.curRes - locH * 0.30;
        const pushingRes = b.close >= pat.curRes - locH * 0.25;
        const pushingSup = b.close <= pat.curSup + locH * 0.25;
        inZone = dir === 'bull'
            ? (nearSupport || pushingRes)
            : dir === 'bear'
            ? (nearResistance || pushingSup)
            : false;

        if (!inZone) {
            score = Math.min(6, Math.max(2, Math.round(score * 0.25)));
            desc = `${desc} (Kanal ortasında, kritik çizgiye uzak — zayıf bölge)`;
        }
    }

    return { found, idx, name, conceptKey, dir, volRatio, score, desc, inZone, postBreakoutWarning, retestCandleConfirmed };
}
