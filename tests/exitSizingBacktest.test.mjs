import test from 'node:test';
import assert from 'node:assert/strict';
import { EXIT_VARIANTS, simulateExit } from '../js/exitSizingBacktest.js';
import { prepareSymbol, simulateFixedTrades } from '../js/momentumBacktest.js';

const DAY = 86400;
const T0 = Date.UTC(2012, 0, 2) / 1000;
const FEE = 0.0015;

/** Adım dizisinden bar üretir: open = önceki kapanış, close = open + adım, yüksek/düşük ±1 (TR = |adım| + 2). */
function barsFromSteps(steps, start = 100) {
    const out = [];
    let c = start;
    steps.forEach((s, k) => {
        const o = c;
        c = o + s;
        out.push({ time: T0 + k * DAY, open: o, high: Math.max(o, c) + 1, low: Math.min(o, c) - 1, close: c, volume: 1000 });
    });
    return out;
}

const feeR = (entry, risk) => (entry * FEE) / risk;

function lcg(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

test('EXIT_VARIANTS sırası ve hold günleri sabit', () => {
    assert.deepEqual(EXIT_VARIANTS.map(v => v.id), ['e0_mevcut', 'h10', 'h20', 'h45', 't_atr', 't_st']);
    assert.deepEqual(EXIT_VARIANTS.filter(v => v.kind === 'hold').map(v => v.holdDays), [10, 20, 45]);
    assert.deepEqual(EXIT_VARIANTS.filter(v => v.kind === 'stop').map(v => v.id), ['e0_mevcut', 't_atr', 't_st']);
    assert.ok(Object.isFrozen(EXIT_VARIANTS));
});

test('simulateExit: h10 girişten itibaren 10. barın kapanışında çıkar', () => {
    const bars = barsFromSteps(new Array(120).fill(0.5));
    const prep = prepareSymbol('AAA', bars);
    const i = 30;
    const t = simulateExit(prep, i, 'h10');
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    assert.equal(t.entryIdx, i + 1);
    assert.equal(t.exitIdx, i + 10);
    assert.equal(t.holdDays, 10);
    assert.equal(t.symbol, 'AAA');
    assert.equal(t.exitId, 'h10');
    assert.ok(Math.abs(t.r - ((bars[i + 10].close - entry) / risk - feeR(entry, risk))) < 1e-9);
    assert.ok(Math.abs(t.pctRet - (t.r * risk) / entry) < 1e-12);
});

test('simulateExit: çıkış penceresi veri dışına taşarsa null', () => {
    const bars = barsFromSteps(new Array(80).fill(0.5));
    const prep = prepareSymbol('AAA', bars);
    assert.equal(simulateExit(prep, 60, 'h45'), null);
    assert.equal(simulateExit(prep, 60, 't_atr'), null);
    assert.equal(simulateExit(prep, 79, 'h10'), null);
});

test('simulateExit: e0_mevcut momentumBacktest simulateFixedTrades ile aynı r\'yi verir', () => {
    const rnd = lcg(5);
    const steps = Array.from({ length: 400 }, () => (rnd() - 0.48) * 3);
    const bars = barsFromSteps(steps, 200);
    const prep = prepareSymbol('BBB', bars);
    let checked = 0;
    for (const i of [60, 120, 200, 260]) {
        const ref = simulateFixedTrades(prep, [i])[0];
        const t = simulateExit(prep, i, 'e0_mevcut');
        if (!ref) { assert.equal(t, null); continue; }
        assert.equal(Number(t.r.toFixed(3)), ref.r);
        assert.equal(t.exitTime, ref.exitTime);
        checked++;
    }
    assert.ok(checked >= 3);
});

test('simulateExit: t_atr en yüksek kapanış − 3×ATR iz stopu yalnız yukarı kayar, değince stoptan çıkar', () => {
    // 50 bar yükseliş, sonra düşüş; TR sabit 2,5 → ATR 2,5
    const bars = barsFromSteps([...new Array(50).fill(0.5), ...new Array(40).fill(-0.5)]);
    const prep = prepareSymbol('AAA', bars);
    const i = 30;
    const t = simulateExit(prep, i, 't_atr');
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    const peak = bars[49].close;
    const stop = peak - 3 * prep.atr[49];
    // düşüşte low = close − 1; stop'a değen ilk bar
    let f = 50;
    while (bars[f].low > stop) f++;
    assert.equal(t.exitIdx, f);
    assert.ok(Math.abs(t.r - ((stop - entry) / risk - feeR(entry, risk))) < 1e-9);
});

test('simulateExit: t_atr gap ile stop altı açılışta açılıştan çıkar, kayıp en çok 2,5R', () => {
    const bars = barsFromSteps(new Array(100).fill(0.5));
    const i = 30;
    const g = bars[i + 1].open - 20;
    bars[i + 2] = { ...bars[i + 2], open: g, high: g + 1, low: g - 1, close: g };
    const prep = prepareSymbol('AAA', bars);
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    for (const id of ['t_atr', 't_st']) {
        const t = simulateExit(prep, i, id);
        assert.equal(t.exitIdx, i + 2, id);
        assert.ok(Math.abs(t.r - (-2.5 - feeR(entry, risk))) < 1e-9, id);
    }
});

test('simulateExit: t_st Supertrend yönü -1 olduğu ilk barın kapanışında çıkar', () => {
    const bars = barsFromSteps([...new Array(50).fill(0.5), ...new Array(40).fill(-0.5)]);
    const prep = prepareSymbol('AAA', bars);
    const i = 30;
    const t = simulateExit(prep, i, 't_st');
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    let f = i + 1;
    while (prep.st.dir[f] !== -1) f++;
    assert.ok(f > 50 && f < i + 1 + 45);
    assert.equal(t.exitIdx, f);
    assert.ok(Math.abs(t.r - ((bars[f].close - entry) / risk - feeR(entry, risk))) < 1e-9);
});

test('simulateExit: t_atr ve t_st 45 bar dolunca son barın kapanışında çıkar', () => {
    const bars = barsFromSteps(new Array(120).fill(0.5));
    const prep = prepareSymbol('AAA', bars);
    const i = 30;
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    for (const id of ['t_atr', 't_st']) {
        const t = simulateExit(prep, i, id);
        assert.equal(t.exitIdx, i + 1 + 45, id);
        assert.equal(t.holdDays, 46, id);
        assert.ok(Math.abs(t.r - ((bars[i + 46].close - entry) / risk - feeR(entry, risk))) < 1e-9, id);
    }
});

test('simulateExit: t_atr kârdayken stop altına gap açılışta kâr açılıştan bir kez yazılır', () => {
    const bars = barsFromSteps(new Array(100).fill(0.5));
    const i = 30;
    const f = i + 30;
    const prepPre = prepareSymbol('AAA', bars);
    const entry = bars[i + 1].open;
    const g = bars[f - 1].close - 10; // iz stopu (≈ kapanış − 7,5) altında ama girişin üstünde
    assert.ok(g > entry);
    bars[f] = { ...bars[f], open: g, high: g + 1, low: g - 1, close: g };
    const prep = prepareSymbol('AAA', bars);
    const risk = 2 * prepPre.atr[i];
    const t = simulateExit(prep, i, 't_atr');
    assert.equal(t.exitIdx, f);
    assert.ok(Math.abs(t.r - ((g - entry) / risk - feeR(entry, risk))) < 1e-9);
});
