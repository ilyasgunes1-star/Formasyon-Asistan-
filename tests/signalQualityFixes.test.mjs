import test from 'node:test';
import assert from 'node:assert/strict';

import { calcATR, findPivots } from '../js/indicators.js';
import {
    lineValAt,
    evaluateCandidate,
    detectReversalPatterns,
    detectCandleConfirm,
    evaluateCandleAlignment
} from '../js/patternEngine.js';
import { buildTradePlan } from '../js/tradePlanAndBacktest.js';
import { getBenchmarkSpec, fetchBenchmarkCached } from '../js/dataService.js';

test('Quality Fix 1: Log-diverging falling structure (IREN-like) is NOT misclassified as Falling Wedge', () => {
    const baseTime = 1730000000;
    const bars = [];
    for (let i = 0; i < 30; i++) {
        bars.push({ time: baseTime + i * 3600, open: 50, high: 51, low: 49, close: 50, volume: 100000 });
    }

    // Upper drops 50 -> 24 (~ -52%, log -0.73), Lower drops faster 42 -> 10 (~ -76%, log -1.44)
    // Linear height shrinks (8 -> 14? Wait: let's make linear height shrink while log width widens!)
    // Start: initRes = 50, initSup = 38 => linearH = 12, logH = ln(50/38) = 0.274
    // End:   preRes  = 22, preSup  = 11 => linearH = 11 (< 12*0.92!), logH = ln(22/11) = 0.693 (2.5x WIDER!)
    const u1 = { idx: 32, price: 50.0 };
    const u2 = { idx: 70, price: 22.0 };
    const l1 = { idx: 34, price: 38.0 };
    const l2 = { idx: 72, price: 11.0 };

    for (let i = 30; i <= 74; i++) {
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const mid = Math.sqrt(r * s);
        let high = mid * 1.04;
        let low = mid * 0.96;
        let open = mid * 1.01;
        let close = mid * 0.99;
        if (i === u1.idx || i === u2.idx) { high = r; close = r * 0.97; open = close * 0.99; }
        if (i === l1.idx || i === l2.idx) { low = s; close = s * 1.03; open = close * 1.01; }
        bars.push({
            time: baseTime + i * 3600,
            open,
            high: Math.min(high, r),
            low: Math.max(low, s),
            close,
            volume: 100000
        });
    }

    const atrArr = calcATR(bars, 14);
    const pat = evaluateCandidate(
        bars,
        { ...u1, time: bars[u1.idx].time },
        { ...u2, time: bars[u2.idx].time },
        { ...l1, time: bars[l1.idx].time },
        { ...l2, time: bars[l2.idx].time },
        false,
        atrArr,
        null,
        false,
        'log'
    );
    assert.equal(pat, null, 'Descending log-diverging structure must be rejected and never labeled Falling Wedge');
});

test('Quality Fix 2: Floating trendline with clustered early touches is rejected', () => {
    const baseTime = 1730000000;
    const bars = [];
    for (let i = 0; i < 20; i++) {
        bars.push({ time: baseTime + i * 3600, open: 100, high: 101, low: 99, close: 100, volume: 100000 });
    }

    // Upper touches clustered at 22 and 27 (span 5), while lower extends to 88 -> upper floats untouched for >70% of pattern
    const u1 = { idx: 22, price: 105 };
    const u2 = { idx: 27, price: 103 };
    const l1 = { idx: 24, price: 90 };
    const l2 = { idx: 88, price: 78 };

    for (let i = 20; i <= 92; i++) {
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const lowBand = s * 1.01;
        let high = Math.min(r * 0.85, s * 1.06);
        let low = lowBand;
        let open = (high + low) / 2;
        let close = open;
        if (i === u1.idx || i === u2.idx) { high = r; close = r * 0.99; open = r * 0.985; low = r * 0.97; }
        if (i === l1.idx || i === l2.idx) { low = s; close = s * 1.015; open = s * 1.01; high = s * 1.03; }
        bars.push({ time: baseTime + i * 3600, open, high, low, close, volume: 100000 });
    }

    const atrArr = calcATR(bars, 14);
    const pat = evaluateCandidate(
        bars,
        { ...u1, time: bars[u1.idx].time },
        { ...u2, time: bars[u2.idx].time },
        { ...l1, time: bars[l1.idx].time },
        { ...l2, time: bars[l2.idx].time },
        false,
        atrArr,
        null,
        false,
        'log'
    );
    assert.equal(pat, null, 'Pattern with floating upper line and clustered touches must be rejected');
});

