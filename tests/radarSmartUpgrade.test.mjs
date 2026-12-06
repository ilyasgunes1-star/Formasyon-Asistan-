import test from 'node:test';
import assert from 'node:assert/strict';

import {
    calcRadarSmartPriority,
    filterAndSortRadarResults,
    buildRadarBatchChatPrompt
} from '../js/radarUniverses.js';
import {
    selectAgentCandidates,
    buildRadarAgentPrompts,
    buildDeterministicFallbackBrief
} from '../js/radarAgent.js';
import { aggregateBatchBacktest } from '../js/tradePlanAndBacktest.js';

const runner = activeStop => ({ method: 'Supertrend (10, 3)', ready: true, activeStop, aboveBreakeven: false, lockedR: 0 });

const mk = (symbol, { score = 90, rr2 = 2.0, tp1 = 50, sl = 40, retest = false, extra = {} } = {}) => ({
    symbol,
    error: null,
    pat: { name: 'Yükselen Üçgen' },
    dir: 'bull',
    price: 100,
    totalScore: score,
    hasBreakout: true,
    statusCode: 'entry_retest',
    retestConfirmed: retest,
    forecastGrade: 'B',
    forecastDir: 'bull',
    forecastTp1Pct: tp1,
    forecastSlPct: sl,
    plan: { lowRR: false, rr1: 1.2, rr2, entry: 100, sl: 95, tp1: 106, tp2: 112, trailingRunner: runner(97.5) },
    ...extra
});

test('Radar Smart (1): calcRadarSmartPriority favors high R:R + positive TP1−SL edge over a saturated raw score', () => {
    const saturated = mk('SAT', { score: 100, rr2: 1.6, tp1: 42, sl: 48 });
    const clean = mk('CLEAN', { score: 84, rr2: 3.2, tp1: 62, sl: 28, retest: true });
    assert.ok(calcRadarSmartPriority(clean) > calcRadarSmartPriority(saturated));
    assert.equal(calcRadarSmartPriority({ error: 'x' }), -9999);
    assert.equal(calcRadarSmartPriority(null), -9999);
});

test('Radar Smart (2): R:R is capped at 4.5 and MC edge is clamped to [-15, +35]', () => {
    const a = mk('A', { rr2: 4.5, tp1: 80, sl: 10 });
    const b = mk('B', { rr2: 9.0, tp1: 95, sl: 5 });
    assert.equal(calcRadarSmartPriority(a), calcRadarSmartPriority(b));
});

test('Radar Smart (3): filterAndSortRadarResults supports smart and mcEdge sort modes (score stays default)', () => {
    const items = [
        mk('SAT', { score: 100, rr2: 1.6, tp1: 42, sl: 48 }),
        mk('CLEAN', { score: 84, rr2: 3.2, tp1: 62, sl: 28, retest: true }),
        mk('MID', { score: 92, rr2: 2.2, tp1: 55, sl: 35 })
    ];
    assert.deepEqual(filterAndSortRadarResults(items).map(x => x.symbol), ['SAT', 'MID', 'CLEAN']);
    assert.deepEqual(filterAndSortRadarResults(items, { sortBy: 'smart' }).map(x => x.symbol), ['CLEAN', 'MID', 'SAT']);
    assert.deepEqual(filterAndSortRadarResults(items, { sortBy: 'mcEdge' }).map(x => x.symbol), ['CLEAN', 'MID', 'SAT']);
});

test('Radar Smart (4): batch chat prompt includes the Supertrend (10, 3) trailing stop for the remaining 50%', () => {
    const txt = buildRadarBatchChatPrompt([mk('NVDA', { tp1: 60, sl: 30 })], { universeLabel: 'Nasdaq 100', timeframe: '1D' });
    assert.match(txt, /Supertrend 10, 3/);
    assert.match(txt, /NVDA/);
});

