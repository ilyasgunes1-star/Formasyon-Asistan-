import test from 'node:test';
import assert from 'node:assert/strict';
import { historyPlan, initialRangeDays, marketTz, quotesRefreshMs, refreshMs, sourceLabel, tailPlan } from '../js/data/timeframes.js';

const d = iso => new Date(iso);

test('piyasa saat dilimi', () => {
    assert.equal(marketTz('us'), 'America/New_York');
    assert.equal(marketTz('bist'), 'Europe/Istanbul');
    assert.equal(marketTz('crypto'), 'Europe/Istanbul');
});

test('geçmiş planı', () => {
    assert.deepEqual(historyPlan('yahoo', '1h'), { interval: '60m', range: '1y', aggregate: false });
    assert.deepEqual(historyPlan('yahoo', '4h'), { interval: '60m', range: '2y', aggregate: true });
    assert.deepEqual(historyPlan('yahoo', '1d'), { interval: '1d', range: '10y', aggregate: false });
    assert.deepEqual(historyPlan('yahoo', '1w'), { interval: '1wk', range: 'max', aggregate: false });
    assert.deepEqual(historyPlan('binance', '1h'), { interval: '1h', days: 365 });
    assert.deepEqual(historyPlan('binance', '4h'), { interval: '4h', days: 730 });
    assert.deepEqual(historyPlan('binance', '1d'), { interval: '1d', days: 3650 });
    assert.deepEqual(historyPlan('binance', '1w'), { interval: '1w', days: null });
});

test('kuyruk planı', () => {
    assert.deepEqual(tailPlan('yahoo', '1h'), { interval: '60m', range: '1d', aggregate: false });
    assert.deepEqual(tailPlan('yahoo', '4h'), { interval: '60m', range: '5d', aggregate: true });
    assert.deepEqual(tailPlan('yahoo', '1d'), { interval: '1d', range: '5d', aggregate: false });
    assert.deepEqual(tailPlan('yahoo', '1w'), { interval: '1wk', range: '1mo', aggregate: false });
    assert.deepEqual(tailPlan('binance', '4h'), { interval: '4h', limit: 3 });
});

test('ABD yenileme: ön seans, açık, sonrası 5 sn; kapalı 1 dk', () => {
    assert.equal(refreshMs('us', 'yahoo', d('2026-12-08T10:00:00Z'), { live: false }), 5000); // Salı 05:00 NY
    assert.equal(refreshMs('us', 'yahoo', d('2026-12-08T16:00:00Z'), { live: false }), 5000); // 11:00
    assert.equal(refreshMs('us', 'yahoo', d('2026-12-08T23:00:00Z'), { live: false }), 5000); // 18:00
    assert.equal(refreshMs('us', 'yahoo', d('2026-12-09T02:00:00Z'), { live: false }), 60000); // 21:00
    assert.equal(refreshMs('us', 'yahoo', d('2026-12-12T16:00:00Z'), { live: false }), 60000); // Cumartesi
});

test('BIST yenileme 09:30–18:10 hafta içi 15 sn', () => {
    assert.equal(refreshMs('bist', 'yahoo', d('2026-12-08T06:35:00Z'), { live: false }), 15000); // 09:35
    assert.equal(refreshMs('bist', 'yahoo', d('2026-12-08T06:25:00Z'), { live: false }), 60000); // 09:25
    assert.equal(refreshMs('bist', 'yahoo', d('2026-12-08T15:05:00Z'), { live: false }), 15000); // 18:05
    assert.equal(refreshMs('bist', 'yahoo', d('2026-12-08T15:15:00Z'), { live: false }), 60000); // 18:15
    assert.equal(refreshMs('bist', 'yahoo', d('2026-12-13T09:00:00Z'), { live: false }), 60000); // Pazar
});

