// =====================================================================
// BİRLEŞİK GÜVEN SKORU GEÇMİŞ TESTİ MOTORU (SIFIR LOOKAHEAD) & ABLASYON VARYANTLARI
// - Her mumda yalnızca o ana kadarki veriyle (canlı radarla aynı uzunlukta kayan pencere)
//   js/signalPipeline.js hattını çalıştırır; sinyal mum kapanışında görülür.
// - Giriş bir sonraki mumun açılışından; çıkışlar runMiniBacktest kurallarıyla
//   (TP1'de %20 kâr al + %80 Supertrend runner, gap'li stop en fazla 2.5R, komisyon).
// - Pahalı bağlam her mumda bir kez hesaplanır; bileşen kombinasyonları (varyantlar) aynı bağlam
//   üzerinden ucuzca puanlanır ve her varyant kendi pozisyon durumunu ayrı tutar.
// Saf modüldür: dosya okumaz, DOM'a dokunmaz. Kesitsel filtreler (Esnek Kalkan, sektör genişliği)
// çağırana ait geri çağırma fonksiyonlarıyla sağlanır.
// =====================================================================

import { calcATR, calcSupertrend } from './indicators.js?v=20261209a5';
import {
    analyzeBenchmark,
    runMiniBacktest,
    calcBacktestFeedback,
    simulateBreakoutTradeExits,
    summarizeMiniBacktestTrades
} from './tradePlanAndBacktest.js?v=20261209a5';
import {
    SIGNAL_SCORE_COMPONENTS,
    prepareSignalContext,
    scoreSignalContext,
    buildSignalResult
} from './signalPipeline.js?v=20261209a5';
import { RADAR_READY_MIN_SCORE, isRadarItemActionable, calcRadarSmartPriority } from './radarUniverses.js?v=20261209a5';
import { MIN_BREAKOUT_VOL_RATIO, getTfStrategyRule } from './strategyConfig.js?v=20261209a5';

/** Canlı uygulamanın her zaman diliminde çektiği yaklaşık geçmiş uzunluğu (bar). */
export const DEFAULT_BACKTEST_WINDOW = Object.freeze({ '1h': 1750, '4h': 1000, '1d': 1260, '1w': 1040 });

/** Sinyal sonrası (skordan bağımsız) liste filtreleri. */
export const SIGNAL_FILTERS = Object.freeze([
    { key: 'threshold70', label: `${RADAR_READY_MIN_SCORE}+ Eşiği` },
    { key: 'volRatio', label: `${MIN_BREAKOUT_VOL_RATIO}x Kırılım Hacmi` },
    { key: 'flexibleShield', label: 'Esnek Makro Kalkan' },
    { key: 'sectorBreadth', label: 'Sektör Genişliği (>%50 EMA50)' }
]);

/**
 * Canlı radarın bugünkü filtreleri (getCurrentRadarFilteredList, "İşleme Hazır" sekmesi):
 * 70+, 1.2x hacim, TF kuralında varsa sektör genişliği. Esnek Kalkan canlı listeye uygulanmıyor.
 */
export function getLiveSignalFilters(tf = '1d') {
    const rule = getTfStrategyRule(tf);
    return {
        threshold70: true,
        volRatio: true,
        flexibleShield: false,
        sectorBreadth: Boolean(rule.sectorBreadthShield)
    };
}

const ALL_COMPONENTS_OFF = Object.freeze(Object.fromEntries(SIGNAL_SCORE_COMPONENTS.map(c => [c.key, false])));
const ALL_FILTERS_OFF = Object.freeze(Object.fromEntries(SIGNAL_FILTERS.map(f => [f.key, false])));

/**
 * Ablasyon varyant listesi:
 *  - full: canlı sistem (tüm bileşenler + canlı filtreler)
 *  - extra: Esnek Kalkan (ve TF kuralında yoksa sektör genişliği) eklenmiş tam sistem
 *  - loo: tam sistemden tek bir bileşen/filtre çıkarılmış (leave-one-out)
 *  - add: yalın formasyondan başlayıp bileşenler sırayla eklenen kümülatif seri; son adım tam sisteme eşittir
 */
