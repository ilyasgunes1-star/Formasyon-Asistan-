// S4 (docs/mantik-denetimi.md): daha önce eşitlenmiş cihazda açılışta bulut HER ALANDA kazanıyordu;
// çevrimdışı / oturum dışı / kapanmadan hemen önce yapılan ayar ve favori değişiklikleri siliniyordu.
// Çözüm: son eşitlenen bulut ayarları (taban) ile alan bazında üç yönlü birleştirme.
import test from 'node:test';
import assert from 'node:assert/strict';

import { mergeSettingsWithCloud, settingsFingerprint } from '../js/cloudSyncUtils.js';

const base = {
    favorites: ['AAPL', 'MSFT', 'NVDA'],
    workerUrl: 'https://w.example.dev',
    scaleMode: 'log',
    riskEquity: 10000,
    riskPct: 1,
    pivotN: 5,
    rsiPeriod: 14,
    opts: {},
    radarPrefs: { universe: 'nasdaq200', preset: 'ready', dirFilter: 'bull', sortBy: 'quality' }
};

test('S4: yerelde değişen alan yerelden, uzakta değişen alan buluttan gelir', () => {
    const local = { ...base, riskPct: 0.5, radarPrefs: { ...base.radarPrefs, sortBy: 'rr2' } };      // bu cihaz (çevrimdışı)
    const cloud = { ...base, pivotN: 7, radarPrefs: { ...base.radarPrefs, preset: 'all' } };        // öteki cihaz
    const res = mergeSettingsWithCloud(local, cloud, base);
    assert.equal(res.resolved.riskPct, 0.5);
    assert.equal(res.resolved.pivotN, 7);
    assert.equal(res.resolved.radarPrefs.sortBy, 'rr2');
    assert.equal(res.resolved.radarPrefs.preset, 'all');
    assert.equal(res.shouldPatchCloud, true, 'yerel değişiklik buluta yazılmalı');
});

test('S4: favorilerde iki tarafın ekleme ve silmeleri birleşir', () => {
    const local = { ...base, favorites: ['AAPL', 'NVDA', 'TSLA'] };   // MSFT silindi, TSLA eklendi
    const cloud = { ...base, favorites: ['AAPL', 'MSFT', 'NVDA', 'AMD'].filter(s => s !== 'NVDA') }; // NVDA silindi, AMD eklendi
    const res = mergeSettingsWithCloud(local, cloud, base);
    assert.deepEqual([...res.resolved.favorites].sort(), ['AAPL', 'AMD', 'TSLA']);
});

test('S4: yerelde değişiklik yoksa bulut kazanır ve yama gerekmez', () => {
    const cloud = { ...base, riskPct: 2, favorites: ['AAPL'] };
    const res = mergeSettingsWithCloud({ ...base }, cloud, base);
    assert.equal(res.resolved.riskPct, 2);
    assert.deepEqual(res.resolved.favorites, ['AAPL']);
    assert.equal(res.shouldPatchCloud, false);
    assert.equal(settingsFingerprint(res.resolved), settingsFingerprint(cloud));
});

test('S4: taban yoksa eski davranış (bulut kazanır) korunur', () => {
    const res = mergeSettingsWithCloud({ ...base, riskPct: 0.5 }, { ...base, riskPct: 2 });
    assert.equal(res.resolved.riskPct, 2);
});
