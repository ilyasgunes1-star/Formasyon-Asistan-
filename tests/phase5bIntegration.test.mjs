import test from 'node:test';
import assert from 'node:assert/strict';

import { buildOptionsContractPlan, calcHistoricalVolatility } from '../js/optionsPlanner.js?v=20261208b1';
import { buildForecastReport } from '../js/forecastEngine.js?v=20261208b1';
import {
    buildBenchmarkRegimeTimeline,
    buildVixTimelineWithEma20,
    simulatePortfolioWalkForward,
    buildPortfolioSvgChart,
    formatPortfolioReportMarkdown
} from '../js/portfolioBacktest.js?v=20261208b1';

function makeDailyBars(count = 260, startPrice = 100, startUnix = 1640995200) {
    // startUnix = 2022-01-01 00:00:00 UTC; advance by business days
    const bars = [];
    let t = startUnix;
    let p = startPrice;
    for (let i = 0; i < count; i++) {
        // skip Sat/Sun
        while (new Date(t * 1000).getUTCDay() === 0 || new Date(t * 1000).getUTCDay() === 6) {
            t += 86400;
        }
        const wave = Math.sin(i * 0.17) * 0.012 + 0.0012;
        const open = p;
        const close = Number((p * (1 + wave)).toFixed(2));
        const high = Number((Math.max(open, close) * 1.008).toFixed(2));
        const low = Number((Math.min(open, close) * 0.992).toFixed(2));
        bars.push({ time: t, open, high, low, close, volume: 1_500_000 + (i % 7) * 120_000 });
        p = close;
        t += 86400;
    }
    return bars;
}

test('Faz 5B (1): optionsPlanner reads medianBarsToTp1, flags earningsInsideDte, adds HV/IV note, exitPlan & 4h annualization', () => {
    const bars = makeDailyBars(120, 150);
    const baseInput = {
        symbol: 'NVDA',
        tf: '1d',
        bars,
        dir: 'bull',
        totalScore: 84,
        actionable: true,
        breakoutAge: 1,
        plan: { entry: 165, sl: 155, tp1: 185, tp2: 205, rr1: 2.0 },
        forecast: {
            bestHorizon: 10,
            horizons: {
                10: { planOutcome: { medianBarsToTp1: 14, tp1Pct: 62 } }
            }
        },
        vixValue: 15.5,
        earningsDaysAway: 22
    };

    const opt = buildOptionsContractPlan(baseInput);
    assert.ok(opt.status === 'ready' || opt.status === 'elite', `Expected ready/elite status, got ${opt.status}`);
    assert.equal(opt.dteLabel, '45–60 DTE', 'medianBarsToTp1 > 11 on 1D should select 45–60 DTE');
    assert.equal(opt.earningsInsideDte, true, 'earningsDaysAway=22 inside 45–60 DTE should set earningsInsideDte');
    assert.ok(opt.reasons.some(r => r.includes('Bilanço vade içinde')), 'reasons should warn about earnings inside DTE');
    assert.ok(opt.summary.includes('Bilanço vade içinde'), 'summary should warn about earnings inside DTE');
    assert.ok(opt.timeStopLabel.includes('bilanço öncesi'), 'timeStopLabel should include pre-earnings exit constraint');
    assert.ok(opt.exitPlan && opt.exitPlan.includes('21 DTE'), 'exitPlan should describe options Theta-protected exit');

    // Cheap HV/IV note check (via squeeze flag)
    const cheapOpt = buildOptionsContractPlan({
        ...baseInput,
        squeeze: { isSqueeze: true },
        vixValue: 14,
        earningsDaysAway: null
    });
    assert.equal(cheapOpt.pricingCode, 'cheap');
    assert.ok(cheapOpt.pricingDetail.includes('IV Rank') && cheapOpt.pricingDetail.includes('Bid-Ask'));

    // breakoutAge >= 3 clean label
    const agedOpt = buildOptionsContractPlan({
        ...baseInput,
        breakoutAge: 4,
        earningsDaysAway: null
    });
    assert.equal(agedOpt.strategy, 'GERİ ÇEKİLME / SPREAD');

    // 4h annualization factor: Math.sqrt(252 * 2) => hv20(4h) / hv20(1d) ≈ sqrt(2)
    const hv1d = calcHistoricalVolatility(bars, 20, '1d');
    const hv4h = calcHistoricalVolatility(bars, 20, '4h');
    const ratio = hv4h / hv1d;
    assert.ok(ratio > 1.38 && ratio < 1.45, `4h/1d HV ratio should be ~sqrt(2) (1.414), got ${ratio}`);
});

