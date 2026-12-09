// =====================================================================
// SİSTEM ÖZ-DENETİM AJANI (CANLI SİNYAL DEFTERİ, MUM MUM DOĞRULAMA & KALİBRASYON)
// =====================================================================
// Sistemin kendi ürettiği tüm taze 70+ kırılım sinyallerini tarafsız kaydeder,
// tarayıcı kapalı kalsa bile aradaki gerçek mumları sırayla okuyarak:
// 1) Kronolojik TP1 / TP2 / Stop / Süre Aşımı sonucunu doğrular
// 2) MAE / MFE ve "Kıl Payı Stop (Stop Avı)" oranını ölçer
// 3) Bileşen bazlı A/B sınavı (Çifte Onay, Retest, Hacim, Trend, Skor) çıkarır
// 4) Tahmin Motorunun canlı yön & koridor isabetini ölçer
// 5) Son dönem performans kayması (Drift) uyarısı üretir

import { calcSupertrend } from './indicators.js?v=20261209a5';
import { classifyAsset } from './impactEngine.js?v=20261209a5';
import { isRadarItemActionable, isRadarItemDoubleConfirmed } from './radarUniverses.js?v=20261209a5';

export const STORAGE_AUDIT_KEY = 'fta_self_audit_v1';
export const MAX_AUDIT_RECORDS = 500;
export const DEFAULT_EXPIRY_BARS = 30;

const TF_SEC_MAP = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800 };

function round2(v) {
    return Number((Number(v) || 0).toFixed(2));
}

function getScoreBand(score) {
    const s = Number(score) || 0;
    if (s >= 80) return '80+';
    if (s >= 75) return '75–79';
    if (s >= AUDIT_PRIMARY_MIN_SCORE) return '70–74';
    return '55–69';
}

function normalizeAdxRegime(adxLast) {
    if (!adxLast || !Number.isFinite(adxLast.adx)) return 'Belirsiz';
    if (adxLast.adx >= 25) return 'Güçlü Trend';
    if (adxLast.adx >= 18) return 'Normal Trend';
    return 'Yatay / Zayıf';
}

function sanitizeScoreBreakdown(sb) {
    if (!sb || typeof sb !== 'object') return null;
    const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
    return {
        form: num(sb.form),
        candle: num(sb.candle),
        rsi: num(sb.rsi),
        mtf: num(sb.mtf),
        bench: num(sb.bench),
        impact: num(sb.impact),
        qualTotal: num(sb.qualTotal)
    };
}

/**
 * Ana grafik veya Sinyal Radarından üretilen taze 70+ onaylı kırılım sinyalini
 * (veya allowShadow: true iken 55–69 gölge kalibrasyon sinyalini) standart bir Öz-Denetim kaydına çevirir.
 */
export const AUDIT_PRIMARY_MIN_SCORE = 70;