test('kripto yenileme', () => {
    const now = d('2026-12-12T16:00:00Z');
    assert.equal(refreshMs('crypto', 'binance', now, { live: true }), null);
    assert.equal(refreshMs('crypto', 'binance', now, { live: false }), 5000);
    assert.equal(refreshMs('crypto', 'yahoo', now, { live: false }), 5000);
});

test('favori yenileme', () => {
    const sat = d('2026-12-12T16:00:00Z');
    assert.equal(quotesRefreshMs(['us', 'bist'], sat), 60000);
    assert.equal(quotesRefreshMs(['us', 'crypto'], sat), 15000);
    assert.equal(quotesRefreshMs(['us'], d('2026-12-08T16:00:00Z')), 15000);
    assert.equal(quotesRefreshMs([], sat), 60000);
});

test('ilk görünüm günleri', () => {
    assert.deepEqual(['1h', '4h', '1d', '1w'].map(initialRangeDays), [30, 90, 182, 1095]);
});

test('kaynak etiketleri', () => {
    assert.equal(sourceLabel({ market: 'crypto', source: 'binance', ms: null, live: true }), 'Binance · canlı');
    assert.equal(sourceLabel({ market: 'crypto', source: 'binance', ms: 5000, live: false }), 'Binance · 5 sn');
    assert.equal(sourceLabel({ market: 'crypto', source: 'yahoo', ms: 5000, live: false }), 'Yahoo · 5 sn');
    assert.equal(sourceLabel({ market: 'us', source: 'yahoo', ms: 5000, live: false }), 'Yahoo · 5 sn');
    assert.equal(sourceLabel({ market: 'bist', source: 'yahoo', ms: 15000, live: false }), 'Yahoo · 15 sn · ~15 dk gecikmeli');
    assert.equal(sourceLabel({ market: 'us', source: 'yahoo', ms: 60000, live: false }), 'Yahoo · 1 dk · piyasa kapalı');
    assert.equal(sourceLabel({ market: 'bist', source: 'yahoo', ms: 60000, live: false }), 'Yahoo · 1 dk · piyasa kapalı');
});

test('boşluğa göre kuyruk: kısa boşlukta temel plan, uzunda genişler, çok uzunda yeniden yükleme', async () => {
    const { tailFor } = await import('../js/data/timeframes.js');
    const H = 3600;
    assert.deepEqual(tailFor('yahoo', '1h', 2 * H), { interval: '60m', range: '1d', aggregate: false });
    assert.deepEqual(tailFor('yahoo', '1h', 18 * H), { interval: '60m', range: '5d', aggregate: false });
    assert.deepEqual(tailFor('yahoo', '1h', 10 * 24 * H), { interval: '60m', range: '1mo', aggregate: false });
    assert.equal(tailFor('yahoo', '1h', 40 * 24 * H), null);
    assert.deepEqual(tailFor('yahoo', '4h', 3 * 24 * H), { interval: '60m', range: '5d', aggregate: true });
    assert.deepEqual(tailFor('yahoo', '1d', 3 * 24 * H), { interval: '1d', range: '5d', aggregate: false });
    assert.deepEqual(tailFor('yahoo', '1d', 20 * 24 * H), { interval: '1d', range: '1mo', aggregate: false });
    assert.equal(tailFor('yahoo', '1d', 40 * 24 * H), null);
    assert.deepEqual(tailFor('yahoo', '1w', 20 * 24 * H), { interval: '1wk', range: '1mo', aggregate: false });
    assert.equal(tailFor('yahoo', '1w', 40 * 24 * H), null);
    assert.deepEqual(tailFor('binance', '1h', 30 * 60), { interval: '1h', limit: 3 });
    assert.deepEqual(tailFor('binance', '1h', 8 * H), { interval: '1h', limit: 10 });
    assert.deepEqual(tailFor('binance', '4h', 8 * H), { interval: '4h', limit: 4 });
    assert.equal(tailFor('binance', '1h', 1200 * H), null);
});
