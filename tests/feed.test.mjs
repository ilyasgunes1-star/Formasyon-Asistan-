import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeed } from '../js/data/feed.js';
import { DataError } from '../js/data/errors.js';

const SAT = new Date('2026-12-12T16:00:00Z');
const TUE_OPEN = new Date('2026-12-08T16:00:00Z');
const bar = (t, c = 1) => ({ t, o: c, h: c, l: c, c, v: 1 });
const SAT_T = SAT / 1000;
const TUE_T = TUE_OPEN / 1000;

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
        history: async () => [bar(SAT_T - 7200), bar(SAT_T - 3600)],
        klines: async () => [bar(SAT_T - 3600, 2)],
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
    streams[0].cb.onBar(bar(SAT_T, 3), false);
    assert.deepEqual(ev.bars.at(-1), bar(SAT_T, 3));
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
            return range === '5d' ? { bars: [bar(TUE_T - 3600, 5), bar(TUE_T, 6)], meta: { tz: 'America/New_York' } } : { bars: [bar(TUE_T - 7200), bar(TUE_T - 3600)], meta: { tz: 'America/New_York' } };
        } }
    });
    await feed.open({ market: 'us', symbol: 'NVDA', tf: '1d' });
    await timers.runNext();
    assert.deepEqual(ev.bars, [bar(TUE_T - 3600, 5), bar(TUE_T, 6)]);
    fail = true;
    await timers.runNext();
    assert.equal(ev.status.at(-1).durum, 'hata');
    assert.equal(ev.status.at(-1).hata, 'ag');
    assert.equal(timers.pending()[0].ms, 5000);
});

