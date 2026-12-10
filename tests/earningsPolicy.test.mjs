// O3 (docs/mantik-denetimi.md): bilanço eşikleri tek kaynakta; gap riski işlem günüyle
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    earningsTradingDays, isEarningsGapRisk, isEarningsWatch, isEarningsOptionsBlock,
    EARNINGS_GAP_RISK_TRADING_DAYS, EARNINGS_OPTIONS_BLOCK_DAYS
} from '../js/earningsPolicy.js';
import { applySignalSafetyCaps } from '../js/patternEngine.js';
import { buildImpactReport } from '../js/impactEngine.js';

// 2026-03-13 Cuma 15:00 NY; 2026-03-09 Pazartesi 15:00 NY
const FRI = Date.UTC(2026, 2, 13, 19, 0);
const MON = Date.UTC(2026, 2, 9, 19, 0);

test('O3: işlem günü sayımı hafta sonunu atlar', () => {
    assert.equal(earningsTradingDays(0, FRI), 0);
    assert.equal(earningsTradingDays(3, FRI), 1);   // Pazartesi
    assert.equal(earningsTradingDays(6, FRI), 4);   // Perşembe
    assert.equal(earningsTradingDays(4, MON), 4);   // Cuma
    assert.equal(earningsTradingDays(-1, MON), null);
});

test('O3: Cuma\'dan bakınca gelecek Perşembe (6 takvim günü = 4 işlem günü) gap riski sayılır', () => {
    assert.equal(EARNINGS_GAP_RISK_TRADING_DAYS, 4);
    assert.equal(isEarningsGapRisk(6, FRI), true);
    assert.equal(isEarningsGapRisk(7, FRI), false); // Cuma = 5 işlem günü
    assert.equal(isEarningsWatch(7, FRI), true);
    assert.equal(isEarningsGapRisk(4, MON), true);
    assert.equal(isEarningsGapRisk(7, MON), false); // sonraki Pazartesi = 5 işlem günü
});

test('O3: opsiyon kilidi takvim günüyle (vade DTE takvim günü)', () => {
    assert.equal(EARNINGS_OPTIONS_BLOCK_DAYS, 7);
    assert.equal(isEarningsOptionsBlock(7), true);
    assert.equal(isEarningsOptionsBlock(8), false);
});

test('O3: skor tavanı ve etki motoru aynı pencereyi kullanır', () => {
    const realNow = Date.now;
    Date.now = () => FRI;
    try {
        const capped = applySignalSafetyCaps({ rawScore: 80, pat: { name: 'x' }, earningsDaysAway: 6 });
        assert.equal(capped.totalScore, 65);
        const notCapped = applySignalSafetyCaps({ rawScore: 80, pat: { name: 'x' }, earningsDaysAway: 7 });
        assert.equal(notCapped.totalScore, 80);
        const rep = buildImpactReport({ symbol: 'AAPL', source: 'yahoo', dir: 'bull', hasPattern: true, bars: [], newsData: { status: 'ok', headlines: [], earningsDaysAway: 6, earningsStatus: 'ok' }, journal: [] });
        const f = rep.factors.find(x => x.id === 'earnings_risk');
        assert.equal(f.points, -3);
    } finally {
        Date.now = realNow;
    }
});

test('O3: eşikler modüllerde sabit sayı olarak tekrar yazılmıyor', () => {
    const read = f => fs.readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
    assert.ok(!/earningsDaysAway\s*<=\s*4\b/.test(read('patternEngine.js')));
    assert.ok(!/earningsDays\s*<=\s*5\b/.test(read('impactEngine.js')));
    assert.ok(!/earningsDaysAway\s*<=\s*7\b/.test(read('optionsPlanner.js')));
});
