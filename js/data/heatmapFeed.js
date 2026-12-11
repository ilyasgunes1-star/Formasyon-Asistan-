// Isı haritası verisi: seçili piyasanın endeks/sektör (kriptoda büyük coin) fiyatları grafik sıklığında yenilenir;
// 1H/1A kıyas kapanışları piyasa günü başına bir kez çekilir ve değişim tarayıcıda hesaplanır.
import { toYahooSymbol } from '../markets.js?v=20261211a10';
import { HEATMAP_SETS, HEAT_TZ, changeFor, referenceClose } from '../heatmap.js?v=20261211a10';
import { localTime } from '../session.js?v=20261211a10';
import { toBinanceSymbol } from './binance.js?v=20261211a10';
import { refreshMs, sourceLabel } from './timeframes.js?v=20261211a10';

const REF_RANGE = '3mo';
const REF_DAYS = 40;
const REF_RETRY_MS = 60000; // eksik kıyaslar (eski Worker, yarım yanıt) en sık bu aralıkla yeniden sorulur
const CHART_FALLBACK_BATCH = 4;
const KLINE_BATCH = 10;

/** Saatlik mumlardan yerel gün sonu kapanış serisi ({ t, c }) üretir. */
function dailyFromBars(bars, tz) {
    if (!Array.isArray(bars) || !bars.length) return null;
    const byDay = new Map();
    for (const b of bars) {
        if (typeof b?.t === 'number' && typeof b?.c === 'number') {
            byDay.set(localTime(new Date(b.t * 1000), tz).ymd, b);
        }
    }
    const list = [...byDay.values()];
    return list.length ? { t: list.map(b => b.t), c: list.map(b => b.c) } : null;
}

