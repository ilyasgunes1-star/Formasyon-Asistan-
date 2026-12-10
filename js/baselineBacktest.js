// =====================================================================
// RASTGELE GİRİŞ EŞLEŞMESİ (TABAN ÇİZGİSİ)
// - Her gerçek işlem için aynı sembol, aynı dönem ve aynı yönde rastgele bir mumda girilmiş
//   "eşleşme" işlemleri üretir. Risk mesafesi (ATR katı), TP1/TP2 oranları, komisyon ve çıkış
//   kuralı (simulateBreakoutTradeExits) gerçek işlemle aynıdır; tek fark giriş anıdır.
// - Böylece sistemin kazancının giriş seçiminden mi yoksa yalnızca çıkış kuralından / piyasanın
//   genel yönünden mi geldiği ölçülür.
// Saf modüldür: dosya okumaz, DOM'a dokunmaz.
// =====================================================================

import { calcATR, calcSupertrend } from './indicators.js?v=20261210a5';
import { simulateBreakoutTradeExits } from './tradePlanAndBacktest.js?v=20261210a5';
import { ABLATION_PERIODS, createRng } from './signalBacktest.js?v=20261210a5';

/** Gerçek işlem başına üretilen rastgele eşleşme sayısı. */
export const RANDOM_MATCHES_PER_TRADE = 20;

const yearOf = sec => new Date(sec * 1000).getUTCFullYear();

/**
 * @param {Array<{time:number,open:number,high:number,low:number,close:number}>} bars
 * @param {Array<{entryTime:number,dir:'bull'|'bear',riskAtr:number,tp1R:number,tp2R:number}>} realTrades
 * @returns {Array<{symbol:string,entryTime:number,exitTime:number,dir:string,r:number,matchOf:number}>}
 * Açık kalan (OPEN) ve ATR'si olmayan çekilişler atlanır, yeniden çekilmez.
 */
export function buildRandomMatchedTrades(bars, realTrades, {
    periods = ABLATION_PERIODS,
    matches = RANDOM_MATCHES_PER_TRADE,
    feePct = 0.0015,
    warmup = 200,
    seed = 11,
    symbol = '',
    exitFn = simulateBreakoutTradeExits
} = {}) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const lo = Math.max(warmup, 15);
    const hi = n - 2;
    if (hi < lo || !Array.isArray(realTrades) || !realTrades.length) return [];

    const atr = calcATR(bars, 14);
    const st = calcSupertrend(bars, 10, 3.0);
    const rng = createRng(seed);

    // Dönem başına sinyal mumu (giriş = sonraki mum) indeks aralığı; barlar zamana göre sıralı
    const ranges = new Map();
    const rangeFor = period => {
        if (ranges.has(period.id)) return ranges.get(period.id);
        let a = -1;
        let b = -1;
        for (let i = lo; i <= hi; i++) {
            const y = yearOf(bars[i + 1].time);
            if (y < period.minYear || y > period.maxYear) continue;
            if (a < 0) a = i;
            b = i;
        }
        const r = a < 0 ? null : [a, b];
        ranges.set(period.id, r);
        return r;
    };

    const out = [];
    for (const real of realTrades) {
        const { dir, riskAtr, tp1R, tp2R } = real || {};
        if (dir !== 'bull' && dir !== 'bear') continue;
        if (![riskAtr, tp1R, tp2R].every(v => Number.isFinite(v) && v > 0)) continue;
        const y = yearOf(real.entryTime);
        const period = periods.find(p => y >= p.minYear && y <= p.maxYear);
        if (!period) continue;
        const range = rangeFor(period);
        if (!range) continue;
        const [a, b] = range;
        const sign = dir === 'bull' ? 1 : -1;
        for (let k = 0; k < matches; k++) {
            const i = a + Math.floor(rng() * (b - a + 1));
            const a14 = atr[i];
            if (!Number.isFinite(a14) || a14 <= 0) continue;
            const entryIdx = i + 1;
            const entry = Number(bars[entryIdx].open);
            const risk = riskAtr * a14;
            const sl = entry - sign * risk;
            const tp1 = entry + sign * tp1R * risk;
            const tp2 = entry + sign * tp2R * risk;
            if (![entry, sl, tp1, tp2].every(v => Number.isFinite(v) && v > 0)) continue;
            const sim = exitFn({ bars, entryIdx, dir, entry, sl, tp1, tp2, feePct, stData: st });
            if (!sim || sim.outcome === 'OPEN') continue;
            const exitIdx = Math.max(sim.exitIdx, sim.runnerExitIdx);
            out.push({
                symbol,
                entryTime: bars[entryIdx].time,
                exitTime: bars[exitIdx].time,
                dir,
                r: Number(sim.runnerR.toFixed(3)),
                matchOf: real.entryTime
            });
        }
    }
    return out;
}

