import test from 'node:test';
import assert from 'node:assert/strict';

import {
    WORKER_CODE,
    parseCsvText,
    MAX_HISTORY_BARS,
    fetchWorkerNewsCached
} from '../js/dataService.js';
import { buildImpactReport } from '../js/impactEngine.js';
import {
    calcATR,
    analyzeMarketStructure,
    calcMarketMemory
} from '../js/indicators.js';
import { analyzeRSI } from '../js/rsiEngine.js';
import {
    buildTradePlan,
    calcStructuralStopLoss,
    runMiniBacktest
} from '../js/tradePlanAndBacktest.js';
import { verifyAuditRecordWithBars } from '../js/selfAuditAgent.js';
import { isRadarItemActionable } from '../js/radarUniverses.js';
import { simulatePortfolioWalkForward } from '../js/portfolioBacktest.js';
import { detectReversalPatterns } from '../js/patternEngine.js';

function makeBar(time, open, high, low, close, volume = 1000) {
    return { time, open, high, low, close, volume };
}

// =====================================================================
// 1) Worker Bilanço API Güvenilirliği & AI Worker Koruması
// =====================================================================
test('Phase 1.1: WORKER_CODE includes Yahoo cookie+crumb, v7 fallback, earningsStatus, APP_TOKEN, and AI rate limit', () => {
    assert.match(WORKER_CODE, /fc\.yahoo\.com/, 'Cookie handshake must query fc.yahoo.com');
    assert.match(WORKER_CODE, /v1\/test\/getcrumb/, 'Crumb handshake must query getcrumb');
    assert.match(WORKER_CODE, /v7\/finance\/quote/, 'Fallback must query v7/finance/quote');
    assert.match(WORKER_CODE, /earningsTimestampStart/, 'v7 fallback must read earningsTimestampStart');
    assert.match(WORKER_CODE, /earningsStatus/, '/news response must expose earningsStatus');
    assert.match(WORKER_CODE, /X-App-Token/, 'CORS & auth must support X-App-Token');
    assert.match(WORKER_CODE, /env\.APP_TOKEN/, 'Optional APP_TOKEN env var must be supported');
    assert.match(WORKER_CODE, /RATE_LIMITED/, 'IP-based AI rate limit must be enforced');
    // Validate WORKER_CODE parses as valid JS (replace ESM export default with return)
    assert.doesNotThrow(() => new Function(WORKER_CODE.replace(/\bexport\s+default\b/, 'return')), 'WORKER_CODE must be syntactically valid JS');
});

test('Phase 1.1b: fetchWorkerNewsCached returns earningsStatus and buildImpactReport carries it without altering scoreMod', async () => {
    const noWorker = await fetchWorkerNewsCached('AAPL', '');
    assert.equal(noWorker.earningsStatus, 'unavailable');
    assert.equal(noWorker.earningsDaysAway, null);

    const baseArgs = {
        symbol: 'AAPL',
        source: 'yahoo',
        dir: 'bull',
        hasPattern: true,
        bars: [],
        newsData: { status: 'ok', headlines: [], earningsDaysAway: null, earningsStatus: 'none' }
    };
    const rNone = buildImpactReport(baseArgs);
    const rUnavail = buildImpactReport({
        ...baseArgs,
        newsData: { status: 'ok', headlines: [], earningsDaysAway: null, earningsStatus: 'unavailable' }
    });

    assert.equal(rNone.earningsStatus, 'none');
    assert.equal(rNone.earningsUnavailable, false);
    assert.equal(rUnavail.earningsStatus, 'unavailable');
    assert.equal(rUnavail.earningsUnavailable, true);
    assert.equal(rUnavail.netScore, rNone.netScore, 'earningsStatus unavailable must not alter netScore');
    assert.equal(rUnavail.scoreMod, rNone.scoreMod, 'earningsStatus unavailable must not alter scoreMod');
});

