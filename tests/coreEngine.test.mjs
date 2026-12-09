import test from 'node:test';
import assert from 'node:assert/strict';

import {
    calcEMA,
    calcATR,
    calcADX,
    calcWilderRSI,
    calcVolatilitySqueeze,
    findPivots,
    calcVolumeProfileAndVWAP,
    analyzePocVwapAlignment,
    analyzeOBV,
    calcCorrelationAndBeta
} from '../js/indicators.js';
import { lineValAt, evaluateCandidate, detectAutoPattern, detectReversalPatterns, detectCandleConfirm, analyzeBreakoutQuality, calcSignalQualityModifiers } from '../js/patternEngine.js';
import { analyzeRSI } from '../js/rsiEngine.js';
import {
    buildTradePlan,
    runMiniBacktest,
    calcBacktestFeedback,
    calcPositionSizing,
    evaluateJournalEntry,
    calcJournalSummary
} from '../js/tradePlanAndBacktest.js';
import {
    classifyAsset,
    summarizeMacroBars,
    scoreHeadline,
    analyzePortfolioConcentration,
    buildImpactReport
} from '../js/impactEngine.js';
import { rankSuggestions } from '../js/autocompleteService.js';
import { MAX_HISTORY_BARS, parseCsvText, parseYahooJson, resampleBars } from '../js/dataService.js';
import { CONCEPTS } from '../js/glossaryData.js';

/**
 * Generates a clean Rising Wedge dataset (like IREN 1H) where both support and resistance slope upward
 * and converge, followed by a clean downward (SHORT) breakout at breakoutBarIdx, and optional post-breakout bars.
 */
function buildRisingWedgeScenario({ postBreakoutCloses = [] } = {}) {
    const bars = [];
    const baseTime = 1730000000;
    // 35 warmup bars leading into the rising wedge
    for (let i = 0; i < 35; i++) {
        const c = 10 + (i % 4) * 0.12;
        bars.push({
            time: baseTime + i * 3600,
            open: c - 0.05,
            high: c + 0.18,
            low: c - 0.18,
            close: c,
            volume: 100000
        });
    }

    // Rising wedge from idx 35..74 (40 bars):
    // Upper resistance rises from 11.40 (idx 38) -> 13.80 (idx 66) => steep upward slope
    // Lower support rises faster from 10.20 (idx 42) -> 13.00 (idx 68) => converging upward
    const u1 = { idx: 38, price: 11.40 };
    const u2 = { idx: 66, price: 13.80 };
    const l1 = { idx: 42, price: 10.20 };
    const l2 = { idx: 68, price: 13.00 };

    for (let i = 35; i <= 73; i++) {
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const mid = (r + s) / 2;
        let high = mid + (r - s) * 0.35;
        let low = mid - (r - s) * 0.35;
        let open = mid - 0.04;
        let close = mid + 0.04;

        // Touch upper at u1 and u2, touch lower at l1 and l2 cleanly without breaching bodies
        if (i === u1.idx || i === u2.idx) {
            high = r;
            close = r - (r - s) * 0.12;
            open = close - 0.12;
            low = open - 0.1;
        } else if (i === l1.idx || i === l2.idx) {
            low = s;
            close = s + (r - s) * 0.12;
            open = close + 0.12;
            high = open + 0.1;
        }

        bars.push({
            time: baseTime + i * 3600,
            open,
            high: Math.min(high, r),
            low: Math.max(low, s),
            close,
            volume: 120000 - (i - 35) * 1200
        });
    }

    // Bar 74: clean SHORT breakdown below support
    const boIdx = 74;
    const supAtBo = lineValAt(l1, l2, boIdx, true);
    const boClose = Number((supAtBo * 0.965).toFixed(4));
    bars.push({
        time: baseTime + boIdx * 3600,
        open: Number((supAtBo * 1.005).toFixed(4)),
        high: Number((supAtBo * 1.012).toFixed(4)),
        low: Number((boClose * 0.992).toFixed(4)),
        close: boClose,
        volume: 260000
    });

    // Optional post-breakout bars
    postBreakoutCloses.forEach((cVal, k) => {
        const idx = boIdx + 1 + k;
        const prevC = bars[bars.length - 1].close;
        bars.push({
            time: baseTime + idx * 3600,
            open: prevC,
            high: Math.max(prevC, cVal) * 1.003,
            low: Math.min(prevC, cVal) * 0.997,
            close: cVal,
            volume: 160000
        });
    });

    return {
        bars,
        u1: { ...u1, time: bars[u1.idx].time },
        u2: { ...u2, time: bars[u2.idx].time },
        l1: { ...l1, time: bars[l1.idx].time },
        l2: { ...l2, time: bars[l2.idx].time },
        boIdx
    };
}

/**
 * Generates a clean Falling Wedge LONG breakout dataset.
 */
function buildFallingWedgeScenario() {
    const bars = [];
    const baseTime = 1730000000;
    for (let i = 0; i < 35; i++) {
        const c = 100 + (i % 4) * 0.5;
        bars.push({
            time: baseTime + i * 3600,
            open: c - 0.3,
            high: c + 0.8,
            low: c - 0.8,
            close: c,
            volume: 100000
        });
    }

    const u1 = { idx: 38, price: 104 };
    const u2 = { idx: 66, price: 86 };
    const l1 = { idx: 42, price: 90 };
    const l2 = { idx: 68, price: 80 };

    for (let i = 35; i <= 73; i++) {
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const mid = (r + s) / 2;
        let high = mid + (r - s) * 0.32;
        let low = mid - (r - s) * 0.32;
        let open = mid + 0.2;
        let close = mid - 0.2;
        if (i === u1.idx || i === u2.idx) {
            high = r;
            close = r - (r - s) * 0.15;
            open = close - 0.4;
        } else if (i === l1.idx || i === l2.idx) {
            low = s;
            close = s + (r - s) * 0.15;
            open = close + 0.4;
        }
        bars.push({
            time: baseTime + i * 3600,
            open,
            high: Math.min(high, r),
            low: Math.max(low, s),
            close,
            volume: 95000
        });
    }

    const boIdx = 74;
    const resAtBo = lineValAt(u1, u2, boIdx, true);
    const boClose = Number((resAtBo * 1.03).toFixed(4));
    bars.push({
        time: baseTime + boIdx * 3600,
        open: Number((resAtBo * 0.992).toFixed(4)),
        high: Number((boClose * 1.005).toFixed(4)),
        low: Number((resAtBo * 0.988).toFixed(4)),
        close: boClose,
        volume: 240000
    });

    return {
        bars,
        u1: { ...u1, time: bars[u1.idx].time },
        u2: { ...u2, time: bars[u2.idx].time },
        l1: { ...l1, time: bars[l1.idx].time },
        l2: { ...l2, time: bars[l2.idx].time },
        boIdx
    };
}

test('Critical Fix 1 (SHORT Rising Wedge): SL anchors to broken support line at breakoutIdx, NOT diverging upper resistance', () => {
    const { bars, u1, u2, l1, l2, boIdx } = buildRisingWedgeScenario({
        // 3 bars after breakout where price drops further while upper resistance shoots way higher
        postBreakoutCloses: [12.90, 12.60, 12.40]
    });

    const atrArr = calcATR(bars, 14);
    const squeeze = calcVolatilitySqueeze(bars, atrArr);
    const pat = evaluateCandidate(bars, u1, u2, l1, l2, false, atrArr, squeeze, false, 'log');

    assert.ok(pat, 'Rising wedge pattern must be detected');
    assert.equal(pat.name, 'Yükselen Takoz');
    assert.equal(pat.breakoutDir, 'bear');
    assert.equal(pat.breakoutIdx, boIdx);

    const plan = buildTradePlan({
        bars,
        pat,
        dir: 'bear',
        atrArr,
        lastAtr: atrArr[bars.length - 1],
        scaleMode: 'log',
        mtfData: null,
        useMtfWalls: false
    });

    const brokenLine = lineValAt(l1, l2, boIdx, true);
    const atrAtBo = atrArr[boIdx];
    assert.ok(plan.sl >= brokenLine + 0.65 * atrAtBo - 1e-6, `SL (${plan.sl}) must give >= 0.65*ATR anti-stop-hunt breathing room above broken line (${brokenLine})`);
    assert.ok(plan.sl >= bars[boIdx].close + 1.0 * atrAtBo - 1e-6, `SL (${plan.sl}) must stay >= 1.0*ATR away from entry`);
    assert.ok(plan.sl <= bars[boIdx].close + 3.0 * atrAtBo + 1e-6, `SL (${plan.sl}) must respect 3.0*ATR risk cap`);
    assert.ok(plan.sl < pat.curRes + 0.5 * atrArr[bars.length - 1], 'SL must NOT jump up to the diverging upper resistance line');
    assert.equal(plan.entry, bars[boIdx].close, 'Entry must be pinned to breakout candle close');
});

