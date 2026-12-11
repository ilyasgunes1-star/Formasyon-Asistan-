import test from 'node:test';
import assert from 'node:assert/strict';
import { HEATMAP_SETS, HEAT_PERIODS, HEAT_TZ, PERIOD_LABELS, changeFor, heatLevel, referenceClose, shiftDate } from '../js/heatmap.js';
import { normalizeSymbol } from '../js/markets.js';

const NY = 'America/New_York';

/** NY 09:30 açılışlı iş günleri serisi; c = sıra + 1. */
function nySeries(from, to) {
    const t = [];
    for (let d = new Date(`${from}T14:30:00Z`); d <= new Date(`${to}T14:30:00Z`); d = new Date(d.getTime() + 86400e3)) {
        const wd = d.getUTCDay();
        if (wd !== 0 && wd !== 6) t.push(d.getTime() / 1000);
    }
    return { t, c: t.map((_, i) => i + 1) };
}
const ymdOf = s => new Date(s * 1000).toISOString().slice(0, 10);
const closeOn = (series, ymd) => series.c[series.t.findIndex(x => ymdOf(x) === ymd)];

test('sabitler', () => {
    assert.deepEqual(HEAT_PERIODS, ['1d', '1w', '1m']);
    assert.deepEqual(PERIOD_LABELS, { '1d': '1G', '1w': '1H', '1m': '1A' });
    assert.deepEqual(HEAT_TZ, { us: NY, bist: 'Europe/Istanbul', crypto: 'UTC' });
});

test('shiftDate hafta ve ay, ay sonu sınırlanır', () => {
    assert.equal(shiftDate('2026-12-11', '1w'), '2026-12-04');
    assert.equal(shiftDate('2026-03-31', '1m'), '2026-02-28');
    assert.equal(shiftDate('2028-03-31', '1m'), '2028-02-29');
    assert.equal(shiftDate('2026-01-15', '1m'), '2025-12-15');
    assert.equal(shiftDate('2026-01-03', '1w'), '2025-12-27');
});

test('referenceClose iş günü, hafta sonu ve ay', () => {
    const s = nySeries('2026-11-02', '2026-12-11');
    assert.equal(referenceClose(s, new Date('2026-12-11T18:00:00Z'), NY, '1w'), closeOn(s, '2026-12-04'));
    assert.equal(referenceClose(s, new Date('2026-12-13T18:00:00Z'), NY, '1w'), closeOn(s, '2026-12-04'));
    assert.equal(referenceClose(s, new Date('2026-12-11T18:00:00Z'), NY, '1m'), closeOn(s, '2026-11-11'));
});

test('referenceClose bugünün çubuğunu asla seçmez, yetersiz seride null', () => {
    const s = nySeries('2026-12-11', '2026-12-11');
    assert.equal(referenceClose(s, new Date('2026-12-11T18:00:00Z'), NY, '1w'), null);
    assert.equal(referenceClose(undefined, new Date(), NY, '1w'), null);
    assert.equal(referenceClose({ t: [], c: [] }, new Date(), NY, '1w'), null);
    // seri hedeften sonra başlıyorsa (eski Worker 1 günlük seri döndü) null
    const late = nySeries('2026-12-08', '2026-12-11');
    assert.equal(referenceClose(late, new Date('2026-12-11T18:00:00Z'), NY, '1w'), null);
});

test('referenceClose kripto UTC günlük mumlar', () => {
    const t = [];
    for (let i = 0; i < 40; i++) t.push(Date.UTC(2026, 10, 2 + i) / 1000);
    const s = { t, c: t.map((_, i) => i + 1) };
    assert.equal(referenceClose(s, new Date('2026-12-11T01:00:00Z'), 'UTC', '1w'), closeOn(s, '2026-12-04'));
});

test('changeFor', () => {
    assert.equal(changeFor('1d', { fiyat: 110, degisim: 0.1 }, null), 0.1);
    assert.ok(Math.abs(changeFor('1w', { fiyat: 110 }, 100) - 0.1) < 1e-12);
    assert.equal(changeFor('1w', { fiyat: 110 }, null), null);
    assert.equal(changeFor('1m', undefined, 100), null);
    assert.equal(changeFor('1d', undefined, null), null);
});

test('heatLevel kademeleri', () => {
    assert.equal(heatLevel(null, '1d'), null);
    assert.equal(heatLevel(0.0005, '1d'), 0);
    assert.equal(heatLevel(0.0075, '1d'), 1);
    assert.equal(heatLevel(0.0076, '1d'), 2);
    assert.equal(heatLevel(0.03, '1d'), 4);
    assert.equal(heatLevel(0.2, '1d'), 4);
    assert.equal(heatLevel(-0.045, '1w'), -3);
    assert.equal(heatLevel(0.12, '1m'), 4);
    assert.equal(heatLevel(-0.0005, '1d'), 0);
});

test('HEATMAP_SETS uzunlukları ve geçerli semboller', () => {
    assert.equal(HEATMAP_SETS.us.length, 18);
    assert.equal(HEATMAP_SETS.bist.length, 20);
    assert.equal(HEATMAP_SETS.crypto.length, 50);
    for (const m of ['us', 'bist', 'crypto']) {
        const counts = {};
        for (const it of HEATMAP_SETS[m]) {
            assert.equal(normalizeSymbol(m, it.symbol), it.symbol, `${m}:${it.symbol}`);
            assert.ok(it.etiket);
            counts[it.grup] = (counts[it.grup] || 0) + 1;
        }
        for (const [grup, n] of Object.entries(counts)) {
            assert.equal(n % 2, 0, `${m}:${grup} çift sayıda olmalı (${n})`);
        }
    }
    assert.deepEqual(HEATMAP_SETS.us.slice(0, 6).map(x => x.grup), Array(6).fill('endeks'));
    assert.equal(HEATMAP_SETS.us[6].grup, 'sektor');
    assert.deepEqual(HEATMAP_SETS.bist.slice(0, 4).map(x => x.grup), Array(4).fill('endeks'));
    assert.equal(HEATMAP_SETS.bist[4].grup, 'sektor');
    assert.equal(HEATMAP_SETS.bist[0].etiket, 'BIST 100');
    assert.ok(HEATMAP_SETS.crypto.every(x => x.grup === 'coin'));
});
