import test from 'node:test';
import assert from 'node:assert/strict';

import { calcATR, calcSupertrend } from '../js/indicators.js';
import { buildTradePlan, runMiniBacktest } from '../js/tradePlanAndBacktest.js';
import { buildSymbolContext, buildSymbolReport, buildSymbolReportText } from '../js/symbolReport.js';
import { CONCEPTS } from '../js/glossaryData.js';
import { DEFAULT_OPTS } from '../js/cloudSyncUtils.js';

function makeTrendThenReversalBars() {
    const bars = [];
    let price = 100;
    const baseTime = 1700000000;
    // 45 bar güçlü yükseliş trendi
    for (let i = 0; i < 45; i++) {
        const open = price;
        const close = price * 1.012;
        const high = close * 1.005;
        const low = open * 0.996;
        bars.push({ time: baseTime + i * 86400, open, high, low, close, volume: 1000 });
        price = close;
    }
    // 25 bar sert düşüş dönüşü
    for (let i = 45; i < 70; i++) {
        const open = price;
        const close = price * 0.975;
        const high = open * 1.004;
        const low = close * 0.994;
        bars.push({ time: baseTime + i * 86400, open, high, low, close, volume: 1400 });
        price = close;
    }
    return bars;
}

function makeSimplePattern(bars, dir = 'bull', boIdx = 30) {
    const p1 = bars[10];
    const p2 = bars[boIdx];
    return {
        name: dir === 'bull' ? 'Yükselen Üçgen' : 'Alçalan Üçgen',
        conceptKey: dir === 'bull' ? 'asc_triangle' : 'desc_triangle',
        breakoutDir: dir,
        breakoutIdx: boIdx,
        u1: { idx: 10, time: p1.time, price: p1.high * 1.02 },
        u2: { idx: boIdx, time: p2.time, price: p2.close * 0.99 },
        l1: { idx: 10, time: p1.time, price: p1.low * 0.96 },
        l2: { idx: boIdx, time: p2.time, price: p2.low * 0.98 },
        curRes: p2.close * 0.99,
        curSup: p2.low * 0.98,
        initRes: p1.high * 1.06,
        initSup: p1.low * 0.94,
        score: 30,
        quality: 80
    };
}

test('calcSupertrend short input returns ready: false cleanly', () => {
    const tiny = makeTrendThenReversalBars().slice(0, 8);
    const st = calcSupertrend(tiny, 10, 3.0);
    assert.equal(st.ready, false);
    assert.equal(st.last.dir, 'neutral');
    assert.equal(st.last.value, null);
});

test('calcSupertrend detects bull trend, bear flip, and cleanly separates whitespace series', () => {
    const bars = makeTrendThenReversalBars();
    const bullOnly = bars.slice(0, 44);
    const stBull = calcSupertrend(bullOnly, 10, 3.0);

    assert.equal(stBull.ready, true);
    assert.equal(stBull.last.dir, 'bull');
    assert.ok(Number.isFinite(stBull.last.value) && stBull.last.value < bullOnly[bullOnly.length - 1].close);

    // Yükselişte bull destek hattı geriye doğru düşmez (ratchet kuralı)
    for (let i = 20; i < bullOnly.length; i++) {
        if (stBull.dir[i] === 1 && stBull.dir[i - 1] === 1) {
            assert.ok(stBull.line[i] >= stBull.line[i - 1] - 1e-9, `Bull Supertrend ratchets upward at bar ${i}`);
        }
    }

    // Sert düşüş sonrası ayı yönüne dönmeli
    const stFull = calcSupertrend(bars, 10, 3.0);
    assert.equal(stFull.ready, true);
    assert.equal(stFull.last.dir, 'bear');
    assert.ok(Number.isFinite(stFull.last.value) && stFull.last.value > bars[bars.length - 1].close);

    // Aynı barda hem bullSeries hem bearSeries dolu olmamalı (çizgi atlamasını önler)
    for (let i = 0; i < bars.length; i++) {
        const hasBull = Number.isFinite(stFull.bullSeries[i]?.value);
        const hasBear = Number.isFinite(stFull.bearSeries[i]?.value);
        assert.ok(!(hasBull && hasBear), `Bar ${i} cannot have both bull and bear Supertrend values`);
    }
});

