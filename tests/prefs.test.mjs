import test from 'node:test';
import assert from 'node:assert/strict';
import { PREFS_KEY, TIMEFRAMES, DEFAULT_PREFS, parsePrefs, serializePrefs } from '../js/prefs.js';

test('anahtar, zaman dilimleri, varsayılan', () => {
    assert.equal(PREFS_KEY, 'fa_prefs_v1');
    assert.deepEqual(TIMEFRAMES, ['1h', '4h', '1d', '1w']);
    assert.deepEqual(DEFAULT_PREFS, { market: 'us', symbol: 'NVDA', tf: '1d', scale: 'log', heatPeriod: '1d' });
});

test('kayıt yoksa veya bozuksa varsayılan', () => {
    assert.deepEqual(parsePrefs(null), DEFAULT_PREFS);
    assert.deepEqual(parsePrefs('{bozuk'), DEFAULT_PREFS);
    assert.deepEqual(parsePrefs('[1,2]'), DEFAULT_PREFS);
});

test('geçerli kayıt normalleşerek okunur', () => {
    assert.deepEqual(
        parsePrefs('{"market":"bist","symbol":"asels","tf":"1h","scale":"lin"}'),
        { market: 'bist', symbol: 'ASELS', tf: '1h', scale: 'lin', heatPeriod: '1d' }
    );
});

test('geçersiz alanlar varsayılana döner', () => {
    assert.equal(parsePrefs('{"market":"us","symbol":"AAPL","tf":"15m","scale":"x"}').tf, '1d');
    assert.equal(parsePrefs('{"market":"us","symbol":"AAPL","tf":"15m","scale":"x"}').scale, 'log');
    const fx = parsePrefs('{"market":"fx","symbol":"EUR","tf":"1w"}');
    assert.equal(fx.market, 'us'); assert.equal(fx.symbol, 'NVDA'); assert.equal(fx.tf, '1w');
    const bad = parsePrefs('{"market":"bist","symbol":"<x>"}');
    assert.equal(bad.market, 'us'); assert.equal(bad.symbol, 'NVDA');
});

test('serileştirme geri okunabilir', () => {
    const p = { market: 'crypto', symbol: 'ETH', tf: '4h', scale: 'lin', heatPeriod: '1m' };
    assert.deepEqual(parsePrefs(serializePrefs(p)), p);
});

test('prototip adıyla piyasa içeren kayıt çökmeden varsayılana döner', () => {
    assert.deepEqual(parsePrefs('{"market":"constructor","symbol":"X"}'), DEFAULT_PREFS);
});

test('ısı haritası dönemi doğrulanır', () => {
    assert.equal(parsePrefs('{"heatPeriod":"1w"}').heatPeriod, '1w');
    assert.equal(parsePrefs('{"heatPeriod":"5y"}').heatPeriod, '1d');
    assert.equal(parsePrefs('{"heatPeriod":"constructor"}').heatPeriod, '1d');
});
