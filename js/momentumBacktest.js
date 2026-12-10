// =====================================================================
// MOMENTUM / GÖRELİ GÜÇ GEÇMİŞ TESTİ (Proje B) — saf hesaplama modülü
// Kesitsel momentum sıralaması (sıfır lookahead), tetik sinyalleri, sabit kurallı işlem simülasyonu,
// rastgele hisse / rastgele gün tabanları, klasik sıralama portföyü ve önceden sabit aday seçimi.
// Koşucu: scripts/momentumBenchmark.mjs. DOM'a dokunmaz.
// =====================================================================

import { calcEMA, calcATR, calcSupertrend } from './indicators.js?v=20261210a5';
import { simulateBreakoutTradeExits } from './tradePlanAndBacktest.js?v=20261210a5';
import { createRng } from './signalBacktest.js?v=20261210a5';
import { buildRandomMatchedTrades, RANDOM_MATCHES_PER_TRADE } from './baselineBacktest.js?v=20261210a5';

/** Momentum puanında atlanan son dönem (yaklaşık 1 ay) */
export const MOMENTUM_SKIP = 21;
/** Sıralamaya girmek için gereken en az bar geçmişi (252 + 21) */
export const MOMENTUM_MIN_HISTORY = 273;
/** O gün sıralama yapmak için gereken en az geçerli hisse sayısı */
export const MIN_RANK_UNIVERSE = 20;

const LOOKBACKS = [126, 252];
const TOP_PCTS = [0.1, 0.2];
const TRIGGERS = ['enter', 'high52', 'pullback'];
const TRIGGER_LABELS = { enter: 'dilime giriş', high52: '52 hafta zirvesi', pullback: 'EMA20 geri çekilme dönüşü' };
const GAP_PCTS = [0.04, 0.07];

/** Önceden sabit ayar ızgarası: 12 M (momentum + tetik) + 2 G (sert tepki sonrası sürüklenme). */
export function buildMomentumVariants() {
    const out = [];
    for (const lookback of LOOKBACKS) {
        for (const topPct of TOP_PCTS) {
            for (const trigger of TRIGGERS) {
                out.push({
                    id: `m_${lookback}_${Math.round(topPct * 100)}_${trigger}`,
                    family: 'M',
                    lookback,
                    topPct,
                    trigger,
                    label: `Momentum ${lookback === 252 ? '12-1' : '6-1'} ay · en güçlü %${Math.round(topPct * 100)} · ${TRIGGER_LABELS[trigger]}`
                });
            }
        }
    }
    for (const gapPct of GAP_PCTS) {
        out.push({ id: `g_${Math.round(gapPct * 100)}`, family: 'G', gapPct, label: `Sert tepki: ≥%${Math.round(gapPct * 100)} boşluk + 3× hacim` });
    }
    return out;
}

/** t barındaki momentum puanı: close[t−21] / close[t−L] − 1; yeterli geçmiş yoksa NaN. */
export function momentumScore(bars, i, lookback) {
    if (!Array.isArray(bars) || i < MOMENTUM_MIN_HISTORY || i >= bars.length || i - lookback < 0) return NaN;
    const a = Number(bars[i - lookback].close);
    const b = Number(bars[i - MOMENTUM_SKIP].close);
    if (!(a > 0) || !Number.isFinite(b)) return NaN;
    return b / a - 1;
}

const dayKey = t => Math.floor(t / 86400);

/**
 * Kesitsel yüzdelik indeksi. Her gün, o gün barı ve geçerli puanı olan hisseler arasında
 * yüzdelik = (puanı kendisinden küçük-eşit hisse sayısı) / (geçerli hisse sayısı); 1 = en güçlü.
 * Her değer yalnız t'ye kadarki barlardan hesaplanır (lookahead yok).
 * @returns Map<symbol, { [lookback]: Float64Array }> (sembolün bar indeksine hizalı; uygun değilse NaN)
 */
