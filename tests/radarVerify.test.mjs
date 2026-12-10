// Rd2 (docs/mantik-denetimi.md): radar sesli alarm anahtarı
import test from 'node:test';
import assert from 'node:assert/strict';
import { radarAlertKey } from '../js/radarUniverses.js';

test('Rd2: alarm anahtarı kırılım mumunun zamanına bağlı; pencere kaysa da (yeni mum) aynı kalır', () => {
    const bars = Array.from({ length: 1000 }, (_, i) => ({ time: 1000 + i * 60 }));
    const item = { symbol: 'NVDA', pat: { conceptKey: 'asc_tri', breakoutIdx: 995 }, breakoutAge: 4 };
    const k1 = radarAlertKey(item, '15m', bars);
    // Yeni mum geldi: pencere bir kaydı, kırılım indeksi 994, yaşı 5
    const bars2 = [...bars.slice(1), { time: 1000 + 1000 * 60 }];
    const k2 = radarAlertKey({ ...item, pat: { ...item.pat, breakoutIdx: 994 }, breakoutAge: 5 }, '15m', bars2);
    assert.equal(k1, k2);
    assert.ok(k1.includes(String(bars[995].time)));
    // Kırılımsız (sıkışma) formasyon
    assert.ok(radarAlertKey({ symbol: 'X', pat: { conceptKey: 'tri', breakoutIdx: null } }, '1d', bars).endsWith('|sq'));
});
