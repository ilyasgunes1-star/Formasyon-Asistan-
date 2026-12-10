// V1 (docs/mantik-denetimi.md): Türkçe CSV (ondalık virgül, ; ayırıcı, GG.AA.YYYY tarih) ve OHLC tutarlılığı
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvText } from '../js/dataService.js';

function rows(fmt, n = 30) {
    const out = ['Tarih;Açılış;Yüksek;Düşük;Kapanış;Hacim'];
    for (let i = 0; i < n; i++) out.push(fmt(i));
    return out.join('\n');
}
const pad = x => String(x).padStart(2, '0');

test('V1: ; ayırıcılı ve ondalık virgüllü satırlar doğru okunur', () => {
    const csv = rows(i => `2026-01-${pad(i + 1)};123,45;124,10;122,50;123,90;1000`);
    const bars = parseCsvText(csv);
    assert.equal(bars.length, 30);
    assert.deepEqual({ ...bars[0], time: 0 }, { time: 0, open: 123.45, high: 124.1, low: 122.5, close: 123.9, volume: 1000 });
});

test('V1: binlik noktalı Türkçe sayılar (1.234,56) okunur', () => {
    const bars = parseCsvText(rows(i => `2026-01-${pad(i + 1)};1.234,50;1.240,00;1.230,25;1.238,75;1.500.000`));
    assert.equal(bars[0].open, 1234.5);
    assert.equal(bars[0].low, 1230.25);
    assert.equal(bars[0].volume, 1500000);
});

test('V1: GG.AA.YYYY ve GG/AA/YYYY tarihleri (isteğe bağlı saatle) tanınır', () => {
    const a = parseCsvText(rows(i => `${pad(i + 1)}.01.2026;10,0;11,0;9,5;10,5;1`));
    assert.equal(a[0].time, Date.UTC(2026, 0, 1) / 1000);
    const b = parseCsvText(rows(i => `${pad(i + 1)}/01/2026 14:30;10,0;11,0;9,5;10,5;1`));
    assert.equal(b[0].time, Date.UTC(2026, 0, 1, 14, 30) / 1000);
});

test('V1: virgül ayırıcılı nokta ondalıklı (İngilizce) CSV eskisi gibi çalışır', () => {
    const csv = ['Date,Open,High,Low,Close,Volume', ...Array.from({ length: 30 }, (_, i) => `2026-01-${pad(i + 1)},123.45,124.10,122.50,123.90,1000`)].join('\n');
    const bars = parseCsvText(csv);
    assert.equal(bars[0].open, 123.45);
    assert.equal(bars[0].close, 123.9);
});

test('V1: OHLC tutarsız satırlar (yüksek < kapanış, düşük > açılış) atlanır', () => {
    const line = i => (i === 3
        ? `2026-01-${pad(i + 1)},123.45,120.00,122.50,123.90,1000`
        : i === 7
            ? `2026-01-${pad(i + 1)},123.45,124.10,123.60,123.90,1000`
            : `2026-01-${pad(i + 1)},123.45,124.10,122.50,123.90,1000`);
    const csv = Array.from({ length: 30 }, (_, i) => line(i)).join('\n');
    assert.equal(parseCsvText(csv).length, 28);
});
