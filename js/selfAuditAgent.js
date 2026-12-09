// =====================================================================
// SİSTEM ÖZ-DENETİM AJANI (CANLI SİNYAL DEFTERİ, MUM MUM DOĞRULAMA & KALİBRASYON)
// =====================================================================
// Sistemin kendi ürettiği tüm taze 70+ kırılım sinyallerini tarafsız kaydeder,
// tarayıcı kapalı kalsa bile aradaki gerçek mumları sırayla okuyarak:
// 1) Kronolojik TP1 / TP2 / Stop / Süre Aşımı sonucunu doğrular
// 2) MAE / MFE ve "Kıl Payı Stop (Stop Avı)" oranını ölçer
// 3) Bileşen bazlı A/B sınavı (Çifte Onay, Retest, Hacim, Trend, Skor) çıkarır
// 4) Tahmin Motorunun canlı yön & koridor isabetini ölçer
// 5) Son dönem performans kayması (Drift) uyarısı ve sistem iyileştirme raporu üretir

import { calcSupertrend } from './indicators.js?v=20261209a1';
import { classifyAsset } from './impactEngine.js?v=20261209a1';
import { isRadarItemActionable, isRadarItemDoubleConfirmed } from './radarUniverses.js?v=20261209a1';
import { getAiAuthBodyFields } from './aiAuth.js?v=20261209a1';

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

export const COMMITTEE_BRIEF_MIN_CLOSED = 15;
export const COMMITTEE_CALIBRATION_MIN_CLOSED = 20;

/**
 * 4 Ajanlı Yatırım Kurulunun karar ve ajan duruşlarını mevcut (veya yeni gölge/ana)
 * Öz-Denetim kaydına kompakt biçimde mühürler.
 * Kurul 70+ bir sinyali PAS GEÇ / BEKLE diye veto etse bile gerçek mumlarla izlenmeye devam eder
 * ve böylece "Kurtarılan Zarar vs Kaçırılan Kâr (Veto Sınavı)" ölçülür.
 */