export function buildAblationVariants(tf = '1d') {
    const live = getLiveSignalFilters(tf);
    const variants = [];
    variants.push({ id: 'full', group: 'full', label: 'Tam sistem (canlı radar kuralı)', components: {}, filters: { ...live } });

    if (!live.flexibleShield) {
        variants.push({ id: 'extra_flexibleShield', group: 'extra', label: '+ Esnek Makro Kalkan', components: {}, filters: { ...live, flexibleShield: true } });
    }
    if (!live.sectorBreadth) {
        variants.push({ id: 'extra_sectorBreadth', group: 'extra', label: '+ Sektör Genişliği', components: {}, filters: { ...live, sectorBreadth: true } });
    }

    for (const c of SIGNAL_SCORE_COMPONENTS) {
        variants.push({ id: `loo_${c.key}`, group: 'loo', label: `− ${c.label}`, components: { [c.key]: false }, filters: { ...live } });
    }
    for (const f of SIGNAL_FILTERS) {
        if (!live[f.key]) continue;
        variants.push({ id: `loo_${f.key}`, group: 'loo', label: `− ${f.label}`, components: {}, filters: { ...live, [f.key]: false } });
    }

    // Kümülatif ekleme: 0) yalın formasyon (skor/tavan/filtre yok) 1) + eşik 2..) + bileşenler 3) + canlı filtreler
    const comps = { ...ALL_COMPONENTS_OFF };
    const filters = { ...ALL_FILTERS_OFF };
    variants.push({ id: 'add_base', group: 'add', label: 'Yalın formasyon kırılımı', components: { ...comps }, filters: { ...filters } });
    filters.threshold70 = true;
    variants.push({ id: 'add_threshold70', group: 'add', label: `+ ${RADAR_READY_MIN_SCORE}+ Eşiği`, components: { ...comps }, filters: { ...filters } });
    for (const c of SIGNAL_SCORE_COMPONENTS) {
        comps[c.key] = true;
        variants.push({ id: `add_${c.key}`, group: 'add', label: `+ ${c.label}`, components: { ...comps }, filters: { ...filters } });
    }
    for (const f of SIGNAL_FILTERS) {
        if (!live[f.key] || filters[f.key]) continue;
        filters[f.key] = true;
        variants.push({ id: `add_${f.key}`, group: 'add', label: `+ ${f.label}`, components: { ...comps }, filters: { ...filters } });
    }
    return variants;
}

function componentsKey(components) {
    return SIGNAL_SCORE_COMPONENTS.map(c => (components && components[c.key] === false ? '0' : '1')).join('');
}

/**
 * Tam seri üzerinde bir kez koşan runMiniBacktest işlemlerinden, t anına kadar kapanmış olanlarla
 * nedensel (geleceği görmeyen) geri bildirim sağlayıcısı üretir. info.fromTime ile canlıdaki gibi
 * yalnızca pencere içindeki son 750 barda açılmış işlemler sayılır; t'den sonra kapanan işlemler açık kabul edilir.
 */
export function createCausalBtFeedbackProvider(allTrades = [], feePct = 0.0015) {
    return (ctx, info) => {
        const { fromTime, nowTime } = info;
        const list = [];
        for (const tr of allTrades) {
            if (tr.time < fromTime) continue;
            if (tr.time > nowTime) break;
            if (tr.outcome !== 'OPEN' && tr.runnerExitTime <= nowTime && tr.exitTime <= nowTime) {
                list.push(tr);
            } else {
                list.push({ ...tr, outcome: 'OPEN', rVal: 0, runnerR: 0, earlyProtectR: 0, hybridC5R: 0 });
            }
        }
        const summary = summarizeMiniBacktestTrades(list, feePct);
        return calcBacktestFeedback(summary, ctx.pat.conceptKey);
    };
}

