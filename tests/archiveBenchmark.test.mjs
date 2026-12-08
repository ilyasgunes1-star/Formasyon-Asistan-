import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
    parseCliArgs,
    discoverArchiveFiles,
    parseArchiveCsv,
    parseArchiveJson,
    computeRegimeBreakdown,
    computeSectorBreakdown,
    computeComparisonDiff,
    formatBenchmarkMarkdown,
    runArchiveBenchmark
} from '../scripts/archiveBenchmark.mjs';

function makeTempDir(prefix = 'fta-bench-test-') {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeSyntheticBars({ startYear = 2018, count = 120, startPrice = 100, stepSec = 86400, drift = 0.002 } = {}) {
    const startTs = Math.floor(Date.UTC(startYear, 0, 2) / 1000);
    const bars = [];
    let px = startPrice;
    for (let i = 0; i < count; i++) {
        const wave = Math.sin(i / 6) * 0.015;
        const open = px;
        const close = Math.max(1, open * (1 + drift + wave));
        const high = Math.max(open, close) * 1.012;
        const low = Math.min(open, close) * 0.988;
        bars.push({
            time: startTs + i * stepSec,
            open: Number(open.toFixed(2)),
            high: Number(high.toFixed(2)),
            low: Number(low.toFixed(2)),
            close: Number(close.toFixed(2)),
            volume: 1000000 + (i % 7) * 150000
        });
        px = close;
    }
    return bars;
}

function toCsvSemicolonReordered(bars) {
    const header = 'Close;Volume;Open;Datetime;Low;High';
    const rows = bars.map(b => {
        const iso = new Date(b.time * 1000).toISOString().slice(0, 10);
        return `${b.close};${b.volume};${b.open};${iso};${b.low};${b.high}`;
    });
    return [header, ...rows].join('\n');
}

test('archiveBenchmark (1): parseArchiveCsv & parseArchiveJson handle flexible columns, delimiters, and timestamps', () => {
    const srcBars = makeSyntheticBars({ startYear: 2020, count: 40 });
    const csvReordered = toCsvSemicolonReordered(srcBars);
    const parsedCsv = parseArchiveCsv(csvReordered, 0);
    assert.equal(parsedCsv.length, 40);
    assert.equal(parsedCsv[0].close, srcBars[0].close);
    assert.equal(parsedCsv[0].open, srcBars[0].open);
    assert.equal(parsedCsv[39].volume, srcBars[39].volume);

    // maxBars limit
    const cappedCsv = parseArchiveCsv(csvReordered, 15);
    assert.equal(cappedCsv.length, 15);
    assert.equal(cappedCsv[0].time, parsedCsv[25].time);

    // JSON object { bars: [...] } with epoch ms
    const jsonPayload = JSON.stringify({
        bars: srcBars.map(b => ({
            timestamp: b.time * 1000,
            o: b.open,
            h: b.high,
            l: b.low,
            c: b.close,
            v: b.volume
        }))
    });
    const parsedJson = parseArchiveJson(jsonPayload, 0);
    assert.equal(parsedJson.length, 40);
    assert.equal(parsedJson[0].time, srcBars[0].time);
    assert.equal(parsedJson[10].high, srcBars[10].high);
});

test('archiveBenchmark (2): discoverArchiveFiles detects subfolders, suffixes, and isolates SPY/QQQ/VIX', () => {
    const tmp = makeTempDir();
    try {
        const dir1d = path.join(tmp, '1D');
        const dir4h = path.join(tmp, '4H');
        fs.mkdirSync(dir1d, { recursive: true });
        fs.mkdirSync(dir4h, { recursive: true });

        fs.writeFileSync(path.join(dir1d, 'AAPL.csv'), 'date,open,high,low,close,volume\n');
        fs.writeFileSync(path.join(dir1d, 'NVDA_1d.json'), '[]');
        fs.writeFileSync(path.join(dir1d, 'SPY.csv'), 'date,open,high,low,close,volume\n');
        fs.writeFileSync(path.join(dir1d, 'QQQ_1d.csv'), 'date,open,high,low,close,volume\n');
        fs.writeFileSync(path.join(dir1d, 'VIX.csv'), 'date,open,high,low,close,volume\n');
        fs.writeFileSync(path.join(dir4h, 'MSFT_4h.csv'), 'date,open,high,low,close,volume\n');

        const d1 = discoverArchiveFiles(tmp, '1d');
        assert.deepEqual(d1.stockFiles.map(x => x.symbol), ['AAPL', 'NVDA']);
        assert.ok(d1.benchmarkFiles.SPY, 'SPY benchmark must be discovered');
        assert.ok(d1.benchmarkFiles.QQQ, 'QQQ benchmark must be discovered');
        assert.ok(d1.vixFile, 'VIX file must be discovered');
        assert.equal(d1.vixFile.symbol, '^VIX');

        const d4 = discoverArchiveFiles(tmp, '4h');
        assert.deepEqual(d4.stockFiles.map(x => x.symbol), ['MSFT']);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('archiveBenchmark (3): computeRegimeBreakdown, computeSectorBreakdown, and computeComparisonDiff produce accurate metrics & deltas', () => {
    const ts = (y, m = 6, d = 15) => Math.floor(Date.UTC(y, m - 1, d) / 1000);
    const trades = [
        { symbol: 'AAPL', entryTime: ts(2015), pnlR: 2.0 },
        { symbol: 'AAPL', entryTime: ts(2018), pnlR: -1.0 },
        { symbol: 'NVDA', entryTime: ts(2020), pnlR: -1.0 },
        { symbol: 'NVDA', entryTime: ts(2022), pnlR: 1.5 },
        { symbol: 'JPM',  entryTime: ts(2024), pnlR: 3.0 },
        { symbol: 'JPM',  entryTime: ts(2025), pnlR: 1.0 }
    ];

    const regimes = computeRegimeBreakdown(trades, 1.0);
    assert.equal(regimes.length, 3);
    assert.equal(regimes[0].id, 'dev_2010_2019');
    assert.equal(regimes[0].closed, 2);
    assert.equal(regimes[0].netR, 1.0);
    assert.equal(regimes[0].profitFactor, 2.0);

    assert.equal(regimes[1].id, 'crisis_2020_2022');
    assert.equal(regimes[1].closed, 2);
    assert.equal(regimes[1].netR, 0.5);

    assert.equal(regimes[2].id, 'oos_2023_2026');
    assert.equal(regimes[2].closed, 2);
    assert.equal(regimes[2].winRate, 100);
    assert.equal(regimes[2].netR, 4.0);

    const sectors = computeSectorBreakdown(trades, 1.0);
    const secMap = Object.fromEntries(sectors.map(s => [s.etf, s]));
    assert.equal(secMap.XLK.closed, 2);
    assert.equal(secMap.SMH.closed, 2);
    assert.equal(secMap.XLF.closed, 2);
    assert.equal(secMap.XLF.netR, 4.0);

    // --compare A/B diff
    const prevReport = {
        meta: { tf: '1d', generatedAt: '2026-01-01T00:00:00Z' },
        scenarios: {
            runner_unshielded: {
                profitFactor: 1.20,
                netR: 10.0,
                winRate: 48,
                maxDrawdownPct: 14.5,
                walkForward: { outOfSample: { profitFactor: 1.10 } }
            }
        },
        regimes: [
            { id: 'dev_2010_2019', label: '2010–2019 (Geliştirme)', closed: 20, winRate: 50, profitFactor: 1.30, netR: 6.0, maxDrawdownPct: 8.0 },
            { id: 'crisis_2020_2022', label: '2020–2022 (Kriz & Ayı)', closed: 10, winRate: 40, profitFactor: 0.90, netR: -1.0, maxDrawdownPct: 12.0 },
            { id: 'oos_2023_2026', label: '2023–2026 (İleri Test)', closed: 15, winRate: 53, profitFactor: 1.40, netR: 5.0, maxDrawdownPct: 6.5 }
        ]
    };
    const curReport = {
        meta: { tf: '1d', generatedAt: '2026-02-01T00:00:00Z', dir: '/tmp', symbolsTested: 3, symbolsWithTrades: 3, errorsCount: 0, benchmarksLoaded: ['SPY'], hasVix: true, riskPct: 1.0, maxConcurrent: 5, maxBars: 0, elapsedSec: 0.5 },
        scenarios: {
            runner_unshielded: {
                takenTrades: 50,
                profitFactor: 1.55,
                netR: 18.5,
                winRate: 54,
                totalReturnPct: 19.2,
                maxDrawdownPct: 10.0,
                walkForward: { outOfSample: { profitFactor: 1.45 } },
                annual: [],
                byPattern: []
            }
        },
        regimes: [
            { id: 'dev_2010_2019', label: '2010–2019 (Geliştirme)', closed: 22, winRate: 55, profitFactor: 1.50, netR: 9.0, returnPct: 9.2, maxDrawdownPct: 7.0 },
            { id: 'crisis_2020_2022', label: '2020–2022 (Kriz & Ayı)', closed: 11, winRate: 45, profitFactor: 1.15, netR: 1.5, returnPct: 1.4, maxDrawdownPct: 9.0 },
            { id: 'oos_2023_2026', label: '2023–2026 (İleri Test)', closed: 17, winRate: 59, profitFactor: 1.75, netR: 8.0, returnPct: 8.3, maxDrawdownPct: 5.0 }
        ],
        bySector: sectors
    };

    const diff = computeComparisonDiff(curReport, prevReport);
    assert.equal(diff.overall.profitFactor.delta, 0.35);
    assert.equal(diff.overall.netR.delta, 8.5);
    assert.equal(diff.overall.winRate.delta, 6);
    assert.equal(diff.overall.maxDrawdownPct.delta, -4.5);
    assert.equal(diff.overall.oosProfitFactor.delta, 0.35);
    assert.equal(diff.regimes[1].netRDelta, 2.5);

    curReport.comparison = diff;
    const md = formatBenchmarkMarkdown(curReport);
    assert.match(md, /A\/B Karşılaştırma Farkı/);
    assert.match(md, /3-Rejim A\/B Farkı/);
    assert.match(md, /\+0\.35/);
    assert.match(md, /\+8\.50R/);
});

test('archiveBenchmark (4): end-to-end runArchiveBenchmark writes .json and .md and supports --compare', async () => {
    const tmp = makeTempDir();
    try {
        const dir1d = path.join(tmp, '1d');
        fs.mkdirSync(dir1d, { recursive: true });

        const spyBars = makeSyntheticBars({ startYear: 2019, count: 140, startPrice: 300, drift: 0.0015 });
        const vixBars = makeSyntheticBars({ startYear: 2019, count: 140, startPrice: 18, drift: 0.0002 });
        const aaplBars = makeSyntheticBars({ startYear: 2019, count: 140, startPrice: 120, drift: 0.002 });
        const nvdaBars = makeSyntheticBars({ startYear: 2019, count: 140, startPrice: 50, drift: 0.003 });
        const msftBars = makeSyntheticBars({ startYear: 2019, count: 140, startPrice: 150, drift: 0.002 });

        fs.writeFileSync(path.join(dir1d, 'SPY.csv'), toCsvSemicolonReordered(spyBars));
        fs.writeFileSync(path.join(dir1d, '^VIX.json'), JSON.stringify(vixBars));
        fs.writeFileSync(path.join(dir1d, 'AAPL.csv'), toCsvSemicolonReordered(aaplBars));
        fs.writeFileSync(path.join(dir1d, 'NVDA.json'), JSON.stringify({ bars: nvdaBars }));
        fs.writeFileSync(path.join(dir1d, 'MSFT_1d.csv'), toCsvSemicolonReordered(msftBars));

        const outBase = path.join(tmp, 'out', 'baseline_1d');
        const res1 = await runArchiveBenchmark({
            dir: tmp,
            tf: '1d',
            workers: 2,
            risk: 1.0,
            maxConcurrent: 5,
            out: outBase,
            silent: true
        });

        assert.equal(res1.report.meta.symbolsTested, 3);
        assert.deepEqual(res1.report.meta.benchmarksLoaded, ['SPY']);
        assert.equal(res1.report.meta.hasVix, true);
        assert.ok(fs.existsSync(`${outBase}.json`), '.json report must be written');
        assert.ok(fs.existsSync(`${outBase}.md`), '.md report must be written');
        assert.ok(res1.report.scenarios.runner_unshielded);
        assert.ok(res1.report.scenarios.fixed_unshielded);
        assert.ok(res1.report.scenarios.runner_shielded);
        assert.ok(res1.report.scenarios.runner_long);
        assert.ok(res1.report.scenarios.runner_short);

        // Run again with --compare pointing to baseline_1d.json
        const outCmp = path.join(tmp, 'out', 'phase2_1d');
        const res2 = await runArchiveBenchmark({
            dir: tmp,
            tf: '1d',
            workers: 1,
            risk: 1.0,
            maxConcurrent: 5,
            out: outCmp,
            compare: `${outBase}.json`,
            silent: true
        });
        assert.ok(res2.report.comparison, 'comparison object must be populated');
        assert.equal(res2.report.comparison.overall.netR.delta, 0);
        assert.match(res2.markdown, /A\/B Karşılaştırma Farkı/);

        // CLI parser sanity
        const parsed = parseCliArgs(['--dir', '/data', '--tf', '4H', '--workers', '4', '--limit', '50', '--risk', '1.5', '--compare', 'old.json']);
        assert.equal(parsed.dir, '/data');
        assert.equal(parsed.tf, '4h');
        assert.equal(parsed.workers, 4);
        assert.equal(parsed.limit, 50);
        assert.equal(parsed.risk, 1.5);
        assert.equal(parsed.compare, 'old.json');
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});
