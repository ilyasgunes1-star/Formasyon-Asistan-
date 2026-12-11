// Binance istemcisi: REST (uç yedekli) ve WebSocket mum akışı.
// api.binance.com bazı bölgelerde 451'i CORS başlığı olmadan döndürür; tarayıcı bunu yalnızca ağ hatası olarak
// görür. Bu yüzden her ağ hatasında yedek uca geçilir ve çalışan uç oturum boyunca hatırlanır.
import { DataError } from './errors.js?v=20261211a11';
import { parseKlineMessage, parseKlines, parseTicker24h, planKlineRequests, streamName } from './binance.js?v=20261211a11';

const REST = ['https://api.binance.com', 'https://data-api.binance.vision'];
const WS = ['wss://stream.binance.com:9443/ws', 'wss://data-stream.binance.vision/ws'];
const MAX_BACKOFF_S = 30;
const SILENCE_MS = 60000; // kline akışı birkaç saniyede bir yazar; bu kadar sessizlik yarım açık bağlantı demektir
const BLOCKED = [403, 429, 451]; // bölge engeli ya da hız sınırı: yedek uca geç

export function createBinanceClient({
    fetchFn = (...a) => fetch(...a),
    WebSocketCtor = globalThis.WebSocket,
    timers = { set: (fn, ms) => setTimeout(fn, ms), clear: h => clearTimeout(h) },
    now = () => Date.now(),
    timeoutMs = 8000
} = {}) {
    let restIdx = 0;
    let wsPreferred = 0;
    const listed = new Map();

    async function get(pathQuery) {
        for (let i = restIdx; i < REST.length; i++) {
            // Paketleri sessizce düşüren ağlarda fetch dakikalarca asılı kalabilir: süre sınırı koy.
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), timeoutMs);
            let res;
            try { res = await fetchFn(REST[i] + pathQuery, { signal: ctrl.signal }); } catch { continue; } finally { clearTimeout(timer); }
            if (res.status >= 500 || BLOCKED.includes(res.status)) continue;
            restIdx = i;
            return res;
        }
        throw new DataError('ag', 'Binance\'e ulaşılamadı');
    }

    async function getJson(pathQuery) {
        const res = await get(pathQuery);
        if (!res.ok) throw new DataError('http', `Binance yanıtı ${res.status}`);
        return res.json();
    }

    async function klines(pair, interval, { startTime, endTime, limit }) {
        let q = `/api/v3/klines?symbol=${pair}&interval=${interval}&limit=${limit}`;
        if (startTime !== undefined) q += `&startTime=${startTime}`;
        if (endTime !== undefined) q += `&endTime=${endTime}`;
        return parseKlines(await getJson(q));
    }

    async function isListed(pair) {
        if (listed.has(pair)) return listed.get(pair);
        const res = await get(`/api/v3/exchangeInfo?symbol=${pair}`);
        if (res.status === 400) { listed.set(pair, false); return false; } // Binance: geçersiz sembol
        if (!res.ok) return false; // geçici hata: önbelleğe alma, sonra yeniden sorulsun
        let value = false;
        try { value = (await res.json())?.symbols?.[0]?.status === 'TRADING'; } catch { return false; }
        listed.set(pair, value);
        return value;
    }

    return {
        isListed,
        async areListed(pairs) {
            const missing = pairs.filter(p => !listed.has(p));
            if (missing.length > 1) {
                try {
                    const res = await get(`/api/v3/exchangeInfo?symbols=${encodeURIComponent(JSON.stringify(missing))}`);
                    if (res.ok) {
                        const map = new Map(((await res.json())?.symbols || []).map(s => [s.symbol, s.status === 'TRADING']));
                        for (const p of missing) listed.set(p, map.get(p) === true);
                    }
                } catch { /* toplu sorgu başarısızsa aşağıda tek tek sorulur */ }
            }
            const flags = await Promise.all(pairs.map(p => isListed(p).catch(() => false)));
            return Object.fromEntries(pairs.map((p, i) => [p, flags[i]]));
        },
        klines,
        async history(pair, interval, days) {
            if (days === null) return klines(pair, interval, { limit: 1000 });
            const end = now();
            // Yeniden eskiye: bir sayfa düşerse eksik kalan en eski kısım olur, grafiğin ortasında boşluk oluşmaz.
            const pages = [];
            for (const page of planKlineRequests(end - days * 86400e3, end, interval).reverse()) {
                let bars = null;
                for (let attempt = 0; attempt < 2 && bars === null; attempt++) {
                    try { bars = await klines(pair, interval, page); } catch { bars = null; }
                }
                if (bars === null) break;
                pages.unshift(bars);
            }
            return pages.flat();
        },
        async ticker24h(pairs) {
            if (!pairs.length) return {};
            return parseTicker24h(await getJson(`/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(pairs))}`));
        },
        stream(pair, interval, { onBar, onState }) {
            let wsIdx = wsPreferred;
            let failsToOpen = 0;
            let backoff = 0;
            let closed = false;
            let timer = null;
            let watchdog = null;
            let ws = null;
            function stopWatchdog() {
                if (watchdog) { timers.clear(watchdog); watchdog = null; }
            }
            function connect() {
                let opened = false;
                const sock = new WebSocketCtor(`${WS[wsIdx]}/${streamName(pair, interval)}`);
                ws = sock;
                const lost = () => {
                    stopWatchdog();
                    sock.onopen = sock.onmessage = sock.onclose = null;
                    if (closed) return;
                    if (!opened && ++failsToOpen >= 2 && wsIdx < WS.length - 1) { wsIdx++; failsToOpen = 0; }
                    onState('koptu');
                    const wait = Math.min(MAX_BACKOFF_S, 2 ** backoff) * 1000;
                    backoff++;
                    timer = timers.set(connect, wait);
                };
                const arm = () => {
                    stopWatchdog();
                    watchdog = timers.set(() => { // yarım açık: onclose gelmeyebilir, kendimiz kapatıp yeniden kuralım
                        try { sock.close(); } catch { /* zaten kapalı */ }
                        lost();
                    }, SILENCE_MS);
                };
                sock.onopen = () => { opened = true; failsToOpen = 0; backoff = 0; wsPreferred = wsIdx; arm(); onState('acik'); };
                sock.onmessage = e => {
                    arm();
                    let m = null;
                    try { m = parseKlineMessage(JSON.parse(e.data)); } catch { m = null; }
                    if (m) onBar(m.bar, m.kapandi);
                };
                sock.onerror = () => {};
                sock.onclose = lost;
            }
            connect();
            return {
                close() {
                    closed = true;
                    timers.clear(timer);
                    stopWatchdog();
                    try { ws.close(); } catch { /* zaten kapalı */ }
                }
            };
        }
    };
}
