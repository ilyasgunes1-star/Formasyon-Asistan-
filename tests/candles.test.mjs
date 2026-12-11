import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregate4h, mergeTail, toChartTime } from '../js/data/candles.js';
import { localTime } from '../js/session.js';

const NY = 'America/New_York';
const IST = 'Europe/Istanbul';
const hhmm = (t, tz) => { const m = localTime(new Date(t * 1000), tz).min; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
function day(startIso, count) {
    const s = Date.parse(startIso) / 1000;
    return Array.from({ length: count }, (_, i) => ({ t: s + i * 3600, o: 10 + i, h: 20 + i, l: 5 + i, c: 11 + i, v: 100 }));
}

test('ABD günü 7 mum → 09:30 (4 mum) ve 13:30 (3 mum)', () => {
    const bars = day('2026-12-10T14:30:00Z', 7);
    const out = aggregate4h(bars, { tz: NY, crypto: false });
    assert.deepEqual(out.map(b => hhmm(b.t, NY)), ['09:30', '13:30']);
    assert.deepEqual(out[0], { t: bars[0].t, o: 10, h: 23, l: 5, c: 14, v: 400 });
    assert.deepEqual(out[1], { t: bars[4].t, o: 14, h: 26, l: 9, c: 17, v: 300 });
});

test('BIST 09:30–17:30 9 mum → 09:30, 13:30, 17:30', () => {
    const out = aggregate4h(day('2026-12-10T06:30:00Z', 9), { tz: IST, crypto: false });
    assert.deepEqual(out.map(b => hhmm(b.t, IST)), ['09:30', '13:30', '17:30']);
});

test('kripto UTC 4 saatlik dilimler', () => {
    const bars = day('2026-12-10T02:00:00Z', 4);
    const out = aggregate4h(bars, { tz: IST, crypto: true });
    assert.deepEqual(out.map(b => new Date(b.t * 1000).toISOString().slice(11, 16)), ['00:00', '04:00']);
    assert.equal(out[0].v, 200);
});

test('yaz saati geçişi haftasında demetler yerel 09:30', () => {
    const bars = [...day('2026-03-06T14:30:00Z', 7), ...day('2026-03-09T13:30:00Z', 7)];
    const out = aggregate4h(bars, { tz: NY, crypto: false });
    assert.deepEqual(out.map(b => hhmm(b.t, NY)), ['09:30', '13:30', '09:30', '13:30']);
});

test('eksik mumlu günde demet sınırı zamana göre', () => {
    const bars = day('2026-12-10T14:30:00Z', 7).filter((_, i) => i !== 1);
    const out = aggregate4h(bars, { tz: NY, crypto: false });
    assert.deepEqual(out.map(b => hhmm(b.t, NY)), ['09:30', '13:30']);
    assert.equal(out[0].v, 300);
});

test('mergeTail aynı zamanı değiştirir, yeniyi ekler, eskileri korur, girdiyi değiştirmez', () => {
    const base = [{ t: 1, c: 1 }, { t: 2, c: 2 }, { t: 3, c: 3 }];
    const snapshot = JSON.stringify(base);
    const out = mergeTail(base, [{ t: 3, c: 30 }, { t: 4, c: 4 }]);
    assert.deepEqual(out, [{ t: 1, c: 1 }, { t: 2, c: 2 }, { t: 3, c: 30 }, { t: 4, c: 4 }]);
    assert.equal(JSON.stringify(base), snapshot);
    assert.deepEqual(mergeTail(base, []), base);
    assert.notEqual(mergeTail(base, []), base);
});

test('toChartTime gün içi yerel saate kaydırır, günlük/haftalık tarih dizgisi', () => {
    const summer = Date.parse('2026-07-01T13:30:00Z') / 1000;
    assert.equal(toChartTime(summer, '1h', NY), summer - 4 * 3600);
    const winter = Date.parse('2026-12-10T14:30:00Z') / 1000;
    assert.equal(toChartTime(winter, '4h', NY), winter - 5 * 3600);
    assert.equal(toChartTime(winter, '4h', IST), winter + 3 * 3600);
    assert.equal(toChartTime(winter, '1d', NY), '2026-12-10');
    assert.equal(toChartTime(Date.parse('2026-12-07T05:00:00Z') / 1000, '1w', NY), '2026-12-07');
});
