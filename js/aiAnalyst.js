// =====================================================================
// YAPAY ZEKA ANALİST MOTORU (CLOUDFLARE WORKER -> GEMINI / OPENAI)
// SEZGİSEL PİYASA OKUMA + GİZLİ FIRSAT & KÖR NOKTA RADARI
// =====================================================================


import { getAiAuthBodyFields } from './aiAuth.js?v=20261209a2';
export const STORAGE_AI_PROVIDER_KEY = 'fta_ai_provider_v1';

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
 * yapay zekaya gönderilecek temiz, deterministik ve kompakt bir özete dönüştürür.
 */
export function buildAnalystContext({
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
 * Analist bağlamından Gemini ve OpenAI ile birebir uyumlu,
 * sezgisel piyasa okuma odaklı sistem + kullanıcı istemlerini üretir.
 */
export function buildAnalystPrompts(context) {
    const systemPrompt = [
        'Sen 20 yıllık ekran tecrübesine sahip, piyasa psikolojisini, büyük oyuncu izlerini (kurumsal birikim/dağıtım, stop avı, sahte kırılım) ve ikinci dereceden riskleri okuyabilen sezgisel bir Türk teknik analiz ustasısın.',
        'Sana verilen JSON verisi bir teknik analiz uygulamasının canlı ölçümlerini ve son 10 mumun şerit (tape) izlerini içerir.',
        'Görevin sadece ekrandaki puanı papağan gibi tekrar etmek DEĞİL; kullanıcının ilk bakışta fark edemeyeceği gizli fırsatları, kör noktaları ve alternatif senaryoyu ortaya çıkarmaktır.',
        'Kurallar:',
        '1. YALNIZCA verilen verideki sayıları ve gerçekleri kullan. Asla uydurma fiyat, destek/direnç veya haber ekleme.',
        '2. Sade, akıcı, gündelik Türkçe kullan; gereksiz İngilizce finans jargonu yerine herkesin anlayacağı net ifadeler kur.',
        '3. marketTapeIntuition bölümünü özellikle dikkatli oku:',
        '   - Üst/alt fitil baskısı (gizli satıcı mı var yoksa dipler sessizce toplanıyor mu?)',
        '   - Üst üste 4+ aynı renk mum (kısa vadeli yorulma riski)',
        '   - EMA50/EMA200\'den aşırı kopma (%12+ esneme = lastik bandı geri çekilme riski)',
        '   - 200 barlık büyük tavan/tabana yakınlık (hedefe varmadan sert tavana çarpma veya dip dönüş fırsatı)',
        '   - Volatilite sıkışması (<0.75 = patlamaya hazır yay enerjisi)',
        '   - Fiyat-hacim uyumsuzluğu (hacimsiz yükseliş veya yatayda yüksek hacimli sessiz birikim)',
        '   - Kapanmamış fiyat boşlukları (gap mıknatısı) ve psikolojik yuvarlak sayı / stop avı riski',
        '4. Karar disiplini:',
        '   - Kırılım yoksa, mum kapanmadıysa, geç giriş/TP1 görüldü durumundaysa, zıt mum/düşük R:R/POC duvarı varsa veya gizli tuzak ağır basıyorsa kolayca "GİR" deme; "BEKLE" veya "PAS GEÇ" öner.',
        '   - Bilanço 5 gün içindeyse veya olumsuz haber yoğunluğu varsa bunu mutlaka kör noktalarda/risklerde vurgula.',
        '5. SADECE geçerli JSON nesnesi döndür; başka metin veya markdown bloğu ekleme. Şema:',
        '{',
        '  "decision": "GİR" | "BEKLE" | "PAS GEÇ",',
        '  "confidence": "Yüksek" | "Orta" | "Düşük",',
        '  "headline": "Tek cümlelik çarpıcı ve net başlık (en fazla 95 karakter)",',
        '  "summary": "2-3 cümlelik piyasa psikolojisi ve genel değerlendirme",',
        '  "strengths": ["En fazla 3 kısa ve net güçlü yan"],',
        '  "risks": ["En fazla 3 kısa ve net açık risk"],',
        '  "hiddenOpportunities": ["Kullanıcının gözden kaçırabileceği 1-3 gizli fırsat veya asimetrik avantaj (sessiz birikim, sıkışan yay enerjisi, gap mıknatısı, gizli göreceli güç, dip emilimi vb.)"],',
        '  "blindSpots": ["Kullanıcının fark etmeyebileceği 1-3 kör nokta veya gizli tuzak (EMA\'dan aşırı kopma, üst fitillerde gizli satış, hemen önündeki büyük tavan, stop avı riski, hacimsiz yükseliş, yaklaşan bilanço vb.)"],',
        '  "alternativeScenario": "B Planı: Eğer beklenen yön çalışmazsa veya tuzak çıkarsa hangi seviye bunu doğrular ve karşı yönde / daha iyi fiyattan nasıl bir fırsat doğar? (1-2 net cümle)",',
        '  "actionPlan": "Giriş, stop ve hedef yönetimi için 1-2 cümlelik somut uygulama notu",',
        '  "newsNote": "Haber, bilanço veya piyasa rüzgarı hakkında 1 cümlelik not (ilgili veri yoksa boş string)"',
        '}'
    ].join('\n');

    const userPrompt = `Aşağıdaki canlı analiz ve mum şeridi (tape) verisini tecrübeli bir analist sezgiselliğiyle değerlendir, gizli fırsatları ve kör noktaları ortaya çıkarıp istenen JSON formatında Türkçe rapor üret:\n\n${JSON.stringify(context)}`;
    return { systemPrompt, userPrompt };
}

/**
 * Herhangi bir harici yapay zeka sohbetine (Gemini, ChatGPT, Claude vb.)
 * doğrudan yapıştırılabilecek okunaklı, eksiksiz ve sezgisel Türkçe analiz paketi üretir.
 */
export function buildChatExportPrompt(context) {
    const c = context || {};
    const lines = [];
    const signPct = v => (Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v}%` : '-');
    const valOrDash = v => (v !== null && v !== undefined && v !== '' ? String(v) : '-');

    lines.push('Sen 20 yıllık ekran tecrübesine sahip, risk yönetimini her şeyin önüne koyan, piyasa psikolojisini ve büyük oyuncu izlerini okuyabilen sezgisel bir teknik analiz uzmanısın.');
    lines.push('Aşağıda benim teknik analiz sistemimden alınmış canlı verileri, son mumların şerit izlerini, geçmiş başarı karnesini ve güncel haberleri paylaşıyorum.');
    lines.push('Lütfen yalnızca bu gerçek verilere dayanarak (uydurma fiyat eklemeden) sade, net Türkçe ile şu başlıklar altında değerlendirme yap:');
    lines.push('1. Karar: GİR / BEKLE / PAS GEÇ (ve güven seviyesi)');
    lines.push('2. Güçlü Yanlar ve Açık Riskler');
    lines.push('3. Gözden Kaçabilecek Gizli Fırsatlar (sessiz birikim, sıkışan enerji, boşluk mıknatısı, göreceli güç vb.)');
    lines.push('4. Kör Noktalar & Gizli Tuzaklar (üst fitilde gizli satış, ortalamadan aşırı kopma, büyük tavan, stop avı, bilanço riski vb.)');
    lines.push('5. Somut Uygulama Notu ve B Planı (beklenen yön çalışmazsa hangi seviye tuzağı onaylar?)');
    lines.push('6. Web araman açıksa, bu şirket/varlık hakkında bugün çıkan kritik son dakika haberi veya bilanço/sektör katalizörü olup olmadığını da kısaca kontrol et.');
    lines.push('');
    const symHeader = c.symbolName && c.symbolName !== c.symbol
        ? `${valOrDash(c.symbol)} — ${c.symbolName} (${valOrDash(c.timeframe)})`
        : `${valOrDash(c.symbol)} (${valOrDash(c.timeframe)})`;
    const metaTags = [c.exchange, c.assetType, c.currency ? `Para Birimi: ${c.currency}` : null].filter(Boolean).join(' · ');
    lines.push(`=== CANLI ANALİZ PAKETİ: ${symHeader} ===`);
    if (metaTags) lines.push(`• Sembol Bilgisi: ${metaTags}`);
    lines.push(`• Son Fiyat: ${valOrDash(c.lastPrice)}${c.currency ? ` ${c.currency}` : ''} (Son mum: ${signPct(c.lastBarChangePct)}) | Ölçek: ${c.scaleMode === 'lin' ? 'Lineer' : 'Logaritmik'} | Kaynak: ${valOrDash(c.source)}`);
    lines.push(`• Son Mum Durumu: ${c.liveUnclosedBar ? 'Henüz kapanmamış canlı mum (dikkat!)' : 'Kapanmış mum'}`);

    if (c.scores) {
        const sc = c.scores;
        const reasonStr = Array.isArray(sc.capReasons) && sc.capReasons.length ? `: ${sc.capReasons.join(', ')}` : '';
        const capTxt = sc.capped ? ` (Ham puan ${sc.rawBeforeCaps}, kural tavanı uygulandı${reasonStr})` : '';
        lines.push(`• Birleşik Güven Skoru: ${sc.total} / 100${capTxt}`);
        lines.push(`  - Kırılım: Formasyon ${sc.pattern}/35 | Mum & Hacim ${sc.candle}/35 (Etki: ${sc.candleMod}) | RSI ${sc.rsi}/30 | Üst Z.D. ${sc.mtfMod} | Endeks ${sc.benchMod} | Kalite ${sc.qualityMod} | Dış Etki ${sc.impactMod}`);
    }

    lines.push('');
    lines.push('--- FORMASYON & MUM TEYİDİ ---');
    if (c.pattern) {
        const p = c.pattern;
        lines.push(`• Formasyon: ${p.name} | Yön: ${p.direction} | Durum: ${p.state}`);
        lines.push(`• Kalite: %${valOrDash(p.qualityPct)} | Uzunluk: ${valOrDash(p.barCount)} bar | Retest: ${p.retestConfirmed ? 'Onaylı' : 'Yok'} | Güçlü Kırılım Kapanışı: ${p.strongBreakoutClose ? 'Evet' : 'Hayır'}${p.weakCloseTrap ? ' | ⚠ Zayıf Kapanış Tuzağı' : ''}${p.liquiditySweep ? ' | Likidite Süpürme Var' : ''}`);
    } else {
        lines.push('• Aktif temiz formasyon tespit edilmedi.');
    }
    if (c.candle) {
        lines.push(`• Mum Teyidi: ${c.candle.name} (${c.candle.conflictWithPattern ? '⚠ Formasyonla ZIT yönde!' : 'Uyumlu'})`);
    } else {
        lines.push('• Mum Teyidi: Yok');
    }

    lines.push('');
    lines.push('--- İŞLEM PLANI ---');
    if (c.tradePlan) {
        const pl = c.tradePlan;
        const anchorTxt = pl.slAnchor ? ` | Çapa: ${pl.slAnchor}` : '';
        lines.push(`• Yön: ${pl.direction} | Giriş: ${valOrDash(pl.entry)} | Stop-Loss: ${valOrDash(pl.stopLoss)} (Mesafe: %${valOrDash(pl.stopDistancePct)}${anchorTxt})`);
        lines.push(`• Hedef 1 (TP1): ${valOrDash(pl.tp1)} (R:R 1:${valOrDash(pl.rr1)}) | Hedef 2 (TP2): ${valOrDash(pl.tp2)} (R:R 1:${valOrDash(pl.rr2)})${pl.lowRR ? ' | ⚠ Düşük R:R (<1:1.5)' : ''}`);
        if (pl.priceStatusText) lines.push(`• Güncel Fiyat Konumu: ${pl.priceStatusText}`);
        if (pl.trailingRunner) {
            const tr = pl.trailingRunner;
            const lockedTxt = tr.aboveBreakeven && tr.lockedR > 0 ? ` (+${tr.lockedR}R kâr kilitli)` : ' (Başabaş tabanı)';
            lines.push(`• TP1 (%20) Sonrası Kalan %80 Takip (${tr.method}): Canlı Takip Stopu ${valOrDash(tr.activeStop)}${lockedTxt} | Supertrend Çizgisi: ${valOrDash(tr.supertrendLine)} (${tr.aligned ? 'Yönle uyumlu' : 'Ters yönde'})`);
        }
    } else {
        lines.push('• Aktif işlem planı oluşmadı.');
    }

    lines.push('');
    lines.push('--- GÖSTERGELER & ÜST ZAMAN DİLİMİ ---');
    if (c.indicators) {
        const ind = c.indicators;
        lines.push(`• RSI: ${valOrDash(ind.rsiValue)} (${valOrDash(ind.rsiZone)})${ind.rsiDivergences && ind.rsiDivergences.length ? ` | Uyumsuzluk: ${ind.rsiDivergences.join(', ')}` : ''}`);
        lines.push(`• ADX: ${valOrDash(ind.adxValue)} (${valOrDash(ind.adxRegime)}) | Sıkışma (Squeeze): ${ind.squeezeOn ? 'Aktif' : 'Yok'} | VCP Daralma: ${ind.vcpConfirmed ? 'Evet' : 'Hayır'}`);
        lines.push(`• Hacim & Yapı: VWAP ${ind.vwapAligned ? 'Uyumlu' : 'Nötr/Ters'} | OBV ${ind.obvAligned ? 'Destekli' : 'Nötr/Ters'} | POC Duvarı Engeli: ${ind.pocWallBlocked ? '⚠ VAR' : 'Yok'}${ind.marketStructureEvent ? ` | Piyasa Yapısı: ${ind.marketStructureEvent}` : ''}${ind.relativeStrengthLabel ? ` | Göreceli Güç: ${ind.relativeStrengthLabel}` : ''}`);
    }
    if (c.upperTimeframe) {
        const u = c.upperTimeframe;
        lines.push(`• Üst Zaman Dilimi (${valOrDash(u.tf)}): Trend ${valOrDash(u.trend)} | Yakın Direnç: ${valOrDash(u.nearestRes)} | Yakın Destek: ${valOrDash(u.nearestSup)}`);
    }
    if (c.benchmark) {
        lines.push(`• Lider Endeks (${valOrDash(c.benchmark.symbol)}): Trend ${valOrDash(c.benchmark.trend)} (20 bar: ${signPct(c.benchmark.chg20Pct)})`);
    }

    if (c.marketTapeIntuition) {
        const mt = c.marketTapeIntuition;
        lines.push('');
        lines.push('--- SEZGİSEL PİYASA İZLERİ (MUM ŞERİDİ & KONUM) ---');
        if (mt.streak) {
            lines.push(`• Mum Serisi: Son ${mt.streak.count} mum üst üste ${mt.streak.dir === 'green' ? 'yeşil (yükseliş)' : 'kırmızı (düşüş)'}`);
        }
        if (mt.wickPressureLast6) {
            lines.push(`• Son 6 Mum Fitil Baskısı: ${mt.wickPressureLast6.upperRejects} üst fitil satışı / ${mt.wickPressureLast6.lowerAbsorbs} alt fitil dip emilimi`);
        }
        if (mt.emaStretch) {
            lines.push(`• Ortalamadan Uzaklık: EMA50 (${valOrDash(mt.emaStretch.ema50)}) farkı ${signPct(mt.emaStretch.distFromEma50Pct)} | EMA200 (${valOrDash(mt.emaStretch.ema200)}) farkı ${signPct(mt.emaStretch.distFromEma200Pct)}`);
        }
        if (mt.macroRange200) {
            const mr = mt.macroRange200;
            lines.push(`• Son 200 Bar Konumu: Aralığın %${valOrDash(mr.rangePosPct)}'inde | Büyük Tavan: ${valOrDash(mr.majorHigh)} (%${valOrDash(mr.distToMajorHighPct)} yukarıda) | Büyük Taban: ${valOrDash(mr.majorLow)} (%${valOrDash(mr.distToMajorLowPct)} aşağıda)`);
        }
        if (Number.isFinite(mt.volatilityCompressionRatio)) {
            lines.push(`• Volatilite Sıkışma Oranı (5 bar / 20 bar): ${mt.volatilityCompressionRatio}x ${mt.volatilityCompressionRatio < 0.75 ? '(yay sıkışmış, sert hareket potansiyeli)' : mt.volatilityCompressionRatio > 1.45 ? '(aşırı genişleme / yorulma riski)' : '(normal)'}`);
        }
        if (mt.volumePriceAnomaly) lines.push(`• Fiyat-Hacim Anomalisi: ${mt.volumePriceAnomaly}`);
        if (mt.unfilledGaps && mt.unfilledGaps.length) {
            const gapTxt = mt.unfilledGaps.map(g => `${g.from}-${g.to} (${signPct(g.distPct)})`).join(', ');
            lines.push(`• Kapanmamış Fiyat Boşlukları (Gap Mıknatısı): ${gapTxt}`);
        }
        if (mt.roundNumberNote) lines.push(`• Psikolojik Seviye Notu: ${mt.roundNumberNote}`);
        if (Array.isArray(mt.recentTape) && mt.recentTape.length) {
            const last5 = mt.recentTape.slice(-5).map(t =>
                `${t.barsAgo === 0 ? 'Son' : `-${t.barsAgo}`}: ${signPct(t.chgPct)} (Kapanış gücü %${t.clvPct}, ÜstFitil %${t.upWickPct}, AltFitil %${t.dnWickPct}${t.rvol !== null ? `, Hacim ${t.rvol}x` : ''})`
            );
            lines.push(`• Son 5 Mum Şeridi: ${last5.join(' | ')}`);
        }
    }

    if (c.forecast) {
        const fc = c.forecast;
        const hb = fc.horizonBest || fc.horizon10;
        lines.push('');
        lines.push('--- TAHMİN & OLASILIK MOTORU (18 KATMANLI MELEZ PROJEKSİYON) ---');
        lines.push(`• Güven Derecesi: ${fc.confidenceGrade} (${fc.confidenceLabel}) | Model Uzlaşısı: ${fc.consensus} | En Verimli Vade: ${fc.bestHorizon} mum`);
        if (hb) {
            lines.push(`• ${hb.horizon || 10} Mum Projeksiyonu: ${hb.direction} (Yükseliş %${hb.upPct} / Düşüş %${hb.downPct} | Asimetri ${hb.asymmetryRatio}x)`);
            lines.push(`• Fiyat Koridoru: Temkinli Alt ${valOrDash(hb.bearPrice)} | Beklenen Orta ${valOrDash(hb.medianPrice)} | İyimser Üst ${valOrDash(hb.bullPrice)}`);
            if (hb.planOutcome) {
                const po = hb.planOutcome;
                lines.push(`• Hedef vs Stop Temas Olasılığı: Önce TP1 %${po.tp1Pct} | Önce Stop %${po.slPct} | Arada %${po.neitherPct}${po.medianBarsToTp1 ? ` (Ort. TP1 süresi ~${po.medianBarsToTp1} mum)` : ''}`);
            }
        }
        if (fc.invalidationPrice !== null && fc.invalidationPrice !== undefined) {
            lines.push(`• Tahmin İptal Eşiği: ${fc.invalidationPrice}`);
        }
        lines.push(`• Piyasa Hafızası: ${valOrDash(fc.marketMemory)} | Üst Vade: ${valOrDash(fc.upperTfBias)}${fc.squeezeExpansion ? ' | Sıkışma Patlaması Genişlemesi Aktif' : ''}`);
        lines.push(`• Öz Doğruluk Karnesi: Geçmiş Yön İsabeti %${valOrDash(fc.walkForwardAccuracyPct)} | Koridor Başarısı %${valOrDash(fc.corridorHitPct)} | Tarih Tekerrürü: ${fc.analogCount} dönem (ort. %${fc.analogSimilarityPct} benzerlik)`);
        if (fc.seasonalityNote) lines.push(`• Mevsimsellik: ${fc.seasonalityNote}`);
    }

    lines.push('');
    lines.push('--- GEÇMİŞ BAŞARI KARNESİ (BU SEMBOL) ---');
    if (c.backtest) {
        const bt = c.backtest;
        lines.push(`• Kapanan İşlem: ${bt.closedTrades} | İsabet: %${bt.winRatePct} | Kâr Faktörü: ${bt.profitFactor} | Ort. Beklenti: ${bt.expectancyR >= 0 ? '+' : ''}${bt.expectancyR}R | Net Getiri: ${bt.netR >= 0 ? '+' : ''}${bt.netR}R`);
        if (Number.isFinite(bt.runnerNetR)) {
            const rPfTxt = Number.isFinite(bt.runnerProfitFactor) ? (bt.runnerProfitFactor >= 9.9 ? '∞' : bt.runnerProfitFactor) : '-';
            lines.push(`• TP1 Sonrası Supertrend (10, 3) Kâr Takibi Karşılaştırması: Net ${bt.runnerNetR >= 0 ? '+' : ''}${bt.runnerNetR}R (Kâr Faktörü: ${rPfTxt})`);
        }
        if (bt.activePatternStat) {
            const ps = bt.activePatternStat;
            lines.push(`• Bu Formasyondaki Özel Geçmiş: ${ps.closed} işlem, %${ps.winRatePct} isabet, Net ${ps.netR >= 0 ? '+' : ''}${ps.netR}R`);
        }
    } else {
        lines.push('• Bu sembolde yeterli kapanmış geçmiş formasyon işlemi yok.');
    }

    if (c.externalImpact) {
        const ei = c.externalImpact;
        lines.push('');
        lines.push('--- DIŞ ETKİ, BİLANÇO & GÜNCEL HABERLER ---');
        lines.push(`• Dış Etki Net Puanı: ${ei.netScore >= 0 ? '+' : ''}${ei.netScore} / 10 | Özet: ${valOrDash(ei.summary)}`);
        if (Number.isFinite(ei.earningsDaysAway)) {
            lines.push(`• Yaklaşan Bilanço: ${ei.earningsDaysAway === 0 ? 'BUGÜN!' : `${ei.earningsDaysAway} gün sonra`}`);
        }
        if (Array.isArray(ei.headlines) && ei.headlines.length) {
            lines.push('• Son Haber Başlıkları:');
            for (const h of ei.headlines) {
                lines.push(`  - [${h.badge || 'NÖTR'}] ${h.title}`);
            }
        }
    }

    return lines.join('\n');
}

