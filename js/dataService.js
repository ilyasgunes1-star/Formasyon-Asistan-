// =====================================================================
// VERİ SERVİSİ (BINANCE ÇOKLU UÇ NOKTA + CLOUDFLARE WORKER / YAHOO + CSV + ÖNBELLEK)
// =====================================================================

import { summarizeMacroBars } from './impactEngine.js?v=20261209a2';

export const STORAGE_WORKER_KEY = 'fta_worker_url';
export const DEFAULT_WORKER_URL = 'https://yahoo-proxy.ilyasgunes1.workers.dev';
export const STORAGE_SCALE_KEY = 'fta_scale_mode';
export const STORAGE_FAV_KEY = 'fta_favorites_v1';
export const STORAGE_RISK_KEY = 'fta_risk_cfg_v1';
export const STORAGE_JOURNAL_KEY = 'fta_journal_v1';
export const DEFAULT_FAVORITES = ['NVDA', 'AAPL', 'MSFT', 'META', 'TSLA', 'AMD', 'PLTR', 'QQQ', 'SPY', 'SMH'];
export const MTF_CACHE_TTL = 15 * 60 * 1000;
export const REFRESH_MS_CRYPTO = 10000;
export const REFRESH_MS_YAHOO = 30000;
export const TF_SECONDS = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800 };

