// =====================================================================
// TAHMİN & OLASILIK MOTORU (18 KATMANLI MELEZ ENSEMBLE PROJEKSİYON MOTORU)
// - 4'lü Melez Model (Çift Ölçekli Tarih Tekerrürü + Trend/Liderlik +
//   Aşırılık Freni + Kalın Kuyruklu GARCH-Oynaklık Senaryo Simülasyonu)
// - Hisseye Özel Öğrenen Ağırlıklar + Sıfır Sızıntılı Doğruluk Karnesi
// - Piyasa Hafızası (Hurst/Varyans Oranı) + Üst Zaman Dilimi Uyumu
// - POC/MTF/FVG Duvar Esnekliği + Sıkışma Patlama Koruması + Mevsimsellik
// - TP1 vs Stop Temas Olasılığı + Tahmini Süre + Tahmin İptal Eşiği
// =====================================================================

import { calcEMA, calcWilderRSI, calcMarketMemory } from './indicators.js?v=20261210a6';
import { resampleToUpperTf } from './radarUniverses.js?v=20261210a6';

export { calcMarketMemory };

const HORIZONS = [5, 10, 20];

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

// Deterministik hızlı PRNG (Mulberry32) — aynı grafikte her yenilemede sabit sonuç üretir
function createSeededRng(seed) {
    let s = (seed >>> 0) || 123456789;
    return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function quantile(sorted, q) {
    if (!sorted.length) return 0;
    const pos = clamp(q, 0, 1) * (sorted.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * 18) Takvim / Mevsimsellik Desteği (Günlük veride aynı takvim ayının çok yıllı tutarlılığı)
 */
export function calcCalendarSeasonality(bars, timeframe = '1d') {
    if (!Array.isArray(bars) || bars.length < 260 || (timeframe !== '1d' && timeframe !== '1w')) {
        return { active: false, monthName: '', yearsCount: 0, winPct: 50, avgRetPct: 0, tilt: 0, label: '' };
    }
    const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    const lastTs = bars[bars.length - 1].time;
    const lastDate = new Date(lastTs * 1000);
    const targetMonth = lastDate.getUTCMonth();
    const curYear = lastDate.getUTCFullYear();

    // F4: Her önceki yıl için ay getirisi = önceki ayın son kapanışı → bu ayın son kapanışı (ilk mumun getirisi dahil).
    // Ayda en az mum şartı zaman dilimine göre: günlükte 15, haftalıkta 3 (ay çoğunlukla 4 haftalık mum içerir).
    const minBarsInMonth = timeframe === '1w' ? 3 : 15;
    const byYear = new Map();
    for (let i = 0; i < bars.length; i++) {
        const d = new Date(bars[i].time * 1000);
        const y = d.getUTCFullYear();
        if (y === curYear) continue;
        if (d.getUTCMonth() !== targetMonth) continue;
        const rec = byYear.get(y);
        if (!rec) {
            const base = i > 0 ? bars[i - 1].close : null;
            byYear.set(y, { base, last: bars[i].close, count: 1 });
        } else { rec.last = bars[i].close; rec.count++; }
    }

    const rets = [];
    byYear.forEach(rec => {
        if (rec.count >= minBarsInMonth && rec.base > 0) {
            rets.push(((rec.last - rec.base) / rec.base) * 100);
        }
    });

    const yearsCount = rets.length;
    if (yearsCount < 8) {
        return { active: false, monthName: MONTHS_TR[targetMonth], yearsCount, winPct: 50, avgRetPct: 0, tilt: 0, label: '' };
    }

    const posCount = rets.filter(r => r > 0.5).length;
    const negCount = rets.filter(r => r < -0.5).length;
    const avgRetPct = Number((rets.reduce((a, x) => a + x, 0) / yearsCount).toFixed(1));
    const winPct = Math.round((posCount / yearsCount) * 100);

    let tilt = 0;
    let active = false;
    let label = '';
    if (posCount / yearsCount >= 0.67 && avgRetPct >= 1.5) {
        active = true;
        tilt = Math.min(0.05, (avgRetPct / 100) * 0.5);
        label = `${MONTHS_TR[targetMonth]} Mevsimselliği Pozitif (${posCount}/${yearsCount} yıl, ort. +${avgRetPct}%)`;
    } else if (negCount / yearsCount >= 0.67 && avgRetPct <= -1.5) {
        active = true;
        tilt = -Math.min(0.05, (Math.abs(avgRetPct) / 100) * 0.5);
        label = `${MONTHS_TR[targetMonth]} Mevsimselliği Negatif (${negCount}/${yearsCount} yıl, ort. ${avgRetPct}%)`;
    }

    return { active, monthName: MONTHS_TR[targetMonth], yearsCount, winPct, avgRetPct, tilt, label };
}

/**
 * 1, 2, 9, 10) Çift Ölçekli (10 & 20 Bar) Tarih Tekerrürü (Analog) Tarayıcısı
 * - Fiyat şekli + RSI + oynaklık + fitil baskısı + hacim izi
 * - En az 18 bar ayrık pencere (aynı haftayı 5 kez saymayı engeller)
 * - Aynı EMA200 rejimine öncelik + yakın geçmişe zaman ağırlığı
 */
function findHistoricalAnalogs({ bars, logRets, rsiArr, ema200, endIdx, maxHorizon = 20 }) {
    const minNeeded = 25 + maxHorizon + 20;
    if (endIdx < minNeeded) {
        return { count: 0, avgSimilarity: 0, byHorizon: {}, topMatches: [] };
    }

    const shortWin = 10;
    const medWin = 20;

    function buildFingerprint(idx) {
        // Kısa (10 bar) ve Orta (20 bar) normalize getiri vektörleri
        const sVec = [];
        let sSq = 0;
        for (let k = idx - shortWin + 1; k <= idx; k++) {
            const r = logRets[k] || 0;
            sVec.push(r);
            sSq += r * r;
        }
        const sNorm = Math.sqrt(sSq) || 1e-6;

        const mVec = [];
        let mSq = 0;
        for (let k = idx - medWin + 1; k <= idx; k++) {
            const r = logRets[k] || 0;
            mVec.push(r);
            mSq += r * r;
        }
        const mNorm = Math.sqrt(mSq) || 1e-6;

        const rsi = Number.isFinite(rsiArr[idx]) ? rsiArr[idx] : 50;
        const vol = Math.sqrt(mSq / medWin);

        // Son 5 bar fitil/kapanış baskısı (0..1)
        let clvSum = 0;
        for (let k = idx - 4; k <= idx; k++) {
            const b = bars[k];
            const rng = Math.max(b.high - b.low, 1e-9);
            clvSum += (b.close - b.low) / rng;
        }
        const clv5 = clvSum / 5;

        // Son 5 bar göreceli hacim oranı
        let v5 = 0;
        let v20 = 0;
        for (let k = idx - 19; k <= idx; k++) {
            const v = bars[k].volume > 0 ? bars[k].volume : 0;
            v20 += v;
            if (k >= idx - 4) v5 += v;
        }
        const relVol = v20 > 0 ? clamp((v5 / 5) / (v20 / 20), 0.3, 3.0) : 1.0;
        const e200 = ema200[idx];
        const bullRegime = Number.isFinite(e200) ? (bars[idx].close >= e200 ? 1 : -1) : 0;

        return { sVec, sNorm, mVec, mNorm, rsi, vol, clv5, relVol, bullRegime };
    }

    const target = buildFingerprint(endIdx);
    const searchLimit = endIdx - maxHorizon - 4;
    const rawCandidates = [];

    for (let i = Math.max(medWin + 2, 24); i <= searchLimit; i++) {
        const cand = buildFingerprint(i);

        // Kosinüs benzerliği (hem 10-bar hızlı hem 20-bar orta ölçek)
        let dotS = 0;
        for (let k = 0; k < shortWin; k++) dotS += target.sVec[k] * cand.sVec[k];
        const cosS = dotS / (target.sNorm * cand.sNorm);

        let dotM = 0;
        for (let k = 0; k < medWin; k++) dotM += target.mVec[k] * cand.mVec[k];
        const cosM = dotM / (target.mNorm * cand.mNorm);

        const shapeSim = 0.55 * ((cosM + 1) / 2) + 0.45 * ((cosS + 1) / 2); // 0..1
        const rsiSim = Math.max(0, 1 - Math.abs(target.rsi - cand.rsi) / 38);
        const volRatio = target.vol > 0 && cand.vol > 0
            ? Math.min(target.vol, cand.vol) / Math.max(target.vol, cand.vol)
            : 0.7;
        const clvSim = Math.max(0, 1 - Math.abs(target.clv5 - cand.clv5) * 1.4);
        const rvolSim = Math.max(0, 1 - Math.abs(target.relVol - cand.relVol) / 1.8);
        const regimeBonus = (target.bullRegime !== 0 && cand.bullRegime === target.bullRegime) ? 0.08 : 0;

        // Yakın dönem hafif avantajı (son 1 yıl vs 4 yıl önce)
        const recencyFrac = i / Math.max(1, searchLimit);
        const recencyWeight = 0.75 + 0.50 * recencyFrac;

        const sim = clamp(
            shapeSim * 0.48 + rsiSim * 0.20 + volRatio * 0.14 + clvSim * 0.10 + rvolSim * 0.08 + regimeBonus,
            0,
            1
        );

        if (sim >= 0.56) {
            rawCandidates.push({ idx: i, sim, weight: (sim ** 2) * recencyWeight });
        }
    }

    // En yüksek benzerlikten başlayıp en az 18 bar ayrık en iyi 12 analogu seç
    rawCandidates.sort((a, b) => b.sim - a.sim);
    const chosen = [];
    for (let k = 0; k < rawCandidates.length && chosen.length < 12; k++) {
        const c = rawCandidates[k];
        if (chosen.some(prev => Math.abs(prev.idx - c.idx) < 18)) continue;
        chosen.push(c);
    }

    if (!chosen.length) {
        return { count: 0, avgSimilarity: 0, byHorizon: {}, topMatches: [] };
    }

    const byHorizon = {};
    for (const h of HORIZONS) {
        let wSum = 0;
        let wUp = 0;
        let wRet = 0;
        const rets = [];
        for (const m of chosen) {
            if (m.idx + h >= bars.length) continue;
            const c0 = bars[m.idx].close;
            const cH = bars[m.idx + h].close;
            if (c0 <= 0) continue;
            const r = (cH - c0) / c0;
            rets.push(r);
            wSum += m.weight;
            if (r > 0) wUp += m.weight;
            wRet += r * m.weight;
        }
        rets.sort((a, b) => a - b);
        byHorizon[h] = {
            upProb: wSum > 0 ? wUp / wSum : 0.5,
            expectedRet: wSum > 0 ? wRet / wSum : 0,
            medianRet: quantile(rets, 0.50),
            p25Ret: quantile(rets, 0.25),
            p75Ret: quantile(rets, 0.75),
            sampleCount: rets.length
        };
    }

    const avgSimilarity = Math.round((chosen.reduce((a, x) => a + x.sim, 0) / chosen.length) * 100);
    return {
        count: chosen.length,
        avgSimilarity,
        byHorizon,
        topMatches: chosen.slice(0, 5).map(m => ({
            idx: m.idx,
            time: bars[m.idx].time,
            simPct: Math.round(m.sim * 100),
            ret10Pct: Number((((bars[Math.min(bars.length - 1, m.idx + 10)].close - bars[m.idx].close) / Math.max(bars[m.idx].close, 1e-9)) * 100).toFixed(1))
        }))
    };
}

/**
 * 15) Üst Zaman Dilimi (Büyük Resim) Hafif Yön Tahmini
 */
function calcUpperTfForecast(bars, timeframe) {
    if (timeframe === '1w') {
        return { ready: false, dir: 'neutral', score: 0, label: 'Üst Vade Yok (1W)' };
    }
    const upBars = resampleToUpperTf(bars, timeframe);
    if (!upBars || upBars.length < 25) {
        return { ready: false, dir: 'neutral', score: 0, label: 'Veri Yetersiz' };
    }
    const m = upBars.length;
    const e20 = calcEMA(upBars, 20);
    const e50 = calcEMA(upBars, 50);
    const rsi = calcWilderRSI(upBars, 14);
    const lastC = upBars[m - 1].close;
    const lastE20 = e20[m - 1];
    const prevE20 = e20[Math.max(0, m - 4)];
    const lastE50 = e50[m - 1];
    const lastRsi = rsi[m - 1];

    let s = 0;
    if (Number.isFinite(lastE20)) {
        s += lastC > lastE20 ? 0.35 : -0.35;
        if (Number.isFinite(prevE20)) s += lastE20 > prevE20 ? 0.20 : -0.20;
    }
    if (Number.isFinite(lastE50)) {
        s += lastC > lastE50 ? 0.25 : -0.25;
    }
    if (Number.isFinite(lastRsi)) {
        if (lastRsi >= 52 && lastRsi <= 72) s += 0.20;
        else if (lastRsi <= 48 && lastRsi >= 28) s -= 0.20;
        else if (lastRsi > 76) s -= 0.12;
        else if (lastRsi < 24) s += 0.12;
    }

    const dir = s >= 0.25 ? 'bull' : s <= -0.25 ? 'bear' : 'neutral';
    const label = dir === 'bull' ? 'Üst Vade Yükseliş Eğilimli' : dir === 'bear' ? 'Üst Vade Düşüş Eğilimli' : 'Üst Vade Nötr';
    return { ready: true, dir, score: Number(clamp(s, -1, 1).toFixed(2)), label };
}

/**
 * Tek bir bar indeksi için 3 hızlı alt modelin yön sinyali (-1..+1):
 * - trendSignal: EMA20/50/200 + son 10 bar momentumu
 * - meanRevSignal: EMA50 ATR mesafesi + RSI aşırılık freni
 * - volMomSignal: Kısa vadeli ivme / kapanış baskısı (CLV)
 */
function calcFastSubSignalsAt({ bars, idx, ema20, ema50, ema200, rsiArr, atrArr }) {
    const c = bars[idx].close;
    const e20 = ema20[idx];
    const e50 = ema50[idx];
    const e200 = ema200[idx];
    const r = rsiArr[idx];
    const atr = (atrArr && Number.isFinite(atrArr[idx]) && atrArr[idx] > 0) ? atrArr[idx] : (c * 0.02);

    // 1) Trend sinyali (-1..+1)
    let trendSig = 0;
    if (Number.isFinite(e20)) trendSig += c > e20 ? 0.30 : -0.30;
    if (Number.isFinite(e50)) {
        trendSig += c > e50 ? 0.30 : -0.30;
        const p50 = ema50[Math.max(0, idx - 5)];
        if (Number.isFinite(p50)) trendSig += e50 > p50 ? 0.15 : -0.15;
    }
    if (Number.isFinite(e200)) trendSig += c > e200 ? 0.25 : -0.25;
    trendSig = clamp(trendSig, -1, 1);

    // 2) Aşırılık Freni / Ortalamaya Dönüş sinyali (-1..+1)
    let meanRevSig = 0;
    if (Number.isFinite(e50) && atr > 0) {
        const z = (c - e50) / atr;
        if (z > 2.2) meanRevSig -= clamp((z - 2.0) * 0.28, 0, 0.70);
        else if (z < -2.2) meanRevSig += clamp((-z - 2.0) * 0.28, 0, 0.70);
    }
    if (Number.isFinite(r)) {
        if (r > 68) meanRevSig -= clamp((r - 66) / 28, 0, 0.65);
        else if (r < 32) meanRevSig += clamp((34 - r) / 28, 0, 0.65);
    }
    // 4+ ardışık tek yönlü mum yorgunluğu
    let upStreak = 0;
    let dnStreak = 0;
    for (let k = idx; k > Math.max(0, idx - 6); k--) {
        if (bars[k].close > bars[k - 1].close) {
            if (dnStreak > 0) break;
            upStreak++;
        } else if (bars[k].close < bars[k - 1].close) {
            if (upStreak > 0) break;
            dnStreak++;
        } else break;
    }
    if (upStreak >= 4) meanRevSig -= 0.18;
    if (dnStreak >= 4) meanRevSig += 0.18;
    meanRevSig = clamp(meanRevSig, -1, 1);

    // 3) Kısa vadeli kapanış/ivme baskısı (-1..+1)
    let clvSum = 0;
    const clvLen = Math.min(5, idx + 1);
    for (let k = idx - clvLen + 1; k <= idx; k++) {
        const b = bars[k];
        const rng = Math.max(b.high - b.low, 1e-9);
        clvSum += ((b.close - b.low) / rng) * 2 - 1;
    }
    const clvSig = clvSum / clvLen;
    const mom5 = idx >= 5 && bars[idx - 5].close > 0 ? clamp(((c - bars[idx - 5].close) / bars[idx - 5].close) / (Math.max(atr / c, 0.01) * 3), -1, 1) : 0;
    const volMomSig = clamp(clvSig * 0.55 + mom5 * 0.45, -1, 1);

    return { trendSig, meanRevSig, volMomSig };
}

function advanceBusinessDaySec(baseSec, steps) {
    let ts = Number(baseSec) || 0;
    const nSteps = Math.max(0, Math.floor(Number(steps) || 0));
    for (let s = 0; s < nSteps; s++) {
        ts += 86400;
        let dow = new Date(ts * 1000).getUTCDay();
        while (dow === 0 || dow === 6) {
            ts += 86400;
            dow = new Date(ts * 1000).getUTCDay();
        }
    }
    return ts;
}

/**
 * 6, 8, 13) Sıfır Gelecek Sızıntılı Doğruluk Karnesi + Hisseye Özel Öğrenen Ağırlıklar
 * Son 1000 bar içinde ~28 geçmiş kontrol noktasında her alt modelin başarısını ayrı ayrı ölçer.
 * Geçmiş kalibrasyon değerlendirmesinde son 100 barın memoryRegime sonucu sızdırılmaz;
 * sabit nötr baz ağırlıklar kullanılır ve son ağırlıklar yalnızca geçmiş isabetlerden öğrenilir.
 */
function runWalkForwardCalibration({ bars, logRets, ema20, ema50, ema200, rsiArr, atrArr }) {
    const n = bars.length;
    const evalH = 10;
    const startIdx = Math.max(60, n - 420);
    const endIdx = n - evalH - 1;

    const defaultWeights = { analog: 0.30, trend: 0.25, meanRev: 0.25, volMom: 0.20 };

    if (endIdx - startIdx < 40) {
        return {
            sampleCount: 0,
            dirAccuracyPct: 50,
            corridorHitPct: 70,
            weights: defaultWeights,
            shrinkage: 0.55,
            modelAccuracies: { trend: 50, meanRev: 50, volMom: 50 },
            summary: 'Yetersiz geçmiş veri — muhafazakâr ağırlıklar kullanıldı.'
        };
    }

    const step = Math.max(10, Math.floor((endIdx - startIdx) / 28));
    const stats = {
        trend: { hits: 0, total: 0 },
        meanRev: { hits: 0, total: 0 },
        volMom: { hits: 0, total: 0 },
        ens: { hits: 0, total: 0 },
        corridor: { hits: 0, total: 0 }
    };

    for (let i = startIdx; i <= endIdx; i += step) {
        const c0 = bars[i].close;
        const cFwd = bars[i + evalH].close;
        if (c0 <= 0 || !Number.isFinite(cFwd)) continue;
        const actualLogRet = Math.log(cFwd / c0);
        const actualDir = actualLogRet >= 0 ? 1 : -1;

        const { trendSig, meanRevSig, volMomSig } = calcFastSubSignalsAt({
            bars,
            idx: i,
            ema20,
            ema50,
            ema200,
            rsiArr,
            atrArr
        });

        if (Math.abs(trendSig) >= 0.20) {
            stats.trend.total++;
            if ((trendSig > 0 ? 1 : -1) === actualDir) stats.trend.hits++;
        }
        if (Math.abs(meanRevSig) >= 0.18) {
            stats.meanRev.total++;
            if ((meanRevSig > 0 ? 1 : -1) === actualDir) stats.meanRev.hits++;
        }
        if (Math.abs(volMomSig) >= 0.18) {
            stats.volMom.total++;
            if ((volMomSig > 0 ? 1 : -1) === actualDir) stats.volMom.hits++;
        }

        // O ana kadarki birleşik yön tahmini
        const ensScore =
            defaultWeights.trend * trendSig +
            defaultWeights.meanRev * meanRevSig +
            defaultWeights.volMom * volMomSig;

        if (Math.abs(ensScore) >= 0.08) {
            stats.ens.total++;
            if ((ensScore > 0 ? 1 : -1) === actualDir) stats.ens.hits++;
        }

        // Koridor kapsaması kontrolü: son 30 bar oynaklığı ile 10-bar %68–%75 beklenen bant
        let vSq = 0;
        let vCnt = 0;
        for (let k = Math.max(1, i - 29); k <= i; k++) {
            vSq += (logRets[k] || 0) ** 2;
            vCnt++;
        }
        const dailyVol = vCnt > 0 ? Math.sqrt(vSq / vCnt) : 0.02;
        const bandHalf = dailyVol * Math.sqrt(evalH) * 1.18;
        stats.corridor.total++;
        if (Math.abs(actualLogRet) <= bandHalf) stats.corridor.hits++;
    }

    const accOf = st => (st.total >= 5 ? (st.hits / st.total) : 0.50);
    const tAcc = accOf(stats.trend);
    const mAcc = accOf(stats.meanRev);
    const vAcc = accOf(stats.volMom);

    // Hisseye özel adaptif ağırlıklar (50%'den ne kadar yukarıdaysa ağırlığı o kadar güçlenir)
    const rawT = defaultWeights.trend * clamp(0.55 + (tAcc - 0.50) * 2.2, 0.35, 1.65);
    const rawM = defaultWeights.meanRev * clamp(0.55 + (mAcc - 0.50) * 2.2, 0.35, 1.65);
    const rawV = defaultWeights.volMom * clamp(0.55 + (vAcc - 0.50) * 2.2, 0.35, 1.65);
    const rawA = defaultWeights.analog;
    const sumW = rawT + rawM + rawV + rawA;

    const weights = {
        analog: Number((rawA / sumW).toFixed(2)),
        trend: Number((rawT / sumW).toFixed(2)),
        meanRev: Number((rawM / sumW).toFixed(2)),
        volMom: Number((rawV / sumW).toFixed(2))
    };

    const dirAccuracyPct = stats.ens.total >= 5 ? Math.round((stats.ens.hits / stats.ens.total) * 100) : 50;
    const corridorHitPct = stats.corridor.total >= 5 ? Math.round((stats.corridor.hits / stats.corridor.total) * 100) : 70;

    // Aşırı özgüven freni (kalibrasyon yumuşatma katsayısı)
    const sampleFactor = clamp(stats.ens.total / 20, 0.45, 1.0);
    const accFactor = dirAccuracyPct >= 62 ? 0.92 : dirAccuracyPct >= 54 ? 0.78 : dirAccuracyPct >= 48 ? 0.62 : 0.45;
    const shrinkage = Number((sampleFactor * accFactor).toFixed(2));

    const bestModelName = (tAcc >= mAcc && tAcc >= vAcc)
        ? 'Trend & İvme'
        : (mAcc >= tAcc && mAcc >= vAcc)
        ? 'Aşırılık Freni'
        : 'Kısa Vadeli Baskı';

    return {
        sampleCount: stats.ens.total,
        dirAccuracyPct,
        corridorHitPct,
        weights,
        shrinkage,
        modelAccuracies: {
            trend: Math.round(tAcc * 100),
            meanRev: Math.round(mAcc * 100),
            volMom: Math.round(vAcc * 100)
        },
        bestModelName,
        summary: stats.ens.total >= 5
            // F5: ölçülen model asıl tahmin değil; tarih tekerrürü (analog), zenginleştirme ve öğrenilmiş ağırlıklar dahil değil
            ? `Son ${stats.ens.total} geçmiş kontrol noktasında hızlı 3 alt model (trend, aşırılık, kısa baskı; tarih tekerrürü hariç) %${dirAccuracyPct} yön isabeti, %${corridorHitPct} koridor başarısı verdi (En güçlü: ${bestModelName}). Asıl tahminin isabeti değildir.`
            : 'Geçmiş örneklem sınırlı; dengeli ağırlıklar uygulandı.'
    };
}

/**
 * 1, 3, 4, 11, 16) Kalın Kuyruklu + Oynaklık Kümelenmeli + Duvar Esnekli 500 Senaryo Simülasyonu
 */
/**
 * F3: Simüle edilen bir mumda hem SL'ye hem TP1'e değildiyse hangisinin önce görüldüğü.
 * Standart OHLC yol varsayımı: yükselen mum açılış → dip → tepe → kapanış, düşen mum açılış → tepe → dip → kapanış.
 * Boğa planında dip = SL, tepe = TP1; ayı planında tersi.
 */
export function sameBarFirstEvent(dir, open, close) {
    const lowFirst = close >= open;
    if (dir === 'bull') return lowFirst ? 'sl' : 'tp1';
    return lowFirst ? 'tp1' : 'sl';
}

export function runScenarioSimulation({
    bars,
    logRets,
    lastClose,
    lastAtr,
    dailyDrift,
    squeeze,
    volProfile,
    mtfData,
    marketStructure,
    plan,
    simCount = 500,
    maxH = 20
}) {
    const n = bars.length;
    const poolStart = Math.max(1, n - 260);
    const pool = [];
    let meanPool = 0;
    for (let i = poolStart; i < n; i++) {
        const r = logRets[i] || 0;
        pool.push({ r, w: 0.65 + 0.70 * ((i - poolStart) / Math.max(1, n - poolStart)) });
        meanPool += r;
    }
    meanPool /= Math.max(1, pool.length);

    // Ağırlıklı kümülatif seçim tablosu (yakın geçmişe daha yüksek olasılık, gerçek kalın kuyruklar korunur)
    let wTotal = 0;
    const cdf = [];
    for (let i = 0; i < pool.length; i++) {
        wTotal += pool[i].w;
        cdf.push(wTotal);
    }

    // Kısa (7 bar) vs Uzun (60 bar) oynaklık — GARCH benzeri kümelenme & normale dönüş
    const calcRms = len => {
        const st = Math.max(1, n - len);
        let sq = 0;
        let cnt = 0;
        for (let i = st; i < n; i++) { sq += ((logRets[i] || 0) - meanPool) ** 2; cnt++; }
        return cnt > 0 ? Math.sqrt(sq / cnt) : 0.018;
    };
    const volShort = calcRms(7);
    const volLong = calcRms(60);
    const volPool = calcRms(pool.length) || 0.018;

    // Bar içi fitil oranı (TP1/Stop temas hassasiyeti için)
    let wickSum = 0;
    let wickCnt = 0;
    for (let i = Math.max(0, n - 20); i < n; i++) {
        const b = bars[i];
        if (b.close > 0) {
            wickSum += (b.high - b.low) / b.close;
            wickCnt++;
        }
    }
    const avgRangePct = wickCnt > 0 ? wickSum / wickCnt : (lastAtr / Math.max(lastClose, 1e-9));

    // Destek / Direnç duvarları (POC + MTF) ve FVG boşlukları
    const walls = [];
    if (volProfile && volProfile.hasVolume && Number.isFinite(volProfile.poc)) walls.push(volProfile.poc);
    if (mtfData && Number.isFinite(mtfData.nearestRes)) walls.push(mtfData.nearestRes);
    if (mtfData && Number.isFinite(mtfData.nearestSup)) walls.push(mtfData.nearestSup);
    const fvgBull = marketStructure && marketStructure.nearestBullFvg ? marketStructure.nearestBullFvg : null;
    const fvgBear = marketStructure && marketStructure.nearestBearFvg ? marketStructure.nearestBearFvg : null;

    const isSqueeze = Boolean(squeeze && squeeze.isSqueeze);
    const seed = Math.floor((bars[n - 1].time || 1) % 100000000) ^ Math.floor(lastClose * 1000) ^ (n * 7919);
    const rng = createSeededRng(seed);

    // Her adım t = 1..maxH için tüm senaryo fiyatları
    const stepPrices = Array.from({ length: maxH + 1 }, () => new Float64Array(simCount));
    for (let s = 0; s < simCount; s++) stepPrices[0][s] = lastClose;

    // Aktif işlem planı varsa kronolojik TP1 vs SL temas takibi (her vade için)
    const hasPlan = Boolean(plan && Number.isFinite(plan.sl) && Number.isFinite(plan.tp1) && plan.dir);
    const planStats = {};
    // Kırılım öncesi "Beklenen Tetik" planı (F1): senaryo önce girişe (tetiğe) temas etmeli; temas yoksa işlem açılmadı
    const needsTrigger = Boolean(hasPlan && plan.hasBreakout === false && Number.isFinite(plan.entry));
    for (const h of HORIZONS) {
        planStats[h] = { tp1First: 0, slFirst: 0, tp2Hit: 0, neither: 0, notFilled: 0, barsToTp1: [] };
    }

    function pickResidual() {
        const u = rng() * wTotal;
        let lo = 0;
        let hi = cdf.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (cdf[mid] < u) lo = mid + 1;
            else hi = mid;
        }
        return (pool[lo].r - meanPool) / Math.max(volPool, 1e-5);
    }

    for (let s = 0; s < simCount; s++) {
        let price = lastClose;
        let curVol = volShort;
        let firstEvent = null; // 'tp1' | 'sl'
        let firstEventBar = null;
        let hitTp2Bar = null;
        let filled = !needsTrigger;
        let notFilledBar = null;

        for (let t = 1; t <= maxH; t++) {
            // Oynaklık kümelenmesi: güncel oynaklıktan uzun vadeli normale pürüzsüz dönüş + sıkışma açılımı
            curVol = 0.84 * curVol + 0.16 * volLong;
            const squeezeMult = isSqueeze ? (1.0 + Math.min(0.24, t * 0.02)) : 1.0;
            const stepVol = curVol * squeezeMult;

            const z = pickResidual();
            let stepDrift = dailyDrift;

            // Elastik duvar direnci: fiyat büyük bir POC/MTF duvarına yaklaşınca hafif frenleme
            for (let w = 0; w < walls.length; w++) {
                const wall = walls[w];
                const relDist = (wall - price) / Math.max(price, 1e-9);
                if (Math.abs(relDist) > 0.002 && Math.abs(relDist) < 0.025) {
                    if (relDist > 0 && stepDrift > 0) stepDrift *= 0.65;
                    else if (relDist < 0 && stepDrift < 0) stepDrift *= 0.65;
                }
            }
            // Doldurulmamış FVG içinde akıcılık
            if (fvgBull && price >= fvgBull.bottom && price <= fvgBull.top && stepDrift > 0) stepDrift *= 1.15;
            if (fvgBear && price >= fvgBear.bottom && price <= fvgBear.top && stepDrift < 0) stepDrift *= 1.15;

            const stepRet = clamp(stepDrift + z * stepVol, -0.22, 0.22);
            const nextPrice = Math.max(lastClose * 0.15, price * Math.exp(stepRet));

            // Bar içi gerçekçi High/Low tahmini (TP1 vs Stop kronolojik kontrolü için)
            if (hasPlan) {
                const wickPad = price * Math.min(0.08, avgRangePct * 0.35 * (stepVol / Math.max(volLong, 1e-4)));
                const barHi = Math.max(price, nextPrice) + wickPad * (0.4 + 0.6 * rng());
                const barLo = Math.max(1e-6, Math.min(price, nextPrice) - wickPad * (0.4 + 0.6 * rng()));

                if (!filled && notFilledBar === null) {
                    const touched = plan.dir === 'bull' ? (barHi >= plan.entry) : (barLo <= plan.entry);
                    if (touched) {
                        filled = true;
                    } else if (plan.dir === 'bull' ? (barLo <= plan.sl) : (barHi >= plan.sl)) {
                        // Tetik görülmeden stop bölgesine inildi → emir hiç dolmadı (iptal)
                        notFilledBar = t;
                    }
                }
                if (filled && !firstEvent) {
                    const hitSl = plan.dir === 'bull' ? (barLo <= plan.sl) : (barHi >= plan.sl);
                    const hitTp1 = plan.dir === 'bull' ? (barHi >= plan.tp1) : (barLo <= plan.tp1);
                    if (hitSl && !hitTp1) {
                        firstEvent = 'sl';
                        firstEventBar = t;
                    } else if (hitTp1 && !hitSl) {
                        firstEvent = 'tp1';
                        firstEventBar = t;
                    } else if (hitSl && hitTp1) {
                        // F3: aynı barda ikisine de temas → sıra mumun yönünden (hep SL saymak SL% yanlılığı yaratıyordu)
                        firstEvent = sameBarFirstEvent(plan.dir, price, nextPrice);
                        firstEventBar = t;
                    }
                }
                if (firstEvent === 'tp1' && hitTp2Bar === null && Number.isFinite(plan.tp2)) {
                    const hitTp2 = plan.dir === 'bull' ? (barHi >= plan.tp2) : (barLo <= plan.tp2);
                    if (hitTp2) hitTp2Bar = t;
                }
            }

            price = nextPrice;
            stepPrices[t][s] = price;
        }

        if (hasPlan) {
            for (const h of HORIZONS) {
                const bucket = planStats[h];
                if (firstEvent === 'tp1' && firstEventBar <= h) {
                    bucket.tp1First++;
                    bucket.barsToTp1.push(firstEventBar);
                    if (hitTp2Bar !== null && hitTp2Bar <= h) bucket.tp2Hit++;
                } else if (firstEvent === 'sl' && firstEventBar <= h) {
                    bucket.slFirst++;
                } else {
                    if (needsTrigger && !(firstEvent && firstEventBar <= h) && (notFilledBar !== null && notFilledBar <= h)) bucket.notFilled++;
                    bucket.neither++;
                }
            }
        }
    }

    // Her adım için P15, P25, P50 (Medyan), P75, P85 koridor eğrilerini çıkar
    const curve = {
        p15: [lastClose],
        p25: [lastClose],
        p50: [lastClose],
        p75: [lastClose],
        p85: [lastClose],
        upProb: [0.5]
    };

    for (let t = 1; t <= maxH; t++) {
        const arr = Array.from(stepPrices[t]).sort((a, b) => a - b);
        let upCnt = 0;
        for (let s = 0; s < simCount; s++) if (arr[s] > lastClose) upCnt++;
        curve.p15.push(quantile(arr, 0.15));
        curve.p25.push(quantile(arr, 0.25));
        curve.p50.push(quantile(arr, 0.50));
        curve.p75.push(quantile(arr, 0.75));
        curve.p85.push(quantile(arr, 0.85));
        curve.upProb.push(upCnt / simCount);
    }

    // Plan temas istatistiklerini yüzdeye çevir
    const planOutcomeByH = {};
    for (const h of HORIZONS) {
        if (!hasPlan) {
            planOutcomeByH[h] = null;
        } else {
            const b = planStats[h];
            const tp1Pct = Math.round((b.tp1First / simCount) * 100);
            const slPct = Math.round((b.slFirst / simCount) * 100);
            const neitherPct = Math.max(0, 100 - tp1Pct - slPct);
            const tp2Pct = Math.round((b.tp2Hit / simCount) * 100);
            b.barsToTp1.sort((a, c) => a - c);
            const medianBarsToTp1 = b.barsToTp1.length ? Math.round(quantile(b.barsToTp1, 0.50)) : null;
            // Bekleyen tetikte: tetik görülmeden stop bölgesine inilen (emri hiç dolmayan) senaryo yüzdesi
            const notFilledPct = needsTrigger ? Math.round((b.notFilled / simCount) * 100) : 0;
            // O4: TÜM senaryoların medyan TP1 süresi (değmeyenler "vadeden uzun" sayılır). Senaryoların yarısı vade içinde
            // TP1'e değmediyse medyan vadenin ötesindedir (etaBeyondHorizon).
            const half = Math.ceil(simCount / 2);
            const etaBeyondHorizon = b.barsToTp1.length < half;
            const etaBarsAll = etaBeyondHorizon ? null : b.barsToTp1[half - 1];
            planOutcomeByH[h] = { tp1Pct, slPct, neitherPct, tp2Pct, medianBarsToTp1, etaBarsAll, etaBeyondHorizon, notFilledPct, needsTrigger };
        }
    }

    return { curve, planOutcomeByH, volShort, volLong };
}

/**
 * Ana Giriş Noktası: 18 Katmanlı Tahmin & Olasılık Raporu Üreticisi
 */
export function buildForecastReport({
    bars,
    timeframe = '1d',
    ema50 = null,
    ema200 = null,
    atrArr = null,
    lastAtr = null,
    rsi = null,
    adx = null,
    squeeze = null,
    volProfile = null,
    mtfData = null,
    marketStructure = null,
    relStrength = null,
    pat = null,
    candle = null,
    plan = null,
    totalScore = 0,
    btFeedback = null,
    impactReport = null,
    benchStatus = 'neutral'
}) {
    if (!Array.isArray(bars) || bars.length < 40) {
        return {
            ready: false,
            reason: 'Tahmin motoru için en az 40 mum verisi gereklidir.'
        };
    }

    const n = bars.length;
    const lastClose = bars[n - 1].close;
    const e20Arr = calcEMA(bars, 20);
    const e50Arr = Array.isArray(ema50) && ema50.length === n ? ema50 : calcEMA(bars, 50);
    const e200Arr = Array.isArray(ema200) && ema200.length === n ? ema200 : calcEMA(bars, 200);
    const rsiArr = (rsi && Array.isArray(rsi.rsiArr) && rsi.rsiArr.length === n) ? rsi.rsiArr : calcWilderRSI(bars, 14);
    const refAtr = (Number.isFinite(lastAtr) && lastAtr > 0)
        ? lastAtr
        : (atrArr && Number.isFinite(atrArr[n - 1]) && atrArr[n - 1] > 0 ? atrArr[n - 1] : lastClose * 0.02);

    const logRets = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
        if (bars[i].close > 0 && bars[i - 1].close > 0) {
            logRets[i] = Math.log(bars[i].close / bars[i - 1].close);
        }
    }

    // 1) Piyasa Hafızası (#14) & Mevsimsellik (#18) & Üst Zaman Dilimi (#15)
    const memory = calcMarketMemory(logRets, 100);
    const seasonality = calcCalendarSeasonality(bars, timeframe);
    const upperTf = calcUpperTfForecast(bars, timeframe);

    // 2) Sıfır Sızıntılı Doğruluk Karnesi & Hisseye Özel Öğrenen Ağırlıklar (#6, #8, #13)
    const calibration = runWalkForwardCalibration({
        bars,
        logRets,
        ema20: e20Arr,
        ema50: e50Arr,
        ema200: e200Arr,
        rsiArr,
        atrArr,
        memoryRegime: memory.regime
    });

    // 3) Çift Ölçekli Tarih Tekerrürü (Analog) (#1, #2, #9, #10)
    const analogs = findHistoricalAnalogs({
        bars,
        logRets,
        rsiArr,
        ema200: e200Arr,
        endIdx: n - 1,
        maxHorizon: 20
    });

    // 4) Güncel 3 Hızlı Alt Model Sinyali (#1)
    const fast = calcFastSubSignalsAt({
        bars,
        idx: n - 1,
        ema20: e20Arr,
        ema50: e50Arr,
        ema200: e200Arr,
        rsiArr,
        atrArr
    });

    // Trend sinyaline ADX + MTF + Liderlik (RS) zenginleştirmesi
    let trendScore = fast.trendSig;
    if (adx && adx.last && Number.isFinite(adx.last.adx) && adx.last.adx >= 24) {
        trendScore += adx.last.dir === 'bull' ? 0.15 : adx.last.dir === 'bear' ? -0.15 : 0;
    }
    if (mtfData && mtfData.trend === 'BOĞA') trendScore += 0.15;
    else if (mtfData && mtfData.trend === 'AYI') trendScore -= 0.15;
    if (relStrength && relStrength.status === 'LEADER') trendScore += 0.12;
    else if (relStrength && relStrength.status === 'LAGGARD') trendScore -= 0.12;
    trendScore = clamp(trendScore, -1, 1);

    // Analog yön sinyali (10-bar referans)
    const a10 = analogs.byHorizon[10];
    const analogScore = a10 && a10.sampleCount >= 3
        ? clamp((a10.upProb - 0.5) * 2.2, -1, 1)
        : 0;

    // 4 Alt Modelin Uzlaşısı
    const modelVotes = [
        { key: 'analog', label: 'Tarih Tekerrürü', score: Number(analogScore.toFixed(2)), weight: calibration.weights.analog, active: Boolean(a10 && a10.sampleCount >= 3) },
        { key: 'trend', label: 'Trend & Liderlik', score: Number(trendScore.toFixed(2)), weight: calibration.weights.trend, active: true },
        { key: 'meanRev', label: 'Aşırılık Freni', score: Number(fast.meanRevSig.toFixed(2)), weight: calibration.weights.meanRev, active: true },
        { key: 'volMom', label: 'Kısa Vadeli Baskı', score: Number(fast.volMomSig.toFixed(2)), weight: calibration.weights.volMom, active: true }
    ];

    // Adaptif ağırlıklı bileşik yön skoru (-1..+1)
    let wActiveSum = 0;
    let ensRaw = 0;
    for (const mv of modelVotes) {
        if (!mv.active) continue;
        ensRaw += mv.score * mv.weight;
        wActiveSum += mv.weight;
    }
    ensRaw = wActiveSum > 0 ? ensRaw / wActiveSum : 0;

    // 5) Bağımsız İkinci Görüş: Yalnızca saf fiyat mum uyarısı + istatistiksel mevsimsellik (>=8 yıl)
    // Formasyon (pat.breakoutDir), totalScore, btFeedback, impactReport ve benchStatus döngüsel Çifte Onay yaratmamak için hariç tutulur.
    let contextTilt = 0;
    const contextNotes = [];

    if (candle && candle.postBreakoutWarning) {
        const warnSign = candle.postBreakoutWarning.dir === 'bull' ? 1 : -1;
        contextTilt += warnSign * 0.14;
        contextNotes.push(`Son mum ters dönüş uyarısı (${candle.postBreakoutWarning.name})`);
    }
    if (seasonality.active) {
        contextTilt += seasonality.tilt;
        contextNotes.push(seasonality.label);
    }
    contextTilt = clamp(contextTilt, -0.20, 0.20);

    const combinedSignal = clamp(ensRaw * 0.78 + contextTilt, -1, 1);

    // Günlük beklenen sürüklenme (drift): gerçekçi oynaklık ölçeğinde sınırlandırılmış
    const dailyVolProxy = refAtr / Math.max(lastClose, 1e-9);
    const calibratedSignal = combinedSignal * calibration.shrinkage;
    const dailyDrift = clamp(calibratedSignal * dailyVolProxy * 0.16, -0.012, 0.012);

    // 6) 500 Senaryo Kalın Kuyruklu + Oynaklık Kümelenmeli Simülasyon (#1, #3, #4, #11, #16)
    const sim = runScenarioSimulation({
        bars,
        logRets,
        lastClose,
        lastAtr: refAtr,
        dailyDrift,
        squeeze,
        volProfile,
        mtfData,
        marketStructure,
        plan,
        simCount: 500,
        maxH: 20
    });

    // 7) 5 / 10 / 20 Mum Vadeleri için Birleşik Olasılık, Fiyat Koridoru & Asimetri (#7, #13, #16)
    const horizons = {};
    let bestHorizon = 10;
    let bestHorizonScore = -Infinity;

    // Barlar arası zaman adımı (grafiğe ileri projeksiyon çizimi için — hafta sonu boşluğundan etkilenmeyen medyan adım)
    const stepDiffs = [];
    for (let i = Math.max(1, n - 6); i < n; i++) {
        const d = Number(bars[i].time) - Number(bars[i - 1].time);
        if (Number.isFinite(d) && d > 0) stepDiffs.push(d);
    }
    stepDiffs.sort((a, b) => a - b);
    const medianStep = stepDiffs.length ? stepDiffs[Math.floor(stepDiffs.length / 2)] : 86400;
    const barStepSec = Math.max(300, Math.min(86400 * 7, medianStep));
    const lastTime = bars[n - 1].time;

    for (const h of HORIZONS) {
        const simUp = sim.curve.upProb[h];
        const aH = analogs.byHorizon[h];
        const hasAnalogH = Boolean(aH && aH.sampleCount >= 3);

        // Analog olasılığı ile simülasyon olasılığını birleştir + kalibrasyon yumuşatması uygula
        const analogBlendWeight = hasAnalogH ? Math.min(0.40, calibration.weights.analog * (aH.sampleCount / 8)) : 0;
        const blendedRawUp = hasAnalogH
            ? (simUp * (1 - analogBlendWeight) + aH.upProb * analogBlendWeight)
            : simUp;

        // Aşırı özgüven freni (#13)
        const upProb = clamp(0.50 + (blendedRawUp - 0.50) * Math.max(0.55, calibration.shrinkage), 0.18, 0.82);
        const upPct = Math.round(upProb * 100);
        const downPct = 100 - upPct;

        // Medyan, İyimser (P80) ve Temkinli (P20) fiyat hedefleri
        const bullPrice = (sim.curve.p75[h] + sim.curve.p85[h]) / 2;
        const medianPrice = sim.curve.p50[h];
        const bearPrice = (sim.curve.p15[h] + sim.curve.p25[h]) / 2;

        const bullPct = Number((((bullPrice - lastClose) / lastClose) * 100).toFixed(2));
        const medianPct = Number((((medianPrice - lastClose) / lastClose) * 100).toFixed(2));
        const bearPct = Number((((bearPrice - lastClose) / lastClose) * 100).toFixed(2));

        // Asimetrik Yukarı/Aşağı Potansiyel Oranı (#16) — düşük fiyatlı coinler için oransal taban
        const minMag = Math.max(lastClose * 1e-4, 1e-9);
        const upMag = Math.max(minMag, bullPrice - lastClose);
        const dnMag = Math.max(minMag, lastClose - bearPrice);
        const asymmetryRatio = Number((upMag / dnMag).toFixed(2));

        // Yön kararı (%45-%55 arası dürüstçe Kararsız / Pas Geç bölgesi — #13)
        let direction = 'neutral';
        let directionLabel = 'Kararsız / Yatay';
        if (upPct >= 56) {
            direction = 'bull';
            directionLabel = upPct >= 66 ? 'Güçlü Yükseliş Eğilimi' : 'Yükseliş Eğilimi';
        } else if (downPct >= 56) {
            direction = 'bear';
            directionLabel = downPct >= 66 ? 'Güçlü Düşüş Eğilimi' : 'Düşüş Eğilimi';
        }

        // Üst zaman dilimi uyumu (#15)
        let upperTfStatus = 'neutral';
        if (upperTf.ready && direction !== 'neutral' && upperTf.dir !== 'neutral') {
            upperTfStatus = upperTf.dir === direction ? 'aligned' : 'conflict';
        }

        // Grafik ileri projeksiyon serisi (t = 0..h) — cent altı varlıklar için dinamik ondalık hassasiyeti
        const dec = lastClose >= 100 ? 2 : lastClose >= 1 ? 4 : lastClose >= 0.01 ? 6 : 8;
        const futureSeries = {
            upper: [],
            median: [],
            lower: [],
            whitespace: []
        };
        for (let t = 0; t <= h; t++) {
            const ts = (timeframe === '1d' && t > 0)
                ? advanceBusinessDaySec(lastTime, t)
                : (lastTime + t * barStepSec);
            futureSeries.upper.push({ time: ts, value: Number(((sim.curve.p75[t] + sim.curve.p85[t]) / 2).toFixed(dec)) });
            futureSeries.median.push({ time: ts, value: Number(sim.curve.p50[t].toFixed(dec)) });
            futureSeries.lower.push({ time: ts, value: Number(((sim.curve.p15[t] + sim.curve.p25[t]) / 2).toFixed(dec)) });
            if (t > 0) futureSeries.whitespace.push({ time: ts });
        }

        const edge = Math.abs(upPct - 50);
        const asymBonus = direction === 'bull' ? (asymmetryRatio - 1) * 6 : direction === 'bear' ? ((1 / Math.max(asymmetryRatio, 0.1)) - 1) * 6 : 0;
        const hScore = edge + asymBonus + (h === 10 ? 2 : 0);
        if (hScore > bestHorizonScore) {
            bestHorizonScore = hScore;
            bestHorizon = h;
        }

        horizons[h] = {
            horizon: h,
            upPct,
            downPct,
            direction,
            directionLabel,
            upperTfStatus,
            bullPrice,
            medianPrice,
            bearPrice,
            bullPct,
            medianPct,
            bearPct,
            asymmetryRatio,
            planOutcome: sim.planOutcomeByH[h],
            analogSample: hasAnalogH ? aH.sampleCount : 0,
            analogUpPct: hasAnalogH ? Math.round(aH.upProb * 100) : null,
            analogMedianPct: hasAnalogH ? Number((aH.medianRet * 100).toFixed(1)) : null,
            futureSeries
        };
    }

    // 8) Model Uzlaşısı & Güven Derecesi (A / B / C / D) (#6, #13, #14, #15)
    const refH = horizons[bestHorizon];
    const activeVotes = modelVotes.filter(v => v.active);
    const targetSign = refH.direction === 'bull' ? 1 : refH.direction === 'bear' ? -1 : 0;
    const agreeCount = targetSign === 0
        ? 0
        : activeVotes.filter(v => (v.score * targetSign) > 0.08).length;
    const consensusPct = activeVotes.length ? Math.round((agreeCount / activeVotes.length) * 100) : 0;

    let confScore = 0;
    const edgeMag = Math.abs(refH.upPct - 50);
    if (edgeMag >= 9) confScore += 24;
    else if (edgeMag >= 6) confScore += 13;
    // Tek yönlü aşırı uzama freni: uzlaşı zayıfken ekstrem olasılıkları ödüllendirme
    if (edgeMag >= 15 && consensusPct < 75) confScore -= 5;

    if (consensusPct >= 75) confScore += 28;
    else if (consensusPct >= 50) confScore += 14;
    else if (refH.direction !== 'neutral') confScore -= 6;

    if (calibration.sampleCount >= 10 && calibration.dirAccuracyPct >= 58) confScore += 22;
    else if (calibration.sampleCount >= 8 && calibration.dirAccuracyPct >= 52) confScore += 12;
    else if (calibration.sampleCount >= 8 && calibration.dirAccuracyPct < 47) confScore -= 12;

    if (refH.upperTfStatus === 'aligned') confScore += 12;
    else if (refH.upperTfStatus === 'conflict') confScore -= 12;

    // Geri dönüşlü (testere) hafızada yön tahmini en zayıftır; rastgelede hafif temkin
    if (memory.regime === 'MEAN_REV') confScore -= 14;
    else if (memory.regime === 'RANDOM') confScore -= 6;

    if (analogs.count >= 6 && analogs.avgSimilarity >= 68) confScore += 8;

    const lastE50 = e50Arr[n - 1];
    const dirDistE50 = (targetSign !== 0 && Number.isFinite(lastE50) && refAtr > 0)
        ? (targetSign * (lastClose - lastE50)) / refAtr
        : 0;
    const forecastOverextended = dirDistE50 >= 2.8;
    if (forecastOverextended) confScore -= 10;

    const calibOkForA = calibration.sampleCount < 8 || calibration.dirAccuracyPct >= 50;
    const eligibleForA =
        consensusPct >= 75 &&
        memory.regime !== 'MEAN_REV' &&
        refH.upperTfStatus !== 'conflict' &&
        !forecastOverextended &&
        calibOkForA;

    let confidenceGrade = 'D';
    let confidenceLabel = 'Düşük Güven / Kararsız';
    if (refH.direction === 'neutral' || confScore < 35) {
        confidenceGrade = 'D';
        confidenceLabel = 'Düşük Güven / Kararsız';
    } else if (confScore >= 72 && eligibleForA) {
        confidenceGrade = 'A';
        confidenceLabel = 'Yüksek Güven (Güçlü Uzlaşı)';
    } else if (confScore >= 54 && (memory.regime !== 'MEAN_REV' || confScore >= 64)) {
        confidenceGrade = 'B';
        confidenceLabel = 'İyi Güven';
    } else {
        confidenceGrade = 'C';
        confidenceLabel = 'Orta Güven (Temkinli)';
    }

    // 9) Tahmin İptal Eşiği (#17) — Tahminin erken bozulduğu somut fiyat seviyesi
    let recentSwingLow = bars[n - 1].low;
    let recentSwingHigh = bars[n - 1].high;
    for (let k = Math.max(0, n - 8); k < n; k++) {
        if (bars[k].low < recentSwingLow) recentSwingLow = bars[k].low;
        if (bars[k].high > recentSwingHigh) recentSwingHigh = bars[k].high;
    }

    let invalidationPrice = null;
    let invalidationText = 'Yön kararsız olduğu için net iptal eşiği oluşmadı; kırılım bekleyin.';
    if (refH.direction === 'bull') {
        const atrFloor = lastClose - 1.45 * refAtr;
        invalidationPrice = (plan && plan.dir === 'bull' && Number.isFinite(plan.sl) && plan.sl < lastClose)
            ? plan.sl
            : Math.min(recentSwingLow * 0.996, atrFloor);
        invalidationPrice = Math.max(lastClose * 0.5, invalidationPrice);
        invalidationText = `Yükseliş senaryosu bu seviyenin üstünde geçerlidir; altında kapanış gelirse senaryo bozulur.`;
    } else if (refH.direction === 'bear') {
        const atrCeil = lastClose + 1.45 * refAtr;
        invalidationPrice = (plan && plan.dir === 'bear' && Number.isFinite(plan.sl) && plan.sl > lastClose)
            ? plan.sl
            : Math.max(recentSwingHigh * 1.004, atrCeil);
        invalidationText = `Düşüş senaryosu bu seviyenin altında geçerlidir; üstünde kapanış gelirse senaryo bozulur.`;
    }

    return {
        ready: true,
        lastClose,
        bestHorizon,
        confidenceGrade,
        confidenceLabel,
        confidenceScore: clamp(confScore, 0, 100),
        consensusPct,
        agreeCount,
        totalModels: activeVotes.length,
        squeezeExpansion: Boolean(squeeze && squeeze.isSqueeze),
        memory,
        upperTf,
        seasonality,
        calibration,
        analogs,
        modelVotes,
        contextNotes,
        invalidationPrice,
        invalidationText,
        horizons
    };
}