export function buildAuditRecord({
    symbol,
    tf = '1d',
    source = 'chart',
    signalBarTime,
    price,
    pat,
    candle,
    plan,
    adxLast,
    totalScore,
    qualMods = null,
    forecast = null,
    radarItem = null,
    scoreBreakdown = null,
    allowShadow = false
} = {}) {
    if (!symbol || !pat || !plan || !plan.dir) return null;
    const numScore = Number(totalScore);
    const isShadow = Boolean(allowShadow && numScore >= 55 && numScore < AUDIT_PRIMARY_MIN_SCORE);
    if (numScore < AUDIT_PRIMARY_MIN_SCORE && !isShadow) return null;

    // Kırılmamış veya bayatlamış (TP1/TP2/SL/Geç Giriş/Düşük R:R) sinyalleri kaydetme
    const hasBreakout = Boolean(pat.breakoutDir || (radarItem && radarItem.hasBreakout));
    if (!hasBreakout || pat.isPreliminaryBreakout) return null;
    const statusCode = (plan.priceStatus && plan.priceStatus.code) || (radarItem && radarItem.statusCode) || null;
    if (!isRadarItemActionable({ error: null, pat, plan, statusCode })) return null;

    const dir = plan.dir;
    const entry = Number(plan.entry);
    const sl = Number(plan.sl);
    const tp1 = Number(plan.tp1);
    const tp2 = Number(plan.tp2);
    const riskDist = Math.abs(entry - sl);
    if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(tp1) || !Number.isFinite(tp2) || riskDist <= 0) {
        return null;
    }

    const cleanSym = String(symbol).toUpperCase().trim();
    const cleanTf = String(tf || '1d').toLowerCase().trim();
    const assetSpec = classifyAsset(cleanSym);

    // Tahmin Motoru anlık mührü (chart forecast nesnesi veya radarItem özet alanları)
    let forecastGrade = null;
    let forecastDir = null;
    let forecastHorizon = 10;
    let forecastBearPrice = null;
    let forecastBullPrice = null;
    let forecastTp1Pct = null;
    let forecastUpPct = null;
    let forecastDownPct = null;

    if (forecast && forecast.ready) {
        const fh = forecast.horizons[forecast.bestHorizon] || forecast.horizons[10];
        forecastGrade = forecast.confidenceGrade || null;
        forecastHorizon = fh ? fh.horizon : (forecast.bestHorizon || 10);
        forecastDir = fh ? fh.direction : null;
        forecastBearPrice = fh && Number.isFinite(fh.bearPrice) ? fh.bearPrice : null;
        forecastBullPrice = fh && Number.isFinite(fh.bullPrice) ? fh.bullPrice : null;
        forecastTp1Pct = fh && fh.planOutcome && Number.isFinite(fh.planOutcome.tp1Pct) ? fh.planOutcome.tp1Pct : null;
        forecastUpPct = fh && Number.isFinite(fh.upPct) ? fh.upPct : null;
        forecastDownPct = fh && Number.isFinite(fh.downPct) ? fh.downPct : null;
    } else if (radarItem && radarItem.forecastGrade) {
        forecastGrade = radarItem.forecastGrade;
        forecastHorizon = radarItem.forecastHorizon || 10;
        forecastDir = radarItem.forecastDir || null;
        forecastTp1Pct = Number.isFinite(radarItem.forecastTp1Pct) ? radarItem.forecastTp1Pct : null;
        forecastUpPct = Number.isFinite(radarItem.forecastUpPct) ? radarItem.forecastUpPct : null;
        forecastDownPct = Number.isFinite(radarItem.forecastDownPct) ? radarItem.forecastDownPct : null;
    }

    const doubleConfirmed = isRadarItemDoubleConfirmed({
        error: null,
        pat,
        plan,
        statusCode,
        totalScore,
        hasBreakout: true,
        dir,
        forecastGrade,
        forecastDir
    });
    const forecastConflict = Boolean(forecastDir && forecastDir !== 'neutral' && dir && forecastDir !== dir);

    const q = qualMods || radarItem || {};
    const barTs = Number(signalBarTime) || Math.floor(Date.now() / 1000);
    const cleanBreakdown = sanitizeScoreBreakdown(scoreBreakdown || (radarItem && radarItem.scoreBreakdown));

    return {
        id: `aud_${barTs}_${cleanSym}_${cleanTf}_${Math.random().toString(36).slice(2, 6)}`,
        dedupKey: `${cleanSym}|${cleanTf}|${dir}|${pat.name}`,
        recordedAt: Date.now(),
        signalBarTime: barTs,
        source: source === 'radar' ? 'radar' : 'chart',
        symbol: cleanSym,
        marketBucket: (assetSpec && assetSpec.labelTr) || 'Genel',
        tf: cleanTf,
        dir,
        patName: pat.name || 'Formasyon',
        candleName: candle && candle.found ? candle.name : 'Mum Teyidi Yok',
        score: numScore,
        scoreBand: getScoreBand(numScore),
        isShadow,
        scoreBreakdown: cleanBreakdown,
        priceAtSignal: Number.isFinite(Number(price)) ? Number(price) : entry,
        entry,
        sl,
        tp1,
        tp2,
        rr1: Number.isFinite(plan.rr1) ? round2(plan.rr1) : round2(Math.abs(tp1 - entry) / riskDist),
        rr2: Number.isFinite(plan.rr2) ? round2(plan.rr2) : round2(Math.abs(tp2 - entry) / riskDist),
        riskDist,
        adxRegime: normalizeAdxRegime(adxLast),
        adxVal: adxLast && Number.isFinite(adxLast.adx) ? round2(adxLast.adx) : null,
        flags: {
            doubleConfirmed,
            forecastConflict,
            retestConfirmed: Boolean(pat.retestConfirmed || (radarItem && radarItem.retestConfirmed)),
            trendAligned: Boolean(q.trendAligned),
            vcpConfirmed: Boolean(q.vcpConfirmed),
            obvAligned: Boolean(q.obvAligned),
            strongVolume: Boolean(pat.isStrongBreakoutClose || (radarItem && radarItem.isStrongBreakoutClose)),
            structureAligned: Boolean(q.structureAligned),
            liquiditySweep: Boolean((pat.liquiditySweep && pat.liquiditySweep.dir === dir) || (radarItem && radarItem.liquiditySweep))
        },
        forecast: forecastGrade ? {
            grade: forecastGrade,
            dir: forecastDir,
            horizon: forecastHorizon,
            bearPrice: forecastBearPrice,
            bullPrice: forecastBullPrice,
            tp1Pct: forecastTp1Pct,
            upPct: forecastUpPct,
            downPct: forecastDownPct
        } : null,
        // Canlı doğrulama alanları
        status: 'OPEN', // OPEN | TP1_OPEN | TP2 | TP1_BE | SL | EXPIRED
        hitTp1: false,
        realizedR: null,
        liveR: 0,
        barsElapsed: 0,
        barsToTp1: null,
        barsToClose: null,
        maeR: 0,
        mfeR: 0,
        stoppedThenTp1: false,
        forecastEvaluated: false,
        forecastDirHit: null,
        forecastCorridorHit: null,
        lastPrice: Number.isFinite(Number(price)) ? Number(price) : entry,
        lastVerifiedAt: Date.now()
    };
}