export function buildRankIndex(universe = [], { lookbacks = LOOKBACKS, minUniverse = MIN_RANK_UNIVERSE } = {}) {
    const out = new Map();
    for (const u of universe) {
        const arrs = {};
        for (const L of lookbacks) arrs[L] = new Float64Array(u.bars.length).fill(NaN);
        out.set(u.symbol, arrs);
    }
    for (const L of lookbacks) {
        const byDay = new Map(); // dayKey -> [{ arr, i, s }]
        for (const u of universe) {
            const arr = out.get(u.symbol)[L];
            for (let i = MOMENTUM_MIN_HISTORY; i < u.bars.length; i++) {
                const s = momentumScore(u.bars, i, L);
                if (!Number.isFinite(s)) continue;
                const k = dayKey(u.bars[i].time);
                let list = byDay.get(k);
                if (!list) byDay.set(k, (list = []));
                list.push({ arr, i, s });
            }
        }
        for (const list of byDay.values()) {
            const n = list.length;
            if (n < minUniverse) continue;
            list.sort((x, y) => x.s - y.s);
            let j = 0;
            while (j < n) {
                let k = j;
                while (k + 1 < n && list[k + 1].s === list[j].s) k++;
                const pct = (k + 1) / n;
                for (let m = j; m <= k; m++) list[m].arr[list[m].i] = pct;
                j = k + 1;
            }
        }
    }
    return out;
}

/**
 * M ailesi tetikleri (t kapanışında bilinen sinyal indeksleri, artan).
 * inTop(i) = pct[i] ≥ 1 − topPct; enter: dilime giriş günü; high52: kapanış önceki 252 günün en yükseğini aşar;
 * pullback: önceki kapanış EMA20 altı, bugün EMA20 üstü ve EMA50 üstü.
 */
export function findMomentumSignals(bars, pct, variant) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const thr = 1 - variant.topPct;
    const inTop = i => i >= 0 && i < n && Number.isFinite(pct[i]) && pct[i] >= thr - 1e-12;
    const out = [];
    if (variant.trigger === 'enter') {
        for (let i = 0; i < n; i++) if (inTop(i) && !inTop(i - 1)) out.push(i);
    } else if (variant.trigger === 'high52') {
        for (let i = 252; i < n; i++) {
            if (!inTop(i)) continue;
            let hi = -Infinity;
            for (let j = i - 252; j < i; j++) hi = Math.max(hi, Number(bars[j].high));
            if (bars[i].close > hi) out.push(i);
        }
    } else if (variant.trigger === 'pullback') {
        const e20 = calcEMA(bars, 20);
        const e50 = calcEMA(bars, 50);
        for (let i = 1; i < n; i++) {
            if (!inTop(i) || e20[i] == null || e20[i - 1] == null || e50[i] == null) continue;
            if (bars[i - 1].close < e20[i - 1] && bars[i].close > e20[i] && bars[i].close > e50[i]) out.push(i);
        }
    } else {
        throw new Error(`Bilinmeyen tetik: ${variant.trigger}`);
    }
    return out;
}

/** G ailesi: |açılış / önceki kapanış − 1| ≥ gapPct ve hacim ≥ 3 × önceki 50 gün ortalaması; yön boşluğun işareti. */
export function findGapSignals(bars, variant) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const out = [];
    let volSum = 0;
    for (let i = 0; i < Math.min(50, n); i++) volSum += Number(bars[i].volume) || 0;
    for (let i = 50; i < n; i++) {
        const prevClose = Number(bars[i - 1].close);
        const avgVol = volSum / 50;
        const gap = prevClose > 0 ? Number(bars[i].open) / prevClose - 1 : NaN;
        if (Number.isFinite(gap) && Math.abs(gap) >= variant.gapPct - 1e-12 && avgVol > 0 && Number(bars[i].volume) >= 3 * avgVol) {
            out.push({ i, dir: gap > 0 ? 'bull' : 'bear' });
        }
        volSum += (Number(bars[i].volume) || 0) - (Number(bars[i - 50].volume) || 0);
    }
    return out;
}

// ---------------------------------------------------------------------
// SABİT KURALLI İŞLEM & RASTGELE TABANLAR
// ---------------------------------------------------------------------
/** Stop = 2 × ATR14; hedefler R katı. Ayarlanmaz (spec). */
export const STOP_ATR = 2;
export const TP1_R = 1.5;
export const TP2_R = 3;

/** Sembol başına bir kez hesaplanan yardımcı diziler. */
export function prepareSymbol(symbol, bars) {
    const idxByDay = new Map();
    for (let i = 0; i < bars.length; i++) idxByDay.set(dayKey(bars[i].time), i);
    return { symbol, bars, atr: calcATR(bars, 14), st: calcSupertrend(bars, 10, 3.0), idxByDay };
}

/**
 * Sinyal i (t kapanışı) → giriş t+1 açılışı. Ortak kural: stop 2 × ATR(i), TP1 1,5R, TP2 3R, mevcut çıkış motoru.
 * Sonucu açık kalan (veri sonu) işlem dönmez.
 */
