import test from 'node:test';
import assert from 'node:assert/strict';

import {
    runMiniBacktest,
    aggregateBatchBacktest,
    calcBacktestFeedback,
    evaluateJournalEntry,
    MIN_FEEDBACK_PATTERN_CLOSED,
    MIN_FEEDBACK_SYMBOL_CLOSED,
    FEEDBACK_FULL_WEIGHT_CLOSED
} from '../js/tradePlanAndBacktest.js';
import {
    verifyAuditRecordWithBars,
    computeSelfAuditReport
} from '../js/selfAuditAgent.js';
import { buildSignalSnapshot } from '../js/journalCardRenderer.js';
import { resampleBars } from '../js/dataService.js';
import { calcATR } from '../js/indicators.js';

function makeSyntheticTrendBars(count = 160) {
    const bars = [];
    let p = 100;
    const t0 = 1700000000;
    for (let i = 0; i < count; i++) {
        const wave = Math.sin(i / 6) * 2.2;
        const open = p;
        const close = Math.max(10, p + 0.15 + wave * 0.12);
        const high = Math.max(open, close) + 1.2;
        const low = Math.max(1, Math.min(open, close) - 1.2);
        bars.push({ time: t0 + i * 86400, open, high, low, close, volume: 100000 + (i % 10) * 5000 });
        p = close;
    }
    return bars;
}

test('Paket A (1a): runMiniBacktest returns timeout, sampleWarning and serves repeated calls from LRU cache', () => {
    const bars = makeSyntheticTrendBars(180);
    const atr = calcATR(bars, 14);
    const bt1 = runMiniBacktest(bars, 4, atr, 'log', false, 0.0015);
    assert.equal(typeof bt1.timeout, 'number');
    assert.equal(typeof bt1.sampleWarning, 'boolean');
    assert.equal(bt1.sampleWarning, bt1.closed < 20);
    // Aynı barlarla ikinci çağrı önbellekten aynı nesneyi döndürür
    const bt2 = runMiniBacktest(bars, 4, atr, 'log', false, 0.0015);
    assert.strictEqual(bt1, bt2);
});

test('Paket A (1b): aggregateBatchBacktest counts TIMEOUT trades in closed/wins/netR/PF and flags sampleWarning (<20)', () => {
    const entries = [
        {
            symbol: 'SYM1',
            error: null,
            backtest: {
                allTrades: [
                    { time: 100, dir: 'bull', conceptKey: 'asc_triangle', name: 'Yükselen Üçgen', outcome: 'TP2', rVal: 2.0, runnerR: 2.4 },
                    { time: 200, dir: 'bull', conceptKey: 'asc_triangle', name: 'Yükselen Üçgen', outcome: 'TIMEOUT', rVal: 0.4, runnerR: 0.4 },
                    { time: 300, dir: 'bear', conceptKey: 'desc_triangle', name: 'Alçalan Üçgen', outcome: 'TIMEOUT', rVal: -0.3, runnerR: -0.3 },
                    { time: 400, dir: 'bull', conceptKey: 'bull_flag', name: 'Boğa Bayrağı', outcome: 'SL', rVal: -1.0, runnerR: -1.0 },
                    { time: 500, dir: 'bull', conceptKey: 'bull_flag', name: 'Boğa Bayrağı', outcome: 'OPEN', rVal: 0, runnerR: 0 }
                ]
            }
        }
    ];
    const agg = aggregateBatchBacktest(entries);
    assert.equal(agg.timeout, 2);
    assert.equal(agg.open, 1);
    assert.equal(agg.closed, 4); // TP2 + 2 TIMEOUT + SL
    assert.equal(agg.wins, 2);   // TP2 + pozitif TIMEOUT (0.4R)
    assert.equal(agg.winRate, 50);
    assert.equal(agg.netR, 1.1); // 2.0 + 0.4 - 0.3 - 1.0
    assert.equal(agg.sampleWarning, true);
});

