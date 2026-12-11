// Worker istemcisi: Yahoo chart/spark/search verisini kullanıcının Worker'ı üzerinden çeker.
import { DataError } from './errors.js?v=20261211a10';
import { parseChart, parseSearch, parseSpark, parseSparkSeries } from './yahoo.js?v=20261211a10';

export const WORKER_URL_KEY = 'fa_worker_url_v1';
const SPARK_CHUNK = 20;

/** Kullanıcı girdisini doğrular: yalnızca https, kimlik bilgisi yok, sondaki '/' atılır. */
export function parseWorkerUrl(text) {
    if (typeof text !== 'string' || !text.trim()) return null;
    let u;
    try { u = new URL(text.trim()); } catch { return null; }
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    return (u.origin + u.pathname).replace(/\/+$/, '');
}

export function createWorkerClient({ getUrl, fetchFn = (...a) => fetch(...a), timeoutMs = 10000 }) {
    async function request(path, signal) {
        const base = getUrl();
        if (!base) throw new DataError('worker-yok', "Worker ayarlanmadı");
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        const onAbort = () => ctrl.abort();
        signal?.addEventListener('abort', onAbort);
        let res;
        try {
            res = await fetchFn(base + path, { signal: ctrl.signal });
        } catch {
            throw new DataError('ag', 'Worker\'a ulaşılamadı');
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
        }
        if (res.status === 404) throw new DataError('bulunamadi', 'Sembol bulunamadı');
        if (!res.ok) throw new DataError('http', `Worker yanıtı ${res.status}`);
        try { return await res.json(); } catch { throw new DataError('http', 'Worker yanıtı okunamadı'); }
    }

    // 20'lik parçalar paralel; başarısız parça diğerlerini bozmaz, hepsi düşerse ilk hata.
    async function sparkChunks(yahooSyms, extra, parse) {
        if (!yahooSyms.length) return {};
        const chunks = [];
        for (let i = 0; i < yahooSyms.length; i += SPARK_CHUNK) chunks.push(yahooSyms.slice(i, i + SPARK_CHUNK));
        const results = await Promise.allSettled(chunks.map(c => request(`/spark?symbols=${c.map(encodeURIComponent).join(',')}${extra}`)));
        const ok = results.filter(r => r.status === 'fulfilled');
        if (!ok.length) throw results[0].reason;
        return Object.assign({}, ...ok.map(r => parse(r.value)));
    }

    return {
        async chart(yahooSym, interval, range, signal) {
            const q = `symbol=${encodeURIComponent(yahooSym)}&interval=${interval}&range=${range}`;
            return parseChart(await request(`/chart?${q}`, signal), interval);
        },
        spark(yahooSyms) {
            return sparkChunks(yahooSyms, '', parseSpark);
        },
        /** Günlük kapanış serileri (range: '1mo' | '3mo'). */
        sparkSeries(yahooSyms, range) {
            return sparkChunks(yahooSyms, `&range=${range}`, parseSparkSeries);
        },
        async search(q, signal) {
            return parseSearch(await request(`/search?q=${encodeURIComponent(q)}`, signal));
        },
        health() {
            return request('/health');
        }
    };
}
