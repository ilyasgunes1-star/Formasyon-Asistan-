import test from 'node:test';
import assert from 'node:assert/strict';

import { calcATR, calcHighProximity } from '../js/indicators.js';
import { calcSignalQualityModifiers, applySignalSafetyCaps } from '../js/patternEngine.js';
import { runMiniBacktest } from '../js/tradePlanAndBacktest.js';
import {
    OVERHEAD_SUPPLY_ZONE,
    isOverheadSupplyBreakout,
    isOverheadSupplyTimeframe
} from '../js/strategyConfig.js';
import { parseCliArgs } from '../scripts/archiveBenchmark.mjs';

function makeBars(seed, count = 1200) {
    let s = seed >>> 0;
    const rnd = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
    const bars = [];
    let px = 100;
    for (let i = 0; i < count; i++) {
        const r = Math.sin(i / 90) * 0.004 + (rnd() - 0.5) * 0.04;
        const open = px;
        const close = Math.max(1, px * (1 + r));
        const high = Math.max(open, close) * (1 + rnd() * 0.012);
        const low = Math.min(open, close) * (1 - rnd() * 0.012);
        bars.push({ time: 1500000000 + i * 86400, open, high, low, close, volume: 1e6 * (0.6 + rnd() * 1.2) });
        px = close;
    }
    return bars;
}

function flatBars(count, close = 100, high = 101) {
    return Array.from({ length: count }, (_, i) => ({
        time: 1500000000 + i * 86400, open: close, high, low: close - 1, close, volume: 1e6
    }));
}

const reversalPat = (conceptKey = 'double_bottom') => ({
    conceptKey,
    breakoutIdx: 299,
    chartShape: { kind: 'reversal', dir: 'bull' }
});
const continuationPat = { conceptKey: 'sym_triangle', breakoutIdx: 299 };
const prox = fromHighPct => ({ ready: true, highPrice: 100, fromHighPct });

test('Üst Arz (1): calcHighProximity zirveye yüzde uzaklığı nedensel olarak ölçer', () => {
    const bars = flatBars(300, 90, 91);
    bars[100].high = 120;
    // Sinyal barından SONRAKİ daha yüksek tepe hesaba katılmamalı (sıfır lookahead)
    bars[290].high = 500;
    const p = calcHighProximity(bars, 280, 252);
    assert.equal(p.ready, true);
    assert.equal(p.highPrice, 120);
    assert.ok(Math.abs(p.fromHighPct - (90 / 120 - 1) * 100) < 1e-9);

    // Zirve 252 barlık pencerenin dışına düşünce artık sayılmaz
    const far = calcHighProximity(bars, 289, 120);
    assert.equal(far.highPrice, 91);

    // Yarım pencereden az veri: hazır değil
    assert.equal(calcHighProximity(flatBars(100), 99, 252).ready, false);
    assert.equal(calcHighProximity([], -1).ready, false);
});

test('Üst Arz (2): kural yalnızca long dönüş/kanal kırılımında ve %3–15 bandında tetiklenir', () => {
    assert.equal(isOverheadSupplyBreakout({ pat: reversalPat(), dir: 'bull', highProximity: prox(-8) }), true);
    assert.equal(isOverheadSupplyBreakout({ pat: { conceptKey: 'horiz_channel', breakoutIdx: 1 }, dir: 'bull', highProximity: prox(-5) }), true);
    assert.equal(isOverheadSupplyBreakout({ pat: { conceptKey: 'asc_channel', breakoutIdx: 1 }, dir: 'bull', highProximity: prox(-14.9) }), true);

    // Bant dışı: zirveye yakın ve çok derinde tetiklenmez
    assert.equal(isOverheadSupplyBreakout({ pat: reversalPat(), dir: 'bull', highProximity: prox(-2.5) }), false);
    assert.equal(isOverheadSupplyBreakout({ pat: reversalPat(), dir: 'bull', highProximity: prox(-3) }), false);
    assert.equal(isOverheadSupplyBreakout({ pat: reversalPat(), dir: 'bull', highProximity: prox(-15.01) }), false);

    // Devam formasyonları, short yönü ve hazır olmayan veri muaf
    assert.equal(isOverheadSupplyBreakout({ pat: continuationPat, dir: 'bull', highProximity: prox(-8) }), false);
    assert.equal(isOverheadSupplyBreakout({ pat: reversalPat('double_top'), dir: 'bear', highProximity: prox(-8) }), false);
    assert.equal(isOverheadSupplyBreakout({ pat: reversalPat(), dir: 'bull', highProximity: { ready: false } }), false);
    assert.equal(isOverheadSupplyBreakout({ pat: reversalPat(), dir: 'bull', highProximity: null }), false);

    // Yalnızca doğrulanmış 1D zaman diliminde açık
    assert.equal(isOverheadSupplyTimeframe('1d'), true);
    assert.equal(isOverheadSupplyTimeframe('1D'), true);
    assert.equal(isOverheadSupplyTimeframe('1w'), false);
    assert.equal(isOverheadSupplyTimeframe('4h'), false);
    assert.equal(OVERHEAD_SUPPLY_ZONE.lookback, 252);
});

