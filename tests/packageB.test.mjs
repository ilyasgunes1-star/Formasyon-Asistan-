import test from 'node:test';
import assert from 'node:assert/strict';

import {
    analyzeMtf,
    buildTradePlan,
    runMiniBacktest
} from '../js/tradePlanAndBacktest.js';
import { applySignalSafetyCaps } from '../js/patternEngine.js';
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

test('Paket B (B7): runMiniBacktest returns numeric earlyProtectNetR alongside netR and runnerNetR', () => {
    const shortBars = Array.from({ length: 30 }, (_, i) => ({
        time: 1000 + i * 86400, open: 100, high: 101, low: 99, close: 100, volume: 1000
    }));
    const shortBt = runMiniBacktest(shortBars, 4, calcATR(shortBars, 14));
    assert.equal(shortBt.earlyProtectNetR, 0);

    const longBars = Array.from({ length: 140 }, (_, i) => {
        const c = 100 + Math.sin(i / 6) * 4 + i * 0.1;
        return { time: 1000 + i * 86400, open: c, high: c + 1.5, low: c - 1.5, close: c, volume: 10000 };
    });
    const longBt = runMiniBacktest(longBars, 4, calcATR(longBars, 14));
    assert.equal(typeof longBt.earlyProtectNetR, 'number');
    assert.ok(Number.isFinite(longBt.earlyProtectNetR));
});

test('Paket B (Earnings): applySignalSafetyCaps caps score at 65 when earningsDaysAway <= 3', () => {
    const pat = { breakoutIdx: 40, breakoutDir: 'bull', isPreliminaryBreakout: false };
    const plan = { lowRR: false, lowRr1: false };

    const capped = applySignalSafetyCaps({ rawScore: 88, pat, plan, earningsDaysAway: 2 });
    assert.equal(capped.totalScore, 65);
    assert.equal(capped.scoreCapped, true);
    assert.ok(capped.capReasons.includes('Yaklaşan Bilanço Gap Riski'));

    // O3: pencere işlem günüyle (earningsPolicy.js); Pazartesiden 7 takvim günü = 5 işlem günü → tavan yok
    const realNow = Date.now;
    Date.now = () => Date.UTC(2026, 2, 9, 19, 0);
    try {
        const safe = applySignalSafetyCaps({ rawScore: 88, pat, plan, earningsDaysAway: 7 });
        assert.equal(safe.totalScore, 88);
        assert.equal(safe.scoreCapped, false);
    } finally {
        Date.now = realNow;
    }
});

test('Paket B (Audit Shadow & Breakdown): buildAuditRecord stores scoreBreakdown & 55-69 shadow without polluting 70+ KPIs', () => {
    const baseArgs = {
        symbol: 'AAPL',
        tf: '1d',
        signalBarTime: 10000,
        price: 100,
        pat: { name: 'Yükselen Üçgen', breakoutDir: 'bull', breakoutIdx: 50, isPreliminaryBreakout: false },
        candle: { found: true, name: 'Boğa Yutan' },
        plan: { dir: 'bull', entry: 100, sl: 95, tp1: 107.5, tp2: 115, rr1: 1.5, rr2: 3.0, lowRR: false, priceStatus: { code: 'entry_retest' } },
        adxLast: { adx: 26 },
        scoreBreakdown: { form: 34, candle: 16, rsi: 14, mtf: 0, bench: 0, impact: 0, qualTotal: -2 }
    };

    // allowShadow=false iken 62 puan kaydedilmez
    assert.equal(buildAuditRecord({ ...baseArgs, totalScore: 62, allowShadow: false }), null);

    // allowShadow=true iken 62 puan gölge olarak kaydedilir
    const shadowRec = buildAuditRecord({ ...baseArgs, totalScore: 62, allowShadow: true });
    assert.ok(shadowRec);
    assert.equal(shadowRec.isShadow, true);
    assert.equal(shadowRec.scoreBand, '55–69');
    assert.deepEqual(shadowRec.scoreBreakdown, { form: 34, candle: 16, rsi: 14, mtf: 0, bench: 0, impact: 0, qualTotal: -2 });

    // 78 puanlı normal kayıt
    const normalRec = buildAuditRecord({ ...baseArgs, symbol: 'NVDA', totalScore: 78, allowShadow: true });
    assert.ok(normalRec);
    assert.equal(normalRec.isShadow, false);

    // Raporda ana metrikler yalnızca 70+ kaydı sayar, Gölge Grup ayrı satırda görünür
    const rep = computeSelfAuditReport([
        { ...normalRec, status: 'TP2', realizedR: 2.2, runnerR: 2.6 },
        { ...shadowRec, status: 'SL', realizedR: -1.03, runnerR: -1.03 }
    ]);
    assert.equal(rep.closedCount, 1);
    assert.equal(rep.winRate, 100);
    assert.equal(rep.netR, 2.2);
    assert.equal(rep.shadowCount, 1);
    const shadowRow = rep.componentAudit.find(r => r.label.includes('Gölge Grup'));
    assert.ok(shadowRow && shadowRow.count === 1 && shadowRow.netR === -1.03);
});