export const WORKER_CODE = `const YAHOO_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
let yahooAuthCache = { cookie: "", crumb: "", ts: 0 };
const YAHOO_AUTH_TTL_MS = 30 * 60 * 1000;
const aiRateLimits = new Map();
const AI_RATE_WINDOW_MS = 60 * 1000;

async function getYahooAuth(hosts, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && yahooAuthCache.crumb && yahooAuthCache.cookie && (now - yahooAuthCache.ts) < YAHOO_AUTH_TTL_MS) {
    return yahooAuthCache;
  }
  let cookie = "";
  try {
    const cRes = await fetch("https://fc.yahoo.com", {
      headers: { "User-Agent": YAHOO_UA, "Accept": "text/html,application/xhtml+xml" }
    });
    const setCookies = typeof cRes.headers.getSetCookie === "function"
      ? cRes.headers.getSetCookie()
      : (cRes.headers.get("set-cookie") ? [cRes.headers.get("set-cookie")] : []);
    const pairs = [];
    for (const sc of setCookies) {
      const part = String(sc || "").split(";")[0].trim();
      if (part && part.includes("=")) pairs.push(part);
    }
    cookie = pairs.join("; ");
  } catch (e) {}

  let crumb = "";
  for (const h of hosts) {
    try {
      const crRes = await fetch(\`https://\${h}/v1/test/getcrumb\`, {
        headers: {
          "User-Agent": YAHOO_UA,
          "Accept": "text/plain",
          ...(cookie ? { "Cookie": cookie } : {})
        }
      });
      if (crRes.ok) {
        const txt = (await crRes.text()).trim();
        if (txt && txt.length <= 64 && !txt.includes("<")) {
          crumb = txt;
          break;
        }
      }
    } catch (e) {}
  }

  if (crumb) {
    yahooAuthCache = { cookie, crumb, ts: now };
  }
  return { cookie, crumb };
}

function checkAiRateLimit(request, env) {
  const maxPerMin = Math.max(1, Number((env && env.AI_RATE_LIMIT) || 12));
  const ip = (request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "unknown").split(",")[0].trim();
  const now = Date.now();
  if (aiRateLimits.size > 500) {
    for (const [k, v] of aiRateLimits.entries()) {
      if (now >= v.resetAt) aiRateLimits.delete(k);
    }
  }
  let entry = aiRateLimits.get(ip);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + AI_RATE_WINDOW_MS };
  }
  entry.count += 1;
  aiRateLimits.set(ip, entry);
  return { allowed: entry.count <= maxPerMin, remaining: Math.max(0, maxPerMin - entry.count), resetAt: entry.resetAt };
}

const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const DEFAULT_FIREBASE_PROJECT_ID = "nodal-affinity-z6vp2";
const DEFAULT_OWNER_EMAIL = "ilyasgunes1@gmail.com";
const FIREBASE_JWKS_TTL_MS = 60 * 60 * 1000;
const AUTH_CLOCK_SKEW_SEC = 60;
let firebaseJwksCache = { keys: null, ts: 0 };

function b64urlToBytes(str) {
  let s = String(str || "").split("-").join("+").split("_").join("/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlToJson(str) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(str)));
}

async function getFirebaseJwks(forceRefresh) {
  const now = Date.now();
  if (!forceRefresh && firebaseJwksCache.keys && (now - firebaseJwksCache.ts) < FIREBASE_JWKS_TTL_MS) {
    return firebaseJwksCache.keys;
  }
  const res = await fetch(FIREBASE_JWKS_URL);
  if (!res.ok) throw new Error("JWKS HTTP " + res.status);
  const data = await res.json();
  const keys = Array.isArray(data && data.keys) ? data.keys : [];
  firebaseJwksCache = { keys, ts: now };
  return keys;
}

function aiAuthFail(status, code, error) {
  return { ok: false, status, code, error };
}

async function verifyFirebaseIdToken(idToken, env) {
  const projectId = (env && env.FIREBASE_PROJECT_ID ? String(env.FIREBASE_PROJECT_ID).trim() : "") || DEFAULT_FIREBASE_PROJECT_ID;
  const ownerEmail = ((env && env.OWNER_EMAIL ? String(env.OWNER_EMAIL).trim() : "") || DEFAULT_OWNER_EMAIL).toLowerCase();
  const token = typeof idToken === "string" ? idToken.trim() : "";
  if (!token) {
    return aiAuthFail(401, "AUTH_REQUIRED", "Yapay zeka icin bulut girisi gerekli. Bulut menusunden Google hesabinizla giris yapin.");
  }
  const invalid = aiAuthFail(401, "AUTH_INVALID", "Oturum dogrulanamadi veya suresi doldu. Bulut menusunden yeniden giris yapin.");
  const parts = token.split(".");
  if (token.length > 8192 || parts.length !== 3) return invalid;
  let header;
  let payload;
  try {
    header = b64urlToJson(parts[0]);
    payload = b64urlToJson(parts[1]);
  } catch (e) {
    return invalid;
  }
  if (!header || header.alg !== "RS256" || !header.kid || !payload || typeof payload !== "object") return invalid;

  let jwk = null;
  try {
    let keys = await getFirebaseJwks(false);
    jwk = keys.find(k => k && k.kid === header.kid) || null;
    if (!jwk) {
      keys = await getFirebaseJwks(true);
      jwk = keys.find(k => k && k.kid === header.kid) || null;
    }
  } catch (e) {
    return aiAuthFail(503, "AUTH_UNAVAILABLE", "Kimlik dogrulama anahtarlari su an alinamadi. Biraz sonra tekrar deneyin.");
  }
  if (!jwk) return invalid;

  let signatureOk = false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    signatureOk = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
  } catch (e) {
    signatureOk = false;
  }
  if (!signatureOk) return invalid;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) return invalid;
  if (payload.iss !== "https://securetoken.google.com/" + projectId) return invalid;
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) return invalid;
  if (!(Number(payload.exp) > nowSec - AUTH_CLOCK_SKEW_SEC)) return invalid;
  if (!(Number(payload.iat) <= nowSec + AUTH_CLOCK_SKEW_SEC)) return invalid;
  if (payload.auth_time !== undefined && !(Number(payload.auth_time) <= nowSec + AUTH_CLOCK_SKEW_SEC)) return invalid;

  const email = String(payload.email || "").toLowerCase();
  if (payload.email_verified !== true || !email || email !== ownerEmail) {
    return aiAuthFail(403, "AUTH_FORBIDDEN", "Bu hesabin yapay zeka kullanma yetkisi yok.");
  }
  return { ok: true, uid: payload.sub, email };
}

const dataCache = new Map();
const DATA_CACHE_MAX_ENTRIES = 300;
const DATA_CACHE_MAX_BODY = 2000000;
const INTRADAY_INTERVALS = ["1m", "2m", "5m", "15m", "30m", "60m", "90m", "1h", "4h"];

function dataCacheGet(key) {
  const hit = dataCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    dataCache.delete(key);
    return null;
  }
  return hit;
}

function dataCacheSet(key, body, ttlMs) {
  if (typeof body !== "string" || body.length > DATA_CACHE_MAX_BODY || !(ttlMs > 0)) return;
  dataCache.delete(key);
  while (dataCache.size >= DATA_CACHE_MAX_ENTRIES) {
    dataCache.delete(dataCache.keys().next().value);
  }
  dataCache.set(key, { body, expiresAt: Date.now() + ttlMs });
}

function cachedJsonResponse(hit, cors, maxAgeSec) {
  return new Response(hit.body, {
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=" + maxAgeSec, "X-Worker-Cache": "HIT" }
  });
}

export default {
  async fetch(request, env) {
    const reqOrigin = (request.headers.get("Origin") || "").trim();
    const extraOrigin = env && env.ALLOWED_ORIGIN ? String(env.ALLOWED_ORIGIN).trim() : "";
    let isOriginAllowed = false;
    let allowedOriginVal = "https://ilyasgunes1-star.github.io";
    if (reqOrigin) {
      try {
        const urlObj = new URL(reqOrigin);
        if (
          urlObj.origin === "https://ilyasgunes1-star.github.io" ||
          (extraOrigin && urlObj.origin === extraOrigin) ||
          ((urlObj.protocol === "http:" || urlObj.protocol === "https:") &&
            (urlObj.hostname === "localhost" || urlObj.hostname === "127.0.0.1"))
        ) {
          isOriginAllowed = true;
          allowedOriginVal = urlObj.origin;
        }
      } catch (e) {
        isOriginAllowed = false;
      }
    }
    const url = new URL(request.url);
    const isAiEndpoint = url.pathname === "/ai-analyze" || url.pathname === "/ai-status";
    const cors = {
      "Access-Control-Allow-Origin": isOriginAllowed ? allowedOriginVal : "https://ilyasgunes1-star.github.io",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-App-Token",
      "Vary": "Origin"
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (isAiEndpoint && !isOriginAllowed) {
      return new Response(JSON.stringify({ ok: false, error: "Yetkisiz kaynak (Origin engellendi)." }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }
    // Veri uclari: baska sitelerin tarayicidan kullanmasini engelle.
    // Origin basligi olmayan istekler (adres cubugu, sunucu) izinli; tarayici
    // capraz kaynakli isteklerde Origin'i her zaman gonderir.
    if (!isAiEndpoint && reqOrigin && !isOriginAllowed) {
      return new Response(JSON.stringify({ ok: false, error: "Yetkisiz kaynak (Origin engellendi)." }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }
    const expectedToken = env && env.APP_TOKEN ? String(env.APP_TOKEN).trim() : "";
    if (isAiEndpoint && expectedToken) {
      const providedToken = (request.headers.get("X-App-Token") || "").trim();
      if (providedToken !== expectedToken) {
        return new Response(JSON.stringify({ ok: false, errorCode: "INVALID_APP_TOKEN", error: "Gecersiz veya eksik uygulama jetonu (X-App-Token)." }), {
          status: 401,
          headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
        });
      }
    }
    const hosts = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];

    if (url.pathname === "/ai-status") {
      const hasGemini = Boolean(env && env.GEMINI_API_KEY);
      const hasOpenAI = Boolean(env && env.OPENAI_API_KEY);
      const hasClaude = Boolean(env && env.ANTHROPIC_API_KEY);
      return new Response(JSON.stringify({
        ok: true,
        providers: { gemini: hasGemini, openai: hasOpenAI, claude: hasClaude },
        models: {
          gemini: (env && env.GEMINI_MODEL) || "gemini-4-hydrogen",
          openai: (env && env.OPENAI_MODEL) || "gpt-4o-mini",
          claude: (env && env.CLAUDE_MODEL) || "claude-opus-5-5"
        }
      }), { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }

    if (url.pathname === "/ai-analyze") {
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "Sadece POST desteklenir." }), { status: 405, headers: { ...cors, "Content-Type": "application/json" } });
      }
      const rl = checkAiRateLimit(request, env);
      if (!rl.allowed) {
        return new Response(JSON.stringify({ ok: false, errorCode: "RATE_LIMITED", error: "Cok fazla AI istegi. Lutfen 1 dakika sonra tekrar deneyin." }), {
          status: 429,
          headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
        });
      }
      let body;
      try {
        body = await request.json();
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: "Gecersiz JSON istegi." }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
      }
      const authCheck = await verifyFirebaseIdToken(body && body.idToken, env);
      if (!authCheck.ok) {
        return new Response(JSON.stringify({ ok: false, errorCode: authCheck.code, error: authCheck.error }), {
          status: authCheck.status,
          headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
        });
      }
      const reqProv = (body && body.provider) || "auto";
      const systemPrompt = String((body && body.systemPrompt) || "").slice(0, 6000);
      const userPrompt = String((body && body.userPrompt) || "").slice(0, 16000);
      if (!userPrompt) {
        return new Response(JSON.stringify({ ok: false, error: "Analiz verisi bos." }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
      }

      const hasGemini = Boolean(env && env.GEMINI_API_KEY);
      const hasOpenAI = Boolean(env && env.OPENAI_API_KEY);
      const hasClaude = Boolean(env && env.ANTHROPIC_API_KEY);
      let chosen = null;
      if (reqProv === "gemini") {
        if (hasGemini) chosen = "gemini";
      } else if (reqProv === "openai") {
        if (hasOpenAI) chosen = "openai";
      } else if (reqProv === "claude") {
        if (hasClaude) chosen = "claude";
      } else {
        chosen = hasGemini ? "gemini" : (hasOpenAI ? "openai" : (hasClaude ? "claude" : null));
      }

      if (!chosen) {
        const missingMsg = reqProv === "gemini"
          ? "Cloudflare Worker ayarlarinda GEMINI_API_KEY tanimli degil."
          : reqProv === "openai"
          ? "Cloudflare Worker ayarlarinda OPENAI_API_KEY tanimli degil."
          : reqProv === "claude"
          ? "Cloudflare Worker ayarlarinda ANTHROPIC_API_KEY tanimli degil."
          : "Cloudflare Worker ayarlarinda GEMINI_API_KEY, OPENAI_API_KEY veya ANTHROPIC_API_KEY tanimli degil.";
        return new Response(JSON.stringify({ ok: false, errorCode: "NO_API_KEY", error: missingMsg }), {
          status: 503,
          headers: { ...cors, "Content-Type": "application/json" }
        });
      }

      try {
        if (chosen === "gemini") {
          const candidates = Array.from(new Set([
            (env && env.GEMINI_MODEL) || "gemini-4-hydrogen",
            "gemini-4-hydrogen",
            "gemini-3.8-flash",
            "gemini-3.5-flash-lite"
          ].filter(Boolean)));
          let lastStatus = 502;
          let lastDetail = "Gemini yanit vermedi.";
          for (const model of candidates) {
            const gUrl = \`https://generativelanguage.googleapis.com/v1beta/models/\${encodeURIComponent(model)}:generateContent?key=\${encodeURIComponent(env.GEMINI_API_KEY)}\`;
            const isGen3Or4 = /gemini-(3|4)/i.test(model);
            const genCfg = {
              maxOutputTokens: 4096,
              responseMimeType: "application/json"
            };
            if (isGen3Or4) {
              genCfg.thinkingConfig = {
                thinkingLevel: (env && env.GEMINI_THINKING) || "low",
                includeThoughts: false
              };
            } else {
              genCfg.temperature = 0.35;
            }
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 20000);
            let gRes;
            let gJson = null;
            try {
              gRes = await fetch(gUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  system_instruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
                  contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                  generationConfig: genCfg
                }),
                signal: ctrl.signal
              });
              gJson = await gRes.json();
            } catch (fetchErr) {
              clearTimeout(timer);
              lastStatus = 504;
              lastDetail = fetchErr && fetchErr.name === "AbortError" ? \`\${model} zaman asimi\` : ((fetchErr && fetchErr.message) || "Baglanti hatasi");
              continue;
            }
            clearTimeout(timer);
            if (gRes.ok) {
              const parts = gJson?.candidates?.[0]?.content?.parts || [];
              const textParts = parts.filter(p => !p.thought && p.text);
              const rawText = (textParts.length ? textParts : parts).map(p => p.text || "").join("").trim();
              if (rawText) {
                return new Response(JSON.stringify({ ok: true, provider: "gemini", model, rawText }), {
                  headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
                });
              }
            }
            lastStatus = gRes.status === 429 ? 429 : 502;
            lastDetail = (gJson && gJson.error && gJson.error.message) || \`HTTP \${gRes.status}\`;
            const lowDetail = String(lastDetail).toLowerCase();
            // Model kapali, yetkisiz, kota dolu veya anlik yogun (503) ise otomatik sonraki modele gec
            if (![403, 404, 429, 500, 503].includes(gRes.status) && !lowDetail.includes("no longer available") && !lowDetail.includes("high demand") && !lowDetail.includes("overloaded")) {
              break;
            }
          }
          return new Response(JSON.stringify({ ok: false, errorCode: "UPSTREAM_ERROR", error: \`Gemini hatasi: \${lastDetail}\` }), {
            status: lastStatus,
            headers: { ...cors, "Content-Type": "application/json" }
          });
        } else if (chosen === "claude") {
          // Anthropic Messages API (Worker tek dosya oldugu icin SDK yerine dogrudan HTTP)
          const model = (env && env.CLAUDE_MODEL) || "claude-opus-5-5";
          // Sunucu tarafi ret yedegi (refusal fallback) yalnizca bu modellerde desteklenir
          const fallbackModels = ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"];
          const useFallback = fallbackModels.includes(model);
          const cHeaders = {
            "Content-Type": "application/json",
            "x-api-key": env.ANTHROPIC_API_KEY,
            "anthropic-version": "2026-10-21"
          };
          const cBody = {
            model,
            max_tokens: 16000,
            output_config: { effort: (env && env.CLAUDE_EFFORT) || "medium" },
            messages: [{ role: "user", content: userPrompt }]
          };
          if (systemPrompt) cBody.system = systemPrompt;
          if (useFallback) {
            cHeaders["anthropic-beta"] = "server-side-fallback-2026-07-01";
            cBody.fallbacks = "default";
          }
          const cCtrl = new AbortController();
          const cTimer = setTimeout(() => cCtrl.abort(), 55000);
          let cRes;
          let cJson = null;
          try {
            cRes = await fetch("https://api.anthropic.com/v1/messages", {
              method: "POST",
              headers: cHeaders,
              body: JSON.stringify(cBody),
              signal: cCtrl.signal
            });
            try { cJson = await cRes.json(); } catch (parseErr) { cJson = null; }
          } catch (fetchErr) {
            clearTimeout(cTimer);
            const isAbort = fetchErr && fetchErr.name === "AbortError";
            return new Response(JSON.stringify({ ok: false, errorCode: "UPSTREAM_ERROR", error: "Claude hatasi: " + (isAbort ? "zaman asimi" : ((fetchErr && fetchErr.message) || "baglanti hatasi")) }), {
              status: 504,
              headers: { ...cors, "Content-Type": "application/json" }
            });
          }
          clearTimeout(cTimer);
          if (!cRes.ok) {
            const detail = (cJson && cJson.error && cJson.error.message) || ("HTTP " + cRes.status);
            return new Response(JSON.stringify({ ok: false, errorCode: "UPSTREAM_ERROR", error: "Claude hatasi: " + detail }), {
              status: cRes.status === 429 ? 429 : 502,
              headers: { ...cors, "Content-Type": "application/json" }
            });
          }
          if (cJson && cJson.stop_reason === "refusal") {
            return new Response(JSON.stringify({ ok: false, errorCode: "UPSTREAM_ERROR", error: "Claude hatasi: istek guvenlik nedeniyle reddedildi." }), {
              status: 502,
              headers: { ...cors, "Content-Type": "application/json" }
            });
          }
          const cBlocks = (cJson && Array.isArray(cJson.content)) ? cJson.content : [];
          const rawText = cBlocks.filter(b => b && b.type === "text").map(b => b.text || "").join("").trim();
          if (!rawText) {
            return new Response(JSON.stringify({ ok: false, errorCode: "UPSTREAM_ERROR", error: "Claude hatasi: bos yanit." }), {
              status: 502,
              headers: { ...cors, "Content-Type": "application/json" }
            });
          }
          return new Response(JSON.stringify({ ok: true, provider: "claude", model: (cJson && cJson.model) || model, rawText }), {
            headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
          });
        } else {
          const model = (env && env.OPENAI_MODEL) || "gpt-4o-mini";
          const oRes = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": \`Bearer \${env.OPENAI_API_KEY}\`
            },
            body: JSON.stringify({
              model,
              temperature: 0.35,
              max_tokens: 1800,
              response_format: { type: "json_object" },
              messages: [
                ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
                { role: "user", content: userPrompt }
              ]
            })
          });
          const oJson = await oRes.json();
          if (!oRes.ok) {
            const detail = (oJson && oJson.error && oJson.error.message) || \`HTTP \${oRes.status}\`;
            return new Response(JSON.stringify({ ok: false, errorCode: "UPSTREAM_ERROR", error: \`OpenAI hatasi: \${detail}\` }), {
              status: oRes.status === 429 ? 429 : 502,
              headers: { ...cors, "Content-Type": "application/json" }
            });
          }
          const rawText = String(oJson?.choices?.[0]?.message?.content || "").trim();
          return new Response(JSON.stringify({ ok: true, provider: "openai", model, rawText }), {
            headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
          });
        }
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, errorCode: "UPSTREAM_EXCEPTION", error: \`Yapay zeka baglanti hatasi: \${(e && e.message) || e}\` }), {
          status: 502,
          headers: { ...cors, "Content-Type": "application/json" }
        });
      }
    }

    if (url.pathname === "/search") {
      const q = (url.searchParams.get("q") || "").trim();
      if (!q) return new Response(JSON.stringify({ quotes: [] }), { headers: { ...cors, "Content-Type": "application/json" } });
      const searchKey = "search|" + q.toLowerCase();
      const searchHit = dataCacheGet(searchKey);
      if (searchHit) return cachedJsonResponse(searchHit, cors, 300);
      for (const h of hosts) {
        try {
          const r = await fetch(\`https://\${h}/v1/finance/search?q=\${encodeURIComponent(q)}&quotesCount=14&newsCount=0&enableFuzzyQuery=true\`, {
            headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
          });
          if (r.ok) {
            const text = await r.text();
            dataCacheSet(searchKey, text, 300 * 1000);
            return new Response(text, { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } });
          }
        } catch (e) {}
      }
      return new Response(JSON.stringify({ quotes: [] }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
    }

    if (url.pathname === "/news") {
      const sym = (url.searchParams.get("symbol") || "").trim().toUpperCase();
      if (!sym) return new Response(JSON.stringify({ ok: false, news: [], earningsDate: null, earningsStatus: "unavailable" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
      const newsKey = "news|" + sym;
      const newsHit = dataCacheGet(newsKey);
      if (newsHit) return cachedJsonResponse(newsHit, cors, 600);
      let news = [];
      let earningsDate = null;
      let earningsStatus = "unavailable";

      const decodeXml = s => String(s || "")
        .replace(/<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>/g, "$1")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .trim();

      const fetchGoogleRss = async (query, langParams) => {
        try {
          const rUrl = \`https://news.google.com/rss/search?q=\${encodeURIComponent(query)}&\${langParams}\`;
          const r = await fetch(rUrl, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/rss+xml, application/xml, text/xml" } });
          if (!r.ok) return [];
          const xml = await r.text();
          const out = [];
          const itemRe = /<item>([\\s\\S]*?)<\\/item>/gi;
          let m;
          while ((m = itemRe.exec(xml)) !== null && out.length < 10) {
            const blk = m[1];
            const tM = /<title>([\\s\\S]*?)<\\/title>/i.exec(blk);
            const lM = /<link>([\\s\\S]*?)<\\/link>/i.exec(blk);
            const dM = /<pubDate>([\\s\\S]*?)<\\/pubDate>/i.exec(blk);
            const sM = /<source[^>]*>([\\s\\S]*?)<\\/source>/i.exec(blk);
            let title = tM ? decodeXml(tM[1]) : "";
            const publisher = sM ? decodeXml(sM[1]) : "Google Haberler";
            if (publisher && title.endsWith(" - " + publisher)) {
              title = title.slice(0, -(publisher.length + 3)).trim();
            }
            const link = lM ? decodeXml(lM[1]) : "";
            const tsMs = dM ? Date.parse(decodeXml(dM[1])) : NaN;
            const publishedAt = Number.isFinite(tsMs) ? Math.floor(tsMs / 1000) : 0;
            if (title) out.push({ title, publisher, url: link, publishedAt });
          }
          return out;
        } catch (e) {
          return [];
        }
      };

      const isBist = sym.endsWith(".IS");
      if (isBist) {
        const ticker = sym.replace(/\\.IS$/, "");
        const qTr = (ticker === "XU100" || ticker === "XU030")
          ? "BIST 100 borsa"
          : \`"\${ticker}" (hisse OR KAP OR BIST OR bilanço)\`;
        news = await fetchGoogleRss(qTr, "hl=tr&gl=TR&ceid=TR:tr");
      }

      for (const h of hosts) {
        try {
          const r = await fetch(\`https://\${h}/v1/finance/search?q=\${encodeURIComponent(sym)}&quotesCount=1&newsCount=8&enableFuzzyQuery=false\`, {
            headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
          });
          if (r.ok) {
            const j = await r.json();
            if (Array.isArray(j.news)) {
              const yNews = j.news.map(n => ({
                title: n.title || "",
                publisher: n.publisher || "Yahoo Finance",
                url: n.link || "",
                publishedAt: Number(n.providerPublishTime) || 0
              })).filter(n => n.title);
              news = news.concat(yNews);
            }
            break;
          }
        } catch (e) {}
      }

      if (!isBist && news.length < 3) {
        const cleanQ = sym.replace(/-USD$|=F$|=X$/, "");
        const gEn = await fetchGoogleRss(\`"\${cleanQ}" (stock OR crypto OR market OR earnings)\`, "hl=en-US&gl=US&ceid=US:en");
        news = news.concat(gEn);
      }

      const seenTitles = new Set();
      news = news
        .filter(n => {
          const k = n.title.toLowerCase().slice(0, 70);
          if (seenTitles.has(k)) return false;
          seenTitles.add(k);
          return true;
        })
        .sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0))
        .slice(0, 8);

      let earningsVerified = false;
      let auth = await getYahooAuth(hosts, false);
      const tryFetchQuoteSummary = async (authObj) => {
        for (const h of hosts) {
          try {
            const crumbQs = authObj && authObj.crumb ? \`&crumb=\${encodeURIComponent(authObj.crumb)}\` : "";
            const r = await fetch(\`https://\${h}/v10/finance/quoteSummary/\${encodeURIComponent(sym)}?modules=calendarEvents\${crumbQs}\`, {
              headers: {
                "User-Agent": YAHOO_UA,
                "Accept": "application/json",
                ...(authObj && authObj.cookie ? { "Cookie": authObj.cookie } : {})
              }
            });
            if (r.status === 401 || r.status === 403) return { authFailed: true };
            if (r.ok) {
              const j = await r.json();
              const ev = j?.quoteSummary?.result?.[0]?.calendarEvents?.earnings?.earningsDate;
              if (Array.isArray(ev) && ev.length && Number.isFinite(ev[0]?.raw)) {
                earningsDate = Number(ev[0].raw);
              }
              earningsVerified = true;
              return { authFailed: false };
            }
          } catch (e) {}
        }
        return { authFailed: false };
      };

      const qsAttempt = await tryFetchQuoteSummary(auth);
      if (!earningsVerified && qsAttempt.authFailed) {
        auth = await getYahooAuth(hosts, true);
        await tryFetchQuoteSummary(auth);
      }

      if (!earningsVerified || earningsDate === null) {
        for (const h of hosts) {
          try {
            const crumbQs = auth && auth.crumb ? \`&crumb=\${encodeURIComponent(auth.crumb)}\` : "";
            const r = await fetch(\`https://\${h}/v7/finance/quote?symbols=\${encodeURIComponent(sym)}\${crumbQs}\`, {
              headers: {
                "User-Agent": YAHOO_UA,
                "Accept": "application/json",
                ...(auth && auth.cookie ? { "Cookie": auth.cookie } : {})
              }
            });
            if (r.ok) {
              const j = await r.json();
              const qRes = j?.quoteResponse?.result?.[0];
              if (qRes && typeof qRes === "object") {
                const ts = Number(qRes.earningsTimestampStart || qRes.earningsTimestamp || 0);
                if (Number.isFinite(ts) && ts > 0) {
                  earningsDate = ts;
                }
                earningsVerified = true;
              }
              break;
            }
          } catch (e) {}
        }
      }

      earningsStatus = (Number.isFinite(earningsDate) && earningsDate > 0)
        ? "ok"
        : (earningsVerified ? "none" : "unavailable");

      const newsBody = JSON.stringify({ ok: true, symbol: sym, news, earningsDate, earningsStatus });
      if (news.length || earningsStatus !== "unavailable") dataCacheSet(newsKey, newsBody, 600 * 1000);
      return new Response(newsBody, {
        headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=600" }
      });
    }

    const sym = (url.searchParams.get("symbol") || "").trim();
    const interval = url.searchParams.get("interval") || "1d";
    const range = url.searchParams.get("range") || "1y";
    if (!sym) return new Response(JSON.stringify({ error: "symbol gerekli" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
    const chartTtlSec = INTRADAY_INTERVALS.includes(interval) ? 20 : 60;
    const chartKey = "chart|" + sym + "|" + interval + "|" + range;
    const chartHit = dataCacheGet(chartKey);
    if (chartHit) return cachedJsonResponse(chartHit, cors, 20);

    for (const h of hosts) {
      try {
        const r = await fetch(\`https://\${h}/v8/finance/chart/\${encodeURIComponent(sym)}?interval=\${encodeURIComponent(interval)}&range=\${encodeURIComponent(range)}\`, {
          headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
        });
        if (r.ok) {
          const text = await r.text();
          dataCacheSet(chartKey, text, chartTtlSec * 1000);
          return new Response(text, { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=20" } });
        }
      } catch (e) {}
    }
    return new Response(JSON.stringify({ error: "Yahoo Finance erisilemedi" }), { status: 502, headers: { ...cors, "Content-Type": "application/json" } });
  }
};`;

