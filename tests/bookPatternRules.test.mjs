// Kitabi formasyon kuralları (js/patternRules.js) ve yeni formasyonlar için birim testleri.
// Kaynaklar: [BUL] Bulkowski, Encyclopedia of Chart Patterns; [EM] Edwards & Magee,
// Technical Analysis of Stock Trends; [ON] O'Neil, How to Make Money in Stocks.
import test from 'node:test';
import assert from 'node:assert/strict';

import { calcATR, findPivots } from '../js/indicators.js';
import { lineValAt, evaluateCandidate, detectReversalPatterns, fitParabola } from '../js/patternEngine.js';
import { buildTradePlan } from '../js/tradePlanAndBacktest.js';
import { barsFor, pctFor, risePctFor, tfProfile, PATTERN_RULES } from '../js/patternRules.js';
import { CONCEPTS } from '../js/glossaryData.js';

const BASE_TIME = 1730000000;

function buildPiecewiseBars(totalBars, keyframes, spread = 0.4) {
    const bars = [];
    for (let i = 0; i < totalBars; i++) {
        let p = keyframes[0].price;
        for (let k = 0; k < keyframes.length - 1; k++) {
            const a = keyframes[k];
            const b = keyframes[k + 1];
            if (i >= a.idx && i <= b.idx) {
                p = a.price + (b.price - a.price) * ((i - a.idx) / Math.max(1, b.idx - a.idx));
                break;
            }
            if (i > b.idx) p = b.price;
        }
        const prev = i > 0 ? bars[i - 1].close : p;
        const open = (prev + p) / 2;
        const close = p;
        bars.push({
            time: BASE_TIME + i * 86400,
            open,
            high: Math.max(open, close) + spread,
            low: Math.min(open, close) - spread,
            close,
            volume: 120000
        });
    }
    return bars;
}

/** İki çizgi arasında salınan bar dizisi; çizgilere değen barlar temas noktası olur. */
function buildTwoLineBars({ pre, u1, u2, l1, l2, end, touchesU = [], touchesL = [], breakout = null }) {
    const bars = pre.slice();
    for (let i = bars.length; i <= end; i++) {
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const mid = (r + s) / 2;
        let high = mid + (r - s) * 0.3;
        let low = mid - (r - s) * 0.3;
        let open = mid + 0.05;
        let close = mid - 0.05;
        if ([u1.idx, u2.idx, ...touchesU].includes(i)) { high = r; close = r - (r - s) * 0.15; open = close - (r - s) * 0.05; }
        if ([l1.idx, l2.idx, ...touchesL].includes(i)) { low = s; close = s + (r - s) * 0.15; open = close + (r - s) * 0.05; }
        bars.push({ time: BASE_TIME + i * 86400, open, high: Math.min(high, r), low: Math.max(low, s), close, volume: 100000 });
    }
    if (breakout) {
        const i = end + 1;
        const r = lineValAt(u1, u2, i, true);
        const s = lineValAt(l1, l2, i, true);
        const c = breakout === 'bull' ? r * 1.03 : s * 0.97;
        const o = breakout === 'bull' ? r * 0.995 : s * 1.005;
        bars.push({ time: BASE_TIME + i * 86400, open: o, high: Math.max(o, c) * 1.004, low: Math.min(o, c) * 0.996, close: c, volume: 250000 });
    }
    return bars;
}

function flatPre(count, price = 100) {
    const out = [];
    for (let i = 0; i < count; i++) {
        const c = price + (i % 2) * 0.1;
        out.push({ time: BASE_TIME + i * 86400, open: c - 0.05, high: c + 0.3, low: c - 0.3, close: c, volume: 100000 });
    }
    return out;
}

function withTimes(bars, ...pts) {
    return pts.map(p => ({ ...p, time: bars[p.idx].time }));
}

function evalLines(bars, u1, u2, l1, l2, tf = '1d') {
    const [U1, U2, L1, L2] = withTimes(bars, u1, u2, l1, l2);
    return evaluateCandidate(bars, U1, U2, L1, L2, false, calcATR(bars, 14), null, false, 'log', false, tf);
}

