import test from 'node:test';
import assert from 'node:assert/strict';

import {
    RADAR_CATEGORIES,
    RADAR_UNIVERSES,
    getRadarUniverse,
    getRadarUniversesByCategory,
    getRadarUniverseSymbols,
    getRadarScanThrottle,
    isRadarItemActionable,
    isRadarItemDoubleConfirmed,
    isRadarItemWatchlist,
    calcRadarMarketPulse,
    resampleToUpperTf,
    filterAndSortRadarResults,
    buildRadarBatchChatPrompt
} from '../js/radarUniverses.js';
import { getBenchmarkSpec } from '../js/dataService.js';
import { aggregateBatchBacktest } from '../js/tradePlanAndBacktest.js';

test('Radar Universes: all 14 global standard markets across 5 categories exist with clean, unique tickers', () => {
    const catIds = RADAR_CATEGORIES.map(c => c.id);
    assert.deepEqual(catIds, ['favorites', 'us', 'bist', 'crypto', 'global']);

    const ids = RADAR_UNIVERSES.map(u => u.id);
    assert.deepEqual(ids, [
        'favorites',
        'nasdaq100', 'nasdaq200', 'sp500_top', 'sp500', 'us_mid_small', 'us_thematic',
        'bist30', 'bist100', 'bist200',
        'crypto50', 'crypto150',
        'europe50', 'global_macro'
    ]);

    // Every universe must belong to a valid category
    for (const c of RADAR_CATEGORIES) {
        assert.ok(getRadarUniversesByCategory(c.id).length >= 1, `Category ${c.id} must have >=1 universe`);
    }

    const nasdaq100 = getRadarUniverseSymbols('nasdaq100');
    assert.equal(nasdaq100.length, 100);
    assert.equal(new Set(nasdaq100).size, 100);
    assert.ok(nasdaq100.includes('NVDA') && nasdaq100.includes('AAPL') && nasdaq100.includes('MSFT'));

    const nasdaq200 = getRadarUniverseSymbols('nasdaq200');
    assert.equal(nasdaq200.length, 200, `Expected 200 Nasdaq-200 symbols, got ${nasdaq200.length}`);
    assert.equal(new Set(nasdaq200).size, 200, 'Nasdaq-200 must have zero duplicates');
    assert.ok(nasdaq200.includes('NVDA') && nasdaq200.includes('RKLB') && nasdaq200.includes('SOFI'));

    const sp100 = getRadarUniverseSymbols('sp500_top');
    assert.equal(sp100.length, 100, `Expected 100 S&P 100 symbols, got ${sp100.length}`);
    assert.equal(new Set(sp100).size, 100);
    assert.ok(sp100.includes('BRK-B') && sp100.includes('JPM') && sp100.includes('LLY'));

    const sp500 = getRadarUniverseSymbols('sp500');
    assert.ok(sp500.length >= 495 && sp500.length <= 510, `Expected ~500 S&P 500 symbols, got ${sp500.length}`);
    assert.equal(new Set(sp500).size, sp500.length, 'S&P 500 must have zero duplicates');
    assert.ok(sp500.includes('BRK-B') && sp500.includes('BF-B') && sp500.includes('NVDA'));

    const midSmall = getRadarUniverseSymbols('us_mid_small');
    assert.equal(midSmall.length, 250, `Expected 250 Mid/Small symbols, got ${midSmall.length}`);
    assert.equal(new Set(midSmall).size, 250, 'Mid/Small 250 must have zero duplicates');
    assert.ok(midSmall.includes('CAVA') && midSmall.includes('HIMS') && midSmall.includes('XYZ') && midSmall.includes('NBIS') && midSmall.includes('SNDK'));

    const thematic = getRadarUniverseSymbols('us_thematic');
    assert.equal(thematic.length, 120, `Expected 120 US Thematic symbols, got ${thematic.length}`);
    assert.equal(new Set(thematic).size, 120, 'US Thematic 120 must have zero duplicates');
    assert.ok(thematic.includes('NVDA') && thematic.includes('RKLB') && thematic.includes('OKLO') && thematic.includes('IREN') && thematic.includes('SNDK') && thematic.includes('BABA'));

    const bist30 = getRadarUniverseSymbols('bist30');
    assert.equal(bist30.length, 30);
    assert.ok(bist30.every(s => s.endsWith('.IS')));

    const bist100 = getRadarUniverseSymbols('bist100');
    assert.equal(bist100.length, 100);
    assert.equal(new Set(bist100).size, 100);
    assert.ok(bist100.every(s => s.endsWith('.IS')));
    assert.ok(bist100.includes('THYAO.IS') && bist100.includes('ASELS.IS') && bist100.includes('GARAN.IS'));

    const bist200 = getRadarUniverseSymbols('bist200');
    assert.equal(bist200.length, 200, `Expected 200 BIST-200 symbols, got ${bist200.length}`);
    assert.equal(new Set(bist200).size, 200, 'BIST-200 must have zero duplicates');
    assert.ok(bist200.every(s => s.endsWith('.IS')));

    const crypto50 = getRadarUniverseSymbols('crypto50');
    assert.equal(crypto50.length, 50);
    assert.equal(new Set(crypto50).size, 50);
    assert.ok(crypto50.every(s => s.endsWith('USDT')));
    assert.ok(crypto50.includes('BTCUSDT') && crypto50.includes('ETHUSDT') && crypto50.includes('SOLUSDT'));

    const crypto150 = getRadarUniverseSymbols('crypto150');
    assert.equal(crypto150.length, 150, `Expected 150 Crypto Top 150 symbols, got ${crypto150.length}`);
    assert.equal(new Set(crypto150).size, 150);
    assert.ok(crypto150.every(s => s.endsWith('USDT')));

    const euro50 = getRadarUniverseSymbols('europe50');
    assert.equal(euro50.length, 50);
    assert.equal(new Set(euro50).size, 50);
    assert.ok(euro50.includes('SAP.DE') && euro50.includes('ASML.AS') && euro50.includes('MC.PA') && euro50.includes('NOVO-B.CO'));
    assert.equal(getBenchmarkSpec('SAP.DE').symbol, '^STOXX50E', 'European stocks must benchmark against Euro Stoxx 50');

    const macro50 = getRadarUniverseSymbols('global_macro');
    assert.equal(macro50.length, 50);
    assert.equal(new Set(macro50).size, 50);
    assert.ok(macro50.includes('GC=F') && macro50.includes('TRY=X') && macro50.includes('XLK') && macro50.includes('^STOXX50E'));

    // Smart throttle scaling
    const thCrypto = getRadarScanThrottle(getRadarUniverse('crypto150'), 150);
    assert.equal(thCrypto.concurrency, 6);
    assert.equal(thCrypto.delayMs, 0);
    const thSp500 = getRadarScanThrottle(getRadarUniverse('sp500'), 501);
    assert.equal(thSp500.concurrency, 3);
    assert.ok(thSp500.delayMs >= 100 && thSp500.maxRetries === 1);

    const favs = getRadarUniverseSymbols('favorites', ['nvda', 'NVDA', 'thyao.is', '']);
    assert.deepEqual(favs, ['NVDA', 'THYAO.IS']);
    assert.equal(getRadarUniverse('unknown').id, 'favorites');
});

