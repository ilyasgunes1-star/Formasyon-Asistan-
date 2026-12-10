// O1 / O2 (docs/mantik-denetimi.md): bilanço gün farkı
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcEarningsDaysAway } from '../js/dataService.js';

// 2026-03-10 Salı 15:00 UTC = 11:00 New York (EDT, UTC-4)
const NOW = Date.UTC(2026, 2, 10, 15, 0);
const sec = ms => Math.floor(ms / 1000);

test('O1: 31–90 gün sonraki bilanço da gün sayısıyla döner (opsiyon vadesi kontrolü için)', () => {
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 3, 16, 20, 5)), NOW), 37);
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 5, 5, 20, 5)), NOW), 87);
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 10, 5, 20, 5)), NOW), null); // 120 günden uzak
});

test('O2: aynı gün sabah AÇIKLANMIŞ bilanço artık "BUGÜN" sayılmaz', () => {
    // 07:00 New York = 11:00 UTC, şu an 11:00 NY → geçmiş
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 10, 11, 0)), NOW), null);
});

test('O2: bugün piyasa kapanışından sonra açıklanacak bilanço "BUGÜN" (0)', () => {
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 10, 20, 5)), NOW), 0);
    assert.ok(Object.is(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 10, 20, 5)), NOW), 0)); // −0 değil
});

test('O2: takvim günü ABD Doğu saatine göre: yarın sabah 07:00 NY = 1 gün', () => {
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 11, 11, 0)), NOW), 1);
    // Akşam 22:00 NY'de bakılırken (UTC ertesi gün 02:00) yarın sabahki bilanço yine 1 gün
    const lateNow = Date.UTC(2026, 2, 11, 2, 0);
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 11, 11, 0)), lateNow), 1);
});

test('O2: yalnız tarih taşıyan (00:00 UTC) damga o günün bilançosu sayılır, saat bilinmediği için gün içinde geçmiş sayılmaz', () => {
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 10)), NOW), 0);
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 12)), NOW), 2);
    // ABD akşamı (UTC ertesi gün) yarınki tarih-only bilanço "BUGÜN" değil 1 gün
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 11)), Date.UTC(2026, 2, 11, 1, 0)), 1);
    assert.equal(calcEarningsDaysAway(sec(Date.UTC(2026, 2, 9)), NOW), null);
});

test('Geçersiz damga null', () => {
    assert.equal(calcEarningsDaysAway(0, NOW), null);
    assert.equal(calcEarningsDaysAway(null, NOW), null);
});
