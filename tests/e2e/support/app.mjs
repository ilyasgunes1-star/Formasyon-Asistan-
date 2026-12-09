// Uygulamayı gerçek bir tarayıcıda (headless Chromium) açar.
// Dış ağ tamamen kapalıdır: Firebase ve Tailwind CDN'leri yerel taklitlerle, isteğe bağlı olarak
// Worker piyasa verisi deterministik sahte seriyle karşılanır; diğer tüm dış istekler reddedilir.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { firebaseStubs } from './fakeFirebase.mjs';
import { yahooChartSeries } from './fakeMarket.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const FIXED_NOW = new Date('2026-12-01T21:00:00Z');
export const MARKET_END_SEC = Math.floor(Date.UTC(2026, 11, 1) / 1000);
const APP_VERSION = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8').match(/js\/app\.js\?v=([\w.-]+)/)[1];

const CHART_LIB_PATH = path.join(REPO_ROOT, 'tests/e2e/node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js');

const IGNORED_CONSOLE = /Failed to load resource|net::ERR_/;

export async function launchBrowser() {
    const opts = {};
    // Bu ortamda önceden kurulu Chromium varsa onu kullan (CI'da playwright kendi tarayıcısını kurar).
    if (process.env.PW_CHROMIUM_PATH) opts.executablePath = process.env.PW_CHROMIUM_PATH;
    return chromium.launch(opts);
}

/**
 * @param {import('playwright').Browser} browser
 * @param {string} origin statik sunucunun kökü
 * @param {{ market?: boolean, cloud?: boolean, init?: Function, initArg?: any, extraRoute?: Function, chartLib?: boolean }} options
 *   chartLib: grafik kütüphanesini (lightweight-charts) yerelden sun; açılışta NVDA yüklenir
 *   extraRoute(url, request): dış bir isteğe özel yanıt ({ status, contentType, body }) ya da null
 */
export async function openApp(browser, origin, { market = false, cloud = false, init = null, initArg = null, extraRoute = null, chartLib = false } = {}) {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => {
        if (m.type() === 'error' && !IGNORED_CONSOLE.test(m.text())) errors.push('console: ' + m.text().slice(0, 300));
    });
    await page.clock.setFixedTime(FIXED_NOW);
    if (cloud) await page.addInitScript(() => { window.__fakeAuthSignedIn = true; });
    if (init) await page.addInitScript(init, initArg);

    const stubs = firebaseStubs(origin, APP_VERSION);
    await page.route('**/*', route => {
        const u = route.request().url();
        if (u.startsWith(origin)) return route.continue();
        const js = body => route.fulfill({ status: 200, contentType: 'application/javascript', body });
        if (u.includes('firebase-app.js')) return js(stubs.APP);
        if (u.includes('firebase-auth.js')) return js(stubs.AUTH);
        if (u.includes('firebase-firestore.js')) return js(stubs.FS);
        if (u.includes('cdn.tailwindcss.com')) return js('');
        if (chartLib && u.includes('lightweight-charts')) return js(fs.readFileSync(CHART_LIB_PATH, 'utf8'));
        if (extraRoute) {
            const custom = extraRoute(u, route.request());
            if (custom) return route.fulfill(custom);
        }
        if (market && u.includes('workers.dev/?symbol=')) {
            const q = new URL(u).searchParams;
            const body = yahooChartSeries(q.get('symbol'), q.get('interval'), MARKET_END_SEC);
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
        }
        return route.abort('connectionrefused');
    });

    await page.goto(origin + '/index.html');
    await waitForBoot(page);
    return { context, page, errors };
}

/** bootApp tamamlandığında dünya saatleri dolar; app.js'in gerçekten çalıştığının işareti. */
export async function waitForBoot(page) {
    await page.waitForFunction(() => /\d\d:\d\d/.test((document.getElementById('clockNyVal') || {}).textContent || ''), null, { timeout: 20000 });
}

export function text(page, id) {
    return page.evaluate(i => {
        const e = document.getElementById(i);
        return e ? e.innerText.replace(/\s+/g, ' ').trim() : null;
    }, id);
}

export async function loadCsv(page, file) {
    await page.setInputFiles('#csvFileInput', file);
    await page.waitForFunction(() => document.getElementById('hudSource').textContent === 'CSV', null, { timeout: 10000 });
    await page.waitForTimeout(1500);
}
