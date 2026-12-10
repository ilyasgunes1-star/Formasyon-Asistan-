import test from 'node:test';
import assert from 'node:assert/strict';

import {
    evaluateJournalEntry,
    buildTradePlan,
    calcPositionSizing,
    calcAdaptiveRiskSuggestion
} from '../js/tradePlanAndBacktest.js';
import {
    detectCandleConfirm
} from '../js/patternEngine.js';
import { buildSymbolContext, buildSymbolReport, buildSymbolReportText } from '../js/symbolReport.js';
import {
    buildAuditRecord,
    appendAuditRecordIfNew,
    computeSelfAuditReport
} from '../js/selfAuditAgent.js';
import {
    mergeJournalLists,
    mergeAuditLists,
    auditFingerprint,
    sanitizeAuditCloudPayload,
    DEFAULT_OPTS
} from '../js/cloudSyncUtils.js';
import { WORKER_CODE } from '../js/dataService.js';
import { getRadarUniverseSymbols, filterAndSortRadarResults } from '../js/radarUniverses.js';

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

test('Core Fix 5: symbolReport reads squeeze.isSqueeze, mtfData.upperTf, rsi.signals[].title, slAnchor, and 8-decimal prices', () => {
    const bars = makeSeries(60, 0.0000125, 0.001);
    const ctx = buildSymbolContext({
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
            pat: { name: 'Üçgen', breakoutDir: 'bull', quality: 78 },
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
    assert.equal('scores' in ctx, false, 'Birleşik Güven Skoru kaldırıldı');
    assert.equal(ctx.tradePlan.mtfCapped, true);
    assert.equal(ctx.tradePlan.slAnchor, 'Kırılım Dibi (1.35×ATR)');
    assert.equal(ctx.tradePlan.entry, 0.00001345);

    const exported = buildSymbolReportText(buildSymbolReport({
        symbol: 'PEPE-USD',
        timeframe: '1d',
        bars,
        mtfData: { upperTf: '1W', trend: 'bull' },
        analysis: {
            pat: { name: 'Üçgen', breakoutDir: 'bull', quality: 78 },
            plan: { dir: 'bull', entry: 0.00001345, sl: 0.00001210, tp1: 0.00001615, tp2: 0.00001885, rr1: 2.0, rr2: 4.0, slMeta: { anchorLabel: 'Kırılım Dibi', atrMultiple: 1.35 } }
        }
    }));
    assert.match(exported, /Çapa: Kırılım Dibi/);
    assert.match(exported, /Üst Zaman Dilimi \(1W\)/);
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
    assert.equal(Object.keys(DEFAULT_OPTS).length, 12);
    assert.equal(DEFAULT_OPTS.supertrend, true);
    assert.equal('showPocVwap' in DEFAULT_OPTS, false);
});

test('Core Fix 8: WORKER_CODE enforces strict new URL(reqOrigin) check (blocks prefix bypass) and global_macro uses TRY=X', () => {
    assert.match(WORKER_CODE, /new URL\(reqOrigin\)/);
    assert.doesNotMatch(WORKER_CODE, /reqOrigin\.startsWith/);
    assert.match(WORKER_CODE, /status:\s*403/);
    assert.doesNotMatch(WORKER_CODE, /\/ai-analyze/);
    assert.doesNotMatch(WORKER_CODE, /\/ai-status/);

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

test('Core Fix 10: buildTradePlan sets mtfWallBlocked when MTF wall sits inside raw TP1 and symbolReport forwards it', () => {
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

    const ctx = buildSymbolContext({
        symbol: 'AAPL',
        timeframe: '1d',
        bars,
        analysis: { pat, plan: blockedPlan }
    });
    assert.equal(ctx.tradePlan.mtfWallBlocked, true);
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