test('Radar Results Filter: defaults strictly to 70+ fresh/actionable setups (excluding TP1/TP2/SL/Late/LowRR)', () => {
    const sample = [
        { symbol: 'ERR', error: 'timeout', totalScore: -1, hasBreakout: false },
        { symbol: 'LOW', error: null, totalScore: 54, hasBreakout: true, statusCode: 'entry_retest' },
        { symbol: 'MID', error: null, totalScore: 69, hasBreakout: true, statusCode: 'entry_retest' },
        { symbol: 'TP1DONE', error: null, totalScore: 92, hasBreakout: true, statusCode: 'tp1_hit' },
        { symbol: 'TP2DONE', error: null, totalScore: 95, hasBreakout: true, statusCode: 'tp2_hit' },
        { symbol: 'STOPPED', error: null, totalScore: 81, hasBreakout: true, statusCode: 'sl_zone' },
        { symbol: 'LATE', error: null, totalScore: 86, hasBreakout: true, statusCode: 'late_entry' },
        { symbol: 'LOWRR', error: null, totalScore: 78, hasBreakout: true, statusCode: 'entry_retest', plan: { lowRR: true } },
        { symbol: 'FRESH_SQ', error: null, totalScore: 74, hasBreakout: false, statusCode: 'awaiting_breakout', plan: { lowRR: false } },
        { symbol: 'FRESH_BO', error: null, totalScore: 84, hasBreakout: true, statusCode: 'entry_retest', plan: { lowRR: false } }
    ];

    assert.equal(isRadarItemActionable(sample[3]), false, 'tp1_hit must not be actionable');
    assert.equal(isRadarItemActionable(sample[4]), false, 'tp2_hit must not be actionable');
    assert.equal(isRadarItemActionable(sample[5]), false, 'sl_zone must not be actionable');
    assert.equal(isRadarItemActionable(sample[6]), false, 'late_entry must not be actionable');
    assert.equal(isRadarItemActionable(sample[7]), false, 'lowRR must not be actionable');
    assert.equal(isRadarItemActionable(sample[8]), true, 'awaiting_breakout must be actionable');
    assert.equal(isRadarItemActionable(sample[9]), true, 'entry_retest must be actionable');

    const freshStrong = filterAndSortRadarResults(sample);
    assert.deepEqual(
        freshStrong.map(x => x.symbol),
        ['FRESH_BO', 'FRESH_SQ'],
        'Default filter must keep only >= 70 fresh actionable opportunities'
    );

    const all70IncludingStale = filterAndSortRadarResults(sample, { onlyStrong70: true, onlyActionable: false });
    assert.equal(all70IncludingStale.length, 7);
    assert.equal(all70IncludingStale[0].symbol, 'TP2DONE');
});

