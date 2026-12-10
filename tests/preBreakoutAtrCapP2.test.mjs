// P2 (docs/mantik-denetimi.md): kırılım öncesi ("Beklenen Tetik") planlarda 3,5×ATR risk tavanı sessizce aşılıyordu.
// Yapısal stop (sağ omuz/kulp altı) yapının içine çekilmez; tavanı aşınca plan wideRisk ile işaretlenir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcStructuralStopLoss } from '../js/tradePlanAndBacktest.js';

const bars = Array.from({ length: 30 }, (_, i) => ({ time: 1700000000 + i * 86400, open: 100, high: 101, low: 99, close: 100, volume: 1 }));

test('P2: TOBO sağ omuz altı stopu 3,5×ATR\'yi aşınca korunur ve wideRisk işaretlenir', () => {
    const pat = { conceptKey: 'inv_head_shoulders', chartShape: { kind: 'reversal' }, l2: { idx: 20, price: 80 }, initSup: 70 };
    const r = calcStructuralStopLoss({ bars, pat, dir: 'bull', entry: 100, refAtr: 2, hasBreakout: false, isLog: false });
    assert.ok(r.sl < 80, `stop yapının altında kalmalı: ${r.sl}`);
    assert.equal(r.slMeta.wideRisk, true);
});

test('P2: tavan içindeki stopta wideRisk yok; kırılım sonrası planda da işaret yok', () => {
    const pat = { conceptKey: 'inv_head_shoulders', chartShape: { kind: 'reversal' }, l2: { idx: 20, price: 96 }, initSup: 94 };
    const r = calcStructuralStopLoss({ bars, pat, dir: 'bull', entry: 100, refAtr: 2, hasBreakout: false, isLog: false });
    assert.equal(r.slMeta.wideRisk, false);
});

test('P2: ayı yönlü OBO sağ omuz üstü stopu da işaretlenir', () => {
    const pat = { conceptKey: 'head_shoulders', chartShape: { kind: 'reversal' }, u2: { idx: 20, price: 120 }, initRes: 130 };
    const r = calcStructuralStopLoss({ bars, pat, dir: 'bear', entry: 100, refAtr: 2, hasBreakout: false, isLog: false });
    assert.ok(r.sl > 120);
    assert.equal(r.slMeta.wideRisk, true);
});
