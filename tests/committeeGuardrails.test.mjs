import test from 'node:test';
import assert from 'node:assert/strict';

import {
    applyCommitteeGuardrails,
    buildCommitteeContext,
    buildDeterministicCommitteeReport,
    buildJudgePrompt,
    parseDevilPayload,
    runAgentCommittee
} from '../js/agentCommittee.js';

function makeCtx({ capCodes = [], capReasons = [], priceCode = 'entry_retest', pattern = true, plan = true, adaptiveMult = 1.0, reportCard = null } = {}) {
    return buildCommitteeContext({
        analystContext: {
            meta: { symbol: 'NVDA', timeframe: '1D', lastClose: 135 },
            signalSummary: { totalScore: 82, direction: 'LONG', capReasons, capCodes },
            pattern: pattern ? { found: true, name: 'Yükselen Üçgen', hasBreakout: true } : { found: false },
            tradePlan: plan
                ? { entry: 134, sl: 128, tp1: 143, tp2: 152, rr1: 1.5, rr2: 3.0, priceStatus: { code: priceCode, text: priceCode } }
                : null,
            mtfAndBenchmark: { mtfMod: 12, benchmarkLabel: 'SPY Boğa (+5)' },
            externalImpact: { score: 3, earningsDaysAway: 18, factors: [] }
        },
        bars: [],
        adaptiveRisk: { baseRiskPct: 1, multiplier: adaptiveMult, suggestedRiskPct: adaptiveMult },
        patternReportCard: reportCard
    });
}

function aiJudge(over = {}) {
    return {
        mode: 'ai',
        verdict: 'GİR',
        conviction: 'YÜKSEK',
        riskMultiplier: 1.25,
        headline: 'Kurul onayı',
        consensusSummary: 'Uyumlu',
        devilRuling: '',
        executionPlan: '134 giriş',
        invalidation: '128',
        ...over
    };
}

function aiReport(ctx, { judge = {}, devil = {} } = {}) {
    const local = buildDeterministicCommitteeReport(ctx);
    return {
        ...local,
        mode: 'ai',
        devil: { mode: 'ai', riskLevel: 'ORTA', killSwitch: false, killReason: '', objections: ['Fitil riski'], failureScenario: '128 altı', ...devil },
        judge: aiJudge(judge)
    };
}

test('Guardrail: parseDevilPayload "false" metnini kill-switch saymaz', () => {
    assert.equal(parseDevilPayload('{"riskLevel":"ORTA","killSwitch":"false"}').killSwitch, false);
    assert.equal(parseDevilPayload('{"riskLevel":"ORTA","killSwitch":"hayır"}').killSwitch, false);
    assert.equal(parseDevilPayload('{"riskLevel":"KRİTİK","killSwitch":"true"}').killSwitch, true);
    assert.equal(parseDevilPayload('{"riskLevel":"KRİTİK","killSwitch":"evet"}').killSwitch, true);
    assert.equal(parseDevilPayload('{"riskLevel":"KRİTİK","killSwitch":true}').killSwitch, true);
});

test('Guardrail: kod tabanlı kritik kalkan (SL_BREACHED) varken AI Hakemin GİR kararı PAS GEÇ\'e çekilir', () => {
    const ctx = makeCtx({ capCodes: ['SL_BREACHED'], capReasons: ['Stop Seviyesi İhlal Edildi'], priceCode: 'sl_zone' });
    const out = applyCommitteeGuardrails(aiReport(ctx), ctx);
    assert.equal(out.judge.verdict, 'PAS GEÇ');
    assert.equal(out.judge.originalVerdict, 'GİR');
    assert.equal(out.judge.riskMultiplier, 0.5);
    // AI Şeytanın Avukatı kalkanı kaçırdıysa rapora işlenir
    assert.equal(out.devil.killSwitch, true);
    assert.equal(out.devil.riskLevel, 'KRİTİK');
    assert.ok(out.devil.killReason);
    const codes = out.guardrails.map(g => g.code);
    assert.ok(codes.includes('HARD_KILL_VETO'));
    assert.ok(codes.includes('DEVIL_HARD_KILL'));
});

test('Guardrail: EARNINGS_GAP ile AI Hakem BEKLE derse karar korunur, çarpan düşürülür', () => {
    const ctx = makeCtx({ capCodes: ['EARNINGS_GAP'], capReasons: ['Yaklaşan Bilanço Gap Riski'] });
    const out = applyCommitteeGuardrails(aiReport(ctx, { judge: { verdict: 'BEKLE', riskMultiplier: 1.25 } }), ctx);
    assert.equal(out.judge.verdict, 'BEKLE');
    assert.ok(out.judge.riskMultiplier <= 0.65);
});

