// =====================================================================
// ÇIKIŞ KURALI VE POZİSYON BÜYÜKLÜĞÜ GEÇMİŞ TESTİ (Proje C) — saf hesaplama modülü
// Nötr (rastgele) girişlerde çıkış varyantları, düz tutmaya karşı değer kuralı, büyüklüklü portföy
// simülasyonu, SPY + 200 GO karşılaştırması ve önceden sabit seçim/ön sınav ölçütleri.
// Koşucu: scripts/exitSizingBenchmark.mjs. DOM'a dokunmaz.
// =====================================================================

import { simulateBreakoutTradeExits } from './tradePlanAndBacktest.js?v=20261210a5';
import { createRng } from './signalBacktest.js?v=20261210a5';

const STOP_ATR = 2;
const MAX_BARS = 45;
const GAP_CAP_R = 2.5;
const TRAIL_ATR = 3;

/** Önceden sabit 6 çıkış varyantı. */
export const EXIT_VARIANTS = Object.freeze([
    Object.freeze({ id: 'e0_mevcut', kind: 'stop', label: 'Mevcut (stop 2×ATR, TP1 1,5R %20, kalan Supertrend, 45 bar)' }),
    Object.freeze({ id: 'h10', kind: 'hold', holdDays: 10, label: 'Düz tut 10 gün' }),
    Object.freeze({ id: 'h20', kind: 'hold', holdDays: 20, label: 'Düz tut 20 gün' }),
    Object.freeze({ id: 'h45', kind: 'hold', holdDays: 45, label: 'Düz tut 45 gün' }),
    Object.freeze({ id: 't_atr', kind: 'stop', label: 'İz süren stop (en yüksek kapanış − 3×ATR), 45 bar' }),
    Object.freeze({ id: 't_st', kind: 'stop', label: 'Yalnız Supertrend(10,3) çıkışı, ilk stop 2×ATR, 45 bar' })
]);

function makeTrade(prep, exitId, entryIdx, exitIdx, entry, risk, r) {
    const { bars } = prep;
    return {
        symbol: prep.symbol,
        exitId,
        entryIdx,
        exitIdx,
        entryTime: bars[entryIdx].time,
        exitTime: bars[exitIdx].time,
        entry,
        risk,
        r,
        pctRet: (r * risk) / entry,
        holdDays: exitIdx - entryIdx + 1
    };
}

/** İlk stop 2×ATR + gap sınırı ortak; tick(f) kapanış sonrası çıkış kararı/iz güncellemesi yapar. */
function simulateStopped(prep, entryIdx, entry, risk, feePct, exitId, onClose) {
    const { bars } = prep;
    const n = bars.length;
    const maxFwd = entryIdx + MAX_BARS;
    let stop = entry - risk;
    const feeR = (entry * feePct) / risk;
    for (let f = entryIdx; f <= Math.min(maxFwd, n - 1); f++) {
        const b = bars[f];
        if (f > entryIdx && b.open < stop) {
            const r = Math.max(-GAP_CAP_R, (b.open - entry) / risk);
            return makeTrade(prep, exitId, entryIdx, f, entry, risk, r - feeR);
        }
        if (b.low <= stop) return makeTrade(prep, exitId, entryIdx, f, entry, risk, (stop - entry) / risk - feeR);
        if (f === maxFwd) return makeTrade(prep, exitId, entryIdx, f, entry, risk, (b.close - entry) / risk - feeR);
        const res = onClose(f, stop);
        if (res && res.exit) return makeTrade(prep, exitId, entryIdx, f, entry, risk, (b.close - entry) / risk - feeR);
        if (res && Number.isFinite(res.stop)) stop = Math.max(stop, res.stop);
    }
    return null;
}

/**
 * Sinyal i (t kapanışı) → giriş t+1 açılışı; R = 2 × ATR14[i]. Çıkış veri sonuna kadar tamamlanmazsa null.
 * @returns {{symbol, exitId, entryIdx, exitIdx, entryTime, exitTime, entry, risk, r, pctRet, holdDays}|null}
 */
