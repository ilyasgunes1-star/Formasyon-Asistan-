// =====================================================================
// SEMBOL RAPORU (YAPAY ZEKA SOHBETİNE KOPYALANACAK VERİ PAKETİ)
// Açık sembolün tüm teknik verilerini ve sistemin ürettiği tüm sonuçları
// kısa bir talimat + okunur Türkçe bölümler + tam JSON paketi olarak metne döker.
// Saf modül: DOM'a ve ağa dokunmaz.
// =====================================================================

import { findPivots } from './indicators.js?v=20261210a5';

function fmtNum(v, maxDec = 4) {
    if (!Number.isFinite(v)) return null;
    const a = Math.abs(v);
    if (a >= 1000) return Number(v.toFixed(2));
    if (a >= 1) return Number(v.toFixed(2));
    if (a >= 0.01) return Number(v.toFixed(Math.min(4, maxDec)));
    if (a >= 0.0001) return Number(v.toFixed(6));
    return Number(v.toFixed(8));
}

function readSeriesLast(arr) {
    if (!Array.isArray(arr) || !arr.length) return null;
    const v = arr[arr.length - 1];
    if (Number.isFinite(v)) return v;
    if (v && Number.isFinite(v.value)) return v.value;
    return null;
}

function getNearestPsychologicalLevel(price) {
    if (!Number.isFinite(price) || price <= 0) return null;
    let step = 1;
    let dec = 4;
    if (price >= 10000) { step = 1000; dec = 0; }
    else if (price >= 1000) { step = 100; dec = 0; }
    else if (price >= 100) { step = 10; dec = 0; }
    else if (price >= 20) { step = 5; dec = 2; }
    else if (price >= 5) { step = 1; dec = 2; }
    else if (price >= 1) { step = 0.5; dec = 2; }
    else if (price >= 0.1) { step = 0.05; dec = 4; }
    else if (price >= 0.01) { step = 0.01; dec = 4; }
    else {
        const mag = Math.pow(10, Math.floor(Math.log10(price)));
        step = mag * 0.5;
        dec = 8;
    }
    return Number((Math.round(price / step) * step).toFixed(dec));
}

/**
 * Ham mum akışından kullanıcının ilk bakışta gözden kaçırabileceği
 * sezgisel ipuçlarını (fitil baskısı, sessiz birikim/dağıtım, EMA kopması,
 * çok aylık tavan/taban, sıkışan enerji, açık gap mıknatısları, stop avı riski) çıkarır.
 */