function simulateOne(prep, i, dir, feePct) {
    const { bars, atr, st } = prep;
    const entryIdx = i + 1;
    if (entryIdx >= bars.length) return null;
    const a14 = atr[i];
    const entry = Number(bars[entryIdx].open);
    if (!Number.isFinite(a14) || a14 <= 0 || !(entry > 0)) return null;
    const sign = dir === 'bull' ? 1 : -1;
    const risk = STOP_ATR * a14;
    const sl = entry - sign * risk;
    const tp1 = entry + sign * TP1_R * risk;
    const tp2 = entry + sign * TP2_R * risk;
    if (![sl, tp1, tp2].every(v => Number.isFinite(v) && v > 0)) return null;
    const sim = simulateBreakoutTradeExits({ bars, entryIdx, dir, entry, sl, tp1, tp2, feePct, stData: st });
    if (!sim || sim.outcome === 'OPEN') return null;
    const exitIdx = Math.max(sim.exitIdx, sim.runnerExitIdx);
    return {
        dir,
        entryIdx,
        exitIdx,
        entryTime: bars[entryIdx].time,
        exitTime: bars[exitIdx].time,
        r: Number(sim.runnerR.toFixed(3)),
        riskAtr: STOP_ATR,
        tp1R: TP1_R,
        tp2R: TP2_R
    };
}

/**
 * Sinyaller → işlemler. signals: number[] (LONG) ya da {i, dir}[]. Aynı hissede açık işlem bitmeden yeni giriş yok.
 * smart = scoreAt(i) (slot portföyü sıralaması için; M'de yüzdelik, G'de |boşluk|).
 */
export function simulateFixedTrades(prep, signals = [], { variantId = '', feePct = 0.0015, scoreAt = null } = {}) {
    const out = [];
    let busyUntil = -1;
    for (const s of signals) {
        const i = typeof s === 'number' ? s : s.i;
        const dir = typeof s === 'number' ? 'bull' : s.dir;
        if (i + 1 <= busyUntil) continue;
        const t = simulateOne(prep, i, dir, feePct);
        if (!t) continue;
        busyUntil = t.exitIdx;
        out.push({
            symbol: prep.symbol,
            variant: variantId,
            dir: t.dir,
            entryIdx: t.entryIdx,
            entryTime: t.entryTime,
            exitTime: t.exitTime,
            r: t.r,
            riskAtr: t.riskAtr,
            tp1R: t.tp1R,
            tp2R: t.tp2R,
            smart: scoreAt ? Number(scoreAt(i)) || 0 : 0
        });
    }
    return out;
}

/**
 * Rastgele hisse tabanı: her gerçek işlem için aynı giriş gününde, o gün barı ve ısınması olan, gerçek sembolden
 * farklı hisselerden rastgele seçilir; aynı yön ve sabit kural. Kayıt symbol = gerçek işlemin sembolü (küme
 * eşleşmesi), matchSymbol = seçilen hisse.
 */
export function buildRandomStockTrades(realTrades = [], preps = new Map(), { matches = RANDOM_MATCHES_PER_TRADE, seed = 13, feePct = 0.0015, warmup = 200 } = {}) {
    const rng = createRng(seed);
    const all = [...preps.values()].sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
    const out = [];
    for (const real of realTrades) {
        const day = dayKey(real.entryTime);
        const pool = [];
        for (const p of all) {
            if (p.symbol === real.symbol) continue;
            const idx = p.idxByDay.get(day);
            if (idx === undefined || idx - 1 < warmup || idx + 1 >= p.bars.length) continue;
            pool.push({ p, sig: idx - 1 });
        }
        if (!pool.length) continue;
        for (let k = 0; k < matches; k++) {
            const pick = pool[Math.floor(rng() * pool.length)];
            const t = simulateOne(pick.p, pick.sig, real.dir, feePct);
            if (!t) continue;
            out.push({
                symbol: real.symbol,
                matchSymbol: pick.p.symbol,
                dir: t.dir,
                entryTime: t.entryTime,
                exitTime: t.exitTime,
                r: t.r,
                matchOf: real.entryTime
            });
        }
    }
    return out;
}

/** Rastgele gün tabanı: aynı hissede, aynı dönemde rastgele gün (Proje A tabanı; t+1 açılış, aynı risk katı). */
export function buildRandomDayTrades(prep, realTrades = [], { periods, seed = 11, feePct = 0.0015, matches = RANDOM_MATCHES_PER_TRADE } = {}) {
    return buildRandomMatchedTrades(prep.bars, realTrades, { periods, seed, feePct, matches, symbol: prep.symbol });
}