test('Critical Fix 1 (LONG Falling Wedge): SL anchors to broken resistance line at breakoutIdx, NOT diverging lower support', () => {
    const { bars, u1, u2, l1, l2, boIdx } = buildFallingWedgeScenario();
    const atrArr = calcATR(bars, 14);
    const pat = evaluateCandidate(bars, u1, u2, l1, l2, false, atrArr, null, false, 'log');

    assert.ok(pat, 'Falling wedge pattern must be detected');
    assert.equal(pat.name, 'Alçalan Takoz');
    assert.equal(pat.breakoutDir, 'bull');
    assert.equal(pat.breakoutIdx, boIdx);

    const plan = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: atrArr[bars.length - 1],
        scaleMode: 'log',
        mtfData: null,
        useMtfWalls: false
    });

    const brokenLine = lineValAt(u1, u2, boIdx, true);
    const atrAtBo = atrArr[boIdx];
    assert.ok(plan.sl <= brokenLine - 0.65 * atrAtBo + 1e-6, `LONG SL (${plan.sl}) must give >= 0.65*ATR breathing room below broken line (${brokenLine})`);
    assert.ok(plan.sl <= bars[boIdx].close - 1.0 * atrAtBo + 1e-6, `LONG SL (${plan.sl}) must stay >= 1.0*ATR below entry`);
    assert.ok(plan.sl >= bars[boIdx].close - 3.0 * atrAtBo - 1e-6, `LONG SL (${plan.sl}) must respect 3.0*ATR risk cap`);
    assert.ok(plan.sl > pat.curSup, 'LONG SL must stay near broken upper resistance, not far below at curSup');
});

test('Critical Fix 2: Entry, SL, TP1, TP2 stay 100% pinned as live price moves after breakout, and status badges update accurately', () => {
    // Stage A: Right at breakout candle (in Entry/Retest zone)
    const sc0 = buildRisingWedgeScenario({ postBreakoutCloses: [] });
    const atr0 = calcATR(sc0.bars, 14);
    const pat0 = evaluateCandidate(sc0.bars, sc0.u1, sc0.u2, sc0.l1, sc0.l2, false, atr0, null, false, 'log');
    const plan0 = buildTradePlan({
        bars: sc0.bars,
        pat: pat0,
        dir: 'bear',
        atrArr: atr0,
        lastAtr: atr0[sc0.bars.length - 1],
        scaleMode: 'log'
    });

    assert.equal(plan0.entryLabel, 'GİRİŞ (ENTRY)');
    assert.equal(plan0.priceStatus.code, 'entry_retest');
    assert.equal(plan0.priceStatus.text, 'Giriş / Retest Bölgesinde');

    // Stage B: Price moves >40% of the way to TP1 -> Geç Giriş warning, Entry/SL/TP1/TP2 MUST NOT MOVE
    const midLateClose = plan0.entry - (plan0.entry - plan0.tp1) * 0.65;
    const sc1 = buildRisingWedgeScenario({ postBreakoutCloses: [midLateClose] });
    const atr1 = calcATR(sc1.bars, 14);
    const pat1 = evaluateCandidate(sc1.bars, sc1.u1, sc1.u2, sc1.l1, sc1.l2, false, atr1, null, false, 'log');
    const plan1 = buildTradePlan({
        bars: sc1.bars,
        pat: pat1,
        dir: 'bear',
        atrArr: atr1,
        lastAtr: atr1[sc1.bars.length - 1],
        scaleMode: 'log'
    });

    assert.equal(plan1.entry, plan0.entry, 'Pinned entry must not drift when live price moves');
    assert.equal(plan1.sl, plan0.sl, 'Pinned SL must not drift when live price moves');
    assert.equal(plan1.tp1, plan0.tp1, 'Pinned TP1 must not drift when live price moves');
    assert.equal(plan1.tp2, plan0.tp2, 'Pinned TP2 must not drift when live price moves');
    assert.equal(plan1.priceStatus.code, 'late_entry');
    assert.match(plan1.priceStatus.text, /Geç Giriş — Fiyat kırılımdan %.* ileride, Retest bekle/);

    // Stage C: Price crosses TP1 -> TP1 Görüldü
    const tp1Close = plan0.tp1 - 0.05;
    const sc2 = buildRisingWedgeScenario({ postBreakoutCloses: [midLateClose, tp1Close] });
    const atr2 = calcATR(sc2.bars, 14);
    const pat2 = evaluateCandidate(sc2.bars, sc2.u1, sc2.u2, sc2.l1, sc2.l2, false, atr2, null, false, 'log');
    const plan2 = buildTradePlan({
        bars: sc2.bars,
        pat: pat2,
        dir: 'bear',
        atrArr: atr2,
        lastAtr: atr2[sc2.bars.length - 1],
        scaleMode: 'log'
    });

    assert.equal(plan2.entry, plan0.entry);
    assert.equal(plan2.tp1, plan0.tp1);
    assert.equal(plan2.tp2, plan0.tp2);
    assert.equal(plan2.priceStatus.code, 'tp1_hit');
    assert.equal(plan2.priceStatus.text, 'TP1 Görüldü');

    // Stage D: Price crosses TP2 -> TP2 Görüldü
    const tp2Close = plan0.tp2 - 0.1;
    const sc3 = buildRisingWedgeScenario({ postBreakoutCloses: [midLateClose, tp1Close, tp2Close] });
    const atr3 = calcATR(sc3.bars, 14);
    const pat3 = evaluateCandidate(sc3.bars, sc3.u1, sc3.u2, sc3.l1, sc3.l2, false, atr3, null, false, 'log');
    const plan3 = buildTradePlan({
        bars: sc3.bars,
        pat: pat3,
        dir: 'bear',
        atrArr: atr3,
        lastAtr: atr3[sc3.bars.length - 1],
        scaleMode: 'log'
    });

    assert.equal(plan3.priceStatus.code, 'tp2_hit');
    assert.equal(plan3.priceStatus.text, 'TP2 Görüldü');
});

test('Critical Fix 2 (Pre-breakout squeeze): Label is BEKLENEN TETİK and levels anchor to curRes / curSup', () => {
    const sc = buildRisingWedgeScenario();
    const squeezeBars = sc.bars.slice(0, sc.boIdx); // stop before breakout
    const atr = calcATR(squeezeBars, 14);
    const pat = evaluateCandidate(squeezeBars, sc.u1, sc.u2, sc.l1, sc.l2, false, atr, null, false, 'log');

    assert.ok(pat, 'Pre-breakout rising wedge should be valid');
    assert.equal(pat.breakoutIdx, null);

    const plan = buildTradePlan({
        bars: squeezeBars,
        pat,
        dir: 'bear',
        atrArr: atr,
        lastAtr: atr[squeezeBars.length - 1],
        scaleMode: 'log'
    });

    assert.equal(plan.hasBreakout, false);
    assert.equal(plan.entryLabel, 'BEKLENEN TETİK');
    assert.equal(plan.entryLineTitle, 'BEKLENEN TETİK');
    assert.ok(Math.abs(plan.entry - pat.curSup) < 1e-9, 'SHORT expected trigger must equal curSup');
    assert.ok(plan.sl >= pat.curRes + 0.5 * atr[squeezeBars.length - 1] - 1e-6, 'Pre-breakout SHORT SL must sit above curRes + 0.5*ATR');
});

test('Indicators, RSI 1:1 WhitespaceData, Turkish Autocomplete, CSV Parser, and Mini Backtest', () => {
    const { bars } = buildRisingWedgeScenario({ postBreakoutCloses: [12.8, 12.5, 12.2, 11.9, 11.6, 11.4] });
    const ema50 = calcEMA(bars, 50);
    const rsi = analyzeRSI(bars, 14);

    assert.equal(ema50.length, bars.length);
    assert.equal(rsi.rsiData.length, bars.length, 'RSI data must preserve 1:1 length with WhitespaceData');
    assert.equal('value' in rsi.rsiData[0], false, 'Leading RSI entries must be WhitespaceData');
    assert.equal(Number.isFinite(rsi.lastRSI), true);

    // Turkish autocomplete checks (US-focused dictionary)
    const goldRes = rankSuggestions('altın', [], []);
    assert.ok(goldRes.some(x => x.symbol === 'GLD'));
    const nvdaRes = rankSuggestions('nvidia', [], []);
    assert.equal(nvdaRes[0].symbol, 'NVDA');
    const semiRes = rankSuggestions('yarı iletken', [], []);
    assert.ok(semiRes.some(x => x.symbol === 'SMH' || x.symbol === 'AVGO' || x.symbol === 'ASML'));
    const spyRes = rankSuggestions('sp500', [], []);
    assert.equal(spyRes[0].symbol, 'SPY');

    // CSV parser round-trip
    const csvLines = ['time,open,high,low,close,volume', ...bars.map(b => `${b.time},${b.open},${b.high},${b.low},${b.close},${b.volume}`)].join('\n');
    const parsed = parseCsvText(csvLines);
    assert.equal(parsed.length, bars.length);

    // Mini backtest runs cleanly without throwing
    const atrArr = calcATR(bars, 14);
    const bt = runMiniBacktest(bars, 4, atrArr, 'log');
    assert.equal(typeof bt.winRate, 'number');
    assert.equal(typeof bt.netR, 'number');
});

/**
 * Helper: build a smooth piecewise-linear OHLCV series from control points [{idx, price}].
 */
function buildPiecewiseBars(totalBars, keyframes, spread = 0.6) {
    const baseTime = 1730000000;
    const bars = [];
    for (let i = 0; i < totalBars; i++) {
        let p = keyframes[0].price;
        for (let k = 0; k < keyframes.length - 1; k++) {
            const a = keyframes[k];
            const b = keyframes[k + 1];
            if (i >= a.idx && i <= b.idx) {
                const t = (i - a.idx) / Math.max(1, b.idx - a.idx);
                p = a.price + (b.price - a.price) * t;
                break;
            }
            if (i > b.idx) p = b.price;
        }
        const prev = i > 0 ? bars[i - 1].close : p;
        const open = Number(((prev + p) / 2).toFixed(4));
        const close = Number(p.toFixed(4));
        const high = Number((Math.max(open, close) + spread).toFixed(4));
        const low = Number((Math.min(open, close) - spread).toFixed(4));
        bars.push({
            time: baseTime + i * 3600,
            open,
            high,
            low,
            close,
            volume: 120000
        });
    }
    return bars;
}

