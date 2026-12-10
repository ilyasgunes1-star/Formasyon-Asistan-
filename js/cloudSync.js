// =====================================================================
// FIREBASE BULUT SENKRONİZASYON MODÜLÜ (DERLEMESİZ GITHUB PAGES UYUMLU)
// Resmi Firebase Modular Web SDK v11 CDN + firebase-applet-config.json
// =====================================================================

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
    getFirestore,
    doc,
    collection,
    query,
    where,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    runTransaction,
    serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

import {
    OWNER_EMAIL,
    MAX_JOURNAL_ITEMS,
    sanitizeSettingsPayload,
    stripExtendedSettings,
    settingsFingerprint,
    sanitizeJournalPayload,
    cloudDocToLocalJournal,
    buildJournalUpdatePatch,
    mergeJournalLists,
    mergePendingLocalJournal,
    mergeSettingsWithCloud,
    sanitizeSignalId,
    mergeAuditLists,
    threeWayMergeAudit,
    threeWayMergeDrawings,
    sanitizeAuditCloudPayload,
    parseAuditCloudPayload,
    parsePatternReportCloudPayload,
    auditFingerprint,
    mergeDrawingsMaps,
    sanitizeDrawingsCloudPayload,
    parseDrawingsCloudPayload,
    drawingsFingerprint
} from './cloudSyncUtils.js?v=20261210a3';
import {
    mergePatternReportStores,
    patternReportStoreFingerprint,
    isPatternReportStoreEmpty
} from './patternReportCard.js?v=20261210a3';

export const OperationType = Object.freeze({
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write'
});

const STORAGE_CLOUD_SYNC_META_KEY = 'fta_cloud_sync_meta_v1';
// Buluta yazılamamış günlük kayıtlarının kimlikleri (uid bazlı, kalıcı): birleştirme ve canlı
// dinleyici bunları "başka cihazda silinmiş" sayıp atmaz; açılışta yeniden yüklenir.
const STORAGE_PENDING_JOURNAL_KEY = 'fta_cloud_pending_journal_v1';
// Üç yönlü birleştirme tabanlarının kalıcı kopyası (uid bazlı): ayarlar (tam), öz-denetim (yalnız
// kimlikler), çizimler (tam). Açılışta "bulut her zaman kazanır" yerine birleştirme yapılabilsin (S4).
const STORAGE_SYNC_BASES_KEY = 'fta_cloud_sync_bases_v1';

let app = null;
let db = null;
let auth = null;
let provider = null;
let currentUser = null;
let workspaceReady = false;
let initialized = false;
let configAvailable = false;
let needsRulesUpgrade = false;
let lifecycleFlushBound = false;

let unsubSettings = null;
let unsubJournal = null;
let unsubAudit = null;
let unsubDrawings = null;
let settingsDebounceTimer = null;
let auditDebounceTimer = null;
let drawingsDebounceTimer = null;
let pendingSettingsPayload = null;
let pendingAuditRecords = null;
let pendingDrawingsMap = null;
const pendingOps = new Set();
const queuedJournalCreates = new Map();
const queuedJournalDeletes = new Set();
let lastSyncError = '';
let currentStatus = 'signed_out';
let currentDetail = '';
let lastSyncedSettingsFp = '';
let lastSyncedAuditFp = '';
let lastSyncedDrawingsFp = '';
// Üç yönlü birleştirme tabanı: bu cihazın son gördüğü/yazdığı bulut durumu (S3). null = bilinmiyor.
let auditBase = null;
let drawingsBase = null;
let settingsBase = null;

function readSyncBases(uid) {
    if (!uid) return {};
    try {
        const all = JSON.parse(localStorage.getItem(STORAGE_SYNC_BASES_KEY) || '{}');
        const mine = all && typeof all === 'object' ? all[uid] : null;
        return mine && typeof mine === 'object' ? mine : {};
    } catch (e) {
        return {};
    }
}

function persistSyncBase(field, value) {
    const uid = currentUser && currentUser.uid;
    if (!uid) return;
    try {
        const all = JSON.parse(localStorage.getItem(STORAGE_SYNC_BASES_KEY) || '{}') || {};
        const mine = all[uid] && typeof all[uid] === 'object' ? all[uid] : {};
        if (value === null || value === undefined) delete mine[field];
        else mine[field] = value;
        all[uid] = mine;
        localStorage.setItem(STORAGE_SYNC_BASES_KEY, JSON.stringify(all));
    } catch (e) { /* localStorage erişilemez / dolu olabilir: taban yalnız bellekte kalır */ }
}

function setAuditBase(records) {
    auditBase = Array.isArray(records) ? records : null;
    persistSyncBase('auditIds', auditBase ? auditBase.filter(r => r && r.id).map(r => String(r.id)) : null);
}

function setDrawingsBase(map) {
    drawingsBase = map && typeof map === 'object' ? map : null;
    persistSyncBase('drawings', drawingsBase);
}

function setSettingsBase(settings) {
    settingsBase = settings && typeof settings === 'object' ? JSON.parse(settingsFingerprint(settings)) : null;
    persistSyncBase('settings', settingsBase);
}

// Kalıcı kimlik listesinden üç yönlü birleştirme için taban kayıtları (yalnız kimlik kullanılır)
function auditBaseFromIds(ids) {
    return Array.isArray(ids) ? ids.map(id => ({ id: String(id), symbol: '_' })) : null;
}
let cloudJournalCache = new Map();
let callbacks = null;

function formatCloudErrShort(err) {
    const code = err && err.code ? String(err.code) : '';
    const msg = err && err.message ? String(err.message) : String(err || 'Bilinmeyen hata');
    if (isPermDenied(err)) return 'Firestore yetki/kural reddi (permission-denied)';
    if (code === 'unavailable' || msg.includes('offline') || msg.includes('Failed to fetch')) return 'İnternet bağlantısı yok (offline)';
    if (msg.includes('Quota exceeded') || code === 'resource-exhausted') return 'Günlük Firestore kotası doldu';
    return code ? `${code}: ${msg.slice(0, 90)}` : msg.slice(0, 110);
}

function trackPendingOp(promise) {
    pendingOps.add(promise);
    promise.finally(() => pendingOps.delete(promise));
    return promise;
}

function readPendingJournalStore() {
    try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_PENDING_JOURNAL_KEY) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
        return {};
    }
}

function getPendingJournalUploads(uid) {
    if (!uid) return [];
    const ids = readPendingJournalStore()[uid];
    return Array.isArray(ids) ? ids.map(String) : [];
}

function updatePendingJournalUploads(uid, addIds = [], removeIds = []) {
    if (!uid) return;
    try {
        const store = readPendingJournalStore();
        const set = new Set(Array.isArray(store[uid]) ? store[uid].map(String) : []);
        for (const id of addIds) if (id) set.add(String(id));
        for (const id of removeIds) if (id) set.delete(String(id));
        if (set.size) store[uid] = [...set].slice(-200);
        else delete store[uid];
        localStorage.setItem(STORAGE_PENDING_JOURNAL_KEY, JSON.stringify(store));
    } catch (e) { /* localStorage erişilemez olabilir */ }
}

