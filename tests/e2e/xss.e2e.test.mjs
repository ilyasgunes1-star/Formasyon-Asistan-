// XSS dayanıklılık testi: dış kaynaklardan gelen her metne (piyasa verisi adı, haber başlığı/
// yayıncı/bağlantı, sembol arama sonuçları, sembol raporu, CSV dosya adı) zararlı HTML
// enjekte edilir. Uygulama bunların hiçbirini çalıştırmamalı ve DOM'a etiket olarak eklememelidir.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { startStaticServer } from './support/server.mjs';
import { launchBrowser, openApp, REPO_ROOT } from './support/app.mjs';
import { HIT, maliciousRoutes } from './support/xssPayloads.mjs';

const PAYLOAD_TEXT = '<img src=x';

/** Zararlı metin ilgili bölgede düz yazı olarak görünmeli: o akışın gerçekten denendiğinin kanıtı. */
async function assertShownAsText(page, selector, stage) {
    const shown = await page.evaluate(([sel, needle]) => {
        const el = document.querySelector(sel);
        return Boolean(el && el.textContent.includes(needle));
    }, [selector, PAYLOAD_TEXT]);
    assert.ok(shown, `${stage}: zararlı metin ${selector} içinde düz yazı olarak görünmeli`);
}

async function assertNoInjection(page, stage) {
    const res = await page.evaluate(() => ({
        executed: window.__xss || 0,
        injectedTags: document.querySelectorAll('img[src="x"], svg[onload], [data-xss]').length
            + [...document.querySelectorAll('script')].filter(sc => sc.textContent.includes('__xss')).length,
        jsLinks: [...document.querySelectorAll('a[href]')].filter(a => /^\s*javascript:/i.test(a.getAttribute('href'))).length
    }));
    assert.equal(res.executed, 0, `${stage}: zararlı kod çalıştı`);
    assert.equal(res.injectedTags, 0, `${stage}: zararlı etiket DOM'a eklendi`);
    assert.equal(res.jsLinks, 0, `${stage}: javascript: bağlantısı oluştu`);
}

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

test('dış kaynaklı zararlı metinler çalıştırılmaz ve HTML olarak eklenmez', async () => {
    const { context, page, errors } = await openApp(browser, server.origin, { market: true, chartLib: true, extraRoute: maliciousRoutes });
    try {
        // 1) Açılış: grafik verisi (şirket adı/borsa) ve haber paneli
        await page.waitForTimeout(3000);
        await assertShownAsText(page, '#hudExchangeTypeBadge', 'şirket/borsa adı');
        await page.click('[data-impact-tab="news"]');
        await page.waitForTimeout(500);
        await assertNoInjection(page, 'açılış ve haberler');
        await assertShownAsText(page, '#impactCard', 'haber listesi');

        // 2) Sembol arama önerileri
        await page.fill('#symbolInput', 'app');
        await page.waitForTimeout(1500);
        await assertNoInjection(page, 'sembol arama');
        await assertShownAsText(page, '#acList', 'sembol arama');
        await page.keyboard.press('Escape');

        // 3) Sembol raporu kopyalama: zararlı adlar/başlıklar panoya düz metin olarak gider, sayfaya eklenmez
        await page.evaluate(() => {
            window.__copied = null;
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText: async t => { window.__copied = t; } }
            });
        });
        await page.waitForFunction(() => !document.getElementById('copySymbolReportBtn').disabled, null, { timeout: 15000 });
        await page.click('#copySymbolReportBtn');
        await page.waitForFunction(() => typeof window.__copied === 'string', null, { timeout: 5000 });
        const copied = await page.evaluate(() => window.__copied);
        assert.match(copied, /=== SEMBOL RAPORU: /);
        assert.match(copied, /=== TAM VERİ PAKETİ \(JSON\) ===/);
        assert.ok(copied.includes(PAYLOAD_TEXT), 'zararlı haber başlığı rapora düz metin olarak girmeli');
        await page.waitForTimeout(300);
        await assertNoInjection(page, 'sembol raporu');

        // 4) Adı zararlı HTML olan CSV dosyası
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xss-'));
        const csvPath = path.join(dir, `"><img src=x onerror="${HIT}">.csv`);
        fs.copyFileSync(path.join(REPO_ROOT, 'tests/e2e/fixtures/sample.csv'), csvPath);
        await page.setInputFiles('#csvFileInput', csvPath);
        await page.waitForFunction(() => document.getElementById('hudSource').textContent === 'CSV', null, { timeout: 10000 });
        await page.waitForTimeout(1500);
        await assertNoInjection(page, 'CSV dosya adı');

        assert.deepEqual(errors, []);
    } finally {
        await context.close();
    }
});
