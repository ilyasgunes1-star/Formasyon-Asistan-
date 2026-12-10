import test from 'node:test';
import assert from 'node:assert/strict';

import { buildOptionsContractPlan, calcHistoricalVolatility } from '../js/optionsPlanner.js?v=20261208b1';

function makeDailyBars(count = 260, startPrice = 100, startUnix = 1640995200) {
    // startUnix = 2022-01-01 00:00:00 UTC; advance by business days
    const bars = [];
    let t = startUnix;
    let p = startPrice;
    for (let i = 0; i < count; i++) {
        // skip Sat/Sun
        while (new Date(t * 1000).getUTCDay() === 0 || new Date(t * 1000).getUTCDay() === 6) {
            t += 86400;
        }
        const wave = Math.sin(i * 0.17) * 0.012 + 0.0012;
        const open = p;
        const close = Number((p * (1 + wave)).toFixed(2));
        const high = Number((Math.max(open, close) * 1.008).toFixed(2));
        const low = Number((Math.min(open, close) * 0.992).toFixed(2));
        bars.push({ time: t, open, high, low, close, volume: 1_500_000 + (i % 7) * 120_000 });
        p = close;
        t += 86400;
    }
    return bars;
}

test('Faz 5B (1): optionsPlanner flags earningsInsideDte, adds HV/IV note, exitPlan & 4h annualization', () => {
    const bars = makeDailyBars(120, 150);
    const baseInput = {
        symbol: 'NVDA',
        tf: '1d',
        bars,
        dir: 'bull',
        actionable: true,
        breakoutAge: 1,
        plan: { entry: 165, sl: 155, tp1: 185, tp2: 205, rr1: 2.0 },
        vixValue: 15.5,
        earningsDaysAway: 22
    };

    const opt = buildOptionsContractPlan(baseInput);
    assert.equal(opt.status, 'ready', `Expected ready status, got ${opt.status}`);
    assert.equal(opt.dteLabel, '30–45 DTE', '1D vade her zaman 30–45 DTE');
    assert.equal(opt.earningsInsideDte, true, 'earningsDaysAway=22 inside 30–45 DTE should set earningsInsideDte');
    assert.ok(opt.reasons.some(r => r.includes('Bilanço vade içinde')), 'reasons should warn about earnings inside DTE');
    assert.ok(opt.summary.includes('Bilanço vade içinde'), 'summary should warn about earnings inside DTE');
    assert.ok(opt.timeStopLabel.includes('bilanço öncesi'), 'timeStopLabel should include pre-earnings exit constraint');
    assert.ok(opt.exitPlan && opt.exitPlan.includes('21 DTE'), 'exitPlan should describe options Theta-protected exit');

    // Cheap HV/IV note check (via squeeze flag)
    const cheapOpt = buildOptionsContractPlan({
        ...baseInput,
        squeeze: { isSqueeze: true },
        vixValue: 14,
        earningsDaysAway: null
    });
    assert.equal(cheapOpt.pricingCode, 'cheap');
    assert.ok(cheapOpt.pricingDetail.includes('IV Rank') && cheapOpt.pricingDetail.includes('Bid-Ask'));

    // breakoutAge >= 3 clean label
    const agedOpt = buildOptionsContractPlan({
        ...baseInput,
        breakoutAge: 4,
        earningsDaysAway: null
    });
    assert.equal(agedOpt.strategy, 'GERİ ÇEKİLME / SPREAD');

    // 4h annualization factor: Math.sqrt(252 * 2) => hv20(4h) / hv20(1d) ≈ sqrt(2)
    const hv1d = calcHistoricalVolatility(bars, 20, '1d');
    const hv4h = calcHistoricalVolatility(bars, 20, '4h');
    const ratio = hv4h / hv1d;
    assert.ok(ratio > 1.38 && ratio < 1.45, `4h/1d HV ratio should be ~sqrt(2) (1.414), got ${ratio}`);
});