function getDeviceSyncMeta(uid) {
    try {
        const raw = localStorage.getItem(STORAGE_CLOUD_SYNC_META_KEY);
        if (!raw) return { linked: false, lastSyncedAt: 0 };
        const parsed = JSON.parse(raw);
        if (parsed && parsed.uid === uid) {
            return {
                linked: true,
                lastSyncedAt: Number(parsed.lastSyncedAt) || 0
            };
        }
    } catch (e) {}
    return { linked: false, lastSyncedAt: 0 };
}

function markDeviceSynced(uid) {
    if (!uid) return;
    try {
        localStorage.setItem(STORAGE_CLOUD_SYNC_META_KEY, JSON.stringify({
            uid,
            lastSyncedAt: Date.now()
        }));
    } catch (e) {}
}

function clearDeviceSyncMeta() {
    try { localStorage.removeItem(STORAGE_CLOUD_SYNC_META_KEY); } catch (e) {}
}

function isPermDenied(err) {
    const msg = err && err.message ? err.message : String(err || '');
    return err?.code === 'permission-denied' || msg.includes('Missing or insufficient permissions');
}

function handleFirestoreError(error, operationType, path) {
    const errInfo = {
        error: error instanceof Error ? error.message : String(error),
        authInfo: {
            userId: auth && auth.currentUser ? auth.currentUser.uid : null,
            email: auth && auth.currentUser ? auth.currentUser.email : null,
            emailVerified: auth && auth.currentUser ? auth.currentUser.emailVerified : null,
            isAnonymous: auth && auth.currentUser ? auth.currentUser.isAnonymous : null,
            tenantId: auth && auth.currentUser ? auth.currentUser.tenantId : null,
            providerInfo: (auth && auth.currentUser && auth.currentUser.providerData
                ? auth.currentUser.providerData.map(p => ({
                    providerId: p.providerId,
                    email: p.email
                }))
                : [])
        },
        operationType,
        path
    };
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    throw new Error(JSON.stringify(errInfo));
}

function cleanupListeners() {
    for (const unsub of [unsubSettings, unsubJournal, unsubAudit, unsubDrawings]) {
        if (unsub) {
            try { unsub(); } catch (e) {}
        }
    }
    unsubSettings = null;
    unsubJournal = null;
    unsubAudit = null;
    unsubDrawings = null;
    if (settingsDebounceTimer) {
        clearTimeout(settingsDebounceTimer);
        settingsDebounceTimer = null;
    }
    if (auditDebounceTimer) {
        clearTimeout(auditDebounceTimer);
        auditDebounceTimer = null;
    }
    if (drawingsDebounceTimer) {
        clearTimeout(drawingsDebounceTimer);
        drawingsDebounceTimer = null;
    }
    pendingSettingsPayload = null;
    pendingAuditRecords = null;
    pendingDrawingsMap = null;
    workspaceReady = false;
    needsRulesUpgrade = false;
    cloudJournalCache = new Map();
    lastSyncedSettingsFp = '';
    lastSyncedAuditFp = '';
    lastSyncedDrawingsFp = '';
}

function emitStatus(status, detail) {
    currentStatus = status;
    currentDetail = detail || '';
    if (callbacks && typeof callbacks.onStatusChange === 'function') {
        callbacks.onStatusChange({
            status,
            detail: detail || '',
            needsRulesUpgrade,
            cloudJournalCount: cloudJournalCache.size,
            lastSyncError,
            user: currentUser ? {
                uid: currentUser.uid,
                email: currentUser.email || '',
                displayName: currentUser.displayName || '',
                photoURL: currentUser.photoURL || ''
            } : null,
            configAvailable
        });
    }
}

function emitCountsRefresh() {
    if (currentStatus === 'synced' || currentStatus === 'syncing') {
        emitStatus(currentStatus, currentDetail);
    }
}

async function writeSettingsUpdateWithFallback(userRef, clean) {
    const patch = {
        favorites: clean.favorites,
        workerUrl: clean.workerUrl,
        scaleMode: clean.scaleMode,
        riskEquity: clean.riskEquity,
        riskPct: clean.riskPct,
        pivotN: clean.pivotN,
        rsiPeriod: clean.rsiPeriod,
        opts: clean.opts,
        portfolioProfile: clean.portfolioProfile,
        hybridExit4h: clean.hybridExit4h,
        riskSizingMode: clean.riskSizingMode,
        forecastHorizon: clean.forecastHorizon,
        radarPrefs: clean.radarPrefs,
        portfolioBtCfg: clean.portfolioBtCfg,
        updatedAt: serverTimestamp()
    };
    try {
        await updateDoc(userRef, patch);
    } catch (err) {
        if (isPermDenied(err)) {
            needsRulesUpgrade = true;
            const leg = stripExtendedSettings(clean);
            await updateDoc(userRef, {
                favorites: leg.favorites,
                workerUrl: leg.workerUrl,
                scaleMode: leg.scaleMode,
                riskEquity: leg.riskEquity,
                riskPct: leg.riskPct,
                pivotN: leg.pivotN,
                rsiPeriod: leg.rsiPeriod,
                opts: leg.opts,
                updatedAt: serverTimestamp()
            });
            return;
        }
        throw err;
    }
}

