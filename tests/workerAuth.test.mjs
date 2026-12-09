// Worker'ın /ai-analyze ucundaki Firebase kimlik doğrulamasını test eder.
// WORKER_CODE metni data: URL ile modül olarak yüklenir; Google JWKS çağrısı
// sahte fetch ile yerel üretilen RSA anahtarına yönlendirilir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { WORKER_CODE } from '../js/dataService.js';
import { OWNER_EMAIL } from '../js/cloudSyncUtils.js';

const subtle = webcrypto.subtle;
const PROJECT_ID = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8')).projectId;
const ORIGIN = 'https://ilyasgunes1-star.github.io';
const KID = 'test-kid-1';

const keyPair = await subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
);
const otherKeyPair = await subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
);
const publicJwk = { ...(await subtle.exportKey('jwk', keyPair.publicKey)), kid: KID, alg: 'RS256', use: 'sig' };

let jwksFetchCount = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')) {
        jwksFetchCount += 1;
        return new Response(JSON.stringify({ keys: [publicJwk] }), { headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error(`Beklenmeyen ağ isteği: ${url}`);
};
test.after(() => { globalThis.fetch = realFetch; });

const worker = (await import(`data:text/javascript;base64,${Buffer.from(WORKER_CODE).toString('base64')}`)).default;

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

async function makeToken(overrides = {}, { kid = KID, privateKey = keyPair.privateKey, alg = 'RS256' } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        aud: PROJECT_ID,
        auth_time: now - 100,
        sub: 'uid-123',
        iat: now - 10,
        exp: now + 3600,
        email: OWNER_EMAIL,
        email_verified: true,
        ...overrides
    };
    const head = b64url(Buffer.from(JSON.stringify({ alg, kid, typ: 'JWT' })));
    const body = b64url(Buffer.from(JSON.stringify(payload)));
    const sig = await subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${head}.${body}`));
    return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

let ipCounter = 0;
async function callAnalyze(idToken, env = {}) {
    ipCounter += 1;
    const body = { provider: 'auto', systemPrompt: 's', userPrompt: 'u' };
    if (idToken !== undefined) body.idToken = idToken;
    const res = await worker.fetch(new Request('https://worker.example/ai-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': `10.0.0.${ipCounter}` },
        body: JSON.stringify(body)
    }), env);
    return { status: res.status, json: await res.json() };
}

// Kimlik geçerse istek sağlayıcı seçimine ilerler; anahtar tanımsız olduğu için NO_API_KEY döner.
const PASSED = { status: 503, code: 'NO_API_KEY' };

test('Worker varsayılanları uygulamanın Firebase projesi ve sahibiyle aynı', () => {
    assert.ok(WORKER_CODE.includes(`const DEFAULT_FIREBASE_PROJECT_ID = "${PROJECT_ID}";`));
    assert.ok(WORKER_CODE.includes(`const DEFAULT_OWNER_EMAIL = "${OWNER_EMAIL}";`));
});

test('geçerli sahip oturumu kimlik kontrolünden geçer', async () => {
    const r = await callAnalyze(await makeToken());
    assert.equal(r.status, PASSED.status);
    assert.equal(r.json.errorCode, PASSED.code);
});

test('e-posta büyük/küçük harf farkı sorun olmaz', async () => {
    const r = await callAnalyze(await makeToken({ email: OWNER_EMAIL.toUpperCase() }));
    assert.equal(r.json.errorCode, PASSED.code);
});

test('jeton yoksa 401 AUTH_REQUIRED', async () => {
    for (const t of [undefined, '', null, 42]) {
        const r = await callAnalyze(t);
        assert.equal(r.status, 401);
        assert.equal(r.json.errorCode, 'AUTH_REQUIRED');
    }
});

test('bozuk, süresi dolmuş veya başka projeye ait jeton 401 AUTH_INVALID', async () => {
    const now = Math.floor(Date.now() / 1000);
    const cases = {
        'üç parçalı değil': 'abc.def',
        'çöp içerik': 'a.b.c',
        'yanlış imza': await makeToken({}, { privateKey: otherKeyPair.privateKey }),
        'bilinmeyen kid': await makeToken({}, { kid: 'unknown-kid' }),
        'alg HS256': await makeToken({}, { alg: 'HS256' }),
        'süresi dolmuş': await makeToken({ exp: now - 600, iat: now - 4000 }),
        'gelecekte verilmiş': await makeToken({ iat: now + 3600 }),
        'yanlış aud': await makeToken({ aud: 'baska-proje' }),
        'yanlış iss': await makeToken({ iss: 'https://securetoken.google.com/baska-proje' }),
        'sub yok': await makeToken({ sub: '' })
    };
    for (const [name, token] of Object.entries(cases)) {
        const r = await callAnalyze(token);
        assert.equal(r.status, 401, name);
        assert.equal(r.json.errorCode, 'AUTH_INVALID', name);
    }
});

test('imza sonrası payload değiştirilirse reddedilir', async () => {
    const [h, , s] = (await makeToken()).split('.');
    const forged = b64url(Buffer.from(JSON.stringify({
        iss: `https://securetoken.google.com/${PROJECT_ID}`, aud: PROJECT_ID, sub: 'x',
        iat: 1, exp: 9999999999, email: OWNER_EMAIL, email_verified: true
    })));
    const r = await callAnalyze(`${h}.${forged}.${s}`);
    assert.equal(r.json.errorCode, 'AUTH_INVALID');
});

test('başka hesap veya doğrulanmamış e-posta 403 AUTH_FORBIDDEN', async () => {
    for (const overrides of [{ email: 'someone@example.com' }, { email_verified: false }, { email: undefined }]) {
        const r = await callAnalyze(await makeToken(overrides));
        assert.equal(r.status, 403);
        assert.equal(r.json.errorCode, 'AUTH_FORBIDDEN');
    }
});

test('OWNER_EMAIL ve FIREBASE_PROJECT_ID ortam değişkenleriyle değiştirilebilir', async () => {
    const env = { OWNER_EMAIL: 'other@example.com' };
    assert.equal((await callAnalyze(await makeToken(), env)).json.errorCode, 'AUTH_FORBIDDEN');
    assert.equal((await callAnalyze(await makeToken({ email: 'other@example.com' }), env)).json.errorCode, PASSED.code);
    const r = await callAnalyze(await makeToken(), { FIREBASE_PROJECT_ID: 'baska-proje' });
    assert.equal(r.json.errorCode, 'AUTH_INVALID');
});

test('JWKS önbelleğe alınır', async () => {
    const before = jwksFetchCount;
    await callAnalyze(await makeToken());
    await callAnalyze(await makeToken());
    assert.equal(jwksFetchCount, before);
});

test('/ai-status kimlik istemez', async () => {
    const res = await worker.fetch(new Request('https://worker.example/ai-status', { headers: { Origin: ORIGIN } }), {});
    assert.equal(res.status, 200);
});