const MAX_PRIMARY_AUDIT_RECORDS = 350;
const MAX_SHADOW_AUDIT_RECORDS = 150;

/**
 * Aynı sinyali tekrar kaydetmeden (dedup) listeye ekler.
 * Gerçek 70+ kayıtlar (en fazla 350) ve gölge 55–69 kayıtlar (en fazla 150) ayrı kotalarda tutulur;
 * gölge kayıtlar asla gerçek 70+ kayıtları listeden itmez.
 * Dönen değer: { added: boolean, records: Array }
 */
export function appendAuditRecordIfNew(records = [], candidate) {
    const list = Array.isArray(records) ? [...records] : [];
    if (!candidate || !candidate.dedupKey) return { added: false, records: list };

    const tfSec = TF_SEC_MAP[candidate.tf] || 86400;
    const dedupWindowSec = tfSec * 10;

    const exists = list.some(r => {
        if (!r || r.dedupKey !== candidate.dedupKey) return false;
        if (r.status === 'OPEN' || r.status === 'TP1_OPEN') return true;
        return Math.abs((Number(candidate.signalBarTime) || 0) - (Number(r.signalBarTime) || 0)) <= dedupWindowSec;
    });

    if (exists) return { added: false, records: list };
    list.unshift(candidate);

    const out = [];
    let primaryCnt = 0;
    let shadowCnt = 0;
    for (const r of list) {
        if (!r) continue;
        if (r.isShadow) {
            if (shadowCnt >= MAX_SHADOW_AUDIT_RECORDS) continue;
            shadowCnt++;
            out.push(r);
        } else {
            if (primaryCnt >= MAX_PRIMARY_AUDIT_RECORDS) continue;
            primaryCnt++;
            out.push(r);
        }
        if (out.length >= MAX_AUDIT_RECORDS) break;
    }

    return {
        added: true,
        records: out
    };
}

/**
 * Tek bir öz-denetim kaydını, sinyal anından sonra oluşan gerçek OHLC mumlarıyla
 * kronolojik (mum mum) doğrular. Tarayıcı kapalı kalmış olsa bile aradaki tüm
 * Stop, TP1, TP2, Kıl Payı Stop (Stop Avı), Süre Aşımı ve Tahmin sonuçlarını eksiksiz hesaplar.
 */
