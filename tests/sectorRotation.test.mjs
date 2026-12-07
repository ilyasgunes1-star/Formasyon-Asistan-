import test from 'node:test';
import assert from 'node:assert/strict';

import {
    US_SECTOR_ETFS,
    resolveStockSectorEtf,
    rankUsSectors,
    getStockSectorBadgeInfo
} from '../js/sectorRotation.js';

function makeTrendBars(n, startPrice, endPrice) {
    const bars = [];
    const baseTime = 1700000000;
    for (let i = 0; i < n; i++) {
        const t = i / Math.max(1, n - 1);
        const close = startPrice + (endPrice - startPrice) * t;
        bars.push({
            time: baseTime + i * 86400,
            open: close * 0.998,
            high: close * 1.005,
            low: close * 0.995,
            close,
            volume: 1_000_000
        });
    }
    return bars;
}

test('US_SECTOR_ETFS contains 12 US sector ETFs including SMH and 11 S&P 500 sectors', () => {
    assert.equal(US_SECTOR_ETFS.length, 12);
    const codes = US_SECTOR_ETFS.map(x => x.etf);
    for (const req of ['SMH', 'XLK', 'XLC', 'XLY', 'XLF', 'XLI', 'XLV', 'XLE', 'XLU', 'XLP', 'XLB', 'XLRE']) {
        assert.ok(codes.includes(req), `Missing ${req}`);
    }
});

test('resolveStockSectorEtf maps US stocks and Yahoo sector fallbacks cleanly', () => {
    assert.equal(resolveStockSectorEtf('nvda'), 'SMH');
    assert.equal(resolveStockSectorEtf(' AAPL '), 'XLK');
    assert.equal(resolveStockSectorEtf('META'), 'XLC');
    assert.equal(resolveStockSectorEtf('AMZN'), 'XLY');
    assert.equal(resolveStockSectorEtf('JPM'), 'XLF');
    assert.equal(resolveStockSectorEtf('CAT'), 'XLI');
    assert.equal(resolveStockSectorEtf('LLY'), 'XLV');
    assert.equal(resolveStockSectorEtf('XOM'), 'XLE');
    assert.equal(resolveStockSectorEtf('CEG'), 'XLU');
    assert.equal(resolveStockSectorEtf('COST'), 'XLP');
    assert.equal(resolveStockSectorEtf('LIN'), 'XLB');
    assert.equal(resolveStockSectorEtf('PLD'), 'XLRE');
    // Fallback to Yahoo sector string for unmapped small-cap ticker
    assert.equal(resolveStockSectorEtf('ZZZZ', 'Healthcare'), 'XLV');
    assert.equal(resolveStockSectorEtf('YYYY', 'Technology'), 'XLK');
    assert.equal(resolveStockSectorEtf('UNKNOWN'), null);
});

test('rankUsSectors ranks leaders above SPY and marks weak downtrending sectors as lagging', () => {
    const spyBars = makeTrendBars(80, 100, 106); // +6% total
    const sectorBarsMap = {
        SMH:  makeTrendBars(80, 100, 136), // strongest leader
        XLK:  makeTrendBars(80, 100, 124), // #2 leader
        XLI:  makeTrendBars(80, 100, 118), // #3 leader
        XLC:  makeTrendBars(80, 100, 112),
        XLF:  makeTrendBars(80, 100, 108),
        XLY:  makeTrendBars(80, 100, 106),
        XLV:  makeTrendBars(80, 100, 104),
        XLU:  makeTrendBars(80, 100, 102),
        XLP:  makeTrendBars(80, 100, 100),
        XLB:  makeTrendBars(80, 100, 96),
        XLRE: makeTrendBars(80, 100, 92),
        XLE:  makeTrendBars(80, 100, 84)   // weakest lagging
    };

    const rep = rankUsSectors(sectorBarsMap, spyBars);
    assert.equal(rep.ready, true);
    assert.equal(rep.list.length, 12);
    assert.equal(rep.list[0].etf, 'SMH');
    assert.equal(rep.list[0].rank, 1);
    assert.equal(rep.list[0].tier, 'leader');
    assert.equal(rep.list[0].above50, true);
    assert.ok(rep.list[0].rs20 > 0);
    assert.deepEqual(rep.leaders.map(x => x.etf), ['SMH', 'XLK', 'XLI']);

    const xle = rep.byEtf.XLE;
    assert.equal(xle.rank, 12);
    assert.equal(xle.tier, 'lagging');
    assert.equal(xle.above50, false);
    assert.ok(xle.rs20 < 0);
});

test('getStockSectorBadgeInfo returns leader/lagging/neutral badges and null when unready', () => {
    assert.equal(getStockSectorBadgeInfo('NVDA', null), null);
    assert.equal(getStockSectorBadgeInfo('NVDA', { ready: false }), null);

    const spyBars = makeTrendBars(80, 100, 106);
    const sectorBarsMap = {
        SMH: makeTrendBars(80, 100, 136),
        XLK: makeTrendBars(80, 100, 124),
        XLI: makeTrendBars(80, 100, 118),
        XLF: makeTrendBars(80, 100, 108),
        XLP: makeTrendBars(80, 100, 100),
        XLE: makeTrendBars(80, 100, 84)
    };
    const rep = rankUsSectors(sectorBarsMap, spyBars);

    const nvdaBadge = getStockSectorBadgeInfo('NVDA', rep);
    assert.ok(nvdaBadge);
    assert.equal(nvdaBadge.tone, 'emerald');
    assert.equal(nvdaBadge.shortBadge, '🔥 SMH #1');
    assert.match(nvdaBadge.fullBadge, /Lider Sektör/);

    const xomBadge = getStockSectorBadgeInfo('XOM', rep);
    assert.ok(xomBadge);
    assert.equal(xomBadge.tone, 'rose');
    assert.equal(xomBadge.shortBadge, '🧊 XLE #6');
    assert.match(xomBadge.fullBadge, /Zayıf Sektör/);

    assert.equal(getStockSectorBadgeInfo('UNKNOWN_TICKER', rep), null);
});
