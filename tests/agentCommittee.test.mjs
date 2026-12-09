import test from 'node:test';
import assert from 'node:assert/strict';

import {
    extractRecentSwingPivots,
    buildCommitteeContext,
    buildSpecialistPrompts,
    buildJudgePrompt,
    parseTechnicalPayload,
    parseMacroPayload,
    parseDevilPayload,
    parseJudgePayload,
    buildDeterministicCommitteeReport,
    buildCommitteeChatExportPrompt,
    runAgentCommittee
} from '../js/agentCommittee.js';
import {
    COMMITTEE_BRIEF_MIN_CLOSED,
    attachCommitteeVerdictToAudit,
    computeSelfAuditReport,
    buildCommitteeReliabilityBrief,
    buildDeterministicAuditAdvice,
    buildSelfAuditAdvisorPrompts
} from '../js/selfAuditAgent.js';
import { mergeAuditLists, sanitizeAuditCloudPayload } from '../js/cloudSyncUtils.js';
import { buildAnalystContext } from '../js/aiAnalyst.js';

function makeZigZagBars(count = 80) {
    const bars = [];
    for (let i = 0; i < count; i++) {
        // Ascending sawtooth waves creating clear HH + HL pivots
        const base = 100 + i * 0.6 + Math.sin(i * 0.55) * 6;
        bars.push({
            time: 1700000000 + i * 86400,
            open: base - 0.5,
            high: base + 1.5,
            low: base - 1.5,
            close: base + 0.4,
            volume: 100000
        });
    }
    return bars;
}

function makeSampleCommitteeContext() {
    return buildCommitteeContext({
        analystContext: {
            meta: { symbol: 'NVDA', timeframe: '1D', lastClose: 135 },
            signalSummary: { totalScore: 82, direction: 'LONG', capReasons: [] },
            pattern: { found: true, name: 'Yükselen Üçgen', hasBreakout: true },
            tradePlan: { entry: 134, sl: 128, tp1: 143, tp2: 152, rr1: 1.5, rr2: 3.0, priceStatus: { code: 'entry_retest', text: 'Giriş Bölgesinde' } },
            mtfAndBenchmark: { mtfMod: 12, benchmarkLabel: 'SPY Boğa (+5)' },
            externalImpact: { score: 3, earningsDaysAway: 18, factors: [{ title: 'VIX', impactLabel: 'Sakin' }] },
            forecast: { planOutcome: { tp1Pct: 62, slPct: 38 } }
        },
        bars: makeZigZagBars(80),
        adaptiveRisk: { baseRiskPct: 1, multiplier: 1.25, suggestedRiskPct: 1.25 },
        impactFeed: {
            newsData: {
                headlines: [{ title: 'NVDA yeni veri merkezi siparişleri beklentiyi aştı', publisher: 'Reuters', ageHours: 3 }]
            }
        }
    });
}

test('Committee (1): extractRecentSwingPivots detects ascending HH+HL structure and formats pivots', () => {
    const res = extractRecentSwingPivots(makeZigZagBars(90), 16);
    assert.ok(res.count >= 4);
    assert.ok(res.pivots.every(p => (p.type === 'H' || p.type === 'L') && Number.isFinite(p.price)));
    assert.ok(res.structureHint.includes('Boğa'));
});

test('Committee (2): Specialist & Judge prompts enforce Devil non-praise rule, 20/80 plan, and parsers normalize JSON', () => {
    const ctx = makeSampleCommitteeContext();
    const sp = buildSpecialistPrompts(ctx);
    assert.ok(sp.technical.userPrompt.includes('swingPivots'));
    assert.ok(sp.macro.userPrompt.includes('rawHeadlines'));
    assert.ok(sp.devil.systemPrompt.includes('ÖVMEN YASAKTIR'));

    const tech = parseTechnicalPayload('```json\n{"stance":"güçlü","setupQuality":85,"thesis":"Temiz kırılım","secondEye":["Pivot HH/HL"],"entryTrigger":"134 üstü"}\n```');
    assert.equal(tech.stance, 'GÜÇLÜ');
    assert.equal(tech.setupQuality, 85);

    const macro = parseMacroPayload('{"stance":"riskli","eventRisk":"yüksek","newsNuance":"Rehberlik zayıf","macroTailwind":"Nötr","catalysts":["Bilanço"]}');
    assert.equal(macro.stance, 'RİSKLİ');
    assert.equal(macro.eventRisk, 'YÜKSEK');

    const devil = parseDevilPayload('{"riskLevel":"kritik","killSwitch":true,"killReason":"Yarın bilanço","objections":["Gap riski"],"failureScenario":"128 altı"}');
    assert.equal(devil.riskLevel, 'KRİTİK');
    assert.equal(devil.killSwitch, true);

    const judgePrompt = buildJudgePrompt(ctx, { technical: tech, macro, devil }, { ready: true, closedCount: 20, summaryLines: ['Veto +5.2R fayda sağladı'] });
    assert.ok(judgePrompt.systemPrompt.includes('%20 TP1 / %80 Supertrend'));
    assert.ok(judgePrompt.userPrompt.includes('Veto +5.2R fayda sağladı'));

    const judge = parseJudgePayload('{"verdict":"gir","conviction":"yüksek","riskMultiplier":1.2,"headline":"Net GİR","consensusSummary":"Uyumlu","devilRuling":"İtiraz dengelendi","executionPlan":"134 giriş","invalidation":"128"}');
    assert.equal(judge.verdict, 'GİR');
    assert.equal(judge.conviction, 'YÜKSEK');
    assert.equal(judge.riskMultiplier, 1.25); // snaps cleanly to allowed multiplier
});

