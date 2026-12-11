import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WORKER_URL_KEY, createWorkerClient, parseWorkerUrl } from '../js/data/workerClient.js';

const sparkFx = fs.readFileSync(new URL('./fixtures/yahoo-spark.json', import.meta.url), 'utf8');
const BASE = 'https://w.example.workers.dev';

test('anahtar ve URL doğrulama', () => {
    assert.equal(WORKER_URL_KEY, 'fa_worker_url_v1');
    assert.equal(parseWorkerUrl('http://x.example'), null);
    assert.equal(parseWorkerUrl('javascript:alert(1)'), null);
    assert.equal(parseWorkerUrl(''), null);
    assert.equal(parseWorkerUrl(null), null);
    assert.equal(parseWorkerUrl('https://u:p@x.example'), null);
    assert.equal(parseWorkerUrl(' https://a.workers.dev/ '), 'https://a.workers.dev');
    assert.equal(parseWorkerUrl('https://a.example/yol/'), 'https://a.example/yol');
});

test('URL yokken worker-yok', async () => {
    const c = createWorkerClient({ getUrl: () => null, fetchFn: async () => { throw new Error('çağrılmamalı'); } });
    await assert.rejects(c.chart('SPY', '1d', '5d'), { kod: 'worker-yok' });
    await assert.rejects(c.spark(['SPY']), { kod: 'worker-yok' });
});

test('chart isteği ve hata kodları', async () => {
    const urls = [];
    let status = 200;
    const body = { chart: { result: [{ meta: { exchangeTimezoneName: 'America/New_York' }, timestamp: [1796913000], indicators: { quote: [{ open: [1], high: [2], low: [0.5], close: [1.5], volume: [10] }] } }] } };
    const c = createWorkerClient({ getUrl: () => BASE, fetchFn: async url => { urls.push(url); return new Response(JSON.stringify(body), { status }); } });
    const r = await c.chart('^GSPC', '1d', '5d');
    assert.equal(urls[0], `${BASE}/chart?symbol=%5EGSPC&interval=1d&range=5d`);
    assert.equal(r.bars.length, 1);
    status = 404;
    await assert.rejects(c.chart('X', '1d', '5d'), { kod: 'bulunamadi' });
    status = 403;
    await assert.rejects(c.chart('X', '1d', '5d'), { kod: 'http' });
    const ag = createWorkerClient({ getUrl: () => BASE, fetchFn: async () => { throw new TypeError('failed'); } });
    await assert.rejects(ag.chart('X', '1d', '5d'), { kod: 'ag' });
});

test('zaman aşımı ag hatası verir', async () => {
    const c = createWorkerClient({
        getUrl: () => BASE, timeoutMs: 10,
        fetchFn: (url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('abort'))))
    });
    await assert.rejects(c.chart('X', '1d', '5d'), { kod: 'ag' });
});

test('spark 20lik parçalar, başarısız parça diğerlerini bozmaz', async () => {
    const urls = [];
    const c = createWorkerClient({
        getUrl: () => BASE,
        fetchFn: async url => { urls.push(url); return urls.length === 2 ? new Response('{}', { status: 500 }) : new Response(sparkFx); }
    });
    const syms = Array.from({ length: 45 }, (_, i) => `S${i}`);
    const q = await c.spark(syms);
    assert.equal(urls.length, 3);
    assert.equal(new URL(urls[0]).searchParams.get('symbols').split(',').length, 20);
    assert.equal(new URL(urls[2]).searchParams.get('symbols').split(',').length, 5);
    assert.equal(q['BTC-USD'].fiyat, 46655.44);
    assert.deepEqual(await c.spark([]), {});
});

test('health', async () => {
    const c = createWorkerClient({ getUrl: () => BASE, fetchFn: async url => new Response(JSON.stringify({ ok: true, surum: 'x', url })) });
    assert.deepEqual(await c.health(), { ok: true, surum: 'x', url: `${BASE}/health` });
});
