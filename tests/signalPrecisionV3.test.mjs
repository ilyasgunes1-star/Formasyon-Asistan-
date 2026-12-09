import test from 'node:test';
import assert from 'node:assert/strict';

import { findPivots, calcATR, analyzeOBV } from '../js/indicators.js';
import {
    getBreakoutClearance,
    evaluateCandidate,
    detectCandleConfirm,
    calcEmaStretch,
    calcRsiScoreAndConflict,
    applySignalSafetyCaps,
    calcSignalQualityModifiers
} from '../js/patternEngine.js';
import { analyzeRSI } from '../js/rsiEngine.js';
import { buildTradePlan } from '../js/tradePlanAndBacktest.js';

test('Signal Precision v3 (1): Flat-top/bottom pivots & OBV meaningful volume threshold', () => {
    const baseTime = 1730000000;

    // 1A) Two adjacent equal highs at 105.00 must yield a single pivot (previously both vanished)
    const flatBars = [];
    for (let i = 0; i < 25; i++) {
        let hi = 100;
        let lo = 98;
        if (i === 10 || i === 11) hi = 105.0; // flat double-bar top
        if (i === 17 || i === 18) lo = 92.0;  // flat double-bar bottom
        flatBars.push({ time: baseTime + i * 86400, open: 99, high: hi, low: lo, close: 99.5, volume: 100000 });
    }
    const { highs, lows } = findPivots(flatBars, 3);
    assert.ok(highs.some(p => p.price === 105.0), 'Flat double-bar top at 105.0 must produce a pivot');
    assert.ok(lows.some(p => p.price === 92.0), 'Flat double-bar bottom at 92.0 must produce a pivot');

    // 1B) OBV divergence rejects tiny 1-share noise difference
    const obvNoiseBars = [];
    for (let i = 0; i < 45; i++) {
        let c = 100;
        let lo = 99;
        let vol = 100000;
        if (i === 18) { c = 94; lo = 93.5; vol = 100000; }
        else if (i === 19) { c = 100; lo = 98; vol = 100000; } // single up step (+100k)
        else if (i === 34) { c = 93; lo = 92.5; vol = 99999; } // single down step (-99,999) => net OBV diff = +1 share!
        else if (i > 34) { c = 96; lo = 95.5; }
        obvNoiseBars.push({ time: baseTime + i * 86400, open: c, high: c + 1, low: lo, close: c, volume: vol });
    }
    const obvNoise = analyzeOBV(obvNoiseBars, 45);
    assert.equal(obvNoise.bullDiv, null, '1-share OBV difference must NOT trigger bullDiv');
});

