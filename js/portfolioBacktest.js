// =====================================================================
// GERÇEK VERİ PORTFÖY, PİYASA REJİMİ KALKANI & WALK-FORWARD MOTORU
// Kronolojik eşzamanlı pozisyon sınırı, Endeks EMA50/EMA200 Rejim Kalkanı
// (sıfır lookahead), bileşik bakiye eğrisi, İlk %50 / Son %50 zaman dilimi ve Yıllık Kırılım
// =====================================================================

import { FLEXIBLE_MACRO_SHIELD, isFlexibleMacroShieldPass } from './strategyConfig.js?v=20261210a2';
import { resolveStockSectorEtf } from './sectorRotation.js?v=20261210a2';

function toEpochSec(t) {
    const n = Number(t);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
}

function fmtDateYmd(sec) {
    if (!sec || !Number.isFinite(sec)) return '—';
    const d = new Date(sec * 1000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function getYearUtc(sec) {
    if (!sec || !Number.isFinite(sec)) return 0;
    return new Date(sec * 1000).getUTCFullYear();
}

function calcSimpleEmaSeries(closes, period) {
    const n = closes.length;
    const out = new Array(n).fill(null);
    if (n < period || period < 1) return out;
    let sum = 0;
    for (let i = 0; i < period; i++) sum += closes[i];
    let ema = sum / period;
    out[period - 1] = ema;
    const k = 2 / (period + 1);
    for (let i = period; i < n; i++) {
        ema = closes[i] * k + ema * (1 - k);
        out[i] = ema;
    }
    return out;
}

/**
 * Seçili radar evreni veya sembol için Piyasa Rejimi Kalkanı referans endeksini döndürür.
 * Emtia / Döviz / Makro göstergeler fallbackSpec.exempt ile muaf tutulur.
 */
export function getUniverseRegimeBenchmark(universeId, sym = '', fallbackSpec = null) {
    const u = String(universeId || '').toLowerCase();
    if (u === 'nasdaq100' || u === 'nasdaq200' || u === 'us_thematic') {
        return { symbol: 'QQQ', src: 'yahoo', market: 'Nasdaq-100 (QQQ)', exempt: false };
    }
    if (u === 'sp500_top' || u === 'sp500' || u === 'us_mid_small' || u === 'us_sectors') {
        return { symbol: 'SPY', src: 'yahoo', market: 'S&P 500 (SPY)', exempt: false };
    }
    if (u === 'bist30' || u === 'bist100' || u === 'bist200') {
        return { symbol: 'XU100.IS', src: 'yahoo', market: 'BIST 100 (XU100)', exempt: false };
    }
    if (u === 'crypto50' || u === 'crypto150') {
        return { symbol: 'BTCUSDT', src: 'binance', market: 'Bitcoin (BTCUSDT)', exempt: false };
    }
    if (u === 'europe50') {
        return { symbol: '^STOXX50E', src: 'yahoo', market: 'Euro Stoxx 50', exempt: false };
    }
    if (fallbackSpec) {
        if (fallbackSpec.exempt || !fallbackSpec.symbol) return { symbol: null, src: null, market: fallbackSpec.market || 'Muaf', exempt: true };
        return { symbol: fallbackSpec.symbol, src: fallbackSpec.src || 'yahoo', market: fallbackSpec.market || fallbackSpec.symbol, exempt: false };
    }
    const s = String(sym || '').toUpperCase().trim();
    if (s.endsWith('USDT')) return { symbol: 'BTCUSDT', src: 'binance', market: 'Bitcoin (BTCUSDT)', exempt: false };
    if (s.endsWith('.IS')) return { symbol: 'XU100.IS', src: 'yahoo', market: 'BIST 100 (XU100)', exempt: false };
    return { symbol: 'SPY', src: 'yahoo', market: 'S&P 500 (SPY)', exempt: false };
}

/**
 * ^VIX mumlarından sıfır lookahead kapanış zaman çizelgesi üretir.
 */
export function buildVixTimeline(vixBars = []) {
    if (!Array.isArray(vixBars) || vixBars.length < 5) return [];
    const sorted = vixBars
        .map(b => ({ time: toEpochSec(b && b.time), close: Number(b && b.close) }))
        .filter(b => b.time > 0 && Number.isFinite(b.close) && b.close > 0)
        .sort((a, b) => a.time - b.time);
    if (sorted.length < 5) return [];

    const diffs = [];
    for (let i = 1; i < Math.min(sorted.length, 40); i++) {
        const d = sorted[i].time - sorted[i - 1].time;
        if (d >= 60 && d <= 7 * 86400) diffs.push(d);
    }
    diffs.sort((a, b) => a - b);
    const medDiff = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 86400;
    const closeOffsetSec = Math.max(60, Math.round(medDiff * 0.95));

    return sorted.map(b => ({
        time: b.time,
        closeTime: b.time + closeOffsetSec,
        close: Number(b.close.toFixed(2))
    }));
}

/**
 * Sıfır lookahead ^VIX araması: entryTime'dan önce kapanmış en son VIX değerini döndürür.
 */
export function lookupVixAtTime(vixTimeline, entryTime) {
    if (!Array.isArray(vixTimeline) || !vixTimeline.length || !entryTime) return null;
    const t = toEpochSec(entryTime);
    let lo = 0;
    let hi = vixTimeline.length - 1;
    let ans = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const ct = Number.isFinite(vixTimeline[mid].closeTime) ? vixTimeline[mid].closeTime : (vixTimeline[mid].time + 1);
        if (ct <= t) {
            ans = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return ans >= 0 ? vixTimeline[ans] : null;
}

/**
 * ^VIX mumlarından sıfır lookahead kapanış + EMA20 zaman çizelgesi üretir (Faz 4 Esnek Kalkan).
 */
export function buildVixTimelineWithEma20(vixBars = []) {
    const base = buildVixTimeline(vixBars);
    if (!base.length) return [];
    const closes = base.map(b => b.close);
    const ema20 = calcSimpleEmaSeries(closes, FLEXIBLE_MACRO_SHIELD.vixEmaPeriod);
    return base.map((b, i) => ({
        ...b,
        ema20: Number.isFinite(ema20[i]) ? Number(ema20[i].toFixed(2)) : null
    }));
}

/**
 * Sıfır lookahead ^VIX + EMA20 araması.
 */
export function lookupVixEmaAtTime(vixTimeline, entryTime) {
    return lookupVixAtTime(vixTimeline, entryTime);
}

/**
 * Canlı Esnek Makro Kalkan (Faz 4):
 * SPY > EMA50 VE (VIX < 30 VEYA VIX < VIX_EMA20)
 */
export function evaluateFlexibleMacroShield({ spyBars = [], vixBars = [] } = {}) {
    const spy = evaluateCurrentBenchmarkRegime(spyBars, 'SPY');
    const vixTl = buildVixTimelineWithEma20(vixBars);
    const vixLast = vixTl.length ? vixTl[vixTl.length - 1] : null;

    const spyClose = spy && Number.isFinite(spy.close) ? spy.close : null;
    const spyEma50 = spy && Number.isFinite(spy.ema50) ? spy.ema50 : null;
    const vixClose = vixLast && Number.isFinite(vixLast.close) ? vixLast.close : null;
    const vixEma20 = vixLast && Number.isFinite(vixLast.ema20) ? vixLast.ema20 : null;

    const ready = spyClose !== null && spyEma50 !== null && vixClose !== null;
    const check = ready
        ? isFlexibleMacroShieldPass({ spyClose, spyEma50, vixClose, vixEma20 })
        : { pass: false, spyOk: false, vixOk: false, vixUnder30: false, vixUnderEma: false };

    let tone = 'slate';
    let badge = '⏳ ESNEK KALKAN: VERİ BEKLENİYOR';
    let summary = 'SPY veya VIX verisi henüz yüklenmedi.';
    if (ready) {
        const spyPart = check.spyOk ? `SPY > EMA50` : `SPY < EMA50`;
        const vixPart = check.vixUnder30
            ? `VIX ${vixClose.toFixed(1)} < 30`
            : check.vixUnderEma
                ? `VIX ${vixClose.toFixed(1)} < EMA20 (${vixEma20.toFixed(1)})`
                : `VIX ${vixClose.toFixed(1)} ≥ 30 & EMA20 üstü`;
        if (check.pass) {
            tone = 'emerald';
            badge = '🟢 ESNEK KALKAN: LONG AÇIK';
            summary = `${spyPart} VE ${vixPart} — Long girişler aktif.`;
        } else {
            tone = 'rose';
            badge = '🛑 ESNEK KALKAN: LONG KAPALI';
            summary = `${spyPart} | ${vixPart} — Yeni Long girişler korumada.`;
        }
    }

    return {
        ready,
        pass: check.pass,
        spyOk: check.spyOk,
        vixOk: check.vixOk,
        vixUnder30: check.vixUnder30,
        vixUnderEma: check.vixUnderEma,
        spyClose,
        spyEma50,
        vixClose,
        vixEma20,
        tone,
        badge,
        summary
    };
}

/**
 * Endeks mumlarından sıfır lookahead zaman çizelgesi üretir (EMA50 + EMA200).
 */
export function buildBenchmarkRegimeTimeline(benchBars = []) {
    if (!Array.isArray(benchBars) || benchBars.length < 52) return [];
    const sorted = benchBars
        .map(b => ({ time: toEpochSec(b && b.time), close: Number(b && b.close) }))
        .filter(b => b.time > 0 && Number.isFinite(b.close) && b.close > 0)
        .sort((a, b) => a.time - b.time);
    if (sorted.length < 52) return [];

    // Medyan mum süresini hesapla (günlük ~86400s, 4H ~14400s) — sıfır lookahead kapanış zamanı için
    const diffs = [];
    for (let i = 1; i < Math.min(sorted.length, 40); i++) {
        const d = sorted[i].time - sorted[i - 1].time;
        if (d >= 60 && d <= 7 * 86400) diffs.push(d);
    }
    diffs.sort((a, b) => a - b);
    const medDiff = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 86400;
    const closeOffsetSec = Math.max(60, Math.round(medDiff * 0.95));

    const closes = sorted.map(b => b.close);
    const ema50 = calcSimpleEmaSeries(closes, 50);
    const ema200 = calcSimpleEmaSeries(closes, 200);

    return sorted.map((b, i) => {
        const e50 = ema50[i];
        const e200 = ema200[i];
        const above50 = Number.isFinite(e50) ? b.close >= e50 : null;
        const above200 = Number.isFinite(e200) ? b.close >= e200 : null;
        return {
            time: b.time,
            closeTime: b.time + closeOffsetSec,
            close: b.close,
            ema50: e50,
            ema200: e200,
            above50,
            above200,
            strictBull: above50 === true && (above200 === null || above200 === true),
            strictBear: above50 === false
        };
    });
}

/**
 * Sıfır Lookahead araması: entryTime'dan KESİN OLARAK ÖNCE kapanmış (closeTime <= entryTime)
 * en son endeks mumunun rejim bilgisini ikili arama ile döndürür.
 */
export function lookupRegimeAtTime(timeline, entryTime) {
    if (!Array.isArray(timeline) || !timeline.length || !entryTime) return null;
    const t = toEpochSec(entryTime);
    let lo = 0;
    let hi = timeline.length - 1;
    let ans = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const ct = Number.isFinite(timeline[mid].closeTime) ? timeline[mid].closeTime : (timeline[mid].time + 1);
        if (ct <= t) {
            ans = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    if (ans < 0) return null;
    const pt = timeline[ans];
    return pt && pt.above50 !== null ? pt : null;
}

/**
 * Canlı Sinyal Radarı için en güncel endeks rejim özetini hesaplar.
 */
export function evaluateCurrentBenchmarkRegime(benchBars = [], symbolLabel = '') {
    const timeline = buildBenchmarkRegimeTimeline(benchBars);
    if (!timeline.length) return null;
    const last = timeline[timeline.length - 1];
    if (!last || last.above50 === null || !Number.isFinite(last.ema50)) return null;

    const dist50Pct = Number((((last.close - last.ema50) / last.ema50) * 100).toFixed(1));
    const dist200Pct = Number.isFinite(last.ema200)
        ? Number((((last.close - last.ema200) / last.ema200) * 100).toFixed(1))
        : null;

    let regime = 'bull';
    let tone = 'emerald';
    let label = `🛡️ ${symbolLabel || 'Endeks'} BOĞA (${dist50Pct >= 0 ? '+' : ''}${dist50Pct}% EMA50)`;
    let guidance = 'Endeks EMA50 üzerinde — Long kırılımlar rejimle uyumlu, ters Short işlemlerde temkinli olun.';

    if (!last.above50) {
        regime = 'bear';
        tone = 'rose';
        label = `🛑 ${symbolLabel || 'Endeks'} AYI REJİMİ (${dist50Pct}% EMA50)`;
        guidance = 'Endeks EMA50 altında — Long kırılımlar yüksek sahte kırılım riski taşır (rejim kalkanı Long freni önerir), Short kurulumlar rejimle uyumlu.';
    } else if (last.above200 === false) {
        regime = 'caution';
        tone = 'amber';
        label = `⚠️ ${symbolLabel || 'Endeks'} TOPARLANMA (>EMA50 / <EMA200)`;
        guidance = 'Endeks kısa vadede EMA50 üstünde ama uzun vadeli EMA200 altında — Long işlemlerde seçici (80+ / taze kırılım) ve yarım risk (0.65R) önerilir.';
    }

    return {
        symbol: symbolLabel || '',
        regime,
        tone,
        above50: last.above50,
        above200: last.above200,
        close: last.close,
        ema50: last.ema50,
        ema200: last.ema200,
        dist50Pct,
        dist200Pct,
        label,
        guidance
    };
}

/**
 * Üçlü ABD Piyasa Rejimi Kalkanı: SPY (S&P 500) + QQQ (Nasdaq-100) + ^VIX (Korku / Opsiyon Primi).
 */
export function evaluateUsTripleRegime({ spyBars = [], qqqBars = [], vixBars = [] } = {}) {
    const spy = evaluateCurrentBenchmarkRegime(spyBars, 'SPY');
    const qqq = evaluateCurrentBenchmarkRegime(qqqBars, 'QQQ');
    const vixTl = buildVixTimeline(vixBars);
    const vixLast = vixTl.length ? vixTl[vixTl.length - 1] : null;
    if (!spy && !qqq && !vixLast) return null;

    const vixVal = vixLast ? vixLast.close : null;
    let vixBand = 'normal';
    let vixLabel = vixVal !== null ? `VIX ${vixVal.toFixed(1)}` : 'VIX —';
    let vixOptionsNote = 'Normal opsiyon primi';
    if (vixVal !== null) {
        if (vixVal < 18) {
            vixBand = 'low';
            vixLabel = `VIX ${vixVal.toFixed(1)} (Ucuz Prim)`;
            vixOptionsNote = 'Opsiyon primleri ucuz — taze kırılımda tek bacaklı Call/Put avantajlı.';
        } else if (vixVal >= 25) {
            vixBand = 'high';
            vixLabel = `VIX ${vixVal.toFixed(1)} (Yüksek Korku)`;
            vixOptionsNote = 'Korku yüksek & opsiyon primleri pahalı — tek bacaklı Call yerine Debit Spread veya hisse tercih edin.';
        } else {
            vixBand = 'normal';
            vixLabel = `VIX ${vixVal.toFixed(1)} (Normal)`;
            vixOptionsNote = 'Dengeli volatilite — 80+ taze kırılımlarda 30–45 DTE Call/Put uygun.';
        }
    }

    const spyBull = spy ? spy.above50 === true : null;
    const qqqBull = qqq ? qqq.above50 === true : null;
    const bothBull = (spyBull === true && qqqBull !== false) || (qqqBull === true && spyBull !== false);
    const bothBear = (spyBull === false && qqqBull !== true) || (qqqBull === false && spyBull !== true);

    let regime = 'caution';
    let tone = 'amber';
    let badge = '⚠️ ABD SEÇİCİ / KARMA';
    let guidance = 'SPY ve QQQ ayrışıyor veya volatilite yüksek — yalnızca 80+ / taze kırılımlarda yarım riskle işlem alın.';

    if (bothBear) {
        regime = 'bear';
        tone = 'rose';
        badge = '🛑 ABD AYI REJİMİ: KALKAN DEVREDE';
        guidance = 'SPY ve QQQ EMA50 altında — Long kırılımlar ve Call opsiyonlarında yüksek tuzak riski; nakitte kalın veya seçici Put/Spread değerlendirin.';
    } else if (bothBull && vixBand !== 'high') {
        regime = 'bull';
        tone = 'emerald';
        badge = '🟢 ABD BOĞA REJİMİ';
        guidance = 'SPY & QQQ EMA50 üzerinde ve VIX sakin — ABD Long hisse kırılımları ve taze Call opsiyonları için en verimli zemin.';
    } else if (bothBull && vixBand === 'high') {
        regime = 'caution';
        tone = 'amber';
        badge = '⚠️ BOĞA AMA YÜKSEK VIX';
        guidance = 'Endeksler EMA50 üstünde ancak VIX ≥ 25 — Long hissede boyut küçültün, opsiyonda çıplak Call yerine Bull Call Spread kullanın.';
    }

    return {
        spy,
        qqq,
        vix: vixLast ? { close: vixVal, band: vixBand, label: vixLabel, optionsNote: vixOptionsNote } : null,
        regime,
        tone,
        badge,
        guidance,
        optionsNote: vixOptionsNote
    };
}

export function isTradeAllowedByRegime(dir, regimePoint, regimeGate = 'off') {
    if (!regimeGate || regimeGate === 'off' || !regimePoint || regimePoint.above50 === null) return true;
    const isBull = dir === 'bull';
    if (regimeGate === 'strict') {
        return isBull ? Boolean(regimePoint.strictBull) : Boolean(regimePoint.strictBear);
    }
    // Varsayılan 'ema50': Long yalnızca Endeks >= EMA50 iken, Short yalnızca Endeks < EMA50 iken
    return isBull ? (regimePoint.above50 === true) : (regimePoint.above50 === false);
}

/**
 * PB5: Ana portföy eğrisiyle aynı yöntem — işlemler giriş sırasıyla açılır, çıkış sırasıyla kapanır, risk girişteki
 * bakiyeyle ölçülür. Başlangıç bakiyesi 1; dönen değer son bakiye ve en büyük düşüş (%).
 */
function simulateEquityPath(trades, riskFrac) {
    let eq = 1.0;
    let peakEq = 1.0;
    let maxDdPct = 0;
    const open = [];
    const settle = (cutoff) => {
        open.sort((a, b) => a.exitTime - b.exitTime);
        while (open.length && open[0].exitTime < cutoff) {
            const d = open.shift();
            eq = Math.max(0.01, eq + d.entryEq * riskFrac * d.r);
            if (eq > peakEq) peakEq = eq;
            const ddPct = peakEq > 0 ? ((peakEq - eq) / peakEq) * 100 : 0;
            if (ddPct > maxDdPct) maxDdPct = ddPct;
        }
    };
    const sorted = [...trades].sort((a, b) => (a.entryTime || 0) - (b.entryTime || 0));
    for (const tr of sorted) {
        settle(tr.entryTime || 0);
        open.push({ exitTime: Number.isFinite(tr.exitTime) ? tr.exitTime : (tr.entryTime || 0), r: Number(tr.pnlR) || 0, entryEq: eq });
    }
    settle(Number.POSITIVE_INFINITY);
    return { eq, maxDdPct };
}

function computeSegmentStats(trades, riskPct = 1.0) {
    let closed = 0;
    let wins = 0;
    let losses = 0;
    let grossWinR = 0;
    let grossLossR = 0;
    let netR = 0;
    let curLossStreak = 0;
    let maxConsecLoss = 0;
    let cumR = 0;
    let peakR = 0;
    let maxDdR = 0;
    let eq = 1.0;
    let maxDdPct = 0;
    const riskFrac = Math.max(0.001, Number(riskPct) / 100);

    for (const tr of trades) {
        const r = Number(tr.pnlR) || 0;
        closed++;
        netR += r;
        if (r > 0) {
            wins++;
            grossWinR += r;
            curLossStreak = 0;
        } else if (r < 0) {
            losses++;
            grossLossR += Math.abs(r);
            curLossStreak++;
            if (curLossStreak > maxConsecLoss) maxConsecLoss = curLossStreak;
        }
        cumR += r;
        if (cumR > peakR) peakR = cumR;
        const ddR = peakR - cumR;
        if (ddR > maxDdR) maxDdR = ddR;

    }
    const path = simulateEquityPath(trades, riskFrac);
    eq = path.eq;
    maxDdPct = path.maxDdPct;

    const winRate = closed > 0 ? Math.round((wins / closed) * 100) : 0;
    const profitFactor = grossLossR > 0
        ? Number((grossWinR / grossLossR).toFixed(2))
        : (grossWinR > 0 ? 9.99 : 0);
    const expectancyR = closed > 0 ? Number((netR / closed).toFixed(2)) : 0;
    const returnPct = Number(((eq - 1) * 100).toFixed(1));
    const calmar = maxDdPct > 0.1
        ? Number((returnPct / maxDdPct).toFixed(2))
        : (returnPct > 0 ? 9.99 : 0);

    const startTime = trades.length ? trades[0].entryTime : 0;
    const endTime = trades.length ? trades[trades.length - 1].exitTime : 0;

    return {
        closed,
        wins,
        losses,
        winRate,
        profitFactor,
        netR: Number(netR.toFixed(2)),
        expectancyR,
        returnPct,
        maxDrawdownR: Number(maxDdR.toFixed(2)),
        maxDrawdownPct: Number(maxDdPct.toFixed(1)),
        maxConsecLoss,
        calmar,
        startDate: fmtDateYmd(startTime),
        endDate: fmtDateYmd(endTime)
    };
}

/**
 * Gerçek geçmiş veriler üzerinden kronolojik portföy + Piyasa Rejimi Kalkanı + Walk-Forward (50/50) simülasyonu.
 *
 * @param {Array<{symbol:string, benchSymbol?:string|null, backtest:Object|null, error:string|null}>} entries
 * @param {Object} [options]
 * @param {number} [options.initialCapital=10000]
 * @param {number} [options.riskPct=1.0]
 * @param {number} [options.maxConcurrent=5]
 * @param {'runner'|'fixed'} [options.exitMode='runner']
 * @param {'all'|'bull'|'bear'} [options.dirFilter='all']
 * @param {'off'|'ema50'|'strict'} [options.regimeGate='off']
 * @param {number} [options.minQuality=0]
 * @param {Object<string, Array>} [options.benchmarkTimelines]
 */
export function simulatePortfolioWalkForward(entries = [], options = {}) {
    const initialCapital = Math.max(100, Number(options.initialCapital) || 10000);
    const riskPct = Math.min(10, Math.max(0.1, Number(options.riskPct) || 1.0));
    const maxConcurrent = Number.isFinite(Number(options.maxConcurrent))
        ? Math.max(0, Math.floor(Number(options.maxConcurrent)))
        : 5;
    const maxPerSector = Number.isFinite(Number(options.maxPerSector))
        ? Math.max(0, Math.floor(Number(options.maxPerSector)))
        : 0;
    const exitMode = options.exitMode === 'fixed'
        ? 'fixed'
        : options.exitMode === 'hybrid_c5'
            ? 'hybrid_c5'
            : 'runner';
    const dirFilter = (options.dirFilter === 'bull' || options.dirFilter === 'bear') ? options.dirFilter : 'all';
    const regimeGate = (options.regimeGate === 'ema50' || options.regimeGate === 'strict' || options.regimeGate === 'flexible')
        ? options.regimeGate
        : 'off';
    const minQuality = Math.max(0, Math.min(98, Number(options.minQuality) || 0));
    const minVolRatio = Math.max(0, Number(options.minVolRatio) || 0);
    const rankByVolume = Boolean(options.rankByVolume);
    const vixMax = Math.max(0, Number(options.vixMax) || 0);
    const benchmarkTimelines = options.benchmarkTimelines || {};
    const vixTimeline = Array.isArray(options.vixTimeline) ? options.vixTimeline : [];

    // 1) Tüm sembollerdeki kapanmış gerçek işlemleri kronolojik havuzda topla
    const pool = [];
    let skippedByRegime = 0;
    // PB2: Kalkan açıkken endeks rejimi bilinmediği için (veri yok / EMA henüz oluşmamış) filtrelenmeden geçen işlemler
    let uncoveredByRegime = 0;
    let skippedByVix = 0;
    let skippedByQuality = 0;
    let skippedByVolume = 0;
    const usedBenchSymbols = new Set();

    for (const entry of (entries || [])) {
        if (!entry || !entry.backtest) continue;
        const tradeList = Array.isArray(entry.backtest.allTrades) ? entry.backtest.allTrades : entry.backtest.trades;
        if (!Array.isArray(tradeList)) continue;
        const sym = String(entry.symbol || '').toUpperCase().trim();
        const benchSym = entry.benchSymbol || null;
        const timeline = benchSym && benchmarkTimelines[benchSym] ? benchmarkTimelines[benchSym] : null;
        if (timeline && timeline.length) usedBenchSymbols.add(benchSym);

        for (const tr of tradeList) {
            if (!tr || tr.outcome === 'OPEN') continue;
            if (dirFilter !== 'all' && tr.dir !== dirFilter) continue;
            const entryTime = toEpochSec(tr.time);
            if (!entryTime) continue;

            const qVal = Number(tr.quality) || 0;
            if (minQuality > 0 && qVal < minQuality) {
                skippedByQuality++;
                continue;
            }

            const volVal = Number(tr.volRatio);
            if (minVolRatio > 0 && (!Number.isFinite(volVal) || volVal < minVolRatio)) {
                skippedByVolume++;
                continue;
            }

            if (regimeGate !== 'off') {
                const regPtCov = timeline && timeline.length ? lookupRegimeAtTime(timeline, entryTime) : null;
                if (!regPtCov) uncoveredByRegime++;
                else if (regimeGate === 'strict' && (tr.dir || 'bull') === 'bull' && regPtCov.above200 === null) uncoveredByRegime++;
            }

            if (regimeGate === 'flexible' && timeline && timeline.length) {
                const regPt = lookupRegimeAtTime(timeline, entryTime);
                if (regPt) {
                    const tradeDir = tr.dir || 'bull';
                    if (tradeDir === 'bull') {
                        const vixPt = vixTimeline.length ? lookupVixEmaAtTime(vixTimeline, entryTime) : null;
                        if (vixPt && Number.isFinite(vixPt.close)) {
                            const flexCheck = isFlexibleMacroShieldPass({
                                spyClose: regPt.close,
                                spyEma50: regPt.ema50,
                                vixClose: vixPt.close,
                                vixEma20: Number.isFinite(vixPt.ema20) ? vixPt.ema20 : null
                            });
                            if (!flexCheck.pass) {
                                skippedByRegime++;
                                continue;
                            }
                        } else if (regPt.above50 !== true) {
                            skippedByRegime++;
                            continue;
                        }
                    } else if (regPt.above50 !== false) {
                        skippedByRegime++;
                        continue;
                    }
                }
            } else if (regimeGate !== 'off' && timeline && timeline.length) {
                const regPt = lookupRegimeAtTime(timeline, entryTime);
                if (regPt && !isTradeAllowedByRegime(tr.dir || 'bull', regPt, regimeGate)) {
                    skippedByRegime++;
                    continue;
                }
            }

            // ^VIX Korku Kalkanı: VIX >= vixMax iken Long kırılımları durdur (yüksek volatilite tuzakları)
            if (vixMax > 0 && (tr.dir || 'bull') === 'bull' && vixTimeline.length) {
                const vixPt = lookupVixAtTime(vixTimeline, entryTime);
                if (vixPt && vixPt.close >= vixMax) {
                    skippedByVix++;
                    continue;
                }
            }

            const rawExit = exitMode === 'hybrid_c5'
                ? toEpochSec(tr.hybridC5ExitTime || tr.runnerExitTime || tr.exitTime || tr.time)
                : exitMode === 'runner'
                    ? toEpochSec(tr.runnerExitTime || tr.exitTime || tr.time)
                    : toEpochSec(tr.exitTime || tr.time);
            const exitTime = Math.max(entryTime + 60, rawExit);
            const pnlR = exitMode === 'hybrid_c5'
                ? (Number.isFinite(Number(tr.hybridC5R)) ? Number(tr.hybridC5R) : (Number.isFinite(Number(tr.runnerR)) ? Number(tr.runnerR) : Number(tr.rVal) || 0))
                : exitMode === 'runner'
                    ? (Number.isFinite(Number(tr.runnerR)) ? Number(tr.runnerR) : Number(tr.rVal) || 0)
                    : (Number(tr.rVal) || 0);
            pool.push({
                symbol: sym,
                sectorEtf: resolveStockSectorEtf(sym),
                entryTime,
                exitTime,
                dir: tr.dir || 'bull',
                name: tr.name || 'Formasyon',
                conceptKey: tr.conceptKey || 'unknown',
                quality: qVal,
                volRatio: Number.isFinite(volVal) ? volVal : 0,
                outcome: tr.outcome,
                pnlR: Number(pnlR.toFixed(2))
            });
        }
    }

    // Kronolojik sıralama (rankByVolume aktifse aynı mumda yüksek hacimli kırılım önce, değilse yüksek kalite önce)
    pool.sort((a, b) => (a.entryTime - b.entryTime)
        || (rankByVolume ? ((b.volRatio - a.volRatio) || (b.quality - a.quality)) : (b.quality - a.quality))
        || a.symbol.localeCompare(b.symbol));

    // 2) Eşzamanlı pozisyon sınırı ve aynı sembol çakışma kalkanı ile portföy yürütümü
    const taken = [];
    const active = [];
    let skippedByCapacity = 0;
    let skippedBySameSymbol = 0;
    let skippedBySectorCap = 0;

    let equity = initialCapital;
    let peakEquity = initialCapital;
    let maxDrawdownPct = 0;
    let cumR = 0;
    let peakR = 0;
    let maxDrawdownR = 0;
    const riskFrac = riskPct / 100;

    const curve = [];
    if (pool.length > 0) {
        curve.push({ time: pool[0].entryTime, equity: initialCapital, cumR: 0, ddPct: 0 });
    }

    const settleClosedUpTo = (cutoffTime) => {
        active.sort((a, b) => a.exitTime - b.exitTime);
        // PB4: exitTime çıkış mumunun açılış damgası; o mumun açılışında giren işlem için pozisyon hâlâ açık sayılır
        while (active.length > 0 && active[0].exitTime < cutoffTime) {
            const done = active.shift();
            // PB5: risk, pozisyonun açıldığı andaki bakiyenin yüzdesidir (eşzamanlı pozisyonlarda kapanış sırası sonucu değiştirmez)
            equity = Math.max(1, equity + done.entryEquity * riskFrac * done.pnlR);
            if (equity > peakEquity) peakEquity = equity;
            const ddPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
            if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

            cumR += done.pnlR;
            if (cumR > peakR) peakR = cumR;
            const ddR = peakR - cumR;
            if (ddR > maxDrawdownR) maxDrawdownR = ddR;

            curve.push({
                time: done.exitTime,
                equity: Number(equity.toFixed(2)),
                cumR: Number(cumR.toFixed(2)),
                ddPct: Number(ddPct.toFixed(2))
            });
        }
    };

    for (const tr of pool) {
        settleClosedUpTo(tr.entryTime);
        if (active.some(p => p.symbol === tr.symbol)) {
            skippedBySameSymbol++;
            continue;
        }
        if (maxConcurrent > 0 && active.length >= maxConcurrent) {
            skippedByCapacity++;
            continue;
        }
        if (maxPerSector > 0 && tr.sectorEtf) {
            const sameSectorOpen = active.filter(p => p.sectorEtf === tr.sectorEtf).length;
            if (sameSectorOpen >= maxPerSector) {
                skippedBySectorCap++;
                continue;
            }
        }
        active.push({ symbol: tr.symbol, sectorEtf: tr.sectorEtf, exitTime: tr.exitTime, pnlR: tr.pnlR, entryEquity: equity });
        taken.push(tr);
    }
    settleClosedUpTo(Number.POSITIVE_INFINITY);

    // 3) Genel portföy özet metrikleri
    const overall = computeSegmentStats(taken, riskPct);
    const finalEquity = Number(equity.toFixed(2));
    const totalReturnPct = Number((((finalEquity - initialCapital) / initialCapital) * 100).toFixed(1));
    const calmar = maxDrawdownPct > 0.1
        ? Number((totalReturnPct / maxDrawdownPct).toFixed(2))
        : (totalReturnPct > 0 ? 9.99 : 0);

    // 4) İlk %50 / Son %50 zaman dilimi tutarlılığı (PB6: parametre ilk yarıda öğrenilmediği için gerçek bir
    //    ileri test / örneklem dışı test değildir; filtreler tüm dönem görülerek seçilir)
    const splitIdx = Math.floor(taken.length / 2);
    const isTrades = taken.slice(0, splitIdx);
    const oosTrades = taken.slice(splitIdx);
    const inSample = computeSegmentStats(isTrades, riskPct);
    const outOfSample = computeSegmentStats(oosTrades, riskPct);

    let stability;
    if (taken.length < 16 || oosTrades.length < 8) {
        stability = {
            code: 'low_sample',
            label: 'ℹ️ Yetersiz Örneklem',
            tone: 'amber',
            reason: `Sağlam ilk/son yarı kıyaslaması için en az 16 portföy işlemi gerekir (şu an ${taken.length}).`
        };
    } else if (outOfSample.profitFactor >= 1.25 && outOfSample.netR > 0) {
        stability = {
            code: 'robust',
            label: '✅ Son Yarıda Tutarlı',
            tone: 'emerald',
            reason: `Son %50 dilimde PF ${outOfSample.profitFactor.toFixed(2)} ve ${outOfSample.netR >= 0 ? '+' : ''}${outOfSample.netR.toFixed(1)}R ile avantajını korudu.`
        };
    } else if (outOfSample.profitFactor >= 1.0 && outOfSample.netR >= 0) {
        stability = {
            code: 'regime_sensitive',
            label: '⚠️ Rejim Hassasiyeti',
            tone: 'amber',
            reason: `Son %50 dilim pozitif ama zayıflamış (PF ${outOfSample.profitFactor.toFixed(2)}). Sıkı filtre (80+ / taze kırılım) önerilir.`
        };
    } else {
        stability = {
            code: 'weak_oos',
            label: '❌ Son Yarıda Zayıf',
            tone: 'rose',
            reason: `Son %50 dilim negatif (${outOfSample.netR.toFixed(1)}R, PF ${outOfSample.profitFactor.toFixed(2)}). Bu evren/zaman dilimi mevcut rejimde zorlanıyor.`
        };
    }

    // 5) Yıllık kırılım (giriş tarihine göre takvim yılı bazlı)
    const byYearMap = new Map();
    for (const tr of taken) {
        const y = getYearUtc(tr.entryTime);
        if (!y) continue;
        if (!byYearMap.has(y)) byYearMap.set(y, []);
        byYearMap.get(y).push(tr);
    }
    const annual = Array.from(byYearMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([year, list]) => ({
            year,
            ...computeSegmentStats(list, riskPct)
        }));

    // 5b) 12 Aylık Kayan Pencere Tutarlılığı (Rolling 12-Month Consistency)
    const rolling12m = (() => {
        if (!taken.length) {
            return {
                ready: false,
                totalWindows: 0,
                positiveWindows: 0,
                positivePct: 0,
                minWindowNetR: null,
                maxWindowNetR: null,
                summary: '12 aylık kayan pencere için yeterli işlem yok.'
            };
        }
        const toMonthIdx = (sec) => {
            const d = new Date(sec * 1000);
            return d.getUTCFullYear() * 12 + d.getUTCMonth();
        };
        const tradeMonths = taken.map(tr => ({ m: toMonthIdx(tr.entryTime), pnlR: Number(tr.pnlR) || 0 }));
        const firstM = tradeMonths[0].m;
        const lastM = tradeMonths[tradeMonths.length - 1].m;
        const spanMonths = lastM - firstM + 1;
        if (spanMonths < 12) {
            return {
                ready: false,
                totalWindows: 0,
                positiveWindows: 0,
                positivePct: 0,
                minWindowNetR: null,
                maxWindowNetR: null,
                summary: `12 aylık kayan pencere için en az 12 aylık veri gerekir (mevcut ${spanMonths} ay).`
            };
        }
        let totalWindows = 0;
        let positiveWindows = 0;
        let minNetR = Infinity;
        let maxNetR = -Infinity;
        for (let startM = firstM; startM <= lastM - 11; startM++) {
            const endM = startM + 11;
            let count = 0;
            let netR = 0;
            for (const tm of tradeMonths) {
                if (tm.m >= startM && tm.m <= endM) {
                    count++;
                    netR += tm.pnlR;
                }
            }
            if (count > 0) {
                totalWindows++;
                const rNet = Number(netR.toFixed(2));
                if (rNet > 0) positiveWindows++;
                if (rNet < minNetR) minNetR = rNet;
                if (rNet > maxNetR) maxNetR = rNet;
            }
        }
        const positivePct = totalWindows > 0 ? Math.round((positiveWindows / totalWindows) * 100) : 0;
        return {
            ready: totalWindows > 0,
            totalWindows,
            positiveWindows,
            positivePct,
            minWindowNetR: totalWindows > 0 ? minNetR : null,
            maxWindowNetR: totalWindows > 0 ? maxNetR : null,
            summary: totalWindows > 0
                ? `${positiveWindows}/${totalWindows} 12-aylık kayan pencere pozitif (%${positivePct})`
                : '12 aylık kayan pencere üretilemedi.'
        };
    })();

    // 6) Formasyon bazlı performans kırılımı (en kârlıdan en zayıfa sıralı)
    const byPatMap = new Map();
    for (const tr of taken) {
        const patLabel = String(tr.name || 'Formasyon').trim() || 'Formasyon';
        if (!byPatMap.has(patLabel)) byPatMap.set(patLabel, []);
        byPatMap.get(patLabel).push(tr);
    }
    const byPattern = Array.from(byPatMap.entries())
        .map(([name, list]) => ({
            name,
            ...computeSegmentStats(list, riskPct)
        }))
        .sort((a, b) => (b.netR - a.netR) || (b.profitFactor - a.profitFactor) || (b.closed - a.closed));

    // 7) Referans Endeks Al-Tut (Buy & Hold) Kıyaslaması (aynı tarih aralığı)
    const usedBenchArr = Array.from(usedBenchSymbols);
    const primaryBenchSym = (options.primaryBenchSymbol && Array.isArray(benchmarkTimelines[options.primaryBenchSymbol]) && benchmarkTimelines[options.primaryBenchSymbol].length >= 2)
        ? options.primaryBenchSymbol
        : (usedBenchArr.length && Array.isArray(benchmarkTimelines[usedBenchArr[0]]) && benchmarkTimelines[usedBenchArr[0]].length >= 2)
            ? usedBenchArr[0]
            : (Object.keys(benchmarkTimelines).find(k => Array.isArray(benchmarkTimelines[k]) && benchmarkTimelines[k].length >= 2) || null);

    const stratMaxDdRounded = Number(maxDrawdownPct.toFixed(1));
    const benchmarkComparison = (() => {
        if (!primaryBenchSym || !taken.length) {
            return { ready: false, symbol: primaryBenchSym, curve: [] };
        }
        const tl = benchmarkTimelines[primaryBenchSym];
        const rangeStart = taken[0].entryTime;
        const rangeEnd = taken.reduce((mx, tr) => Math.max(mx, tr.exitTime), taken[0].exitTime);
        let inRange = tl.filter(b => b && b.time >= rangeStart && b.time <= rangeEnd && Number.isFinite(b.close) && b.close > 0);
        if (inRange.length < 2) {
            const beforeStart = tl.filter(b => b && b.time <= rangeStart && Number.isFinite(b.close) && b.close > 0);
            const beforeEnd = tl.filter(b => b && b.time <= rangeEnd && Number.isFinite(b.close) && b.close > 0);
            if (beforeStart.length && beforeEnd.length) {
                const sPt = beforeStart[beforeStart.length - 1];
                const ePt = beforeEnd[beforeEnd.length - 1];
                if (ePt.time > sPt.time) {
                    inRange = tl.filter(b => b && b.time >= sPt.time && b.time <= ePt.time && Number.isFinite(b.close) && b.close > 0);
                }
            }
        }
        if (inRange.length < 2) {
            return { ready: false, symbol: primaryBenchSym, curve: [] };
        }
        const startPrice = inRange[0].close;
        const endPrice = inRange[inRange.length - 1].close;
        const benchFinalEquity = Number((initialCapital * (endPrice / startPrice)).toFixed(2));
        const benchReturnPct = Number((((endPrice / startPrice) - 1) * 100).toFixed(1));
        let benchPeak = startPrice;
        let benchMaxDd = 0;
        const benchCurve = inRange.map(b => {
            if (b.close > benchPeak) benchPeak = b.close;
            const dd = benchPeak > 0 ? ((benchPeak - b.close) / benchPeak) * 100 : 0;
            if (dd > benchMaxDd) benchMaxDd = dd;
            return {
                time: b.time,
                equity: Number((initialCapital * (b.close / startPrice)).toFixed(2))
            };
        });
        const benchMaxDdPct = Number(benchMaxDd.toFixed(1));
        const benchCalmar = benchMaxDdPct > 0.1
            ? Number((benchReturnPct / benchMaxDdPct).toFixed(2))
            : (benchReturnPct > 0 ? 9.99 : 0);
        const alphaPct = Number((totalReturnPct - benchReturnPct).toFixed(1));
        const ddDiffPct = Number((benchMaxDdPct - stratMaxDdRounded).toFixed(1));
        return {
            ready: true,
            symbol: primaryBenchSym,
            startPrice: Number(startPrice.toFixed(2)),
            endPrice: Number(endPrice.toFixed(2)),
            finalEquity: benchFinalEquity,
            returnPct: benchReturnPct,
            maxDrawdownPct: benchMaxDdPct,
            calmar: benchCalmar,
            alphaPct,
            ddDiffPct,
            beatBenchmark: alphaPct > 0,
            curve: benchCurve
        };
    })();

    return {
        config: { initialCapital, riskPct, maxConcurrent, maxPerSector, exitMode, dirFilter, regimeGate, minQuality, minVolRatio, rankByVolume, vixMax },
        benchmarkSymbols: usedBenchArr,
        totalPoolTrades: pool.length,
        takenTrades: taken.length,
        skippedByRegime,
        uncoveredByRegime,
        regimeBenchmarkMissing: regimeGate !== 'off' && usedBenchArr.length === 0,
        skippedByVix,
        skippedByQuality,
        skippedByVolume,
        skippedByCapacity,
        skippedBySameSymbol,
        skippedBySectorCap,
        finalEquity,
        totalReturnPct,
        maxDrawdownPct: stratMaxDdRounded,
        maxDrawdownR: Number(maxDrawdownR.toFixed(2)),
        calmar,
        winRate: overall.winRate,
        profitFactor: overall.profitFactor,
        netR: overall.netR,
        expectancyR: overall.expectancyR,
        maxConsecLoss: overall.maxConsecLoss,
        startDate: overall.startDate,
        endDate: overall.endDate,
        curve,
        benchmarkComparison,
        walkForward: {
            inSample,
            outOfSample,
            stability
        },
        rolling12m,
        annual,
        byPattern,
        ...(options.includeTrades ? { trades: taken } : {})
    };
}

/**
 * Portföy bileşik bakiye eğrisini koyu temalı, duyarlı inline SVG olarak üretir.
 * Opsiyonel benchCurve verilirse strateji eğrisinin arkasına kesikli Al-Tut referans çizgisi çizer.
 */
export function buildPortfolioSvgChart(curve = [], initialCapital = 10000, benchCurve = null) {
    if (!Array.isArray(curve) || curve.length < 2) {
        return '<div class="text-[11px] text-slate-500 text-center py-4">Bakiye eğrisi için en az 2 kapanmış işlem gerekir.</div>';
    }
    const W = 560;
    const H = 128;
    const padL = 8;
    const padR = 8;
    const padT = 12;
    const padB = 18;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const hasBench = Array.isArray(benchCurve) && benchCurve.length >= 2;
    const vals = curve.map(p => p.equity);
    const benchVals = hasBench ? benchCurve.map(p => p.equity) : [];
    const minVal = Math.min(initialCapital, ...vals, ...benchVals);
    const maxVal = Math.max(initialCapital, ...vals, ...benchVals);
    const span = Math.max(1, maxVal - minVal);

    const xAt = (i) => padL + (i / (curve.length - 1)) * plotW;
    const yAt = (v) => padT + (1 - (v - minVal) / span) * plotH;

    const pts = curve.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.equity).toFixed(1)}`).join(' ');
    const benchSvg = hasBench
        ? (() => {
            const bxAt = (i) => padL + (i / (benchCurve.length - 1)) * plotW;
            const bPts = benchCurve.map((p, i) => `${bxAt(i).toFixed(1)},${yAt(p.equity).toFixed(1)}`).join(' ');
            return `<polyline points="${bPts}" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 3" stroke-linejoin="round" stroke-linecap="round" />`;
        })()
        : '';
    const baseY = yAt(initialCapital).toFixed(1);
    const lastEq = curve[curve.length - 1].equity;
    const isUp = lastEq >= initialCapital;
    const strokeCol = isUp ? '#34d399' : '#fb7185';
    const fillCol = isUp ? 'rgba(52, 211, 153, 0.16)' : 'rgba(251, 113, 133, 0.16)';
    const areaPts = `${padL.toFixed(1)},${(padT + plotH).toFixed(1)} ${pts} ${(padL + plotW).toFixed(1)},${(padT + plotH).toFixed(1)}`;
    const startLbl = fmtDateYmd(curve[0].time);
    const endLbl = fmtDateYmd(curve[curve.length - 1].time);

    return `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-[120px] sm:h-[132px] block" preserveAspectRatio="none" role="img" aria-label="Portföy Bileşik Bakiye Eğrisi">
            <line x1="${padL}" y1="${baseY}" x2="${padL + plotW}" y2="${baseY}" stroke="#475569" stroke-width="1" stroke-dasharray="4 3" />
            ${benchSvg}
            <polygon points="${areaPts}" fill="${fillCol}" />
            <polyline points="${pts}" fill="none" stroke="${strokeCol}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
            <text x="${padL + 2}" y="${H - 4}" fill="#64748b" font-size="9.5" font-family="ui-monospace,monospace">${startLbl}</text>
            <text x="${padL + plotW - 2}" y="${H - 4}" text-anchor="end" fill="#64748b" font-size="9.5" font-family="ui-monospace,monospace">${endLbl}</text>
        </svg>`;
}

