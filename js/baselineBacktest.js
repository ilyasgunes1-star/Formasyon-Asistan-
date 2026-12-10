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
