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

import { calcSupertrend, calcATR } from './indicators.js?v=20261210a5';
import {
    analyzeBenchmark,
    simulateBreakoutTradeExits
} from './tradePlanAndBacktest.js?v=20261210a5';
import {
    SIGNAL_SCORE_COMPONENTS,
    prepareSignalContext,
    scoreSignalContext,
    buildSignalResult
} from './signalPipeline.js?v=20261210a5';
import { RADAR_READY_MIN_SCORE, isRadarItemActionable, calcRadarSmartPriority } from './radarUniverses.js?v=20261210a5';
import { MIN_BREAKOUT_VOL_RATIO, getTfStrategyRule } from './strategyConfig.js?v=20261210a5';

/** Canlı uygulamanın her zaman diliminde çektiği yaklaşık geçmiş uzunluğu (bar). */
export const DEFAULT_BACKTEST_WINDOW = Object.freeze({ '1h': 1750, '4h': 1000, '1d': 1260, '1w': 1040 });

/** Eşik hassasiyeti testinde denenen minimum skor seviyeleri (canlı: RADAR_READY_MIN_SCORE). */
export const THRESHOLD_SWEEP = Object.freeze([55, 60, 65, 70, 75, 80]);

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
 *  - thr: eşik hassasiyeti — canlı filtrelerle THRESHOLD_SWEEP seviyeleri (minScore), Monte Carlo tavanlı ve tavansız
 */
const CANDIDATE_DIRS = ['both', 'long', 'short'];

/**
 * Ayar koşusunda seçilen aday sistem: { label?, components?, filters?, minScore?, dirs? }.
 * components: kapatılan bileşenler (yazılmayan açık); filters: yazılmayan filtre kapalı;
 * dirs: 'both' (varsayılan) | 'long' | 'short'.
 */
function buildCandidateVariant(candidate) {
    const dirs = candidate.dirs || 'both';
    if (!CANDIDATE_DIRS.includes(dirs)) throw new Error(`Aday dirs geçersiz: ${dirs} (beklenen: ${CANDIDATE_DIRS.join(', ')})`);
    const v = {
        id: 'candidate',
        group: 'candidate',
        label: candidate.label || 'Aday sistem',
        components: { ...(candidate.components || {}) },
        filters: { ...ALL_FILTERS_OFF, ...(candidate.filters || {}) },
        dirs
    };
    if (Number.isFinite(candidate.minScore)) v.minScore = candidate.minScore;
    return v;
}

export function buildAblationVariants(tf = '1d', { candidate = null } = {}) {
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

    // Eşik hassasiyeti: canlı filtrelerle, farklı minimum skor seviyeleri; ayrıca Monte Carlo tavanı kapalı seri
    for (const thr of THRESHOLD_SWEEP) {
        variants.push({ id: `thr_${thr}`, group: 'thr', label: `Eşik ${thr}+`, minScore: thr, components: {}, filters: { ...live } });
    }
    for (const thr of THRESHOLD_SWEEP) {
        variants.push({ id: `thr_${thr}_noMc`, group: 'thr', label: `Eşik ${thr}+ · MC tavanı yok`, minScore: thr, components: { forecastCap: false }, filters: { ...live } });
    }
    if (candidate) variants.push(buildCandidateVariant(candidate));
    return variants;
}

/** Tür kırılımı için mum etiketi: kırılım mumundaki teyit adı, ters yönlü mum veya teyit yok. */
export const CANDLE_NONE_KEY = 'Mum teyidi yok';
export const CANDLE_CONFLICT_KEY = 'Ters yönlü mum';
export function candleBreakdownKey(candle, dir) {
    if (!candle || !candle.found) return CANDLE_NONE_KEY;
    if (dir && candle.dir && candle.dir !== dir) return CANDLE_CONFLICT_KEY;
    return candle.name || CANDLE_NONE_KEY;
}

