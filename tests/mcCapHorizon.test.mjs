// F2 (docs/mantik-denetimi.md): simülasyon stop-risk tavanı "en verimli vade"ye göre değil, plan için sabit vadede ölçülmeli
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyForecastSafetyCap, mcCapPlanOutcome, MC_STOP_RISK_HORIZON } from '../js/patternEngine.js';

const fc = (best) => ({
    ready: true,
    bestHorizon: best,
    horizons: {
        5: { horizon: 5, direction: 'bull', planOutcome: { tp1Pct: 20, slPct: 33 } },   // fark 13
        10: { horizon: 10, direction: 'bull', planOutcome: { tp1Pct: 25, slPct: 55 } }, // fark 30
        20: { horizon: 20, direction: 'bull', planOutcome: { tp1Pct: 30, slPct: 60 } }  // fark 30
    }
});

test('F2: tavan, en verimli vade hangisi olursa olsun aynı (sabit) vadede ölçülür', () => {
    assert.equal(MC_STOP_RISK_HORIZON, 20);
    assert.deepEqual(mcCapPlanOutcome(fc(5)), { tp1Pct: 30, slPct: 60 });
    const a = applyForecastSafetyCap({ totalScore: 80, dir: 'bull', forecast: fc(5), timeframe: '1d' });
    const b = applyForecastSafetyCap({ totalScore: 80, dir: 'bull', forecast: fc(10), timeframe: '1d' });
    assert.equal(a.mcStopRiskHigh, true);
    assert.equal(a.totalScore, 66);
    assert.equal(b.totalScore, a.totalScore);
});

test('F2: sabit vade yoksa en verimli vadeye düşer', () => {
    const f = fc(5);
    delete f.horizons[20];
    assert.deepEqual(mcCapPlanOutcome(f), { tp1Pct: 20, slPct: 33 });
    assert.deepEqual(mcCapPlanOutcome(null), { tp1Pct: null, slPct: null });
});