test('New Two-Line Patterns: Ascending Channel & Bull Flag with impulse flagpole', () => {
    // 1) Yükselen Kanal (parallel upward channel without preceding steep impulse pole)
    const baseTime = 1730000000;
    const chBars = [];
    for (let i = 0; i < 30; i++) {
        const c = 100 + (i % 3) * 0.2;
        chBars.push({ time: baseTime + i * 3600, open: c - 0.1, high: c + 0.5, low: c - 0.5, close: c, volume: 100000 });
    }
    const u1 = { idx: 34, price: 106 };
    const u2 = { idx: 64, price: 120 };
    const l1 = { idx: 36, price: 98 };
    const l2 = { idx: 66, price: 111 };
    for (let i = 30; i <= 70; i++) {
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const mid = (r + s) / 2;
        let high = mid + (r - s) * 0.3;
        let low = mid - (r - s) * 0.3;
        let open = mid - 0.2;
        let close = mid + 0.2;
        if (i === u1.idx || i === u2.idx) { high = r; close = r - 0.8; open = close - 0.4; }
        if (i === l1.idx || i === l2.idx) { low = s; close = s + 0.8; open = close + 0.4; }
        chBars.push({ time: baseTime + i * 3600, open, high: Math.min(high, r), low: Math.max(low, s), close, volume: 100000 });
    }
    const atrCh = calcATR(chBars, 14);
    const chPat = evaluateCandidate(
        chBars,
        { ...u1, time: chBars[u1.idx].time },
        { ...u2, time: chBars[u2.idx].time },
        { ...l1, time: chBars[l1.idx].time },
        { ...l2, time: chBars[l2.idx].time },
        false,
        atrCh,
        null,
        false,
        'log'
    );
    assert.ok(chPat, 'Ascending channel should be detected');
    assert.equal(chPat.name, 'Yükselen Kanal');
    assert.equal(chPat.conceptKey, 'asc_channel');
    assert.ok(CONCEPTS[chPat.conceptKey], 'Glossary must include asc_channel');

    // 2) Boğa Bayrağı (steep upward pole followed by short downward parallel flag channel + bull breakout)
    const flagBars = [];
    for (let i = 0; i < 26; i++) {
        const c = 50 + (i % 2) * 0.15;
        flagBars.push({ time: baseTime + i * 3600, open: c - 0.1, high: c + 0.3, low: c - 0.3, close: c, volume: 90000 });
    }
    // Pole: bars 26..35 rally strongly from 50 to 65 (+30%)
    for (let i = 26; i <= 35; i++) {
        const t = (i - 26) / 9;
        const c = 50 + t * 15;
        flagBars.push({ time: baseTime + i * 3600, open: c - 1.1, high: c + 0.3, low: c - 1.2, close: c, volume: 220000 });
    }
    // Downward parallel flag channel: bars 36..52
    const fu1 = { idx: 37, price: 65.0 };
    const fu2 = { idx: 49, price: 61.5 };
    const fl1 = { idx: 39, price: 61.5 };
    const fl2 = { idx: 51, price: 58.2 };
    for (let i = 36; i <= 52; i++) {
        const r = lineValAt(fu1, fu2, i, true);
        const s = lineValAt(fl1, fl2, i, true);
        const mid = (r + s) / 2;
        let high = mid + (r - s) * 0.3;
        let low = mid - (r - s) * 0.3;
        let open = mid + 0.1;
        let close = mid - 0.1;
        if (i === fu1.idx || i === fu2.idx) { high = r; close = r - 0.4; open = close - 0.2; }
        if (i === fl1.idx || i === fl2.idx) { low = s; close = s + 0.4; open = close + 0.2; }
        flagBars.push({ time: baseTime + i * 3600, open, high: Math.min(high, r), low: Math.max(low, s), close, volume: 85000 });
    }
    // Breakout bar 53 above upper flag line
    const resBo = lineValAt(fu1, fu2, 53, true);
    flagBars.push({
        time: baseTime + 53 * 3600,
        open: resBo * 0.995,
        high: resBo * 1.045,
        low: resBo * 0.99,
        close: resBo * 1.038,
        volume: 260000
    });
    const atrFlag = calcATR(flagBars, 14);
    const flagPat = evaluateCandidate(
        flagBars,
        { ...fu1, time: flagBars[fu1.idx].time },
        { ...fu2, time: flagBars[fu2.idx].time },
        { ...fl1, time: flagBars[fl1.idx].time },
        { ...fl2, time: flagBars[fl2.idx].time },
        false,
        atrFlag,
        null,
        false,
        'log'
    );
    assert.ok(flagPat, 'Bull flag should be detected');
    assert.equal(flagPat.name, 'Boğa Bayrağı');
    assert.equal(flagPat.conceptKey, 'bull_flag');
    assert.equal(flagPat.breakoutDir, 'bull');
    assert.equal(flagPat.chartShape?.kind, 'flagpole');
    assert.ok(CONCEPTS[flagPat.conceptKey], 'Glossary must include bull_flag');
});

test('New Reversal Patterns: OBO, TOBO, Double Top (M), Double Bottom (W), and Cup & Handle + Fixes 1 & 2', () => {
    // 1) Omuz Baş Omuz (OBO) with neckline breakdown
    const oboBars = buildPiecewiseBars(78, [
        { idx: 0, price: 88 },
        { idx: 20, price: 98 },
        { idx: 30, price: 112 }, // Left Shoulder (SO)
        { idx: 38, price: 100 }, // Neck 1
        { idx: 48, price: 124 }, // Head (BAŞ)
        { idx: 58, price: 100 }, // Neck 2
        { idx: 66, price: 113 }, // Right Shoulder (SA)
        { idx: 74, price: 100.8 },
        { idx: 75, price: 96.5 }, // Neckline breakdown
        { idx: 77, price: 94.5 }
    ], 0.5);
    const oboAtr = calcATR(oboBars, 14);
    const { highs: oboH, lows: oboL } = findPivots(oboBars, 4);
    const oboPat = detectReversalPatterns(oboBars, oboH, oboL, oboAtr, null, false, 'log');
    assert.ok(oboPat, 'OBO reversal pattern must be detected');
    assert.equal(oboPat.name, 'Omuz Baş Omuz (OBO)');
    assert.equal(oboPat.conceptKey, 'head_shoulders');
    assert.equal(oboPat.breakoutDir, 'bear');
    assert.equal(oboPat.chartShape.kind, 'reversal');
    assert.deepEqual(oboPat.chartShape.markers.map(m => m.text), ['SO', 'BAŞ', 'SA']);
    assert.ok(CONCEPTS[oboPat.conceptKey]);

    // Verify Critical Fix 1 & Fix 2 on OBO breakdown
    const oboPlan = buildTradePlan({
        bars: oboBars,
        pat: oboPat,
        dir: 'bear',
        atrArr: oboAtr,
        lastAtr: oboAtr[oboBars.length - 1],
        scaleMode: 'log'
    });
    assert.equal(oboPlan.entry, oboBars[oboPat.breakoutIdx].close, 'OBO Entry must pin to breakdown candle close');
    assert.ok(oboPlan.sl > oboPlan.entry && oboPlan.sl < 120, 'OBO SL must anchor near broken neckline, not way above head');

    // 2) Ters OBO (TOBO) with neckline breakout
    const toboBars = buildPiecewiseBars(78, [
        { idx: 0, price: 120 },
        { idx: 20, price: 108 },
        { idx: 30, price: 92 },  // Left Shoulder
        { idx: 38, price: 104 }, // Neck 1
        { idx: 48, price: 80 },  // Head
        { idx: 58, price: 104 }, // Neck 2
        { idx: 66, price: 91 },  // Right Shoulder
        { idx: 74, price: 103.5 },
        { idx: 76, price: 108.5 }, // Breakout
        { idx: 77, price: 109.5 }
    ], 0.5);
    const toboAtr = calcATR(toboBars, 14);
    const { highs: toboH, lows: toboL } = findPivots(toboBars, 4);
    const toboPat = detectReversalPatterns(toboBars, toboH, toboL, toboAtr, null, false, 'log');
    assert.ok(toboPat, 'TOBO reversal pattern must be detected');
    assert.equal(toboPat.name, 'Ters OBO (TOBO)');
    assert.equal(toboPat.breakoutDir, 'bull');
    assert.ok(CONCEPTS[toboPat.conceptKey]);

    // 3) İkili Tepe (M) with neckline breakdown
    const dtBars = buildPiecewiseBars(65, [
        { idx: 0, price: 80 },
        { idx: 25, price: 100 },
        { idx: 34, price: 118 }, // T1
        { idx: 44, price: 104 }, // Valley (Neckline)
        { idx: 54, price: 117.5 }, // T2
        { idx: 61, price: 104.5 },
        { idx: 63, price: 100.5 }, // Breakdown
        { idx: 64, price: 99.2 }
    ], 0.45);
    const dtAtr = calcATR(dtBars, 14);
    const { highs: dtH, lows: dtL } = findPivots(dtBars, 4);
    const dtPat = detectReversalPatterns(dtBars, dtH, dtL, dtAtr, null, false, 'log');
    assert.ok(dtPat, 'Double Top (M) must be detected');
    assert.equal(dtPat.name, 'İkili Tepe (M)');
    assert.equal(dtPat.breakoutDir, 'bear');
    assert.ok(CONCEPTS[dtPat.conceptKey]);

    // 4) İkili Dip (W) with neckline breakout
    const dbBars = buildPiecewiseBars(65, [
        { idx: 0, price: 120 },
        { idx: 25, price: 100 },
        { idx: 34, price: 82 }, // D1
        { idx: 44, price: 96 }, // Peak (Neckline)
        { idx: 54, price: 82.5 }, // D2
        { idx: 61, price: 95.5 },
        { idx: 63, price: 99.5 }, // Breakout
        { idx: 64, price: 100.5 }
    ], 0.45);
    const dbAtr = calcATR(dbBars, 14);
    const { highs: dbH, lows: dbL } = findPivots(dbBars, 4);
    const dbPat = detectReversalPatterns(dbBars, dbH, dbL, dbAtr, null, false, 'log');
    assert.ok(dbPat, 'Double Bottom (W) must be detected');
    assert.equal(dbPat.name, 'İkili Dip (W)');
    assert.equal(dbPat.breakoutDir, 'bull');
    assert.ok(CONCEPTS[dbPat.conceptKey]);

    // 5) Fincan & Kulp (Cup & Handle) — pre-breakout SL must stay below handle low (not extrapolated above rim!)
    const chBars = buildPiecewiseBars(76, [
        { idx: 0, price: 85 },
        { idx: 24, price: 100 },
        { idx: 32, price: 112 }, // Left Rim
        { idx: 48, price: 90 },  // Cup Bottom
        { idx: 64, price: 111.5 }, // Right Rim
        { idx: 70, price: 105 }, // Handle Low (shallow ~30% pullback)
        { idx: 75, price: 110.2 } // Approaching rim trigger (pre-breakout)
    ], 0.4);
    const chAtr = calcATR(chBars, 14);
    const { highs: chH, lows: chL } = findPivots(chBars, 4);
    const chPat = detectReversalPatterns(chBars, chH, chL, chAtr, null, false, 'log');
    assert.ok(chPat, 'Cup & Handle must be detected');
    assert.equal(chPat.name, 'Fincan & Kulp');
    assert.equal(chPat.breakoutIdx, null);
    assert.ok(CONCEPTS[chPat.conceptKey]);

    const chPlan = buildTradePlan({
        bars: chBars,
        pat: chPat,
        dir: 'bull',
        atrArr: chAtr,
        lastAtr: chAtr[chBars.length - 1],
        scaleMode: 'log'
    });
    assert.equal(chPlan.entryLabel, 'BEKLENEN TETİK');
    assert.ok(chPlan.sl < chPlan.entry, `Pre-breakout Cup & Handle SL (${chPlan.sl}) must be strictly below entry (${chPlan.entry})`);
    assert.ok(chPlan.sl <= chPat.l2.price, 'Pre-breakout Cup & Handle SL must sit at or below handle low');
});