// ---------------------------------------------------------------------------
test('zaman dilimi çevrimi: kitap süreleri bara, yüzde eşikleri oynaklığa göre çevrilir', () => {
    assert.equal(barsFor(15, '1d'), 15);
    assert.equal(barsFor(15, '1w'), 3, '3 hafta haftalık grafikte 3 bardır');
    assert.equal(barsFor(325, '1w'), 65, "O'Neil fincan üst sınırı: 65 hafta");
    assert.equal(barsFor(15, '4h'), 15, 'gün içinde 1 bar ≈ 1 gün kabulü');
    assert.equal(pctFor(0.10, '1d'), 0.10);
    assert.ok(Math.abs(pctFor(0.10, '4h') - 0.10 * Math.sqrt(4 / 6.5)) < 1e-12);
    assert.ok(pctFor(0.10, '15m') < pctFor(0.10, '1h') && pctFor(0.10, '1h') < pctFor(0.10, '4h'));
    assert.ok(Math.abs(risePctFor(0.90, '1d') - 0.90) < 1e-12);
    assert.ok(risePctFor(0.90, '1h') < 0.90 && risePctFor(0.90, '1h') > 0);
    assert.equal(tfProfile('bilinmeyen').daysPerBar, 1, 'bilinmeyen zaman dilimi günlük sayılır');
    // Her kuralın kaynağı yazılı olmalı
    for (const [key, rule] of Object.entries(PATTERN_RULES)) {
        if (typeof rule === 'object') assert.ok(rule.src && /\[(BUL|EM|ON)\]/.test(rule.src), `${key}: kaynak yok`);
    }
});

// ---------------------------------------------------------------------------
function buildBullFlagBars() {
    const bars = [];
    for (let i = 0; i < 26; i++) {
        const c = 50 + (i % 2) * 0.15;
        bars.push({ time: BASE_TIME + i * 86400, open: c - 0.1, high: c + 0.3, low: c - 0.3, close: c, volume: 90000 });
    }
    for (let i = 26; i <= 35; i++) {
        const c = 50 + ((i - 26) / 9) * 15;
        bars.push({ time: BASE_TIME + i * 86400, open: c - 1.1, high: c + 0.3, low: c - 1.2, close: c, volume: 220000 });
    }
    const u1 = { idx: 37, price: 65.0 };
    const u2 = { idx: 49, price: 61.5 };
    const l1 = { idx: 39, price: 61.5 };
    const l2 = { idx: 51, price: 58.2 };
    const out = buildTwoLineBars({ pre: bars, u1, u2, l1, l2, end: 52, breakout: 'bull' });
    return { bars: out, u1, u2, l1, l2 };
}

test('[EM]/[BUL] bayrak 3 haftadan kısadır: günlükte bayrak, haftalıkta (≈16 hafta) bayrak değildir', () => {
    const f = buildBullFlagBars();
    const daily = evalLines(f.bars, f.u1, f.u2, f.l1, f.l2, '1d');
    assert.ok(daily, 'günlük bayrak bulunmalı');
    assert.equal(daily.conceptKey, 'bull_flag');
    // Yarı direk kuralı: hedef direk boyu kadar
    assert.equal(daily.measure.rule, 'pole');
    assert.equal(daily.measureDir, 'bull');
    assert.ok(daily.measure.ratio > 1.25, 'direk %30 yükseliş taşır');

    const weekly = evalLines(f.bars, f.u1, f.u2, f.l1, f.l2, '1w');
    assert.ok(!weekly || !['bull_flag', 'bear_flag', 'bull_pennant', 'bear_pennant'].includes(weekly.conceptKey),
        'haftalık grafikte 16 barlık yapı bayrak sayılmaz');
});