async function bootstrapAndAttachListeners(user, { isManualPull = false } = {}) {
    const uid = user.uid;
    const userPath = `users/${uid}`;
    const journalPath = `users/${uid}/journal`;
    const userRef = doc(db, 'users', uid);
    const syncMeta = getDeviceSyncMeta(uid);
    const authoritativeCloud = Boolean(isManualPull || syncMeta.linked);

    emitStatus('syncing', 'Bulut verileri eşitleniyor...');

    // 1. Master Workspace doc (/users/{uid}) okuma / ilk oluşturma
    let cloudSettings = null;
    try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
            cloudSettings = snap.data();
        }
    } catch (err) {
        handleFirestoreError(err, OperationType.GET, userPath);
    }

    const localSettings = callbacks && callbacks.getLocalSettings ? callbacks.getLocalSettings() : {};
    const persistedBases = readSyncBases(uid);
    // Kalıcı taban varsa ayarlar alan bazında üç yönlü birleştirilir (S4); yoksa bulut kazanır.
    settingsBase = persistedBases.settings && typeof persistedBases.settings === 'object' ? persistedBases.settings : null;
    const mergedSet = mergeSettingsWithCloud(localSettings, cloudSettings, settingsBase);

    if (mergedSet.shouldUploadInitial) {
        const clean = sanitizeSettingsPayload(mergedSet.resolved, uid);
        try {
            await setDoc(userRef, {
                ...clean,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
            lastSyncedSettingsFp = settingsFingerprint(clean);
            setSettingsBase(clean);
        } catch (err) {
            if (isPermDenied(err)) {
                needsRulesUpgrade = true;
                const leg = stripExtendedSettings(clean);
                await setDoc(userRef, {
                    ...leg,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp()
                });
                lastSyncedSettingsFp = settingsFingerprint(clean);
                setSettingsBase(clean);
            } else {
                handleFirestoreError(err, OperationType.CREATE, userPath);
            }
        }
    } else {
        lastSyncedSettingsFp = settingsFingerprint(mergedSet.resolved);
        setSettingsBase(cloudSettings);
        if (callbacks && callbacks.applyCloudSettings) {
            callbacks.applyCloudSettings(mergedSet.resolved);
        }
        if (mergedSet.shouldPatchCloud) {
            const clean = sanitizeSettingsPayload(mergedSet.resolved, uid);
            try {
                await writeSettingsUpdateWithFallback(userRef, clean);
                setSettingsBase(clean);
            } catch (err) {
                handleFirestoreError(err, OperationType.UPDATE, userPath);
            }
        }
    }

    workspaceReady = true;

    // 2. Sinyal Günlüğü eşitleme:
    // İlk kez bağlanan cihazda yerel kayıtlar buluta taşınır; önceden bağlanmış cihazda
    // bulut tek gerçek kaynaktır (başka cihazda silinen kayıtlar asla diriltilmez).
    // Sorguda limit YOK: Firestore sıralamasız sorguyu belge kimliğine göre artan döndürür ve
    // kimlikler zaman damgasıyla başladığından limit en ESKİ kayıtları getirirdi. Bulut,
    // MAX_JOURNAL_ITEMS sınırında budandığı için tüm koleksiyonu okumak küçük kalır.
    const journalQuery = query(
        collection(db, 'users', uid, 'journal'),
        where('ownerId', '==', uid)
    );

    // Açılış sırasında (workspaceReady olmadan önce) kuyruğa alınmış silme/eklemeleri önce uygula
    if (queuedJournalDeletes.size) {
        const delIds = [...queuedJournalDeletes];
        queuedJournalDeletes.clear();
        for (const id of delIds) {
            try {
                await deleteDoc(doc(db, 'users', uid, 'journal', id));
            } catch (err) {
                lastSyncError = `Silme hatası (${id}): ${formatCloudErrShort(err)}`;
            }
        }
    }
    if (queuedJournalCreates.size) {
        const pendingEntries = [...queuedJournalCreates.values()];
        queuedJournalCreates.clear();
        for (const entry of pendingEntries) {
            const clean = sanitizeJournalPayload(entry, uid);
            if (!clean) continue;
            try {
                await writeJournalDocWithFallback(uid, clean);
                updatePendingJournalUploads(uid, [], [clean.id]);
            } catch (err) {
                updatePendingJournalUploads(uid, [clean.id]);
                lastSyncError = `Kayıt hatası (${clean.symbol}): ${formatCloudErrShort(err)}`;
            }
        }
    }

    let cloudJournalItems = [];
    try {
        const jSnap = await getDocs(journalQuery);
        cloudJournalCache = new Map();
        jSnap.forEach(d => {
            const data = d.data();
            const localFmt = cloudDocToLocalJournal(data);
            if (localFmt) {
                cloudJournalItems.push(localFmt);
                cloudJournalCache.set(localFmt.id, localFmt);
            }
        });
    } catch (err) {
        lastSyncError = `Günlük okuma hatası: ${formatCloudErrShort(err)}`;
        handleFirestoreError(err, OperationType.LIST, journalPath);
    }

    const localJournal = callbacks && callbacks.getLocalJournal ? callbacks.getLocalJournal() : [];
    const { merged, localOnlyToUpload, localAheadToUpdate, cloudOverflowToDelete } = mergeJournalLists(
        localJournal,
        cloudJournalItems,
        MAX_JOURNAL_ITEMS,
        { authoritativeCloud, lastCloudSyncAt: syncMeta.lastSyncedAt, pendingUploadIds: getPendingJournalUploads(uid) }
    );

    // Sınırın dışında kalan eski bulut kayıtlarını buda (hiçbir cihazda görünmüyorlar)
    if (Array.isArray(cloudOverflowToDelete) && cloudOverflowToDelete.length) {
        for (const oldId of cloudOverflowToDelete) {
            try {
                await deleteDoc(doc(db, 'users', uid, 'journal', oldId));
                cloudJournalCache.delete(oldId);
            } catch (err) {
                console.warn('[CloudSync] journal prune skipped:', oldId, err);
            }
        }
    }

    if (localOnlyToUpload.length) {
        for (const item of localOnlyToUpload) {
            const clean = sanitizeJournalPayload(item, uid);
            if (!clean) continue;
            try {
                await writeJournalDocWithFallback(uid, clean);
                updatePendingJournalUploads(uid, [], [clean.id]);
            } catch (err) {
                updatePendingJournalUploads(uid, [clean.id]);
                lastSyncError = `Günlük yazma (${clean.symbol}): ${formatCloudErrShort(err)}`;
                console.warn('[CloudSync] journal upload skipped:', clean.id, err);
            }
        }
    }

    if (Array.isArray(localAheadToUpdate) && localAheadToUpdate.length) {
        for (const pair of localAheadToUpdate) {
            if (!pair || !pair.prev || !pair.next || !pair.next.id) continue;
            const patch = buildJournalUpdatePatch(pair.prev, pair.next);
            if (!patch) continue;
            const cleanId = sanitizeSignalId(pair.next.id);
            if (!cleanId) continue;
            try {
                await updateDoc(doc(db, 'users', uid, 'journal', cleanId), {
                    ...patch,
                    updatedAt: serverTimestamp()
                });
                cloudJournalCache.set(cleanId, { ...pair.prev, ...patch });
            } catch (err) {
                lastSyncError = `Günlük güncelleme: ${formatCloudErrShort(err)}`;
                console.warn('[CloudSync] journal update skipped:', cleanId, err);
            }
        }
    }

    if (callbacks && callbacks.applyCloudJournal) {
        callbacks.applyCloudJournal(merged);
    }

    // 3. Öz-Denetim Defteri & Grafik Çizimleri (/users/{uid}/appdata/{docKey})
    const auditRef = doc(db, 'users', uid, 'appdata', 'self_audit');
    const drawingsRef = doc(db, 'users', uid, 'appdata', 'drawings');
    let appDataSupported = true;
    const deferredAppdataUploads = { audit: false, drawings: false };

    try {
        const [aSnap, dSnap] = await Promise.all([getDoc(auditRef), getDoc(drawingsRef)]);
        const cloudAudit = aSnap.exists() ? parseAuditCloudPayload(aSnap.data()) : [];
        const cloudPatternReport = aSnap.exists() ? parsePatternReportCloudPayload(aSnap.data()) : null;
        const localAudit = callbacks && callbacks.getLocalAudit ? callbacks.getLocalAudit() : [];
        const localPatternReport = callbacks && callbacks.getLocalPatternReport ? callbacks.getLocalPatternReport() : null;

        // Kalıcı taban varsa kapanış/çevrimdışı değişiklikleri korumak için üç yönlü birleştir (S4)
        const persistedAuditBase = auditBaseFromIds(persistedBases.auditIds);
        const auditThreeWay = Boolean(authoritativeCloud && aSnap.exists() && persistedAuditBase);
        const resolvedAudit = auditThreeWay
            ? threeWayMergeAudit(persistedAuditBase, localAudit, cloudAudit)
            : (authoritativeCloud && aSnap.exists())
                ? cloudAudit
                : mergeAuditLists(localAudit, cloudAudit);
        const resolvedPatternReport = mergePatternReportStores(localPatternReport, cloudPatternReport);

        const cloudPrFp = patternReportStoreFingerprint(cloudPatternReport);
        const resolvedPrFp = patternReportStoreFingerprint(resolvedPatternReport);
        const cloudCombinedFp = auditFingerprint(cloudAudit, cloudPrFp);
        const resolvedCombinedFp = auditFingerprint(resolvedAudit, resolvedPrFp);

        // Üç yönlü durumda fark işlemli yazımla gönderilir (aşağıda); o yüzden "eşitlenen" = bulut
        lastSyncedAuditFp = auditThreeWay ? cloudCombinedFp : resolvedCombinedFp;
        if (auditThreeWay && auditFingerprint(resolvedAudit) !== auditFingerprint(cloudAudit)) {
            deferredAppdataUploads.audit = true;
        }
        if (callbacks && callbacks.applyCloudAudit) {
            callbacks.applyCloudAudit(resolvedAudit);
        }
        if (callbacks && callbacks.applyCloudPatternReport && !isPatternReportStoreEmpty(resolvedPatternReport)) {
            callbacks.applyCloudPatternReport(resolvedPatternReport);
        }
        const shouldUploadAuditEnvelope = (
            (!authoritativeCloud && resolvedAudit.length && auditFingerprint(resolvedAudit) !== auditFingerprint(cloudAudit)) ||
            (!isPatternReportStoreEmpty(resolvedPatternReport) && resolvedPrFp !== cloudPrFp)
        );
        setAuditBase(aSnap.exists() ? cloudAudit : null);
        if (shouldUploadAuditEnvelope && resolvedCombinedFp !== cloudCombinedFp) {
            const cleanAud = sanitizeAuditCloudPayload(resolvedAudit, uid, resolvedPatternReport);
            if (cleanAud) {
                await setDoc(auditRef, { ...cleanAud, updatedAt: serverTimestamp() });
                setAuditBase(resolvedAudit);
            }
        }

        const cloudDraw = dSnap.exists() ? parseDrawingsCloudPayload(dSnap.data()) : {};
        const localDraw = callbacks && callbacks.getLocalDrawings ? callbacks.getLocalDrawings() : {};
        const persistedDrawBase = persistedBases.drawings && typeof persistedBases.drawings === 'object'
            ? persistedBases.drawings
            : null;
        const drawThreeWay = Boolean(authoritativeCloud && dSnap.exists() && persistedDrawBase);
        const resolvedDraw = drawThreeWay
            ? threeWayMergeDrawings(persistedDrawBase, localDraw, cloudDraw)
            : (authoritativeCloud && dSnap.exists())
                ? cloudDraw
                : mergeDrawingsMaps(localDraw, cloudDraw);
        lastSyncedDrawingsFp = drawThreeWay ? drawingsFingerprint(cloudDraw) : drawingsFingerprint(resolvedDraw);
        if (drawThreeWay && drawingsFingerprint(resolvedDraw) !== drawingsFingerprint(cloudDraw)) {
            deferredAppdataUploads.drawings = true;
        }
        if (callbacks && callbacks.applyCloudDrawings) {
            callbacks.applyCloudDrawings(resolvedDraw);
        }
        setDrawingsBase(dSnap.exists() ? cloudDraw : null);
        if (!authoritativeCloud && Object.keys(resolvedDraw).length && drawingsFingerprint(resolvedDraw) !== drawingsFingerprint(cloudDraw)) {
            const cleanDraw = sanitizeDrawingsCloudPayload(resolvedDraw, uid);
            if (cleanDraw) {
                await setDoc(drawingsRef, { ...cleanDraw, updatedAt: serverTimestamp() });
                setDrawingsBase(resolvedDraw);
            }
        }
    } catch (err) {
        if (isPermDenied(err)) {
            appDataSupported = false;
            needsRulesUpgrade = true;
        }
    }

    markDeviceSynced(uid);

    // 4. Gerçek zamanlı dinleyiciler (yalnızca auth + parent doc hazır olduktan sonra)
    unsubSettings = onSnapshot(userRef, snap => {
        if (!snap.exists() || snap.metadata.hasPendingWrites) return;
        const data = snap.data();
        const fp = settingsFingerprint(data);
        if (fp === lastSyncedSettingsFp) return;
        lastSyncedSettingsFp = fp;
        markDeviceSynced(uid);
        // Bu cihazın henüz gönderilmemiş ayar değişikliklerini koruyarak uygula (S4)
        const localNow = callbacks && callbacks.getLocalSettings ? callbacks.getLocalSettings() : null;
        const mergedSettings = (settingsBase && localNow)
            ? mergeSettingsWithCloud(localNow, data, settingsBase).resolved
            : data;
        setSettingsBase(data);
        if (callbacks && callbacks.applyCloudSettings) {
            callbacks.applyCloudSettings(mergedSettings);
        }
        if (settingsFingerprint(mergedSettings) !== fp) {
            scheduleSettingsSync(mergedSettings);
        }
    }, err => {
        try {
            handleFirestoreError(err, OperationType.GET, userPath);
        } catch (e) {
            emitStatus('error', 'Bulut ayar dinleyicisi hatası');
        }
    });

    unsubJournal = onSnapshot(journalQuery, snap => {
        if (snap.metadata.hasPendingWrites) return;
        const nextList = [];
        const nextMap = new Map();
        snap.forEach(d => {
            const localFmt = cloudDocToLocalJournal(d.data());
            if (localFmt) {
                nextList.push(localFmt);
                nextMap.set(localFmt.id, localFmt);
            }
        });
        cloudJournalCache = nextMap;
        markDeviceSynced(uid);
        // Buluta henüz yazılamamış yerel kayıtları bulut listesiyle değiştirirken düşürme
        const localNow = callbacks && callbacks.getLocalJournal ? callbacks.getLocalJournal() : [];
        const { list: mergedLive, confirmedIds } = mergePendingLocalJournal(
            nextList,
            localNow,
            getPendingJournalUploads(uid),
            MAX_JOURNAL_ITEMS
        );
        if (confirmedIds.length) updatePendingJournalUploads(uid, [], confirmedIds);
        if (callbacks && callbacks.applyCloudJournal) {
            callbacks.applyCloudJournal(mergedLive);
        }
        emitCountsRefresh();
    }, err => {
        lastSyncError = `Canlı günlük dinleyici: ${formatCloudErrShort(err)}`;
        try {
            handleFirestoreError(err, OperationType.LIST, journalPath);
        } catch (e) {
            emitStatus('error', 'Bulut günlük dinleyicisi hatası');
        }
    });

    if (appDataSupported) {
        unsubAudit = onSnapshot(auditRef, snap => {
            if (!snap.exists() || snap.metadata.hasPendingWrites) return;
            const snapData = snap.data();
            const cloudAudit = parseAuditCloudPayload(snapData);
            const cloudPatternReport = parsePatternReportCloudPayload(snapData);
            const localPatternReport = callbacks && callbacks.getLocalPatternReport ? callbacks.getLocalPatternReport() : null;
            const mergedPatternReport = cloudPatternReport
                ? mergePatternReportStores(localPatternReport, cloudPatternReport)
                : localPatternReport;
            const prFp = patternReportStoreFingerprint(mergedPatternReport);
            const fp = auditFingerprint(cloudAudit, prFp);
            if (fp === lastSyncedAuditFp) return;
            lastSyncedAuditFp = fp;
            markDeviceSynced(uid);
            // Bu cihazın henüz yazılmamış değişikliklerini koruyarak uygula (S3)
            const localAuditNow = callbacks && callbacks.getLocalAudit ? callbacks.getLocalAudit() : [];
            const mergedAudit = threeWayMergeAudit(auditBase, localAuditNow, cloudAudit);
            setAuditBase(cloudAudit);
            if (callbacks && callbacks.applyCloudAudit) {
                callbacks.applyCloudAudit(mergedAudit);
            }
            if (auditFingerprint(mergedAudit) !== auditFingerprint(cloudAudit)) {
                scheduleAuditSync(mergedAudit);
            }
            if (cloudPatternReport && callbacks && callbacks.applyCloudPatternReport) {
                callbacks.applyCloudPatternReport(mergedPatternReport);
            }
        }, () => {});

        unsubDrawings = onSnapshot(drawingsRef, snap => {
            if (!snap.exists() || snap.metadata.hasPendingWrites) return;
            const cloudDraw = parseDrawingsCloudPayload(snap.data());
            const fp = drawingsFingerprint(cloudDraw);
            if (fp === lastSyncedDrawingsFp) return;
            lastSyncedDrawingsFp = fp;
            markDeviceSynced(uid);
            // Bu cihazın henüz yazılmamış çizim değişikliklerini koruyarak uygula (S3)
            const localDrawNow = callbacks && callbacks.getLocalDrawings ? callbacks.getLocalDrawings() : {};
            const mergedDraw = threeWayMergeDrawings(drawingsBase, localDrawNow, cloudDraw);
            setDrawingsBase(cloudDraw);
            if (callbacks && callbacks.applyCloudDrawings) {
                callbacks.applyCloudDrawings(mergedDraw);
            }
            if (drawingsFingerprint(mergedDraw) !== fp) {
                scheduleDrawingsSync(mergedDraw);
            }
        }, () => {});
    }

    // Açılışta üç yönlü birleştirmeyle ortaya çıkan yerel farkları işlemli yazımla gönder (S4)
    if (appDataSupported && deferredAppdataUploads.audit && callbacks && callbacks.getLocalAudit) {
        scheduleAuditSync(callbacks.getLocalAudit());
    }
    if (appDataSupported && deferredAppdataUploads.drawings && callbacks && callbacks.getLocalDrawings) {
        scheduleDrawingsSync(callbacks.getLocalDrawings());
    }

    emitStatus('synced', needsRulesUpgrade ? 'Eşitlendi (Öz-Denetim için kural güncellemesi bekleniyor)' : 'Tüm cihazlarla tam senkron');
}

export async function initCloudSync(cb) {
    callbacks = cb || {};
    if (initialized) return configAvailable;
    initialized = true;

    let firebaseConfig = null;
    try {
        const res = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        firebaseConfig = await res.json();
        if (!firebaseConfig || !firebaseConfig.apiKey || !firebaseConfig.projectId) {
            throw new Error('Eksik Firebase yapılandırması');
        }
        configAvailable = true;
    } catch (e) {
        configAvailable = false;
        emitStatus('offline', 'Yerel mod');
        return false;
    }

    try {
        app = initializeApp(firebaseConfig);
        db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
        auth = getAuth(app);
        provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
    } catch (e) {
        configAvailable = false;
        emitStatus('error', 'Firebase başlatılamadı');
        return false;
    }

    onAuthStateChanged(auth, async user => {
        cleanupListeners();
        currentUser = user || null;

        if (!user) {
            emitStatus('signed_out', 'Yerel mod');
            return;
        }

        // Hesap kilidi kontrolü (public GitHub repo koruması)
        const userEmail = String(user.email || '').toLowerCase();
        if (!user.emailVerified || userEmail !== OWNER_EMAIL.toLowerCase()) {
            emitStatus('unauthorized', `Bu bulut yalnızca ${OWNER_EMAIL} hesabına kilitlidir.`);
            if (callbacks && callbacks.onNotice) {
                callbacks.onNotice(`Bu bulut veritabanı yalnızca ${OWNER_EMAIL} hesabına kilitlidir. Yerel modda devam edebilirsiniz.`, 'warn');
            }
            try { await signOut(auth); } catch (e) {}
            return;
        }

        try {
            await bootstrapAndAttachListeners(user);
        } catch (err) {
            const msg = err && err.message ? err.message : String(err);
            const isQuota = msg.includes('Quota exceeded');
            emitStatus('error', isQuota ? 'Günlük bulut kotası doldu' : 'Bulut senkronizasyon hatası');
            if (callbacks && callbacks.onNotice) {
                callbacks.onNotice(
                    isQuota
                        ? 'Günlük ücretsiz Firestore kotası doldu; yarın (Pasifik gece yarısı) sıfırlanır. Yerel kayıt devam ediyor.'
                        : 'Bulut veritabanına erişilemedi; yerel modda çalışmaya devam ediliyor.',
                    'warn'
                );
            }
        }
    });

    if (!lifecycleFlushBound && typeof window !== 'undefined' && typeof document !== 'undefined') {
        lifecycleFlushBound = true;
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && isCloudSynced()) {
                flushPendingCloudSync().catch(() => {});
            }
        });
        window.addEventListener('pagehide', () => {
            if (isCloudSynced()) {
                flushPendingCloudSync().catch(() => {});
            }
        });
    }

    return true;
}

