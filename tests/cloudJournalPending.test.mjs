// S2 (docs/mantik-denetimi.md): buluta yazılamayan günlük kaydı sessizce kayboluyordu.
// - Canlı dinleyici yerel listeyi bulut listesiyle DEĞİŞTİRİYOR → kayıt o oturumda siliniyordu.
// - markDeviceSynced her olayda lastSyncedAt'i ilerletiyor → sonraki açılışta kayıt
//   "başka cihazda silinmiş" sayılıp atılıyordu.
import test from 'node:test';
import assert from 'node:assert/strict';

import { mergeJournalLists, mergePendingLocalJournal } from '../js/cloudSyncUtils.js';

const item = (id, createdAt, extra = {}) => ({ id, symbol: 'NVDA', status: 'OPEN', createdAt, ...extra });

test('S2: yüklenmeyi bekleyen yerel kayıt, son eşitlemeden eski olsa da açılışta korunur ve yeniden yüklenir', () => {
    const local = [item('1700_pend', 1700), item('1500_gone', 1500)];
    const cloud = [item('1000_kept', 1000)];
    const res = mergeJournalLists(local, cloud, 80, {
        authoritativeCloud: true,
        lastCloudSyncAt: 5000,
        pendingUploadIds: ['1700_pend']
    });
    assert.deepEqual(res.merged.map(x => x.id), ['1700_pend', '1000_kept'],
        'bekleyen kayıt korunmalı; bekleyen olmayan eski yerel kayıt (başka cihazda silinmiş) dirilmemeli');
    assert.deepEqual(res.localOnlyToUpload.map(x => x.id), ['1700_pend']);
});

test('S2: canlı dinleyici bulut listesini uygularken bekleyen yerel kayıtları düşürmez', () => {
    const cloudList = [item('3000_c', 3000), item('1000_c', 1000)];
    const localList = [item('2000_pend', 2000), item('1500_other', 1500), item('3000_c', 3000)];
    const { list, confirmedIds } = mergePendingLocalJournal(cloudList, localList, ['2000_pend'], 80);
    assert.deepEqual(list.map(x => x.id), ['3000_c', '2000_pend', '1000_c']);
    assert.deepEqual(confirmedIds, []);
});

test('S2: bekleyen kayıt bulutta görününce onaylanır (bekleyen listesinden çıkarılır)', () => {
    const cloudList = [item('2000_pend', 2000, { status: 'TP1' })];
    const localList = [item('2000_pend', 2000)];
    const { list, confirmedIds } = mergePendingLocalJournal(cloudList, localList, ['2000_pend'], 80);
    assert.equal(list.length, 1);
    assert.equal(list[0].status, 'TP1', 'bulutta varsa bulut sürümü kullanılır');
    assert.deepEqual(confirmedIds, ['2000_pend']);
});

test('S2: yerelde artık olmayan (silinmiş) bekleyen kimlik listeye hayalet kayıt eklemez', () => {
    const { list } = mergePendingLocalJournal([item('1000_c', 1000)], [], ['999_deleted'], 80);
    assert.deepEqual(list.map(x => x.id), ['1000_c']);
});

test('S2: cloudSync.js bekleyen kimlikleri açılış birleştirmesine ve canlı dinleyiciye geçirir', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../js/cloudSync.js', import.meta.url), 'utf8');
    assert.match(src, /pendingUploadIds:\s*getPendingJournalUploads\(uid\)/, 'açılış birleştirmesi bekleyenleri bilmeli');
    assert.match(src, /mergePendingLocalJournal\(\s*nextList/, 'canlı dinleyici bekleyenleri korumalı');
    assert.match(src, /catch \(err\) \{\s*updatePendingJournalUploads\(uid, \[clean\.id\]\);\s*lastSyncError = `Kayıt hatası/,
        'tek kayıt yazımı başarısız olunca kimlik bekleyenlere eklenmeli');
});
