import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildSignalSnapshot,
    renderMiniChartSvg,
    renderTrackedSignalCardHtml,
    renderExpandedSignalModalHtml
} from '../js/journalCardRenderer.js';

function makeSampleBars(count = 50) {
    const bars = [];
    const t0 = 1730000000;
    for (let i = 0; i < count; i++) {
        const base = 100 + i * 0.4;
        bars.push({
            time: t0 + i * 86400,
            open: base - 0.5,
            high: base + 1.5,
            low: base - 1.2,
            close: base + 0.6,
            volume: 100000 + i * 1000
        });
    }
    return bars;
}

test('Journal Cards: buildSignalSnapshot extracts candles, pattern lines, and metadata cleanly', () => {
    const bars = makeSampleBars(55);
    const analysis = {
        totalScore: 84,
        pat: {
            name: 'Yükselen Üçgen',
            u1: { idx: 20, price: 118 },
            u2: { idx: 48, price: 121 },
            l1: { idx: 22, price: 108 },
            l2: { idx: 50, price: 119 },
            breakoutIdx: 53,
            breakoutDir: 'bull',
            quality: 88,
            uTouches: 3,
            lTouches: 2
        },
        candle: {
            found: true,
            name: 'Boğa Marubozu',
            volRatio: 1.85
        },
        plan: {
            dir: 'bull',
            entry: 122,
            sl: 117,
            tp1: 129,
            tp2: 135,
            rr1: 1.4,
            rr2: 2.6,
            lastClose: 123
        }
    };

    const snap = buildSignalSnapshot({ bars, analysis, scaleMode: 'log' });
    assert.ok(snap);
    assert.equal(snap.isLog, true);
    assert.ok(snap.candles.length >= 28);
    assert.equal(snap.lines.length, 2);
    assert.equal(snap.lines[0].type, 'upper');
    assert.equal(snap.lines[1].type, 'lower');
    assert.equal(snap.meta.patQuality, 88);
    assert.equal(snap.meta.candleVolRatio, 1.9);
    assert.equal(snap.meta.isBreakout, true);
});

test('Journal Cards: renderMiniChartSvg and renderTrackedSignalCardHtml render both snapshot and fallback cards', () => {
    const entry = {
        id: 'sig_1',
        symbol: 'BTCUSDT',
        tf: '1d',
        dir: 'bull',
        patName: 'Yükselen Üçgen',
        candleName: 'Boğa Marubozu',
        patQuality: 84,
        entry: 122,
        sl: 117,
        tp1: 129,
        tp2: 135,
        lastPrice: 125.5,
        liveR: 0.7,
        realizedR: null,
        status: 'OPEN',
        riskAmount: 100,
        createdAt: 1730000000000
    };

    const bars = makeSampleBars(45);
    const snap = buildSignalSnapshot({
        bars,
        analysis: {
            pat: {
                name: 'Yükselen Üçgen',
                u1: { idx: 15, price: 122 },
                u2: { idx: 40, price: 122 },
                l1: { idx: 16, price: 110 },
                l2: { idx: 42, price: 119 },
                breakoutIdx: 43,
                breakoutDir: 'bull',
                quality: 86,
                uTouches: 3,
                lTouches: 3
            },
            candle: { found: true, name: 'Boğa Marubozu', volRatio: 1.7 },
            plan: { dir: 'bull', entry: 122, sl: 117, tp1: 129, tp2: 135, rr1: 1.4, rr2: 2.6 }
        },
        scaleMode: 'log'
    });

    const svgWithSnap = renderMiniChartSvg(entry, snap, v => Number(v).toFixed(2));
    assert.ok(svgWithSnap.includes('<svg'));
    assert.ok(svgWithSnap.includes('GİRİŞ 122.00'));
    assert.ok(svgWithSnap.includes('SL 117.00'));
    assert.ok(svgWithSnap.includes('TP1 129.00'));
    assert.ok(svgWithSnap.includes('TP2 135.00'));
    assert.ok(svgWithSnap.includes('<path'));

    const cardHtml = renderTrackedSignalCardHtml(entry, snap, v => Number(v).toFixed(2), s => String(s));
    assert.ok(cardHtml.includes('BTCUSDT'));
    assert.ok(cardHtml.includes('Yükselen Üçgen'));
    assert.ok(cardHtml.includes('Boğa Marubozu'));
    assert.ok(cardHtml.includes('Formasyon Kalitesi'));
    assert.ok(!cardHtml.includes('Güven Skoru'));
    assert.ok(cardHtml.includes('İşlem Planı'));

    // Fallback without snapshot (e.g. synced from another device)
    const svgFallback = renderMiniChartSvg(entry, null, v => Number(v).toFixed(2));
    assert.ok(svgFallback.includes('<svg'));
    assert.ok(svgFallback.includes('Seviye Önizlemesi'));

    // Expanded modal view (large SVG + full details)
    const expandedHtml = renderExpandedSignalModalHtml(entry, snap, v => Number(v).toFixed(2), s => String(s));
    assert.ok(expandedHtml.includes('viewBox="0 0 820 330"'));
    assert.ok(expandedHtml.includes('Formasyon Kalitesi'));
    assert.ok(expandedHtml.includes('Ana Grafikte Aç'));
});