export function attachCommitteeVerdictToAudit(records = [], {
    symbol,
    tf = '1d',
    dir = null,
    patName = null,
    signalBarTime = null,
    committeeResult = null,
    fallbackRecordArgs = null
} = {}) {
    const list = Array.isArray(records) ? records.map(r => (r ? { ...r } : r)) : [];
    if (!symbol || !committeeResult || !committeeResult.judge) {
        return { attached: false, records: list };
    }
    const cleanSym = String(symbol).trim().toUpperCase();
    const cleanTf = String(tf || '1d').toLowerCase();
    const tfSec = TF_SEC_MAP[cleanTf] || 86400;
    const barTs = Number(signalBarTime) || 0;

    const stamp = {
        mode: committeeResult.mode === 'ai' ? 'ai' : (committeeResult.mode === 'partial_ai' ? 'partial_ai' : 'deterministic'),
        verdict: String(committeeResult.judge.verdict || 'BEKLE').toUpperCase(),
        conviction: String(committeeResult.judge.conviction || 'ORTA').toUpperCase(),
        riskMult: Number.isFinite(Number(committeeResult.judge.riskMultiplier)) ? Number(committeeResult.judge.riskMultiplier) : 1.0,
        techStance: committeeResult.technical ? String(committeeResult.technical.stance || 'BELİRSİZ') : 'BELİRSİZ',
        macroStance: committeeResult.macro ? String(committeeResult.macro.stance || 'NÖTR') : 'NÖTR',
        devilRisk: committeeResult.devil ? String(committeeResult.devil.riskLevel || 'ORTA') : 'ORTA',
        killSwitch: Boolean(committeeResult.devil && committeeResult.devil.killSwitch),
        evaluatedAt: Number(committeeResult.generatedAt) || Date.now()
    };
    // Rol başına sağlayıcı (kısa anahtarlar bulut yükünü küçük tutar): t=Teknik, m=Makro, d=Avukat, j=Hakem
    const rm = committeeResult.roleModels;
    if (rm && typeof rm === 'object') {
        const pv = x => {
            const v = x && typeof x.provider === 'string' ? x.provider : '';
            return ['gemini', 'openai', 'claude'].includes(v) ? v : 'local';
        };
        stamp.prov = { t: pv(rm.technical), m: pv(rm.macro), d: pv(rm.devil), j: pv(rm.judge) };
        stamp.mixed = Boolean(committeeResult.mixedCommittee);
    }

    // 1) Aynı sembol + vade için açık veya son 10 mumdaki eşleşen kaydı bul
    let idx = list.findIndex(r => {
        if (!r || r.symbol !== cleanSym || r.tf !== cleanTf) return false;
        if (dir && r.dir !== dir) return false;
        if (patName && r.patName && r.patName !== patName) return false;
        if (r.status === 'OPEN' || r.status === 'TP1_OPEN') return true;
        return barTs > 0 && Math.abs((Number(r.signalBarTime) || 0) - barTs) <= tfSec * 10;
    });

    if (idx >= 0) {
        list[idx] = { ...list[idx], committee: stamp };
        return { attached: true, created: false, records: list };
    }

    // 2) Kayıt henüz yoksa ve fallbackRecordArgs geçerliyse gölge/ana kayıt oluşturup mühürle
    if (fallbackRecordArgs) {
        const built = buildAuditRecord({ ...fallbackRecordArgs, allowShadow: true });
        if (built) {
            built.committee = stamp;
            const res = appendAuditRecordIfNew(list, built);
            return { attached: res.added, created: res.added, records: res.records };
        }
    }

    return { attached: false, created: false, records: list };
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

    // 4 Ajanlı Yatırım Kurulu & Meta-Denetim Sınavı (tüm kurul damgalı kayıtlar: ana + gölge)
    const isAiCommitteeRecord = (r) => {
        const m = r && r.committee ? r.committee.mode : '';
        return m === 'ai' || m === 'partial_ai';
    };
    const commAll = rawAll.filter(r => r && r.committee && r.committee.verdict);
    const commClosed = commAll.filter(r => isClosedStatus(r.status));
    const commOpen = commAll.filter(r => !isClosedStatus(r.status));
    const commClosedAi = commClosed.filter(isAiCommitteeRecord);
    const commClosedDet = commClosed.filter(r => !isAiCommitteeRecord(r));
    const calcRoleBucket = (label, arr) => {
        const sub = summarizeSubset(label, arr);
        let gw = 0;
        let gl = 0;
        let slCnt = 0;
        let rNet = 0;
        for (const r of arr) {
            const rv = Number(r.realizedR) || 0;
            const rrv = Number.isFinite(Number(r.runnerR)) ? Number(r.runnerR) : rv;
            if (rv > 0) gw += rv;
            else if (rv < 0) gl += Math.abs(rv);
            if (r.status === 'SL') slCnt++;
            rNet += rrv;
        }
        return {
            ...sub,
            slCount: slCnt,
            slRatePct: arr.length > 0 ? Math.round((slCnt / arr.length) * 100) : 0,
            runnerNetR: round2(rNet),
            profitFactor: gl > 0 ? round2(gw / gl) : (gw > 0 ? 9.99 : 0)
        };
    };

    const summarizeCommitteeClosed = (subset) => {
        const enteredSub = subset.filter(r => r.committee.verdict === 'GİR');
        const vetoedSub = subset.filter(r => r.committee.verdict === 'BEKLE' || r.committee.verdict === 'PAS GEÇ');
        let slSavedCnt = 0;
        let slSavedSum = 0;
        let missedWinCnt = 0;
        let missedWinSum = 0;
        for (const r of vetoedSub) {
            const rv = Number(r.realizedR) || 0;
            if (rv < 0) {
                slSavedCnt++;
                slSavedSum += Math.abs(rv);
            } else if (rv > 0) {
                missedWinCnt++;
                missedWinSum += rv;
            }
        }
        const enteredBucket = calcRoleBucket('🧠 Kurul: GİR', enteredSub);
        const vetoedBucket = {
            ...calcRoleBucket('🛑 Kurul: VETO (BEKLE / PAS GEÇ)', vetoedSub),
            slSavedCount: slSavedCnt,
            slSavedR: round2(slSavedSum),
            missedWinCount: missedWinCnt,
            missedWinR: round2(missedWinSum),
            netVetoEdgeR: round2(slSavedSum - missedWinSum)
        };
        return {
            closedCount: subset.length,
            entered: enteredBucket,
            vetoed: vetoedBucket,
            byAgent: {
                technical: [
                    calcRoleBucket('Teknik Ajan: GÜÇLÜ', subset.filter(r => r.committee.techStance === 'GÜÇLÜ')),
                    calcRoleBucket('Teknik Ajan: ORTA', subset.filter(r => r.committee.techStance === 'ORTA')),
                    calcRoleBucket('Teknik Ajan: ZAYIF/BELİRSİZ', subset.filter(r => r.committee.techStance === 'ZAYIF' || r.committee.techStance === 'BELİRSİZ'))
                ],
                macro: [
                    calcRoleBucket('Makro Ajanı: DESTEKLİYOR', subset.filter(r => r.committee.macroStance === 'DESTEKLİYOR')),
                    calcRoleBucket('Makro Ajanı: NÖTR', subset.filter(r => r.committee.macroStance === 'NÖTR')),
                    calcRoleBucket('Makro Ajanı: RİSKLİ/TEHLİKELİ', subset.filter(r => r.committee.macroStance === 'RİSKLİ' || r.committee.macroStance === 'TEHLİKELİ'))
                ],
                devil: [
                    calcRoleBucket('Şeytanın Avukatı: DÜŞÜK/ORTA', subset.filter(r => r.committee.devilRisk === 'DÜŞÜK' || r.committee.devilRisk === 'ORTA')),
                    calcRoleBucket('Şeytanın Avukatı: YÜKSEK/KRİTİK', subset.filter(r => r.committee.devilRisk === 'YÜKSEK' || r.committee.devilRisk === 'KRİTİK')),
                    calcRoleBucket('Şeytanın Avukatı: Kill-Switch', subset.filter(r => r.committee.killSwitch))
                ]
            }
        };
    };

    const allCommSummary = summarizeCommitteeClosed(commClosed);
    const aiOnlySummary = summarizeCommitteeClosed(commClosedAi);
    const deterministicOnlySummary = summarizeCommitteeClosed(commClosedDet);

    // Karma (farklı modeller) vs Tek Model kurul karşılaştırması — yalnız rol sağlayıcısı kayıtlı AI kayıtları
    const withProv = commClosedAi.filter(r => r.committee.prov && typeof r.committee.prov === 'object');
    const compSummary = arr => {
        const sm = summarizeCommitteeClosed(arr);
        return { closedCount: sm.closedCount, entered: sm.entered, vetoed: sm.vetoed };
    };
    const byComposition = {
        mixed: compSummary(withProv.filter(r => r.committee.mixed === true)),
        single: compSummary(withProv.filter(r => r.committee.mixed !== true))
    };
    // Baş Hakem hangi modeldeyken kararlar daha isabetli? (yalnız AI hakem kayıtları)
    const byJudgeProvider = {};
    ['gemini', 'openai', 'claude'].forEach(p => {
        const arr = withProv.filter(r => r.committee.prov.j === p);
        if (arr.length) byJudgeProvider[p] = compSummary(arr);
    });

    const committeeAudit = {
        totalEvaluated: commAll.length,
        closedCount: commClosed.length,
        openCount: commOpen.length,
        aiClosedCount: commClosedAi.length,
        deterministicClosedCount: commClosedDet.length,
        entered: allCommSummary.entered,
        vetoed: allCommSummary.vetoed,
        liftVsMathR: (allCommSummary.entered.count > 0 && closedCount > 0) ? round2(allCommSummary.entered.avgR - expectancyR) : null,
        byAgent: allCommSummary.byAgent,
        aiOnly: aiOnlySummary,
        deterministicOnly: deterministicOnlySummary,
        byComposition,
        byJudgeProvider
    };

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
        committeeAudit,
        byRegime: aggGroup(closed, r => r.adxRegime),
        byMarket: aggGroup(closed, r => r.marketBucket),
        byTimeframe: aggGroup(closed, r => String(r.tf || '1d').toUpperCase()),
        byDirection: aggGroup(closed, r => r.dir === 'bull' ? 'LONG' : 'SHORT'),
        byPattern: aggGroup(closed, r => r.patName),
        drift
    };
}