export function simulateExit(prep, i, exitId, { feePct = 0.0015 } = {}) {
    const { bars, atr, st } = prep;
    const entryIdx = i + 1;
    if (entryIdx >= bars.length) return null;
    const a14 = atr[i];
    const entry = Number(bars[entryIdx].open);
    if (!Number.isFinite(a14) || a14 <= 0 || !(entry > 0)) return null;
    const risk = STOP_ATR * a14;
    const variant = EXIT_VARIANTS.find(v => v.id === exitId);
    if (!variant) throw new Error(`Bilinmeyen çıkış: ${exitId}`);

    if (exitId === 'e0_mevcut') {
        const sl = entry - risk;
        if (!(sl > 0)) return null;
        const sim = simulateBreakoutTradeExits({ bars, entryIdx, dir: 'bull', entry, sl, tp1: entry + 1.5 * risk, tp2: entry + 3 * risk, feePct, stData: st });
        if (!sim || sim.outcome === 'OPEN') return null;
        return makeTrade(prep, exitId, entryIdx, Math.max(sim.exitIdx, sim.runnerExitIdx), entry, risk, sim.runnerR);
    }
    if (variant.kind === 'hold') {
        const exitIdx = entryIdx + variant.holdDays - 1;
        if (exitIdx >= bars.length) return null;
        return makeTrade(prep, exitId, entryIdx, exitIdx, entry, risk, (bars[exitIdx].close - entry) / risk - (entry * feePct) / risk);
    }
    if (exitId === 't_atr') {
        let maxClose = -Infinity;
        return simulateStopped(prep, entryIdx, entry, risk, feePct, exitId, f => {
            maxClose = Math.max(maxClose, bars[f].close);
            return Number.isFinite(atr[f]) ? { stop: maxClose - TRAIL_ATR * atr[f] } : null;
        });
    }
    // t_st: mevcut motorun kalan-kısım kuralıyla aynı yön testi (dir === -1)
    return simulateStopped(prep, entryIdx, entry, risk, feePct, exitId, f => ({ exit: st && st.dir[f] === -1 }));
}

const dayKey = t => Math.floor(t / 86400);

/**
 * Nötr giriş akışı: takvimin her günü, o gün barı, ≥ warmup bar geçmişi ve ertesi barı olan hisselerden
 * (sembole göre sıralı havuz) sabit tohumla tekrarsız perDay hisse. Sinyal o günün kapanışı (i).
 * @returns {{time:number, symbol:string, i:number}[]} gün sırasıyla
 */
export function buildRandomEntryStream(preps, calendar = [], { perDay = 2, seed = 29, warmup = 200, fromTime = -Infinity, toTime = Infinity } = {}) {
    const rng = createRng(seed);
    const list = [...preps.values()].sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
    const out = [];
    for (const t of calendar) {
        if (t < fromTime || t > toTime) continue;
        const k = dayKey(t);
        const pool = [];
        for (const p of list) {
            const i = p.idxByDay.get(k);
            if (i === undefined || i < warmup || i + 1 >= p.bars.length) continue;
            pool.push({ time: p.bars[i].time, symbol: p.symbol, i });
        }
        for (let n = 0; n < perDay && pool.length; n++) {
            const j = Math.floor(rng() * pool.length);
            out.push(pool[j]);
            pool.splice(j, 1);
        }
    }
    return out;
}

/** Akıştaki her girişi verilen çıkışla simüle eder (akış sırası korunur, tamamlanmayanlar atılır). */
export function simulateStream(preps, stream = [], exitId, { feePct = 0.0015 } = {}) {
    const out = [];
    for (const e of stream) {
        const prep = preps.get(e.symbol);
        if (!prep) continue;
        const t = simulateExit(prep, e.i, exitId, { feePct });
        if (t) out.push(t);
    }
    return out;
}

/** Hisse başına çakışmasız: önceki işlemin çıkış barına kadar (dahil) giren işlem atılır. */
export function dropOverlaps(trades = []) {
    const busy = new Map();
    const out = [];
    for (const t of trades) {
        const until = busy.has(t.symbol) ? busy.get(t.symbol) : -1;
        if (t.entryIdx <= until) continue;
        busy.set(t.symbol, t.exitIdx);
        out.push(t);
    }
    return out;
}

export function medianHoldDays(trades = []) {
    const xs = trades.map(t => t.holdDays).filter(Number.isFinite).sort((a, b) => a - b);
    if (!xs.length) return null;
    const m = xs.length >> 1;
    return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
}

const HOLD_REFS = [['h10', 10], ['h20', 20], ['h45', 45]];

/** Medyan tutma süresine en yakın düz tutma varyantı (eşitlikte kısa olan). */
export function nearestHoldId(medianDays) {
    let best = HOLD_REFS[0];
    for (const ref of HOLD_REFS) if (Math.abs(medianDays - ref[1]) < Math.abs(medianDays - best[1])) best = ref;
    return best[0];
}

