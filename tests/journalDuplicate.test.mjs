import test from 'node:test';
import assert from 'node:assert/strict';

import { findOpenDuplicateJournalEntry } from '../js/tradePlanAndBacktest.js';

const base = { symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', entry: 100, sl: 95, status: 'OPEN' };
const cand = { symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', entry: 100, sl: 95 };

test('aynı kurulumun açık kaydı varsa onu döndürür (OPEN ve TP1)', () => {
    assert.equal(findOpenDuplicateJournalEntry([base], cand), base);
    const tp1 = { ...base, status: 'TP1' };
    assert.equal(findOpenDuplicateJournalEntry([tp1], cand), tp1);
});

test('kapanmış kayıt (TP2/SL/CLOSED) yeniden takibe almayı engellemez', () => {
    for (const status of ['TP2', 'SL', 'CLOSED']) {
        assert.equal(findOpenDuplicateJournalEntry([{ ...base, status }], cand), null, status);
    }
});

test('farklı sembol, vade, yön, formasyon veya seviye farklı kurulumdur', () => {
    assert.equal(findOpenDuplicateJournalEntry([{ ...base, symbol: 'AMD' }], cand), null);
    assert.equal(findOpenDuplicateJournalEntry([{ ...base, tf: '4h' }], cand), null);
    assert.equal(findOpenDuplicateJournalEntry([{ ...base, dir: 'bear' }], cand), null);
    assert.equal(findOpenDuplicateJournalEntry([{ ...base, patName: 'Bayrak' }], cand), null);
    assert.equal(findOpenDuplicateJournalEntry([{ ...base, entry: 101 }], cand), null);
    assert.equal(findOpenDuplicateJournalEntry([{ ...base, sl: 94 }], cand), null);
});

test('küçük sayısal farklar (%0,1 içinde) ve büyük/küçük harf aynı kurulum sayılır', () => {
    assert.ok(findOpenDuplicateJournalEntry([{ ...base, symbol: 'nvda', entry: 100.05, sl: 95.04 }], cand));
    assert.equal(findOpenDuplicateJournalEntry([{ ...base, entry: 100.2 }], cand), null);
});

test('geçersiz girdilerde null döner', () => {
    assert.equal(findOpenDuplicateJournalEntry(null, cand), null);
    assert.equal(findOpenDuplicateJournalEntry([base], null), null);
    assert.equal(findOpenDuplicateJournalEntry([null, undefined], cand), null);
});