const mtfCache = new Map();
const benchCache = new Map();
const macroCache = new Map();
const fundingCache = new Map();
const newsCache = new Map();
const symbolMetaCache = new Map();
let fngCache = { ts: 0, data: null };

const CURRENCY_SIGNS = {
    USD: '$',
    TRY: '₺',
    EUR: '€',
    GBP: '£',
    GBp: '£',
    JPY: '¥',
    CHF: 'CHF',
    CAD: 'C$',
    AUD: 'A$',
    HKD: 'HK$',
    USDT: '₮',
    USDC: '$',
    FDUSD: '$',
    BUSD: '$',
    BTC: '₿',
    ETH: 'Ξ'
};

const EXCHANGE_NORMALIZE = {
    IST: 'BIST',
    ISTANBUL: 'BIST',
    NMS: 'NASDAQ',
    NGM: 'NASDAQ',
    NCM: 'NASDAQ',
    NASDAQGS: 'NASDAQ',
    NASDAQGM: 'NASDAQ',
    NASDAQCM: 'NASDAQ',
    NYQ: 'NYSE',
    PCX: 'NYSE Arca',
    ASE: 'NYSE',
    CMX: 'COMEX',
    NYM: 'NYMEX',
    CBT: 'CBOT',
    CME: 'CME',
    CCY: 'FOREX',
    CCC: 'Kripto',
    GER: 'XETRA',
    PAR: 'Euronext',
    LSE: 'Londra',
    JPX: 'Tokyo'
};

