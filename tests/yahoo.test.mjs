import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseChart, parseSearch, parseSpark, parseSparkSeries } from '../js/data/yahoo.js';
import { localTime } from '../js/session.js';

const fx = name => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const NY = 'America/New_York';
const IST = 'Europe/Istanbul';
const hm = (t, tz) => { const l = localTime(new Date(t * 1000), tz); return `${l.weekday} ${l.ymd} ${String(Math.floor(l.min / 60)).padStart(2, '0')}:${String(l.min % 60).padStart(2, '0')}`; };

function assertSorted(bars) {
    for (let i = 1; i < bars.length; i++) assert.ok(bars[i].t > bars[i - 1].t, `sırasız/tekrar: ${i}`);
}

test('parseChart null OHLC satırlarını atar, artan ve tekrarsız döner', () => {
    const json = { chart: { result: [{ meta: { symbol: 'X', exchangeTimezoneName: 'UTC' }, timestamp: [7200, 3600, 3600, 10800], indicators: { quote: [{
        open: [2, 1, 1, null], high: [2, 1, 1, null], low: [2, 1, 1, null], close: [2, 1, 1, null], volume: [5, 1, 1, null]
    }] } }] } };
    const { bars } = parseChart(json, '60m');
    assert.deepEqual(bars.map(b => b.t), [3600, 7200]);
    assertSorted(bars);
});

test('THYAO 60m: mumlar günün ilk mumundan saatlik ızgarada, ızgara dışı son satır birleşir', () => {
    const raw = fx('yahoo-thyao-60m');
    const q = raw.chart.result[0].indicators.quote[0];
    const { bars, meta } = parseChart(raw, '60m');
    assert.equal(meta.tz, IST);
    assertSorted(bars);
    for (const b of bars) assert.equal((localTime(new Date(b.t * 1000), IST).min - 570) % 60, 0, hm(b.t, IST));
    assert.equal(bars.length, raw.chart.result[0].timestamp.length - 1);
    const last = bars.at(-1);
    assert.equal(hm(last.t, IST), 'Fri 2026-12-11 10:30');
    const n = q.close.length;
    assert.equal(last.o, q.open[n - 2]);
    assert.equal(last.c, q.close[n - 1]);
    assert.equal(last.h, Math.max(q.high[n - 2], q.high[n - 1]));
    assert.equal(last.l, Math.min(q.low[n - 2], q.low[n - 1]));
    assert.equal(last.v, q.volume[n - 2] + q.volume[n - 1]);
});

test('SPY 60m: 16:00 satırı ayrı mum olmaz, 15:30 mumuyla birleşir', () => {
    const { bars, meta } = parseChart(fx('yahoo-spy-60m'), '60m');
    assert.equal(meta.tz, NY);
    assert.ok(!bars.some(b => hm(b.t, NY).endsWith('16:00')));
    assert.ok(hm(bars.at(-1).t, NY).endsWith('15:30'));
    assertSorted(bars);
});

test('NVDA 1wk: tüm mumlar Pazartesi, son satır haftasına birleşir', () => {
    const raw = fx('yahoo-nvda-1wk');
    const { bars } = parseChart(raw, '1wk');
    for (const b of bars) assert.equal(localTime(new Date(b.t * 1000), NY).weekday, 'Mon');
    assert.equal(bars.length, raw.chart.result[0].timestamp.length - 1);
    assert.equal(localTime(new Date(bars.at(-1).t * 1000), NY).ymd, '2026-12-07');
});

test('1d: aynı yerel güne düşen satırlar tek mum', () => {
    const json = { chart: { result: [{ meta: { exchangeTimezoneName: NY }, timestamp: [1796913000, 1796936400], indicators: { quote: [{
        open: [10, 11], high: [12, 13], low: [9, 10], close: [11, 12], volume: [100, 0]
    }] } }] } };
    const { bars } = parseChart(json, '1d');
    assert.deepEqual(bars, [{ t: Date.parse('2026-12-10T05:00:00Z') / 1000, o: 10, h: 13, l: 9, c: 12, v: 100 }]);
});

test('1d/1wk mum zamanı kovanın başı: son işlem anı değişse de aynı mum', () => {
    const mk = (last, interval) => parseChart({ chart: { result: [{ meta: { exchangeTimezoneName: NY }, timestamp: [1796826600, last], indicators: { quote: [{
        open: [1, 2], high: [1, 2], low: [1, 2], close: [1, 2], volume: [1, 1]
    }] } }] } }, interval).bars.at(-1).t;
    const t1 = Date.parse('2026-12-10T19:35:00Z') / 1000;
    const t2 = Date.parse('2026-12-10T19:40:00Z') / 1000;
    assert.equal(mk(t1, '1d'), mk(t2, '1d'));
    assert.equal(mk(t1, '1d'), Date.parse('2026-12-10T05:00:00Z') / 1000);
    assert.equal(mk(t1, '1wk'), Date.parse('2026-12-07T05:00:00Z') / 1000);
});

