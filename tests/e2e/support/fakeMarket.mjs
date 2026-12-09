// Deterministik sahte piyasa verisi: Worker'ın `?symbol=…&interval=…` isteğine
// sembolden türetilmiş bir seriyle Yahoo chart JSON biçiminde yanıt üretir.
function hash(s) {
    let h = 2166136261;
    for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
}
function rng(seed) {
    return () => {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
function gauss(r) {
    let u = 0, v = 0;
    while (!u) u = r();
    while (!v) v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function yahooChartSeries(symbol, interval, endSec) {
    const step = { '1d': 86400, '1wk': 604800, '60m': 3600, '15m': 900 }[interval] || 86400;
    const n = 500;
    const r = rng(hash(symbol + '|' + interval));
    let p = 20 + r() * 200;
    const ts = [], o = [], h = [], l = [], c = [], v = [];
    for (let i = 0; i < n; i++) {
        const op = p;
        p = Math.max(1, p * (1 + 0.0008 + 0.02 * gauss(r)));
        ts.push(endSec - (n - 1 - i) * step);
        o.push(+op.toFixed(4));
        c.push(+p.toFixed(4));
        h.push(+(Math.max(op, p) * (1 + Math.abs(0.008 * gauss(r)))).toFixed(4));
        l.push(+(Math.min(op, p) * (1 - Math.abs(0.008 * gauss(r)))).toFixed(4));
        v.push(Math.floor(5e5 + r() * 2.5e6));
    }
    return {
        chart: {
            result: [{
                meta: { symbol, currency: 'USD', exchangeName: 'NMS', instrumentType: 'EQUITY', regularMarketPrice: c[n - 1] },
                timestamp: ts,
                indicators: { quote: [{ open: o, high: h, low: l, close: c, volume: v }] }
            }],
            error: null
        }
    };
}
