import test from 'node:test';
import assert from 'node:assert/strict';
import { createBinanceClient } from '../js/data/binanceClient.js';

const ok = body => new Response(JSON.stringify(body));
const kline = (tMs, c) => [tMs, '1', '2', '0.5', String(c), '10', tMs + 1, '0', 1, '0', '0', '0'];

function fakeTimers() {
    const list = [];
    return {
        list,
        set(fn, ms) { const h = { fn, ms, done: false }; list.push(h); return h; },
        clear(h) { if (h) h.done = true; },
        runNext() { const h = list.find(x => !x.done); h.done = true; h.fn(); return h.ms; }
    };
}

class FakeWS {
    static all = [];
    constructor(url) { this.url = url; this.closed = false; FakeWS.all.push(this); }
    close() { this.closed = true; }
    open() { this.onopen?.(); }
    msg(obj) { this.onmessage?.({ data: JSON.stringify(obj) }); }
    drop() { this.onclose?.(); }
}

test('ilk REST ucu ağ hatası verince yedeğe geçer ve yedekte kalır', async () => {
    const urls = [];
    const c = createBinanceClient({
        fetchFn: async url => { urls.push(url); if (url.startsWith('https://api.binance.com')) throw new TypeError('cors'); return ok([kline(3600000, 5)]); }
    });
    await c.klines('BTCUSDT', '1h', { limit: 3 });
    await c.klines('BTCUSDT', '1h', { limit: 3 });
    assert.equal(urls.length, 3);
    assert.ok(urls[0].startsWith('https://api.binance.com/api/v3/klines?'));
    assert.ok(urls[1].startsWith('https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=3'));
    assert.ok(urls[2].startsWith('https://data-api.binance.vision/'));
});

test('iki uç da düşerse ag hatası', async () => {
    const c = createBinanceClient({ fetchFn: async () => { throw new TypeError('x'); } });
    await assert.rejects(c.klines('BTCUSDT', '1h', { limit: 3 }), { kod: 'ag' });
});

test('isListed tek sembollü exchangeInfo, TRADING denetimi, önbellek', async () => {
    const urls = [];
    const c = createBinanceClient({
        fetchFn: async url => {
            urls.push(url);
            if (url.includes('YOKUSDT')) return new Response('{"code":-1121}', { status: 400 });
            if (url.includes('ESKIUSDT')) return ok({ symbols: [{ symbol: 'ESKIUSDT', status: 'BREAK' }] });
            return ok({ symbols: [{ symbol: 'BTCUSDT', status: 'TRADING' }] });
        }
    });
    assert.equal(await c.isListed('BTCUSDT'), true);
    assert.equal(await c.isListed('BTCUSDT'), true);
    assert.equal(await c.isListed('YOKUSDT'), false);
    assert.equal(await c.isListed('ESKIUSDT'), false);
    assert.equal(urls.length, 3);
    assert.ok(urls[0].endsWith('/api/v3/exchangeInfo?symbol=BTCUSDT'));
});

test('areListed tek toplu exchangeInfo isteğiyle önbelleği doldurur, 400 dönünce tek tek sorar', async () => {
    const urls = [];
    const c = createBinanceClient({
        fetchFn: async url => {
            urls.push(url);
            if (url.includes('symbols=')) return ok({ symbols: [{ symbol: 'BTCUSDT', status: 'TRADING' }, { symbol: 'ETHUSDT', status: 'TRADING' }] });
            return ok({ symbols: [] });
        }
    });
    assert.deepEqual(await c.areListed(['BTCUSDT', 'ETHUSDT']), { BTCUSDT: true, ETHUSDT: true });
    assert.equal(urls.length, 1);
    assert.equal(await c.isListed('BTCUSDT'), true);
    assert.equal(urls.length, 1);

    const urls2 = [];
    const c2 = createBinanceClient({
        fetchFn: async url => {
            urls2.push(url);
            if (url.includes('symbols=')) return new Response('{"code":-1121}', { status: 400 });
            if (url.includes('YOKUSDT')) return new Response('{"code":-1121}', { status: 400 });
            return ok({ symbols: [{ symbol: 'BTCUSDT', status: 'TRADING' }] });
        }
    });
    assert.deepEqual(await c2.areListed(['BTCUSDT', 'YOKUSDT']), { BTCUSDT: true, YOKUSDT: false });
    assert.equal(urls2.length, 3);
});

test('history sayfaları yeniden eskiye çeker; bir sayfa düşerse en yeni kısım kalır', async () => {
    const starts = [];
    const now = Date.parse('2026-12-11T00:00:00Z');
    let n = 0;
    const c = createBinanceClient({
        now: () => now,
        fetchFn: async url => {
            const start = Number(new URL(url).searchParams.get('startTime'));
            if (++n >= 3) throw new TypeError('x');
            starts.push(start);
            return ok([kline(start, n)]);
        }
    });
    const bars = await c.history('BTCUSDT', '1h', 365);
    assert.equal(bars.length, 2);
    assert.ok(bars[0].t < bars[1].t);
    assert.ok(starts[0] > starts[1], 'ilk istenen sayfa en yeni olmalı');
    assert.ok(now - bars[1].t * 1000 < 1000 * 3600e3, 'en yeni sayfa elde olmalı');
    const all = createBinanceClient({ fetchFn: async () => ok([kline(0, 1)]) });
    const w = await all.history('BTCUSDT', '1w', null);
    assert.equal(w.length, 1);
});