test('Radar Upper-TF Resampler: accurately aggregates 1d->1w (Monday-aligned) and 4h->1d OHLCV', () => {
    // 2025-01-06 is Monday 00:00 UTC -> 1736121600
    const mon = 1736121600;
    const daily = [];
    for (let d = 0; d < 10; d++) {
        // 5 weekdays of week 1 (Mon-Fri) + 5 weekdays of week 2 (Mon-Fri)
        const offsetDays = d < 5 ? d : d + 2;
        daily.push({
            time: mon + offsetDays * 86400,
            open: 100 + d,
            high: 105 + d,
            low: 95 + d,
            close: 102 + d,
            volume: 1000
        });
    }
    const weekly = resampleToUpperTf(daily, '1d');
    assert.equal(weekly.length, 2, '10 trading days across 2 Mon-Fri weeks must produce 2 weekly bars');
    assert.equal(weekly[0].open, 100);
    assert.equal(weekly[0].high, 109);
    assert.equal(weekly[0].low, 95);
    assert.equal(weekly[0].close, 106);
    assert.equal(weekly[0].volume, 5000);
    assert.equal(weekly[1].open, 105);
    assert.equal(weekly[1].close, 111);
    assert.equal(weekly[1].volume, 5000);

    // 4h -> 1d (6 bars per UTC day * 2 days = 12 bars -> 2 daily bars)
    const bars4h = Array.from({ length: 12 }, (_, i) => ({
        time: mon + i * 4 * 3600,
        open: 50 + i,
        high: 52 + i,
        low: 48 + i,
        close: 51 + i,
        volume: 500
    }));
    const dBars = resampleToUpperTf(bars4h, '4h');
    assert.equal(dBars.length, 2);
    assert.equal(dBars[0].volume, 3000);
    assert.equal(dBars[1].volume, 3000);
});

