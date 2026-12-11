// Formasyon Asistanı — ince Cloudflare Worker (Yahoo vekili).
// Kurulum: Cloudflare → Workers & Pages → Create → Worker → bu kodu yapıştır → Deploy.
// Çıkan https://….workers.dev adresini uygulamadaki "Worker Ayarla" penceresine girin.
// İsteğe bağlı ortam değişkeni ALLOWED_ORIGINS: virgülle ayrılmış ek izinli origin'ler.
//
// Uçlar: GET /health · GET /chart?symbol&interval&range · GET /spark?symbols (en çok 20)&range(1d|1mo|3mo)
//       GET /search?q (sembol arama önerileri)
// Worker serbest bir vekil değildir: yalnızca iki Yahoo yoluna, doğrulanmış parametrelerle gider.

const SURUM = '2026-12-11b';
const ALLOWED = ['https://ilyasgunes1-star.github.io'];
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
const YAHOO_HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SYMBOL_RE = /^(?=.*[A-Z0-9])[A-Z0-9^.=-]{1,20}$/; // en az bir harf/rakam: '..' gibi yol parçaları reddedilir
const INTERVALS = ['60m', '1d', '1wk'];
const RANGES = ['1d', '5d', '1mo', '1y', '2y', '10y', 'max'];
const SHORT_RANGES = ['1d', '5d'];
const SPARK_RANGES = ['1d', '1mo', '3mo'];
const QUERY_RE = /^[\p{L}\p{N} .&^'-]{1,40}$/u;
const MAX_SPARK = 20;
const TTL_SHORT = 4;
const TTL_LONG = 60;

function isAllowedOrigin(origin, env) {
    if (!origin) return false;
    const extra = String(env?.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (ALLOWED.includes(origin) || extra.includes(origin)) return true;
    try {
        const u = new URL(origin);
        return u.protocol === 'http:' && LOCAL_HOSTS.includes(u.hostname) && u.origin === origin;
    } catch {
        return false;
    }
}

function corsHeaders(origin) {
    return origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
}

function reply(status, body, origin) {
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders(origin) }
    });
}

function chartPath(params) {
    const symbol = params.get('symbol') || '';
    const interval = params.get('interval') || '';
    const range = params.get('range') || '';
    if (!SYMBOL_RE.test(symbol)) return { hata: 'Geçersiz sembol' };
    if (!INTERVALS.includes(interval)) return { hata: 'Geçersiz interval' };
    if (!RANGES.includes(range)) return { hata: 'Geçersiz range' };
    return {
        path: `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}&includePrePost=false`,
        ttl: SHORT_RANGES.includes(range) ? TTL_SHORT : TTL_LONG
    };
}

function sparkPath(params) {
    const symbols = (params.get('symbols') || '').split(',').filter(Boolean);
    if (!symbols.length || symbols.length > MAX_SPARK) return { hata: `1–${MAX_SPARK} sembol gerekli` };
    if (!symbols.every(s => SYMBOL_RE.test(s))) return { hata: 'Geçersiz sembol' };
    const range = params.get('range') || '1d';
    if (!SPARK_RANGES.includes(range)) return { hata: 'Geçersiz range' };
    return {
        path: `/v7/finance/spark?symbols=${symbols.map(encodeURIComponent).join(',')}&range=${range}&interval=1d`,
        ttl: range === '1d' ? TTL_SHORT : TTL_LONG
    };
}

function searchPath(params) {
    const q = (params.get('q') || '').trim();
    if (!QUERY_RE.test(q)) return { hata: 'Geçersiz arama' };
    return {
        path: `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=15&newsCount=0&listsCount=0&enableFuzzyQuery=false`,
        ttl: TTL_LONG
    };
}

async function fromYahoo(path, ttl, ctx) {
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const key = new Request(YAHOO_HOSTS[0] + path);
    if (cache) {
        try {
            const hit = await cache.match(key);
            if (hit) return { status: hit.status, body: await hit.text() };
        } catch { /* önbellek yoksa ya da hata verirse doğrudan Yahoo'ya git */ }
    }
    for (const host of YAHOO_HOSTS) {
        let res;
        try {
            res = await fetch(host + path, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
        } catch {
            continue;
        }
        if (res.status === 429 || res.status >= 500) continue;
        const body = await res.text();
        if (res.ok && cache) {
            const copy = new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` } });
            const put = cache.put(key, copy).catch(() => {});
            if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(put);
        }
        return { status: res.status, body };
    }
    return { status: 502, body: JSON.stringify({ hata: 'Yahoo yanıt vermedi' }) };
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const originHeader = request.headers.get('Origin');
        const origin = isAllowedOrigin(originHeader, env) ? originHeader : null;

        if (url.pathname === '/health' && request.method === 'GET') {
            return reply(200, { ok: true, surum: SURUM }, origin);
        }
        const route = { '/chart': chartPath, '/spark': sparkPath, '/search': searchPath }[url.pathname] || null;
        if (!route) return reply(400, { hata: 'Bilinmeyen yol' }, origin); // 404 yalnız Yahoo'nun 'sembol yok' yanıtı
        if (!origin) return reply(403, { hata: 'Bu origin için izin yok' }, null);

        if (request.method === 'OPTIONS') {
            return new Response(null, {
                status: 204,
                headers: {
                    ...corsHeaders(origin),
                    'Access-Control-Allow-Methods': 'GET, OPTIONS',
                    'Access-Control-Allow-Headers': 'Content-Type',
                    'Access-Control-Max-Age': '86400'
                }
            });
        }
        if (request.method !== 'GET') return reply(405, { hata: 'Yalnızca GET' }, origin);

        const plan = route(url.searchParams);
        if (plan.hata) return reply(400, { hata: plan.hata }, origin);
        const { status, body } = await fromYahoo(plan.path, plan.ttl, ctx);
        return reply(status, body, origin);
    }
};
