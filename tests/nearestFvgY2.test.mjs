// Y2 (docs/mantik-denetimi.md): "en yakın FVG" en son bulunan boşluğu döndürüyordu, fiyata en yakın olanı değil
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMarketStructure } from '../js/indicators.js';

function bar(i, low, high, close = (low + high) / 2) {
    return { time: 1700000000 + i * 86400, open: close, high, low, close, volume: 1 };
}

test('Y2: fiyat eski boşluğun içindeyse o boşluk (mesafe 0) yeni ama daha uzak boşluğa tercih edilir', () => {
    const bars = [];
    for (let i = 0; i < 20; i++) bars.push(bar(i, 95, 100, 97));
    bars.push(bar(20, 98, 112, 111));
    bars.push(bar(21, 110, 113, 112));   // boğa FVG: 100–110 (eski)
    bars.push(bar(22, 106, 109, 107));
    bars.push(bar(23, 103, 104, 103.5));
    bars.push(bar(24, 104.5, 106, 105.5));
    bars.push(bar(25, 106.2, 107.5, 107));  // boğa FVG: 104–106,2 (yeni)
    bars.push(bar(26, 106.5, 107.5, 107));
    const ms = analyzeMarketStructure(bars, 4, bars.map(() => 2));
    assert.ok(ms.nearestBullFvg);
    assert.equal(ms.nearestBullFvg.bottom, 100);
    assert.equal(ms.nearestBullFvg.top, 110);
});
