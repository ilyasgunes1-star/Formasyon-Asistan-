import test from 'node:test';
import assert from 'node:assert/strict';

import {
    LIVE_TIMEFRAMES,
    TF_PRIORITY,
    DEFAULT_LONG_ONLY,
    MIN_BREAKOUT_VOL_RATIO,
    TF_STRATEGY_RULES,
    PORTFOLIO_PROFILES,
    isLiveTimeframe,
    normalizeLiveTimeframe,
    getTfStrategyRule,
    getPortfolioProfile,
    calcBreakoutVolRatio
} from '../js/strategyConfig.js';
import { parseYahooJson, resampleBars } from '../js/dataService.js';
import { calcATR, calcVolumeProfileAndVWAP } from '../js/indicators.js';
import { classifyAsset, scoreHeadline, buildImpactReport } from '../js/impactEngine.js';
import {
    resolveStockSectorEtf,
    rankUsSectors,
    getStockSectorBadgeInfo,
    isSectorBreadthBullish
} from '../js/sectorRotation.js';
import { buildTradePlan, calcJournalSummary } from '../js/tradePlanAndBacktest.js';
import { applyFaz4LiveRadarFilter } from '../js/radarUniverses.js';

test('Phase 5A (1): strategyConfig freezes Faz 4 rules (1w/1d/4h, no 1h, Long-only, C2/C4/C5, P1/P2)', () => {
    assert.deepEqual(LIVE_TIMEFRAMES, ['1w', '1d', '4h']);
    assert.equal(isLiveTimeframe('1h'), false);
    assert.equal(normalizeLiveTimeframe('1h'), '1d');
    assert.equal(TF_PRIORITY['1w'], 3);
    assert.equal(TF_PRIORITY['1d'], 2);
    assert.equal(TF_PRIORITY['4h'], 1);
    assert.equal(DEFAULT_LONG_ONLY, true);
    assert.equal(MIN_BREAKOUT_VOL_RATIO, 1.2);

    const r1w = getTfStrategyRule('1w');
    assert.equal(r1w.code, 'C4');
    assert.equal(r1w.sectorBreadthShield, true);
    assert.equal(r1w.rankByVolume, true);

    const r1d = getTfStrategyRule('1d');
    assert.equal(r1d.code, 'C2');
    assert.equal(r1d.sectorBreadthShield, false);
    assert.equal(r1d.rankByVolume, false);

    const r4hBase = getTfStrategyRule('4h', { hybridExit4h: false });
    assert.equal(r4hBase.activeCode, 'C4');
    assert.equal(r4hBase.hybridExitMode, false);
    const r4hHyb = getTfStrategyRule('4h', { hybridExit4h: true });
    assert.equal(r4hHyb.activeCode, 'C5');
    assert.equal(r4hHyb.hybridExitMode, true);

    const p1 = getPortfolioProfile('P1_BALANCED');
    const p2 = getPortfolioProfile('P2_GROWTH');
    assert.equal(p1.maxTotalSlots, 12);
    assert.equal(p1.riskPctByTf['1w'], 0.85);
    assert.equal(p2.riskPctByTf['1w'], 1.25);
    assert.equal(p2.riskPctByTf['1d'], 1.0);
    assert.equal(p2.maxPerSymbol, 1);

    // Zero-lookahead breakout volRatio
    const vBars = Array.from({ length: 25 }, (_, i) => ({
        time: 1700000000 + i * 86400,
        open: 100, high: 101, low: 99, close: 100.5,
        volume: i === 20 ? 2000 : (i > 20 ? 999999 : 1000)
    }));
    const vr = calcBreakoutVolRatio(vBars, 20, 20);
    assert.equal(vr.ready, true);
    assert.ok(vr.volRatio > 1.8 && vr.volRatio < 2.0, 'Future bars after signalIdx must not leak into SMA20');
    assert.equal(vr.passesMinRatio, true);
});