test('All 16 Candlestick Confirmation Patterns detect cleanly and map to valid glossary concepts', () => {
    function makeBarsWithTail(tailBars) {
        const baseTime = 1730000000;
        const bars = [];
        for (let i = 0; i < 25; i++) {
            bars.push({
                time: baseTime + i * 3600,
                open: 100,
                high: 101,
                low: 99,
                close: 100.2,
                volume: 100000
            });
        }
        tailBars.forEach((tb, idx) => {
            bars.push({
                time: baseTime + (25 + idx) * 3600,
                volume: 180000,
                ...tb
            });
        });
        return bars;
    }

    const cases = [
        {
            expectedName: 'Sabah Yıldızı (Morning Star)',
            expectedDir: 'bull',
            expectedKey: 'candle_morning_star',
            tail: [
                { open: 105, high: 105.5, low: 99.5, close: 100 },   // long red
                { open: 99.6, high: 100.3, low: 99.0, close: 99.8 }, // small star
                { open: 100.2, high: 104.2, low: 100.0, close: 103.8 } // strong green > mid
            ]
        },
        {
            expectedName: 'Akşam Yıldızı (Evening Star)',
            expectedDir: 'bear',
            expectedKey: 'candle_evening_star',
            tail: [
                { open: 100, high: 105.5, low: 99.5, close: 105 },   // long green
                { open: 105.2, high: 106.0, low: 104.8, close: 105.0 }, // small star
                { open: 104.8, high: 105.0, low: 100.5, close: 101.0 } // strong red < mid
            ]
        },
        {
            expectedName: 'Üç Beyaz Asker',
            expectedDir: 'bull',
            expectedKey: 'candle_three_soldiers',
            tail: [
                { open: 100, high: 102.2, low: 99.8, close: 102 },
                { open: 101.5, high: 104.2, low: 101.3, close: 104 },
                { open: 103.5, high: 106.2, low: 103.3, close: 106 }
            ]
        },
        {
            expectedName: 'Üç Kara Karga',
            expectedDir: 'bear',
            expectedKey: 'candle_three_crows',
            tail: [
                { open: 106, high: 106.2, low: 103.8, close: 104 },
                { open: 104.5, high: 104.7, low: 101.8, close: 102 },
                { open: 102.5, high: 102.7, low: 99.8, close: 100 }
            ]
        },
        {
            expectedName: 'Delen Mum (Piercing Line)',
            expectedDir: 'bull',
            expectedKey: 'candle_piercing',
            tail: [
                { open: 106, high: 106.5, low: 99.5, close: 100 }, // strong red
                { open: 99.8, high: 105.8, low: 98.8, close: 104.0 } // opens <= prev close, closes > mid & < prev open (body/range ~0.60 so not marubozu)
            ]
        },
        {
            expectedName: 'Kara Bulut Örtüsü',
            expectedDir: 'bear',
            expectedKey: 'candle_dark_cloud',
            tail: [
                { open: 100, high: 106.5, low: 99.5, close: 106 }, // strong green
                { open: 106.2, high: 107.2, low: 100.2, close: 102.0 } // opens >= prev close, closes < mid & > prev open
            ]
        },
        {
            expectedName: 'Cımbız Dip (Tweezer)',
            expectedDir: 'bull',
            expectedKey: 'candle_tweezer',
            tail: [
                { open: 103, high: 103.5, low: 98.0, close: 100.5 },
                { open: 100.8, high: 103.8, low: 98.1, close: 102.4 }
            ]
        },
        {
            expectedName: 'Cımbız Tepe (Tweezer)',
            expectedDir: 'bear',
            expectedKey: 'candle_tweezer',
            tail: [
                { open: 101.5, high: 105.0, low: 101.0, close: 103.2 },
                { open: 103.0, high: 104.9, low: 100.8, close: 101.8 }
            ]
        },
        {
            expectedName: 'Yusufçuk Doji (Boğa)',
            expectedDir: 'bull',
            expectedKey: 'candle_doji',
            tail: [
                { open: 100.0, high: 100.3, low: 96.0, close: 100.1 }
            ]
        },
        {
            expectedName: 'Mezar Taşı Doji (Ayı)',
            expectedDir: 'bear',
            expectedKey: 'candle_doji',
            tail: [
                { open: 100.1, high: 104.0, low: 99.8, close: 100.0 }
            ]
        },
        {
            expectedName: 'Ters Çekiç (Boğa)',
            expectedDir: 'bull',
            expectedKey: 'candle_hammer',
            tail: [
                { open: 103.0, high: 103.2, low: 99.8, close: 100.2 }, // red bar
                { open: 99.5, high: 102.2, low: 99.3, close: 100.1 } // inverted hammer after red
            ]
        },
        {
            expectedName: 'Boğa Harami (Inside Bar)',
            expectedDir: 'bull',
            expectedKey: 'candle_harami',
            tail: [
                { open: 108, high: 108.5, low: 99.5, close: 100 }, // big red
                { open: 102.0, high: 105.5, low: 100.8, close: 104.0 } // smaller green inside (body/range < 0.72)
            ]
        },
        {
            expectedName: 'Ayı Harami (Inside Bar)',
            expectedDir: 'bear',
            expectedKey: 'candle_harami',
            tail: [
                { open: 100, high: 108.5, low: 99.5, close: 108 }, // big green
                { open: 106.0, high: 107.2, low: 102.5, close: 104.0 } // smaller red inside
            ]
        }
    ];

    for (const tc of cases) {
        const bars = makeBarsWithTail(tc.tail);
        const res = detectCandleConfirm(bars, null);
        assert.equal(res.found, true, `Expected ${tc.expectedName} to be detected`);
        assert.equal(res.name, tc.expectedName, `Expected name ${tc.expectedName}, got ${res.name}`);
        assert.equal(res.dir, tc.expectedDir, `Expected dir ${tc.expectedDir} for ${tc.expectedName}`);
        assert.equal(res.conceptKey, tc.expectedKey, `Expected conceptKey ${tc.expectedKey} for ${tc.expectedName}`);
        assert.ok(CONCEPTS[res.conceptKey], `Glossary CONCEPTS must contain ${tc.conceptKey}`);
    }
});