test('Batch Backtest Aggregator: accurately computes KPIs, LONG/SHORT split, pattern leaderboard, drawdown and symbol rankings', () => {
    const entries = [
        { symbol: 'FAIL', error: 'timeout', backtest: null },
        {
            symbol: 'NVDA',
            error: null,
            backtest: {
                allTrades: [
                    { time: 100, dir: 'bull', conceptKey: 'asc_triangle', name: 'Yükselen Üçgen', outcome: 'TP2', rVal: 2.4 },
                    { time: 300, dir: 'bull', conceptKey: 'bull_flag', name: 'Boğa Bayrağı', outcome: 'TP1', rVal: 1.1 },
                    { time: 500, dir: 'bull', conceptKey: 'asc_triangle', name: 'Yükselen Üçgen', outcome: 'OPEN', rVal: 0 }
                ]
            }
        },
        {
            symbol: 'AAPL',
            error: null,
            backtest: {
                allTrades: [
                    { time: 200, dir: 'bear', conceptKey: 'desc_triangle', name: 'Alçalan Üçgen', outcome: 'SL', rVal: -1.0 },
                    { time: 250, dir: 'bear', conceptKey: 'desc_triangle', name: 'Alçalan Üçgen', outcome: 'SL', rVal: -1.0 },
                    { time: 400, dir: 'bull', conceptKey: 'asc_triangle', name: 'Yükselen Üçgen', outcome: 'TP2', rVal: 2.0 }
                ]
            }
        },
        {
            symbol: 'WEAK',
            error: null,
            backtest: {
                allTrades: [
                    { time: 350, dir: 'bear', conceptKey: 'desc_triangle', name: 'Alçalan Üçgen', outcome: 'SL', rVal: -1.0 },
                    { time: 450, dir: 'bull', conceptKey: 'bull_flag', name: 'Boğa Bayrağı', outcome: 'SL', rVal: -1.0 }
                ]
            }
        }
    ];

    const agg = aggregateBatchBacktest(entries);
    assert.equal(agg.symbolsTested, 3);
    assert.equal(agg.symbolsWithTrades, 3);
    assert.equal(agg.total, 8);
    assert.equal(agg.open, 1);
    assert.equal(agg.closed, 7);
    assert.equal(agg.wins, 3);
    assert.equal(agg.tp2, 2);
    assert.equal(agg.tp1, 1);
    assert.equal(agg.sl, 4);
    assert.equal(agg.winRate, 43); // Math.round(3/7 * 100)
    assert.equal(agg.netR, 1.5);   // 2.4 + 1.1 + 2.0 - 4.0 = 1.5
    assert.equal(agg.profitFactor, 1.38); // 5.5 / 4.0 = 1.375 -> 1.38
    assert.equal(agg.expectancyR, 0.21);  // 1.5 / 7 = 0.214 -> 0.21

    // Chronological order: 100(+2.4), 200(-1), 250(-1), 300(+1.1), 350(-1), 400(+2.0), 450(-1)
    // Equity: 2.4 -> 1.4 -> 0.4 (dd=2.0, streak=2) -> 1.5 -> 0.5 -> 2.5 -> 1.5
    assert.equal(agg.maxConsecLoss, 2);
    assert.equal(agg.maxDrawdownR, 2);

    // Direction breakdown
    assert.equal(agg.byDir.bull.closed, 4);
    assert.equal(agg.byDir.bull.wins, 3);
    assert.equal(agg.byDir.bull.winRate, 75);
    assert.equal(agg.byDir.bull.netR, 4.5);

    assert.equal(agg.byDir.bear.closed, 3);
    assert.equal(agg.byDir.bear.wins, 0);
    assert.equal(agg.byDir.bear.winRate, 0);
    assert.equal(agg.byDir.bear.netR, -3);

    // Pattern leaderboard sorted by netR desc
    assert.equal(agg.byPatternList.length, 3);
    assert.equal(agg.byPatternList[0].conceptKey, 'asc_triangle');
    assert.equal(agg.byPatternList[0].netR, 4.4);
    assert.equal(agg.byPatternList[0].winRate, 100);
    assert.equal(agg.byPatternList[2].conceptKey, 'desc_triangle');
    assert.equal(agg.byPatternList[2].netR, -3);

    // Symbol rankings (closed >= 2)
    assert.equal(agg.topSymbols[0].symbol, 'NVDA');
    assert.equal(agg.topSymbols[0].netR, 3.5);
    assert.equal(agg.weakSymbols.length, 1);
    assert.equal(agg.weakSymbols[0].symbol, 'WEAK');
    assert.equal(agg.weakSymbols[0].netR, -2);
});

