// Y1 (docs/mantik-denetimi.md): OBV uyumsuzluk eşiği yarım mum hacmiydi; neredeyse her eşit dipte "birikim" üretiyordu
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeOBV, obvDivergenceMinDelta } from '../js/indicators.js';

const V = 100000;

// Eşit iki dip (20 ve 40. mum); aralarında eşit sayıda yükselen/düşen mum → OBV farkı yalnız 25. mumun ek hacmi (extra)
function twinDips(extra) {
    const knots = [[0, 120], [20, 100], [30, 110], [40, 100], [44, 102]];
    const bars = [];
    for (let k = 0; k < knots.length - 1; k++) {
        const [i0, p0] = knots[k];
        const [i1, p1] = knots[k + 1];
        const last = k === knots.length - 2;
        for (let i = i0; last ? i <= i1 : i < i1; i++) {
            const c = p0 + (p1 - p0) * (i - i0) / (i1 - i0);
            bars.push({ time: 1700000000 + i * 86400, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: i === 25 ? V + extra : V });
        }
    }
    return bars;
}

test('Y1: eşik mum farkının kareköküyle büyür', () => {
    assert.ok(Math.abs(obvDivergenceMinDelta(V, 4) - V * 2 * 0.75) < 1e-6);
    assert.ok(obvDivergenceMinDelta(V, 20) > obvDivergenceMinDelta(V, 5));
});

test('Y1: 20 mum arayla 1,5 mumluk OBV farkı birikim sayılmaz', () => {
    const r = analyzeOBV(twinDips(1.5 * V));
    assert.equal(r.bullDiv, null);
});

test('Y1: belirgin OBV artışı (6 mum hacmi) hâlâ pozitif uyumsuzluk', () => {
    const r = analyzeOBV(twinDips(6 * V));
    assert.ok(r.bullDiv, 'pozitif uyumsuzluk bekleniyordu');
    assert.equal(r.bullDiv.idx1, 20);
    assert.equal(r.bullDiv.idx2, 40);
});
