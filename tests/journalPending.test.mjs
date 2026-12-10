// G2 (docs/mantik-denetimi.md): kırılımı olmayan "Beklenen Tetik" planları PENDING olarak izlenir
import test from 'node:test';
import assert from 'node:assert/strict';
import { replayJournalEntry, evaluateJournalEntry, calcJournalSummary, findOpenDuplicateJournalEntry, isJournalActiveStatus } from '../js/tradePlanAndBacktest.js';
import { sanitizeJournalPayload, cloudDocToLocalJournal, buildJournalUpdatePatch } from '../js/cloudSyncUtils.js';

const DAY = 86400;
const T0 = 1_700_000_000 - (1_700_000_000 % DAY);
const bar = (i, o, h, l, c) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c });

// Long plan: tetik 105, SL 96, TP1 112, TP2 120
function pending(extra = {}) {
    return {
        id: '1_abcd', symbol: 'NVDA', tf: '1d', dir: 'bull', entry: 105, sl: 96, tp1: 112, tp2: 120,
        status: 'PENDING', pendingTrigger: true, hitTp1: false, realizedR: null, lastPrice: 101, liveR: 0,
        createdAt: (T0 - DAY + 3600) * 1000,
        ...extra
    };
}

test('G2: fiyat tetiğe hiç ulaşmadan SL bölgesine inerse SL değil İPTAL (CANCELLED) olur', () => {
    const r = replayJournalEntry(pending(), [bar(0, 101, 103, 98, 99), bar(1, 99, 100, 95.8, 96.5)]);
    assert.equal(r.status, 'CANCELLED');
    assert.equal(r.realizedR, null);
});

test('G2: tetik görülmediği sürece PENDING kalır, R sıfır', () => {
    const r = replayJournalEntry(pending(), [bar(0, 101, 104, 99, 103)]);
    assert.equal(r.status, 'PENDING');
    assert.equal(r.liveR, 0);
    assert.equal(r.lastPrice, 103);
});

test('G2: tetik görülünce OPEN olur, sonra normal SL/TP kuralları işler', () => {
    const opened = replayJournalEntry(pending(), [bar(0, 101, 106, 100, 105.5)]);
    assert.equal(opened.status, 'OPEN');
    const sl = replayJournalEntry(opened, [bar(0, 101, 106, 100, 105.5), bar(1, 104, 104.5, 95, 95.5)]);
    assert.equal(sl.status, 'SL');
    const tp1 = replayJournalEntry(opened, [bar(0, 101, 106, 100, 105.5), bar(1, 106, 113, 105, 111)]);
    assert.equal(tp1.status, 'TP1');
});

test('G2: tetik ve SL aynı mumda → muhafazakâr olarak SL', () => {
    const r = replayJournalEntry(pending(), [bar(0, 101, 106, 95.5, 97)]);
    assert.equal(r.status, 'SL');
});

test('G2: short plan simetrik', () => {
    const p = pending({ dir: 'bear', entry: 95, sl: 104, tp1: 88, tp2: 80, lastPrice: 99 });
    assert.equal(replayJournalEntry(p, [bar(0, 99, 104.5, 97, 103)]).status, 'CANCELLED');
    assert.equal(replayJournalEntry(p, [bar(0, 99, 100, 94.5, 95.5)]).status, 'OPEN');
});

test('G2: evaluateJournalEntry PENDING kaydını yalnız kapanışla değerlendirir (takip anı)', () => {
    const r = evaluateJournalEntry(pending(), 101);
    assert.equal(r.status, 'PENDING');
    assert.equal(r.liveR, 0);
});

test('G2: özet — PENDING açık sayılır ama R katkısı yok, CANCELLED isabet/net R dışında', () => {
    const s = calcJournalSummary([
        pending(),
        pending({ status: 'CANCELLED' }),
        { status: 'SL', realizedR: -1 },
        { status: 'TP2', realizedR: 2 }
    ]);
    assert.equal(s.total, 4);
    assert.equal(s.open, 1);
    assert.equal(s.pending, 1);
    assert.equal(s.cancelled, 1);
    assert.equal(s.closed, 2);
    assert.equal(s.winRate, 50);
    assert.equal(s.netR, 1);
    assert.equal(s.openUnrealizedR, 0);
});

test('G2: aktif durum ve mükerrer kontrolü PENDING kaydı kapsar', () => {
    assert.equal(isJournalActiveStatus('PENDING'), true);
    assert.equal(isJournalActiveStatus('CANCELLED'), false);
    const dup = findOpenDuplicateJournalEntry([pending({ patName: 'Üçgen' })], { symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Üçgen', entry: 105, sl: 96 });
    assert.ok(dup);
});

test('G2: bulut temizleyicisi PENDING/CANCELLED ve pendingTrigger bilgisini taşır; geri dönüş yaması yok', () => {
    const payload = sanitizeJournalPayload({ ...pending(), createdAt: Date.now() }, 'owner1');
    assert.equal(payload.status, 'PENDING');
    const back = cloudDocToLocalJournal(payload);
    assert.equal(back.status, 'PENDING');
    assert.equal(back.pendingTrigger, true);
    // OPEN → PENDING geri gidemez; CANCELLED terminal
    assert.equal(buildJournalUpdatePatch({ ...pending(), status: 'OPEN' }, { ...pending(), status: 'PENDING', lastPrice: 110 }), null);
    assert.equal(buildJournalUpdatePatch({ ...pending(), status: 'CANCELLED' }, { ...pending(), status: 'CANCELLED', lastPrice: 90 }), null);
    const patch = buildJournalUpdatePatch(pending(), { ...pending(), status: 'CANCELLED', lastPrice: 95.5 });
    assert.equal(patch.status, 'CANCELLED');
});
