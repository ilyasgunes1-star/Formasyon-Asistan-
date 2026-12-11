import test from 'node:test';
import assert from 'node:assert/strict';
import { TZ, formatClock, getSessionStatus } from '../js/session.js';

const at = iso => new Date(iso);
const durum = (m, iso) => getSessionStatus(m, at(iso)).durum;

test('ABD seansı yaz saatinde (EDT)', () => {
    assert.equal(durum('us', '2026-07-15T13:35:00Z'), 'acik');   // 09:35
    assert.equal(durum('us', '2026-07-15T13:25:00Z'), 'on');     // 09:25
    assert.equal(durum('us', '2026-07-15T13:30:00Z'), 'acik');   // 09:30 dahil
    assert.equal(durum('us', '2026-07-15T20:00:00Z'), 'sonra');  // 16:00
    assert.equal(durum('us', '2026-07-16T00:00:00Z'), 'kapali'); // 20:00
    assert.equal(durum('us', '2026-07-15T07:59:00Z'), 'kapali'); // 03:59
});

test('ABD seansı kış saatinde (EST)', () => {
    assert.equal(durum('us', '2026-12-16T14:35:00Z'), 'acik');
    assert.equal(durum('us', '2026-12-16T14:25:00Z'), 'on');
});

test('hafta sonu ABD ve BIST kapalı', () => {
    assert.equal(durum('us', '2026-12-12T15:00:00Z'), 'kapali');
    assert.equal(durum('bist', '2026-12-12T09:00:00Z'), 'kapali');
});

test('BIST seansı 10:00–18:00 İstanbul', () => {
    assert.equal(durum('bist', '2026-12-16T07:00:00Z'), 'acik');
    assert.equal(durum('bist', '2026-12-16T06:59:00Z'), 'kapali');
    assert.equal(durum('bist', '2026-12-16T15:00:00Z'), 'kapali');
});

test('kripto her zaman 7/24', () => {
    assert.deepEqual(getSessionStatus('crypto', at('2026-12-12T15:00:00Z')), { durum: 'surekli', etiket: '7/24' });
});

test('etiketler', () => {
    assert.equal(getSessionStatus('us', at('2026-07-15T13:35:00Z')).etiket, 'AÇIK');
    assert.equal(getSessionStatus('us', at('2026-07-15T13:25:00Z')).etiket, 'ÖN SEANS');
    assert.equal(getSessionStatus('us', at('2026-07-15T20:00:00Z')).etiket, 'SEANS SONRASI');
    assert.equal(getSessionStatus('bist', at('2026-12-12T09:00:00Z')).etiket, 'KAPALI');
});

test('saat biçimi', () => {
    assert.equal(formatClock(at('2026-12-16T14:35:07Z'), TZ.ny), '09:35:07');
    assert.equal(formatClock(at('2026-12-16T14:35:07Z'), TZ.ist), '17:35:07');
    assert.equal(formatClock(at('2026-12-16T05:00:00Z'), TZ.ny), '00:00:00');
});