test('[BUL] takoz: 5 dokunuş; yukarı kırılan alçalan takozda hedef formasyonun en yüksek tepesi', () => {
    const u1 = { idx: 38, price: 104 };
    const u2 = { idx: 66, price: 86 };
    const l1 = { idx: 42, price: 90 };
    const l2 = { idx: 68, price: 80 };
    const bars = buildTwoLineBars({ pre: flatPre(35), u1, u2, l1, l2, end: 73, touchesU: [52], touchesL: [55], breakout: 'bull' });
    const pat = evalLines(bars, u1, u2, l1, l2);
    assert.ok(pat, 'alçalan takoz bulunmalı');
    assert.equal(pat.conceptKey, 'falling_wedge');
    assert.equal(pat.breakoutDir, 'bull');
    assert.equal(pat.measure.rule, 'level');
    assert.ok(Math.abs(pat.measure.level - 104) < 1e-6, 'en yüksek tepe u1 (104)');
    assert.deepEqual(pat.measure.meet, { up: 0.62, down: 0.29 });

    const atr = calcATR(bars, 14);
    const plan = buildTradePlan({ bars, pat, dir: 'bull', atrArr: atr, lastAtr: atr[bars.length - 1], scaleMode: 'log', useMtfWalls: false });
    // TP1 = Bulkowski: kırılım × oran^0.62 (LOG); TP2 = en yüksek tepe
    const expTp1 = plan.entry * Math.pow(pat.measure.ratio, 0.62);
    assert.ok(Math.abs(Math.max(plan.tp1, plan.tp2) - Math.max(expTp1, 104)) < 1e-6);
    assert.ok(Math.abs(Math.min(plan.tp1, plan.tp2) - Math.min(expTp1, 104)) < 1e-6);
    assert.ok(plan.tp1 > plan.entry && plan.tp1 <= plan.tp2);

    // Tek bir üst/alt dokunuşla (2 + 2 = 4) takoz kabul edilmez
    const four = buildTwoLineBars({ pre: flatPre(35), u1, u2, l1, l2, end: 73, breakout: 'bull' });
    assert.equal(evalLines(four, u1, u2, l1, l2), null);

    // Aynı geometri 10 bara sıkıştırılırsa (2 hafta) takoz değildir
    const su1 = { idx: 38, price: 104 };
    const su2 = { idx: 46, price: 96 };
    const sl1 = { idx: 40, price: 94 };
    const sl2 = { idx: 47, price: 91 };
    const sBars = buildTwoLineBars({ pre: flatPre(35), u1: su1, u2: su2, l1: sl1, l2: sl2, end: 48, touchesU: [42] });
    const sPat = evalLines(sBars, su1, su2, sl1, sl2);
    assert.ok(!sPat || sPat.conceptKey !== 'falling_wedge', '2 haftalık yapı takoz sayılmaz');
});

test('yatay kenar formasyon yüksekliğine oranla ölçülür: dar yapıda %1 eğim "yatay" değildir', () => {
    // Formasyon yüksekliği ~%4; üst kenar %1 iniyor (yüksekliğin ~1/4'ü) → yükselen üçgen DEĞİL
    const u1 = { idx: 40, price: 101 };
    const u2 = { idx: 70, price: 100 };
    const l1 = { idx: 42, price: 97 };
    const l2 = { idx: 72, price: 99.2 };
    const bars = buildTwoLineBars({ pre: flatPre(38, 99), u1, u2, l1, l2, end: 74, touchesU: [55], touchesL: [58] });
    const pat = evalLines(bars, u1, u2, l1, l2);
    assert.ok(pat, 'daralan yapı bulunmalı');
    assert.equal(pat.conceptKey, 'sym_triangle', `üst kenar eğimli: simetrik üçgen beklenir, ${pat.name}`);

    // Gerçekten yatay üst kenar → yükselen üçgen
    const fu2 = { idx: 70, price: 101 };
    const fBars = buildTwoLineBars({ pre: flatPre(38, 99), u1, u2: fu2, l1, l2, end: 74, touchesU: [55], touchesL: [58] });
    const fPat = evalLines(fBars, u1, fu2, l1, l2);
    assert.ok(fPat);
    assert.equal(fPat.conceptKey, 'asc_triangle');
    assert.equal(fPat.measure.rule, 'height');
});

test('[EM] genişleyen formasyon 5 dönüş noktası ister; 4 noktalı yapı reddedilir', () => {
    const u1 = { idx: 29, price: 105 };
    const u2 = { idx: 61, price: 113 };
    const l1 = { idx: 31, price: 96 };
    const l2 = { idx: 63, price: 89 };
    const four = buildTwoLineBars({ pre: flatPre(25), u1, u2, l1, l2, end: 68 });
    assert.equal(evalLines(four, u1, u2, l1, l2), null);
    const five = buildTwoLineBars({ pre: flatPre(25), u1, u2, l1, l2, end: 68, touchesU: [45] });
    const pat = evalLines(five, u1, u2, l1, l2);
    assert.ok(pat);
    assert.equal(pat.conceptKey, 'broadening_wedge');
});