function componentsKey(components) {
    return SIGNAL_SCORE_COMPONENTS.map(c => (components && components[c.key] === false ? '0' : '1')).join('');
}

/**
 * Tek sembolde sıfır-lookahead sinyal geçmiş testi.
 * @returns {{ symbol, barCount, evaluatedBars, contextBars, trades: Object<string, Array> }}
 *   trades[variantId] = [{ entryTime, exitTime, dir, r, rFixed, outcome, score, volRatio, pattern, candle }]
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
    const atrFull = calcATR(bars, 14);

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
            patternGate: gate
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
        const patternKey = (ctx.pat && ctx.pat.name) || 'Bilinmeyen formasyon';
        const candleKey = candleBreakdownKey(ctx.candle, dir);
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
            if (s.v.dirs === 'long' && dir !== 'bull') continue;
            if (s.v.dirs === 'short' && dir !== 'bear') continue;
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
            const minScore = Number.isFinite(s.v.minScore) ? s.v.minScore : RADAR_READY_MIN_SCORE;
            if (f.threshold70 && scored.totalScore < minScore) continue;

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
            const riskAbs = Math.abs(entry - sl);
            const atrT = atrFull[t];
            trades[s.v.id].push({
                symbol,
                entryIdx,
                entryTime: bars[entryIdx].time,
                exitTime: bars[exitIdx].time,
                dir,
                r: Number(sim.runnerR.toFixed(3)),
                rFixed: Number(sim.rVal.toFixed(3)),
                outcome: sim.outcome,
                score: scored.totalScore,
                fullScore: ri.fullScore,
                smart: ri.smart,
                volRatio: Number(volRatio.toFixed(2)),
                pattern: patternKey,
                candle: candleKey,
                // Rastgele giriş eşleşmesi için: aynı risk katı ve hedef oranları
                riskAtr: Number.isFinite(atrT) && atrT > 0 ? Number((riskAbs / atrT).toFixed(3)) : null,
                tp1R: riskAbs > 0 ? Number((Math.abs(tp1 - entry) / riskAbs).toFixed(3)) : null,
                tp2R: riskAbs > 0 ? Number((Math.abs(tp2 - entry) / riskAbs).toFixed(3)) : null
            });
        }
    }
    return out;
}

// ---------------------------------------------------------------------
// İSTATİSTİK
// ---------------------------------------------------------------------
export const ABLATION_PERIODS = Object.freeze([
    { id: 'dev', label: '2010–2019 (Geliştirme)', short: 'Gel', minYear: 2010, maxYear: 2019 },
    { id: 'crisis', label: '2020–2022 (Kriz)', short: 'Kriz', minYear: 2020, maxYear: 2022 },
    { id: 'oos', label: '2023–2026 (İleri Test)', short: 'İleri', minYear: 2023, maxYear: 2026 }
]);

const freezePeriods = list => Object.freeze(list.map(p => Object.freeze({ ...p })));
const TUNE_PERIODS = [
    { id: 't1', label: '2010–2015 (Ayar 1)', short: 'Ayar 1', minYear: 2010, maxYear: 2015 },
    { id: 't2', label: '2016–2019 (Ayar 2)', short: 'Ayar 2', minYear: 2016, maxYear: 2019 },
    { id: 't3', label: '2020–2022 (Ayar 3 · Kriz)', short: 'Ayar 3', minYear: 2020, maxYear: 2022 }
];
/**
 * Dönem setleri: legacy = mevcut 3 rejim; tune = yalnız ayar dönemleri (2023+ hiç görülmez);
 * final = ayar dönemleri + son sınav (2023–2026).
 */
export const PERIOD_SETS = Object.freeze({
    legacy: ABLATION_PERIODS,
    tune: freezePeriods(TUNE_PERIODS),
    final: freezePeriods([...TUNE_PERIODS, { id: 'oos', label: '2023–2026 (Son Sınav)', short: 'Son Sınav', minYear: 2023, maxYear: 2026 }])
});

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

