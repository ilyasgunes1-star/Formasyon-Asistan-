// =====================================================================
// SAF SİNYAL HATTI (BİRLEŞİK GÜVEN SKORU)
// Radar / tarayıcı skorunun DOM'a ve uygulama durumuna (state) bağlı olmayan saf hali.
// - app.js'teki evaluateRadarBars bu modülü çağırır (canlı davranış birebir aynıdır).
// - scripts/archiveBenchmark.mjs --ablation aynı hattı geçmiş veride, geleceği görmeden çalıştırır.
// - Her puan bileşeni `components` ile kapatılabilir; varsayılan (hepsi açık) bugünkü davranıştır.
// =====================================================================

import {
    calcEMA,
    calcATR,
    calcADX,
    calcVolatilitySqueeze,
    calcVolumeProfileAndVWAP,
    analyzePocVwapAlignment,
    analyzeOBV,
    analyzeTrendTemplateAndVCP,
    analyzeMarketStructure,
    calcRelativeStrength,
    calcMarketChopProfile,
    calcSupertrend
} from './indicators.js?v=20261209a5';
import {
    detectAutoPattern,
    detectCandleConfirm,
    evaluateCandleAlignment,
    calcSignalQualityModifiers,
    calcEmaStretch,
    calcRsiScoreAndConflict,
    applySignalSafetyCaps,
    applyForecastSafetyCap
} from './patternEngine.js?v=20261209a5';
import { analyzeRSI } from './rsiEngine.js?v=20261209a5';
import {
    analyzeMtf,
    buildTradePlan,
    runMiniBacktest,
    calcBacktestFeedback
} from './tradePlanAndBacktest.js?v=20261209a5';
import { buildForecastReport } from './forecastEngine.js?v=20261209a5';
import { TF_SECONDS, getUpperTf } from './dataService.js?v=20261209a5';
import { isRadarItemActionable, resampleToUpperTf } from './radarUniverses.js?v=20261209a5';

/**
 * Birleşik Güven Skoruna etki eden bileşenler (ablasyon anahtarları).
 * group: 'score' = toplam puana eklenen katkı, 'cap' = güvenlik tavanı.
 * Bir 'score' bileşeni kapatıldığında katkısı nötr değere çekilir (RSI için motorun kendi
 * "veri yok" varsayılanı 15, diğerleri için 0); bayraklar ve tavanlar etkilenmez.
 */
export const SIGNAL_SCORE_COMPONENTS = Object.freeze([
    { key: 'candle', label: 'Mum Teyidi', group: 'score' },
    { key: 'rsi', label: 'RSI', group: 'score' },
    { key: 'mtf', label: 'MTF (+12/−18)', group: 'score' },
    { key: 'bench', label: 'Endeks Rüzgarı (+5/−10)', group: 'score' },
    { key: 'adx', label: 'ADX Rejimi', group: 'score' },
    { key: 'chopPenalty', label: 'Testere Cezası (−6)', group: 'score' },
    { key: 'liquiditySweep', label: 'Likidite Süpürme', group: 'score' },
    { key: 'clvRvol', label: 'CLV/RVOL Kırılım Kalitesi', group: 'score' },
    { key: 'exhaustion', label: 'Tükeniş Kırılımı Cezası', group: 'score' },
    { key: 'postBreakoutCandle', label: 'Kırılım Sonrası Ters Mum Cezası', group: 'score' },
    { key: 'pocVwap', label: 'POC/VWAP', group: 'score' },
    { key: 'obv', label: 'OBV', group: 'score' },
    { key: 'btFeedback', label: 'Geçmiş Test Geri Bildirimi', group: 'score' },
    { key: 'trendVcp', label: 'Trend Şablonu/VCP', group: 'score' },
    { key: 'ema', label: 'EMA50/200 Uyum & Uzama', group: 'score' },
    { key: 'structure', label: 'BOS/CHoCH', group: 'score' },
    { key: 'rs', label: 'Göreceli Güç (RS)', group: 'score' },
    { key: 'trendBudget', label: 'Trend Bütçesi Sınırı (±10)', group: 'score' },
    { key: 'safetyCaps', label: 'Güvenlik Tavanları', group: 'cap' },
    { key: 'forecastCap', label: 'Monte Carlo Stop-Risk Tavanı', group: 'cap' }
]);

export const DEFAULT_SIGNAL_COMPONENTS = Object.freeze(
    Object.fromEntries(SIGNAL_SCORE_COMPONENTS.map(c => [c.key, true]))
);