// ---------------------------------------------------------------------------
test('[EM]/[BUL] OBO ölçümü: baştan, başın altındaki boyun çizgisi noktasına dikey mesafe', () => {
    const bars = buildPiecewiseBars(78, [
        { idx: 0, price: 88 }, { idx: 20, price: 98 },
        { idx: 30, price: 112 }, { idx: 38, price: 98 },
        { idx: 48, price: 124 }, { idx: 58, price: 102 },
        { idx: 66, price: 113 }, { idx: 74, price: 102.5 },
        { idx: 75, price: 97 }, { idx: 77, price: 95 }
    ], 0.5);
    const { highs, lows } = findPivots(bars, 4);
    const pat = detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'log');
    assert.ok(pat);
    assert.equal(pat.conceptKey, 'head_shoulders');
    assert.equal(pat.measure.rule, 'head');
    const head = pat.chartShape.contour[2];
    const neckAtHead = lineValAt(pat.l1, pat.l2, head.idx, true);
    assert.ok(Math.abs(pat.measure.height - (head.price - neckAtHead)) < 1e-9);
    // Eğimli boyunda ortalama yerine baş altındaki nokta kullanılır
    assert.notEqual(pat.measure.height, pat.initRes - pat.initSup);
});

test("[ON] fincan en az 7 hafta sürer: 32 barlık fincan günlükte fincan değildir", () => {
    const bars = buildPiecewiseBars(76, [
        { idx: 0, price: 85 }, { idx: 24, price: 100 },
        { idx: 32, price: 112 }, { idx: 48, price: 90 },
        { idx: 64, price: 111.5 }, { idx: 70, price: 105 },
        { idx: 75, price: 110.2 }
    ], 0.4);
    const { highs, lows } = findPivots(bars, 4);
    const pat = detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'log');
    assert.ok(!pat || pat.conceptKey !== 'cup_handle');
});

// ---------------------------------------------------------------------------
test('[EM] Elmas Tepe: genişleyen sol yarı + daralan sağ yarı, sağ alt kenarın kırılımı', () => {
    // Sağ alt dönüş noktasından (60) küçük tepki, ardından sağ alt kenarın kırılımı
    const bars = buildPiecewiseBars(68, [
        { idx: 0, price: 60 }, { idx: 30, price: 98 },
        { idx: 34, price: 95 }, { idx: 42, price: 112 },
        { idx: 48, price: 90 }, { idx: 56, price: 106 },
        { idx: 60, price: 99 }, { idx: 62, price: 102 },
        { idx: 65, price: 95 }, { idx: 67, price: 92 }
    ], 0.5);
    const { highs, lows } = findPivots(bars, 3);
    const pat = detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'log');
    assert.ok(pat, 'elmas bulunmalı');
    assert.equal(pat.name, 'Elmas Tepe');
    assert.equal(pat.conceptKey, 'diamond_top');
    assert.equal(pat.breakoutDir, 'bear');
    assert.equal(pat.measure.rule, 'height');
    assert.ok(Math.abs(pat.measure.height - (pat.initRes - pat.initSup)) < 1e-9);
    assert.ok(CONCEPTS.diamond_top && CONCEPTS.diamond_bottom);
    // [BUL] diamondt: hedefe ulaşma yukarı %65 / aşağı %63, ölçüm kırılım fiyatından
    assert.deepEqual(pat.measure.meet, { up: 0.65, down: 0.63 });
    assert.equal(pat.measure.anchorDown, null);
});

function roundingBottomBars({ vShape = false } = {}) {
    const kf = [{ idx: 0, price: 90 }, { idx: 15, price: 100 }];
    for (let i = 16; i <= 75; i++) {
        const x = (i - 45) / 30;
        kf.push({ idx: i, price: vShape ? 80 + 20 * Math.abs(x) : 80 + 20 * x * x });
    }
    kf.push({ idx: 76, price: 101.5 }, { idx: 77, price: 103 }, { idx: 78, price: 104 });
    return buildPiecewiseBars(79, kf, 0.4);
}

test('[EM]/[BUL] Çanak Dip: kademeli eğrisel taban ve sol kenarın kırılımı; V dönüşü çanak değildir', () => {
    const bars = roundingBottomBars();
    const { highs, lows } = findPivots(bars, 4);
    const pat = detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'log');
    assert.ok(pat, 'çanak dip bulunmalı');
    assert.equal(pat.conceptKey, 'rounding_bottom');
    assert.equal(pat.breakoutDir, 'bull');
    assert.ok(CONCEPTS.rounding_bottom && CONCEPTS.rounding_top);
    // [BUL] roundb: yükseklik sol kenar − en düşük dip, × %65, sağ kenara eklenir
    assert.deepEqual(pat.measure.meet, { up: 0.65 });
    assert.equal(pat.measure.anchorUp, pat.initRes);

    const vBars = roundingBottomBars({ vShape: true });
    const v = findPivots(vBars, 4);
    const vPat = detectReversalPatterns(vBars, v.highs, v.lows, calcATR(vBars, 14), null, false, 'log');
    assert.ok(!vPat || vPat.conceptKey !== 'rounding_bottom', 'keskin V dönüşü çanak sayılmaz');
});