test('gizliyken zamanlayıcı kurulmaz; wake kuyruk çeker', async () => {
    const calls = [];
    const s = setup({ hidden: true, worker: { chart: async (...a) => { calls.push(a); return { bars: [bar(SAT_T - 86400)], meta: { tz: 'America/New_York' } }; } } });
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

test('8 saatlik uykudan sonra wake boşluğu kapatır (Binance)', async () => {
    const NOW = new Date('2026-12-12T18:30:00Z');
    const t0 = Date.parse('2026-12-12T10:00:00Z') / 1000;
    const calls = [];
    const s = setup({
        now: NOW,
        binance: {
            history: async () => [bar(t0 - 3600), bar(t0)],
            klines: async (pair, interval, opts) => { calls.push(opts); return Array.from({ length: opts.limit }, (_, i) => bar(t0 + 3600 * (i + 11 - opts.limit), 2)).filter(b => b.t <= NOW / 1000); }
        }
    });
    await s.feed.open({ market: 'crypto', symbol: 'BTC', tf: '1h' });
    await s.feed.wake();
    assert.ok(calls.at(-1).limit >= 10, JSON.stringify(calls.at(-1)));
    const ts = s.ev.bars.map(b => b.t);
    for (let h = 1; h <= 8; h++) assert.ok(ts.includes(t0 + h * 3600), `eksik saat ${h}`);
});

test('çok uzun boşlukta wake tam yeniden yükler', async () => {
    const NOW = new Date('2026-12-12T18:30:00Z');
    let histories = 0;
    const s = setup({
        now: NOW,
        worker: { chart: async (sym, interval, range) => { if (range === '10y') histories++; return { bars: [bar(Date.parse('2026-10-01T13:30:00Z') / 1000)], meta: { tz: 'America/New_York' } }; } }
    });
    await s.feed.open({ market: 'us', symbol: 'NVDA', tf: '1d' });
    await s.feed.wake();
    assert.equal(histories, 2);
});

test('açılış ağ hatasında 30 sn sonra kendiliğinden yeniden dener; wake de dener', async () => {
    let n = 0;
    const s = setup({ worker: { chart: async () => { if (++n <= 2) throw new DataError('ag'); return { bars: [bar(SAT_T - 3600)], meta: { tz: 'America/New_York' } }; } } });
    await s.feed.open({ market: 'us', symbol: 'NVDA', tf: '1d' });
    assert.equal(s.timers.pending()[0].ms, 30000);
    await s.timers.runNext();
    assert.equal(n, 2);
    await s.feed.wake();
    assert.equal(n, 3);
    assert.equal(s.ev.history.length, 1);
});

test('bulunamadı ve worker-yok için otomatik yeniden deneme yok', async () => {
    const s = setup({ worker: { chart: async () => { throw new DataError('bulunamadi'); } } });
    await s.feed.open({ market: 'us', symbol: 'YOK', tf: '1d' });
    assert.equal(s.timers.pending().length, 0);
});

test('akış canlıyken REST kuyruğu son mumu eski değere döndürmez', async () => {
    const s = setup({ binance: { klines: async () => [bar(SAT_T - 3600, 4)] } });
    await s.feed.open({ market: 'crypto', symbol: 'BTC', tf: '1h' });
    s.streams[0].cb.onState('acik');
    s.streams[0].cb.onBar(bar(SAT_T - 3600, 5), false);
    const before = s.ev.bars.length;
    await s.feed.wake();
    assert.equal(s.ev.bars.length, before);
    assert.equal(s.ev.bars.at(-1).c, 5);
});

test('kuyruk ortaya eksik mum eklerse grafik bütünüyle yenilenir', async () => {
    const replaced = [];
    const s = setup({ binance: { history: async () => [bar(SAT_T - 7200), bar(SAT_T)], klines: async () => [bar(SAT_T - 3600, 7), bar(SAT_T, 8)] } });
    const feed2 = (await import('../js/data/feed.js')).createFeed({
        worker: s.fullWorker, binance: s.fullBinance, now: () => SAT, timers: s.timers, isHidden: () => false,
        onHistory() {}, onBar() {}, onStatus() {}, onReplace: bars => replaced.push(bars.map(b => b.t))
    });
    await feed2.open({ market: 'crypto', symbol: 'BTC', tf: '1h' });
    await feed2.wake();
    assert.deepEqual(replaced.at(-1), [SAT_T - 7200, SAT_T - 3600, SAT_T]);
});

test('BIST 1d/1w tek mum dönünce 60m/2y veriden günlük ve haftalık mumlar üretilir, kuyruk 60m ile yenilenir', async () => {
    const calls = [];
    const h = (iso, c) => ({ t: Date.parse(iso) / 1000, o: c, h: c + 1, l: c - 1, c, v: 10 });
    const history60m = [
        h('2026-12-01T07:30:00Z', 100), h('2026-12-01T08:30:00Z', 102),
        h('2026-12-08T07:30:00Z', 105), h('2026-12-08T08:30:00Z', 108),
        h('2026-12-11T07:30:00Z', 110), h('2026-12-11T08:30:00Z', 112)
    ];
    const tail60m = [
        h('2026-12-08T08:30:00Z', 999), // kayan pencerenin ilk (eksik) günü: eski günü ezmemeli
        h('2026-12-11T07:30:00Z', 110), h('2026-12-11T09:30:00Z', 115)
    ];
    const worker = {
        chart: async (sym, interval, range) => {
            calls.push([sym, interval, range]);
            if (interval === '60m' && range === '2y') return { bars: history60m, meta: { tz: 'Europe/Istanbul' } };
            if (interval === '60m') return { bars: tail60m, meta: { tz: 'Europe/Istanbul' } };
            return { bars: [h('2026-12-11T08:30:00Z', 112)], meta: { tz: 'Europe/Istanbul' } };
        }
    };

    const d = setup({ now: SAT, worker });
    await d.feed.open({ market: 'bist', symbol: 'XHOLD', tf: '1d' });
    assert.deepEqual(calls.slice(0, 2), [['XHOLD.IS', '1d', '10y'], ['XHOLD.IS', '60m', '2y']]);
    assert.equal(d.ev.history[0].bars.length, 3);
    assert.equal(d.ev.history[0].bars[1].c, 108);
    assert.equal(d.ev.history[0].bars[2].c, 112);

    await d.feed.wake();
    assert.deepEqual(calls.at(-1), ['XHOLD.IS', '60m', '5d']);
    assert.equal(d.ev.bars.at(-1).c, 115);
    assert.ok(d.ev.bars.every(b => b.c !== 999));

    calls.length = 0;
    const w = setup({ now: SAT, worker });
    await w.feed.open({ market: 'bist', symbol: 'XHOLD', tf: '1w' });
    assert.deepEqual(calls.slice(0, 2), [['XHOLD.IS', '1wk', 'max'], ['XHOLD.IS', '60m', '2y']]);
    assert.equal(w.ev.history[0].bars.length, 2); // 1 Ara haftası + 8/11 Ara haftası
    assert.equal(w.ev.history[0].bars[1].o, 105);
    assert.equal(w.ev.history[0].bars[1].c, 112);

    await w.feed.wake();
    assert.deepEqual(calls.at(-1), ['XHOLD.IS', '60m', '1mo']);
});
