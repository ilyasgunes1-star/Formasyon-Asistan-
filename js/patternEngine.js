// =====================================================================
// SIKI FORMASYON TARAYICI (21 OTOMATİK FORMASYON + MANUEL 4 NOKTA)
// + 22 MUM TEYİT FORMASYONU + RETEST + KAPANMAMIŞ MUM KORUMASI
// =====================================================================

import { findPivots } from './indicators.js?v=20261210a3';
import { EARNINGS_SCORE_CAP, isEarningsGapRisk } from './earningsPolicy.js?v=20261210a3';

export function lineValAt(p1, p2, idx, isLog) {
    const dx = p2.idx - p1.idx;
    if (dx === 0) return p1.price;
    const t = (idx - p1.idx) / dx;
    if (isLog) {
        const y1 = Math.log(Math.max(p1.price, 1e-9));
        const y2 = Math.log(Math.max(p2.price, 1e-9));
        return Math.exp(y1 + (y2 - y1) * t);
    }
    return p1.price + (p2.price - p1.price) * t;
}

export function getBreakoutClearance(lineVal, atrVal) {
    if (!Number.isFinite(lineVal) || lineVal <= 0) return 0;
    const pctMargin = lineVal * 0.002;
    const atrMargin = (Number.isFinite(atrVal) && atrVal > 0)
        ? Math.min(atrVal * 0.14, lineVal * 0.015)
        : 0;
    return Math.max(pctMargin, atrMargin);
}

/**
 * Kırılım mumunun Kapanış Gücü (CLV: 0..1) ve Göreceli Hacmini (RVOL) ölçer.
 * - LONG kırılımda kapanış mumun en üst %28'indeyse (clv >= 0.72) ve RVOL >= 1.4 ise Güçlü Kırılım.
 * - Kapanış ters yönde derin fitil bırakmışsa (clv < 0.38) veya ters renkli zayıf kapanışsa Fitilli Zayıf Kapanış (tuzak riski).
 */
export function analyzeBreakoutQuality(bars, breakoutIdx, breakoutDir) {
    if (breakoutIdx === null || breakoutIdx < 0 || breakoutIdx >= bars.length || !breakoutDir) {
        return { clv: null, rvol: 0, isStrongBreakoutClose: false, isWeakCloseTrap: false };
    }
    const b = bars[breakoutIdx];
    const range = Math.max(b.high - b.low, 1e-9);
    const rawClv = (b.close - b.low) / range;
    const clv = breakoutDir === 'bull' ? rawClv : (1 - rawClv);
    const wrongColor = breakoutDir === 'bull' ? (b.close < b.open) : (b.close > b.open);

    let vSum = 0;
    let vCnt = 0;
    const vStart = Math.max(0, breakoutIdx - 20);
    for (let i = vStart; i < breakoutIdx; i++) {
        if (bars[i].volume > 0) {
            vSum += bars[i].volume;
            vCnt++;
        }
    }
    const avgVol = vCnt > 0 ? vSum / vCnt : 0;
    const rvol = avgVol > 0 ? b.volume / avgVol : 1;

    const isStrongBreakoutClose = !wrongColor && clv >= 0.72 && rvol >= 1.4;
    const isWeakCloseTrap = clv < 0.38 || (wrongColor && clv < 0.50);

    return {
        clv: Number(clv.toFixed(2)),
        rvol: Number(rvol.toFixed(2)),
        isStrongBreakoutClose,
        isWeakCloseTrap
    };
}

/**
 * Likidite Süpürme (Stop Hunt / Fakeout):
 * Kırılım öncesi son 8 barda fiyatın karşı kenarı fitille delip aynı mumda içeri geri kapanmasını yakalar.
 */
function detectLiquiditySweep(bars, u1, u2, l1, l2, searchStart, searchEnd, isLog, preferredDir) {
    const start = Math.max(searchStart, searchEnd - 8);
    let bullSweep = null;
    let bearSweep = null;
    for (let i = start; i <= searchEnd; i++) {
        const b = bars[i];
        const r = lineValAt(u1, u2, i, isLog);
        const s = lineValAt(l1, l2, i, isLog);
        if (r <= s) continue;
        // Destek altına fitille inip tekrar destek üzerinde kapanma -> Boğa likidite süpürmesi
        if (b.low < s * 0.9985 && b.close > s && Math.min(b.open, b.close) >= s * 0.996) {
            bullSweep = { dir: 'bull', idx: i, time: b.time, price: b.low };
        }
        // Direnç üstüne fitille çıkıp tekrar direnç altında kapanma -> Ayı likidite süpürmesi
        if (b.high > r * 1.0015 && b.close < r && Math.max(b.open, b.close) <= r * 1.004) {
            bearSweep = { dir: 'bear', idx: i, time: b.time, price: b.high };
        }
    }
    if (preferredDir === 'bull') return bullSweep;
    if (preferredDir === 'bear') return bearSweep;
    if (bullSweep && bearSweep) return bullSweep.idx >= bearSweep.idx ? bullSweep : bearSweep;
    return bullSweep || bearSweep || null;
}

/**
 * ADX Rejim + Likidite Süpürme + CLV/RVOL + POC/VWAP + OBV + Backtest +
 * Minervini Trend Şablonu/VCP (A) + Piyasa Yapısı (B) + Göreceli Güç RS (D) +
 * EMA50/200 Aşırı Uzama & Kırılım Sonrası Ters Mum Alarmı
 */
export function calcSignalQualityModifiers({
    pat,
    dir,
    adxLast,
    pocVwapAlign = null,
    obvData = null,
    btFeedback = null,
    trendVcp = null,
    marketStructure = null,
    relStrength = null,
    emaStretch = null,
    chopProfile = null,
    postBreakoutCandleWarning = false,
    components = null
}) {
    // Ablasyon ölçümü için bileşen anahtarları: verilmezse (null) tüm bileşenler açıktır ve davranış birebir aynıdır.
    // Kapalı bir bileşen yalnızca puan katkısını sıfırlar; bayraklar (güvenlik tavanlarını besleyen) değişmez.
    const on = key => !components || components[key] !== false;
    if (!pat || !dir) {
        return {
            regimeMod: 0,
            qualityMod: 0,
            pocVwapMod: 0,
            obvMod: 0,
            btMod: 0,
            trendVcpMod: 0,
            vcpMod: 0,
            structureMod: 0,
            rsMod: 0,
            emaMod: 0,
            trendBudgetMod: 0,
            totalMod: 0,
            isChoppyMarket: false,
            isMeanRevertingChop: false,
            isLowEfficiencyChop: false,
            chopShieldTriggered: false,
            isLowVolBreakout: false,
            isExhaustionBreakout: false,
            isBreakawayGapEp: false,
            isOverextended: false,
            ema50Against: false,
            needsStructureConfirm: false,
            postBreakoutCandleWarning: false,
            regimeAligned: false,
            pocWallBlocked: false,
            vwapAligned: false,
            vwapAgainst: false,
            obvAligned: false,
            obvOpposed: false,
            btStatus: 'neutral',
            btLabel: '',
            trendAligned: false,
            fallingKnife: false,
            vcpConfirmed: false,
            structureAligned: false,
            structureOpposed: false,
            structureEventLabel: '',
            rsLeader: false,
            rsLaggard: false
        };
    }

    const isReversalOrRange = Boolean(
        (pat.chartShape && pat.chartShape.kind === 'reversal') ||
        pat.conceptKey === 'horiz_channel' ||
        pat.conceptKey === 'asc_channel' ||
        pat.conceptKey === 'desc_channel'
    );

    let regimeMod = 0;
    let isChoppyMarket = false;
    let regimeAligned = false;

    if (on('adx') && adxLast && Number.isFinite(adxLast.adx)) {
        if (!isReversalOrRange) {
            if (adxLast.adx >= 25 && adxLast.dir === dir) {
                regimeMod = 6;
                regimeAligned = true;
            } else if (adxLast.adx < 20) {
                regimeMod = -8;
                isChoppyMarket = true;
            }
        } else if (adxLast.adx >= 20 && adxLast.dir === dir) {
            regimeMod = 4;
            regimeAligned = true;
        }
    }

    // Yatay / Testere Kalkanı (Varyans Oranı + Kaufman Verimlilik Oranı + ADX)
    // Güçlü kurumsal hacimli kırılımlara çıkış izni verir (aşırı testere hariç)
    const hasStrongBo = Boolean(pat.isStrongBreakoutClose);
    const isMeanRevertingChop = Boolean(chopProfile && chopProfile.ready && chopProfile.isMeanReverting);
    const isLowEfficiencyChop = Boolean(
        chopProfile &&
        chopProfile.ready &&
        Number.isFinite(chopProfile.er) &&
        chopProfile.er < 0.16 &&
        adxLast &&
        Number.isFinite(adxLast.adx) &&
        adxLast.adx < 22
    );
    const isExtremeWhipsaw = Boolean(
        chopProfile &&
        chopProfile.ready &&
        Number.isFinite(chopProfile.vr) &&
        chopProfile.vr <= 0.72 &&
        adxLast &&
        Number.isFinite(adxLast.adx) &&
        adxLast.adx < 22
    );
    const chopShieldTriggered = Boolean(
        isExtremeWhipsaw ||
        (!hasStrongBo && (isMeanRevertingChop || isLowEfficiencyChop))
    );
    // Not: Kalkan skoru 66 ile sınırlar (applySignalSafetyCaps); ayrı −6 puan cezası 70+ eşiğinde hiçbir kararı
    // değiştirmediği için (1D ablasyon, 518 hisse) kaldırıldı.
    if (chopShieldTriggered) {
        isChoppyMarket = true;
    }

    let qualityMod = 0;
    let isLowVolBreakout = false;
    const isExhaustionBreakout = Boolean(pat.isExhaustionBreakout);
    const isBreakawayGapEp = Boolean(pat.isBreakawayGapEp);

    if (on('liquiditySweep') && pat.liquiditySweep && pat.liquiditySweep.dir === dir) {
        qualityMod += 6;
    }
    if (pat.breakoutIdx !== null) {
        const clvRvolOn = on('clvRvol');
        if (pat.isStrongBreakoutClose) {
            if (clvRvolOn) qualityMod += 6;
        } else if (pat.isWeakCloseTrap) {
            if (clvRvolOn) qualityMod -= 8;
        } else if (pat.rvol > 0 && pat.rvol < 1.05) {
            if (clvRvolOn) qualityMod -= pat.rvol < 0.75 ? 7 : pat.rvol < 0.90 ? 5 : 3;
            isLowVolBreakout = true;
        }
    }
    // Not: Tükeniş kırılımı ("Geç giriş" durumu + 64 tavanı) ve kırılım sonrası ters mum (60 tavanı) zaten
    // sinyali 70+ eşiğinin altında tutar; ek −8 puan cezaları hiçbir kararı değiştirmediği için kaldırıldı.

    // POC Hacim Duvarı & Kurumsal VWAP Uyumu
    const pocWallBlocked = Boolean(pocVwapAlign && pocVwapAlign.pocWallBlocked);
    const vwapAligned = Boolean(pocVwapAlign && pocVwapAlign.vwapAligned);
    const vwapAgainst = Boolean(pocVwapAlign && pocVwapAlign.vwapAgainst);
    const pocVwapMod = on('pocVwap') && pocVwapAlign && Number.isFinite(pocVwapAlign.mod) ? pocVwapAlign.mod : 0;

    // OBV Gizli Birikim / Dağıtım Uyumsuzluğu
    let obvMod = 0;
    let obvAligned = false;
    let obvOpposed = false;
    if (on('obv') && obvData && obvData.hasVolume) {
        const sameDiv = dir === 'bull' ? obvData.bullDiv : obvData.bearDiv;
        const oppDiv = dir === 'bull' ? obvData.bearDiv : obvData.bullDiv;
        if (sameDiv && !oppDiv) {
            obvMod = 5;
            obvAligned = true;
        } else if (oppDiv && !sameDiv) {
            obvMod = -5;
            obvOpposed = true;
        }
    }

    // Sembole / Formasyona Özel Adaptive Backtest Geri Beslemesi
    // Geçmiş test geri bildirimi yalnızca bilgi rozeti olarak taşınır; skora katkısı (±4) 1D ablasyonda hiçbir
    // kararı değiştirmediği için kaldırıldı (btMod her zaman 0).
    const btMod = 0;
    const btStatus = (btFeedback && btFeedback.status) || 'neutral';
    const btLabel = (btFeedback && btFeedback.label) || '';

    // A) Minervini Trend Şablonu & VCP Daralma (çifte oynaklık daralması şişmesini önle)
    let trendStageMod = 0;
    let vcpMod = 0;
    let trendAligned = false;
    let fallingKnife = false;
    let vcpConfirmed = false;
    const patAlreadyHasContractionBonus = Boolean((pat.volContractPct > 10) || pat.isSqueeze);
    if (trendVcp) {
        if ((dir === 'bull' && trendVcp.stage === 'STAGE2_BULL') || (dir === 'bear' && trendVcp.stage === 'STAGE4_BEAR')) {
            trendStageMod += 5;
            trendAligned = true;
        } else if ((dir === 'bull' && trendVcp.stage === 'STAGE4_BEAR') || (dir === 'bear' && trendVcp.stage === 'STAGE2_BULL')) {
            trendStageMod -= 7;
            fallingKnife = true;
        }
        if (trendVcp.isVcp) {
            vcpConfirmed = true;
            // Formasyon zaten squeeze/daralma bonusu almamışsa en fazla +4 ekle
            vcpMod = patAlreadyHasContractionBonus ? 0 : 4;
        }
    }
    if (!on('trendVcp')) {
        trendStageMod = 0;
        vcpMod = 0;
    }
    const trendVcpMod = trendStageMod + vcpMod;

    // EMA50/200 Ana Trend & Aşırı Uzama (Parabolik Tükeniş) Kontrolü
    let emaTrendMod = 0;
    let emaStretchMod = 0;
    let isOverextended = false;
    const ema50Against = Boolean(emaStretch && emaStretch.against50);
    if (emaStretch) {
        if (emaStretch.overextended) {
            emaStretchMod = -7;
            isOverextended = true;
        } else if (emaStretch.aligned50 && emaStretch.aligned200) {
            emaTrendMod = 3;
        } else if (emaStretch.againstBoth) {
            emaTrendMod = -5;
        }
    }
    if (!on('ema')) {
        emaTrendMod = 0;
        emaStretchMod = 0;
    }
    const emaMod = emaTrendMod + emaStretchMod;

    // B) Gerçek Piyasa Yapısı (BOS / CHoCH)
    let structureMod = 0;
    let structureAligned = false;
    let structureOpposed = false;
    let structureEventLabel = '';
    const structureEvaluated = Boolean(marketStructure && marketStructure.label && marketStructure.label !== 'Yetersiz Veri');
    if (marketStructure && marketStructure.event && marketStructure.eventDir) {
        structureEventLabel = `${marketStructure.eventDir === 'bull' ? 'Boğa' : 'Ayı'} ${marketStructure.event}`;
        if (marketStructure.eventDir === dir) {
            structureMod = 5;
            structureAligned = true;
        } else {
            structureMod = -6;
            structureOpposed = true;
        }
        if (!on('structure')) structureMod = 0;
    }
    const isReversalOnly = Boolean(pat.chartShape && pat.chartShape.kind === 'reversal');
    const needsStructureConfirm = Boolean(
        pat.breakoutIdx !== null &&
        !isReversalOnly &&
        structureEvaluated &&
        !structureAligned &&
        !hasStrongBo
    );

    // D) William O'Neil / Mansfield Göreceli Güç (RS)
    let rsMod = 0;
    let rsLeader = false;
    let rsLaggard = false;
    if (relStrength && relStrength.status) {
        if (relStrength.status === 'LEADER') {
            rsLeader = true;
            rsMod = dir === 'bull' ? 5 : -5;
        } else if (relStrength.status === 'LAGGARD') {
            rsLaggard = true;
            rsMod = dir === 'bull' ? -5 : 4;
        }
        if (!on('rs')) rsMod = 0;
    }

    // Trend Rejimi Bütçesi: Trend yönünü tekrar tekrar puanlayan 6 bileşeni [-10, +10] aralığına sıkıştır
    const vwapTrendPart = on('pocVwap') ? (vwapAligned ? 4 : (vwapAgainst ? -4 : 0)) : 0;
    const pocNonVwapMod = pocVwapMod - vwapTrendPart;
    const rawTrendBudget = regimeMod + trendStageMod + emaTrendMod + structureMod + vwapTrendPart + rsMod;
    const trendBudgetMod = on('trendBudget') ? Math.max(-10, Math.min(10, rawTrendBudget)) : rawTrendBudget;

    return {
        regimeMod,
        qualityMod,
        pocVwapMod,
        obvMod,
        btMod,
        trendVcpMod,
        vcpMod,
        structureMod,
        rsMod,
        emaMod,
        trendBudgetMod,
        totalMod: trendBudgetMod + qualityMod + pocNonVwapMod + obvMod + btMod + vcpMod + emaStretchMod,
        isChoppyMarket,
        isMeanRevertingChop,
        isLowEfficiencyChop,
        chopShieldTriggered,
        isLowVolBreakout,
        isExhaustionBreakout,
        isBreakawayGapEp,
        isOverextended,
        ema50Against,
        needsStructureConfirm,
        postBreakoutCandleWarning: Boolean(postBreakoutCandleWarning),
        regimeAligned,
        pocWallBlocked,
        vwapAligned,
        vwapAgainst,
        obvAligned,
        obvOpposed,
        btStatus,
        btLabel,
        trendAligned,
        fallingKnife,
        vcpConfirmed,
        structureAligned,
        structureOpposed,
        structureEventLabel,
        rsLeader,
        rsLaggard
    };
}

