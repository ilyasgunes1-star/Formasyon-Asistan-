import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeed } from '../js/data/feed.js';
import { DataError } from '../js/data/errors.js';

const SAT = new Date('2026-12-12T16:00:00Z');
const TUE_OPEN = new Date('2026-12-08T16:00:00Z');
const bar = (t, c = 1) => ({ t, o: c, h: c, l: c, c, v: 1 });

function fakeTimers() {
    const list = [];
    return {
        list,
        set(fn, ms) { const h = { fn, ms, done: false }; list.push(h); return h; },
        clear(h) { if (h) h.done = true; },
        pending() { return list.filter(h => !h.done); },
        async runNext() { const h = this.pending()[0]; h.done = true; await h.fn(); return h.ms; }
    };
}
function deferred() { let resolve; const p = new Promise(r => { resolve = r; }); return { p, resolve }; }
const tick = () => new Promise(r => setImmediate(r));

function setup({ worker = {}, binance = {}, now = SAT, hidden = false } = {}) {
    const ev = { history: [], bars: [], status: [] };
    const timers = fakeTimers();
    const streams = [];
    const fullBinance = {
        isListed: async () => true,
        history: async () => [bar(3600), bar(7200)],
        klines: async () => [bar(7200, 2)],
        stream(pair, interval, cb) { const s = { pair, interval, cb, closed: false, close() { this.closed = true; } }; streams.push(s); return s; },
        ...binance
    };
    const fullWorker = {
        chart: async () => ({ bars: [bar(3600), bar(7200)], meta: { tz: 'America/New_York' } }),
        ...worker
    };
    const feed = createFeed({
        worker: fullWorker, binance: fullBinance, now: () => now, timers, isHidden: () => hidden,
        onHistory: (bars, info) => ev.history.push({ bars, info }),
        onBar: b => ev.bars.push(b),
        onStatus: s => ev.status.push(s)
    });
    return { feed, ev, timers, streams, fullWorker, fullBinance };
}

test('eski open yanıtı yok sayılır', async () => {
    const slow = deferred();
    const { feed, ev } = setup({
        worker: { chart: sym => (sym === 'NVDA' ? slow.p : Promise.resolve({ bars: [bar(5)], meta: { tz: 'Europe/Istanbul' } })) }
    });
    const first = feed.open({ market: 'us', symbol: 'NVDA', tf: '1d' });
    await feed.open({ market: 'bist', symbol: 'THYAO', tf: '1d' });
    slow.resolve({ bars: [bar(1)], meta: { tz: 'America/New_York' } });
    await first;
    assert.equal(ev.history.length, 1);
    assert.deepEqual(ev.history[0].info, { source: 'yahoo', tf: '1d', market: 'bist' });
});

test('hisse: Yahoo sembolü ve plan, 1 dk zamanlayıcı (kapalı)', async () => {
    const calls = [];
    const { feed, ev, timers } = setup({ worker: { chart: async (...a) => { calls.push(a); return { bars: [bar(1)], meta: { tz: 'Europe/Istanbul' } }; } } });
    await feed.open({ market: 'bist', symbol: 'THYAO', tf: '1h' });
    assert.deepEqual(calls[0].slice(0, 3), ['THYAO.IS', '60m', '1y']);
    assert.equal(timers.pending()[0].ms, 60000);
    const st = ev.status.at(-1);
    assert.equal(st.durum, 'hazir');
    assert.equal(st.etiket, 'Yahoo · 1 dk · piyasa kapalı');
});

test('ABD seans içinde 5 sn', async () => {
    const { feed, timers, ev } = setup({ now: TUE_OPEN });
    await feed.open({ market: 'us', symbol: 'NVDA', tf: '1d' });
    assert.equal(timers.pending()[0].ms, 5000);
    assert.equal(ev.status.at(-1).etiket, 'Yahoo · 5 sn');
});

test('4H Yahoo verisi 60m 2y ile çekilip toplanır', async () => {
    const calls = [];
    const start = Date.parse('2026-12-10T14:30:00Z') / 1000;
    const hours = Array.from({ length: 7 }, (_, i) => bar(start + i * 3600));
    const { feed, ev } = setup({ worker: { chart: async (...a) => { calls.push(a); return { bars: hours, meta: { tz: 'America/New_York' } }; } } });
    await feed.open({ market: 'us', symbol: 'NVDA', tf: '4h' });
    assert.deepEqual(calls[0].slice(1, 3), ['60m', '2y']);
    assert.equal(ev.history[0].bars.length, 2);
});

