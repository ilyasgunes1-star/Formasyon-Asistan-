// Yahoo v8 chart, v7 spark ve v1 search yanıtlarını ayrıştırır (saf modül).
// Yahoo'nun son satırı mumun başlangıcı değil son işlem anıdır; her satır kendi kovasının başına indirilir ve
// aynı kovaya düşen satırlar tek mumda birleştirilir.
import { localTime } from '../session.js?v=20261211a11';
import { normalizeSymbol } from '../markets.js?v=20261211a11';

const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);

function emptyMeta() {
    return { symbol: null, currency: null, tz: null, regularStart: null, fiyat: null };
}

const DAYS = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
function mondayOf(ymd, weekday) {
    const d = new Date(`${ymd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - DAYS[weekday]);
    return d.toISOString().slice(0, 10);
}

/** Her satır için kova anahtarı ve (yeni kovanın) mum zamanı üreten fonksiyon. */
function bucketer(interval, tz) {
    if (interval === '60m') {
        if (!tz || tz === 'UTC') return t => { const k = Math.floor(t / 3600) * 3600; return [k, k]; };
        const anchors = new Map();
        return t => {
            const ymd = localTime(new Date(t * 1000), tz).ymd;
            if (!anchors.has(ymd)) anchors.set(ymd, t);
            const a = anchors.get(ymd);
            const k = a + Math.floor((t - a) / 3600) * 3600;
            return [k, k];
        };
    }
    // 1d/1wk: mum zamanı kovanın başı (yerel gece yarısı / Pazartesi gece yarısı). Yahoo süren mumun satırını son
    // işlem anıyla verebilir; sabit bir başlangıç, her yoklamada aynı mumun güncellenmesini sağlar.
    const zone = tz || 'UTC';
    const midnight = (t, l) => t - (l.min * 60 + (((t % 60) + 60) % 60));
    if (interval === '1wk') {
        return t => {
            const l = localTime(new Date(t * 1000), zone);
            return [mondayOf(l.ymd, l.weekday), midnight(t, l) - DAYS[l.weekday] * 86400];
        };
    }
    return t => { const l = localTime(new Date(t * 1000), zone); return [l.ymd, midnight(t, l)]; };
}

/** v8 chart JSON → { bars, meta }. Bozuk girdide boş döner, hata fırlatmaz. */
export function parseChart(json, interval) {
    const r = json?.chart?.result?.[0];
    const meta = emptyMeta();
    if (!r || typeof r !== 'object') return { bars: [], meta };
    const m = r.meta || {};
    meta.symbol = m.symbol ?? null;
    meta.currency = m.currency ?? null;
    meta.tz = m.exchangeTimezoneName ?? null;
    meta.regularStart = num(m.currentTradingPeriod?.regular?.start);
    meta.fiyat = num(m.regularMarketPrice);
    const ts = Array.isArray(r.timestamp) ? r.timestamp : [];
    const q = r.indicators?.quote?.[0] || {};
    const rows = [];
    for (let i = 0; i < ts.length; i++) {
        const t = num(ts[i]);
        const o = num(q.open?.[i]), h = num(q.high?.[i]), l = num(q.low?.[i]), c = num(q.close?.[i]);
        if (t === null || o === null || h === null || l === null || c === null) continue;
        rows.push({ t, o, h, l, c, v: num(q.volume?.[i]) ?? 0 });
    }
    rows.sort((a, b) => a.t - b.t);
    const bucket = bucketer(interval, meta.tz);
    const bars = [];
    let lastKey;
    for (const row of rows) {
        const [key, start] = bucket(row.t);
        const cur = bars.at(-1);
        if (cur && key === lastKey) {
            if (row.t === cur._last) { // aynı zaman damgası tekrarı: sonuncuyu esas al
                cur.c = row.c; cur.h = Math.max(cur.h, row.h); cur.l = Math.min(cur.l, row.l);
                continue;
            }
            cur.h = Math.max(cur.h, row.h);
            cur.l = Math.min(cur.l, row.l);
            cur.c = row.c;
            cur.v += row.v;
            cur._last = row.t;
        } else {
            bars.push({ t: start, o: row.o, h: row.h, l: row.l, c: row.c, v: row.v, _last: row.t });
            lastKey = key;
        }
    }
    for (const b of bars) delete b._last;
    return { bars, meta };
}

/** v7 spark JSON → { [yahooSembol]: Quote }. */
export function parseSpark(json) {
    const out = {};
    const list = json?.spark?.result;
    if (!Array.isArray(list)) return out;
    for (const item of list) {
        const m = item?.response?.[0]?.meta;
        const fiyat = num(m?.regularMarketPrice);
        if (!item?.symbol || fiyat === null) continue;
        const onceki = num(m.chartPreviousClose);
        out[item.symbol] = {
            fiyat,
            oncekiKapanis: onceki,
            degisim: onceki ? fiyat / onceki - 1 : null,
            zaman: num(m.regularMarketTime) ?? 0
        };
    }
    return out;
}

/** spark (range=1mo/3mo) yanıtı → { sembol: { t: [...], c: [...] } }; kapanışı olmayan günler atılır. */
export function parseSparkSeries(json) {
    const out = {};
    const list = json?.spark?.result;
    if (!Array.isArray(list)) return out;
    for (const item of list) {
        const r = item?.response?.[0];
        const ts = r?.timestamp;
        const cl = r?.indicators?.quote?.[0]?.close;
        if (!item?.symbol || !Array.isArray(ts) || !Array.isArray(cl)) continue;
        const t = [];
        const c = [];
        ts.forEach((x, i) => {
            if (num(x) !== null && num(cl[i]) !== null) { t.push(x); c.push(cl[i]); }
        });
        out[item.symbol] = { t, c };
    }
    return out;
}

const US_EXCHANGES = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS']);
const BIST_TYPES = new Set(['EQUITY', 'INDEX', 'ETF']);
const MAX_SUGGEST = 8;
const MAX_AD = 40;

function searchMarket(q) {
    const sym = q.symbol;
    if (q.quoteType === 'CRYPTOCURRENCY') return sym.endsWith('-USD') ? 'crypto' : null;
    if (q.exchange === 'IST') return BIST_TYPES.has(q.quoteType) ? 'bist' : null;
    if (US_EXCHANGES.has(q.exchange) || (q.quoteType === 'INDEX' && sym.startsWith('^'))) return 'us';
    return null; // yabancı borsa, OTC, vadeli, fon
}

/** search yanıtı → en çok 8 öneri [{ market, symbol (kısa), ad, tur }]; desteklenmeyen sonuçlar atılır. */
export function parseSearch(json) {
    const list = json?.quotes;
    if (!Array.isArray(list)) return [];
    const out = [];
    const seen = new Set();
    for (const q of list) {
        if (out.length >= MAX_SUGGEST) break;
        if (typeof q?.symbol !== 'string') continue;
        const market = searchMarket(q);
        const symbol = market && normalizeSymbol(market, q.symbol);
        if (!symbol) continue;
        const key = `${market}:${symbol}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const ad = String(q.shortname || q.longname || symbol).trim().slice(0, MAX_AD).trim();
        out.push({ market, symbol, ad, tur: String(q.quoteType || '') });
    }
    return out;
}