test('Paket A (2): calcBacktestFeedback enforces 20/30 minimum closed samples and scales score with min(1, closed/40)', () => {
    assert.equal(MIN_FEEDBACK_PATTERN_CLOSED, 20);
    assert.equal(MIN_FEEDBACK_SYMBOL_CLOSED, 30);
    assert.equal(FEEDBACK_FULL_WEIGHT_CLOSED, 40);

    // 19 formasyon / 29 sembol -> eşik altı, mod=0 ve scope='low_sample'
    const low = calcBacktestFeedback({
        total: 29,
        closed: 29,
        winRate: 80,
        netR: 15,
        profitFactor: 3.0,
        expectancyR: 0.5,
        byPattern: { bull_flag: { closed: 19, winRate: 84, netR: 12, profitFactor: 3.5, expectancyR: 0.6 } }
    }, 'bull_flag');
    assert.equal(low.mod, 0);
    assert.equal(low.scope, 'low_sample');
    assert.equal(low.status, 'neutral');

    // 20 formasyon -> eşik geçti, yarım ağırlık (5 * 20/40 = 2.5 -> 3)
    const halfPat = calcBacktestFeedback({
        total: 20,
        closed: 20,
        winRate: 75,
        netR: 10,
        byPattern: { bull_flag: { closed: 20, winRate: 75, netR: 10, profitFactor: 2.2, expectancyR: 0.5 } }
    }, 'bull_flag');
    assert.equal(halfPat.scope, 'pattern');
    assert.equal(halfPat.status, 'strong');
    assert.equal(halfPat.mod, 3);

    // 30 sembol zayıf -> (-6 * 30/40 = -4.5 -> -4 veya -5)
    const symWeak = calcBacktestFeedback({
        total: 30,
        closed: 30,
        winRate: 30,
        netR: -8,
        profitFactor: 0.6,
        expectancyR: -0.27,
        byPattern: {}
    }, 'bull_flag');
    assert.equal(symWeak.scope, 'symbol');
    assert.equal(symWeak.status, 'weak');
    assert.equal(symWeak.mod, Math.round(-6 * (30 / 40)));
});

test('Paket A (3a): evaluateJournalEntry applies gap SL, uncapped fee, conservative BE>TP2, weighted TP1 liveR, and preserves closed records', () => {
    const base = { id: 'j1', symbol: 'THYAO.IS', dir: 'bull', entry: 100, sl: 95, tp1: 110, tp2: 120, status: 'OPEN', hitTp1: false };
    // Gap SL: open=91 (risk=5 -> gapLoss=9/5=1.8R, fee=0.03R -> -1.83R)
    const gapSl = evaluateJournalEntry(base, 91, 93, 90, 91);
    assert.equal(gapSl.status, 'SL');
    assert.equal(gapSl.realizedR, -1.83);

    // TP1 açık işlemde ağırlıklı liveR: rr1=2, cur=105 -> curRawR=1 -> 0.5*2 + 0.5*1 = 1.50R
    const tp1Open = evaluateJournalEntry(base, 110, 111, 101, 102);
    assert.equal(tp1Open.status, 'TP1');
    const tp1Pullback = evaluateJournalEntry(tp1Open, 105, 108, 104, 107);
    assert.equal(tp1Pullback.status, 'TP1');
    assert.equal(tp1Pullback.liveR, 1.5);

    // Aynı mumda hem BE (100) hem TP2 (120) değerse muhafazakâr BE (CLOSED) yazılır: 0.5*2 - 0.03 = 0.97R
    const beVsTp2 = evaluateJournalEntry(tp1Open, 118, 122, 99.5, 108);
    assert.equal(beVsTp2.status, 'CLOSED');
    assert.equal(beVsTp2.realizedR, 0.97);

    // Zaten kapanmış eski kaydın realizedR değeri değiştirilmez
    const legacyClosed = { ...base, status: 'SL', realizedR: -1.0 };
    const untouched = evaluateJournalEntry(legacyClosed, 88, 92, 87, 89);
    assert.equal(untouched.realizedR, -1.0);
});

