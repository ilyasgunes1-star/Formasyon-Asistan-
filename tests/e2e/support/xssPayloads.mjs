// XSS testleri için zararlı veri kaynakları (Worker yanıtlarının taklidi).
import { MARKET_END_SEC } from './app.mjs';
import { yahooChartSeries } from './fakeMarket.mjs';

export const HIT = 'window.__xss=(window.__xss||0)+1';
export const P = `"><img src=x onerror="${HIT}"><svg onload="${HIT}"></svg><script>${HIT}</script>'\`<b data-xss=1>`;
const JS_URL = `javascript:${HIT}`;

const json = body => ({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });

const AI_PAYLOAD = (() => {
    const list = [P, P];
    const obj = {
        decision: P, confidence: P, headline: P, summary: P, strengths: list, risks: list,
        hiddenOpportunities: list, blindSpots: list, alternativeScenario: P, actionPlan: P, newsNote: P,
        setupQuality: P, thesis: P, secondEye: list, entryTrigger: P, stance: P, eventRisk: P,
        newsNuance: P, macroTailwind: P, catalysts: list, riskLevel: P, killSwitch: true, killReason: P,
        objections: list, failureScenario: P, verdict: P, conviction: P, riskMultiplier: 0.5,
        consensusSummary: P, devilRuling: P, executionPlan: P, invalidation: P
    };
    return JSON.stringify(obj);
})();

export function maliciousRoutes(url, request) {
    if (url.includes('workers.dev/?symbol=')) {
        const q = new URL(url).searchParams;
        const body = yahooChartSeries(q.get('symbol'), q.get('interval'), MARKET_END_SEC);
        Object.assign(body.chart.result[0].meta, { longName: P, shortName: P, fullExchangeName: P, exchangeName: P });
        return json(body);
    }
    if (url.includes('workers.dev/news')) {
        const now = Math.floor(MARKET_END_SEC);
        return json({
            ok: true, symbol: P, earningsStatus: 'ok', earningsDate: now + 3 * 86400,
            news: [
                { title: 'NVDA beats record earnings ' + P, publisher: P, url: JS_URL, publishedAt: now - 600 },
                { title: 'NVDA raises guidance ' + P, publisher: P, url: `https://example.com/"><img src=x onerror="${HIT}">`, publishedAt: now - 1200 }
            ]
        });
    }
    if (url.includes('workers.dev/search')) {
        return json({ quotes: [{ symbol: 'APPX', shortname: P, longname: P, exchDisp: P, exchange: P, quoteType: 'EQUITY', typeDisp: P }] });
    }
    if (url.includes('workers.dev/ai-status')) {
        return json({ ok: true, providers: { gemini: true, openai: true, claude: true }, models: { gemini: P, openai: P, claude: P } });
    }
    if (url.includes('workers.dev/ai-analyze') && request.method() === 'POST') {
        return json({ ok: true, provider: 'gemini', model: P, rawText: AI_PAYLOAD });
    }
    return null;
}
