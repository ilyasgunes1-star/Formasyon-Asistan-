import test from 'node:test';
import assert from 'node:assert/strict';

import {
    analyzeMtf,
    buildTradePlan
} from '../js/tradePlanAndBacktest.js';

import { buildAuditRecord, computeSelfAuditReport } from '../js/selfAuditAgent.js';
import { calcATR } from '../js/indicators.js';

test('Paket B (B4): analyzeMtf uses support-resistance polarity (former pivot low above price becomes nearestRes)', () => {
    // 40 barlık seride bar 10 civarında 120 seviyesinde net bir pivot LOW, sonra fiyat 90'a düşüyor
    const bars = [];
    for (let i = 0; i < 40; i++) {
        let base = 130;
        if (i >= 6 && i <= 14) base = 120 + Math.abs(i - 10) * 3; // i=10'da 120 pivot low
        else if (i > 14 && i <= 25) base = 130 - (i - 14) * 3.5;
        else if (i > 25) base = 90 + Math.sin(i) * 1.5;
        bars.push({
            time: 1000 + i * 604800,
            open: base,
            high: base + 1.5,
            low: base - 1.5,
            close: base,
            volume: 10000
        });
    }
    const mtf = analyzeMtf(bars, 90, '1w');
    assert.ok(mtf);
    assert.ok(Number.isFinite(mtf.nearestRes), 'Should find nearestRes above 90');
    assert.ok(mtf.nearestRes <= 125, `Former pivot low near 118.5 should act as polarity resistance, got ${mtf.nearestRes}`);
});

test('Paket B (B6): buildTradePlan enforces lowRr1 threshold at 1.05', () => {
    const bars = Array.from({ length: 45 }, (_, i) => ({
        time: 1000 + i * 86400,
        open: 100, high: 102, low: 98, close: 100, volume: 10000
    }));
    const atrArr = Array(45).fill(2);
    // Kırılım 100'de, SL ≈ 97.2 (risk ≈ 2.8); initRes=104.3, initSup=100 -> h=4.3 -> tp1≈102.66 -> rr1≈0.95 (<1.05)
    const patNarrow = {
        u1: { idx: 10, price: 100 }, u2: { idx: 44, price: 100 },
        l1: { idx: 10, price: 96 }, l2: { idx: 44, price: 96 },
        initRes: 104.3, initSup: 100,
        breakoutDir: 'bull', breakoutIdx: 44
    };
    const planNarrow = buildTradePlan({ bars, pat: patNarrow, dir: 'bull', atrArr, lastAtr: 2, scaleMode: 'lin' });
    assert.ok(planNarrow && planNarrow.rr1 >= 0.85 && planNarrow.rr1 < 1.05, `Expected rr1 in [0.85,1.05), got ${planNarrow && planNarrow.rr1}`);
    assert.equal(planNarrow.lowRr1, true);
    assert.equal(planNarrow.lowRR, true);

    // Daha geniş hedef: initRes=107, initSup=100 -> rr1 > 1.05, rr2 > 1.50 -> lowRr1=false, lowRR=false
    const patWide = { ...patNarrow, initRes: 107, initSup: 100 };
    const planWide = buildTradePlan({ bars, pat: patWide, dir: 'bull', atrArr, lastAtr: 2, scaleMode: 'lin' });
    assert.ok(planWide && planWide.rr1 >= 1.05 && planWide.rr2 >= 1.50);
    assert.equal(planWide.lowRr1, false);
    assert.equal(planWide.lowRR, false);
});