const INSTRUMENT_TYPE_TR = {
    EQUITY: 'Hisse',
    ETF: 'ETF',
    INDEX: 'Endeks',
    FUTURE: 'Vadeli',
    CRYPTOCURRENCY: 'Kripto',
    CURRENCY: 'Döviz',
    MUTUALFUND: 'Fon'
};

export function getCurrencySign(code) {
    const c = String(code || '').trim();
    return CURRENCY_SIGNS[c] || CURRENCY_SIGNS[c.toUpperCase()] || c || '';
}

export function extractYahooMeta(json, fallbackSym = '') {
    const res = json && json.chart && json.chart.result && json.chart.result[0];
    const m = res && res.meta;
    if (!m || typeof m !== 'object') return null;
    const rawEx = String(m.fullExchangeName || m.exchangeName || '').trim();
    const normEx = EXCHANGE_NORMALIZE[rawEx.toUpperCase()] || EXCHANGE_NORMALIZE[String(m.exchangeName || '').toUpperCase()] || rawEx;
    const rawCur = String(m.currency || '').trim();
    const cur = rawCur === 'GBp' ? 'GBP' : rawCur.toUpperCase();
    const rawType = String(m.instrumentType || '').toUpperCase();
    return {
        symbol: String(m.symbol || fallbackSym || '').toUpperCase(),
        name: String(m.longName || m.shortName || '').trim(),
        currency: cur || '',
        currencySign: getCurrencySign(cur),
        exchange: normEx,
        typeLabel: INSTRUMENT_TYPE_TR[rawType] || '',
        high52w: Number.isFinite(Number(m.fiftyTwoWeekHigh)) ? Number(m.fiftyTwoWeekHigh) : null,
        low52w: Number.isFinite(Number(m.fiftyTwoWeekLow)) ? Number(m.fiftyTwoWeekLow) : null
    };
}

