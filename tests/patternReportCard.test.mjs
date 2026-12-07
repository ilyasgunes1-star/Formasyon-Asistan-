import test from 'node:test';
import assert from 'node:assert/strict';

import {
    createEmptyPatternReportStore,
    ingestBatchBacktestIntoStore,
    lookupPatternReportCard,
    mergePatternReportStores,
    sanitizePatternReportStore,
    patternReportStoreFingerprint,
    classifyGrade,
    formatReportCardForCommittee,
    getPatternReportStoreSummary
} from '../js/patternReportCard.js';
import {
    sanitizeAuditCloudPayload,
    parseAuditCloudPayload,
    parsePatternReportCloudPayload
} from '../js/cloudSyncUtils.js';

function tr(name, conceptKey, dir, runnerR, outcome = 'TP2') {
    return { name, conceptKey, dir, runnerR, rVal: runnerR, outcome, time: 1700000000 };
}

// 20 sembol × 1 Simetrik Üçgen Long (14 kazanç +2R, 6 kayıp -1R) => PF 28/6 = 4.67 -> A
function buildEntries() {
    const entries = [];
    for (let i = 0; i < 20; i++) {
        const win = i < 14;
        entries.push({
            symbol: `SYM${i}`,
            error: null,
            backtest: {
                trades: [
                    tr('Simetrik Üçgen', 'sym_triangle', 'bull', win ? 2 : -1, win ? 'TP2' : 'SL'),
                    tr('Yükselen Takoz', 'rising_wedge', 'bear', -1, 'SL'),
                    tr('Açık İşlem', 'sym_triangle', 'bull', 5, 'OPEN')
                ]
            }
        });
    }
    entries.push({ symbol: 'BAD', error: 'Veri alınamadı', backtest: null });
    return entries;
}

test('classifyGrade eşikleri ve Veri Az kuralı', () => {
    assert.equal(classifyGrade({ trades: 0 }), 'NO_DATA');
    assert.equal(classifyGrade({ trades: 10, pf: 3, netR: 5 }), 'LOW_DATA');
    assert.equal(classifyGrade({ trades: 20, pf: 1.7, netR: 5 }), 'A');
    assert.equal(classifyGrade({ trades: 20, pf: 1.3, netR: 2 }), 'B');
    assert.equal(classifyGrade({ trades: 20, pf: 1.0, netR: 0 }), 'C');
    assert.equal(classifyGrade({ trades: 20, pf: 0.7, netR: -4 }), 'D');
});

test('ingest: OPEN ve hatalı semboller atlanır, piyasa geneli A/D notu doğru', () => {
    const { store, updatedSymbols, totalClosedTrades } = ingestBatchBacktestIntoStore(
        createEmptyPatternReportStore(), buildEntries(), '1d', 1000
    );
    assert.equal(updatedSymbols, 20);
    assert.equal(totalClosedTrades, 40);

    const longCard = lookupPatternReportCard(store, { symbol: 'SYM0', tf: '1d', patternName: 'Simetrik Üçgen', conceptKey: 'sym_triangle', dir: 'bull' });
    assert.equal(longCard.market.trades, 20);
    assert.equal(longCard.market.winRate, 70);
    assert.equal(longCard.grade, 'A');
    assert.equal(longCard.testedSymbolCount, 20);
    assert.equal(longCard.symbolPattern.trades, 1);
    assert.equal(longCard.symbolPattern.wins, 1);

    const shortCard = lookupPatternReportCard(store, { symbol: 'SYM0', tf: '1d', patternName: 'Yükselen Takoz', conceptKey: 'rising_wedge', dir: 'bear' });
    assert.equal(shortCard.grade, 'D');
    assert.equal(shortCard.market.netR, -20);

    // Yön ayrımı: aynı formasyonun Short tarafında veri yok
    const oppCard = lookupPatternReportCard(store, { symbol: 'SYM0', tf: '1d', patternName: 'Simetrik Üçgen', conceptKey: 'sym_triangle', dir: 'bear' });
    assert.equal(oppCard.market.trades, 0);

    // Başka periyotta test yok
    const wk = lookupPatternReportCard(store, { symbol: 'SYM0', tf: '1w', patternName: 'Simetrik Üçgen', conceptKey: 'sym_triangle', dir: 'bull' });
    assert.equal(wk.grade, 'NO_DATA');
});