export function verifyAuditRecordWithBars(record, bars = [], { expiryBars = DEFAULT_EXPIRY_BARS, feePct = 0.0015 } = {}) {
    if (!record || !Array.isArray(bars) || !bars.length) return record;
    const riskDist = Number(record.riskDist) || Math.abs(record.entry - record.sl);
    if (!Number.isFinite(riskDist) || riskDist <= 0) return record;

    const sortedBars = bars
        .filter(b => b && Number.isFinite(Number(b.time)))
        .sort((a, b) => Number(a.time) - Number(b.time));
    const sigTime = Number(record.signalBarTime);
    const future = [];
    for (let idx = 0; idx < sortedBars.length; idx++) {
        if (Number(sortedBars[idx].time) > sigTime) {
            future.push({ bar: sortedBars[idx], fullIdx: idx });
        }
    }

    if (!future.length) {
        return { ...record, lastVerifiedAt: Date.now() };
    }

    const isBull = record.dir === 'bull';
    const entry = Number(record.entry);
    const sl = Number(record.sl);
    const tp1 = Number(record.tp1);
    const tp2 = Number(record.tp2);
    const rr1 = Number(record.rr1) || (Math.abs(tp1 - entry) / riskDist);
    const rr2 = Number(record.rr2) || (Math.abs(tp2 - entry) / riskDist);
    const feeR = feePct > 0 ? ((entry * feePct) / riskDist) : 0;
    const tp1MaxBars = Math.max(expiryBars * 2, 60);

    let status = 'OPEN';
    let hitTp1 = false;
    let realizedR = null;
    let barsToTp1 = null;
    let barsToClose = null;
    let slBarIdx = -1;
    let maeR = 0;
    let mfeR = 0;

    for (let i = 0; i < future.length; i++) {
        const b = future[i].bar;
        const barNum = i + 1;

        if (status === 'OPEN' || status === 'TP1_OPEN') {
            const adv = isBull ? (entry - b.low) / riskDist : (b.high - entry) / riskDist;
            const fav = isBull ? (b.high - entry) / riskDist : (entry - b.low) / riskDist;
            if (adv > maeR) maeR = adv;
            if (fav > mfeR) mfeR = fav;

            if (!hitTp1) {
                const hitSl = isBull ? b.low <= sl : b.high >= sl;
                const hit1 = isBull ? b.high >= tp1 : b.low <= tp1;
                const hit2 = isBull ? b.high >= tp2 : b.low <= tp2;

                // Muhafazakâr kural: Aynı mumda hem SL hem TP1 değerse önce SL sayılır (gap kayması dahil)
                if (hitSl) {
                    const hasGap = Number.isFinite(b.open) && (isBull ? b.open < sl : b.open > sl);
                    const gapLoss = hasGap ? Math.min(2.5, Math.abs(entry - b.open) / riskDist) : 1.0;
                    status = 'SL';
                    realizedR = round2(-gapLoss - feeR);
                    barsToClose = barNum;
                    slBarIdx = i;
                    break;
                }
                if (hit2) {
                    hitTp1 = true;
                    barsToTp1 = barNum;
                    status = 'TP2';
                    realizedR = round2(0.20 * rr1 + 0.80 * rr2 - feeR);
                    barsToClose = barNum;
                    break;
                }
                if (hit1) {
                    hitTp1 = true;
                    barsToTp1 = barNum;
                    status = 'TP1_OPEN';
                }
            } else {
                // TP1 görüldükten sonra stop başabaş (entry) seviyesinde izlenir
                const hitBe = isBull ? b.low <= entry : b.high >= entry;
                const hit2 = isBull ? b.high >= tp2 : b.low <= tp2;

                if (hitBe) {
                    // Aynı mumda hem BE hem TP2 değerse muhafazakâr olarak BE yazılır
                    status = 'TP1_BE';
                    realizedR = round2(0.20 * rr1 - feeR);
                    barsToClose = barNum;
                    break;
                }
                if (hit2) {
                    status = 'TP2';
                    realizedR = round2(0.20 * rr1 + 0.80 * rr2 - feeR);
                    barsToClose = barNum;
                    break;
                }
                // TP1_OPEN sonsuza kadar açık kalmasın: uzun süre sonunda ağırlıklı R ile kapat
                if (barNum >= tp1MaxBars) {
                    const curR = isBull ? (b.close - entry) / riskDist : (entry - b.close) / riskDist;
                    status = 'TP1_BE';
                    realizedR = round2(0.20 * rr1 + 0.80 * Math.max(0, curR) - feeR);
                    barsToClose = barNum;
                    break;
                }
            }

            // Süre aşımı (Zombi sinyal): expiryBars boyunca ne SL ne TP1 görülmediyse kapat
            if (status === 'OPEN' && barNum >= expiryBars) {
                status = 'EXPIRED';
                const expR = isBull ? (b.close - entry) / riskDist : (entry - b.close) / riskDist;
                realizedR = round2(expR - feeR);
                barsToClose = barNum;
                break;
            }
        }
    }

    // Paralel Supertrend (10, 3) Koşucu Doğrulaması (TP1'de %20 kâr al + kalan %80 trend takibi)
    let runnerR = realizedR;
    if (hitTp1 && sortedBars.length >= 15) {
        const stData = calcSupertrend(sortedBars, 10, 3.0);
        if (stData && stData.ready) {
            let trailStop = entry;
            let runnerHit = false;
            let tp1SeenRun = false;
            const maxRunBars = Math.min(future.length, Math.max(expiryBars * 2, 60));
            for (let i = 0; i < maxRunBars; i++) {
                const b = future[i].bar;
                const fIdx = future[i].fullIdx;
                if (!tp1SeenRun) {
                    if (isBull ? b.high >= tp1 : b.low <= tp1) tp1SeenRun = true;
                    continue;
                }
                const prevStDir = fIdx > 0 ? stData.dir[fIdx - 1] : 0;
                const prevStLine = fIdx > 0 ? stData.line[fIdx - 1] : null;
                if (Number.isFinite(prevStLine)) {
                    if (isBull && prevStDir === 1) trailStop = Math.max(entry, trailStop, prevStLine);
                    else if (!isBull && prevStDir === -1) trailStop = Math.min(entry, trailStop, prevStLine);
                }
                const hitTrail = isBull ? (b.low <= trailStop) : (b.high >= trailStop);
                if (hitTrail) {
                    const fillPx = isBull
                        ? (Number.isFinite(b.open) && b.open < trailStop ? b.open : trailStop)
                        : (Number.isFinite(b.open) && b.open > trailStop ? b.open : trailStop);
                    const rawPart2R = isBull ? (fillPx - entry) / riskDist : (entry - fillPx) / riskDist;
                    const part2R = Math.max(-2.5, rawPart2R);
                    runnerR = round2(0.20 * rr1 + 0.80 * part2R - feeR);
                    runnerHit = true;
                    break;
                }
                if ((isBull && stData.dir[fIdx] === -1) || (!isBull && stData.dir[fIdx] === 1)) {
                    const rawPart2R = isBull ? (b.close - entry) / riskDist : (entry - b.close) / riskDist;
                    const part2R = Math.max(-2.5, rawPart2R);
                    runnerR = round2(0.20 * rr1 + 0.80 * part2R - feeR);
                    runnerHit = true;
                    break;
                }
            }
            if (!runnerHit && tp1SeenRun && maxRunBars > 0) {
                const lastRunBar = future[maxRunBars - 1].bar;
                const rawPart2R = isBull ? (lastRunBar.close - entry) / riskDist : (entry - lastRunBar.close) / riskDist;
                const part2R = Math.max(-2.5, rawPart2R);
                runnerR = round2(0.20 * rr1 + 0.80 * part2R - feeR);
            }
        }
    }

    // Kıl Payı Stop (Stop Avı) denetimi: SL olduktan sonraki 10 mum içinde TP1'e dönmüş mü?
    let stoppedThenTp1 = false;
    if (status === 'SL' && slBarIdx >= 0) {
        const lookEnd = Math.min(future.length, slBarIdx + 1 + 10);
        for (let j = slBarIdx + 1; j < lookEnd; j++) {
            const b = future[j].bar;
            if (isBull ? b.high >= tp1 : b.low <= tp1) {
                stoppedThenTp1 = true;
                break;
            }
        }
    }

    // Tahmin Motoru canlı doğrulaması (horizon mumu dolduğunda)
    let forecastEvaluated = Boolean(record.forecastEvaluated);
    let forecastDirHit = record.forecastDirHit ?? null;
    let forecastCorridorHit = record.forecastCorridorHit ?? null;
    if (record.forecast && record.forecast.horizon > 0 && future.length >= record.forecast.horizon) {
        const hBar = future[record.forecast.horizon - 1].bar;
        const refPrice = Number(record.priceAtSignal) || entry;
        forecastEvaluated = true;
        if (record.forecast.dir === 'bull') {
            forecastDirHit = hBar.close > refPrice;
        } else if (record.forecast.dir === 'bear') {
            forecastDirHit = hBar.close < refPrice;
        } else {
            forecastDirHit = null;
        }
        if (Number.isFinite(record.forecast.bearPrice) && Number.isFinite(record.forecast.bullPrice)) {
            const lo = Math.min(record.forecast.bearPrice, record.forecast.bullPrice);
            const hi = Math.max(record.forecast.bearPrice, record.forecast.bullPrice);
            forecastCorridorHit = hBar.close >= lo && hBar.close <= hi;
        }
    }

    const lastBar = future[future.length - 1].bar;
    const curRawR = isBull ? (lastBar.close - entry) / riskDist : (entry - lastBar.close) / riskDist;
    const liveR = status === 'TP1_OPEN'
        ? round2(0.20 * rr1 + 0.80 * Math.max(0, curRawR))
        : realizedR !== null
        ? realizedR
        : round2(curRawR);

    return {
        ...record,
        status,
        hitTp1,
        realizedR,
        runnerR,
        liveR,
        barsElapsed: future.length,
        barsToTp1,
        barsToClose,
        maeR: round2(Math.max(0, maeR)),
        mfeR: round2(Math.max(0, mfeR)),
        stoppedThenTp1,
        forecastEvaluated,
        forecastDirHit,
        forecastCorridorHit,
        lastPrice: lastBar.close,
        lastVerifiedAt: Date.now()
    };
}