test('Faz 5B (2): forecastEngine is independent of pattern/score/impact, enforces >=8y seasonality, and skips weekends on 1d', () => {
    const bars = makeDailyBars(320, 100);
    const basePlan = { dir: 'bull', entry: 120, sl: 112, tp1: 132, tp2: 144 };

    const fcBullContext = buildForecastReport({
        bars,
        timeframe: '1d',
        pat: { name: 'Yükselen Üçgen', breakoutDir: 'bull' },
        candle: { found: true, name: 'Boğa Yutan', postBreakoutWarning: false },
        plan: basePlan,
        totalScore: 94,
        btFeedback: { ready: true, winRate: 85, profitFactor: 3.1 },
        impactReport: { scoreDelta: 10 },
        benchStatus: { status: 'outperform' }
    });

    const fcBearContext = buildForecastReport({
        bars,
        timeframe: '1d',
        pat: { name: 'Alçalan Üçgen', breakoutDir: 'bear' },
        candle: { found: true, name: 'Ayı Yutan', postBreakoutWarning: false },
        plan: basePlan,
        totalScore: 38,
        btFeedback: { ready: true, winRate: 25, profitFactor: 0.4 },
        impactReport: { scoreDelta: -10 },
        benchStatus: { status: 'underperform' }
    });

    assert.equal(fcBullContext.ready, true);
    assert.equal(fcBearContext.ready, true);
    const hBull = fcBullContext.horizons[fcBullContext.bestHorizon];
    const hBear = fcBearContext.horizons[fcBearContext.bestHorizon];
    assert.equal(hBull.direction, hBear.direction, 'Forecast direction must not depend on pat.breakoutDir/totalScore/impactReport');
    assert.equal(hBull.upPct, hBear.upPct, 'Forecast upPct must be independent of pattern/score context');
    assert.equal(hBull.downPct, hBear.downPct, 'Forecast downPct must be independent of pattern/score context');
    assert.equal(fcBullContext.confidenceScore, fcBearContext.confidenceScore, 'Forecast confidenceScore must not double-count pat.breakoutDir');

    // < 8 years => seasonality inactive
    const bars6y = makeDailyBars(252 * 6, 100, 1514764800);
    const fc6y = buildForecastReport({ bars: bars6y, timeframe: '1d' });
    assert.equal(fc6y.seasonality.active, false, '< 8 years of data must keep seasonality inactive');
    assert.equal(fc6y.seasonality.tilt, 0, '< 8 years of data must have zero seasonality tilt');

    // 1d futureSeries skips Saturday (6) and Sunday (0)
    const fSeries = hBull.futureSeries;
    assert.ok(fSeries && Array.isArray(fSeries.median) && fSeries.median.length > 1);
    for (const pt of fSeries.median.slice(1)) {
        const day = new Date(pt.time * 1000).getUTCDay();
        assert.notEqual(day, 0, '1d projection must not land on Sunday');
        assert.notEqual(day, 6, '1d projection must not land on Saturday');
    }
});