test('Committee (3): runAgentCommittee runs 3 parallel specialists + Judge, survives 1 failed specialist, and falls back without Worker', async () => {
    const ctx = makeSampleCommitteeContext();

    // A) No worker URL -> clean deterministic fallback
    const noWorker = await runAgentCommittee({ workerUrl: '', committeeContext: ctx });
    assert.equal(noWorker.ok, true);
    assert.equal(noWorker.mode, 'deterministic');
    assert.equal(noWorker.judge.verdict, 'GİR');

    // B) 1 specialist fails (Macro HTTP 500), Technical + Devil + Judge succeed!
    let calls = 0;
    const mockFetch = async (_url, opts) => {
        calls++;
        const body = JSON.parse(opts.body);
        if (body.systemPrompt.includes('Baş Portföy Hakemi')) {
            return { ok: true, status: 200, json: async () => ({ ok: true, provider: 'gemini', model: 'flash', rawText: '{"verdict":"GİR","conviction":"YÜKSEK","riskMultiplier":1.25,"headline":"Kurul onayı","consensusSummary":"Teknik güçlü","devilRuling":"Fitil stop ile yönetilebilir","executionPlan":"%20 TP1 / %80 ST","invalidation":"128"}' }) };
        }
        if (body.systemPrompt.includes('Haber & Makro Ajanı')) {
            return { ok: false, status: 500, json: async () => ({ ok: false, error: 'Timeout' }) };
        }
        if (body.systemPrompt.includes('Baş Teknik & Yapı Ajanı')) {
            return { ok: true, status: 200, json: async () => ({ ok: true, provider: 'gemini', model: 'flash', rawText: '{"stance":"GÜÇLÜ","setupQuality":84,"thesis":"Güçlü kırılım","secondEye":["Hacim uyumlu"],"entryTrigger":"134"}' }) };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, provider: 'gemini', model: 'flash', rawText: '{"riskLevel":"ORTA","killSwitch":false,"killReason":"","objections":["Fitil riski"],"failureScenario":"128 altı"}' }) };
    };

    const partial = await runAgentCommittee({
        workerUrl: 'https://worker.example.com',
        committeeContext: ctx,
        fetchFn: mockFetch
    });
    // Makro rolü HTTP 500 aldığı için zincirindeki 3 sağlayıcının hepsini dener: 3 + Teknik + Avukat + Hakem = 6
    assert.equal(calls, 6);
    assert.equal(partial.ok, true);
    assert.equal(partial.mode, 'ai');
    assert.deepEqual(partial.degradedRoles, ['macro']);
    assert.equal(partial.technical.mode, 'ai');
    assert.equal(partial.macro.mode, 'deterministic');
    assert.equal(partial.devil.mode, 'ai');
    assert.equal(partial.judge.verdict, 'GİR');
    assert.equal(partial.judge.riskMultiplier, 1.25);

    const exportPrompt = buildCommitteeChatExportPrompt(ctx, null);
    assert.ok(exportPrompt.includes('ŞEYTANIN AVUKATI') && exportPrompt.includes('BAŞ PORTFÖY HAKEMİ'));
});

