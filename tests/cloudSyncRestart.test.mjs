// S4 (docs/mantik-denetimi.md) uçtan uca: buluta gönderilemeden kapanan (ya da çevrimdışı yapılan)
// değişiklikler, bir sonraki açılışta bulut sürümüyle EZİLİYORDU. Taban artık kalıcı tutuluyor ve
// açılışta üç yönlü birleştirme yapılıyor. Yeniden başlatma = aynı localStorage + aynı bulutla
// cloudSync.js'in yeni bir örneği.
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
const drw = id => ({ id, type: 'hline', price: 1 });

// Yerel durum (localStorage'daki uygulama verisinin yerine) yeniden başlatmada korunur
const st = {
    settings: { favorites: ['AAPL', 'MSFT'], riskPct: 1, pivotN: 5, opts: {} },
    audit: [rec('r1', 1)],
    draw: { NVDA: [drw('d1'), drw('d2')] }
};
const cb = {
    getLocalSettings: () => st.settings, applyCloudSettings: d => { st.settings = { ...st.settings, ...d }; },
    getLocalJournal: () => [], applyCloudJournal() {},
    getLocalAudit: () => st.audit, applyCloudAudit: r => { st.audit = r; },
    getLocalPatternReport: () => null, applyCloudPatternReport() {},
    getLocalDrawings: () => st.draw, applyCloudDrawings: m => { st.draw = m; },
    onStatus() {}, onNotice() {}
};
const cloudDoc = path => globalThis.__fs.store.get(`users/owner1/${path}`);

test('S4: kapanmadan önce gönderilemeyen değişiklikler sonraki açılışta korunur ve buluta yazılır', async () => {
    const run1 = await import('../js/cloudSync.js?run=1');
    await run1.initCloudSync(cb);
    await sleep(200);
    assert.ok(cloudDoc('appdata/self_audit'), 'ilk açılışta öz-denetim buluta yüklenmeli');

    // Uygulama kapanıyor; son değişiklikler buluta gidemedi (debounce/çevrimdışı)
    st.settings = { ...st.settings, riskPct: 0.5, favorites: ['AAPL', 'MSFT', 'TSLA'] };
    st.audit = [rec('r2_offline', 2), ...st.audit];
    st.draw = { NVDA: [drw('d1'), drw('d3_offline')] };             // d2 silindi, d3 eklendi
    // Bu arada öteki cihaz buluttaki ayarlardan pivotN'i değiştirdi
    const s = globalThis.__fs.store.get('users/owner1');
    globalThis.__fs.store.set('users/owner1', { ...s, pivotN: 7 });

    const run2 = await import('../js/cloudSync.js?run=2');
    await run2.initCloudSync(cb);
    await sleep(2500);

    const cloudSettings = globalThis.__fs.store.get('users/owner1');
    assert.equal(cloudSettings.riskPct, 0.5, 'yerel ayar değişikliği ezilmemeli');
    assert.equal(cloudSettings.pivotN, 7, 'öteki cihazın değişikliği de korunmalı');
    assert.deepEqual(cloudSettings.favorites, ['AAPL', 'MSFT', 'TSLA']);
    assert.equal(st.settings.riskPct, 0.5);

    const auditIds = JSON.parse(cloudDoc('appdata/self_audit').payloadJson).map(r => r.id).sort();
    assert.deepEqual(auditIds, ['r1', 'r2_offline']);
    assert.deepEqual(st.audit.map(r => r.id).sort(), ['r1', 'r2_offline']);

    const drawIds = JSON.parse(cloudDoc('appdata/drawings').payloadJson).NVDA.map(d => d.id).sort();
    assert.deepEqual(drawIds, ['d1', 'd3_offline'], 'silinen çizim dirilmemeli, yeni çizim yazılmalı');
    assert.deepEqual(st.draw.NVDA.map(d => d.id).sort(), ['d1', 'd3_offline']);
});
