// B2 (docs/mantik-denetimi.md): güçlü gövdeli Yutan mum "Marubozu" diye etiketlenmemeli
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCandleConfirm } from '../js/patternEngine.js';

function base(count) {
    const bars = [];
    for (let i = 0; i < count; i++) {
        const c = 100 + Math.sin(i * 0.7) * 0.6;
        bars.push({ time: 1700000000 + i * 86400, open: c - 0.2, high: c + 0.6, low: c - 0.8, close: c, volume: 100000 });
    }
    return bars;
}

test('B2: önceki kırmızı gövdeyi yutan, fitilsiz güçlü yeşil mum Yutan sayılır', () => {
    const bars = base(30);
    const t = bars[29].time;
    bars.push({ time: t + 86400, open: 100.6, high: 100.7, low: 99.3, close: 99.4, volume: 120000 });   // kırmızı
    bars.push({ time: t + 172800, open: 99.3, high: 102.6, low: 99.2, close: 102.5, volume: 200000 }); // gövde %94, yutuyor
    const res = detectCandleConfirm(bars, null, false);
    assert.equal(res.found, true);
    assert.match(res.name, /Yutan/, `beklenen Yutan, gelen: ${res.name}`);
});

test('B2: tek başına güçlü yeşil gövde (yutma yok) hâlâ Marubozu', () => {
    const bars = base(30);
    const t = bars[29].time;
    bars.push({ time: t + 86400, open: 99.8, high: 100.6, low: 99.7, close: 100.5, volume: 120000 });   // yeşil
    bars.push({ time: t + 172800, open: 100.5, high: 103.1, low: 100.4, close: 103.0, volume: 200000 });
    const res = detectCandleConfirm(bars, null, false);
    assert.equal(res.found, true);
    assert.match(res.name, /Marubozu/, `beklenen Marubozu, gelen: ${res.name}`);
});