export function getCachedSymbolMeta(sym) {
    const clean = String(sym || '').toUpperCase().trim();
    return symbolMetaCache.get(clean) || null;
}

/**
 * Canlı Yahoo metaverisi, yerel popüler sözlük ve akıllı kural yedeklerini birleştirerek
 * herhangi bir sembol için ad, para birimi, borsa ve tür bilgisi döndürür.
 */
export function resolveSymbolInfo(sym, source = 'auto', localSymbols = [], assetSpec = null) {
    const clean = String(sym || '').toUpperCase().trim();
    const live = symbolMetaCache.get(clean) || null;
    const local = Array.isArray(localSymbols)
        ? localSymbols.find(x => x && String(x.symbol || '').toUpperCase() === clean) || null
        : null;

    let currency = (live && live.currency) || '';
    let exchange = (live && live.exchange) || (local && local.exch) || '';
    let typeLabel = (live && live.typeLabel) || '';
    let name = (local && local.name) || (live && live.name) || '';

    // Yahoo'dan daha açıklayıcı uzun şirket adı geldiyse (yerel sözlükte yoksa) onu kullan
    if (!name && live && live.name) name = live.name;

    if (source === 'CSV') {
        return {
            symbol: clean,
            name: name || 'Yerel CSV Dosyası',
            currency: currency || '',
            currencySign: getCurrencySign(currency),
            exchange: 'CSV',
            typeLabel: 'Özel Veri',
            high52w: null,
            low52w: null
        };
    }

    const cryptoLike = source === 'binance' || isCrypto(clean);
    if (cryptoLike) {
        const qMatch = clean.match(/(USDT|USDC|FDUSD|BUSD|TRY|BTC|ETH)$/);
        const quote = qMatch ? qMatch[1] : 'USDT';
        const base = qMatch ? clean.slice(0, -quote.length) : clean;
        if (!currency) currency = quote;
        if (!exchange) exchange = 'Binance';
        if (!typeLabel) typeLabel = 'Kripto';
        if (!name && base) name = `${base} / ${quote}`;
    } else if (clean.endsWith('.IS')) {
        if (!currency) currency = 'TRY';
        if (!exchange) exchange = 'BIST';
        if (!typeLabel) typeLabel = clean.startsWith('XU') || clean.startsWith('X') && clean.length >= 7 ? 'Endeks' : 'Hisse';
    } else if (clean.endsWith('=X')) {
        const pair = clean.replace(/=X$/, '');
        if (!currency) currency = pair.length === 6 ? pair.slice(3) : pair;
        if (!exchange) exchange = 'FOREX';
        if (!typeLabel) typeLabel = 'Döviz';
    } else if (clean.endsWith('=F')) {
        if (!currency) currency = 'USD';
        if (!exchange) exchange = 'Vadeli';
        if (!typeLabel) typeLabel = 'Emtia';
    } else if (clean.startsWith('^')) {
        if (!currency) currency = clean === '^TNX' ? '%' : 'USD';
        if (!exchange) exchange = 'Endeks';
        if (!typeLabel) typeLabel = clean === '^TNX' ? 'Faiz' : 'Endeks';
    } else {
        // Avrupa/Asya borsa uzantıları için para birimi yedeği
        const suffixMap = {
            '.DE': { c: 'EUR', e: 'XETRA' },
            '.PA': { c: 'EUR', e: 'Euronext' },
            '.AS': { c: 'EUR', e: 'Euronext' },
            '.MI': { c: 'EUR', e: 'Borsa Italiana' },
            '.MC': { c: 'EUR', e: 'Madrid' },
            '.HE': { c: 'EUR', e: 'Helsinki' },
            '.BR': { c: 'EUR', e: 'Brüksel' },
            '.CO': { c: 'DKK', e: 'Kopenhag' },
            '.L':  { c: 'GBP', e: 'Londra' },
            '.SW': { c: 'CHF', e: 'SIX' },
            '.T':  { c: 'JPY', e: 'Tokyo' },
            '.HK': { c: 'HKD', e: 'Hong Kong' },
            '.TO': { c: 'CAD', e: 'Toronto' },
            '.AX': { c: 'AUD', e: 'ASX' }
        };
        const dotIdx = clean.lastIndexOf('.');
        const sfx = dotIdx > 0 ? clean.slice(dotIdx) : '';
        if (sfx && suffixMap[sfx]) {
            if (!currency) currency = suffixMap[sfx].c;
            if (!exchange) exchange = suffixMap[sfx].e;
        } else {
            if (!currency) currency = 'USD';
            if (!exchange) exchange = 'ABD';
        }
        if (!typeLabel) typeLabel = (local && local.cat) || (assetSpec && assetSpec.labelTr) || 'Hisse';
    }

    if (!typeLabel && assetSpec && assetSpec.labelTr) typeLabel = assetSpec.labelTr;

    return {
        symbol: clean,
        name: name || clean,
        currency,
        currencySign: getCurrencySign(currency),
        exchange,
        typeLabel,
        high52w: live ? live.high52w : null,
        low52w: live ? live.low52w : null
    };
}

