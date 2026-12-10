import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildMomentumVariants,
    momentumScore,
    buildRankIndex,
    findMomentumSignals,
    findGapSignals,
    prepareSymbol,
    simulateFixedTrades,
    buildRandomStockTrades,
    buildRandomDayTrades,
    classicMomentumPortfolio,
    selectMomentumCandidate
} from '../js/momentumBacktest.js';
import { PERIOD_SETS } from '../js/signalBacktest.js';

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

const mVar = (trigger, topPct = 0.1) => ({ id: 'x', family: 'M', lookback: 252, topPct, trigger });

test('enter tetiği yalnız dilime giriş gününde', () => {
    const bars = makeBars(linear(6, 1));
    const pct = Float64Array.from([NaN, 0.5, 0.95, 0.95, 0.5, 0.92]);
    assert.deepEqual(findMomentumSignals(bars, pct, mVar('enter')), [2, 5]);
});

test('high52 önceki 252 günün zirvesini ister', () => {
    const closes = Array(260).fill(100);
    closes[259] = 101;
    closes[258] = 100; // eşit kapanış sinyal değil
    const bars = makeBars(closes);
    const pct = new Float64Array(260).fill(1);
    assert.deepEqual(findMomentumSignals(bars, pct, mVar('high52')), [259]);
    const pctLow = new Float64Array(260).fill(0.5);
    assert.deepEqual(findMomentumSignals(bars, pctLow, mVar('high52')), []);
});

test('pullback EMA20 dönüşü ve EMA50 üstü', () => {
    // 150 bar yükseliş, 5 bar sert geri çekilme (EMA20 altı), sonra EMA20 üstüne dönüş
    const up = linear(150, 1, 100);
    const closes = [...up, 240, 236, 233, 231, 230, 252, 254];
    const bars = makeBars(closes);
    const pct = new Float64Array(closes.length).fill(1);
    const sig = findMomentumSignals(bars, pct, mVar('pullback'));
    assert.ok(sig.includes(155), `sinyaller: ${sig}`);
    assert.ok(sig.every(i => i >= 150));
    // aynı desen düşüş trendinde (EMA50 altında) sinyal vermez
    const down = linear(150, -0.5, 200);
    const closes2 = [...down, 118, 116, 115, 114, 113, 120, 121];
    const sig2 = findMomentumSignals(makeBars(closes2), new Float64Array(closes2.length).fill(1), mVar('pullback'));
    assert.deepEqual(sig2, []);
});

test('findGapSignals: %4 boşluk + 3× hacim, iki yön', () => {
    const n = 80;
    const closes = Array(n).fill(100);
    const opens = Array(n).fill(100);
    const vols = Array(n).fill(1000);
    opens[60] = 105; closes[60] = 106; vols[60] = 3000; // yukarı boşluk
    closes[61] = 106; opens[61] = 106;
    for (let i = 62; i < n; i++) { closes[i] = 106; opens[i] = 106; }
    opens[70] = 101; closes[70] = 100; vols[70] = 4000; // aşağı boşluk (106 → 101, −%4,7)
    for (let i = 71; i < n; i++) { closes[i] = 100; opens[i] = 100; }
    const bars = makeBars(closes, { opens, vols });
    const g4 = { id: 'g_4', family: 'G', gapPct: 0.04 };
    assert.deepEqual(findGapSignals(bars, g4), [{ i: 60, dir: 'bull' }, { i: 70, dir: 'bear' }]);
    const vols2 = vols.slice();
    vols2[60] = 2900;
    vols2[70] = 2900;
    assert.deepEqual(findGapSignals(makeBars(closes, { opens, vols: vols2 }), g4), []);
});

// Hafif dalgalı yükseliş: ATR > 0, işlemler kapanır
const wavy = (n, base = 100, slope = 0.2) => Array.from({ length: n }, (_, i) => base + slope * i + 2 * Math.sin(i / 3));
function wavyBars(n, opts = {}) {
    const closes = wavy(n, opts.base, opts.slope);
    return makeBars(closes, { start: opts.start, opens: closes.map((c, i) => (i ? closes[i - 1] : c)), highs: closes.map(c => c + 1) });
}

test('simulateFixedTrades: t+1 açılış girişi, 2 ATR stop', () => {
    const prep = prepareSymbol('AAA', wavyBars(400));
    const tr = simulateFixedTrades(prep, [300], { variantId: 'v' });
    assert.equal(tr.length, 1);
    const t = tr[0];
    assert.equal(t.entryIdx, 301);
    assert.equal(t.entryTime, prep.bars[301].time);
    assert.equal(t.dir, 'bull');
    assert.equal(t.riskAtr, 2);
    assert.equal(t.tp1R, 1.5);
    assert.equal(t.tp2R, 3);
    assert.equal(t.symbol, 'AAA');
    assert.equal(t.variant, 'v');
    assert.ok(Number.isFinite(t.r) && t.exitTime > t.entryTime);
});

