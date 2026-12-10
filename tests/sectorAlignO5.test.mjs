// O5 (docs/mantik-denetimi.md): sektör RS'i tarih hizalamadan ölçülüyordu; breadth 2 hisseyle karar veriyordu
import test from 'node:test';
import assert from 'node:assert/strict';
import { rankUsSectors, isSectorBreadthBullish } from '../js/sectorRotation.js';

const DAY = 86400;
function series(count, startPrice, step, start = 1700000000) {
    return Array.from({ length: count }, (_, i) => ({ time: start + i * DAY, open: 0, high: 0, low: 0, close: startPrice + i * step, volume: 1 }));
}

test('O5: ETF\'in ek (canlı) mumu SPY\'de yoksa RS aynı tarih penceresinde ölçülür', () => {
    const spy = series(80, 100, 0.5);
    const xlk = series(80, 100, 0.5);
    // XLK'nin SPY'de olmayan bir fazla mumu var (+%10 sıçrama)
    xlk.push({ time: xlk[79].time + DAY, open: 0, high: 0, low: 0, close: xlk[79].close * 1.10, volume: 1 });
    const rep = rankUsSectors({ XLK: xlk }, spy);
    const row = rep.list.find(r => r.etf === 'XLK');
    assert.ok(Math.abs(row.rs20) < 0.05, `rs20 ${row.rs20}`);
    assert.ok(Math.abs(row.rs60) < 0.05, `rs60 ${row.rs60}`);
});

test('O5: 2 hissede 1/1 bölünme (%50) karar vermez, ETF EMA50\'ye düşer', () => {
    const r = isSectorBreadthBullish('MSFT', { ready: true, byEtf: { XLK: { above50: true } } }, {
        breadthMap: { XLK: { above50Pct: 50, total: 2, above: 1 } }
    });
    assert.equal(r.source, 'etf_ema50');
    assert.equal(r.pass, true);
});
