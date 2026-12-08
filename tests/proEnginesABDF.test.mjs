import test from 'node:test';
import assert from 'node:assert/strict';

import {
    calcATR,
    analyzeTrendTemplateAndVCP,
    analyzeMarketStructure,
    calcRelativeStrength
} from '../js/indicators.js';
import { calcSignalQualityModifiers } from '../js/patternEngine.js';
import { runMiniBacktest, calcBacktestFeedback } from '../js/tradePlanAndBacktest.js';
import { CONCEPTS } from '../js/glossaryData.js';

test('Pro Engine A: Minervini Trend Template (Stage 2 Bull & Stage 4 Bear) and VCP contraction', () => {
    const baseTime = 1700000000;

    // 1) Stage 2 Bull Uptrend (260 bars rising steadily) + 3 shrinking VCP contractions with drying volume at the end
    const bullBars = [];
    for (let i = 0; i < 215; i++) {
        const c = 50 + i * 0.45;
        bullBars.push({
            time: baseTime + i * 86400,
            open: c - 0.3,
            high: c + 0.8,
            low: c - 0.8,
            close: c,
            volume: 200000
        });
    }
    const baseP = bullBars[bullBars.length - 1].close; // ~146
    // Segment 1 (15 bars): ~14% pullback swing, high vol
    for (let k = 0; k < 15; k++) {
        const wave = Math.sin((k / 14) * Math.PI) * 18;
        const c = baseP - wave;
        bullBars.push({ time: baseTime + (215 + k) * 86400, open: c, high: c + 1.2, low: c - 1.2, close: c, volume: 220000 });
    }
    // Segment 2 (15 bars): ~7% pullback swing, medium vol
    for (let k = 0; k < 15; k++) {
        const wave = Math.sin((k / 14) * Math.PI) * 9;
        const c = baseP - wave;
        bullBars.push({ time: baseTime + (230 + k) * 86400, open: c, high: c + 0.7, low: c - 0.7, close: c, volume: 150000 });
    }
    // Segment 3 (15 bars): ~3% tight pullback, dry vol
    for (let k = 0; k < 15; k++) {
        const wave = Math.sin((k / 14) * Math.PI) * 3.5;
        const c = baseP - wave;
        bullBars.push({ time: baseTime + (245 + k) * 86400, open: c, high: c + 0.4, low: c - 0.4, close: c, volume: 90000 });
    }

    const resBull = analyzeTrendTemplateAndVCP(bullBars);
    assert.equal(resBull.ready, true);
    assert.equal(resBull.stage, 'STAGE2_BULL');
    assert.ok(resBull.bullScore >= 5);
    assert.equal(resBull.isVcp, true, 'Shrinking 3-stage contractions + volume dry-up must confirm VCP');
    assert.equal(resBull.volDryUp, true);

    // 2) Stage 4 Bear Downtrend (Falling Knife)
    const bearBars = [];
    for (let i = 0; i < 240; i++) {
        const c = 200 - i * 0.55;
        bearBars.push({
            time: baseTime + i * 86400,
            open: c + 0.4,
            high: c + 0.9,
            low: c - 0.9,
            close: c,
            volume: 150000
        });
    }
    const resBear = analyzeTrendTemplateAndVCP(bearBars);
    assert.equal(resBear.stage, 'STAGE4_BEAR');
    assert.ok(resBear.bearScore >= 4);

    // Modifier check: Stage 2 (+5) + VCP (max +4 anti-inflation) = +9 on LONG; Stage 4 gives -7 falling knife penalty on LONG
    const dummyPat = { conceptKey: 'falling_wedge', breakoutIdx: null, chartShape: null };
    const goodMod = calcSignalQualityModifiers({ pat: dummyPat, dir: 'bull', adxLast: null, trendVcp: resBull });
    assert.equal(goodMod.trendAligned, true);
    assert.equal(goodMod.vcpConfirmed, true);
    assert.equal(goodMod.trendVcpMod, 9);

    const knifeMod = calcSignalQualityModifiers({ pat: dummyPat, dir: 'bull', adxLast: null, trendVcp: resBear });
    assert.equal(knifeMod.fallingKnife, true);
    assert.equal(knifeMod.trendVcpMod, -7);
});