test('Meta-Auditor (4): attachCommitteeVerdictToAudit, Veto Edge, Agent Reliability Brief (15+ shield), and Cloud Sync merge', () => {
    const makeClosedRec = (i, { status, realizedR, verdict, techStance, macroStance, devilRisk, killSwitch = false }) => ({
        id: `aud_${i}`,
        dedupKey: `SYM${i}|1d|bull|Üçgen`,
        recordedAt: 1700000000000 + i * 1000,
        signalBarTime: 1700000000 + i * 86400,
        source: 'chart',
        symbol: `SYM${i}`,
        tf: '1d',
        dir: 'bull',
        patName: 'Yükselen Üçgen',
        score: 78,
        scoreBand: '75–79',
        isShadow: false,
        entry: 100,
        sl: 95,
        tp1: 108,
        tp2: 116,
        rr1: 1.6,
        rr2: 3.2,
        riskDist: 5,
        status,
        realizedR,
        runnerR: realizedR,
        flags: { doubleConfirmed: false, forecastConflict: false },
        committee: {
            mode: 'ai',
            verdict,
            conviction: 'ORTA',
            riskMult: 1.0,
            techStance,
            macroStance,
            devilRisk,
            killSwitch,
            evaluatedAt: 1700000000000 + i * 1000
        }
    });

    // Attach stamp to an existing OPEN record
    const openRec = {
        id: 'aud_open_1', dedupKey: 'NVDA|1d|bull|Üçgen', recordedAt: 1700000000000, signalBarTime: 1700000000,
        symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', score: 80, entry: 100, sl: 95, status: 'OPEN'
    };
    const detRes = buildDeterministicCommitteeReport(makeSampleCommitteeContext());
    const stamped = attachCommitteeVerdictToAudit([openRec], {
        symbol: 'NVDA', tf: '1d', dir: 'bull', patName: 'Yükselen Üçgen', signalBarTime: 1700000000, committeeResult: detRes
    });
    assert.equal(stamped.attached, true);
    assert.equal(stamped.records[0].committee.verdict, 'GİR');

    // Cloud Sync merge preserves committee stamp and passes sanitizeAuditCloudPayload
    const merged = mergeAuditLists(stamped.records, [{ ...openRec }]);
    assert.ok(merged[0].committee && merged[0].committee.verdict === 'GİR');
    const cloudPayload = sanitizeAuditCloudPayload(merged, 'user_12345');
    assert.ok(cloudPayload && cloudPayload.payloadJson.includes('"committee"'));

    // Anti-overfit shield: < 15 closed committee records -> reliabilityBrief.ready === false
    const smallList = [
        makeClosedRec(1, { status: 'TP2', realizedR: 2.5, verdict: 'GİR', techStance: 'GÜÇLÜ', macroStance: 'DESTEKLİYOR', devilRisk: 'DÜŞÜK' }),
        makeClosedRec(2, { status: 'SL', realizedR: -1.03, verdict: 'PAS GEÇ', techStance: 'ZAYIF', macroStance: 'RİSKLİ', devilRisk: 'KRİTİK', killSwitch: true })
    ];
    const smallReport = computeSelfAuditReport(smallList);
    assert.equal(smallReport.committeeAudit.closedCount, 2);
    assert.equal(smallReport.committeeAudit.vetoed.slSavedCount, 1);
    assert.equal(smallReport.committeeAudit.vetoed.netVetoEdgeR, 1.03);
    const smallBrief = buildCommitteeReliabilityBrief(smallReport);
    assert.equal(smallBrief.ready, false);
    assert.equal(smallBrief.minRequired, COMMITTEE_BRIEF_MIN_CLOSED);

    // >= 15 closed committee records -> reliabilityBrief.ready === true with accurate stats
    const fullList = [];
    for (let i = 0; i < 10; i++) {
        fullList.push(makeClosedRec(i, {
            status: i < 7 ? 'TP2' : 'SL',
            realizedR: i < 7 ? 2.4 : -1.03,
            verdict: 'GİR',
            techStance: 'GÜÇLÜ',
            macroStance: 'DESTEKLİYOR',
            devilRisk: 'DÜŞÜK'
        }));
    }
    for (let i = 10; i < 16; i++) {
        fullList.push(makeClosedRec(i, {
            status: i < 15 ? 'SL' : 'TP2',
            realizedR: i < 15 ? -1.03 : 2.0,
            verdict: 'PAS GEÇ',
            techStance: 'ZAYIF',
            macroStance: 'RİSKLİ',
            devilRisk: 'KRİTİK',
            killSwitch: true
        }));
    }
    const fullReport = computeSelfAuditReport(fullList);
    assert.equal(fullReport.committeeAudit.closedCount, 16);
    assert.equal(fullReport.committeeAudit.entered.winRate, 70);
    assert.equal(fullReport.committeeAudit.vetoed.slSavedCount, 5);
    assert.equal(fullReport.committeeAudit.vetoed.missedWinCount, 1);
    assert.equal(fullReport.committeeAudit.vetoed.netVetoEdgeR, 3.15); // 5*1.03 - 2.0 = 3.15R saved!

    const brief = buildCommitteeReliabilityBrief(fullReport);
    assert.equal(brief.ready, true);
    assert.ok(brief.summaryLines.some(l => l.includes('Veto Sınavı') && l.includes('+3.15R')));
    assert.ok(brief.summaryLines.some(l => l.includes('Şeytanın Avukatı')));

    const advice = buildDeterministicAuditAdvice(fullReport);
    assert.ok(advice.findings.some(f => f.includes('Kurul Veto Sınavı')));

    const advisorPrompts = buildSelfAuditAdvisorPrompts(fullReport);
    assert.ok(advisorPrompts.userPrompt.includes('4 AJANLI KURUL SINAVI'));
});

