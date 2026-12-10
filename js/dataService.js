// =====================================================================
// VERİ SERVİSİ (BINANCE ÇOKLU UÇ NOKTA + CLOUDFLARE WORKER / YAHOO + CSV + ÖNBELLEK)
// =====================================================================

import { summarizeMacroBars } from './impactEngine.js?v=20261210a2';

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
    const cors = {
      "Access-Control-Allow-Origin": isOriginAllowed ? allowedOriginVal : "https://ilyasgunes1-star.github.io",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    // Veri uclari: baska sitelerin tarayicidan kullanmasini engelle.
    // Origin basligi olmayan istekler (adres cubugu, sunucu) izinli; tarayici
    // capraz kaynakli isteklerde Origin'i her zaman gonderir.
    if (reqOrigin && !isOriginAllowed) {
      return new Response(JSON.stringify({ ok: false, error: "Yetkisiz kaynak (Origin engellendi)." }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }
    const hosts = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];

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

/**
 * V5: Endeks (benchmark) önbellek süresi grafiğin mum süresine bağlı: mumun üçte birinden uzun tutulmaz
 * (15m grafikte 5 dk), en fazla MTF önbellek süresi. Böylece endeksin son mumu sembolden geride kalmaz.
 */
export function benchCacheTtlMs(tf) {
    const sec = TF_SECONDS[tf];
    if (!Number.isFinite(sec) || sec <= 0) return MTF_CACHE_TTL;
    return Math.min(MTF_CACHE_TTL, Math.max(60000, Math.round(sec * 1000 / 3)));
}

export async function fetchBenchmarkCached(spec, tf, workerUrl = '') {
    if (!spec || spec.exempt || !spec.symbol) return null;
    const k = `${spec.src}:${spec.symbol}:${tf}`;
    const c = benchCache.get(k);
    if (c && Date.now() - c.ts < benchCacheTtlMs(tf)) return c.bars;
    const bars = await fetchBars(spec.src, spec.symbol, tf, workerUrl);
    benchCache.set(k, { ts: Date.now(), bars });
    return bars;
}

// CSV hücresindeki sayıyı okur. Türkçe biçim (";" ayırıcılı dosyada "1.234,56") ondalık virgülle çözülür (V1).
function parseCsvNumber(raw, decimalComma) {
    let str = String(raw == null ? '' : raw).trim().replace(/\s+/g, '');
    if (!str) return NaN;
    if (decimalComma && str.includes(',')) {
        str = str.replace(/\./g, '').replace(',', '.');
    } else if (decimalComma && /^\d{1,3}(\.\d{3})+$/.test(str)) {
        // Yalnız binlik noktalı tam sayı (ör. hacim 1.500.000)
        str = str.replace(/\./g, '');
    }
    return Number(str);
}

// Zaman damgası: saniye/milisaniye sayısı, ISO tarih veya GG.AA.YYYY / GG/AA/YYYY [SS:DD[:ss]] (UTC)
function parseCsvTimestamp(rawTs) {
    const raw = String(rawTs || '').trim();
    if (!raw) return NaN;
    const numTs = Number(raw);
    if (Number.isFinite(numTs)) return numTs > 1e12 ? Math.floor(numTs / 1000) : Math.floor(numTs);
    const m = raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (m) {
        const [, d, mo, y, hh = '0', mi = '0', ss = '0'] = m;
        const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mi), Number(ss));
        const dt = new Date(ms);
        if (dt.getUTCDate() !== Number(d) || dt.getUTCMonth() !== Number(mo) - 1) return NaN;
        return Math.floor(ms / 1000);
    }
    return Math.floor(Date.parse(raw) / 1000);
}

export function parseCsvText(csvText, maxBars = MAX_HISTORY_BARS) {
    const lines = String(csvText || '').trim().split(/\r?\n/);
    const bars = [];
    const seen = new Set();
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        // Ayırıcı satırdan tespit edilir: ";" (Türkçe Excel) veya sekme varsa virgül ondalık işaretidir
        const sep = line.includes(';') ? ';' : (line.includes('\t') ? '\t' : ',');
        const decimalComma = sep !== ',';
        const cols = line.split(sep).map(x => x.trim());
        if (cols.length < 5) continue;
        // Başlık satırı sayı olmadığı için aşağıda elenir
        const o = parseCsvNumber(cols[1], decimalComma);
        const h = parseCsvNumber(cols[2], decimalComma);
        const l = parseCsvNumber(cols[3], decimalComma);
        const c = parseCsvNumber(cols[4], decimalComma);
        const v = parseCsvNumber(cols[5], decimalComma) || 0;
        if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || c <= 0) continue;
        // OHLC tutarlılığı: yüksek en büyük, düşük en küçük olmalı
        if (l <= 0 || h < Math.max(o, c) || l > Math.min(o, c)) continue;
        const ts = parseCsvTimestamp(cols[0]);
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

