import test from 'node:test';
import assert from 'node:assert/strict';
import { statusMessage } from '../js/statusMessage.js';

test('hisse: Worker yok', () => {
    assert.deepEqual(statusMessage({ market: 'us', hata: 'worker-yok', symbol: 'NVDA' }), { metin: "Hisse verisi için Worker'ı ayarlayın", eylemler: ['worker'] });
});
test('kripto: Binance yok ve Worker yok — hisse mesajı değil', () => {
    const m = statusMessage({ market: 'crypto', hata: 'worker-yok', symbol: 'BTC' });
    assert.equal(m.metin, "Binance'e ulaşılamadı. Yedek kaynak için Worker'ı ayarlayın.");
    assert.deepEqual(m.eylemler, ['worker', 'tekrar']);
});
test('bulunamadı', () => {
    assert.deepEqual(statusMessage({ market: 'bist', hata: 'bulunamadi', symbol: 'XYZ' }), { metin: 'XYZ bulunamadı', eylemler: [] });
});
test('hisse ağ/http hatası Worker ayarına yönlendirir', () => {
    for (const hata of ['ag', 'http']) {
        assert.deepEqual(statusMessage({ market: 'us', hata, symbol: 'SPY' }).eylemler, ['worker', 'tekrar']);
    }
});
test('kripto ağ hatası yeniden dener', () => {
    assert.deepEqual(statusMessage({ market: 'crypto', hata: 'ag', symbol: 'BTC' }), { metin: 'Veri alınamadı, kısa süre sonra yeniden denenecek', eylemler: ['tekrar'] });
});
