import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeatmapFeed } from '../js/data/heatmapFeed.js';
import { DataError } from '../js/data/errors.js';

const US_OPEN = new Date('2026-12-11T15:00:00Z'); // Cuma, NY seansı açık
const SAT = new Date('2026-12-12T16:00:00Z');
function fakeTimers() {
    const list = [];
    return { list, set(fn, ms) { const h = { fn, ms, done: false }; list.push(h); return h; }, clear(h) { if (h) h.done = true; }, pending() { return list.filter(h => !h.done); } };
}
const quote = (fiyat, degisim = 0.01) => ({ fiyat, oncekiKapanis: fiyat / (1 + degisim), degisim, zaman: 1 });
/** Hedeften önce başlayan günlük seri: 60 gün, UTC 14:30, kapanış 100. Son eleman bugün. */
function series(now, { days = 60, close = 100 } = {}) {
    const t = [];
    const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 14, 30) / 1000;
    for (let i = days; i >= 0; i--) t.push(base - i * 86400);
    return { t, c: t.map(() => close) };
}

function setup({ worker = {}, binance = {}, hidden = false, now = US_OPEN } = {}) {
    const clock = { now };
    const calls = { spark: [], series: [], ticker: [], klines: [] };
    const out = [];
    const timers = fakeTimers();
    const feed = createHeatmapFeed({
        worker: {
            spark: async syms => { calls.spark.push(syms); return Object.fromEntries(syms.map(s => [s, quote(110)])); },
            sparkSeries: async (syms, range) => { calls.series.push({ syms, range }); return Object.fromEntries(syms.map(s => [s, series(clock.now)])); },
            ...worker
        },
        binance: {
            isListed: async pair => pair !== 'TRXUSDT',
            ticker24h: async pairs => { calls.ticker.push(pairs); return Object.fromEntries(pairs.map(p => [p, quote(110, 0.05)])); },
            klines: async (pair, interval, opts) => {
                calls.klines.push({ pair, interval, opts });
                return series(clock.now, { days: 39 }).t.map(t => ({ t: t - 52200, o: 1, h: 1, l: 1, c: 100, v: 1 }));
            },
            ...binance
        },
        now: () => clock.now, timers, isHidden: () => hidden,
        onData: v => out.push(v)
    });
    return { feed, calls, out, timers, clock };
}

test('us: spark tek istek, 1G değişimi, 5 sn aralık', async () => {
    const { feed, calls, out, timers } = setup();
    await feed.setMarket('us');
    assert.equal(calls.spark.length, 1);
    assert.equal(calls.spark[0].length, 18);
    assert.ok(calls.spark[0].includes('^GSPC'));
    const v = out.at(-1);
    assert.equal(v.market, 'us');
    assert.equal(v.period, '1d');
    assert.equal(v.items[0].symbol, '^GSPC');
    assert.equal(v.items[0].degisim, 0.01);
    assert.equal(v.items[0].fiyat, 110);
    assert.equal(v.kaynak, 'yahoo');
    assert.equal(v.hata, null);
    assert.equal(v.kiyasEksik, false);
    assert.ok(v.guncelleme instanceof Date);
    assert.equal(timers.pending().length, 1);
    assert.equal(timers.pending()[0].ms, 5000);
    assert.equal(calls.series.length, 0);
});

test('bist kapalıyken 60 sn, semboller .IS', async () => {
    const { feed, calls, timers, out } = setup({ now: SAT });
    await feed.setMarket('bist');
    assert.ok(calls.spark[0].includes('XU100.IS'));
    assert.equal(calls.spark[0].length, 20);
    assert.equal(timers.pending()[0].ms, 60000);
    assert.equal(out.at(-1).items[0].etiket, 'BIST 100');
});

test('1H seçilince kıyas bir kez çekilir, aynı gün tekrar çekilmez, ertesi gün yenilenir', async () => {
    const { feed, calls, clock } = setup();
    await feed.setMarket('us');
    await feed.setPeriod('1w');
    assert.equal(calls.series.length, 1);
    assert.equal(calls.series[0].range, '3mo');
    await feed.refresh();
    await feed.refresh();
    assert.equal(calls.series.length, 1);
    clock.now = new Date(US_OPEN.getTime() + 86400e3);
    await feed.refresh();
    assert.equal(calls.series.length, 2);
});

test('1H değişimi kıyastan hesaplanır', async () => {
    const { feed, out } = setup();
    await feed.setMarket('us');
    await feed.setPeriod('1w');
    const v = out.at(-1);
    assert.equal(v.period, '1w');
    assert.ok(Math.abs(v.items[0].degisim - 0.1) < 1e-12);
    assert.equal(v.kiyasEksik, false);
});

