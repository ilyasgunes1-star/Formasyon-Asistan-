import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BINANCE_INTERVAL, parseKlineMessage, parseKlines, parseTicker24h, planKlineRequests, streamName, toBinanceSymbol } from '../js/data/binance.js';

const fx = name => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

test('sembol ve akış adı', () => {
    assert.equal(toBinanceSymbol('BTC'), 'BTCUSDT');
    assert.equal(toBinanceSymbol('pepe'), 'PEPEUSDT');
    assert.equal(streamName('BTCUSDT', '1h'), 'btcusdt@kline_1h');
    assert.deepEqual(BINANCE_INTERVAL, { '1h': '1h', '4h': '4h', '1d': '1d', '1w': '1w' });
});

test('parseKlines ms → sn, dizgi → sayı', () => {
    const raw = fx('binance-klines');
    const bars = parseKlines(raw);
    assert.equal(bars.length, raw.length);
    assert.deepEqual(bars[0], { t: raw[0][0] / 1000, o: +raw[0][1], h: +raw[0][2], l: +raw[0][3], c: +raw[0][4], v: +raw[0][5] });
    assert.deepEqual(parseKlines(null), []);
    assert.deepEqual(parseKlines([[1, 'x']]), []);
});

test('parseKlineMessage tek ve birleşik akış biçimi', () => {
    const k = { t: 3600000, o: '1', h: '2', l: '0.5', c: '1.5', v: '10', x: false };
    const exp = { bar: { t: 3600, o: 1, h: 2, l: 0.5, c: 1.5, v: 10 }, kapandi: false };
    assert.deepEqual(parseKlineMessage({ e: 'kline', k }), exp);
    assert.deepEqual(parseKlineMessage({ stream: 'btcusdt@kline_1h', data: { e: 'kline', k: { ...k, x: true } } }), { ...exp, kapandi: true });
    assert.equal(parseKlineMessage({ e: 'trade' }), null);
    assert.equal(parseKlineMessage(null), null);
    assert.equal(parseKlineMessage({ e: 'kline', k: { ...k, c: 'abc' } }), null);
});

test('parseTicker24h 24 saatlik değişim', () => {
    const raw = fx('binance-ticker24h');
    const q = parseTicker24h(raw);
    const btc = raw.find(x => x.symbol === 'BTCUSDT');
    assert.equal(q.BTCUSDT.fiyat, +btc.lastPrice);
    assert.equal(q.BTCUSDT.oncekiKapanis, +btc.openPrice);
    assert.ok(Math.abs(q.BTCUSDT.degisim - btc.priceChangePercent / 100) < 1e-12);
    assert.equal(q.BTCUSDT.zaman, Math.floor(btc.closeTime / 1000));
    assert.ok(q.ETHUSDT);
    assert.deepEqual(parseTicker24h({ code: -1121 }), {});
});

test('planKlineRequests boşluksuz, örtüşmesiz 1000lik sayfalar', () => {
    const H = 3600e3;
    const pages = planKlineRequests(0, 1000 * H + 1, '1h');
    assert.equal(pages.length, 2);
    assert.deepEqual(pages[0], { startTime: 0, endTime: 1000 * H - 1, limit: 1000 });
    assert.deepEqual(pages[1], { startTime: 1000 * H, endTime: 1000 * H + 1, limit: 1000 });
    const end = Date.parse('2026-12-11T00:00:00Z');
    assert.equal(planKlineRequests(end - 365 * 24 * H, end, '1h').length, 9);
    assert.equal(planKlineRequests(end - 730 * 24 * H, end, '4h').length, 5);
    assert.deepEqual(planKlineRequests(10, 5, '1h'), []);
});
