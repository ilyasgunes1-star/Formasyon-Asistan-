// Denetim C notu: veri sonunda hâlâ açık olan işlem/koşucu son kapanıştan "kapanmış" sayılmaz, OPEN kalır
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateBreakoutTradeExits } from '../js/tradePlanAndBacktest.js';

const DAY = 86400;
function bar(i, o, h, l, c) { return { time: 1700000000 + i * DAY, open: o, high: h, low: l, close: c, volume: 1000 }; }
// Supertrend hep boğa, çizgi girişin altında: koşucu takip stopu girişte (100) kalır
function upTrend(n) { return { ready: true, dir: new Array(n).fill(1), line: new Array(n).fill(90) }; }
const plan = { dir: 'bull', entry: 100, sl: 95, tp1: 105, tp2: 120, feePct: 0 };

function withTail(tail) {
    const bars = [bar(0, 99, 100, 98, 99), bar(1, 100, 101, 99.5, 100.5), bar(2, 100.5, 106, 100.4, 105.5)];
    for (let i = 0; i < tail; i++) bars.push(bar(3 + i, 106, 108, 104, 107));
    return bars;
}

test('TP1 görüldü, veri 45 mumluk süre dolmadan bitti → işlem OPEN (TP1 sayılmaz)', () => {
    const bars = withTail(10);
    const r = simulateBreakoutTradeExits({ bars, entryIdx: 1, ...plan, stData: upTrend(bars.length) });
    assert.equal(r.outcome, 'OPEN');
});

test('TP2 vuruldu ama koşucu veri sonunda hâlâ açık → OPEN (son kapanıştan kapatılmaz)', () => {
    const bars = withTail(5);
    bars.push(bar(bars.length, 107, 121, 106, 120.5));
    for (let i = 0; i < 5; i++) bars.push(bar(bars.length, 120, 122, 119, 121));
    const r = simulateBreakoutTradeExits({ bars, entryIdx: 1, ...plan, stData: upTrend(bars.length) });
    assert.equal(r.outcome, 'OPEN');
});

test('Süre penceresi tamamen doluysa davranış değişmez (zaman stopuyla kapanır)', () => {
    const bars = withTail(70);
    const r = simulateBreakoutTradeExits({ bars, entryIdx: 1, ...plan, stData: upTrend(bars.length) });
    assert.equal(r.outcome, 'TP1');
    assert.equal(r.runnerExitIdx, 61);
});