test('Quality Fix 3 & 4: Opposing candle penalizes score and mid-channel candle loses full zone weight', () => {
    const bullCandle = { found: true, dir: 'bull', score: 28 };
    const bearCandle = { found: true, dir: 'bear', score: 28 };

    const aligned = evaluateCandleAlignment(bullCandle, 'bull');
    assert.equal(aligned.effectiveScore, 28);
    assert.equal(aligned.mod, 0);
    assert.equal(aligned.conflict, false);

    const opposed = evaluateCandleAlignment(bearCandle, 'bull');
    assert.equal(opposed.effectiveScore, 0, 'Opposing candle must grant 0 positive score');
    assert.equal(opposed.mod, -10, 'Opposing candle must apply -10 conflict penalty');
    assert.equal(opposed.conflict, true);

    // Mid-channel candle (far from curRes=130 and curSup=70)
    const baseTime = 1730000000;
    const bars = [];
    for (let i = 0; i < 26; i++) {
        bars.push({ time: baseTime + i * 3600, open: 100, high: 101, low: 99, close: 100, volume: 100000 });
    }
    // Strong bull marubozu right in the middle of [70, 130]
    bars.push({ time: baseTime + 26 * 3600, open: 98, high: 102.2, low: 97.9, close: 102.0, volume: 220000 });

    const patMid = { breakoutIdx: null, curRes: 130, curSup: 70 };
    const midRes = detectCandleConfirm(bars, patMid);
    assert.equal(midRes.found, true);
    assert.equal(midRes.inZone, false);
    assert.ok(midRes.score <= 6, `Mid-channel candle score should be heavily reduced (<=6), got ${midRes.score}`);

    // Same candle near support (curSup=96, curRes=130) gets full score
    const patNear = { breakoutIdx: null, curRes: 130, curSup: 96 };
    const nearRes = detectCandleConfirm(bars, patNear);
    assert.equal(nearRes.inZone, true);
    assert.ok(nearRes.score >= 25, `Support-zone candle should retain full score, got ${nearRes.score}`);
});

