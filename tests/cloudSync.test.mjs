import test from 'node:test';
import assert from 'node:assert/strict';

import {
    MAX_FAVORITES,
    MAX_WORKER_URL_LEN,
    DEFAULT_OPTS,
    sanitizeSettingsPayload,
    settingsFingerprint,
    sanitizeJournalPayload,
    cloudDocToLocalJournal,
    buildJournalUpdatePatch,
    mergeJournalLists,
    mergeSettingsWithCloud,
    sanitizeSnapshotJson,
    parseSnapshotJson
} from '../js/cloudSyncUtils.js';

test('Cloud Sync: sanitizeSettingsPayload enforces strict blueprint bounds and strips ghost keys', () => {
    const tooManyFavs = Array.from({ length: 85 }, (_, i) => `SYM${i}`);
    const dirty = {
        favorites: ['  btcusdt ', 'BTCUSDT', 'INVALID$SYM', ...tooManyFavs],
        workerUrl: 'https://my-worker.workers.dev/' + 'a'.repeat(400),
        scaleMode: 'exponential',
        riskEquity: -500,
        riskPct: 99,
        pivotN: 99,
        rsiPeriod: 2,
        opts: { trend: false, strictTouches: true, isAdmin: true },
        isAdmin: true,
        role: 'superadmin'
    };

    const clean = sanitizeSettingsPayload(dirty, 'user_123');
    assert.equal(clean.ownerId, 'user_123');
    assert.equal('isAdmin' in clean, false);
    assert.equal('role' in clean, false);
    assert.equal('isAdmin' in clean.opts, false);
    assert.equal(clean.favorites.length, MAX_FAVORITES);
    assert.equal(clean.favorites[0], 'BTCUSDT');
    assert.equal(clean.favorites.includes('INVALID$SYM'), false);
    assert.ok(clean.workerUrl.length <= MAX_WORKER_URL_LEN);
    assert.equal(clean.scaleMode, 'log');
    assert.equal(clean.riskEquity, 1);
    assert.equal(clean.riskPct, 25);
    assert.equal(clean.pivotN, 10);
    assert.equal(clean.rsiPeriod, 5);
    assert.equal(clean.opts.trend, false);
    assert.equal(clean.opts.strictTouches, true);
    assert.equal(clean.opts.mtf, DEFAULT_OPTS.mtf);

    // Reject javascript: or non-http worker URLs
    const badUrl = sanitizeSettingsPayload({ workerUrl: 'javascript:alert(1)' }, 'user_123');
    assert.equal(badUrl.workerUrl, '');
});

test('Cloud Sync: sanitizeJournalPayload validates numeric boundaries and rejects invalid signals', () => {
    const valid = sanitizeJournalPayload({
        id: '1700000000000_abcd',
        symbol: 'thyao.is',
        tf: '1d',
        dir: 'bull',
        patName: 'Yükselen Üçgen',
        candleName: 'Boğa Marubozu',
        score: 88,
        entry: 300,
        sl: 285,
        tp1: 325,
        tp2: 345,
        qty: 6.66,
        riskAmount: 100,
        status: 'TP1',
        hitTp1: false,
        lastPrice: 326,
        liveR: 1.73,
        realizedR: null,
        createdAt: 1700000000000,
        extraGhost: 'hack'
    }, 'owner_uid_1');

    assert.ok(valid);
    assert.equal(valid.symbol, 'THYAO.IS');
    assert.equal(valid.hitTp1, true, 'TP1 status must enforce hitTp1=true');
    assert.equal('extraGhost' in valid, false);
    assert.equal(valid.createdAtMs, 1700000000000);

    // Round-trip back to local journal format
    const localFmt = cloudDocToLocalJournal(valid);
    assert.equal(localFmt.id, valid.id);
    assert.equal(localFmt.createdAt, 1700000000000);

    // Reject invalid entry/sl prices
    const bad = sanitizeJournalPayload({ id: 'sig1', symbol: 'BTCUSDT', entry: 0, sl: 10, tp1: 20, tp2: 30, lastPrice: 15 }, 'owner_uid_1');
    assert.equal(bad, null);
});

test('Cloud Sync: buildJournalUpdatePatch enforces terminal lock, no regression, and skips no-op writes', () => {
    const baseOpen = {
        status: 'OPEN',
        hitTp1: false,
        lastPrice: 100,
        liveR: 0.25,
        realizedR: null
    };

    // No-op write skipped
    assert.equal(buildJournalUpdatePatch(baseOpen, { ...baseOpen, lastPrice: 100.01, liveR: 0.252 }), null);

    // Meaningful price/status change emits exact 5 allowed fields
    const patch = buildJournalUpdatePatch(baseOpen, {
        status: 'TP1',
        hitTp1: true,
        lastPrice: 112,
        liveR: 1.5,
        realizedR: null
    });
    assert.deepEqual(Object.keys(patch).sort(), ['hitTp1', 'lastPrice', 'liveR', 'realizedR', 'status']);
    assert.equal(patch.status, 'TP1');

    // Regression from TP1 -> OPEN blocked
    const tp1Entry = { ...baseOpen, status: 'TP1', hitTp1: true, lastPrice: 112, liveR: 1.5 };
    assert.equal(buildJournalUpdatePatch(tp1Entry, { ...tp1Entry, status: 'OPEN' }), null);

    // Terminal state lock: SL / TP2 / CLOSED cannot be updated
    assert.equal(buildJournalUpdatePatch({ ...baseOpen, status: 'SL' }, { ...baseOpen, status: 'TP2', lastPrice: 150 }), null);
    assert.equal(buildJournalUpdatePatch({ ...baseOpen, status: 'TP2' }, { ...baseOpen, status: 'TP2', lastPrice: 160 }), null);
    assert.equal(buildJournalUpdatePatch({ ...baseOpen, status: 'CLOSED' }, { ...baseOpen, status: 'OPEN', lastPrice: 105 }), null);
});

