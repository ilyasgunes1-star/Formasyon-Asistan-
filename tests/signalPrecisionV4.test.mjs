import test from 'node:test';
import assert from 'node:assert/strict';

import { calcATR, calcEMA, calcMarketChopProfile } from '../js/indicators.js';
import {
    calcSignalQualityModifiers,
    applySignalSafetyCaps,
    applyForecastSafetyCap
} from '../js/patternEngine.js';
import { calcStructuralStopLoss, buildTradePlan } from '../js/tradePlanAndBacktest.js';
import { buildForecastReport } from '../js/forecastEngine.js';
import { analyzeRSI } from '../js/rsiEngine.js';

test('Signal Precision v4 (1): calcMarketChopProfile & Chop Shield cap weak-volume chop while allowing strong-volume base breakouts', () => {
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

    // 1C) Weak-volume breakout in choppy market -> chopShieldTriggered=true & capped at 66
    const normalPat = { conceptKey: 'asc_triangle', breakoutIdx: 118, breakoutDir: 'bull', isStrongBreakoutClose: false, rvol: 1.0 };
    const qmChop = calcSignalQualityModifiers({
        pat: normalPat,
        dir: 'bull',
        adxLast: { adx: 17, dir: 'neutral' },
        chopProfile: chopProf
    });
    assert.equal(qmChop.chopShieldTriggered, true, 'Mean-reverting chop without strong volume must trigger Chop Shield');
    const cappedChop = applySignalSafetyCaps({ rawScore: 84, pat: normalPat, qualMods: qmChop });
    assert.equal(cappedChop.totalScore, 66, 'Chop Shield must cap score at 66');
    assert.ok(cappedChop.capReasons.some(r => r.includes('Testere')));

    // 1D) Strong institutional volume breakout escapes mild chop (vr=0.82), but NOT extreme whipsaw (vr=0.68, ADX<22)
    const strongPat = { ...normalPat, isStrongBreakoutClose: true, rvol: 2.1 };
    const mildChop = { ready: true, er: 0.12, chop: 62, vr: 0.82, memRegime: 'MEAN_REV', isMeanReverting: true, isLowEfficiency: true };
    const qmStrongMild = calcSignalQualityModifiers({
        pat: strongPat,
        dir: 'bull',
        adxLast: { adx: 18, dir: 'neutral' },
        chopProfile: mildChop
    });
    assert.equal(qmStrongMild.chopShieldTriggered, false, 'Strong institutional breakout should escape mild chop');

    const extremeWhipsaw = { ready: true, er: 0.08, chop: 68, vr: 0.68, memRegime: 'MEAN_REV', isMeanReverting: true, isLowEfficiency: true };
    const qmStrongExtreme = calcSignalQualityModifiers({
        pat: strongPat,
        dir: 'bull',
        adxLast: { adx: 16, dir: 'neutral' },
        chopProfile: extremeWhipsaw
    });
    assert.equal(qmStrongExtreme.chopShieldTriggered, true, 'Extreme whipsaw (VR<=0.72, ADX<22) must still trigger Chop Shield');
});

test('Signal Precision v4 (2): applyForecastSafetyCap caps conflicting 70+ breakouts at 66 while leaving aligned/neutral intact', () => {
    // 2A) Conflicting Forecast (bear forecast vs bull pattern) -> caps at 66
    const conflictRes = applyForecastSafetyCap({
        totalScore: 84,
        rawScore: 84,
        scoreCapped: false,
        capReasons: [],
        dir: 'bull',
        forecast: {
            ready: true,
            bestHorizon: 10,
            horizons: { 10: { direction: 'bear' } }
        }
    });
    assert.equal(conflictRes.forecastConflict, true);
    assert.equal(conflictRes.totalScore, 66);
    assert.equal(conflictRes.scoreCapped, true);
    assert.ok(conflictRes.capReasons.includes('Tahmin Motoru ile Çatışma'));

    // 2B) Aligned Forecast -> untouched
    const alignedRes = applyForecastSafetyCap({
        totalScore: 84,
        rawScore: 84,
        scoreCapped: false,
        capReasons: [],
        dir: 'bull',
        forecastDir: 'bull'
    });
    assert.equal(alignedRes.forecastConflict, false);
    assert.equal(alignedRes.totalScore, 84);
    assert.equal(alignedRes.scoreCapped, false);

    // 2C) Neutral Forecast -> untouched
    const neutralRes = applyForecastSafetyCap({
        totalScore: 79,
        rawScore: 79,
        scoreCapped: false,
        capReasons: [],
        dir: 'bear',
        forecastDir: 'neutral'
    });
    assert.equal(neutralRes.forecastConflict, false);
    assert.equal(neutralRes.totalScore, 79);

    // 2D) Direct forecastConflict parameter in applySignalSafetyCaps
    const directCap = applySignalSafetyCaps({
        rawScore: 85,
        pat: { breakoutIdx: 20, breakoutDir: 'bull' },
        forecastConflict: true
    });
    assert.equal(directCap.totalScore, 66);
    assert.ok(directCap.capReasons.includes('Tahmin Motoru ile Çatışma'));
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

test('Signal Precision v4 (4): Calibrated Forecast Engine never awards Grade A in MEAN_REV chop regime', () => {
    const baseTime = 1700000000;
    const chopBars = [];
    let p = 100;
    for (let i = 0; i < 260; i++) {
        const target = 100 + Math.sin(i * 1.45) * 4.5;
        const close = Math.max(10, target);
        chopBars.push({
            time: baseTime + i * 86400,
            open: p,
            high: Math.max(p, close) * 1.008,
            low: Math.min(p, close) * 0.992,
            close,
            volume: 100000
        });
        p = close;
    }
    const ema50 = calcEMA(chopBars, 50);
    const ema200 = calcEMA(chopBars, 200);
    const atrArr = calcATR(chopBars, 14);
    const rsi = analyzeRSI(chopBars, 14);
    const fc = buildForecastReport({
        bars: chopBars,
        timeframe: '1d',
        ema50,
        ema200,
        atrArr,
        lastAtr: atrArr[chopBars.length - 1],
        rsi
    });
    assert.equal(fc.ready, true);
    assert.equal(fc.memory.regime, 'MEAN_REV');
    assert.notEqual(fc.confidenceGrade, 'A', 'Mean-reverting choppy market must NEVER receive Forecast Grade A');
});