/** RSI bileşeni kapalıyken kullanılan nötr puan (calcRsiScoreAndConflict'in "veri yok" varsayılanı). */
export const NEUTRAL_RSI_SCORE = 15;

/** Eksik anahtarları varsayılanla (açık) tamamlayan bileşen haritası üretir. */
export function resolveSignalComponents(overrides = null) {
    const out = { ...DEFAULT_SIGNAL_COMPONENTS };
    if (overrides && typeof overrides === 'object') {
        for (const key of Object.keys(out)) {
            if (overrides[key] === false) out[key] = false;
        }
    }
    return out;
}

function isAllDefault(comps) {
    return Object.keys(DEFAULT_SIGNAL_COMPONENTS).every(k => comps[k] !== false);
}

/**
 * 1. aşama (pahalı): formasyon, göstergeler, işlem planı. Skordan bağımsızdır; aynı mum için
 * farklı bileşen kombinasyonları tek bağlam üzerinden ucuzca puanlanabilir.
 *
 * opts:
 *  - timeframe, pivotN, scaleMode, rsiPeriod, strictTouches
 *  - useMtf, useMtfWalls, useBench, hybridExit4h
 *  - benchCtx ({ benchData, benchBars }), extraCtx ({ mtfDataOverride, impactMod, earningsDaysAway, radarVerified })
 *  - nowSec (canlı son mum tespiti için; varsayılan Date.now()) veya liveLastBar (doğrudan)
 *  - btFeedbackProvider(ctx) → btFeedback | null (varsayılan: bars üzerinde runMiniBacktest)
 */