const EARNINGS_MAX_DAYS = 120;
const nyDateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

function ymdToDayNum(ymd) {
    const [y, m, d] = String(ymd).split('-').map(Number);
    return Date.UTC(y, m - 1, d) / 86400000;
}

/**
 * Bilançoya kalan takvim günü (ABD Doğu saatine göre), 0 = bugün (O1/O2).
 * - 0–120 gün döner (opsiyon vadesi 90 güne kadar kontrol edildiği için); daha uzak / geçmiş → null.
 * - Saati bilinen damga geçmişteyse (ör. bugün sabah açıklandı) null: IV çöküşü gerçekleşti.
 * - Yalnız tarih taşıyan damga (00:00 UTC) o takvim gününün bilançosu sayılır; saat bilinmediği için o gün boyunca 0.
 */
export function calcEarningsDaysAway(tsSec, nowMs = Date.now()) {
    const ts = Number(tsSec);
    if (!Number.isFinite(ts) || ts <= 0) return null;
    const dateOnly = ts % 86400 === 0;
    if (!dateOnly && ts * 1000 <= nowMs) return null;
    const eventDay = dateOnly ? ts / 86400 : ymdToDayNum(nyDateFmt.format(new Date(ts * 1000)));
    const today = ymdToDayNum(nyDateFmt.format(new Date(nowMs)));
    const diff = Math.round(eventDay - today);
    if (diff < 0 || diff > EARNINGS_MAX_DAYS) return null;
    return diff + 0;
}

const nyClockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const US_SESSION_CLOSE_MIN = 16 * 60;

function nyDayNum(sec) {
    return ymdToDayNum(nyDateFmt.format(new Date(sec * 1000)));
}

function nyMinutes(sec) {
    const [h, m] = nyClockFmt.format(new Date(sec * 1000)).split(':').map(Number);
    return h * 60 + m;
}

/**
 * Son mum hâlâ oluşuyor mu? (A2) ABD seansına göre: mum, seans kapanışında (16:00 ET) kapanır.
 * - 1d: mumun işlem günü bugün (New York) ve saat 16:00 ET'den önce. Yalnız tarih (00:00 UTC) damgası o günün mumu sayılır.
 * - 1w: mumun haftasının Cuma 16:00 ET'sinden önce.
 * - gün içi (4h, 1h, 15m): mum süresi dolmamış ve o günün 16:00 ET'sinden önce.
 * Yarım günler (13:00 kapanış) ve tatiller ayrıca bilinmez: o günlerde 13:00–16:00 arası mum canlı sayılabilir.
 */
export function isBarLive(barTimeSec, tf, nowSec = Date.now() / 1000) {
    const t = Number(barTimeSec);
    const now = Number(nowSec);
    if (!Number.isFinite(t) || !Number.isFinite(now) || now < t) return false;
    const key = tf === '1wk' ? '1w' : tf;
    const barDay = (key === '1d' || key === '1w') && t % 86400 === 0 ? t / 86400 : nyDayNum(t);
    const today = nyDayNum(now);
    const nowMin = nyMinutes(now);
    const beforeClose = nowMin < US_SESSION_CLOSE_MIN;
    if (key === '1d') return barDay === today && beforeClose;
    if (key === '1w') {
        const wd = (barDay + 4) % 7; // 0 = Pazar
        const friday = barDay + Math.max(0, 5 - wd);
        return today < friday || (today === friday && beforeClose);
    }
    const tfSec = TF_SECONDS[key];
    if (!tfSec) return (now - t) < 86400;
    return (now - t) < tfSec && barDay === today && beforeClose;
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

        const hasEarningsTs = Number.isFinite(j.earningsDate) && j.earningsDate > 0;
        const earningsDaysAway = hasEarningsTs ? calcEarningsDaysAway(j.earningsDate) : null;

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