export async function signInWithGoogle() {
    if (!configAvailable || !auth || !provider) {
        if (callbacks && callbacks.onNotice) {
            callbacks.onNotice('Bulut yapılandırması (firebase-applet-config.json) bulunamadı.', 'err');
        }
        return false;
    }
    try {
        emitStatus('signing_in', 'Google girişi bekleniyor...');
        await signInWithPopup(auth, provider);
        return true;
    } catch (err) {
        const code = err && err.code ? err.code : '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
            emitStatus('signed_out', 'Yerel mod');
            return false;
        }
        if (code === 'auth/unauthorized-domain') {
            emitStatus('error', 'Alan adı yetkili değil');
            if (callbacks && callbacks.onNotice) {
                callbacks.onNotice(
                    `Bu alan adı (${window.location.hostname}) Firebase Authentication → Authorized Domains listesine eklenmeli.`,
                    'warn'
                );
            }
            return false;
        }
        if (code === 'auth/popup-blocked') {
            emitStatus('signed_out', 'Açılır pencere engellendi');
            if (callbacks && callbacks.onNotice) {
                callbacks.onNotice('Tarayıcı Google giriş penceresini engelledi; açılır pencereye izin verin.', 'warn');
            }
            return false;
        }
        emitStatus('error', 'Giriş başarısız');
        if (callbacks && callbacks.onNotice) {
            callbacks.onNotice('Google girişi tamamlanamadı. Lütfen tekrar deneyin.', 'err');
        }
        return false;
    }
}

