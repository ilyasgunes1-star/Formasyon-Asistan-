import test from 'node:test';
import assert from 'node:assert/strict';

import {
    COMMITTEE_ROLE_CHAINS,
    buildCommitteeContext,
    buildDeterministicCommitteeReport,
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

/** Sağlayıcı başına davranış: yoksa başarılı; { status, errorCode } ise hata döner. */
function makeFetch(behavior = {}) {
    const calls = [];
    const fetchFn = async (_url, opts) => {
        const body = JSON.parse(opts.body);
        const role = roleOf(body.systemPrompt);
        calls.push({ role, provider: body.provider });
        const b = behavior[body.provider];
        if (b) {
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

const run = fetchFn => runAgentCommittee({ workerUrl: 'https://w.example.com', committeeContext: makeCtx(), fetchFn });

test('Karma Kurul: rol zincirleri (Teknik/Makro Gemini, Avukat ChatGPT, Hakem Claude)', () => {
    assert.deepEqual(COMMITTEE_ROLE_CHAINS.technical, ['gemini', 'openai', 'claude']);
    assert.deepEqual(COMMITTEE_ROLE_CHAINS.macro, ['gemini', 'openai', 'claude']);
    assert.deepEqual(COMMITTEE_ROLE_CHAINS.devil, ['openai', 'claude', 'gemini']);
    assert.deepEqual(COMMITTEE_ROLE_CHAINS.judge, ['claude', 'gemini', 'openai']);
    // Hakemin asıl modeli hiçbir rapor yazarının asıl modeliyle aynı değil
    const writers = ['technical', 'macro', 'devil'].map(r => COMMITTEE_ROLE_CHAINS[r][0]);
    assert.ok(!writers.includes(COMMITTEE_ROLE_CHAINS.judge[0]));
});

test('Karma Kurul: her rol kendi sağlayıcısına gider ve rol modelleri kaydedilir', async () => {
    const { fetchFn, calls } = makeFetch();
    const res = await run(fetchFn);
    assert.equal(res.mode, 'ai');
    const provOf = role => calls.find(c => c.role === role).provider;
    assert.equal(provOf('technical'), 'gemini');
    assert.equal(provOf('macro'), 'gemini');
    assert.equal(provOf('devil'), 'openai');
    assert.equal(provOf('judge'), 'claude');
    assert.equal(calls.length, 4);
    assert.equal(res.mixedCommittee, true);
    assert.deepEqual(res.roleModels.judge, { provider: 'claude', model: 'claude-model', failedOver: false });
    assert.deepEqual(res.roleModels.devil, { provider: 'openai', model: 'openai-model', failedOver: false });
});

test('Karma Kurul: Claude anahtarı yoksa Hakem Gemini\'ye, ChatGPT anahtarı da yoksa Avukat Claude\'u atlayıp Gemini\'ye geçer', async () => {
    const noKey = { status: 503, errorCode: 'NO_API_KEY' };
    const a = makeFetch({ claude: noKey });
    const r1 = await run(a.fetchFn);
    assert.deepEqual(r1.degradedRoles, []);
    assert.deepEqual(r1.roleModels.judge, { provider: 'gemini', model: 'gemini-model', failedOver: true });
    assert.deepEqual(a.calls.filter(c => c.role === 'judge').map(c => c.provider), ['claude', 'gemini']);

    const b = makeFetch({ claude: noKey, openai: noKey });
    const r2 = await run(b.fetchFn);
    assert.deepEqual(b.calls.filter(c => c.role === 'devil').map(c => c.provider), ['openai', 'claude', 'gemini']);
    assert.equal(r2.roleModels.devil.provider, 'gemini');
    assert.equal(r2.mixedCommittee, false, 'fiilen tek sağlayıcı çalıştı');
});

test('Karma Kurul: hız sınırında sıradaki sağlayıcı denenmez; yedek mesajı "zaman aşımı" demez', async () => {
    const { fetchFn, calls } = makeFetch({ openai: { status: 429, errorCode: 'RATE_LIMITED' } });
    const res = await run(fetchFn);
    assert.equal(calls.filter(c => c.role === 'devil').length, 1);
    assert.deepEqual(res.degradedRoles, ['devil']);
    assert.equal(res.roleModels.devil.provider, 'local');
    assert.ok(!res.fallbackReason.includes('zaman aşımı'));
});

test('Karma Kurul: Öz-Denetim kaydına rol sağlayıcıları işlenir; deterministik rapor "local" yazar', async () => {
    const openRec = {
        id: 'aud_1', dedupKey: 'NVDA|1d|bull|Üçgen', recordedAt: 1700000000000, signalBarTime: 1700000000,
        symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', score: 80, entry: 100, sl: 95, status: 'OPEN'
    };
    const args = { symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', signalBarTime: 1700000000 };
    const res = await run(makeFetch().fetchFn);
    const st = attachCommitteeVerdictToAudit([openRec], { ...args, committeeResult: res });
    assert.deepEqual(st.records[0].committee.prov, { t: 'gemini', m: 'gemini', d: 'openai', j: 'claude' });
    assert.equal(st.records[0].committee.mixed, true);

    const det = attachCommitteeVerdictToAudit([openRec], { ...args, committeeResult: buildDeterministicCommitteeReport(makeCtx()) });
    assert.deepEqual(det.records[0].committee.prov, { t: 'local', m: 'local', d: 'local', j: 'local' });
    assert.equal(det.records[0].committee.mixed, false);
});

test('Karma Kurul: Meta-Denetmen Karma/Tek Model ve Hakem modeli karşılaştırmalarını üretir', () => {
    const rec = (i, { prov, mixed, win }) => ({
        id: `a${i}`, dedupKey: `S${i}|1d|bull|Ü`, recordedAt: 1700000000000 + i, signalBarTime: 1700000000 + i * 86400,
        source: 'chart', symbol: `S${i}`, tf: '1d', dir: 'bull', patName: 'Ü', score: 78, isShadow: false,
        entry: 100, sl: 95, tp1: 108, tp2: 116, rr1: 1.6, rr2: 3.2, riskDist: 5,
        status: win ? 'TP2' : 'SL', realizedR: win ? 2 : -1, runnerR: win ? 2 : -1,
        flags: {},
        committee: {
            mode: 'ai', verdict: 'GİR', conviction: 'ORTA', riskMult: 1, techStance: 'ORTA', macroStance: 'NÖTR', devilRisk: 'ORTA',
            killSwitch: false, evaluatedAt: 1700000000000 + i, prov, mixed
        }
    });
    const claudeJudge = { t: 'gemini', m: 'gemini', d: 'openai', j: 'claude' };
    const geminiAll = { t: 'gemini', m: 'gemini', d: 'gemini', j: 'gemini' };
    const list = [];
    for (let i = 0; i < 10; i++) list.push(rec(i, { prov: claudeJudge, mixed: true, win: i < 6 }));
    for (let i = 10; i < 20; i++) list.push(rec(i, { prov: geminiAll, mixed: false, win: i < 13 }));
    // Rol sağlayıcısı kaydı olmayan eski kayıt karşılaştırmalara girmez
    const legacy = rec(99, { prov: undefined, mixed: undefined, win: true });
    delete legacy.committee.prov;
    delete legacy.committee.mixed;
    list.push(legacy);

    const ca = computeSelfAuditReport(list).committeeAudit;
    assert.equal(ca.byComposition.mixed.closedCount, 10);
    assert.equal(ca.byComposition.single.closedCount, 10);
    assert.equal(ca.byComposition.mixed.entered.winRate, 60);
    assert.equal(ca.byComposition.single.entered.winRate, 30);
    assert.deepEqual(Object.keys(ca.byJudgeProvider).sort(), ['claude', 'gemini']);
    assert.equal(ca.byJudgeProvider.claude.entered.winRate, 60);

    const brief = buildCommitteeReliabilityBrief({ committeeAudit: ca });
    assert.equal(brief.ready, true);
    assert.ok(brief.summaryLines.some(l => l.includes('Karma Kurul (10 kayıt)') && l.includes('Tek Model (10 kayıt)')));
    assert.ok(brief.summaryLines.some(l => l.startsWith('Hakem Modeli Karşılaştırması') && l.includes('Claude (10 kayıt)') && l.includes('Gemini (10 kayıt)')));
});