test('Signal Quality Upgrades: ADX Regime, Liquidity Sweep, CLV/RVOL Breakout Quality, and Modifiers', () => {
    const baseTime = 1730000000;

    // 1) Strong Uptrend -> ADX >= 25, TREND, bull
    const trendBars = [];
    for (let i = 0; i < 60; i++) {
        const c = 100 + i * 1.4;
        trendBars.push({
            time: baseTime + i * 3600,
            open: c - 0.8,
            high: c + 0.5,
            low: c - 1.0,
            close: c,
            volume: 100000
        });
    }
    const adxTrend = calcADX(trendBars, 14);
    assert.ok(Number.isFinite(adxTrend.last.adx) && adxTrend.last.adx >= 25, `Expected strong trend ADX >= 25, got ${adxTrend.last.adx}`);
    assert.equal(adxTrend.last.regime, 'TREND');
    assert.equal(adxTrend.last.dir, 'bull');

    // 2) Sideways / Choppy market -> ADX < 20, YATAY
    const choppyBars = [];
    for (let i = 0; i < 60; i++) {
        const c = 100 + (i % 2 === 0 ? 1.0 : -1.0);
        choppyBars.push({
            time: baseTime + i * 3600,
            open: 100,
            high: 102.2,
            low: 97.8,
            close: c,
            volume: 100000
        });
    }
    const adxChop = calcADX(choppyBars, 14);
    assert.ok(Number.isFinite(adxChop.last.adx) && adxChop.last.adx < 20, `Expected choppy ADX < 20, got ${adxChop.last.adx}`);
    assert.equal(adxChop.last.regime, 'YATAY');

    // 3) CLV & RVOL breakout quality: strong close + high volume vs weak rejection wick trap
    const boBars = [];
    for (let i = 0; i < 25; i++) {
        boBars.push({ time: baseTime + i * 3600, open: 100, high: 101, low: 99, close: 100, volume: 100000 });
    }
    // Strong bull close at top of range + 2.2x RVOL
    boBars.push({ time: baseTime + 25 * 3600, open: 100.2, high: 105.0, low: 100.0, close: 104.8, volume: 220000 });
    const strongQ = analyzeBreakoutQuality(boBars, 25, 'bull');
    assert.equal(strongQ.isStrongBreakoutClose, true);
    assert.equal(strongQ.isWeakCloseTrap, false);
    assert.ok(strongQ.clv >= 0.9 && strongQ.rvol >= 2.0);

    // Weak rejection wick trap (long upper shadow closing near bottom of range)
    boBars.push({ time: baseTime + 26 * 3600, open: 100.5, high: 108.0, low: 100.0, close: 101.8, volume: 120000 });
    const trapQ = analyzeBreakoutQuality(boBars, 26, 'bull');
    assert.equal(trapQ.isWeakCloseTrap, true);
    assert.equal(trapQ.isStrongBreakoutClose, false);

    // 4) Liquidity Sweep on a Falling Wedge before LONG breakout
    const fw = buildFallingWedgeScenario();
    const sweepIdx = fw.boIdx - 2;
    const supAtSweep = lineValAt(fw.l1, fw.l2, sweepIdx, true);
    // Inject a stop-hunt wick piercing slightly below support (within 4.5% wick tol) and closing cleanly back above support
    fw.bars[sweepIdx].low = supAtSweep * 0.994;
    fw.bars[sweepIdx].open = supAtSweep * 1.003;
    fw.bars[sweepIdx].close = supAtSweep * 1.006;
    const fwAtr = calcATR(fw.bars, 14);
    const fwPat = evaluateCandidate(fw.bars, fw.u1, fw.u2, fw.l1, fw.l2, false, fwAtr, null, false, 'log');
    assert.ok(fwPat, 'Falling wedge with liquidity sweep should stay valid');
    assert.ok(fwPat.liquiditySweep && fwPat.liquiditySweep.dir === 'bull', 'Bullish liquidity sweep must be detected');

    // 5) Quality modifiers calculation & glossary keys
    const strongMods = calcSignalQualityModifiers({ pat: fwPat, dir: 'bull', adxLast: adxTrend.last });
    assert.equal(strongMods.regimeMod, 6);
    assert.equal(strongMods.regimeAligned, true);
    assert.ok(strongMods.qualityMod >= 6, 'Liquidity sweep + strong close should add positive quality modifier');

    const choppyMods = calcSignalQualityModifiers({ pat: fwPat, dir: 'bull', adxLast: adxChop.last });
    assert.equal(choppyMods.regimeMod, -8);
    assert.equal(choppyMods.isChoppyMarket, true);

    assert.ok(CONCEPTS.adx_regime && CONCEPTS.liquidity_sweep && CONCEPTS.clv_rvol, 'New quality concepts must exist in glossary');
});

test('Expansion Round 2 Chart Patterns: Broadening Wedge, Triple Top, Triple Bottom, and Inverted Cup & Handle', () => {
    const baseTime = 1730000000;

    // 1) Genişleyen Takoz (Megafon / Broadening Wedge): diverging upper rising + lower falling
    const bwBars = [];
    for (let i = 0; i < 25; i++) {
        const c = 100 + (i % 2) * 0.2;
        bwBars.push({ time: baseTime + i * 3600, open: c - 0.1, high: c + 0.4, low: c - 0.4, close: c, volume: 100000 });
    }
    const bu1 = { idx: 29, price: 105.0 };
    const bu2 = { idx: 61, price: 113.0 };
    const bl1 = { idx: 31, price: 96.0 };
    const bl2 = { idx: 63, price: 89.0 };
    for (let i = 25; i <= 68; i++) {
        const r = lineValAt(bu1, bu2, i, true);
        const s = lineValAt(bl1, bl2, i, true);
        const mid = (r + s) / 2;
        let open = mid - 0.3;
        let close = mid + 0.3;
        let high = mid + (r - s) * 0.25;
        let low = mid - (r - s) * 0.25;
        if (i === bu1.idx || i === bu2.idx) { high = r; close = r - 0.7; open = close - 0.4; }
        if (i === bl1.idx || i === bl2.idx) { low = s; close = s + 0.7; open = close + 0.4; }
        bwBars.push({ time: baseTime + i * 3600, open, high: Math.min(high, r), low: Math.max(low, s), close, volume: 105000 });
    }
    const atrBw = calcATR(bwBars, 14);
    const bwPat = evaluateCandidate(
        bwBars,
        { ...bu1, time: bwBars[bu1.idx].time },
        { ...bu2, time: bwBars[bu2.idx].time },
        { ...bl1, time: bwBars[bl1.idx].time },
        { ...bl2, time: bwBars[bl2.idx].time },
        false,
        atrBw,
        null,
        false,
        'log'
    );
    assert.ok(bwPat, 'Broadening Wedge (Megafon) should be detected');
    assert.equal(bwPat.name, 'Genişleyen Takoz (Megafon)');
    assert.equal(bwPat.conceptKey, 'broadening_wedge');
    assert.ok(CONCEPTS[bwPat.conceptKey], 'Glossary must include broadening_wedge');

    // 2) Üçlü Tepe (Triple Top) with neckline breakdown
    const ttBars = buildPiecewiseBars(78, [
        { idx: 0, price: 86 },
        { idx: 18, price: 96 },
        { idx: 26, price: 112.0 }, // T1
        { idx: 35, price: 98.0 },  // V1 (neckline)
        { idx: 44, price: 112.4 }, // T2
        { idx: 53, price: 98.3 },  // V2 (neckline)
        { idx: 62, price: 111.7 }, // T3
        { idx: 74, price: 99.0 },
        { idx: 77, price: 94.2 }   // Neckline breakdown
    ], 0.35);
    ttBars[77].open = 98.8;
    ttBars[77].high = 99.1;
    ttBars[77].low = 93.8;
    ttBars[77].close = 94.2;
    ttBars[77].volume = 280000;
    const atrTt = calcATR(ttBars, 14);
    const { highs: ttH, lows: ttL } = findPivots(ttBars, 3);
    const ttPat = detectReversalPatterns(ttBars, ttH, ttL, atrTt, null, false, 'log');
    assert.ok(ttPat, 'Triple Top should be detected');
    assert.equal(ttPat.name, 'Üçlü Tepe');
    assert.equal(ttPat.conceptKey, 'triple_top');
    assert.equal(ttPat.breakoutDir, 'bear');
    assert.ok(CONCEPTS[ttPat.conceptKey], 'Glossary must include triple_top');
    const ttPlan = buildTradePlan({
        pat: ttPat,
        dir: 'bear',
        bars: ttBars,
        atrArr: atrTt,
        lastAtr: atrTt[ttBars.length - 1],
        mtfData: null,
        useMtfWalls: false,
        scaleMode: 'log'
    });
    assert.ok(ttPlan && ttPlan.dir === 'bear' && ttPlan.sl > ttPlan.entry && ttPlan.tp2 < ttPlan.entry);

    // 3) Üçlü Dip (Triple Bottom) with neckline breakout
    const tbBars = buildPiecewiseBars(78, [
        { idx: 0, price: 118 },
        { idx: 18, price: 106 },
        { idx: 26, price: 88.0 },  // D1
        { idx: 35, price: 102.0 }, // PK1 (neckline)
        { idx: 44, price: 87.6 },  // D2
        { idx: 53, price: 101.8 }, // PK2 (neckline)
        { idx: 62, price: 88.4 },  // D3
        { idx: 74, price: 100.8 },
        { idx: 77, price: 105.8 }  // Neckline breakout
    ], 0.35);
    tbBars[77].open = 101.0;
    tbBars[77].low = 100.6;
    tbBars[77].high = 106.2;
    tbBars[77].close = 105.8;
    tbBars[77].volume = 290000;
    const atrTb = calcATR(tbBars, 14);
    const { highs: tbH, lows: tbL } = findPivots(tbBars, 3);
    const tbPat = detectReversalPatterns(tbBars, tbH, tbL, atrTb, null, false, 'log');
    assert.ok(tbPat, 'Triple Bottom should be detected');
    assert.equal(tbPat.name, 'Üçlü Dip');
    assert.equal(tbPat.conceptKey, 'triple_bottom');
    assert.equal(tbPat.breakoutDir, 'bull');
    assert.ok(CONCEPTS[tbPat.conceptKey], 'Glossary must include triple_bottom');
    const tbPlan = buildTradePlan({
        pat: tbPat,
        dir: 'bull',
        bars: tbBars,
        atrArr: atrTb,
        lastAtr: atrTb[tbBars.length - 1],
        mtfData: null,
        useMtfWalls: false,
        scaleMode: 'log'
    });
    assert.ok(tbPlan && tbPlan.dir === 'bull' && tbPlan.sl < tbPlan.entry && tbPlan.tp2 > tbPlan.entry);

    // 4) Ters Fincan & Kulp (Inverted Cup & Handle) — pre-breakout SL must anchor above handle high (u2.price)
    const ichBars = buildPiecewiseBars(76, [
        { idx: 0, price: 112 },
        { idx: 18, price: 102 },
        { idx: 26, price: 96.0 },  // Left rim (low)
        { idx: 34, price: 111.0 },
        { idx: 44, price: 118.0 }, // Inverted cup dome top
        { idx: 54, price: 110.5 },
        { idx: 62, price: 96.2 },  // Right rim (low)
        { idx: 69, price: 102.5 }, // Inverted handle bounce (~29% of cup height)
        { idx: 75, price: 97.6 }   // Approaching neckline support without breaking yet
    ], 0.35);
    const atrIch = calcATR(ichBars, 14);
    const { highs: ichH, lows: ichL } = findPivots(ichBars, 3);
    const ichPat = detectReversalPatterns(ichBars, ichH, ichL, atrIch, null, false, 'log');
    assert.ok(ichPat, 'Inverted Cup & Handle should be detected');
    assert.equal(ichPat.name, 'Ters Fincan & Kulp');
    assert.equal(ichPat.conceptKey, 'inv_cup_handle');
    assert.equal(ichPat.breakoutDir, null, 'Pre-breakout Inverted Cup & Handle should have null breakoutDir');
    assert.ok(CONCEPTS[ichPat.conceptKey], 'Glossary must include inv_cup_handle');
    const ichPlan = buildTradePlan({
        pat: ichPat,
        dir: 'bear',
        bars: ichBars,
        atrArr: atrIch,
        lastAtr: atrIch[ichBars.length - 1],
        mtfData: null,
        useMtfWalls: false,
        scaleMode: 'log'
    });
    assert.ok(ichPlan, 'Inverted Cup & Handle trade plan must exist');
    assert.equal(ichPlan.dir, 'bear');
    assert.ok(ichPlan.sl > ichPat.u2.price && ichPlan.sl < ichPat.initRes,
        `Pre-breakout Inverted Cup & Handle SL (${ichPlan.sl}) must anchor above handle high (${ichPat.u2.price}) rather than dome top (${ichPat.initRes})`);
});

