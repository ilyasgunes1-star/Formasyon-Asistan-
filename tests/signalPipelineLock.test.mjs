// =====================================================================
// KİLİTLEME TESTİ: evaluateRadarBars → js/signalPipeline.js taşıması davranışı değiştirmemeli.
// Taşımadan önceki fonksiyon metni tests/fixtures/evaluateRadarBars.legacy.js.txt içinde birebir saklanır.
// Hem bu eski metin hem de app.js'teki güncel evaluateRadarBars, aynı sahte state/$ ve aynı saf
// modüllerle çalıştırılır; çıktılar (anahtar sırası dahil) birebir aynı olmalıdır.
// =====================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { parseArchiveCsv } from '../scripts/archiveBenchmark.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const VERSION = html.match(/js\/app\.js\?v=([\w.-]+)/)[1];
const jsUrl = file => `${pathToFileURL(path.join(root, 'js', file)).href}?v=${VERSION}`;

const IMPORTS = {
    'indicators.js': ['calcEMA', 'calcATR', 'calcADX', 'calcVolatilitySqueeze', 'calcVolumeProfileAndVWAP', 'analyzePocVwapAlignment',
        'analyzeOBV', 'analyzeTrendTemplateAndVCP', 'analyzeMarketStructure', 'calcRelativeStrength', 'calcMarketChopProfile', 'calcSupertrend'],
    'patternEngine.js': ['detectAutoPattern', 'detectCandleConfirm', 'evaluateCandleAlignment', 'calcSignalQualityModifiers',
        'calcEmaStretch', 'calcRsiScoreAndConflict', 'applySignalSafetyCaps', 'applyForecastSafetyCap', 'mcCapPlanOutcome'],
    'rsiEngine.js': ['analyzeRSI'],
    'tradePlanAndBacktest.js': ['analyzeMtf', 'buildTradePlan', 'runMiniBacktest', 'calcBacktestFeedback'],
    'forecastEngine.js': ['buildForecastReport'],
    'dataService.js': ['TF_SECONDS', 'getUpperTf', 'resolveSymbolInfo', 'isBarLive'],
    'autocompleteService.js': ['LOCAL_SYMBOLS'],
    'radarUniverses.js': ['isRadarItemActionable', 'isRadarItemDoubleConfirmed', 'resampleToUpperTf'],
    'optionsPlanner.js': ['buildOptionsContractPlan'],
    'signalPipeline.js': ['evaluateSignalBars']
};

function extractCurrentFunction() {
    const src = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const start = src.indexOf('function evaluateRadarBars(');
    assert.ok(start >= 0, 'app.js içinde evaluateRadarBars bulunamadı');
    const end = src.indexOf('\n}\n', start);
    return src.slice(start, end + 2);
}

async function loadHarness() {
    const header = Object.entries(IMPORTS)
        .map(([file, names]) => `import { ${names.join(', ')} } from '${jsUrl(file)}';`)
        .join('\n');
    const prelude = [
        'const state = new Proxy({}, { get: (_, key) => globalThis.__lockHarness.state[key] });',
        'const $ = id => globalThis.__lockHarness.dom[id] || null;'
    ].join('\n');
    const legacySrc = fs.readFileSync(path.join(root, 'tests', 'fixtures', 'evaluateRadarBars.legacy.js.txt'), 'utf8');
    const currentSrc = extractCurrentFunction();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-lock-'));
    const legacyFile = path.join(dir, 'legacy.mjs');
    const currentFile = path.join(dir, 'current.mjs');
    fs.writeFileSync(legacyFile, `${header}\n${prelude}\n${legacySrc}\nexport { evaluateRadarBars };\n`);
    fs.writeFileSync(currentFile, `${header}\n${prelude}\n${currentSrc}\nexport { evaluateRadarBars };\n`);
    const legacy = await import(pathToFileURL(legacyFile).href);
    const current = await import(pathToFileURL(currentFile).href);
    return { legacy: legacy.evaluateRadarBars, current: current.evaluateRadarBars };
}

// Deterministik sentetik seri: trend + sıkışma + kırılım dalgaları (formasyon üretmesi için)
function makeSeries({ seed = 1, count = 420, startPrice = 100, stepSec = 86400, startYear = 2021, drift = 0.0008 } = {}) {
    let s = seed >>> 0;
    const rnd = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
    const startTs = Math.floor(Date.UTC(startYear, 0, 4) / 1000);
    const bars = [];
    let px = startPrice;
    for (let i = 0; i < count; i++) {
        const cycle = Math.sin(i / (9 + (seed % 5))) * 0.012 * (1 + 0.6 * Math.sin(i / 47));
        const shock = (rnd() - 0.5) * 0.03;
        const open = px;
        const close = Math.max(1, open * (1 + drift + cycle + shock));
        const high = Math.max(open, close) * (1 + rnd() * 0.012);
        const low = Math.min(open, close) * (1 - rnd() * 0.012);
        const volume = Math.round(1e6 * (0.6 + rnd() * 0.9) * (Math.abs(shock) > 0.011 ? 1.8 : 1));
        bars.push({ time: startTs + i * stepSec, open, high, low, close, volume });
        px = close;
    }
    return bars;
}

