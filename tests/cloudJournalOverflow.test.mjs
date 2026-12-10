// S1 (docs/mantik-denetimi.md): bulut günlüğü 100 kaydı aşınca yeni sinyaller görünmez oluyordu.
// Firestore sıralamasız sorguyu belge kimliğine göre artan sıralar; kimlikler `${Date.now()}_xxxx`
// olduğundan `limit(100)` en ESKİ 100 kaydı döndürüyordu. Bulut da 80 sınırında budanmıyordu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { mergeJournalLists, trimJournalToMax, MAX_JOURNAL_ITEMS } from '../js/cloudSyncUtils.js';

const BASE = 1765000000000;
const mkItem = i => ({
    id: `${BASE + i * 3600000}_ab${String(i).padStart(2, '0')}`,
    symbol: 'NVDA',
    status: 'OPEN',
    createdAt: BASE + i * 3600000
});

test('S1: günlük sorguları limit(100) ile kesilmemeli (en eski 100 kaydı döndürüyordu)', () => {
    const src = readFileSync(new URL('../js/cloudSync.js', import.meta.url), 'utf8');
    const journalQueries = src.match(/query\(\s*collection\(db, 'users', uid, 'journal'\)[\s\S]*?\)\s*;/g) || [];
    assert.ok(journalQueries.length >= 2, 'açılış ve "buluta zorla yaz" günlük sorguları bulunmalı');
    for (const q of journalQueries) {
        assert.doesNotMatch(q, /limit\(/, `günlük sorgusu sıralamasız limit içermemeli:\n${q}`);
    }
});

test('S1: 80 sınırını aşan eski bulut kayıtları silinmek üzere işaretlenir, en yeni 80 tutulur', () => {
    const cloud = Array.from({ length: 120 }, (_, i) => mkItem(i));
    const res = mergeJournalLists([], cloud, MAX_JOURNAL_ITEMS, { authoritativeCloud: true, lastCloudSyncAt: BASE + 500 * 3600000 });
    assert.equal(res.merged.length, 80);
    assert.equal(res.merged[0].id, mkItem(119).id, 'en yeni kayıt başta olmalı');
    assert.equal(res.merged[79].id, mkItem(40).id);
    assert.deepEqual(
        [...res.cloudOverflowToDelete].sort(),
        Array.from({ length: 40 }, (_, i) => mkItem(i).id).sort(),
        'en eski 40 bulut kaydı silinmeli'
    );
});

test('S1: sınır aşılmadıysa buluttan silinecek kayıt yok', () => {
    const cloud = Array.from({ length: 30 }, (_, i) => mkItem(i));
    const local = [mkItem(31)];
    const res = mergeJournalLists(local, cloud, MAX_JOURNAL_ITEMS);
    assert.equal(res.merged.length, 31);
    assert.deepEqual(res.cloudOverflowToDelete, []);
});

test('S1: yerel günlük 80\'e kırpılırken düşen kayıtların kimlikleri döner (buluttan da silinsin)', () => {
    const list = Array.from({ length: 82 }, (_, i) => mkItem(81 - i)); // en yeni başta
    const { kept, droppedIds } = trimJournalToMax(list, MAX_JOURNAL_ITEMS);
    assert.equal(kept.length, 80);
    assert.equal(kept[0].id, mkItem(81).id);
    assert.deepEqual(droppedIds, [mkItem(1).id, mkItem(0).id]);

    const short = trimJournalToMax(list.slice(0, 5), MAX_JOURNAL_ITEMS);
    assert.equal(short.kept.length, 5);
    assert.deepEqual(short.droppedIds, []);
});
