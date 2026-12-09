// =====================================================================
// MERKEZİ CANLI STRATEJİ KONFİGÜRASYONU (FAZ 4 DONDURULMUŞ KURALLAR)
// Tüm canlı motorlar (radar, işlem planı, portföy, UI) bu tek merkezden beslenir.
// =====================================================================

export const LIVE_TIMEFRAMES = Object.freeze(['1w', '1d', '4h']);

export const TF_PRIORITY = Object.freeze({
    '1w': 3,
    '1d': 2,
    '4h': 1
});

export const DEFAULT_LONG_ONLY = true;

export const MIN_BREAKOUT_VOL_RATIO = 1.2;
export const VOL_SMA_PERIOD = 20;

export const FLEXIBLE_MACRO_SHIELD = Object.freeze({
    spyEmaPeriod: 50,
    vixAbsoluteMax: 30,
    vixEmaPeriod: 20,
    label: 'SPY > EMA50 VE (VIX < 30 VEYA VIX < VIX_EMA20)'
});

export const HYBRID_EXIT_4H_SPEC = Object.freeze({
    code: 'C5',
    partialR: 2,
    partialPct: 0.40,
    runnerPct: 0.60,
    breakevenAfterPartial: true,
    supertrendPeriod: 10,
    supertrendMult: 3,
    label: '+2R %40 Kısmi Kâr + %60 BE & Supertrend (10,3)'
});

export const TF_STRATEGY_RULES = Object.freeze({
    '1w': Object.freeze({
        tf: '1w',
        code: 'C4',
        label: '1W (C4): Esnek Kalkan + 1.2x Hacim + Sektör Breadth (>%50) + Hacim Sıralaması',
        flexibleMacroShield: true,
        minVolRatio: MIN_BREAKOUT_VOL_RATIO,
        sectorBreadthShield: true,
        minSectorBreadthPct: 50,
        rankByVolume: true,
        hybridExitMode: false
    }),
    '1d': Object.freeze({
        tf: '1d',
        code: 'C2',
        label: '1D (C2): Esnek Kalkan + 1.2x Hacim (Sektör Engeli Yok)',
        flexibleMacroShield: true,
        minVolRatio: MIN_BREAKOUT_VOL_RATIO,
        sectorBreadthShield: false,
        minSectorBreadthPct: 0,
        rankByVolume: false,
        hybridExitMode: false
    }),
    '4h': Object.freeze({
        tf: '4h',
        code: 'C4',
        optionalHybridCode: 'C5',
        label: '4H (C4): Esnek Kalkan + 1.2x Hacim + Sektör Breadth (>%50) + Hacim Sıralaması',
        flexibleMacroShield: true,
        minVolRatio: MIN_BREAKOUT_VOL_RATIO,
        sectorBreadthShield: true,
        minSectorBreadthPct: 50,
        rankByVolume: true,
        hybridExitMode: false,
        hybridExitSpec: HYBRID_EXIT_4H_SPEC
    })
});

export const PORTFOLIO_PROFILES = Object.freeze({
    P1_BALANCED: Object.freeze({
        id: 'P1_BALANCED',
        label: 'P1 — Dengeli (%0.85)',
        shortLabel: 'P1 Dengeli',
        maxTotalSlots: 12,
        maxSlotsByTf: Object.freeze({ '1w': 4, '1d': 4, '4h': 4 }),
        riskPctByTf: Object.freeze({ '1w': 0.85, '1d': 0.85, '4h': 0.85 }),
        maxPerSymbol: 1,
        higherTfPriority: true
    }),
    P2_GROWTH: Object.freeze({
        id: 'P2_GROWTH',
        label: 'P2 — Büyüme (%1.25 / %1.0 / %1.0)',
        shortLabel: 'P2 Büyüme',
        maxTotalSlots: 12,
        maxSlotsByTf: Object.freeze({ '1w': 4, '1d': 4, '4h': 4 }),
        riskPctByTf: Object.freeze({ '1w': 1.25, '1d': 1.0, '4h': 1.0 }),
        maxPerSymbol: 1,
        higherTfPriority: true
    })
});

export const DEFAULT_PORTFOLIO_PROFILE = 'P1_BALANCED';

export function normalizeLiveTimeframe(tf, fallback = '1d') {
    const t = String(tf || '').toLowerCase().trim();
    if (LIVE_TIMEFRAMES.includes(t)) return t;
    return LIVE_TIMEFRAMES.includes(fallback) ? fallback : '1d';
}

export function isLiveTimeframe(tf) {
    return LIVE_TIMEFRAMES.includes(String(tf || '').toLowerCase().trim());
}

export function getTfPriority(tf) {
    const t = String(tf || '').toLowerCase().trim();
    return TF_PRIORITY[t] || 0;
}

export function getTfStrategyRule(tf, { hybridExit4h = false } = {}) {
    const norm = normalizeLiveTimeframe(tf, '1d');
    const base = TF_STRATEGY_RULES[norm] || TF_STRATEGY_RULES['1d'];
    if (norm === '4h') {
        const useHybrid = !!hybridExit4h;
        return {
            ...base,
            hybridExitMode: useHybrid,
            activeCode: useHybrid ? 'C5' : base.code
        };
    }
    return {
        ...base,
        activeCode: base.code
    };
}