test('ticker24h tek istek, sembol dizisi', async () => {
    const urls = [];
    const c = createBinanceClient({
        fetchFn: async url => { urls.push(url); return ok([{ symbol: 'BTCUSDT', lastPrice: '10', openPrice: '8', priceChangePercent: '25', closeTime: 2000 }]); }
    });
    const q = await c.ticker24h(['BTCUSDT', 'ETHUSDT']);
    assert.equal(urls.length, 1);
    assert.equal(new URL(urls[0]).searchParams.get('symbols'), '["BTCUSDT","ETHUSDT"]');
    assert.equal(q.BTCUSDT.degisim, 0.25);
    assert.deepEqual(await c.ticker24h([]), {});
    assert.equal(urls.length, 1);
});

test('akış: mesaj, yeniden bağlanma beklemesi, yedek uç, kapatma', () => {
    FakeWS.all = [];
    const timers = fakeTimers();
    const bars = [];
    const states = [];
    const c = createBinanceClient({ fetchFn: async () => ok([]), WebSocketCtor: FakeWS, timers });
    const s = c.stream('BTCUSDT', '1h', { onBar: (b, k) => bars.push([b.c, k]), onState: st => states.push(st) });
    assert.equal(FakeWS.all[0].url, 'wss://stream.binance.com:9443/ws/btcusdt@kline_1h');
    FakeWS.all[0].open();
    FakeWS.all[0].msg({ e: 'kline', k: { t: 0, o: '1', h: '1', l: '1', c: '7', v: '1', x: true } });
    FakeWS.all[0].onmessage({ data: 'bozuk' });
    assert.deepEqual(bars, [[7, true]]);
    FakeWS.all[0].drop();
    assert.equal(timers.runNext(), 1000);
    FakeWS.all[1].drop();
    assert.equal(timers.runNext(), 2000);
    FakeWS.all[2].drop();
    assert.equal(timers.runNext(), 4000);
    assert.equal(FakeWS.all[3].url, 'wss://data-stream.binance.vision/ws/btcusdt@kline_1h');
    assert.deepEqual(states, ['acik', 'koptu', 'koptu', 'koptu']);
    FakeWS.all[3].open();
    FakeWS.all[3].drop();
    assert.equal(timers.runNext(), 1000);
    s.close();
    assert.ok(FakeWS.all.at(-1).closed);
    FakeWS.all.at(-1).drop();
    assert.equal(timers.list.filter(h => !h.done).length, 0);
});

test('bekleme 30 snde durur', () => {
    FakeWS.all = [];
    const timers = fakeTimers();
    const c = createBinanceClient({ fetchFn: async () => ok([]), WebSocketCtor: FakeWS, timers });
    c.stream('ETHUSDT', '4h', { onBar() {}, onState() {} });
    const waits = [];
    for (let i = 0; i < 8; i++) { FakeWS.all.at(-1).drop(); waits.push(timers.runNext()); }
    assert.deepEqual(waits, [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
});

test('451 / 403 / 429 yanıtında da yedek uca geçer', async () => {
    for (const status of [451, 403, 429]) {
        const urls = [];
        const c = createBinanceClient({
            fetchFn: async url => { urls.push(url); return url.startsWith('https://api.binance.com') ? new Response('{}', { status }) : ok([kline(0, 1)]); }
        });
        const bars = await c.klines('BTCUSDT', '1h', { limit: 3 });
        assert.equal(bars.length, 1, String(status));
        assert.equal(urls.length, 2);
    }
});

test('askıda kalan istek zaman aşımıyla yedek uca geçer', { timeout: 2000 }, async () => {
    const urls = [];
    const c = createBinanceClient({
        timeoutMs: 20,
        fetchFn: (url, init) => {
            urls.push(url);
            if (url.startsWith('https://api.binance.com')) {
                return new Promise((_, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('abort'))));
            }
            return Promise.resolve(ok([kline(0, 1)]));
        }
    });
    const bars = await c.klines('BTCUSDT', '1h', { limit: 3 });
    assert.equal(bars.length, 1);
    assert.equal(urls.length, 2);
});

test('isListed geçici hatayı önbelleğe almaz', async () => {
    let n = 0;
    const c = createBinanceClient({
        fetchFn: async () => (++n === 1 ? new Response('{}', { status: 418 }) : ok({ symbols: [{ symbol: 'BTCUSDT', status: 'TRADING' }] }))
    });
    assert.equal(await c.isListed('BTCUSDT'), false);
    assert.equal(await c.isListed('BTCUSDT'), true);
    assert.equal(await c.isListed('BTCUSDT'), true);
    assert.equal(n, 2);
});

test('sessiz kalan (yarım açık) akış 60 sn sonra yeniden kurulur', () => {
    FakeWS.all = [];
    const timers = fakeTimers();
    const states = [];
    const c = createBinanceClient({ fetchFn: async () => ok([]), WebSocketCtor: FakeWS, timers });
    c.stream('BTCUSDT', '1h', { onBar() {}, onState: st => states.push(st) });
    FakeWS.all[0].open();
    FakeWS.all[0].msg({ e: 'kline', k: { t: 0, o: '1', h: '1', l: '1', c: '1', v: '1', x: false } });
    assert.equal(timers.runNext(), 60000);
    assert.ok(FakeWS.all[0].closed);
    assert.deepEqual(states, ['acik', 'koptu']);
    assert.equal(timers.runNext(), 1000);
    assert.equal(FakeWS.all.length, 2);
    FakeWS.all[0].drop();
    assert.equal(timers.list.filter(h => !h.done).length, 0);
});