/**
 * Gerçek veri Portföy + Rejim Kalkanı + Walk-Forward + Yıllık Kırılım raporunu Markdown olarak üretir.
 */
export function formatPortfolioReportMarkdown(sim, meta = {}) {
    if (!sim || !sim.takenTrades) return 'Henüz yeterli kapanmış portföy işlemi yok.';
    const uLabel = meta.universeLabel || 'Seçili Evren';
    const tf = String(meta.timeframe || '1d').toUpperCase();
    const exitLbl = sim.config.exitMode === 'hybrid_c5'
        ? '4H C5 Hibrit (+2R %40 / %60 Supertrend 10,3)'
        : sim.config.exitMode === 'runner'
            ? 'Supertrend (10,3) Koşucu (%20 TP1 / %80 Takip)'
            : 'Sabit TP2';
    const capLbl = sim.config.maxConcurrent > 0 ? `Maks. ${sim.config.maxConcurrent} eşzamanlı` : 'Sınırsız';
    const benchNames = (sim.benchmarkSymbols || []).join(', ');
    const regLbl = sim.config.regimeGate !== 'off' && sim.regimeBenchmarkMissing
        ? '⚠ Endeks verisi yok — kalkan uygulanmadı'
        : sim.config.regimeGate === 'flexible'
            ? `🛡️ Esnek Kalkan (${benchNames}>EMA50 & VIX<30/EMA20)`
            : sim.config.regimeGate === 'strict'
                ? `🛡️ Sıkı (EMA50+200: ${benchNames})`
                : sim.config.regimeGate === 'ema50'
                    ? `🛡️ EMA50 Uyumu (${benchNames})`
                    : 'Kapalı';
    const vixLbl = sim.config.vixMax > 0 ? `VIX < ${sim.config.vixMax}` : 'Kapalı';
    const volLbl = sim.config.minVolRatio > 0 ? `≥ ${sim.config.minVolRatio}x` : 'Tümü';
    const dirLbl = sim.config.dirFilter === 'bull' ? 'Sadece Long' : sim.config.dirFilter === 'bear' ? 'Sadece Short' : 'Long + Short';
    const qualLbl = sim.config.minQuality > 0 ? `${sim.config.minQuality}+` : 'Tümü';
    const pfTxt = v => (v >= 9.99 ? '9.99+' : Number(v || 0).toFixed(2));
    const sgn = v => `${v >= 0 ? '+' : ''}${Number(v || 0).toFixed(1)}`;

    const skipParts = [];
    if (sim.skippedByRegime > 0) skipParts.push(`${sim.skippedByRegime} rejim kalkanı`);
    if (sim.uncoveredByRegime > 0) skipParts.push(`${sim.uncoveredByRegime} işlem rejim verisi olmadan geçti`);
    if (sim.skippedByVix > 0) skipParts.push(`${sim.skippedByVix} VIX kalkanı`);
    if (sim.skippedByVolume > 0) skipParts.push(`${sim.skippedByVolume} düşük hacim`);
    if (sim.skippedByQuality > 0) skipParts.push(`${sim.skippedByQuality} kalite altı`);
    if (sim.skippedBySectorCap > 0) skipParts.push(`${sim.skippedBySectorCap} sektör kotası`);
    skipParts.push(`${sim.skippedByCapacity} kapasite dolu`);
    skipParts.push(`${sim.skippedBySameSymbol} aynı sembol`);

    const lines = [
        `## 📊 Gerçek Veri Portföy & Walk-Forward Raporu`,
        `- **Evren / Periyot:** ${uLabel} (${tf}) | **Tarih:** ${sim.startDate} → ${sim.endDate}`,
        `- **Ayarlar:** ${exitLbl} | Risk: %${sim.config.riskPct}/işlem | Kapasite: ${capLbl}`,
        `- **Filtreler:** Rejim Kalkanı: **${regLbl}** | VIX Kalkanı: **${vixLbl}** | Hacim: **${volLbl}** | Yön: ${dirLbl} | Kalite: ${qualLbl}`,
        `- **Portföy Özeti:** ${sim.takenTrades} işlem alındı (${skipParts.join(', ')} atlandı)`,
        `- **Sonuç:** Başlangıç ${sim.config.initialCapital.toLocaleString('en-US')} → **${sim.finalEquity.toLocaleString('en-US')} (${sgn(sim.totalReturnPct)}%)** | **PF ${pfTxt(sim.profitFactor)}** | İsabet **%${sim.winRate}** | Net **${sgn(sim.netR)}R** | Maks. DD **-%${sim.maxDrawdownPct}** (-${sim.maxDrawdownR}R) | Calmar **${sim.calmar}** | Maks. Seri **${sim.maxConsecLoss}**`
    ];

    const bc = sim.benchmarkComparison;
    if (bc && bc.ready) {
        lines.push(
            `- **📊 Endeks Al-Tut Kıyaslaması (${bc.symbol}):** Endeks Getiri **${sgn(bc.returnPct)}%** vs Strateji Getiri **${sgn(sim.totalReturnPct)}%** | Alfa **${sgn(bc.alphaPct)}%** | Endeks DD **-%${bc.maxDrawdownPct}** vs Strateji DD **-%${sim.maxDrawdownPct}** | Calmar: Endeks **${bc.calmar}** vs Strateji **${sim.calmar}**`
        );
    }

    const base = meta.baselineSim;
    if (base && base.takenTrades > 0 && (sim.config.regimeGate !== 'off' || sim.config.vixMax > 0)) {
        const pfDelta = Number((sim.profitFactor - base.profitFactor).toFixed(2));
        const rDelta = Number((sim.netR - base.netR).toFixed(1));
        const ddDelta = Number((base.maxDrawdownPct - sim.maxDrawdownPct).toFixed(1));
        lines.push(
            `- **🛡️ Rejim/VIX Kalkanı A/B Farkı (Kalkansız → Kalkanlı):** PF ${pfTxt(base.profitFactor)} → **${pfTxt(sim.profitFactor)}** (${pfDelta >= 0 ? '+' : ''}${pfDelta.toFixed(2)}) | Net R ${sgn(base.netR)}R → **${sgn(sim.netR)}R** (${sgn(rDelta)}R) | Maks DD -%${base.maxDrawdownPct} → **-%${sim.maxDrawdownPct}** (${ddDelta >= 0 ? `DD %${ddDelta} azaldı` : `DD %${Math.abs(ddDelta)} arttı`})`
        );
    }

    lines.push(
        ``,
        `### 🔬 İlk / Son Yarı Tutarlılığı (${sim.walkForward.stability.label})`,
        `| Dönem | Tarih | İşlem | İsabet | PF | Net R | Getiri | Maks DD |`,
        `|---|---|---:|---:|---:|---:|---:|---:|`,
        `| İlk %50 (Gözlem) | ${sim.walkForward.inSample.startDate} → ${sim.walkForward.inSample.endDate} | ${sim.walkForward.inSample.closed} | %${sim.walkForward.inSample.winRate} | ${pfTxt(sim.walkForward.inSample.profitFactor)} | ${sgn(sim.walkForward.inSample.netR)}R | ${sgn(sim.walkForward.inSample.returnPct)}% | -%${sim.walkForward.inSample.maxDrawdownPct} |`,
        `| Son %50 (zaman dilimi) | ${sim.walkForward.outOfSample.startDate} → ${sim.walkForward.outOfSample.endDate} | ${sim.walkForward.outOfSample.closed} | %${sim.walkForward.outOfSample.winRate} | ${pfTxt(sim.walkForward.outOfSample.profitFactor)} | ${sgn(sim.walkForward.outOfSample.netR)}R | ${sgn(sim.walkForward.outOfSample.returnPct)}% | -%${sim.walkForward.outOfSample.maxDrawdownPct} |`
    );

    if (sim.annual && sim.annual.length) {
        lines.push('', `### 📅 Yıllık Performans Kırılımı`, `| Yıl | İşlem | İsabet | PF | Net R | Getiri | Maks DD |`, `|---|---:|---:|---:|---:|---:|---:|`);
        for (const yr of sim.annual) {
            lines.push(`| ${yr.year} | ${yr.closed} | %${yr.winRate} | ${pfTxt(yr.profitFactor)} | ${sgn(yr.netR)}R | ${sgn(yr.returnPct)}% | -%${yr.maxDrawdownPct} |`);
        }
    }

    if (sim.byPattern && sim.byPattern.length) {
        lines.push('', `### 🧩 Formasyon Bazlı Performans Kırılımı`, `| Formasyon | İşlem | İsabet | PF | Net R | Ort. R/İşlem |`, `|---|---:|---:|---:|---:|---:|`);
        for (const pt of sim.byPattern) {
            const expTxt = `${pt.expectancyR >= 0 ? '+' : ''}${Number(pt.expectancyR || 0).toFixed(2)}R`;
            lines.push(`| ${pt.name} | ${pt.closed} | %${pt.winRate} | ${pfTxt(pt.profitFactor)} | ${sgn(pt.netR)}R | ${expTxt} |`);
        }
    }

    if (sim.rolling12m && sim.rolling12m.ready) {
        lines.push('', `- **📈 12 Aylık Kayan Pencere Tutarlılığı:** ${sim.rolling12m.summary}`);
    }

    lines.push('', `> **Metodoloji Notu:** Drawdown değerleri kapanmış işlem bazlıdır (açık pozisyon içi anlık dalgalanmayı yansıtmaz) ve mevcut evren listesi geçmişte borsadan çıkarılan hisseleri içermediğinden hayatta kalma yanlılığı (survivorship bias) barındırabilir.`);

    return lines.join('\n');
}
