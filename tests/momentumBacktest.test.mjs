import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildMomentumVariants,
    momentumScore,
    buildRankIndex
} from '../js/momentumBacktest.js';

const DAY = 86400;
const T0 = Date.UTC(2010, 0, 4) / 1000;

function makeBars(closes, { start = T0, vol = 1000000, opens = null, highs = null, vols = null } = {}) {
    return closes.map((c, i) => ({
        time: start + i * DAY,
        open: opens ? opens[i] : c,
        high: highs ? highs[i] : c,
        low: c,
        close: c,
        volume: vols ? vols[i] : vol
    }));
}

const linear = (n, slope, base = 100) => Array.from({ length: n }, (_, i) => base + slope * i);
const expo = (n, g, base = 100) => Array.from({ length: n }, (_, i) => base * Math.pow(1 + g, i));

function universeOf(count, n = 300) {
    return Array.from({ length: count }, (_, k) => ({ symbol: `S${String(k).padStart(2, '0')}`, bars: makeBars(expo(n, 0.0005 * (k + 1))) }));
}

test('buildMomentumVariants: 12 M + 2 G, idler benzersiz', () => {
    const v = buildMomentumVariants();
    assert.equal(v.length, 14);
    assert.equal(v.filter(x => x.family === 'M').length, 12);
    assert.equal(v.filter(x => x.family === 'G').length, 2);
    assert.equal(new Set(v.map(x => x.id)).size, 14);
    assert.ok(v.some(x => x.id === 'm_252_10_high52'));
    assert.ok(v.some(x => x.id === 'g_7'));
});

test('momentumScore: 12-1 ay getirisi ve geçmiş şartı', () => {
    const b = makeBars(linear(300, 1));
    assert.ok(Math.abs(momentumScore(b, 299, 252) - (b[278].close / b[47].close - 1)) < 1e-12);
    assert.ok(Number.isNaN(momentumScore(b, 272, 126)));
    assert.ok(Number.isFinite(momentumScore(b, 273, 126)));
});

test('buildRankIndex: en güçlü hisse 1, en zayıf 1/N', () => {
    const uni = universeOf(25);
    const idx = buildRankIndex(uni);
    const last = 299;
    assert.equal(idx.get('S24')[252][last], 1);
    assert.ok(Math.abs(idx.get('S00')[252][last] - 1 / 25) < 1e-12);
    assert.ok(Number.isNaN(idx.get('S00')[252][100]));
});

test('buildRankIndex: gelecek bar değişse geçmiş yüzdelik değişmez', () => {
    const uni = universeOf(25);
    const before = buildRankIndex(uni);
    const changed = uni.map(u => ({ symbol: u.symbol, bars: u.bars.map(b => ({ ...b })) }));
    for (let i = 280; i < 300; i++) changed[3].bars[i].close *= i % 2 ? 3 : 0.2;
    const after = buildRankIndex(changed);
    for (const u of uni) {
        for (let i = 0; i <= 279; i++) {
            const a = before.get(u.symbol)[252][i];
            const b = after.get(u.symbol)[252][i];
            assert.ok((Number.isNaN(a) && Number.isNaN(b)) || a === b, `${u.symbol} ${i}`);
        }
    }
});

test('buildRankIndex: o gün barı olmayan hisse sıralamaya girmez', () => {
    const uni = universeOf(25);
    const gapDay = uni[0].bars[290].time;
    uni[0] = { symbol: uni[0].symbol, bars: uni[0].bars.filter(b => b.time !== gapDay) };
    const idx = buildRankIndex(uni);
    // S24 en güçlü; o gün payda 24
    assert.equal(idx.get('S24')[252][290], 1);
    assert.ok(Math.abs(idx.get('S01')[252][290] - 1 / 24) < 1e-12);
});

test('buildRankIndex: evren 20\'den küçükse NaN', () => {
    const idx = buildRankIndex(universeOf(10));
    for (const arr of idx.values()) {
        assert.ok([...arr[126], ...arr[252]].every(Number.isNaN));
    }
});