test('kripto (UTC) 60m: epoch saatine hizalanır', () => {
    const json = { chart: { result: [{ meta: { exchangeTimezoneName: 'UTC' }, timestamp: [3600, 5000], indicators: { quote: [{
        open: [1, 2], high: [1, 3], low: [1, 0.5], close: [1, 2.5], volume: [1, 1]
    }] } }] } };
    assert.deepEqual(parseChart(json, '60m').bars, [{ t: 3600, o: 1, h: 3, l: 0.5, c: 2.5, v: 2 }]);
});

test('parseChart bozuk girdide boş döner', () => {
    for (const bad of [null, {}, { chart: { result: null } }, { chart: { result: [{}] } }]) {
        const r = parseChart(bad, '1d');
        assert.deepEqual(r.bars, []);
        assert.equal(r.meta.tz, null);
    }
});

test('parseSpark fiyat, önceki kapanış ve değişim', () => {
    const q = parseSpark(fx('yahoo-spark'));
    assert.equal(q['BTC-USD'].fiyat, 46655.44);
    assert.equal(q['BTC-USD'].oncekiKapanis, 46875.61);
    assert.ok(Math.abs(q['BTC-USD'].degisim - (46655.44 / 46875.61 - 1)) < 1e-12);
    assert.equal(q['NVDA'].zaman, 1796936400);
    assert.equal(q['AAPL'], undefined);
});

test('parseSpark bozuk girdide boş nesne', () => {
    assert.deepEqual(parseSpark(null), {});
    assert.deepEqual(parseSpark({ spark: { result: null } }), {});
});

const keys = list => list.map(x => `${x.market}:${x.symbol}`);

test('parseSearch piyasaları eşler ve desteklenmeyenleri atar', () => {
    const thy = keys(parseSearch(fx('yahoo-search-thy')));
    assert.ok(thy.includes('bist:THYAO'));
    assert.ok(thy.includes('us:THY'));
    for (const k of thy) assert.ok(!/TKA|TKAMY|NCH2/.test(k), k);
    const thyao = parseSearch(fx('yahoo-search-thy')).find(x => x.symbol === 'THYAO');
    assert.equal(thyao.ad, 'TURK HAVA YOLLARI');

    const sp = keys(parseSearch(fx('yahoo-search-sp500')));
    assert.ok(sp.includes('us:^GSPC') && sp.includes('us:SPY') && sp.includes('us:^SPX'));
    assert.ok(!sp.some(k => k.includes('ES=F')));

    const btc = keys(parseSearch(fx('yahoo-search-btc')));
    assert.ok(btc.includes('crypto:BTC'));
    assert.ok(!btc.some(k => k.includes('=F') || k.includes('.TO')));

    const bist = keys(parseSearch(fx('yahoo-search-bist100')));
    assert.ok(bist.includes('bist:XU100'));
    assert.ok(!bist.some(k => k.includes('_')));

    const garan = keys(parseSearch(fx('yahoo-search-garan')));
    assert.ok(garan.includes('bist:GARAN'));
    assert.ok(!garan.some(k => /TKGBY|0P0|CFIB/.test(k)));
});

test('parseSearch en çok 8 ve tekrarsız', () => {
    const quotes = Array.from({ length: 12 }, (_, i) => ({ symbol: `AB${String.fromCharCode(65 + i)}`, exchange: 'NMS', quoteType: 'EQUITY', shortname: 'x' }));
    quotes.splice(1, 0, { ...quotes[0] });
    const out = parseSearch({ quotes });
    assert.equal(out.length, 8);
    assert.equal(new Set(keys(out)).size, 8);
    assert.equal(out[1].symbol, 'ABB');
});

test('parseSearch BIST varantlarını atar', () => {
    assert.deepEqual(parseSearch({ quotes: [{ symbol: 'XYZ1V.IS', exchange: 'IST', quoteType: 'WARRANT' }] }), []);
});

test('parseSearch ad yoksa sembolü kullanır, bozuk girdide boş dizi', () => {
    assert.deepEqual(parseSearch(null), []);
    assert.deepEqual(parseSearch({ quotes: 'x' }), []);
    const [a] = parseSearch({ quotes: [{ symbol: 'NVDA', exchange: 'NMS', quoteType: 'EQUITY' }] });
    assert.deepEqual(a, { market: 'us', symbol: 'NVDA', ad: 'NVDA', tur: 'EQUITY' });
    const [b] = parseSearch({ quotes: [{ symbol: 'NVDA', exchange: 'NMS', quoteType: 'EQUITY', shortname: 'y'.repeat(60) }] });
    assert.equal(b.ad.length, 40);
});

test('parseSparkSeries t/c dizileri, null kapanış atılır', () => {
    const s = parseSparkSeries(fx('yahoo-spark-3mo'));
    assert.ok(s.XLK.t.length > 50);
    assert.equal(s.XLK.t.length, s.XLK.c.length);
    assert.ok(s['XU100.IS'] && s['BTC-USD']);
    const m = parseSparkSeries({ spark: { result: [{ symbol: 'A', response: [{ timestamp: [1, 2, 3], indicators: { quote: [{ close: [1, null, 3] }] } }] }] } });
    assert.deepEqual(m.A, { t: [1, 3], c: [1, 3] });
    assert.deepEqual(parseSparkSeries(null), {});
});