function normalizeDecision(val) {
    const up = String(val || '').toUpperCase().trim();
    if (up.includes('PAS') || up.includes('UZAK') || up.includes('GİRME') || up.includes('GIRME') || up.includes('SKIP')) {
        return 'PAS GEÇ';
    }
    if (up.includes('BEKLE') || up.includes('İZLE') || up.includes('IZLE') || up.includes('WAIT')) {
        return 'BEKLE';
    }
    if (up === 'GİR' || up === 'GIR' || up.startsWith('GİR ') || up.includes('ALIM') || up.includes('ENTER') || up.includes('BUY')) {
        return 'GİR';
    }
    return 'BEKLE';
}

function normalizeConfidence(val) {
    const up = String(val || '').toUpperCase().trim();
    if (up.includes('YÜKSEK') || up.includes('YUKSEK') || up.includes('HIGH')) return 'Yüksek';
    if (up.includes('DÜŞÜK') || up.includes('DUSUK') || up.includes('LOW')) return 'Düşük';
    return 'Orta';
}

function normalizeBullets(arr, limit = 4) {
    if (!Array.isArray(arr)) return [];
    return arr
        .map(x => String(x || '').replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean)
        .slice(0, limit);
}

/**
 * Yapay zekadan dönen ham metni (kod bloğu içinde olsa bile) güvenli biçimde standart nesneye çevirir.
 */
