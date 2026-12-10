import test from 'node:test';
import assert from 'node:assert/strict';

import { calcATR, calcEMA, calcMarketChopProfile } from '../js/indicators.js';
import { calcStructuralStopLoss, buildTradePlan } from '../js/tradePlanAndBacktest.js';
import { analyzeRSI } from '../js/rsiEngine.js';

test('Signal Precision v4 (1): calcMarketChopProfile separates trending vs mean-reverting chop', () => {
    const baseTime = 1730000000;

    // 1A) Persistent trend -> high ER, TREND memory
    const trendBars = [];
    let p = 100;
    for (let i = 0; i < 120; i++) {
        const nextP = p * Math.exp(0.0045 + Math.sin(i / 10) * 0.006);
        trendBars.push({
            time: baseTime + i * 86400,
            open: p,
            high: Math.max(p, nextP) * 1.005,
            low: Math.min(p, nextP) * 0.995,
            close: nextP,
            volume: 150000
        });
        p = nextP;
    }
    const trendChop = calcMarketChopProfile(trendBars);
    assert.equal(trendChop.ready, true);
    assert.ok(trendChop.er > 0.30, `Trending market ER (${trendChop.er}) should be well above 0.30`);
    assert.equal(trendChop.isMeanReverting, false);
    assert.equal(trendChop.isLowEfficiency, false);

    // 1B) Alternating mean-reverting chop -> low ER, MEAN_REV memory
    const chopBars = [];
    p = 100;
    for (let i = 0; i < 120; i++) {
        const target = 100 + (i % 2 === 0 ? 2.2 : -2.2);
        chopBars.push({
            time: baseTime + i * 86400,
            open: p,
            high: Math.max(p, target) + 0.8,
            low: Math.min(p, target) - 0.8,
            close: target,
            volume: 100000
        });
        p = target;
    }
    const chopProf = calcMarketChopProfile(chopBars);
    assert.equal(chopProf.ready, true);
    assert.equal(chopProf.isMeanReverting, true, `Alternating series must detect MEAN_REV (vr=${chopProf.vr})`);
    assert.equal(chopProf.isLowEfficiency, true, `Alternating series must detect low ER (${chopProf.er})`);
});

test('Signal Precision v4 (3): Stop-Loss v2.1 protects compact Triangle opposite rail pinned strictly at boIdx (never drifts)', () => {
    const baseTime = 1730000000;
    const bars = [];
    for (let i = 0; i < 30; i++) {
        bars.push({
            time: baseTime + i * 86400,
            open: 105.0,
            high: 106.0,
            low: 104.2,
            close: i === 25 ? 107.0 : 105.5,
            volume: 120000
        });
    }
    // Compact Ascending Triangle breaking out at boIdx=25: flat top 106.0, rising support reaching 103.6 at boIdx=25
    const triPat = {
        name: 'Yükselen Üçgen',
        conceptKey: 'asc_triangle',
        initRes: 106.0,
        initSup: 98.0,
        curRes: 106.0,
        curSup: 104.8, // drifted forward by bar 29, must NOT be used!
        breakoutIdx: 25,
        breakoutDir: 'bull',
        u1: { idx: 5, price: 106.0 },
        u2: { idx: 25, price: 106.0 },
        l1: { idx: 5, price: 98.0 },
        l2: { idx: 25, price: 103.6 }
    };
    const refAtr = 2.0;
    const atrArr = Array(30).fill(refAtr);

    // Evaluate at bar 25 (right at breakout) vs bar 29 (4 bars later) -> SL must be 100% pinned!
    const slAt25 = calcStructuralStopLoss({ bars: bars.slice(0, 26), pat: triPat, dir: 'bull', entry: 107.0, refAtr, hasBreakout: true, isLog: false });
    const slAt29 = calcStructuralStopLoss({ bars, pat: triPat, dir: 'bull', entry: 107.0, refAtr, hasBreakout: true, isLog: false });

    assert.equal(slAt25.slMeta.anchorLabel, 'Üçgen Altı', 'Compact triangle breakout must anchor below opposite rail at boIdx');
    assert.ok(slAt25.sl < 103.6, `Triangle SL (${slAt25.sl}) must sit safely below lower rail at boIdx (103.6)`);
    assert.equal(slAt25.sl, slAt29.sl, 'Pinned Triangle SL must NEVER drift as later bars arrive');

    const plan = buildTradePlan({ bars, pat: triPat, dir: 'bull', atrArr, lastAtr: refAtr, scaleMode: 'linear', useMtfWalls: false });
    assert.equal(plan.slMeta.anchorLabel, 'Üçgen Altı');
});