export function prepareSignalContext(bars, opts = {}) {
    const timeframe = opts.timeframe || '1d';
    const pivotN = opts.pivotN;
    const scaleMode = opts.scaleMode || 'log';
    const strictTouches = Boolean(opts.strictTouches);
    const benchCtx = opts.benchCtx || null;
    const extraCtx = opts.extraCtx || null;

    const n = bars.length;
    const atrArr = calcATR(bars, 14);
    const lastAtr = atrArr[n - 1] || (bars[n - 1].close * 0.02);
    const squeeze = calcVolatilitySqueeze(bars, atrArr);
    const adx = calcADX(bars, 14);

    let liveLastBar;
    if (typeof opts.liveLastBar === 'boolean') {
        liveLastBar = opts.liveLastBar;
    } else {
        const tfSec = TF_SECONDS[timeframe] || 86400;
        const nowSec = Number.isFinite(opts.nowSec) ? opts.nowSec : Math.floor(Date.now() / 1000);
        liveLastBar = (nowSec - bars[n - 1].time) < tfSec;
    }

    const pat = detectAutoPattern(bars, pivotN, atrArr, squeeze, liveLastBar, scaleMode, strictTouches);

    const ema50 = calcEMA(bars, 50);
    const aboveEma50 = Number.isFinite(ema50[n - 1]) ? (bars[n - 1].close >= ema50[n - 1]) : null;

    const ctx = { bars, n, opts, timeframe, pivotN, scaleMode, strictTouches, atrArr, lastAtr, squeeze, adx, pat, ema50, aboveEma50 };

    // Hızlı Erken Çıkış: Formasyon yoksa ağır göstergeleri hiç hesaplama.
    if (!pat) return ctx;
    // Geçmiş testi ön elemesi (canlı radarda tanımsız): sinyal adayı olmayan formasyonlarda ağır hesabı atla.
    if (typeof opts.patternGate === 'function' && !opts.patternGate(pat, bars)) {
        ctx.gated = true;
        return ctx;
    }

    const candle = detectCandleConfirm(bars, pat);
    const rsi = analyzeRSI(bars, opts.rsiPeriod);

    let dir = null;
    if (pat) {
        if (pat.breakoutDir) dir = pat.breakoutDir;
        else if (pat.bias === 'BOĞA') dir = 'bull';
        else if (pat.bias === 'AYI') dir = 'bear';
        else if (candle.dir) dir = candle.dir;
    }

    const ema200 = calcEMA(bars, 200);
    const emaStretch = calcEmaStretch({
        lastClose: bars[n - 1].close,
        e50: ema50[n - 1],
        e200: ema200[n - 1],
        lastAtr,
        dir
    });

    const { rsiScore, conflict } = calcRsiScoreAndConflict(rsi, dir, emaStretch);

    // 1) Üst zaman dilimi (MTF) — 2. adım doğrulamada gerçek üst vade verisi varsa onu kullanır
    let mtfData = null;
    let mtfMod = 0;
    const useMtf = Boolean(opts.useMtf);
    const useMtfWalls = Boolean(opts.useMtfWalls);
    if ((useMtf || useMtfWalls) && pat) {
        if (extraCtx && extraCtx.mtfDataOverride) {
            mtfData = extraCtx.mtfDataOverride;
        } else {
            const upTf = getUpperTf(timeframe);
            const upBars = resampleToUpperTf(bars, timeframe);
            if (upBars.length >= 25) {
                mtfData = analyzeMtf(upBars, bars[n - 1].close, upTf);
            }
        }
    }
    if (useMtf && mtfData && dir) {
        if ((dir === 'bull' && mtfData.trend === 'BOĞA') || (dir === 'bear' && mtfData.trend === 'AYI')) {
            mtfMod = 12;
        } else if ((dir === 'bull' && mtfData.trend === 'AYI') || (dir === 'bear' && mtfData.trend === 'BOĞA')) {
            mtfMod = -18;
        }
    }

    // 2) Lider Endeks Rüzgarı + Göreceli Güç (RS)
    const useBench = Boolean(opts.useBench);
    let benchMod = 0;
    let relStrength = null;
    if (useBench && benchCtx && benchCtx.benchData && !benchCtx.benchData.isSelf && !benchCtx.benchData.exempt) {
        if (dir) {
            if ((dir === 'bull' && benchCtx.benchData.trend === 'BOĞA') || (dir === 'bear' && benchCtx.benchData.trend === 'AYI')) {
                benchMod = 5;
            } else if ((dir === 'bull' && benchCtx.benchData.trend === 'AYI') || (dir === 'bear' && benchCtx.benchData.trend === 'BOĞA')) {
                benchMod = -10;
            }
        }
        if (benchCtx.benchBars && benchCtx.benchBars.length >= 25) {
            relStrength = calcRelativeStrength(bars, benchCtx.benchBars, 50);
        }
    }

    const volProfile = calcVolumeProfileAndVWAP(bars, 120, 24, { tf: timeframe });
    const obvData = analyzeOBV(bars, 90);
    const supertrend = calcSupertrend(bars, 10, 3.0);
    const plan = buildTradePlan({
        bars,
        pat,
        dir,
        atrArr,
        lastAtr,
        scaleMode,
        mtfData,
        useMtfWalls,
        supertrend,
        tf: timeframe,
        hybridExitMode: timeframe === '4h' && opts.hybridExit4h
    });
    const pocVwapAlign = (plan && volProfile.hasVolume)
        ? analyzePocVwapAlignment({
            dir,
            entry: plan.entry,
            tp1: plan.tp1,
            lastClose: bars[n - 1].close,
            poc: volProfile.poc,
            vwap: volProfile.lastVwap
        })
        : null;
    const trendVcp = analyzeTrendTemplateAndVCP(bars);
    const marketStructure = analyzeMarketStructure(bars, pivotN, atrArr);

    const chopProfile = pat ? calcMarketChopProfile(bars) : null;

    const cdlAlign = evaluateCandleAlignment(candle, dir);

    Object.assign(ctx, {
        candle,
        rsi,
        dir,
        ema200,
        emaStretch,
        rsiScore,
        conflict,
        mtfData,
        mtfMod,
        benchMod,
        relStrength,
        volProfile,
        obvData,
        supertrend,
        plan,
        pocVwapAlign,
        trendVcp,
        marketStructure,
        chopProfile,
        patScore: pat ? pat.score : 0,
        cdlAlign,
        cdlScore: cdlAlign.effectiveScore,
        extraImpactMod: (extraCtx && Number.isFinite(Number(extraCtx.impactMod))) ? Number(extraCtx.impactMod) : 0,
        extraEarningsDays: (extraCtx && Number.isFinite(Number(extraCtx.earningsDaysAway))) ? Number(extraCtx.earningsDaysAway) : null,
        _btFeedbackDone: false,
        _btFeedback: null,
        _forecastDone: false,
        _forecast: null
    });
    return ctx;
}