// ---------------------------------------------------------------------
// SERMAYE EĞRİSİ & SPY AL-TUT KARŞILAŞTIRMASI
// ---------------------------------------------------------------------

/**
 * Sabit riskli bileşik sermaye eğrisi: işlemler çıkış zamanına göre sıralanır,
 * her çıkışta equity *= 1 + riskPct * r. İlk nokta ilk girişte başlangıç sermayesidir.
 */
export function simulateEquityCurve(trades, { riskPct = 0.01, startEquity = 1 } = {}) {
    const list = (Array.isArray(trades) ? trades : []).filter(t => t && Number.isFinite(t.r) && Number.isFinite(t.exitTime));
    if (!list.length) return [];
    const sorted = [...list].sort((a, b) => a.exitTime - b.exitTime);
    const firstEntry = Math.min(...list.map(t => (Number.isFinite(t.entryTime) ? t.entryTime : t.exitTime)));
    let equity = startEquity;
    const out = [{ time: firstEntry, equity }];
    for (const t of sorted) {
        equity *= 1 + riskPct * t.r;
        out.push({ time: t.exitTime, equity });
    }
    return out;
}

/** Al-tut sermaye eğrisi: [fromTime, toTime] aralığındaki kapanışlar, ilk kapanışa normalize. */
export function buyHoldEquity(bars, { fromTime = -Infinity, toTime = Infinity } = {}) {
    const inRange = (Array.isArray(bars) ? bars : [])
        .filter(b => b && b.time >= fromTime && b.time <= toTime && Number.isFinite(b.close) && b.close > 0);
    if (!inRange.length) return [];
    const base = inRange[0].close;
    return inRange.map(b => ({ time: b.time, equity: b.close / base }));
}

const SEC_PER_YEAR = 365.25 * 86400;

/**
 * Sermaye eğrisi istatistikleri ([fromTime, toTime]): CAGR, en büyük düşüş (%) ve
 * aylık getirilerden yıllıklandırılmış Sharpe (risksiz faiz 0, √12). Bir anda değer yoksa
 * son bilinen değer taşınır; ilk noktadan önceki anlar ilk noktanın değerini alır.
 */
export function calcEquityStats(points, { fromTime, toTime } = {}) {
    const empty = { cagr: null, maxDrawdownPct: null, sharpe: null, months: null };
    const pts = (Array.isArray(points) ? points : [])
        .filter(p => p && Number.isFinite(p.time) && Number.isFinite(p.equity))
        .sort((a, b) => a.time - b.time);
    if (pts.length < 2) return empty;
    const from = Number.isFinite(fromTime) ? fromTime : pts[0].time;
    const to = Number.isFinite(toTime) ? toTime : pts[pts.length - 1].time;
    if (!(to > from)) return empty;

    let j = 0;
    let cur = pts[0].equity;
    const valueAt = t => {
        while (j < pts.length && pts[j].time <= t) { cur = pts[j].equity; j++; }
        return cur;
    };

    // Örnek anları: başlangıç, aralıktaki her ay sonu, bitiş
    const samples = [from];
    const d = new Date(from * 1000);
    let y = d.getUTCFullYear();
    let m = d.getUTCMonth();
    for (;;) {
        m++;
        if (m > 11) { m = 0; y++; }
        const monthEnd = Math.floor(Date.UTC(y, m, 1) / 1000) - 1;
        if (monthEnd >= to) break;
        if (monthEnd > from) samples.push(monthEnd);
    }
    samples.push(to);
    const values = samples.map(valueAt);

    // En büyük düşüş: aralıktaki tüm noktalar + örnekler üzerinden
    const ddSeries = [values[0], ...pts.filter(p => p.time > from && p.time <= to).map(p => p.equity), values[values.length - 1]];
    let peak = -Infinity;
    let maxDd = 0;
    for (const v of ddSeries) {
        if (v > peak) peak = v;
        if (peak > 0) maxDd = Math.max(maxDd, (peak - v) / peak);
    }

    const years = (to - from) / SEC_PER_YEAR;
    const v0 = values[0];
    const vEnd = values[values.length - 1];
    const cagr = v0 > 0 && vEnd > 0 ? (vEnd / v0) ** (1 / years) - 1 : null;

    const rets = [];
    for (let i = 1; i < values.length; i++) {
        if (values[i - 1] > 0) rets.push(values[i] / values[i - 1] - 1);
    }
    let sharpe = null;
    if (rets.length >= 2) {
        const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
        const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1));
        if (sd > 1e-12) sharpe = (mean / sd) * Math.sqrt(12);
    }
    return {
        cagr,
        maxDrawdownPct: maxDd * 100,
        sharpe,
        months: Number((years * 12).toFixed(1))
    };
}

