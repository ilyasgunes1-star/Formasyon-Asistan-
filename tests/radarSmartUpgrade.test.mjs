import test from 'node:test';
import assert from 'node:assert/strict';

import { buildRadarBatchChatPrompt } from '../js/radarUniverses.js';

const runner = activeStop => ({ method: 'Supertrend (10, 3)', ready: true, activeStop, aboveBreakeven: false, lockedR: 0 });

const mk = (symbol, { rr2 = 2.0, retest = false, extra = {} } = {}) => ({
    symbol,
    error: null,
    pat: { name: 'Yükselen Üçgen' },
    dir: 'bull',
    price: 100,
    hasBreakout: true,
    statusCode: 'entry_retest',
    retestConfirmed: retest,
    plan: { lowRR: false, rr1: 1.2, rr2, entry: 100, sl: 95, tp1: 106, tp2: 112, trailingRunner: runner(97.5) },
    ...extra
});

test('Radar Smart (4): batch chat prompt includes the Supertrend (10, 3) trailing stop for the remaining 50%', () => {
    const txt = buildRadarBatchChatPrompt([mk('NVDA')], { universeLabel: 'Nasdaq 100', timeframe: '1D' });
    assert.match(txt, /Supertrend 10, 3/);
    assert.match(txt, /NVDA/);
});
