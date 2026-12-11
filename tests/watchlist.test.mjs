import test from 'node:test';
import assert from 'node:assert/strict';
import {
    WATCHLIST_KEY, MAX_WATCHLIST, DEFAULT_WATCHLIST,
    parseWatchlist, serializeWatchlist, hasItem, toggleItem, removeAt, moveItem
} from '../js/watchlist.js';

test('anahtar ve varsayılan liste', () => {
    assert.equal(WATCHLIST_KEY, 'fa_watchlist_v1');
    assert.equal(MAX_WATCHLIST, 60);
    assert.deepEqual(DEFAULT_WATCHLIST, [
        { market: 'us', symbol: 'NVDA' }, { market: 'us', symbol: 'AAPL' }, { market: 'us', symbol: 'SPY' },
        { market: 'bist', symbol: 'THYAO' }, { market: 'crypto', symbol: 'BTC' }
    ]);
});

test('kayıt yoksa varsayılanın kopyası döner', () => {
    const l = parseWatchlist(null);
    assert.deepEqual(l, DEFAULT_WATCHLIST);
    assert.notEqual(l, DEFAULT_WATCHLIST);
    l.push({ market: 'us', symbol: 'X' });
    assert.equal(DEFAULT_WATCHLIST.length, 5);
});

test('bozuk veya dizi olmayan kayıt varsayılana düşer', () => {
    assert.deepEqual(parseWatchlist('{bozuk'), DEFAULT_WATCHLIST);
    assert.deepEqual(parseWatchlist('"x"'), DEFAULT_WATCHLIST);
});

test('boş liste geçerlidir', () => {
    assert.deepEqual(parseWatchlist('[]'), []);
});

test('geçersiz ve tekrar eden öğeler atılır, semboller normalleşir', () => {
    const raw = JSON.stringify([
        { market: 'bist', symbol: 'thyao.is' }, { market: 'bist', symbol: 'THYAO' },
        { market: 'fx', symbol: 'EUR' }, { market: 'us', symbol: '<b>' }, 'NVDA', null
    ]);
    assert.deepEqual(parseWatchlist(raw), [{ market: 'bist', symbol: 'THYAO' }]);
});

test('aynı ad iki piyasada ayrı öğedir', () => {
    const raw = JSON.stringify([{ market: 'us', symbol: 'SOL' }, { market: 'crypto', symbol: 'SOL' }]);
    const l = parseWatchlist(raw);
    assert.equal(l.length, 2);
    assert.ok(hasItem(l, { market: 'crypto', symbol: 'SOL' }));
    assert.ok(!hasItem(l, { market: 'bist', symbol: 'SOL' }));
});

test('60 öğede kesilir', () => {
    const raw = JSON.stringify(Array.from({ length: 70 }, (_, i) => ({ market: 'us', symbol: `S${i}` })));
    assert.equal(parseWatchlist(raw).length, 60);
});

test('serileştirme geri okunabilir', () => {
    assert.deepEqual(parseWatchlist(serializeWatchlist(DEFAULT_WATCHLIST)), DEFAULT_WATCHLIST);
});

test('toggleItem ekler ve çıkarır, dolu listeye eklemez', () => {
    const a = { market: 'us', symbol: 'MSFT' };
    const l1 = toggleItem(DEFAULT_WATCHLIST, a);
    assert.equal(l1.length, 6);
    assert.deepEqual(l1[5], a);
    assert.equal(DEFAULT_WATCHLIST.length, 5);
    assert.equal(toggleItem(l1, a).length, 5);
    const full = Array.from({ length: 60 }, (_, i) => ({ market: 'us', symbol: `S${i}` }));
    assert.equal(toggleItem(full, a).length, 60);
});

test('removeAt ve moveItem', () => {
    const l = DEFAULT_WATCHLIST;
    assert.deepEqual(removeAt(l, 1).map(x => x.symbol), ['NVDA', 'SPY', 'THYAO', 'BTC']);
    assert.deepEqual(moveItem(l, 0, -1).map(x => x.symbol), ['NVDA', 'AAPL', 'SPY', 'THYAO', 'BTC']);
    assert.deepEqual(moveItem(l, 0, 1).map(x => x.symbol), ['AAPL', 'NVDA', 'SPY', 'THYAO', 'BTC']);
    assert.deepEqual(moveItem(l, 4, 1).map(x => x.symbol), ['NVDA', 'AAPL', 'SPY', 'THYAO', 'BTC']);
});

test('prototip adıyla piyasa içeren öğe çökmeden atılır', () => {
    assert.deepEqual(parseWatchlist('[{"market":"toString","symbol":"X"},{"market":"us","symbol":"MSFT"}]'), [{ market: 'us', symbol: 'MSFT' }]);
});
