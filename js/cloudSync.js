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
    limit,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

import {
    OWNER_EMAIL,
    MAX_JOURNAL_ITEMS,
    sanitizeSettingsPayload,
    settingsFingerprint,
    sanitizeJournalPayload,
    cloudDocToLocalJournal,
    buildJournalUpdatePatch,
    mergeJournalLists,
    mergeSettingsWithCloud,
    sanitizeSignalId
} from './cloudSyncUtils.js';

export const OperationType = Object.freeze({
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write'
});

let app = null;
let db = null;
let auth = null;
let provider = null;
let currentUser = null;
let workspaceReady = false;
let initialized = false;
let configAvailable = false;

let unsubSettings = null;
let unsubJournal = null;
let settingsDebounceTimer = null;
let lastSyncedSettingsFp = '';
let cloudJournalCache = new Map();
let callbacks = null;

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
    if (unsubSettings) {
        try { unsubSettings(); } catch (e) {}
        unsubSettings = null;
    }
    if (unsubJournal) {
        try { unsubJournal(); } catch (e) {}
        unsubJournal = null;
    }
    if (settingsDebounceTimer) {
        clearTimeout(settingsDebounceTimer);
        settingsDebounceTimer = null;
    }
    workspaceReady = false;
    cloudJournalCache = new Map();
    lastSyncedSettingsFp = '';
}