function isClosedStatus(st) {
    return st === 'TP2' || st === 'TP1_BE' || st === 'SL' || st === 'EXPIRED';
}

function isWinRecord(r) {
    if (r.status === 'TP2' || r.status === 'TP1_BE') return true;
    if (r.status === 'EXPIRED') return (Number(r.realizedR) || 0) > 0;
    return false;
}

function aggGroup(list, keyFn) {
    const map = {};
    for (const r of list) {
        const k = keyFn(r);
        if (!k) continue;
        if (!map[k]) map[k] = { key: k, count: 0, wins: 0, netR: 0, grossWin: 0, grossLoss: 0 };
        const g = map[k];
        const rv = Number(r.realizedR) || 0;
        g.count++;
        if (isWinRecord(r)) g.wins++;
        g.netR += rv;
        if (rv > 0) g.grossWin += rv;
        else if (rv < 0) g.grossLoss += Math.abs(rv);
    }
    return Object.values(map)
        .map(g => ({
            key: g.key,
            count: g.count,
            wins: g.wins,
            winRate: g.count > 0 ? Math.round((g.wins / g.count) * 100) : 0,
            netR: round2(g.netR),
            avgR: g.count > 0 ? round2(g.netR / g.count) : 0,
            profitFactor: g.grossLoss > 0 ? round2(g.grossWin / g.grossLoss) : (g.grossWin > 0 ? 9.99 : 0)
        }))
        .sort((a, b) => b.netR - a.netR || b.winRate - a.winRate);
}

