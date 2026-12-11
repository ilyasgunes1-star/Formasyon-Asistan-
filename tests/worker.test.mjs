import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const OK_ORIGIN = 'https://ilyasgunes1-star.github.io';
let calls = [];
function mockFetch(responder) {
    calls = [];
    globalThis.fetch = async (url, init) => {
        calls.push({ url: String(url), headers: new Headers(init?.headers) });
        return responder(String(url), calls.length);
    };
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store', vary: 'Origin' } });
function req(path, { origin = OK_ORIGIN, method = 'GET' } = {}) {
    const headers = origin ? { Origin: origin } : {};
    return worker.fetch(new Request(`https://w.example${path}`, { method, headers }), {}, { waitUntil() {} });
}

test('health Origin olmadan da çalışır', async () => {
    mockFetch(() => json(200, {}));
    const r = await req('/health', { origin: null });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, surum: '2026-12-11b' });
    assert.equal(calls.length, 0);
});

test('izinsiz origin reddedilir', async () => {
    mockFetch(() => json(200, {}));
    for (const origin of ['https://evil.example', 'http://localhost.evil.com', 'null', 'https://localhost:8765', null]) {
        const r = await req('/chart?symbol=SPY&interval=1d&range=5d', { origin });
        assert.equal(r.status, 403, String(origin));
        assert.ok((await r.json()).hata);
    }
    assert.equal(calls.length, 0);
});

test('yerel origin kabul edilir ve CORS yansıtılır', async () => {
    mockFetch(() => json(200, { chart: {} }));
    for (const origin of ['http://localhost:8765', 'http://127.0.0.1:5500', OK_ORIGIN]) {
        const r = await req('/chart?symbol=SPY&interval=1d&range=5d', { origin });
        assert.equal(r.status, 200, origin);
        assert.equal(r.headers.get('access-control-allow-origin'), origin);
        assert.equal(r.headers.get('cache-control'), 'no-store');
        assert.equal(r.headers.get('vary'), 'Origin');
    }
});

test('ALLOWED_ORIGINS ek origin', async () => {
    mockFetch(() => json(200, {}));
    const r = await worker.fetch(new Request('https://w.example/chart?symbol=SPY&interval=1d&range=5d', { headers: { Origin: 'https://a.example' } }),
        { ALLOWED_ORIGINS: 'https://b.example, https://a.example' }, { waitUntil() {} });
    assert.equal(r.status, 200);
});

test('OPTIONS ön uçuşu', async () => {
    mockFetch(() => json(200, {}));
    const r = await req('/chart', { method: 'OPTIONS' });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), OK_ORIGIN);
    assert.match(r.headers.get('access-control-allow-methods'), /GET/);
});

test('girdi doğrulama ve bilinmeyen yol 400', async () => {
    mockFetch(() => json(200, {}));
    const bad = [
        '/chart?symbol=%3Cscript%3E&interval=1d&range=5d',
        '/chart?symbol=SPY&interval=5m&range=5d',
        '/chart?symbol=SPY&interval=1d&range=50y',
        '/chart?interval=1d&range=5d',
        `/spark?symbols=${Array.from({ length: 21 }, (_, i) => `A${i}`).join(',')}`,
        '/spark?symbols=',
        '/spark?symbols=SPY,../x'
    ];
    for (const p of bad) {
        const r = await req(p);
        assert.equal(r.status, 400, p);
        assert.ok((await r.json()).hata);
    }
    assert.equal((await req('/x')).status, 400); // Bilinmeyen yol 404 değil: istemci 'sembol bulunamadı' ile karıştırmasın
    assert.equal((await req('/foo/chart?symbol=SPY&interval=1d&range=5d')).status, 400);
    assert.equal(calls.length, 0);
});

test('chart isteği: sembol kaçırılır, UA gönderilir, ön/son seans kapalı', async () => {
    mockFetch(() => json(200, { chart: { result: [] } }));
    const r = await req('/chart?symbol=%5EGSPC&interval=60m&range=1y');
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { chart: { result: [] } });
    assert.equal(calls.length, 1);
    const u = new URL(calls[0].url);
    assert.equal(u.origin, 'https://query1.finance.yahoo.com');
    assert.ok(calls[0].url.includes('/v8/finance/chart/%5EGSPC?'));
    assert.equal(u.searchParams.get('interval'), '60m');
    assert.equal(u.searchParams.get('range'), '1y');
    assert.equal(u.searchParams.get('includePrePost'), 'false');
    assert.match(calls[0].headers.get('user-agent'), /^Mozilla\/5\.0/);
});

test('spark isteği 20 sembole kadar', async () => {
    mockFetch(() => json(200, { spark: {} }));
    const syms = Array.from({ length: 20 }, (_, i) => `S${i}`);
    syms[0] = 'THYAO.IS';
    syms[1] = 'BTC-USD';
    const r = await req(`/spark?symbols=${syms.join(',')}`);
    assert.equal(r.status, 200);
    const u = new URL(calls[0].url);
    assert.equal(u.pathname, '/v7/finance/spark');
    assert.equal(u.searchParams.get('symbols'), syms.join(','));
    assert.equal(u.searchParams.get('range'), '1d');
    assert.equal(u.searchParams.get('interval'), '1d');
});