test('Phase 5A (3): dataService adjclose OHLC adjustment & US regular-session 4H resampling', () => {
    const n = 25;
    const ts = Array.from({ length: n }, (_, i) => 1700000000 + i * 86400);
    const mockYahoo = {
        chart: {
            result: [{
                meta: { dataGranularity: '1d' },
                timestamp: ts,
                indicators: {
                    quote: [{
                        open: Array(n).fill(200),
                        high: Array(n).fill(210),
                        low: Array(n).fill(190),
                        close: Array(n).fill(200),
                        volume: Array(n).fill(100000)
                    }],
                    adjclose: [{
                        // Bar 0..23 have 2:1 split (adjclose=100 vs close=200 => ratio 0.5)
                        // Bar 24 has abnormal ratio 0.01 (outside 0.05..20 => keep raw 200)
                        adjclose: ts.map((_, i) => (i === n - 1 ? 2 : 100))
                    }]
                }
            }]
        }
    };
    const parsed = parseYahooJson(mockYahoo, 100, { tf: '1d' });
    assert.equal(parsed[0].open, 100);
    assert.equal(parsed[0].high, 105);
    assert.equal(parsed[0].low, 95);
    assert.equal(parsed[0].close, 100);
    assert.equal(parsed[n - 1].close, 200, 'Abnormal adjclose ratio outside 0.05..20 must preserve raw OHLC');

    // US Equity 4H session alignment (EDT: 2024-07-15, UTC-4 -> 09:30 ET = 13:30 UTC)
    const dayStartUtc = Date.UTC(2024, 6, 15, 13, 30, 0) / 1000; // 09:30 EDT
    const hourlyUs = [0, 1, 2, 3, 4, 5, 6].map(h => ({
        time: dayStartUtc + h * 3600,
        open: 100 + h,
        high: 102 + h,
        low: 99 + h,
        close: 101 + h,
        volume: 1000
    }));
    const resampledUs = resampleBars(hourlyUs, 4, { symbol: 'NVDA' });
    assert.equal(resampledUs.length, 2, 'US 6.5h regular session splits into exactly 2 clean blocks');
    assert.equal(resampledUs[0].volume, 4000, 'Morning block (09:30-13:30 ET) merges 4 hourly bars');
    assert.equal(resampledUs[1].volume, 3000, 'Afternoon block (13:30-16:00 ET) merges 3 hourly bars');
    assert.equal(resampledUs[1].isPartial, undefined, 'Closed 3-bar afternoon block must NOT be flagged isPartial');

    // Still-open afternoon block (only 2 bars: 13:30, 14:30) SHOULD be isPartial
    const partialUs = resampleBars(hourlyUs.slice(0, 6), 4, { symbol: 'NVDA' });
    assert.equal(partialUs[1].isPartial, true);
});

test('Phase 5A (4): indicators Anchored VWAP returns YTD or major pivot label', () => {
    const jan2025 = Date.UTC(2025, 0, 2) / 1000;
    const dailyBars = Array.from({ length: 40 }, (_, i) => ({
        time: jan2025 + i * 86400,
        open: 100 + i * 0.5,
        high: 102 + i * 0.5,
        low: 99 + i * 0.5,
        close: 101 + i * 0.5,
        volume: 50000
    }));
    const vpYtd = calcVolumeProfileAndVWAP(dailyBars, 120, 24, { tf: '1d' });
    assert.equal(vpYtd.hasVolume, true);
    assert.ok(vpYtd.vwapAnchorLabel.includes('YTD 2025'), `Expected YTD label, got: ${vpYtd.vwapAnchorLabel}`);

    // Early January (<15 YTD bars) falls back to major pivot
    const dec2024 = Date.UTC(2024, 11, 1) / 1000;
    const earlyJanBars = Array.from({ length: 36 }, (_, i) => ({
        time: dec2024 + i * 86400,
        open: 100, high: 102, low: i === 15 ? 90 : 99, close: 100.5, volume: 50000
    }));
    const vpPivot = calcVolumeProfileAndVWAP(earlyJanBars, 120, 24, { tf: '1d' });
    assert.ok(vpPivot.vwapAnchorLabel.includes('Majör'), `Expected major pivot label when YTD < 15, got: ${vpPivot.vwapAnchorLabel}`);
});