/**
 * Bayrak (Flag) ve Flama (Pennant) için formasyon öncesi sert hareket direğini (pole) kontrol eder.
 */
function detectImpulsePole(bars, patStartIdx, atrArr) {
    if (patStartIdx < 6) return null;
    const lookbackStart = Math.max(0, patStartIdx - 18);
    const endIdx = Math.max(lookbackStart + 4, patStartIdx);
    const refAtr = (atrArr && Number.isFinite(atrArr[endIdx]) && atrArr[endIdx] > 0)
        ? atrArr[endIdx]
        : (bars[endIdx].close * 0.02);

    let minLo = Infinity;
    let minIdx = lookbackStart;
    let maxHi = -Infinity;
    let maxIdx = lookbackStart;

    for (let i = lookbackStart; i <= endIdx; i++) {
        if (bars[i].low < minLo) { minLo = bars[i].low; minIdx = i; }
        if (bars[i].high > maxHi) { maxHi = bars[i].high; maxIdx = i; }
    }

    const bullMove = maxHi - minLo;
    const bullPct = minLo > 0 ? (bullMove / minLo) * 100 : 0;
    if (minIdx < maxIdx && (maxIdx - minIdx) >= 3 && (endIdx - maxIdx) <= 4) {
        if (bullPct >= 4.0 && bullMove >= refAtr * 2.5) {
            return { dir: 'bull', startIdx: minIdx, endIdx: maxIdx, height: bullMove, pct: bullPct, poleHigh: maxHi, poleLow: minLo };
        }
    }

    const bearMove = maxHi - minLo;
    const bearPct = maxHi > 0 ? (bearMove / maxHi) * 100 : 0;
    if (maxIdx < minIdx && (minIdx - maxIdx) >= 3 && (endIdx - minIdx) <= 4) {
        if (bearPct >= 4.0 && bearMove >= refAtr * 2.5) {
            return { dir: 'bear', startIdx: maxIdx, endIdx: minIdx, height: bearMove, pct: bearPct, poleHigh: maxHi, poleLow: minLo };
        }
    }

    return null;
}

function countDistinctTouches(indices, minGap = 3) {
    if (!indices.length) return 0;
    const sorted = indices.slice().sort((a, b) => a - b);
    let count = 1;
    let last = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] - last >= minGap) {
            count++;
            last = sorted[i];
        }
    }
    return count;
}

/**
 * 2 çizgili sıkışma / kanal / bayrak / flama adayını değerlendirir.
 */