export function parseAiAnalysisPayload(rawText) {
    const text = String(rawText || '').trim();
    if (!text) {
        return {
            decision: 'BEKLE',
            confidence: 'Düşük',
            headline: 'Yapay zekadan boş yanıt döndü',
            summary: 'Analiz yanıtı oluşturulamadı, lütfen tekrar deneyin.',
            strengths: [],
            risks: ['Modelden geçerli yanıt alınamadı.'],
            hiddenOpportunities: [],
            blindSpots: [],
            alternativeScenario: '',
            actionPlan: 'Birkaç saniye sonra tekrar deneyebilirsiniz.',
            newsNote: ''
        };
    }

    // Kod çitlerini (```json ... ```) temizle ve ilk JSON nesnesini çıkar
    let candidate = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
        candidate = candidate.slice(firstBrace, lastBrace + 1);
    }

    try {
        const obj = JSON.parse(candidate);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            return {
                decision: normalizeDecision(obj.decision),
                confidence: normalizeConfidence(obj.confidence),
                headline: String(obj.headline || '').trim() || 'Yapay Zeka Analist Özeti',
                summary: String(obj.summary || '').trim() || text.slice(0, 320),
                strengths: normalizeBullets(obj.strengths, 4),
                risks: normalizeBullets(obj.risks, 4),
                hiddenOpportunities: normalizeBullets(obj.hiddenOpportunities, 3),
                blindSpots: normalizeBullets(obj.blindSpots, 3),
                alternativeScenario: String(obj.alternativeScenario || '').trim(),
                actionPlan: String(obj.actionPlan || '').trim(),
                newsNote: String(obj.newsNote || '').trim()
            };
        }
    } catch (e) {}

    // JSON ayrıştırılamazsa düz metni güvenli şekilde özet alanına yerleştir
    const cleanFallback = text.replace(/```[\s\S]*?```/g, '').trim();
    return {
        decision: normalizeDecision(cleanFallback.slice(0, 60)),
        confidence: 'Orta',
        headline: 'Yapay Zeka Analist Değerlendirmesi',
        summary: cleanFallback.slice(0, 600),
        strengths: [],
        risks: [],
        hiddenOpportunities: [],
        blindSpots: [],
        alternativeScenario: '',
        actionPlan: '',
        newsNote: ''
    };
}