function makeDom({ mtf = true, mtfWalls = true, bench = true, strict = false } = {}) {
    return {
        chkMtf: { checked: mtf },
        chkMtfWalls: { checked: mtfWalls },
        chkBench: { checked: bench },
        chkStrictTouches: { checked: strict }
    };
}

function benchCtxFor(benchBars, analyzeBenchmark) {
    return { benchBars, benchData: analyzeBenchmark(benchBars, { symbol: 'SPY', market: 'ABD / Global Lider' }, false) };
}

test('kilit: evaluateRadarBars taşıma öncesi/sonrası birebir aynı çıktı üretir', async () => {
    const { legacy, current } = await loadHarness();
    const { analyzeBenchmark } = await import(jsUrl('tradePlanAndBacktest.js'));

    const realNow = Date.now;
    const fixedNow = Date.UTC(2026, 11, 9, 12, 0, 0);
    Date.now = () => fixedNow;

    const sampleBars = parseArchiveCsv(fs.readFileSync(path.join(root, 'tests', 'e2e', 'fixtures', 'sample.csv'), 'utf8'));
    const benchBars = makeSeries({ seed: 99, count: 520, startYear: 2021, drift: 0.0006 });

    const datasets = [
        { name: 'sample.csv', bars: sampleBars, tf: '1d' },
        { name: 'sentetik-1', bars: makeSeries({ seed: 1 }), tf: '1d' },
        { name: 'sentetik-2-ayı', bars: makeSeries({ seed: 7, drift: -0.0012 }), tf: '1d' },
        { name: 'sentetik-3-4h', bars: makeSeries({ seed: 3, stepSec: 14400, count: 360 }), tf: '4h' },
        { name: 'sentetik-4-1w', bars: makeSeries({ seed: 11, stepSec: 604800, count: 300, startYear: 2014 }), tf: '1w' }
    ];
    const settings = [
        { label: 'varsayılan', state: { pivotN: 4, scaleMode: 'log', rsiPeriod: 14, hybridExit4h: false }, dom: makeDom(), bench: true, extra: null },
        { label: 'lin+5temas+kapalı-mtf', state: { pivotN: 3, scaleMode: 'lin', rsiPeriod: 14, hybridExit4h: true }, dom: makeDom({ mtf: false, bench: false, strict: true }), bench: false, extra: null },
        {
            label: 'doğrulama-ekstra',
            state: { pivotN: 5, scaleMode: 'log', rsiPeriod: 10, hybridExit4h: false },
            dom: makeDom({ mtfWalls: false }),
            bench: true,
            extra: { mtfDataOverride: { upperTf: '1w', trend: 'AYI', nearestRes: null, nearestSup: null }, impactMod: 4, earningsDaysAway: 2, radarVerified: true }
        }
    ];

    let compared = 0;
    let withPattern = 0;
    let strong = 0;
    let forecasted = 0;
    try {
        for (const ds of datasets) {
            for (const st of settings) {
                globalThis.__lockHarness = {
                    state: { timeframe: ds.tf, usTripleRegime: null, ...st.state },
                    dom: st.dom
                };
                for (let k = 90; k <= ds.bars.length; k += 23) {
                    const bars = ds.bars.slice(0, k);
                    const bb = benchBars.slice(0, Math.min(benchBars.length, k));
                    const bctx = st.bench ? benchCtxFor(bb, analyzeBenchmark) : null;
                    const a = legacy('TEST', bars, 'Worker / Yahoo', bctx, st.extra);
                    const b = current('TEST', bars, 'Worker / Yahoo', bctx, st.extra);
                    assert.deepStrictEqual(b, a, `${ds.name} / ${st.label} / k=${k}`);
                    assert.equal(JSON.stringify(b), JSON.stringify(a), `anahtar sırası: ${ds.name} / ${st.label} / k=${k}`);
                    compared++;
                    if (a.pat) withPattern++;
                    if (a.totalScore >= 60) strong++;
                    if (a.forecastGrade) forecasted++;
                }
            }
        }
    } finally {
        Date.now = realNow;
        delete globalThis.__lockHarness;
    }
    // Kapsam: erken çıkış, tam hat, 60+ geri bildirim ve tahmin dalları gerçekten çalışmış olmalı
    assert.ok(compared > 100, `karşılaştırma sayısı: ${compared}`);
    assert.ok(withPattern > 20 && withPattern < compared, `formasyonlu: ${withPattern}/${compared}`);
    assert.ok(strong > 0, `60+ aday: ${strong}`);
    assert.ok(forecasted > 0, `tahminli: ${forecasted}`);
});