export function evaluateCandidate(
    bars,
    u1,
    u2,
    l1,
    l2,
    isManual,
    atrArr,
    squeeze,
    liveLastBar,
    scaleMode = 'log',
    strictTouches = false
) {
    const n = bars.length;
    if (u2.idx <= u1.idx || l2.idx <= l1.idx) return null;
    const isLog = scaleMode === 'log';

    const startCommon = Math.max(u1.idx, l1.idx);
    const minStart = Math.min(u1.idx, l1.idx);
    const endLine = Math.max(u2.idx, l2.idx);
    const totalSpan = Math.max(1, endLine - minStart);
    const overlapSpan = endLine - startCommon;
    const overlapRatio = overlapSpan / totalSpan;

    if (!isManual) {
        if (overlapRatio < 0.50) return null;
        if (endLine < n - 30) return null;
        if ((n - 1 - minStart) < 12) return null;
    }

    const initRes = lineValAt(u1, u2, startCommon, isLog);
    const initSup = lineValAt(l1, l2, startCommon, isLog);
    if (initRes <= initSup * 1.004) return null;
    const initH = initRes - initSup;

    // Kırılım arama (son 8 bar — ATR'ye uyarlı gürültü filtresiyle)
    let breakoutDir = null;
    let breakoutIdx = null;
    let failedBreakout = false;
    const searchFrom = Math.max(endLine, n - 8);
    for (let i = searchFrom; i < n; i++) {
        const r = lineValAt(u1, u2, i, isLog);
        const s = lineValAt(l1, l2, i, isLog);
        if (r <= s) break;
        const atrAtI = (atrArr && Number.isFinite(atrArr[i]) && atrArr[i] > 0) ? atrArr[i] : null;
        const clrR = getBreakoutClearance(r, atrAtI);
        const clrS = getBreakoutClearance(s, atrAtI);
        if (bars[i].close > r + clrR) {
            breakoutDir = 'bull';
            breakoutIdx = i;
            break;
        }
        if (bars[i].close < s - clrS) {
            breakoutDir = 'bear';
            breakoutIdx = i;
            break;
        }
    }

    // Düzeltme 5: Sahte Kırılım (İçeri Geri Dönüş / Failed Breakout) Koruması
    const curRes = lineValAt(u1, u2, n - 1, isLog);
    const curSup = lineValAt(l1, l2, n - 1, isLog);
    // A3: kapanmamış (canlı) son mum bu kesin karara girmez; yalnız canlı mumun içeri sarkması uyarı olarak işaretlenir
    let liveSlipWarning = false;
    const lastClosedIdx = liveLastBar ? n - 2 : n - 1;
    if (breakoutIdx !== null && liveLastBar && breakoutIdx < n - 1) {
        const lc = bars[n - 1].close;
        const tolR = Math.max(curRes * 0.004, 0);
        const tolS = Math.max(curSup * 0.004, 0);
        liveSlipWarning = (breakoutDir === 'bull' && lc < curRes - tolR) || (breakoutDir === 'bear' && lc > curSup + tolS);
    }
    if (breakoutIdx !== null && breakoutIdx < lastClosedIdx) {
        const lastC = bars[lastClosedIdx].close;
        const lastAtrVal = (atrArr && Number.isFinite(atrArr[lastClosedIdx]) && atrArr[lastClosedIdx] > 0) ? atrArr[lastClosedIdx] : null;
        const resAtLast = lineValAt(u1, u2, lastClosedIdx, isLog);
        const supAtLast = lineValAt(l1, l2, lastClosedIdx, isLog);
        const slipTolR = Math.max(resAtLast * 0.004, lastAtrVal ? lastAtrVal * 0.20 : 0);
        const slipTolS = Math.max(supAtLast * 0.004, lastAtrVal ? lastAtrVal * 0.20 : 0);
        let deepInsideCount = 0;
        for (let k = breakoutIdx + 1; k <= lastClosedIdx; k++) {
            const rk = lineValAt(u1, u2, k, isLog);
            const sk = lineValAt(l1, l2, k, isLog);
            if (breakoutDir === 'bull' && bars[k].close < rk - slipTolR) deepInsideCount++;
            else if (breakoutDir === 'bear' && bars[k].close > sk + slipTolS) deepInsideCount++;
        }
        const slippedBack =
            (breakoutDir === 'bull' && lastC < resAtLast - slipTolR) ||
            (breakoutDir === 'bear' && lastC > supAtLast + slipTolS) ||
            deepInsideCount >= 2;
        if (slippedBack) {
            if (!isManual) return null;
            failedBreakout = true;
            breakoutDir = null;
            breakoutIdx = null;
        }
    }

    // Apex (Kesişim) Koruması — Logaritmik / Lineer Ölçekle Tutarlı
    const checkEnd = breakoutIdx !== null ? breakoutIdx - 1 : n - 1;
    const preIdx = Math.max(startCommon, checkEnd);
    const preRes = lineValAt(u1, u2, preIdx, isLog);
    const preSup = lineValAt(l1, l2, preIdx, isLog);

    const initVisualH = isLog
        ? Math.log(Math.max(initRes, 1e-9) / Math.max(initSup, 1e-9))
        : (initRes - initSup);
    const preVisualH = isLog
        ? Math.log(Math.max(preRes, 1e-9) / Math.max(preSup, 1e-9))
        : (preRes - preSup);

    if (!isManual) {
        if (preRes <= preSup || preVisualH < initVisualH * 0.12) return null;
        if (breakoutIdx === null && curRes <= curSup) return null;
    }

    // Tam Aralık Gövde İhlali & Fitil Toleransı (U1'den / L1'den checkEnd'e)
    let bodyBreach = 0;
    let wickBreach = 0;
    const rawUTouches = [u1.idx, u2.idx];
    const rawLTouches = [l1.idx, l2.idx];
    const wickTol = 0.045;
    const touchTol = 0.035;

    for (let i = u1.idx; i <= checkEnd; i++) {
        const r = lineValAt(u1, u2, i, isLog);
        const s = lineValAt(l1, l2, i, isLog);
        const locH = Math.max(r - s, initH * 0.25);
        const bodyHi = Math.max(bars[i].open, bars[i].close);
        if (bodyHi > r + locH * 0.008) bodyBreach++;
        else if (bars[i].high > r + locH * wickTol) wickBreach++;
        if (Math.abs(bars[i].high - r) <= locH * touchTol) rawUTouches.push(i);
    }

    for (let i = l1.idx; i <= checkEnd; i++) {
        const r = lineValAt(u1, u2, i, isLog);
        const s = lineValAt(l1, l2, i, isLog);
        const locH = Math.max(r - s, initH * 0.25);
        const bodyLo = Math.min(bars[i].open, bars[i].close);
        if (bodyLo < s - locH * 0.008) bodyBreach++;
        else if (bars[i].low < s - locH * wickTol) wickBreach++;
        if (Math.abs(bars[i].low - s) <= locH * touchTol) rawLTouches.push(i);
    }

    const upperTouch = Math.max(2, countDistinctTouches(rawUTouches, 3));
    const lowerTouch = Math.max(2, countDistinctTouches(rawLTouches, 3));

    if (!isManual) {
        if (bodyBreach > 0) return null;
        if (wickBreach > 2) return null;
        if (strictTouches && (upperTouch + lowerTouch) < 5) return null;

        // Düzeltme 2: Havada Kalan Çizgiler & Dengesiz Temas Yayılımı Koruması
        const activeSpan = Math.max(1, checkEnd - startCommon);
        const firstUTouch = Math.min(...rawUTouches);
        const lastUTouch = Math.max(...rawUTouches);
        const firstLTouch = Math.min(...rawLTouches);
        const lastLTouch = Math.max(...rawLTouches);

        // Her iki çizginin son teması formasyonun son %62'lik kısmında tamamen kaybolmamış olmalı
        if (activeSpan >= 16) {
            if ((checkEnd - lastUTouch) / activeSpan > 0.62) return null;
            if ((checkEnd - lastLTouch) / activeSpan > 0.62) return null;
        }
        // Bir çizginin temasları yalnızca en başa sıkışıp kalan sürede havada kalmamalı
        if (activeSpan >= 20) {
            if ((lastUTouch - firstUTouch) / activeSpan < 0.25) return null;
            if ((lastLTouch - firstLTouch) / activeSpan < 0.25) return null;
        }
        // Boş / Tek Kenara Yaslı Kanal Koruması: fiyat iki kenar arasında gerçekten salınım yapmalı
        if (activeSpan >= 16) {
            let upZoneBars = 0;
            let loZoneBars = 0;
            let spanCnt = 0;
            for (let i = startCommon; i <= checkEnd; i++) {
                const r = lineValAt(u1, u2, i, isLog);
                const s = lineValAt(l1, l2, i, isLog);
                const mid = (r + s) * 0.5;
                if (bars[i].high >= mid) upZoneBars++;
                if (bars[i].low <= mid) loZoneBars++;
                spanCnt++;
            }
            if (spanCnt >= 16 && (upZoneBars / spanCnt < 0.15 || loZoneBars / spanCnt < 0.15)) {
                return null;
            }
        }
    }

    // Düzeltme 1: Ölçeğe Tutarlı Eğimler, Gerçek Daralma ve Formasyon Sınıflandırması (12 iki-çizgili yapı)
    const uPct = isLog
        ? Math.log(Math.max(preRes, 1e-9) / Math.max(initRes, 1e-9)) * 100
        : ((preRes - initRes) / Math.max(initRes, 1e-9)) * 100;
    const lPct = isLog
        ? Math.log(Math.max(preSup, 1e-9) / Math.max(initSup, 1e-9)) * 100
        : ((preSup - initSup) / Math.max(initSup, 1e-9)) * 100;
    const flat = 1.6;
    const widthRatio = preVisualH / Math.max(initVisualH, 1e-9);
    const converging = widthRatio < 0.88;
    const parallel = widthRatio >= 0.84 && widthRatio <= 1.22 && Math.abs(uPct - lPct) <= Math.max(3.5, Math.abs(uPct) * 0.35);
    const formDuration = checkEnd - minStart;
    const pole = !isManual ? detectImpulsePole(bars, minStart, atrArr) : null;

    // Bayrak / Flama Geri Çekilme & Yön Tutarlılığı Kuralı (Bulkowski / Minervini):
    // Bayrak içi geri çekilme <= %50 olmalı VE direğe ters kırılan bayrak, bayrak olarak sayılmamalı
    let flagValidBull = false;
    let flagValidBear = false;
    if (pole && pole.height > 0) {
        let segLo = Infinity;
        let segHi = -Infinity;
        for (let i = minStart; i <= checkEnd; i++) {
            if (bars[i].low < segLo) segLo = bars[i].low;
            if (bars[i].high > segHi) segHi = bars[i].high;
        }
        if (pole.dir === 'bull') {
            const retr = (pole.poleHigh - segLo) / pole.height;
            flagValidBull = retr >= 0 && retr <= 0.50 && breakoutDir !== 'bear';
        } else if (pole.dir === 'bear') {
            const retr = (segHi - pole.poleLow) / pole.height;
            flagValidBear = retr >= 0 && retr <= 0.50 && breakoutDir !== 'bull';
        }
    }

    let name = 'Simetrik Üçgen';
    let bias = 'NÖTR';
    let conceptKey = 'sym_triangle';
    let effInitRes = initRes;
    let effInitSup = initSup;

    if (Math.abs(uPct) <= flat && lPct > flat) {
        name = 'Yükselen Üçgen';
        bias = 'BOĞA';
        conceptKey = 'asc_triangle';
    } else if (uPct < -flat && Math.abs(lPct) <= flat) {
        name = 'Alçalan Üçgen';
        bias = 'AYI';
        conceptKey = 'desc_triangle';
    } else if (uPct < -flat && lPct < -flat && parallel) {
        if (flagValidBull && formDuration <= 32) {
            name = 'Boğa Bayrağı';
            bias = 'BOĞA';
            conceptKey = 'bull_flag';
            // Bayrak hedef yüksekliğini direk katkısıyla makul ölçekle (maks 2.2x kanal yüksekliği)
            const targetH = Math.min(pole.height * 0.85, initH * 2.2);
            if (targetH > initH) effInitRes = initSup + targetH;
        } else {
            name = 'Alçalan Kanal';
            bias = 'NÖTR';
            conceptKey = 'desc_channel';
        }
    } else if (uPct > flat && lPct > flat && parallel) {
        if (flagValidBear && formDuration <= 32) {
            name = 'Ayı Bayrağı';
            bias = 'AYI';
            conceptKey = 'bear_flag';
            const targetH = Math.min(pole.height * 0.85, initH * 2.2);
            if (targetH > initH) effInitRes = initSup + targetH;
        } else {
            name = 'Yükselen Kanal';
            bias = 'NÖTR';
            conceptKey = 'asc_channel';
        }
    } else if (uPct < -flat && lPct < -flat && converging && (lPct - uPct) > 0.8) {
        // Alçalan Takoz: üst çizgi alt çizgiden gerçekten daha dik inmeli ve iki çizgi daralmalı
        if (flagValidBull && formDuration <= 28) {
            name = 'Boğa Bayrağı';
            bias = 'BOĞA';
            conceptKey = 'bull_flag';
            const targetH = Math.min(pole.height * 0.85, initH * 2.2);
            if (targetH > initH) effInitRes = initSup + targetH;
        } else {
            name = 'Alçalan Takoz';
            bias = 'BOĞA';
            conceptKey = 'falling_wedge';
        }
    } else if (uPct > flat && lPct > flat && converging && (lPct - uPct) > 0.8) {
        // Yükselen Takoz: alt çizgi üst çizgiden gerçekten daha dik çıkmalı ve iki çizgi daralmalı
        if (flagValidBear && formDuration <= 28) {
            name = 'Ayı Bayrağı';
            bias = 'AYI';
            conceptKey = 'bear_flag';
            const targetH = Math.min(pole.height * 0.85, initH * 2.2);
            if (targetH > initH) effInitRes = initSup + targetH;
        } else {
            name = 'Yükselen Takoz';
            bias = 'AYI';
            conceptKey = 'rising_wedge';
        }
    } else if (Math.abs(uPct) <= flat * 1.4 && Math.abs(lPct) <= flat * 1.4) {
        name = 'Yatay Kanal';
        bias = 'NÖTR';
        conceptKey = 'horiz_channel';
    } else if (uPct < -flat && lPct > flat) {
        if (flagValidBull && formDuration <= 28) {
            name = 'Boğa Flaması';
            bias = 'BOĞA';
            conceptKey = 'bull_pennant';
            const targetH = Math.min(pole.height * 0.85, initH * 2.2);
            if (targetH > initH) effInitRes = initSup + targetH;
        } else if (flagValidBear && formDuration <= 28) {
            name = 'Ayı Flaması';
            bias = 'AYI';
            conceptKey = 'bear_pennant';
            const targetH = Math.min(pole.height * 0.85, initH * 2.2);
            if (targetH > initH) effInitRes = initSup + targetH;
        } else {
            name = 'Simetrik Üçgen';
            bias = 'NÖTR';
            conceptKey = 'sym_triangle';
        }
    } else if (uPct > flat && lPct < -flat && widthRatio > 1.12 && widthRatio <= 3.4) {
        name = 'Genişleyen Takoz (Megafon)';
        bias = 'NÖTR';
        conceptKey = 'broadening_wedge';
    } else if (!isManual) {
        return null;
    }

    // Üçgen Tepe (Apex) Sıkışma Zamanlaması (kalite puanında kullanılır). Not: "%92+ uca yapışmış" eleme kontrolü
    // kaldırıldı — daralma %88'i geçen adaylar yukarıda zaten eleniyor, kontrol hiç çalışmıyordu (ölü kod).
    const isTriangle = conceptKey === 'asc_triangle' || conceptKey === 'desc_triangle' || conceptKey === 'sym_triangle';
    const apexProgress = 1 - widthRatio;

    // Hacim Daralması
    const midIdx = Math.floor((startCommon + checkEnd) / 2);
    let volFirst = 0;
    let volSecond = 0;
    let c1 = 0;
    let c2 = 0;
    for (let i = startCommon; i <= checkEnd; i++) {
        if (i <= midIdx) {
            volFirst += bars[i].volume;
            c1++;
        } else {
            volSecond += bars[i].volume;
            c2++;
        }
    }
    const vAvg1 = c1 ? volFirst / c1 : 0;
    const vAvg2 = c2 ? volSecond / c2 : 0;
    const volContractPct = vAvg1 > 0 ? Math.round(((vAvg1 - vAvg2) / vAvg1) * 100) : 0;

    // Paket 1: Kapanmamış Mum Koruması, ATR Kırılım Gücü, Tükeniş Kırılımı (EP İstisnası) & Retest Onayı
    const boQual = analyzeBreakoutQuality(bars, breakoutIdx, breakoutDir);
    const isPreliminaryBreakout = Boolean(liveLastBar && breakoutIdx === n - 1);
    let breakoutAtrRatio = 0;
    let isWeakBreakout = false;
    let isExhaustionBreakout = false;
    let isBreakawayGapEp = false;
    let retestConfirmed = false;
    let retestIdx = null;

    if (breakoutIdx !== null) {
        const bb = bars[breakoutIdx];
        const atrV = (atrArr && atrArr[breakoutIdx]) || (bb.close * 0.02);
        breakoutAtrRatio = atrV > 0 ? Math.abs(bb.close - bb.open) / atrV : 1;
        if (breakoutAtrRatio < 0.35) isWeakBreakout = true;

        const boLineVal = breakoutDir === 'bull'
            ? lineValAt(u1, u2, breakoutIdx, isLog)
            : lineValAt(l1, l2, breakoutIdx, isLog);
        const boRange = bb.high - bb.low;
        const boClearDist = breakoutDir === 'bull' ? (bb.close - boLineVal) : (boLineVal - bb.close);
        if (atrV > 0 && boRange >= atrV * 2.6 && boClearDist >= atrV * 1.6) {
            const epClvOk = Number.isFinite(boQual.clv) && boQual.clv >= 0.72;
            const epRvolOk = Number.isFinite(boQual.rvol) && boQual.rvol >= 2.0;
            let preTightBase = Boolean((squeeze && squeeze.isSqueeze) || volContractPct >= 10);
            if (!preTightBase && breakoutIdx >= 5) {
                const winStart = Math.max(0, breakoutIdx - 10);
                let hi10 = -Infinity, lo10 = Infinity, sumR10 = 0, cnt10 = 0;
                for (let k = winStart; k < breakoutIdx; k++) {
                    if (bars[k].high > hi10) hi10 = bars[k].high;
                    if (bars[k].low < lo10) lo10 = bars[k].low;
                    sumR10 += (bars[k].high - bars[k].low);
                    cnt10++;
                }
                const avgR10 = cnt10 > 0 ? sumR10 / cnt10 : atrV;
                const refC = bars[breakoutIdx - 1].close || bb.open || 1;
                const baseSpreadPct = (hi10 - lo10) / refC;
                if (avgR10 <= atrV * 1.15 || baseSpreadPct <= 0.12) preTightBase = true;
            }
            if (epClvOk && epRvolOk && preTightBase) {
                isBreakawayGapEp = true;
            } else {
                isExhaustionBreakout = true;
            }
        }

        // Retest: kırılımdan 1–6 bar sonra kırılan çizgiye geri dönüp çizgi üzerinde tutunma
        if (breakoutIdx < n - 1) {
            for (let r = breakoutIdx + 1; r < Math.min(n, breakoutIdx + 7); r++) {
                const rb = bars[r];
                const rLine = lineValAt(u1, u2, r, isLog);
                const sLine = lineValAt(l1, l2, r, isLog);
                if (breakoutDir === 'bull' && rb.low <= rLine * 1.008 && rb.close > rLine) {
                    retestConfirmed = true;
                    retestIdx = r;
                    break;
                }
                if (breakoutDir === 'bear' && rb.high >= sLine * 0.992 && rb.close < sLine) {
                    retestConfirmed = true;
                    retestIdx = r;
                    break;
                }
            }
        }
    }

    const sweepEnd = breakoutIdx !== null ? breakoutIdx - 1 : n - 1;
    const liquiditySweep = detectLiquiditySweep(
        bars,
        u1,
        u2,
        l1,
        l2,
        startCommon,
        sweepEnd,
        isLog,
        breakoutDir
    );

    // Kalite Puanı (0–100) ve Formasyon Skoru (0–35)
    let quality = 46;
    quality += Math.min(20, Math.round((overlapRatio - 0.45) * 40));
    quality += Math.min(18, (Math.min(upperTouch, 4) + Math.min(lowerTouch, 4)) * 2.5);
    if (volContractPct > 10) quality += 8;
    if (squeeze && squeeze.isSqueeze) quality += 8;
    if (retestConfirmed) quality += 8;
    if (liquiditySweep) quality += 6;
    if (boQual.isStrongBreakoutClose) quality += 5;
    if (conceptKey === 'bull_flag' || conceptKey === 'bear_flag' || conceptKey === 'bull_pennant' || conceptKey === 'bear_pennant') {
        quality += 4;
    }
    if (isTriangle) {
        if (apexProgress >= 0.35 && apexProgress <= 0.78) quality += 5;
        else if (apexProgress > 0.85) quality -= 10;
    }
    if (conceptKey === 'broadening_wedge') {
        if ((upperTouch + lowerTouch) >= 5) quality += 6;
        else quality -= 10;
    }
    // Takozlarda doğal yöne ters kırılımlara temkin cezası (hacimli güçlü kırılım hariç)
    const counterBiasWedge =
        (conceptKey === 'falling_wedge' && breakoutDir === 'bear') ||
        (conceptKey === 'rising_wedge' && breakoutDir === 'bull');
    if (counterBiasWedge && !boQual.isStrongBreakoutClose) {
        quality -= 6;
    }
    quality -= wickBreach * 5;
    quality -= bodyBreach * 14;
    if (isWeakBreakout) quality -= 10;
    if (boQual.isWeakCloseTrap) quality -= 10;
    if (isExhaustionBreakout) quality -= 8;
    quality = Math.max(15, Math.min(98, Math.round(quality)));

    let score = Math.round((quality / 100) * 35);
    if (breakoutDir && !isWeakBreakout && !boQual.isWeakCloseTrap && !isExhaustionBreakout) score = Math.min(35, score + 3);

    return {
        name,
        bias,
        conceptKey,
        u1,
        u2,
        l1,
        l2,
        startCommon,
        initRes: effInitRes,
        initSup: effInitSup,
        curRes,
        curSup,
        overlapPct: Math.round(overlapRatio * 100),
        upperTouch,
        lowerTouch,
        bodyBreach,
        wickBreach,
        volContractPct,
        breakoutDir,
        breakoutIdx,
        failedBreakout,
        liveSlipWarning,
        isPreliminaryBreakout,
        breakoutAtrRatio,
        isWeakBreakout,
        isExhaustionBreakout,
        isBreakawayGapEp,
        isSqueeze: Boolean(squeeze && squeeze.isSqueeze),
        clv: boQual.clv,
        rvol: boQual.rvol,
        isStrongBreakoutClose: boQual.isStrongBreakoutClose,
        isWeakCloseTrap: boQual.isWeakCloseTrap,
        liquiditySweep,
        retestConfirmed,
        retestIdx,
        quality,
        score,
        barCount: n - minStart,
        chartShape: pole && (conceptKey === 'bull_flag' || conceptKey === 'bear_flag' || conceptKey === 'bull_pennant' || conceptKey === 'bear_pennant')
            ? {
                kind: 'flagpole',
                polePoints: [
                    { time: bars[pole.startIdx].time, value: pole.dir === 'bull' ? bars[pole.startIdx].low : bars[pole.startIdx].high },
                    { time: bars[pole.endIdx].time, value: pole.dir === 'bull' ? bars[pole.endIdx].high : bars[pole.endIdx].low }
                ],
                dir: pole.dir
            }
            : null
    };
}

/**
 * Boyun çizgili dönüş formasyonu adayını (OBO, TOBO, İkili Tepe/Dip, Fincan & Kulp) ortak veri yapısına dönüştürür.
 * Düzeltme 1 ve Düzeltme 2 ile 1:1 uyumlu: kırılan boyun çizgisi u1/u2 (BOĞA) veya l1/l2 (AYI) olarak tanımlanır.
 */