test('Cloud Sync: mergeJournalLists preserves local-only entries, prefers progressed status, and sorts newest-first', () => {
    const local = [
        { id: 'sig_local_only', symbol: 'NVDA', status: 'OPEN', createdAt: 3000 },
        { id: 'sig_shared', symbol: 'BTCUSDT', status: 'TP1', createdAt: 2000 }
    ];
    const cloud = [
        { id: 'sig_shared', symbol: 'BTCUSDT', status: 'OPEN', createdAt: 2000 },
        { id: 'sig_cloud_only', symbol: 'THYAO.IS', status: 'TP2', createdAt: 1000 }
    ];

    const { merged, localOnlyToUpload } = mergeJournalLists(local, cloud, 80);
    assert.equal(merged.length, 3);
    assert.deepEqual(merged.map(x => x.id), ['sig_local_only', 'sig_shared', 'sig_cloud_only']);
    assert.equal(merged[1].status, 'TP1', 'Higher-progress status must win on collision');
    assert.deepEqual(localOnlyToUpload.map(x => x.id), ['sig_local_only']);
});

test('Cloud Sync: mergeSettingsWithCloud uploads initial local settings and preserves workerUrl across devices', () => {
    const local = {
        favorites: ['BTCUSDT', 'THYAO.IS'],
        workerUrl: 'https://worker.example.workers.dev',
        scaleMode: 'log',
        riskEquity: 25000,
        riskPct: 1.5,
        pivotN: 6,
        rsiPeriod: 14,
        opts: { ...DEFAULT_OPTS, strictTouches: true }
    };

    const firstSignIn = mergeSettingsWithCloud(local, null);
    assert.equal(firstSignIn.shouldUploadInitial, true);
    assert.equal(firstSignIn.resolved.riskEquity, 25000);

    const cloud = {
        favorites: ['ETHUSDT', 'NVDA'],
        workerUrl: '',
        scaleMode: 'lin',
        riskEquity: 50000,
        riskPct: 2,
        pivotN: 5,
        rsiPeriod: 14,
        opts: { ...DEFAULT_OPTS }
    };

    const existingCloud = mergeSettingsWithCloud(local, cloud);
    assert.equal(existingCloud.shouldUploadInitial, false);
    assert.equal(existingCloud.shouldPatchCloud, true, 'Non-empty local workerUrl should patch empty cloud workerUrl');
    assert.deepEqual(existingCloud.resolved.favorites, ['ETHUSDT', 'NVDA']);
    assert.equal(existingCloud.resolved.workerUrl, 'https://worker.example.workers.dev');
    assert.equal(existingCloud.resolved.scaleMode, 'lin');
    assert.notEqual(settingsFingerprint(local), settingsFingerprint(existingCloud.resolved));
});

test('Cloud Sync: sanitizeSnapshotJson compacts chart snapshot and round-trips through journal payload', () => {
    const candles = Array.from({ length: 85 }, (_, i) => [100 + i * 0.1234567, 102 + i * 0.1, 99 + i * 0.1, 101 + i * 0.1]);
    const rawSnap = {
        isLog: true,
        candles,
        lines: [{ type: 'upper', pts: [[5, 105.123456], [84, 112.987654]] }],
        breakoutIdx: 82,
        meta: { patQuality: 90, uTouches: 3, lTouches: 2, isBreakout: true, candleVolRatio: 1.8, rr1: 1.5, rr2: 2.8 }
    };

    const str = sanitizeSnapshotJson(rawSnap);
    assert.ok(str && str.length <= 16000);
    const parsed = parseSnapshotJson(str);
    assert.ok(parsed);
    assert.equal(parsed.candles.length, 85);
    assert.equal(parsed.lines.length, 1);

    const payload = sanitizeJournalPayload({
        id: 'sig_snap_1',
        symbol: 'BTCUSDT',
        tf: '1d',
        dir: 'bull',
        patName: 'Yükselen Üçgen',
        candleName: 'Boğa Marubozu',
        score: 88,
        entry: 110,
        sl: 105,
        tp1: 118,
        tp2: 124,
        lastPrice: 111,
        snapshot: rawSnap
    }, 'owner_uid_1');
    assert.ok(payload.snapshotJson);

    const localBack = cloudDocToLocalJournal(payload);
    assert.ok(localBack.snapshot);
    assert.equal(localBack.snapshot.candles.length, 85);
    assert.equal(localBack.snapshot.meta.patQuality, 90);
});
