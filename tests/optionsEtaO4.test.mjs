// O4 (docs/mantik-denetimi.md): DTE süresi "en verimli vade"nin sansürlü medyanından değil, en uzun vadeden ölçülmeli
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOptionsContractPlan } from '../js/optionsPlanner.js';

function bars(count = 80) {
    const out = [];
    let px = 100;
    for (let i = 0; i < count; i++) {
        px *= 1 + Math.sin(i * 0.9) * 0.012;
        out.push({ time: 1700000000 + i * 86400, close: Number(px.toFixed(2)) });
    }
    return out;
}

const base = {
    symbol: 'NVDA', bars: bars(), tf: '1d', dir: 'bull', totalScore: 86, actionable: true, doubleConfirmed: true,
    breakoutAge: 0, plan: { entry: 130, sl: 123, tp1: 142, tp2: 155 }, earningsDaysAway: 40, vixValue: 15
};

test('O4: en verimli vade 5 olsa da TP1 20 mumda çoğunlukla görülmüyorsa uzun vade (45–60 DTE) seçilir', () => {
    const forecast = {
        bestHorizon: 5,
        horizons: {
            5: { planOutcome: { tp1Pct: 12, medianBarsToTp1: 4 } },
            20: { planOutcome: { tp1Pct: 38, medianBarsToTp1: 9, etaBarsAll: null, etaBeyondHorizon: true } }
        }
    };
    const opt = buildOptionsContractPlan({ ...base, forecast });
    assert.equal(opt.dteLabel, '45–60 DTE');
});

test('O4: TP1 senaryoların yarısından fazlasında 20 mum içinde görülüyorsa tüm senaryoların medyanı kullanılır', () => {
    const forecast = {
        bestHorizon: 5,
        horizons: {
            5: { planOutcome: { tp1Pct: 30, medianBarsToTp1: 4 } },
            20: { planOutcome: { tp1Pct: 70, medianBarsToTp1: 7, etaBarsAll: 9, etaBeyondHorizon: false } }
        }
    };
    const opt = buildOptionsContractPlan({ ...base, forecast });
    assert.equal(opt.dteLabel, '30–45 DTE');
    assert.equal(opt.etaBars, 9);
});
