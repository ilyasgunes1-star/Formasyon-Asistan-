import test from 'node:test';
import assert from 'node:assert/strict';

import {
    MAX_FAVORITES,
    MAX_WORKER_URL_LEN,
    DEFAULT_OPTS,
    sanitizeSettingsPayload,
    stripExtendedSettings,
    settingsFingerprint,
    sanitizeJournalPayload,
    cloudDocToLocalJournal,
    buildJournalUpdatePatch,
    mergeJournalLists,
    mergeSettingsWithCloud,
    sanitizeSnapshotJson,
    parseSnapshotJson,
    mergeAuditLists,
    sanitizeAuditCloudPayload,
    parseAuditCloudPayload,
    auditFingerprint,
    mergeDrawingsMaps,
    sanitizeDrawingsCloudPayload,
    parseDrawingsCloudPayload,
    drawingsFingerprint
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

test('Cloud Sync v2: eski aiProvider ve forecastCone atılır, coachMetaJson, Self-Audit merge & Chart Drawings merge round-trip cleanly', () => {
    // 1. Extended settings + legacy fallback strip
    const clean = sanitizeSettingsPayload({
        favorites: ['NVDA'],
        aiProvider: 'gemini',
        opts: { forecastCone: false, trend: true }
    }, 'owner_uid_1');
    assert.equal('aiProvider' in clean, false, 'Yapay zeka sağlayıcı alanı artık senkronize edilmez');
    assert.equal('forecastCone' in clean.opts, false, 'Kaldırılan tahmin konisi seçeneği senkronize edilmez');
    assert.equal(clean.opts.trend, true);

    const legacy = stripExtendedSettings(clean);
    assert.equal('forecastCone' in legacy.opts, false);

    // 2. Journal coachMetaJson round-trip
    const jPayload = sanitizeJournalPayload({
        id: 'sig_coach_1',
        symbol: 'THYAO.IS',
        tf: '1d',
        dir: 'bull',
        patName: 'Yükselen Üçgen',
        candleName: 'Boğa Yutan',
        score: 84,
        entry: 300, sl: 288, tp1: 318, tp2: 336, lastPrice: 302,
        hasBreakout: true,
        retestConfirmed: true,
        entryStatusCode: 'entry_retest',
        forecastGrade: 'A',
        forecastAligned: true,
        forecastConflict: false,
        marketBucket: 'BIST'
    }, 'owner_uid_1');
    assert.ok(jPayload.coachMetaJson);
    const jBack = cloudDocToLocalJournal(jPayload);
    assert.equal(jBack.forecastGrade, 'A');
    assert.equal(jBack.forecastAligned, true);
    assert.equal(jBack.marketBucket, 'BIST');
    assert.equal(jBack.entryStatusCode, 'entry_retest');

    // 3. Self-Audit conflict-free merge (terminal status beats OPEN; both devices preserved)
    const localAudit = [
        { id: 'aud_1', symbol: 'NVDA', entry: 120, status: 'TP2', realizedR: 2.2, recordedAt: 3000, barsElapsed: 5 },
        { id: 'aud_local', symbol: 'THYAO.IS', entry: 310, status: 'OPEN', recordedAt: 4000, barsElapsed: 1 }
    ];
    const cloudAudit = [
        { id: 'aud_1', symbol: 'NVDA', entry: 120, status: 'OPEN', recordedAt: 3000, barsElapsed: 1 },
        { id: 'aud_cloud', symbol: 'BTCUSDT', entry: 95000, status: 'SL', realizedR: -1, recordedAt: 2000, barsElapsed: 4 }
    ];
    const mergedAudit = mergeAuditLists(localAudit, cloudAudit);
    assert.equal(mergedAudit.length, 3);
    assert.equal(mergedAudit.find(x => x.id === 'aud_1').status, 'TP2', 'Terminal TP2 must win over stale OPEN');
    assert.ok(mergedAudit.some(x => x.id === 'aud_local') && mergedAudit.some(x => x.id === 'aud_cloud'));

    const auditDoc = sanitizeAuditCloudPayload(mergedAudit, 'owner_uid_1');
    assert.equal(auditDoc.docKey, 'self_audit');
    assert.equal(auditDoc.itemCount, 3);
    const parsedAudit = parseAuditCloudPayload(auditDoc);
    assert.equal(parsedAudit.length, 3);
    assert.ok(auditFingerprint(parsedAudit).startsWith('3:'));

    // 4. Chart Drawings conflict-free merge & round-trip
    const localDraw = {
        NVDA: [{ id: 'd1', type: 'trend', p1: { time: 100, price: 110 }, p2: { time: 200, price: 120 } }],
        'THYAO.IS': [{ id: 'd2', type: 'hline', p1: { time: 100, price: 300 } }]
    };
    const cloudDraw = {
        NVDA: [{ id: 'd3', type: 'fib', p1: { time: 100, price: 100 }, p2: { time: 200, price: 130 } }],
        BTCUSDT: [{ id: 'd4', type: 'box', p1: { time: 100, price: 90000 }, p2: { time: 200, price: 95000 } }]
    };
    const mergedDraw = mergeDrawingsMaps(localDraw, cloudDraw);
    assert.equal(mergedDraw.NVDA.length, 2, 'Same-symbol drawings from both devices must merge without loss');
    assert.equal(mergedDraw['THYAO.IS'].length, 1);
    assert.equal(mergedDraw.BTCUSDT.length, 1);

    const drawDoc = sanitizeDrawingsCloudPayload(mergedDraw, 'owner_uid_1');
    assert.equal(drawDoc.docKey, 'drawings');
    assert.equal(drawDoc.itemCount, 4);
    const parsedDraw = parseDrawingsCloudPayload(drawDoc);
    assert.equal(parsedDraw.NVDA.length, 2);
    assert.ok(drawingsFingerprint(parsedDraw).includes('BTCUSDT'));
});

test('Cloud Sync: deleting all favorites on one device stays empty across devices (never resurrects local stale favorites)', () => {
    const localStale = {
        favorites: ['NVDA', 'AAPL', 'MSFT'],
        workerUrl: 'https://worker.example.workers.dev',
        scaleMode: 'log',
        riskEquity: 10000,
        riskPct: 1,
        pivotN: 5,
        rsiPeriod: 14,
        opts: { ...DEFAULT_OPTS }
    };
    const cloudCleared = {
        ...localStale,
        favorites: []
    };

    const res = mergeSettingsWithCloud(localStale, cloudCleared);
    assert.equal(res.shouldUploadInitial, false);
    assert.deepEqual(res.resolved.favorites, [], 'Cloud empty favorites [] must propagate instead of resurrecting stale local favorites');
    assert.equal(res.shouldPatchCloud, false);
});

test('Cloud Sync: authoritativeCloud prevents deleted tracked signals from resurrecting while still uploading offline-created newer entries', () => {
    const lastCloudSyncAt = 5000;
    const localOnPhone = [
        { id: 'sig_deleted_on_tablet', symbol: 'NVDA', status: 'OPEN', createdAt: 2000 },
        { id: 'sig_kept', symbol: 'AAPL', status: 'OPEN', createdAt: 3000 },
        { id: 'sig_created_offline_after_sync', symbol: 'MSFT', status: 'OPEN', createdAt: 7500 }
    ];
    const cloudAfterTabletDelete = [
        { id: 'sig_kept', symbol: 'AAPL', status: 'OPEN', createdAt: 3000 }
    ];

    const res = mergeJournalLists(localOnPhone, cloudAfterTabletDelete, 80, {
        authoritativeCloud: true,
        lastCloudSyncAt
    });
    assert.deepEqual(
        res.merged.map(x => x.id),
        ['sig_created_offline_after_sync', 'sig_kept'],
        'Deleted pre-sync signal must NOT resurrect'
    );
    assert.deepEqual(
        res.localOnlyToUpload.map(x => x.id),
        ['sig_created_offline_after_sync'],
        'Only genuinely newer offline-created signal may upload'
    );

    // When all signals were deleted on tablet, manual pull / re-open must result in empty list
    const resAllDeleted = mergeJournalLists(
        [{ id: 'sig_old_1', symbol: 'NVDA', status: 'OPEN', createdAt: 1000 }],
        [],
        80,
        { authoritativeCloud: true, lastCloudSyncAt: 5000 }
    );
    assert.equal(resAllDeleted.merged.length, 0);
    assert.equal(resAllDeleted.localOnlyToUpload.length, 0);
});


