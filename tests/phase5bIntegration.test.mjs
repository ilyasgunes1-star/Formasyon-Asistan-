import test from 'node:test';
import assert from 'node:assert/strict';

import { buildOptionsContractPlan, calcHistoricalVolatility } from '../js/optionsPlanner.js?v=20261207o1';
import { buildForecastReport } from '../js/forecastEngine.js?v=20261207o1';
import { buildAnalystContext } from '../js/aiAnalyst.js?v=20261207o1';
import {
    buildCommitteeContext,
    buildDeterministicCommitteeReport,
    buildSpecialistPrompts,
    buildJudgePrompt
} from '../js/agentCommittee.js?v=20261207s1';
import {
    AGENT_MACRO_SPECS,
    analyzeRadarConcentration,
    scanHeadlineRisks,
    buildRadarAgentPrompts
} from '../js/radarAgent.js?v=20261207o1';
import {
    computeSelfAuditReport,
    buildCommitteeReliabilityBrief
} from '../js/selfAuditAgent.js?v=20261207o1';
import {
    simulatePortfolioWalkForward,
    formatPortfolioReportMarkdown
} from '../js/portfolioBacktest.js?v=20261207r1';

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

test('Faz 5B (3): agentCommittee triggers killSwitch via capCodes, uses compact JSON, and includes Judge rules', () => {
    const analystCtx = buildAnalystContext({
        symbol: 'AAPL',
        timeframe: '1d',
        bars: makeDailyBars(60, 195),
        analysis: {
            pat: { name: 'Fincan Kulp', breakoutDir: 'bull', breakoutAge: 1, quality: 82 },
            plan: { dir: 'bull', entry: 200, sl: 192, tp1: 214, tp2: 228, rr1: 1.75, rr2: 3.5 },
            totalScore: 65,
            capReasons: ['Özel not'],
            capCodes: ['EARNINGS_GAP']
        }
    });
    assert.deepEqual(analystCtx.scores.capCodes, ['EARNINGS_GAP']);

    const commCtx = buildCommitteeContext({
        analystContext: analystCtx,
        bars: makeDailyBars(60, 195)
    });
    assert.deepEqual(commCtx.signalSummary.capCodes, ['EARNINGS_GAP']);

    const detReport = buildDeterministicCommitteeReport(commCtx);
    assert.equal(detReport.devil.killSwitch, true, 'EARNINGS_GAP capCode must trigger killSwitch regardless of Turkish text');
    assert.equal(detReport.judge.verdict, 'PAS GEÇ');

    const specPrompts = buildSpecialistPrompts(commCtx);
    assert.equal(specPrompts.technical.userPrompt.includes('\n  "'), false, 'Specialist prompt JSON must be compact');

    const judgePrompt = buildJudgePrompt(commCtx, detReport);
    assert.equal(judgePrompt.userPrompt.includes('\n  "'), false, 'Judge prompt JSON must be compact');
    assert.ok(judgePrompt.systemPrompt.includes('consensusSummary'), 'Judge prompt must require explicit override reasoning in consensusSummary');
    assert.ok(judgePrompt.systemPrompt.includes('21 DTE'), 'Judge prompt must relax Supertrend (10,3) in favor of options exit plan when options active');
});

