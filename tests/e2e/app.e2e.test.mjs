// Uçtan uca tarayıcı testleri. Çalıştırma: npm run test:e2e
// (önce bir kez: cd tests/e2e && npm install && npx playwright install chromium)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { startStaticServer } from './support/server.mjs';
import { launchBrowser, openApp, text, loadCsv, waitForBoot, REPO_ROOT, MARKET_END_SEC } from './support/app.mjs';
import { yahooChartSeries } from './support/fakeMarket.mjs';

const SAMPLE_CSV = path.join(REPO_ROOT, 'tests/e2e/fixtures/sample.csv');
const AUDIT_KEY = 'fta_self_audit_v1';

let server;
let browser;

before(async () => {
    server = await startStaticServer(REPO_ROOT);
    browser = await launchBrowser();
});

after(async () => {
    if (browser) await browser.close();
    if (server) await server.close();
});

async function buildAuditSeed() {
    const { buildAuditRecord, appendAuditRecordIfNew } = await import('../../js/selfAuditAgent.js');
    let records = [];
    const specs = [['AAPL', 'bull', 470, 78], ['TSLA', 'bear', 460, 72], ['MSFT', 'bear', 490, 81], ['AMD', 'bull', 440, 74]];
    for (const [sym, dir, idx, score] of specs) {
        const r = yahooChartSeries(sym, '1d', MARKET_END_SEC).chart.result[0];
        const entry = r.indicators.quote[0].close[idx];
        const atr = entry * 0.03;
        const s = dir === 'bull' ? 1 : -1;
        const rec = buildAuditRecord({
            symbol: sym, tf: '1d', source: 'chart', signalBarTime: r.timestamp[idx], price: entry,
            pat: { name: 'Test Formasyonu', conceptKey: 'asc_tri', breakoutDir: dir === 'bull' ? 'up' : 'down', breakoutIdx: idx, quality: 70 },
            candle: { name: 'Test Mumu' },
            plan: { dir, entry, sl: entry - s * atr, tp1: entry + s * 2 * atr, tp2: entry + s * 3.5 * atr, priceStatus: { code: 'entry_ok' } },
            adxLast: 25, totalScore: score, allowShadow: true
        });
        assert.ok(rec, `kayıt üretilemedi: ${sym}`);
        records = appendAuditRecordIfNew(records, rec).records;
    }
    return records;
}

test('uygulama açılır, CSV yüklenir, pozisyon boyutu hesaplanır, tüm butonlar hatasız', async () => {
    const { context, page, errors } = await openApp(browser, server.origin);
    try {
        await loadCsv(page, SAMPLE_CSV);
        assert.equal(await page.inputValue('#symbolInput'), 'SAMPLE');
        assert.match(await text(page, 'toastBox'), /CSV yüklendi \(500 bar\)/);
        const qty1 = await text(page, 'riskQtyVal');
        assert.match(qty1, /adet$/, 'işlem planı ve pozisyon boyutu oluşmalı');

        await page.fill('#riskEquityInput', '5000');
        await page.waitForTimeout(300);
        const qty2 = await text(page, 'riskQtyVal');
        assert.notEqual(qty2, qty1, 'bütçe değişince adet değişmeli');
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fta_risk_cfg_v1')));
        assert.equal(saved.equity, 5000);

        const ids = await page.evaluate(() => [...document.querySelectorAll('button[id]')].map(b => b.id));
        assert.ok(ids.length > 50, 'butonlar bulunmalı');
        for (const id of ids) {
            if (/delete|clear|reset|sign|login|logout|remove|sil|import|export/i.test(id)) continue;
            try {
                await page.click('#' + id, { timeout: 300 });
                await page.waitForTimeout(20);
                await page.keyboard.press('Escape');
            } catch (e) { /* görünmeyen buton */ }
        }
        await page.waitForTimeout(500);
        assert.deepEqual(errors, []);
    } finally {
        await context.close();
    }
});

test('sembol raporu kopyalama, işlem günlüğü: takibe alma, modal ve yeniden yüklemede kalıcılık', async () => {
    const { context, page, errors } = await openApp(browser, server.origin);
    try {
        await loadCsv(page, SAMPLE_CSV);

        // Sembol Raporu: açık sembolün tüm verileri panoya düz metin olarak kopyalanır
        await page.evaluate(() => {
            window.__copied = null;
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText: async t => { window.__copied = t; } }
            });
        });
        await page.click('#copySymbolReportBtn');
        await page.waitForFunction(() => typeof window.__copied === 'string', null, { timeout: 5000 });
        const report = await page.evaluate(() => window.__copied);
        assert.match(report, /formasyonu, riskleri ve işlem planını değerlendir/);
        assert.match(report, /=== SEMBOL RAPORU: SAMPLE/);
        assert.match(report, /--- İŞLEM PLANI & RİSK ---/);
        const json = JSON.parse(report.slice(report.indexOf('=== TAM VERİ PAKETİ (JSON) ===') + '=== TAM VERİ PAKETİ (JSON) ==='.length));
        assert.equal(json.symbol, 'SAMPLE');
        assert.ok(Array.isArray(json.recentBars) && json.recentBars.length > 0);
        assert.match(await text(page, 'copySymbolReportBtnText'), /Kopyalandı/);

        await page.click('#trackSignalBtn');
        await page.waitForTimeout(500);
        assert.equal(await text(page, 'journalCountBadge'), '1/1');
        assert.match(await text(page, 'toastBox'), /takibe alındı/);
        assert.match(await text(page, 'trackedCardsGrid'), /SAMPLE/);

        await page.click('#openJournalBtn');
        await page.waitForTimeout(400);
        assert.equal(await text(page, 'journalTotalVal'), '1');
        assert.equal(await text(page, 'journalOpenVal'), '1');

        assert.match(await text(page, 'journalListContainer'), /SAMPLE/);
        await page.click('#closeJournalBtn');

        await page.reload();
        await waitForBoot(page);
        await page.waitForTimeout(800);
        assert.equal(await text(page, 'journalCountBadge'), '1/1');
        assert.deepEqual(errors, []);
    } finally {
        await context.close();
    }
});