export async function signOutCloud() {
    try { await flushPendingCloudSync(); } catch (e) {}
    cleanupListeners();
    clearDeviceSyncMeta();
    if (!auth) {
        emitStatus('signed_out', 'Yerel mod');
        return;
    }
    try {
        await signOut(auth);
    } catch (e) {}
    currentUser = null;
    emitStatus('signed_out', 'Yerel mod');
}

export function isCloudSynced() {
    return Boolean(currentUser && workspaceReady && db);
}

export function getCloudUser() {
    if (!currentUser) return null;
    return {
        uid: currentUser.uid,
        email: currentUser.email || '',
        displayName: currentUser.displayName || '',
        photoURL: currentUser.photoURL || ''
    };
}

async function commitSettingsSync(localSettings) {
    if (!isCloudSynced() || !localSettings) return;
    const uid = currentUser.uid;
    const userPath = `users/${uid}`;
    let clean;
    try {
        clean = sanitizeSettingsPayload(localSettings, uid);
    } catch (e) {
        return;
    }
    const nextFp = settingsFingerprint(clean);
    if (nextFp === lastSyncedSettingsFp) return;

    try {
        await writeSettingsUpdateWithFallback(doc(db, 'users', uid), clean);
        lastSyncedSettingsFp = nextFp;
        setSettingsBase(clean);
        markDeviceSynced(uid);
    } catch (err) {
        if (callbacks && callbacks.onNotice) {
            callbacks.onNotice('Bulut ayar kaydı başarısız oldu; internet bağlantınızı kontrol edip tekrar deneyin.', 'warn');
        }
        try {
            handleFirestoreError(err, OperationType.UPDATE, userPath);
        } catch (e) {}
    }
}

