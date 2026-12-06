import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildAuditRecord,
    appendAuditRecordIfNew,
    verifyAuditRecordWithBars,
    computeSelfAuditReport,
    exportAuditJson,
    importAuditJson,
    exportAuditCsv,
    buildDeterministicAuditAdvice,
    parseSelfAuditAdvisorPayload
} from '../js/selfAuditAgent.js';
import { CONCEPTS } from '../js/glossaryData.js';

function makeBaseSignal(overrides = {}) {
    return buildAuditRecord({
        symbol: 'NVDA',
        tf: '1d',
        source: 'radar',
        signalBarTime: 1000,
        price: 100,
        pat: { name: 'Yükselen Üçgen', breakoutDir: 'bull', retestConfirmed: true, isStrongBreakoutClose: true },
        candle: { found: true, name: 'Boğa Yutan' },
        plan: {
            dir: 'bull',
            entry: 100,
            sl: 95, // 1R = 5
            tp1: 107.5, // rr1 = 1.5
            tp2: 115, // rr2 = 3.0
            rr1: 1.5,
            rr2: 3.0,
            lowRR: false,
            priceStatus: { code: 'entry_retest', text: 'Giriş / Retest' }
        },
        adxLast: { adx: 28, regime: 'Güçlü Trend' },
        totalScore: 84,
        qualMods: { trendAligned: true, obvAligned: true, vcpConfirmed: true },
        forecast: {
            ready: true,
            confidenceGrade: 'A',
            bestHorizon: 5,
            horizons: {
                5: { horizon: 5, direction: 'bull', upPct: 72, downPct: 28, bearPrice: 98, bullPrice: 118, planOutcome: { tp1Pct: 69 } }
            }
        },
        ...overrides
    });
}

test('Self-Audit (1): buildAuditRecord filters strictly for fresh 70+ breakouts and deduplicates cleanly', () => {
    const lowScore = makeBaseSignal({ totalScore: 68 });
    assert.equal(lowScore, null, 'Must reject <70 signals');

    const unbroken = makeBaseSignal({ pat: { name: 'Üçgen', breakoutDir: null } });
    assert.equal(unbroken, null, 'Must reject unbroken setups');

    const late = makeBaseSignal({
        plan: { dir: 'bull', entry: 100, sl: 95, tp1: 107.5, tp2: 115, rr1: 1.5, rr2: 3.0, lowRR: false, priceStatus: { code: 'late_entry' } }
    });
    assert.equal(late, null, 'Must reject stale late_entry signals');

    const rec = makeBaseSignal();
    assert.ok(rec, 'Valid 70+ fresh breakout must produce audit record');
    assert.equal(rec.flags.doubleConfirmed, true);
    assert.equal(rec.scoreBand, '80+');
    assert.equal(rec.adxRegime, 'Güçlü Trend');
    assert.equal(rec.forecast.grade, 'A');

    // Deduplication
    const r1 = appendAuditRecordIfNew([], rec);
    assert.equal(r1.added, true);
    assert.equal(r1.records.length, 1);

    const dup = makeBaseSignal({ signalBarTime: 1000 + 86400 });
    const r2 = appendAuditRecordIfNew(r1.records, dup);
    assert.equal(r2.added, false, 'Open duplicate signal for same symbol/tf/dir/pattern must not be added twice');
    assert.equal(r2.records.length, 1);
});