/**
 * Tek sembolde sıfır-lookahead sinyal geçmiş testi.
 * @returns {{ symbol, barCount, evaluatedBars, contextBars, trades: Object<string, Array> }}
 *   trades[variantId] = [{ entryTime, exitTime, dir, r, rFixed, outcome, score, volRatio }]
 */
export function runSignalBacktest(bars, opts = {}) {
    const {
        symbol = '',
        timeframe = '1d',
        pivotN = 4,
        scaleMode = 'log',
        rsiPeriod = 14,
        strictTouches = false,
        useMtf = true,
        useMtfWalls = true,
        useBench = true,
        hybridExit4h = false,
        feePct = 0.0015,
        longOnly = true,
        maxBreakoutAge = 5,
        benchBars = null,
        shieldAt = null,
        breadthAt = null,
        variants = buildAblationVariants(timeframe)
    } = opts;
    const n = Array.isArray(bars) ? bars.length : 0;
    const window = Math.max(120, Math.floor(opts.window || DEFAULT_BACKTEST_WINDOW[timeframe] || 1260));
    const warmup = Math.max(80, Math.min(window, Math.floor(opts.warmup || 200)));
    const trades = Object.fromEntries(variants.map(v => [v.id, []]));
    const out = { symbol, barCount: n, evaluatedBars: 0, contextBars: 0, trades };
    if (n < warmup + 10) return out;

    const stFull = calcSupertrend(bars, 10, 3.0);
    const needsBt = variants.some(v => !v.components || v.components.btFeedback !== false);
    const btTrades = needsBt
        ? runMiniBacktest(bars, pivotN, calcATR(bars, 14), scaleMode, strictTouches, feePct, { maxLookback: 0 }).allTrades
        : [];
    const btProvider = createCausalBtFeedbackProvider(btTrades, feePct);

    const vState = variants.map(v => ({
        v,
        busyUntil: -1,
        used: new Set(),
        compsKey: componentsKey(v.components)
    }));

    let benchPtr = -1;
    const benchList = Array.isArray(benchBars) ? benchBars : [];

    for (let t = warmup - 1; t <= n - 2; t++) {
        const free = vState.filter(s => s.busyUntil < t);
        if (!free.length) continue;

        const winStart = Math.max(0, t - window + 1);
        const win = bars.slice(winStart, t + 1);
        const lastIdx = win.length - 1;
        const nowTime = bars[t].time;
        out.evaluatedBars++;

        let boKey = null;
        const gate = pat => {
            if (pat.breakoutIdx === null || !Number.isFinite(pat.breakoutIdx) || !pat.breakoutDir) return false;
            if (longOnly && pat.breakoutDir !== 'bull') return false;
            if (lastIdx - pat.breakoutIdx > maxBreakoutAge) return false;
            boKey = `${win[pat.breakoutIdx].time}|${pat.breakoutDir}`;
            return free.some(s => !s.used.has(boKey));
        };

        while (benchPtr + 1 < benchList.length && benchList[benchPtr + 1].time <= nowTime) benchPtr++;
        let benchCtx = null;
        if (useBench && benchPtr >= 24) {
            const bWin = benchList.slice(Math.max(0, benchPtr - window + 1), benchPtr + 1);
            benchCtx = { benchBars: bWin, benchData: analyzeBenchmark(bWin, { symbol: 'SPY', market: 'ABD / Global Lider' }, false) };
        }

        const fromIdx = Math.max(winStart, t - 750 + 1);
        const ctx = prepareSignalContext(win, {
            timeframe,
            pivotN,
            scaleMode,
            rsiPeriod,
            strictTouches,
            useMtf,
            useMtfWalls,
            useBench,
            hybridExit4h,
            liveLastBar: false,
            benchCtx,
            patternGate: gate,
            btFeedbackProvider: c => btProvider(c, { fromTime: bars[fromIdx].time, nowTime })
        });
        if (!ctx.pat || ctx.gated || !ctx.plan || ctx.dir !== ctx.pat.breakoutDir) continue;
        out.contextBars++;

        const { plan, dir } = ctx;
        const actionable = isRadarItemActionable({
            error: null,
            pat: ctx.pat,
            plan,
            statusCode: plan.priceStatus ? plan.priceStatus.code : null
        });
        if (!actionable) continue;

        const entryIdx = t + 1;
        const entry = Number(bars[entryIdx].open);
        const { sl, tp1, tp2 } = plan;
        if (![entry, sl, tp1, tp2].every(Number.isFinite) || entry <= 0) continue;
        // Açılış boşluğu stopu veya TP1'i zaten geçtiyse işleme girilmez
        if (dir === 'bull' ? (entry <= sl || entry >= tp1) : (entry >= sl || entry <= tp1)) continue;

        const volRatio = Number.isFinite(plan.volRatio) ? plan.volRatio : 0;
        let breadthPass = null;
        let shieldPass = null;
        const scoreCache = new Map();
        let sim = null;
        let rankInfo = null;
        // Portföy sıralaması için: tam sistem skoru ve canlı radarın "akıllı öncelik" puanı (varyanttan bağımsız)
        const getRankInfo = () => {
            if (!rankInfo) {
                const fullKey = componentsKey(null);
                let fullScored = scoreCache.get(fullKey);
                if (!fullScored) {
                    fullScored = scoreSignalContext(ctx, null);
                    scoreCache.set(fullKey, fullScored);
                }
                rankInfo = {
                    fullScore: fullScored.totalScore,
                    smart: calcRadarSmartPriority(buildSignalResult(ctx, fullScored))
                };
            }
            return rankInfo;
        };

        for (const s of free) {
            if (s.used.has(boKey)) continue;
            const f = s.v.filters || {};
            if (f.volRatio && volRatio < MIN_BREAKOUT_VOL_RATIO) continue;
            if (f.sectorBreadth && typeof breadthAt === 'function') {
                if (breadthPass === null) breadthPass = breadthAt(symbol, nowTime) !== false;
                if (!breadthPass) continue;
            }
            if (f.flexibleShield && typeof shieldAt === 'function') {
                if (shieldPass === null) shieldPass = shieldAt(dir, bars[entryIdx].time) !== false;
                if (!shieldPass) continue;
            }
            let scored = scoreCache.get(s.compsKey);
            if (!scored) {
                scored = scoreSignalContext(ctx, s.v.components);
                scoreCache.set(s.compsKey, scored);
            }
            if (f.threshold70 && scored.totalScore < RADAR_READY_MIN_SCORE) continue;

            if (!sim) {
                sim = simulateBreakoutTradeExits({ bars, entryIdx, dir, entry, sl, tp1, tp2, feePct, stData: stFull });
            }
            s.used.add(boKey);
            if (sim.outcome === 'OPEN') {
                // Veri sonunda hâlâ açık: istatistiğe girmez, sembol sonuna kadar meşgul
                s.busyUntil = n;
                continue;
            }
            const exitIdx = Math.max(sim.exitIdx, sim.runnerExitIdx);
            s.busyUntil = exitIdx;
            const ri = getRankInfo();
            trades[s.v.id].push({
                symbol,
                entryTime: bars[entryIdx].time,
                exitTime: bars[exitIdx].time,
                dir,
                r: Number(sim.runnerR.toFixed(3)),
                rFixed: Number(sim.rVal.toFixed(3)),
                outcome: sim.outcome,
                score: scored.totalScore,
                fullScore: ri.fullScore,
                smart: ri.smart,
                volRatio: Number(volRatio.toFixed(2))
            });
        }
    }
    return out;
}

