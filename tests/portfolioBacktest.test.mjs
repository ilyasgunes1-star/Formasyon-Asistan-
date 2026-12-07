import test from 'node:test';
import assert from 'node:assert/strict';

import {
    simulatePortfolioWalkForward,
    buildPortfolioSvgChart,
    formatPortfolioReportMarkdown
} from '../js/portfolioBacktest.js';

function makeTrade({
    entryDay,
    holdDays = 10,
    rVal = 1.5,
    runnerR = 2.4,
    dir = 'bull',
    quality = 80,
    outcome = 'TP2',
    year = 2023
}) {
    const baseSec = Math.floor(Date.UTC(year, 0, 1) / 1000);
    const entry = baseSec + entryDay * 86400;
    const exit = entry + holdDays * 86400;
    return {
        time: entry,
        exitTime: exit,
        runnerExitTime: exit + 5 * 86400,
        dir,
        name: 'Boğa Bayrağı',
        conceptKey: 'bull_flag',
        quality,
        outcome,
        rVal,
        runnerR
    };
}

test('portfolioBacktest: enforces maxConcurrent capacity and same-symbol overlap guard', () => {
    const entries = [
        { symbol: 'NVDA', backtest: { trades: [makeTrade({ entryDay: 1, holdDays: 20, quality: 92, runnerR: 2.5 }), makeTrade({ entryDay: 5, holdDays: 10, quality: 88, runnerR: 1.0 })] } },
        { symbol: 'AAPL', backtest: { trades: [makeTrade({ entryDay: 2, holdDays: 20, quality: 85, runnerR: 1.5 })] } },
        { symbol: 'MSFT', backtest: { trades: [makeTrade({ entryDay: 3, holdDays: 20, quality: 80, runnerR: -1.0, rVal: -1.0, outcome: 'SL' })] } },
        { symbol: 'META', backtest: { trades: [makeTrade({ entryDay: 35, holdDays: 10, quality: 90, runnerR: 2.0 })] } }
    ];

    const sim = simulatePortfolioWalkForward(entries, { maxConcurrent: 2, riskPct: 1.0, exitMode: 'runner' });
    // NVDA (day 1) + AAPL (day 2) occupy 2 slots; NVDA (day 5) skipped by same-symbol, MSFT (day 3) skipped by capacity; META (day 35) taken after exits
    assert.equal(sim.takenTrades, 3);
    assert.equal(sim.skippedBySameSymbol, 1);
    assert.equal(sim.skippedByCapacity, 1);
    assert.ok(sim.finalEquity > 10000);
    assert.equal(sim.netR, 6); // 2.5 + 1.5 + 2.0
});

test('portfolioBacktest: runner mode vs fixed TP2 mode produces distinct netR and equity', () => {
    const entries = [
        { symbol: 'BTCUSDT', backtest: { trades: [
            makeTrade({ entryDay: 1, rVal: 1.2, runnerR: 3.1, year: 2023 }),
            makeTrade({ entryDay: 40, rVal: -1.0, runnerR: -1.0, outcome: 'SL', year: 2023 }),
            makeTrade({ entryDay: 80, rVal: 1.4, runnerR: 2.9, year: 2024 })
        ] } }
    ];

    const simRunner = simulatePortfolioWalkForward(entries, { exitMode: 'runner', maxConcurrent: 5, riskPct: 1.0 });
    const simFixed = simulatePortfolioWalkForward(entries, { exitMode: 'fixed', maxConcurrent: 5, riskPct: 1.0 });

    assert.equal(simRunner.netR, 5); // 3.1 - 1.0 + 2.9
    assert.equal(simFixed.netR, 1.6); // 1.2 - 1.0 + 1.4
    assert.ok(simRunner.finalEquity > simFixed.finalEquity);
});

test('portfolioBacktest: Walk-Forward 50/50 split and Annual breakdown across years', () => {
    const trades = [];
    // 20 trades across 2022, 2023, 2024, 2025 (5 per year)
    for (let yIdx = 0; yIdx < 4; yIdx++) {
        const year = 2022 + yIdx;
        for (let i = 0; i < 5; i++) {
            const isWin = i % 3 !== 0; // 3 wins, 2 losses per year
            trades.push(makeTrade({
                entryDay: 10 + i * 50,
                holdDays: 10,
                year,
                rVal: isWin ? 1.8 : -1.0,
                runnerR: isWin ? 2.4 : -1.0,
                outcome: isWin ? 'TP2' : 'SL'
            }));
        }
    }

    const sim = simulatePortfolioWalkForward([{ symbol: 'THYAO.IS', backtest: { trades } }], {
        maxConcurrent: 5,
        riskPct: 1.0,
        exitMode: 'runner'
    });

    assert.equal(sim.takenTrades, 20);
    assert.equal(sim.walkForward.inSample.closed, 10);
    assert.equal(sim.walkForward.outOfSample.closed, 10);
    assert.equal(sim.walkForward.stability.code, 'robust');
    assert.equal(sim.annual.length, 4);
    assert.deepEqual(sim.annual.map(a => a.year), [2022, 2023, 2024, 2025]);
    assert.ok(sim.calmar > 0);

    const svg = buildPortfolioSvgChart(sim.curve, 10000);
    assert.ok(svg.includes('<svg') && svg.includes('<polyline'));

    const md = formatPortfolioReportMarkdown(sim, { universeLabel: 'BIST 100', timeframe: '1d' });
    assert.ok(md.includes('BIST 100') && md.includes('Walk-Forward') && md.includes('2022') && md.includes('2025'));
});