export function createHeatmapFeed({ worker, binance, now = () => new Date(), timers, isHidden = () => false, onData }) {
    let market = null;
    let period = '1d';
    let gen = 0;
    let timer = null;
    const quotes = {}; // piyasa → { kısaSembol: quote }
    const refs = {}; // piyasa → { gun, at (ms), map: { kısaSembol: {t, c} } }

    function stopTimer() {
        if (timer) { timers.clear(timer); timer = null; }
    }

    const byShort = (list, map, keyOf) => Object.fromEntries(list.filter(s => map[keyOf(s)]).map(s => [s, map[keyOf(s)]]));

    /** Canlı fiyatlar → { quotes, kaynak, hata }. */
    async function fetchLive(m, syms) {
        const ySym = s => toYahooSymbol(m, s);
        if (m !== 'crypto') {
            try {
                return { quotes: byShort(syms, await worker.spark(syms.map(ySym)), ySym), kaynak: 'yahoo', hata: null };
            } catch (e) {
                return { quotes: null, kaynak: 'yahoo', hata: e?.kod || 'ag' };
            }
        }
        const pairs = syms.map(toBinanceSymbol);
        const listedMap = typeof binance.areListed === 'function'
            ? await binance.areListed(pairs).catch(() => ({}))
            : Object.fromEntries(await Promise.all(pairs.map(async p => [p, await binance.isListed(p).catch(() => false)])));
        let listed = syms.filter((_, i) => listedMap[pairs[i]]);
        const fallback = syms.filter((_, i) => !listedMap[pairs[i]]);
        const out = {};
        let hata = null;
        if (listed.length) {
            try {
                Object.assign(out, byShort(listed, await binance.ticker24h(listed.map(toBinanceSymbol)), toBinanceSymbol));
            } catch {
                fallback.push(...listed);
                listed = [];
            }
        }
        if (fallback.length) {
            try {
                Object.assign(out, byShort(fallback, await worker.spark(fallback.map(ySym)), ySym));
            } catch (e) {
                hata = e?.kod || 'ag';
            }
        }
        return { quotes: out, kaynak: listed.length ? 'binance' : 'yahoo', hata: Object.keys(out).length ? null : hata };
    }

    /** Kıyas serileri → { kısaSembol: {t, c} }; tamamen başarısızsa null (saklanmaz, sonra yeniden). */
    async function fetchRefs(m, syms, at, tz, isStale) {
        const ySym = s => toYahooSymbol(m, s);
        if (m !== 'crypto') {
            let out;
            try {
                out = byShort(syms, await worker.sparkSeries(syms.map(ySym), REF_RANGE), ySym);
            } catch {
                return null;
            }
            // Yahoo, BIST alt endekslerinin çoğunda günlük (1d) seride tek çubuk döner; saatlik (60m/1y) grafikle tamamla.
            if (typeof worker.chart === 'function') {
                const missing = syms.filter(s => referenceClose(out[s], at, tz, '1m') === null);
                const hasSomeHistory = missing.length < syms.length;
                if (missing.length && (hasSomeHistory || m === 'bist')) {
                    for (let i = 0; i < missing.length; i += CHART_FALLBACK_BATCH) {
                        if (isStale()) return null;
                        const batch = missing.slice(i, i + CHART_FALLBACK_BATCH);
                        await Promise.all(batch.map(async s => {
                            try {
                                const r = await worker.chart(ySym(s), '60m', '1y');
                                const ser = dailyFromBars(r?.bars, tz);
                                if (ser && referenceClose(ser, at, tz, '1m') !== null) out[s] = ser;
                            } catch { /* bu sembol eksik kalır, sonra tekrar denenir */ }
                        }));
                    }
                }
            }
            return out;
        }
        const pairs = syms.map(toBinanceSymbol);
        const listedMap = typeof binance.areListed === 'function'
            ? await binance.areListed(pairs).catch(() => ({}))
            : Object.fromEntries(await Promise.all(pairs.map(async p => [p, await binance.isListed(p).catch(() => false)])));
        const out = {};
        const fallback = [];
        const listedSyms = [];
        for (let i = 0; i < syms.length; i++) {
            if (listedMap[pairs[i]]) listedSyms.push(syms[i]);
            else fallback.push(syms[i]);
        }
        for (let i = 0; i < listedSyms.length; i += KLINE_BATCH) {
            if (isStale()) return null;
            const batch = listedSyms.slice(i, i + KLINE_BATCH);
            await Promise.all(batch.map(async s => {
                try {
                    const bars = await binance.klines(toBinanceSymbol(s), '1d', { limit: REF_DAYS });
                    out[s] = { t: bars.map(b => b.t), c: bars.map(b => b.c) };
                } catch {
                    fallback.push(s);
                }
            }));
        }
        if (fallback.length) {
            try { Object.assign(out, byShort(fallback, await worker.sparkSeries(fallback.map(ySym), REF_RANGE), ySym)); } catch { /* yedek de yok */ }
        }
        return Object.keys(out).length ? out : null;
    }

    async function refresh() {
        stopTimer();
        if (!market) return;
        const my = ++gen;
        const m = market;
        const p = period;
        const set = HEATMAP_SETS[m];
        const syms = set.map(x => x.symbol);
        const tz = HEAT_TZ[m];
        const start = now();
        const gun = localTime(start, tz).ymd;
        const cur = refs[m]?.gun === gun ? refs[m] : null;
        let refSyms = [];
        if (p !== '1d') {
            if (!cur) refSyms = syms;
            else if (start - cur.at >= REF_RETRY_MS) refSyms = syms.filter(s => referenceClose(cur.map[s], start, tz, p) === null);
        }

        const [live, refMap] = await Promise.all([
            fetchLive(m, syms),
            refSyms.length ? fetchRefs(m, refSyms, start, tz, () => my !== gen) : null
        ]);
        if (my !== gen) return;
        if (live.quotes) quotes[m] = { ...(quotes[m] || {}), ...live.quotes };
        if (refSyms.length && cur) refs[m] = { gun, at: start.getTime(), map: { ...cur.map, ...(refMap || {}) } };
        else if (refMap) refs[m] = { gun, at: start.getTime(), map: refMap };

        const q = quotes[m] || {};
        const at = now();
        const items = set.map(x => {
            const quote = q[x.symbol];
            const ref = p === '1d' ? null : referenceClose(refs[m]?.map?.[x.symbol], at, tz, p);
            return { symbol: x.symbol, etiket: x.etiket, grup: x.grup, fiyat: quote?.fiyat ?? null, degisim: changeFor(p, quote, ref) };
        });
        const hasPrice = items.some(i => i.fiyat !== null);
        const ms = refreshMs(m, 'yahoo', at, { live: false });
        onData({
            market: m,
            period: p,
            items,
            kaynak: live.kaynak,
            etiket: sourceLabel({ market: m, source: live.kaynak, ms, live: false }),
            guncelleme: live.quotes && Object.keys(live.quotes).length ? at : null,
            hata: live.hata,
            kiyasEksik: p !== '1d' && hasPrice && items.every(i => i.degisim === null)
        });
        if (!isHidden()) timer = timers.set(refresh, ms);
    }

    return {
        setMarket(m) {
            market = m;
            return refresh();
        },
        setPeriod(p) {
            period = p;
            return refresh();
        },
        refresh,
        /** Kıyasları unutup hemen yeniden çeker (ör. Worker adresi kaydedilince). */
        invalidate() {
            for (const k of Object.keys(refs)) delete refs[k];
            return refresh();
        },
        stop() {
            stopTimer();
            gen++;
        }
    };
}