test('Self-Audit (2): chronological verification detects TP2, TP1_BE, Stop-Hunt (SL->TP1), conservative tie-break, Zombie Expiry, and Forecast accuracy', () => {
    // A) TP2 Win + Forecast directional & corridor hit
    const recA = makeBaseSignal();
    const barsA = [
        { time: 1000, open: 99, high: 101, low: 98, close: 100 },
        { time: 2000, open: 100, high: 103, low: 98, close: 102 },   // MAE = (100-98)/5 = 0.4R
        { time: 3000, open: 102, high: 108, low: 101, close: 107 },  // TP1 hit on bar 2
        { time: 4000, open: 107, high: 116, low: 106, close: 115 },  // TP2 hit on bar 3 -> realizedR = 0.20*1.5 + 0.80*3.0 = 2.70R
        { time: 5000, open: 115, high: 117, low: 113, close: 114 },
        { time: 6000, open: 114, high: 116, low: 112, close: 115 }   // Bar 5 (forecast horizon) -> close 115 > 100 & in [98, 118]
    ];
    const vA = verifyAuditRecordWithBars(recA, barsA);
    assert.equal(vA.status, 'TP2');
    assert.equal(vA.barsToTp1, 2);
    assert.equal(vA.barsToClose, 3);
    assert.equal(vA.maeR, 0.4);
    assert.equal(vA.realizedR, 2.67); // 2.70R - 0.03R komisyon = 2.67
    assert.equal(vA.forecastEvaluated, true);
    assert.equal(vA.forecastDirHit, true);
    assert.equal(vA.forecastCorridorHit, true);

    // B) TP1 hit then reversal to Entry -> TP1_BE partial win (+0.30R - 0.03R = 0.27R)
    const recB = makeBaseSignal();
    const barsB = [
        { time: 2000, open: 100, high: 108, low: 99, close: 107 },
        { time: 3000, open: 107, high: 107, low: 99.5, close: 100 }
    ];
    const vB = verifyAuditRecordWithBars(recB, barsB);
    assert.equal(vB.status, 'TP1_BE');
    assert.equal(vB.realizedR, 0.27);

    // C) Stop-Loss hit + Kıl Payı Stop (Stop-Hunt: recovers to TP1 within 10 bars after SL!)
    const recC = makeBaseSignal();
    const barsC = [
        { time: 2000, open: 100, high: 105.5, low: 99, close: 104 }, // MFE = 1.1R (>= 0.7 * 1.5 near miss!)
        { time: 3000, open: 104, high: 104, low: 94.8, close: 96 },  // Wicked SL (95)
        { time: 4000, open: 96, high: 103, low: 96, close: 102 },
        { time: 5000, open: 102, high: 109, low: 101, close: 108 }    // Recovers and hits TP1 (107.5) 2 bars later!
    ];
    const vC = verifyAuditRecordWithBars(recC, barsC);
    assert.equal(vC.status, 'SL');
    assert.equal(vC.realizedR, -1.03);
    assert.equal(vC.stoppedThenTp1, true, 'Must flag Stop-Hunt when price hits TP1 within 10 bars after SL');

    // D) Conservative tie-breaker: same bar hits both SL and TP1 -> SL wins
    const recD = makeBaseSignal();
    const vD = verifyAuditRecordWithBars(recD, [
        { time: 2000, open: 100, high: 112, low: 94, close: 109 }
    ]);
    assert.equal(vD.status, 'SL');

    // E) Zombie Expiry after 30 flat bars
    const recE = makeBaseSignal();
    const flatBars = Array.from({ length: 32 }, (_, i) => ({
        time: 2000 + i * 1000,
        open: 100, high: 102, low: 98, close: 100.5
    }));
    const vE = verifyAuditRecordWithBars(recE, flatBars, { expiryBars: 30 });
    assert.equal(vE.status, 'EXPIRED');
    assert.equal(vE.barsToClose, 30);
    assert.equal(vE.realizedR, 0.07); // 0.10R - 0.03R komisyon
});

