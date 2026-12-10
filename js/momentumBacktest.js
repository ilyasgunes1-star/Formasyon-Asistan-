// =====================================================================
// MOMENTUM / GÖRELİ GÜÇ GEÇMİŞ TESTİ (Proje B) — saf hesaplama modülü
// Kesitsel momentum sıralaması (sıfır lookahead), tetik sinyalleri, sabit kurallı işlem simülasyonu,
// rastgele hisse / rastgele gün tabanları, klasik sıralama portföyü ve önceden sabit aday seçimi.
// Koşucu: scripts/momentumBenchmark.mjs. DOM'a dokunmaz.
// =====================================================================

import { calcEMA } from './indicators.js?v=20261210a5';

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