/**
 * Öz-Denetim Meta-Denetmeninden Baş Portföy Hakemi için geçmiş ajan güvenilirlik brifingi üretir.
 * Anti-overfit & sızıntı koruması: Yalnızca gerçek AI kurul kararlarını (mode: 'ai' | 'partial_ai') kullanır;
 * deterministik yedek kayıtlar asla AI isabeti olarak sunulmaz ve ready: true yapmaz.
 * En az COMMITTEE_BRIEF_MIN_CLOSED (15) kapanmış AI kurul kaydı olmadan Hakem yönlendirmesi yapmaz.
 */
export const COMMITTEE_COMPOSITION_MIN_CLOSED = 8;

export function buildCommitteeReliabilityBrief(report) {
    const ca = report && report.committeeAudit ? report.committeeAudit : null;
    const ai = ca && ca.aiOnly ? ca.aiOnly : null;
    const aiClosedCount = ai
        ? Number(ai.closedCount) || 0
        : (ca && Number.isFinite(ca.aiClosedCount) ? ca.aiClosedCount : 0);
    const detClosedCount = ca && Number.isFinite(ca.deterministicClosedCount) ? ca.deterministicClosedCount : 0;

    if (!ca || !ai || aiClosedCount < COMMITTEE_BRIEF_MIN_CLOSED) {
        return {
            ready: false,
            closedCount: aiClosedCount,
            aiClosedCount,
            deterministicClosedCount: detClosedCount,
            minRequired: COMMITTEE_BRIEF_MIN_CLOSED,
            summaryLines: []
        };
    }

    const lines = [];
    if (ai.entered.count > 0) {
        lines.push(`Geçmiş ${aiClosedCount} doğrulanmış AI kurul kaydında GİR kararları (${ai.entered.count} işlem): %${ai.entered.winRate} isabet, PF ${ai.entered.profitFactor}, Net ${ai.entered.netR >= 0 ? '+' : ''}${ai.entered.netR}R.`);
    }
    if (ai.vetoed.count > 0) {
        const edgeTxt = ai.vetoed.netVetoEdgeR >= 0
            ? `+${ai.vetoed.netVetoEdgeR}R net fayda (vetolar kârlı)`
            : `${ai.vetoed.netVetoEdgeR}R net fırsat kaybı (vetolar fazla katı olabilir)`;
        lines.push(`Veto Sınavı (${ai.vetoed.count} BEKLE/PAS GEÇ): ${ai.vetoed.slSavedCount} stop kurtarıldı (+${ai.vetoed.slSavedR}R), ${ai.vetoed.missedWinCount} kâr kaçırıldı (-${ai.vetoed.missedWinR}R) → ${edgeTxt}.`);
    }

    const techStrong = ai.byAgent.technical.find(x => x.label.includes('GÜÇLÜ'));
    if (techStrong && techStrong.count >= 4) {
        lines.push(`Teknik Ajan "GÜÇLÜ" dediğinde (${techStrong.count} işlem): %${techStrong.winRate} isabet, PF ${techStrong.profitFactor}.`);
    }
    const macroRisk = ai.byAgent.macro.find(x => x.label.includes('RİSKLİ'));
    if (macroRisk && macroRisk.count >= 4) {
        lines.push(`Haber/Makro Ajanı "RİSKLİ/TEHLİKELİ" dediğinde (${macroRisk.count} işlem): %${macroRisk.winRate} isabet, SL oranı %${macroRisk.slRatePct}, Ort ${macroRisk.avgR >= 0 ? '+' : ''}${macroRisk.avgR}R.`);
    }
    const devilHigh = ai.byAgent.devil.find(x => x.label.includes('YÜKSEK/KRİTİK'));
    if (devilHigh && devilHigh.count >= 4) {
        lines.push(`Şeytanın Avukatı "YÜKSEK/KRİTİK" uyarısı verdiğinde (${devilHigh.count} işlem): SL oranı %${devilHigh.slRatePct}, Ort ${devilHigh.avgR >= 0 ? '+' : ''}${devilHigh.avgR}R.`);
    }

    const comp = ca.byComposition;
    if (comp && comp.mixed && comp.single
        && comp.mixed.closedCount >= COMMITTEE_COMPOSITION_MIN_CLOSED
        && comp.single.closedCount >= COMMITTEE_COMPOSITION_MIN_CLOSED) {
        const fmt = (label, x) => `${label} (${x.closedCount} kayıt): GİR PF ${x.entered.profitFactor}, veto net ${x.vetoed.netVetoEdgeR >= 0 ? '+' : ''}${x.vetoed.netVetoEdgeR}R`;
        lines.push(`Model Karşılaştırması → ${fmt('Karma Kurul', comp.mixed)} • ${fmt('Tek Model', comp.single)}.`);
    }
    const JUDGE_NAMES = { gemini: 'Gemini', openai: 'ChatGPT', claude: 'Claude' };
    const judgeRows = Object.entries(ca.byJudgeProvider || {})
        .filter(([, x]) => x && x.closedCount >= COMMITTEE_COMPOSITION_MIN_CLOSED);
    if (judgeRows.length >= 2) {
        const txt = judgeRows.map(([p, x]) => `${JUDGE_NAMES[p] || p} (${x.closedCount} kayıt): GİR PF ${x.entered.profitFactor}, veto net ${x.vetoed.netVetoEdgeR >= 0 ? '+' : ''}${x.vetoed.netVetoEdgeR}R`).join(' • ');
        lines.push(`Hakem Modeli Karşılaştırması → ${txt}.`);
    }

    return {
        ready: true,
        closedCount: aiClosedCount,
        aiClosedCount,
        deterministicClosedCount: detClosedCount,
        minRequired: COMMITTEE_BRIEF_MIN_CLOSED,
        summaryLines: lines.slice(0, 7)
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

/**
 * Sistemin kendi performansına bakarak somut kalibrasyon / iyileştirme önerileri üretir.
 */
export function buildDeterministicAuditAdvice(report) {
    const r = report;
    const findings = [];
    const calibrations = [];

    if (r.closedCount < 5) {
        return {
            mode: 'deterministic',
            systemGrade: 'B',
            headline: `Öz-Denetim defteri yeni doluyor (${r.total} kayıt, ${r.closedCount} kapalı).`,
            summary: 'Sağlıklı sistem kalibrasyonu için en az 15–20 kapanmış canlı sinyal biriktirin. Siz piyasaları taradıkça defter otomatik büyüyecek ve mum mum doğrulanacaktır.',
            findings: [
                `Şu ana kadar ${r.total} taze 70+ sinyal otomatik kaydedildi (${r.openCount} tanesi hâlâ açık).`,
                'Uygulamayı her açtığınızda "Mumlarla Doğrula" butonu aradaki tüm mumları sırayla kontrol ederek hiçbir stop veya hedefi kaçırmaz.'
            ],
            calibrations: [
                'Farklı ABD evrenlerinde (Nasdaq 200, S&P 500, Mid/Small 250, Tematik 120) düzenli tarama yaparak defteri besleyin.',
                '20+ kapalı sinyale ulaşıldığında Çifte Onay, Stop Avı oranı ve Piyasa Rejimi kırılımları netleşecektir.'
            ]
        };
    }

    const grade = r.profitFactor >= 1.6 && r.netR > 0 ? 'A'
        : r.profitFactor >= 1.15 && r.netR >= 0 ? 'B'
        : r.netR > -3 ? 'C' : 'D';

    if (r.sl >= 3 && r.stopHuntRatePct >= 35) {
        findings.push(`Stop olan sinyallerin %${r.stopHuntRatePct} kadarı (${r.stopHuntCnt}/${r.sl}) stop sonrası 10 mum içinde tekrar TP1'e dönmüş — kıl payı stop (fitil avı) yüksek.`);
        calibrations.push('Stop-Loss mesafesinde bu piyasa/vade için biraz daha nefes payı bırakın veya ilk kırılım yerine Retest onayı bekleyin.');
    }
    if (r.sl >= 3 && r.nearMissRatePct >= 35) {
        findings.push(`Stop olanların %${r.nearMissRatePct} kadarı TP1'e %70+ yaklaşıp geri dönmüş.`);
        calibrations.push('Fiyat TP1\'in %75\'ine ulaştığında stopu erken başabaşa (entry) çekmek kayıpları ciddi azaltır.');
    }
    if (r.expired >= 3 && (r.expired / r.closedCount) >= 0.25) {
        findings.push(`Sinyallerin %${Math.round((r.expired / r.closedCount) * 100)} kadarı 30 mum boyunca hedefe gidemeden süre aşımına (zombi sinyal) uğramış.`);
        calibrations.push('Yatay piyasada (düşük ADX) sinyal alımını kısıtlayın; yalnızca Trend Uyumlu veya VCP sıkışmalı kurulumlara öncelik verin.');
    }

    const dbl = r.componentAudit.find(c => c.label.includes('Çifte Onaylı'));
    const conf = r.componentAudit.find(c => c.label.includes('Tahmin Çatışmalı'));
    if (dbl && dbl.count >= 3 && dbl.netR > 0) {
        findings.push(`🎯 Çifte Onaylı sinyaller ${dbl.count} işlemde %${dbl.winRate} isabet ve +${dbl.netR}R ile öne çıkıyor.`);
    }
    if (conf && conf.count >= 2 && conf.netR < 0) {
        findings.push(`⚠ Tahmin Çatışmalı sinyaller ${conf.count} işlemde ${conf.netR}R kayıp yazmış.`);
        calibrations.push('Tahmin Motoruyla çatışan sinyalleri otomatik pas geçme kuralı eklemek sistemin genel Kâr Faktörünü yükseltir.');
    }

    const weakScore = r.componentAudit.find(c => c.label === 'Skor 70–74');
    const strongScore = r.componentAudit.find(c => c.label === 'Skor 80+');
    if (weakScore && weakScore.count >= 3 && weakScore.netR < 0 && strongScore && strongScore.netR > 0) {
        findings.push(`70–74 puan bandı ${weakScore.netR}R eksideyken, 80+ bandı +${strongScore.netR}R üretmiş.`);
        calibrations.push('Radarda işlem eşiğini 70 yerine 75+ puana çekmek daha temiz sonuç verebilir.');
    }

    const worstMarket = [...r.byMarket].reverse().find(m => m.count >= 3 && m.netR < 0);
    if (worstMarket) {
        calibrations.push(`"${worstMarket.key}" grubu ${worstMarket.count} sinyalde ${worstMarket.netR}R ekside — bu piyasada daha yüksek vade veya Çifte Onay şartı arayın.`);
    }
    if (r.drift && r.drift.status === 'warning') {
        findings.push(r.drift.label);
        calibrations.push('Son dönem performans kayması düzelene kadar pozisyon boyutunu %50 azaltın ve en iyi formasyonlarla sınırlı kalın.');
    }
    if (Number.isFinite(r.runnerNetR) && Number.isFinite(r.runnerProfitFactor)) {
        const diffR = round2(r.runnerNetR - r.netR);
        if (Math.abs(diffR) >= 0.5) {
            findings.push(`🚀 TP1 sonrası Supertrend (10, 3) takibi ${r.runnerNetR >= 0 ? '+' : ''}${r.runnerNetR}R (PF ${r.runnerProfitFactor}) üretti — Sabit TP2'ye (${r.netR >= 0 ? '+' : ''}${r.netR}R, PF ${r.profitFactor}) kıyasla ${diffR >= 0 ? '+' : ''}${diffR}R fark.`);
        }
    }
    if (r.committeeAudit && r.committeeAudit.closedCount >= 5) {
        const ca = r.committeeAudit;
        if (ca.entered.count >= 3) {
            findings.push(`🧠 4 Ajanlı Kurul GİR kararları (${ca.entered.count} kapalı): %${ca.entered.winRate} isabet • PF ${ca.entered.profitFactor} • ${ca.entered.netR >= 0 ? '+' : ''}${ca.entered.netR}R.`);
        }
        if (ca.vetoed.count >= 3) {
            findings.push(`🛑 Kurul Veto Sınavı (${ca.vetoed.count} işlem): ${ca.vetoed.slSavedCount} stop kurtarıldı (+${ca.vetoed.slSavedR}R), ${ca.vetoed.missedWinCount} kâr kaçırıldı (-${ca.vetoed.missedWinR}R) → Net ${ca.vetoed.netVetoEdgeR >= 0 ? '+' : ''}${ca.vetoed.netVetoEdgeR}R.`);
            if (ca.closedCount >= COMMITTEE_CALIBRATION_MIN_CLOSED && ca.vetoed.netVetoEdgeR < -1.5) {
                calibrations.push('Kurul vetoları kârlı işlemleri fazla eliyor — Şeytanın Avukatı itirazlarında yalnızca kritik olay/bilanço risklerini sert veto sayın.');
            } else if (ca.closedCount >= COMMITTEE_CALIBRATION_MIN_CLOSED && ca.vetoed.netVetoEdgeR >= 2.0) {
                calibrations.push('4 Ajanlı Kurulun vetoları net kayıp önlüyor — 70+ sinyallerde işlem öncesi Kurul onayını standart adım yapın.');
            }
        }
    }

    if (!findings.length) {
        findings.push(`Sistem ${r.closedCount} kapanan sinyalde %${r.winRate} isabet, ${r.profitFactor} Kâr Faktörü ve ${r.netR >= 0 ? '+' : ''}${r.netR}R net sonuç üretti.`);
    }
    if (!calibrations.length) {
        calibrations.push('Mevcut sistem dengesi sağlıklı görünüyor — en yüksek Kâr Faktörlü piyasa ve vadelere odaklanmaya devam edin.');
    }

    return {
        mode: 'deterministic',
        systemGrade: grade,
        headline: `Sistem Canlı Karnesi: ${r.closedCount} kapanan sinyalde %${r.winRate} isabet • PF ${r.profitFactor} • ${r.netR >= 0 ? '+' : ''}${r.netR}R`,
        summary: `Ortalama TP1 hızı ${r.avgBarsToTp1 ? `${r.avgBarsToTp1} mum` : '-'}, ortalama ters sapma (MAE) ${r.avgMaeR}R, ortalama lehte potansiyel (MFE) ${r.avgMfeR}R, kıl payı stop oranı %${r.stopHuntRatePct}.`,
        findings: findings.slice(0, 5),
        calibrations: calibrations.slice(0, 5)
    };
}

export function buildSelfAuditAdvisorPrompts(report) {
    const systemPrompt = [
        'Sen sayısal kanıtlara dayalı bir Teknik Analiz Sistem Denetçisi ve Meta-Kalibrasyon Ajanısın.',
        'Görevin: Sistemin gerçek canlı sinyallerinden ve (varsa) 4 Ajanlı Yatırım Kurulu kararlarından elde edilen Öz-Denetim karnesini inceleyip hangi bileşenlerin ve ajanların para kazandırdığını, hangilerinin fazla korkak/iyimser kaldığını ve somut ayar önerilerini söylemektir.',
        'Tamamen sade Türkçe kullan ve YALNIZCA geçerli JSON döndür:',
        '{',
        '  "systemGrade": "A | B | C | D",',
        '  "headline": "Tek cümlelik dürüst sistem teşhisi",',
        '  "summary": "2-3 cümlelik genel değerlendirme",',
        '  "findings": ["Rakamlı bulgu 1", "Bulgu 2", "Bulgu 3"],',
        '  "calibrations": ["Somut sistem ayar önerisi 1", "Öneri 2", "Öneri 3"]',
        '}'
    ].join('\n');

    const runnerLine = Number.isFinite(report.runnerNetR)
        ? `TP1 SONRASI SUPERTREND (10, 3) KIYASLAMASI: ST Runner Net ${report.runnerNetR >= 0 ? '+' : ''}${report.runnerNetR}R (PF ${report.runnerProfitFactor}) vs Sabit TP2 Net ${report.netR >= 0 ? '+' : ''}${report.netR}R (PF ${report.profitFactor}) | Fark: ${round2(report.runnerNetR - report.netR) >= 0 ? '+' : ''}${round2(report.runnerNetR - report.netR)}R`
        : null;

    const lines = [
        `GENEL KARNE: Toplam ${report.total} sinyal (${report.closedCount} kapalı, ${report.openCount} açık)`,
        `SONUÇLAR: TP2:${report.tp2} | TP1+BE:${report.tp1Be} | SL:${report.sl} | Süre Aşımı:${report.expired} | İsabet:%${report.winRate} | PF:${report.profitFactor} | Net:${report.netR >= 0 ? '+' : ''}${report.netR}R | Maks. Düşüş:-${report.maxDrawdownR}R`,
        ...(runnerLine ? [runnerLine] : []),
        `STOP & HIZ KALİTESİ: Ort. TP1 Hızı: ${report.avgBarsToTp1 || '-'} mum | Ort. MAE: ${report.avgMaeR}R | Ort. MFE: ${report.avgMfeR}R | Kıl Payı Stop (Stop Avı): %${report.stopHuntRatePct} (${report.stopHuntCnt}/${report.sl}) | TP1'e %70+ Yaklaşıp Dönen: %${report.nearMissRatePct}`,
        `DRİFT DURUMU: ${report.drift.label}`,
        `TAHMİN MOTORU CANLI SINAVI: ${report.forecastAudit.evaluatedCount} ölçüm | Yön İsabeti %${report.forecastAudit.dirHitRate} | Koridor %${report.forecastAudit.corridorHitRate} | Dereceler: ${report.forecastAudit.byGrade.map(g => `${g.grade}:%${g.dirHitRate}(${g.count})`).join(' ')}`
    ];

    if (report.committeeAudit && report.committeeAudit.closedCount > 0) {
        const ca = report.committeeAudit;
        lines.push(`4 AJANLI KURUL SINAVI (${ca.closedCount} kapalı): GİR %${ca.entered.winRate} (${ca.entered.count}, PF ${ca.entered.profitFactor}, ${ca.entered.netR >= 0 ? '+' : ''}${ca.entered.netR}R) | VETO (${ca.vetoed.count}): ${ca.vetoed.slSavedCount} SL kurtarıldı (+${ca.vetoed.slSavedR}R) vs ${ca.vetoed.missedWinCount} kâr kaçırıldı (-${ca.vetoed.missedWinR}R) → Net Veto Katkısı ${ca.vetoed.netVetoEdgeR >= 0 ? '+' : ''}${ca.vetoed.netVetoEdgeR}R`);
        const agentRows = [...ca.byAgent.technical, ...ca.byAgent.macro, ...ca.byAgent.devil].filter(x => x.count > 0);
        if (agentRows.length) {
            lines.push(`AJAN GÜVENİLİRLİK KARNESİ: ${agentRows.map(x => `${x.label}: %${x.winRate} / SL %${x.slRatePct} (${x.count}, ${x.netR >= 0 ? '+' : ''}${x.netR}R)`).join(' | ')}`);
        }
    }

    const compNonEmpty = report.componentAudit.filter(c => c.count > 0);
    if (compNonEmpty.length) {
        lines.push(`BİLEŞEN A/B SINAVI: ${compNonEmpty.map(c => `${c.label}: %${c.winRate} (${c.count}, ${c.netR >= 0 ? '+' : ''}${c.netR}R)`).join(' | ')}`);
    }
    if (report.byRegime.length) lines.push(`REJİM: ${report.byRegime.map(x => `${x.key}: %${x.winRate}(${x.count},${x.netR}R)`).join(' | ')}`);
    if (report.byMarket.length) lines.push(`PİYASA: ${report.byMarket.map(x => `${x.key}: %${x.winRate}(${x.count},${x.netR}R)`).join(' | ')}`);
    if (report.byTimeframe.length) lines.push(`VADE: ${report.byTimeframe.map(x => `${x.key}: %${x.winRate}(${x.count},${x.netR}R)`).join(' | ')}`);
    if (report.byPattern.length) lines.push(`FORMASYON: ${report.byPattern.slice(0, 8).map(x => `${x.key}: %${x.winRate}(${x.count},${x.netR}R)`).join(' | ')}`);

    return { systemPrompt, userPrompt: lines.join('\n') };
}

export function parseSelfAuditAdvisorPayload(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;
    let cand = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const s = cand.indexOf('{');
    const e = cand.lastIndexOf('}');
    if (s >= 0 && e > s) cand = cand.slice(s, e + 1);
    try {
        const obj = JSON.parse(cand);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            const g = String(obj.systemGrade || 'B').toUpperCase().trim().slice(0, 1);
            const normArr = arr => Array.isArray(arr) ? arr.map(x => String(x || '').replace(/^[-•*\d.)]+\s*/, '').trim()).filter(Boolean).slice(0, 5) : [];
            return {
                mode: 'ai',
                systemGrade: ['A', 'B', 'C', 'D'].includes(g) ? g : 'B',
                headline: String(obj.headline || 'Sistem Öz-Denetim Teşhisi').trim(),
                summary: String(obj.summary || '').trim(),
                findings: normArr(obj.findings),
                calibrations: normArr(obj.calibrations)
            };
        }
    } catch (err) {}
    return {
        mode: 'ai',
        systemGrade: 'B',
        headline: 'Sistem Öz-Denetim Yorumu',
        summary: text.replace(/```[\s\S]*?```/g, '').trim().slice(0, 700),
        findings: [],
        calibrations: []
    };
}