export function getPortfolioProfile(profileId = DEFAULT_PORTFOLIO_PROFILE) {
    const key = String(profileId || '').toUpperCase().trim();
    return PORTFOLIO_PROFILES[key] || PORTFOLIO_PROFILES[DEFAULT_PORTFOLIO_PROFILE];
}

export function getProfileRiskPctForTf(profileId, tf) {
    const prof = getPortfolioProfile(profileId);
    const norm = normalizeLiveTimeframe(tf, '1d');
    return prof.riskPctByTf[norm] ?? 0.85;
}

/**
 * Esnek Makro Kalkan kontrolü:
 * SPY > EMA50 VE (VIX < 30 VEYA VIX < VIX_EMA20)
 */
export function isFlexibleMacroShieldPass({ spyClose, spyEma50, vixClose, vixEma20 } = {}) {
    const spyOk = Number.isFinite(spyClose) && Number.isFinite(spyEma50) && spyClose > spyEma50;
    const vixUnder30 = Number.isFinite(vixClose) && vixClose < FLEXIBLE_MACRO_SHIELD.vixAbsoluteMax;
    const vixUnderEma = Number.isFinite(vixClose) && Number.isFinite(vixEma20) && vixClose < vixEma20;
    const vixOk = vixUnder30 || vixUnderEma;
    return {
        pass: spyOk && vixOk,
        spyOk,
        vixOk,
        vixUnder30,
        vixUnderEma
    };
}

/**
 * Kırılım/sinyal barı hacim oranı: signalBar.volume / SMA20(volume) (sıfır look-ahead).
 */
export function calcBreakoutVolRatio(bars, signalIdx, period = VOL_SMA_PERIOD) {
    if (!Array.isArray(bars) || !bars.length) return { ready: false, volRatio: 0, smaVol: 0, signalVol: 0 };
    const idx = Number.isInteger(signalIdx) ? Math.min(Math.max(0, signalIdx), bars.length - 1) : (bars.length - 1);
    const sigVol = Number(bars[idx]?.volume);
    if (!Number.isFinite(sigVol) || sigVol <= 0) {
        return { ready: false, volRatio: 0, smaVol: 0, signalVol: 0 };
    }
    const winStart = Math.max(0, idx - period + 1);
    const count = idx - winStart + 1;
    if (count < Math.min(5, period)) {
        return { ready: false, volRatio: 0, smaVol: 0, signalVol: sigVol };
    }
    let sum = 0;
    for (let k = winStart; k <= idx; k++) {
        sum += Math.max(0, Number(bars[k]?.volume) || 0);
    }
    const smaVol = sum / count;
    if (!Number.isFinite(smaVol) || smaVol <= 0) {
        return { ready: false, volRatio: 0, smaVol: 0, signalVol: sigVol };
    }
    const volRatio = Number((sigVol / smaVol).toFixed(4));
    return {
        ready: count >= period,
        volRatio,
        smaVol: Number(smaVol.toFixed(2)),
        signalVol: sigVol,
        passesMinRatio: volRatio >= MIN_BREAKOUT_VOL_RATIO
    };
}

// ---------------------------------------------------------------------
// ÜST ARZ BÖLGESİ (Overhead Supply) KALKANI — yalnızca 1D, yalnızca long
// 59 hisse × 2016–2026 günlük arşiv ölçümü: long dönüş (ikili dip, TOBO, fincan…) ve kanal
// kırılımları 252 günlük zirvenin %3–15 altında gerçekleştiğinde beklenen getiri ~0R
// (geliştirme 2016–2022 ve ileri test 2023–2026'da aynı sonuç); zirveye %3'ten yakın
// olanlar +0.3–0.7R. Devam formasyonlarında (üçgen, takoz, bayrak) etki görülmediği için dokunulmaz.
// ---------------------------------------------------------------------
export const OVERHEAD_SUPPLY_ZONE = Object.freeze({
    lookback: 252,
    nearHighPct: 3,
    maxDepthPct: 15,
    timeframes: Object.freeze(['1d'])
});

const OVERHEAD_SUPPLY_RANGE_KEYS = new Set(['horiz_channel', 'asc_channel', 'desc_channel']);

/**
 * Long dönüş/kanal kırılımı 52 haftalık zirvenin altındaki eski tepe satıcılarının (üst arz) bölgesinde mi?
 * highProximity: indicators.calcHighProximity çıktısı.
 */
export function isOverheadSupplyBreakout({ pat, dir, highProximity } = {}) {
    if (dir !== 'bull' || !pat || !highProximity || !highProximity.ready) return false;
    const isRevOrRange = Boolean(
        (pat.chartShape && pat.chartShape.kind === 'reversal') ||
        OVERHEAD_SUPPLY_RANGE_KEYS.has(pat.conceptKey)
    );
    if (!isRevOrRange) return false;
    const d = Number(highProximity.fromHighPct);
    return Number.isFinite(d) && d < -OVERHEAD_SUPPLY_ZONE.nearHighPct && d >= -OVERHEAD_SUPPLY_ZONE.maxDepthPct;
}

export function isOverheadSupplyTimeframe(tf) {
    return OVERHEAD_SUPPLY_ZONE.timeframes.includes(String(tf || '').toLowerCase());
}
