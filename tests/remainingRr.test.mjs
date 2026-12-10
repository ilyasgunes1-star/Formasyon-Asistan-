// P1 (docs/mantik-denetimi.md): R:R canlı gösterimde güncel fiyattan (kalan R:R) ölçülmeli
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTradePlan, calcRemainingRR, journalTrackBlockReason } from '../js/tradePlanAndBacktest.js';

function makeBars(count, start = 100) {
    const bars = [];
    let p = start;
    for (let i = 0; i < count; i++) {
        const close = p * (1 + 0.002 + Math.sin(i * 0.35) * 0.006);
        bars.push({ time: 1700000000 + i * 86400, open: p, high: Math.max(p, close) * 1.008, low: Math.min(p, close) * 0.992, close, volume: 100000 });
        p = close;
    }
    return bars;
}

test('P1: calcRemainingRR son fiyattan kalan risk/ödülü ölçer', () => {
    // Örnek: giriş 100, stop 90, TP1 112 (rr1 1,2). Fiyat TP1 yolunun %40'ında (104,8)
    const r = calcRemainingRR({ dir: 'bull', price: 104.8, sl: 90, tp1: 112, tp2: 125 });
    assert.ok(Math.abs(r.rr1 - 7.2 / 14.8) < 1e-9);
    assert.ok(Math.abs(r.rr2 - 20.2 / 14.8) < 1e-9);
    assert.equal(r.lowRr1, true);
    assert.equal(r.lowRR, true);
    const bear = calcRemainingRR({ dir: 'bear', price: 98, sl: 105, tp1: 90, tp2: 80 });
    assert.ok(Math.abs(bear.rr1 - 8 / 7) < 1e-9);
    assert.equal(bear.lowRr1, false);
    // Stop veya hedef aşılmışsa anlamlı değil
    assert.equal(calcRemainingRR({ dir: 'bull', price: 89, sl: 90, tp1: 112, tp2: 125 }), null);
    assert.equal(calcRemainingRR({ dir: 'bull', price: 113, sl: 90, tp1: 112, tp2: 125 }), null);
});

test('P1: buildTradePlan kırılımdan sonra ilerlemiş fiyatta kalan R:R alanlarını üretir', () => {
    const bars = makeBars(40);
    const pat = {
        name: 'Üçgen', conceptKey: 'sym_triangle', breakoutIdx: 36, breakoutDir: 'bull',
        initRes: bars[36].close * 0.995, initSup: bars[36].close * 0.9,
        u1: { idx: 10, price: bars[36].close * 0.995 }, u2: { idx: 30, price: bars[36].close * 0.995 },
        l1: { idx: 12, price: bars[36].close * 0.88 }, l2: { idx: 32, price: bars[36].close * 0.94 }
    };
    const plan = buildTradePlan({ bars, pat, dir: 'bull', atrArr: bars.map(() => 2), lastAtr: 2, scaleMode: 'linear' });
    assert.equal(plan.hasBreakout, true);
    const exp = calcRemainingRR({ dir: 'bull', price: plan.lastClose, sl: plan.sl, tp1: plan.tp1, tp2: plan.tp2 });
    assert.ok(exp, 'fiyat stop ile TP1 arasında olmalı');
    assert.ok(Math.abs(plan.liveRr1 - exp.rr1) < 1e-9);
    assert.ok(Math.abs(plan.liveRr2 - exp.rr2) < 1e-9);
    assert.equal(plan.liveLowRR, exp.lowRR);
    // Fiyat girişten yukarıda → kalan R:R plandakinden düşük
    assert.ok(plan.lastClose > plan.entry);
    assert.ok(plan.liveRr1 < plan.rr1);

    // Kırılım beklenen planda kalan R:R yok (henüz giriş yok)
    const pending = buildTradePlan({ bars, pat: { ...pat, breakoutIdx: null }, dir: 'bull', atrArr: bars.map(() => 2), lastAtr: 2, scaleMode: 'linear' });
    assert.equal(pending.liveRr1, null);
    assert.equal(pending.liveLowRR, false);
});

test('P1: kalan R:R düşükse günlüğe takip engellenir (plan R:R iyi olsa bile)', () => {
    const plan = { lowRR: false, liveLowRR: true, liveRr1: 0.49, priceStatus: { code: 'entry_retest' } };
    assert.match(journalTrackBlockReason(plan), /Kalan R:R/);
    assert.equal(journalTrackBlockReason({ ...plan, liveLowRR: false }), null);
});
