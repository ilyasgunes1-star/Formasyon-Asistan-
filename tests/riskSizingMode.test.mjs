// A1 (docs/mantik-denetimi.md): "Kasa" (equity) modunda pozisyon boyutu Bütçe modunda hesaplanıyordu
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calcPositionSizing, sizingModeOf } from '../js/tradePlanAndBacktest.js';

test('A1: kullanıcı modu sizingModeOf ile hesaplamaya geçer', () => {
    assert.equal(sizingModeOf('equity'), 'equity');
    assert.equal(sizingModeOf('budget'), 'budget');
    assert.equal(sizingModeOf(undefined), 'budget');
    const sz = calcPositionSizing({ equity: 10000, riskPct: 1, entry: 100, sl: 95, tp1: 110, tp2: 120, dir: 'bull', mode: sizingModeOf('equity') });
    assert.equal(sz.qty, 20);
    assert.equal(sz.riskAmount, 100);
});

test('A1: pozisyon kartı, rapor ve günlük kullanıcının modunu kullanır (sabit "budget" yok)', () => {
    for (const f of ['js/features/riskSizing.js', 'js/features/symbolReportCard.js', 'js/features/journal.js']) {
        const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
        assert.ok(!/mode:\s*'budget'/.test(src), f);
        assert.ok(/mode:\s*sizingModeOf\(state\.riskSizingMode\)/.test(src), f);
    }
});
