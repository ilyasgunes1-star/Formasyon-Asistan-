import test from 'node:test';
import assert from 'node:assert/strict';

import {
    selectAgentCandidates,
    scanHeadlineRisks,
    analyzeRadarConcentration,
    buildRadarAgentPrompts,
    buildRadarAgentChatExportText,
    parseRadarAgentPayload,
    buildDeterministicFallbackBrief
} from '../js/radarAgent.js';
import { CONCEPTS } from '../js/glossaryData.js';

test('Radar Agent (1): selectAgentCandidates prioritizes Double Confirmed > Ready 70+ > Watchlist 58+ and caps at 5', () => {
    const sample = [
        { symbol: 'ERR', error: 'timeout', pat: null, totalScore: -1 },
        { symbol: 'NOPAT', error: null, pat: null, totalScore: 80 },
        { symbol: 'WATCH', error: null, pat: { name: 'Üçgen' }, dir: 'bull', totalScore: 65, hasBreakout: false, statusCode: 'awaiting_breakout', plan: { lowRR: false, rr2: 2.2 } },
        { symbol: 'READY_HIGH', error: null, pat: { name: 'Bayrak' }, dir: 'bull', totalScore: 88, hasBreakout: true, statusCode: 'entry_retest', plan: { lowRR: false, rr2: 2.4 }, forecastGrade: 'C', forecastDir: 'bull' },
        { symbol: 'DBL_1', error: null, pat: { name: 'Fincan' }, dir: 'bull', totalScore: 76, hasBreakout: true, statusCode: 'entry_retest', plan: { lowRR: false, rr2: 2.6 }, forecastGrade: 'A', forecastDir: 'bull', forecastTp1Pct: 71 },
        { symbol: 'DBL_2', error: null, pat: { name: 'Omuz Baş' }, dir: 'bear', totalScore: 82, hasBreakout: true, statusCode: 'entry_retest', plan: { lowRR: false, rr2: 3.0 }, forecastGrade: 'B', forecastDir: 'bear', forecastTp1Pct: 68 },
        { symbol: 'READY_2', error: null, pat: { name: 'Üçgen' }, dir: 'bull', totalScore: 73, hasBreakout: true, statusCode: 'entry_retest', plan: { lowRR: false, rr2: 2.1 } },
        { symbol: 'STALE', error: null, pat: { name: 'Kama' }, dir: 'bull', totalScore: 91, hasBreakout: true, statusCode: 'tp1_hit', plan: { lowRR: false, rr2: 2.5 } }
    ];

    const picked = selectAgentCandidates(sample, { maxCandidates: 5 });
    assert.equal(picked.length, 5);
    assert.deepEqual(
        picked.map(x => x.symbol),
        ['DBL_2', 'DBL_1', 'READY_HIGH', 'READY_2', 'WATCH'],
        'Must place Double Confirmed first, then Ready 70+, then Watchlist, excluding errors/nopat and pushing stale below'
    );
});

test('Radar Agent (2): scanHeadlineRisks detects imminent earnings, TR/EN event traps, and positive catalysts', () => {
    const risky = scanHeadlineRisks(
        [
            { title: 'SEC opens investigation after sudden downgrade by major bank' },
            { title: 'Şirket bedelli sermaye artırımı kararını KAP\'a bildirdi' },
            { title: 'Fed interest rate decision looms ahead of CPI report' }
        ],
        2
    );
    assert.equal(risky.earningsDaysAway, 2);
    assert.equal(risky.negativeCount, 2);
    assert.ok(risky.highRiskCount >= 2, 'Must flag both imminent earnings and negative events as high risk');
    assert.ok(risky.flags.some(f => f.code === 'earnings_imminent'));
    assert.ok(risky.flags.some(f => f.code === 'negative_event'));
    assert.ok(risky.flags.some(f => f.code === 'macro_news'));

    const positive = scanHeadlineRisks(
        [{ title: 'Company announces $5B buyback and major partnership contract' }],
        null
    );
    assert.equal(positive.highRiskCount, 0);
    assert.equal(positive.positiveCount, 1);
    assert.ok(positive.flags.some(f => f.code === 'positive_catalyst'));
});

test('Radar Agent (3): analyzeRadarConcentration calculates 1R budget and warns on sector & direction crowding', () => {
    const candidates = [
        { symbol: 'BTCUSDT', dir: 'bull' },
        { symbol: 'ETHUSDT', dir: 'bull' },
        { symbol: 'SOLUSDT', dir: 'bull' },
        { symbol: 'NVDA', dir: 'bull' }
    ];
    const conc = analyzeRadarConcentration(candidates, { riskEquity: 50000, riskPct: 1.5 });
    assert.equal(conc.oneR, 750);
    assert.equal(conc.recommendedMaxConcurrent, 2, 'Crowded 3/4 crypto bucket must cap concurrent positions to 2');
    assert.equal(conc.maxTotalRiskAmount, 1500);
    assert.equal(conc.maxTotalRiskPct, 3);
    assert.ok(conc.warnings.some(w => w.includes('Yoğunlaşma uyarısı')), 'Must emit concentration warning');
    assert.ok(conc.warnings.some(w => w.includes('Tek yön uyarısı')), 'Must emit single-direction warning');
});