export async function runSelfAuditAdvisor({ report, workerUrl = '', provider = 'auto' } = {}) {
    const { systemPrompt, userPrompt } = buildSelfAuditAdvisorPrompts(report);
    const chatExportText = [
        'Sen bir Teknik Analiz Sistem Denetçisisin. Aşağıdaki canlı Öz-Denetim verilerime bakarak sistemin güçlü ve zayıf yönlerini, kıl payı stop oranını ve hangi kuralı sıkılaştırmam gerektiğini sade Türkçe ile anlat:',
        '',
        userPrompt
    ].join('\n');

    const base = String(workerUrl || '').trim().replace(/\/+$/, '');
    if (!base) {
        return {
            ok: true,
            advice: buildDeterministicAuditAdvice(report),
            aiMeta: { provider: 'Yerel Denetim Motoru', fallbackReason: 'Cloudflare Worker adresi kayıtlı değil.' },
            chatExportText
        };
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000);
    try {
        const res = await fetch(`${base}/ai-analyze`, {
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
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload || payload.ok !== true || !payload.rawText) {
            throw new Error((payload && payload.error) || `HTTP ${res.status}`);
        }
        return {
            ok: true,
            advice: parseSelfAuditAdvisorPayload(payload.rawText),
            aiMeta: { provider: payload.provider || provider, model: payload.model || '', fallbackReason: '' },
            chatExportText
        };
    } catch (err) {
        return {
            ok: true,
            advice: buildDeterministicAuditAdvice(report),
            aiMeta: {
                provider: 'Yerel Denetim Motoru',
                model: 'Deterministik Teşhis',
                fallbackReason: (err && err.message) ? err.message : 'Yapay zeka servisi yanıt vermedi.'
            },
            chatExportText
        };
    } finally {
        clearTimeout(timer);
    }
}