export function extractMarketTapeIntuition(bars = [], analysis = null) {
    const n = Array.isArray(bars) ? bars.length : 0;
    if (n < 10) return null;

    const last = bars[n - 1];
    const close = last.close;
    const a = analysis || {};

    // 1. Ortalama 20 bar hacim
    const volSlice = bars.slice(Math.max(0, n - 20));
    const hasVol = volSlice.some(b => (b.volume || 0) > 0);
    const avgVol20 = hasVol
        ? volSlice.reduce((s, b) => s + (b.volume || 0), 0) / volSlice.length
        : 0;

    // 2. Son 10 mumun şerit (tape) analizi: fitil baskısı, kapanış gücü (CLV), göreceli hacim
    const tapeCount = Math.min(10, n);
    const recentTape = [];
    let upperWickRejects = 0;
    let lowerWickAbsorbs = 0;

    for (let i = n - tapeCount; i < n; i++) {
        const b = bars[i];
        const prevC = i > 0 ? bars[i - 1].close : b.open;
        const range = Math.max(b.high - b.low, 1e-9);
        const body = Math.abs(b.close - b.open);
        const upperWick = b.high - Math.max(b.open, b.close);
        const lowerWick = Math.min(b.open, b.close) - b.low;
        const upperWickPct = Math.round((upperWick / range) * 100);
        const lowerWickPct = Math.round((lowerWick / range) * 100);
        const clvPct = Math.round(((b.close - b.low) / range) * 100);
        const chgPct = prevC > 0 ? Number((((b.close - prevC) / prevC) * 100).toFixed(2)) : 0;
        const rvol = avgVol20 > 0 ? Number(((b.volume || 0) / avgVol20).toFixed(2)) : null;

        if (i >= n - 6) {
            if (upperWickPct >= 40) upperWickRejects++;
            if (lowerWickPct >= 40) lowerWickAbsorbs++;
        }

        recentTape.push({
            barsAgo: (n - 1) - i,
            chgPct,
            bodyPct: Math.round((body / range) * 100),
            upWickPct: upperWickPct,
            dnWickPct: lowerWickPct,
            clvPct,
            rvol
        });
    }

    // 3. Üst üste yeşil / kırmızı mum serisi (yorulma göstergesi)
    let streakDir = last.close >= last.open ? 'green' : 'red';
    let streakLen = 0;
    for (let i = n - 1; i >= 0; i--) {
        const isGreen = bars[i].close >= bars[i].open;
        if ((streakDir === 'green' && isGreen) || (streakDir === 'red' && !isGreen)) {
            streakLen++;
        } else {
            break;
        }
    }

    // 4. EMA50 & EMA200 esneme (lastik bandı / ortalamaya dönüş riski)
    const ema50Last = readSeriesLast(a.ema50);
    const ema200Last = readSeriesLast(a.ema200);
    const distFromEma50Pct = (Number.isFinite(ema50Last) && ema50Last > 0)
        ? Number((((close - ema50Last) / ema50Last) * 100).toFixed(2))
        : null;
    const distFromEma200Pct = (Number.isFinite(ema200Last) && ema200Last > 0)
        ? Number((((close - ema200Last) / ema200Last) * 100).toFixed(2))
        : null;

    // 5. Geniş aralık (son 200 bar) tavan/taban konumu
    const macroSlice = bars.slice(Math.max(0, n - 200));
    let majorHigh = -Infinity;
    let majorLow = Infinity;
    for (const b of macroSlice) {
        if (b.high > majorHigh) majorHigh = b.high;
        if (b.low < majorLow) majorLow = b.low;
    }
    const macroSpan = Math.max(majorHigh - majorLow, 1e-9);
    const rangePosPct = Math.round(((close - majorLow) / macroSpan) * 100);
    const distToMajorHighPct = majorHigh > 0 ? Number((((majorHigh - close) / close) * 100).toFixed(2)) : null;
    const distToMajorLowPct = majorLow > 0 ? Number((((close - majorLow) / close) * 100).toFixed(2)) : null;

    // 6. Volatilite sıkışması / patlaması (son 5 bar gerçek aralığı vs 20 bar)
    const trList = [];
    const trStart = Math.max(1, n - 20);
    for (let i = trStart; i < n; i++) {
        const cur = bars[i];
        const prev = bars[i - 1];
        const tr = Math.max(
            cur.high - cur.low,
            Math.abs(cur.high - prev.close),
            Math.abs(cur.low - prev.close)
        );
        trList.push(tr);
    }
    const avgTr20 = trList.length ? trList.reduce((s, x) => s + x, 0) / trList.length : 0;
    const tr5Slice = trList.slice(-5);
    const avgTr5 = tr5Slice.length ? tr5Slice.reduce((s, x) => s + x, 0) / tr5Slice.length : 0;
    const volCompressionRatio = avgTr20 > 0 ? Number((avgTr5 / avgTr20).toFixed(2)) : null;

    // 7. Fiyat-Hacim anomalisi (sessiz birikim vs hacimsiz yükseliş/düşüş)
    let volumePriceAnomaly = null;
    if (n >= 6 && hasVol && avgVol20 > 0) {
        const base5 = bars[n - 6].close;
        const chg5Pct = base5 > 0 ? ((close - base5) / base5) * 100 : 0;
        const vol5Avg = bars.slice(n - 5).reduce((s, b) => s + (b.volume || 0), 0) / 5;
        const volRatio5 = vol5Avg / avgVol20;
        if (chg5Pct >= 3 && volRatio5 <= 0.78) {
            volumePriceAnomaly = `Son 5 mumda +%${chg5Pct.toFixed(1)} yükselişe rağmen hacim ortalamanın %${Math.round(volRatio5 * 100)}'i (hacimsiz yükseliş / zayıf el riski)`;
        } else if (Math.abs(chg5Pct) <= 2.2 && volRatio5 >= 1.28) {
            volumePriceAnomaly = `Fiyat son 5 mumda yatay (%${chg5Pct.toFixed(1)}) kalırken hacim ortalamanın ${volRatio5.toFixed(2)} katı (sessiz birikim veya gizli dağıtım işareti)`;
        } else if (chg5Pct <= -3 && volRatio5 <= 0.75) {
            volumePriceAnomaly = `Son 5 mumda %${chg5Pct.toFixed(1)} geri çekilmede hacim düşük (${volRatio5.toFixed(2)}x) — satış baskısı zayıf olabilir`;
        }
    }

    // 8. Son 40 barda kapanmamış fiyat boşlukları (Unfilled Gaps -> gizli mıknatıs)
    const unfilledGaps = [];
    const gapStart = Math.max(1, n - 40);
    for (let i = gapStart; i < n; i++) {
        const prev = bars[i - 1];
        const cur = bars[i];
        if (prev.close <= 0) continue;
        // Yukarı boşluk (cur.low > prev.high)
        if (cur.low > prev.high * 1.012) {
            let filled = false;
            for (let j = i + 1; j < n; j++) {
                if (bars[j].low <= prev.high) { filled = true; break; }
            }
            if (!filled) {
                unfilledGaps.push({
                    dir: 'below_price_support_magnet',
                    from: fmtNum(prev.high),
                    to: fmtNum(cur.low),
                    distPct: Number((((cur.low - close) / close) * 100).toFixed(2))
                });
            }
        }
        // Aşağı boşluk (cur.high < prev.low)
        if (cur.high < prev.low * 0.988) {
            let filled = false;
            for (let j = i + 1; j < n; j++) {
                if (bars[j].high >= prev.low) { filled = true; break; }
            }
            if (!filled) {
                unfilledGaps.push({
                    dir: 'above_price_target_magnet',
                    from: fmtNum(cur.high),
                    to: fmtNum(prev.low),
                    distPct: Number((((cur.high - close) / close) * 100).toFixed(2))
                });
            }
        }
    }

    // 9. Psikolojik yuvarlak sayı / stop-avı mıknatısı kontrolü
    let roundNumberNote = null;
    const plan = a.plan || null;
    if (plan) {
        const stopVal = Number.isFinite(plan.sl) ? plan.sl : plan.stopLoss;
        const nearRoundStop = getNearestPsychologicalLevel(stopVal);
        if (nearRoundStop && stopVal > 0 && Math.abs(stopVal - nearRoundStop) / stopVal <= 0.012) {
            roundNumberNote = `Stop seviyesi (${fmtNum(stopVal)}) psikolojik yuvarlak sayıya (${nearRoundStop}) çok yakın; stop avı fitili riski olabilir.`;
        } else {
            const nearRoundTp1 = getNearestPsychologicalLevel(plan.tp1);
            if (nearRoundTp1 && plan.tp1 > 0 && Math.abs(plan.tp1 - nearRoundTp1) / plan.tp1 <= 0.012) {
                roundNumberNote = `Hedef 1 (${fmtNum(plan.tp1)}) psikolojik yuvarlak seviyeye (${nearRoundTp1}) bitişik; bu seviyeden önce kâr satışı gelebilir.`;
            }
        }
    }

    return {
        streak: { dir: streakDir, count: streakLen },
        wickPressureLast6: {
            upperRejects: upperWickRejects,
            lowerAbsorbs: lowerWickAbsorbs
        },
        emaStretch: {
            ema50: fmtNum(ema50Last),
            distFromEma50Pct,
            ema200: fmtNum(ema200Last),
            distFromEma200Pct
        },
        macroRange200: {
            majorHigh: fmtNum(majorHigh),
            majorLow: fmtNum(majorLow),
            rangePosPct,
            distToMajorHighPct,
            distToMajorLowPct
        },
        volatilityCompressionRatio: volCompressionRatio,
        volumePriceAnomaly,
        unfilledGaps: unfilledGaps.slice(-2),
        roundNumberNote,
        recentTape
    };
}

/**
 * Canlı grafik, formasyon, indikatör, mum şeridi sezgiselliği, backtest ve haber durumunu
 * temiz, deterministik ve kompakt bir özete dönüştürür.
 */