export function scheduleSettingsSync(localSettings) {
    if (!isCloudSynced()) return;
    const fp = settingsFingerprint(localSettings);
    if (!fp || fp === lastSyncedSettingsFp) return;

    pendingSettingsPayload = localSettings;
    if (settingsDebounceTimer) clearTimeout(settingsDebounceTimer);
    settingsDebounceTimer = setTimeout(() => {
        settingsDebounceTimer = null;
        const payload = pendingSettingsPayload;
        pendingSettingsPayload = null;
        if (payload) trackPendingOp(commitSettingsSync(payload));
    }, 300);
}

async function commitAuditSync(records, patternReportOverride = undefined) {
    if (!isCloudSynced() || needsRulesUpgrade) return;
    // Zamanlama anındaki kopya yerine güncel yerel durumu kullan: arada canlı dinleyici uzak
    // eklemeleri yerele uygulamış olabilir; eski kopya bunları "yerelde silinmiş" gösterirdi (S3).
    const latestLocal = callbacks && callbacks.getLocalAudit ? callbacks.getLocalAudit() : null;
    const safeRecords = Array.isArray(latestLocal) ? latestLocal : (Array.isArray(records) ? records : []);
    const patternReport = patternReportOverride !== undefined
        ? patternReportOverride
        : (callbacks && callbacks.getLocalPatternReport ? callbacks.getLocalPatternReport() : null);
    const uid = currentUser.uid;
    const localFp = auditFingerprint(safeRecords, patternReportStoreFingerprint(patternReport));
    if (localFp === lastSyncedAuditFp) return;
    const auditRef = doc(db, 'users', uid, 'appdata', 'self_audit');
    try {
        // Tüm belgeyi körlemesine ezmek yerine güncel bulut durumuyla üç yönlü birleştir (S3).
        // İşlem (transaction): okuma ile yazma arasında başka cihaz yazarsa işlem yeniden çalışır.
        const result = await runTransaction(db, async tx => {
            const remoteSnap = await tx.get(auditRef);
            const remoteAudit = remoteSnap.exists() ? parseAuditCloudPayload(remoteSnap.data()) : [];
            const remotePr = remoteSnap.exists() ? parsePatternReportCloudPayload(remoteSnap.data()) : null;
            const merged = threeWayMergeAudit(remoteSnap.exists() ? auditBase : null, safeRecords, remoteAudit);
            const mergedPrStore = remotePr ? mergePatternReportStores(patternReport, remotePr) : patternReport;
            const cleanPayload = sanitizeAuditCloudPayload(merged, uid, mergedPrStore);
            if (!cleanPayload) return null;
            const fp = auditFingerprint(merged, patternReportStoreFingerprint(mergedPrStore));
            const remoteFp = auditFingerprint(remoteAudit, patternReportStoreFingerprint(remotePr));
            if (!remoteSnap.exists() || fp !== remoteFp) {
                tx.set(auditRef, { ...cleanPayload, updatedAt: serverTimestamp() });
            }
            return { mergedRecords: merged, nextFp: fp };
        });
        if (!result) return;
        const { mergedRecords, nextFp } = result;
        lastSyncedAuditFp = nextFp;
        setAuditBase(mergedRecords);
        markDeviceSynced(uid);
        if (auditFingerprint(mergedRecords) !== auditFingerprint(safeRecords) && callbacks && callbacks.applyCloudAudit) {
            callbacks.applyCloudAudit(mergedRecords);
        }
    } catch (err) {
        if (isPermDenied(err)) {
            needsRulesUpgrade = true;
            emitStatus('synced', 'Eşitlendi (Öz-Denetim için kural güncellemesi bekleniyor)');
        }
    }
}

export function scheduleAuditSync(records) {
    if (!isCloudSynced() || needsRulesUpgrade) return;
    const pr = callbacks && callbacks.getLocalPatternReport ? callbacks.getLocalPatternReport() : null;
    const fp = auditFingerprint(records, patternReportStoreFingerprint(pr));
    if (fp === lastSyncedAuditFp) return;

    pendingAuditRecords = records;
    if (auditDebounceTimer) clearTimeout(auditDebounceTimer);
    auditDebounceTimer = setTimeout(() => {
        auditDebounceTimer = null;
        const payload = pendingAuditRecords;
        pendingAuditRecords = null;
        if (payload) trackPendingOp(commitAuditSync(payload));
    }, 800);
}

export function schedulePatternReportSync(patternReportStore) {
    if (!isCloudSynced() || needsRulesUpgrade) return;
    const recs = callbacks && callbacks.getLocalAudit ? callbacks.getLocalAudit() : [];
    const fp = auditFingerprint(recs, patternReportStoreFingerprint(patternReportStore));
    if (fp === lastSyncedAuditFp) return;

    pendingAuditRecords = recs;
    if (auditDebounceTimer) clearTimeout(auditDebounceTimer);
    auditDebounceTimer = setTimeout(() => {
        auditDebounceTimer = null;
        const payload = pendingAuditRecords;
        pendingAuditRecords = null;
        trackPendingOp(commitAuditSync(payload, patternReportStore));
    }, 600);
}

