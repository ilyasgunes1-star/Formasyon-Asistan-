// Worker'ın /ai-analyze ucundaki Claude (Anthropic Messages API) sağlayıcısını test eder.
// Kimlik doğrulama workerAuth.test.mjs ile aynı yöntemle sahte JWKS üzerinden geçilir;
// sahip e-postası ortam değişkeniyle test adresine çevrilir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { WORKER_CODE } from '../js/dataService.js';

const subtle = webcrypto.subtle;
const PROJECT_ID = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8')).projectId;
const ORIGIN = 'https://ilyasgunes1-star.github.io';
const KID = 'claude-test-kid';
const TEST_OWNER = 'owner@example.com';

const keyPair = await subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
);
const publicJwk = { ...(await subtle.exportKey('jwk', keyPair.publicKey)), kid: KID, alg: 'RS256', use: 'sig' };

let anthropicReply = null;
let lastAnthropicRequest = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')) {
        return new Response(JSON.stringify({ keys: [publicJwk] }), { headers: { 'Content-Type': 'application/json' } });
    }
    if (url === 'https://api.anthropic.com/v1/messages') {
        lastAnthropicRequest = { headers: init.headers, body: JSON.parse(init.body) };
        return anthropicReply();
    }
    throw new Error(`Beklenmeyen ağ isteği: ${url}`);
};
test.after(() => { globalThis.fetch = realFetch; });

const worker = (await import(`data:text/javascript;base64,${Buffer.from(WORKER_CODE).toString('base64')}`)).default;
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

async function makeToken() {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        iss: `https://securetoken.google.com/${PROJECT_ID}`, aud: PROJECT_ID, auth_time: now - 100,
        sub: 'uid-claude', iat: now - 10, exp: now + 3600, email: TEST_OWNER, email_verified: true
    };
    const head = b64url(Buffer.from(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' })));
    const body = b64url(Buffer.from(JSON.stringify(payload)));
    const sig = await subtle.sign('RSASSA-PKCS1-v1_5', keyPair.privateKey, new TextEncoder().encode(`${head}.${body}`));
    return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

let ip = 0;
async function analyze(provider, env = {}) {
    ip += 1;
    const res = await worker.fetch(new Request('https://worker.example/ai-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': `10.9.0.${ip}` },
        body: JSON.stringify({ provider, systemPrompt: 'sistem', userPrompt: 'veri', idToken: await makeToken() })
    }), { OWNER_EMAIL: TEST_OWNER, ...env });
    return { status: res.status, json: await res.json() };
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

test('Claude: anahtar yoksa NO_API_KEY', async () => {
    const r = await analyze('claude');
    assert.equal(r.status, 503);
    assert.equal(r.json.errorCode, 'NO_API_KEY');
    assert.match(r.json.error, /ANTHROPIC_API_KEY/);
});

test('Claude: Messages API isteği doğru kurulur, metin blokları birleştirilir', async () => {
    anthropicReply = () => json({
        model: 'claude-opus-5-5',
        stop_reason: 'end_turn',
        content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"verdict":' }, { type: 'text', text: '"BEKLE"}' }]
    });
    const r = await analyze('claude', { ANTHROPIC_API_KEY: 'test-key' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true, provider: 'claude', model: 'claude-opus-5-5', rawText: '{"verdict":"BEKLE"}' });

    const { headers, body } = lastAnthropicRequest;
    assert.equal(headers['x-api-key'], 'test-key');
    assert.equal(headers['anthropic-version'], '2026-10-21');
    assert.equal(headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
    assert.equal(body.model, 'claude-opus-5-5');
    assert.equal(body.system, 'sistem');
    assert.deepEqual(body.messages, [{ role: 'user', content: 'veri' }]);
    assert.equal(body.fallbacks, 'default');
    assert.deepEqual(body.output_config, { effort: 'medium' });
    assert.ok(!('temperature' in body) && !('thinking' in body));
});

test('Claude: CLAUDE_MODEL/CLAUDE_EFFORT uygulanır; desteklenmeyen modelde fallbacks gönderilmez', async () => {
    anthropicReply = () => json({ model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }] });
    const r = await analyze('claude', { ANTHROPIC_API_KEY: 'k', CLAUDE_MODEL: 'claude-haiku-5-5', CLAUDE_EFFORT: 'low' });
    assert.equal(r.json.model, 'claude-haiku-5-5');
    assert.equal(lastAnthropicRequest.body.model, 'claude-haiku-5-5');
    assert.deepEqual(lastAnthropicRequest.body.output_config, { effort: 'low' });
    assert.ok(!('fallbacks' in lastAnthropicRequest.body));
    assert.ok(!('anthropic-beta' in lastAnthropicRequest.headers));
});

test('Claude: API hatası, ret ve boş yanıt UPSTREAM_ERROR olur (kurul yedeğe geçebilsin)', async () => {
    anthropicReply = () => json({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 529);
    let r = await analyze('claude', { ANTHROPIC_API_KEY: 'k' });
    assert.equal(r.status, 502);
    assert.equal(r.json.errorCode, 'UPSTREAM_ERROR');
    assert.match(r.json.error, /Overloaded/);

    anthropicReply = () => json({ type: 'error', error: { type: 'rate_limit_error', message: 'Rate' } }, 429);
    r = await analyze('claude', { ANTHROPIC_API_KEY: 'k' });
    assert.equal(r.status, 429);

    anthropicReply = () => json({ model: 'claude-opus-5-5', stop_reason: 'refusal', content: [] });
    r = await analyze('claude', { ANTHROPIC_API_KEY: 'k' });
    assert.equal(r.json.errorCode, 'UPSTREAM_ERROR');
    assert.match(r.json.error, /reddedildi/);

    anthropicReply = () => json({ model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [] });
    r = await analyze('claude', { ANTHROPIC_API_KEY: 'k' });
    assert.equal(r.json.errorCode, 'UPSTREAM_ERROR');
});

test('Oto: yalnız Claude anahtarı varsa Claude seçilir; /ai-status Claude\'u bildirir', async () => {
    anthropicReply = () => json({ model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }] });
    const r = await analyze('auto', { ANTHROPIC_API_KEY: 'k' });
    assert.equal(r.json.provider, 'claude');

    const res = await worker.fetch(new Request('https://worker.example/ai-status', { headers: { Origin: ORIGIN } }), { ANTHROPIC_API_KEY: 'k' });
    const st = await res.json();
    assert.equal(st.providers.claude, true);
    assert.equal(st.models.claude, 'claude-opus-5-5');
});