export function calcPeriodStats(list = [], periods = ABLATION_PERIODS) {
    const out = {};
    for (const p of periods) {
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
export function createRng(seed = 1) {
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
export function clusterBootstrapAvgR(symbolTrades = [], variantIds = [], { refId = 'full', iterations = 1000, seed = 7, periods = ABLATION_PERIODS } = {}) {
    const S = symbolTrades.length;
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

// ---------------------------------------------------------------------
// FORMASYON / MUM TÜRÜ KIRILIMI
// ---------------------------------------------------------------------
/**
 * Tür seçimi Eğitim döneminde (Geliştirme + Kriz, 2010–2022) yapılır; İleri Test (2023–2026) yalnızca doğrular.
 * Böylece İleri Test verisi kararı veren değil, kararı sınayan dönem olarak kalır.
 */
export const BREAKDOWN_SEGMENTS = Object.freeze([
    { id: 'train', label: 'Eğitim (2010–2022)', minYear: 2010, maxYear: 2022 },
    { id: 'oos', label: 'İleri Test (2023–2026)', minYear: 2023, maxYear: 2026 }
]);
export const BREAKDOWN_MIN_TRAIN_TRADES = 30;
export const BREAKDOWN_MIN_OOS_TRADES = 10;

function segmentIndexOf(tr) {
    const yr = new Date(tr.entryTime * 1000).getUTCFullYear();
    return BREAKDOWN_SEGMENTS.findIndex(sg => yr >= sg.minYear && yr <= sg.maxYear);
}

function breakdownVerdict(row, minTrain, minOos) {
    const tr = row.segments.train;
    const oos = row.segments.oos;
    if (tr.trades < minTrain) return 'yetersiz örnek';
    const ci = row.ci && row.ci.train;
    const sig = ci && Number.isFinite(ci.deltaLo) && Number.isFinite(ci.deltaHi) ? (ci.deltaLo > 0 ? 1 : (ci.deltaHi < 0 ? -1 : 0)) : 0;
    if (!sig) return 'fark yok';
    const word = sig < 0 ? 'zayıf' : 'güçlü';
    if (oos.trades < minOos || !Number.isFinite(row.oosDelta)) return `${word} (İleri örneği az)`;
    const same = sig < 0 ? row.oosDelta < 0 : row.oosDelta > 0;
    return same ? `${word} (İleri teyitli)` : `${word} (İleri teyit etmiyor)`;
}

/**
 * Bir varyantın işlemlerini bir alana (pattern | candle) göre türlere ayırır.
 * Her tür için dönem istatistikleri, Eğitim/İleri segment istatistikleri ve sembol kümeli bootstrap ile
 * "aynı varyanttaki diğer türlere göre" R/işlem farkının %95 GA'sı üretilir.
 * @param symbolTrades  [{ symbol, trades: { [variantId]: [{ entryTime, r, pattern, candle }] } }]
 * @returns {{ variantId, field, rows: Array<{ key, stats, segments, ci, oosDelta, trainDelta, verdict }> }}
 */
export function breakdownTradesByKey(symbolTrades = [], variantId = 'full', field = 'pattern', {
    iterations = 1000,
    seed = 11,
    minTrainTrades = BREAKDOWN_MIN_TRAIN_TRADES,
    minOosTrades = BREAKDOWN_MIN_OOS_TRADES
} = {}) {
    const S = symbolTrades.length;
    const G = BREAKDOWN_SEGMENTS.length;
    const keyIndex = new Map();
    const lists = [];
    const perSym = [];
    symbolTrades.forEach(st => {
        const own = [];
        for (const tr of (st && st.trades && st.trades[variantId]) || []) {
            const key = tr[field] || 'Bilinmeyen';
            if (!keyIndex.has(key)) {
                keyIndex.set(key, keyIndex.size);
                lists.push([]);
            }
            const ki = keyIndex.get(key);
            lists[ki].push(tr);
            own.push({ ki, gi: segmentIndexOf(tr), r: Number(tr.r) || 0 });
        }
        perSym.push(own);
    });
    const K = keyIndex.size;
    const keys = Array.from(keyIndex.keys());

    // sembol × tür × segment toplamları
    const sums = new Float64Array(S * K * G);
    const cnts = new Float64Array(S * K * G);
    perSym.forEach((own, si) => {
        for (const x of own) {
            if (x.gi < 0) continue;
            const k = (si * K + x.ki) * G + x.gi;
            sums[k] += x.r;
            cnts[k] += 1;
        }
    });

    const deltaOf = (keySum, keyCnt, totSum, totCnt) => {
        const restCnt = totCnt - keyCnt;
        if (keyCnt <= 0 || restCnt <= 0) return NaN;
        return keySum / keyCnt - (totSum - keySum) / restCnt;
    };

    const samples = Array.from({ length: K * G }, () => []);
    const rng = createRng(seed);
    const kSum = new Float64Array(K * G);
    const kCnt = new Float64Array(K * G);
    for (let b = 0; b < iterations && S > 0 && K > 0; b++) {
        kSum.fill(0);
        kCnt.fill(0);
        for (let i = 0; i < S; i++) {
            const si = Math.floor(rng() * S);
            const off = si * K * G;
            for (let j = 0; j < K * G; j++) {
                kSum[j] += sums[off + j];
                kCnt[j] += cnts[off + j];
            }
        }
        for (let g = 0; g < G; g++) {
            let tS = 0;
            let tC = 0;
            for (let ki = 0; ki < K; ki++) {
                tS += kSum[ki * G + g];
                tC += kCnt[ki * G + g];
            }
            for (let ki = 0; ki < K; ki++) {
                const d = deltaOf(kSum[ki * G + g], kCnt[ki * G + g], tS, tC);
                if (Number.isFinite(d)) samples[ki * G + g].push(d);
            }
        }
    }

    // nokta tahminleri
    const tot = new Float64Array(G * 2);
    const keyTot = new Float64Array(K * G * 2);
    for (let si = 0; si < S; si++) {
        for (let ki = 0; ki < K; ki++) {
            for (let g = 0; g < G; g++) {
                const k = (si * K + ki) * G + g;
                keyTot[(ki * G + g) * 2] += sums[k];
                keyTot[(ki * G + g) * 2 + 1] += cnts[k];
                tot[g * 2] += sums[k];
                tot[g * 2 + 1] += cnts[k];
            }
        }
    }

    const r3 = x => (Number.isFinite(x) ? Number(x.toFixed(3)) : null);
    const rows = keys.map((key, ki) => {
        const list = lists[ki];
        const segments = {};
        const ci = {};
        const pointDelta = {};
        BREAKDOWN_SEGMENTS.forEach((sg, g) => {
            segments[sg.id] = calcTradeStats(list.filter(tr => segmentIndexOf(tr) === g));
            const d = samples[ki * G + g].sort((a, b) => a - b);
            ci[sg.id] = { deltaLo: r3(percentile(d, 0.025)), deltaHi: r3(percentile(d, 0.975)) };
            pointDelta[sg.id] = r3(deltaOf(keyTot[(ki * G + g) * 2], keyTot[(ki * G + g) * 2 + 1], tot[g * 2], tot[g * 2 + 1]));
        });
        const row = {
            key,
            stats: calcPeriodStats(list),
            segments,
            ci,
            trainDelta: pointDelta.train,
            oosDelta: pointDelta.oos
        };
        row.verdict = breakdownVerdict(row, minTrainTrades, minOosTrades);
        return row;
    });
    rows.sort((a, b) => (b.segments.train.trades - a.segments.train.trades) || (b.stats.all.trades - a.stats.all.trades) || a.key.localeCompare(b.key));
    return { variantId, field, rows };
}