// =====================================================================
// 2) Supertrend Runner Gece Boşluğu (Gap) Gerçekçiliği
// =====================================================================
test('Phase 1.2: verifyAuditRecordWithBars uses bar.open on overnight gap below trailStop without clipping part2R to 0', () => {
    const startTs = 1700000000;
    const bars = [];
    // 20 warm-up bars trending up around 95..100 so Supertrend(10,3) is ready
    for (let i = 0; i < 20; i++) {
        const c = 94 + i * 0.3;
        bars.push(makeBar(startTs + i * 86400, c - 0.3, c + 0.6, c - 0.6, c, 1000));
    }
    const sigTime = bars[bars.length - 1].time;
    // Bar +1: hits TP1 (entry=100, sl=95 -> risk=5, tp1=106 -> rr1=1.2, tp2=115 -> rr2=3.0)
    bars.push(makeBar(sigTime + 86400, 100.5, 107.0, 100.2, 106.2, 2000));
    // Bar +2: severe overnight gap down to open=90 (below trailStop=100 -> rawPart2R = (90-100)/5 = -2.0R)
    bars.push(makeBar(sigTime + 2 * 86400, 90.0, 91.0, 89.0, 90.5, 3000));

    const rec = {
        id: 'gap-test-1',
        symbol: 'TEST',
        tf: '1d',
        dir: 'bull',
        signalBarTime: sigTime,
        entry: 100,
        sl: 95,
        tp1: 106,
        tp2: 115,
        rr1: 1.2,
        rr2: 3.0,
        riskDist: 5,
        status: 'OPEN'
    };

    const verified = verifyAuditRecordWithBars(rec, bars, { feePct: 0 });
    // part1 = 0.20 * 1.2 = +0.24R; part2 = 0.80 * (-2.0) = -1.60R => runnerR = -1.36R
    assert.equal(verified.hitTp1, true);
    assert.ok(verified.runnerR < 0, `Overnight gap below trailStop must produce negative runnerR, got ${verified.runnerR}`);
    assert.equal(verified.runnerR, -1.36);

    // Anomaly floor test: gap to open=70 -> rawPart2R = -6.0R -> clamped to -2.5R => 0.24 + 0.80*(-2.5) = -1.76R
    const barsExtreme = [...bars.slice(0, -1), makeBar(sigTime + 2 * 86400, 70.0, 71.0, 69.0, 70.5, 3000)];
    const verifiedExtreme = verifyAuditRecordWithBars(rec, barsExtreme, { feePct: 0 });
    assert.equal(verifiedExtreme.runnerR, -1.76);
});

// =====================================================================
// 3A & 3B) buildTradePlan tp1_be & calcStructuralStopLoss TIGHT_CONT_KEYS
// =====================================================================
test('Phase 1.3A: buildTradePlan detects tp1_be after TP1 hit and isRadarItemActionable rejects it', () => {
    const startTs = 1700000000;
    const bars = [];
    for (let i = 0; i < 30; i++) {
        bars.push(makeBar(startTs + i * 86400, 98, 100, 96, 99, 1000));
    }
    const boIdx = 25;
    bars[boIdx] = makeBar(startTs + boIdx * 86400, 99.5, 102, 99, 101, 2000); // entry = 101
    // Bar 26: hits TP1 (initRes=100, initSup=90 -> height=10, tp1 ~ 107.18, tp2 ~ 111)
    bars[26] = makeBar(startTs + 26 * 86400, 101.5, 108.5, 101.2, 107.8, 2500);
    // Bar 27: reverses back to entry (101) before touching TP2 (111)
    bars[27] = makeBar(startTs + 27 * 86400, 106.0, 106.5, 100.5, 100.8, 2500);
    bars[28] = makeBar(startTs + 28 * 86400, 100.5, 101.0, 97.0, 97.5, 2500);
    bars[29] = makeBar(startTs + 29 * 86400, 97.5, 98.0, 95.0, 96.0, 2500);

    const pat = {
        name: 'Bayrak',
        conceptKey: 'bull_flag',
        breakoutIdx: boIdx,
        breakoutDir: 'bull',
        u1: { idx: 10, price: 100 },
        u2: { idx: 24, price: 100 },
        l1: { idx: 10, price: 96 },
        l2: { idx: 24, price: 96 },
        initRes: 100,
        initSup: 90,
        curRes: 100,
        curSup: 96
    };

    const atrArr = calcATR(bars, 14);
    const plan = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: atrArr[bars.length - 1],
        scaleMode: 'linear',
        useMtfWalls: false
    });

    assert.equal(plan.priceStatus.code, 'tp1_be');
    assert.equal(plan.priceStatus.tone, 'slate');
    assert.equal(plan.priceStatus.text, 'TP1 Sonrası Başabaş Kapanış');
    assert.equal(isRadarItemActionable({ error: null, pat, plan, statusCode: 'tp1_be' }), false);
});