test('Signal Precision v3 (2): ATR-adaptive breakout clearance, exhaustion breakout, and wrong-direction Bull Flag fix', () => {
    const baseTime = 1730000000;

    // 2A) High-ATR clearance exceeds 0.15% noise
    const clr = getBreakoutClearance(100, 5.0); // 5% daily ATR
    assert.ok(clr >= 0.65, `High-ATR clearance (${clr}) must be well above 0.15 noise`);

    // 2B) Bull Flag breaking DOWN must NOT be classified as Boğa Bayrağı
    const bars = [];
    for (let i = 0; i < 15; i++) {
        bars.push({ time: baseTime + i * 86400, open: 100, high: 101, low: 99, close: 100, volume: 100000 });
    }
    // Strong bull flagpole 100 -> 124 (height = 24)
    for (let i = 15; i <= 21; i++) {
        const c = 100 + (i - 14) * 3.4;
        bars.push({ time: baseTime + i * 86400, open: c - 2.5, high: c + 0.4, low: c - 2.8, close: c, volume: 180000 });
    }
    // Down-sloping parallel flag from idx 22..37 (staying within top 40% of pole)
    for (let i = 22; i <= 37; i++) {
        const t = i - 22;
        const r = 124 - t * 0.25;
        const s = 119 - t * 0.25;
        const mid = (r + s) / 2;
        const hi = (i === 23 || i === 33) ? r : mid + 1.4;
        const lo = (i === 26 || i === 35) ? s : mid - 1.4;
        bars.push({ time: baseTime + i * 86400, open: mid, high: hi, low: lo, close: mid - 0.1, volume: 85000 });
    }
    // Bearish breakdown below flag support at idx 38
    bars.push({ time: baseTime + 38 * 86400, open: 115.2, high: 115.5, low: 111.5, close: 112.0, volume: 210000 });

    const atrArr = calcATR(bars, 14);
    const u1 = { idx: 23, price: bars[23].high };
    const u2 = { idx: 33, price: bars[33].high };
    const l1 = { idx: 26, price: bars[26].low };
    const l2 = { idx: 35, price: bars[35].low };
    const pat = evaluateCandidate(bars, u1, u2, l1, l2, false, atrArr, null, false, 'linear');
    assert.ok(pat, 'Down-breaking channel candidate should still evaluate');
    assert.equal(pat.breakoutDir, 'bear');
    assert.notEqual(pat.conceptKey, 'bull_flag', 'Down-breaking flag must NOT be labeled Boğa Bayrağı');

    // 2C) Giant single-bar exhaustion spike (without EP volume/close criteria) sets isExhaustionBreakout & late_entry status
    const exhBars = bars.slice(0, 38);
    // Single giant +10 spike far above resistance (~120 -> close 127.5 on high 132, moderate volume -> not EP)
    exhBars.push({ time: baseTime + 38 * 86400, open: 120.5, high: 132.0, low: 120.0, close: 127.5, volume: 120000 });
    const exhAtr = calcATR(exhBars, 14);
    const exhPat = evaluateCandidate(exhBars, u1, u2, l1, l2, false, exhAtr, null, false, 'linear');
    assert.ok(exhPat && exhPat.isExhaustionBreakout, 'Giant single-bar breakout spike must set isExhaustionBreakout=true');
    const exhPlan = buildTradePlan({
        bars: exhBars,
        pat: exhPat,
        dir: 'bull',
        atrArr: exhAtr,
        lastAtr: exhAtr[exhBars.length - 1],
        scaleMode: 'linear',
        useMtfWalls: false
    });
    assert.equal(exhPlan.priceStatus.code, 'late_entry', 'Exhaustion breakout must mark priceStatus as late_entry');
});

test('Signal Precision v3 (3): Candlestick ATR size guard, Hanging Man vs Hammer, weak-bar cap, and post-breakout opposing warning', () => {
    const baseTime = 1730000000;
    const makeBase = (n = 26) => Array.from({ length: n }, (_, i) => ({
        time: baseTime + i * 86400,
        open: 100,
        high: 102,
        low: 98,
        close: 100.2,
        volume: 100000
    }));

    // 3A) Dead micro-candle (range 0.3 vs ATR 4.0) must NOT trigger Boğa Marubozu
    const microBars = makeBase(26);
    microBars.push({ time: baseTime + 26 * 86400, open: 100.0, high: 100.3, low: 100.0, close: 100.28, volume: 180000 });
    const microRes = detectCandleConfirm(microBars, null);
    assert.equal(microRes.found, false, 'Tiny 0.08*ATR micro-candle must NOT trigger Marubozu');

    // 3B) Long lower-wick pin bar at rally top must be labeled Asılı Adam (Ayı Uyarısı), NOT Bullish Hammer
    const rallyBars = makeBase(22);
    for (let i = 22; i < 27; i++) {
        const c = 100 + (i - 21) * 2.5;
        rallyBars.push({ time: baseTime + i * 86400, open: c - 1.8, high: c + 0.5, low: c - 2.0, close: c, volume: 120000 });
    }
    // Pin bar right at rally top (high 113.5, close 112.9, open 113.3, long lower wick down to 109.0)
    rallyBars.push({ time: baseTime + 27 * 86400, open: 113.3, high: 113.5, low: 109.0, close: 112.8, volume: 160000 });
    const hangRes = detectCandleConfirm(rallyBars, null);
    assert.equal(hangRes.found, true);
    assert.equal(hangRes.name, 'Asılı Adam (Ayı Uyarısı)');
    assert.equal(hangRes.dir, 'bear');

    // 3C) Weak single-bar Harami is capped at <= 20 even with huge volume
    const haramiBars = makeBase(25);
    haramiBars.push({ time: baseTime + 25 * 86400, open: 108, high: 108.5, low: 99.5, close: 100, volume: 120000 });
    haramiBars.push({ time: baseTime + 26 * 86400, open: 102, high: 105.5, low: 100.8, close: 104, volume: 400000 });
    const haramiRes = detectCandleConfirm(haramiBars, null);
    assert.equal(haramiRes.name, 'Boğa Harami (Inside Bar)');
    assert.ok(haramiRes.score <= 20, `Harami score (${haramiRes.score}) must be capped at <= 20`);

    // 3D) Post-breakout strong opposing candle triggers postBreakoutWarning
    const boBars = makeBase(25);
    // Breakout bar at idx 25 (strong green)
    boBars.push({ time: baseTime + 25 * 86400, open: 100.5, high: 106.0, low: 100.2, close: 105.8, volume: 220000 });
    // Next bar at idx 26: massive Bearish Engulfing reversing the breakout
    boBars.push({ time: baseTime + 26 * 86400, open: 106.2, high: 106.5, low: 99.5, close: 99.8, volume: 280000 });
    const boPat = { breakoutIdx: 25, breakoutDir: 'bull', curRes: 102, curSup: 96 };
    const boCandle = detectCandleConfirm(boBars, boPat);
    assert.ok(boCandle.postBreakoutWarning, 'Post-breakout Bearish Engulfing must set postBreakoutWarning');
    assert.equal(boCandle.postBreakoutWarning.dir, 'bear');
});