test('parabol uydurma: kusursuz parabolde R² = 1 ve tepe noktası doğru yerde', () => {
    const bars = [];
    for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        bars.push({ close: 5 * (t - 0.4) ** 2 + 2 });
    }
    const fit = fitParabola(bars, 0, 40);
    assert.ok(Math.abs(fit.a - 5) < 1e-6);
    assert.ok(Math.abs(fit.vertexT - 0.4) < 1e-6);
    assert.ok(fit.r2 > 0.999999);
});

test("[ON]/[BUL] Yüksek ve Sıkı Bayrak: 8 haftada ≥%90 direk + 3–5 hafta, ≤%25 sıkı bayrak", () => {
    const bars = buildPiecewiseBars(73, [
        { idx: 0, price: 20 }, { idx: 20, price: 20 },
        { idx: 50, price: 40 }, { idx: 60, price: 34 },
        { idx: 66, price: 38 }, { idx: 70, price: 39 },
        { idx: 71, price: 41.5 }, { idx: 72, price: 42 }
    ], 0.3);
    const { highs, lows } = findPivots(bars, 3);
    const pat = detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'log');
    assert.ok(pat, 'yüksek ve sıkı bayrak bulunmalı');
    assert.equal(pat.conceptKey, 'high_tight_flag');
    assert.equal(pat.breakoutDir, 'bull');
    assert.equal(pat.measure.rule, 'pole');
    assert.ok(pat.measure.ratio >= 1.9);
    assert.ok(CONCEPTS.high_tight_flag);

    // Direk yalnız %40 ise (kitaptaki %90'ın altında) yüksek ve sıkı bayrak değildir
    const weak = buildPiecewiseBars(73, [
        { idx: 0, price: 20 }, { idx: 20, price: 20 },
        { idx: 50, price: 28 }, { idx: 60, price: 25 },
        { idx: 66, price: 27 }, { idx: 70, price: 27.6 },
        { idx: 71, price: 29 }, { idx: 72, price: 29.4 }
    ], 0.2);
    const w = findPivots(weak, 3);
    const wPat = detectReversalPatterns(weak, w.highs, w.lows, calcATR(weak, 14), null, false, 'log');
    assert.ok(!wPat || wPat.conceptKey !== 'high_tight_flag');
});

// ---------------------------------------------------------------------------
// Bulkowski (thepatternsite.com) sayfalarından doğrulanan kurallar
function hsTopBars(neck1, neck2) {
    return buildPiecewiseBars(78, [
        { idx: 0, price: 88 }, { idx: 20, price: 98 },
        { idx: 30, price: 112 }, { idx: 38, price: neck1 },
        { idx: 48, price: 124 }, { idx: 58, price: neck2 },
        { idx: 66, price: 113 }, { idx: 74, price: neck2 + 0.5 },
        { idx: 75, price: neck2 - 5 }, { idx: 77, price: neck2 - 7 }
    ], 0.5);
}

test('[BUL] OBO: aşağı eğimli boyunda onay sağ koltuk altının altında; TP1 = baş-boyun × %51', () => {
    const bars = hsTopBars(102, 98);
    const { highs, lows } = findPivots(bars, 4);
    const pat = detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'log');
    assert.ok(pat);
    assert.equal(pat.conceptKey, 'head_shoulders');
    // Kırılım çizgisi sağ koltuk altı seviyesinde yatay
    assert.equal(pat.l1.price, pat.l2.price);
    assert.deepEqual(pat.measure.meet, { down: 0.51 });

    const atr = calcATR(bars, 14);
    const plan = buildTradePlan({ bars, pat, dir: 'bear', atrArr: atr, lastAtr: atr[bars.length - 1], scaleMode: 'log', useMtfWalls: false });
    const expTp1 = plan.entry / Math.pow(pat.measure.ratio, 0.51);
    const expTp2 = plan.entry / Math.min(pat.measure.ratio, 2.5);
    assert.ok(Math.abs(plan.tp1 - expTp1) < 1e-6, `TP1 ${plan.tp1} ≠ ${expTp1}`);
    assert.ok(Math.abs(plan.tp2 - expTp2) < 1e-6);

    // Yukarı eğimli boyunda çizgi eğimli kalır
    const up = hsTopBars(98, 102);
    const u = findPivots(up, 4);
    const upPat = detectReversalPatterns(up, u.highs, u.lows, calcATR(up, 14), null, false, 'log');
    assert.ok(upPat && upPat.conceptKey === 'head_shoulders');
    assert.ok(upPat.l2.price > upPat.l1.price);
});

