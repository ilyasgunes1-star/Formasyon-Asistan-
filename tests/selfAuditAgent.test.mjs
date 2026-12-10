import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildAuditRecord,
    appendAuditRecordIfNew,
    verifyAuditRecordWithBars,
    computeSelfAuditReport,
    exportAuditJson,
    importAuditJson,
    exportAuditCsv
} from '../js/selfAuditAgent.js';
import { CONCEPTS } from '../js/glossaryData.js';

function makeBaseSignal(overrides = {}) {
    return buildAuditRecord({
        symbol: 'NVDA',
        tf: '1d',
        source: 'radar',
        signalBarTime: 1000,
        price: 100,
        pat: { name: 'Yükselen Üçgen', breakoutDir: 'bull', quality: 82, retestConfirmed: true, isStrongBreakoutClose: true },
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
        ...overrides
    });
}

test('Self-Audit (1): buildAuditRecord yalnız taze onaylı kırılımları kaydeder ve tekrarları ayıklar', () => {
    const prelim = makeBaseSignal({ pat: { name: 'Üçgen', breakoutDir: 'bull', isPreliminaryBreakout: true } });
    assert.equal(prelim, null, 'Ön sinyal (canlı mum) kaydedilmez');

    const unbroken = makeBaseSignal({ pat: { name: 'Üçgen', breakoutDir: null } });
    assert.equal(unbroken, null, 'Must reject unbroken setups');

    const late = makeBaseSignal({
        plan: { dir: 'bull', entry: 100, sl: 95, tp1: 107.5, tp2: 115, rr1: 1.5, rr2: 3.0, lowRR: false, priceStatus: { code: 'late_entry' } }
    });
    assert.equal(late, null, 'Must reject stale late_entry signals');

    const rec = makeBaseSignal();
    assert.ok(rec, 'Taze onaylı kırılım kaydedilmeli');
    assert.equal(rec.patQuality, 82);
    assert.equal(rec.flags.retestConfirmed, true);
    assert.equal(rec.flags.strongVolume, true);
    assert.equal(rec.adxRegime, 'Güçlü Trend');
    assert.equal('score' in rec, false);
    assert.equal('forecast' in rec, false);

    // Deduplication
    const r1 = appendAuditRecordIfNew([], rec);
    assert.equal(r1.added, true);
    assert.equal(r1.records.length, 1);

    const dup = makeBaseSignal({ signalBarTime: 1000 + 86400 });
    const r2 = appendAuditRecordIfNew(r1.records, dup);
    assert.equal(r2.added, false, 'Open duplicate signal for same symbol/tf/dir/pattern must not be added twice');
    assert.equal(r2.records.length, 1);
});

test('Self-Audit (2): chronological verification detects TP2, TP1_BE, Stop-Hunt (SL->TP1), conservative tie-break and Zombie Expiry', () => {
    // A) TP2 Win
    const recA = makeBaseSignal();
    const barsA = [
        { time: 1000, open: 99, high: 101, low: 98, close: 100 },
        { time: 2000, open: 100, high: 103, low: 98, close: 102 },   // MAE = (100-98)/5 = 0.4R
        { time: 3000, open: 102, high: 108, low: 101, close: 107 },  // TP1 hit on bar 2
        { time: 4000, open: 107, high: 116, low: 106, close: 115 },  // TP2 hit on bar 3 -> realizedR = 0.20*1.5 + 0.80*3.0 = 2.70R
        { time: 5000, open: 115, high: 117, low: 113, close: 114 },
        { time: 6000, open: 114, high: 116, low: 112, close: 115 } 
    ];
    const vA = verifyAuditRecordWithBars(recA, barsA);
    assert.equal(vA.status, 'TP2');
    assert.equal(vA.barsToTp1, 2);
    assert.equal(vA.barsToClose, 3);
    assert.equal(vA.maeR, 0.4);
    assert.equal(vA.realizedR, 2.67); // 2.70R - 0.03R komisyon = 2.67
    assert.equal('forecastEvaluated' in vA, false);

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

test('Self-Audit (3): computeSelfAuditReport computes Stop-Hunt %, Drift alert, CSV/JSON; legacy shadow records are ignored', () => {
    // 10 early wins followed by 6 recent losses (Stop-Hunts) -> triggers Drift Warning!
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
            patQuality: 84,
            entry: 100, sl: 95, tp1: 107.5, tp2: 115, rr1: 1.5, rr2: 3.0,
            adxRegime: 'Güçlü Trend',
            flags: { retestConfirmed: true, strongVolume: true, liquiditySweep: false },
            status: 'TP2',
            realizedR: 2.25,
            maeR: 0.3,
            mfeR: 3.1,
            barsToTp1: 4,
            stoppedThenTp1: false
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
            patQuality: 66,
            entry: 100, sl: 105, tp1: 92.5, tp2: 85, rr1: 1.5, rr2: 3.0,
            adxRegime: 'Yatay / Zayıf',
            flags: { retestConfirmed: false, strongVolume: false, liquiditySweep: false },
            status: 'SL',
            realizedR: -1.0,
            maeR: 1.0,
            mfeR: 1.2, // near miss >= 0.7*1.5
            barsToTp1: null,
            stoppedThenTp1: i < 4 // 4 of 6 SLs = 67% stop-hunt!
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

    assert.equal('componentAudit' in rep, false);
    assert.equal('forecastAudit' in rep, false);
    assert.equal(rep.byPattern.length, 2);

    // Eski gölge (isShadow) kayıtlar rapora girmez
    const withShadow = computeSelfAuditReport([...records, { ...records[0], id: 'sh_1', isShadow: true }]);
    assert.equal(withShadow.total, 16);

    // JSON export/import roundtrip & CSV UTF-8 BOM
    const jsonTxt = exportAuditJson(records);
    const merged = importAuditJson(jsonTxt, records.slice(0, 5));
    assert.equal(merged.added, 11);
    assert.equal(merged.total, 16);

    const csv = exportAuditCsv(records);
    assert.ok(csv.startsWith('\uFEFFTarih,Sembol,'), 'CSV must include UTF-8 BOM for Excel Turkish support');
    assert.ok(csv.includes('NVDA') && csv.includes('BTCUSDT'));

    // Sözlük kaydı
    assert.ok(CONCEPTS.self_audit && CONCEPTS.self_audit.title.includes('Öz-Denetim'));
});
