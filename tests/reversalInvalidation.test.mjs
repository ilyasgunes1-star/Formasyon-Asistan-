// B1 (docs/mantik-denetimi.md): dönüş formasyonu sağ omuzdan sonra başın ötesine kapanışla bozulduysa sinyal vermemeli
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcATR, findPivots } from '../js/indicators.js';
import { detectReversalPatterns } from '../js/patternEngine.js';

function barsFromKnots(knots) {
    const bars = [];
    for (let k = 0; k < knots.length - 1; k++) {
        const [i0, p0] = knots[k];
        const [i1, p1] = knots[k + 1];
        for (let i = i0; i < i1 || (k === knots.length - 2 && i === i1); i++) {
            const c = p0 + (p1 - p0) * (i - i0) / (i1 - i0);
            bars.push({ time: 1700000000 + i * 86400, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 100000 });
            if (i === i1) break;
        }
    }
    return bars;
}

function detect(bars) {
    const { highs, lows } = findPivots(bars, 4);
    return detectReversalPatterns(bars, highs, lows, calcATR(bars, 14), null, false, 'linear');
}

test('B1: sağ omuzdan sonra başın altına kapanan TOBO elenir', () => {
    // Belgedeki örnek: 51. mumda kapanış 85 < baş 90 → formasyon bozulmuş
    const broken = barsFromKnots([[0, 130], [15, 100], [20, 110], [27, 90], [34, 110], [40, 100], [44, 105], [50, 85], [56, 115], [58, 117]]);
    const pat = detect(broken);
    assert.ok(!pat || pat.conceptKey !== 'inv_head_shoulders', `bozulmuş TOBO hâlâ üretiliyor: ${pat && pat.name}`);
});

test('B1: baş seviyesini koruyan sağlam TOBO hâlâ bulunur', () => {
    const ok = barsFromKnots([[0, 130], [15, 100], [20, 110], [27, 90], [34, 110], [41, 100], [50, 113], [52, 116]]);
    const pat = detect(ok);
    assert.ok(pat && pat.conceptKey === 'inv_head_shoulders', `sağlam TOBO bulunamadı: ${pat && pat.name}`);
});
