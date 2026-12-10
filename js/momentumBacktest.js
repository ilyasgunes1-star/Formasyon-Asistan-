// =====================================================================
// MOMENTUM / GÖRELİ GÜÇ GEÇMİŞ TESTİ (Proje B) — saf hesaplama modülü
// Kesitsel momentum sıralaması (sıfır lookahead), tetik sinyalleri, sabit kurallı işlem simülasyonu,
// rastgele hisse / rastgele gün tabanları, klasik sıralama portföyü ve önceden sabit aday seçimi.
// Koşucu: scripts/momentumBenchmark.mjs. DOM'a dokunmaz.
// =====================================================================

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