test('Faz 5B (6): portfolioBacktest enforces maxPerSector, computes rolling12m, and adds methodology note to markdown', () => {
    const t0 = Date.UTC(2023, 0, 10) / 1000;
    const day = 86400;

    // 3 concurrent SMH trades (NVDA, AMD, AVGO) + 1 concurrent XLF trade (JPM)
    // Plus monthly trades spanning 18 months so rolling12m activates
    const entries = [
        {
            symbol: 'NVDA',
            backtest: {
                allTrades: [
                    { time: t0, exitTime: t0 + 20 * day, dir: 'bull', name: 'Üçgen', quality: 90, outcome: 'TP2', rVal: 2.0, runnerR: 2.2 },
                    ...Array.from({ length: 16 }, (_, m) => {
                        const et = Date.UTC(2023, m + 2, 5) / 1000;
                        return { time: et, exitTime: et + 10 * day, dir: 'bull', name: 'Üçgen', quality: 82, outcome: 'TP2', rVal: 1.5, runnerR: 1.8 };
                    })
                ]
            }
        },
        {
            symbol: 'AMD',
            backtest: {
                allTrades: [
                    { time: t0 + 1 * day, exitTime: t0 + 20 * day, dir: 'bull', name: 'Üçgen', quality: 88, outcome: 'TP2', rVal: 1.8, runnerR: 2.0 }
                ]
            }
        },
        {
            symbol: 'AVGO',
            backtest: {
                allTrades: [
                    { time: t0 + 2 * day, exitTime: t0 + 20 * day, dir: 'bull', name: 'Üçgen', quality: 85, outcome: 'TP2', rVal: 1.7, runnerR: 1.9 }
                ]
            }
        },
        {
            symbol: 'JPM',
            backtest: {
                allTrades: [
                    { time: t0 + 2 * day, exitTime: t0 + 20 * day, dir: 'bull', name: 'Üçgen', quality: 84, outcome: 'TP2', rVal: 1.4, runnerR: 1.6 }
                ]
            }
        }
    ];

    const sim = simulatePortfolioWalkForward(entries, {
        maxConcurrent: 10,
        maxPerSector: 2,
        includeTrades: true
    });

    assert.equal(sim.skippedBySectorCap, 1, '3rd concurrent SMH trade (AVGO) must be skipped when maxPerSector=2');
    assert.ok(sim.trades.some(t => t.symbol === 'JPM'), 'Concurrent JPM (XLF) trade must still be allowed');
    assert.equal(sim.rolling12m.ready, true, 'Multi-year span should produce rolling12m metrics');
    assert.ok(sim.rolling12m.totalWindows >= 6, `Expected >=6 rolling 12m windows, got ${sim.rolling12m.totalWindows}`);
    assert.equal(sim.rolling12m.positivePct, 100);

    const md = formatPortfolioReportMarkdown(sim, { universeLabel: 'S&P 500', timeframe: '1d' });
    assert.ok(md.includes('Metodoloji Notu') && md.includes('survivorship bias'), 'Markdown report must include honest methodology note');
});