test('Radar v2: Double Confirmation, Watchlist, Market Pulse & Smart Preset/Direction/Sort filtering', () => {
    const sample = [
        { symbol: 'ERR', error: 'timeout', totalScore: -1, hasBreakout: false },
        {
            symbol: 'NVDA',
            error: null,
            dir: 'bull',
            totalScore: 86,
            hasBreakout: true,
            statusCode: 'entry_retest',
            plan: { lowRR: false, rr1: 1.4, rr2: 2.6, entry: 120, sl: 112, tp1: 131, tp2: 141 },
            forecastGrade: 'A',
            forecastDir: 'bull',
            forecastUpPct: 71,
            forecastDownPct: 29,
            forecastTp1Pct: 68,
            forecastSlPct: 24,
            forecastAsymmetry: 1.9
        },
        {
            symbol: 'TSLA',
            error: null,
            dir: 'bear',
            totalScore: 78,
            hasBreakout: true,
            statusCode: 'entry_retest',
            plan: { lowRR: false, rr1: 1.6, rr2: 3.4, entry: 210, sl: 222, tp1: 191, tp2: 169 },
            forecastGrade: 'B',
            forecastDir: 'bear',
            forecastUpPct: 33,
            forecastDownPct: 67,
            forecastTp1Pct: 72,
            forecastSlPct: 21,
            forecastAsymmetry: 0.45 // Bearish asymmetry (< 1 -> inverted = 2.22 > 1.9!)
        },
        {
            symbol: 'CONFLICT',
            error: null,
            dir: 'bull',
            totalScore: 74,
            hasBreakout: true,
            statusCode: 'entry_retest',
            plan: { lowRR: false, rr1: 1.2, rr2: 2.1 },
            forecastGrade: 'A',
            forecastDir: 'bear',
            forecastUpPct: 32,
            forecastDownPct: 68,
            forecastTp1Pct: 40,
            forecastSlPct: 55,
            forecastAsymmetry: 0.7
        },
        {
            symbol: 'WATCH_OK',
            error: null,
            dir: 'bull',
            totalScore: 64,
            hasBreakout: false,
            statusCode: 'awaiting_breakout',
            plan: { lowRR: false, rr1: 1.3, rr2: 2.5 },
            forecastGrade: 'B',
            forecastDir: 'bull',
            forecastTp1Pct: 61,
            forecastAsymmetry: 1.5
        },
        {
            symbol: 'WATCH_LOW',
            error: null,
            dir: 'bull',
            totalScore: 54,
            hasBreakout: false,
            statusCode: 'awaiting_breakout',
            plan: { lowRR: false, rr1: 1.1, rr2: 2.0 }
        },
        {
            symbol: 'STALE_DOUBLE',
            error: null,
            dir: 'bull',
            totalScore: 90,
            hasBreakout: true,
            statusCode: 'tp1_hit',
            plan: { lowRR: false, rr1: 1.5, rr2: 3.0 },
            forecastGrade: 'A',
            forecastDir: 'bull'
        }
    ];

    // Double confirmation rules
    assert.equal(isRadarItemDoubleConfirmed(sample[1]), true, '70+ breakout + Forecast A same dir must be double confirmed');
    assert.equal(isRadarItemDoubleConfirmed(sample[2]), true, '70+ breakout + Forecast B same bear dir must be double confirmed');
    assert.equal(isRadarItemDoubleConfirmed(sample[3]), false, 'Conflicting forecast direction must NOT be double confirmed');
    assert.equal(isRadarItemDoubleConfirmed(sample[4]), false, 'Unbroken watchlist item (<70) must NOT be double confirmed');
    assert.equal(isRadarItemDoubleConfirmed(sample[6]), false, 'Stale tp1_hit setup must NOT be double confirmed');

    // Watchlist rules
    assert.equal(isRadarItemWatchlist(sample[4]), true, '58+ awaiting_breakout must be in watchlist');
    assert.equal(isRadarItemWatchlist(sample[5]), false, '<58 awaiting_breakout must be excluded from watchlist');
    assert.equal(isRadarItemWatchlist(sample[1]), false, 'Already broken entry_retest must not be in watchlist');

    // Market pulse summary
    const pulse = calcRadarMarketPulse(sample);
    assert.equal(pulse.scanned, 6);
    assert.equal(pulse.readyCount, 3);
    assert.equal(pulse.readyLong, 2);
    assert.equal(pulse.readyShort, 1);
    assert.equal(pulse.doubleConfirmedCount, 2);
    assert.equal(pulse.watchlistCount, 1);
    assert.ok(pulse.bullBiasPct > 60, `Expected bullish tilt > 60%, got ${pulse.bullBiasPct}`);
    assert.ok(pulse.marketTiltLabel.includes('Boğa'), `Unexpected tilt label: ${pulse.marketTiltLabel}`);

    // Preset filtering
    const ready = filterAndSortRadarResults(sample, { preset: 'ready' });
    assert.deepEqual(ready.map(x => x.symbol), ['NVDA', 'TSLA', 'CONFLICT']);

    const dbl = filterAndSortRadarResults(sample, { preset: 'double' });
    assert.deepEqual(dbl.map(x => x.symbol), ['NVDA', 'TSLA']);

    const watch = filterAndSortRadarResults(sample, { preset: 'watchlist' });
    assert.deepEqual(watch.map(x => x.symbol), ['WATCH_OK']);

    // Direction filtering
    const readyShort = filterAndSortRadarResults(sample, { preset: 'ready', dirFilter: 'bear' });
    assert.deepEqual(readyShort.map(x => x.symbol), ['TSLA']);

    const readyLong = filterAndSortRadarResults(sample, { preset: 'ready', dirFilter: 'bull' });
    assert.deepEqual(readyLong.map(x => x.symbol), ['NVDA', 'CONFLICT']);

    // Smart sorting (tp1Prob, rr2, asymmetry including bear inversion)
    const byTp1 = filterAndSortRadarResults(sample, { preset: 'ready', sortBy: 'tp1Prob' });
    assert.deepEqual(byTp1.map(x => x.symbol), ['TSLA', 'NVDA', 'CONFLICT']);

    const byRr2 = filterAndSortRadarResults(sample, { preset: 'ready', sortBy: 'rr2' });
    assert.deepEqual(byRr2.map(x => x.symbol), ['TSLA', 'NVDA', 'CONFLICT']);

    const byAsym = filterAndSortRadarResults(sample, { preset: 'ready', sortBy: 'asymmetry' });
    assert.deepEqual(byAsym.map(x => x.symbol), ['TSLA', 'NVDA', 'CONFLICT']);
});