test('buildTradePlan trailingRunner enforces breakeven floor and locks R when Supertrend advances', () => {
    const bars = makeTrendThenReversalBars().slice(0, 44);
    const atrArr = calcATR(bars, 14);
    const pat = makeSimplePattern(bars, 'bull', 20);
    const entry = bars[20].close;

    // 1) Supertrend girişin altındayken -> Başabaş tabanı (entry) korunur
    const stBelowEntry = {
        ready: true,
        last: { dir: 'bull', value: entry * 0.94, prevDir: 'bull', flipped: false }
    };
    const planFloor = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: atrArr[atrArr.length - 1],
        supertrend: stBelowEntry
    });
    assert.ok(planFloor.trailingRunner?.ready);
    assert.equal(planFloor.trailingRunner.activeStop, entry);
    assert.equal(planFloor.trailingRunner.aboveBreakeven, false);
    assert.equal(planFloor.trailingRunner.lockedR, 0);
    assert.equal(planFloor.trailingRunner.aligned, true);
    assert.equal(planFloor.trailingRunner.flippedAgainst, false);

    // 2) Supertrend girişin üstüne çıktığında -> Kâr kilitlenir (activeStop === stLine, lockedR > 0)
    const stAboveEntry = {
        ready: true,
        last: { dir: 'bull', value: entry * 1.08, prevDir: 'bull', flipped: false }
    };
    const planLocked = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: atrArr[atrArr.length - 1],
        supertrend: stAboveEntry
    });
    assert.equal(planLocked.trailingRunner.activeStop, entry * 1.08);
    assert.equal(planLocked.trailingRunner.aboveBreakeven, true);
    assert.ok(planLocked.trailingRunner.lockedR > 0);

    // 3) Supertrend ters yöne döndüğünde -> flippedAgainst true, activeStop yine başabaşta kalır
    const stFlipped = {
        ready: true,
        last: { dir: 'bear', value: entry * 1.15, prevDir: 'bull', flipped: true }
    };
    const planFlipped = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: atrArr[atrArr.length - 1],
        supertrend: stFlipped
    });
    assert.equal(planFlipped.trailingRunner.aligned, false);
    assert.equal(planFlipped.trailingRunner.flippedAgainst, true);
    assert.equal(planFlipped.trailingRunner.activeStop, entry);

    // 4) SHORT işlemde Supertrend girişin altına inerse kâr kilitlenir
    const shortBars = makeTrendThenReversalBars();
    const shortAtr = calcATR(shortBars, 14);
    const shortPat = makeSimplePattern(shortBars, 'bear', 50);
    const shortEntry = shortBars[50].close;
    const stShortLocked = {
        ready: true,
        last: { dir: 'bear', value: shortEntry * 0.90, prevDir: 'bear', flipped: false }
    };
    const planShort = buildTradePlan({
        bars: shortBars,
        pat: shortPat,
        dir: 'bear',
        atrArr: shortAtr,
        lastAtr: shortAtr[shortAtr.length - 1],
        supertrend: stShortLocked
    });
    assert.equal(planShort.trailingRunner.activeStop, shortEntry * 0.90);
    assert.equal(planShort.trailingRunner.aboveBreakeven, true);
    assert.ok(planShort.trailingRunner.lockedR > 0);
});

test('runMiniBacktest returns numeric runnerNetR and runnerProfitFactor fields', () => {
    const shortBars = makeTrendThenReversalBars().slice(0, 50);
    const emptyBt = runMiniBacktest(shortBars, 5, calcATR(shortBars, 14));
    assert.equal(emptyBt.runnerNetR, 0);
    assert.equal(emptyBt.runnerProfitFactor, 0);

    const bars = makeTrendThenReversalBars();
    const bt = runMiniBacktest(bars, 4, calcATR(bars, 14));
    assert.equal(typeof bt.runnerNetR, 'number');
    assert.equal(typeof bt.runnerProfitFactor, 'number');
    assert.ok(Number.isFinite(bt.runnerNetR));
    assert.ok(Number.isFinite(bt.runnerProfitFactor));
});