test('Radar Agent Yalın-5 (5): forecastConflict / isOverextended no longer force PAS GEÇ, mcStopRiskHigh does', () => {
    const legacyFlags = mk('LEGACY', { score: 88, rr2: 2.6, tp1: 60, sl: 30, extra: { forecastConflict: true, isOverextended: true, pocWallBlocked: true } });
    const stopRisk = mk('STOPRISK', { score: 95, rr2: 2.8, tp1: 60, sl: 30, extra: { mcStopRiskHigh: true } });
    const brief = buildDeterministicFallbackBrief({ candidates: [legacyFlags, stopRisk] });
    const bySym = Object.fromEntries(brief.rankings.map(r => [r.symbol, r]));
    assert.equal(bySym.LEGACY.verdict, 'GİR');
    assert.equal(bySym.STOPRISK.verdict, 'PAS GEÇ');
    assert.equal(brief.rankings[0].symbol, 'LEGACY');
    assert.match(brief.topPick.entryNote, /ST Takip/);
});

test('Radar Agent Yalın-5 (6): candidates rank by smart priority inside a tier and prompts mention Supertrend', () => {
    const items = [
        mk('HIGHSCORE', { score: 99, rr2: 1.7, tp1: 45, sl: 44, extra: { forecastGrade: 'C' } }),
        mk('BESTRR', { score: 80, rr2: 3.4, tp1: 64, sl: 26, extra: { forecastGrade: 'C' } })
    ];
    const picked = selectAgentCandidates(items, { maxCandidates: 5 });
    assert.deepEqual(picked.map(x => x.symbol), ['BESTRR', 'HIGHSCORE']);

    const { systemPrompt, userPrompt } = buildRadarAgentPrompts({ candidates: picked });
    assert.match(systemPrompt, /Supertrend \(10, 3\)/);
    assert.match(userPrompt, /Supertrend 10, 3/);
    assert.doesNotMatch(userPrompt, /Aşırı Uzama|POC Duvarı/);
});

test('Batch Backtest Runner (7): aggregateBatchBacktest reports Supertrend runner Net R, PF and expectancy', () => {
    const entries = [
        {
            symbol: 'AAA',
            error: null,
            backtest: {
                allTrades: [
                    { time: 100, dir: 'bull', conceptKey: 'asc_triangle', name: 'Yükselen Üçgen', outcome: 'TP2', rVal: 2.0, runnerR: 3.0 },
                    { time: 200, dir: 'bull', conceptKey: 'asc_triangle', name: 'Yükselen Üçgen', outcome: 'TP1', rVal: 1.0, runnerR: 0.5 },
                    { time: 300, dir: 'bear', conceptKey: 'desc_triangle', name: 'Alçalan Üçgen', outcome: 'SL', rVal: -1.0, runnerR: -1.0 },
                    { time: 400, dir: 'bull', conceptKey: 'bull_flag', name: 'Boğa Bayrağı', outcome: 'OPEN', rVal: 0, runnerR: 0 }
                ]
            }
        },
        {
            symbol: 'OLD',
            error: null,
            backtest: {
                allTrades: [
                    // runnerR yoksa sabit rVal kullanılır (geriye dönük uyumluluk)
                    { time: 500, dir: 'bull', conceptKey: 'bull_flag', name: 'Boğa Bayrağı', outcome: 'SL', rVal: -1.0 }
                ]
            }
        }
    ];
    const agg = aggregateBatchBacktest(entries);
    assert.equal(agg.closed, 4);
    assert.equal(agg.netR, 1.0);           // 2 + 1 - 1 - 1
    assert.equal(agg.runnerNetR, 1.5);     // 3 + 0.5 - 1 - 1
    assert.equal(agg.runnerProfitFactor, 1.75); // 3.5 / 2
    assert.equal(agg.runnerExpectancyR, 0.38);  // 1.5 / 4 = 0.375 -> 0.38
});

test('Batch Backtest Runner (8): empty input returns zeroed runner metrics', () => {
    const agg = aggregateBatchBacktest([]);
    assert.equal(agg.runnerNetR, 0);
    assert.equal(agg.runnerProfitFactor, 0);
});