test('Self-Audit (3): computeSelfAuditReport computes A/B lift, Stop-Hunt %, Forecast Exam, Drift alert, CSV/JSON & Calibration Advice', () => {
    // 10 early wins (Double Confirmed, 80+) followed by 6 recent losses (Conflict, 70-74, Stop-Hunts) -> triggers Drift Warning!
    const records = [];
    for (let i = 0; i < 10; i++) {
        records.push({
            id: `w_${i}`,
            recordedAt: 10000 + i * 1000,
            signalBarTime: 1000 + i * 100,
            symbol: 'NVDA',
            marketBucket: 'ABD Teknoloji',
            tf: '1d',
            dir: 'bull',
            patName: 'Yükselen Üçgen',
            score: 84,
            scoreBand: '80+',
            entry: 100, sl: 95, tp1: 107.5, tp2: 115, rr1: 1.5, rr2: 3.0,
            adxRegime: 'Güçlü Trend',
            flags: { doubleConfirmed: true, forecastConflict: false, retestConfirmed: true, trendAligned: true, obvAligned: true, strongVolume: true },
            forecast: { grade: 'A', dir: 'bull', horizon: 10 },
            status: 'TP2',
            realizedR: 2.25,
            maeR: 0.3,
            mfeR: 3.1,
            barsToTp1: 4,
            stoppedThenTp1: false,
            forecastEvaluated: true,
            forecastDirHit: true,
            forecastCorridorHit: true
        });
    }
    for (let i = 0; i < 6; i++) {
        records.push({
            id: `l_${i}`,
            recordedAt: 50000 + i * 1000,
            signalBarTime: 5000 + i * 100,
            symbol: 'BTCUSDT',
            marketBucket: 'Kripto',
            tf: '15m',
            dir: 'bear',
            patName: 'Alçalan Üçgen',
            score: 72,
            scoreBand: '70–74',
            entry: 100, sl: 105, tp1: 92.5, tp2: 85, rr1: 1.5, rr2: 3.0,
            adxRegime: 'Yatay / Zayıf',
            flags: { doubleConfirmed: false, forecastConflict: true, retestConfirmed: false, trendAligned: false, obvAligned: false, strongVolume: false },
            forecast: { grade: 'C', dir: 'bull', horizon: 10 },
            status: 'SL',
            realizedR: -1.0,
            maeR: 1.0,
            mfeR: 1.2, // near miss >= 0.7*1.5
            barsToTp1: null,
            stoppedThenTp1: i < 4, // 4 of 6 SLs = 67% stop-hunt!
            forecastEvaluated: true,
            forecastDirHit: false,
            forecastCorridorHit: false
        });
    }

    const rep = computeSelfAuditReport(records);
    assert.equal(rep.total, 16);
    assert.equal(rep.closedCount, 16);
    assert.equal(rep.winRate, 63); // 10/16 = 62.5 -> 63
    assert.equal(rep.netR, 16.5);  // 22.5 - 6.0
    assert.equal(rep.stopHuntRatePct, 67);
    assert.equal(rep.nearMissRatePct, 100);
    assert.equal(rep.avgBarsToTp1, 4);
    assert.equal(rep.drift.status, 'warning', '6 recent consecutive losses vs 63% baseline must trigger drift warning');

    const dblComp = rep.componentAudit.find(c => c.label.includes('Çifte Onaylı'));
    const confComp = rep.componentAudit.find(c => c.label.includes('Tahmin Çatışmalı'));
    assert.equal(dblComp.winRate, 100);
    assert.equal(confComp.winRate, 0);
    assert.equal(rep.forecastAudit.byGrade.find(g => g.grade === 'A').dirHitRate, 100);

    // Deterministic calibration advice must catch Stop-Hunt, Conflict, Score 70-74, and Drift
    const adv = buildDeterministicAuditAdvice(rep);
    assert.ok(adv.findings.some(f => f.includes('stop sonrası 10 mum içinde')));
    assert.ok(adv.calibrations.length >= 3);

    // JSON export/import roundtrip & CSV UTF-8 BOM
    const jsonTxt = exportAuditJson(records);
    const merged = importAuditJson(jsonTxt, records.slice(0, 5));
    assert.equal(merged.added, 11);
    assert.equal(merged.total, 16);

    const csv = exportAuditCsv(records);
    assert.ok(csv.startsWith('\uFEFFTarih,Sembol,'), 'CSV must include UTF-8 BOM for Excel Turkish support');
    assert.ok(csv.includes('NVDA') && csv.includes('BTCUSDT'));

    // AI payload parser + glossary entry
    const parsedAi = parseSelfAuditAdvisorPayload('```json\n{"systemGrade":"A","headline":"Güçlü","summary":"İyi","findings":["F1"],"calibrations":["C1"]}\n```');
    assert.equal(parsedAi.systemGrade, 'A');
    assert.equal(parsedAi.calibrations[0], 'C1');
    assert.ok(CONCEPTS.self_audit && CONCEPTS.self_audit.title.includes('Öz-Denetim'));
});