test('Radar Agent (4): parseRadarAgentPayload parses fenced JSON cleanly and handles plain-text fallback', () => {
    const rawJson = '```json\n' + JSON.stringify({
        marketVerdict: 'Seçici boğa piyasası',
        summary: 'NVDA en temiz çifte onaylı aday, TSLA bilanço yüzünden pas geçilmeli.',
        topPick: {
            symbol: 'nvda',
            action: 'ÖNCELİKLİ GİR',
            conviction: 'Yüksek',
            why: 'Çifte onay ve güçlü hacim.',
            entryNote: '120 üstü tutunma, stop 112.',
            riskNote: 'Yarı iletken sektör oynaklığı.'
        },
        rankings: [
            { symbol: 'TSLA', rank: 2, verdict: 'PAS GEÇ', allocation: '0R', reason: 'Bilançoya 1 gün kaldı', trapOrRisk: 'Gap riski' },
            { symbol: 'NVDA', rank: 1, verdict: 'GİR', allocation: '1R', reason: 'Çifte onaylı', trapOrRisk: 'Yok' }
        ],
        portfolioRule: 'En fazla 2 açık işlem.',
        avoidWarnings: ['TSLA bilanço riski']
    }) + '\n```';

    const parsed = parseRadarAgentPayload(rawJson, [{ symbol: 'NVDA' }, { symbol: 'TSLA' }]);
    assert.equal(parsed.mode, 'ai');
    assert.equal(parsed.topPick.symbol, 'NVDA');
    assert.equal(parsed.topPick.conviction, 'Yüksek');
    assert.equal(parsed.rankings.length, 2);
    assert.equal(parsed.rankings[0].symbol, 'NVDA', 'Rankings must be sorted by rank asc');
    assert.equal(parsed.rankings[1].verdict, 'PAS GEÇ');

    const fallback = parseRadarAgentPayload('Kısa düz metin yorumu: temkinli olun.', [{ symbol: 'NVDA' }]);
    assert.equal(fallback.mode, 'ai');
    assert.ok(fallback.summary.includes('temkinli olun'));
});

test('Radar Agent (5): buildDeterministicFallbackBrief demotes earnings/conflict traps and elevates clean Double Confirmed setup', () => {
    const candidates = [
        {
            symbol: 'EARN_TRAP',
            dir: 'bull',
            price: 200,
            totalScore: 86,
            hasBreakout: true,
            statusCode: 'entry_retest',
            pat: { name: 'Yükselen Üçgen' },
            plan: { lowRR: false, entry: 200, sl: 190, tp1: 215, tp2: 230, rr1: 1.5, rr2: 3.0 },
            forecastGrade: 'A',
            forecastDir: 'bull',
            forecastTp1Pct: 70
        },
        {
            symbol: 'CLEAN_WIN',
            dir: 'bull',
            price: 120,
            totalScore: 80,
            hasBreakout: true,
            statusCode: 'entry_retest',
            pat: { name: 'Boğa Bayrağı' },
            plan: { lowRR: false, entry: 120, sl: 114, tp1: 129, tp2: 138, rr1: 1.5, rr2: 3.0 },
            forecastGrade: 'A',
            forecastDir: 'bull',
            forecastTp1Pct: 69
        }
    ];
    const intelMap = {
        EARN_TRAP: {
            headlines: [{ title: 'Earnings due tomorrow' }],
            earningsDaysAway: 1,
            riskScan: scanHeadlineRisks([{ title: 'Earnings due tomorrow' }], 1)
        },
        CLEAN_WIN: {
            headlines: [{ title: 'Major partnership contract signed' }],
            earningsDaysAway: null,
            riskScan: scanHeadlineRisks([{ title: 'Major partnership contract signed' }], null)
        }
    };
    const concentration = analyzeRadarConcentration(candidates, { riskEquity: 20000, riskPct: 1 });
    const brief = buildDeterministicFallbackBrief({ candidates, intelMap, concentration, pulse: { scanned: 100 } });

    assert.equal(brief.mode, 'deterministic');
    assert.equal(brief.topPick.symbol, 'CLEAN_WIN', 'Clean double-confirmed candidate must beat imminent-earnings trap');
    assert.equal(brief.rankings[0].symbol, 'CLEAN_WIN');
    assert.equal(brief.rankings[0].verdict, 'GİR');
    const earnRow = brief.rankings.find(r => r.symbol === 'EARN_TRAP');
    assert.equal(earnRow.verdict, 'PAS GEÇ', 'Candidate with earnings 1 day away must be marked PAS GEÇ');

    // Also verify prompt + chat export + glossary entry exist
    const { systemPrompt, userPrompt } = buildRadarAgentPrompts({
        candidates,
        intelMap,
        macroSnapshot: { vix: { label: 'VIX', last: 16.5, chg5: -4.2 } },
        concentration,
        universeLabel: 'Nasdaq 200',
        timeframe: '1d',
        riskEquity: 20000,
        riskPct: 1
    });
    assert.ok(systemPrompt.includes('"topPick"'));
    assert.ok(userPrompt.includes('Bilançoya 1 gün kaldı'));
    assert.ok(userPrompt.includes('VIX: 16.500'));

    const exportTxt = buildRadarAgentChatExportText({ candidates, intelMap, concentration, universeLabel: 'Nasdaq 200', timeframe: '1d' });
    assert.ok(exportTxt.includes('CLEAN_WIN') && exportTxt.includes('EARN_TRAP'));
    assert.ok(CONCEPTS.radar_agent && CONCEPTS.radar_agent.title.includes('Radar Portföy Ajanı'));
});