function getContextBtFeedback(ctx) {
    if (!ctx._btFeedbackDone) {
        ctx._btFeedbackDone = true;
        if (typeof ctx.opts.btFeedbackProvider === 'function') {
            ctx._btFeedback = ctx.opts.btFeedbackProvider(ctx) || null;
        } else {
            const backtest = runMiniBacktest(ctx.bars, ctx.pivotN, ctx.atrArr, ctx.scaleMode, ctx.strictTouches);
            ctx._btFeedback = calcBacktestFeedback(backtest, ctx.pat.conceptKey);
        }
    }
    return ctx._btFeedback;
}

// Tahmin motoru totalScore/btFeedback girdilerini kullanmaz (döngüsel onayı önlemek için hariç tutulur);
// bu yüzden aynı bağlamda tek kez hesaplanıp tüm bileşen kombinasyonlarında paylaşılabilir.
function getContextForecast(ctx, totalScore, btFeedback) {
    if (!ctx._forecastDone) {
        ctx._forecastDone = true;
        ctx._forecast = buildForecastReport({
            bars: ctx.bars,
            timeframe: ctx.timeframe,
            ema50: ctx.ema50,
            ema200: ctx.ema200,
            atrArr: ctx.atrArr,
            lastAtr: ctx.lastAtr,
            rsi: ctx.rsi,
            adx: ctx.adx,
            squeeze: ctx.squeeze,
            volProfile: ctx.volProfile,
            mtfData: ctx.mtfData,
            marketStructure: ctx.marketStructure,
            relStrength: ctx.relStrength,
            pat: ctx.pat,
            candle: ctx.candle,
            plan: ctx.plan,
            totalScore,
            btFeedback
        });
    }
    return ctx._forecast;
}

/**
 * 2. aşama (ucuz): verilen bileşen kombinasyonuyla Birleşik Güven Skorunu hesaplar.
 * Formasyon yoksa null döner.
 */
export function scoreSignalContext(ctx, components = null) {
    const { pat } = ctx;
    if (!pat) return null;
    const comps = resolveSignalComponents(components);
    const qmComponents = isAllDefault(comps) ? null : comps;
    const { bars, dir, adx, plan, candle, conflict } = ctx;

    const candlePart = comps.candle ? (ctx.cdlScore + ctx.cdlAlign.mod) : 0;
    const rsiPart = comps.rsi ? ctx.rsiScore : NEUTRAL_RSI_SCORE;
    const mtfPart = comps.mtf ? ctx.mtfMod : 0;
    const benchPart = comps.bench ? ctx.benchMod : 0;

    const qmBase = {
        pat,
        dir,
        adxLast: adx.last,
        pocVwapAlign: ctx.pocVwapAlign,
        obvData: ctx.obvData,
        trendVcp: ctx.trendVcp,
        marketStructure: ctx.marketStructure,
        relStrength: ctx.relStrength,
        emaStretch: ctx.emaStretch,
        chopProfile: ctx.chopProfile,
        postBreakoutCandleWarning: Boolean(candle && candle.postBreakoutWarning)
    };
    if (qmComponents) qmBase.components = qmComponents;

    let qualMods = calcSignalQualityModifiers(qmBase);

    const computeScoreInfo = qm => {
        const raw = Math.max(0, Math.min(100, ctx.patScore + candlePart + rsiPart + mtfPart + benchPart + qm.totalMod + ctx.extraImpactMod));
        if (!comps.safetyCaps) {
            return { totalScore: Math.max(0, Math.min(100, Math.round(raw))), scoreCapped: false, capReasons: [], capCodes: [], rawScore: raw };
        }
        const capped = applySignalSafetyCaps({
            rawScore: raw,
            pat,
            plan,
            qualMods: qm,
            cdlAlign: ctx.cdlAlign,
            candle,
            conflict,
            mtfMod: mtfPart,
            earningsDaysAway: ctx.extraEarningsDays
        });
        return { ...capped, rawScore: raw };
    };

    let scoreInfo = computeScoreInfo(qualMods);
    let totalScore = scoreInfo.totalScore;
    let btFeedback = null;

    // 3) 2. Aşama: Sadece güçlü adaylarda (60+ puan) Mini Backtest geri bildirimi
    if (pat && totalScore >= 60 && comps.btFeedback) {
        btFeedback = getContextBtFeedback(ctx);
        if (btFeedback && btFeedback.mod !== 0) {
            qualMods = calcSignalQualityModifiers({ ...qmBase, btFeedback });
            scoreInfo = computeScoreInfo(qualMods);
            totalScore = scoreInfo.totalScore;
        }
    }

    const fcOut = {
        forecastGrade: null,
        forecastDir: null,
        forecastUpPct: null,
        forecastDownPct: null,
        forecastTp1Pct: null,
        forecastSlPct: null,
        forecastAsymmetry: null,
        forecastEta: null,
        forecastInvalidation: null,
        forecastHorizon: null,
        forecastMemoryLabel: '',
        mcStopRiskHigh: false
    };

    if (pat && totalScore >= 58 && bars.length >= 40) {
        const fc = getContextForecast(ctx, totalScore, btFeedback);
        if (fc && fc.ready) {
            const fh = fc.horizons[fc.bestHorizon] || fc.horizons[10];
            fcOut.forecastGrade = fc.confidenceGrade;
            fcOut.forecastHorizon = fh ? fh.horizon : fc.bestHorizon;
            fcOut.forecastDir = fh ? fh.direction : 'neutral';
            fcOut.forecastUpPct = fh ? fh.upPct : null;
            fcOut.forecastDownPct = fh ? fh.downPct : null;
            fcOut.forecastAsymmetry = fh ? fh.asymmetryRatio : null;
            fcOut.forecastTp1Pct = fh && fh.planOutcome ? fh.planOutcome.tp1Pct : null;
            fcOut.forecastSlPct = fh && fh.planOutcome ? fh.planOutcome.slPct : null;
            fcOut.forecastEta = fh && fh.planOutcome ? fh.planOutcome.medianBarsToTp1 : null;
            fcOut.forecastInvalidation = fc.invalidationPrice;
            fcOut.forecastMemoryLabel = fc.memory ? fc.memory.label : '';

            const fcCap = applyForecastSafetyCap({
                totalScore,
                rawScore: scoreInfo.rawScore,
                scoreCapped: scoreInfo.scoreCapped,
                capReasons: scoreInfo.capReasons,
                capCodes: scoreInfo.capCodes || [],
                dir,
                forecastDir: fcOut.forecastDir,
                forecastTp1Pct: fcOut.forecastTp1Pct,
                forecastSlPct: fcOut.forecastSlPct
            });
            fcOut.mcStopRiskHigh = Boolean(fcCap.mcStopRiskHigh);
            if (comps.forecastCap) {
                totalScore = fcCap.totalScore;
                scoreInfo = {
                    ...scoreInfo,
                    totalScore: fcCap.totalScore,
                    scoreCapped: fcCap.scoreCapped,
                    capReasons: fcCap.capReasons,
                    capCodes: fcCap.capCodes || []
                };
            }
        }
    }

    return {
        totalScore,
        scoreInfo,
        qualMods,
        btFeedback,
        candlePart,
        rsiPart,
        mtfPart,
        benchPart,
        ...fcOut
    };
}