// ---------------------------------------------------------------------
// ÖNCEDEN SABİTLENMİŞ BAŞARI ÖLÇÜTÜ (son sınav dönemi = dönem listesinin sonuncusu)
// ---------------------------------------------------------------------

const fmtNum = (v, d = 2) => {
    if (!Number.isFinite(v)) return '—';
    const s = Math.abs(v).toFixed(d).replace('.', ',');
    return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
};
const fmtGa = (lo, hi) => `GA [${fmtNum(lo)}; ${fmtNum(hi)}]`;

/**
 * Dört koşul: (ci) son dönem R/işlem %95 GA alt sınırı > 0; (random) rastgele eşleşmeye göre
 * fark GA alt sınırı > 0; (spy) Sharpe > SPY Sharpe ya da CAGR ≥ SPY'nin %80'i iken maks düşüş
 * ≤ SPY'ninkinin %70'i; (consistency) t1/t2/t3'ün en az ikisinde R/işlem > 0.
 * Eksik veri her koşulda "kaldı" sayılır.
 */
function ciSideText(lo, hi) {
    if (lo > 0) return 'sıfırın üstünde';
    if (hi < 0) return 'tamamen sıfırın altında';
    return 'sıfırı içeriyor';
}

export function evaluateSuccessCriteria({ stats = {}, ci = {}, ciVsRandom = {}, equity = {}, spy = {}, periods = ABLATION_PERIODS } = {}) {
    const last = periods[periods.length - 1];
    const lastId = last ? last.id : 'oos';
    const checks = [];

    const c = (ci || {})[lastId] || {};
    const nTrades = stats && stats[lastId] ? stats[lastId].trades : 0;
    if (!nTrades || !Number.isFinite(c.lo)) {
        checks.push({ id: 'ci', pass: false, detail: `${lastId} döneminde işlem ya da GA yok (${nTrades || 0} işlem)` });
    } else {
        const pass = c.lo > 0;
        checks.push({ id: 'ci', pass, detail: `${fmtGa(c.lo, c.hi)} ${ciSideText(c.lo, c.hi)} (${nTrades} işlem)` });
    }

    const rv = (ciVsRandom || {})[lastId] || {};
    if (!Number.isFinite(rv.deltaLo)) {
        checks.push({ id: 'random', pass: false, detail: 'rastgele eşleşmeye göre GA yok' });
    } else {
        const pass = rv.deltaLo > 0;
        checks.push({ id: 'random', pass, detail: `Rastgele girişe göre fark ${fmtGa(rv.deltaLo, rv.deltaHi)} ${ciSideText(rv.deltaLo, rv.deltaHi)}` });
    }

    const e = equity || {};
    const s = spy || {};
    if (![e.sharpe, e.cagr, e.maxDrawdownPct, s.sharpe, s.cagr, s.maxDrawdownPct].every(Number.isFinite)) {
        checks.push({ id: 'spy', pass: false, detail: 'sermaye eğrisi ya da SPY istatistiği eksik' });
    } else {
        const sharpeWin = e.sharpe > s.sharpe;
        const altWin = e.cagr >= 0.8 * s.cagr && e.maxDrawdownPct <= 0.7 * s.maxDrawdownPct;
        const pass = sharpeWin || altWin;
        const detail = `Sharpe ${fmtNum(e.sharpe)} / SPY ${fmtNum(s.sharpe)}; yıllık %${fmtNum(e.cagr * 100, 1)} / %${fmtNum(s.cagr * 100, 1)}; maks düşüş %${Math.abs(e.maxDrawdownPct).toFixed(1).replace('.', ',')} / %${Math.abs(s.maxDrawdownPct).toFixed(1).replace('.', ',')}`
            + (sharpeWin ? ' — Sharpe üstün' : altWin ? ' — düşük düşüşle yeterli getiri' : ' — SPY geride kalmadı');
        checks.push({ id: 'spy', pass, detail });
    }

    const tuneIds = ['t1', 't2', 't3'];
    if (!tuneIds.every(id => periods.some(p => p.id === id))) {
        checks.push({ id: 'consistency', pass: false, detail: 'ayar dönemleri yok' });
    } else {
        const vals = tuneIds.map(id => (stats && stats[id] && stats[id].trades ? stats[id].avgR : null));
        const positives = vals.filter(v => Number.isFinite(v) && v > 0).length;
        checks.push({
            id: 'consistency',
            pass: positives >= 2,
            detail: `Ayar dönemleri R/işlem: ${vals.map(v => fmtNum(v)).join(' / ')} — ${positives}/3 pozitif`
        });
    }

    return { passed: checks.every(x => x.pass), checks };
}