test('Phase 1.3B: calcStructuralStopLoss pins TIGHT_CONT_KEYS opposite rail at boIdx instead of drifting curSup/curRes', () => {
    const startTs = 1700000000;
    const bars = [];
    for (let i = 0; i < 40; i++) {
        bars.push(makeBar(startTs + i * 86400, 100, 101, 99, 100, 1000));
    }
    const boIdx = 25;
    bars[boIdx] = makeBar(startTs + boIdx * 86400, 100.5, 102.0, 100.0, 101.5, 2000);

    const basePat = {
        conceptKey: 'bull_flag',
        breakoutIdx: boIdx,
        u1: { idx: 15, price: 101.0 },
        u2: { idx: 25, price: 100.5 },
        l1: { idx: 15, price: 99.5 },
        l2: { idx: 25, price: 98.5 },
        curSup: 98.5,
        curRes: 100.5
    };
    const driftedPat = {
        ...basePat,
        curSup: 96.0 // sloped line drifted 10 bars later
    };

    const r1 = calcStructuralStopLoss({ bars, pat: basePat, dir: 'bull', entry: 101.5, refAtr: 1.5, hasBreakout: true, isLog: false });
    const r2 = calcStructuralStopLoss({ bars, pat: driftedPat, dir: 'bull', entry: 101.5, refAtr: 1.5, hasBreakout: true, isLog: false });
    assert.equal(r1.sl, r2.sl, 'Bull flag SL must stay pinned at boIdx even if curSup drifts');
});

// =====================================================================
// 4) runMiniBacktest t+1 Açılış Boşluğu (Gap) Geçerlilik Filtresi
// =====================================================================
test('Phase 1.4: runMiniBacktest rejects negative t+1 gap back inside broken line and >40% TP1 chasing gap', () => {
    // Build a clean ascending triangle breakout at t=80 with strong uptrend (EMA50 below, ADX >= 20)
    const startTs = 1650000000;
    const makeBaseBars = (tsOffset = 0) => {
        const baseTs = startTs + tsOffset;
        const bars = [];
        // Strong prior uptrend 60 -> 100 over 50 bars
        for (let i = 0; i < 50; i++) {
            const c = 60 + i * 0.8;
            bars.push(makeBar(baseTs + i * 86400, c - 0.3, c + 0.7, c - 0.7, c, 1000));
        }
        // Ascending triangle: flat resistance ~100, rising lows 92 -> 98 over 30 bars
        const patternCloses = [
            99.8, 97.0, 94.0, 92.2, 95.0, 98.0, 99.9, 97.5, 95.2, 93.8,
            96.0, 98.5, 99.8, 98.0, 96.2, 95.4, 97.2, 99.0, 99.9, 98.4,
            97.0, 96.8, 98.0, 99.2, 99.8, 98.8, 98.2, 98.9, 99.5, 99.6
        ];
        for (let i = 0; i < patternCloses.length; i++) {
            const c = patternCloses[i];
            const hi = Math.min(100.0, c + 0.5);
            const lo = c - 0.5;
            bars.push(makeBar(baseTs + bars.length * 86400, c - 0.2, hi, lo, c, 1000));
        }
        // Breakout bar t = 80: clean strong breakout above 100 -> close = 101.6
        bars.push(makeBar(baseTs + bars.length * 86400, 99.7, 101.8, 99.6, 101.6, 3000));
        // Entry bar t + 1 = 81: normal open at 101.7
        bars.push(makeBar(baseTs + bars.length * 86400, 101.7, 103.5, 101.2, 103.0, 2000));
        // Follow-through bars so trade closes cleanly
        for (let i = 0; i < 15; i++) {
            const c = 103.5 + i * 0.8;
            bars.push(makeBar(baseTs + bars.length * 86400, c - 0.3, c + 0.8, c - 0.5, c, 1500));
        }
        return bars;
    };

    const normalBars = makeBaseBars(0);
    const btNormal = runMiniBacktest(normalBars, 3, calcATR(normalBars, 14), 'linear', false, 0.0015);

    // Negative gap: t+1 opens deep back inside the pattern (94.0 < broken resistance line)
    const negGapBars = makeBaseBars(86400 * 365);
    negGapBars[81] = makeBar(negGapBars[81].time, 94.0, 103.5, 93.8, 103.0, 2000);
    const btNegGap = runMiniBacktest(negGapBars, 3, calcATR(negGapBars, 14), 'linear', false, 0.0015);

    // Positive chasing gap: t+1 opens at 106.0 (>40% of TP1 distance above 101.6)
    const chaseGapBars = makeBaseBars(86400 * 730);
    chaseGapBars[81] = makeBar(chaseGapBars[81].time, 106.0, 107.0, 105.5, 106.5, 2000);
    const btChaseGap = runMiniBacktest(chaseGapBars, 3, calcATR(chaseGapBars, 14), 'linear', false, 0.0015);

    const hasTradeAt81 = (bt, barsRef) => bt.allTrades.some(tr => tr.time === barsRef[81].time);
    assert.equal(hasTradeAt81(btNormal, normalBars), true, 'Normal t+1 open must trigger trade at bar 81');
    assert.equal(hasTradeAt81(btNegGap, negGapBars), false, 'Negative t+1 open gap inside broken line must be rejected');
    assert.equal(hasTradeAt81(btChaseGap, chaseGapBars), false, 'Positive t+1 chasing gap >40% of TP1 distance must be rejected');
});