test('Expansion Round 2 Candlesticks: Fakey, Kicker, and Three Inside Up/Down', () => {
    const baseTime = 1730000000;
    function makeBarsWithTail(tail) {
        const bars = [];
        for (let i = 0; i < 25; i++) {
            bars.push({
                time: baseTime + i * 3600,
                open: 100,
                high: 101.2,
                low: 98.8,
                close: 100.2,
                volume: 100000
            });
        }
        tail.forEach((b, k) => {
            bars.push({
                time: baseTime + (25 + k) * 3600,
                volume: b.volume ?? 180000,
                ...b
            });
        });
        return bars;
    }

    const cases = [
        {
            expectedName: 'Boğa Fakey (Inside Bar Tuzağı)',
            expectedDir: 'bull',
            expectedKey: 'candle_fakey',
            tail: [
                { open: 106, high: 107.0, low: 98.0, close: 99.0 },  // Mother bar
                { open: 100.5, high: 104.0, low: 99.5, close: 102.5 }, // Inside bar
                { open: 100.2, high: 106.5, low: 98.6, close: 105.8 }  // False break below inside low -> strong green close above inside high
            ]
        },
        {
            expectedName: 'Ayı Fakey (Inside Bar Tuzağı)',
            expectedDir: 'bear',
            expectedKey: 'candle_fakey',
            tail: [
                { open: 99.0, high: 107.0, low: 98.0, close: 106.0 },  // Mother bar
                { open: 104.0, high: 105.0, low: 100.5, close: 102.0 }, // Inside bar
                { open: 104.2, high: 106.2, low: 98.5, close: 99.0 }    // False break above inside high -> strong red close below inside low
            ]
        },
        {
            expectedName: 'Boğa Kicker',
            expectedDir: 'bull',
            expectedKey: 'candle_kicker',
            tail: [
                { open: 105.0, high: 105.4, low: 99.6, close: 100.0 },  // Strong red
                { open: 105.2, high: 111.0, low: 104.9, close: 110.5 }  // Gaps/opens >= prev open, surges up with minimal lower wick
            ]
        },
        {
            expectedName: 'Ayı Kicker',
            expectedDir: 'bear',
            expectedKey: 'candle_kicker',
            tail: [
                { open: 100.0, high: 105.4, low: 99.6, close: 105.0 },  // Strong green
                { open: 99.8, high: 100.1, low: 94.0, close: 94.5 }     // Gaps/opens <= prev open, plunges with minimal upper wick
            ]
        },
        {
            expectedName: 'Üç İçten Yukarı',
            expectedDir: 'bull',
            expectedKey: 'candle_three_inside',
            tail: [
                { open: 108.0, high: 108.5, low: 99.5, close: 100.0 },  // Big red
                { open: 101.5, high: 105.5, low: 101.0, close: 104.8 }, // Green harami inside red body
                { open: 104.9, high: 110.2, low: 104.5, close: 109.6 }  // 3rd green breaks above p2.open
            ]
        },
        {
            expectedName: 'Üç İçten Aşağı',
            expectedDir: 'bear',
            expectedKey: 'candle_three_inside',
            tail: [
                { open: 100.0, high: 108.5, low: 99.5, close: 108.0 },  // Big green
                { open: 106.5, high: 107.0, low: 102.5, close: 103.2 }, // Red harami inside green body
                { open: 103.0, high: 103.5, low: 97.8, close: 98.4 }    // 3rd red breaks below p2.open
            ]
        }
    ];

    for (const tc of cases) {
        const bars = makeBarsWithTail(tc.tail);
        const res = detectCandleConfirm(bars, null);
        assert.equal(res.found, true, `Expected ${tc.expectedName} to be detected`);
        assert.equal(res.name, tc.expectedName, `Expected name ${tc.expectedName}, got ${res.name}`);
        assert.equal(res.dir, tc.expectedDir, `Expected dir ${tc.expectedDir} for ${tc.expectedName}`);
        assert.equal(res.conceptKey, tc.expectedKey, `Expected conceptKey ${tc.expectedKey} for ${tc.expectedName}`);
        assert.ok(CONCEPTS[res.conceptKey], `Glossary CONCEPTS must contain ${tc.conceptKey}`);
    }
});