test('Radar Agent (6): 4,600-market calibration enforces 80+ > 70-79 tiering, fresh 0-1 bar priority, 1.25R elite & 0.65R MTF brake', () => {
    const candidates = [
        {
            symbol: 'BORDER_STALE',
            dir: 'bull',
            price: 50,
            totalScore: 74,
            mtfMod: 0,
            breakoutAge: 3,
            hasBreakout: true,
            statusCode: 'entry_retest',
            pat: { name: 'Üçgen' },
            plan: { lowRR: false, entry: 50, sl: 47, tp1: 54, tp2: 58, rr1: 1.3, rr2: 2.6 }
        },
        {
            symbol: 'MTF_COUNTER_84',
            dir: 'bull',
            price: 80,
            totalScore: 84,
            mtfMod: -18,
            breakoutAge: 1,
            hasBreakout: true,
            statusCode: 'entry_retest',
            pat: { name: 'Kama' },
            plan: { lowRR: false, entry: 80, sl: 76, tp1: 86, tp2: 92, rr1: 1.5, rr2: 3.0 }
        },
        {
            symbol: 'ELITE_FRESH_88',
            dir: 'bull',
            price: 100,
            totalScore: 88,
            mtfMod: 12,
            breakoutAge: 0,
            hasBreakout: true,
            statusCode: 'entry_retest',
            pat: { name: 'Yükselen Üçgen' },
            plan: { lowRR: false, entry: 100, sl: 95, tp1: 108, tp2: 116, rr1: 1.6, rr2: 3.2 }
        }
    ];

    const selected = selectAgentCandidates(candidates, { maxCandidates: 5 });
    assert.equal(selected[0].symbol, 'ELITE_FRESH_88', '80+ fresh MTF-aligned setup must rank #1');
    assert.equal(selected[2].symbol, 'BORDER_STALE', '70-79 borderline setup must rank below 80+ tier');

    const brief = buildDeterministicFallbackBrief({ candidates, intelMap: {}, pulse: { scanned: 120 } });
    assert.equal(brief.topPick.symbol, 'ELITE_FRESH_88');
    assert.ok(brief.topPick.entryNote.includes('%20') && brief.topPick.entryNote.includes('%80'));

    const eliteRow = brief.rankings.find(r => r.symbol === 'ELITE_FRESH_88');
    const counterRow = brief.rankings.find(r => r.symbol === 'MTF_COUNTER_84');
    const borderRow = brief.rankings.find(r => r.symbol === 'BORDER_STALE');
    assert.equal(eliteRow.verdict, 'GİR');
    assert.ok(eliteRow.allocation.includes('1.25R'));
    assert.equal(counterRow.verdict, 'GİR');
    assert.ok(counterRow.allocation.includes('0.65R'));
    assert.equal(borderRow.verdict, 'BEKLE', 'Delayed 70-79 borderline setup must be held as BEKLE');

    const { systemPrompt, userPrompt } = buildRadarAgentPrompts({ candidates, universeLabel: 'Tematik 120', timeframe: '4h' });
    assert.ok(systemPrompt.includes('70–79 SINIR DİSİPLİNİ'));
    assert.ok(systemPrompt.includes('1.25R'));
    assert.ok(userPrompt.includes('Taze Kırılım (0 mum)'));
    assert.ok(userPrompt.includes('MTF Ters (-18'));
});

