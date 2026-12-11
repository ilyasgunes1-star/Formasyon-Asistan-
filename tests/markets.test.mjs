import test from 'node:test';
import assert from 'node:assert/strict';
import { MARKETS, MARKET_IDS, normalizeSymbol, toYahooSymbol } from '../js/markets.js';

test('piyasa tanımları üç piyasayı içerir', () => {
    assert.deepEqual(MARKET_IDS, ['us', 'bist', 'crypto']);
    assert.equal(MARKETS.us.ad, 'ABD');
    assert.equal(MARKETS.bist.ad, 'BIST');
    assert.equal(MARKETS.crypto.ad, 'Kripto');
    for (const id of MARKET_IDS) assert.ok(MARKETS[id].ornek.length > 0);
});

test('ABD sembolleri büyütülür, nokta tireye döner', () => {
    assert.equal(normalizeSymbol('us', ' nvda '), 'NVDA');
    assert.equal(normalizeSymbol('us', 'brk.b'), 'BRK-B');
    assert.equal(normalizeSymbol('us', '^gspc'), '^GSPC');
});

test('BIST sembolleri .IS eki olsa da olmasa da kısa ada iner', () => {
    assert.equal(normalizeSymbol('bist', 'thyao'), 'THYAO');
    assert.equal(normalizeSymbol('bist', 'THYAO.IS'), 'THYAO');
    assert.equal(normalizeSymbol('bist', 'thyao.is'), 'THYAO');
});

test('Türkçe büyük harf kuralı uygulanmaz: sise → SISE', () => {
    assert.equal(normalizeSymbol('bist', 'sise'), 'SISE');
});

test('kripto sembolleri USD/USDT ekinden arınır', () => {
    for (const s of ['btc', 'BTC-USD', 'btcusd', 'BTCUSDT']) assert.equal(normalizeSymbol('crypto', s), 'BTC');
});

test('geçersiz girişler null döner', () => {
    for (const s of ['', '   ', '<img>', 'A'.repeat(13), null, undefined]) assert.equal(normalizeSymbol('us', s), null);
    assert.equal(normalizeSymbol('bist', 'THY AO'), null);
    assert.equal(normalizeSymbol('fx', 'EUR'), null);
});

test('Yahoo sembolüne çevirme', () => {
    assert.equal(toYahooSymbol('bist', 'THYAO'), 'THYAO.IS');
    assert.equal(toYahooSymbol('crypto', 'BTC'), 'BTC-USD');
    assert.equal(toYahooSymbol('us', 'NVDA'), 'NVDA');
});

test('nesne prototipindeki adlar piyasa sayılmaz, istisna fırlatılmaz', () => {
    for (const m of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
        assert.equal(normalizeSymbol(m, 'X'), null);
    }
});