function emitStatus(status, detail) {
    if (callbacks && typeof callbacks.onStatusChange === 'function') {
        callbacks.onStatusChange({
            status,
            detail: detail || '',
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

async function bootstrapAndAttachListeners(user) {
    const uid = user.uid;
    const userPath = `users/${uid}`;
    const journalPath = `users/${uid}/journal`;
    const userRef = doc(db, 'users', uid);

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
    const mergedSet = mergeSettingsWithCloud(localSettings, cloudSettings);

    if (mergedSet.shouldUploadInitial) {
        const clean = sanitizeSettingsPayload(mergedSet.resolved, uid);
        try {
            await setDoc(userRef, {
                ...clean,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
            lastSyncedSettingsFp = settingsFingerprint(clean);
        } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, userPath);
        }
    } else {
        lastSyncedSettingsFp = settingsFingerprint(mergedSet.resolved);
        if (callbacks && callbacks.applyCloudSettings) {
            callbacks.applyCloudSettings(mergedSet.resolved);
        }
        if (mergedSet.shouldPatchCloud) {
            const clean = sanitizeSettingsPayload(mergedSet.resolved, uid);
            try {
                await updateDoc(userRef, {
                    favorites: clean.favorites,
                    workerUrl: clean.workerUrl,
                    scaleMode: clean.scaleMode,
                    riskEquity: clean.riskEquity,
                    riskPct: clean.riskPct,
                    pivotN: clean.pivotN,
                    rsiPeriod: clean.rsiPeriod,
                    opts: clean.opts,
                    updatedAt: serverTimestamp()
                });
            } catch (err) {
                handleFirestoreError(err, OperationType.UPDATE, userPath);
            }
        }
    }

    workspaceReady = true;

    // 2. İlk girişte mevcut yerel Sinyal Günlüğü kayıtlarını bulutla birleştir
    const journalQuery = query(
        collection(db, 'users', uid, 'journal'),
        where('ownerId', '==', uid),
        limit(100)
    );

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
        handleFirestoreError(err, OperationType.LIST, journalPath);
    }

    const localJournal = callbacks && callbacks.getLocalJournal ? callbacks.getLocalJournal() : [];
    const { merged, localOnlyToUpload } = mergeJournalLists(localJournal, cloudJournalItems, MAX_JOURNAL_ITEMS);

    if (localOnlyToUpload.length) {
        for (const item of localOnlyToUpload) {
            const clean = sanitizeJournalPayload(item, uid);
            if (!clean) continue;
            const sigPath = `${journalPath}/${clean.id}`;
            try {
                await writeJournalDocWithFallback(uid, clean);
            } catch (err) {
                handleFirestoreError(err, OperationType.CREATE, sigPath);
            }
        }
    }

    if (callbacks && callbacks.applyCloudJournal) {
        callbacks.applyCloudJournal(merged);
    }

    // 3. Gerçek zamanlı dinleyiciler (yalnızca auth + parent doc hazır olduktan sonra)
    unsubSettings = onSnapshot(userRef, snap => {
        if (!snap.exists() || snap.metadata.hasPendingWrites) return;
        const data = snap.data();
        const fp = settingsFingerprint(data);
        if (fp === lastSyncedSettingsFp) return;
        lastSyncedSettingsFp = fp;
        if (callbacks && callbacks.applyCloudSettings) {
            callbacks.applyCloudSettings(data);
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
        nextList.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
        cloudJournalCache = nextMap;
        if (callbacks && callbacks.applyCloudJournal) {
            callbacks.applyCloudJournal(nextList.slice(0, MAX_JOURNAL_ITEMS));
        }
    }, err => {
        try {
            handleFirestoreError(err, OperationType.LIST, journalPath);
        } catch (e) {
            emitStatus('error', 'Bulut günlük dinleyicisi hatası');
        }
    });

    emitStatus('synced', 'Tüm cihazlarla senkron');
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
    cleanupListeners();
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

export function scheduleSettingsSync(localSettings) {
    if (!isCloudSynced()) return;
    const fp = settingsFingerprint(localSettings);
    if (!fp || fp === lastSyncedSettingsFp) return;

    if (settingsDebounceTimer) clearTimeout(settingsDebounceTimer);
    settingsDebounceTimer = setTimeout(async () => {
        if (!isCloudSynced()) return;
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
            await updateDoc(doc(db, 'users', uid), {
                favorites: clean.favorites,
                workerUrl: clean.workerUrl,
                scaleMode: clean.scaleMode,
                riskEquity: clean.riskEquity,
                riskPct: clean.riskPct,
                pivotN: clean.pivotN,
                rsiPeriod: clean.rsiPeriod,
                opts: clean.opts,
                updatedAt: serverTimestamp()
            });
            lastSyncedSettingsFp = nextFp;
        } catch (err) {
            try {
                handleFirestoreError(err, OperationType.UPDATE, userPath);
            } catch (e) {}
        }
    }, 1200);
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
        const msg = err && err.message ? err.message : String(err);
        if (clean.snapshotJson && (err?.code === 'permission-denied' || msg.includes('Missing or insufficient permissions'))) {
            const withoutSnap = { ...clean };
            delete withoutSnap.snapshotJson;
            await setDoc(ref, {
                ...withoutSnap,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
            cloudJournalCache.set(clean.id, cloudDocToLocalJournal(withoutSnap));
            return;
        }
        throw err;
    }
}

export async function syncJournalCreate(entry) {
    if (!isCloudSynced() || !entry) return;
    const uid = currentUser.uid;
    const clean = sanitizeJournalPayload(entry, uid);
    if (!clean) return;
    const sigPath = `users/${uid}/journal/${clean.id}`;
    try {
        await writeJournalDocWithFallback(uid, clean);
    } catch (err) {
        try {
            handleFirestoreError(err, OperationType.CREATE, sigPath);
        } catch (e) {}
    }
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
    try {
        await updateDoc(doc(db, 'users', uid, 'journal', cleanId), {
            ...patch,
            updatedAt: serverTimestamp()
        });
        cloudJournalCache.set(cleanId, { ...prev, ...patch });
    } catch (err) {
        try {
            handleFirestoreError(err, OperationType.UPDATE, sigPath);
        } catch (e) {}
    }
}

export async function syncJournalDelete(signalId) {
    if (!isCloudSynced() || !signalId) return;
    const uid = currentUser.uid;
    const cleanId = sanitizeSignalId(signalId);
    if (!cleanId) return;
    const sigPath = `users/${uid}/journal/${cleanId}`;
    try {
        await deleteDoc(doc(db, 'users', uid, 'journal', cleanId));
        cloudJournalCache.delete(cleanId);
    } catch (err) {
        try {
            handleFirestoreError(err, OperationType.DELETE, sigPath);
        } catch (e) {}
    }
}

export async function syncJournalDeleteMany(signalIds) {
    if (!isCloudSynced() || !Array.isArray(signalIds) || !signalIds.length) return;
    await Promise.all(signalIds.map(id => syncJournalDelete(id)));
}

export async function forcePullSync() {
    if (!currentUser || !db) return false;
    cleanupListeners();
    try {
        await bootstrapAndAttachListeners(currentUser);
        return true;
    } catch (err) {
        emitStatus('error', 'Yenileme başarısız');
        return false;
    }
}