test('Pro Engine B: Market Structure (Bullish CHoCH + Unfilled Bullish FVG)', () => {
    const baseTime = 1710000000;
    // Downtrend (LH / LL) followed by strong impulse breaking above last lower high -> Bullish CHoCH + Bullish FVG
    const keyframes = [
        { idx: 0, price: 130 },
        { idx: 10, price: 120 },
        { idx: 18, price: 126 }, // H1
        { idx: 28, price: 108 }, // L1
        { idx: 36, price: 116 }, // H2 (Lower High)
        { idx: 46, price: 100 }, // L2 (Lower Low)
        { idx: 54, price: 112 },
        { idx: 56, price: 115.5 },
        { idx: 57, price: 121.0 }, // Impulse breaking H2 (116) -> Bullish CHoCH
        { idx: 58, price: 124.5 }
    ];
    const bars = [];
    for (let i = 0; i < 59; i++) {
        let p = keyframes[0].price;
        for (let k = 0; k < keyframes.length - 1; k++) {
            const a = keyframes[k], b = keyframes[k + 1];
            if (i >= a.idx && i <= b.idx) {
                p = a.price + ((b.price - a.price) * (i - a.idx)) / Math.max(1, b.idx - a.idx);
                break;
            }
            if (i > b.idx) p = b.price;
        }
        bars.push({
            time: baseTime + i * 3600,
            open: p - 0.2,
            high: p + 0.5,
            low: p - 0.5,
            close: p,
            volume: 120000
        });
    }
    // Create a clean Bullish FVG between bar 55 (high ~114.2) and bar 57 (low ~118.5)
    bars[55].high = 114.2;
    bars[56].open = 114.0;
    bars[56].low = 113.8;
    bars[56].high = 119.8;
    bars[56].close = 119.5;
    bars[57].open = 119.5;
    bars[57].low = 118.5;
    bars[57].high = 122.0;
    bars[57].close = 121.5;
    bars[58].open = 121.5;
    bars[58].low = 120.5;
    bars[58].high = 124.5;
    bars[58].close = 124.0;

    const atrArr = calcATR(bars, 14);
    const ms = analyzeMarketStructure(bars, 3, atrArr);
    assert.equal(ms.event, 'CHOCH', `Expected CHOCH on lower-high breakout, got ${ms.event}`);
    assert.equal(ms.eventDir, 'bull');
    assert.ok(ms.nearestBullFvg, 'Unfilled bullish FVG must be detected');
    assert.ok(ms.nearestBullFvg.top > ms.nearestBullFvg.bottom);

    const dummyPat = { conceptKey: 'falling_wedge', breakoutIdx: null, chartShape: null };
    const aligned = calcSignalQualityModifiers({ pat: dummyPat, dir: 'bull', adxLast: null, marketStructure: ms });
    assert.equal(aligned.structureAligned, true);
    assert.equal(aligned.structureMod, 5);

    const opposed = calcSignalQualityModifiers({ pat: dummyPat, dir: 'bear', adxLast: null, marketStructure: ms });
    assert.equal(opposed.structureOpposed, true);
    assert.equal(opposed.structureMod, -6);
});

test('Pro Engine D: Relative Strength (William O\'Neil / Mansfield RS Leader vs Laggard)', () => {
    const baseTime = 1720000000;
    const benchBars = [];
    const leaderBars = [];
    const laggardBars = [];

    for (let i = 0; i < 60; i++) {
        const t = baseTime + i * 86400;
        const bClose = 100 * Math.pow(1.001, i); // Benchmark +6%
        const lClose = 100 * Math.pow(1.006, i); // Leader +42%
        const wClose = 100 * Math.pow(0.996, i); // Laggard -21%
        benchBars.push({ time: t, open: bClose, high: bClose * 1.01, low: bClose * 0.99, close: bClose });
        leaderBars.push({ time: t, open: lClose, high: lClose * 1.01, low: lClose * 0.99, close: lClose });
        laggardBars.push({ time: t, open: wClose, high: wClose * 1.01, low: wClose * 0.99, close: wClose });
    }

    const rsLeader = calcRelativeStrength(leaderBars, benchBars, 50);
    assert.ok(rsLeader);
    assert.equal(rsLeader.status, 'LEADER');
    assert.equal(rsLeader.rsAboveMa, true);
    assert.ok(rsLeader.rsChg20Pct > 5);

    const rsLaggard = calcRelativeStrength(laggardBars, benchBars, 50);
    assert.ok(rsLaggard);
    assert.equal(rsLaggard.status, 'LAGGARD');
    assert.equal(rsLaggard.rsAboveMa, false);
    assert.ok(rsLaggard.rsChg20Pct < -5);

    const dummyPat = { conceptKey: 'asc_triangle', breakoutIdx: null, chartShape: null };
    const leaderMod = calcSignalQualityModifiers({ pat: dummyPat, dir: 'bull', adxLast: null, relStrength: rsLeader });
    assert.equal(leaderMod.rsLeader, true);
    assert.equal(leaderMod.rsMod, 5);

    const laggardMod = calcSignalQualityModifiers({ pat: dummyPat, dir: 'bull', adxLast: null, relStrength: rsLaggard });
    assert.equal(laggardMod.rsLaggard, true);
    assert.equal(laggardMod.rsMod, -5);
});

test('Pro Engine F: Professional Backtest Metrics (Profit Factor, Expectancy, Max Drawdown, Fees) & Glossary Keys', () => {
    const baseTime = 1700000000;
    const bars = [];
    for (let i = 0; i < 320; i++) {
        const c = 100 + Math.sin(i / 15) * 10 + i * 0.05;
        bars.push({
            time: baseTime + i * 3600,
            open: c - 0.3,
            high: c + 1.2,
            low: c - 1.2,
            close: c,
            volume: 120000
        });
    }
    const atr = calcATR(bars, 14);
    const bt = runMiniBacktest(bars, 4, atr, 'log', false, 0.0015);
    assert.equal(typeof bt.profitFactor, 'number');
    assert.equal(typeof bt.expectancyR, 'number');
    assert.equal(typeof bt.maxConsecLoss, 'number');
    assert.equal(typeof bt.maxDrawdownR, 'number');
    assert.equal(bt.feePct, 0.0015);

    // Feedback recognizes high Profit Factor even when winRate is moderate (e.g., 50% WR with 2.1 PF)
    const pfStrong = calcBacktestFeedback({
        total: 40,
        closed: 40,
        winRate: 50,
        netR: 12.6,
        profitFactor: 2.2,
        expectancyR: 0.32,
        byPattern: {}
    }, 'sym_triangle');
    assert.equal(pfStrong.status, 'strong');
    assert.equal(pfStrong.mod, 4);
    assert.ok(pfStrong.label.includes('KF 2.20'));

    // All 4 new glossary concepts exist
    for (const k of ['trend_vcp', 'market_structure', 'relative_strength', 'profit_factor']) {
        assert.ok(CONCEPTS[k] && CONCEPTS[k].title && CONCEPTS[k].nedir, `Missing glossary key: ${k}`);
    }
});