test('tekrar test çift sayım yapmaz (aynı hisse üzerine yazılır)', () => {
    const first = ingestBatchBacktestIntoStore(createEmptyPatternReportStore(), buildEntries(), '1d', 1000).store;
    const second = ingestBatchBacktestIntoStore(first, buildEntries(), '1d', 2000).store;
    const card = lookupPatternReportCard(second, { symbol: 'SYM1', tf: '1d', patternName: 'Simetrik Üçgen', conceptKey: 'sym_triangle', dir: 'bull' });
    assert.equal(card.market.trades, 20);
    assert.equal(getPatternReportStoreSummary(second).totalSymbols, 20);
});

test('merge: aynı sembolde daha yeni test kazanır, farklı semboller birleşir', () => {
    const a = ingestBatchBacktestIntoStore(createEmptyPatternReportStore(), [
        { symbol: 'AAPL', backtest: { trades: [tr('Bayrak', 'bull_flag', 'bull', -1, 'SL')] } }
    ], '1d', 1000).store;
    const b = ingestBatchBacktestIntoStore(createEmptyPatternReportStore(), [
        { symbol: 'AAPL', backtest: { trades: [tr('Bayrak', 'bull_flag', 'bull', 3, 'TP2')] } },
        { symbol: 'MSFT', backtest: { trades: [tr('Bayrak', 'bull_flag', 'bull', 1, 'TP1')] } }
    ], '1d', 2000).store;
    const merged = mergePatternReportStores(a, b);
    const card = lookupPatternReportCard(merged, { symbol: 'AAPL', tf: '1d', patternName: 'Bayrak', conceptKey: 'bull_flag', dir: 'bull' });
    assert.equal(card.symbolPattern.netR, 3);
    assert.equal(card.testedSymbolCount, 2);
    assert.equal(patternReportStoreFingerprint(mergePatternReportStores(b, a)), patternReportStoreFingerprint(merged));
});

test('sanitize bozuk veriyi temizler', () => {
    const clean = sanitizePatternReportStore({ byTf: { '1d': { symbols: { 'aapl': { ts: 5, p: [['x', 'X', 'b', 0, 0, 0, 0, 0], 'bad'] } } } } });
    assert.deepEqual(clean.byTf['1d'].symbols.AAPL.p, []);
    assert.equal(sanitizePatternReportStore(null).updatedAt, 0);
});

test('bulut zarfı: geriye uyumlu audit + patternReport taşınır ve 650KB altında kalır', () => {
    const store = ingestBatchBacktestIntoStore(createEmptyPatternReportStore(), buildEntries(), '1d', 1000).store;
    const records = [{ id: 'r1', symbol: 'NVDA', entry: 100, recordedAt: 1 }];
    const doc = sanitizeAuditCloudPayload(records, 'owner_uid_1', store);
    assert.ok(doc);
    assert.equal(doc.itemCount, 1);
    assert.equal(parseAuditCloudPayload(doc).length, 1);
    const pr = parsePatternReportCloudPayload(doc);
    assert.ok(pr && pr.byTf['1d']);

    // Eski format (düz dizi) hâlâ okunur, karne yok
    const legacy = sanitizeAuditCloudPayload(records, 'owner_uid_1');
    assert.equal(parseAuditCloudPayload(legacy).length, 1);
    assert.equal(parsePatternReportCloudPayload(legacy), null);

    // 700 hisse × 12 formasyon ölçek testi
    const big = [];
    for (let i = 0; i < 700; i++) {
        const trades = [];
        for (let k = 0; k < 12; k++) trades.push(tr(`Formasyon ${k}`, `pat_${k}`, k % 2 ? 'bear' : 'bull', k % 3 ? 1.5 : -1));
        big.push({ symbol: `S${i}`, backtest: { trades } });
    }
    const bigStore = ingestBatchBacktestIntoStore(createEmptyPatternReportStore(), big, '1d', 1000).store;
    const bigDoc = sanitizeAuditCloudPayload(records, 'owner_uid_1', bigStore);
    assert.ok(bigDoc && bigDoc.payloadJson.length < 650000);
});

test('4 Ajanlı Kurul özeti: güvenilirlik bayrağı ve hisse notu', () => {
    const store = ingestBatchBacktestIntoStore(createEmptyPatternReportStore(), buildEntries(), '1d', 1000).store;
    const card = lookupPatternReportCard(store, { symbol: 'SYM3', tf: '1d', patternName: 'Simetrik Üçgen', conceptKey: 'sym_triangle', dir: 'bull' });
    const brief = formatReportCardForCommittee(card);
    assert.equal(brief.grade, 'A');
    assert.equal(brief.marketStats.statisticallyReliable, true);
    assert.match(brief.symbolPatternStats.note, /örneklem az/);
    assert.equal(formatReportCardForCommittee(lookupPatternReportCard(createEmptyPatternReportStore(), { symbol: 'X' })), null);
});
