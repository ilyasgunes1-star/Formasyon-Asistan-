// F1 (docs/mantik-denetimi.md): bekleyen tetik planında senaryo önce girişe temas etmeli
import test from 'node:test';
import assert from 'node:assert/strict';
import { runScenarioSimulation } from '../js/forecastEngine.js';

function makeBars(n = 300) {
    let seed = 12345;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const bars = [];
    let p = 100;
    for (let i = 0; i < n; i++) {
        const r = (rnd() - 0.5) * 0.04;
        const o = p;
        p = p * Math.exp(r);
        bars.push({ time: 1_600_000_000 + i * 86400, open: o, high: Math.max(o, p) * 1.006, low: Math.min(o, p) * 0.994, close: p, volume: 1000 });
    }
    return bars;
}

function sim(plan) {
    const bars = makeBars();
    const logRets = bars.map((b, i) => (i ? Math.log(b.close / bars[i - 1].close) : 0));
    const lastClose = bars[bars.length - 1].close;
    return runScenarioSimulation({
        bars, logRets, lastClose, lastAtr: lastClose * 0.02, dailyDrift: 0,
        squeeze: null, volProfile: null, mtfData: null, marketStructure: null,
        plan: { ...plan, entry: lastClose * plan.entryMul, sl: lastClose * plan.slMul, tp1: lastClose * plan.tp1Mul, tp2: lastClose * plan.tp2Mul },
        simCount: 500, maxH: 20
    });
}

test('F1: tetik fiyatın %5 üstünde, SL %3 altında — tetiklenmeden stopa inen senaryolar SL sayılmaz', () => {
    const base = { dir: 'bull', entryMul: 1.05, slMul: 0.97, tp1Mul: 1.12, tp2Mul: 1.2 };
    const pending = sim({ ...base, hasBreakout: false }).planOutcomeByH[20];
    const legacy = sim({ ...base, hasBreakout: true }).planOutcomeByH[20]; // eski davranış: girişe bakmadan
    assert.ok(legacy.slPct >= 25, `eski SL% ${legacy.slPct}`);
    assert.ok(pending.slPct < legacy.slPct / 2, `bekleyen SL% ${pending.slPct} / eski ${legacy.slPct}`);
    assert.ok(pending.notFilledPct > 0, 'dolmayan senaryo yüzdesi raporlanır');
    assert.equal(pending.needsTrigger, true);
    assert.equal(pending.tp1Pct + pending.slPct + pending.neitherPct, 100);
});

test('F1: kırılmış planda davranış değişmez (notFilledPct 0)', () => {
    const r = sim({ dir: 'bull', entryMul: 1.0, slMul: 0.97, tp1Mul: 1.06, tp2Mul: 1.1, hasBreakout: true }).planOutcomeByH[10];
    assert.equal(r.notFilledPct, 0);
    assert.equal(r.needsTrigger, false);
});