function summarizeSubset(label, subset) {
    const count = subset.length;
    if (!count) return { label, count: 0, wins: 0, winRate: 0, netR: 0, avgR: 0 };
    const wins = subset.filter(isWinRecord).length;
    const netR = subset.reduce((s, r) => s + (Number(r.realizedR) || 0), 0);
    return {
        label,
        count,
        wins,
        winRate: Math.round((wins / count) * 100),
        netR: round2(netR),
        avgR: round2(netR / count)
    };
}

/**
 * Tüm Öz-Denetim defterinden kapsamlı sistem karnesi, A/B bileşen sınavı,
 * MAE/MFE stop-avı oranı, Tahmin Motoru canlı isabeti ve Drift uyarısı üretir.
 */
export function computeSelfAuditReport(records = []) {
    const rawAll = Array.isArray(records) ? records.filter(Boolean) : [];
    const all = rawAll.filter(r => !r.isShadow);
    const shadowClosed = rawAll
        .filter(r => Boolean(r.isShadow) && isClosedStatus(r.status))
        .sort((a, b) => (Number(a.signalBarTime) || 0) - (Number(b.signalBarTime) || 0));
    const closed = all
        .filter(r => isClosedStatus(r.status))
        .sort((a, b) => (Number(a.signalBarTime) || 0) - (Number(b.signalBarTime) || 0));
    const open = all.filter(r => !isClosedStatus(r.status));

    const tp2 = closed.filter(r => r.status === 'TP2').length;
    const tp1Be = closed.filter(r => r.status === 'TP1_BE').length;
    const sl = closed.filter(r => r.status === 'SL').length;
    const expired = closed.filter(r => r.status === 'EXPIRED').length;
    const wins = closed.filter(isWinRecord).length;
    const losses = closed.length - wins;

    let grossWin = 0;
    let grossLoss = 0;
    let runnerGrossWin = 0;
    let runnerGrossLoss = 0;
    let runnerEq = 0;
    let eq = 0;
    let peak = 0;
    let maxDd = 0;
    let tp1BarsSum = 0;
    let tp1BarsCnt = 0;
    let maeSum = 0;
    let mfeSum = 0;
    let stopHuntCnt = 0;
    let nearMissCnt = 0;

    for (const r of closed) {
        const rv = Number(r.realizedR) || 0;
        const rrv = Number.isFinite(Number(r.runnerR)) ? Number(r.runnerR) : rv;
        if (rv > 0) grossWin += rv;
        else if (rv < 0) grossLoss += Math.abs(rv);
        if (rrv > 0) runnerGrossWin += rrv;
        else if (rrv < 0) runnerGrossLoss += Math.abs(rrv);
        runnerEq += rrv;
        eq += rv;
        if (eq > peak) peak = eq;
        if (peak - eq > maxDd) maxDd = peak - eq;

        if (Number.isFinite(r.barsToTp1) && r.barsToTp1 > 0) {
            tp1BarsSum += r.barsToTp1;
            tp1BarsCnt++;
        }
        maeSum += Number(r.maeR) || 0;
        mfeSum += Number(r.mfeR) || 0;

        if (r.status === 'SL') {
            if (r.stoppedThenTp1) stopHuntCnt++;
            if ((Number(r.mfeR) || 0) >= 0.7 * (Number(r.rr1) || 1.2)) nearMissCnt++;
        }
    }

    const closedCount = closed.length;
    const winRate = closedCount > 0 ? Math.round((wins / closedCount) * 100) : 0;
    const netR = round2(eq);
    const expectancyR = closedCount > 0 ? round2(eq / closedCount) : 0;
    const profitFactor = grossLoss > 0 ? round2(grossWin / grossLoss) : (grossWin > 0 ? 9.99 : 0);
    const runnerNetR = round2(runnerEq);
    const runnerProfitFactor = runnerGrossLoss > 0 ? round2(runnerGrossWin / runnerGrossLoss) : (runnerGrossWin > 0 ? 9.99 : 0);
    const avgBarsToTp1 = tp1BarsCnt > 0 ? round2(tp1BarsSum / tp1BarsCnt) : null;
    const avgMaeR = closedCount > 0 ? round2(maeSum / closedCount) : 0;
    const avgMfeR = closedCount > 0 ? round2(mfeSum / closedCount) : 0;
    const stopHuntRatePct = sl > 0 ? Math.round((stopHuntCnt / sl) * 100) : 0;
    const nearMissRatePct = sl > 0 ? Math.round((nearMissCnt / sl) * 100) : 0;

    // A/B Bileşen Katkı Sınavı
    const f = r => r.flags || {};
    const componentAudit = [
        summarizeSubset(`🎯 Çifte Onaylı (${AUDIT_PRIMARY_MIN_SCORE}+ & Tahmin A/B)`, closed.filter(r => f(r).doubleConfirmed)),
        summarizeSubset(`Normal ${AUDIT_PRIMARY_MIN_SCORE}+ (Çifte Onaysız)`, closed.filter(r => !f(r).doubleConfirmed && !f(r).forecastConflict)),
        summarizeSubset('⚠ Tahmin Çatışmalı', closed.filter(r => f(r).forecastConflict)),
        summarizeSubset('Retest Onaylı', closed.filter(r => f(r).retestConfirmed)),
        summarizeSubset('İlk Kırılım (Retestsiz)', closed.filter(r => !f(r).retestConfirmed)),
        summarizeSubset('Güçlü Hacim Kapanışı', closed.filter(r => f(r).strongVolume)),
        summarizeSubset('Trend Uyumlu', closed.filter(r => f(r).trendAligned)),
        summarizeSubset('OBV Uyumlu', closed.filter(r => f(r).obvAligned)),
        summarizeSubset('Skor 80+', closed.filter(r => r.score >= 80)),
        summarizeSubset('Skor 75–79', closed.filter(r => r.score >= 75 && r.score < 80)),
        summarizeSubset(`Skor ${AUDIT_PRIMARY_MIN_SCORE}–74`, closed.filter(r => r.score < 75)),
        summarizeSubset(`👻 Gölge Grup (55–${AUDIT_PRIMARY_MIN_SCORE - 1})`, shadowClosed)
    ];

    // Tahmin Motoru Canlı Sınavı
    const fcEval = all.filter(r => r.forecast && r.forecastEvaluated && r.forecastDirHit !== null);
    const fcDirHits = fcEval.filter(r => r.forecastDirHit === true).length;
    const fcCorrEval = all.filter(r => r.forecast && r.forecastEvaluated && r.forecastCorridorHit !== null);
    const fcCorrHits = fcCorrEval.filter(r => r.forecastCorridorHit === true).length;
    const fcByGrade = ['A', 'B', 'C', 'D'].map(g => {
        const sub = fcEval.filter(r => r.forecast.grade === g);
        const h = sub.filter(r => r.forecastDirHit === true).length;
        return {
            grade: g,
            count: sub.length,
            dirHitRate: sub.length > 0 ? Math.round((h / sub.length) * 100) : 0
        };
    });

    const forecastAudit = {
        evaluatedCount: fcEval.length,
        dirHitRate: fcEval.length > 0 ? Math.round((fcDirHits / fcEval.length) * 100) : 0,
        corridorEvaluatedCount: fcCorrEval.length,
        corridorHitRate: fcCorrEval.length > 0 ? Math.round((fcCorrHits / fcCorrEval.length) * 100) : 0,
        byGrade: fcByGrade
    };

    // Performans Kayması (Drift) Erken Uyarısı
    let drift = { status: 'insufficient', label: 'Drift ölçümü için en az 12 kapanan sinyal gerekli', recentWinRate: null, recentAvgR: null };
    if (closedCount >= 12) {
        const winSize = Math.min(15, Math.max(8, Math.floor(closedCount * 0.4)));
        const recent = closed.slice(-winSize);
        const rWins = recent.filter(isWinRecord).length;
        const rWr = Math.round((rWins / recent.length) * 100);
        const rAvgR = round2(recent.reduce((s, r) => s + (Number(r.realizedR) || 0), 0) / recent.length);
        if ((winRate - rWr >= 15) || (rAvgR <= -0.25 && expectancyR >= 0)) {
            drift = {
                status: 'warning',
                label: `⚠ Performans Kayması: Genel isabet %${winRate} iken son ${recent.length} sinyalde %${rWr} (${rAvgR >= 0 ? '+' : ''}${rAvgR}R) seviyesine geriledi — piyasa karakteri değişmiş olabilir.`,
                recentWinRate: rWr,
                recentAvgR: rAvgR
            };
        } else if (rWr - winRate >= 10 && rAvgR > 0.2) {
            drift = {
                status: 'hot',
                label: `🔥 Sistem Formda: Son ${recent.length} sinyalde isabet %${rWr} (+${rAvgR}R/işlem) — genel ortalamanın üstünde.`,
                recentWinRate: rWr,
                recentAvgR: rAvgR
            };
        } else {
            drift = {
                status: 'stable',
                label: `✓ Kararlı Performans: Son ${recent.length} sinyalde %${rWr} isabet (${rAvgR >= 0 ? '+' : ''}${rAvgR}R/işlem) — genel ortalamayla uyumlu.`,
                recentWinRate: rWr,
                recentAvgR: rAvgR
            };
        }
    }

    return {
        total: all.length,
        openCount: open.length,
        closedCount,
        shadowCount: shadowClosed.length,
        tp2,
        tp1Be,
        sl,
        expired,
        wins,
        losses,
        winRate,
        netR,
        expectancyR,
        profitFactor,
        runnerNetR,
        runnerProfitFactor,
        maxDrawdownR: round2(maxDd),
        avgBarsToTp1,
        avgMaeR,
        avgMfeR,
        stopHuntCnt,
        stopHuntRatePct,
        nearMissCnt,
        nearMissRatePct,
        componentAudit,
        forecastAudit,
        byRegime: aggGroup(closed, r => r.adxRegime),
        byMarket: aggGroup(closed, r => r.marketBucket),
        byTimeframe: aggGroup(closed, r => String(r.tf || '1d').toUpperCase()),
        byDirection: aggGroup(closed, r => r.dir === 'bull' ? 'LONG' : 'SHORT'),
        byPattern: aggGroup(closed, r => r.patName),
        drift
    };
}