export function buildSymbolContext({
    symbol = '',
    symbolInfo = null,
    timeframe = '1d',
    source = '',
    scaleMode = 'log',
    bars = [],
    analysis = null,
    mtfData = null,
    benchData = null,
    impactFeed = null
} = {}) {
    const n = Array.isArray(bars) ? bars.length : 0;
    const lastBar = n > 0 ? bars[n - 1] : null;
    const prevBar = n > 1 ? bars[n - 2] : null;
    const lastClose = lastBar ? lastBar.close : null;
    const barChangePct = (lastBar && prevBar && prevBar.close > 0)
        ? Number((((lastBar.close - prevBar.close) / prevBar.close) * 100).toFixed(2))
        : null;

    const a = analysis || {};
    const pat = a.pat || null;
    const plan = a.plan || null;
    const candle = a.candle || null;
    const rsi = a.rsi || null;
    const adxLast = a.adx && a.adx.last ? a.adx.last : null;
    const qm = a.qualMods || {};
    const bt = a.backtest || null;
    const imp = a.impactReport || null;

    let patSummary = null;
    if (pat) {
        const dir = pat.breakoutDir || pat.bias || 'neutral';
        patSummary = {
            name: pat.name || '',
            direction: dir === 'bull' ? 'LONG (Yükseliş)' : dir === 'bear' ? 'SHORT (Düşüş)' : 'NÖTR',
            state: pat.breakoutDir
                ? (pat.isPreliminaryBreakout ? 'Ön Kırılım (Mum Kapanmadı)' : 'Kırılım Onaylı')
                : 'Sıkışma / Kırılım Bekliyor',
            score: pat.score ?? null,
            qualityPct: pat.quality ?? null,
            retestConfirmed: Boolean(pat.retestConfirmed),
            strongBreakoutClose: Boolean(pat.isStrongBreakoutClose),
            weakCloseTrap: Boolean(pat.isWeakCloseTrap),
            liquiditySweep: Boolean(pat.liquiditySweep),
            barCount: pat.barCount ?? null
        };
    }

    let planSummary = null;
    if (plan) {
        const stopPrice = Number.isFinite(plan.sl) ? plan.sl : plan.stopLoss;
        const riskPct = Number.isFinite(plan.slPct)
            ? Number(Math.abs(plan.slPct).toFixed(2))
            : (Number.isFinite(plan.entry) && Number.isFinite(stopPrice) && plan.entry > 0)
            ? Number(((Math.abs(plan.entry - stopPrice) / plan.entry) * 100).toFixed(2))
            : null;
        planSummary = {
            direction: plan.dir === 'bull' ? 'LONG' : 'SHORT',
            entry: fmtNum(plan.entry),
            stopLoss: fmtNum(stopPrice),
            stopDistancePct: riskPct,
            tp1: fmtNum(plan.tp1),
            tp2: fmtNum(plan.tp2),
            rr1: Number.isFinite(plan.rr1) ? Number(plan.rr1.toFixed(2)) : null,
            rr2: Number.isFinite(plan.rr2) ? Number(plan.rr2.toFixed(2)) : null,
            lowRR: Boolean(plan.lowRR),
            liveRr1: Number.isFinite(plan.liveRr1) ? Number(plan.liveRr1.toFixed(2)) : null,
            liveRr2: Number.isFinite(plan.liveRr2) ? Number(plan.liveRr2.toFixed(2)) : null,
            liveLowRR: Boolean(plan.liveLowRR),
            mtfCapped: Boolean(plan.mtfCapped),
            mtfWallBlocked: Boolean(plan.mtfWallBlocked),
            slAnchor: plan.slMeta ? `${plan.slMeta.anchorLabel} (${plan.slMeta.atrMultiple}×ATR)` : null,
            adaptiveRisk: a.adaptiveRisk ? `${a.adaptiveRisk.badgeLabel} (${a.adaptiveRisk.multiplier}R)` : null,
            priceStatusCode: plan.priceStatus ? plan.priceStatus.code : null,
            priceStatusText: plan.priceStatus ? plan.priceStatus.text : null,
            trailingRunner: plan.trailingRunner && plan.trailingRunner.ready ? {
                method: plan.trailingRunner.method,
                activeStop: fmtNum(plan.trailingRunner.activeStop),
                supertrendLine: fmtNum(plan.trailingRunner.stLine),
                supertrendDir: plan.trailingRunner.stDir,
                aligned: Boolean(plan.trailingRunner.aligned),
                aboveBreakeven: Boolean(plan.trailingRunner.aboveBreakeven),
                lockedR: plan.trailingRunner.lockedR,
                tp1Reached: Boolean(plan.trailingRunner.tp1Reached)
            } : null
        };
    }

    let backtestSummary = null;
    if (bt && bt.closed > 0) {
        const patStat = pat && pat.conceptKey && bt.byPattern ? bt.byPattern[pat.conceptKey] : null;
        backtestSummary = {
            closedTrades: bt.closed,
            winRatePct: bt.winRate,
            profitFactor: bt.profitFactor,
            expectancyR: bt.expectancyR,
            netR: bt.netR,
            runnerNetR: Number.isFinite(bt.runnerNetR) ? bt.runnerNetR : null,
            runnerProfitFactor: Number.isFinite(bt.runnerProfitFactor) ? bt.runnerProfitFactor : null,
            maxConsecLoss: bt.maxConsecLoss,
            activePatternStat: patStat ? {
                closed: patStat.closed,
                winRatePct: patStat.winRate,
                netR: patStat.netR
            } : null
        };
    }

    const headlines = imp && Array.isArray(imp.headlines)
        ? imp.headlines.slice(0, 5).map(h => ({
            title: h.title || '',
            polarity: h.polarity || 'neutral',
            badge: h.badgeTr || ''
        }))
        : [];

    const earningsDaysAway = impactFeed && impactFeed.newsData && Number.isFinite(impactFeed.newsData.earningsDaysAway)
        ? impactFeed.newsData.earningsDaysAway
        : null;

    const rawRsiDivs = rsi && Array.isArray(rsi.signals)
        ? rsi.signals
        : (rsi && Array.isArray(rsi.divergences) ? rsi.divergences : []);
    const rsiDivs = rawRsiDivs
        .slice(0, 2)
        .map(d => d.title || d.label || d.name || d.type || '')
        .filter(Boolean);

    const marketTapeIntuition = extractMarketTapeIntuition(bars, a);

    const fc = a.forecast && a.forecast.ready ? a.forecast : null;
    let forecastSummary = null;
    if (fc) {
        const hBest = fc.horizons[fc.bestHorizon] || fc.horizons[10];
        const h10 = fc.horizons[10] || hBest;
        forecastSummary = {
            confidenceGrade: fc.confidenceGrade,
            confidenceLabel: fc.confidenceLabel,
            bestHorizon: fc.bestHorizon,
            consensus: `${fc.agreeCount}/${fc.totalModels} (%${fc.consensusPct})`,
            marketMemory: fc.memory ? `${fc.memory.label} (H≈${fc.memory.hurstApprox})` : null,
            upperTfBias: fc.upperTf ? fc.upperTf.label : null,
            squeezeExpansion: Boolean(fc.squeezeExpansion),
            invalidationPrice: fmtNum(fc.invalidationPrice),
            walkForwardAccuracyPct: fc.calibration ? fc.calibration.dirAccuracyPct : null,
            corridorHitPct: fc.calibration ? fc.calibration.corridorHitPct : null,
            analogCount: fc.analogs ? fc.analogs.count : 0,
            analogSimilarityPct: fc.analogs ? fc.analogs.avgSimilarity : 0,
            seasonalityNote: fc.seasonality && fc.seasonality.active ? fc.seasonality.label : null,
            horizon10: h10 ? {
                direction: h10.directionLabel,
                upPct: h10.upPct,
                downPct: h10.downPct,
                bearPrice: fmtNum(h10.bearPrice),
                medianPrice: fmtNum(h10.medianPrice),
                bullPrice: fmtNum(h10.bullPrice),
                asymmetryRatio: h10.asymmetryRatio,
                planOutcome: h10.planOutcome || null
            } : null,
            horizonBest: hBest ? {
                horizon: hBest.horizon,
                direction: hBest.directionLabel,
                upPct: hBest.upPct,
                downPct: hBest.downPct,
                bearPrice: fmtNum(hBest.bearPrice),
                medianPrice: fmtNum(hBest.medianPrice),
                bullPrice: fmtNum(hBest.bullPrice),
                asymmetryRatio: hBest.asymmetryRatio,
                planOutcome: hBest.planOutcome || null
            } : null
        };
    }

    return {
        symbol: String(symbol || '').toUpperCase(),
        symbolName: symbolInfo && symbolInfo.name ? symbolInfo.name : null,
        currency: symbolInfo && symbolInfo.currency ? symbolInfo.currency : null,
        exchange: symbolInfo && symbolInfo.exchange ? symbolInfo.exchange : null,
        assetType: symbolInfo && symbolInfo.typeLabel ? symbolInfo.typeLabel : null,
        timeframe: String(timeframe || '1d').toUpperCase(),
        source,
        scaleMode,
        lastPrice: fmtNum(lastClose),
        lastBarChangePct: barChangePct,
        liveUnclosedBar: Boolean(a.liveLastBar),
        scores: {
            total: a.totalScore ?? 0,
            rawBeforeCaps: a.rawScore ?? a.totalScore ?? 0,
            capped: Boolean(a.scoreCapped),
            capReasons: Array.isArray(a.capReasons) ? a.capReasons : [],
            capCodes: Array.isArray(a.capCodes) ? a.capCodes : [],
            pattern: a.patScore ?? 0,
            candle: a.cdlScore ?? 0,
            candleMod: a.cdlMod ?? 0,
            candleConflict: Boolean(a.candleConflict),
            rsi: a.rsiScore ?? 0,
            mtfMod: a.mtfMod ?? 0,
            benchMod: a.benchMod ?? 0,
            qualityMod: qm.totalMod ?? 0,
            impactMod: a.impactMod ?? 0
        },
        pattern: patSummary,
        candle: candle && candle.found ? {
            name: candle.name || '',
            dir: candle.dir || 'neutral',
            conflictWithPattern: Boolean(a.candleConflict)
        } : null,
        tradePlan: planSummary,
        indicators: {
            rsiValue: rsi && Number.isFinite(rsi.lastRSI) ? Number(rsi.lastRSI.toFixed(1)) : null,
            rsiZone: rsi ? rsi.zoneLabel : null,
            rsiDivergences: rsiDivs,
            adxValue: adxLast && Number.isFinite(adxLast.adx) ? Number(adxLast.adx.toFixed(1)) : null,
            adxRegime: adxLast ? adxLast.regime : null,
            squeezeOn: Boolean(a.squeeze && (a.squeeze.isSqueeze ?? a.squeeze.isSqueezed)),
            pocWallBlocked: Boolean(qm.pocWallBlocked),
            vwapAligned: Boolean(qm.vwapAligned),
            obvAligned: Boolean(qm.obvAligned),
            trendStage: a.trendVcp ? a.trendVcp.stage : null,
            vcpConfirmed: Boolean(qm.vcpConfirmed),
            marketStructureEvent: qm.structureEventLabel || null,
            relativeStrengthLabel: a.relStrength && a.relStrength.label ? a.relStrength.label : null
        },
        forecast: forecastSummary,
        marketTapeIntuition,
        upperTimeframe: mtfData ? {
            tf: mtfData.upperTf || mtfData.tf || null,
            trend: mtfData.trend || null,
            nearestRes: fmtNum(mtfData.nearestRes),
            nearestSup: fmtNum(mtfData.nearestSup)
        } : null,
        benchmark: benchData && !benchData.exempt ? {
            symbol: benchData.symbol || null,
            trend: benchData.trend || null,
            chg20Pct: Number.isFinite(benchData.chg20) ? Number(benchData.chg20.toFixed(2)) : null
        } : null,
        backtest: backtestSummary,
        externalImpact: imp ? {
            netScore: imp.netScore ?? 0,
            summary: imp.summaryTr || '',
            earningsDaysAway,
            headlines
        } : null
    };
}