test('Quality Fix 5: Failed breakout (slipped back inside pattern) is rejected automatically and flagged manually', () => {
    const baseTime = 1730000000;
    const bars = [];
    for (let i = 0; i < 30; i++) {
        bars.push({ time: baseTime + i * 3600, open: 100, high: 101, low: 99, close: 100, volume: 100000 });
    }
    const u1 = { idx: 33, price: 105 };
    const u2 = { idx: 60, price: 96 };
    const l1 = { idx: 36, price: 92 };
    const l2 = { idx: 62, price: 89 };

    for (let i = 30; i <= 65; i++) {
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const mid = (r + s) / 2;
        let high = mid + (r - s) * 0.28;
        let low = mid - (r - s) * 0.28;
        let open = mid;
        let close = mid;
        if (i === u1.idx || i === u2.idx) { high = r; close = r - 0.3; open = close - 0.2; }
        if (i === l1.idx || i === l2.idx) { low = s; close = s + 0.3; open = close + 0.2; }
        bars.push({ time: baseTime + i * 3600, open, high: Math.min(high, r), low: Math.max(low, s), close, volume: 100000 });
    }

    // Bar 66: Breaks above upper line
    const r66 = lineValAt(u1, u2, 66, true);
    bars.push({ time: baseTime + 66 * 3600, open: r66 * 0.99, high: r66 * 1.03, low: r66 * 0.985, close: r66 * 1.025, volume: 220000 });
    // Bar 67: Slips right back inside the wedge (fakeout!)
    const r67 = lineValAt(u1, u2, 67, true);
    bars.push({ time: baseTime + 67 * 3600, open: r67 * 1.01, high: r67 * 1.015, low: r67 * 0.96, close: r67 * 0.965, volume: 210000 });

    const atrArr = calcATR(bars, 14);
    const autoPat = evaluateCandidate(
        bars,
        { ...u1, time: bars[u1.idx].time },
        { ...u2, time: bars[u2.idx].time },
        { ...l1, time: bars[l1.idx].time },
        { ...l2, time: bars[l2.idx].time },
        false,
        atrArr,
        null,
        false,
        'log'
    );
    assert.equal(autoPat, null, 'Auto scanner must reject fakeout that slipped back inside pattern');

    const manualPat = evaluateCandidate(
        bars,
        { ...u1, time: bars[u1.idx].time },
        { ...u2, time: bars[u2.idx].time },
        { ...l1, time: bars[l1.idx].time },
        { ...l2, time: bars[l2.idx].time },
        true,
        atrArr,
        null,
        false,
        'log'
    );
    assert.ok(manualPat);
    assert.equal(manualPat.failedBreakout, true, 'Manual mode must flag failedBreakout=true');
    assert.equal(manualPat.breakoutDir, null);
});

test('Quality Fix 6: Double Top without prior uptrend (flat sideways range) is rejected', () => {
    const baseTime = 1730000000;
    const bars = [];
    // Flat range at 116..118 (no prior uptrend before peak 1 at 118)
    const keyframes = [
        { idx: 0, price: 117 },
        { idx: 28, price: 117 },
        { idx: 34, price: 118 },   // T1 (only +1 above prior range!)
        { idx: 44, price: 104 },   // Valley
        { idx: 54, price: 117.5 }, // T2
        { idx: 62, price: 101 }    // Breakdown
    ];
    for (let i = 0; i < 65; i++) {
        let p = keyframes[0].price;
        for (let k = 0; k < keyframes.length - 1; k++) {
            const a = keyframes[k], b = keyframes[k + 1];
            if (i >= a.idx && i <= b.idx) {
                p = a.price + ((b.price - a.price) * (i - a.idx)) / Math.max(1, b.idx - a.idx);
                break;
            }
            if (i > b.idx) p = b.price;
        }
        bars.push({ time: baseTime + i * 3600, open: p, high: p + 0.3, low: p - 0.3, close: p, volume: 100000 });
    }
    const atrArr = calcATR(bars, 14);
    const { highs, lows } = findPivots(bars, 4);
    const pat = detectReversalPatterns(bars, highs, lows, atrArr, null, false, 'log');
    assert.equal(pat, null, 'Double Top without a prior uptrend must be rejected');
});

test('Quality Fix 7: Logarithmic trade plan computes proportional TP1 and TP2 with realistic cap', () => {
    const baseTime = 1730000000;
    const bars = Array.from({ length: 30 }, (_, i) => ({
        time: baseTime + i * 3600,
        open: 14.5,
        high: 15.2,
        low: 14.0,
        close: 15.0,
        volume: 100000
    }));
    const atrArr = calcATR(bars, 14);

    // Pattern height ratio = 50 / 25 = 2.0 (linearH = 25, huge relative to entry = 15!)
    const pat = {
        initRes: 50,
        initSup: 25,
        curRes: 15.5,
        curSup: 12.0,
        breakoutIdx: 29,
        u1: { idx: 10, price: 50 },
        u2: { idx: 28, price: 14.8 },
        l1: { idx: 12, price: 25 },
        l2: { idx: 28, price: 12.0 }
    };

    const logPlan = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: atrArr[29],
        scaleMode: 'log',
        useMtfWalls: false
    });

    // In log mode: TP1 = 15 * 2^0.618 (~23.02), TP2 = 15 * 2 = 30.0 (NOT linear 15 + 25 = 40!)
    assert.ok(Math.abs(logPlan.tp1 - 15 * Math.pow(2, 0.618)) < 1e-4, `Expected proportional log TP1, got ${logPlan.tp1}`);
    assert.ok(Math.abs(logPlan.tp2 - 30.0) < 1e-4, `Expected proportional log TP2 (30.0), got ${logPlan.tp2}`);
});