test('Faz 5B (7): portfolioBacktest supports flexible regimeGate, minVolRatio, hybrid_c5 exit, rankByVolume & Buy-Hold benchmarkComparison', () => {
    const day = 86400;
    const tStart = Date.UTC(2024, 0, 2) / 1000;

    // 100 günlük yükselen SPY (100 -> 130, EMA50 üstü) + son 10 günde sert düşüş (EMA50 altı)
    const spyBars = Array.from({ length: 100 }, (_, i) => {
        const close = i < 90
            ? Number((100 + i * 0.35).toFixed(2))
            : Number((131 - (i - 89) * 3.2).toFixed(2));
        return { time: tStart + i * day, open: close, high: close * 1.01, low: close * 0.99, close, volume: 5_000_000 };
    });
    // VIX: ilk 75 gün ~16 (sakin), 75-84 arası 36 (panik >=30 ve EMA20 üstü), 85+ 18
    const vixBars = Array.from({ length: 100 }, (_, i) => {
        const close = (i >= 75 && i <= 84) ? 36 : 16;
        return { time: tStart + i * day, open: close, high: close, low: close, close, volume: 0 };
    });

    const spyTl = buildBenchmarkRegimeTimeline(spyBars);
    const vixTl = buildVixTimelineWithEma20(vixBars);

    const tGood1 = tStart + 60 * day; // SPY > EMA50, VIX 16 -> PASS
    const tGood2 = tStart + 65 * day; // SPY > EMA50, VIX 16 -> PASS
    const tPanicVix = tStart + 78 * day; // SPY > EMA50, VIX 36 (>30 & >EMA20) -> BLOCKED by flexible
    const tBearSpy = tStart + 96 * day; // SPY < EMA50 -> BLOCKED by flexible

    const entries = [
        {
            symbol: 'AAPL',
            benchSymbol: 'SPY',
            backtest: {
                allTrades: [
                    // Geçer: volRatio 1.8, hybridC5R = 3.2
                    { time: tGood1, exitTime: tGood1 + 4 * day, hybridC5ExitTime: tGood1 + 5 * day, dir: 'bull', name: 'Üçgen', quality: 80, volRatio: 1.8, outcome: 'TP2', rVal: 1.5, runnerR: 2.0, hybridC5R: 3.2 },
                    // Atlanır (düşük hacim): volRatio 0.9 < 1.2
                    { time: tGood2, exitTime: tGood2 + 4 * day, hybridC5ExitTime: tGood2 + 5 * day, dir: 'bull', name: 'Üçgen', quality: 92, volRatio: 0.9, outcome: 'TP2', rVal: 2.0, runnerR: 2.2, hybridC5R: 2.5 },
                    // Atlanır (Esnek Kalkan - VIX panik)
                    { time: tPanicVix, exitTime: tPanicVix + 4 * day, hybridC5ExitTime: tPanicVix + 5 * day, dir: 'bull', name: 'Üçgen', quality: 88, volRatio: 1.6, outcome: 'SL', rVal: -1.0, runnerR: -1.0, hybridC5R: -1.0 },
                    // Atlanır (Esnek Kalkan - SPY < EMA50)
                    { time: tBearSpy, exitTime: tBearSpy + 3 * day, hybridC5ExitTime: tBearSpy + 3 * day, dir: 'bull', name: 'Üçgen', quality: 85, volRatio: 1.9, outcome: 'SL', rVal: -1.0, runnerR: -1.0, hybridC5R: -1.0 }
                ]
            }
        },
        {
            symbol: 'MSFT',
            benchSymbol: 'SPY',
            backtest: {
                allTrades: [
                    // Aynı tGood1 barında AAPL'den daha yüksek kalite (95) ama daha düşük volRatio (1.3) -> rankByVolume=true & maxConcurrent=1 iken AAPL öne geçmeli
                    { time: tGood1, exitTime: tGood1 + 4 * day, hybridC5ExitTime: tGood1 + 5 * day, dir: 'bull', name: 'Bayrak', quality: 95, volRatio: 1.3, outcome: 'TP2', rVal: 1.2, runnerR: 1.4, hybridC5R: 1.6 },
                    // tGood2 + 2 gün sonra ikinci geçerli işlem (eğri ve benchmark için >=2 işlem)
                    { time: tGood2 + 2 * day, exitTime: tGood2 + 12 * day, hybridC5ExitTime: tGood2 + 12 * day, dir: 'bull', name: 'Bayrak', quality: 84, volRatio: 1.7, outcome: 'TP2', rVal: 1.6, runnerR: 2.1, hybridC5R: 2.8 }
                ]
            }
        }
    ];

    const sim = simulatePortfolioWalkForward(entries, {
        initialCapital: 10000,
        riskPct: 2.0,
        maxConcurrent: 1,
        regimeGate: 'flexible',
        minVolRatio: 1.2,
        exitMode: 'hybrid_c5',
        rankByVolume: true,
        benchmarkTimelines: { SPY: spyTl },
        vixTimeline: vixTl,
        includeTrades: true
    });

    assert.equal(sim.skippedByVolume, 1, 'Trade with volRatio 0.9 must be skipped when minVolRatio=1.2');
    assert.equal(sim.skippedByRegime, 2, 'VIX panic & SPY<EMA50 trades must be skipped by flexible regimeGate');
    assert.equal(sim.takenTrades, 2, '2 valid trades should be taken');
    assert.equal(sim.trades[0].symbol, 'AAPL', 'rankByVolume=true must prioritize AAPL (volRatio 1.8) over MSFT (volRatio 1.3) on same bar');
    assert.equal(sim.trades[0].pnlR, 3.2, 'exitMode hybrid_c5 must use hybridC5R');
    assert.equal(sim.trades[1].pnlR, 2.8, '2nd trade must also use hybridC5R');

    // Buy & Hold Benchmark Comparison
    const bc = sim.benchmarkComparison;
    assert.ok(bc && bc.ready, 'benchmarkComparison must be ready');
    assert.equal(bc.symbol, 'SPY');
    assert.ok(bc.returnPct > 0, `SPY Buy-Hold return should be positive, got ${bc.returnPct}`);
    assert.ok(Number.isFinite(bc.maxDrawdownPct) && bc.maxDrawdownPct >= 0);
    assert.equal(bc.alphaPct, Number((sim.totalReturnPct - bc.returnPct).toFixed(1)));
    assert.equal(bc.beatBenchmark, bc.alphaPct > 0);
    assert.ok(Array.isArray(bc.curve) && bc.curve.length >= 2);

    // Markdown report contains Buy & Hold comparison row
    const md = formatPortfolioReportMarkdown(sim, { universeLabel: 'US Test', timeframe: '4h' });
    assert.ok(md.includes('📊 Endeks Al-Tut Kıyaslaması (SPY)'), 'Markdown must include Buy & Hold comparison line');
    assert.ok(md.includes('4H C5 Hibrit'), 'Markdown must label hybrid_c5 exit mode');

    // SVG chart includes dashed benchmark polyline
    const svg = buildPortfolioSvgChart(sim.curve, sim.config.initialCapital, bc.curve);
    assert.ok(svg.includes('stroke="#94a3b8"') && svg.includes('stroke-dasharray="4 3"'), 'SVG chart must draw dashed benchmark polyline');
});
