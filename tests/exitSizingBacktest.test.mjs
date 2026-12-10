import test from 'node:test';
import assert from 'node:assert/strict';
import { EXIT_VARIANTS, simulateExit, buildRandomEntryStream, simulateStream, dropOverlaps, medianHoldDays, nearestHoldId, evaluateExitValue, SIZING_GRID, simulateSizedPortfolio, spyTrendEquity, MAX_DD_PCT, selectSizingCandidate, evaluatePreExam } from '../js/exitSizingBacktest.js';
import { prepareSymbol, simulateFixedTrades } from '../js/momentumBacktest.js';

const DAY = 86400;
const T0 = Date.UTC(2012, 0, 2) / 1000;
const FEE = 0.0015;

/** Adım dizisinden bar üretir: open = önceki kapanış, close = open + adım, yüksek/düşük ±1 (TR = |adım| + 2). */
function barsFromSteps(steps, start = 100) {
    const out = [];
    let c = start;
    steps.forEach((s, k) => {
        const o = c;
        c = o + s;
        out.push({ time: T0 + k * DAY, open: o, high: Math.max(o, c) + 1, low: Math.min(o, c) - 1, close: c, volume: 1000 });
    });
    return out;
}

const feeR = (entry, risk) => (entry * FEE) / risk;

