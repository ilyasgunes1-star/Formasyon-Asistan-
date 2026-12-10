// Firestore güvenlik kuralları testleri (Firebase emülatöründe).
// Çalıştırma: cd tests/rules && npm ci && npm test
//
// Yazılan belgeler mümkün olduğunca uygulamanın kendi temizleyicileriyle (js/cloudSyncUtils.js)
// üretilir: böylece hem kuralların doğruluğu hem de uygulama ↔ kural uyumu birlikte test edilir.
import test, { before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
    doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where, serverTimestamp, Timestamp
} from 'firebase/firestore';
import {
    OWNER_EMAIL,
    DEFAULT_OPTS,
    sanitizeSettingsPayload,
    stripExtendedSettings,
    sanitizeJournalPayload,
    buildJournalUpdatePatch,
    sanitizeAuditCloudPayload,
    sanitizeDrawingsCloudPayload
} from '../../js/cloudSyncUtils.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER_UID = 'ownerUid123';
const OWNER_TOKEN = { email: OWNER_EMAIL, email_verified: true };

let env;

before(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-formasyon',
        firestore: { rules: fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8') }
    });
});
after(async () => { if (env) await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

const ownerDb = () => env.authenticatedContext(OWNER_UID, OWNER_TOKEN).firestore();
const dbAs = (uid, token) => env.authenticatedContext(uid, token).firestore();
const anonDb = () => env.unauthenticatedContext().firestore();

function appSettings(overrides = {}) {
    return sanitizeSettingsPayload({
        favorites: ['AAPL', 'THYAO.IS'],
        workerUrl: 'https://example.workers.dev',
        scaleMode: 'log',
        riskEquity: 25000,
        riskPct: 1,
        pivotN: 5,
        rsiPeriod: 14,
        opts: { ...DEFAULT_OPTS },
        ...overrides
    }, OWNER_UID);
}

function appJournal(overrides = {}) {
    return sanitizeJournalPayload({
        id: 'sig_1700000000000_ab12',
        symbol: 'AAPL', tf: '1d', dir: 'bull',
        patName: 'Yükselen Üçgen', candleName: 'Yutan Boğa', score: 78,
        entry: 100, sl: 95, tp1: 110, tp2: 117.5,
        qty: 10, riskAmount: 50, status: 'OPEN', hitTp1: false,
        lastPrice: 101, liveR: 0.2, realizedR: null, createdAtMs: 1700000000000,
        ...overrides
    }, OWNER_UID);
}

/** Kurallar devre dışıyken başlangıç verisi yazar (sunucu zaman damgaları sabit). */
async function seed(fn) {
    await env.withSecurityRulesDisabled(async ctx => fn(ctx.firestore()));
}
const T0 = Timestamp.fromMillis(1700000000000);

async function seedWorkspace() {
    await seed(db => setDoc(doc(db, 'users', OWNER_UID), { ...appSettings(), createdAt: T0, updatedAt: T0 }));
}

// ---------------------------------------------------------------------------
// Kimlik
// ---------------------------------------------------------------------------
test('yalnızca doğrulanmış sahip hesabı kendi çalışma alanına erişebilir', async () => {
    await seedWorkspace();
    await assertSucceeds(getDoc(doc(ownerDb(), 'users', OWNER_UID)));

    await assertFails(getDoc(doc(anonDb(), 'users', OWNER_UID)));
    await assertFails(getDoc(doc(dbAs(OWNER_UID, { email: 'someone@example.com', email_verified: true }), 'users', OWNER_UID)));
    await assertFails(getDoc(doc(dbAs(OWNER_UID, { email: OWNER_EMAIL, email_verified: false }), 'users', OWNER_UID)));
    // Sahip e-postası olsa bile başka bir uid'nin belgesi okunamaz
    await assertFails(getDoc(doc(dbAs('otherUid', OWNER_TOKEN), 'users', OWNER_UID)));
    // Kullanıcı listesi kimseye açık değil
    await assertFails(getDocs(collection(ownerDb(), 'users')));
});

test('başka biri kendi uid\'siyle bile çalışma alanı oluşturamaz', async () => {
    const strangerUid = 'strangerUid9';
    const payload = { ...sanitizeSettingsPayload(appSettings(), strangerUid), createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(dbAs(strangerUid, { email: 'x@example.com', email_verified: true }), 'users', strangerUid), payload));
});

test('tanımsız koleksiyonlar varsayılan olarak kapalı', async () => {
    await assertFails(setDoc(doc(ownerDb(), 'public', 'x'), { a: 1 }));
    await assertFails(getDoc(doc(ownerDb(), 'public', 'x')));
});

// ---------------------------------------------------------------------------
// Ayarlar: /users/{uid}
// ---------------------------------------------------------------------------
test('uygulamanın ayar belgesi (tam ve eski biçim) oluşturulabilir', async () => {
    await assertSucceeds(setDoc(doc(ownerDb(), 'users', OWNER_UID), { ...appSettings(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await env.clearFirestore();
    await assertSucceeds(setDoc(doc(ownerDb(), 'users', OWNER_UID), { ...stripExtendedSettings(appSettings()), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
});

test('ayar oluştururken geçersiz alanlar reddedilir', async () => {
    const ref = doc(ownerDb(), 'users', OWNER_UID);
    const base = { ...appSettings(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    const bad = {
        'bilinmeyen alan': { ...base, isAdmin: true },
        'javascript: worker adresi': { ...base, workerUrl: 'javascript:alert(1)' },
        'geçersiz ölçek': { ...base, scaleMode: 'xx' },
        'risk yüzdesi > 25': { ...base, riskPct: 50 },
        'pivotN ondalık': { ...base, pivotN: 5.5 },
        'eksik opts alanı': { ...base, opts: { trend: true } },
        'başka ownerId': { ...base, ownerId: 'otherUid' },
        'istemci zaman damgası': { ...base, createdAt: T0 },
        'geçersiz aiProvider': { ...base, aiProvider: 'evil' }
    };
    for (const [name, data] of Object.entries(bad)) {
        await assertFails(setDoc(ref, data), name);
    }
});

test('ayar güncellemesi: izinli alanlar değişebilir, kimlik ve oluşturma zamanı değişemez', async () => {
    await seedWorkspace();
    const ref = doc(ownerDb(), 'users', OWNER_UID);
    await assertSucceeds(updateDoc(ref, { favorites: ['MSFT'], riskPct: 2, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { ownerId: 'otherUid', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { riskPct: 2 })); // updatedAt sunucu zamanı olmalı
    await assertFails(updateDoc(ref, { isAdmin: true, updatedAt: serverTimestamp() }));
});

// ---------------------------------------------------------------------------
// İşlem günlüğü: /users/{uid}/journal/{id}
// ---------------------------------------------------------------------------
test('uygulamanın günlük kaydı oluşturulabilir; çalışma alanı yoksa reddedilir', async () => {
    const j = appJournal();
    const ref = doc(ownerDb(), 'users', OWNER_UID, 'journal', j.id);
    await assertFails(setDoc(ref, { ...j, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await seedWorkspace();
    await assertSucceeds(setDoc(ref, { ...j, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(getDocs(query(collection(ownerDb(), 'users', OWNER_UID, 'journal'), where('ownerId', '==', OWNER_UID))));
});

test('günlük kaydında geçersiz değerler reddedilir', async () => {
    await seedWorkspace();
    const j = appJournal();
    const ref = doc(ownerDb(), 'users', OWNER_UID, 'journal', j.id);
    const ts = { createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    const bad = {
        'id belge adıyla uyuşmuyor': { ...j, ...ts, id: 'baska_id' },
        'küçük harfli sembol': { ...j, ...ts, symbol: 'aapl<script>' },
        'geçersiz zaman dilimi': { ...j, ...ts, tf: '2d' },
        'negatif giriş': { ...j, ...ts, entry: -1 },
        'skor > 100': { ...j, ...ts, score: 150 },
        'bilinmeyen durum': { ...j, ...ts, status: 'HACKED' },
        'çok büyük snapshot': { ...j, ...ts, snapshotJson: 'x'.repeat(20000) },
        'bilinmeyen alan': { ...j, ...ts, extra: 1 }
    };
    for (const [name, data] of Object.entries(bad)) {
        await assertFails(setDoc(ref, data), name);
    }
});

test('günlük güncellemesi: uygulamanın fiyat/durum yaması kabul edilir, plan alanları kilitli', async () => {
    await seedWorkspace();
    const j = appJournal();
    await seed(db => setDoc(doc(db, 'users', OWNER_UID, 'journal', j.id), { ...j, createdAt: T0, updatedAt: T0 }));
    const ref = doc(ownerDb(), 'users', OWNER_UID, 'journal', j.id);

    const patch = buildJournalUpdatePatch(j, { ...j, status: 'TP1', hitTp1: true, lastPrice: 110.5, liveR: 2.1 });
    await assertSucceeds(updateDoc(ref, { ...patch, updatedAt: serverTimestamp() }));

    await assertFails(updateDoc(ref, { entry: 50, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { sl: 1, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { status: 'OPEN', updatedAt: serverTimestamp() })); // TP1 → OPEN geri gidemez
    await assertFails(updateDoc(ref, { hitTp1: false, updatedAt: serverTimestamp() }));
});

test('bekleyen tetik (PENDING): oluşturulur, OPEN veya CANCELLED olur; geri dönüş ve açık kaydı iptal reddedilir', async () => {
    await seedWorkspace();
    const p = appJournal({ status: 'PENDING', pendingTrigger: true, lastPrice: 98, liveR: 0 });
    const ts = { createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    const ref = doc(ownerDb(), 'users', OWNER_UID, 'journal', p.id);
    await assertSucceeds(setDoc(ref, { ...p, ...ts }));

    const cancel = buildJournalUpdatePatch(p, { ...p, status: 'CANCELLED', lastPrice: 94.5 });
    await assertSucceeds(updateDoc(ref, { ...cancel, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { status: 'PENDING', updatedAt: serverTimestamp() })); // iptal terminal

    const p2 = appJournal({ id: 'sig_1700000000001_cd34', status: 'PENDING', pendingTrigger: true, lastPrice: 98, liveR: 0 });
    const ref2 = doc(ownerDb(), 'users', OWNER_UID, 'journal', p2.id);
    await assertSucceeds(setDoc(ref2, { ...p2, ...ts }));
    const open = buildJournalUpdatePatch(p2, { ...p2, status: 'OPEN', lastPrice: 100.5, liveR: 0.1 });
    await assertSucceeds(updateDoc(ref2, { ...open, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref2, { status: 'PENDING', updatedAt: serverTimestamp() })); // OPEN → PENDING yok
    await assertFails(updateDoc(ref2, { status: 'CANCELLED', updatedAt: serverTimestamp() })); // dolmuş emir iptal edilemez
});

test('kapanmış (SL/TP2) kayıt artık güncellenemez ama silinebilir', async () => {
    await seedWorkspace();
    const j = appJournal({ status: 'SL', realizedR: -1 });
    await seed(db => setDoc(doc(db, 'users', OWNER_UID, 'journal', j.id), { ...j, createdAt: T0, updatedAt: T0 }));
    const ref = doc(ownerDb(), 'users', OWNER_UID, 'journal', j.id);
    await assertFails(updateDoc(ref, { lastPrice: 120, updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(ref));
});

// ---------------------------------------------------------------------------
// Uygulama verisi: /users/{uid}/appdata/{docKey}
// ---------------------------------------------------------------------------
test('öz-denetim ve çizim belgeleri uygulamanın biçimiyle yazılabilir', async () => {
    await seedWorkspace();
    const audit = sanitizeAuditCloudPayload([{ id: 'a1', symbol: 'AAPL', entry: 100, tf: '1d' }], OWNER_UID);
    const draw = sanitizeDrawingsCloudPayload({ AAPL: [{ type: 'hline', price: 100 }] }, OWNER_UID);
    await assertSucceeds(setDoc(doc(ownerDb(), 'users', OWNER_UID, 'appdata', 'self_audit'), { ...audit, updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(ownerDb(), 'users', OWNER_UID, 'appdata', 'drawings'), { ...draw, updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(ownerDb(), 'users', OWNER_UID, 'appdata', 'self_audit')));
});

test('uygulama verisinde bilinmeyen belge, yanlış docKey ve liste reddedilir', async () => {
    await seedWorkspace();
    const audit = sanitizeAuditCloudPayload([{ id: 'a1', symbol: 'AAPL', entry: 100 }], OWNER_UID);
    const ts = { updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(ownerDb(), 'users', OWNER_UID, 'appdata', 'secrets'), { ...audit, docKey: 'secrets', ...ts }));
    await assertFails(setDoc(doc(ownerDb(), 'users', OWNER_UID, 'appdata', 'drawings'), { ...audit, ...ts })); // docKey self_audit
    await assertFails(setDoc(doc(ownerDb(), 'users', OWNER_UID, 'appdata', 'self_audit'), { ...audit, itemCount: 5000, ...ts }));
    await assertFails(getDocs(collection(ownerDb(), 'users', OWNER_UID, 'appdata')));
    await assertFails(setDoc(doc(dbAs('otherUid', { email: 'x@example.com', email_verified: true }), 'users', OWNER_UID, 'appdata', 'self_audit'), { ...audit, ...ts }));
});