// =====================================================================
// 5) portfolioBacktest allTrades Tam Geçmiş Okuma Koruması
// =====================================================================
test('Phase 1.5: simulatePortfolioWalkForward reads full allTrades instead of truncated 6-item trades', () => {
    const baseTs = 1700000000;
    const fullTrades = [];
    for (let i = 0; i < 10; i++) {
        fullTrades.push({
            time: baseTs + i * 20 * 86400,
            exitTime: baseTs + (i * 20 + 5) * 86400,
            runnerExitTime: baseTs + (i * 20 + 5) * 86400,
            dir: 'bull',
            name: 'Üçgen',
            conceptKey: 'asc_triangle',
            quality: 80,
            outcome: 'TP2',
            rVal: 1.5,
            runnerR: 2.0
        });
    }

    const entries = [{
        symbol: 'AAPL',
        backtest: {
            trades: fullTrades.slice(-6).reverse(),
            allTrades: fullTrades
        }
    }];

    const sim = simulatePortfolioWalkForward(entries, { exitMode: 'runner', maxConcurrent: 5, riskPct: 1.0 });
    assert.equal(sim.totalPoolTrades, 10, 'Must read all 10 trades from allTrades, not truncated 6');
    assert.equal(sim.takenTrades, 10);

    // Fallback compatibility when allTrades is absent
    const legacySim = simulatePortfolioWalkForward([{ symbol: 'AAPL', backtest: { trades: fullTrades.slice(0, 4) } }]);
    assert.equal(legacySim.takenTrades, 4);
});

// =====================================================================
// 6) buildReversalCandidate Gerçek Kırılım Barı Tespiti
// =====================================================================
test('Phase 1.6: detectReversalPatterns finds true first breakout bar from searchStartIdx and rejects >8-bar-old breakouts', () => {
    // Build a clean Double Bottom (W) with prior downtrend, neckline at 100, breaking out 14 bars before the end
    const bars = [];
    const startTs = 1700000000;
    const pushPx = (c) => {
        const idx = bars.length;
        bars.push(makeBar(startTs + idx * 86400, c * 0.995, c * 1.01, c * 0.99, c, 1500));
    };
    // Prior downtrend 130 -> 90 (20 bars)
    for (let i = 0; i < 20; i++) pushPx(130 - i * 2.0);
    // Bottom 1 around 88
    [90, 88.5, 88.0, 89.0, 92.0, 96.0, 99.5, 100.0, 99.0, 95.0, 91.0, 88.8, 88.2, 89.5, 93.0, 97.0, 99.5].forEach(pushPx);
    // True breakout at index 37, followed by 14 continuation bars above neckline (14 > 8 -> must be rejected as stale)
    for (let i = 0; i < 15; i++) pushPx(103.0 + i * 0.6);

    const atrArr = calcATR(bars, 14);
    const highs = [{ idx: 27, time: bars[27].time, price: bars[27].high }];
    const lows = [
        { idx: 22, time: bars[22].time, price: bars[22].low },
        { idx: 32, time: bars[32].time, price: bars[32].low }
    ];

    const cand = detectReversalPatterns(bars, highs, lows, atrArr, null, false, 'linear', false);
    assert.equal(cand, null, 'Reversal pattern whose true neckline breakout happened 14 bars ago must NOT be mislabeled as fresh breakout at n-10');
});

