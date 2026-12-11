// Binance yanıtlarını ayrıştırır (saf modül).

export const BINANCE_INTERVAL = Object.freeze({ '1h': '1h', '4h': '4h', '1d': '1d', '1w': '1w' });
const INTERVAL_MS = { '1h': 3600e3, '4h': 4 * 3600e3, '1d': 86400e3, '1w': 7 * 86400e3 };
export const KLINE_LIMIT = 1000;

const num = x => { const n = typeof x === 'number' ? x : Number.parseFloat(x); return Number.isFinite(n) ? n : null; };

/** 'BTC' → 'BTCUSDT'. */
export function toBinanceSymbol(sym) {
    return `${String(sym).toUpperCase()}USDT`;
}

/** WS akış adı (küçük harf): 'btcusdt@kline_1h'. */
export function streamName(pair, interval) {
    return `${pair.toLowerCase()}@kline_${interval}`;
}

function bar(t, o, h, l, c, v) {
    const vals = [num(t), num(o), num(h), num(l), num(c), num(v)];
    if (vals.some(x => x === null)) return null;
    return { t: Math.floor(vals[0] / 1000), o: vals[1], h: vals[2], l: vals[3], c: vals[4], v: vals[5] };
}

/** REST klines dizisi → Bar[]. */
export function parseKlines(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const k of arr) {
        const b = Array.isArray(k) ? bar(k[0], k[1], k[2], k[3], k[4], k[5]) : null;
        if (b) out.push(b);
    }
    return out;
}

/** WS kline mesajı → { bar, kapandi } ya da null. */
export function parseKlineMessage(msg) {
    const d = msg && msg.data ? msg.data : msg;
    if (!d || d.e !== 'kline' || !d.k) return null;
    const k = d.k;
    const b = bar(k.t, k.o, k.h, k.l, k.c, k.v);
    return b ? { bar: b, kapandi: k.x === true } : null;
}

/** ticker/24hr dizisi → { [pair]: Quote } (değişim 24 saatlik). */
export function parseTicker24h(arr) {
    const out = {};
    if (!Array.isArray(arr)) return out;
    for (const x of arr) {
        const fiyat = num(x?.lastPrice);
        if (!x?.symbol || fiyat === null) continue;
        const pct = num(x.priceChangePercent);
        out[x.symbol] = {
            fiyat,
            oncekiKapanis: num(x.openPrice),
            degisim: pct === null ? null : pct / 100,
            zaman: Math.floor((num(x.closeTime) ?? 0) / 1000)
        };
    }
    return out;
}

/** [startMs, endMs] aralığını 1000 mumluk sayfalara böler. */
export function planKlineRequests(startMs, endMs, interval) {
    const step = INTERVAL_MS[interval] * KLINE_LIMIT;
    const out = [];
    for (let s = startMs; s <= endMs; s += step) {
        out.push({ startTime: s, endTime: Math.min(s + step - 1, endMs), limit: KLINE_LIMIT });
    }
    return out;
}