test('Phase 5A (6): impactEngine vixHigh floor, INDEX_ETFS, ^TNX sector sensitivity, and 0.5x question damper', () => {
    assert.equal(classifyAsset('SMH').assetClass, 'fx_index');
    assert.equal(classifyAsset('TLT').assetClass, 'fx_index');
    assert.equal(classifyAsset('IBIT').assetClass, 'fx_index');

    // VIX=14 +20% jump must NOT trigger vixHigh (floor >= 18)
    const lowVixJump = buildImpactReport({
        symbol: 'AAPL',
        dir: 'bull',
        macroMap: { vix: { key: 'vix', label: 'VIX', lastClose: 14.5, chg5: 20, chg20: 10, trend: 'UP' } }
    });
    const vixFactorLow = lowVixJump.factors.find(f => f.id === 'macro_vix');
    assert.notEqual(vixFactorLow.polarity, 'negative', 'VIX 14.5 with +20% jump is still calm, not vixHigh');

    // VIX=19 +16% jump MUST trigger vixHigh
    const highVixJump = buildImpactReport({
        symbol: 'AAPL',
        dir: 'bull',
        macroMap: { vix: { key: 'vix', label: 'VIX', lastClose: 19.0, chg5: 16, chg20: 12, trend: 'UP' } }
    });
    const vixFactorHigh = highVixJump.factors.find(f => f.id === 'macro_vix');
    assert.equal(vixFactorHigh.polarity, 'negative');

    // ^TNX rising: JPM (XLF) & XOM (XLE) are NOT penalized; AAPL (XLK) IS penalized
    const tnxUpMacro = { tnx: { key: 'tnx', label: '10Y', lastClose: 4.65, chg5: 4.5, chg20: 6.0, trend: 'UP' } };
    const jpmRep = buildImpactReport({ symbol: 'JPM', dir: 'bull', macroMap: tnxUpMacro });
    const aaplRep = buildImpactReport({ symbol: 'AAPL', dir: 'bull', macroMap: tnxUpMacro });
    const jpmTnx = jpmRep.factors.find(f => f.id === 'macro_tnx');
    const aaplTnx = aaplRep.factors.find(f => f.id === 'macro_tnx');
    assert.ok(jpmTnx.points >= 0, 'XLF bank should not be penalized by rising yields');
    assert.equal(aaplTnx.points, -1, 'XLK growth stock should be penalized by rising yields');

    // Question / speculative headline 0.5x damper
    const now = 1750000000;
    const factual = scoreHeadline({ title: 'NVDA beats earnings expectations', publishedAt: now - 3600 }, 'bull', now);
    const question = scoreHeadline({ title: 'Could NVDA beats earnings expectations?', publishedAt: now - 3600 }, 'bull', now);
    assert.equal(question.speculativeDamped, true);
    assert.equal(Number((factual.weightedPoints * 0.5).toFixed(2)), question.weightedPoints);
});

test('Phase 5A (7): sectorRotation cleanup, dir-aware badge, and dynamic breadth shield', () => {
    assert.equal(resolveStockSectorEtf('UBER'), 'XLI');
    assert.equal(resolveStockSectorEtf('ADP'), 'XLI');
    assert.equal(resolveStockSectorEtf('PAYX'), 'XLI');
    assert.equal(resolveStockSectorEtf('MSTR'), null);
    assert.equal(resolveStockSectorEtf('MARA'), null);
    assert.equal(resolveStockSectorEtf('GLD'), null);
    assert.equal(resolveStockSectorEtf('GDX'), null);

    // Build mock sectorReport
    const makeBars = (start, step) => Array.from({ length: 70 }, (_, i) => ({
        time: 1700000000 + i * 86400,
        open: start + i * step, high: start + i * step + 1, low: start + i * step - 1, close: start + i * step, volume: 1000
    }));
    const spyBars = makeBars(100, 0.2);
    const report = rankUsSectors({
        SMH: makeBars(100, 0.8),
        XLK: makeBars(100, 0.6),
        XLI: makeBars(100, 0.5),
        XLF: makeBars(100, 0.2),
        XLE: makeBars(100, -0.4),
        XLU: makeBars(100, -0.5)
    }, spyBars);
    const bearLeader = getStockSectorBadgeInfo('NVDA', report, '', 'bear');
    const bearLaggard = getStockSectorBadgeInfo('XOM', report, '', 'bear');
    assert.equal(bearLeader.tone, 'rose', 'Shorting in leader sector must warn (rose)');
    assert.equal(bearLaggard.tone, 'emerald', 'Shorting in lagging sector must support (emerald)');

    const passBreadth = isSectorBreadthBullish('NVDA', report, { breadthMap: { SMH: { total: 10, above: 7, above50Pct: 70 } } });
    const failBreadth = isSectorBreadthBullish('NVDA', report, { breadthMap: { SMH: { total: 10, above: 5, above50Pct: 50 } } });
    assert.equal(passBreadth.pass, true);
    assert.equal(failBreadth.pass, false, 'Breadth must be strictly > 50%');
});