function buildReversalCandidate({
    bars,
    name,
    bias,
    conceptKey,
    dir,
    u1,
    u2,
    l1,
    l2,
    initRes,
    initSup,
    searchStartIdx,
    startIdx,
    contour,
    markers,
    atrArr,
    squeeze,
    liveLastBar,
    scaleMode,
    symmetryBonus = 0,
    touchCount = 3,
    invalidationLevel = null
}) {
    const n = bars.length;
    const isLog = scaleMode === 'log';

    // B1: Son tepe/dip (sağ omuz) sonrasından bugüne baş (en uç tepe/dip) ötesinde kapanış formasyonu bozar
    if (Number.isFinite(invalidationLevel)) {
        for (let k = Math.max(0, searchStartIdx); k < n; k++) {
            if (dir === 'bull' ? bars[k].close < invalidationLevel * 0.995 : bars[k].close > invalidationLevel * 1.005) return null;
        }
    }

    const curRes = lineValAt(u1, u2, n - 1, isLog);
    const curSup = lineValAt(l1, l2, n - 1, isLog);
    const patHeight = Math.max(initRes - initSup, 1e-9);

    // Düzeltme 6: Dönüş formasyonlarında öncül trend şartı
    // (OBO/İkili-Üçlü Tepe öncesinde yükseliş; TOBO/İkili-Üçlü Dip öncesinde düşüş olmalı)
    const needsPriorTrend = conceptKey !== 'cup_handle' && conceptKey !== 'inv_cup_handle';
    if (needsPriorTrend) {
        if (startIdx < 6) return null;
        const lookStart = Math.max(0, startIdx - 45);
        if (dir === 'bear') {
            let priorMin = Infinity;
            for (let k = lookStart; k <= startIdx; k++) {
                if (bars[k].low < priorMin) priorMin = bars[k].low;
            }
            const priorRise = initRes - priorMin;
            if (priorRise < Math.max(patHeight * 0.55, initRes * 0.03)) return null;
        } else {
            let priorMax = -Infinity;
            for (let k = lookStart; k <= startIdx; k++) {
                if (bars[k].high > priorMax) priorMax = bars[k].high;
            }
            const priorDrop = priorMax - initSup;
            if (priorDrop < Math.max(patHeight * 0.55, initSup * 0.03)) return null;
        }
    }

    let breakoutDir = null;
    let breakoutIdx = null;
    const searchFrom = Math.max(0, searchStartIdx);

    for (let i = searchFrom; i < n; i++) {
        const atrAtI = (atrArr && Number.isFinite(atrArr[i]) && atrArr[i] > 0) ? atrArr[i] : null;
        if (dir === 'bull') {
            const neck = lineValAt(u1, u2, i, isLog);
            if (bars[i].close > neck + getBreakoutClearance(neck, atrAtI)) {
                breakoutDir = 'bull';
                breakoutIdx = i;
                break;
            }
        } else {
            const neck = lineValAt(l1, l2, i, isLog);
            if (bars[i].close < neck - getBreakoutClearance(neck, atrAtI)) {
                breakoutDir = 'bear';
                breakoutIdx = i;
                break;
            }
        }
    }

    const lastClose = bars[n - 1].close;

    // Düzeltme 5: Boyun kırılımı sonrası içeri geri dönen sahte kırılımı (fakeout) ele
    if (breakoutIdx !== null && breakoutIdx < n - 1) {
        const lastAtrVal = (atrArr && Number.isFinite(atrArr[n - 1]) && atrArr[n - 1] > 0) ? atrArr[n - 1] : null;
        const slipTol = dir === 'bull'
            ? Math.max(curRes * 0.004, lastAtrVal ? lastAtrVal * 0.20 : 0)
            : Math.max(curSup * 0.004, lastAtrVal ? lastAtrVal * 0.20 : 0);
        let deepInsideCount = 0;
        for (let k = breakoutIdx + 1; k < n; k++) {
            const neckK = dir === 'bull' ? lineValAt(u1, u2, k, isLog) : lineValAt(l1, l2, k, isLog);
            if (dir === 'bull' && bars[k].close < neckK - slipTol) deepInsideCount++;
            else if (dir === 'bear' && bars[k].close > neckK + slipTol) deepInsideCount++;
        }
        const slippedBack =
            (dir === 'bull' && lastClose < curRes - slipTol) ||
            (dir === 'bear' && lastClose > curSup + slipTol) ||
            deepInsideCount >= 2;
        if (slippedBack) return null;
    }

    // Boyun kırılımı yoksa fiyat boyun çizgisine makul mesafede olmalı (erken sahte dönüşleri önle)
    if (breakoutIdx === null) {
        const neckNow = dir === 'bull' ? curRes : curSup;
        const distToNeck = dir === 'bull' ? (neckNow - lastClose) : (lastClose - neckNow);
        if (distToNeck < -patHeight * 0.1 || distToNeck > patHeight * 0.58) return null;
    } else if (n - 1 - breakoutIdx > 8) {
        return null;
    }

    // Hacim daralması
    const endCheck = breakoutIdx !== null ? breakoutIdx - 1 : n - 1;
    const midIdx = Math.floor((startIdx + endCheck) / 2);
    let v1 = 0, v2 = 0, c1 = 0, c2 = 0;
    for (let i = startIdx; i <= endCheck; i++) {
        if (i <= midIdx) { v1 += bars[i].volume; c1++; }
        else { v2 += bars[i].volume; c2++; }
    }
    const volContractPct = (c1 && v1 > 0) ? Math.round(((v1 / c1 - (c2 ? v2 / c2 : 0)) / (v1 / c1)) * 100) : 0;

    const boQual = analyzeBreakoutQuality(bars, breakoutIdx, breakoutDir);

    // Kırılım sonrası ATR gücü, Tükeniş Kırılımı (EP İstisnası) & Retest kontrolü
    const isPreliminaryBreakout = Boolean(liveLastBar && breakoutIdx === n - 1);
    let breakoutAtrRatio = 0;
    let isWeakBreakout = false;
    let isExhaustionBreakout = false;
    let isBreakawayGapEp = false;
    let retestConfirmed = false;
    let retestIdx = null;

    if (breakoutIdx !== null) {
        const bb = bars[breakoutIdx];
        const atrV = (atrArr && atrArr[breakoutIdx]) || (bb.close * 0.02);
        breakoutAtrRatio = atrV > 0 ? Math.abs(bb.close - bb.open) / atrV : 1;
        if (breakoutAtrRatio < 0.35) isWeakBreakout = true;

        const neckAtBo = dir === 'bull' ? lineValAt(u1, u2, breakoutIdx, isLog) : lineValAt(l1, l2, breakoutIdx, isLog);
        const boRange = bb.high - bb.low;
        const boClearDist = dir === 'bull' ? (bb.close - neckAtBo) : (neckAtBo - bb.close);
        if (atrV > 0 && boRange >= atrV * 2.6 && boClearDist >= atrV * 1.6) {
            const epClvOk = Number.isFinite(boQual.clv) && boQual.clv >= 0.72;
            const epRvolOk = Number.isFinite(boQual.rvol) && boQual.rvol >= 2.0;
            let preTightBase = Boolean((squeeze && squeeze.isSqueeze) || volContractPct >= 10);
            if (!preTightBase && breakoutIdx >= 5) {
                const winStart = Math.max(0, breakoutIdx - 10);
                let hi10 = -Infinity, lo10 = Infinity, sumR10 = 0, cnt10 = 0;
                for (let k = winStart; k < breakoutIdx; k++) {
                    if (bars[k].high > hi10) hi10 = bars[k].high;
                    if (bars[k].low < lo10) lo10 = bars[k].low;
                    sumR10 += (bars[k].high - bars[k].low);
                    cnt10++;
                }
                const avgR10 = cnt10 > 0 ? sumR10 / cnt10 : atrV;
                const refC = bars[breakoutIdx - 1].close || bb.open || 1;
                const baseSpreadPct = (hi10 - lo10) / refC;
                if (avgR10 <= atrV * 1.15 || baseSpreadPct <= 0.12) preTightBase = true;
            }
            if (epClvOk && epRvolOk && preTightBase) {
                isBreakawayGapEp = true;
            } else {
                isExhaustionBreakout = true;
            }
        }

        if (breakoutIdx < n - 1) {
            for (let r = breakoutIdx + 1; r < Math.min(n, breakoutIdx + 7); r++) {
                const rb = bars[r];
                if (dir === 'bull') {
                    const neck = lineValAt(u1, u2, r, isLog);
                    if (rb.low <= neck * 1.008 && rb.close > neck) {
                        retestConfirmed = true;
                        retestIdx = r;
                        break;
                    }
                } else {
                    const neck = lineValAt(l1, l2, r, isLog);
                    if (rb.high >= neck * 0.992 && rb.close < neck) {
                        retestConfirmed = true;
                        retestIdx = r;
                        break;
                    }
                }
            }
        }
    }

    let quality = 56 + symmetryBonus;
    if (breakoutDir) quality += 10;
    if (retestConfirmed) quality += 8;
    if (squeeze && squeeze.isSqueeze) quality += 6;
    if (volContractPct > 8) quality += 5;
    if (boQual.isStrongBreakoutClose) quality += 5;
    if (isWeakBreakout) quality -= 10;
    if (boQual.isWeakCloseTrap) quality -= 10;
    if (isExhaustionBreakout) quality -= 8;
    quality = Math.max(25, Math.min(96, Math.round(quality)));

    let score = Math.round((quality / 100) * 35);
    if (breakoutDir && !isWeakBreakout && !boQual.isWeakCloseTrap && !isExhaustionBreakout) score = Math.min(35, score + 3);

    return {
        name,
        bias,
        conceptKey,
        u1,
        u2,
        l1,
        l2,
        startCommon: startIdx,
        initRes,
        initSup,
        curRes,
        curSup,
        overlapPct: 100,
        upperTouch: dir === 'bear' ? touchCount : 2,
        lowerTouch: dir === 'bull' ? touchCount : 2,
        bodyBreach: 0,
        wickBreach: 0,
        volContractPct,
        breakoutDir,
        breakoutIdx,
        isPreliminaryBreakout,
        breakoutAtrRatio,
        isWeakBreakout,
        isExhaustionBreakout,
        isBreakawayGapEp,
        isSqueeze: Boolean(squeeze && squeeze.isSqueeze),
        clv: boQual.clv,
        rvol: boQual.rvol,
        isStrongBreakoutClose: boQual.isStrongBreakoutClose,
        isWeakCloseTrap: boQual.isWeakCloseTrap,
        liquiditySweep: null,
        retestConfirmed,
        retestIdx,
        quality,
        score,
        barCount: n - startIdx,
        chartShape: {
            kind: 'reversal',
            dir,
            contour,
            markers
        }
    };
}

/**
 * Boyun çizgili klasik dönüş formasyonlarını tarar:
 * - Omuz Baş Omuz (OBO / H&S)
 * - Ters Omuz Baş Omuz (TOBO / Inverse H&S)
 * - İkili Tepe (Double Top / M)
 * - İkili Dip (Double Bottom / W)
 * - Fincan & Kulp (Cup & Handle)
 */
export function patternSelectionRank(cand) {
    if (!cand) return -1;
    let rank = cand.quality || 0;
    if (cand.breakoutDir && !cand.isWeakBreakout && !cand.isWeakCloseTrap && !cand.isExhaustionBreakout) {
        rank += 9;
    }
    if (cand.retestConfirmed) rank += 4;
    return rank;
}