// ---------------------------------------------------------------------
// İSTATİSTİK
// ---------------------------------------------------------------------
export const ABLATION_PERIODS = Object.freeze([
    { id: 'dev', label: '2010–2019 (Geliştirme)', minYear: 2010, maxYear: 2019 },
    { id: 'crisis', label: '2020–2022 (Kriz)', minYear: 2020, maxYear: 2022 },
    { id: 'oos', label: '2023–2026 (İleri Test)', minYear: 2023, maxYear: 2026 }
]);

/**
 * İşlem listesinden: işlem sayısı, isabet %, kâr faktörü, işlem başına R, net R ve
 * maks düşüş (çıkış zamanına göre sıralı kümülatif R eğrisinde tepe-dip, R cinsinden).
 */
export function calcTradeStats(list = []) {
    const sorted = [...list].sort((a, b) => (a.exitTime - b.exitTime) || (a.entryTime - b.entryTime));
    let wins = 0;
    let grossWin = 0;
    let grossLoss = 0;
    let net = 0;
    let peak = 0;
    let maxDd = 0;
    for (const tr of sorted) {
        const r = Number(tr.r) || 0;
        net += r;
        if (r > 0) {
            wins++;
            grossWin += r;
        } else if (r < 0) {
            grossLoss += -r;
        }
        if (net > peak) peak = net;
        if (peak - net > maxDd) maxDd = peak - net;
    }
    const count = sorted.length;
    return {
        trades: count,
        winRate: count ? Number(((wins / count) * 100).toFixed(1)) : 0,
        profitFactor: grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : (grossWin > 0 ? 9.99 : 0),
        avgR: count ? Number((net / count).toFixed(3)) : 0,
        netR: Number(net.toFixed(2)),
        maxDrawdownR: Number(maxDd.toFixed(2))
    };
}