/**
 * Öz-Denetim defterini JSON yedek metnine dönüştürür ve geri yükler.
 */
export function exportAuditJson(records = []) {
    return JSON.stringify({
        schema: 'fta_self_audit_v1',
        exportedAt: new Date().toISOString(),
        count: Array.isArray(records) ? records.length : 0,
        records: Array.isArray(records) ? records : []
    }, null, 2);
}

export function importAuditJson(rawText, existingRecords = []) {
    const parsed = JSON.parse(String(rawText || ''));
    const incoming = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.records) ? parsed.records : null);
    if (!incoming) throw new Error('Geçerli Öz-Denetim yedek dosyası bulunamadı.');

    const byId = new Map();
    for (const r of (Array.isArray(existingRecords) ? existingRecords : [])) {
        if (r && r.id) byId.set(r.id, r);
    }
    let added = 0;
    for (const r of incoming) {
        if (!r || !r.id || !r.symbol || !Number.isFinite(Number(r.entry))) continue;
        if (!byId.has(r.id)) added++;
        byId.set(r.id, r);
    }
    const merged = Array.from(byId.values())
        .sort((a, b) => (Number(b.recordedAt) || 0) - (Number(a.recordedAt) || 0))
        .slice(0, MAX_AUDIT_RECORDS);
    return { added, total: merged.length, records: merged };
}