async function commitDrawingsSync(scheduledMap) {
    if (!isCloudSynced() || needsRulesUpgrade || !scheduledMap) return;
    // Güncel yerel çizimleri kullan (bkz. commitAuditSync notu)
    const latestDraw = callbacks && callbacks.getLocalDrawings ? callbacks.getLocalDrawings() : null;
    const drawingsMap = latestDraw && typeof latestDraw === 'object' ? latestDraw : scheduledMap;
    const uid = currentUser.uid;
    if (drawingsFingerprint(drawingsMap) === lastSyncedDrawingsFp) return;
    const drawingsRef = doc(db, 'users', uid, 'appdata', 'drawings');
    try {
        // Güncel bulut durumuyla üç yönlü birleştir; silinen çizimler dirilmez (S3).
        // İşlem (transaction): okuma ile yazma arasında başka cihaz yazarsa işlem yeniden çalışır.
        const result = await runTransaction(db, async tx => {
            const remoteSnap = await tx.get(drawingsRef);
            const remoteDraw = remoteSnap.exists() ? parseDrawingsCloudPayload(remoteSnap.data()) : {};
            const merged = threeWayMergeDrawings(remoteSnap.exists() ? drawingsBase : null, drawingsMap, remoteDraw);
            const cleanPayload = sanitizeDrawingsCloudPayload(merged, uid);
            if (!cleanPayload) return null;
            const fp = drawingsFingerprint(merged);
            if (!remoteSnap.exists() || fp !== drawingsFingerprint(remoteDraw)) {
                tx.set(drawingsRef, { ...cleanPayload, updatedAt: serverTimestamp() });
            }
            return { mergedDraw: merged, nextFp: fp };
        });
        if (!result) return;
        const { mergedDraw, nextFp } = result;
        lastSyncedDrawingsFp = nextFp;
        setDrawingsBase(mergedDraw);
        markDeviceSynced(uid);
        if (nextFp !== drawingsFingerprint(drawingsMap) && callbacks && callbacks.applyCloudDrawings) {
            callbacks.applyCloudDrawings(mergedDraw);
        }
    } catch (err) {
        if (isPermDenied(err)) {
            needsRulesUpgrade = true;
            emitStatus('synced', 'Eşitlendi (Çizimler için kural güncellemesi bekleniyor)');
        }
    }
}

export function scheduleDrawingsSync(drawingsMap) {
    if (!isCloudSynced() || needsRulesUpgrade) return;
    const fp = drawingsFingerprint(drawingsMap);
    if (fp === lastSyncedDrawingsFp) return;

    pendingDrawingsMap = drawingsMap;
    if (drawingsDebounceTimer) clearTimeout(drawingsDebounceTimer);
    drawingsDebounceTimer = setTimeout(() => {
        drawingsDebounceTimer = null;
        const payload = pendingDrawingsMap;
        pendingDrawingsMap = null;
        if (payload) trackPendingOp(commitDrawingsSync(payload));
    }, 600);
}

export async function flushPendingCloudSync() {
    if (!isCloudSynced()) return;
    const tasks = [];
    if (settingsDebounceTimer) {
        clearTimeout(settingsDebounceTimer);
        settingsDebounceTimer = null;
    }
    if (pendingSettingsPayload) {
        const payload = pendingSettingsPayload;
        pendingSettingsPayload = null;
        tasks.push(trackPendingOp(commitSettingsSync(payload)));
    }
    if (auditDebounceTimer) {
        clearTimeout(auditDebounceTimer);
        auditDebounceTimer = null;
    }
    if (pendingAuditRecords) {
        const payload = pendingAuditRecords;
        pendingAuditRecords = null;
        tasks.push(trackPendingOp(commitAuditSync(payload)));
    }
    if (drawingsDebounceTimer) {
        clearTimeout(drawingsDebounceTimer);
        drawingsDebounceTimer = null;
    }
    if (pendingDrawingsMap) {
        const payload = pendingDrawingsMap;
        pendingDrawingsMap = null;
        tasks.push(trackPendingOp(commitDrawingsSync(payload)));
    }
    const allOps = [...tasks, ...pendingOps];
    if (allOps.length) {
        await Promise.allSettled(allOps);
    }
}

async function writeJournalDocWithFallback(uid, clean) {
    const ref = doc(db, 'users', uid, 'journal', clean.id);
    try {
        await setDoc(ref, {
            ...clean,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        });
        cloudJournalCache.set(clean.id, cloudDocToLocalJournal(clean));
    } catch (err) {
        if ((clean.snapshotJson || clean.coachMetaJson) && isPermDenied(err)) {
            needsRulesUpgrade = true;
            const minimal = { ...clean };
            delete minimal.coachMetaJson;
            try {
                await setDoc(ref, {
                    ...minimal,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp()
                });
                cloudJournalCache.set(clean.id, cloudDocToLocalJournal(minimal));
                return;
            } catch (err2) {
                if (minimal.snapshotJson && isPermDenied(err2)) {
                    delete minimal.snapshotJson;
                    await setDoc(ref, {
                        ...minimal,
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    });
                    cloudJournalCache.set(clean.id, cloudDocToLocalJournal(minimal));
                    return;
                }
                throw err2;
            }
        }
        throw err;
    }
}

export async function syncJournalCreate(entry) {
    if (!entry) return;
    const rawId = sanitizeSignalId(entry.id);
    if (!isCloudSynced()) {
        if (rawId) {
            queuedJournalDeletes.delete(rawId);
            queuedJournalCreates.set(rawId, entry);
            // Sekme eşitleme bitmeden kapanırsa kayıt sonraki açılışta da yüklensin
            if (currentUser && currentUser.uid) updatePendingJournalUploads(currentUser.uid, [rawId]);
        }
        return;
    }
    const uid = currentUser.uid;
    const clean = sanitizeJournalPayload(entry, uid);
    if (!clean) {
        lastSyncError = `Geçersiz sinyal verisi (${entry.symbol || '?'})`;
        emitCountsRefresh();
        return;
    }
    const sigPath = `users/${uid}/journal/${clean.id}`;
    return trackPendingOp((async () => {
        try {
            await writeJournalDocWithFallback(uid, clean);
            updatePendingJournalUploads(uid, [], [clean.id]);
            lastSyncError = '';
            markDeviceSynced(uid);
            emitCountsRefresh();
        } catch (err) {
            updatePendingJournalUploads(uid, [clean.id]);
            lastSyncError = `Kayıt hatası (${clean.symbol}): ${formatCloudErrShort(err)}`;
            emitCountsRefresh();
            if (callbacks && callbacks.onNotice) {
                callbacks.onNotice(`Sinyal buluta kaydedilemedi: ${formatCloudErrShort(err)}`, 'warn');
            }
            try {
                handleFirestoreError(err, OperationType.CREATE, sigPath);
            } catch (e) {}
        }
    })());
}