test('buildCommitteeContext maps real buildAnalystContext output end-to-end (symbol, scores, pattern, plan, MTF, tapeIntuition)', () => {
    const bars = makeZigZagBars(80);
    const lastClose = bars[bars.length - 1].close;
    const realAnalystCtx = buildAnalystContext({
        symbol: 'AAPL',
        timeframe: '1d',
        source: 'Yahoo',
        bars,
        mtfData: { upperTf: '1W', trend: 'BOĞA', nearestRes: lastClose * 1.15, nearestSup: lastClose * 0.92 },
        benchData: { symbol: '^GSPC', trend: 'BOĞA', chg20: 3.4 },
        impactFeed: { newsData: { earningsDaysAway: 22, headlines: [{ title: 'Apple guidance raised', publisher: 'Reuters', ageHours: 4 }] } },
        analysis: {
            totalScore: 84,
            rawScore: 84,
            scoreCapped: false,
            capReasons: [],
            mtfMod: 12,
            benchMod: 5,
            pat: {
                name: 'Yükselen Üçgen',
                breakoutDir: 'bull',
                isPreliminaryBreakout: false,
                score: 30,
                quality: 86,
                retestConfirmed: true
            },
            plan: {
                dir: 'bull',
                entry: lastClose,
                sl: lastClose * 0.95,
                tp1: lastClose * 1.07,
                tp2: lastClose * 1.15,
                rr1: 1.4,
                rr2: 3.0,
                priceStatus: { code: 'entry_retest', text: 'Giriş Bölgesinde' }
            },
            impactReport: { netScore: 4, summaryTr: 'Pozitif haber rüzgarı', headlines: [] },
            forecast: {
                ready: true,
                confidenceGrade: 'A',
                confidenceLabel: 'Yüksek',
                bestHorizon: 10,
                agreeCount: 4,
                totalModels: 4,
                consensusPct: 80,
                horizons: {
                    10: {
                        horizon: 10,
                        directionLabel: 'Yükseliş',
                        upPct: 68,
                        downPct: 32,
                        bearPrice: lastClose * 0.97,
                        medianPrice: lastClose * 1.04,
                        bullPrice: lastClose * 1.09,
                        asymmetryRatio: 2.1,
                        planOutcome: { tp1Pct: 65, slPct: 30 }
                    }
                }
            }
        }
    });

    const cCtx = buildCommitteeContext({
        analystContext: realAnalystCtx,
        bars,
        adaptiveRisk: { multiplier: 1.25 },
        impactFeed: { newsData: { earningsDaysAway: 22, headlines: [{ title: 'Apple guidance raised', publisher: 'Reuters', ageHours: 4 }] } }
    });

    assert.equal(cCtx.meta.symbol, 'AAPL');
    assert.equal(cCtx.signalSummary.totalScore, 84);
    assert.equal(cCtx.pattern.found, true);
    assert.equal(cCtx.pattern.hasBreakout, true);
    assert.ok(Number.isFinite(cCtx.tradePlan.sl));
    assert.equal(cCtx.tradePlan.priceStatus.code, 'entry_retest');
    assert.equal(cCtx.mtfAndBenchmark.mtfMod, 12);
    assert.ok(cCtx.mtfAndBenchmark.benchmarkLabel.includes('^GSPC'));
    assert.ok(cCtx.tapeIntuition && Array.isArray(cCtx.tapeIntuition.recentTape));
    assert.equal(cCtx.forecast.planOutcome.tp1Pct, 65);
    assert.equal(cCtx.externalImpact.score, 4);

    const det = buildDeterministicCommitteeReport(cCtx);
    assert.equal(det.technical.stance, 'GÜÇLÜ');
    assert.equal(det.macro.stance, 'DESTEKLİYOR');
    assert.equal(det.devil.riskLevel, 'DÜŞÜK');
    assert.equal(det.judge.verdict, 'GİR');
    assert.equal(det.judge.riskMultiplier, 1.25);

    const prompts = buildSpecialistPrompts(cCtx);
    assert.ok(prompts.technical.userPrompt.includes('AAPL'));
    assert.ok(prompts.technical.userPrompt.includes('Yükselen Üçgen'));
    assert.ok(prompts.macro.userPrompt.includes('Apple guidance raised'));
});

