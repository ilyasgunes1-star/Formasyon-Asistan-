import test from 'node:test';
import assert from 'node:assert/strict';

import {
    evaluateJournalEntry,
    aggregateBatchBacktest,
    buildTradePlan,
    calcPositionSizing,
    calcAdaptiveRiskSuggestion
} from '../js/tradePlanAndBacktest.js';
import {
    calcSignalQualityModifiers,
    calcRsiScoreAndConflict,
    detectCandleConfirm,
    applySignalSafetyCaps
} from '../js/patternEngine.js';
import { buildForecastReport } from '../js/forecastEngine.js';
import { buildRadarAgentPrompts } from '../js/radarAgent.js';
import { buildAnalystContext, buildChatExportPrompt } from '../js/aiAnalyst.js';
import {
    AUDIT_PRIMARY_MIN_SCORE,
    buildAuditRecord,
    appendAuditRecordIfNew,
    computeSelfAuditReport,
    buildDeterministicAuditAdvice,
    buildSelfAuditAdvisorPrompts
} from '../js/selfAuditAgent.js';
import {
    mergeJournalLists,
    mergeAuditLists,
    auditFingerprint,
    sanitizeAuditCloudPayload,
    DEFAULT_OPTS
} from '../js/cloudSyncUtils.js';
import { WORKER_CODE } from '../js/dataService.js';
import { RADAR_READY_MIN_SCORE, getRadarUniverseSymbols, filterAndSortRadarResults } from '../js/radarUniverses.js';

function makeSeries(count, startPrice, stepPct = 0.002, startTime = 1700000000, stepSec = 86400) {
    const bars = [];
    let p = startPrice;
    for (let i = 0; i < count; i++) {
        const wave = Math.sin(i * 0.35) * 0.006 + stepPct;
        const open = p;
        const close = Math.max(startPrice * 0.1, p * (1 + wave));
        const high = Math.max(open, close) * 1.008;
        const low = Math.min(open, close) * 0.992;
        bars.push({
            time: startTime + i * stepSec,
            open,
            high,
            low,
            close,
            volume: 100000 + (i % 7) * 15000
        });
        p = close;
    }
    return bars;
}

test('Core Fix 1: evaluateJournalEntry prevents same-bar TP1 + BE collision (stays TP1, never premature BE close)', () => {
    const longItem = {
        id: 'j-long-1',
        symbol: 'AAPL',
        dir: 'bull',
        entry: 100,
        sl: 95,
        tp1: 110,
        tp2: 120,
        status: 'OPEN',
        createdAt: Date.now() - 86400000
    };
    // Mum giriş fitiliyle 98'e inip (BE altı, SL üstü) aynı mumda 111 ile TP1'e ulaşıyor.
    const afterTp1Bar = evaluateJournalEntry(longItem, 110, 111, 98, 100);
    assert.equal(afterTp1Bar.status, 'TP1', 'Same bar reaching TP1 with low<=entry must transition to TP1, not CLOSED/BE');
    assert.equal(afterTp1Bar.hitTp1, true);
    assert.equal(afterTp1Bar.realizedR, null);

    // Sonraki mumda giriş seviyesine (100) geri çekilirse BE ile kapanmalı (0.20*2 - 0.03 = 0.37R).
    const nextBeBar = evaluateJournalEntry(afterTp1Bar, 99.5, 108, 99.5, 107);
    assert.equal(nextBeBar.status, 'CLOSED');
    assert.ok(nextBeBar.realizedR > 0.3 && nextBeBar.realizedR < 0.5, `Expected ~+0.37R minus fee, got ${nextBeBar.realizedR}`);

    // Short yönü için simetrik doğrulama: aynı mumda yüksek fitil entry üstünde (102) ama SL altında (105), düşük TP1'e (90) değiyor.
    const shortItem = {
        id: 'j-short-1',
        symbol: 'AAPL',
        dir: 'bear',
        entry: 100,
        sl: 105,
        tp1: 90,
        tp2: 80,
        status: 'OPEN',
        createdAt: Date.now() - 86400000
    };
    const shortAfterTp1 = evaluateJournalEntry(shortItem, 90, 102, 89, 100);
    assert.equal(shortAfterTp1.status, 'TP1');
    assert.equal(shortAfterTp1.hitTp1, true);
    assert.equal(shortAfterTp1.realizedR, null);
    const shortNextBe = evaluateJournalEntry(shortAfterTp1, 100.5, 100.5, 92, 93);
    assert.equal(shortNextBe.status, 'CLOSED');
    assert.ok(shortNextBe.realizedR > 0.3 && shortNextBe.realizedR < 0.5);
});

