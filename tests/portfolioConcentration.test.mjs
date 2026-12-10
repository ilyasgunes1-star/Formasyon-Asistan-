// O6 (docs/mantik-denetimi.md): yoğunlaşma faktörü yalnız gerçekten açık (dolmuş) pozisyonları saymalı
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePortfolioConcentration, classifyAsset } from '../js/impactEngine.js';

test('O6: tetik bekleyen (PENDING), iptal (CANCELLED) ve zaman aşımıyla kapanmış kayıtlar açık pozisyon sayılmaz', () => {
    const cls = classifyAsset('AAPL').assetClass;
    const journal = [
        { symbol: 'MSFT', dir: 'bull', status: 'PENDING' },
        { symbol: 'AMD', dir: 'bull', status: 'CANCELLED' },
        { symbol: 'META', dir: 'bull', status: 'CLOSED', exitReason: 'timeout' }
    ];
    assert.equal(analyzePortfolioConcentration(journal, 'AAPL', cls, 'bull').factor, null);
    const withOpen = [...journal, { symbol: 'NVDA', dir: 'bull', status: 'OPEN' }];
    assert.equal(analyzePortfolioConcentration(withOpen, 'AAPL', cls, 'bull').sameDirPeers, 1);
});