export async function syncJournalUpdate(nextEntry) {
    if (!isCloudSynced() || !nextEntry || !nextEntry.id) return;
    const uid = currentUser.uid;
    const cleanId = sanitizeSignalId(nextEntry.id);
    if (!cleanId) return;
    const prev = cloudJournalCache.get(cleanId);
    if (!prev) return;

    const patch = buildJournalUpdatePatch(prev, nextEntry);
    if (!patch) return;

    const sigPath = `users/${uid}/journal/${cleanId}`;
    return trackPendingOp((async () => {
        try {
            await updateDoc(doc(db, 'users', uid, 'journal', cleanId), {
                ...patch,
                updatedAt: serverTimestamp()
            });
            cloudJournalCache.set(cleanId, { ...prev, ...patch });
            markDeviceSynced(uid);
        } catch (err) {
            try {
                handleFirestoreError(err, OperationType.UPDATE, sigPath);
            } catch (e) {}
        }
    })());
}

export async function syncJournalDelete(signalId) {
    if (!signalId) return;
    const cleanId = sanitizeSignalId(signalId);
    if (!cleanId) return;
    if (currentUser && currentUser.uid) updatePendingJournalUploads(currentUser.uid, [], [cleanId]);
    if (!isCloudSynced()) {
        queuedJournalCreates.delete(cleanId);
        queuedJournalDeletes.add(cleanId);
        return;
    }
    const uid = currentUser.uid;
    const sigPath = `users/${uid}/journal/${cleanId}`;
    return trackPendingOp((async () => {
        try {
            await deleteDoc(doc(db, 'users', uid, 'journal', cleanId));
            cloudJournalCache.delete(cleanId);
            lastSyncError = '';
            markDeviceSynced(uid);
            emitCountsRefresh();
        } catch (err) {
            lastSyncError = `Silme hatası: ${formatCloudErrShort(err)}`;
            emitCountsRefresh();
            if (callbacks && callbacks.onNotice) {
                callbacks.onNotice(`Sinyal buluttan silinemedi: ${formatCloudErrShort(err)}`, 'warn');
            }
            try {
                handleFirestoreError(err, OperationType.DELETE, sigPath);
            } catch (e) {}
        }
    })());
}

export async function syncJournalDeleteMany(signalIds) {
    if (!Array.isArray(signalIds) || !signalIds.length) return;
    await Promise.all(signalIds.map(id => syncJournalDelete(id)));
}

export async function forcePullSync() {
    if (!currentUser || !db) return false;
    // Önce bu cihazda az önce yapılan bekleyen silme/değişiklikleri buluta gönder!
    try {
        await flushPendingCloudSync();
    } catch (e) {}
    cleanupListeners();
    try {
        await bootstrapAndAttachListeners(currentUser, { isManualPull: true });
        return true;
    } catch (err) {
        lastSyncError = `Eşitleme hatası: ${formatCloudErrShort(err)}`;
        emitStatus('error', 'Yenileme başarısız');
        return false;
    }
}

/**
 * Bu cihazdaki mevcut Favori, Ayar ve Takibe Alınan Sinyal listesini
 * bulutun kesin durumu olarak yazar (fazla bulut kayıtlarını siler, eksikleri yükler).
 */
export async function forcePushLocalToCloud() {
    if (!isCloudSynced()) return { ok: false, error: 'Bulut oturumu aktif değil.' };
    const uid = currentUser.uid;
    emitStatus('syncing', 'Bu cihazın verileri buluta yazılıyor...');
    lastSyncError = '';
    try {
        await flushPendingCloudSync();

        // 1. Ayar & Favorileri kesin yaz
        const localSettings = callbacks && callbacks.getLocalSettings ? callbacks.getLocalSettings() : null;
        if (localSettings) {
            const cleanSet = sanitizeSettingsPayload(localSettings, uid);
            await writeSettingsUpdateWithFallback(doc(db, 'users', uid), cleanSet);
            lastSyncedSettingsFp = settingsFingerprint(cleanSet);
            setSettingsBase(cleanSet);
        }

        // 2. Takibe Alınan Sinyalleri (Journal) kesin eşitle
        const localJournal = callbacks && callbacks.getLocalJournal ? callbacks.getLocalJournal() : [];
        const localById = new Map();
        for (const item of localJournal) {
            const clean = sanitizeJournalPayload(item, uid);
            if (clean) localById.set(clean.id, clean);
        }

        const journalQuery = query(
            collection(db, 'users', uid, 'journal'),
            where('ownerId', '==', uid)
        );
        const jSnap = await getDocs(journalQuery);
        const existingCloudIds = new Set();
        jSnap.forEach(d => existingCloudIds.add(d.id));

        let uploaded = 0;
        let deleted = 0;
        let failed = 0;

        // Yerelde olmayan eski bulut sinyallerini sil
        for (const cid of existingCloudIds) {
            if (!localById.has(cid)) {
                try {
                    await deleteDoc(doc(db, 'users', uid, 'journal', cid));
                    cloudJournalCache.delete(cid);
                    deleted++;
                } catch (err) {
                    failed++;
                    lastSyncError = `Silme hatası: ${formatCloudErrShort(err)}`;
                }
            }
        }

        // Bulutta olmayan tüm yerel sinyalleri yükle
        for (const [id, clean] of localById.entries()) {
            if (!existingCloudIds.has(id)) {
                try {
                    await writeJournalDocWithFallback(uid, clean);
                    updatePendingJournalUploads(uid, [], [id]);
                    uploaded++;
                } catch (err) {
                    failed++;
                    lastSyncError = `Yükleme hatası (${clean.symbol}): ${formatCloudErrShort(err)}`;
                }
            }
        }

        // 3. Öz-Denetim + Tarihsel Formasyon Karnesi (appdata/self_audit)
        if (!needsRulesUpgrade) {
            try {
                const localAudit = callbacks && callbacks.getLocalAudit ? callbacks.getLocalAudit() : [];
                const localPatternReport = callbacks && callbacks.getLocalPatternReport ? callbacks.getLocalPatternReport() : null;
                const cleanAud = sanitizeAuditCloudPayload(localAudit, uid, localPatternReport);
                if (cleanAud) {
                    await setDoc(doc(db, 'users', uid, 'appdata', 'self_audit'), {
                        ...cleanAud,
                        updatedAt: serverTimestamp()
                    });
                    lastSyncedAuditFp = auditFingerprint(localAudit, patternReportStoreFingerprint(localPatternReport));
                    setAuditBase(localAudit);
                }
            } catch (err) {
                if (!isPermDenied(err)) {
                    lastSyncError = `Karne/Denetim yükleme: ${formatCloudErrShort(err)}`;
                }
            }
        }

        markDeviceSynced(uid);
        emitStatus('synced', needsRulesUpgrade ? 'Eşitlendi (Öz-Denetim için kural güncellemesi bekleniyor)' : 'Tüm cihazlarla tam senkron');
        return { ok: failed === 0, uploaded, deleted, failed, cloudCount: cloudJournalCache.size, error: lastSyncError };
    } catch (err) {
        lastSyncError = formatCloudErrShort(err);
        emitStatus('error', 'Buluta yazma hatası');
        return { ok: false, error: lastSyncError };
    }
}