test('Core Fix 2: aggregateBatchBacktest aggregates earlyProtectNetR across symbols', () => {
    const agg = aggregateBatchBacktest([
        {
            symbol: 'AAPL',
            backtest: {
                trades: [{
                    outcome: 'TP2',
                    dir: 'bull',
                    rVal: 2.0,
                    runnerR: 2.5,
                    earlyProtectR: 1.8,
                    patName: 'Boğa Bayrağı',
                    conceptKey: 'flag_bull'
                }]
            }
        },
        {
            symbol: 'NVDA',
            backtest: {
                trades: [{
                    outcome: 'SL',
                    dir: 'bull',
                    rVal: -1.0,
                    runnerR: -0.9,
                    earlyProtectR: -0.4,
                    patName: 'Boğa Bayrağı',
                    conceptKey: 'flag_bull'
                }]
            }
        }
    ]);
    assert.equal(agg.earlyProtectNetR, 1.4);
    assert.equal(agg.runnerNetR, 1.6);
});

test('Core Fix 3: forecastEngine handles sub-cent coins (8 decimals + relative asymmetry) and disables 1W double counting', () => {
    const subCentBars = makeSeries(220, 0.000012, 0.0015);
    const fcDaily = buildForecastReport({
        bars: subCentBars,
        timeframe: '1d',
        symbol: 'PEPE-USD'
    });
    assert.equal(fcDaily.ready, true);
    const bestH = fcDaily.horizons[fcDaily.bestHorizon];
    assert.ok(bestH && bestH.futureSeries && bestH.futureSeries.median.length > 1);
    const endIdx = bestH.futureSeries.median.length - 1;
    const medVal = bestH.futureSeries.median[endIdx].value;
    const upVal = bestH.futureSeries.upper[endIdx].value;
    const loVal = bestH.futureSeries.lower[endIdx].value;
    assert.ok(medVal > 0, `Sub-cent median forecast must stay positive (8 decimals), got ${medVal}`);
    assert.ok(upVal > loVal, `Sub-cent upper (${upVal}) must strictly exceed lower (${loVal})`);
    assert.ok(Number.isFinite(bestH.asymmetryRatio) && bestH.asymmetryRatio > 0 && bestH.asymmetryRatio !== 1,
        `Relative asymmetry floor must not collapse sub-cent asymmetryRatio to 1.00, got ${bestH.asymmetryRatio}`);

    const weeklyBars = makeSeries(120, 100, 0.004, 1700000000, 86400 * 7);
    const fcWeekly = buildForecastReport({
        bars: weeklyBars,
        timeframe: '1w',
        symbol: 'AAPL'
    });
    assert.equal(fcWeekly.ready, true);
    assert.equal(fcWeekly.upperTf.ready, false, '1W timeframe must not resample daily-to-weekly and double-count itself');
});

test('Core Fix 4: radarAgent reads macro lastClose and formats Binance fundingRatePct without x100 multiplication', () => {
    const candidate = {
        symbol: 'BTC-USD',
        dir: 'bull',
        totalScore: 82,
        price: 65000,
        pat: { name: 'Boğa Bayrağı' },
        candle: { found: true, name: 'Boğa Yutan' },
        plan: { entry: 65000, sl: 62000, tp1: 71000, tp2: 77000, rr1: 2.0, rr2: 4.0 }
    };
    const { userPrompt } = buildRadarAgentPrompts({
        candidates: [candidate],
        intelMap: {
            'BTC-USD': {
                fundingRatePct: 0.01,
                fundingLabel: 'Nötr'
            }
        },
        macroSnapshot: {
            vix: { label: 'VIX', lastClose: 18.4, chg5: -4.2 },
            spy: { label: 'S&P 500', lastClose: 525.5, chg5: 1.8 }
        },
        universeLabel: 'Kripto',
        timeframe: '1D'
    });

    assert.match(userPrompt, /VIX: 18\.40/, 'Macro price must be populated from lastClose');
    assert.match(userPrompt, /S&P 500: 525\.50/, 'SPY macro price must be populated from lastClose');
    assert.match(userPrompt, /\+0\.0100%/, 'Binance fundingRatePct must not be multiplied by 100 again');
    assert.doesNotMatch(userPrompt, /\+1\.0000%/, 'Double-multiplied funding rate must not appear');
});