/**
 * Excel'de Türkçe karakter sorunu olmadan açılan UTF-8 BOM'lu CSV çıktısı üretir.
 */
export function exportAuditCsv(records = []) {
    const esc = v => {
        const s = v === null || v === undefined ? '' : String(v);
        return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
        'Tarih', 'Sembol', 'Piyasa', 'Vade', 'Yon', 'Formasyon', 'Skor', 'CifteOnay',
        'Rejim', 'Giris', 'Stop', 'TP1', 'TP2', 'Durum', 'NetR', 'MAE_R', 'MFE_R',
        'StopAvi', 'TP1_Mum', 'TahminDerece', 'TahminTuttu'
    ];
    const rows = (Array.isArray(records) ? records : []).map(r => [
        new Date(r.recordedAt || Date.now()).toISOString().slice(0, 16).replace('T', ' '),
        r.symbol,
        r.marketBucket || '',
        String(r.tf || '').toUpperCase(),
        r.dir === 'bull' ? 'LONG' : 'SHORT',
        r.patName || '',
        r.score,
        r.flags && r.flags.doubleConfirmed ? 'Evet' : 'Hayir',
        r.adxRegime || '',
        r.entry,
        r.sl,
        r.tp1,
        r.tp2,
        r.status,
        r.realizedR !== null && r.realizedR !== undefined ? r.realizedR : r.liveR,
        r.maeR,
        r.mfeR,
        r.stoppedThenTp1 ? 'Evet' : 'Hayir',
        r.barsToTp1 ?? '',
        r.forecast ? r.forecast.grade : '',
        r.forecastEvaluated ? (r.forecastDirHit ? 'Evet' : 'Hayir') : ''
    ].map(esc).join(','));
    return '\uFEFF' + [header.join(','), ...rows].join('\n');
}