export function calcPeriodStats(list = []) {
    const out = {};
    for (const p of ABLATION_PERIODS) {
        out[p.id] = calcTradeStats(list.filter(tr => {
            const yr = new Date(tr.entryTime * 1000).getUTCFullYear();
            return yr >= p.minYear && yr <= p.maxYear;
        }));
    }
    out.all = calcTradeStats(list);
    return out;
}

// ---------------------------------------------------------------------
// SLOT SINIRLI PORTFÖY & KÜME BOOTSTRAP GÜVEN ARALIĞI
// ---------------------------------------------------------------------
function createRng(seed = 1) {
    let a = (seed >>> 0) || 1;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const PORTFOLIO_RANKINGS = Object.freeze([
    { key: 'smart', label: 'Akıllı öncelik (canlı 1D)' },
    { key: 'score', label: 'Skor' },
    { key: 'volRatio', label: 'Kırılım hacmi (canlı 1W/4H)' },
    { key: 'random', label: 'Rastgele' }
]);

/**
 * Sınırlı slotlu portföy: aynı giriş anındaki adaylar sıralanır, boş slot kadarı alınır.
 * Bir slot, pozisyonun çıkış mumu giriş anından önceyse boşalmış sayılır. Sembol başına tek pozisyon.
 * rankBy: 'smart' | 'score' (tam sistem skoru) | 'volRatio' | 'random' (seed ile tekrarlanabilir)
 */
export function simulateSlotPortfolio(trades = [], { slots = 4, rankBy = 'score', seed = 1 } = {}) {
    const rng = createRng(seed);
    const byTime = new Map();
    for (const tr of trades) {
        if (!byTime.has(tr.entryTime)) byTime.set(tr.entryTime, []);
        byTime.get(tr.entryTime).push(tr);
    }
    const times = Array.from(byTime.keys()).sort((a, b) => a - b);
    const metric = tr => {
        if (rankBy === 'smart') return Number(tr.smart) || 0;
        if (rankBy === 'volRatio') return Number(tr.volRatio) || 0;
        return Number(tr.fullScore ?? tr.score) || 0;
    };
    let open = [];
    const taken = [];
    for (const t of times) {
        open = open.filter(p => p.exitTime >= t);
        const free = slots - open.length;
        const group = byTime.get(t).filter(tr => !open.some(p => p.symbol === tr.symbol));
        if (free <= 0 || !group.length) continue;
        let ranked;
        if (rankBy === 'random') {
            ranked = group
                .map(tr => ({ tr, k: rng() }))
                .sort((a, b) => a.k - b.k)
                .map(x => x.tr);
        } else {
            ranked = [...group].sort((a, b) => (metric(b) - metric(a)) || String(a.symbol).localeCompare(String(b.symbol)));
        }
        for (const tr of ranked.slice(0, free)) {
            taken.push(tr);
            open.push(tr);
        }
    }
    return taken;
}

function percentile(sorted, q) {
    if (!sorted.length) return NaN;
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Sembol kümeli (paired) bootstrap: sembolleri iadeli yeniden örnekler; her örnekte tüm varyantlar
 * aynı sembol kümesiyle ölçülür. Böylece aynı işlemleri paylaşan varyant farkları doğru değerlendirilir
 * ve aynı hissedeki işlemlerin birbirine bağımlılığı hesaba katılır.
 * @param symbolTrades  [{ symbol, trades: { [variantId]: [{ entryTime, r }] } }]
 * @returns { [variantId]: { [periodId]: { lo, hi, deltaLo, deltaHi } } }  (R/işlem için %95 GA)
 */
export function clusterBootstrapAvgR(symbolTrades = [], variantIds = [], { refId = 'full', iterations = 1000, seed = 7 } = {}) {
    const S = symbolTrades.length;
    const periods = ABLATION_PERIODS;
    const V = variantIds.length;
    const P = periods.length;
    const sums = new Float64Array(V * P * S);
    const cnts = new Float64Array(V * P * S);
    const pIdx = tr => {
        const yr = new Date(tr.entryTime * 1000).getUTCFullYear();
        return periods.findIndex(p => yr >= p.minYear && yr <= p.maxYear);
    };
    symbolTrades.forEach((st, si) => {
        variantIds.forEach((vid, vi) => {
            for (const tr of (st.trades && st.trades[vid]) || []) {
                const pi = pIdx(tr);
                if (pi < 0) continue;
                const k = (vi * P + pi) * S + si;
                sums[k] += Number(tr.r) || 0;
                cnts[k] += 1;
            }
        });
    });
    const refVi = variantIds.indexOf(refId);
    const means = Array.from({ length: V * P }, () => []);
    const deltas = Array.from({ length: V * P }, () => []);
    const rng = createRng(seed);
    const draw = new Int32Array(S);
    for (let b = 0; b < iterations && S > 0; b++) {
        for (let i = 0; i < S; i++) draw[i] = Math.floor(rng() * S);
        const cur = new Float64Array(V * P);
        for (let vp = 0; vp < V * P; vp++) {
            let sum = 0;
            let cnt = 0;
            const base = vp * S;
            for (let i = 0; i < S; i++) {
                sum += sums[base + draw[i]];
                cnt += cnts[base + draw[i]];
            }
            cur[vp] = cnt > 0 ? sum / cnt : NaN;
            if (cnt > 0) means[vp].push(cur[vp]);
        }
        if (refVi >= 0) {
            for (let vi = 0; vi < V; vi++) {
                for (let pi = 0; pi < P; pi++) {
                    const d = cur[vi * P + pi] - cur[refVi * P + pi];
                    if (Number.isFinite(d)) deltas[vi * P + pi].push(d);
                }
            }
        }
    }
    const out = {};
    variantIds.forEach((vid, vi) => {
        out[vid] = {};
        periods.forEach((p, pi) => {
            const m = means[vi * P + pi].sort((a, b) => a - b);
            const d = deltas[vi * P + pi].sort((a, b) => a - b);
            const r3 = x => (Number.isFinite(x) ? Number(x.toFixed(3)) : null);
            out[vid][p.id] = {
                lo: r3(percentile(m, 0.025)),
                hi: r3(percentile(m, 0.975)),
                deltaLo: r3(percentile(d, 0.025)),
                deltaHi: r3(percentile(d, 0.975))
            };
        });
    });
    return out;
}