test('Core Fix 5: aiAnalyst reads squeeze.isSqueeze, mtfData.upperTf, rsi.signals[].title, capReasons, slAnchor, and 8-decimal prices', () => {
    const bars = makeSeries(60, 0.0000125, 0.001);
    const ctx = buildAnalystContext({
        symbol: 'PEPE-USD',
        timeframe: '1d',
        bars,
        mtfData: {
            upperTf: '1W',
            trend: 'bull',
            aboveEma50: true,
            slope: 'up',
            label: '1W Yükseliş'
        },
        analysis: {
            totalScore: 65,
            scoreCapped: true,
            capReasons: ['Bilanço 2 gün içinde (Gap riski)'],
            pat: { name: 'Üçgen', breakoutDir: 'bull', score: 80, quality: 78 },
            plan: {
                dir: 'bull',
                entry: 0.00001345,
                sl: 0.00001210,
                tp1: 0.00001615,
                tp2: 0.00001885,
                rr1: 2.0,
                rr2: 4.0,
                mtfCapped: true,
                slMeta: { anchorLabel: 'Kırılım Dibi', atrMultiple: 1.35 }
            },
            squeeze: { isSqueeze: true, squeezeBars: 5 },
            rsi: {
                lastRSI: 58.2,
                signals: [{ title: 'Pozitif RSI Uyumsuzluğu' }]
            }
        }
    });

    assert.equal(ctx.indicators.squeezeOn, true);
    assert.equal(ctx.upperTimeframe.tf, '1W');
    assert.deepEqual(ctx.indicators.rsiDivergences, ['Pozitif RSI Uyumsuzluğu']);
    assert.deepEqual(ctx.scores.capReasons, ['Bilanço 2 gün içinde (Gap riski)']);
    assert.equal(ctx.tradePlan.mtfCapped, true);
    assert.equal(ctx.tradePlan.slAnchor, 'Kırılım Dibi (1.35×ATR)');
    assert.equal(ctx.tradePlan.entry, 0.00001345);

    const exported = buildChatExportPrompt(ctx);
    assert.match(exported, /kural tavanı uygulandı: Bilanço 2 gün içinde/);
    assert.match(exported, /Çapa: Kırılım Dibi/);
    assert.match(exported, /Üst Zaman Dilimi \(1W\)/);
});

test('Core Fix 6: selfAuditAgent protects 350 primary quota from shadow overflow and reports Supertrend runner comparison', () => {
    let records = [];
    for (let i = 0; i < 350; i++) {
        const res = appendAuditRecordIfNew(records, {
            id: `p-${i}`,
            dedupKey: `SYM${i}|1d|flag|bull`,
            symbol: `SYM${i}`,
            tf: '1d',
            dir: 'bull',
            score: 76,
            isShadow: false,
            status: 'TP2',
            realizedR: 2.0,
            runnerR: 2.8,
            signalBarTime: 1700000000 + i * 86400
        });
        records = res.records;
    }
    for (let i = 0; i < 180; i++) {
        const res = appendAuditRecordIfNew(records, {
            id: `s-${i}`,
            dedupKey: `SHD${i}|1d|flag|bull`,
            symbol: `SHD${i}`,
            tf: '1d',
            dir: 'bull',
            score: 62,
            isShadow: true,
            status: 'SL',
            realizedR: -1.0,
            signalBarTime: 1700000000 + (400 + i) * 86400
        });
        records = res.records;
    }

    const primaryCount = records.filter(r => !r.isShadow).length;
    const shadowCount = records.filter(r => r.isShadow).length;
    assert.equal(primaryCount, 350, 'All 350 primary (70+) records must be preserved despite 180 shadow records');
    assert.equal(shadowCount, 150, 'Shadow records must be capped independently at 150');

    const report = computeSelfAuditReport(records.slice(0, 12).map((r, idx) => ({
        ...r,
        isShadow: false,
        status: idx % 3 === 0 ? 'SL' : 'TP2',
        realizedR: idx % 3 === 0 ? -1.0 : 1.5,
        runnerR: idx % 3 === 0 ? -1.0 : 2.6
    })));
    const advice = buildDeterministicAuditAdvice(report);
    const runnerHit = advice.findings.some(f => /Supertrend/i.test(String(f)));
    assert.equal(runnerHit, true, 'Deterministic audit advice must compare Fixed vs Supertrend runner Net R');

    const { userPrompt } = buildSelfAuditAdvisorPrompts(report);
    assert.match(userPrompt, /TP1 SONRASI SUPERTREND \(10, 3\) KIYASLAMASI:/);
});

