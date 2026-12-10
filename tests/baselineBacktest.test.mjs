import test from 'node:test';
import assert from 'node:assert/strict';

import { buildRandomMatchedTrades, RANDOM_MATCHES_PER_TRADE } from '../js/baselineBacktest.js';
import { runSignalBacktest, buildAblationVariants } from '../js/signalBacktest.js';

// Deterministik sentetik seri (günlük adım varsayılan)
function makeSeries({ seed = 1, count = 1500, stepSec = 86400, startYear = 2010, drift = 0.0008, startPrice = 50 } = {}) {
    let s = seed >>> 0;
    const rnd = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
    const t0 = Math.floor(Date.UTC(startYear, 0, 4) / 1000);
    const bars = [];
    let px = startPrice + seed;
    for (let i = 0; i < count; i++) {
        const cyc = Math.sin(i / (9 + seed % 5)) * 0.02 * (1 + 0.6 * Math.sin(i / 47));
        const shock = (rnd() - 0.5) * 0.05;
        const open = px;
        const close = Math.max(1, open * (1 + drift + cyc + shock));
        bars.push({
            time: t0 + i * stepSec,
            open: Number(open.toFixed(4)),
            high: Number((Math.max(open, close) * (1 + rnd() * 0.015)).toFixed(4)),
            low: Number((Math.min(open, close) * (1 - rnd() * 0.015)).toFixed(4)),
            close: Number(close.toFixed(4)),
            volume: Math.round(1e6 * (0.6 + rnd() * 0.9))
        });
        px = close;
    }
    return bars;
}

const yearOf = sec => new Date(sec * 1000).getUTCFullYear();
const realTrade = (bars, year, dir = 'bull') => {
    const i = bars.findIndex(b => yearOf(b.time) === year);
    return { symbol: 'TEST', entryTime: bars[i + 30].time, exitTime: bars[i + 40].time, dir, r: 1, riskAtr: 1.5, tp1R: 1, tp2R: 2 };
};

test('baseline: eşleşmeler aynı dönem, yön ve risk katını taşır', () => {
    const bars = makeSeries({ seed: 3 });
    const real = realTrade(bars, 2012);
    const out = buildRandomMatchedTrades(bars, [real], { symbol: 'TEST' });
    assert.equal(RANDOM_MATCHES_PER_TRADE, 20);
    assert.ok(out.length > 0 && out.length <= 20, `eşleşme sayısı: ${out.length}`);
    for (const m of out) {
        assert.equal(m.dir, 'bull');
        assert.equal(m.symbol, 'TEST');
        assert.equal(m.matchOf, real.entryTime);
        const y = yearOf(m.entryTime);
        assert.ok(y >= 2010 && y <= 2019, `yıl ${y}`);
        assert.ok(m.exitTime >= m.entryTime);
        assert.ok(Number.isFinite(m.r));
    }
});

test('baseline: aynı tohum aynı sonuç, farklı tohum farklı', () => {
    const bars = makeSeries({ seed: 5 });
    const reals = [realTrade(bars, 2011), realTrade(bars, 2013)];
    const a = buildRandomMatchedTrades(bars, reals, { seed: 11 });
    const b = buildRandomMatchedTrades(bars, reals, { seed: 11 });
    const c = buildRandomMatchedTrades(bars, reals, { seed: 12 });
    assert.deepEqual(a, b);
    assert.notDeepEqual(a.map(x => x.entryTime), c.map(x => x.entryTime));
});

test('baseline: bear eşleşme stopu yukarıda, hedefi aşağıda', () => {
    const bars = makeSeries({ seed: 7 });
    const real = realTrade(bars, 2012, 'bear');
    const calls = [];
    const exitFn = args => {
        calls.push(args);
        return { outcome: 'SL', rVal: -1, runnerR: -1, exitIdx: args.entryIdx, runnerExitIdx: args.entryIdx };
    };
    const out = buildRandomMatchedTrades(bars, [real], { exitFn });
    assert.ok(calls.length > 0);
    for (const c of calls) {
        assert.equal(c.dir, 'bear');
        assert.ok(c.sl > c.entry, 'bear stop girişin üstünde');
        assert.ok(c.tp1 < c.entry && c.tp2 < c.tp1, 'bear hedefler girişin altında');
        assert.equal(c.entry, bars[c.entryIdx].open);
    }
    assert.ok(out.every(m => m.dir === 'bear' && m.r === -1));
});

test('baseline: açık kalan çekilişler atlanır', () => {
    const bars = makeSeries({ seed: 8 });
    const exitFn = args => ({ outcome: 'OPEN', rVal: 0, runnerR: 0, exitIdx: args.entryIdx, runnerExitIdx: args.entryIdx });
    assert.deepEqual(buildRandomMatchedTrades(bars, [realTrade(bars, 2012)], { exitFn }), []);
});

test('baseline: kısa seri boş döner', () => {
    const bars = makeSeries({ seed: 2, count: 47 });
    const real = { symbol: 'X', entryTime: bars[20].time, exitTime: bars[25].time, dir: 'bull', r: 1, riskAtr: 1.5, tp1R: 1, tp2R: 2 };
    assert.deepEqual(buildRandomMatchedTrades(bars, [real]), []);
});

test('runSignalBacktest işlem kaydı riskAtr/tp1R/tp2R/entryIdx içerir', () => {
    const bars = makeSeries({ seed: 6, count: 640, stepSec: 7 * 86400, drift: 0.0025 });
    const spy = makeSeries({ seed: 40, count: 640, stepSec: 7 * 86400, drift: 0.002 });
    const variants = buildAblationVariants('1w').filter(v => ['full', 'add_base'].includes(v.id));
    const run = runSignalBacktest(bars, { timeframe: '1w', window: 300, warmup: 150, shieldAt: () => true, breadthAt: () => true, symbol: 'AAPL', benchBars: spy, variants });
    const all = [...run.trades.full, ...run.trades.add_base];
    assert.ok(all.length > 0, 'işlem olmalı');
    for (const tr of all) {
        for (const k of ['riskAtr', 'tp1R', 'tp2R']) assert.ok(Number.isFinite(tr[k]) && tr[k] > 0, `${k}=${tr[k]}`);
        assert.ok(Number.isInteger(tr.entryIdx));
        assert.equal(bars[tr.entryIdx].time, tr.entryTime);
    }
});