test('öz-denetim: kayıtlar mumlarla doğrulanır, dışa aktarılır', async () => {
    const seed = JSON.stringify(await buildAuditSeed());
    const { context, page, errors } = await openApp(browser, server.origin, {
        market: true,
        init: ([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); },
        initArg: [AUDIT_KEY, seed]
    });
    try {
        await page.waitForTimeout(1500);
        await page.click('#openAuditBtn');
        await page.click('[data-audit-tab="ledger"]');
        await page.waitForTimeout(300);
        const before = await text(page, 'auditModalBody');
        for (const sym of ['AAPL', 'TSLA', 'MSFT', 'AMD']) assert.match(before, new RegExp(sym));
        assert.match(before, /AÇIK/);

        await page.click('#verifyAuditBtn');
        await page.waitForFunction(() => /doğrulaması tamamlandı/.test(document.getElementById('auditStatusText').textContent), null, { timeout: 15000 });
        const records = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), AUDIT_KEY);
        assert.equal(records.length, 4);
        assert.ok(records.some(r => r.status !== 'OPEN'), 'en az bir kayıt mumlarla sonuçlanmalı');

        const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportAuditJsonBtn')]);
        const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
        assert.equal(exported.schema, 'fta_self_audit_v1');
        assert.equal(exported.count, 4);
        assert.deepEqual(errors, []);
    } finally {
        await context.close();
    }
});

test('radar: favoriler taranır, 2. aşama doğrulaması ve sayaç hatasız çalışır (Rd1–Rd4)', async () => {
    const { context, page, errors } = await openApp(browser, server.origin, { market: true });
    try {
        await page.waitForTimeout(1200);
        await page.click('#openRadarBtn');
        await page.click('[data-radar-cat="favorites"]');
        await page.click('#runRadarScanBtn');
        await page.waitForFunction(
            () => /tarandı • \d+ fırsat \(70\+\) — \d+ doğrulandı/.test(document.getElementById('radarProgressText').textContent),
            null,
            { timeout: 60000 }
        );
        const msg = await text(page, 'radarProgressText');
        const m = msg.match(/(\d+) fırsat \(70\+\) — (\d+) doğrulandı(?:, (\d+) doğrulanamadı)?/);
        assert.ok(m, msg);
        assert.equal(Number(m[1]), Number(m[2]) + Number(m[3] || 0));
        assert.deepEqual(errors, []);
    } finally {
        await context.close();
    }
});

test('bulut senkronizasyonu: yerel → bulut yükleme ve boş tarayıcıya geri yükleme', async () => {
    // 1) Yükleme: oturum açık, bulut boş; yerel değişiklikler buluta yazılmalı
    const up = await openApp(browser, server.origin, { cloud: true });
    let store;
    try {
        await loadCsv(up.page, SAMPLE_CSV);
        await up.page.click('#trackSignalBtn');
        await up.page.fill('#riskEquityInput', '4321');
        await up.page.click('#chkEma');
        await up.page.waitForTimeout(4000);
        assert.equal(await text(up.page, 'cloudStatusText'), 'Bulut Aktif');
        store = await up.page.evaluate(() => Object.fromEntries(window.__fakeFs.entries()));
        const keys = Object.keys(store);
        assert.ok(keys.includes('users/owner1'), 'ayarlar dokümanı yazılmalı');
        assert.equal(keys.filter(k => k.startsWith('users/owner1/journal/')).length, 1, 'günlük kaydı yazılmalı');
        assert.equal(store['users/owner1'].riskEquity, 4321);
        assert.equal(store['users/owner1'].opts.ema, false);
        assert.deepEqual(up.errors, []);
    } finally {
        await up.context.close();
    }

    // 2) İndirme: tamamen boş bir tarayıcı, buluttaki veriyi almalı
    const down = await openApp(browser, server.origin, {
        cloud: true,
        init: seed => { window.__fakeFsSeed = seed; },
        initArg: store
    });
    try {
        await down.page.waitForTimeout(3000);
        assert.equal(await down.page.inputValue('#riskEquityInput'), '4321');
        assert.equal(await down.page.isChecked('#chkEma'), false);
        assert.equal(await text(down.page, 'journalCountBadge'), '1/1');
        assert.match(await text(down.page, 'trackedCardsGrid'), /SAMPLE/);
        assert.deepEqual(down.errors, []);
    } finally {
        await down.context.close();
    }
});