/**
 * Son ham swing tepe/dip (pivot) yapısını çıkarır.
 * Formasyon motoru formasyon bulamasa bile ham fiyat yapısını rapora taşır.
 */
export function extractRecentSwingPivots(bars = [], maxPivots = 16) {
    if (!Array.isArray(bars) || bars.length < 15) {
        return { count: 0, pivots: [], structureHint: 'Yetersiz bar' };
    }
    const n = bars.length;
    const lookback = Math.min(n, 180);
    const slice = bars.slice(n - lookback);
    const { highs, lows } = findPivots(slice, 3);
    const merged = [
        ...highs.map(p => ({ type: 'H', idx: p.idx, price: p.price })),
        ...lows.map(p => ({ type: 'L', idx: p.idx, price: p.price }))
    ].sort((a, b) => a.idx - b.idx);

    const recent = merged.slice(-Math.max(4, maxPivots));
    const formatted = recent.map((p, i) => {
        const prev = i > 0 ? recent[i - 1] : null;
        const chgPct = prev && prev.price > 0
            ? Number((((p.price - prev.price) / prev.price) * 100).toFixed(2))
            : null;
        return {
            type: p.type,
            barsAgo: (slice.length - 1) - p.idx,
            price: fmtNum(p.price),
            chgFromPrevPct: chgPct
        };
    });

    const lastHighs = recent.filter(p => p.type === 'H').slice(-2);
    const lastLows = recent.filter(p => p.type === 'L').slice(-2);
    let structureHint = 'Karışık / Yatay salınım';
    if (lastHighs.length === 2 && lastLows.length === 2) {
        const hh = lastHighs[1].price > lastHighs[0].price;
        const hl = lastLows[1].price > lastLows[0].price;
        const lh = lastHighs[1].price < lastHighs[0].price;
        const ll = lastLows[1].price < lastLows[0].price;
        if (hh && hl) structureHint = 'Yükselen Tepe + Yükselen Dip (Boğa Yapısı)';
        else if (lh && ll) structureHint = 'Alçalan Tepe + Alçalan Dip (Ayı Yapısı)';
        else if (lh && hl) structureHint = 'Daralan Sıkışma (Alçalan Tepe + Yükselen Dip)';
        else if (hh && ll) structureHint = 'Genişleyen Oynaklık (Yükselen Tepe + Alçalan Dip)';
    }

    return {
        count: formatted.length,
        pivots: formatted,
        structureHint
    };
}