test('symbolReport context/export text, glossary entry, and Firestore DEFAULT_OPTS compatibility', () => {
    assert.ok(CONCEPTS.supertrend_runner, 'supertrend_runner glossary concept must exist');
    assert.ok(CONCEPTS.supertrend_runner.nedir.length > 20);
    assert.ok(CONCEPTS.supertrend_runner.neSoyler.length > 20);
    assert.ok(CONCEPTS.supertrend_runner.nasil.length > 20);

    // Tam Bulut Senkronizasyonu: DEFAULT_OPTS artık supertrend içerir (firestore.rules ile uyumlu)
    assert.equal(DEFAULT_OPTS.supertrend, true, 'DEFAULT_OPTS must include supertrend: true for full cloud sync');

    const bars = makeTrendThenReversalBars().slice(0, 44);
    const atrArr = calcATR(bars, 14);
    const pat = makeSimplePattern(bars, 'bull', 20);
    const plan = buildTradePlan({
        bars,
        pat,
        dir: 'bull',
        atrArr,
        lastAtr: atrArr[atrArr.length - 1],
        supertrend: { ready: true, last: { dir: 'bull', value: bars[20].close * 1.07, prevDir: 'bull', flipped: false } }
    });

    const input = {
        symbol: 'BTCUSDT',
        timeframe: '1d',
        source: 'Binance',
        bars,
        analysis: {
            pat,
            plan,
            totalScore: 82,
            backtest: { closed: 6, winRate: 67, profitFactor: 2.1, expectancyR: 0.45, netR: 2.7, runnerNetR: 4.15, runnerProfitFactor: 3.1, maxConsecLoss: 1 }
        }
    };
    const ctx = buildSymbolContext(input);

    assert.ok(ctx.tradePlan.trailingRunner);
    assert.equal(ctx.tradePlan.trailingRunner.aboveBreakeven, true);
    assert.equal(ctx.backtest.runnerNetR, 4.15);
    assert.equal(ctx.backtest.runnerProfitFactor, 3.1);

    const prompt = buildSymbolReportText(buildSymbolReport(input));
    assert.match(prompt, /TP1 Sonrası Takip \(Supertrend \(10, 3\)\)/);
    assert.match(prompt, /TP1 Sonrası Supertrend Takibiyle: Net \+4\.15R \(Kâr Faktörü: 3\.1\)/);
});

test('calcSupertrend segments split multi-flip trends cleanly without overlap or cross-gap bridges', () => {
    const base = makeTrendThenReversalBars();
    // 3. faz: tekrar güçlü yükseliş (bull -> bear -> bull)
    let price = base[base.length - 1].close;
    const lastTime = base[base.length - 1].time;
    const bars = base.slice();
    for (let i = 1; i <= 35; i++) {
        const open = price;
        const close = price * 1.022;
        const high = close * 1.006;
        const low = open * 0.995;
        bars.push({ time: lastTime + i * 86400, open, high, low, close, volume: 1600 });
        price = close;
    }

    const st = calcSupertrend(bars, 10, 3.0);
    assert.equal(st.ready, true);
    assert.ok(Array.isArray(st.segments) && st.segments.length >= 3, 'Expected at least 3 alternating bull/bear/bull segments');

    let totalPoints = 0;
    let prevMaxTime = -Infinity;
    for (let s = 0; s < st.segments.length; s++) {
        const seg = st.segments[s];
        assert.ok(seg.dir === 'bull' || seg.dir === 'bear');
        assert.ok(seg.points.length >= 1);
        if (s > 0) {
            assert.notEqual(seg.dir, st.segments[s - 1].dir, 'Adjacent segments must alternate direction');
        }
        for (let k = 0; k < seg.points.length; k++) {
            const pt = seg.points[k];
            assert.ok(pt.time > prevMaxTime, 'Segment timestamps must be strictly increasing with zero overlap');
            assert.ok(Number.isFinite(pt.value));
            if (k > 0) {
                if (seg.dir === 'bull') {
                    assert.ok(pt.value >= seg.points[k - 1].value - 1e-9, 'Bull segment must ratchet upward / flat only');
                } else {
                    assert.ok(pt.value <= seg.points[k - 1].value + 1e-9, 'Bear segment must ratchet downward / flat only');
                }
            }
            prevMaxTime = pt.time;
            totalPoints++;
        }
    }

    const validBarCount = st.line.filter(Number.isFinite).length;
    assert.equal(totalPoints, validBarCount, 'Segments must cover every valid Supertrend bar exactly once');
});

