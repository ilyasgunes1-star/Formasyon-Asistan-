// Yahoo v8 chart ve v7 spark yanıtlarını ayrıştırır (saf modül).
// Yahoo'nun son satırı mumun başlangıcı değil son işlem anıdır; her satır kendi kovasının başına indirilir ve
// aynı kovaya düşen satırlar tek mumda birleştirilir.
import { localTime } from '../session.js?v=20261211a1';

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