test('Phase 5A (8): calcJournalSummary open/realized R split, buildTradePlan volRatio/4H hybrid, and Faz 4 live radar filter', () => {
    const summary = calcJournalSummary([
        { status: 'TP2', realizedR: 2.5 },
        { status: 'SL', realizedR: -1.0 },
        { status: 'TP1', liveR: 1.4 },
        { status: 'OPEN', liveR: 0.3 }
    ]);
    assert.equal(summary.netR, 1.5, 'Realized netR must NOT include open TP1 liveR');
    assert.equal(summary.realizedNetR, 1.5);
    assert.equal(summary.openUnrealizedR, 1.7);

    // buildTradePlan volRatio + 4H hybridExit
    const baseTime = 1730000000;
    const bars = Array.from({ length: 30 }, (_, i) => ({
        time: baseTime + i * 14400,
        open: 100, high: 102, low: 99, close: i === 28 ? 105 : 100.5,
        volume: i === 28 ? 2500 : 1000
    }));
    const atrArr = calcATR(bars, 14);
    const pat = {
        breakoutIdx: 28,
        breakoutDir: 'bull',
        u1: { idx: 5, price: 102 }, u2: { idx: 20, price: 102 },
        l1: { idx: 6, price: 99 }, l2: { idx: 21, price: 99 },
        initRes: 102, initSup: 99, curRes: 102, curSup: 99
    };
    const plan4h = buildTradePlan({ bars, pat, dir: 'bull', atrArr, lastAtr: atrArr[29], tf: '4h', hybridExitMode: true });
    assert.ok(plan4h.volRatio >= 1.2);
    assert.equal(plan4h.volRatioPasses, true);
    assert.ok(plan4h.hybridExit && plan4h.hybridExit.enabled === true);
    assert.equal(plan4h.hybridExit.partialR, 2);
    assert.equal(plan4h.hybridExit.partialPct, 0.40);
    assert.equal(plan4h.hybridExit.runnerPct, 0.60);

    // Faz 4 live radar filter: Long-only, volRatio >= 1.2, 1W breadth+volRatio sort, 1D no breadth block
    const mockItems = [
        { symbol: 'NVDA', dir: 'bull', pat: { name: 'Üçgen' }, hasBreakout: true, volRatio: 1.5, aboveEma50: true, plan: { rr2: 2.2, priceStatus: { code: 'entry_zone' } } },
        { symbol: 'AVGO', dir: 'bull', pat: { name: 'Üçgen' }, hasBreakout: true, volRatio: 2.4, aboveEma50: true, plan: { rr2: 2.0, priceStatus: { code: 'entry_zone' } } },
        { symbol: 'XOM',  dir: 'bull', pat: { name: 'Üçgen' }, hasBreakout: true, volRatio: 1.9, aboveEma50: false, plan: { rr2: 2.5, priceStatus: { code: 'entry_zone' } } },
        { symbol: 'CVX',  dir: 'bull', pat: { name: 'Üçgen' }, hasBreakout: false, volRatio: 0.9, aboveEma50: false, plan: { rr2: 1.2, priceStatus: { code: 'entry_zone' } } },
        { symbol: 'AMD',  dir: 'bull', pat: { name: 'Üçgen' }, hasBreakout: true, volRatio: 0.95, aboveEma50: true, plan: { rr2: 2.1, priceStatus: { code: 'entry_zone' } } },
        { symbol: 'TSLA', dir: 'bear', pat: { name: 'Üçgen' }, hasBreakout: true, volRatio: 2.1, aboveEma50: false, plan: { rr2: 2.3, priceStatus: { code: 'entry_zone' } } }
    ];
    const res1w = applyFaz4LiveRadarFilter(mockItems, { tf: '1w' });
    // TSLA excluded (bear), AMD excluded (volRatio < 1.2), XOM excluded (XLE breadth 0% <= 50%)
    // Remaining: AVGO (2.4) ranked above NVDA (1.5) by volRatio!
    assert.deepEqual(res1w.items.map(x => x.symbol), ['AVGO', 'NVDA']);

    const res1d = applyFaz4LiveRadarFilter(mockItems, { tf: '1d' });
    // 1D (C2) has NO sector breadth block, so XOM is included alongside AVGO & NVDA!
    assert.equal(res1d.items.some(x => x.symbol === 'XOM'), true);
    assert.equal(res1d.items.some(x => x.symbol === 'TSLA'), false);
    assert.equal(res1d.items.some(x => x.symbol === 'AMD'), false);
});
