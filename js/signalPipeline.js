// =====================================================================
// SAF SİNYAL HATTI (FORMASYON + MUM + İŞLEM PLANI)
// Radar / tarayıcı sonucunun DOM'a ve uygulama durumuna (state) bağlı olmayan saf hali.
// app.js'teki evaluateRadarBars bu modülü çağırır. Puanlama yoktur: sinyal, onaylı formasyon
// kırılımı ve geçerli (taze) işlem planıyla tanımlanır (bkz. radarUniverses.isRadarItemReady).
// =====================================================================

import {
    calcEMA,
    calcATR,
    calcADX,
    calcVolatilitySqueeze,
    calcSupertrend
} from './indicators.js?v=20261210a7';
import { detectAutoPattern, detectCandleConfirm } from './patternEngine.js?v=20261210a7';
import { analyzeRSI } from './rsiEngine.js?v=20261210a7';
import { analyzeMtf, buildTradePlan } from './tradePlanAndBacktest.js?v=20261210a7';
import { getUpperTf, isBarLive } from './dataService.js?v=20261210a7';
import { isRadarItemActionable, resampleToUpperTf } from './radarUniverses.js?v=20261210a7';

/**
 * İşlem yönü: kırılım yönü, yoksa formasyon eğilimi, o da yoksa mum teyidinin yönü.
 */
export function resolveSignalDir(pat, candle) {
    if (!pat) return null;
    if (pat.breakoutDir) return pat.breakoutDir;
    if (pat.bias === 'BOĞA') return 'bull';
    if (pat.bias === 'AYI') return 'bear';
    if (candle && candle.dir) return candle.dir;
    return null;
}

function buildNoPatternResult({ bars, n, adx, aboveEma50 }) {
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
        isPreliminary: false,
        statusCode: null,
        statusText: '',
        statusTone: 'slate',
        hasBreakout: false,
        retestConfirmed: false,
        liquiditySweep: false,
        isStrongBreakoutClose: false,
        isExhaustionBreakout: false,
        postBreakoutWarning: null,
        rsiMomentumShift: null,
        actionable: false
    };
}

/**
 * Tek seferlik tam değerlendirme: formasyon, mum teyidi, üst vade (MTF) ve işlem planı.
 *
 * opts:
 *  - timeframe, pivotN, scaleMode, rsiPeriod, strictTouches
 *  - useMtfWalls, hybridExit4h
 *  - extraCtx ({ mtfDataOverride, earningsDaysAway, radarVerified })
 *  - nowSec (canlı son mum tespiti için; varsayılan Date.now()) veya liveLastBar (doğrudan)
 *  - symbol (isteğe bağlı: kripto/BIST için seans kuralı)
 */
export function evaluateSignalBars(bars, opts = {}) {
    const timeframe = opts.timeframe || '1d';
    const pivotN = opts.pivotN;
    const scaleMode = opts.scaleMode || 'log';
    const strictTouches = Boolean(opts.strictTouches);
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
        // Seans kapanışını (16:00 ET) bilen canlılık tespiti (A2)
        const nowSec = Number.isFinite(opts.nowSec) ? opts.nowSec : Math.floor(Date.now() / 1000);
        liveLastBar = isBarLive(bars[n - 1].time, timeframe, nowSec, opts.symbol || '');
    }

    const pat = detectAutoPattern(bars, pivotN, atrArr, squeeze, liveLastBar, scaleMode, strictTouches, timeframe);

    const ema50 = calcEMA(bars, 50);
    const aboveEma50 = Number.isFinite(ema50[n - 1]) ? (bars[n - 1].close >= ema50[n - 1]) : null;

    // Hızlı Erken Çıkış: Formasyon yoksa ağır hesapları hiç yapma.
    if (!pat) return buildNoPatternResult({ bars, n, adx, aboveEma50 });

    const candle = detectCandleConfirm(bars, pat, liveLastBar);
    const rsi = analyzeRSI(bars, opts.rsiPeriod);
    const dir = resolveSignalDir(pat, candle);

    // Üst zaman dilimi (MTF): 2. adım doğrulamada gerçek üst vade verisi varsa onu kullanır;
    // işlem planında MTF direnç/destek duvarları için gereklidir.
    let mtfData = null;
    const useMtfWalls = Boolean(opts.useMtfWalls);
    if (useMtfWalls) {
        if (extraCtx && extraCtx.mtfDataOverride) {
            mtfData = extraCtx.mtfDataOverride;
        } else {
            const upTf = timeframe === '1w' ? '1mo' : getUpperTf(timeframe);
            const upBars = resampleToUpperTf(bars, timeframe);
            if (upBars.length >= 25) {
                mtfData = analyzeMtf(upBars, bars[n - 1].close, upTf);
            }
        }
    }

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

    const statusCode = plan && plan.priceStatus ? plan.priceStatus.code : null;
    const result = {
        error: null,
        price: bars[n - 1].close,
        pat,
        candle,
        adxLast: adx.last,
        dir,
        plan,
        volRatio: plan && Number.isFinite(plan.volRatio) ? plan.volRatio : 0,
        aboveEma50: Boolean(aboveEma50),
        slMeta: plan && plan.slMeta ? plan.slMeta : null,
        radarVerified: Boolean(extraCtx && extraCtx.radarVerified),
        earningsDaysAway: (extraCtx && Number.isFinite(Number(extraCtx.earningsDaysAway))) ? Number(extraCtx.earningsDaysAway) : null,
        isPreliminary: Boolean(pat.isPreliminaryBreakout),
        statusCode,
        statusText: plan && plan.priceStatus ? plan.priceStatus.text : '',
        statusTone: plan && plan.priceStatus ? plan.priceStatus.tone : 'slate',
        hasBreakout: Boolean(pat.breakoutDir),
        breakoutAge: (pat.breakoutIdx !== null && Number.isFinite(pat.breakoutIdx)) ? Math.max(0, (n - 1) - pat.breakoutIdx) : null,
        retestConfirmed: Boolean(pat.retestConfirmed),
        liquiditySweep: Boolean(pat.liquiditySweep && dir && pat.liquiditySweep.dir === dir),
        isStrongBreakoutClose: Boolean(pat.isStrongBreakoutClose),
        isExhaustionBreakout: Boolean(pat.isExhaustionBreakout),
        postBreakoutWarning: candle && candle.postBreakoutWarning ? candle.postBreakoutWarning : null,
        rsiMomentumShift: rsi && rsi.momentumShift ? rsi.momentumShift : null,
        squeeze
    };
    result.actionable = isRadarItemActionable(result);
    return result;
}
