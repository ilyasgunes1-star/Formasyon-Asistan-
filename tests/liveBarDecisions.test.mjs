// A3 (docs/mantik-denetimi.md): kapanmamış son mum kesin kararlarda kullanılıyordu
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcATR } from '../js/indicators.js';
import { lineValAt, evaluateCandidate, detectCandleConfirm, applySignalSafetyCaps } from '../js/patternEngine.js';

// tests/signalQualityFixes.test.mjs "Quality Fix 5" senaryosu: 66. mum kırılım, 67. mum içeri sarkıyor
function scenario() {
    const baseTime = 1730000000;
    const bars = [];
    for (let i = 0; i < 30; i++) bars.push({ time: baseTime + i * 3600, open: 100, high: 101, low: 99, close: 100, volume: 100000 });
    const u1 = { idx: 33, price: 105 };
    const u2 = { idx: 60, price: 96 };
    const l1 = { idx: 36, price: 92 };
    const l2 = { idx: 62, price: 89 };
    for (let i = 30; i <= 65; i++) {
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const mid = (r + s) / 2;
        let high = mid + (r - s) * 0.28;
        let low = mid - (r - s) * 0.28;
        let open = mid;
        let close = mid;
        if (i === u1.idx || i === u2.idx) { high = r; close = r - 0.3; open = close - 0.2; }
        if (i === l1.idx || i === l2.idx) { low = s; close = s + 0.3; open = close + 0.2; }
        bars.push({ time: baseTime + i * 3600, open, high: Math.min(high, r), low: Math.max(low, s), close, volume: 100000 });
    }
    const r66 = lineValAt(u1, u2, 66, true);
    bars.push({ time: baseTime + 66 * 3600, open: r66 * 0.99, high: r66 * 1.03, low: r66 * 0.985, close: r66 * 1.025, volume: 220000 });
    const r67 = lineValAt(u1, u2, 67, true);
    bars.push({ time: baseTime + 67 * 3600, open: r67 * 1.01, high: r67 * 1.015, low: r67 * 0.96, close: r67 * 0.965, volume: 210000 });
    const piv = p => ({ ...p, time: bars[p.idx].time });
    return { bars, u1: piv(u1), u2: piv(u2), l1: piv(l1), l2: piv(l2) };
}

test('A3: canlı mumun içeri sarkması otomatik modda formasyonu silmez, yalnız uyarı', () => {
    const { bars, u1, u2, l1, l2 } = scenario();
    const atr = calcATR(bars, 14);
    assert.equal(evaluateCandidate(bars, u1, u2, l1, l2, false, atr, null, false, 'log'), null, 'kapanmış mumda eski davranış');
    const live = evaluateCandidate(bars, u1, u2, l1, l2, false, atr, null, true, 'log');
    assert.ok(live, 'canlı mumda formasyon korunur');
    assert.equal(live.breakoutDir, 'bull');
    assert.equal(live.liveSlipWarning, true);
});

test('A3: canlı mumdaki ters dönüş yalnız ön uyarı; 60 tavanı uygulanmaz', () => {
    const pat = { breakoutIdx: 66, breakoutDir: 'bull' };
    const warn = preliminary => ({ postBreakoutWarning: { name: 'Yutan Ayı', dir: 'bear', idx: 67, preliminary } });
    const fin = applySignalSafetyCaps({ rawScore: 80, pat, candle: warn(false) });
    assert.equal(fin.totalScore, 60);
    assert.ok(fin.capCodes.includes('COUNTER_CANDLE'));
    const live = applySignalSafetyCaps({ rawScore: 80, pat, candle: warn(true) });
    assert.equal(live.totalScore, 80);
    assert.ok(!live.capCodes.includes('COUNTER_CANDLE'));
});

test('A3: detectCandleConfirm canlı bayrağını uyarıya işler', () => {
    // Kırılım 66 (yükseliş), son mum 67: güçlü ayı yutan mumu
    const { bars } = scenario();
    const last = bars[67];
    const prev = bars[66];
    bars[67] = { ...last, open: prev.close * 1.004, high: prev.close * 1.006, low: prev.open * 0.985, close: prev.open * 0.99, volume: 400000 };
    const pat = { breakoutIdx: 66, breakoutDir: 'bull' };
    const c = detectCandleConfirm(bars, pat, true);
    assert.ok(c.postBreakoutWarning, 'senaryoda ters dönüş uyarısı oluşmalı');
    assert.equal(c.postBreakoutWarning.preliminary, true);
    assert.equal(detectCandleConfirm(bars, pat, false).postBreakoutWarning.preliminary, false);
});