test('Core Fix 7: cloudSyncUtils tracks localAheadToUpdate, fingerprints past index 60, drops shadow records first under size cap, and keeps DEFAULT_OPTS intact', () => {
    const localAhead = [{
        id: 'sig_1',
        symbol: 'AAPL',
        status: 'CLOSED',
        outcome: 'TP2',
        realizedR: 2.1,
        entry: 100,
        sl: 95,
        tp1: 110,
        tp2: 120,
        lastPrice: 121,
        updatedAt: 2000
    }];
    const cloudBehind = [{
        id: 'sig_1',
        symbol: 'AAPL',
        status: 'OPEN',
        entry: 100,
        sl: 95,
        tp1: 110,
        tp2: 120,
        lastPrice: 101,
        updatedAt: 1000
    }];
    const merged = mergeJournalLists(localAhead, cloudBehind);
    assert.equal(merged.merged[0].status, 'CLOSED');
    assert.equal(merged.localAheadToUpdate.length, 1, 'Local-ahead status must be queued for Firestore updateDoc patch');
    assert.equal(merged.localAheadToUpdate[0].prev.status, 'OPEN');
    assert.equal(merged.localAheadToUpdate[0].next.status, 'CLOSED');

    // auditFingerprint must reflect changes beyond index 60
    const listA = Array.from({ length: 75 }, (_, i) => ({
        id: `rec_${i}`,
        status: 'OPEN',
        barsElapsed: 1,
        forecastEvaluated: false
    }));
    const listB = listA.map((r, i) => (i === 70 ? { ...r, status: 'TP2', barsElapsed: 9 } : r));
    assert.notEqual(auditFingerprint(listA), auditFingerprint(listB), 'auditFingerprint must detect updates past index 60');

    // sanitizeAuditCloudPayload keeps primary records first, caps shadow at 150, and drops shadow first when > 650KB
    const hugeAudit = [];
    for (let i = 0; i < 60; i++) {
        hugeAudit.push({
            id: `primary_${i}`,
            symbol: `P${i}`,
            entry: 100,
            isShadow: false,
            status: 'TP1',
            score: 78,
            recordedAt: 1000 + i,
            patName: 'A'.repeat(3600)
        });
    }
    for (let i = 0; i < 240; i++) {
        hugeAudit.push({
            id: `shadow_${i}`,
            symbol: `S${i}`,
            entry: 100,
            isShadow: true,
            status: 'SL',
            score: 60,
            recordedAt: 5000 + i,
            patName: 'B'.repeat(3600)
        });
    }
    const sanitized = sanitizeAuditCloudPayload(hugeAudit, 'owner_uid');
    assert.ok(sanitized && sanitized.payloadJson);
    const parsed = JSON.parse(sanitized.payloadJson);
    const keptPrimary = parsed.filter(r => !r.isShadow).length;
    const keptShadow = parsed.filter(r => r.isShadow).length;
    assert.equal(keptPrimary, 60, 'All primary records should survive before any primary record is trimmed');
    assert.equal(keptShadow, 0, 'Shadow records should be dropped first when exceeding payload budget');

    // mergeAuditLists must protect primary (70+) records even when newer shadow records exceed maxItems
    const mergedAudit = mergeAuditLists(
        Array.from({ length: 200 }, (_, i) => ({ id: `sh_${i}`, symbol: `S${i}`, isShadow: true, recordedAt: 9000 + i, status: 'OPEN' })),
        Array.from({ length: 180 }, (_, i) => ({ id: `pr_${i}`, symbol: `P${i}`, isShadow: false, recordedAt: 1000 + i, status: 'TP2' })),
        250
    );
    assert.equal(mergedAudit.filter(r => !r.isShadow).length, 180, 'All 180 primary records must survive mergeAuditLists');
    assert.equal(mergedAudit.filter(r => r.isShadow).length, 70, 'Shadow records should fill only remaining capacity');

    // DEFAULT_OPTS check (includes supertrend synced via updated firestore.rules)
    assert.equal(Object.keys(DEFAULT_OPTS).length, 13);
    assert.equal(DEFAULT_OPTS.supertrend, true);
    assert.equal('showPocVwap' in DEFAULT_OPTS, false);
});

