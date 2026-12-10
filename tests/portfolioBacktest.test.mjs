import test from 'node:test';
import assert from 'node:assert/strict';

import {
    getUniverseRegimeBenchmark,
    buildBenchmarkRegimeTimeline,
    lookupRegimeAtTime,
    evaluateCurrentBenchmarkRegime,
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

function makeBenchBars({ startYear = 2023, totalDays = 260, bearStartDay = 120, bearEndDay = 200 }) {
    const baseSec = Math.floor(Date.UTC(startYear, 0, 1) / 1000);
    const bars = [];
    let px = 100;
    for (let d = 0; d < totalDays; d++) {
        if (d >= bearStartDay && d <= bearEndDay) {
            px *= 0.992; // clear bear regime below EMA50 & EMA200
        } else {
            px *= 1.005; // clear bull regime above EMA50
        }
        bars.push({ time: baseSec + d * 86400, close: Number(px.toFixed(2)) });
    }
    return bars;
}

test('portfolioBacktest: enforces maxConcurrent capacity and same-symbol overlap guard', () => {
    const entries = [
        { symbol: 'NVDA', backtest: { trades: [makeTrade({ entryDay: 1, holdDays: 20, quality: 92, runnerR: 2.5 }), makeTrade({ entryDay: 5, holdDays: 10, quality: 88, runnerR: 1.0 })] } },
        { symbol: 'AAPL', backtest: { trades: [makeTrade({ entryDay: 2, holdDays: 20, quality: 85, runnerR: 1.5 })] } },
        { symbol: 'MSFT', backtest: { trades: [makeTrade({ entryDay: 3, holdDays: 20, quality: 80, runnerR: -1.0, rVal: -1.0, outcome: 'SL' })] } },
        { symbol: 'META', backtest: { trades: [makeTrade({ entryDay: 35, holdDays: 10, quality: 90, runnerR: 2.0 })] } }
    ];

    const sim = simulatePortfolioWalkForward(entries, { maxConcurrent: 2, riskPct: 1.0, exitMode: 'runner' });
    assert.equal(sim.takenTrades, 3);
    assert.equal(sim.skippedBySameSymbol, 1);
    assert.equal(sim.skippedByCapacity, 1);
    assert.ok(sim.finalEquity > 10000);
    assert.equal(sim.netR, 6);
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

    assert.equal(simRunner.netR, 5);
    assert.equal(simFixed.netR, 1.6);
    assert.ok(simRunner.finalEquity > simFixed.finalEquity);
});

test('portfolioBacktest: Walk-Forward 50/50 split and Annual breakdown across years', () => {
    const trades = [];
    for (let yIdx = 0; yIdx < 4; yIdx++) {
        const year = 2022 + yIdx;
        for (let i = 0; i < 5; i++) {
            const isWin = i % 3 !== 0;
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

test('portfolioBacktest: Market Regime Gate enforces zero-lookahead causality and blocks counter-regime trades', () => {
    const benchBars = makeBenchBars({ startYear: 2023, totalDays: 260, bearStartDay: 120, bearEndDay: 200 });
    const timeline = buildBenchmarkRegimeTimeline(benchBars);
    assert.ok(timeline.length === 260);

    // Zero-lookahead check: intraday trade at day 100 + 8h must read day 99 (closed), NOT day 100
    const baseSec = Math.floor(Date.UTC(2023, 0, 1) / 1000);
    const ptIntraday = lookupRegimeAtTime(timeline, baseSec + 100 * 86400 + 8 * 3600);
    assert.equal(ptIntraday.time, baseSec + 99 * 86400);

    // Trades: 1 bull in bull regime (day 80, win), 1 bull in bear regime (day 160, SL), 1 bear in bear regime (day 170, win)
    const entries = [{
        symbol: 'NVDA',
        benchSymbol: 'QQQ',
        backtest: {
            trades: [
                makeTrade({ entryDay: 80, dir: 'bull', quality: 85, rVal: 1.5, runnerR: 2.5, outcome: 'TP2', year: 2023 }),
                makeTrade({ entryDay: 160, dir: 'bull', quality: 82, rVal: -1.0, runnerR: -1.0, outcome: 'SL', year: 2023 }),
                makeTrade({ entryDay: 185, dir: 'bear', quality: 78, rVal: 1.4, runnerR: 2.0, outcome: 'TP2', year: 2023 })
            ]
        }
    }];

    const baseSim = simulatePortfolioWalkForward(entries, { regimeGate: 'off', benchmarkTimelines: { QQQ: timeline } });
    const gatedSim = simulatePortfolioWalkForward(entries, { regimeGate: 'ema50', benchmarkTimelines: { QQQ: timeline } });
    const qual80Sim = simulatePortfolioWalkForward(entries, { regimeGate: 'ema50', minQuality: 80, benchmarkTimelines: { QQQ: timeline } });

    assert.equal(baseSim.takenTrades, 3);
    assert.equal(gatedSim.takenTrades, 2); // Bear-regime Long (day 160) blocked!
    assert.equal(gatedSim.skippedByRegime, 1);
    assert.ok(gatedSim.netR > baseSim.netR);

    assert.equal(qual80Sim.takenTrades, 1); // quality 78 filtered out
    assert.equal(qual80Sim.skippedByQuality, 1);

    const liveReg = evaluateCurrentBenchmarkRegime(benchBars, 'QQQ');
    assert.ok(liveReg && liveReg.symbol === 'QQQ' && ['bull', 'caution', 'bear'].includes(liveReg.regime));

    assert.equal(getUniverseRegimeBenchmark('nasdaq200').symbol, 'QQQ');
    // ABD dışı evrenler kaldırıldı: bilinmeyen evren varsayılan SPY'ye düşer
    assert.equal(getUniverseRegimeBenchmark('crypto150').symbol, 'SPY');
    assert.equal(getUniverseRegimeBenchmark('sp500').symbol, 'SPY');

    const md = formatPortfolioReportMarkdown(gatedSim, { universeLabel: 'Nasdaq 200', timeframe: '1d', baselineSim: baseSim });
    assert.ok(md.includes('Kalkanı A/B Farkı') && md.includes('QQQ'));
});
