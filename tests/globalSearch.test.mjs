// ABD dışı varlıklar (BIST hissesi, kripto) arama ekranından bulunup doğru işlenebilmeli
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    isCrypto,
    isBarLive,
    resampleBars,
    getBenchmarkSpec,
    resolveSymbolInfo
} from '../js/dataService.js';
import { classifyAsset } from '../js/impactEngine.js';
import { searchRemoteYahoo } from '../js/autocompleteService.js';

const s = ms => Math.floor(ms / 1000);

test('arama: Yahoo kripto sonuçları (CRYPTOCURRENCY) elenmez, BIST hissesi korunur', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({
            quotes: [
                { symbol: 'BTC-USD', quoteType: 'CRYPTOCURRENCY', shortname: 'Bitcoin USD', exchDisp: 'CCC' },
                { symbol: 'THYAO.IS', quoteType: 'EQUITY', shortname: 'TURK HAVA YOLLARI', exchDisp: 'Istanbul' },
                { symbol: 'XYZ', quoteType: 'OPTION', shortname: 'Opsiyon' }
            ]
        })
    });
    try {
        const out = await searchRemoteYahoo('https://w.example', 'btc');
        const syms = out.map(x => x.symbol);
        assert.deepEqual(syms, ['BTC-USD', 'THYAO.IS']);
        assert.equal(out[0].cat, 'Kripto');
    } finally {
        globalThis.fetch = origFetch;
    }
});

test('kripto tanıma: Yahoo biçimi (BTC-USD) kripto; BRK-B gibi hisseler değil', () => {
    assert.equal(isCrypto('BTC-USD'), true);
    assert.equal(isCrypto('SOL-EUR'), true);
    assert.equal(isCrypto('BRK-B'), false);
    assert.equal(isCrypto('NVDA'), false);
    assert.equal(classifyAsset('BTC-USD', 'yahoo').assetClass, 'crypto');
    assert.equal(classifyAsset('ETH-USD', 'yahoo').baseCoin, 'ETH');
    assert.equal(classifyAsset('BRK-B', 'yahoo').assetClass, 'global_stock');
});

test('kripto: endeks lideri Yahoo BTC-USD, sembol bilgisi Kripto/USD', () => {
    const b = getBenchmarkSpec('ETH-USD');
    assert.equal(b.symbol, 'BTC-USD');
    assert.equal(b.market, 'Kripto Lideri');
    assert.equal(b.isSelf, false);
    assert.equal(getBenchmarkSpec('BTC-USD').isSelf, true);
    const info = resolveSymbolInfo('SOL-USD');
    assert.equal(info.typeLabel, 'Kripto');
    assert.equal(info.currency, 'USD');
    assert.equal(info.name, 'SOL / USD');
});

test('kripto 4H: ABD seansına göre değil, UTC 4 saatlik bloklara birleştirilir', () => {
    const t0 = s(Date.UTC(2026, 2, 10, 0, 0));
    const hourly = Array.from({ length: 24 }, (_, i) => ({
        time: t0 + i * 3600, open: 100 + i, high: 101 + i, low: 99 + i, close: 100.5 + i, volume: 1
    }));
    const out = resampleBars(hourly, 4, { symbol: 'BTC-USD' });
    assert.equal(out.length, 6);
    assert.equal(out[0].time, t0);
    assert.equal(out[1].time, t0 + 4 * 3600);
});

test('kripto canlı mum: 7/24 — mum süresi dolana kadar canlı, ABD 16:00 ET kapanışı uygulanmaz', () => {
    const day = s(Date.UTC(2026, 2, 10, 0, 0));
    // 22:00 UTC = 18:00 ET (ABD seansı kapalı) ama kripto günlük mum hâlâ oluşuyor
    assert.equal(isBarLive(day, '1d', s(Date.UTC(2026, 2, 10, 22, 0)), 'BTC-USD'), true);
    assert.equal(isBarLive(day, '1d', s(Date.UTC(2026, 2, 11, 0, 1)), 'BTC-USD'), false);
    // Haftalık: Pazartesi açılan mum Cumartesi de canlı
    const wk = s(Date.UTC(2026, 2, 9, 0, 0));
    assert.equal(isBarLive(wk, '1w', s(Date.UTC(2026, 2, 14, 12, 0)), 'BTC-USD'), true);
    assert.equal(isBarLive(wk, '1w', s(Date.UTC(2026, 2, 16, 0, 1)), 'BTC-USD'), false);
    // Gün içi
    const h = s(Date.UTC(2026, 2, 14, 23, 0));
    assert.equal(isBarLive(h, '1h', s(Date.UTC(2026, 2, 14, 23, 30)), 'ETH-USD'), true);
    assert.equal(isBarLive(h, '1h', s(Date.UTC(2026, 2, 15, 0, 5)), 'ETH-USD'), false);
});

test('BIST canlı mum: 18:10 TSİ (15:10 UTC) kapanışına göre', () => {
    const day = s(Date.UTC(2026, 2, 10, 7, 0)); // 10:00 TSİ
    assert.equal(isBarLive(day, '1d', s(Date.UTC(2026, 2, 10, 12, 0)), 'THYAO.IS'), true);
    // 16:00 UTC = 19:00 TSİ: BIST kapandı (ABD kuralıyla hâlâ "canlı" sayılırdı)
    assert.equal(isBarLive(day, '1d', s(Date.UTC(2026, 2, 10, 16, 0)), 'THYAO.IS'), false);
});

test('sembol verilmezse ABD seans kuralı aynen geçerli', () => {
    const open = s(Date.UTC(2026, 2, 10, 13, 30));
    assert.equal(isBarLive(open, '1d', s(Date.UTC(2026, 2, 10, 18, 0))), true);
    assert.equal(isBarLive(open, '1d', s(Date.UTC(2026, 2, 10, 20, 5))), false);
    assert.equal(isBarLive(open, '1d', s(Date.UTC(2026, 2, 10, 20, 5)), 'NVDA'), false);
});
