// S3 (docs/mantik-denetimi.md): öz-denetim defteri ve çizimler tüm-belge "son yazan kazanır"
// idi; iki cihaz açıkken biri ötekinin kayıtlarını siliyordu. Basit birleşim (union) ise silinen
// kayıtları diriltirdi. Çözüm: son eşitlenen bulut durumu (taban) ile üç yönlü birleştirme.
import test from 'node:test';
import assert from 'node:assert/strict';

import { threeWayMergeAudit, threeWayMergeDrawings } from '../js/cloudSyncUtils.js';

const rec = (id, recordedAt, extra = {}) => ({ id, symbol: 'NVDA', entry: 100, status: 'OPEN', recordedAt, ...extra });
const ids = arr => arr.map(x => x.id).sort();

test('S3 öz-denetim: iki cihazın eşzamanlı eklemeleri birbirini silmez', () => {
    const base = [rec('a', 1)];
    const local = [rec('a', 1), rec('b_local', 2)];     // bu cihaz b ekledi
    const remote = [rec('a', 1), rec('c_remote', 3)];   // öteki cihaz c ekledi
    assert.deepEqual(ids(threeWayMergeAudit(base, local, remote)), ['a', 'b_local', 'c_remote']);
});

test('S3 öz-denetim: bu cihazda silinen kayıt dirilmez, öteki cihazın silmesi de korunur', () => {
    const base = [rec('a', 1), rec('b', 2), rec('c', 3)];
    const local = [rec('a', 1), rec('c', 3)];           // bu cihaz b'yi sildi
    const remote = [rec('a', 1), rec('b', 2)];          // öteki cihaz c'yi sildi
    assert.deepEqual(ids(threeWayMergeAudit(base, local, remote)), ['a']);
});

test('S3 öz-denetim: "temizle" (yerel boş) uzaktaki eski kayıtları siler ama yeni uzak eklemeyi korur', () => {
    const base = [rec('a', 1), rec('b', 2)];
    const local = [];
    const remote = [rec('a', 1), rec('b', 2), rec('new_remote', 5)];
    assert.deepEqual(ids(threeWayMergeAudit(base, local, remote)), ['new_remote']);
});

test('S3 öz-denetim: aynı kayıtta ilerlemiş durum kazanır', () => {
    const base = [rec('a', 1)];
    const local = [rec('a', 1, { status: 'TP2' })];
    const remote = [rec('a', 1, { status: 'TP1_OPEN' })];
    const out = threeWayMergeAudit(base, local, remote);
    assert.equal(out.length, 1);
    assert.equal(out[0].status, 'TP2');
});

test('S3 öz-denetim: taban yoksa (ilk eşitleme) silme varsayılmaz, birleşim yapılır', () => {
    assert.deepEqual(ids(threeWayMergeAudit(null, [rec('a', 1)], [rec('b', 2)])), ['a', 'b']);
});

const drw = (id, extra = {}) => ({ id, type: 'hline', price: 100, ...extra });

test('S3 çizimler: iki cihazın eklemeleri korunur, silmeler dirilmez', () => {
    const base = { NVDA: [drw('d1'), drw('d2')] };
    const local = { NVDA: [drw('d1'), drw('d3_local')] };            // d2 silindi, d3 eklendi
    const remote = { NVDA: [drw('d1'), drw('d2'), drw('d4_remote')], AAPL: [drw('a1')] };
    const out = threeWayMergeDrawings(base, local, remote);
    assert.deepEqual(out.NVDA.map(d => d.id).sort(), ['d1', 'd3_local', 'd4_remote']);
    assert.deepEqual(out.AAPL.map(d => d.id), ['a1']);
});

test('S3 çizimler: bu cihazda taşınan çizim (aynı id) yerel sürümle yazılır', () => {
    const base = { NVDA: [drw('d1', { price: 100 })] };
    const local = { NVDA: [drw('d1', { price: 120 })] };
    const remote = { NVDA: [drw('d1', { price: 100 })] };
    assert.equal(threeWayMergeDrawings(base, local, remote).NVDA[0].price, 120);
});

test('S3 çizimler: bir sembolün tüm çizimleri silinince sembol kalkar', () => {
    const base = { NVDA: [drw('d1')] };
    const out = threeWayMergeDrawings(base, {}, { NVDA: [drw('d1')] });
    assert.equal(out.NVDA, undefined);
});
