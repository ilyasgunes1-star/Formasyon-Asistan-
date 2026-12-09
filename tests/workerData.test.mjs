// Worker veri uçlarının Origin kısıtlamasını ve bellek içi önbelleğini test eder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WORKER_CODE } from '../js/dataService.js';

const APP_ORIGIN = 'https://ilyasgunes1-star.github.io';
const upstream = [];
let upstreamFails = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    upstream.push(url);
    if (upstreamFails) return new Response('down', { status: 503 });
    if (url.includes('/v8/finance/chart/')) return new Response(JSON.stringify({ chart: { result: [{ n: upstream.length }] } }));
    if (url.includes('/v1/finance/search')) return new Response(JSON.stringify({ quotes: [{ symbol: 'AAPL' }], news: [] }));
    return new Response('{}', { status: 404 });
};
test.after(() => { globalThis.fetch = realFetch; });

const worker = (await import(`data:text/javascript;base64,${Buffer.from(WORKER_CODE).toString('base64')}`)).default;

async function get(path, origin) {
    const headers = origin ? { Origin: origin } : {};
    const res = await worker.fetch(new Request(`https://worker.example${path}`, { headers }), {});
    return { res, status: res.status, text: await res.text() };
}

test('başka siteden gelen veri isteği 403 ile reddedilir ve Yahoo çağrılmaz', async () => {
    const before = upstream.length;
    for (const origin of ['https://evil.example', 'null', 'https://ilyasgunes1-star.github.io.evil.example']) {
        const r = await get('/?symbol=EVIL&interval=1d&range=1mo', origin);
        assert.equal(r.status, 403, origin);
        assert.equal(r.res.headers.get('Access-Control-Allow-Origin'), APP_ORIGIN);
    }
    assert.equal(upstream.length, before);
});

test('uygulamanın kendi adresi ve localhost izinli; CORS başlığı kaynağı yansıtır', async () => {
    for (const origin of [APP_ORIGIN, 'http://localhost:8080', 'http://127.0.0.1:5500']) {
        const r = await get(`/?symbol=OK${origin.length}&interval=1d&range=1mo`, origin);
        assert.equal(r.status, 200, origin);
        assert.equal(r.res.headers.get('Access-Control-Allow-Origin'), origin);
        assert.equal(r.res.headers.get('Vary'), 'Origin');
    }
});

test('Origin başlığı olmayan istek (adres çubuğu) izinli', async () => {
    const r = await get('/?symbol=NOORIGIN&interval=1d&range=1mo');
    assert.equal(r.status, 200);
});

test('aynı grafik isteği önbellekten döner, farklı parametre yeniden çekilir', async () => {
    const before = upstream.length;
    const a = await get('/?symbol=AAPL&interval=1d&range=1y', APP_ORIGIN);
    const b = await get('/?symbol=AAPL&interval=1d&range=1y', APP_ORIGIN);
    assert.equal(upstream.length, before + 1);
    assert.equal(a.text, b.text);
    assert.equal(b.res.headers.get('X-Worker-Cache'), 'HIT');
    assert.equal(b.res.headers.get('Access-Control-Allow-Origin'), APP_ORIGIN);
    await get('/?symbol=AAPL&interval=1h&range=1y', APP_ORIGIN);
    assert.equal(upstream.length, before + 2);
});

test('sembol arama önbelleğe alınır (büyük/küçük harf duyarsız)', async () => {
    const before = upstream.length;
    await get('/search?q=Apple', APP_ORIGIN);
    const r = await get('/search?q=apple', APP_ORIGIN);
    assert.equal(upstream.length, before + 1);
    assert.equal(r.res.headers.get('X-Worker-Cache'), 'HIT');
});

test('başarısız yanıt önbelleğe alınmaz', async () => {
    upstreamFails = true;
    const r1 = await get('/?symbol=FAILX&interval=1d&range=1mo', APP_ORIGIN);
    assert.equal(r1.status, 502);
    upstreamFails = false;
    const r2 = await get('/?symbol=FAILX&interval=1d&range=1mo', APP_ORIGIN);
    assert.equal(r2.status, 200);
    assert.equal(r2.res.headers.get('X-Worker-Cache'), null);
});

test('yapay zeka uçları kaldırıldı: Worker kodu YZ sağlayıcılarına bağlanmaz', async () => {
    assert.doesNotMatch(WORKER_CODE, /ai-analyze|ai-status|GEMINI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|idToken/);
    const r = await get('/ai-status', APP_ORIGIN);
    assert.doesNotMatch(r.text, /providers/);
});