export function detectReversalPatterns(bars, highs, lows, atrArr, squeeze, liveLastBar, scaleMode = 'log', strictTouches = false) {
    const n = bars.length;
    if (n < 35) return null;
    const rH = highs.slice(-8);
    const rL = lows.slice(-8);
    const lastAtr = (atrArr && Number.isFinite(atrArr[n - 1])) ? atrArr[n - 1] : (bars[n - 1].close * 0.02);
    let best = null;

    function consider(cand) {
        if (!cand) return;
        if (strictTouches && ((cand.upperTouch || 0) + (cand.lowerTouch || 0)) < 5) return;
        if (!best || patternSelectionRank(cand) > patternSelectionRank(best)) best = cand;
    }

    function avgVolAround(centerIdx) {
        let sum = 0;
        let cnt = 0;
        for (let i = Math.max(0, centerIdx - 2); i <= Math.min(n - 1, centerIdx + 2); i++) {
            const v = bars[i].volume;
            if (Number.isFinite(v) && v > 0) { sum += v; cnt++; }
        }
        return cnt > 0 ? sum / cnt : 0;
    }

    function minBarBetween(aIdx, bIdx) {
        let minP = Infinity;
        let idx = aIdx;
        for (let i = aIdx + 1; i < bIdx; i++) {
            if (bars[i].low < minP) { minP = bars[i].low; idx = i; }
        }
        return { idx, time: bars[idx].time, price: minP };
    }

    function maxBarBetween(aIdx, bIdx) {
        let maxP = -Infinity;
        let idx = aIdx;
        for (let i = aIdx + 1; i < bIdx; i++) {
            if (bars[i].high > maxP) { maxP = bars[i].high; idx = i; }
        }
        return { idx, time: bars[idx].time, price: maxP };
    }

    // 1. OMUZ BAŞ OMUZ (OBO / Head & Shoulders - AYI)
    if (rH.length >= 3) {
        for (let i = rH.length - 3; i >= Math.max(0, rH.length - 5); i--) {
            const ls = rH[i], h = rH[i + 1], rs = rH[i + 2];
            if (rs.idx < n - 25 || (rs.idx - ls.idx) < 12 || (rs.idx - ls.idx) > 95) continue;
            // Omuz zaman simetrisi: sol ve sağ omuz genişlikleri aşırı orantısız olmamalı
            const leftSpan = h.idx - ls.idx;
            const rightSpan = rs.idx - h.idx;
            if (leftSpan < 4 || rightSpan < 4) continue;
            if (Math.max(leftSpan, rightSpan) / Math.min(leftSpan, rightSpan) > 2.4) continue;
            if (h.price <= ls.price * 1.022 || h.price <= rs.price * 1.022) continue;
            const shoulderDiff = Math.abs(ls.price - rs.price) / Math.max(h.price, 1e-9);
            if (shoulderDiff > 0.065) continue;

            const n1 = minBarBetween(ls.idx, h.idx);
            const n2 = minBarBetween(h.idx, rs.idx);
            if (!Number.isFinite(n1.price) || !Number.isFinite(n2.price) || n2.idx <= n1.idx) continue;

            const neckAvg = (n1.price + n2.price) / 2;
            const headHeight = h.price - neckAvg;
            if (headHeight < Math.max(neckAvg * 0.035, lastAtr * 1.8)) continue;
            // Boyun çizgisi aşırı dik eğimli olmamalı (<= %35 baş yüksekliği)
            if (Math.abs(n1.price - n2.price) / headHeight > 0.35) continue;
            if (ls.price <= n1.price + headHeight * 0.35 || rs.price <= n2.price + headHeight * 0.35) continue;

            // Baş'tan yüksek ara bar olmamalı
            let breached = false;
            for (let k = ls.idx; k <= rs.idx; k++) {
                if (bars[k].close > h.price * 1.005) { breached = true; break; }
            }
            if (breached) continue;

            // Sağ omuzda hacim zayıflaması klasik OBO teyidi (+4 bonus)
            let lsVol = 0, rsVol = 0;
            for (let k = ls.idx; k <= h.idx; k++) lsVol += bars[k].volume;
            for (let k = h.idx + 1; k <= rs.idx; k++) rsVol += bars[k].volume;
            const volBonus = (lsVol > 0 && (rsVol / Math.max(1, rs.idx - h.idx)) < (lsVol / Math.max(1, h.idx - ls.idx + 1)) * 0.92) ? 4 : 0;

            const symBonus = Math.round((1 - shoulderDiff / 0.065) * 14) + volBonus;
            consider(buildReversalCandidate({
                bars,
                name: 'Omuz Baş Omuz (OBO)',
                bias: 'AYI',
                conceptKey: 'head_shoulders',
                dir: 'bear',
                u1: ls,
                u2: rs,
                l1: n1,
                l2: n2,
                initRes: h.price,
                initSup: neckAvg,
                searchStartIdx: rs.idx + 1,
                invalidationLevel: h.price,
                startIdx: ls.idx,
                contour: [ls, n1, h, n2, rs],
                markers: [
                    { time: ls.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'SO' },
                    { time: h.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'BAŞ' },
                    { time: rs.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'SA' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: symBonus,
                touchCount: 3
            }));
        }
    }

    // 2. TERS OMUZ BAŞ OMUZ (TOBO / Inverse Head & Shoulders - BOĞA)
    if (rL.length >= 3) {
        for (let i = rL.length - 3; i >= Math.max(0, rL.length - 5); i--) {
            const ls = rL[i], h = rL[i + 1], rs = rL[i + 2];
            if (rs.idx < n - 25 || (rs.idx - ls.idx) < 12 || (rs.idx - ls.idx) > 95) continue;
            const leftSpan = h.idx - ls.idx;
            const rightSpan = rs.idx - h.idx;
            if (leftSpan < 4 || rightSpan < 4) continue;
            if (Math.max(leftSpan, rightSpan) / Math.min(leftSpan, rightSpan) > 2.4) continue;
            if (h.price >= ls.price * 0.978 || h.price >= rs.price * 0.978) continue;
            const shoulderDiff = Math.abs(ls.price - rs.price) / Math.max(ls.price, 1e-9);
            if (shoulderDiff > 0.065) continue;

            const n1 = maxBarBetween(ls.idx, h.idx);
            const n2 = maxBarBetween(h.idx, rs.idx);
            if (!Number.isFinite(n1.price) || !Number.isFinite(n2.price) || n2.idx <= n1.idx) continue;

            const neckAvg = (n1.price + n2.price) / 2;
            const headHeight = neckAvg - h.price;
            if (headHeight < Math.max(neckAvg * 0.035, lastAtr * 1.8)) continue;
            if (Math.abs(n1.price - n2.price) / headHeight > 0.35) continue;
            if (ls.price >= n1.price - headHeight * 0.35 || rs.price >= n2.price - headHeight * 0.35) continue;

            let breached = false;
            for (let k = ls.idx; k <= rs.idx; k++) {
                if (bars[k].close < h.price * 0.995) { breached = true; break; }
            }
            if (breached) continue;

            let lsVol = 0, rsVol = 0;
            for (let k = ls.idx; k <= h.idx; k++) lsVol += bars[k].volume;
            for (let k = h.idx + 1; k <= rs.idx; k++) rsVol += bars[k].volume;
            const volBonus = (lsVol > 0 && (rsVol / Math.max(1, rs.idx - h.idx)) < (lsVol / Math.max(1, h.idx - ls.idx + 1)) * 0.92) ? 4 : 0;

            const symBonus = Math.round((1 - shoulderDiff / 0.065) * 14) + volBonus;
            consider(buildReversalCandidate({
                bars,
                name: 'Ters OBO (TOBO)',
                bias: 'BOĞA',
                conceptKey: 'inv_head_shoulders',
                dir: 'bull',
                u1: n1,
                u2: n2,
                l1: ls,
                l2: rs,
                initRes: neckAvg,
                initSup: h.price,
                searchStartIdx: rs.idx + 1,
                invalidationLevel: h.price,
                startIdx: ls.idx,
                contour: [ls, n1, h, n2, rs],
                markers: [
                    { time: ls.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'SO' },
                    { time: h.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'BAŞ' },
                    { time: rs.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'SA' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: symBonus,
                touchCount: 3
            }));
        }
    }

    // 3. İKİLİ TEPE (Double Top / M - AYI)
    if (rH.length >= 2) {
        const p2 = rH[rH.length - 1];
        if (p2.idx >= n - 22) {
            for (let i = rH.length - 2; i >= Math.max(0, rH.length - 4); i--) {
                const p1 = rH[i];
                const span = p2.idx - p1.idx;
                if (span < 8 || span > 60) continue;
                const peakDiff = Math.abs(p1.price - p2.price) / Math.max(p1.price, p2.price);
                if (peakDiff > 0.028) continue;

                const valley = minBarBetween(p1.idx, p2.idx);
                const topAvg = (p1.price + p2.price) / 2;
                const depth = topAvg - valley.price;
                if (depth < Math.max(topAvg * 0.05, lastAtr * 1.8)) continue;

                let breached = false;
                for (let k = p1.idx + 1; k < p2.idx; k++) {
                    if (bars[k].close > Math.max(p1.price, p2.price) * 1.005) { breached = true; break; }
                }
                if (breached) continue;

                const neckRight = { idx: p2.idx, time: p2.time, price: valley.price };
                const v1Peak = avgVolAround(p1.idx);
                const v2Peak = avgVolAround(p2.idx);
                const volConfirmMod = (v1Peak > 0 && v2Peak > 0)
                    ? (v2Peak <= v1Peak * 0.88 ? 5 : v2Peak > v1Peak * 1.30 ? -4 : 0)
                    : 0;
                const symBonus = Math.round((1 - peakDiff / 0.028) * 10) + volConfirmMod;
                consider(buildReversalCandidate({
                    bars,
                    name: 'İkili Tepe (M)',
                    bias: 'AYI',
                    conceptKey: 'double_top',
                    dir: 'bear',
                    u1: p1,
                    u2: p2,
                    l1: valley,
                    l2: neckRight,
                    initRes: topAvg,
                    initSup: valley.price,
                    searchStartIdx: p2.idx + 1,
                    invalidationLevel: Math.max(p1.price, p2.price),
                    startIdx: p1.idx,
                    contour: [p1, valley, p2],
                    markers: [
                        { time: p1.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T1' },
                        { time: valley.time, position: 'belowBar', color: '#f59e0b', shape: 'circle', text: 'Boyun' },
                        { time: p2.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T2' }
                    ],
                    atrArr,
                    squeeze,
                    liveLastBar,
                    scaleMode,
                    symmetryBonus: symBonus,
                    touchCount: 2
                }));
            }
        }
    }

    // 4. İKİLİ DİP (Double Bottom / W - BOĞA)
    if (rL.length >= 2) {
        const p2 = rL[rL.length - 1];
        if (p2.idx >= n - 22) {
            for (let i = rL.length - 2; i >= Math.max(0, rL.length - 4); i--) {
                const p1 = rL[i];
                const span = p2.idx - p1.idx;
                if (span < 8 || span > 60) continue;
                const botDiff = Math.abs(p1.price - p2.price) / Math.max(p1.price, p2.price);
                if (botDiff > 0.028) continue;

                const peak = maxBarBetween(p1.idx, p2.idx);
                const botAvg = (p1.price + p2.price) / 2;
                const height = peak.price - botAvg;
                if (height < Math.max(botAvg * 0.05, lastAtr * 1.8)) continue;

                let breached = false;
                for (let k = p1.idx + 1; k < p2.idx; k++) {
                    if (bars[k].close < Math.min(p1.price, p2.price) * 0.995) { breached = true; break; }
                }
                if (breached) continue;

                const neckRight = { idx: p2.idx, time: p2.time, price: peak.price };
                const v1Bot = avgVolAround(p1.idx);
                const v2Bot = avgVolAround(p2.idx);
                const volConfirmMod = (v1Bot > 0 && v2Bot > 0)
                    ? (v2Bot <= v1Bot * 0.88 ? 5 : v2Bot > v1Bot * 1.30 ? -4 : 0)
                    : 0;
                const symBonus = Math.round((1 - botDiff / 0.028) * 10) + volConfirmMod;
                consider(buildReversalCandidate({
                    bars,
                    name: 'İkili Dip (W)',
                    bias: 'BOĞA',
                    conceptKey: 'double_bottom',
                    dir: 'bull',
                    u1: peak,
                    u2: neckRight,
                    l1: p1,
                    l2: p2,
                    initRes: peak.price,
                    initSup: botAvg,
                    searchStartIdx: p2.idx + 1,
                    invalidationLevel: Math.min(p1.price, p2.price),
                    startIdx: p1.idx,
                    contour: [p1, peak, p2],
                    markers: [
                        { time: p1.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D1' },
                        { time: peak.time, position: 'aboveBar', color: '#f59e0b', shape: 'circle', text: 'Boyun' },
                        { time: p2.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D2' }
                    ],
                    atrArr,
                    squeeze,
                    liveLastBar,
                    scaleMode,
                    symmetryBonus: symBonus,
                    touchCount: 2
                }));
            }
        }
    }

    // 5. FİNCAN & KULP (Cup & Handle - BOĞA)
    if (rH.length >= 2) {
        const rightRim = rH[rH.length - 1];
        // Sağ kenardan sonra 4–24 barlık kulp alanı olmalı
        const afterRim = n - 1 - rightRim.idx;
        if (afterRim >= 4 && afterRim <= 24) {
            for (let i = rH.length - 2; i >= Math.max(0, rH.length - 5); i--) {
                const leftRim = rH[i];
                if (leftRim.idx < 6) continue;
                const cupSpan = rightRim.idx - leftRim.idx;
                if (cupSpan < 14 || cupSpan > 95) continue;
                if (afterRim > Math.max(8, Math.floor(cupSpan * 0.65))) continue;
                // İki kenar birbirine yakın hizada olmalı (en fazla %2.5 fark)
                const rimDiff = Math.abs(leftRim.price - rightRim.price) / Math.max(leftRim.price, rightRim.price);
                if (rimDiff > 0.025) continue;

                const cupBottom = minBarBetween(leftRim.idx, rightRim.idx);
                // Dip fincanın orta bölgesinde (yuvarlak taban) olmalı
                const bottomRelPos = (cupBottom.idx - leftRim.idx) / cupSpan;
                if (bottomRelPos < 0.22 || bottomRelPos > 0.78) continue;

                const rimPrice = Math.max(leftRim.price, rightRim.price);
                const cupDepth = rimPrice - cupBottom.price;
                if (cupDepth < Math.max(rimPrice * 0.06, lastAtr * 2.2)) continue;
                // Aşırı derin (%50+ çöküş) tabanlar klasik fincan sayılmaz
                if (cupDepth / rimPrice > 0.50) continue;

                // Devam formasyonu öncül trend şartı: sol kenar öncesinde belirgin yükseliş olmalı
                // ve hemen öncesinde sol kenardan çok daha yüksek bir düşüş tepesi bulunmamalı
                const priorRiseStart = Math.max(0, leftRim.idx - 45);
                let priorMin = Infinity;
                for (let k = priorRiseStart; k <= leftRim.idx; k++) {
                    if (bars[k].low < priorMin) priorMin = bars[k].low;
                }
                if (leftRim.price - priorMin < Math.max(cupDepth * 0.45, leftRim.price * 0.03)) continue;

                const priorCapStart = Math.max(0, leftRim.idx - 25);
                let priorMax = -Infinity;
                for (let k = priorCapStart; k < leftRim.idx; k++) {
                    if (bars[k].high > priorMax) priorMax = bars[k].high;
                }
                if (priorMax > rimPrice * 1.04) continue;

                // Fincan içi kapanışlar kenarı delmemeli + keskin V-dibi yerine yuvarlak taban kontrolü
                let rimBreach = false;
                let baseBars35 = 0;
                let baseBars20 = 0;
                const thresh35 = cupBottom.price + cupDepth * 0.35;
                const thresh20 = cupBottom.price + cupDepth * 0.20;
                for (let k = leftRim.idx + 1; k < rightRim.idx; k++) {
                    if (bars[k].close > rimPrice * 1.005) { rimBreach = true; break; }
                    if (bars[k].low <= thresh35) baseBars35++;
                    if (bars[k].low <= thresh20) baseBars20++;
                }
                if (rimBreach) continue;
                if (baseBars35 < Math.max(4, Math.floor(cupSpan * 0.22))) continue;
                if (baseBars20 < Math.max(2, Math.floor(cupSpan * 0.10))) continue;

                // Kulp (rightRim.idx + 1 .. n - 1): fincanın üst yarısında sığ geri çekilme (%12 - %48)
                let handleLow = Infinity;
                let handleIdx = rightRim.idx + 1;
                for (let k = rightRim.idx + 1; k < n; k++) {
                    if (bars[k].low < handleLow) { handleLow = bars[k].low; handleIdx = k; }
                    if (bars[k].close > rimPrice * 1.002 && k > rightRim.idx + 2) break;
                }
                const handlePullback = (rimPrice - handleLow) / cupDepth;
                if (handlePullback < 0.12 || handlePullback > 0.48) continue;

                const handlePt = { idx: handleIdx, time: bars[handleIdx].time, price: handleLow };
                const symBonus = Math.round((1 - rimDiff / 0.025) * 12);
                consider(buildReversalCandidate({
                    bars,
                    name: 'Fincan & Kulp',
                    bias: 'BOĞA',
                    conceptKey: 'cup_handle',
                    dir: 'bull',
                    u1: { idx: leftRim.idx, time: leftRim.time, price: rimPrice },
                    u2: { idx: rightRim.idx, time: rightRim.time, price: rimPrice },
                    l1: cupBottom,
                    l2: handlePt,
                    initRes: rimPrice,
                    initSup: cupBottom.price,
                    searchStartIdx: handleIdx + 1,
                    startIdx: leftRim.idx,
                    contour: [leftRim, cupBottom, rightRim, handlePt],
                    markers: [
                        { time: leftRim.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'Fincan' },
                        { time: cupBottom.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'Taban' },
                        { time: rightRim.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'Kenar' },
                        { time: handlePt.time, position: 'belowBar', color: '#38bdf8', shape: 'circle', text: 'Kulp' }
                    ],
                    atrArr,
                    squeeze,
                    liveLastBar,
                    scaleMode,
                    symmetryBonus: symBonus,
                    touchCount: 3
                }));
            }
        }
    }

    // 6. TERS FİNCAN & KULP (Inverted Cup & Handle - AYI)
    if (rL.length >= 2) {
        const rightRim = rL[rL.length - 1];
        const afterRim = n - 1 - rightRim.idx;
        if (afterRim >= 4 && afterRim <= 24) {
            for (let i = rL.length - 2; i >= Math.max(0, rL.length - 5); i--) {
                const leftRim = rL[i];
                if (leftRim.idx < 6) continue;
                const cupSpan = rightRim.idx - leftRim.idx;
                if (cupSpan < 14 || cupSpan > 95) continue;
                if (afterRim > Math.max(8, Math.floor(cupSpan * 0.65))) continue;
                const rimDiff = Math.abs(leftRim.price - rightRim.price) / Math.max(leftRim.price, rightRim.price);
                if (rimDiff > 0.025) continue;

                const cupTop = maxBarBetween(leftRim.idx, rightRim.idx);
                const topRelPos = (cupTop.idx - leftRim.idx) / cupSpan;
                if (topRelPos < 0.22 || topRelPos > 0.78) continue;

                const rimPrice = Math.min(leftRim.price, rightRim.price);
                const cupHeight = cupTop.price - rimPrice;
                if (cupHeight < Math.max(rimPrice * 0.06, lastAtr * 2.2)) continue;
                if (cupHeight / cupTop.price > 0.50) continue;

                // Öncül düşüş trendi şartı: sol kenar öncesinde belirgin düşüş olmalı
                // ve hemen öncesinde sol kenardan çok daha derin bir dip bulunmamalı
                const priorDropStart = Math.max(0, leftRim.idx - 45);
                let priorMax = -Infinity;
                for (let k = priorDropStart; k <= leftRim.idx; k++) {
                    if (bars[k].high > priorMax) priorMax = bars[k].high;
                }
                if (priorMax - leftRim.price < Math.max(cupHeight * 0.45, leftRim.price * 0.03)) continue;

                const priorFloorStart = Math.max(0, leftRim.idx - 25);
                let priorMin = Infinity;
                for (let k = priorFloorStart; k < leftRim.idx; k++) {
                    if (bars[k].low < priorMin) priorMin = bars[k].low;
                }
                if (priorMin < rimPrice * 0.96) continue;

                let rimBreach = false;
                let domeBars35 = 0;
                let domeBars20 = 0;
                const thresh35 = cupTop.price - cupHeight * 0.35;
                const thresh20 = cupTop.price - cupHeight * 0.20;
                for (let k = leftRim.idx + 1; k < rightRim.idx; k++) {
                    if (bars[k].close < rimPrice * 0.995) { rimBreach = true; break; }
                    if (bars[k].high >= thresh35) domeBars35++;
                    if (bars[k].high >= thresh20) domeBars20++;
                }
                if (rimBreach) continue;
                if (domeBars35 < Math.max(4, Math.floor(cupSpan * 0.22))) continue;
                if (domeBars20 < Math.max(2, Math.floor(cupSpan * 0.10))) continue;

                let handleHigh = -Infinity;
                let handleIdx = rightRim.idx + 1;
                for (let k = rightRim.idx + 1; k < n; k++) {
                    if (bars[k].high > handleHigh) { handleHigh = bars[k].high; handleIdx = k; }
                    if (bars[k].close < rimPrice * 0.998 && k > rightRim.idx + 2) break;
                }
                const handleBounce = (handleHigh - rimPrice) / cupHeight;
                if (handleBounce < 0.12 || handleBounce > 0.48) continue;

                const handlePt = { idx: handleIdx, time: bars[handleIdx].time, price: handleHigh };
                const symBonus = Math.round((1 - rimDiff / 0.025) * 12);
                consider(buildReversalCandidate({
                    bars,
                    name: 'Ters Fincan & Kulp',
                    bias: 'AYI',
                    conceptKey: 'inv_cup_handle',
                    dir: 'bear',
                    u1: cupTop,
                    u2: handlePt,
                    l1: { idx: leftRim.idx, time: leftRim.time, price: rimPrice },
                    l2: { idx: rightRim.idx, time: rightRim.time, price: rimPrice },
                    initRes: cupTop.price,
                    initSup: rimPrice,
                    searchStartIdx: handleIdx + 1,
                    startIdx: leftRim.idx,
                    contour: [leftRim, cupTop, rightRim, handlePt],
                    markers: [
                        { time: leftRim.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'Fincan' },
                        { time: cupTop.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'Tavan' },
                        { time: rightRim.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'Kenar' },
                        { time: handlePt.time, position: 'aboveBar', color: '#38bdf8', shape: 'circle', text: 'Kulp' }
                    ],
                    atrArr,
                    squeeze,
                    liveLastBar,
                    scaleMode,
                    symmetryBonus: symBonus,
                    touchCount: 3
                }));
            }
        }
    }

    // 7. ÜÇLÜ TEPE (Triple Top - AYI)
    if (rH.length >= 3) {
        for (let i = rH.length - 3; i >= Math.max(0, rH.length - 5); i--) {
            const p1 = rH[i], p2 = rH[i + 1], p3 = rH[i + 2];
            if (p3.idx < n - 24 || (p3.idx - p1.idx) < 12 || (p3.idx - p1.idx) > 95) continue;
            // Tepeler arası zaman dengesi: iki aralık birbirine aşırı orantısız olmamalı
            const span1 = p2.idx - p1.idx;
            const span2 = p3.idx - p2.idx;
            if (span1 < 5 || span2 < 5) continue;
            if (Math.max(span1, span2) / Math.min(span1, span2) > 2.5) continue;
            const maxTop = Math.max(p1.price, p2.price, p3.price);
            const minTop = Math.min(p1.price, p2.price, p3.price);
            const topDiff = (maxTop - minTop) / Math.max(maxTop, 1e-9);
            if (topDiff > 0.030) continue;

            const v1 = minBarBetween(p1.idx, p2.idx);
            const v2 = minBarBetween(p2.idx, p3.idx);
            if (!Number.isFinite(v1.price) || !Number.isFinite(v2.price) || v2.idx <= v1.idx) continue;

            const topAvg = (p1.price + p2.price + p3.price) / 3;
            const neckAvg = (v1.price + v2.price) / 2;
            const depth = topAvg - neckAvg;
            if (depth < Math.max(topAvg * 0.045, lastAtr * 1.8)) continue;
            if (Math.abs(v1.price - v2.price) / depth > 0.35) continue;

            let breached = false;
            for (let k = p1.idx + 1; k < p3.idx; k++) {
                if (bars[k].close > maxTop * 1.005) { breached = true; break; }
            }
            if (breached) continue;

            const v1T = avgVolAround(p1.idx);
            const v3T = avgVolAround(p3.idx);
            const volConfirmMod = (v1T > 0 && v3T > 0)
                ? (v3T <= v1T * 0.88 ? 4 : v3T > v1T * 1.30 ? -4 : 0)
                : 0;
            const symBonus = 4 + Math.round((1 - topDiff / 0.030) * 12) + volConfirmMod;
            consider(buildReversalCandidate({
                bars,
                name: 'Üçlü Tepe',
                bias: 'AYI',
                conceptKey: 'triple_top',
                dir: 'bear',
                u1: p1,
                u2: p3,
                l1: v1,
                l2: v2,
                initRes: topAvg,
                initSup: neckAvg,
                searchStartIdx: p3.idx + 1,
                invalidationLevel: maxTop,
                startIdx: p1.idx,
                contour: [p1, v1, p2, v2, p3],
                markers: [
                    { time: p1.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T1' },
                    { time: p2.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T2' },
                    { time: p3.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'T3' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: symBonus,
                touchCount: 3
            }));
        }
    }

    // 8. ÜÇLÜ DİP (Triple Bottom - BOĞA)
    if (rL.length >= 3) {
        for (let i = rL.length - 3; i >= Math.max(0, rL.length - 5); i--) {
            const p1 = rL[i], p2 = rL[i + 1], p3 = rL[i + 2];
            if (p3.idx < n - 24 || (p3.idx - p1.idx) < 12 || (p3.idx - p1.idx) > 95) continue;
            const span1 = p2.idx - p1.idx;
            const span2 = p3.idx - p2.idx;
            if (span1 < 5 || span2 < 5) continue;
            if (Math.max(span1, span2) / Math.min(span1, span2) > 2.5) continue;
            const maxBot = Math.max(p1.price, p2.price, p3.price);
            const minBot = Math.min(p1.price, p2.price, p3.price);
            const botDiff = (maxBot - minBot) / Math.max(maxBot, 1e-9);
            if (botDiff > 0.030) continue;

            const pk1 = maxBarBetween(p1.idx, p2.idx);
            const pk2 = maxBarBetween(p2.idx, p3.idx);
            if (!Number.isFinite(pk1.price) || !Number.isFinite(pk2.price) || pk2.idx <= pk1.idx) continue;

            const botAvg = (p1.price + p2.price + p3.price) / 3;
            const neckAvg = (pk1.price + pk2.price) / 2;
            const height = neckAvg - botAvg;
            if (height < Math.max(botAvg * 0.045, lastAtr * 1.8)) continue;
            if (Math.abs(pk1.price - pk2.price) / height > 0.35) continue;

            let breached = false;
            for (let k = p1.idx + 1; k < p3.idx; k++) {
                if (bars[k].close < minBot * 0.995) { breached = true; break; }
            }
            if (breached) continue;

            const v1B = avgVolAround(p1.idx);
            const v3B = avgVolAround(p3.idx);
            const volConfirmMod = (v1B > 0 && v3B > 0)
                ? (v3B <= v1B * 0.88 ? 4 : v3B > v1B * 1.30 ? -4 : 0)
                : 0;
            const symBonus = 4 + Math.round((1 - botDiff / 0.030) * 12) + volConfirmMod;
            consider(buildReversalCandidate({
                bars,
                name: 'Üçlü Dip',
                bias: 'BOĞA',
                conceptKey: 'triple_bottom',
                dir: 'bull',
                u1: pk1,
                u2: pk2,
                l1: p1,
                l2: p3,
                initRes: neckAvg,
                initSup: botAvg,
                searchStartIdx: p3.idx + 1,
                invalidationLevel: minBot,
                startIdx: p1.idx,
                contour: [p1, pk1, p2, pk2, p3],
                markers: [
                    { time: p1.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D1' },
                    { time: p2.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D2' },
                    { time: p3.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'D3' }
                ],
                atrArr,
                squeeze,
                liveLastBar,
                scaleMode,
                symmetryBonus: symBonus,
                touchCount: 3
            }));
        }
    }

    return best;
}

export function detectAutoPattern(bars, pivotN, atrArr, squeeze, liveLastBar, scaleMode = 'log', strictTouches = false) {
    const { highs, lows } = findPivots(bars, pivotN);
    const rH = highs.slice(-6);
    const rL = lows.slice(-6);

    let best = null;
    if (rH.length >= 2 && rL.length >= 2) {
        for (let i = 0; i < rH.length; i++) {
            for (let j = i + 1; j < rH.length; j++) {
                for (let k = 0; k < rL.length; k++) {
                    for (let m = k + 1; m < rL.length; m++) {
                        const cand = evaluateCandidate(
                            bars,
                            rH[i],
                            rH[j],
                            rL[k],
                            rL[m],
                            false,
                            atrArr,
                            squeeze,
                            liveLastBar,
                            scaleMode,
                            strictTouches
                        );
                        if (cand && (!best || patternSelectionRank(cand) > patternSelectionRank(best))) best = cand;
                    }
                }
            }
        }
    }

    const revCand = detectReversalPatterns(bars, highs, lows, atrArr, squeeze, liveLastBar, scaleMode, strictTouches);
    if (revCand && (!best || patternSelectionRank(revCand) > patternSelectionRank(best))) {
        best = revCand;
    }

    return best;
}

function detectSingleBarPattern(bars, idx, pat, allowBreakoutFallback = true) {
    const b = bars[idx];
    const p = bars[idx - 1];
    const p2 = idx >= 2 ? bars[idx - 2] : null;

    const body = Math.abs(b.close - b.open);
    const range = Math.max(b.high - b.low, 1e-9);
    const upWick = b.high - Math.max(b.open, b.close);
    const loWick = Math.min(b.open, b.close) - b.low;
    const isGreen = b.close > b.open;
    const isRed = b.close < b.open;

    const pBody = Math.abs(p.close - p.open);
    const pRange = Math.max(p.high - p.low, 1e-9);
    const pGreen = p.close > p.open;
    const pRed = p.close < p.open;

    const p2Body = p2 ? Math.abs(p2.close - p2.open) : 0;
    const p2Range = p2 ? Math.max(p2.high - p2.low, 1e-9) : 1;
    const p2Green = p2 ? p2.close > p2.open : false;
    const p2Red = p2 ? p2.close < p2.open : false;

    // Yerel 14-bar ATR tabanı: cılız/ölü mikro mumların güçlü mum formasyonu sayılmasını engelle
    let trSum = 0;
    let trCnt = 0;
    const trStart = Math.max(1, idx - 14);
    for (let i = trStart; i < idx; i++) {
        const pc = bars[i - 1].close;
        const tr = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - pc), Math.abs(bars[i].low - pc));
        if (Number.isFinite(tr) && tr > 0) { trSum += tr; trCnt++; }
    }
    const refAtr = trCnt > 0 ? trSum / trCnt : range;
    const hasMinRange = range >= refAtr * 0.55;
    const hasPowerBody = hasMinRange && body >= refAtr * 0.45;
    const hasReversalWick = range >= refAtr * 0.65;

    // Kısa vadeli önceki hareket & yerel tepe/dip bağlamı (Çekiç vs Asılı Adam ayrımı)
    const ctxRef = bars[Math.max(0, idx - 5)];
    const prevMovePct = ctxRef && ctxRef.close > 0 ? (p.close - ctxRef.close) / ctxRef.close : 0;
    let max5High = b.high;
    for (let k = Math.max(0, idx - 5); k < idx; k++) {
        if (bars[k].high > max5High) max5High = bars[k].high;
    }
    const isLocalHigh5 = b.high >= max5High * 0.997;
    const nearPatSup = Boolean(
        pat && Number.isFinite(pat.curRes) && Number.isFinite(pat.curSup) &&
        b.low <= pat.curSup + Math.max(pat.curRes - pat.curSup, b.close * 0.01) * 0.30
    );

    let found = false;
    let name = 'Henüz Bölgesel Teyit Yok';
    let conceptKey = 'volume_confirm';
    let dir = null;
    let desc = 'Kırılım veya çizgi temas bölgesinde teyit mumu kapanışı bekleniyor.';
    let baseScore = 0;
    let maxScoreCap = 35;

    // 1. Boğa Fakey (Inside Bar Sahte Aşağı Kırılım -> Yukarı Patlama)
    if (
        hasPowerBody &&
        p2 && (p.high <= p2.high * 1.001 && p.low >= p2.low * 0.999) &&
        b.low < p.low * 0.9985 && isGreen && b.close > p.high && (body / range >= 0.42)
    ) {
        found = true;
        name = 'Boğa Fakey (Inside Bar Tuzağı)';
        conceptKey = 'candle_fakey';
        dir = 'bull';
        baseScore = 26;
        desc = 'Inside Bar altına sahte kırılım fitili atıp üstünde güçlü yeşil kapanışla kurumsal boğa tuzağı teyit edildi.';
    }
    // 2. Ayı Fakey (Inside Bar Sahte Yukarı Kırılım -> Aşağı Patlama)
    else if (
        hasPowerBody &&
        p2 && (p.high <= p2.high * 1.001 && p.low >= p2.low * 0.999) &&
        b.high > p.high * 1.0015 && isRed && b.close < p.low && (body / range >= 0.42)
    ) {
        found = true;
        name = 'Ayı Fakey (Inside Bar Tuzağı)';
        conceptKey = 'candle_fakey';
        dir = 'bear';
        baseScore = 26;
        desc = 'Inside Bar üstüne sahte kırılım fitili atıp altında sert kırmızı kapanışla kurumsal ayı tuzağı teyit edildi.';
    }
    // 3. Boğa Kicker (Sert Boşluklu / Ani Boğa Dönüşü)
    else if (
        hasPowerBody &&
        pRed && (pBody / pRange >= 0.55) &&
        isGreen && (body / range >= 0.55) &&
        b.open >= p.open * 0.999 && loWick <= range * 0.16
    ) {
        found = true;
        name = 'Boğa Kicker';
        conceptKey = 'candle_kicker';
        dir = 'bull';
        baseScore = 26;
        desc = 'Güçlü kırmızı mumun hemen ardından önceki açılış üzerinde başlayıp sert yükselen ani boğa dönüşü onaylandı.';
    }
    // 4. Ayı Kicker (Sert Boşluklu / Ani Ayı Dönüşü)
    else if (
        hasPowerBody &&
        pGreen && (pBody / pRange >= 0.55) &&
        isRed && (body / range >= 0.55) &&
        b.open <= p.open * 1.001 && upWick <= range * 0.16
    ) {
        found = true;
        name = 'Ayı Kicker';
        conceptKey = 'candle_kicker';
        dir = 'bear';
        baseScore = 26;
        desc = 'Güçlü yeşil mumun hemen ardından önceki açılış altında başlayıp sert düşen ani ayı dönüşü onaylandı.';
    }
    // 5. Üç İçten Yukarı (Three Inside Up - Teyitli Harami Boğa)
    else if (
        hasPowerBody &&
        p2 && p2Red && (p2Body / p2Range >= 0.45) &&
        pGreen && p.open > p2.close && p.close < p2.open &&
        isGreen && b.close > p2.open && (body / range >= 0.42)
    ) {
        found = true;
        name = 'Üç İçten Yukarı';
        conceptKey = 'candle_three_inside';
        dir = 'bull';
        baseScore = 25;
        desc = 'Boğa Harami ikilisinin 3. yeşil mumla ana kırmızı gövde üzerinde kırılmasıyla dönüş kesinleştirildi.';
    }
    // 6. Üç İçten Aşağı (Three Inside Down - Teyitli Harami Ayı)
    else if (
        hasPowerBody &&
        p2 && p2Green && (p2Body / p2Range >= 0.45) &&
        pRed && p.open < p2.close && p.close > p2.open &&
        isRed && b.close < p2.open && (body / range >= 0.42)
    ) {
        found = true;
        name = 'Üç İçten Aşağı';
        conceptKey = 'candle_three_inside';
        dir = 'bear';
        baseScore = 25;
        desc = 'Ayı Harami ikilisinin 3. kırmızı mumla ana yeşil gövde altında kırılmasıyla satış dönüşü kesinleştirildi.';
    }
    // 7. Sabah Yıldızı (Morning Star — 3 mumlu güçlü boğa dönüşü)
    else if (
        hasPowerBody &&
        p2 && p2Red && (p2Body / p2Range >= 0.45) &&
        (pBody / pRange <= 0.35) && (Math.max(p.open, p.close) <= p2.close * 1.002) && // C: yıldız gövdesi ilk gövdenin altında
        
        isGreen && (body / range >= 0.45) && b.close > (p2.open + p2.close) / 2
    ) {
        found = true;
        name = 'Sabah Yıldızı (Morning Star)';
        conceptKey = 'candle_morning_star';
        dir = 'bull';
        baseScore = 25;
        desc = 'Uzun kırmızı sonrası kararsızlık yıldızı ve güçlü yeşil kapanışla 3 mumlu boğa dönüşü teyit edildi.';
    }
    // 8. Akşam Yıldızı (Evening Star — 3 mumlu güçlü ayı dönüşü)
    else if (
        hasPowerBody &&
        p2 && p2Green && (p2Body / p2Range >= 0.45) &&
        (pBody / pRange <= 0.35) && (Math.min(p.open, p.close) >= p2.close * 0.998) && // C: yıldız gövdesi ilk gövdenin üstünde
        
        isRed && (body / range >= 0.45) && b.close < (p2.open + p2.close) / 2
    ) {
        found = true;
        name = 'Akşam Yıldızı (Evening Star)';
        conceptKey = 'candle_evening_star';
        dir = 'bear';
        baseScore = 25;
        desc = 'Uzun yeşil sonrası kararsızlık yıldızı ve sert kırmızı kapanışla 3 mumlu ayı dönüşü teyit edildi.';
    }
    // 9. Üç Beyaz Asker (Three White Soldiers — ABD gece boşluğu toleranslı)
    else if (
        hasPowerBody &&
        p2 && p2Green && pGreen && isGreen &&
        (p2Body / p2Range >= 0.55) && (pBody / pRange >= 0.55) && (body / range >= 0.55) &&
        p.close > p2.close && b.close > p.close &&
        p.open >= p2.open && p.open <= p2.close * 1.012 &&
        b.open >= p.open && b.open <= p.close * 1.012
    ) {
        found = true;
        name = 'Üç Beyaz Asker';
        conceptKey = 'candle_three_soldiers';
        dir = 'bull';
        baseScore = 25;
        desc = 'Üç ardışık güçlü yeşil mumla kesintisiz kurumsal alım baskısı teyit edildi.';
    }
    // 10. Üç Kara Karga (Three Black Crows — ABD gece boşluğu toleranslı)
    else if (
        hasPowerBody &&
        p2 && p2Red && pRed && isRed &&
        (p2Body / p2Range >= 0.55) && (pBody / pRange >= 0.55) && (body / range >= 0.55) &&
        p.close < p2.close && b.close < p.close &&
        p.open <= p2.open && p.open >= p2.close * 0.988 &&
        b.open <= p.open && b.open >= p.close * 0.988
    ) {
        found = true;
        name = 'Üç Kara Karga';
        conceptKey = 'candle_three_crows';
        dir = 'bear';
        baseScore = 25;
        desc = 'Üç ardışık güçlü kırmızı mumla yoğun ve sürekli satış baskısı teyit edildi.';
    }
    // 13. Boğa Yutan (Bullish Engulfing — ABD küçük gece boşluğu toleransı %0.8)
    else if (hasPowerBody && isGreen && pRed && b.close > p.open && b.open <= p.close * 1.008 && body > pBody) {
        found = true;
        name = 'Boğa Yutan (Engulfing)';
        conceptKey = 'candle_engulfing';
        dir = 'bull';
        baseScore = 23;
        desc = 'Yeşil mum önceki kırmızı gövdeyi yutarak (küçük gece boşluğu toleranslı) güçlü dönüş verdi.';
    }
    // 14. Ayı Yutan (Bearish Engulfing — ABD küçük gece boşluğu toleransı %0.8)
    else if (hasPowerBody && isRed && pGreen && b.close < p.open && b.open >= p.close * 0.992 && body > pBody) {
        found = true;
        name = 'Ayı Yutan (Engulfing)';
        conceptKey = 'candle_engulfing';
        dir = 'bear';
        baseScore = 23;
        desc = 'Kırmızı mum önceki yeşil gövdeyi yutarak (küçük gece boşluğu toleranslı) satış baskısını onayladı.';
    }
    // 15. Delen Mum (Piercing Line - Boğa)
    else if (
        hasPowerBody &&
        isGreen && pRed && (pBody / pRange >= 0.5) &&
        b.open <= p.close * 1.002 && b.close > (p.open + p.close) / 2 && b.close < p.open
    ) {
        found = true;
        name = 'Delen Mum (Piercing Line)';
        conceptKey = 'candle_piercing';
        dir = 'bull';
        baseScore = 22;
        desc = 'Düşük açılış sonrası önceki kırmızı gövdenin yarısından fazlası geri alınarak güçlü boğa tepkisi verildi.';
    }
    // 16. Kara Bulut Örtüsü (Dark Cloud Cover - Ayı)
    else if (
        hasPowerBody &&
        isRed && pGreen && (pBody / pRange >= 0.5) &&
        b.open >= p.close * 0.998 && b.close < (p.open + p.close) / 2 && b.close > p.open
    ) {
        found = true;
        name = 'Kara Bulut Örtüsü';
        conceptKey = 'candle_dark_cloud';
        dir = 'bear';
        baseScore = 22;
        desc = 'Yüksek açılış sonrası önceki yeşil gövdenin yarısının altına inilerek sert satıcı müdahalesi teyit edildi.';
    }
    // 11. Boğa Marubozu (anlamlı oynaklık büyüklüğü şartıyla) — B2: iki mumlu Yutan/Delen/Kara Bulut'tan sonra kontrol edilir
    else if (hasPowerBody && isGreen && body / range >= 0.72) {
        found = true;
        name = 'Boğa Marubozu';
        conceptKey = 'candle_marubozu';
        dir = 'bull';
        baseScore = 24;
        desc = 'Fitilsiz güçlü yeşil gövdeyle alıcı hakimiyeti teyit edildi.';
    }
    // 12. Ayı Marubozu (anlamlı oynaklık büyüklüğü şartıyla)
    else if (hasPowerBody && isRed && body / range >= 0.72) {
        found = true;
        name = 'Ayı Marubozu';
        conceptKey = 'candle_marubozu';
        dir = 'bear';
        baseScore = 24;
        desc = 'Fitilsiz güçlü kırmızı gövdeyle satıcı hakimiyeti teyit edildi.';
    }
    // 17. Cımbız Dip (Tweezer Bottom - Boğa)
    else if (
        hasMinRange &&
        isGreen && pRed &&
        Math.abs(b.low - p.low) / Math.max(range, pRange) <= 0.08 &&
        body / range >= 0.22
    ) {
        found = true;
        name = 'Cımbız Dip (Tweezer)';
        conceptKey = 'candle_tweezer';
        dir = 'bull';
        baseScore = 20;
        desc = 'Ardışık iki mum aynı dip tabanını savunarak destek bölgesinde alıcı duvarını onayladı.';
    }
    // 18. Cımbız Tepe (Tweezer Top - Ayı)
    else if (
        hasMinRange &&
        isRed && pGreen &&
        Math.abs(b.high - p.high) / Math.max(range, pRange) <= 0.08 &&
        body / range >= 0.22
    ) {
        found = true;
        name = 'Cımbız Tepe (Tweezer)';
        conceptKey = 'candle_tweezer';
        dir = 'bear';
        baseScore = 20;
        desc = 'Ardışık iki mum aynı direnç tavanından reddedilerek satıcı baskısını doğruladı.';
    }
    // 19. Yusufçuk Doji (Dragonfly Doji - Boğa) vs Tepede Asılı Adam Doji (Ayı Uyarısı)
    else if (hasReversalWick && body / range <= 0.12 && loWick >= range * 0.62 && upWick <= range * 0.18) {
        if (prevMovePct >= 0.015 && isLocalHigh5 && !nearPatSup && (!pat || pat.breakoutDir !== 'bull')) {
            found = true;
            name = 'Asılı Adam (Ayı Uyarısı)';
            conceptKey = 'candle_shooting_star';
            dir = 'bear';
            baseScore = 17;
            maxScoreCap = 24;
            desc = 'Yükselişin zirvesinde uzun alt fitilli tepe doji / Asılı Adam oluştu; satış uyarısı.';
        } else {
            found = true;
            name = 'Yusufçuk Doji (Boğa)';
            conceptKey = 'candle_doji';
            dir = 'bull';
            baseScore = 19;
            desc = 'Gövdesiz açılış-kapanış ve çok uzun alt fitille sert alıcı savunması oluştu.';
        }
    }
    // 20. Mezar Taşı Doji (Gravestone Doji - Ayı)
    else if (hasReversalWick && body / range <= 0.12 && upWick >= range * 0.62 && loWick <= range * 0.18) {
        found = true;
        name = 'Mezar Taşı Doji (Ayı)';
        conceptKey = 'candle_doji';
        dir = 'bear';
        baseScore = 19;
        desc = 'Gövdesiz açılış-kapanış ve çok uzun üst fitille tepeden sert reddedilme gerçekleşti.';
    }
    // 21. Çekiç / Pin Bar (Boğa) vs Tepede Asılı Adam (Ayı Uyarısı)
    else if (hasReversalWick && loWick >= body * 2 && upWick <= body * 0.6) {
        if (prevMovePct >= 0.015 && isLocalHigh5 && !nearPatSup && (!pat || pat.breakoutDir !== 'bull')) {
            found = true;
            name = 'Asılı Adam (Ayı Uyarısı)';
            conceptKey = 'candle_shooting_star';
            dir = 'bear';
            baseScore = 17;
            maxScoreCap = 24;
            desc = 'Yükselişin zirvesinde uzun alt fitilli Asılı Adam oluştu; tepe yorgunluğu ve satış uyarısı.';
        } else {
            found = true;
            name = 'Çekiç / Pin Bar (Boğa)';
            conceptKey = 'candle_hammer';
            dir = 'bull';
            baseScore = prevMovePct <= -0.01 ? 21 : 19;
            desc = 'Uzun alt fitille destek bölgesinden güçlü alıcı tepkisi geldi.';
        }
    }
    // 22. Kayan Yıldız (Shooting Star - Ayı) vs Ters Çekiç (Inverted Hammer - Boğa)
    // C: bağlamsız (yükseliş/yerel tepe yok) uzun üst fitil Kayan Yıldız sayılmaz; sonraki kontrollere düşer
    else if (
        hasReversalWick && upWick >= body * 2 && loWick <= body * 0.6 &&
        ((pRed && b.close <= p.close && (!pat || pat.breakoutDir !== 'bear')) || (prevMovePct >= 0.015 && isLocalHigh5))
    ) {
        if (pRed && b.close <= p.close && (!pat || pat.breakoutDir !== 'bear')) {
            found = true;
            name = 'Ters Çekiç (Boğa)';
            conceptKey = 'candle_hammer';
            dir = 'bull';
            baseScore = 15;
            maxScoreCap = 21;
            desc = 'Düşüş mumu ardından uzun üst fitille alıcıların tabanı yoklamaya başladığı görüldü.';
        } else {
            // C: Kayan Yıldız yalnız önceki yükseliş + yerel tepe bağlamında (Asılı Adam ile aynı şart)
            found = true;
            name = 'Kayan Yıldız (Ayı)';
            conceptKey = 'candle_shooting_star';
            dir = 'bear';
            baseScore = 19;
            desc = 'Uzun üst fitille direnç bölgesinden sert reddedilme gerçekleşti.';
        }
    }
    // 23. Boğa / Ayı Harami (Inside Bar — tek mumluk orta güçlü teyit, tavanlı)
    else if (hasMinRange && isGreen && pRed && (pBody / pRange >= 0.45) && b.open > p.close && b.close < p.open && body < pBody * 0.65) {
        found = true;
        name = 'Boğa Harami (Inside Bar)';
        conceptKey = 'candle_harami';
        dir = 'bull';
        baseScore = 14;
        maxScoreCap = 20;
        desc = 'Büyük kırmızı gövde içinde sıkışan yeşil mum, satış ivmesinin durduğunu işaret ediyor.';
    } else if (hasMinRange && isRed && pGreen && (pBody / pRange >= 0.45) && b.open < p.close && b.close > p.open && body < pBody * 0.65) {
        found = true;
        name = 'Ayı Harami (Inside Bar)';
        conceptKey = 'candle_harami';
        dir = 'bear';
        baseScore = 14;
        maxScoreCap = 20;
        desc = 'Büyük yeşil gövde içinde sıkışan kırmızı mum, yükseliş ivmesinin yavaşladığını işaret ediyor.';
    }
    // Kırılım Kapanışı Fallback (kapanış gücüne göre tavanlı)
    else if (allowBreakoutFallback && pat && pat.breakoutDir) {
        found = true;
        dir = pat.breakoutDir;
        conceptKey = 'volume_confirm';
        name = dir === 'bull' ? 'Kırılım Kapanışı (Boğa)' : 'Kırılım Kapanışı (Ayı)';
        const rawClv = (b.close - b.low) / range;
        const dirClv = dir === 'bull' ? rawClv : (1 - rawClv);
        baseScore = dirClv >= 0.55 ? 14 : 10;
        maxScoreCap = dirClv < 0.45 ? 12 : 22;
        desc = 'Trend çizgisi veya boyun çizgisi dışında kırılım kapanışı gerçekleşti.';
    }

    return { found, name, conceptKey, dir, desc, baseScore, maxScoreCap };
}

/**
 * 22+ Mum & Hacim Teyit Formasyonu (ATR büyüklük şartı, konum bağlamı, zayıf kalıp tavanı
 * ve kırılım sonrası ters dönüş mumu alarmı dahil)
 */
export function detectCandleConfirm(bars, pat, liveLastBar = false) {
    const n = bars.length;
    if (n < 25) {
        return {
            found: false,
            idx: null,
            name: 'Henüz Bölgesel Teyit Yok',
            conceptKey: 'volume_confirm',
            dir: null,
            volRatio: 0,
            score: 0,
            desc: 'Yeterli veri yok.',
            postBreakoutWarning: null,
            retestCandleConfirmed: false
        };
    }

    const idx = pat && pat.breakoutIdx !== null ? pat.breakoutIdx : n - 1;
    const b = bars[idx];

    // C: sıfır/eksik hacimli mumlar ortalamaya katılmaz (analyzeBreakoutQuality ile aynı RVOL)
    let vSum = 0;
    let vCnt = 0;
    const vStart = Math.max(0, idx - 20);
    for (let i = vStart; i < idx; i++) {
        const v = bars[i].volume;
        if (Number.isFinite(v) && v > 0) { vSum += v; vCnt++; }
    }
    const vAvg = vCnt > 0 ? vSum / vCnt : 0;
    const volRatio = vAvg > 0 ? b.volume / vAvg : 1;

    const primary = detectSingleBarPattern(bars, idx, pat, true);
    let { found, name, conceptKey, dir, desc, baseScore, maxScoreCap } = primary;

    let volBonus = 0;
    if (found) {
        if (volRatio >= 1.5) volBonus = 11;
        else if (volRatio >= 1.2) volBonus = 7;
        else if (volRatio >= 0.9) volBonus = 3;
        else volBonus = -4;
    }
    let score = found ? Math.max(4, Math.min(maxScoreCap, baseScore + volBonus)) : 0;

    // Kırılım sonrası son mumda ters güçlü dönüş mumu (alarm) veya retest mumunda uyumlu teyit kontrolü
    let postBreakoutWarning = null;
    let retestCandleConfirmed = false;
    if (pat && pat.breakoutIdx !== null && pat.breakoutDir && pat.breakoutIdx < n - 1) {
        const latestSig = detectSingleBarPattern(bars, n - 1, null, false);
        if (latestSig.found && latestSig.dir && latestSig.dir !== pat.breakoutDir && latestSig.baseScore >= 19) {
            // A3: canlı (kapanmamış) mumdaki ters dönüş yalnız ön uyarıdır; skor tavanı uygulanmaz
            postBreakoutWarning = { name: latestSig.name, dir: latestSig.dir, idx: n - 1, preliminary: Boolean(liveLastBar) };
            desc = liveLastBar
                ? `${desc} ⚠ Son (kapanmamış) mumda olası ters dönüş: ${latestSig.name} — kapanış bekleniyor.`
                : `${desc} ⚠ Son mumda ters dönüş uyarısı: ${latestSig.name}.`;
        } else if (pat.retestConfirmed && pat.retestIdx !== null && pat.retestIdx > pat.breakoutIdx && pat.retestIdx < n) {
            const retSig = detectSingleBarPattern(bars, pat.retestIdx, null, false);
            if (retSig.found && retSig.dir === pat.breakoutDir && retSig.baseScore >= 18) {
                retestCandleConfirmed = true;
                score = Math.min(35, score + 4);
                desc = `${desc} ✓ Retest mumunda ek onay: ${retSig.name}.`;
            }
        }
    }

    // Düzeltme 4: Kırılım henüz yokken mum teyidi yalnızca destek/direnç yakınında tam puan alır
    let inZone = true;
    if (found && pat && pat.breakoutIdx === null && Number.isFinite(pat.curRes) && Number.isFinite(pat.curSup)) {
        const locH = Math.max(pat.curRes - pat.curSup, b.close * 0.01);
        const nearSupport = b.low <= pat.curSup + locH * 0.30;
        const nearResistance = b.high >= pat.curRes - locH * 0.30;
        const pushingRes = b.close >= pat.curRes - locH * 0.25;
        const pushingSup = b.close <= pat.curSup + locH * 0.25;
        inZone = dir === 'bull'
            ? (nearSupport || pushingRes)
            : dir === 'bear'
            ? (nearResistance || pushingSup)
            : false;

        if (!inZone) {
            score = Math.min(6, Math.max(2, Math.round(score * 0.25)));
            desc = `${desc} (Kanal ortasında, kritik çizgiye uzak — zayıf bölge)`;
        }
    }

    return { found, idx, name, conceptKey, dir, volRatio, score, desc, inZone, postBreakoutWarning, retestCandleConfirmed };
}

/**
 * Düzeltme 3: Mum teyidi yönü ile formasyon/işlem yönü uyumunu kontrol eder.
 * Ters yöndeki mum teyidi artı puan yerine 0 puan + ceza (-10) üretir.
 */
export function evaluateCandleAlignment(candle, dir, dirFromCandle = false) {
    if (!candle || !candle.found) {
        return { effectiveScore: 0, mod: 0, aligned: false, conflict: false };
    }
    // C: Yön mumdan alındıysa mum hem yönü belirleyip hem kendini teyit etmiş olur → yarım puan, "uyumlu" sayılmaz
    if (dirFromCandle && candle.dir && candle.dir === dir) {
        return { effectiveScore: Math.round((candle.score || 0) * 0.5), mod: 0, aligned: false, conflict: false, selfDirected: true };
    }
    if (!dir || !candle.dir || candle.dir === dir) {
        return { effectiveScore: candle.score || 0, mod: 0, aligned: true, conflict: false };
    }
    return { effectiveScore: 0, mod: -10, aligned: false, conflict: true };
}

/**
 * EMA50 / EMA200 Ana Trend Uyumu ve Parabolik Aşırı Uzama (Tükeniş) Ölçümü
 */
export function calcEmaStretch({ lastClose, e50, e200, lastAtr, dir }) {
    if (!Number.isFinite(lastClose) || !dir) {
        return { distAtr50: 0, aligned50: false, against50: false, aligned200: false, againstBoth: false, overextended: false };
    }
    const atr = Number.isFinite(lastAtr) && lastAtr > 0 ? lastAtr : lastClose * 0.02;
    const hasE50 = Number.isFinite(e50);
    const distAtr50 = hasE50
        ? Number((((dir === 'bull' ? (lastClose - e50) : (e50 - lastClose)) / atr)).toFixed(2))
        : 0;
    const aligned50 = hasE50 && (dir === 'bull' ? lastClose >= e50 : lastClose <= e50);
    const against50 = hasE50 && !aligned50;
    const aligned200 = Number.isFinite(e200) && (dir === 'bull' ? lastClose >= e200 : lastClose <= e200);
    const againstBoth = hasE50 && Number.isFinite(e200) && (
        dir === 'bull' ? (lastClose < e50 && lastClose < e200) : (lastClose > e50 && lastClose > e200)
    );
    const overextended = hasE50 && distAtr50 > 3.2;

    return { distAtr50, aligned50, against50, aligned200, againstBoth, overextended };
}

/**
 * Tazelik ağırlıklı RSI Puanlama (%30), Momentum Kırılımı (Failure Swing / 50-Cross) ve Çelişki Tespiti
 */
export function calcRsiScoreAndConflict(rsi, dir, emaStretch = null) {
    let rsiScore = 15;
    let conflict = false;
    if (!rsi || !dir || !Number.isFinite(rsi.lastRSI)) {
        return { rsiScore, conflict };
    }

    const isFreshNotExtended = Boolean(
        emaStretch &&
        !emaStretch.overextended &&
        Number.isFinite(emaStretch.distAtr50) &&
        emaStretch.distAtr50 <= 2.2
    );

    const r = rsi.lastRSI;
    if (dir === 'bull') {
        if (r >= 50 && r <= 68) rsiScore = 22;
        else if (r > 68 && r <= 74) rsiScore = 16;
        else if (r > 74) rsiScore = isFreshNotExtended ? 16 : 8;
        else if (r >= 40) rsiScore = 14;
        else rsiScore = 10;
    } else {
        if (r <= 50 && r >= 32) rsiScore = 22;
        else if (r < 32 && r >= 26) rsiScore = 16;
        else if (r < 26) rsiScore = isFreshNotExtended ? 16 : 8;
        else if (r <= 60) rsiScore = 14;
        else rsiScore = 10;
    }

    const sameSig = (rsi.signals || []).find(s => s.dir === dir);
    const oppSig = (rsi.signals || []).find(s => s.dir && s.dir !== dir);

    if (sameSig) {
        const w = Number.isFinite(sameSig.weight) ? sameSig.weight : 1.0;
        const turnBonus = sameSig.confirmedTurn ? 2 : 0;
        rsiScore += Math.round(8 * w) + turnBonus;
    }
    if (oppSig) {
        const w = Number.isFinite(oppSig.weight) ? oppSig.weight : 1.0;
        rsiScore -= Math.round(12 * w);
        conflict = true;
    }

    if (rsi.momentumShift && rsi.momentumShift.dir) {
        const shiftPts = rsi.momentumShift.type === 'failure_swing' ? 5 : 3;
        if (rsi.momentumShift.dir === dir) rsiScore += shiftPts;
        else rsiScore -= 3;
    }

    rsiScore = Math.max(0, Math.min(30, Math.round(rsiScore)));
    return { rsiScore, conflict };
}

/**
 * Yalın-5 Çekirdek Güvenlik Kalkanları (v6 Sadeleştirme — 1.400 piyasa / 630.000 mum doğrulamalı).
 * Aşırı tavan yığılmasını kaldırıp yalnızca isabeti, Kâr Faktörünü ve Net R'yi gerçekten artıran
 * 4 canlı + 1 Monte Carlo (toplam 5 Altın Kalkan) üzerinde çalışır:
 *   1) Temel Formasyon, Mum Tuzakları & Min R:R (kırılım onayı, düşük R:R, cılız/fitilli/tükeniş/ters mum)
 *   2) Hacim Katılımı (rvol < 1.05x hacimsiz kırılım)
 *   3) Testere / Verimsizlik Kalkanı (chopShieldTriggered)
 *   4) EMA50 Ana Trend Zemin Kuralı (dönüş formasyonları hariç)
 *   5) Monte Carlo Stop-Risk Kalkanı (applyForecastSafetyCap içinde)
 */
export function applySignalSafetyCaps({
    rawScore,
    pat,
    plan = null,
    qualMods = null,
    cdlAlign = null,
    candle = null,
    earningsDaysAway = null
}) {
    if (!pat) return { totalScore: 0, scoreCapped: false, capReasons: [], capCodes: [] };

    const initialScore = Math.max(0, Math.min(100, Math.round(rawScore)));
    let totalScore = initialScore;
    const capReasons = [];
    const capCodes = [];
    const applyCap = (limit, reason, code = '') => {
        if (initialScore > limit) {
            if (totalScore > limit) totalScore = limit;
            if (!capReasons.includes(reason)) capReasons.push(reason);
            if (code && !capCodes.includes(code)) capCodes.push(code);
        }
    };

    const isReversal = Boolean(pat.chartShape && pat.chartShape.kind === 'reversal');

    // 1) Temel Formasyon, Mum Tuzakları & Min R:R
    if (pat.breakoutIdx === null) {
        if (isReversal) applyCap(64, 'Boyun Kırılımı Bekleniyor', 'AWAITING_BREAKOUT');
        else applyCap(68, 'Kırılım Bekleniyor', 'AWAITING_BREAKOUT');
    }
    if (pat.isPreliminaryBreakout) applyCap(68, 'Mum Kapanışı Bekleniyor', 'PRELIMINARY_BREAKOUT');
    if (plan && plan.priceStatus && plan.priceStatus.code === 'sl_zone') applyCap(64, 'Stop Seviyesi İhlal Edildi', 'SL_BREACHED');
    if (plan && plan.lowRR) applyCap(64, plan.lowRr1 ? 'İlk Hedef R:R Düşük' : 'Düşük Risk/Ödül', 'LOW_RR');
    if (pat.isWeakBreakout) applyCap(63, 'Cılız Kırılım Mumu', 'WEAK_BREAKOUT');
    if (pat.isWeakCloseTrap) applyCap(62, 'Fitilli Zayıf Kapanış', 'WEAK_CLOSE_TRAP');
    if (pat.isExhaustionBreakout) applyCap(64, 'Tükeniş Kırılımı — Retest Bekle', 'EXHAUSTION');
    if (candle && candle.postBreakoutWarning && !candle.postBreakoutWarning.preliminary) {
        applyCap(60, `Ters Dönüş Mumu (${candle.postBreakoutWarning.name})`, 'COUNTER_CANDLE');
    }
    if (cdlAlign && cdlAlign.conflict) applyCap(58, 'Ters Mum Teyidi', 'COUNTER_CANDLE');

    // 2) Hacim Katılımı (>= 1.05x ortalama hacim)
    if (qualMods && qualMods.isLowVolBreakout) applyCap(66, 'Hacimsiz Kırılım', 'LOW_VOL');

    // 3) Testere / Verimsizlik Kalkanı
    if (qualMods && qualMods.chopShieldTriggered) {
        applyCap(
            66,
            qualMods.isMeanRevertingChop
                ? 'Testere / Geri Dönüşlü Piyasa'
                : 'Yatay / Verimsiz Piyasa (Kalkan)',
            'CHOP_SHIELD'
        );
    }

    // 4) EMA50 Ana Trend Zemin Kuralı (dönüş formasyonları muaf)
    if (qualMods && qualMods.ema50Against && !isReversal) {
        applyCap(66, 'EMA50 Ana Trendine Ters', 'EMA50_AGAINST');
    }

    // 5) Yaklaşan Bilanço Gap Kalkanı (O3: eşik earningsPolicy.js'te, işlem günüyle — hafta sonu körlüğüne karşı)
    if (Number.isFinite(earningsDaysAway) && isEarningsGapRisk(earningsDaysAway)) {
        applyCap(EARNINGS_SCORE_CAP, 'Yaklaşan Bilanço Gap Riski', 'EARNINGS_GAP');
    }

    // Not: plan.mtfWallBlocked bilgi/analist bayrağı olarak korunur; MTF duvarı TP1'i yeterince sıkıştırırsa
    // zaten yukarıdaki lowRR (rr1 < 1.05 / rr2 < 1.50) kalkanı devreye girer, ekstra 66 tavanı iyi kırılımları boğar.

    return {
        totalScore,
        scoreCapped: rawScore > totalScore,
        capReasons,
        capCodes
    };
}

/**
 * 5. Altın Kalkan — Monte Carlo Stop-Risk Kalkanı (v6 Yalın-5):
 * 500 senaryolu Monte Carlo simülasyonunda Stop olasılığı TP1 olasılığından
 * en az 15 puan yüksekse (Yüksek Stop Riski) skoru 66 ile sınırlar.
 * Not: Yön çatışması (forecastConflict) yalnızca bilgi/denetim amaçlı döndürülür;
 * kârlı ivme kırılımlarını boğmaması için artık sert tavan uygulamaz.
 * Haftalık (1W) grafikte tavan uygulanmaz: 518 hisse / 2010–2026 ablasyonunda tavanı kaldırmak üç dönemde de
 * R/işlemi artırdı (Kriz ve İleri Test'te %95 GA'da anlamlı). Risk bayrağı (mcStopRiskHigh) yine döner.
 */
export const MC_STOP_RISK_CAP_EXEMPT_TFS = Object.freeze(['1w']);

/**
 * F2: Stop-risk tavanı plan için sabit vadede ölçülür (yön netliğine göre seçilen "en verimli vade"ye bağlı değil).
 * 20 mum, simülasyonun en uzun vadesi; işlem simülasyonu (45 mum) süresine en yakın olanıdır.
 */
export const MC_STOP_RISK_HORIZON = 20;

/** Stop-risk tavanının kullandığı TP1/SL olasılıkları (sabit vade; yoksa en verimli vade, o da yoksa 10 mum). */
export function mcCapPlanOutcome(forecast) {
    if (!forecast || !forecast.ready || !forecast.horizons) return { tp1Pct: null, slPct: null };
    const fh = forecast.horizons[MC_STOP_RISK_HORIZON] || forecast.horizons[forecast.bestHorizon] || forecast.horizons[10];
    const po = fh && fh.planOutcome;
    return {
        tp1Pct: po && Number.isFinite(po.tp1Pct) ? po.tp1Pct : null,
        slPct: po && Number.isFinite(po.slPct) ? po.slPct : null
    };
}

export function applyForecastSafetyCap({
    totalScore,
    rawScore = totalScore,
    scoreCapped = false,
    capReasons = [],
    capCodes = [],
    dir = null,
    forecast = null,
    forecastDir = null,
    forecastTp1Pct = null,
    forecastSlPct = null,
    timeframe = null
}) {
    let fDir = forecastDir;
    let tp1Pct = Number.isFinite(forecastTp1Pct) ? forecastTp1Pct : null;
    let slPct = Number.isFinite(forecastSlPct) ? forecastSlPct : null;
    if (forecast && forecast.ready && forecast.horizons) {
        const fh = forecast.horizons[forecast.bestHorizon] || forecast.horizons[10];
        if (!fDir && fh) fDir = fh.direction;
        const capOutcome = mcCapPlanOutcome(forecast);
        if (tp1Pct === null) tp1Pct = capOutcome.tp1Pct;
        if (slPct === null) slPct = capOutcome.slPct;
    }
    const forecastConflict = Boolean(fDir && fDir !== 'neutral' && dir && fDir !== dir);
    const mcStopRiskHigh = Boolean(Number.isFinite(tp1Pct) && Number.isFinite(slPct) && (slPct - tp1Pct) >= 15);

    const baseScore = Number.isFinite(totalScore) ? totalScore : 0;
    let nextScore = baseScore;
    const nextReasons = Array.isArray(capReasons) ? [...capReasons] : [];
    const nextCodes = Array.isArray(capCodes) ? [...capCodes] : [];
    let nextCapped = Boolean(scoreCapped);

    const capExempt = MC_STOP_RISK_CAP_EXEMPT_TFS.includes(timeframe);
    if (mcStopRiskHigh && !capExempt && baseScore > 66) {
        nextScore = Math.min(nextScore, 66);
        nextCapped = true;
        if (!nextReasons.includes('Yüksek Stop Riski (Simülasyon)')) {
            nextReasons.push('Yüksek Stop Riski (Simülasyon)');
        }
        if (!nextCodes.includes('MC_HIGH_STOP_RISK')) {
            nextCodes.push('MC_HIGH_STOP_RISK');
        }
    }

    return {
        totalScore: nextScore,
        scoreCapped: nextCapped || (Number.isFinite(rawScore) && rawScore > nextScore),
        capReasons: nextReasons,
        capCodes: nextCodes,
        forecastConflict,
        mcStopRiskHigh
    };
}