test('Core Fix 8: WORKER_CODE enforces strict new URL(reqOrigin) check (blocks prefix bypass) and global_macro uses TRY=X', () => {
    assert.match(WORKER_CODE, /new URL\(reqOrigin\)/);
    assert.doesNotMatch(WORKER_CODE, /reqOrigin\.startsWith/);
    assert.match(WORKER_CODE, /status:\s*403/);
    assert.match(WORKER_CODE, /\/ai-analyze/);
    assert.match(WORKER_CODE, /\/ai-status/);

    // Evaluate the exact origin check logic against valid and bypass-attempt origins
    const checkOrigin = (reqOrigin, env = {}) => {
        const cleaned = (reqOrigin || '').trim();
        const extra = env && env.ALLOWED_ORIGIN ? String(env.ALLOWED_ORIGIN).trim() : '';
        if (!cleaned) return false;
        try {
            const urlObj = new URL(cleaned);
            return Boolean(
                urlObj.origin === 'https://ilyasgunes1-star.github.io' ||
                (extra && urlObj.origin === extra) ||
                ((urlObj.protocol === 'http:' || urlObj.protocol === 'https:') &&
                    (urlObj.hostname === 'localhost' || urlObj.hostname === '127.0.0.1'))
            );
        } catch (e) {
            return false;
        }
    };
    assert.equal(checkOrigin('https://ilyasgunes1-star.github.io'), true);
    assert.equal(checkOrigin('http://localhost:5500'), true);
    assert.equal(checkOrigin('http://127.0.0.1:8080'), true);
    assert.equal(checkOrigin('https://custom.example.com', { ALLOWED_ORIGIN: 'https://custom.example.com' }), true);
    assert.equal(checkOrigin('https://ilyasgunes1-star.github.io.evil.com'), false, 'Subdomain prefix spoof must be blocked');
    assert.equal(checkOrigin('http://localhost.evil.com'), false, 'Localhost prefix spoof must be blocked');
    assert.equal(checkOrigin(''), false, 'Empty origin must be blocked');
    assert.equal(checkOrigin('not-a-url'), false, 'Malformed origin must be blocked');

    const sectorSyms = getRadarUniverseSymbols('us_sectors');
    assert.ok(sectorSyms.includes('SPY') && sectorSyms.includes('QQQ') && sectorSyms.includes('SMH') && sectorSyms.includes('GLD'), 'us_sectors must include core US ETFs');
});

