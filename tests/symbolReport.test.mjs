// Sembol raporu (kopyala butonu) birim testleri: talimat + okunur bölümler + tam JSON paketi.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    SYMBOL_REPORT_INSTRUCTION,
    buildSymbolReport,
    buildSymbolReportText,
    extractRecentSwingPivots
} from '../js/symbolReport.js';

function makeBars(n = 80, start = 100) {
    const bars = [];
    let p = start;
    for (let i = 0; i < n; i++) {
        const swing = Math.sin(i / 4) * 2;
        const open = p;
        const close = p + 0.3 + swing * 0.2;
        bars.push({
            time: 1700000000 + i * 86400,
            open,
            high: Math.max(open, close) + 1 + Math.abs(swing) * 0.3,
            low: Math.min(open, close) - 1 - Math.abs(swing) * 0.3,
            close,
            volume: 1000000 + i * 1000
        });
        p = close;
    }
    return bars;
}

const bars = makeBars();

const fullInput = {
    symbol: 'nvda',
    symbolInfo: { name: 'NVIDIA Corp', currency: 'USD', exchange: 'NASDAQ', typeLabel: 'Hisse' },
    timeframe: '1d',
    source: 'Worker / Yahoo',
    bars,
    analysis: {
        totalScore: 82,
        dir: 'bull',
        pat: { name: 'Yükselen Üçgen', breakoutDir: 'bull', score: 30, quality: 81, barCount: 24 },
        plan: { dir: 'bull', entry: 125, sl: 119, tp1: 133, tp2: 141, rr1: 1.33, rr2: 2.67 },
        adaptiveRisk: { badgeLabel: '1.25R Elit Kurulum', multiplier: 1.25, baseRiskPct: 1, suggestedRiskPct: 1.25, reasonTr: 'Çifte onay' },
        impactReport: {
            netScore: 3,
            summaryTr: 'Dış etkenler destekleyici',
            verdictLabel: 'OLUMLU',
            factors: [{ title: 'SPY Korelasyonu', polarity: 'positive', points: 2, reasonTr: 'Lider aynı yönde' }],
            headlines: [{ title: 'Eski başlık', polarity: 'neutral', badgeTr: 'NÖTR' }]
        }
    },
    impactFeed: { newsData: { headlines: [{ title: 'NVDA rekor gelir açıkladı', publisher: 'Reuters', ageHours: 3.4 }] } },
    patternReportCard: { grade: 'B', gradeLabel: 'İyi', pattern: 'Yükselen Üçgen', direction: 'LONG', timeframe: '1D', testedSymbolCount: 40, marketStats: { trades: 120, winRatePct: 58, profitFactor: 1.7, netR: 35 } },
    positionSizing: { qty: 16, riskAmount: 96, tp1Profit: 128, tp2Profit: 256 },
    sizingConfig: { mode: 'budget', equity: 2000, riskPct: 1 },
    optionsPlan: { status: 'ready', badge: 'CALL HAZIR', direction: 'CALL', strategy: 'Long Call', dteLabel: '30–45 DTE', deltaLabel: '0.55–0.65', timeStopLabel: '10 gün', hv20: 38, hv60: 45, hvRatio: 0.84, pricingLabel: 'Prim ucuz', summary: 'Plan uygun', stockStop: 119, stockTp1: 133, maxRiskR: 0.5 },
    usRegime: { badge: 'BOĞA', guidance: 'Long öncelikli', spy: { symbol: 'SPY', above50: true, dist50Pct: 3.1 }, qqq: { symbol: 'QQQ', above50: true, dist50Pct: 4.2 }, vix: { close: 14.2, label: 'VIX 14.2', band: 'low' } },
    flexibleMacroShield: { badge: 'Kalkan Açık', summary: 'SPY EMA50 üstü' },
    sector: { etf: 'SMH', name: 'Yarı İletken', rank: 1, tier: 'leader', rs20: 4.5, fullBadge: '🔥 Lider Sektör: Yarı İletken (SMH #1)', tip: 'En güçlü sektör' },
    generatedAt: '2026-12-09T12:00:00.000Z'
};