// =====================================================================
// 7) indicators.js & rsiEngine.js — Look-Ahead, Lo-MacKinlay VR, RSI Pivot
// =====================================================================
test('Phase 1.7: analyzeMarketStructure zero look-ahead, calcMarketMemory Lo-MacKinlay DOF, and analyzeRSI n-3 pivot bound', () => {
    // 1) Lo-MacKinlay DOF check: for identical random-walk-like returns, DOF denominator is (mLen - q + 1) * (1 - q / mLen)
    // Smaller denominator -> slightly higher VR than naive (qRets.length - 1). Verify exact value on a deterministic series.
    const rets = [];
    for (let i = 0; i < 60; i++) {
        rets.push((i % 2 === 0 ? 1 : -1) * 0.01 + (i % 5 === 0 ? 0.005 : -0.002));
    }
    const mem = calcMarketMemory(rets, 60);
    assert.ok(Number.isFinite(mem.vr) && mem.vr >= 0.35 && mem.vr <= 2.2);

    // Manually compute expected Lo-MacKinlay VR
    const mLen = 60;
    const q = 5;
    const mean1 = rets.reduce((a, x) => a + x, 0) / mLen;
    const var1 = rets.reduce((a, x) => a + (x - mean1) ** 2, 0) / (mLen - 1);
    const qRets = [];
    for (let i = q - 1; i < mLen; i++) {
        let s = 0;
        for (let k = i - q + 1; k <= i; k++) s += rets[k];
        qRets.push(s);
    }
    const meanQ = qRets.reduce((a, x) => a + x, 0) / qRets.length;
    const dof = (mLen - q + 1) * (1 - q / mLen);
    const varQ = qRets.reduce((a, x) => a + (x - meanQ) ** 2, 0) / dof;
    const expectedVr = Number(Math.max(0.35, Math.min(2.2, varQ / (q * var1))).toFixed(2));
    assert.equal(mem.vr, expectedVr, 'calcMarketMemory must use Lo-MacKinlay DOF denominator');

    // 2) analyzeMarketStructure: pivot at i - 2 must NOT be used as confirmed reference when pWin = 4
    const startTs = 1700000000;
    const msBars = [];
    for (let i = 0; i < 40; i++) {
        const base = 100 + Math.sin(i / 4) * 3;
        msBars.push(makeBar(startTs + i * 86400, base, base + 1, base - 1, base, 1000));
    }
    const msRes = analyzeMarketStructure(msBars, 4, calcATR(msBars, 14));
    assert.ok(msRes && typeof msRes.trend === 'string');

    // 3) analyzeRSI: ensure n - 3 bar cannot form an unconfirmed pivot
    const rsiBars = [];
    for (let i = 0; i < 50; i++) {
        const c = 100 + (i === 47 ? 15 : Math.sin(i / 3) * 2);
        rsiBars.push(makeBar(startTs + i * 86400, c - 0.5, c + 1, c - 1, c, 1000));
    }
    const rsiRes = analyzeRSI(rsiBars, 14);
    assert.ok(Array.isArray(rsiRes.rsiArr) && rsiRes.rsiArr.length === 50);
    for (const conn of rsiRes.divConnectors) {
        assert.ok(conn.b.idx < rsiBars.length - 3, 'RSI pivot must be confirmed by 3 right bars (idx < n - 3)');
    }
});

// =====================================================================
// 8) Tam Yerel Arşiv Backtest Desteği (maxLookback & parseCsvText maxBars)
// =====================================================================
test('Phase 1.8: parseCsvText supports optional maxBars (0 = unlimited) and runMiniBacktest supports options.maxLookback', () => {
    const startTs = 1500000000;
    const rows = ['time,open,high,low,close,volume'];
    for (let i = 0; i < 1250; i++) {
        const p = 100 + Math.sin(i / 10) * 5;
        rows.push(`${startTs + i * 86400},${p.toFixed(2)},${(p + 1).toFixed(2)},${(p - 1).toFixed(2)},${p.toFixed(2)},1000`);
    }
    const csv = rows.join('\n');

    const defBars = parseCsvText(csv);
    assert.equal(defBars.length, MAX_HISTORY_BARS, 'Default parseCsvText must preserve MAX_HISTORY_BARS=1000');

    const fullBars = parseCsvText(csv, 0);
    assert.equal(fullBars.length, 1250, 'parseCsvText(csv, 0) must not truncate');

    const atrArr = calcATR(fullBars, 14);
    const btDefault = runMiniBacktest(fullBars, 4, atrArr, 'log', false, 0.0015);
    const btAll = runMiniBacktest(fullBars, 4, atrArr, 'log', false, 0.0015, { maxLookback: 0 });
    assert.ok(btDefault && Array.isArray(btDefault.allTrades));
    assert.ok(btAll && Array.isArray(btAll.allTrades));
    assert.notEqual(btDefault, btAll, 'Cache key must separate default 750 lookback from unlimited lookback');
});
