// A2 (docs/mantik-denetimi.md): kapanmış mum "canlı" sayılıyordu (seans kapanışı bilinmiyordu)
import test from 'node:test';
import assert from 'node:assert/strict';
import { isBarLive } from '../js/dataService.js';

const s = ms => Math.floor(ms / 1000);
// 2026-03-10 Salı. New York EDT (UTC−4): 09:30 ET = 13:30 UTC, 16:00 ET = 20:00 UTC
const DAY_OPEN = s(Date.UTC(2026, 2, 10, 13, 30));

test('A2: günlük mum seans içinde canlı, 16:00 ET sonrasında kapanmış', () => {
    assert.equal(isBarLive(DAY_OPEN, '1d', s(Date.UTC(2026, 2, 10, 18, 0))), true);   // 14:00 ET
    assert.equal(isBarLive(DAY_OPEN, '1d', s(Date.UTC(2026, 2, 10, 20, 5))), false);  // 16:05 ET
    assert.equal(isBarLive(DAY_OPEN, '1d', s(Date.UTC(2026, 2, 11, 2, 0))), false);   // 22:00 ET (eski kural: canlı)
    assert.equal(isBarLive(DAY_OPEN, '1d', s(Date.UTC(2026, 2, 11, 13, 0))), false);  // ertesi gün açılış öncesi
});

test('A2: yalnız tarih (00:00 UTC) damgalı günlük mum o günün mumu sayılır', () => {
    const d = s(Date.UTC(2026, 2, 10));
    assert.equal(isBarLive(d, '1d', s(Date.UTC(2026, 2, 10, 18, 0))), true);
    assert.equal(isBarLive(d, '1d', s(Date.UTC(2026, 2, 10, 21, 0))), false);
});

test('A2: haftalık mum Cuma 16:00 ET sonrasında (hafta sonu) kapanmış', () => {
    const wk = s(Date.UTC(2026, 2, 9, 13, 30)); // Pazartesi 09:30 ET
    assert.equal(isBarLive(wk, '1wk', s(Date.UTC(2026, 2, 12, 18, 0))), true);  // Perşembe
    assert.equal(isBarLive(wk, '1w', s(Date.UTC(2026, 2, 13, 19, 0))), true);   // Cuma 15:00 ET
    assert.equal(isBarLive(wk, '1w', s(Date.UTC(2026, 2, 13, 20, 30))), false); // Cuma 16:30 ET
    assert.equal(isBarLive(wk, '1w', s(Date.UTC(2026, 2, 14, 15, 0))), false);  // Cumartesi (eski kural: canlı)
    assert.equal(isBarLive(wk, '1w', s(Date.UTC(2026, 2, 16, 12, 0))), false);  // ertesi Pazartesi açılış öncesi
});

test('A2: 4 saatlik son seans mumu (13:30–16:00) kapanışta kapanır', () => {
    const b = s(Date.UTC(2026, 2, 10, 17, 30)); // 13:30 ET
    assert.equal(isBarLive(b, '4h', s(Date.UTC(2026, 2, 10, 19, 0))), true);   // 15:00 ET
    assert.equal(isBarLive(b, '4h', s(Date.UTC(2026, 2, 10, 20, 30))), false); // 16:30 ET (eski kural: 17:30'a kadar canlı)
    const morning = s(Date.UTC(2026, 2, 10, 13, 30));
    assert.equal(isBarLive(morning, '4h', s(Date.UTC(2026, 2, 10, 17, 35))), false); // süresi doldu
});

test('A2: kış saati (EST, UTC−5) de doğru', () => {
    const jan = s(Date.UTC(2026, 0, 13, 14, 30)); // 09:30 EST
    assert.equal(isBarLive(jan, '1d', s(Date.UTC(2026, 0, 13, 20, 30))), true);  // 15:30 EST
    assert.equal(isBarLive(jan, '1d', s(Date.UTC(2026, 0, 13, 21, 5))), false);  // 16:05 EST
});