function buildNoPatternResult(ctx) {
    const { bars, n, adx, aboveEma50 } = ctx;
    return {
        error: null,
        price: bars[n - 1].close,
        aboveEma50,
        pat: null,
        candle: { found: false },
        adxLast: adx.last,
        dir: null,
        plan: null,
        slMeta: null,
        totalScore: 0,
        scoreCapped: false,
        capReasons: [],
        mtfMod: 0,
        benchMod: 0,
        isPreliminary: false,
        statusCode: null,
        statusText: '',
        statusTone: 'slate',
        structureAligned: false,
        structureEventLabel: '',
        hasBreakout: false,
        retestConfirmed: false,
        liquiditySweep: false,
        isStrongBreakoutClose: false,
        isExhaustionBreakout: false,
        postBreakoutWarning: null,
        rsiMomentumShift: null,
        forecastGrade: null,
        forecastDir: null,
        forecastUpPct: null,
        forecastDownPct: null,
        forecastTp1Pct: null,
        forecastSlPct: null,
        forecastAsymmetry: null,
        forecastEta: null,
        forecastInvalidation: null,
        forecastHorizon: null,
        forecastMemoryLabel: '',
        forecastAligned: false,
        forecastConflict: false,
        mcStopRiskHigh: false,
        actionable: false
    };
}