/**
 * Aşama 1 karar kuralı (önceden sabit): stoplu/izli çıkış, medyan tutmaya en yakın düz tutmaya göre R/işlem farkı
 * GA alt sınırı > 0'ı en az 2 ayar döneminde sağlıyorsa değer katar; birden çoğunda birleşik fark alt sınırı en yüksek.
 * ciByRef[refId] / unionCiByRef[refId] = clusterBootstrapAvgR(..., {refId}) çıktısı.
 */
export function evaluateExitValue({ medians = {}, ciByRef = {}, unionCiByRef = {}, periods = [], unionPeriodId = 'tuneAll', minPass = 2 } = {}) {
    const rows = [];
    for (const v of EXIT_VARIANTS.filter(x => x.kind === 'stop')) {
        const med = medians[v.id];
        if (!Number.isFinite(med)) {
            rows.push({ exitId: v.id, refId: null, medianDays: null, passCount: 0, adds: false, unionDeltaLo: null });
            continue;
        }
        const refId = nearestHoldId(med);
        const ci = (ciByRef[refId] || {})[v.id] || {};
        const passCount = periods.filter(p => ci[p.id] && ci[p.id].deltaLo > 0).length;
        const u = ((unionCiByRef[refId] || {})[v.id] || {})[unionPeriodId];
        rows.push({ exitId: v.id, refId, medianDays: med, passCount, adds: passCount >= minPass, unionDeltaLo: u ? u.deltaLo : null });
    }
    const adders = rows.filter(r => r.adds).sort((a, b) => (b.unionDeltaLo ?? -Infinity) - (a.unionDeltaLo ?? -Infinity));
    return { rows, selected: adders.length ? adders[0].exitId : null };
}

/** Aşama 2 ızgarası (önceden sabit): risk% × slot. */
export const SIZING_GRID = Object.freeze([0.005, 0.01, 0.015, 0.02, 0.03].flatMap(riskPct => [4, 6, 8, 12].map(slots => Object.freeze({ riskPct, slots }))));

/**
 * Gün gün büyüklüklü portföy (kaldıraçsız). trades akış sırasında (çakışma süzülmemiş) gelir.
 * Gün içi sıra: açılışta girişler (önceki gün sonu özsermayesiyle boyut), kapanışta çıkışlar.
 * Boyut = min(özsermaye×risk%/risk, özsermaye/slot/giriş, nakit/giriş). Açık pozisyon tam adetle kapanıştan
 * değerlenir; çıkışta nakit += adet × (giriş + risk × r).
 * @returns {{points:{time,equity}[], taken:number, exposureAvg:number, exposureMax:number}}
 */
export function simulateSizedPortfolio(trades = [], preps, calendar = [], { riskPct = 0.01, slots = 4, startEquity = 1 } = {}) {
    const byEntryDay = new Map();
    for (const t of trades) {
        const k = dayKey(t.entryTime);
        if (!byEntryDay.has(k)) byEntryDay.set(k, []);
        byEntryDay.get(k).push(t);
    }
    let cash = startEquity;
    let eq = startEquity;
    const open = []; // { t, units, lastClose }
    const points = [];
    let taken = 0;
    let expSum = 0;
    let expMax = 0;
    for (const time of calendar) {
        const k = dayKey(time);
        for (const t of byEntryDay.get(k) || []) {
            if (open.length >= slots) break;
            if (open.some(p => p.t.symbol === t.symbol)) continue;
            if (!(t.entry > 0) || !(t.risk > 0)) continue;
            const units = Math.min((eq * riskPct) / t.risk, eq / slots / t.entry, cash / t.entry);
            if (!(units > 0)) continue;
            cash -= units * t.entry;
            open.push({ t, units, lastClose: t.entry });
            taken++;
        }
        let posValue = 0;
        for (let n = open.length - 1; n >= 0; n--) {
            const p = open[n];
            if (dayKey(p.t.exitTime) <= k) {
                cash += p.units * (p.t.entry + p.t.risk * p.t.r);
                open.splice(n, 1);
                continue;
            }
            const prep = preps.get(p.t.symbol);
            const idx = prep ? prep.idxByDay.get(k) : undefined;
            if (idx !== undefined) p.lastClose = prep.bars[idx].close;
            posValue += p.units * p.lastClose;
        }
        eq = cash + posValue;
        const exp = eq > 0 ? posValue / eq : 0;
        expSum += exp;
        if (exp > expMax) expMax = exp;
        points.push({ time, equity: eq });
    }
    return { points, taken, exposureAvg: points.length ? expSum / points.length : 0, exposureMax: expMax };
}

/**
 * SPY + 200 GO: kapanış GO'nun üstündeyse ertesi açılışta al/tut, değilse ertesi açılışta nakde geç.
 * Ücret gidiş-dönüş feePct (her geçişte yarısı). Eğri [fromTime, toTime] barlarında, 1'den başlar, nakitle başlar.
 */
