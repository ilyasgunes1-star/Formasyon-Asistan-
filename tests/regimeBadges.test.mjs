import test from 'node:test';
import assert from 'node:assert/strict';

import {
    evaluateFlexibleMacroShield,
    evaluateUsTripleRegime,
    evaluateCurrentBenchmarkRegime
} from '../js/portfolioBacktest.js';

const DAY = 86400;
const T0 = Date.UTC(2025, 0, 2) / 1000;

// Düz seyreden, son 30 günde yön değiştiren günlük seri: EMA50 ile kapanış arası net ayrışsın.
function trendBars(base, lastMovePct, n = 260) {
    const bars = [];
    for (let i = 0; i < n; i++) {
        const k = i >= n - 30 ? 1 + (lastMovePct / 100) * ((i - (n - 30) + 1) / 30) : 1;
        const c = base * k;
        bars.push({ time: T0 + i * DAY, open: c, high: c * 1.002, low: c * 0.998, close: c, volume: 1e6 });
    }
    return bars;
}

const spyUp = trendBars(700, 6);
const spyDown = trendBars(700, -6);
const qqqUp = trendBars(600, 6);
const qqqDown = trendBars(600, -6);
const vixCalm = trendBars(16, 0);

test('Esnek Kalkan rozeti Long kapısının açık/kapalı olduğunu açıkça söyler', () => {
    const open = evaluateFlexibleMacroShield({ spyBars: spyUp, vixBars: vixCalm });
    assert.equal(open.pass, true);
    assert.equal(open.badge, '🟢 ESNEK KALKAN: LONG AÇIK');

    const closed = evaluateFlexibleMacroShield({ spyBars: spyDown, vixBars: vixCalm });
    assert.equal(closed.pass, false);
    assert.equal(closed.badge, '🛑 ESNEK KALKAN: LONG KAPALI');

    const waiting = evaluateFlexibleMacroShield({ spyBars: [], vixBars: [] });
    assert.equal(waiting.badge, '⏳ ESNEK KALKAN: VERİ BEKLENİYOR');
});

test('Üçlü rejim ayı durumunda kalkanın devrede olduğunu söyler', () => {
    const bear = evaluateUsTripleRegime({ spyBars: spyDown, qqqBars: qqqDown, vixBars: vixCalm });
    assert.equal(bear.regime, 'bear');
    assert.equal(bear.badge, '🛑 ABD AYI REJİMİ: KALKAN DEVREDE');

    const bull = evaluateUsTripleRegime({ spyBars: spyUp, qqqBars: qqqUp, vixBars: vixCalm });
    assert.equal(bull.regime, 'bull');
    assert.equal(bull.badge, '🟢 ABD BOĞA REJİMİ');
});

test('Tek endeks rejim etiketi ayı durumunu "AYI REJİMİ" olarak adlandırır', () => {
    const r = evaluateCurrentBenchmarkRegime(spyDown, 'SPY');
    assert.equal(r.regime, 'bear');
    assert.match(r.label, /^🛑 SPY AYI REJİMİ \(-\d+(\.\d)?% EMA50\)$/);
});
