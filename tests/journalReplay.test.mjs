// G1 / G3 (docs/mantik-denetimi.md): günlük kaydının mumlarla değerlendirilmesi
import test from 'node:test';
import assert from 'node:assert/strict';
import { replayJournalEntry } from '../js/tradePlanAndBacktest.js';
import { sanitizeJournalPayload, cloudDocToLocalJournal } from '../js/cloudSyncUtils.js';

const DAY = 86400;
const T0 = 1_700_000_000 - (1_700_000_000 % DAY); // gün başı
const bar = (i, o, h, l, c) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c });

function longItem(extra = {}) {
    return {
        id: '1_abcd', symbol: 'NVDA', tf: '1d', dir: 'bull', entry: 100, sl: 95, tp1: 106, tp2: 115,
        status: 'OPEN', hitTp1: false, realizedR: null, lastPrice: 100, liveR: 0,
        createdAt: (T0 - DAY + 3600) * 1000, // önceki günün mumu içinde takibe alındı
        ...extra
    };
}

test('G1: aynı canlı mum tekrar değerlendirilince TP1 başabaşa (CLOSED) dönmez', () => {
    const bars = [bar(-1, 99, 100.5, 98.8, 100), bar(0, 101, 107, 99.5, 104)];
    const first = replayJournalEntry(longItem(), bars);
    assert.equal(first.status, 'TP1');
    // Sayfa yenilendi: aynı mum (aynı yüksek/düşük) yeniden geliyor
    const second = replayJournalEntry(first, bars);
    assert.equal(second.status, 'TP1');
    assert.equal(second.realizedR, null);
    // Ertesi mum girişe dönerse başabaş kapanır (geri testle aynı)
    const third = replayJournalEntry(second, [...bars, bar(1, 103, 104, 99.8, 100.2)]);
    assert.equal(third.status, 'CLOSED');
});

test('G1: TP1 mumunda sonradan TP2 görülürse TP2 (geri test sırası)', () => {
    const bars = [bar(-1, 99, 100.5, 98.8, 100), bar(0, 101, 107, 99.5, 104)];
    const tp1 = replayJournalEntry(longItem(), bars);
    const grown = [bars[0], bar(0, 101, 116, 99.5, 114)];
    assert.equal(replayJournalEntry(tp1, grown).status, 'TP2');
});

test('G3: takipten ÖNCEKİ gün içi dip, başlangıç mumunda SL sayılmaz', () => {
    // Takip anında başlangıç mumunun düşüğü 94 idi (SL 95'in altında) ama fiyat şimdi 100
    const item = longItem({ trackBarTime: T0 - DAY, trackBarHigh: 101, trackBarLow: 94 });
    const bars = [bar(-1, 97, 101, 94, 100)];
    const r = replayJournalEntry(item, bars);
    assert.equal(r.status, 'OPEN');
    assert.equal(r.lastPrice, 100);
});

test('G3: takipten SONRA başlangıç mumunda görülen yeni dip SL sayılır (yeni mum olmasa bile)', () => {
    const item = longItem({ trackBarTime: T0 - DAY, trackBarHigh: 101, trackBarLow: 97 });
    // Mum sonra 94,5'e kadar indi ve 96'dan kapandı
    const r = replayJournalEntry(item, [bar(-1, 98, 101, 94.5, 96)]);
    assert.equal(r.status, 'SL');
});

test('G3: başlangıç mumu bilgisi olmayan eski kayıtta başlangıç mumunun fitili kullanılmaz', () => {
    const r = replayJournalEntry(longItem(), [bar(-1, 97, 101, 94, 100)]);
    assert.equal(r.status, 'OPEN');
});

test('Kapanmış kayıt yeniden oynatmada değişmez; mum verisi eksikse TP1 geri alınmaz', () => {
    const closed = longItem({ status: 'SL', realizedR: -1.02 });
    assert.equal(replayJournalEntry(closed, [bar(0, 101, 120, 100, 118)]).status, 'SL');
    // Başka cihazdan TP1 gelmiş, elimizdeki mumlarda TP1 yok → TP1 korunur
    const tp1 = longItem({ status: 'TP1', hitTp1: true });
    const r = replayJournalEntry(tp1, [bar(0, 101, 103, 100.5, 102)]);
    assert.equal(r.status, 'TP1');
    assert.equal(r.hitTp1, true);
});

test('Başlangıç mumu bilgisi buluta (coachMetaJson) yazılır ve geri okunur', () => {
    const item = longItem({ trackBarTime: T0 - DAY, trackBarHigh: 101, trackBarLow: 94, createdAt: Date.now() });
    const payload = sanitizeJournalPayload(item, 'owner1');
    const back = cloudDocToLocalJournal(payload);
    assert.equal(back.trackBarTime, T0 - DAY);
    assert.equal(back.trackBarHigh, 101);
    assert.equal(back.trackBarLow, 94);
});
