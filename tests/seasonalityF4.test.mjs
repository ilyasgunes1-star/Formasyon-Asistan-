// F4 (docs/mantik-denetimi.md): haftalıkta "ayda en az 5 mum" şartı mevsimselliği neredeyse hiç çalıştırmıyordu;
// aylık getiri önceki ayın son kapanışından ölçülmeli
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcCalendarSeasonality } from '../js/forecastEngine.js';

// 2007-01-05'ten başlayan haftalık mumlar; her Kasım'da +%4 (haftalara dağıtılmış), diğer aylarda yatay.
function weekly(endDateUtc) {
    const bars = [];
    let t = Date.UTC(2007, 0, 5) / 1000;
    let p = 100;
    while (t * 1000 <= endDateUtc) {
        const m = new Date(t * 1000).getUTCMonth();
        if (m === 10) p *= 1.01;
        bars.push({ time: t, open: p, high: p * 1.01, low: p * 0.99, close: p, volume: 1 });
        t += 7 * 86400;
    }
    return bars;
}

test('F4: haftalık grafikte Kasım mevsimselliği (her yıl ~4 haftalık mum) aktif olur', () => {
    const bars = weekly(Date.UTC(2026, 10, 20));
    const s = calcCalendarSeasonality(bars, '1w');
    assert.equal(s.monthName, 'Kasım');
    assert.ok(s.yearsCount >= 15, `yıl sayısı ${s.yearsCount}`);
    assert.equal(s.active, true);
    assert.ok(s.tilt > 0);
});

test('F4: aylık getiri önceki ayın son kapanışından ölçülür (ayın ilk mumu da sayılır)', () => {
    const bars = weekly(Date.UTC(2026, 10, 20));
    const s = calcCalendarSeasonality(bars, '1w');
    // Her Kasım 4 veya 5 haftalık mum × %1 → ort. ≥ %4 olmalı (ilk mum atlanırsa ~%3)
    assert.ok(s.avgRetPct >= 4, `ort. getiri ${s.avgRetPct}`);
});