function buildPiecewiseSeries(len, keyframes, halfRange = 0.35) {
    const baseTime = 1730000000;
    const bars = [];
    for (let i = 0; i < len; i++) {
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
            open: p,
            high: p + halfRange,
            low: p - halfRange,
            close: p,
            volume: 100000
        });
    }
    return bars;
}

test('Quality Fix 8: Cup & Handle rejects downtrend dead-cat bounces (GC=F-like), sharp V-bottoms, and misaligned rims', () => {
    // 1) Downtrend bounce: towering peak at 135 right before leftRim (112)
    const downtrendBars = buildPiecewiseSeries(76, [
        { idx: 0, price: 138 },
        { idx: 18, price: 134 }, // Towering prior peak (+20% above leftRim)
        { idx: 26, price: 108 },
        { idx: 32, price: 112 }, // Fake Left Rim inside downtrend
        { idx: 48, price: 92 },  // Bottom
        { idx: 64, price: 112 }, // Right Rim
        { idx: 70, price: 105 }, // Handle
        { idx: 75, price: 110 }
    ], 0.35);
    const dtAtr = calcATR(downtrendBars, 14);
    const { highs: dtH, lows: dtL } = findPivots(downtrendBars, 4);
    const dtPat = detectReversalPatterns(downtrendBars, dtH, dtL, dtAtr, null, false, 'log');
    assert.ok(!dtPat || dtPat.conceptKey !== 'cup_handle', 'Downtrend dead-cat bounce must NOT be detected as Cup & Handle');

    // 2) Sharp V-bottom spike (even after a valid prior uptrend!)
    const sharpVBars = buildPiecewiseSeries(76, [
        { idx: 0, price: 85 },
        { idx: 24, price: 102 },
        { idx: 32, price: 112 }, // Left Rim
        { idx: 45, price: 108 }, // Flat high shelf
        { idx: 48, price: 90 },  // Sudden 3-bar V-crash
        { idx: 51, price: 108 }, // Immediate 3-bar spike recovery
        { idx: 64, price: 111.8 }, // Right Rim
        { idx: 70, price: 105 }, // Handle
        { idx: 75, price: 110.5 }
    ], 0.35);
    const vAtr = calcATR(sharpVBars, 14);
    const { highs: vH, lows: vL } = findPivots(sharpVBars, 4);
    const vPat = detectReversalPatterns(sharpVBars, vH, vL, vAtr, null, false, 'log');
    assert.ok(!vPat || vPat.conceptKey !== 'cup_handle', 'Sharp V-bottom spike must be rejected as Cup & Handle');

    // 3) Misaligned rims (> 2.5% apart: leftRim=108.0 vs rightRim=112.0 -> 3.57% diff)
    const misalignedBars = buildPiecewiseSeries(76, [
        { idx: 0, price: 82 },
        { idx: 24, price: 98 },
        { idx: 32, price: 108.0 }, // Left Rim noticeably lower
        { idx: 48, price: 88.0 },  // Bottom
        { idx: 64, price: 112.0 }, // Right Rim (+3.6% higher)
        { idx: 70, price: 105.0 }, // Handle
        { idx: 75, price: 110.2 }
    ], 0.35);
    const mAtr = calcATR(misalignedBars, 14);
    const { highs: mH, lows: mL } = findPivots(misalignedBars, 4);
    const mPat = detectReversalPatterns(misalignedBars, mH, mL, mAtr, null, false, 'log');
    assert.ok(!mPat || mPat.conceptKey !== 'cup_handle', 'Cup & Handle with >2.5% rim misalignment must be rejected');

    // 4) Inverted Cup & Handle inside a steep uptrend (looming lower floor right before leftRim) must be rejected
    const badInvBars = buildPiecewiseSeries(76, [
        { idx: 0, price: 72 },
        { idx: 18, price: 78 }, // Much lower floor right before leftRim
        { idx: 26, price: 96.0 },
        { idx: 34, price: 111.0 },
        { idx: 44, price: 118.0 },
        { idx: 54, price: 110.5 },
        { idx: 62, price: 96.2 },
        { idx: 69, price: 102.5 },
        { idx: 75, price: 97.6 }
    ], 0.35);
    const badInvAtr = calcATR(badInvBars, 14);
    const { highs: biH, lows: biL } = findPivots(badInvBars, 3);
    const biPat = detectReversalPatterns(badInvBars, biH, biL, badInvAtr, null, false, 'log');
    assert.ok(!biPat || biPat.conceptKey !== 'inv_cup_handle', 'Inverted Cup & Handle without prior downtrend must be rejected');
});

