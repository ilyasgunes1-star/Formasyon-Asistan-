import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildCommitteeContext,
    buildDeterministicCommitteeReport,
    resolveCommitteeRoleProviders,
    runAgentCommittee
} from '../js/agentCommittee.js';
import {
    attachCommitteeVerdictToAudit,
    buildCommitteeReliabilityBrief,
    computeSelfAuditReport
} from '../js/selfAuditAgent.js';

function makeCtx() {
    return buildCommitteeContext({
        analystContext: {
            meta: { symbol: 'NVDA', timeframe: '1D', lastClose: 135 },
            signalSummary: { totalScore: 82, direction: 'LONG', capReasons: [], capCodes: [] },
            pattern: { found: true, name: 'Yükselen Üçgen', hasBreakout: true },
            tradePlan: { entry: 134, sl: 128, tp1: 143, tp2: 152, rr1: 1.5, rr2: 3.0, priceStatus: { code: 'entry_retest', text: 'Giriş' } },
            mtfAndBenchmark: { mtfMod: 12 },
            externalImpact: { score: 3, earningsDaysAway: 18, factors: [] }
        },
        bars: [],
        adaptiveRisk: { baseRiskPct: 1, multiplier: 1.0 }
    });
}

const ROLE_REPLIES = {
    judge: '{"verdict":"GİR","conviction":"ORTA","riskMultiplier":1.0,"headline":"Gir","devilRuling":"Dengelendi"}',
    macro: '{"stance":"NÖTR","eventRisk":"DÜŞÜK"}',
    technical: '{"stance":"GÜÇLÜ","setupQuality":80,"thesis":"x"}',
    devil: '{"riskLevel":"ORTA","killSwitch":false,"objections":["a"]}'
};

function roleOf(systemPrompt) {
    if (systemPrompt.includes('Baş Portföy Hakemi')) return 'judge';
    if (systemPrompt.includes('Haber & Makro')) return 'macro';
    if (systemPrompt.includes('Teknik & Yapı')) return 'technical';
    return 'devil';
}

/** Sağlayıcı başına davranış: 'ok' | { status, errorCode } */
function makeFetch(behavior = {}) {
    const calls = [];
    const fetchFn = async (_url, opts) => {
        const body = JSON.parse(opts.body);
        const role = roleOf(body.systemPrompt);
        calls.push({ role, provider: body.provider });
        const b = behavior[body.provider] || 'ok';
        if (b !== 'ok') {
            return { ok: false, status: b.status, json: async () => ({ ok: false, errorCode: b.errorCode, error: 'hata' }) };
        }
        return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, provider: body.provider, model: `${body.provider}-model`, rawText: ROLE_REPLIES[role] })
        };
    };
    return { fetchFn, calls };
}

test('Karma Kurul: rol-sağlayıcı ataması', () => {
    assert.deepEqual(resolveCommitteeRoleProviders('auto'), { mixed: true, technical: 'gemini', macro: 'gemini', devil: 'openai', judge: 'gemini' });
    const g = resolveCommitteeRoleProviders('gemini');
    assert.equal(g.mixed, false);
    assert.ok(['technical', 'macro', 'devil', 'judge'].every(r => g[r] === 'gemini'));
    assert.equal(resolveCommitteeRoleProviders('openai').devil, 'openai');
    assert.equal(resolveCommitteeRoleProviders(undefined).mixed, true);
});

test('Karma Kurul: Oto modunda Avukat ChatGPT\'ye, diğerleri Gemini\'ye gider ve rol modelleri kaydedilir', async () => {
    const { fetchFn, calls } = makeFetch();
    const res = await runAgentCommittee({ workerUrl: 'https://w.example.com', provider: 'auto', committeeContext: makeCtx(), fetchFn });
    assert.equal(res.mode, 'ai');
    assert.equal(calls.find(c => c.role === 'devil').provider, 'openai');
    assert.ok(calls.filter(c => c.role !== 'devil').every(c => c.provider === 'gemini'));
    assert.equal(res.mixedCommittee, true);
    assert.deepEqual(res.roleModels.devil, { provider: 'openai', model: 'openai-model', failedOver: false });
    assert.equal(res.roleModels.judge.provider, 'gemini');
    assert.equal(calls.length, 4);
});

test('Karma Kurul: ChatGPT anahtarı yoksa Avukat bir kez Gemini\'ye geçer (↺)', async () => {
    const { fetchFn, calls } = makeFetch({ openai: { status: 503, errorCode: 'NO_API_KEY' } });
    const res = await runAgentCommittee({ workerUrl: 'https://w.example.com', provider: 'auto', committeeContext: makeCtx(), fetchFn });
    assert.equal(res.mode, 'ai');
    assert.deepEqual(res.degradedRoles, []);
    assert.equal(res.devil.mode, 'ai');
    assert.deepEqual(res.roleModels.devil, { provider: 'gemini', model: 'gemini-model', failedOver: true });
    assert.equal(res.mixedCommittee, false, 'fiilen tek sağlayıcı çalıştı');
    assert.equal(calls.filter(c => c.role === 'devil').length, 2);
});