function pickNum(v, dec = 2) {
    return Number.isFinite(v) ? Number(v.toFixed(dec)) : null;
}

function summarizeImpactFactors(imp) {
    if (!imp || !Array.isArray(imp.factors)) return [];
    return imp.factors.map(f => ({
        title: f.title || '',
        polarity: f.polarity || 'neutral',
        points: Number.isFinite(f.points) ? f.points : null,
        detail: f.detailVal || null,
        reason: f.reasonTr || null
    }));
}

function summarizeRawHeadlines(impactFeed) {
    const list = impactFeed && impactFeed.newsData && Array.isArray(impactFeed.newsData.headlines)
        ? impactFeed.newsData.headlines
        : [];
    return list.slice(0, 10).map(h => ({
        title: String(h.title || '').trim(),
        publisher: String(h.publisher || '').trim() || null,
        ageHours: Number.isFinite(h.ageHours) ? Math.round(h.ageHours) : null
    })).filter(h => h.title);
}

function summarizeAdaptiveRisk(ar) {
    if (!ar) return null;
    return {
        label: ar.badgeLabel || null,
        multiplier: Number.isFinite(ar.multiplier) ? ar.multiplier : null,
        baseRiskPct: Number.isFinite(ar.baseRiskPct) ? ar.baseRiskPct : null,
        suggestedRiskPct: Number.isFinite(ar.suggestedRiskPct) ? ar.suggestedRiskPct : null,
        atrPct: pickNum(ar.atrPct),
        mtfBrake: Boolean(ar.mtfBrake),
        volBrake: Boolean(ar.volBrake),
        eliteBoost: Boolean(ar.eliteBoost),
        reason: ar.reasonTr || null
    };
}

function summarizePositionSizing(sz, cfg = {}) {
    if (!sz) return null;
    return {
        mode: cfg.mode || null,
        equity: Number.isFinite(cfg.equity) ? cfg.equity : null,
        riskPct: Number.isFinite(cfg.riskPct) ? cfg.riskPct : null,
        quantity: Number.isFinite(sz.qty) ? Number(sz.qty.toFixed(4)) : null,
        riskAmount: pickNum(sz.riskAmount),
        tp1Profit: pickNum(sz.tp1Profit),
        tp2Profit: pickNum(sz.tp2Profit)
    };
}

function summarizeOptionsPlan(opt) {
    if (!opt) return null;
    return {
        status: opt.status || null,
        badge: opt.badge || null,
        direction: opt.direction || null,
        strategy: opt.strategy || null,
        dte: opt.dteLabel || null,
        delta: opt.deltaLabel || null,
        timeStop: opt.timeStopLabel || null,
        hv20Pct: Number.isFinite(opt.hv20) ? opt.hv20 : null,
        hv60Pct: Number.isFinite(opt.hv60) ? opt.hv60 : null,
        hvRatio: Number.isFinite(opt.hvRatio) ? opt.hvRatio : null,
        pricing: opt.pricingLabel || null,
        pricingDetail: opt.pricingDetail || null,
        stockStop: fmtNum(opt.stockStop),
        stockTp1: fmtNum(opt.stockTp1),
        maxRiskR: Number.isFinite(opt.maxRiskR) ? opt.maxRiskR : null,
        summary: opt.summary || null
    };
}

function summarizeRegime(r, flex) {
    if (!r && !flex) return null;
    const idx = x => (x ? {
        symbol: x.symbol || null,
        aboveEma50: x.above50 === true,
        distToEma50Pct: Number.isFinite(x.dist50Pct) ? x.dist50Pct : null
    } : null);
    return {
        verdict: r ? (r.badge || null) : null,
        guidance: r ? (r.guidance || null) : null,
        optionsNote: r ? (r.optionsNote || null) : null,
        spy: r ? idx(r.spy) : null,
        qqq: r ? idx(r.qqq) : null,
        vix: r && r.vix ? {
            value: Number.isFinite(r.vix.close) ? r.vix.close : null,
            label: r.vix.label || null,
            band: r.vix.band || null
        } : null,
        flexibleMacroShield: flex ? {
            badge: flex.badge || null,
            summary: flex.summary || null
        } : null
    };
}

function summarizeSector(sec) {
    if (!sec) return null;
    return {
        etf: sec.etf || null,
        name: sec.name || null,
        rank: Number.isFinite(sec.rank) ? sec.rank : null,
        tier: sec.tier || null,
        rs20VsSpyPct: Number.isFinite(sec.rs20) ? sec.rs20 : null,
        badge: sec.fullBadge || null,
        note: sec.tip || null
    };
}

function summarizeRecentBars(bars, count = 30) {
    if (!Array.isArray(bars) || !bars.length) return [];
    return bars.slice(-count).map(b => ({
        time: Number.isFinite(b.time) ? new Date(b.time * 1000).toISOString().slice(0, 16).replace('T', ' ') : null,
        open: fmtNum(b.open),
        high: fmtNum(b.high),
        low: fmtNum(b.low),
        close: fmtNum(b.close),
        volume: Number.isFinite(b.volume) ? Math.round(b.volume) : null
    }));
}

/**
 * Açık sembol için uygulamanın ürettiği tüm verileri tek bir JSON uyumlu pakette toplar.
 * Eksik parçalar null kalır; hiçbir alan uydurulmaz.
 */
export function buildSymbolReport({
    symbol = '',
    symbolInfo = null,
    timeframe = '1d',
    source = '',
    scaleMode = 'log',
    bars = [],
    analysis = null,
    mtfData = null,
    benchData = null,
    impactFeed = null,
    patternReportCard = null,
    positionSizing = null,
    sizingConfig = null,
    optionsPlan = null,
    usRegime = null,
    flexibleMacroShield = null,
    sector = null,
    generatedAt = new Date().toISOString()
} = {}) {
    const ctx = buildSymbolContext({
        symbol, symbolInfo, timeframe, source, scaleMode, bars, analysis, mtfData, benchData, impactFeed
    });
    const a = analysis || {};
    const imp = a.impactReport || null;
    return {
        generatedAt,
        ...ctx,
        swingPivots: extractRecentSwingPivots(bars, 16),
        impactFactors: summarizeImpactFactors(imp),
        impactVerdict: imp ? (imp.verdictLabel || null) : null,
        rawHeadlines: summarizeRawHeadlines(impactFeed),
        adaptiveRisk: summarizeAdaptiveRisk(a.adaptiveRisk),
        positionSizing: summarizePositionSizing(positionSizing, sizingConfig || {}),
        optionsPlan: summarizeOptionsPlan(optionsPlan),
        usRegime: summarizeRegime(usRegime, flexibleMacroShield),
        sector: summarizeSector(sector),
        patternReportCard: patternReportCard || null,
        recentBars: summarizeRecentBars(bars, 30)
    };
}