test('Radar v2: buildRadarBatchChatPrompt generates clean comparative Turkish AI prompt capped at top 5', () => {
    const items = Array.from({ length: 7 }, (_, i) => ({
        symbol: i === 0 ? 'THYAO.IS' : `SYM${i}`,
        symbolInfo: i === 0 ? { name: 'Türk Hava Yolları', currencySymbol: '₺' } : { name: `Şirket ${i}`, currencySymbol: '$' },
        error: null,
        dir: i % 2 === 0 ? 'bull' : 'bear',
        price: 310.5 + i,
        totalScore: 88 - i * 2,
        statusText: 'Giriş / Retest',
        pat: { name: 'Yükselen Üçgen' },
        candle: { found: true, name: 'Boğa Yutan' },
        plan: { entry: 310, sl: 295, tp1: 332, tp2: 355, rr1: 1.47, rr2: 3.0 },
        slMeta: { anchorLabel: 'Son Dip Çapası', atrMultiple: 1.4, roundProtected: '₺300' },
        forecastGrade: 'A',
        forecastHorizon: 10,
        forecastDir: 'bull',
        forecastUpPct: 72,
        forecastDownPct: 28,
        forecastTp1Pct: 69,
        forecastSlPct: 22,
        forecastAsymmetry: 1.85,
        forecastInvalidation: 298,
        capReasons: i === 1 ? ['Kırılım Bekliyor'] : []
    }));

    const pulse = {
        scanned: 100,
        readyCount: 7,
        readyLong: 5,
        readyShort: 2,
        watchlistCount: 9,
        doubleConfirmedCount: 3,
        marketTiltLabel: '%71 Boğa Ağırlıklı'
    };

    const prompt = buildRadarBatchChatPrompt(items, {
        universeLabel: 'BIST 100',
        timeframe: '1d',
        pulse
    });

    assert.ok(prompt.includes('BIST 100 (1D)'), 'Should include universe and uppercase timeframe');
    assert.ok(prompt.includes('=== PİYASA NABZI (BIST 100) ==='), 'Should include market pulse section');
    assert.ok(prompt.includes('EN GÜÇLÜ 5 RADAR FIRSATI'), 'Should cap to top 5 opportunities');
    assert.ok(prompt.includes('THYAO.IS (Türk Hava Yolları)'), 'Should include company name');
    assert.ok(prompt.includes('₺310.50'), 'Should include currency symbol');
    assert.ok(prompt.includes('Son Dip Çapası, 1.4×ATR, ₺300 korumalı'), 'Should include Stop-Loss v2 metadata');
    assert.ok(prompt.includes('Önce TP1 %69 vs Stop %22'), 'Should include Forecast TP1 vs SL odds');
    assert.ok(prompt.includes('Güvenlik Tavanı: Kırılım Bekliyor'), 'Should include cap warnings');
    assert.ok(!prompt.includes('SYM5'), 'Should not include 6th item');
    assert.ok(!prompt.includes('SYM6'), 'Should not include 7th item');
});