export function isCrypto(sym) {
    const s = (sym || '').toUpperCase().trim();
    if (s.includes('.') || s.includes('=') || s.startsWith('^')) return false;
    return /(USDT|USDC|BUSD|FDUSD|BTC|ETH|TRY)$/.test(s) && s.length >= 5;
}

export function resolveSource(sym, sourceMode = 'auto') {
    if (sourceMode === 'binance') return 'binance';
    if (sourceMode === 'yahoo') return 'yahoo';
    return isCrypto(sym) ? 'binance' : 'yahoo';
}

export function getUpperTf(tf) {
    return { '15m': '1h', '1h': '4h', '4h': '1d', '1d': '1w', '1w': '1w' }[tf] || '1w';
}

const GOLD_BENCH_SELF = new Set([
    'GC=F', 'GLD', 'IAU', 'SGOL', 'XAUUSD=X', 'XAUUSD', 'PAXGUSDT', 'XAUTUSDT'
]);
const PRECIOUS_METALS_VS_GOLD = new Set([
    'SI=F', 'SLV', 'PL=F', 'PA=F', 'PPLT', 'PALL', 'XAGUSD=X', 'XAGUSD'
]);
const US_EQUITY_FUTURES = new Set(['ES=F', 'NQ=F', 'YM=F', 'RTY=F']);
const US_EQUITY_SELF = new Set(['SPY', '^GSPC']);
const EURO_EQUITY_SELF = new Set(['^STOXX50E', '^GDAXI', '^FTSE', '^FCHI', 'FEZ', 'VGK']);
const EURO_SUFFIXES = new Set(['.DE', '.PA', '.AS', '.MI', '.MC', '.HE', '.BR', '.CO', '.SW', '.L']);
const MACRO_EXEMPT = new Set(['DX-Y.NYB', 'DXY', '^VIX', '^TNX', '^TYX', '^IRX', '^FVX', 'TLT', 'IEF', 'SHY', 'HYG', 'LQD']);
const COMMODITY_ETFS = new Set([
    'USO', 'BNO', 'UNG', 'CPER', 'DBC', 'GSG', 'WEAT', 'CORN', 'DBA', 'DBO'
]);

export function getBenchmarkSpec(sym) {
    const s = (sym || '').toUpperCase().trim();
    if (GOLD_BENCH_SELF.has(s)) {
        return { symbol: s, src: isCrypto(s) ? 'binance' : 'yahoo', market: 'Değerli Metal Lideri', isSelf: true, exempt: false };
    }
    if (PRECIOUS_METALS_VS_GOLD.has(s)) {
        return { symbol: 'GC=F', src: 'yahoo', market: 'Değerli Metal Lideri', isSelf: false, exempt: false };
    }
    if (MACRO_EXEMPT.has(s)) {
        return { symbol: null, src: null, market: 'Makro Gösterge', isSelf: false, exempt: true };
    }
    if (s.endsWith('=X')) {
        return { symbol: null, src: null, market: 'Bağımsız Döviz', isSelf: false, exempt: true };
    }
    if ((s.endsWith('=F') && !US_EQUITY_FUTURES.has(s)) || COMMODITY_ETFS.has(s)) {
        return { symbol: null, src: null, market: 'Bağımsız Emtia', isSelf: false, exempt: true };
    }
    if (isCrypto(s)) {
        return { symbol: 'BTCUSDT', src: 'binance', market: 'Kripto Lideri', isSelf: s === 'BTCUSDT', exempt: false };
    }
    if (s.endsWith('.IS')) {
        return { symbol: 'XU100.IS', src: 'yahoo', market: 'BIST Lideri', isSelf: s === 'XU100.IS', exempt: false };
    }
    if (EURO_EQUITY_SELF.has(s)) {
        return { symbol: s, src: 'yahoo', market: 'Avrupa Lideri', isSelf: true, exempt: false };
    }
    const dotIdx = s.lastIndexOf('.');
    const sfx = dotIdx > 0 ? s.slice(dotIdx) : '';
    if (sfx && EURO_SUFFIXES.has(sfx)) {
        return { symbol: '^STOXX50E', src: 'yahoo', market: 'Avrupa Lideri', isSelf: false, exempt: false };
    }
    if (US_EQUITY_SELF.has(s)) {
        return { symbol: s, src: 'yahoo', market: 'ABD / Global Lider', isSelf: true, exempt: false };
    }
    return { symbol: 'SPY', src: 'yahoo', market: 'ABD / Global Lider', isSelf: false, exempt: false };
}

export async function fetchWithTimeout(url, ms = 8000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
        return await fetch(url, { signal: ctrl.signal });
    } finally {
        clearTimeout(t);
    }
}

const _etFormatter = (typeof Intl !== 'undefined' && Intl.DateTimeFormat)
    ? new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    })
    : null;

function isUsEquityYahooSymbol(sym) {
    const s = String(sym || '').toUpperCase().trim();
    if (!s) return false;
    if (s.endsWith('.IS') || s.endsWith('USDT') || s.includes('=F') || s.includes('=X')) return false;
    return true;
}

function getEtSessionBucket(epochSec) {
    const d = new Date(epochSec * 1000);
    if (_etFormatter) {
        const parts = _etFormatter.formatToParts(d);
        let y = '', m = '', day = '', hh = 0, mm = 0;
        for (const p of parts) {
            if (p.type === 'year') y = p.value;
            else if (p.type === 'month') m = p.value;
            else if (p.type === 'day') day = p.value;
            else if (p.type === 'hour') hh = Number(p.value) % 24;
            else if (p.type === 'minute') mm = Number(p.value);
        }
        const minsEt = hh * 60 + mm;
        // ABD normal seansı: 09:30-16:00 ET -> 2 temiz blok:
        // Blok 0: 09:30-13:30 ET (4 saatlik mum: 09:30, 10:30, 11:30, 12:30)
        // Blok 1: 13:30-16:00 ET (3 saatlik mum: 13:30, 14:30, 15:30)
        const block = minsEt < (13 * 60 + 30) ? 0 : 1;
        return {
            key: `${y}-${m}-${day}_${block}`,
            block,
            expectedCount: block === 0 ? 4 : 3
        };
    }
    // Fallback (UTC-5 yaklaşımı)
    const etMs = (epochSec - 5 * 3600) * 1000;
    const ed = new Date(etMs);
    const ymd = ed.toISOString().slice(0, 10);
    const minsEt = ed.getUTCHours() * 60 + ed.getUTCMinutes();
    const block = minsEt < (13 * 60 + 30) ? 0 : 1;
    return {
        key: `${ymd}_${block}`,
        block,
        expectedCount: block === 0 ? 4 : 3
    };
}

/**
 * 1 saatlik (60m) mumları üst zaman dilimine (4H vb.) birleştirir.
 * - ABD hisseleri/ETF'leri (.IS, USDT, =F, =X dışındaki Yahoo sembolleri) için 4H birleştirme,
 *   DST uyumlu ABD normal seansına (09:30–16:00 ET, gün başına 2 temiz blok) hizalanır;
 *   kapanmış ikinci seans bloğuna (3 saatlik bar: 13:30, 14:30, 15:30) yanlışlıkla isPartial basılmaz.
 * - Diğer piyasalar (veya sembol verilmediğinde) UTC 4s blok sınırı korunur.
 */
