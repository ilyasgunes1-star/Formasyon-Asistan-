// Rd1 / Rd2 (docs/mantik-denetimi.md): radar 2. aşama doğrulaması ve sesli alarm anahtarı
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    RADAR_READY_MIN_SCORE, RADAR_VERIFY_MAX, isRadarVerifyCandidate, selectRadarVerifyCandidates, summarizeRadarReady, radarAlertKey
} from '../js/radarUniverses.js';

const it = (symbol, totalScore, extra = {}) => ({ symbol, totalScore, actionable: true, ...extra });

test('Rd1: 64–69 sınır adaylar da doğrulanır (olumlu etki 70\'i geçirebilir); hatalı / işlem dışı adaylar doğrulanmaz', () => {
    assert.equal(isRadarVerifyCandidate(it('A', 64)), true);
    assert.equal(isRadarVerifyCandidate(it('A', 63)), false);
    assert.equal(isRadarVerifyCandidate(it('A', 80, { actionable: false })), false);
    assert.equal(isRadarVerifyCandidate(it('A', 80, { error: 'x' })), false);
});

test('Rd1: doğrulama listesi 12 ile sınırlı değil; skora göre en fazla RADAR_VERIFY_MAX aday', () => {
    const results = Array.from({ length: 60 }, (_, i) => it(`S${i}`, 64 + (i % 30)));
    const sel = selectRadarVerifyCandidates(results);
    assert.equal(sel.length, RADAR_VERIFY_MAX);
    assert.ok(RADAR_VERIFY_MAX > 12);
    assert.ok(sel.every((x, i) => i === 0 || sel[i - 1].item.totalScore >= x.item.totalScore));
    assert.equal(results[sel[0].idx], sel[0].item);
});

test('Rd1: bitiş sayacı doğrulanmış ve doğrulanmamış hazır fırsatları ayrı sayar', () => {
    const s = summarizeRadarReady([
        it('A', 75, { radarVerified: true }),
        it('B', 72),
        it('C', 69, { radarVerified: true }),
        it('D', 90, { actionable: false }),
        { symbol: 'E', error: 'x', totalScore: -1 }
    ]);
    assert.deepEqual(s, { ready: 2, verified: 1, unverified: 1 });
    assert.equal(RADAR_READY_MIN_SCORE, 70);
});

test('Rd2: alarm anahtarı kırılım mumunun zamanına bağlı; pencere kaysa da (yeni mum) aynı kalır', () => {
    const bars = Array.from({ length: 1000 }, (_, i) => ({ time: 1000 + i * 60 }));
    const item = { symbol: 'NVDA', pat: { conceptKey: 'asc_tri', breakoutIdx: 995 }, breakoutAge: 4 };
    const k1 = radarAlertKey(item, '15m', bars);
    // Yeni mum geldi: pencere bir kaydı, kırılım indeksi 994, yaşı 5
    const bars2 = [...bars.slice(1), { time: 1000 + 1000 * 60 }];
    const k2 = radarAlertKey({ ...item, pat: { ...item.pat, breakoutIdx: 994 }, breakoutAge: 5 }, '15m', bars2);
    assert.equal(k1, k2);
    assert.ok(k1.includes(String(bars[995].time)));
    // Kırılımsız (sıkışma) formasyon
    assert.ok(radarAlertKey({ symbol: 'X', pat: { conceptKey: 'tri', breakoutIdx: null } }, '1d', bars).endsWith('|sq'));
});
