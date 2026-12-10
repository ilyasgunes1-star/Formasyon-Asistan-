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
    isRadarItemWatchlist,
    isRadarItemConfirmedBreakout,
    isRadarItemReady,
    calcRadarMarketPulse,
    resampleToUpperTf,
    filterAndSortRadarResults,
    buildRadarBatchChatPrompt
} from '../js/radarUniverses.js';
import { getBenchmarkSpec } from '../js/dataService.js';

test('Radar Universes: all 8 US-focused markets across 4 categories exist with clean, unique tickers', () => {
    const catIds = RADAR_CATEGORIES.map(c => c.id);
    assert.deepEqual(catIds, ['favorites', 'us_core', 'us_growth', 'us_etf']);

    const ids = RADAR_UNIVERSES.map(u => u.id);
    assert.deepEqual(ids, [
        'favorites',
        'nasdaq100', 'nasdaq200', 'sp500_top', 'sp500',
        'us_mid_small', 'us_thematic',
        'us_sectors'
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

    const sectors = getRadarUniverseSymbols('us_sectors');
    assert.equal(sectors.length, 28, `Expected 28 US Sector/Macro ETFs, got ${sectors.length}`);
    assert.equal(new Set(sectors).size, 28);
    assert.ok(sectors.includes('SPY') && sectors.includes('QQQ') && sectors.includes('SMH') && sectors.includes('XLK') && sectors.includes('GLD') && sectors.includes('IBIT'));

    // Smart throttle scaling for US Yahoo universes
    const thSectors = getRadarScanThrottle(getRadarUniverse('us_sectors'), 28);
    assert.equal(thSectors.concurrency, 4);
    const thSp500 = getRadarScanThrottle(getRadarUniverse('sp500'), 501);
    assert.equal(thSp500.concurrency, 3);
    assert.ok(thSp500.delayMs >= 100 && thSp500.maxRetries === 1);

    const favs = getRadarUniverseSymbols('favorites', ['nvda', 'NVDA', 'qqq', '']);
    assert.deepEqual(favs, ['NVDA', 'QQQ']);
    assert.equal(getRadarUniverse('unknown').id, 'favorites');
});

test('Radar Results Filter: varsayılan yalnız onaylı kırılımlı taze kurulumlar (TP1/TP2/SL/Geç/Düşük R:R hariç), kaliteye göre sıralı', () => {
    const P = q => ({ name: 'Üçgen', quality: q });
    const sample = [
        { symbol: 'ERR', error: 'timeout', hasBreakout: false },
        { symbol: 'NOPAT', error: null, pat: null, hasBreakout: true, statusCode: 'entry_retest' },
        { symbol: 'PRELIM', error: null, pat: P(90), hasBreakout: true, isPreliminary: true, statusCode: 'entry_retest', plan: { lowRR: false } },
        { symbol: 'TP1DONE', error: null, pat: P(92), hasBreakout: true, statusCode: 'tp1_hit' },
        { symbol: 'TP2DONE', error: null, pat: P(95), hasBreakout: true, statusCode: 'tp2_hit' },
        { symbol: 'STOPPED', error: null, pat: P(81), hasBreakout: true, statusCode: 'sl_zone' },
        { symbol: 'LATE', error: null, pat: P(86), hasBreakout: true, statusCode: 'late_entry' },
        { symbol: 'LOWRR', error: null, pat: P(78), hasBreakout: true, statusCode: 'entry_retest', plan: { lowRR: true } },
        { symbol: 'FRESH_SQ', error: null, pat: P(74), hasBreakout: false, statusCode: 'awaiting_breakout', plan: { lowRR: false } },
        { symbol: 'FRESH_BO', error: null, pat: P(64), hasBreakout: true, statusCode: 'entry_retest', plan: { lowRR: false } },
        { symbol: 'FRESH_BO2', error: null, pat: P(88), hasBreakout: true, statusCode: 'entry_zone', plan: { lowRR: false } }
    ];

    assert.equal(isRadarItemActionable(sample[3]), false, 'tp1_hit must not be actionable');
    assert.equal(isRadarItemActionable(sample[4]), false, 'tp2_hit must not be actionable');
    assert.equal(isRadarItemActionable(sample[5]), false, 'sl_zone must not be actionable');
    assert.equal(isRadarItemActionable(sample[6]), false, 'late_entry must not be actionable');
    assert.equal(isRadarItemActionable(sample[7]), false, 'lowRR must not be actionable');
    assert.equal(isRadarItemActionable(sample[8]), true, 'awaiting_breakout must be actionable');
    assert.equal(isRadarItemActionable(sample[9]), true, 'entry_retest must be actionable');

    assert.equal(isRadarItemConfirmedBreakout(sample[2]), false, 'Ön sinyal onaylı kırılım sayılmaz');
    assert.equal(isRadarItemReady(sample[8]), false, 'Kırılımsız sıkışma hazır değildir');
    assert.equal(isRadarItemReady(sample[9]), true);

    const ready = filterAndSortRadarResults(sample);
    assert.deepEqual(
        ready.map(x => x.symbol),
        ['FRESH_BO2', 'FRESH_BO'],
        'Varsayılan filtre yalnız onaylı kırılımlı taze fırsatları tutar ve formasyon kalitesine göre sıralar'
    );

    const confirmedIncludingStale = filterAndSortRadarResults(sample, { onlyConfirmed: true, onlyActionable: false });
    assert.equal(confirmedIncludingStale.length, 7);
    assert.equal(confirmedIncludingStale[0].symbol, 'TP2DONE');

    const watch = filterAndSortRadarResults(sample, { preset: 'watchlist' });
    assert.ok(watch.some(x => x.symbol === 'FRESH_SQ'), 'İzleme listesi kırılım bekleyen sıkışmayı içerir');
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

test('Radar v2: buildRadarBatchChatPrompt generates clean comparative Turkish AI prompt capped at top 5', () => {
    const items = Array.from({ length: 7 }, (_, i) => ({
        symbol: i === 0 ? 'THYAO.IS' : `SYM${i}`,
        symbolInfo: i === 0 ? { name: 'Türk Hava Yolları', currencySymbol: '₺' } : { name: `Şirket ${i}`, currencySymbol: '$' },
        error: null,
        dir: i % 2 === 0 ? 'bull' : 'bear',
        price: 310.5 + i,
        statusText: 'Giriş / Retest',
        pat: { name: 'Yükselen Üçgen', quality: 90 - i * 2 },
        hasBreakout: true,
        candle: { found: true, name: 'Boğa Yutan' },
        plan: { entry: 310, sl: 295, tp1: 332, tp2: 355, rr1: 1.47, rr2: 3.0 },
        slMeta: { anchorLabel: 'Son Dip Çapası', atrMultiple: 1.4, roundProtected: '₺300' }
    }));

    const pulse = {
        scanned: 100,
        readyCount: 7,
        readyLong: 5,
        readyShort: 2,
        watchlistCount: 9,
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
    assert.ok(!/Güven Skoru|Tahmin|Önce TP1 %/.test(prompt), 'Skor ve tahmin satırları artık yok');
    assert.ok(!prompt.includes('SYM5'), 'Should not include 6th item');
    assert.ok(!prompt.includes('SYM6'), 'Should not include 7th item');
});