/**
 * Cloudflare Worker üzerinde hangi yapay zeka sağlayıcılarının aktif olduğunu kontrol eder.
 */
export async function fetchAiWorkerStatus(workerUrl) {
    const base = String(workerUrl || '').trim().replace(/\/+$/, '');
    if (!base) {
        return { reachable: false, supported: false, gemini: false, openai: false, claude: false, models: {} };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
        const res = await fetch(`${base}/ai-status`, { signal: ctrl.signal });
        if (!res.ok) {
            return { reachable: true, supported: false, gemini: false, openai: false, claude: false, models: {} };
        }
        const json = await res.json();
        if (!json || json.ok !== true || !json.providers) {
            return { reachable: true, supported: false, gemini: false, openai: false, claude: false, models: {} };
        }
        return {
            reachable: true,
            supported: true,
            gemini: Boolean(json.providers.gemini),
            openai: Boolean(json.providers.openai),
            claude: Boolean(json.providers.claude),
            models: json.models || {}
        };
    } catch (e) {
        return { reachable: false, supported: false, gemini: false, openai: false, claude: false, models: {} };
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Cloudflare Worker (/ai-analyze) üzerinden Gemini veya OpenAI analist yorumu ister.
 */
export async function requestAiAnalysis({ workerUrl, provider = 'auto', context }) {
    const base = String(workerUrl || '').trim().replace(/\/+$/, '');
    if (!base) {
        const err = new Error('Yapay zeka yorumu için önce Cloudflare Worker adresinizin kayıtlı olması gerekir.');
        err.code = 'NO_WORKER';
        throw err;
    }

    const { systemPrompt, userPrompt } = buildAnalystPrompts(context);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 65000);
    let res;
    try {
        res = await fetch(`${base}/ai-analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                provider: ['auto', 'gemini', 'openai'].includes(provider) ? provider : 'auto',
                systemPrompt,
                userPrompt,
                ...(await getAiAuthBodyFields())
            }),
            signal: ctrl.signal
        });
    } catch (e) {
        const err = new Error(e && e.name === 'AbortError'
            ? 'Yapay zeka yanıtı zaman aşımına uğradı. Lütfen tekrar deneyin.'
            : 'Worker sunucusuna ulaşılamadı. İnternet veya Worker adresinizi kontrol edin.');
        err.code = 'NETWORK_ERROR';
        throw err;
    } finally {
        clearTimeout(timer);
    }

    let payload = null;
    try {
        payload = await res.json();
    } catch (e) {}

    if (!res.ok) {
        if (res.status === 400 && payload && payload.error === 'symbol gerekli') {
            const err = new Error('Mevcut Cloudflare Worker kodunuz henüz Yapay Zeka (/ai-analyze) desteklemiyor. Sağ üstten "Worker Ayarla" penceresini açıp yeni kodu kopyalayarak Worker\'ınızı güncelleyin.');
            err.code = 'WORKER_UPGRADE_NEEDED';
            throw err;
        }
        if (res.status === 404 || res.status === 405) {
            const err = new Error('Worker kodunuz güncel değil. "Worker Ayarla" penceresinden yeni kodu kopyalayıp Cloudflare\'a yapıştırın.');
            err.code = 'WORKER_UPGRADE_NEEDED';
            throw err;
        }
        const msg = (payload && payload.error) ? payload.error : `Yapay zeka isteği başarısız oldu (HTTP ${res.status}).`;
        const err = new Error(msg);
        err.code = (payload && payload.errorCode) ? payload.errorCode : `HTTP_${res.status}`;
        throw err;
    }

    if (!payload || payload.ok !== true || !payload.rawText) {
        const err = new Error((payload && payload.error) || 'Yapay zekadan beklenmeyen yanıt alındı.');
        err.code = 'INVALID_RESPONSE';
        throw err;
    }

    const parsed = parseAiAnalysisPayload(payload.rawText);
    return {
        ok: true,
        provider: payload.provider || provider,
        model: payload.model || '',
        parsed,
        generatedAt: Date.now()
    };
}