test('query1 429 ya da ağ hatası → query2', async () => {
    mockFetch((url, n) => (n === 1 ? json(429, {}) : json(200, { ok: 2 })));
    let r = await req('/chart?symbol=SPY&interval=1d&range=5d');
    assert.equal(r.status, 200);
    assert.ok(calls[1].url.startsWith('https://query2.finance.yahoo.com/'));
    mockFetch((url, n) => { if (n === 1) throw new TypeError('ağ'); return json(200, {}); });
    r = await req('/chart?symbol=SPY&interval=1d&range=5d');
    assert.equal(r.status, 200);
});

test('iki uç da 5xx → 502', async () => {
    mockFetch(() => json(500, {}));
    const r = await req('/chart?symbol=SPY&interval=1d&range=5d');
    assert.equal(r.status, 502);
    assert.ok((await r.json()).hata);
    assert.equal(calls.length, 2);
});

test('Yahoo 404 aynen iletilir', async () => {
    mockFetch(() => json(404, { chart: { error: { code: 'Not Found' } } }));
    const r = await req('/chart?symbol=YOKBOYLE&interval=1d&range=5d');
    assert.equal(r.status, 404);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(calls.length, 1);
});

test('önbellek: varsa yanıt public max-age ile saklanır ve sonraki istek oradan döner', async () => {
    const store = new Map();
    const waits = [];
    globalThis.caches = { default: {
        async match(k) { const r = store.get(k.url); return r ? r.clone() : undefined; },
        async put(k, r) { store.set(k.url, r); }
    } };
    try {
        mockFetch(() => json(200, { v: 1 }));
        const ctx = { waitUntil(p) { waits.push(p); } };
        const mk = () => new Request('https://w.example/spark?symbols=SPY', { headers: { Origin: OK_ORIGIN } });
        await worker.fetch(mk(), {}, ctx);
        await Promise.all(waits);
        const saved = [...store.values()][0];
        assert.equal(saved.headers.get('cache-control'), 'public, max-age=4');
        assert.equal(saved.headers.get('vary'), null);
        const r2 = await worker.fetch(mk(), {}, ctx);
        assert.deepEqual(await r2.json(), { v: 1 });
        assert.equal(r2.headers.get('cache-control'), 'no-store');
        assert.equal(calls.length, 1);
    } finally {
        delete globalThis.caches;
    }
});

test('yalnız noktadan oluşan sembol reddedilir', async () => {
    mockFetch(() => json(200, {}));
    for (const p of ['/chart?symbol=..&interval=1d&range=5d', '/chart?symbol=.&interval=1d&range=5d', '/spark?symbols=SPY,..']) {
        assert.equal((await req(p)).status, 400, p);
    }
    assert.equal(calls.length, 0);
    assert.equal((await req('/chart?symbol=BRK.B&interval=1d&range=5d')).status, 200);
});

test('search geçerli sorguyu Yahoo aramasına iletir', async () => {
    mockFetch(() => json(200, { quotes: [] }));
    const r = await req('/search?q=thy');
    assert.equal(r.status, 200);
    assert.ok(calls[0].url.startsWith('https://query1.finance.yahoo.com/v1/finance/search?'));
    assert.ok(calls[0].url.endsWith('/v1/finance/search?q=thy&quotesCount=15&newsCount=0&listsCount=0&enableFuzzyQuery=false'));
});

test('search Türkçe harf ve boşluk kabul eder', async () => {
    for (const q of ['türk hava', 's&p 500', "o'reilly", '^gspc']) {
        mockFetch(() => json(200, { quotes: [] }));
        const r = await req(`/search?q=${encodeURIComponent('  ' + q + ' ')}`);
        assert.equal(r.status, 200, q);
        assert.ok(calls[0].url.includes(`?q=${encodeURIComponent(q)}&quotesCount=15`), calls[0].url);
    }
});

test('search geçersiz sorguyu reddeder', async () => {
    mockFetch(() => json(200, {}));
    for (const q of ['', '   ', 'a'.repeat(41), '<script>', 'a/b']) {
        const r = await req(`/search?q=${encodeURIComponent(q)}`);
        assert.equal(r.status, 400, q);
    }
    const r = await req('/search');
    assert.equal(r.status, 400);
    assert.equal(calls.length, 0);
});

test('spark range izin listesi', async () => {
    mockFetch(() => json(200, { spark: {} }));
    let r = await req('/spark?symbols=XLK,XU100.IS&range=3mo');
    assert.equal(r.status, 200);
    assert.ok(calls[0].url.endsWith('&range=3mo&interval=1d'), calls[0].url);
    mockFetch(() => json(200, { spark: {} }));
    r = await req('/spark?symbols=XLK&range=1mo');
    assert.ok(calls[0].url.endsWith('&range=1mo&interval=1d'));
    mockFetch(() => json(200, { spark: {} }));
    r = await req('/spark?symbols=XLK');
    assert.ok(calls[0].url.endsWith('&range=1d&interval=1d'));
    mockFetch(() => json(200, { spark: {} }));
    r = await req('/spark?symbols=XLK&range=10y');
    assert.equal(r.status, 400);
    assert.equal(calls.length, 0);
});