test('Quality Fix 9: Asset-class-aware Benchmark Spec prevents SPY penalty on Gold, Commodities, and FX', async () => {
    // Gold instruments are their own Precious Metals Leader (never SPY or BTCUSDT)
    for (const sym of ['GC=F', 'GLD', 'IAU', 'XAUUSD=X', 'PAXGUSDT']) {
        const spec = getBenchmarkSpec(sym);
        assert.equal(spec.isSelf, true, `${sym} must be marked as its own leader`);
        assert.equal(spec.exempt, false);
        assert.equal(spec.market, 'Değerli Metal Lideri');
        assert.notEqual(spec.symbol, 'SPY');
        assert.notEqual(spec.symbol, 'BTCUSDT');
    }

    // Silver & Platinum compare against Gold (GC=F), not SPY
    for (const sym of ['SI=F', 'SLV', 'PL=F', 'PA=F']) {
        const spec = getBenchmarkSpec(sym);
        assert.equal(spec.symbol, 'GC=F', `${sym} must benchmark against Gold (GC=F)`);
        assert.equal(spec.isSelf, false);
        assert.equal(spec.exempt, false);
        assert.equal(spec.market, 'Değerli Metal Lideri');
    }

    // Energy/Industrial commodities, FX pairs, and macro indices are exempt from SPY equity benchmark
    for (const sym of ['CL=F', 'NG=F', 'HG=F', 'USO', 'TRY=X', 'EURUSD=X', '^VIX', 'DX-Y.NYB']) {
        const spec = getBenchmarkSpec(sym);
        assert.equal(spec.exempt, true, `${sym} must be exempt from equity index benchmark`);
        assert.equal(spec.symbol, null);
        const fetched = await fetchBenchmarkCached(spec, '4h');
        assert.equal(fetched, null, `fetchBenchmarkCached must safely return null for exempt ${sym}`);
    }

    // US Stocks, Equity Futures, BIST, and Crypto keep their proper leaders
    assert.equal(getBenchmarkSpec('NVDA').symbol, 'SPY');
    assert.equal(getBenchmarkSpec('ES=F').symbol, 'SPY');
    assert.equal(getBenchmarkSpec('SPY').isSelf, true);
    assert.equal(getBenchmarkSpec('^GSPC').isSelf, true);
    assert.equal(getBenchmarkSpec('THYAO.IS').symbol, 'XU100.IS');
    assert.equal(getBenchmarkSpec('XU100.IS').isSelf, true);
    // Binance kaynağı kaldırıldı: hiçbir benchmark Binance'ten çekilmez
    assert.notEqual(getBenchmarkSpec('ETHUSDT').src, 'binance');
    assert.notEqual(getBenchmarkSpec('BTCUSDT').symbol, 'BTCUSDT');
});