test('Signal Precision v3 (4): RSI extreme-zone/delta filter, 26-bar freshness, 50-cross momentum shift, EMA stretch, and Hard Safety Caps', () => {
    const baseTime = 1730000000;

    // 4A) RSI 50-centerline bullish cross sets momentumShift
    const crossBars = [];
    for (let i = 0; i < 30; i++) {
        // Gentle dip down to idx 25 (RSI ~35-42), then controlled bounce cleanly above RSI 50 (~55-62)
        const c = i < 26 ? (100 - i * 0.35) : (91.25 + (i - 25) * 1.15);
        crossBars.push({ time: baseTime + i * 86400, open: c - 0.4, high: c + 0.7, low: c - 0.7, close: c, volume: 100000 });
    }
    const rsiCross = analyzeRSI(crossBars, 14);
    assert.ok(rsiCross.momentumShift && rsiCross.momentumShift.dir === 'bull', 'RSI crossing above 50 must report bullish momentumShift');
    const { rsiScore } = calcRsiScoreAndConflict(rsiCross, 'bull');
    assert.ok(rsiScore >= 24, `Aligned RSI 50-cross should boost rsiScore (${rsiScore})`);

    // 4B) EMA50 overextension detection
    const stretch = calcEmaStretch({ lastClose: 120, e50: 100, e200: 90, lastAtr: 4.0, dir: 'bull' });
    assert.equal(stretch.overextended, true, 'Price 5.0*ATR above EMA50 must be flagged overextended');
    assert.equal(stretch.distAtr50, 5);

    // 4C) Yalın-5 (v6) Hard Safety Caps keep unconfirmed, low-vol, and post-breakout-warning strictly < 70
    // while redundant fallingKnife & RSI-div caps no longer over-block clean breakouts
    const mockPatBreakout = { breakoutIdx: 25, breakoutDir: 'bull', isWeakBreakout: false, isWeakCloseTrap: false, isExhaustionBreakout: false };
    const mockPatPre = { breakoutIdx: null, breakoutDir: null };
    const mockPatRevPre = { breakoutIdx: null, breakoutDir: null, chartShape: { kind: 'reversal' } };

    const capPre = applySignalSafetyCaps({ rawScore: 88, pat: mockPatPre });
    assert.equal(capPre.totalScore, 68, 'Unbroken triangle/channel must cap at 68 (Watchlist)');
    const capRevPre = applySignalSafetyCaps({ rawScore: 88, pat: mockPatRevPre });
    assert.equal(capRevPre.totalScore, 64, 'Unbroken reversal pattern must cap at 64');

    const capLowVol = applySignalSafetyCaps({ rawScore: 85, pat: mockPatBreakout, qualMods: { isLowVolBreakout: true } });
    assert.equal(capLowVol.totalScore, 66, 'Low-volume breakout must cap at 66');

    const noCapKnife = applySignalSafetyCaps({ rawScore: 85, pat: mockPatBreakout, qualMods: { fallingKnife: true }, mtfMod: -18 });
    assert.equal(noCapKnife.totalScore, 85, 'Yalın-5 (v6): redundant fallingKnife no longer hard-caps (EMA50 floor handles trend)');

    const noCapRsiOpp = applySignalSafetyCaps({ rawScore: 85, pat: mockPatBreakout, conflict: true });
    assert.equal(noCapRsiOpp.totalScore, 85, 'Yalın-5 (v6): RSI divergence adjusts score softly without hard-capping breakouts');

    const capPostWarn = applySignalSafetyCaps({ rawScore: 85, pat: mockPatBreakout, candle: { postBreakoutWarning: { name: 'Ayı Yutan' } } });
    assert.equal(capPostWarn.totalScore, 60, 'Post-breakout opposing reversal candle must cap at 60');

    const cleanPass = applySignalSafetyCaps({ rawScore: 86, pat: mockPatBreakout, qualMods: { isLowVolBreakout: false, isOverextended: true, fallingKnife: false } });
    assert.equal(cleanPass.totalScore, 86, 'Clean A-grade confirmed breakout (even strong momentum >3.2xATR) must pass uncapped');
    assert.equal(cleanPass.scoreCapped, false);

    // 4D) TP1 R:R floor flags lowRr1 when MTF wall caps TP1 too close to entry
    const planBars = Array.from({ length: 30 }, (_, i) => ({
        time: baseTime + i * 86400,
        open: 99,
        high: 101,
        low: 98,
        close: i === 29 ? 103 : 99.5,
        volume: 120000
    }));
    const rrPat = {
        conceptKey: 'asc_triangle',
        initRes: 101,
        initSup: 90,
        curRes: 101,
        curSup: 97,
        breakoutIdx: 29,
        breakoutDir: 'bull',
        u1: { idx: 5, price: 101 },
        u2: { idx: 28, price: 101 },
        l1: { idx: 5, price: 90 },
        l2: { idx: 28, price: 97 }
    };
    const atrArr = Array(30).fill(2.0);
    const cappedPlan = buildTradePlan({
        bars: planBars,
        pat: rrPat,
        dir: 'bull',
        atrArr,
        lastAtr: 2.0,
        scaleMode: 'linear',
        mtfData: { nearestRes: 105.0 }, // wall at ~104.58 -> only +1.58 above entry 103 vs risk ~4.5 -> rr1 ~0.35 < 0.85
        useMtfWalls: true
    });
    assert.equal(cappedPlan.lowRr1, true, 'MTF-capped shallow TP1 must set lowRr1=true');
    assert.equal(cappedPlan.lowRR, true, 'lowRr1 must trigger lowRR=true');

    // 4E) calcSignalQualityModifiers accounts for emaStretch & postBreakoutCandleWarning
    const qm = calcSignalQualityModifiers({
        pat: { ...mockPatBreakout, isExhaustionBreakout: true, rvol: 1.1 },
        dir: 'bull',
        adxLast: { adx: 26, dir: 'bull' },
        emaStretch: stretch,
        postBreakoutCandleWarning: true
    });
    assert.equal(qm.isOverextended, true);
    assert.equal(qm.isExhaustionBreakout, true);
    assert.equal(qm.postBreakoutCandleWarning, true);
    assert.ok(qm.emaMod < 0);
    // Tükeniş ve ters mum ek puan cezası taşımaz: bu sinyalleri güvenlik tavanları (64 / 60) zaten 70+ altında tutar
    const qmPlain = calcSignalQualityModifiers({
        pat: { ...mockPatBreakout, rvol: 1.1 },
        dir: 'bull',
        adxLast: { adx: 26, dir: 'bull' },
        emaStretch: stretch
    });
    assert.equal(qm.qualityMod, qmPlain.qualityMod);
});