test('Karma Kurul: tek sağlayıcı seçiliyken veya hız sınırında yeniden deneme yapılmaz', async () => {
    const a = makeFetch({ gemini: { status: 503, errorCode: 'NO_API_KEY' } });
    const single = await runAgentCommittee({ workerUrl: 'https://w.example.com', provider: 'gemini', committeeContext: makeCtx(), fetchFn: a.fetchFn });
    assert.ok(a.calls.every(c => c.provider === 'gemini'));
    assert.equal(single.mode, 'deterministic');

    const b = makeFetch({ openai: { status: 429, errorCode: 'RATE_LIMITED' } });
    const rl = await runAgentCommittee({ workerUrl: 'https://w.example.com', provider: 'auto', committeeContext: makeCtx(), fetchFn: b.fetchFn });
    assert.equal(b.calls.filter(c => c.role === 'devil').length, 1);
    assert.deepEqual(rl.degradedRoles, ['devil']);
    assert.equal(rl.roleModels.devil.provider, 'local');
    assert.ok(!rl.fallbackReason.includes('zaman aşımı'));
});

test('Karma Kurul: Öz-Denetim kaydına rol sağlayıcıları işlenir; deterministik rapor "local" yazar', async () => {
    const openRec = {
        id: 'aud_1', dedupKey: 'NVDA|1d|bull|Üçgen', recordedAt: 1700000000000, signalBarTime: 1700000000,
        symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', score: 80, entry: 100, sl: 95, status: 'OPEN'
    };
    const { fetchFn } = makeFetch();
    const res = await runAgentCommittee({ workerUrl: 'https://w.example.com', provider: 'auto', committeeContext: makeCtx(), fetchFn });
    const st = attachCommitteeVerdictToAudit([openRec], {
        symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', signalBarTime: 1700000000, committeeResult: res
    });
    assert.deepEqual(st.records[0].committee.prov, { t: 'gemini', m: 'gemini', d: 'openai', j: 'gemini' });
    assert.equal(st.records[0].committee.mixed, true);

    const det = attachCommitteeVerdictToAudit([openRec], {
        symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', signalBarTime: 1700000000,
        committeeResult: buildDeterministicCommitteeReport(makeCtx())
    });
    assert.deepEqual(det.records[0].committee.prov, { t: 'local', m: 'local', d: 'local', j: 'local' });
    assert.equal(det.records[0].committee.mixed, false);
});

test('Karma Kurul: Meta-Denetmen Karma ve Tek Model kurulları ayrı karşılaştırır', () => {
    const rec = (i, { mixed, win, verdict }) => ({
        id: `a${i}`, dedupKey: `S${i}|1d|bull|Ü`, recordedAt: 1700000000000 + i, signalBarTime: 1700000000 + i * 86400,
        source: 'chart', symbol: `S${i}`, tf: '1d', dir: 'bull', patName: 'Ü', score: 78, isShadow: false,
        entry: 100, sl: 95, tp1: 108, tp2: 116, rr1: 1.6, rr2: 3.2, riskDist: 5,
        status: win ? 'TP2' : 'SL', realizedR: win ? 2 : -1, runnerR: win ? 2 : -1,
        flags: {},
        committee: {
            mode: 'ai', verdict, conviction: 'ORTA', riskMult: 1, techStance: 'ORTA', macroStance: 'NÖTR', devilRisk: 'ORTA',
            killSwitch: false, evaluatedAt: 1700000000000 + i,
            prov: mixed ? { t: 'gemini', m: 'gemini', d: 'openai', j: 'gemini' } : { t: 'gemini', m: 'gemini', d: 'gemini', j: 'gemini' },
            mixed
        }
    });
    const list = [];
    for (let i = 0; i < 10; i++) list.push(rec(i, { mixed: true, win: i < 6, verdict: 'GİR' }));
    for (let i = 10; i < 20; i++) list.push(rec(i, { mixed: false, win: i < 13, verdict: 'GİR' }));
    // Rol sağlayıcısı kaydı olmayan eski kayıt karşılaştırmaya girmez
    const legacy = rec(99, { mixed: false, win: true, verdict: 'GİR' });
    delete legacy.committee.prov;
    delete legacy.committee.mixed;
    list.push(legacy);

    const report = computeSelfAuditReport(list);
    const comp = report.committeeAudit.byComposition;
    assert.equal(comp.mixed.closedCount, 10);
    assert.equal(comp.single.closedCount, 10);
    assert.equal(comp.mixed.entered.winRate, 60);
    assert.equal(comp.single.entered.winRate, 30);

    const brief = buildCommitteeReliabilityBrief(report);
    assert.equal(brief.ready, true);
    assert.ok(brief.summaryLines.some(l => l.includes('Karma Kurul (10 kayıt)') && l.includes('Tek Model (10 kayıt)')));
});
