// G4 (docs/mantik-denetimi.md): bayat plan takibi, 45 mum zaman aşımı, 80 kayıt sınırında geçmişin kaybolması
import test from 'node:test';
import assert from 'node:assert/strict';
import { replayJournalEntry, calcJournalSummary, journalTrackBlockReason, JOURNAL_TIMEOUT_BARS } from '../js/tradePlanAndBacktest.js';
import { trimJournalToMax, mergeJournalLists, mergePendingLocalJournal, archiveDroppedJournal } from '../js/cloudSyncUtils.js';

const DAY = 86400;
const T0 = 1_600_000_000 - (1_600_000_000 % DAY); // geçmişte: tüm mumlar kapanmış
const bar = (i, o, h, l, c) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c });
const item = (extra = {}) => ({
    id: '1_abcd', symbol: 'NVDA', tf: '1d', dir: 'bull', entry: 100, sl: 95, tp1: 106, tp2: 115,
    status: 'OPEN', hitTp1: false, realizedR: null, lastPrice: 100, liveR: 0,
    createdAt: (T0 + 3600) * 1000, trackBarTime: T0, trackBarHigh: 100.5, trackBarLow: 99.5, ...extra
});
const flat = n => Array.from({ length: n }, (_, i) => bar(i, 101, 102, 99, 101.5));

test('G4a: durumu bayat planlar (SL bölgesi, TP1/TP2 görülmüş, BE kapanmış, geç giriş) takibe alınamaz', () => {
    for (const code of ['sl_zone', 'tp2_hit', 'tp1_be', 'tp1_hit', 'late_entry']) {
        assert.ok(journalTrackBlockReason({ priceStatus: { code } }), code);
    }
    assert.equal(journalTrackBlockReason({ priceStatus: { code: 'entry_retest' } }), null);
    assert.equal(journalTrackBlockReason({ priceStatus: { code: 'awaiting_breakout' } }), null);
    assert.equal(journalTrackBlockReason({}), null);
});

test('G4b: giriş mumundan itibaren 45 mum içinde sonuçlanmayan kayıt geri testteki gibi kapanış fiyatından kapanır', () => {
    assert.equal(JOURNAL_TIMEOUT_BARS, 45);
    const open = replayJournalEntry(item(), flat(JOURNAL_TIMEOUT_BARS));      // 0..44: pencere dolmadı
    assert.equal(open.status, 'OPEN');
    const done = replayJournalEntry(item(), flat(JOURNAL_TIMEOUT_BARS + 1)); // 0..45: pencere doldu
    assert.equal(done.status, 'CLOSED');
    assert.equal(done.exitReason, 'timeout');
    // (101,5 − 100) / 5 = 0,30R − ücret (100 × 0,0015 / 5 = 0,03)
    assert.equal(done.realizedR, 0.27);
});

test('G4b: TP1 alınmış kayıt zaman aşımında TP1 payıyla kapanır (geri test: TP1 sonucu)', () => {
    const bars = [bar(0, 100, 107, 99.8, 105), ...flat(JOURNAL_TIMEOUT_BARS + 1).slice(1).map(b => ({ ...b, low: 101, high: 104, close: 103 }))];
    const r = replayJournalEntry(item(), bars);
    assert.equal(r.status, 'CLOSED');
    assert.equal(r.exitReason, 'timeout');
    // TP1 ağırlığı × rr1 (1,2) − ücret
    assert.ok(r.realizedR > 0 && r.realizedR < 1.2, String(r.realizedR));
});

test('G4b: bekleyen tetik kaydında süre dolum mumundan sayılır', () => {
    const p = item({ status: 'PENDING', pendingTrigger: true, entry: 103, sl: 97, tp1: 110, tp2: 118 });
    const bars = [...flat(10), bar(10, 102, 103.5, 101, 103), ...flat(JOURNAL_TIMEOUT_BARS).map((b, i) => ({ ...b, time: T0 + (11 + i) * DAY, low: 100, close: 102 }))];
    // dolum mumu = 10, pencere 10..55; elde 0..55 var → kapanır, 0..54 → açık
    assert.equal(replayJournalEntry(p, bars).status, 'CLOSED');
    assert.equal(replayJournalEntry(p, bars.slice(0, -1)).status, 'OPEN');
});

test('G4c: sınırda önce en eski KAPANMIŞ kayıtlar düşer, açık/bekleyen kayıtlar korunur', () => {
    const list = [
        { id: 'n1', status: 'SL', createdAt: 5 },
        { id: 'n2', status: 'TP2', createdAt: 4 },
        { id: 'o1', status: 'OPEN', createdAt: 3 },
        { id: 'p1', status: 'PENDING', createdAt: 2 },
        { id: 'c1', status: 'CLOSED', createdAt: 1 }
    ];
    const { kept, droppedIds } = trimJournalToMax(list, 3);
    assert.deepEqual(kept.map(x => x.id), ['n1', 'o1', 'p1']);
    assert.deepEqual(droppedIds.sort(), ['c1', 'n2']);
    const m = mergeJournalLists([], list, 3);
    assert.deepEqual(m.merged.map(x => x.id), ['n1', 'o1', 'p1']);
    assert.deepEqual(mergePendingLocalJournal(list, [], [], 3).list.map(x => x.id), ['n1', 'o1', 'p1']);
});

test('G4c: sınırdan düşen kapanmış kayıtlar arşiv özetine eklenir, özet istatistikten düşmez', () => {
    const dropped = [
        { id: 'a', status: 'SL', realizedR: -1 },
        { id: 'b', status: 'TP2', realizedR: 2.5 },
        { id: 'c', status: 'CANCELLED', realizedR: null }
    ];
    let arch = archiveDroppedJournal(null, dropped);
    assert.deepEqual({ w: arch.wins, l: arch.losses, r: arch.netR }, { w: 1, l: 1, r: 1.5 });
    arch = archiveDroppedJournal(arch, dropped); // aynı kimlikler ikinci kez sayılmaz
    assert.equal(arch.wins + arch.losses, 2);
    const s = calcJournalSummary([{ status: 'TP2', realizedR: 1 }], arch);
    assert.equal(s.closed, 3);
    assert.equal(s.wins, 2);
    assert.equal(s.netR, 2.5);
    assert.equal(s.archived, 2);
});