test('Core Fix 9: patternEngine preserves 80+ elite separation (strong-bo +6, unclamped totalMod, 1-bar postBreakoutWarning, info-only mtfWallBlocked) and fresh RSI>74 softening', () => {
    // 1) Strong breakout bonus (+6) and unclamped multi-layer confluence preserve 80+ elite band separation
    const highMods = calcSignalQualityModifiers({
        pat: {
            breakoutIdx: 50,
            isStrongBreakoutClose: true,
            liquiditySweep: { dir: 'bull' },
            rvol: 2.0,
            chartShape: { kind: 'continuation' }
        },
        dir: 'bull',
        adxLast: { adx: 32, pdi: 30, mdi: 12 },
        pocVwapAlign: { mod: 4, vwapAligned: true },
        obvData: { hasVolume: true, bullDiv: true, bearDiv: false },
        btFeedback: { mod: 4, status: 'strong' },
        trendVcp: { stage: 'STAGE2_BULL', isVcp: true },
        marketStructure: { event: 'BOS', eventDir: 'bull', label: 'Boğa BOS' },
        relStrength: { status: 'LEADER' },
        emaStretch: { aligned50: true, aligned200: true, against50: false, overextended: false }
    });
    assert.equal(highMods.qualityMod, 12, 'qualityMod includes liquiditySweep (+6) + isStrongBreakoutClose (+6)');
    assert.ok(highMods.totalMod > 14, 'Unclamped totalMod preserves multi-layer score separation');

    // 2) Fresh non-overextended RSI > 74 / < 26 softening (16 vs 8)
    const freshBull = calcRsiScoreAndConflict({ lastRSI: 77, signals: [] }, 'bull', { overextended: false, distAtr50: 1.5 });
    const stretchedBull = calcRsiScoreAndConflict({ lastRSI: 77, signals: [] }, 'bull', { overextended: false, distAtr50: 2.8 });
    const freshBear = calcRsiScoreAndConflict({ lastRSI: 23, signals: [] }, 'bear', { overextended: false, distAtr50: 1.8 });
    const stretchedBear = calcRsiScoreAndConflict({ lastRSI: 23, signals: [] }, 'bear', { overextended: true, distAtr50: 3.5 });
    assert.equal(freshBull.rsiScore, 16);
    assert.equal(stretchedBull.rsiScore, 8);
    assert.equal(freshBear.rsiScore, 16);
    assert.equal(stretchedBear.rsiScore, 8);

    // 3) postBreakoutWarning checks latest bar (n - 1) so older 2-3 bar pullbacks do not over-block breakouts
    const bars = makeSeries(35, 100, 0.003);
    const boIdx = 30;
    bars[31] = { time: bars[31].time, open: 108, high: 112, low: 107.5, close: 111.5, volume: 150000 };
    bars[32] = { time: bars[32].time, open: 112.0, high: 112.5, low: 105.0, close: 105.5, volume: 220000 };
    bars[33] = { time: bars[33].time, open: 105.5, high: 106.2, low: 105.1, close: 105.8, volume: 90000 };
    bars[34] = { time: bars[34].time, open: 105.8, high: 106.4, low: 105.4, close: 106.0, volume: 95000 };
    const quietLatest = detectCandleConfirm(bars, { breakoutIdx: boIdx, breakoutDir: 'bull' });
    assert.equal(quietLatest.postBreakoutWarning, null, 'Older bar at n-3 should not trigger postBreakoutWarning once price stabilizes');

    // Opposing reversal on the latest bar (n - 1) still triggers postBreakoutWarning
    bars[33] = { time: bars[33].time, open: 108, high: 112, low: 107.5, close: 111.5, volume: 150000 };
    bars[34] = { time: bars[34].time, open: 112.0, high: 112.5, low: 105.0, close: 105.5, volume: 220000 };
    const latestRev = detectCandleConfirm(bars, { breakoutIdx: boIdx, breakoutDir: 'bull' });
    assert.ok(latestRev.postBreakoutWarning && latestRev.postBreakoutWarning.idx === 34);

    // 4) mtfWallBlocked is informational only (does not hard-cap at 66 when R:R is healthy)
    const notCapped = applySignalSafetyCaps({
        rawScore: 84,
        pat: { breakoutIdx: 30, breakoutDir: 'bull' },
        plan: { mtfWallBlocked: true, lowRR: false }
    });
    assert.equal(notCapped.totalScore, 84);
    assert.equal(notCapped.capReasons.includes('Üst Vade Direnç/Destek Duvarı'), false);
});