/** Bağlam + skordan radar sonuç nesnesini (sembol/kaynak alanları hariç) üretir. */
export function buildSignalResult(ctx, scored) {
    if (!ctx.pat || !scored) return buildNoPatternResult(ctx);
    const { bars, n, pat, candle, adx, dir, plan, ema50, rsi, squeeze } = ctx;
    const { qualMods, scoreInfo, totalScore } = scored;
    const {
        forecastGrade,
        forecastDir,
        forecastUpPct,
        forecastDownPct,
        forecastTp1Pct,
        forecastSlPct,
        forecastAsymmetry,
        forecastEta,
        forecastInvalidation,
        forecastHorizon,
        forecastMemoryLabel,
        mcStopRiskHigh
    } = scored;
    const extraCtx = ctx.opts.extraCtx || null;

    const isPreliminary = Boolean(pat && pat.isPreliminaryBreakout);
    const statusCode = plan && plan.priceStatus ? plan.priceStatus.code : null;
    const statusText = plan && plan.priceStatus ? plan.priceStatus.text : '';
    const statusTone = plan && plan.priceStatus ? plan.priceStatus.tone : 'slate';

    const result = {
        error: null,
        price: bars[n - 1].close,
        pat,
        candle,
        adxLast: adx.last,
        dir,
        plan,
        volRatio: plan && Number.isFinite(plan.volRatio) ? plan.volRatio : 0,
        aboveEma50: Boolean(Number.isFinite(ema50[n - 1]) && bars[n - 1].close >= ema50[n - 1]),
        slMeta: plan && plan.slMeta ? plan.slMeta : null,
        totalScore,
        scoreBreakdown: {
            form: ctx.patScore,
            candle: scored.candlePart,
            rsi: scored.rsiPart,
            mtf: scored.mtfPart,
            bench: scored.benchPart,
            impact: ctx.extraImpactMod,
            qualTotal: qualMods ? qualMods.totalMod : 0
        },
        scoreCapped: Boolean(scoreInfo.scoreCapped),
        capReasons: scoreInfo.capReasons || [],
        capCodes: scoreInfo.capCodes || [],
        mtfMod: scored.mtfPart,
        benchMod: scored.benchPart,
        radarVerified: Boolean(extraCtx && extraCtx.radarVerified),
        earningsDaysAway: ctx.extraEarningsDays,
        isPreliminary,
        statusCode,
        statusText,
        statusTone,
        pocWallBlocked: Boolean(qualMods.pocWallBlocked),
        obvAligned: Boolean(qualMods.obvAligned),
        trendAligned: Boolean(qualMods.trendAligned),
        vcpConfirmed: Boolean(qualMods.vcpConfirmed),
        structureAligned: Boolean(qualMods.structureAligned),
        structureEventLabel: qualMods.structureEventLabel || '',
        hasBreakout: Boolean(pat && pat.breakoutDir),
        breakoutAge: (pat && pat.breakoutIdx !== null && Number.isFinite(pat.breakoutIdx)) ? Math.max(0, (bars.length - 1) - pat.breakoutIdx) : null,
        retestConfirmed: Boolean(pat && pat.retestConfirmed),
        liquiditySweep: Boolean(pat && pat.liquiditySweep && dir && pat.liquiditySweep.dir === dir),
        isStrongBreakoutClose: Boolean(pat && pat.isStrongBreakoutClose),
        isOverextended: Boolean(qualMods.isOverextended),
        isExhaustionBreakout: Boolean(pat && pat.isExhaustionBreakout),
        postBreakoutWarning: candle && candle.postBreakoutWarning ? candle.postBreakoutWarning : null,
        rsiMomentumShift: rsi && rsi.momentumShift ? rsi.momentumShift : null,
        forecastGrade,
        forecastDir,
        forecastUpPct,
        forecastDownPct,
        forecastTp1Pct,
        forecastSlPct,
        forecastAsymmetry,
        forecastEta,
        forecastInvalidation,
        forecastHorizon,
        forecastMemoryLabel,
        forecastAligned: Boolean(forecastDir && dir && forecastDir === dir && (forecastGrade === 'A' || forecastGrade === 'B')),
        forecastConflict: Boolean(forecastDir && forecastDir !== 'neutral' && dir && forecastDir !== dir),
        mcStopRiskHigh,
        squeeze
    };
    result.actionable = isRadarItemActionable(result);
    return result;
}

/**
 * Tek seferlik tam değerlendirme: bağlam + skor + sonuç nesnesi.
 * opts.components verilmezse bugünkü canlı radar davranışıyla birebir aynıdır.
 */
export function evaluateSignalBars(bars, opts = {}) {
    const ctx = prepareSignalContext(bars, opts.patternGate ? { ...opts, patternGate: null } : opts);
    if (!ctx.pat) return buildNoPatternResult(ctx);
    const scored = scoreSignalContext(ctx, opts.components || null);
    return buildSignalResult(ctx, scored);
}
