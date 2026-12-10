import test from 'node:test';
import assert from 'node:assert/strict';

import {
    calcHistoricalVolatility,
    buildOptionsContractPlan
} from '../js/optionsPlanner.js';

function makeVolatileBars({ count = 80, recentAmp = 0.008, oldAmp = 0.025 }) {
    const baseSec = Math.floor(Date.UTC(2025, 0, 1) / 1000);
    const bars = [];
    let px = 100;
    for (let i = 0; i < count; i++) {
        const amp = i >= count - 21 ? recentAmp : oldAmp;
        const step = (i % 2 === 0 ? 1 : -0.95) * amp;
        px = px * Math.exp(step);
        bars.push({ time: baseSec + i * 86400, close: Number(px.toFixed(2)) });
    }
    return bars;
}

test('optionsPlanner: HV20/HV60 sıkışmasını ölçer, taze onaylı boğa kırılımında Long Call önerir', () => {
    const bars = makeVolatileBars({ count: 80, recentAmp: 0.007, oldAmp: 0.026 });
    const hv20 = calcHistoricalVolatility(bars, 20, '1d');
    const hv60 = calcHistoricalVolatility(bars, 60, '1d');
    assert.ok(hv20 > 0 && hv60 > 0 && hv20 < hv60);

    const opt = buildOptionsContractPlan({
        symbol: 'NVDA',
        bars,
        tf: '1d',
        dir: 'bull',
        actionable: true,
        breakoutAge: 0,
        squeeze: { isSqueeze: true },
        plan: { entry: 130, sl: 123, tp1: 142, tp2: 155 },
        earningsDaysAway: 60,
        vixValue: 15.2,
        tripleRegime: { regime: 'bull', vix: { close: 15.2 } }
    });

    assert.equal(opt.status, 'ready');
    assert.equal(opt.direction, 'CALL');
    assert.equal(opt.strategy, 'LONG CALL');
    assert.equal(opt.pricingCode, 'cheap');
    assert.equal(opt.dteLabel, '30–45 DTE');
    assert.equal(opt.maxRiskR, 1.0);
});

test('optionsPlanner: onaylı kırılım yoksa bekletir; bilanço <= 7g engeller; VIX >= 25 iken Debit Spread', () => {
    const bars = makeVolatileBars({ count: 80, recentAmp: 0.015, oldAmp: 0.015 });

    const waiting = buildOptionsContractPlan({
        symbol: 'AAPL', bars, tf: '1d', dir: 'bull', actionable: false, breakoutAge: 0,
        plan: { entry: 200, sl: 192, tp1: 215 }, earningsDaysAway: null, vixValue: 16.0
    });
    assert.equal(waiting.status, 'wait');

    const blocked = buildOptionsContractPlan({
        symbol: 'AAPL',
        bars,
        tf: '1d',
        dir: 'bull',
        actionable: true,
        breakoutAge: 0,
        plan: { entry: 200, sl: 192, tp1: 215 },
        earningsDaysAway: 4,
        vixValue: 16.0
    });
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.strategy, 'OPSİYON ALMA');
    assert.equal(blocked.maxRiskR, 0);

    const spread = buildOptionsContractPlan({
        symbol: 'META',
        bars,
        tf: '1d',
        dir: 'bull',
        actionable: true,
        breakoutAge: 1,
        plan: { entry: 500, sl: 480, tp1: 535 },
        earningsDaysAway: 60,
        vixValue: 28.5
    });
    assert.equal(spread.status, 'spread');
    assert.equal(spread.strategy, 'BULL CALL SPREAD');
    assert.equal(spread.pricingCode, 'expensive');
    assert.equal(spread.maxRiskR, 0.75);
});