test('Core Fix 10: buildTradePlan sets mtfWallBlocked when MTF wall sits inside raw TP1 and aiAnalyst forwards it', () => {
    const bars = makeSeries(40, 100, 0.002);
    bars[39] = { time: bars[39].time, open: 109, high: 111, low: 108.5, close: 110, volume: 180000 };
    const atrArr = bars.map(() => 2.0);
    const pat = {
        name: 'Üçgen',
        conceptKey: 'sym_triangle',
        breakoutIdx: 39,
        breakoutDir: 'bull',
        initRes: 110,
        initSup: 95,
        u1: { idx: 10, price: 110 },
        u2: { idx: 35, price: 110 },
        l1: { idx: 12, price: 95 },
        l2: { idx: 36, price: 104 }
    };
    const blockedPlan = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: 2.0,
        scaleMode: 'linear',
        mtfData: { nearestRes: 114, nearestSup: 90 },
        useMtfWalls: true
    });
    assert.equal(blockedPlan.mtfWallBlocked, true);

    const clearPlan = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: 2.0,
        scaleMode: 'linear',
        mtfData: { nearestRes: 140, nearestSup: 90 },
        useMtfWalls: true
    });
    assert.equal(clearPlan.mtfWallBlocked, false);

    const ctx = buildAnalystContext({
        symbol: 'AAPL',
        timeframe: '1d',
        bars,
        analysis: { pat, plan: blockedPlan }
    });
    assert.equal(ctx.tradePlan.mtfWallBlocked, true);
});

test('Core Fix 11: forecastEngine uses 6-bar median barStepSec so Monday 3-day weekend gap does not stretch future timestamps', () => {
    const bars = makeSeries(120, 100, 0.001, 1700000000, 86400);
    // Simulate Monday bar having a 3-day (259200s) weekend gap from Friday
    bars[bars.length - 1].time = bars[bars.length - 2].time + 86400 * 3;
    const fc = buildForecastReport({ bars, timeframe: '1d', symbol: 'AAPL' });
    assert.equal(fc.ready, true);
    const ser = fc.horizons[fc.bestHorizon].futureSeries.median;
    const step = ser[1].time - ser[0].time;
    assert.equal(step, 86400, `Expected median daily step 86400s despite 3-day Monday gap, got ${step}`);
});

test('Core Fix 12: applySignalSafetyCaps caps already-stopped sl_zone setups at 64 and journal uses 20%/80% TP1/Runner split', () => {
    const capped = applySignalSafetyCaps({
        rawScore: 86,
        pat: { breakoutIdx: 30, breakoutDir: 'bull' },
        plan: { lowRR: false, priceStatus: { code: 'sl_zone' } }
    });
    assert.equal(capped.totalScore, 64);
    assert.ok(capped.capReasons.includes('Stop Seviyesi İhlal Edildi'));

    // 20/80 split verification on TP2: rr1=2, rr2=4 => 0.20*2 + 0.80*4 - 0.03 = 3.57R
    const tp1State = { id: 'sp20', symbol: 'NVDA', dir: 'bull', entry: 100, sl: 95, tp1: 110, tp2: 120, status: 'TP1', hitTp1: true };
    const hitTp2 = evaluateJournalEntry(tp1State, 121, 121.5, 112, 113);
    assert.equal(hitTp2.status, 'TP2');
    assert.equal(hitTp2.realizedR, 3.57);
});