test('Pro Edge Pack: POC/VWAP Walls, OBV Divergence, Adaptive Backtest, Position Sizing, and Signal Journal', () => {
    const baseTime = 1730000000;

    // 1) Volume Profile (POC / VAH / VAL) & Rolling VWAP
    const vpBars = [];
    for (let i = 0; i < 60; i++) {
        // Heavy volume cluster around 110.0 on bars 15..30, lighter volume elsewhere
        const inCluster = i >= 15 && i <= 30;
        const c = inCluster ? 110.0 + ((i % 3) - 1) * 0.3 : (i < 15 ? 95 + i * 0.8 : 102 + (i - 30) * 0.15);
        vpBars.push({
            time: baseTime + i * 3600,
            open: c - 0.3,
            high: c + 0.6,
            low: c - 0.6,
            close: c,
            volume: inCluster ? 900000 : 80000
        });
    }
    const vp = calcVolumeProfileAndVWAP(vpBars, 120, 24);
    assert.equal(vp.hasVolume, true);
    assert.equal(vp.vwapSeries.length, vpBars.length, 'VWAP series must keep 1:1 bar alignment');
    assert.ok(Math.abs(vp.poc - 110.0) <= 1.5, `Expected POC near 110, got ${vp.poc}`);
    assert.ok(vp.val <= vp.poc && vp.poc <= vp.vah, 'POC must sit inside [VAL, VAH]');

    // POC Wall blocking LONG between entry (105) and tp1 (116)
    const wallBlocked = analyzePocVwapAlignment({
        dir: 'bull',
        entry: 105,
        tp1: 116,
        lastClose: 105.5,
        poc: 110.0,
        vwap: 104.0
    });
    assert.equal(wallBlocked.pocWallBlocked, true);
    assert.equal(wallBlocked.vwapAligned, true);
    assert.equal(wallBlocked.mod, -2, 'POC wall (-6) + VWAP aligned (+4) = -2');

    // 2) OBV Bullish Divergence (price lower low while OBV makes higher low)
    const obvBars = buildPiecewiseBars(60, [
        { idx: 0, price: 110 },
        { idx: 18, price: 96.0 }, // Low 1
        { idx: 30, price: 105.0 },
        { idx: 44, price: 94.5 }, // Low 2 (lower price)
        { idx: 59, price: 101.0 }
    ], 0.3);
    // Boost volume on green rebound bars (19..30) and shrink volume on pullback bars (31..44) so OBV[44] > OBV[18]
    for (let i = 1; i < obvBars.length; i++) {
        if (obvBars[i].close > obvBars[i - 1].close) obvBars[i].volume = 500000;
        else obvBars[i].volume = 60000;
    }
    const obvRes = analyzeOBV(obvBars, 60);
    assert.equal(obvRes.hasVolume, true);
    assert.ok(obvRes.bullDiv, 'Bullish OBV divergence must be detected on lower price low + higher OBV low');

    // 3) Adaptive Backtest Feedback (pattern-specific >=8 + symbol fallback >=12, max ±4)
    const strongBt = {
        total: 42,
        closed: 40,
        winRate: 80,
        netR: 18.5,
        byPattern: {
            falling_wedge: { name: 'Alçalan Takoz', total: 40, closed: 40, wins: 30, sl: 10, winRate: 75, netR: 14.2 }
        }
    };
    const fbStrong = calcBacktestFeedback(strongBt, 'falling_wedge');
    assert.equal(fbStrong.mod, 4);
    assert.equal(fbStrong.status, 'strong');
    assert.equal(fbStrong.scope, 'pattern');

    const weakBt = {
        total: 42,
        closed: 40,
        winRate: 20,
        netR: -12.8,
        byPattern: {
            rising_wedge: { name: 'Yükselen Takoz', total: 5, closed: 5, wins: 1, sl: 4, winRate: 20, netR: -3.0 }
        }
    };
    const fbWeak = calcBacktestFeedback(weakBt, 'rising_wedge');
    assert.equal(fbWeak.mod, -4);
    assert.equal(fbWeak.status, 'weak');
    assert.equal(fbWeak.scope, 'symbol', 'Must fall back to symbol stats when pattern closed < 20 and symbol closed >= 30');

    // Combined quality modifier includes OBV (+5); Adaptive Backtest only carries its badge (score contribution removed)
    const dummyPat = { conceptKey: 'falling_wedge', breakoutIdx: null, chartShape: null };
    const combinedMods = calcSignalQualityModifiers({
        pat: dummyPat,
        dir: 'bull',
        adxLast: { adx: 28, dir: 'bull' },
        pocVwapAlign: wallBlocked,
        obvData: obvRes,
        btFeedback: fbStrong
    });
    assert.equal(combinedMods.obvMod, 5);
    assert.equal(combinedMods.btMod, 0);
    assert.equal(combinedMods.btStatus, 'strong');
    assert.ok(combinedMods.btLabel);
    assert.equal(combinedMods.pocVwapMod, -2);
    assert.equal(combinedMods.totalMod, 6 + 0 - 2 + 5);

    // 4) Position Sizing & Breakeven Plan
    const sz = calcPositionSizing({
        equity: 10000,
        riskPct: 1,
        entry: 100,
        sl: 95,
        tp1: 110,
        tp2: 120,
        dir: 'bull'
    });
    assert.ok(sz);
    assert.equal(sz.riskAmount, 100);
    assert.equal(sz.qty, 20);
    assert.equal(sz.positionValue, 2000);
    assert.equal(sz.halfQty, 10);
    assert.equal(sz.tp1HalfProfit, 100);
    assert.equal(sz.breakevenSl, 100);
    assert.equal(sz.splitTotalProfit, 300);

    // 5) Signal Journal evaluation & summary (varsayılan %0.15 komisyon = 0.03R dahil)
    const j1Base = { id: 'j1', symbol: 'BTCUSDT', dir: 'bull', entry: 100, sl: 95, tp1: 110, tp2: 120, status: 'OPEN', hitTp1: false };
    const j1Tp1 = evaluateJournalEntry(j1Base, 111, 111.5, 101);
    assert.equal(j1Tp1.status, 'TP1');
    assert.equal(j1Tp1.hitTp1, true);
    const j1Tp2 = evaluateJournalEntry(j1Tp1, 121, 121.5, 110);
    assert.equal(j1Tp2.status, 'TP2');
    assert.equal(j1Tp2.realizedR, 3.57);

    const j2Base = { id: 'j2', symbol: 'NVDA', dir: 'bull', entry: 100, sl: 95, tp1: 110, tp2: 120, status: 'OPEN', hitTp1: false };
    const j2Sl = evaluateJournalEntry(j2Base, 94, 99, 94);
    assert.equal(j2Sl.status, 'SL');
    assert.equal(j2Sl.realizedR, -1.03);

    const summary = calcJournalSummary([j1Tp2, j2Sl]);
    assert.equal(summary.total, 2);
    assert.equal(summary.closed, 2);
    assert.equal(summary.winRate, 50);
    assert.equal(summary.netR, 2.54);

    // 6) All 5 new glossary concepts exist
    assert.ok(
        CONCEPTS.poc_vwap &&
        CONCEPTS.obv_divergence &&
        CONCEPTS.adaptive_backtest &&
        CONCEPTS.position_sizing &&
        CONCEPTS.trade_journal,
        'All 5 new concepts must exist in glossary'
    );
});

test('Potential Impact Engine: Correlation/Beta, Asset Classification, Rule-Based News Scoring & Multi-Asset Reports', () => {
    // 1) Pearson correlation & beta on aligned daily bars (beta ~ 1.5, r ~ 1.0)
    const baseTime = 1730000000;
    const benchBars = [];
    const symBars = [];
    let bp = 100;
    let sp = 50;
    const stepRets = [0.01, -0.015, 0.02, 0.008, -0.012, 0.018, -0.005, 0.014, -0.019, 0.022];
    for (let i = 0; i < 40; i++) {
        const ret = stepRets[i % stepRets.length];
        bp *= Math.exp(ret);
        sp *= Math.exp(ret * 1.5);
        const t = baseTime + i * 86400;
        benchBars.push({ time: t, open: bp, high: bp * 1.01, low: bp * 0.99, close: bp, volume: 1000 });
        symBars.push({ time: t + 120, open: sp, high: sp * 1.01, low: sp * 0.99, close: sp, volume: 1000 });
    }
    const corr = calcCorrelationAndBeta(symBars, benchBars, 50);
    assert.ok(corr, 'Daily aligned bars should yield correlation & beta');
    assert.ok(corr.r >= 0.98, `Expected strong positive correlation, got ${corr.r}`);
    assert.ok(Math.abs(corr.beta - 1.5) < 0.05, `Expected beta ~ 1.5, got ${corr.beta}`);

    // 2) Asset class detection
    assert.equal(classifyAsset('BTCUSDT', 'binance').assetClass, 'crypto');
    assert.equal(classifyAsset('GC=F', 'yahoo').assetClass, 'commodity');
    assert.equal(classifyAsset('GLD', 'yahoo').subClass, 'precious');
    assert.equal(classifyAsset('CL=F', 'yahoo').assetClass, 'commodity');
    assert.equal(classifyAsset('THYAO.IS', 'yahoo').assetClass, 'bist');
    assert.equal(classifyAsset('NVDA', 'yahoo').assetClass, 'global_stock');
    assert.equal(classifyAsset('EURUSD=X', 'yahoo').assetClass, 'fx_index');

    // 3) Headline scoring (EN + TR + Short direction flip)
    const bullNews = scoreHeadline({ title: 'NVIDIA beats earnings and raises guidance on strong AI demand', publisher: 'Reuters' }, 'bull');
    assert.equal(bullNews.polarity, 'positive');
    assert.equal(bullNews.badgeTr, 'OLUMLU');
    assert.ok(bullNews.points > 0);

    const sameNewsOnShort = scoreHeadline({ title: 'NVIDIA beats earnings and raises guidance on strong AI demand', publisher: 'Reuters' }, 'bear');
    assert.equal(sameNewsOnShort.polarity, 'negative', 'Bullish company news must count as negative for a Short setup');
    assert.equal(sameNewsOnShort.badgeTr, 'OLUMSUZ');

    const trBadNews = scoreHeadline({ title: 'Sirket hakkinda sorusturma ve zarar acikladi uyarisi', publisher: 'KAP' }, 'bull');
    assert.equal(trBadNews.polarity, 'negative');
    assert.equal(trBadNews.badgeTr, 'OLUMSUZ');

    // 4) Commodity (Gold GLD) with falling DXY & falling 10Y yields -> Strong Positive on Long, Negative on Short
    const dxyDownBars = Array.from({ length: 25 }, (_, i) => ({
        time: baseTime + i * 86400,
        open: 106 - i * 0.12,
        high: 106.2 - i * 0.12,
        low: 105.8 - i * 0.12,
        close: 106 - i * 0.12
    }));
    const tnxDownBars = Array.from({ length: 25 }, (_, i) => ({
        time: baseTime + i * 86400,
        open: 4.5 - i * 0.03,
        high: 4.52 - i * 0.03,
        low: 4.48 - i * 0.03,
        close: 4.5 - i * 0.03
    }));
    const macroMapGold = {
        dxy: summarizeMacroBars(dxyDownBars, 'dxy', 'DXY'),
        tnx: summarizeMacroBars(tnxDownBars, 'tnx', '10Y')
    };
    const goldLongRep = buildImpactReport({
        symbol: 'GLD',
        source: 'yahoo',
        dir: 'bull',
        hasPattern: true,
        bars: symBars,
        macroMap: macroMapGold,
        newsData: {
            status: 'ok',
            headlines: [
                { title: 'Gold surges as Fed signals rate cut and ETF inflows jump', publisher: 'Bloomberg', url: 'https://example.com/1' },
                { title: 'Central bank institutional buying lifts gold outlook', publisher: 'Reuters', url: 'https://example.com/2' }
            ],
            earningsDaysAway: null
        }
    });
    assert.ok(goldLongRep.netScore >= 5, `Gold with weak DXY + falling yields + positive news must be strongly positive, got ${goldLongRep.netScore}`);
    assert.equal(goldLongRep.verdictTone, 'positive');
    assert.ok(goldLongRep.scoreMod > 0 && goldLongRep.scoreMod <= 6);

    const goldShortRep = buildImpactReport({
        symbol: 'GLD',
        source: 'yahoo',
        dir: 'bear',
        hasPattern: true,
        bars: symBars,
        macroMap: macroMapGold
    });
    assert.ok(goldShortRep.netScore <= -3, `Same macro tailwind for Gold must be negative for a Gold Short, got ${goldShortRep.netScore}`);
    assert.equal(goldShortRep.verdictTone, 'negative');

    // 5) Crypto ETHUSDT with hostile BTC leader + high funding + extreme greed + journal concentration
    const cryptoHostile = buildImpactReport({
        symbol: 'ETHUSDT',
        source: 'binance',
        dir: 'bull',
        hasPattern: true,
        bars: symBars,
        benchData: { symbol: 'BTCUSDT', market: 'Kripto Lideri', isSelf: false, trend: 'AYI' },
        benchBars,
        fearGreed: { value: 82, classification: 'Extreme Greed' },
        fundingRate: { symbol: 'ETHUSDT', ratePct: 0.065 },
        journal: [
            { symbol: 'SOLUSDT', dir: 'bull', status: 'OPEN' },
            { symbol: 'AVAXUSDT', dir: 'bull', status: 'TP1' }
        ]
    });
    assert.ok(cryptoHostile.netScore <= -7, `Hostile crypto setup should have deep negative impact score, got ${cryptoHostile.netScore}`);
    assert.ok(cryptoHostile.scoreMod <= -6 && cryptoHostile.scoreMod >= -10, `scoreMod must stay clamped in -10..6, got ${cryptoHostile.scoreMod}`);
    assert.ok(cryptoHostile.shields.some(s => s.text.includes('Fonlama')), 'Must emit funding shield');
    assert.ok(cryptoHostile.shields.some(s => s.text.includes('Açgözlülük')), 'Must emit extreme greed shield');
    assert.ok(cryptoHostile.shields.some(s => s.text.includes('Yoğunlaşma')), 'Must emit portfolio concentration shield');

    // 6) US Stock NVDA with imminent earnings (2 days) + high VIX + glossary concept check
    const nvdaRep = buildImpactReport({
        symbol: 'NVDA',
        source: 'yahoo',
        dir: 'bull',
        hasPattern: true,
        bars: symBars,
        macroMap: { vix: { key: 'vix', label: 'VIX', lastClose: 27.5, chg5: 18.2, chg20: 25, trend: 'UP' } },
        newsData: { status: 'ok', headlines: [], earningsDaysAway: 2 }
    });
    assert.ok(nvdaRep.shields.some(s => s.text.includes('Bilanço 2 gün sonra')), 'Must emit imminent earnings shield');
    assert.ok(nvdaRep.netScore <= -4);
    assert.ok(CONCEPTS.potential_impact, 'Glossary must include potential_impact');
    assert.equal(analyzePortfolioConcentration([], 'NVDA', 'global_stock', 'bull').sameDirPeers, 0);
});

