// P3 (docs/mantik-denetimi.md): mini karne, sinyal geri testinin plan/giriş kuralıyla aynı çalışır
import test from 'node:test';
import assert from 'node:assert/strict';
import { runMiniBacktest } from '../js/tradePlanAndBacktest.js';
import { calcATR } from '../js/indicators.js';

function randomWalk(count, seedStart = 7) {
    let seed = seedStart;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const bars = [];
    let p = 100;
    for (let i = 0; i < count; i++) {
        const o = p * (1 + (rnd() - 0.5) * 0.01);
        const c = o * (1 + (rnd() - 0.48) * 0.04);
        const h = Math.max(o, c) * (1 + rnd() * 0.01);
        const l = Math.min(o, c) * (1 - rnd() * 0.01);
        bars.push({ time: 1600000000 + i * 86400, open: o, high: h, low: l, close: c, volume: 1e5 * (0.5 + rnd() * 1.5) });
        p = c;
    }
    return bars;
}

const runs = [7, 11, 23].map(seed => {
    const bars = randomWalk(900, seed);
    return { bars, bt: runMiniBacktest(bars, 4, calcATR(bars, 14), 'log', false, 0.0015, { maxLookback: 0 }) };
});

test('P3: mini karnede işlemler üst üste binmez (önceki çıkıştan sonra yeni giriş)', () => {
    let total = 0;
    for (const { bt } of runs) {
        const tr = bt.allTrades;
        total += tr.length;
        for (let i = 1; i < tr.length; i++) {
            const prevExit = Math.max(tr[i - 1].exitTime, tr[i - 1].runnerExitTime);
            assert.ok(tr[i].time > prevExit, `işlem ${i} önceki işlem kapanmadan açılmış`);
        }
    }
    assert.ok(total >= 5, `yeterli işlem üretilmeli (${total})`);
});

test('P3: SL/TP canlı plan gibi kırılım kapanışından, dolum t+1 açılışından', () => {
    for (const { bars, bt } of runs) {
        const byTime = new Map(bars.map((b, i) => [b.time, i]));
        for (const tr of bt.allTrades) {
            const idx = byTime.get(tr.time);
            assert.ok(idx > 0);
            assert.equal(tr.entry, Number(bars[idx].open.toFixed(4)));
            assert.equal(tr.planEntry, Number(bars[idx - 1].close.toFixed(4)));
            assert.ok(Number.isFinite(tr.tp1) && Number.isFinite(tr.tp2));
            // Açılış boşluğu stopu veya TP1'i geçtiyse işleme girilmez (sinyal geri testiyle aynı)
            if (tr.dir === 'bull') assert.ok(tr.sl < tr.entry && tr.entry < tr.tp1);
            else assert.ok(tr.sl > tr.entry && tr.entry > tr.tp1);
        }
    }
});