test('worker yokken kripto binance ile açılır, hisse worker-yok hatası verir', async () => {
    const noWorker = { chart: async () => { throw new DataError('worker-yok'); } };
    const a = setup({ worker: noWorker });
    await a.feed.open({ market: 'crypto', symbol: 'BTC', tf: '1h' });
    assert.equal(a.ev.history[0].info.source, 'binance');
    assert.equal(a.streams[0].pair, 'BTCUSDT');
    assert.equal(a.streams[0].interval, '1h');
    const b = setup({ worker: noWorker });
    await b.feed.open({ market: 'us', symbol: 'NVDA', tf: '1d' });
    assert.equal(b.ev.history.length, 0);
    assert.deepEqual(b.ev.status.at(-1).durum, 'hata');
    assert.equal(b.ev.status.at(-1).hata, 'worker-yok');
});

test('boş geçmiş bulunamadi hatası', async () => {
    const { feed, ev } = setup({ worker: { chart: async () => ({ bars: [], meta: { tz: null } }) } });
    await feed.open({ market: 'us', symbol: 'YOKK', tf: '1d' });
    assert.equal(ev.status.at(-1).hata, 'bulunamadi');
});

test('Binancete olmayan coin Yahooya düşer', async () => {
    const calls = [];
    const { feed, ev, timers } = setup({
        binance: { isListed: async () => false },
        worker: { chart: async (...a) => { calls.push(a); return { bars: [bar(1)], meta: { tz: 'UTC' } }; } }
    });
    await feed.open({ market: 'crypto', symbol: 'XYZ', tf: '1d' });
    assert.equal(calls[0][0], 'XYZ-USD');
    assert.equal(ev.history[0].info.source, 'yahoo');
    assert.equal(ev.status.at(-1).etiket, 'Yahoo · 5 sn');
    assert.equal(timers.pending()[0].ms, 5000);
});

test('Binance geçmişi düşerse Yahooya düşer', async () => {
    const { feed, ev } = setup({ binance: { history: async () => { throw new DataError('ag'); } } });
    await feed.open({ market: 'crypto', symbol: 'BTC', tf: '1d' });
    assert.equal(ev.history[0].info.source, 'yahoo');
});

test('binance akışı: açılmadan önce 5 sn REST, açılınca canlı, kopup gelince kuyruk', async () => {
    const klineCalls = [];
    const { feed, ev, timers, streams } = setup({ binance: { klines: async (...a) => { klineCalls.push(a); return [bar(7200, 9)]; } } });
    await feed.open({ market: 'crypto', symbol: 'ETH', tf: '4h' });
    assert.equal(timers.pending()[0].ms, 5000);
    assert.equal(ev.status.at(-1).etiket, 'Binance · 5 sn');
    streams[0].cb.onState('acik');
    assert.equal(timers.pending().length, 0);
    assert.equal(ev.status.at(-1).etiket, 'Binance · canlı');
    assert.equal(klineCalls.length, 0);
    streams[0].cb.onBar(bar(10800, 3), false);
    assert.deepEqual(ev.bars.at(-1), bar(10800, 3));
    streams[0].cb.onState('koptu');
    assert.equal(timers.pending()[0].ms, 5000);
    streams[0].cb.onState('acik');
    await tick();
    assert.deepEqual(klineCalls.at(-1), ['ETHUSDT', '4h', { limit: 3 }]);
});

test('kuyruk yoklaması mergeTail ve onBar; hata son veriyi korur ve yeniden kurar', async () => {
    let fail = false;
    const { feed, ev, timers } = setup({
        now: TUE_OPEN,
        worker: { chart: async (s, interval, range) => {
            if (fail) throw new DataError('ag');
            return range === '5d' ? { bars: [bar(7200, 5), bar(10800, 6)], meta: { tz: 'America/New_York' } } : { bars: [bar(3600), bar(7200)], meta: { tz: 'America/New_York' } };
        } }
    });
    await feed.open({ market: 'us', symbol: 'NVDA', tf: '1d' });
    await timers.runNext();
    assert.deepEqual(ev.bars, [bar(7200, 5), bar(10800, 6)]);
    fail = true;
    await timers.runNext();
    assert.equal(ev.status.at(-1).durum, 'hata');
    assert.equal(ev.status.at(-1).hata, 'ag');
    assert.equal(timers.pending()[0].ms, 5000);
});

test('gizliyken zamanlayıcı kurulmaz; wake kuyruk çeker', async () => {
    const calls = [];
    const s = setup({ hidden: true, worker: { chart: async (...a) => { calls.push(a); return { bars: [bar(1)], meta: { tz: 'America/New_York' } }; } } });
    await s.feed.open({ market: 'us', symbol: 'NVDA', tf: '1d' });
    assert.equal(s.timers.pending().length, 0);
    await s.feed.wake();
    assert.deepEqual(calls.at(-1).slice(0, 3), ['NVDA', '1d', '5d']);
});

test('close akışı ve zamanlayıcıyı durdurur', async () => {
    const { feed, timers, streams } = setup();
    await feed.open({ market: 'crypto', symbol: 'BTC', tf: '1h' });
    feed.close();
    assert.ok(streams[0].closed);
    assert.equal(timers.pending().length, 0);
});