export function spyTrendEquity(spyBars = [], { fromTime = -Infinity, toTime = Infinity, feePct = 0.0015, sma = 200 } = {}) {
    const bars = spyBars.filter(b => b && Number.isFinite(b.close) && b.close > 0);
    const half = feePct / 2;
    const above = new Array(bars.length).fill(false);
    let sum = 0;
    for (let j = 0; j < bars.length; j++) {
        sum += bars[j].close;
        if (j >= sma) sum -= bars[j - sma].close;
        if (j >= sma - 1) above[j] = bars[j].close > sum / sma;
    }
    const out = [];
    let cash = 1;
    let units = 0;
    for (let j = 0; j < bars.length; j++) {
        const b = bars[j];
        if (b.time < fromTime || b.time > toTime) continue;
        const want = j > 0 && above[j - 1];
        if (want && units === 0) {
            units = (cash * (1 - half)) / b.open;
            cash = 0;
        } else if (!want && units > 0) {
            cash = units * b.open * (1 - half);
            units = 0;
        }
        out.push({ time: b.time, equity: units > 0 ? units * b.close : cash });
    }
    return out;
}

/** En büyük geçici düşüş sınırı (%) — kullanıcı kararı. */
export const MAX_DD_PCT = 20;

/**
 * Aşama 2 seçimi (önceden sabit): her ayar döneminde maxDrawdownPct ≤ 20 olanlar içinde birleşik CAGR en yüksek;
 * eşitlikte düşük risk%, sonra az slot. Uygun yoksa null.
 */
export function selectSizingCandidate(rows = [], { periods = null, maxDdPct = MAX_DD_PCT } = {}) {
    const ok = rows.filter(row => {
        const ids = periods ? periods.map(p => p.id) : Object.keys(row.perPeriod || {});
        if (!ids.length || !row.union || !Number.isFinite(row.union.cagr)) return false;
        return ids.every(id => {
            const s = (row.perPeriod || {})[id];
            return s && Number.isFinite(s.maxDrawdownPct) && s.maxDrawdownPct <= maxDdPct;
        });
    });
    ok.sort((a, b) => (b.union.cagr - a.union.cagr) || (a.riskPct - b.riskPct) || (a.slots - b.slots));
    return ok.length ? ok[0] : null;
}

const pct = v => (Number.isFinite(v) ? `%${(v * 100).toFixed(1)}` : '—');
const num = v => (Number.isFinite(v) ? v.toFixed(2) : '—');

/**
 * Ön sınav / ileri test ölçütü (önceden sabit, hepsi): düşüş ≤ %20; Sharpe > SPY + 200 GO; CAGR ≥ SPY + 200 GO
 * CAGR'ının %80'i (o negatifse en az onun kadar); minTrades > 0 ise işlem sayısı ≥ minTrades.
 */
export function evaluatePreExam({ strat = {}, spyTrend = {}, trades = 0, minTrades = 0, maxDdPct = MAX_DD_PCT } = {}) {
    const checks = [];
    const dd = strat.maxDrawdownPct;
    checks.push({ id: 'dd', pass: Number.isFinite(dd) && dd <= maxDdPct, detail: `en büyük düşüş ${Number.isFinite(dd) ? `%${dd.toFixed(1)}` : '—'} (sınır %${maxDdPct})` });
    checks.push({
        id: 'sharpe',
        pass: Number.isFinite(strat.sharpe) && Number.isFinite(spyTrend.sharpe) && strat.sharpe > spyTrend.sharpe,
        detail: `Sharpe ${num(strat.sharpe)} / SPY + 200 GO ${num(spyTrend.sharpe)}`
    });
    const bar = Number.isFinite(spyTrend.cagr) ? (spyTrend.cagr > 0 ? 0.8 * spyTrend.cagr : spyTrend.cagr) : NaN;
    checks.push({
        id: 'cagr',
        pass: Number.isFinite(strat.cagr) && Number.isFinite(bar) && strat.cagr >= bar,
        detail: `yıllık getiri ${pct(strat.cagr)} / eşik ${pct(bar)} (SPY + 200 GO ${pct(spyTrend.cagr)})`
    });
    if (minTrades > 0) {
        const enough = trades >= minTrades;
        checks.push({ id: 'count', pass: enough, detail: enough ? `${trades} işlem` : `${trades} işlem < ${minTrades}: yetersiz veri` });
    }
    return { pass: checks.every(c => c.pass), checks };
}