test('eski Worker: kısa seri → kiyasEksik true, degisim null', async () => {
    const { feed, out } = setup({ worker: { sparkSeries: async syms => Object.fromEntries(syms.map(s => [s, series(US_OPEN, { days: 0 })])) } });
    await feed.setMarket('us');
    await feed.setPeriod('1m');
    const v = out.at(-1);
    assert.equal(v.kiyasEksik, true);
    assert.equal(v.items[0].degisim, null);
    assert.equal(v.items[0].fiyat, 110);
});

test('kıyas çekimi hata verirse saklanmaz, sonraki turda yeniden denenir', async () => {
    let fail = true;
    const { feed, calls, out } = setup({
        worker: { sparkSeries: async syms => { calls.series.push(syms); if (fail) throw new DataError('ag'); return Object.fromEntries(syms.map(s => [s, series(US_OPEN)])); } }
    });
    await feed.setMarket('us');
    await feed.setPeriod('1w');
    assert.equal(out.at(-1).items[0].degisim, null);
    fail = false;
    await feed.refresh();
    assert.equal(calls.series.length, 2);
    assert.ok(out.at(-1).items[0].degisim > 0.09);
});

test('kripto: listedekiler ticker24h, olmayan Yahoo -USD, 5 sn', async () => {
    const { feed, calls, out, timers } = setup({ now: SAT });
    await feed.setMarket('crypto');
    assert.equal(calls.ticker[0].length, 49);
    assert.ok(!calls.ticker[0].includes('TRXUSDT'));
    assert.deepEqual(calls.spark.at(-1), ['TRX-USD']);
    const v = out.at(-1);
    assert.equal(v.kaynak, 'binance');
    assert.equal(v.items[0].symbol, 'BTC');
    assert.equal(v.items[0].degisim, 0.05);
    assert.equal(v.items.find(i => i.symbol === 'TRX').degisim, 0.01);
    assert.equal(timers.pending()[0].ms, 5000);
});

test('kripto Binance hatasında hepsi Yahoo -USD', async () => {
    const { feed, calls, out } = setup({ binance: { ticker24h: async () => { throw new DataError('ag'); } } });
    await feed.setMarket('crypto');
    assert.equal(calls.spark.at(-1).length, 50);
    assert.equal(out.at(-1).kaynak, 'yahoo');
    assert.equal(out.at(-1).items[0].fiyat, 110);
});

test('kripto kıyası Binance günlük mumlarından, listede olmayan Yahoo serisinden', async () => {
    const { feed, calls, out } = setup();
    await feed.setMarket('crypto');
    await feed.setPeriod('1w');
    assert.equal(calls.klines.length, 49);
    assert.deepEqual(calls.klines[0], { pair: 'BTCUSDT', interval: '1d', opts: { limit: 40 } });
    assert.deepEqual(calls.series.at(-1).syms, ['TRX-USD']);
    assert.ok(Math.abs(out.at(-1).items[0].degisim - 0.1) < 1e-12);
});

test('piyasa hızlı değişince geç gelen eski yanıt atılır', async () => {
    let release;
    const { feed, out } = setup({
        worker: {
            spark: syms => syms[0] === '^GSPC'
                ? new Promise(r => { release = () => r(Object.fromEntries(syms.map(s => [s, quote(1)]))); })
                : Promise.resolve(Object.fromEntries(syms.map(s => [s, quote(2)])))
        }
    });
    const first = feed.setMarket('us');
    await feed.setMarket('bist');
    release();
    await first;
    assert.ok(out.length >= 1);
    assert.ok(out.every(v => v.market === 'bist'));
});

test('worker yokken hisse: hata worker-yok, fiyatsız; zamanlayıcı kurulur', async () => {
    const { feed, out, timers } = setup({ worker: { spark: async () => { throw new DataError('worker-yok'); } } });
    await feed.setMarket('us');
    const v = out.at(-1);
    assert.equal(v.hata, 'worker-yok');
    assert.equal(v.items.length, 18);
    assert.ok(v.items.every(i => i.fiyat === null && i.degisim === null));
    assert.equal(timers.pending().length, 1);
});

test('başarısız yenileme son fiyatları korur, hata kodu bildirilir', async () => {
    let fail = false;
    const { feed, out } = setup({ worker: { spark: async syms => { if (fail) throw new DataError('ag'); return Object.fromEntries(syms.map(s => [s, quote(110)])); } } });
    await feed.setMarket('us');
    fail = true;
    await feed.refresh();
    const v = out.at(-1);
    assert.equal(v.hata, 'ag');
    assert.equal(v.items[0].fiyat, 110);
});