test('[BUL] üçlü tepe onayı formasyondaki en düşük vadinin altında; ikili tepe oranı %54', () => {
    const bars = buildPiecewiseBars(78, [
        { idx: 0, price: 86 }, { idx: 18, price: 96 },
        { idx: 26, price: 112.0 }, { idx: 35, price: 98.0 },
        { idx: 44, price: 112.4 }, { idx: 53, price: 99.5 },
        { idx: 62, price: 111.7 }, { idx: 74, price: 100.5 },
        { idx: 77, price: 94.2 }
    ], 0.35);
    const { highs, lows } = findPivots(bars, 3);
    const pat = detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'log');
    assert.ok(pat && pat.conceptKey === 'triple_top', pat && pat.name);
    assert.equal(pat.l1.price, pat.l2.price, 'yatay çizgi');
    assert.ok(Math.abs(pat.l1.price - Math.min(...lows.filter(l => l.idx > 26 && l.idx < 62).map(l => l.price))) < 1e-9);
    assert.deepEqual(pat.measure.meet, { down: 0.49 });
});

test('[BUL] yüksek ve sıkı bayrak: TP1 = bayrak dibi + direğin yarısı', () => {
    const bars = buildPiecewiseBars(73, [
        { idx: 0, price: 20 }, { idx: 20, price: 20 },
        { idx: 50, price: 40 }, { idx: 60, price: 34 },
        { idx: 66, price: 38 }, { idx: 70, price: 39 },
        { idx: 71, price: 41.5 }, { idx: 72, price: 42 }
    ], 0.3);
    const { highs, lows } = findPivots(bars, 3);
    const pat = detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'lin');
    assert.ok(pat && pat.conceptKey === 'high_tight_flag');
    const atr = calcATR(bars, 14);
    const plan = buildTradePlan({ bars, pat, dir: 'bull', atrArr: atr, lastAtr: atr[bars.length - 1], scaleMode: 'lin', useMtfWalls: false });
    const exp = pat.measure.anchorUp + pat.measure.height * 0.5;
    assert.ok(Math.abs(plan.tp1 - exp) < 1e-6, `TP1 ${plan.tp1} ≠ ${exp}`);
    assert.ok(Math.abs(plan.tp2 - (plan.entry + pat.measure.height)) < 1e-6, 'TP2 tam direk');
});

test('[BUL] Genişleyen Dip: öncül düşüşle gelen megafon, oranlar yukarı %65 / aşağı %41', () => {
    const t0 = 1_700_000_000;
    const bars = [];
    for (let i = 0; i < 25; i++) {
        const c = 125 - i;
        bars.push({ time: t0 + i * 86400, open: c + 0.3, high: c + 0.6, low: c - 0.6, close: c, volume: 100000 });
    }
    const u1 = { idx: 29, price: 105 }, u2 = { idx: 61, price: 113 };
    const l1 = { idx: 31, price: 96 }, l2 = { idx: 63, price: 89 };
    for (let i = 25; i <= 68; i++) {
        const r = lineValAt(u1, u2, i, true), s = lineValAt(l1, l2, i, true);
        const mid = (r + s) / 2;
        let open = mid - 0.3, close = mid + 0.3, high = mid + (r - s) * 0.25, low = mid - (r - s) * 0.25;
        if (i === u1.idx || i === 45 || i === u2.idx) { high = r; close = r - 0.7; open = close - 0.4; }
        if (i === l1.idx || i === l2.idx) { low = s; close = s + 0.7; open = close + 0.4; }
        bars.push({ time: t0 + i * 86400, open, high: Math.min(high, r), low: Math.max(low, s), close, volume: 105000 });
    }
    const T = (p) => ({ ...p, time: bars[p.idx].time });
    const pat = evaluateCandidate(bars, T(u1), T(u2), T(l1), T(l2), false, calcATR(bars, 14), null, false, 'log');
    assert.ok(pat);
    assert.equal(pat.name, 'Genişleyen Dip (Megafon)');
    assert.equal(pat.bias, 'NÖTR');
    assert.deepEqual(pat.measure.meet, { up: 0.65, down: 0.41 });
});
