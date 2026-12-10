// F3 (docs/mantik-denetimi.md): Monte Carlo'da aynı mumda TP1 ve SL'ye değme artık hep SL sayılmaz;
// sıra mumun yönüne göre (yükselen: açılış → dip → tepe → kapanış, düşen: açılış → tepe → dip → kapanış)
import test from 'node:test';
import assert from 'node:assert/strict';
import { runScenarioSimulation, sameBarFirstEvent } from '../js/forecastEngine.js';

function makeBars(n = 300, amp = 0.04) {
    let seed = 777;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const bars = [];
    let p = 100;
    for (let i = 0; i < n; i++) {
        const r = (rnd() - 0.5) * amp;
        const o = p;
        p = p * Math.exp(r);
        bars.push({ time: 1_600_000_000 + i * 86400, open: o, high: Math.max(o, p) * (1 + amp / 2), low: Math.min(o, p) * (1 - amp / 2), close: p, volume: 1000 });
    }
    return bars;
}

function sim(dir, amp, dist) {
    const bars = makeBars(300, amp);
    const logRets = bars.map((b, i) => (i ? Math.log(b.close / bars[i - 1].close) : 0));
    const lastClose = bars[bars.length - 1].close;
    const up = dir === 'bull' ? 1 : -1;
    return runScenarioSimulation({
        bars, logRets, lastClose, lastAtr: lastClose * 0.03, dailyDrift: 0,
        squeeze: null, volProfile: null, mtfData: null, marketStructure: null,
        plan: { dir, hasBreakout: true, entry: lastClose, sl: lastClose * (1 - up * dist), tp1: lastClose * (1 + up * dist), tp2: lastClose * (1 + up * 2 * dist) },
        simCount: 2000, maxH: 20
    });
}

test('F3: aynı mum sırası mumun yönünden belirlenir', () => {
    assert.equal(sameBarFirstEvent('bull', 100, 101), 'sl');   // yükselen mum: önce dip
    assert.equal(sameBarFirstEvent('bull', 100, 99), 'tp1');   // düşen mum: önce tepe
    assert.equal(sameBarFirstEvent('bear', 100, 101), 'tp1');  // yükselen mum: önce dip (ayı hedefi)
    assert.equal(sameBarFirstEvent('bear', 100, 99), 'sl');    // düşen mum: önce tepe (ayı stopu)
});

test('F3: simetrik planda (SL ve TP1 eşit uzaklıkta, sıfır sürüklenme) SL yanlılığı yok', () => {
    for (const dir of ['bull', 'bear']) {
        // Seviyeler mum aralığına yakın: eski kural burada SL'yi ~%73'e, dar seviyede %100'e çıkarıyordu
        for (const [amp, dist] of [[0.04, 0.01], [0.08, 0.01]]) {
            const r = sim(dir, amp, dist).planOutcomeByH[20];
            const gap = Math.abs(r.slPct - r.tp1Pct);
            assert.ok(gap <= 10, `${dir} amp=${amp}: SL% ${r.slPct} / TP1% ${r.tp1Pct}`);
        }
    }
});
