// =====================================================================
// PİYASA REJİMİ KALKANI (SPY / QQQ / ^VIX)
// Endeks EMA50/EMA200 rejimi, Esnek Makro Kalkan ve Üçlü ABD Rejim Kalkanı (sıfır lookahead)
// =====================================================================

import { FLEXIBLE_MACRO_SHIELD, isFlexibleMacroShieldPass } from './strategyConfig.js?v=20261210a6';

function toEpochSec(t) {
    const n = Number(t);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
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
    if (fallbackSpec) {
        if (fallbackSpec.exempt || !fallbackSpec.symbol) return { symbol: null, src: null, market: fallbackSpec.market || 'Muaf', exempt: true };
        return { symbol: fallbackSpec.symbol, src: fallbackSpec.src || 'yahoo', market: fallbackSpec.market || fallbackSpec.symbol, exempt: false };
    }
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
        guidance = 'Endeks kısa vadede EMA50 üstünde ama uzun vadeli EMA200 altında — Long işlemlerde seçici (yalnızca taze onaylı kırılım) ve yarım risk (0.65R) önerilir.';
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
            vixOptionsNote = 'Dengeli volatilite — taze onaylı kırılımlarda 30–45 DTE Call/Put uygun.';
        }
    }

    const spyBull = spy ? spy.above50 === true : null;
    const qqqBull = qqq ? qqq.above50 === true : null;
    const bothBull = (spyBull === true && qqqBull !== false) || (qqqBull === true && spyBull !== false);
    const bothBear = (spyBull === false && qqqBull !== true) || (qqqBull === false && spyBull !== true);

    let regime = 'caution';
    let tone = 'amber';
    let badge = '⚠️ ABD SEÇİCİ / KARMA';
    let guidance = 'SPY ve QQQ ayrışıyor veya volatilite yüksek — yalnızca taze onaylı kırılımlarda yarım riskle işlem alın.';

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