test('Üst Arz (3): canlı skor 66 ile tavanlanır, bayrak yoksa skor değişmez', () => {
    const pat = reversalPat();
    const withZone = calcSignalQualityModifiers({ pat, dir: 'bull', highProximity: prox(-8.44) });
    assert.equal(withZone.overheadSupplyZone, true);
    assert.equal(withZone.fromHighPct, -8.44);
    // Puan değiştiricisi eklemez; etkisi yalnızca tavandır
    const without = calcSignalQualityModifiers({ pat, dir: 'bull' });
    assert.equal(without.overheadSupplyZone, false);
    assert.equal(without.fromHighPct, null);
    assert.equal(withZone.totalMod, without.totalMod);

    const capped = applySignalSafetyCaps({ rawScore: 82, pat, qualMods: withZone });
    assert.equal(capped.totalScore, 66);
    assert.ok(capped.capCodes.includes('OVERHEAD_SUPPLY'));
    assert.ok(capped.capReasons.some(r => r.includes('Üst Arz Bölgesi') && r.includes('%8.4')));

    const free = applySignalSafetyCaps({ rawScore: 82, pat, qualMods: without });
    assert.equal(free.totalScore, 82);
    assert.ok(!free.capCodes.includes('OVERHEAD_SUPPLY'));

    // Zirveye yakın dönüş kırılımı serbest
    const nearHigh = calcSignalQualityModifiers({ pat, dir: 'bull', highProximity: prox(-1) });
    assert.equal(applySignalSafetyCaps({ rawScore: 82, pat, qualMods: nearHigh }).totalScore, 82);

    // Boş girdi yolu da alanı taşır
    assert.equal(calcSignalQualityModifiers({ pat: null, dir: null }).overheadSupplyZone, false);
});

test('Üst Arz (4): runMiniBacktest kalkanı yalnızca açıkken uygular ve önbellekte ayrı tutar', () => {
    const bars = makeBars(1);
    const atr = calcATR(bars, 14);
    const off = runMiniBacktest(bars, 4, atr, 'log', false, 0.0015, { maxLookback: 0 });
    const on = runMiniBacktest(bars, 4, atr, 'log', false, 0.0015, { maxLookback: 0, overheadSupplyGate: true });
    const offAgain = runMiniBacktest(bars, 4, atr, 'log', false, 0.0015, { maxLookback: 0 });

    assert.ok(on.total < off.total, `kalkan en az bir işlemi ayıklamalı (${off.total} → ${on.total})`);
    assert.equal(offAgain.total, off.total, 'önbellek kalkanlı sonucu kalkansız çağrıya döndürmemeli');

    // Kalkanlı koşumdaki her işlem kalkansız koşumda da vardır (yalnızca eleme yapar, yeni sinyal üretmez)
    const offTimes = new Set(off.allTrades.map(t => t.time));
    for (const tr of on.allTrades) {
        if (!offTimes.has(tr.time)) {
            // Elenen işlem 8 barlık aralık kuralı nedeniyle sonraki bir sinyale yer açmış olabilir
            assert.ok(off.allTrades.some(o => Math.abs(o.time - tr.time) <= 8 * 86400), 'beklenmeyen yeni işlem');
        }
    }
});

test('Üst Arz (5): benchmark CLI kalkanı varsayılan açık tutar, --no-overhead-supply ile kapatır', () => {
    assert.equal(parseCliArgs(['--dir', 'x']).overheadSupply, true);
    assert.equal(parseCliArgs(['--dir', 'x', '--no-overhead-supply']).overheadSupply, false);
});