function lcg(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

test('EXIT_VARIANTS sırası ve hold günleri sabit', () => {
    assert.deepEqual(EXIT_VARIANTS.map(v => v.id), ['e0_mevcut', 'h10', 'h20', 'h45', 't_atr', 't_st']);
    assert.deepEqual(EXIT_VARIANTS.filter(v => v.kind === 'hold').map(v => v.holdDays), [10, 20, 45]);
    assert.deepEqual(EXIT_VARIANTS.filter(v => v.kind === 'stop').map(v => v.id), ['e0_mevcut', 't_atr', 't_st']);
    assert.ok(Object.isFrozen(EXIT_VARIANTS));
});

test('simulateExit: h10 girişten itibaren 10. barın kapanışında çıkar', () => {
    const bars = barsFromSteps(new Array(120).fill(0.5));
    const prep = prepareSymbol('AAA', bars);
    const i = 30;
    const t = simulateExit(prep, i, 'h10');
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    assert.equal(t.entryIdx, i + 1);
    assert.equal(t.exitIdx, i + 10);
    assert.equal(t.holdDays, 10);
    assert.equal(t.symbol, 'AAA');
    assert.equal(t.exitId, 'h10');
    assert.ok(Math.abs(t.r - ((bars[i + 10].close - entry) / risk - feeR(entry, risk))) < 1e-9);
    assert.ok(Math.abs(t.pctRet - (t.r * risk) / entry) < 1e-12);
});

test('simulateExit: çıkış penceresi veri dışına taşarsa null', () => {
    const bars = barsFromSteps(new Array(80).fill(0.5));
    const prep = prepareSymbol('AAA', bars);
    assert.equal(simulateExit(prep, 60, 'h45'), null);
    assert.equal(simulateExit(prep, 60, 't_atr'), null);
    assert.equal(simulateExit(prep, 79, 'h10'), null);
});

test('simulateExit: e0_mevcut momentumBacktest simulateFixedTrades ile aynı r\'yi verir', () => {
    const rnd = lcg(5);
    const steps = Array.from({ length: 400 }, () => (rnd() - 0.48) * 3);
    const bars = barsFromSteps(steps, 200);
    const prep = prepareSymbol('BBB', bars);
    let checked = 0;
    for (const i of [60, 120, 200, 260]) {
        const ref = simulateFixedTrades(prep, [i])[0];
        const t = simulateExit(prep, i, 'e0_mevcut');
        if (!ref) { assert.equal(t, null); continue; }
        assert.equal(Number(t.r.toFixed(3)), ref.r);
        assert.equal(t.exitTime, ref.exitTime);
        checked++;
    }
    assert.ok(checked >= 3);
});

test('simulateExit: t_atr en yüksek kapanış − 3×ATR iz stopu yalnız yukarı kayar, değince stoptan çıkar', () => {
    // 50 bar yükseliş, sonra düşüş; TR sabit 2,5 → ATR 2,5
    const bars = barsFromSteps([...new Array(50).fill(0.5), ...new Array(40).fill(-0.5)]);
    const prep = prepareSymbol('AAA', bars);
    const i = 30;
    const t = simulateExit(prep, i, 't_atr');
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    const peak = bars[49].close;
    const stop = peak - 3 * prep.atr[49];
    // düşüşte low = close − 1; stop'a değen ilk bar
    let f = 50;
    while (bars[f].low > stop) f++;
    assert.equal(t.exitIdx, f);
    assert.ok(Math.abs(t.r - ((stop - entry) / risk - feeR(entry, risk))) < 1e-9);
});

test('simulateExit: t_atr gap ile stop altı açılışta açılıştan çıkar, kayıp en çok 2,5R', () => {
    const bars = barsFromSteps(new Array(100).fill(0.5));
    const i = 30;
    const g = bars[i + 1].open - 20;
    bars[i + 2] = { ...bars[i + 2], open: g, high: g + 1, low: g - 1, close: g };
    const prep = prepareSymbol('AAA', bars);
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    for (const id of ['t_atr', 't_st']) {
        const t = simulateExit(prep, i, id);
        assert.equal(t.exitIdx, i + 2, id);
        assert.ok(Math.abs(t.r - (-2.5 - feeR(entry, risk))) < 1e-9, id);
    }
});

test('simulateExit: t_st Supertrend yönü -1 olduğu ilk barın kapanışında çıkar', () => {
    const bars = barsFromSteps([...new Array(50).fill(0.5), ...new Array(40).fill(-0.5)]);
    const prep = prepareSymbol('AAA', bars);
    const i = 30;
    const t = simulateExit(prep, i, 't_st');
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    let f = i + 1;
    while (prep.st.dir[f] !== -1) f++;
    assert.ok(f > 50 && f < i + 1 + 45);
    assert.equal(t.exitIdx, f);
    assert.ok(Math.abs(t.r - ((bars[f].close - entry) / risk - feeR(entry, risk))) < 1e-9);
});

test('simulateExit: t_atr ve t_st 45 bar dolunca son barın kapanışında çıkar', () => {
    const bars = barsFromSteps(new Array(120).fill(0.5));
    const prep = prepareSymbol('AAA', bars);
    const i = 30;
    const entry = bars[i + 1].open;
    const risk = 2 * prep.atr[i];
    for (const id of ['t_atr', 't_st']) {
        const t = simulateExit(prep, i, id);
        assert.equal(t.exitIdx, i + 1 + 45, id);
        assert.equal(t.holdDays, 46, id);
        assert.ok(Math.abs(t.r - ((bars[i + 46].close - entry) / risk - feeR(entry, risk))) < 1e-9, id);
    }
});

test('simulateExit: t_atr kârdayken stop altına gap açılışta kâr açılıştan bir kez yazılır', () => {
    const bars = barsFromSteps(new Array(100).fill(0.5));
    const i = 30;
    const f = i + 30;
    const prepPre = prepareSymbol('AAA', bars);
    const entry = bars[i + 1].open;
    const g = bars[f - 1].close - 10; // iz stopu (≈ kapanış − 7,5) altında ama girişin üstünde
    assert.ok(g > entry);
    bars[f] = { ...bars[f], open: g, high: g + 1, low: g - 1, close: g };
    const prep = prepareSymbol('AAA', bars);
    const risk = 2 * prepPre.atr[i];
    const t = simulateExit(prep, i, 't_atr');
    assert.equal(t.exitIdx, f);
    assert.ok(Math.abs(t.r - ((g - entry) / risk - feeR(entry, risk))) < 1e-9);
});

function makePreps(spec) {
    // spec: [{symbol, len, offset}] — offset gün kaydırması (geç başlayan hisse)
    const m = new Map();
    for (const { symbol, len, offset = 0 } of spec) {
        const bars = barsFromSteps(new Array(len).fill(0.2)).map((b, k) => ({ ...b, time: T0 + (k + offset) * DAY }));
        m.set(symbol, prepareSymbol(symbol, bars));
    }
    return m;
}
const calendarOf = n => Array.from({ length: n }, (_, k) => T0 + k * DAY);

test('buildRandomEntryStream: aynı tohum aynı akış, gün başına en çok 2, tekrarsız', () => {
    const preps = makePreps(['A', 'B', 'C', 'D', 'E'].map(symbol => ({ symbol, len: 400 })));
    const cal = calendarOf(400);
    const s1 = buildRandomEntryStream(preps, cal, { seed: 3 });
    const s2 = buildRandomEntryStream(preps, cal, { seed: 3 });
    assert.deepEqual(s1, s2);
    assert.notDeepEqual(s1, buildRandomEntryStream(preps, cal, { seed: 4 }));
    const byDay = new Map();
    for (const e of s1) {
        if (!byDay.has(e.time)) byDay.set(e.time, []);
        byDay.get(e.time).push(e.symbol);
        assert.equal(preps.get(e.symbol).bars[e.i].time, e.time);
    }
    for (const syms of byDay.values()) {
        assert.ok(syms.length <= 2);
        assert.equal(new Set(syms).size, syms.length);
    }
    // ısınma 200, son bar hariç → 400 − 200 − 1 = 199 gün × 2
    assert.equal(s1.length, 199 * 2);
    for (let k = 1; k < s1.length; k++) assert.ok(s1[k].time >= s1[k - 1].time);
});

test('buildRandomEntryStream: o gün 1 uygun hisse varsa 1 seçer; ısınması olmayan seçilmez', () => {
    const preps = makePreps([{ symbol: 'A', len: 400 }, { symbol: 'B', len: 300, offset: 100 }]);
    const s = buildRandomEntryStream(preps, calendarOf(400), { seed: 1 });
    for (const e of s) assert.ok(e.i >= 200);
    const day250 = s.filter(e => e.time === T0 + 250 * DAY);
    assert.deepEqual(day250.map(e => e.symbol), ['A']);
    const day350 = s.filter(e => e.time === T0 + 350 * DAY);
    assert.equal(day350.length, 2);
});

test('buildRandomEntryStream: fromTime/toTime aralığı dışındaki günler seçilmez', () => {
    const preps = makePreps([{ symbol: 'A', len: 400 }, { symbol: 'B', len: 400 }]);
    const s = buildRandomEntryStream(preps, calendarOf(400), { fromTime: T0 + 300 * DAY, toTime: T0 + 309 * DAY });
    assert.equal(s.length, 20);
});

test('simulateStream ve dropOverlaps: aynı hissede açık işlem varken gelen giriş atılır, farklı hissede atılmaz', () => {
    const preps = makePreps([{ symbol: 'A', len: 400 }, { symbol: 'B', len: 400 }]);
    const stream = [
        { time: T0 + 250 * DAY, symbol: 'A', i: 250 },
        { time: T0 + 251 * DAY, symbol: 'B', i: 251 },
        { time: T0 + 255 * DAY, symbol: 'A', i: 255 },
        { time: T0 + 259 * DAY, symbol: 'A', i: 259 },
        { time: T0 + 395 * DAY, symbol: 'A', i: 395 }
    ];
    const trades = simulateStream(preps, stream, 'h10');
    assert.equal(trades.length, 4); // son giriş veri dışına taşar → null
    const kept = dropOverlaps(trades);
    // A@250: giriş 251, çıkış 260; A@255 (giriş 256) ve A@259 (giriş 260 = çıkış günü) atılır
    assert.deepEqual(kept.map(t => `${t.symbol}${t.entryIdx}`), ['A251', 'B252']);
});

test('medianHoldDays: [3,10,20] → 10; boş → null', () => {
    assert.equal(medianHoldDays([{ holdDays: 20 }, { holdDays: 3 }, { holdDays: 10 }]), 10);
    assert.equal(medianHoldDays([{ holdDays: 4 }, { holdDays: 10 }]), 7);
    assert.equal(medianHoldDays([]), null);
});

test('nearestHoldId: eşitlikte kısa olan; 14→h10, 15→h10, 16→h20, 32→h20, 33→h45', () => {
    assert.deepEqual([14, 15, 16, 32, 33, 40, 3].map(nearestHoldId), ['h10', 'h10', 'h20', 'h20', 'h45', 'h45', 'h10']);
});

const P3 = [{ id: 't1' }, { id: 't2' }, { id: 't3' }];
function ciFor(map) {
    // map: { exitId: [d1, d2, d3, union] }
    const ci = {};
    const uni = {};
    for (const [id, ds] of Object.entries(map)) {
        ci[id] = { t1: { deltaLo: ds[0] }, t2: { deltaLo: ds[1] }, t3: { deltaLo: ds[2] } };
        uni[id] = { tuneAll: { deltaLo: ds[3] } };
    }
    return { ci, uni };
}

test('evaluateExitValue: 2/3 dönemde deltaLo > 0 olan değer katar, 1/3 katmaz', () => {
    const { ci, uni } = ciFor({ e0_mevcut: [0.1, 0.02, -0.1, 0.03], t_atr: [0.1, -0.02, -0.1, 0.05], t_st: [-1, -1, -1, -1] });
    const res = evaluateExitValue({ medians: { e0_mevcut: 12, t_atr: 12, t_st: 5 }, ciByRef: { h10: ci, h20: ci, h45: ci }, unionCiByRef: { h10: uni, h20: uni, h45: uni }, periods: P3 });
    const row = id => res.rows.find(r => r.exitId === id);
    assert.deepEqual(res.rows.map(r => r.exitId), ['e0_mevcut', 't_atr', 't_st']);
    assert.equal(row('e0_mevcut').passCount, 2);
    assert.equal(row('e0_mevcut').adds, true);
    assert.equal(row('e0_mevcut').refId, 'h10');
    assert.equal(row('t_atr').adds, false);
    assert.equal(res.selected, 'e0_mevcut');
});

test('evaluateExitValue: referans medyan tutma süresine göre seçilir', () => {
    const good = ciFor({ e0_mevcut: [1, 1, 1, 1] });
    const bad = ciFor({ e0_mevcut: [-1, -1, -1, -1] });
    const res = evaluateExitValue({ medians: { e0_mevcut: 40 }, ciByRef: { h10: good.ci, h20: good.ci, h45: bad.ci }, unionCiByRef: { h10: good.uni, h20: good.uni, h45: bad.uni }, periods: P3 });
    assert.equal(res.rows[0].refId, 'h45');
    assert.equal(res.selected, null);
});

test('evaluateExitValue: iki aday katıyorsa birleşik deltaLo yüksek olan seçilir', () => {
    const { ci, uni } = ciFor({ e0_mevcut: [0.1, 0.1, 0.1, 0.02], t_atr: [0.1, 0.1, -0.1, 0.05], t_st: [0.1, 0.1, 0.1, 0.04] });
    const res = evaluateExitValue({ medians: { e0_mevcut: 12, t_atr: 12, t_st: 12 }, ciByRef: { h10: ci }, unionCiByRef: { h10: uni }, periods: P3 });
    assert.equal(res.selected, 't_atr');
});

test('evaluateExitValue: hiçbiri katmazsa selected null; medyanı olmayan değerlendirilmez', () => {
    const { ci, uni } = ciFor({ e0_mevcut: [-0.1, 0.1, -0.1, 0], t_atr: [0.1, 0.1, 0.1, 0.1], t_st: [-1, -1, -1, -1] });
    const res = evaluateExitValue({ medians: { e0_mevcut: 12, t_atr: null, t_st: 12 }, ciByRef: { h10: ci }, unionCiByRef: { h10: uni }, periods: P3 });
    assert.equal(res.rows.find(r => r.exitId === 't_atr').adds, false);
    assert.equal(res.selected, null);
});

function mkTrade(preps, symbol, entryIdx, exitIdx, r, risk = 2) {
    const bars = preps.get(symbol).bars;
    return { symbol, entryIdx, exitIdx, entryTime: bars[entryIdx].time, exitTime: bars[exitIdx].time, entry: bars[entryIdx].open, risk, r };
}

test('SIZING_GRID: 5 risk × 4 slot = 20 ayar', () => {
    assert.equal(SIZING_GRID.length, 20);
    assert.deepEqual([...new Set(SIZING_GRID.map(g => g.riskPct))], [0.005, 0.01, 0.015, 0.02, 0.03]);
    assert.deepEqual([...new Set(SIZING_GRID.map(g => g.slots))], [4, 6, 8, 12]);
});

test('simulateSizedPortfolio: boyut = özsermaye×risk%/risk, özsermaye/slot ve nakitle sınırlı', () => {
    const preps = makePreps([{ symbol: 'A', len: 400 }]);
    const cal = calendarOf(400);
    const tr = mkTrade(preps, 'A', 250, 260, 1.5);
    // risk sınırı bağlar: 1 × 0,001 / 2 = 0,0005 adet
    const a = simulateSizedPortfolio([tr], preps, cal, { riskPct: 0.001, slots: 4 });
    assert.equal(a.taken, 1);
    assert.ok(Math.abs(a.points[a.points.length - 1].equity - (1 + 0.0005 * 2 * 1.5)) < 1e-12);
    // slot sınırı bağlar: 1 / 4 / giriş
    const b = simulateSizedPortfolio([tr], preps, cal, { riskPct: 0.05, slots: 4 });
    const units = 0.25 / tr.entry;
    assert.ok(Math.abs(b.points[b.points.length - 1].equity - (1 + units * 2 * 1.5)) < 1e-12);
    assert.equal(b.points.length, 400);
});

test('simulateSizedPortfolio: slot doluyken ve aynı hissede açık pozisyon varken giriş alınmaz', () => {
    const preps = makePreps([{ symbol: 'A', len: 400 }, { symbol: 'B', len: 400 }]);
    const cal = calendarOf(400);
    const oneSlot = simulateSizedPortfolio([mkTrade(preps, 'A', 250, 260, 1), mkTrade(preps, 'B', 255, 265, 1)], preps, cal, { riskPct: 0.01, slots: 1 });
    assert.equal(oneSlot.taken, 1);
    const same = simulateSizedPortfolio([mkTrade(preps, 'A', 250, 260, 1), mkTrade(preps, 'A', 255, 265, 1), mkTrade(preps, 'B', 255, 265, 1)], preps, cal, { riskPct: 0.01, slots: 4 });
    assert.equal(same.taken, 2);
    // çıkış günü kapanışta boşalan slot aynı günün açılışında kullanılamaz
    const sameDay = simulateSizedPortfolio([mkTrade(preps, 'A', 250, 260, 1), mkTrade(preps, 'B', 260, 270, 1)], preps, cal, { riskPct: 0.01, slots: 1 });
    assert.equal(sameDay.taken, 1);
});

test('simulateSizedPortfolio: nakit hiçbir gün negatif olmaz (kaldıraç yok)', () => {
    const syms = ['A', 'B', 'C', 'D', 'E', 'F'];
    const preps = makePreps(syms.map(symbol => ({ symbol, len: 400 })));
    const trades = [];
    for (let d = 210; d < 380; d += 3) for (const s of syms) trades.push(mkTrade(preps, s, d, d + 12, -1, 0.5));
    const res = simulateSizedPortfolio(trades, preps, calendarOf(400), { riskPct: 0.03, slots: 4 });
    assert.ok(res.taken > 10);
    assert.ok(res.exposureMax <= 1 + 1e-12);
    assert.ok(res.exposureAvg > 0 && res.exposureAvg <= 1);
});

test('spyTrendEquity: 200 GO altında nakitte kalır, üstüne çıkınca ertesi açılışta girer, her geçişte ücret düşer', () => {
    const steps = [...new Array(250).fill(0), ...new Array(20).fill(1), ...new Array(30).fill(-5)];
    const bars = barsFromSteps(steps, 300);
    const eq = spyTrendEquity(bars, { fromTime: bars[240].time });
    const at = k => eq.find(p => p.time === bars[k].time).equity;
    assert.equal(eq[0].time, bars[240].time);
    assert.equal(at(249), 1);
    assert.equal(at(250), 1); // 250. kapanış 301 > GO → 251 açılışında girer
    assert.ok(Math.abs(at(251) - (1 - 0.00075) * bars[251].close / bars[251].open) < 1e-12);
    const tail = eq.slice(-5).map(p => p.equity);
    assert.ok(tail.every(v => v === tail[0]));
    // çıkış: ilk GO altı kapanışın ertesi açılışında, ücret düşülerek
    let j = 270;
    const closes = bars.map(b => b.close);
    const smaAt = k => closes.slice(k - 199, k + 1).reduce((a, b) => a + b, 0) / 200;
    while (!(closes[j] < smaAt(j))) j++;
    const units = (1 - 0.00075) / bars[251].open;
    assert.ok(Math.abs(at(j + 1) - units * bars[j + 1].open * (1 - 0.00075)) < 1e-12);
});

const st = (cagr, dd, sharpe = 1) => ({ cagr, maxDrawdownPct: dd, sharpe });
function sizingRow(riskPct, slots, dds, cagr) {
    return { riskPct, slots, perPeriod: { t1: st(0.1, dds[0]), t2: st(0.1, dds[1]), t3: st(0.1, dds[2]) }, union: st(cagr, Math.max(...dds)) };
}

test('selectSizingCandidate: bir dönemde %20\'yi aşan ayar elenir, kalanlardan CAGR en yüksek seçilir', () => {
    assert.equal(MAX_DD_PCT, 20);
    const rows = [
        sizingRow(0.03, 4, [10, 25, 12], 0.4),
        sizingRow(0.02, 4, [10, 19.9, 20], 0.25),
        sizingRow(0.01, 4, [5, 8, 9], 0.12),
        sizingRow(0.015, 6, [10, 15, 14], 0.25)
    ];
    const pick = selectSizingCandidate(rows, { periods: P3 });
    assert.equal(pick.riskPct, 0.015); // CAGR eşit → düşük risk
});

test('selectSizingCandidate: hiçbiri sınırda değilse null', () => {
    assert.equal(selectSizingCandidate([sizingRow(0.03, 4, [21, 5, 5], 0.4)], { periods: P3 }), null);
    assert.equal(selectSizingCandidate([{ riskPct: 0.01, slots: 4, perPeriod: { t1: st(0.1, null) }, union: st(0.1, 5) }], { periods: P3 }), null);
});

test('evaluatePreExam: üç şart da sağlanırsa geçer; CAGR %79 ise kalır', () => {
    const spy = st(0.10, 15, 0.8);
    const ok = evaluatePreExam({ strat: st(0.09, 18, 0.9), spyTrend: spy, trades: 100 });
    assert.equal(ok.pass, true);
    assert.deepEqual(ok.checks.map(c => c.id), ['dd', 'sharpe', 'cagr']);
    const low = evaluatePreExam({ strat: st(0.079, 18, 0.9), spyTrend: spy, trades: 100 });
    assert.equal(low.pass, false);
    assert.equal(low.checks.find(c => c.id === 'cagr').pass, false);
    assert.equal(evaluatePreExam({ strat: st(0.2, 21, 2), spyTrend: spy }).pass, false);
    assert.equal(evaluatePreExam({ strat: st(0.2, 10, 0.8), spyTrend: spy }).pass, false);
    // SPY trend CAGR negatifse strateji en az onun kadar olmalı
    assert.equal(evaluatePreExam({ strat: st(-0.04, 10, 0.5), spyTrend: st(-0.05, 15, 0.1) }).checks.find(c => c.id === 'cagr').pass, true);
});

test('evaluatePreExam: minTrades 60, 59 işlem → geçmez, \'yetersiz veri\'', () => {
    const res = evaluatePreExam({ strat: st(0.2, 10, 2), spyTrend: st(0.1, 15, 0.8), trades: 59, minTrades: 60 });
    assert.equal(res.pass, false);
    const c = res.checks.find(x => x.id === 'count');
    assert.equal(c.pass, false);
    assert.match(c.detail, /yetersiz veri/);
    assert.equal(evaluatePreExam({ strat: st(0.2, 10, 2), spyTrend: st(0.1, 15, 0.8), trades: 60, minTrades: 60 }).pass, true);
});