test('gizliyken zamanlayıcı kurulmaz; stop sonrası onData ve zamanlayıcı yok', async () => {
    let s = setup({ hidden: true });
    await s.feed.setMarket('us');
    assert.equal(s.timers.pending().length, 0);
    s = setup();
    await s.feed.setMarket('us');
    const n = s.out.length;
    const inflight = s.feed.refresh();
    s.feed.stop();
    await inflight;
    assert.equal(s.out.length, n);
    assert.equal(s.timers.pending().length, 0);
    await s.feed.refresh(); // görünür olunca app refresh çağırır: yeniden başlar
    assert.equal(s.out.length, n + 1);
    assert.equal(s.timers.pending().length, 1);
});

test('piyasa seçilmeden setPeriod bir şey çekmez', async () => {
    const { feed, calls, out } = setup();
    await feed.setPeriod('1w');
    assert.equal(calls.spark.length + calls.series.length, 0);
    assert.equal(out.length, 0);
});

test('eksik kıyas 60 sn sonra yeniden denenir (Worker güncellenince uyarı kalkar)', async () => {
    let old = true;
    const { feed, calls, out, clock } = setup({
        worker: {
            sparkSeries: async (syms, range) => {
                calls.series.push({ syms, range });
                return Object.fromEntries(syms.map(s => [s, series(clock.now, { days: old ? 0 : 60 })]));
            }
        }
    });
    await feed.setMarket('us');
    await feed.setPeriod('1w');
    assert.equal(out.at(-1).kiyasEksik, true);
    old = false;
    clock.now = new Date(US_OPEN.getTime() + 10e3);
    await feed.refresh();
    assert.equal(calls.series.length, 1); // 60 sn dolmadan tekrar sorulmaz
    clock.now = new Date(US_OPEN.getTime() + 61e3);
    await feed.refresh();
    assert.equal(calls.series.length, 2);
    assert.equal(out.at(-1).kiyasEksik, false);
    assert.ok(out.at(-1).items[0].degisim > 0.09);
});

test('yarım gelen kıyas: eksik semboller yeniden sorulur, gelenler korunur', async () => {
    let n = 0;
    const { feed, calls, out, clock } = setup({
        worker: {
            sparkSeries: async (syms, range) => {
                calls.series.push({ syms, range });
                n++;
                return Object.fromEntries(syms.filter(s => n > 1 || s !== 'XLK').map(s => [s, series(clock.now)]));
            }
        }
    });
    await feed.setMarket('us');
    await feed.setPeriod('1w');
    const xlk = () => out.at(-1).items.find(i => i.symbol === 'XLK');
    assert.equal(xlk().degisim, null);
    clock.now = new Date(US_OPEN.getTime() + 61e3);
    await feed.refresh();
    assert.deepEqual(calls.series.at(-1).syms, ['XLK']);
    assert.ok(xlk().degisim > 0.09);
    assert.ok(out.at(-1).items[0].degisim > 0.09);
});

test('invalidate kıyası hemen yeniden çeker (Worker kaydedilince)', async () => {
    const { feed, calls } = setup();
    await feed.setMarket('us');
    await feed.setPeriod('1w');
    assert.equal(calls.series.length, 1);
    await feed.invalidate();
    assert.equal(calls.series.length, 2);
});

test('bist: sparkSeries tek çubuk dönen alt endeksler saatlik (60m/1y) grafikle tamamlanır', async () => {
    const chartCalls = [];
    const { feed, out } = setup({
        worker: {
            sparkSeries: async syms => Object.fromEntries(syms.map(s => [
                s,
                s === 'XU100.IS' ? series(US_OPEN, { days: 60, close: 100 }) : series(US_OPEN, { days: 0, close: 100 })
            ])),
            chart: async (sym, interval, range) => {
                chartCalls.push({ sym, interval, range });
                const s = series(US_OPEN, { days: 60, close: 100 });
                // Aynı gün içine iki saatlik mum koy: son mumun kapanışı (100) seçilmeli.
                const bars = s.t.flatMap(t => [{ t: t - 3600, o: 90, h: 90, l: 90, c: 90, v: 1 }, { t, o: 100, h: 100, l: 100, c: 100, v: 1 }]);
                return { bars };
            }
        }
    });
    await feed.setMarket('bist');
    await feed.setPeriod('1w');
    assert.equal(chartCalls.length, 19); // XU100.IS hariç 19 alt endeks
    assert.ok(chartCalls.every(c => c.interval === '60m' && c.range === '1y'));
    const v1w = out.at(-1);
    assert.equal(v1w.kiyasEksik, false);
    assert.ok(v1w.items.every(i => Math.abs(i.degisim - 0.1) < 1e-12));

    // 1A'ya geçince aynı gün önbellekten hesaplanır, ek chart isteği atılmaz
    await feed.setPeriod('1m');
    assert.equal(chartCalls.length, 19);
    assert.ok(out.at(-1).items.every(i => Math.abs(i.degisim - 0.1) < 1e-12));
});