test('Fixed 1000-Bar History Support: CSV, Yahoo 4H Resampling, and 1000-Bar Mini Backtest', () => {
    assert.equal(MAX_HISTORY_BARS, 1000);

    // 1) CSV with 1150 bars must preserve the latest 1000 bars
    const baseTime = 1700000000;
    const rows = ['time,open,high,low,close,volume'];
    for (let i = 0; i < 1150; i++) {
        const c = 100 + Math.sin(i / 18) * 12 + i * 0.03;
        rows.push(`${baseTime + i * 3600},${(c - 0.3).toFixed(2)},${(c + 1.2).toFixed(2)},${(c - 1.2).toFixed(2)},${c.toFixed(2)},${100000 + (i % 50) * 1000}`);
    }
    const parsedCsv = parseCsvText(rows.join('\n'));
    assert.equal(parsedCsv.length, 1000);
    assert.equal(parsedCsv[0].time, baseTime + 150 * 3600);
    assert.equal(parsedCsv[999].time, baseTime + 1149 * 3600);

    // 2) Yahoo JSON default limit = 1000, and 4H rawLimit = 4000 before resampling -> 1000 4H bars
    const rawCount = 4200;
    const timestamps = [];
    const opens = [];
    const highs = [];
    const lows = [];
    const closes = [];
    const volumes = [];
    for (let i = 0; i < rawCount; i++) {
        const c = 50 + Math.sin(i / 25) * 6 + i * 0.005;
        timestamps.push(baseTime + i * 3600);
        opens.push(c - 0.2);
        highs.push(c + 0.8);
        lows.push(c - 0.8);
        closes.push(c);
        volumes.push(50000);
    }
    const mockYahoo = {
        chart: {
            result: [{
                timestamp: timestamps,
                indicators: { quote: [{ open: opens, high: highs, low: lows, close: closes, volume: volumes }] }
            }]
        }
    };
    assert.equal(parseYahooJson(mockYahoo).length, 1000);
    const raw4h = parseYahooJson(mockYahoo, MAX_HISTORY_BARS * 4);
    assert.equal(raw4h.length, 4000);
    const resampled4h = resampleBars(raw4h, 4).slice(-MAX_HISTORY_BARS);
    assert.equal(resampled4h.length, 1000);

    // 3) Mini Backtest runs cleanly and fast on 1000 bars
    const atrArr = calcATR(parsedCsv, 14);
    const t0 = Date.now();
    const bt = runMiniBacktest(parsedCsv, 4, atrArr, 'log');
    const elapsedMs = Date.now() - t0;
    assert.equal(typeof bt.winRate, 'number');
    assert.equal(typeof bt.netR, 'number');
    assert.ok(elapsedMs < 2000, `1000-bar runMiniBacktest should finish rapidly, took ${elapsedMs}ms`);

    // 4) All toolbar filter glossary concepts exist with complete Turkish guidance
    for (const k of ['pivot_sensitivity', 'rsi_period', 'opt_trend', 'opt_candle', 'opt_rsi_div', 'opt_trade_plan', 'mtf', 'mtf_wall', 'ema_50_200', 'poc_vwap', 'market_tailwind', 'potential_impact', 'strict_touches']) {
        assert.ok(CONCEPTS[k] && CONCEPTS[k].title && CONCEPTS[k].nedir && CONCEPTS[k].neSoyler, `Missing glossary concept: ${k}`);
    }
});

test('5+ Temas (strictTouches) Filter: Filters 4-Touch Patterns, Keeps 5+-Touch Patterns & Updates Mini Backtest', () => {
    const sc = buildRisingWedgeScenario();
    const atr = calcATR(sc.bars, 14);

    // 1) Base rising wedge has exactly 2 upper + 2 lower distinct touches (4 total)
    const normalPat = evaluateCandidate(sc.bars, sc.u1, sc.u2, sc.l1, sc.l2, false, atr, null, false, 'log', false);
    assert.ok(normalPat, '4-touch rising wedge must pass in normal mode');
    assert.equal(normalPat.upperTouch + normalPat.lowerTouch, 4);

    const strictRejected = evaluateCandidate(sc.bars, sc.u1, sc.u2, sc.l1, sc.l2, false, atr, null, false, 'log', true);
    assert.equal(strictRejected, null, '4-touch rising wedge must be rejected when strictTouches=true');

    // 2) Add a genuine 3rd upper touch halfway between u1 and u2 (>=3 bars away from both)
    const bars5 = sc.bars.map(b => ({ ...b }));
    const midTouchIdx = Math.round((sc.u1.idx + sc.u2.idx) / 2);
    const midRes = lineValAt(sc.u1, sc.u2, midTouchIdx, true);
    bars5[midTouchIdx].high = Number(midRes.toFixed(4));
    bars5[midTouchIdx].close = Number((midRes * 0.992).toFixed(4));
    bars5[midTouchIdx].open = Number((midRes * 0.988).toFixed(4));
    const atr5 = calcATR(bars5, 14);

    const strictAccepted = evaluateCandidate(bars5, sc.u1, sc.u2, sc.l1, sc.l2, false, atr5, null, false, 'log', true);
    assert.ok(strictAccepted, '5-touch (3+2) rising wedge must pass when strictTouches=true');
    assert.ok(strictAccepted.upperTouch >= 3 && strictAccepted.upperTouch + strictAccepted.lowerTouch >= 5);

    // 3) Mini backtest with strictTouches=true must run cleanly and never exceed normal trade count
    const baseTime = 1700000000;
    const waveBars = [];
    for (let i = 0; i < 320; i++) {
        const c = 100 + Math.sin(i / 14) * 10 + i * 0.04;
        waveBars.push({
            time: baseTime + i * 3600,
            open: c - 0.3,
            high: c + 1.1,
            low: c - 1.1,
            close: c,
            volume: 100000
        });
    }
    const waveAtr = calcATR(waveBars, 14);
    const btNormal = runMiniBacktest(waveBars, 4, waveAtr, 'log', false);
    const btStrict = runMiniBacktest(waveBars, 4, waveAtr, 'log', true);
    assert.ok(btStrict.total <= btNormal.total, `Strict 5+ touch backtest (${btStrict.total}) must be <= normal (${btNormal.total})`);
});