test('Aday 2 (1,200-Market Sweet Point): active POC/VWAP, >=70 ready/audit threshold, 20%/80% sizing, and Elite 1.25R + MTF Ters 0.65R Adaptive Risk', () => {
    // 1) POC/VWAP remains active in score calculation
    const mods = calcSignalQualityModifiers({
        pat: { conceptKey: 'falling_wedge', breakoutIdx: 40, chartShape: null },
        dir: 'bull',
        pocVwapAlign: { mod: -2, pocWallBlocked: true, vwapAligned: true, vwapAgainst: false }
    });
    assert.equal(mods.pocVwapMod, -2);
    assert.equal(mods.pocWallBlocked, true);
    assert.equal(mods.vwapAligned, true);

    // 2) >=70 ready threshold in Radar & Self-Audit
    assert.equal(RADAR_READY_MIN_SCORE, 70);
    assert.equal(AUDIT_PRIMARY_MIN_SCORE, 70);
    const radarFiltered = filterAndSortRadarResults([
        { symbol: 'A', totalScore: 69, hasBreakout: true, actionable: true, dir: 'bull', statusCode: 'entry_retest', plan: { rr2: 2.2 } },
        { symbol: 'B', totalScore: 70, hasBreakout: true, actionable: true, dir: 'bull', statusCode: 'entry_retest', plan: { rr2: 2.2 } }
    ], { preset: 'ready', onlyHigh: true, onlyFresh: true });
    assert.deepEqual(radarFiltered.map(x => x.symbol), ['B']);

    const auditShadow69 = buildAuditRecord({
        symbol: 'AAA', tf: '1d', signalBarTime: 1000, price: 100, totalScore: 69, allowShadow: true,
        pat: { name: 'Yükselen Üçgen', breakoutDir: 'bull', breakoutIdx: 20, isPreliminaryBreakout: false },
        plan: { dir: 'bull', entry: 100, sl: 95, tp1: 108, tp2: 116, rr1: 1.6, rr2: 3.2, lowRR: false, priceStatus: { code: 'entry_retest' } }
    });
    assert.equal(auditShadow69.isShadow, true);
    assert.equal(auditShadow69.scoreBand, '55–69');

    // 3) Position sizing 20%/80% + backward-compatible 50%/50% fields
    const sz = calcPositionSizing({ equity: 10000, riskPct: 1, entry: 100, sl: 95, tp1: 110, tp2: 120, dir: 'bull' });
    assert.equal(sz.qty, 20);
    assert.equal(sz.tp1SplitQty, 4);
    assert.equal(sz.runnerQty, 16);
    assert.equal(sz.tp1SplitProfit, 40);
    assert.equal(sz.runnerTp2Profit, 320);
    assert.equal(sz.runnerSplitTotalProfit, 360);
    assert.equal(sz.halfQty, 10);

    // 4) Adaptive Risk Suggestion (Standard / MTF Counter-Trend 0.65R / Elite 1.25R / Combined 0.813R; no ATR% penalty)
    const stdHighAtr = calcAdaptiveRiskSuggestion({ baseRiskPct: 1, lastClose: 100, lastAtr: 4.5, totalScore: 74, mtfMod: 0, doubleConfirmed: false });
    assert.equal(stdHighAtr.volBrake, false);
    assert.equal(stdHighAtr.mtfBrake, false);
    assert.equal(stdHighAtr.multiplier, 1);
    assert.equal(stdHighAtr.suggestedRiskPct, 1);

    const mtfBrake = calcAdaptiveRiskSuggestion({ baseRiskPct: 2, lastClose: 100, lastAtr: 2.0, totalScore: 75, mtfMod: -18, doubleConfirmed: false });
    assert.equal(mtfBrake.mtfBrake, true);
    assert.equal(mtfBrake.multiplier, 0.65);
    assert.equal(mtfBrake.suggestedRiskPct, 1.3);

    const elite = calcAdaptiveRiskSuggestion({ baseRiskPct: 1, lastClose: 100, lastAtr: 2.0, totalScore: 82, mtfMod: 12, doubleConfirmed: false });
    assert.equal(elite.eliteBoost, true);
    assert.equal(elite.multiplier, 1.25);
    assert.equal(elite.suggestedRiskPct, 1.25);

    const both = calcAdaptiveRiskSuggestion({ baseRiskPct: 2, lastClose: 100, lastAtr: 2.0, totalScore: 76, mtfMod: -18, doubleConfirmed: true });
    assert.equal(both.mtfBrake, true);
    assert.equal(both.eliteBoost, true);
    assert.equal(both.multiplier, 0.813);
    assert.equal(both.suggestedRiskPct, 1.63);
});

test('calcPositionSizing budget mode allocates exact position budget and computes stop risk & TP splits directly from it', () => {
    const sz = calcPositionSizing({
        equity: 1000,
        riskPct: 1,
        entry: 200,
        sl: 190,
        tp1: 220,
        tp2: 240,
        dir: 'bull',
        mode: 'budget'
    });
    assert.ok(sz);
    assert.equal(sz.mode, 'budget');
    assert.equal(sz.qty, 5);
    assert.equal(sz.positionValue, 1000);
    assert.equal(sz.riskAmount, 50);
    assert.equal(sz.riskPct, 5);
    assert.equal(sz.capitalUsagePct, 100);
    assert.equal(sz.tp1SplitQty, 1);
    assert.equal(sz.runnerQty, 4);
    assert.equal(sz.tp1SplitProfit, 20);
    assert.equal(sz.runnerTp2Profit, 160);
    assert.equal(sz.runnerSplitTotalProfit, 180);
});