export function resampleBars(bars, groupN = 4, opts = {}) {
    if (!Array.isArray(bars) || !bars.length) return [];
    const nGroup = Math.max(1, Math.round(Number(groupN) || 1));
    if (nGroup === 1) return bars.map(b => ({ ...b }));

    const symbol = opts && typeof opts === 'object' ? (opts.symbol || '') : '';
    const useUsSession = nGroup === 4 && (
        opts?.usSession === true ||
        (opts?.usSession !== false && isUsEquityYahooSymbol(symbol))
    );

    if (useUsSession) {
        const byBucket = new Map();
        for (let i = 0; i < bars.length; i++) {
            const b = bars[i];
            if (!b || !Number.isFinite(b.time)) continue;
            const info = getEtSessionBucket(b.time);
            const existing = byBucket.get(info.key);
            if (!existing) {
                byBucket.set(info.key, {
                    time: b.time,
                    open: b.open,
                    high: b.high,
                    low: b.low,
                    close: b.close,
                    volume: Number(b.volume) || 0,
                    _count: 1,
                    _expectedCount: info.expectedCount
                });
            } else {
                if (b.time < existing.time) {
                    existing.time = b.time;
                    existing.open = b.open;
                }
                if (b.high > existing.high) existing.high = b.high;
                if (b.low < existing.low) existing.low = b.low;
                existing.close = b.close;
                existing.volume += Number(b.volume) || 0;
                existing._count++;
            }
        }
        const sorted = Array.from(byBucket.values()).sort((a, b) => a.time - b.time);
        return sorted.map((item, idx) => {
            const { _count, _expectedCount, ...bar } = item;
            if (idx === sorted.length - 1 && _count < _expectedCount) {
                bar.isPartial = true;
            }
            return bar;
        });
    }

    const bucketSec = nGroup * 3600;
    const byBucket = new Map();

    for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        if (!b || !Number.isFinite(b.time)) continue;
        const bucket = Math.floor(b.time / bucketSec) * bucketSec;
        const existing = byBucket.get(bucket);
        if (!existing) {
            byBucket.set(bucket, {
                time: bucket,
                open: b.open,
                high: b.high,
                low: b.low,
                close: b.close,
                volume: Number(b.volume) || 0,
                _count: 1
            });
        } else {
            if (b.high > existing.high) existing.high = b.high;
            if (b.low < existing.low) existing.low = b.low;
            existing.close = b.close;
            existing.volume += Number(b.volume) || 0;
            existing._count++;
        }
    }

    const sorted = Array.from(byBucket.values()).sort((a, b) => a.time - b.time);
    return sorted.map((item, idx) => {
        const { _count, ...bar } = item;
        if (idx === sorted.length - 1 && _count < nGroup) {
            bar.isPartial = true;
        }
        return bar;
    });
}

export const MAX_HISTORY_BARS = 1000;

