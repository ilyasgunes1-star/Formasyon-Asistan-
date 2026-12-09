// Haftalık (1W) grafikte Monte Carlo Stop-Risk tavanı uygulanmaz; risk bayrağı yine döner.
// Diğer zaman dilimlerinde tavan 66'da kalır.
import test from 'node:test';
import assert from 'node:assert/strict';

import { applyForecastSafetyCap, MC_STOP_RISK_CAP_EXEMPT_TFS } from '../js/patternEngine.js';

const HIGH_RISK = { totalScore: 85, rawScore: 85, dir: 'bull', forecastDir: 'neutral', forecastTp1Pct: 22, forecastSlPct: 44 };

test('MC Stop-Risk tavanı: 1W muaf, bayrak korunur', () => {
    assert.deepEqual([...MC_STOP_RISK_CAP_EXEMPT_TFS], ['1w']);
    const res = applyForecastSafetyCap({ ...HIGH_RISK, timeframe: '1w' });
    assert.equal(res.mcStopRiskHigh, true, 'risk bayrağı 1W\'de de bildirilmeli');
    assert.equal(res.totalScore, 85, '1W\'de skor 66 ile sınırlanmamalı');
    assert.equal(res.scoreCapped, false);
    assert.ok(!res.capCodes.includes('MC_HIGH_STOP_RISK'));
    assert.ok(!res.capReasons.includes('Yüksek Stop Riski (Simülasyon)'));
});

test('MC Stop-Risk tavanı: 1D, 4H ve zaman dilimi verilmezse 66 tavanı sürer', () => {
    for (const timeframe of ['1d', '4h', null, undefined]) {
        const res = applyForecastSafetyCap({ ...HIGH_RISK, timeframe });
        assert.equal(res.mcStopRiskHigh, true);
        assert.equal(res.totalScore, 66, `${timeframe} için tavan uygulanmalı`);
        assert.ok(res.capCodes.includes('MC_HIGH_STOP_RISK'));
    }
});

test('MC Stop-Risk tavanı: 1W muafiyeti diğer tavanları kaldırmaz', () => {
    const res = applyForecastSafetyCap({
        ...HIGH_RISK,
        totalScore: 64,
        scoreCapped: true,
        capReasons: ['Tükeniş'],
        capCodes: ['EXHAUSTION'],
        timeframe: '1w'
    });
    assert.equal(res.totalScore, 64);
    assert.equal(res.scoreCapped, true);
    assert.deepEqual(res.capCodes, ['EXHAUSTION']);
});