export const SYMBOL_REPORT_INSTRUCTION = [
    'Aşağıda kendi teknik analiz uygulamamdan aldığım canlı verileri paylaşıyorum.',
    'Bu verilere göre formasyonu, riskleri ve işlem planını değerlendir.',
    'Yalnızca bu verilere dayan, olmayan fiyat veya rakam uydurma; sade Türkçe ile kararını (GİR / BEKLE / PAS GEÇ), güçlü yanları, açık riskleri ve planın zayıf noktalarını yaz.',
    'Web araman açıksa bu sembolle ilgili güncel kritik haber veya bilanço gelişmesi olup olmadığını da kısaca kontrol et.'
].join('\n');

/**
 * Raporu, yapay zeka sohbetine yapıştırılacak düz metne çevirir:
 * kısa talimat + okunur Türkçe bölümler + tam JSON paketi.
 */
export function buildSymbolReportText(report) {
    const c = report || {};
    const lines = [];
    const signPct = v => (Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v}%` : '-');
    const valOrDash = v => (v !== null && v !== undefined && v !== '' ? String(v) : '-');
    const signR = v => (Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v}R` : '-');

    lines.push(SYMBOL_REPORT_INSTRUCTION);
    lines.push('');
    const symHeader = c.symbolName && c.symbolName !== c.symbol
        ? `${valOrDash(c.symbol)} — ${c.symbolName} (${valOrDash(c.timeframe)})`
        : `${valOrDash(c.symbol)} (${valOrDash(c.timeframe)})`;
    const metaTags = [c.exchange, c.assetType, c.currency ? `Para Birimi: ${c.currency}` : null].filter(Boolean).join(' · ');
    lines.push(`=== SEMBOL RAPORU: ${symHeader} ===`);
    if (c.generatedAt) lines.push(`• Rapor Zamanı (UTC): ${c.generatedAt}`);
    if (metaTags) lines.push(`• Sembol Bilgisi: ${metaTags}`);
    lines.push(`• Son Fiyat: ${valOrDash(c.lastPrice)}${c.currency ? ` ${c.currency}` : ''} (Son mum: ${signPct(c.lastBarChangePct)}) | Ölçek: ${c.scaleMode === 'lin' ? 'Lineer' : 'Logaritmik'} | Kaynak: ${valOrDash(c.source)}`);
    lines.push(`• Son Mum Durumu: ${c.liveUnclosedBar ? 'Henüz kapanmamış canlı mum' : 'Kapanmış mum'}`);

    if (c.scores) {
        const sc = c.scores;
        const reasonStr = Array.isArray(sc.capReasons) && sc.capReasons.length ? `: ${sc.capReasons.join(', ')}` : '';
        const capTxt = sc.capped ? ` (Ham puan ${sc.rawBeforeCaps}, kural tavanı uygulandı${reasonStr})` : '';
        lines.push(`• Birleşik Güven Skoru: ${sc.total} / 100${capTxt}`);
        lines.push(`  - Formasyon ${sc.pattern}/35 | Mum & Hacim ${sc.candle}/35 (Etki: ${sc.candleMod}) | RSI ${sc.rsi}/30 | Üst Z.D. ${sc.mtfMod} | Endeks ${sc.benchMod} | Kalite ${sc.qualityMod} | Dış Etki ${sc.impactMod}`);
    }

    lines.push('');
    lines.push('--- FORMASYON & MUM TEYİDİ ---');
    if (c.pattern) {
        const p = c.pattern;
        lines.push(`• Formasyon: ${p.name} | Yön: ${p.direction} | Durum: ${p.state}`);
        lines.push(`• Kalite: %${valOrDash(p.qualityPct)} | Uzunluk: ${valOrDash(p.barCount)} bar | Retest: ${p.retestConfirmed ? 'Onaylı' : 'Yok'} | Güçlü Kırılım Kapanışı: ${p.strongBreakoutClose ? 'Evet' : 'Hayır'}${p.weakCloseTrap ? ' | Zayıf Kapanış Tuzağı' : ''}${p.liquiditySweep ? ' | Likidite Süpürme Var' : ''}`);
    } else {
        lines.push('• Aktif temiz formasyon tespit edilmedi.');
    }
    lines.push(c.candle
        ? `• Mum Teyidi: ${c.candle.name} (${c.candle.conflictWithPattern ? 'Formasyonla ZIT yönde' : 'Uyumlu'})`
        : '• Mum Teyidi: Yok');
    if (c.swingPivots && c.swingPivots.count > 0) {
        const pv = c.swingPivots.pivots.slice(-8).map(x => `${x.type === 'H' ? 'Tepe' : 'Dip'} ${x.price} (${x.barsAgo} bar önce)`);
        lines.push(`• Swing Yapısı: ${c.swingPivots.structureHint} | Son pivotlar: ${pv.join(', ')}`);
    }

    lines.push('');
    lines.push('--- İŞLEM PLANI & RİSK ---');
    if (c.tradePlan) {
        const pl = c.tradePlan;
        const anchorTxt = pl.slAnchor ? ` | Çapa: ${pl.slAnchor}` : '';
        lines.push(`• Yön: ${pl.direction} | Giriş: ${valOrDash(pl.entry)} | Stop-Loss: ${valOrDash(pl.stopLoss)} (Mesafe: %${valOrDash(pl.stopDistancePct)}${anchorTxt})`);
        lines.push(`• Hedef 1 (TP1): ${valOrDash(pl.tp1)} (R:R 1:${valOrDash(pl.rr1)}) | Hedef 2 (TP2): ${valOrDash(pl.tp2)} (R:R 1:${valOrDash(pl.rr2)})${pl.lowRR ? ' | Düşük R:R (<1:1.5)' : ''}`);
        if (pl.liveRr1 !== null && pl.liveRr1 !== undefined) {
            lines.push(`• Güncel fiyattan kalan R:R: TP1 1:${pl.liveRr1} | TP2 1:${valOrDash(pl.liveRr2)}${pl.liveLowRR ? ' | ⚠ Kalan R:R düşük — şimdi girmek planın R:R\'sini vermez' : ''}`);
        }
        if (pl.priceStatusText) lines.push(`• Güncel Fiyat Konumu: ${pl.priceStatusText}`);
        if (pl.trailingRunner) {
            const tr = pl.trailingRunner;
            const lockedTxt = tr.aboveBreakeven && tr.lockedR > 0 ? ` (+${tr.lockedR}R kâr kilitli)` : ' (Başabaş tabanı)';
            lines.push(`• TP1 Sonrası Takip (${tr.method}): Canlı Takip Stopu ${valOrDash(tr.activeStop)}${lockedTxt} | Supertrend Çizgisi: ${valOrDash(tr.supertrendLine)} (${tr.aligned ? 'Yönle uyumlu' : 'Ters yönde'})`);
        }
    } else {
        lines.push('• Aktif işlem planı oluşmadı.');
    }
    if (c.adaptiveRisk) {
        const ar = c.adaptiveRisk;
        lines.push(`• Adaptif Risk: ${valOrDash(ar.label)} | Önerilen risk %${valOrDash(ar.suggestedRiskPct)} (taban %${valOrDash(ar.baseRiskPct)})${ar.reason ? ` | ${ar.reason}` : ''}`);
    }
    if (c.positionSizing) {
        const ps = c.positionSizing;
        lines.push(`• Pozisyon Boyutu: ${valOrDash(ps.quantity)} adet | Risk tutarı ${valOrDash(ps.riskAmount)} | TP1 kârı ${valOrDash(ps.tp1Profit)} | TP2 kârı ${valOrDash(ps.tp2Profit)}`);
    }

    lines.push('');
    lines.push('--- GÖSTERGELER, ÜST ZAMAN DİLİMİ & PİYASA ---');
    if (c.indicators) {
        const ind = c.indicators;
        lines.push(`• RSI: ${valOrDash(ind.rsiValue)} (${valOrDash(ind.rsiZone)})${ind.rsiDivergences && ind.rsiDivergences.length ? ` | Uyumsuzluk: ${ind.rsiDivergences.join(', ')}` : ''}`);
        lines.push(`• ADX: ${valOrDash(ind.adxValue)} (${valOrDash(ind.adxRegime)}) | Sıkışma (Squeeze): ${ind.squeezeOn ? 'Aktif' : 'Yok'} | VCP Daralma: ${ind.vcpConfirmed ? 'Evet' : 'Hayır'}${ind.trendStage ? ` | Trend Evresi: ${ind.trendStage}` : ''}`);
        lines.push(`• Hacim & Yapı: VWAP ${ind.vwapAligned ? 'Uyumlu' : 'Nötr/Ters'} | OBV ${ind.obvAligned ? 'Destekli' : 'Nötr/Ters'} | POC Duvarı Engeli: ${ind.pocWallBlocked ? 'VAR' : 'Yok'}${ind.marketStructureEvent ? ` | Piyasa Yapısı: ${ind.marketStructureEvent}` : ''}${ind.relativeStrengthLabel ? ` | Göreceli Güç: ${ind.relativeStrengthLabel}` : ''}`);
    }
    if (c.upperTimeframe) {
        const u = c.upperTimeframe;
        lines.push(`• Üst Zaman Dilimi (${valOrDash(u.tf)}): Trend ${valOrDash(u.trend)} | Yakın Direnç: ${valOrDash(u.nearestRes)} | Yakın Destek: ${valOrDash(u.nearestSup)}`);
    }
    if (c.benchmark) {
        lines.push(`• Lider Endeks (${valOrDash(c.benchmark.symbol)}): Trend ${valOrDash(c.benchmark.trend)} (20 bar: ${signPct(c.benchmark.chg20Pct)})`);
    }
    if (c.usRegime) {
        const r = c.usRegime;
        const idxTxt = x => (x ? `${x.symbol} ${x.aboveEma50 ? 'EMA50 üstü' : 'EMA50 altı'} (${signPct(x.distToEma50Pct)})` : null);
        const parts = [idxTxt(r.spy), idxTxt(r.qqq), r.vix ? `VIX ${valOrDash(r.vix.value)} (${valOrDash(r.vix.label)})` : null].filter(Boolean);
        if (r.verdict) lines.push(`• ABD Piyasa Rejimi: ${r.verdict}${parts.length ? ` | ${parts.join(' | ')}` : ''}`);
        if (r.guidance) lines.push(`  - ${r.guidance}`);
        if (r.flexibleMacroShield) lines.push(`• Esnek Makro Kalkan: ${valOrDash(r.flexibleMacroShield.badge)}${r.flexibleMacroShield.summary ? ` — ${r.flexibleMacroShield.summary}` : ''}`);
    }
    if (c.sector) {
        lines.push(`• Sektör: ${valOrDash(c.sector.badge)} | 20 günlük SPY'a göre güç: ${signPct(c.sector.rs20VsSpyPct)}`);
    }

    if (c.marketTapeIntuition) {
        const mt = c.marketTapeIntuition;
        lines.push('');
        lines.push('--- MUM ŞERİDİ & KONUM İZLERİ ---');
        if (mt.streak) lines.push(`• Mum Serisi: Son ${mt.streak.count} mum üst üste ${mt.streak.dir === 'green' ? 'yeşil' : 'kırmızı'}`);
        if (mt.wickPressureLast6) lines.push(`• Son 6 Mum Fitil Baskısı: ${mt.wickPressureLast6.upperRejects} üst fitil satışı / ${mt.wickPressureLast6.lowerAbsorbs} alt fitil dip emilimi`);
        if (mt.emaStretch) lines.push(`• Ortalamadan Uzaklık: EMA50 (${valOrDash(mt.emaStretch.ema50)}) farkı ${signPct(mt.emaStretch.distFromEma50Pct)} | EMA200 (${valOrDash(mt.emaStretch.ema200)}) farkı ${signPct(mt.emaStretch.distFromEma200Pct)}`);
        if (mt.macroRange200) {
            const mr = mt.macroRange200;
            lines.push(`• Son 200 Bar Konumu: Aralığın %${valOrDash(mr.rangePosPct)}'inde | Büyük Tavan: ${valOrDash(mr.majorHigh)} (%${valOrDash(mr.distToMajorHighPct)} yukarıda) | Büyük Taban: ${valOrDash(mr.majorLow)} (%${valOrDash(mr.distToMajorLowPct)} aşağıda)`);
        }
        if (Number.isFinite(mt.volatilityCompressionRatio)) lines.push(`• Volatilite Sıkışma Oranı (5 bar / 20 bar): ${mt.volatilityCompressionRatio}x`);
        if (mt.volumePriceAnomaly) lines.push(`• Fiyat-Hacim Anomalisi: ${mt.volumePriceAnomaly}`);
        if (mt.unfilledGaps && mt.unfilledGaps.length) {
            lines.push(`• Kapanmamış Fiyat Boşlukları: ${mt.unfilledGaps.map(g => `${g.from}-${g.to} (${signPct(g.distPct)})`).join(', ')}`);
        }
        if (mt.roundNumberNote) lines.push(`• Psikolojik Seviye Notu: ${mt.roundNumberNote}`);
    }

    if (c.forecast) {
        const fc = c.forecast;
        const hb = fc.horizonBest || fc.horizon10;
        lines.push('');
        lines.push('--- TAHMİN & OLASILIK MOTORU ---');
        lines.push(`• Güven Derecesi: ${fc.confidenceGrade} (${fc.confidenceLabel}) | Model Uzlaşısı: ${fc.consensus} | En Verimli Vade: ${fc.bestHorizon} mum`);
        if (hb) {
            lines.push(`• ${hb.horizon || 10} Mum Projeksiyonu: ${hb.direction} (Yükseliş %${hb.upPct} / Düşüş %${hb.downPct} | Asimetri ${hb.asymmetryRatio}x)`);
            lines.push(`• Fiyat Koridoru: Alt ${valOrDash(hb.bearPrice)} | Orta ${valOrDash(hb.medianPrice)} | Üst ${valOrDash(hb.bullPrice)}`);
            if (hb.planOutcome) {
                const po = hb.planOutcome;
                lines.push(`• Hedef vs Stop Temas Olasılığı: Önce TP1 %${po.tp1Pct} | Önce Stop %${po.slPct} | Arada %${po.neitherPct}${po.needsTrigger ? ` (bekleyen tetik: dolmadan iptal %${po.notFilledPct})` : ''}`);
            }
        }
        if (fc.invalidationPrice !== null && fc.invalidationPrice !== undefined) lines.push(`• Tahmin İptal Eşiği: ${fc.invalidationPrice}`);
        lines.push(`• Geçmiş Yön İsabeti (hızlı 3 alt model, tarih tekerrürü hariç) %${valOrDash(fc.walkForwardAccuracyPct)} | Koridor Başarısı %${valOrDash(fc.corridorHitPct)} | Benzer Dönem: ${fc.analogCount}`);
        if (fc.seasonalityNote) lines.push(`• Mevsimsellik: ${fc.seasonalityNote}`);
    }

    lines.push('');
    lines.push('--- GEÇMİŞ TEST (BU SEMBOL) ---');
    if (c.backtest) {
        const bt = c.backtest;
        lines.push(`• Kapanan İşlem: ${bt.closedTrades} | İsabet: %${bt.winRatePct} | Kâr Faktörü: ${bt.profitFactor} | Ort. Beklenti: ${signR(bt.expectancyR)} | Net: ${signR(bt.netR)} | Üst üste en çok kayıp: ${valOrDash(bt.maxConsecLoss)}`);
        if (Number.isFinite(bt.runnerNetR)) {
            const rPf = Number.isFinite(bt.runnerProfitFactor) ? (bt.runnerProfitFactor >= 9.9 ? '∞' : bt.runnerProfitFactor) : '-';
            lines.push(`• TP1 Sonrası Supertrend Takibiyle: Net ${signR(bt.runnerNetR)} (Kâr Faktörü: ${rPf})`);
        }
        if (bt.activePatternStat) {
            const ps = bt.activePatternStat;
            lines.push(`• Bu Formasyonda: ${ps.closed} işlem, %${ps.winRatePct} isabet, Net ${signR(ps.netR)}`);
        }
    } else {
        lines.push('• Bu sembolde yeterli kapanmış geçmiş işlem yok.');
    }
    if (c.patternReportCard) {
        const rc = c.patternReportCard;
        const ms = rc.marketStats || {};
        lines.push(`• Formasyon Karnesi (${valOrDash(rc.pattern)} · ${valOrDash(rc.direction)} · ${valOrDash(rc.timeframe)}): Not ${valOrDash(rc.grade)} (${valOrDash(rc.gradeLabel)}) | ${valOrDash(rc.testedSymbolCount)} sembolde ${valOrDash(ms.trades)} işlem, %${valOrDash(ms.winRatePct)} isabet, PF ${valOrDash(ms.profitFactor)}, Net ${signR(ms.netR)}`);
    }

    if (c.optionsPlan) {
        const op = c.optionsPlan;
        lines.push('');
        lines.push('--- OPSİYON KONTRAT REHBERİ ---');
        lines.push(`• Durum: ${valOrDash(op.badge)}${op.strategy ? ` | Strateji: ${op.strategy}` : ''}${op.dte ? ` | Vade: ${op.dte}` : ''}${op.delta ? ` | Delta: ${op.delta}` : ''}`);
        lines.push(`• Volatilite: HV20 %${valOrDash(op.hv20Pct)} | HV60 %${valOrDash(op.hv60Pct)} (${valOrDash(op.hvRatio)}x) | ${valOrDash(op.pricing)}`);
        if (op.timeStop) lines.push(`• Zaman Stopu: ${op.timeStop} | Hisse Stop: ${valOrDash(op.stockStop)} | Hisse TP1: ${valOrDash(op.stockTp1)}`);
        if (op.summary) lines.push(`• ${op.summary}`);
    }

    if (c.externalImpact || (c.rawHeadlines && c.rawHeadlines.length)) {
        lines.push('');
        lines.push('--- DIŞ ETKİ, BİLANÇO & HABERLER ---');
        if (c.externalImpact) {
            const ei = c.externalImpact;
            lines.push(`• Dış Etki Net Puanı: ${ei.netScore >= 0 ? '+' : ''}${ei.netScore}${c.impactVerdict ? ` (${c.impactVerdict})` : ''} | ${valOrDash(ei.summary)}`);
            if (Number.isFinite(ei.earningsDaysAway)) {
                lines.push(`• Yaklaşan Bilanço: ${ei.earningsDaysAway === 0 ? 'BUGÜN' : `${ei.earningsDaysAway} gün sonra`}`);
            }
        }
        if (Array.isArray(c.impactFactors) && c.impactFactors.length) {
            lines.push('• Etkenler:');
            for (const f of c.impactFactors) {
                lines.push(`  - ${f.title}${Number.isFinite(f.points) ? ` (${f.points >= 0 ? '+' : ''}${f.points})` : ''}${f.reason ? `: ${f.reason}` : ''}`);
            }
        }
        const heads = c.rawHeadlines && c.rawHeadlines.length
            ? c.rawHeadlines.map(h => `${h.title}${h.publisher ? ` (${h.publisher}${Number.isFinite(h.ageHours) ? `, ${h.ageHours} sa önce` : ''})` : ''}`)
            : (c.externalImpact && Array.isArray(c.externalImpact.headlines) ? c.externalImpact.headlines.map(h => h.title) : []);
        if (heads.length) {
            lines.push('• Son Haber Başlıkları:');
            for (const h of heads) lines.push(`  - ${h}`);
        }
    }

    lines.push('');
    lines.push('=== TAM VERİ PAKETİ (JSON) ===');
    lines.push(JSON.stringify(c, null, 2));
    return lines.join('\n');
}