test('Paket A (3b): selfAuditAgent applies SL gap loss, TP1_OPEN expiry cap, and computes Supertrend runnerNetR/PF', () => {
    const rec = { id: 's1', symbol: 'NVDA', dir: 'bull', entry: 100, sl: 95, tp1: 107.5, tp2: 115, rr1: 1.5, rr2: 3.0, riskDist: 5, signalBarTime: 1000, status: 'OPEN' };
    // Gap SL: open=92 -> gapLoss=8/5=1.60 + fee 0.03 = -1.63R
    const gapVer = verifyAuditRecordWithBars(rec, [{ time: 2000, open: 92, high: 94, low: 91, close: 93 }]);
    assert.equal(gapVer.status, 'SL');
    assert.equal(gapVer.realizedR, -1.63);

    // TP1_OPEN 60 bar boyunca ne BE ne TP2 görürse TP1_BE ile kapanır
    const tp1StuckBars = [];
    for (let i = 0; i < 65; i++) {
        tp1StuckBars.push({
            time: 2000 + i * 1000,
            open: 108, high: i === 0 ? 109 : 112, low: 104, close: 110
        });
    }
    const expTp1 = verifyAuditRecordWithBars(rec, tp1StuckBars, { expiryBars: 30 });
    assert.equal(expTp1.status, 'TP1_BE');
    assert.equal(expTp1.barsToClose, 60);
    assert.ok(Number.isFinite(expTp1.runnerR));

    const rep = computeSelfAuditReport([gapVer, expTp1]);
    assert.equal(typeof rep.runnerNetR, 'number');
    assert.equal(typeof rep.runnerProfitFactor, 'number');
});

test('Paket A (4): buildSignalSnapshot reads upperTouch/lowerTouch and chartShape.polePoints ({ time, value })', () => {
    const bars = Array.from({ length: 40 }, (_, i) => ({
        time: 1000 + i * 86400,
        open: 100 + i * 0.5,
        high: 102 + i * 0.5,
        low: 98 + i * 0.5,
        close: 101 + i * 0.5,
        volume: 10000
    }));
    const snap = buildSignalSnapshot({
        bars,
        analysis: {
            pat: {
                u1: { idx: 20, price: 112 },
                u2: { idx: 35, price: 118 },
                l1: { idx: 22, price: 108 },
                l2: { idx: 36, price: 114 },
                upperTouch: 3,
                lowerTouch: 4,
                quality: 82,
                breakoutDir: 'bull',
                breakoutIdx: 39,
                chartShape: {
                    kind: 'flag',
                    polePoints: [
                        { time: bars[10].time, value: 100 },
                        { time: bars[20].time, value: 112 }
                    ]
                }
            },
            plan: { rr1: 1.5, rr2: 2.6, entryLabel: 'GİRİŞ' },
            candle: { volRatio: 1.8 }
        }
    });
    assert.ok(snap);
    assert.equal(snap.meta.uTouches, 3);
    assert.equal(snap.meta.lTouches, 4);
    const poleLine = snap.lines.find(l => l.type === 'pole');
    assert.ok(poleLine && poleLine.pts.length === 2, 'polePoints must be rendered into snapshot lines');
});

test('Paket A (5): resampleBars aligns 4h candles to UTC 14400s buckets despite missing hourly bars and marks partial tail', () => {
    const t0 = 1704067200; // 2024-01-01 00:00:00 UTC (14400'ün tam katı)
    const hourly = [];
    for (let i = 0; i < 10; i++) {
        if (i === 1) continue; // İlk 4s blokta 1 eksik saatlik mum
        hourly.push({ time: t0 + i * 3600, open: 100 + i, high: 101 + i, low: 99 + i, close: 100.5 + i, volume: 1000 });
    }
    const out = resampleBars(hourly, 4);
    assert.equal(out.length, 3);
    assert.equal(out[0].time, t0);
    assert.equal(out[1].time, t0 + 14400); // İkinci blok kaymadan tam 04:00 UTC'de başlar
    assert.equal(out[1].open, 104);        // i=4 mumu
    assert.equal(out[2].time, t0 + 28800); // Üçüncü blok (i=8,9 -> 2 mum, tamamlanmamış)
    assert.equal(out[2].isPartial, true);
    assert.equal(out[0].isPartial, undefined);
});