test('simulateFixedTrades: açık işlem bitmeden yeni giriş yok', () => {
    const prep = prepareSymbol('AAA', wavyBars(400));
    assert.equal(simulateFixedTrades(prep, [300, 301, 302], { variantId: 'v' }).length, 1);
});

function randomUniverse() {
    const preps = new Map();
    for (const s of ['AAA', 'BBB', 'CCC']) preps.set(s, prepareSymbol(s, wavyBars(400, { base: s === 'BBB' ? 50 : 100 })));
    return preps;
}

test('buildRandomStockTrades: farklı hisse, aynı gün, küme = gerçek sembol', () => {
    const preps = randomUniverse();
    const real = simulateFixedTrades(preps.get('AAA'), [250, 320], { variantId: 'v' });
    const rnd = buildRandomStockTrades(real, preps, { matches: 20, seed: 5 });
    assert.ok(rnd.length > 0);
    const days = new Set(real.map(t => Math.floor(t.entryTime / 86400)));
    for (const r of rnd) {
        assert.equal(r.symbol, 'AAA');
        assert.notEqual(r.matchSymbol, 'AAA');
        assert.ok(days.has(Math.floor(r.entryTime / 86400)));
    }
});

test('buildRandomStockTrades: o gün barı ya da ısınması olmayan hisse seçilmez', () => {
    const preps = new Map();
    preps.set('AAA', prepareSymbol('AAA', wavyBars(400)));
    preps.set('BBB', prepareSymbol('BBB', wavyBars(400)));
    const real = simulateFixedTrades(preps.get('AAA'), [300], { variantId: 'v' });
    const day = Math.floor(real[0].entryTime / 86400);
    preps.set('DDD', prepareSymbol('DDD', wavyBars(400).filter(b => Math.floor(b.time / 86400) !== day)));
    // EEE: o gün var ama yalnız 150 bar geçmişi
    preps.set('EEE', prepareSymbol('EEE', wavyBars(400).slice(150)));
    const rnd = buildRandomStockTrades(real, preps, { matches: 30, seed: 9 });
    assert.ok(rnd.length > 0);
    assert.ok(rnd.every(r => r.matchSymbol === 'BBB'));
});

test('buildRandomStockTrades: aynı tohum aynı sonuç', () => {
    const preps = randomUniverse();
    const real = simulateFixedTrades(preps.get('AAA'), [250, 320], { variantId: 'v' });
    const a = buildRandomStockTrades(real, preps, { seed: 3 });
    const b = buildRandomStockTrades(real, preps, { seed: 3 });
    assert.deepEqual(a, b);
});

test('buildRandomDayTrades: aynı hissede rastgele gün, aynı risk katı', () => {
    const prep = prepareSymbol('AAA', wavyBars(400));
    const real = simulateFixedTrades(prep, [300], { variantId: 'v' });
    const rnd = buildRandomDayTrades(prep, real, { periods: [{ id: 'all', minYear: 2000, maxYear: 2100 }], seed: 2 });
    assert.ok(rnd.length > 0);
    assert.ok(rnd.every(r => r.symbol === 'AAA'));
    assert.ok(PERIOD_SETS.tune.length === 3);
});

const row = (id, lo, deltaLo, cons, family = 'M') => ({ id, family, ciUnion: { lo }, vsStockUnion: { deltaLo }, consistencyPositive: cons });

test('selectMomentumCandidate: üç koşulu geçen en yüksek deltaLo', () => {
    const rows = [
        row('a', -0.01, 0.30, 3),
        row('b', 0.05, 0.20, 1),
        row('c', 0.02, 0.05, 2),
        row('d', 0.04, 0.10, 3),
        row('g', 0.5, 0.9, 3, 'G')
    ];
    const pick = selectMomentumCandidate(rows, { family: 'M' });
    assert.equal(pick.id, 'd');
    assert.equal(pick.family, 'M');
    assert.ok(typeof pick.reason === 'string' && pick.reason.length > 0);
    assert.equal(selectMomentumCandidate(rows, { family: 'G' }).id, 'g');
});

test('selectMomentumCandidate: kimse geçmezse null', () => {
    assert.equal(selectMomentumCandidate([row('a', -0.01, 0.3, 3), row('b', 0.1, -0.01, 3)], { family: 'M' }), null);
});

test('classicMomentumPortfolio: kazanan hisseleri tutar', () => {
    const preps = new Map();
    const uni = [];
    for (let k = 0; k < 25; k++) {
        const g = k < 12 ? -0.0008 - 0.0001 * k : 0.0008 + 0.0001 * k;
        const bars = makeBars(expo(520, g));
        uni.push({ symbol: `S${k}`, bars });
        preps.set(`S${k}`, prepareSymbol(`S${k}`, bars));
    }
    const idx = buildRankIndex(uni);
    const res = classicMomentumPortfolio(preps, idx, { fromTime: uni[0].bars[300].time, toTime: uni[0].bars[519].time, seeds: 20 });
    assert.equal(res.holdings, 3);
    assert.ok(res.momentum.cagr > res.randomMedian.cagr, `${res.momentum.cagr} vs ${res.randomMedian.cagr}`);
    assert.ok(res.momentum.cagr > 0);
});