export function parseYahooJson(json, maxBars = MAX_HISTORY_BARS, opts = {}) {
    const res = json && json.chart && json.chart.result && json.chart.result[0];
    if (!res || !Array.isArray(res.timestamp)) {
        throw new Error('Yahoo yanıtı geçersiz veya sembol bulunamadı.');
    }
    const q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
    const adjArr = res.indicators && res.indicators.adjclose && res.indicators.adjclose[0] && res.indicators.adjclose[0].adjclose;
    const gran = String(res.meta?.dataGranularity || opts?.tf || '').toLowerCase();
    const ts = res.timestamp;

    let isDailyOrWeekly = gran === '1d' || gran === '1wk' || gran === '1w';
    if (!gran && Array.isArray(adjArr) && ts.length >= 3) {
        const diffs = [];
        for (let i = 1; i < Math.min(ts.length, 25); i++) {
            const d = Number(ts[i]) - Number(ts[i - 1]);
            if (Number.isFinite(d) && d > 0) diffs.push(d);
        }
        diffs.sort((a, b) => a - b);
        const med = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 0;
        if (med >= 72000) isDailyOrWeekly = true;
    }

    const clean = [];
    const seen = new Set();
    for (let i = 0; i < ts.length; i++) {
        const t = Number(ts[i]);
        let o = Number(q.open && q.open[i]);
        let h = Number(q.high && q.high[i]);
        let l = Number(q.low && q.low[i]);
        let c = Number(q.close && q.close[i]);
        const v = Number(q.volume && q.volume[i]) || 0;
        if (!Number.isFinite(t) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
        if (o <= 0 || h <= 0 || l <= 0 || c <= 0 || seen.has(t)) continue;

        if (isDailyOrWeekly && Array.isArray(adjArr)) {
            const adjC = Number(adjArr[i]);
            if (Number.isFinite(adjC) && adjC > 0) {
                const ratio = adjC / c;
                if (Number.isFinite(ratio) && ratio >= 0.05 && ratio <= 20) {
                    o *= ratio;
                    h *= ratio;
                    l *= ratio;
                    c = adjC;
                }
            }
        }

        seen.add(t);
        clean.push({ time: t, open: o, high: h, low: l, close: c, volume: v });
    }
    clean.sort((a, b) => a.time - b.time);
    if (clean.length < 20) throw new Error('Yetersiz mum verisi.');
    return clean.slice(-maxBars);
}

export async function fetchYahooBars(sym, tf, workerUrl, customRange) {
    if (!workerUrl) {
        throw new Error('BIST/ABD hisseleri için önce sağ üstten Cloudflare Worker adresinizi kaydedin.');
    }
    const map = {
        '15m': { interval: '15m', range: '60d' },
        '1h':  { interval: '60m', range: '1y' },
        '4h':  { interval: '60m', range: '2y' },
        '1d':  { interval: '1d',  range: '5y' },
        '1w':  { interval: '1wk', range: '20y' }
    }[tf] || { interval: '1d', range: '5y' };
    const base = workerUrl.replace(/\/+$/, '');
    const url = `${base}/?symbol=${encodeURIComponent(sym)}&interval=${map.interval}&range=${customRange || map.range}`;
    const r = await fetchWithTimeout(url, 10000);
    if (!r.ok) throw new Error(`Worker HTTP ${r.status}`);
    const json = await r.json();
    const meta = extractYahooMeta(json, sym);
    if (meta && meta.symbol) {
        symbolMetaCache.set(String(sym || '').toUpperCase().trim(), meta);
    }
    const rawLimit = tf === '4h' ? MAX_HISTORY_BARS * 4 : MAX_HISTORY_BARS;
    let bars = parseYahooJson(json, rawLimit, { tf });
    if (tf === '4h') bars = resampleBars(bars, 4, { symbol: sym });
    return bars.slice(-MAX_HISTORY_BARS);
}

export async function fetchBinanceBars(sym, tf, workerUrl = '') {
    const interval = { '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1d', '1w': '1w' }[tf] || '1d';
    const hosts = [
        'https://data-api.binance.vision',
        'https://api.binance.com',
        'https://api1.binance.com',
        'https://api3.binance.com'
    ];
    let lastErr = '';
    for (const host of hosts) {
        try {
            const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${interval}&limit=${MAX_HISTORY_BARS}`;
            const r = await fetchWithTimeout(url, 8000);
            if (!r.ok) { lastErr = `HTTP ${r.status}`; continue; }
            const raw = await r.json();
            if (!Array.isArray(raw) || raw.length < 20) { lastErr = 'Yetersiz mum verisi.'; continue; }
            const bars = raw.map(k => ({
                time: Math.floor(Number(k[0]) / 1000),
                open: Number(k[1]),
                high: Number(k[2]),
                low: Number(k[3]),
                close: Number(k[4]),
                volume: Number(k[5]) || 0
            })).filter(b => Number.isFinite(b.time) && Number.isFinite(b.close) && b.close > 0);
            if (bars.length >= 20) return bars;
        } catch (e) {
            lastErr = (e && e.message) || 'Ağ hatası';
        }
    }
    // Worker yedeği (BTCUSDT -> BTC-USD)
    if (workerUrl && sym.endsWith('USDT')) {
        const ySym = sym.replace(/USDT$/, '-USD');
        try {
            return await fetchYahooBars(ySym, tf, workerUrl);
        } catch (e) {}
    }
    throw new Error(`Binance verisi alınamadı (${lastErr}).`);
}

export async function fetchBars(src, sym, tf, workerUrl = '') {
    return src === 'binance' ? fetchBinanceBars(sym, tf, workerUrl) : fetchYahooBars(sym, tf, workerUrl);
}

export async function fetchMtfCached(src, sym, upperTf, workerUrl = '') {
    const k = `${src}:${sym}:${upperTf}`;
    const c = mtfCache.get(k);
    if (c && Date.now() - c.ts < MTF_CACHE_TTL) return c.bars;
    const bars = await fetchBars(src, sym, upperTf, workerUrl);
    mtfCache.set(k, { ts: Date.now(), bars });
    return bars;
}

export async function fetchBenchmarkCached(spec, tf, workerUrl = '') {
    if (!spec || spec.exempt || !spec.symbol) return null;
    const k = `${spec.src}:${spec.symbol}:${tf}`;
    const c = benchCache.get(k);
    if (c && Date.now() - c.ts < MTF_CACHE_TTL) return c.bars;
    const bars = await fetchBars(spec.src, spec.symbol, tf, workerUrl);
    benchCache.set(k, { ts: Date.now(), bars });
    return bars;
}

export function parseCsvText(csvText, maxBars = MAX_HISTORY_BARS) {
    const lines = String(csvText || '').trim().split(/\r?\n/);
    const bars = [];
    const seen = new Set();
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const cols = line.split(/[;,]/).map(s => s.trim());
        if (cols.length < 5) continue;
        // Başlık satırını atla
        const rawTs = cols[0];
        const o = Number(cols[1]);
        const h = Number(cols[2]);
        const l = Number(cols[3]);
        const c = Number(cols[4]);
        const v = Number(cols[5]) || 0;
        if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || c <= 0) continue;
        const numTs = Number(rawTs);
        const ts = Number.isFinite(numTs) && rawTs !== ''
            ? (numTs > 1e12 ? Math.floor(numTs / 1000) : Math.floor(numTs))
            : Math.floor(Date.parse(rawTs) / 1000);
        if (!Number.isFinite(ts) || seen.has(ts)) continue;
        seen.add(ts);
        bars.push({ time: ts, open: o, high: h, low: l, close: c, volume: v });
    }
    bars.sort((a, b) => a.time - b.time);
    if (bars.length < 25) {
        throw new Error('CSV içinde en az 25 geçerli OHLC satırı bulunmalıdır.');
    }
    if (Number.isFinite(maxBars) && maxBars > 0) {
        return bars.slice(-maxBars);
    }
    return bars;
}

// =====================================================================
// DIŞ ETKİ VERİ SERVİSLERİ (TARAYICI-DOĞRUDAN + WORKER + ÖNBELLEK)
// =====================================================================

export async function fetchCryptoFearGreedCached() {
    if (fngCache.data && Date.now() - fngCache.ts < 30 * 60 * 1000) {
        return fngCache.data;
    }
    try {
        const r = await fetchWithTimeout('https://api.alternative.me/fng/?limit=1', 6000);
        if (!r.ok) return fngCache.data;
        const j = await r.json();
        const item = j && Array.isArray(j.data) && j.data[0];
        if (!item) return fngCache.data;
        const val = Number(item.value);
        if (!Number.isFinite(val)) return fngCache.data;
        const data = {
            value: val,
            classification: String(item.value_classification || ''),
            timestamp: Number(item.timestamp) || 0
        };
        fngCache = { ts: Date.now(), data };
        return data;
    } catch (e) {
        return fngCache.data;
    }
}

export async function fetchBinanceFundingCached(sym) {
    const clean = String(sym || '').toUpperCase().trim();
    if (!/(USDT|USDC)$/.test(clean)) return null;
    const c = fundingCache.get(clean);
    if (c && Date.now() - c.ts < 5 * 60 * 1000) return c.data;
    try {
        const r = await fetchWithTimeout(
            `https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${encodeURIComponent(clean)}`,
            5000
        );
        if (!r.ok) {
            fundingCache.set(clean, { ts: Date.now(), data: null });
            return null;
        }
        const j = await r.json();
        const rawRate = Number(j && j.lastFundingRate);
        if (!Number.isFinite(rawRate)) return null;
        const data = {
            symbol: clean,
            ratePct: rawRate * 100,
            nextFundingTime: Number(j.nextFundingTime) || 0
        };
        fundingCache.set(clean, { ts: Date.now(), data });
        return data;
    } catch (e) {
        return null;
    }
}

export async function fetchCryptoNewsCached(baseCoin = 'BTC', workerUrl = '') {
    const coin = String(baseCoin || 'BTC').toUpperCase().trim();
    if (!workerUrl) {
        return { status: 'no_worker', headlines: [], earningsDaysAway: null, earningsStatus: 'unavailable' };
    }
    return fetchWorkerNewsCached(`${coin}-USD`, workerUrl);
}

export async function fetchWorkerNewsCached(sym, workerUrl = '') {
    const clean = String(sym || '').toUpperCase().trim();
    if (!workerUrl) {
        return { status: 'no_worker', headlines: [], earningsDaysAway: null, earningsStatus: 'unavailable' };
    }
    const key = `worker:${clean}`;
    const c = newsCache.get(key);
    if (c && Date.now() - c.ts < MTF_CACHE_TTL) return c.data;

    const base = workerUrl.replace(/\/+$/, '');
    try {
        const r = await fetchWithTimeout(`${base}/news?symbol=${encodeURIComponent(clean)}`, 8000);
        if (!r.ok) {
            return { status: 'worker_upgrade_needed', headlines: [], earningsDaysAway: null, earningsStatus: 'unavailable' };
        }
        const j = await r.json();
        if (!j || j.ok !== true) {
            return { status: 'worker_upgrade_needed', headlines: [], earningsDaysAway: null, earningsStatus: 'unavailable' };
        }
        const headlines = Array.isArray(j.news)
            ? j.news.slice(0, 8).map(n => ({
                title: String(n.title || '').trim(),
                publisher: String(n.publisher || 'Yahoo Finance'),
                url: String(n.url || ''),
                publishedAt: Number(n.publishedAt) || 0
            })).filter(h => h.title)
            : [];

        let earningsDaysAway = null;
        const hasEarningsTs = Number.isFinite(j.earningsDate) && j.earningsDate > 0;
        if (hasEarningsTs) {
            const diffDays = Math.ceil((j.earningsDate * 1000 - Date.now()) / 86400000);
            if (diffDays >= 0 && diffDays <= 30) {
                earningsDaysAway = diffDays;
            }
        }

        const rawStatus = typeof j.earningsStatus === 'string' ? j.earningsStatus : null;
        const earningsStatus = (rawStatus === 'ok' || rawStatus === 'none' || rawStatus === 'unavailable')
            ? rawStatus
            : (hasEarningsTs ? 'ok' : 'unavailable');

        const data = {
            status: headlines.length ? 'ok' : 'empty',
            headlines,
            earningsDaysAway,
            earningsStatus
        };
        newsCache.set(key, { ts: Date.now(), data });
        return data;
    } catch (e) {
        return { status: 'worker_upgrade_needed', headlines: [], earningsDaysAway: null, earningsStatus: 'unavailable' };
    }
}

export async function fetchMacroSnapshotCached(macroSpecs = [], workerUrl = '') {
    if (!Array.isArray(macroSpecs) || !macroSpecs.length || !workerUrl) {
        return {};
    }
    const result = {};
    await Promise.all(macroSpecs.map(async spec => {
        const k = `macro:${spec.symbol}`;
        const cached = macroCache.get(k);
        if (cached && Date.now() - cached.ts < MTF_CACHE_TTL) {
            if (cached.summary) result[spec.key] = cached.summary;
            return;
        }
        try {
            const bars = await fetchYahooBars(spec.symbol, '1d', workerUrl, '3mo');
            const summary = summarizeMacroBars(bars, spec.key, spec.label);
            macroCache.set(k, { ts: Date.now(), summary });
            if (summary) result[spec.key] = summary;
        } catch (e) {
            macroCache.set(k, { ts: Date.now(), summary: null });
        }
    }));
    return result;
}