test('Guardrail: AI Avukat kill-switch dedi ve Hakem gerekçesiz GİR dediyse BEKLE\'ye çekilir', () => {
    const ctx = makeCtx();
    const out = applyCommitteeGuardrails(aiReport(ctx, {
        devil: { killSwitch: true, killReason: 'Yarın bilanço', riskLevel: 'KRİTİK' },
        judge: { devilRuling: '' }
    }), ctx);
    assert.equal(out.judge.verdict, 'BEKLE');
    assert.ok(out.guardrails.some(g => g.code === 'DEVIL_UNANSWERED'));

    // Gerekçeli ret kabul edilir (Hakemin yetkisi)
    const ok = applyCommitteeGuardrails(aiReport(ctx, {
        devil: { killSwitch: true, killReason: 'Yarın bilanço', riskLevel: 'KRİTİK' },
        judge: { devilRuling: 'Bilanço 18 gün sonra; itiraz veriyle çelişiyor, reddedildi.' }
    }), ctx);
    assert.equal(ok.judge.verdict, 'GİR');
});

test('Guardrail: formasyon veya işlem planı yokken GİR verilemez', () => {
    const noPat = makeCtx({ pattern: false });
    assert.equal(applyCommitteeGuardrails(aiReport(noPat), noPat).judge.verdict, 'BEKLE');
    const noPlan = makeCtx({ plan: false });
    const out = applyCommitteeGuardrails(aiReport(noPlan), noPlan);
    assert.equal(out.judge.verdict, 'BEKLE');
    assert.ok(out.guardrails.some(g => g.code === 'NO_SETUP'));
});

test('Guardrail: risk çarpanı tavanları (PAS GEÇ, düşük inanç, MTF freni, güvenilir D karne)', () => {
    const ctx = makeCtx();
    assert.equal(applyCommitteeGuardrails(aiReport(ctx, { judge: { verdict: 'PAS GEÇ', riskMultiplier: 1.25 } }), ctx).judge.riskMultiplier, 0.5);
    assert.equal(applyCommitteeGuardrails(aiReport(ctx, { judge: { conviction: 'DÜŞÜK', riskMultiplier: 1.25 } }), ctx).judge.riskMultiplier, 1.0);

    const braked = makeCtx({ adaptiveMult: 0.65 });
    assert.equal(applyCommitteeGuardrails(aiReport(braked), braked).judge.riskMultiplier, 0.65);

    const dCard = makeCtx({ reportCard: { grade: 'D', pattern: 'Yükselen Üçgen', marketStats: { statisticallyReliable: true, trades: 40, profitFactor: 0.8, winRatePct: 35 } } });
    const dOut = applyCommitteeGuardrails(aiReport(dCard), dCard);
    assert.equal(dOut.judge.riskMultiplier, 0.65);
    assert.ok(dOut.guardrails.some(g => g.code === 'RISK_CAP'));
});

test('Guardrail: temiz kurulumda AI kararına dokunulmaz; deterministik rapor değişmez', () => {
    const ctx = makeCtx({ adaptiveMult: 1.25 });
    const out = applyCommitteeGuardrails(aiReport(ctx), ctx);
    assert.equal(out.judge.verdict, 'GİR');
    assert.equal(out.judge.riskMultiplier, 1.25);
    assert.deepEqual(out.guardrails, []);
    assert.equal(out.judge.guardrailOverride, false);

    for (const c of [makeCtx(), makeCtx({ capCodes: ['SL_BREACHED'], capReasons: ['Stop Seviyesi İhlal Edildi'] }), makeCtx({ pattern: false })]) {
        const det = buildDeterministicCommitteeReport(c);
        const g = applyCommitteeGuardrails(det, c);
        assert.equal(g.judge.verdict, det.judge.verdict);
        assert.equal(g.judge.riskMultiplier, det.judge.riskMultiplier);
    }
});

test('Guardrail: runAgentCommittee AI kararına rayları uygular ve Hakem promptu 0.81 çarpanını tanır', async () => {
    const ctx = makeCtx({ capCodes: ['SL_BREACHED'], capReasons: ['Stop Seviyesi İhlal Edildi'], priceCode: 'sl_zone' });
    const reply = raw => ({ ok: true, status: 200, json: async () => ({ ok: true, provider: 'gemini', model: 'flash', rawText: raw }) });
    const fetchFn = async (_url, opts) => {
        const sp = JSON.parse(opts.body).systemPrompt;
        if (sp.includes('Baş Portföy Hakemi')) return reply('{"verdict":"GİR","conviction":"YÜKSEK","riskMultiplier":1.25,"headline":"Gir"}');
        if (sp.includes('Haber & Makro')) return reply('{"stance":"NÖTR","eventRisk":"DÜŞÜK"}');
        if (sp.includes('Teknik & Yapı')) return reply('{"stance":"GÜÇLÜ","setupQuality":80,"thesis":"x"}');
        return reply('{"riskLevel":"DÜŞÜK","killSwitch":"false","objections":["a"]}');
    };
    const res = await runAgentCommittee({ workerUrl: 'https://w.example.com', committeeContext: ctx, fetchFn });
    assert.equal(res.mode, 'ai');
    assert.equal(res.judge.verdict, 'PAS GEÇ');
    assert.equal(res.devil.killSwitch, true);
    assert.ok(res.guardrails.length >= 2);

    const jp = buildJudgePrompt(ctx, { technical: {}, macro: {}, devil: {} });
    assert.ok(jp.systemPrompt.includes('0.81'));
});
