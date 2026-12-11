import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuotes } from '../js/data/quotes.js';
import { DataError } from '../js/data/errors.js';

const SAT = new Date('2026-12-12T16:00:00Z');
const q = fiyat => ({ fiyat, oncekiKapanis: 1, degisim: 0.1, zaman: 1 });
function fakeTimers() {
    const list = [];
    return { list, set(fn, ms) { const h = { fn, ms, done: false }; list.push(h); return h; }, clear(h) { if (h) h.done = true; }, pending() { return list.filter(h => !h.done); } };
}

function setup({ worker = {}, binance = {}, hidden = false } = {}) {
    const calls = { spark: [], ticker: [] };
    const out = [];
    const timers = fakeTimers();
    const quotes = createQuotes({
        worker: { spark: async syms => { calls.spark.push(syms); return Object.fromEntries(syms.map(s => [s, q(s.length)])); }, ...worker },
        binance: {
            isListed: async pair => pair !== 'YOKUSDT',
            ticker24h: async pairs => { calls.ticker.push(pairs); return Object.fromEntries(pairs.map(p => [p, q(100)])); },
            ...binance
        },
        now: () => SAT, timers, isHidden: () => hidden,
        onQuotes: m => out.push(m)
    });
    return { quotes, calls, out, timers };
}

test('hisseler spark, kripto ticker; anahtarlar market:SEMBOL', async () => {
    const { quotes, calls, out } = setup();
    quotes.setSymbols([{ market: 'us', symbol: 'NVDA' }, { market: 'bist', symbol: 'THYAO' }, { market: 'crypto', symbol: 'BTC' }]);
    await quotes.refresh();
    assert.deepEqual(calls.spark.at(-1), ['NVDA', 'THYAO.IS']);
    assert.deepEqual(calls.ticker.at(-1), ['BTCUSDT']);
    const m = out.at(-1);
    assert.equal(m['us:NVDA'].fiyat, 4);
    assert.equal(m['bist:THYAO'].fiyat, 8);
    assert.equal(m['crypto:BTC'].fiyat, 100);
});

test('liste dışı coin ticker isteğine girmez, Yahoo spark ile gelir', async () => {
    const { quotes, calls, out } = setup();
    quotes.setSymbols([{ market: 'crypto', symbol: 'BTC' }, { market: 'crypto', symbol: 'YOK' }]);
    await quotes.refresh();
    assert.deepEqual(calls.ticker.at(-1), ['BTCUSDT']);
    assert.deepEqual(calls.spark.at(-1), ['YOK-USD']);
    assert.ok(out.at(-1)['crypto:YOK']);
});

test('Binance hatasında kripto Yahoo spark a düşer', async () => {
    const { quotes, calls, out } = setup({ binance: { ticker24h: async () => { throw new DataError('ag'); } } });
    quotes.setSymbols([{ market: 'crypto', symbol: 'BTC' }]);
    await quotes.refresh();
    assert.deepEqual(calls.spark.at(-1), ['BTC-USD']);
    assert.ok(out.at(-1)['crypto:BTC']);
});

test('başarısız yenileme son değerleri korur; tekrar sembol tekilleştirilir', async () => {
    let fail = false;
    const { quotes, out } = setup({ worker: { spark: async syms => { if (fail) throw new DataError('worker-yok'); return Object.fromEntries(syms.map(s => [s, q(5)])); } } });
    quotes.setSymbols([{ market: 'us', symbol: 'SPY' }, { market: 'us', symbol: 'SPY' }]);
    await quotes.refresh();
    fail = true;
    await quotes.refresh();
    assert.equal(out.at(-1)['us:SPY'].fiyat, 5);
});

test('zamanlama: kripto varsa 15 sn, yalnız kapalı borsalar 1 dk, gizliyken yok', async () => {
    let s = setup();
    s.quotes.setSymbols([{ market: 'us', symbol: 'SPY' }, { market: 'crypto', symbol: 'BTC' }]);
    await s.quotes.refresh();
    assert.equal(s.timers.pending().at(-1).ms, 15000);
    s = setup();
    s.quotes.setSymbols([{ market: 'us', symbol: 'SPY' }]);
    await s.quotes.refresh();
    assert.equal(s.timers.pending().at(-1).ms, 60000);
    assert.equal(s.timers.pending().length, 1);
    s.quotes.stop();
    assert.equal(s.timers.pending().length, 0);
    s = setup({ hidden: true });
    s.quotes.setSymbols([{ market: 'us', symbol: 'SPY' }]);
    await s.quotes.refresh();
    assert.equal(s.timers.pending().length, 0);
});

test('kripto kolu askıda kalsa da hisse fiyatları gelir', async () => {
    const out = [];
    const timers = { set: () => ({}), clear() {} };
    const quotes = createQuotes({
        worker: { spark: async syms => Object.fromEntries(syms.map(s => [s, q(7)])) },
        binance: { isListed: () => new Promise(() => {}), ticker24h: async () => ({}) },
        now: () => SAT, timers, isHidden: () => false,
        onQuotes: m => out.push(m)
    });
    quotes.setSymbols([{ market: 'us', symbol: 'SPY' }, { market: 'crypto', symbol: 'BTC' }]);
    quotes.refresh();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(out.at(-1)?.['us:SPY']?.fiyat, 7);
});
