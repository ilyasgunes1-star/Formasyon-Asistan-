// 4. tur portföy geri testi: PB2 (kapsanmayan işlemler), PB4 (aynı mumda çıkış/giriş), PB6 ("İleri Test" adı)
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBenchmarkRegimeTimeline, simulatePortfolioWalkForward, formatPortfolioReportMarkdown } from '../js/portfolioBacktest.js';

const DAY = 86400;
const T0 = 1600000000;

function trade(dayIdx, exitDayIdx, rVal = 1) {
    return { time: T0 + dayIdx * DAY, exitTime: T0 + exitDayIdx * DAY, dir: 'bull', outcome: rVal > 0 ? 'TP2' : 'SL', rVal, quality: 80 };
}

function benchBars(count, startIdx) {
    return Array.from({ length: count }, (_, i) => {
        const c = 100 + i * 0.1;
        return { time: T0 + (startIdx + i) * DAY, open: c, high: c + 1, low: c - 1, close: c, volume: 1 };
    });
}

test('PB2: endeks rejimi henüz oluşmamış (EMA50 yok) işlemler "kapsanmayan" olarak sayılır', () => {
    const timeline = buildBenchmarkRegimeTimeline(benchBars(120, 0));
    const entries = [{ symbol: 'AAA', benchSymbol: 'SPY', backtest: { allTrades: [trade(10, 12), trade(100, 102)] } }];
    const sim = simulatePortfolioWalkForward(entries, { regimeGate: 'ema50', benchmarkTimelines: { SPY: timeline } });
    assert.equal(sim.uncoveredByRegime, 1);
    assert.equal(sim.takenTrades, 2);
});

test('PB2: endeks verisi hiç yoksa rapor "SPY" demez, kalkanın uygulanmadığını yazar', () => {
    const entries = [{ symbol: 'AAA', benchSymbol: 'SPY', backtest: { allTrades: [trade(10, 12), trade(30, 32)] } }];
    const sim = simulatePortfolioWalkForward(entries, { regimeGate: 'flexible', benchmarkTimelines: {} });
    assert.equal(sim.uncoveredByRegime, 2);
    assert.equal(sim.regimeBenchmarkMissing, true);
    const md = formatPortfolioReportMarkdown(sim, {});
    assert.ok(!/Esnek Kalkan \(SPY/.test(md), 'endeks yokken SPY yazılmamalı');
    assert.match(md, /kalkan uygulanmadı/);
});

test('PB4: çıkış mumunda açılan işlem için yer açılmaz (mum içinde üst üste biner)', () => {
    const entries = [
        { symbol: 'AAA', backtest: { allTrades: [trade(0, 5)] } },
        { symbol: 'BBB', backtest: { allTrades: [trade(5, 8)] } }
    ];
    const sim = simulatePortfolioWalkForward(entries, { maxConcurrent: 1 });
    assert.equal(sim.takenTrades, 1);
    assert.equal(sim.skippedByCapacity, 1);
    const later = [
        { symbol: 'AAA', backtest: { allTrades: [trade(0, 5)] } },
        { symbol: 'BBB', backtest: { allTrades: [trade(6, 8)] } }
    ];
    assert.equal(simulatePortfolioWalkForward(later, { maxConcurrent: 1 }).takenTrades, 2);
});

test('PB6: portföy zaman bölmesi "İleri Test" diye sunulmaz', () => {
    const trades = Array.from({ length: 20 }, (_, i) => trade(i * 3, i * 3 + 2, i % 3 === 0 ? -1 : 2));
    const sim = simulatePortfolioWalkForward([{ symbol: 'AAA', backtest: { allTrades: trades } }], {});
    const st = sim.walkForward.stability;
    assert.ok(!/İleri Test/i.test(st.label + st.reason));
    const md = formatPortfolioReportMarkdown(sim, {});
    assert.ok(!/İleri Test/.test(md));
});

test('PB5: eşzamanlı pozisyonda risk girişteki bakiyeyle ölçülür; segment getirisi ana eğriyle aynı yöntem', () => {
    // A: 0→10 −1R, B: 1→3 +5R (A açıkken açılıp kapanıyor). Risk %10, başlangıç 10.000
    const entries = [
        { symbol: 'AAA', backtest: { allTrades: [trade(0, 10, -1)] } },
        { symbol: 'BBB', backtest: { allTrades: [trade(1, 3, 5)] } }
    ];
    const sim = simulatePortfolioWalkForward(entries, { riskPct: 10, maxConcurrent: 5, initialCapital: 10000 });
    // İkisi de 10.000 bakiyeyle açıldı: 10.000 + 5.000 − 1.000 = 14.000 (eski: 15.000 × 0,9 = 13.500)
    assert.equal(sim.finalEquity, 14000);
});