test('buildSymbolReport tüm sistem çıktılarını tek pakette toplar', () => {
    const r = buildSymbolReport(fullInput);
    assert.equal(r.symbol, 'NVDA');
    assert.equal(r.generatedAt, '2026-12-09T12:00:00.000Z');
    assert.equal(r.pattern.name, 'Yükselen Üçgen');
    assert.equal(r.tradePlan.entry, 125);
    assert.equal(r.adaptiveRisk.suggestedRiskPct, 1.25);
    assert.equal(r.positionSizing.quantity, 16);
    assert.equal(r.optionsPlan.strategy, 'Long Call');
    assert.equal(r.usRegime.spy.aboveEma50, true);
    assert.equal(r.usRegime.vix.value, 14.2);
    assert.equal(r.usRegime.flexibleMacroShield.badge, 'Kalkan Açık');
    assert.equal(r.sector.etf, 'SMH');
    assert.equal(r.patternReportCard.grade, 'B');
    assert.equal(r.impactFactors[0].title, 'SPY Korelasyonu');
    assert.deepEqual(r.rawHeadlines[0], { title: 'NVDA rekor gelir açıkladı', publisher: 'Reuters', ageHours: 3 });
    assert.equal(r.recentBars.length, 30);
    assert.ok(r.swingPivots.count > 0);
});

test('eksik parçalar null kalır, uydurma değer üretilmez', () => {
    const r = buildSymbolReport({ symbol: 'X', bars: makeBars(25), analysis: {} });
    assert.equal(r.pattern, null);
    assert.equal(r.tradePlan, null);
    assert.equal(r.optionsPlan, null);
    assert.equal(r.usRegime, null);
    assert.equal(r.sector, null);
    assert.equal(r.positionSizing, null);
    assert.deepEqual(r.rawHeadlines, []);
    const txt = buildSymbolReportText(r);
    assert.match(txt, /Aktif temiz formasyon tespit edilmedi/);
    assert.match(txt, /Aktif işlem planı oluşmadı/);
});

test('metin: kısa talimat, okunur Türkçe bölümler ve sonda ayrıştırılabilir tam JSON', () => {
    const report = buildSymbolReport(fullInput);
    const txt = buildSymbolReportText(report);
    assert.ok(txt.startsWith(SYMBOL_REPORT_INSTRUCTION), 'metin talimatla başlamalı');
    assert.match(txt, /formasyonu, riskleri ve işlem planını değerlendir/);
    for (const section of [
        '=== SEMBOL RAPORU: NVDA — NVIDIA Corp (1D) ===',
        '--- FORMASYON & MUM TEYİDİ ---',
        '--- İŞLEM PLANI & RİSK ---',
        '--- GÖSTERGELER, ÜST ZAMAN DİLİMİ & PİYASA ---',
        '--- GEÇMİŞ TEST (BU SEMBOL) ---',
        '--- OPSİYON KONTRAT REHBERİ ---',
        '--- DIŞ ETKİ, BİLANÇO & HABERLER ---'
    ]) {
        assert.ok(txt.includes(section), `bölüm eksik: ${section}`);
    }
    assert.match(txt, /Adaptif Risk: 1\.25R Elit Kurulum/);
    assert.match(txt, /Pozisyon Boyutu: 16 adet/);
    assert.match(txt, /ABD Piyasa Rejimi: BOĞA \| SPY EMA50 üstü \(\+3\.1%\)/);
    assert.match(txt, /Sektör: 🔥 Lider Sektör/);
    assert.match(txt, /Formasyon Karnesi \(Yükselen Üçgen · LONG · 1D\): Not B/);
    assert.match(txt, /NVDA rekor gelir açıkladı \(Reuters, 3 sa önce\)/);
    assert.match(txt, /SPY Korelasyonu \(\+2\): Lider aynı yönde/);

    const marker = '=== TAM VERİ PAKETİ (JSON) ===';
    const parsed = JSON.parse(txt.slice(txt.indexOf(marker) + marker.length));
    assert.deepEqual(parsed, JSON.parse(JSON.stringify(report)));
});

test('extractRecentSwingPivots kısa seride güvenli boş sonuç döner', () => {
    assert.deepEqual(extractRecentSwingPivots(makeBars(5)), { count: 0, pivots: [], structureHint: 'Yetersiz bar' });
});