test('Faz 5B (4): radarAgent uses US sector ETFs, delegates headline scoring, monitors QQQ/^TNX, and omits stale hardcoded stats', () => {
    const diversified = [
        { symbol: 'NVDA', dir: 'bull' },
        { symbol: 'JPM', dir: 'bull' },
        { symbol: 'XOM', dir: 'bull' },
        { symbol: 'LLY', dir: 'bull' },
        { symbol: 'CAT', dir: 'bull' }
    ];
    const divConc = analyzeRadarConcentration(diversified);
    assert.equal(divConc.warnings.some(w => w.includes('Yoğunlaşma uyarısı')), false, '5 US stocks across 5 distinct sectors must not trigger sector concentration warning');

    const smhHeavy = [
        { symbol: 'NVDA', dir: 'bull' },
        { symbol: 'AMD', dir: 'bull' },
        { symbol: 'AVGO', dir: 'bull' },
        { symbol: 'MU', dir: 'bull' },
        { symbol: 'JPM', dir: 'bull' }
    ];
    const smhConc = analyzeRadarConcentration(smhHeavy);
    const smhWarn = smhConc.warnings.find(w => w.includes('Yoğunlaşma uyarısı'));
    assert.ok(smhWarn, '4 SMH stocks out of 5 must trigger sector concentration warning');
    assert.ok(smhWarn.includes('SMH') || smhWarn.includes('Yarı İletkenler'));

    const newsScan = scanHeadlineRisks([{ title: 'SEC drops investigation into company after review' }]);
    assert.equal(newsScan.negativeCount, 0, '"SEC drops investigation" must not be scored as negative');

    const macroSyms = AGENT_MACRO_SPECS.map(m => m.symbol);
    assert.ok(macroSyms.includes('QQQ'), 'AGENT_MACRO_SPECS must include QQQ');
    assert.ok(macroSyms.includes('^TNX'), 'AGENT_MACRO_SPECS must include ^TNX');

    const prompts = buildRadarAgentPrompts({
        universeLabel: 'S&P 500',
        timeframe: '1d',
        candidates: [{
            symbol: 'NVDA',
            dir: 'bull',
            totalScore: 86,
            pat: { name: 'Üçgen' },
            price: 130,
            plan: { entry: 130, sl: 122, tp1: 146, tp2: 162, rr1: 2.0, rr2: 4.0 },
            statusText: 'Taze Kırılım',
            sectorBadge: { fullBadge: 'SMH Lider' },
            optionsPlan: { strategy: 'LONG CALL', dteLabel: '30–45 DTE', pricingLabel: 'Ucuz Prim' }
        }],
        macroSnapshot: {
            qqq: { label: 'Nasdaq-100 (QQQ)', lastClose: 510.2, chg5: 1.2 },
            tnx: { label: 'ABD 10Y Tahvil Faizi', lastClose: 4.15, chg5: -0.8 }
        },
        concentration: divConc,
        intelMap: {}
    });

    assert.ok(prompts.userPrompt.includes('QQQ') && prompts.userPrompt.includes('10Y'), 'Prompt must include QQQ and ^TNX macro context');
    assert.ok(prompts.userPrompt.includes('SMH Lider') && prompts.userPrompt.includes('LONG CALL'), 'Prompt must include candidate sectorBadge and optionsPlan');
    for (const stale of ['PF 2.43', 'PF 0.98', '4.600 piyasa', '~3 katına çıkarır', '10.000 Monte Carlo']) {
        assert.equal(prompts.systemPrompt.includes(stale), false, `System prompt must not contain stale stat: ${stale}`);
    }
});

test('Faz 5B (5): selfAuditAgent separates AI vs deterministic committee records and gates reliability brief on real AI count', () => {
    const makeClosedCommRec = (i, mode) => ({
        id: `rec_${mode}_${i}`,
        symbol: `SYM${i}`,
        tf: '1d',
        dir: 'bull',
        patName: 'Üçgen',
        score: 80,
        isShadow: false,
        status: i % 3 === 0 ? 'SL' : 'TP2',
        realizedR: i % 3 === 0 ? -1.0 : 2.1,
        runnerR: i % 3 === 0 ? -1.0 : 2.5,
        signalBarTime: 1700000000 + i * 86400,
        committee: {
            mode,
            verdict: i % 4 === 0 ? 'PAS GEÇ' : 'GİR',
            conviction: 'YÜKSEK',
            riskMult: 1.0,
            techStance: 'GÜÇLÜ',
            macroStance: 'DESTEKLİYOR',
            devilRisk: 'DÜŞÜK',
            killSwitch: false
        }
    });

    // 20 deterministic records -> brief must remain ready: false
    const detRecords = Array.from({ length: 20 }, (_, i) => makeClosedCommRec(i, 'deterministic'));
    const detReport = computeSelfAuditReport(detRecords);
    assert.equal(detReport.committeeAudit.deterministicClosedCount, 20);
    assert.equal(detReport.committeeAudit.aiClosedCount, 0);
    const detBrief = buildCommitteeReliabilityBrief(detReport);
    assert.equal(detBrief.ready, false, '20 deterministic records must NOT mark reliability brief as ready');

    // 15 real AI records -> brief becomes ready: true
    const aiRecords = Array.from({ length: 15 }, (_, i) => makeClosedCommRec(i, i % 5 === 0 ? 'partial_ai' : 'ai'));
    const aiReport = computeSelfAuditReport([...detRecords, ...aiRecords]);
    assert.equal(aiReport.committeeAudit.aiClosedCount, 15);
    assert.equal(aiReport.committeeAudit.deterministicClosedCount, 20);
    const aiBrief = buildCommitteeReliabilityBrief(aiReport);
    assert.equal(aiBrief.ready, true, '15+ real AI records should mark reliability brief as ready');
    assert.equal(aiBrief.aiClosedCount, 15);
    assert.ok(aiBrief.summaryLines.length > 0);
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
