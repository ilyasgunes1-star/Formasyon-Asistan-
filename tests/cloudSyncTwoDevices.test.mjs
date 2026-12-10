// S3 (docs/mantik-denetimi.md) uçtan uca: gerçek cloudSync.js'in iki örneği (iki cihaz) aynı bellek içi
// Firestore taklidini paylaşır. Eski kod (tüm belgeyi körlemesine setDoc) eşzamanlı eklemelerden birini
// ve çizimlerden birini kaybediyordu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./support/nodeFirebase/hooks.mjs', import.meta.url);

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { addEventListener() {}, hidden: false };
globalThis.fetch = async () => ({ ok: true, json: async () => ({ apiKey: 'test', projectId: 'demo' }) });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rec = (id, t) => ({ id, symbol: 'NVDA', entry: 100, status: 'OPEN', recordedAt: t });
const drw = (id, price) => ({ id, type: 'hline', price });

function makeDevice() {
    const st = { audit: [], draw: {} };
    return {
        st,
        cb: {
            getLocalSettings: () => ({ favorites: [], opts: {} }), applyCloudSettings() {},
            getLocalJournal: () => [], applyCloudJournal() {},
            getLocalAudit: () => st.audit, applyCloudAudit: r => { st.audit = r; },
            getLocalPatternReport: () => null, applyCloudPatternReport() {},
            getLocalDrawings: () => st.draw, applyCloudDrawings: m => { st.draw = m; },
            onStatus() {}, onNotice() {}
        }
    };
}
const cloudAuditIds = () => JSON.parse(globalThis.__fs.store.get('users/owner1/appdata/self_audit').payloadJson).map(r => r.id).sort();
const cloudDrawIds = sym => (JSON.parse(globalThis.__fs.store.get('users/owner1/appdata/drawings').payloadJson)[sym] || []).map(d => d.id).sort();

test('S3: iki cihaz eşzamanlı yazınca öz-denetim kayıtları ve çizimler kaybolmaz, silmeler dirilmez', async () => {
    const A = await import('../js/cloudSync.js?device=A');
    const B = await import('../js/cloudSync.js?device=B');
    const da = makeDevice();
    const db = makeDevice();
    da.st.audit = [rec('base1', 1)];
    await A.initCloudSync(da.cb);
    await sleep(150);
    // İki cihaz bu süreçte tek localStorage'ı paylaşıyor; B gerçek bir ikinci cihaz gibi A'nın kalıcı
    // eşitleme tabanını (S4) görmemeli.
    mem.delete('fta_cloud_sync_bases_v1');
    await B.initCloudSync(db.cb);
    await sleep(150);
    assert.deepEqual(db.st.audit.map(r => r.id), ['base1']);

    // Aynı anda iki radar taraması yeni kayıt ekliyor
    da.st.audit = [rec('a_new', 10), ...da.st.audit];
    A.scheduleAuditSync(da.st.audit);
    db.st.audit = [rec('b_new', 11), ...db.st.audit];
    B.scheduleAuditSync(db.st.audit);
    await sleep(2500);
    assert.deepEqual(cloudAuditIds(), ['a_new', 'b_new', 'base1']);
    assert.deepEqual(da.st.audit.map(r => r.id).sort(), ['a_new', 'b_new', 'base1']);
    assert.deepEqual(db.st.audit.map(r => r.id).sort(), ['a_new', 'b_new', 'base1']);

    // A'da silinen kayıt geri gelmemeli
    da.st.audit = da.st.audit.filter(r => r.id !== 'base1');
    A.scheduleAuditSync(da.st.audit);
    await sleep(2500);
    assert.deepEqual(cloudAuditIds(), ['a_new', 'b_new']);
    assert.deepEqual(db.st.audit.map(r => r.id).sort(), ['a_new', 'b_new']);

    // Çizimler: eşzamanlı ekleme, sonra silme
    da.st.draw = { NVDA: [drw('d1', 1)] };
    A.scheduleDrawingsSync(da.st.draw);
    db.st.draw = { NVDA: [drw('d2', 2)] };
    B.scheduleDrawingsSync(db.st.draw);
    await sleep(2500);
    assert.deepEqual(cloudDrawIds('NVDA'), ['d1', 'd2']);
    db.st.draw = { NVDA: db.st.draw.NVDA.filter(d => d.id !== 'd1') };
    B.scheduleDrawingsSync(db.st.draw);
    await sleep(2500);
    assert.deepEqual(cloudDrawIds('NVDA'), ['d2']);
    assert.deepEqual((da.st.draw.NVDA || []).map(d => d.id), ['d2']);
    assert.ok(globalThis.__fs.retries > 0, 'eşzamanlı yazımlar işlemle yeniden denenmiş olmalı');
});
