import test from 'node:test';
import assert from 'node:assert/strict';

import {
    calcHistoricalVolatility,
    buildOptionsContractPlan
} from '../js/optionsPlanner.js';
import {
    buildVixTimeline,
    lookupVixAtTime,
    evaluateUsTripleRegime,
    simulatePortfolioWalkForward
} from '../js/portfolioBacktest.js';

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

test('optionsPlanner: computes HV20/HV60 compression and produces Elite Long Call on fresh 85+ bull setup', () => {
    const bars = makeVolatileBars({ count: 80, recentAmp: 0.007, oldAmp: 0.026 });
    const hv20 = calcHistoricalVolatility(bars, 20, '1d');
    const hv60 = calcHistoricalVolatility(bars, 60, '1d');
    assert.ok(hv20 > 0 && hv60 > 0 && hv20 < hv60);

    const opt = buildOptionsContractPlan({
        symbol: 'NVDA',
        bars,
        tf: '1d',
        dir: 'bull',
        totalScore: 86,
        actionable: true,
        doubleConfirmed: true,
        breakoutAge: 0,
        squeeze: { isSqueeze: true },
        plan: { entry: 130, sl: 123, tp1: 142, tp2: 155 },
        forecast: { bestHorizon: 10, horizons: { 10: { etaBars: 8 } } },
        earningsDaysAway: 28,
        vixValue: 15.2,
        tripleRegime: { regime: 'bull', vix: { close: 15.2 } }
    });

    assert.equal(opt.status, 'elite');
    assert.equal(opt.direction, 'CALL');
    assert.equal(opt.strategy, 'LONG CALL');
    assert.equal(opt.pricingCode, 'cheap');
    assert.equal(opt.dteLabel, '30–45 DTE');
    assert.equal(opt.maxRiskR, 1.0);
});

test('optionsPlanner: blocks options on Earnings <= 7d (IV Crush) and switches to Debit Spread when VIX >= 25', () => {
    const bars = makeVolatileBars({ count: 80, recentAmp: 0.015, oldAmp: 0.015 });

    const blocked = buildOptionsContractPlan({
        symbol: 'AAPL',
        bars,
        tf: '1d',
        dir: 'bull',
        totalScore: 90,
        actionable: true,
        doubleConfirmed: true,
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
        totalScore: 84,
        actionable: true,
        breakoutAge: 1,
        plan: { entry: 500, sl: 480, tp1: 535 },
        earningsDaysAway: 40,
        vixValue: 28.5
    });
    assert.equal(spread.status, 'spread');
    assert.equal(spread.strategy, 'BULL CALL SPREAD');
    assert.equal(spread.pricingCode, 'expensive');
});

test('portfolioBacktest: US Triple Regime (SPY + QQQ + ^VIX) and zero-lookahead VIX < 25 filter work accurately', () => {
    const baseSec = Math.floor(Date.UTC(2024, 0, 1) / 1000);
    const spyBars = [];
    const qqqBars = [];
    const vixBars = [];
    for (let d = 0; d < 120; d++) {
        const t = baseSec + d * 86400;
        spyBars.push({ time: t, close: 400 + d * 1.1 });
        qqqBars.push({ time: t, close: 350 + d * 1.3 });
        vixBars.push({ time: t, close: d >= 80 && d <= 95 ? 29.5 : 15.5 });
    }

    const triple = evaluateUsTripleRegime({ spyBars, qqqBars, vixBars });
    assert.equal(triple.regime, 'bull');
    assert.equal(triple.vix.band, 'low');

    const vixTl = buildVixTimeline(vixBars);
    // Zero-lookahead: intraday day 80 + 6h must read day 79 (15.5), NOT day 80 (29.5)
    const ptBefore = lookupVixAtTime(vixTl, baseSec + 80 * 86400 + 6 * 3600);
    assert.equal(ptBefore.close, 15.5);
    const ptAfter = lookupVixAtTime(vixTl, baseSec + 82 * 86400);
    assert.equal(ptAfter.close, 29.5);

    const entries = [{
        symbol: 'NVDA',
        benchSymbol: 'QQQ',
        backtest: {
            trades: [
                { time: baseSec + 65 * 86400, exitTime: baseSec + 72 * 86400, runnerExitTime: baseSec + 74 * 86400, dir: 'bull', name: 'Boğa Bayrağı', conceptKey: 'bull_flag', quality: 82, outcome: 'TP2', rVal: 1.6, runnerR: 2.5 },
                { time: baseSec + 85 * 86400, exitTime: baseSec + 90 * 86400, runnerExitTime: baseSec + 90 * 86400, dir: 'bull', name: 'Boğa Bayrağı', conceptKey: 'bull_flag', quality: 80, outcome: 'SL', rVal: -1.0, runnerR: -1.0 }
            ]
        }
    }];

    const noVix = simulatePortfolioWalkForward(entries, { vixMax: 0, vixTimeline: vixTl });
    const withVix = simulatePortfolioWalkForward(entries, { vixMax: 25, vixTimeline: vixTl });
    assert.equal(noVix.takenTrades, 2);
    assert.equal(withVix.takenTrades, 1);
    assert.equal(withVix.skippedByVix, 1);
    assert.ok(withVix.netR > noVix.netR);
});
