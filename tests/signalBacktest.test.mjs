import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
    SIGNAL_SCORE_COMPONENTS,
    resolveSignalComponents,
    prepareSignalContext,
    scoreSignalContext,
    evaluateSignalBars
} from '../js/signalPipeline.js';
import {
    buildAblationVariants,
    getLiveSignalFilters,
    runSignalBacktest,
    calcTradeStats,
    calcPeriodStats,
    simulateSlotPortfolio,
    clusterBootstrapAvgR,
    PERIOD_SETS,
    THRESHOLD_SWEEP,
    breakdownTradesByKey,
    candleBreakdownKey,
    CANDLE_NONE_KEY,
    CANDLE_CONFLICT_KEY
} from '../js/signalBacktest.js';
import {
    parseCliArgs,
    buildSectorBreadthIndex,
    isSectorBreadthPassAt,
    isFlexibleShieldPassAt,
    computePortfolioComparison,
    runAblationBenchmark,
    checkFinalLock
} from '../scripts/archiveBenchmark.mjs';

// Deterministik sentetik seri (formasyon ve kırılım üretecek kadar dalgalı)
function makeSeries({ seed = 1, count = 600, stepSec = 7 * 86400, startYear = 2010, drift = 0.0025, startPrice = 50 } = {}) {
    let s = seed >>> 0;
    const rnd = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
    const t0 = Math.floor(Date.UTC(startYear, 0, 4) / 1000);
    const bars = [];
    let px = startPrice + seed;
    for (let i = 0; i < count; i++) {
        const cyc = Math.sin(i / (9 + seed % 5)) * 0.02 * (1 + 0.6 * Math.sin(i / 47));
        const shock = (rnd() - 0.5) * 0.05;
        const open = px;
        const close = Math.max(1, open * (1 + drift + cyc + shock));
        bars.push({
            time: t0 + i * stepSec,
            open: Number(open.toFixed(4)),
            high: Number((Math.max(open, close) * (1 + rnd() * 0.015)).toFixed(4)),
            low: Number((Math.min(open, close) * (1 - rnd() * 0.015)).toFixed(4)),
            close: Number(close.toFixed(4)),
            volume: Math.round(1e6 * (0.6 + rnd() * 0.9) * (Math.abs(shock) > 0.018 ? 1.9 : 1))
        });
        px = close;
    }
    return bars;
}

const BT_OPTS = { timeframe: '1w', window: 300, warmup: 150, shieldAt: () => true, breadthAt: () => true };

test('signalPipeline: bileşen anahtarları — varsayılan birebir, kapatma yalnız ilgili katkıyı değiştirir', () => {
    const bars = makeSeries({ seed: 4, count: 420 });
    let checked = 0;
    for (let k = 200; k <= bars.length; k += 11) {
        const win = bars.slice(0, k);
        const opts = { timeframe: '1w', pivotN: 4, scaleMode: 'log', rsiPeriod: 14, useMtf: true, useMtfWalls: true, useBench: false, liveLastBar: false };
        const ctx = prepareSignalContext(win, opts);
        if (!ctx.pat) continue;
        checked++;
        const base = scoreSignalContext(ctx, null);
        const explicit = scoreSignalContext(ctx, resolveSignalComponents({}));
        assert.equal(explicit.totalScore, base.totalScore);
        assert.equal(evaluateSignalBars(win, opts).totalScore, base.totalScore);

        const noRsi = scoreSignalContext(ctx, { rsi: false });
        assert.equal(noRsi.rsiPart, 15, 'RSI kapalı → nötr 15');
        const noCandle = scoreSignalContext(ctx, { candle: false });
        assert.equal(noCandle.candlePart, 0);
        const noCaps = scoreSignalContext(ctx, { safetyCaps: false, forecastCap: false });
        assert.ok(noCaps.totalScore >= Math.min(base.totalScore, Math.round(noCaps.scoreInfo.rawScore)));
        assert.deepEqual(noCaps.scoreInfo.capCodes, []);
    }
    assert.ok(checked > 5, `formasyonlu pencere: ${checked}`);
    assert.equal(Object.keys(resolveSignalComponents({ obv: false })).length, SIGNAL_SCORE_COMPONENTS.length);
    assert.equal(resolveSignalComponents({ obv: false }).obv, false);
});

test('signalBacktest: ablasyon varyantları — tam sistem, LOO ve kümülatif eklemenin son adımı tam sisteme eşit', () => {
    for (const tf of ['1h', '4h', '1d', '1w']) {
        const variants = buildAblationVariants(tf);
        const ids = variants.map(v => v.id);
        assert.equal(new Set(ids).size, ids.length, 'benzersiz kimlik');
        const full = variants.find(v => v.id === 'full');
        assert.deepEqual(full.filters, getLiveSignalFilters(tf));
        for (const c of SIGNAL_SCORE_COMPONENTS) assert.ok(ids.includes(`loo_${c.key}`), c.key);
        assert.ok(ids.includes('loo_threshold70') && ids.includes('loo_volRatio'));
        assert.ok(ids.includes('extra_flexibleShield'), 'Esnek Kalkan ayrı satır');

        const adds = variants.filter(v => v.group === 'add');
        assert.equal(adds[0].id, 'add_base');
        assert.equal(adds[1].id, 'add_threshold70');
        const last = adds[adds.length - 1];
        assert.deepEqual(resolveSignalComponents(last.components), resolveSignalComponents(full.components));
        assert.deepEqual(last.filters, full.filters);
    }
    // 1D canlı kuralında sektör genişliği yok → ek satır; 1W/4H'de var → LOO satırı
    assert.ok(buildAblationVariants('1d').some(v => v.id === 'extra_sectorBreadth'));
    assert.ok(buildAblationVariants('1w').some(v => v.id === 'loo_sectorBreadth'));
});

test('signalBacktest: sıfır lookahead — gelecekteki barlar geçmiş işlemleri değiştirmez', () => {
    const bars = makeSeries({ seed: 6, count: 640 });
    const spy = makeSeries({ seed: 40, count: 640, drift: 0.002 });
    const variants = buildAblationVariants('1w').filter(v => ['full', 'loo_threshold70', 'add_base', 'loo_obv'].includes(v.id));
    const fullRun = runSignalBacktest(bars, { ...BT_OPTS, symbol: 'AAPL', benchBars: spy, variants });
    const cut = 520;
    const cutRun = runSignalBacktest(bars.slice(0, cut), { ...BT_OPTS, symbol: 'AAPL', benchBars: spy, variants });
    // Runner en fazla 60 bar sürer: kesimden 70 bar önce kapanan işlemler her iki koşuda aynı olmalı
    const safeTime = bars[cut - 70].time;
    let compared = 0;
    for (const v of variants) {
        const a = fullRun.trades[v.id].filter(tr => tr.exitTime <= safeTime);
        const b = cutRun.trades[v.id].filter(tr => tr.exitTime <= safeTime);
        assert.deepEqual(b, a, v.id);
        compared += a.length;
    }
    assert.ok(compared > 0, 'karşılaştırılacak işlem olmalı');
    // Giriş daima sinyal mumundan sonraki açılış, çıkış girişten önce olamaz
    for (const tr of fullRun.trades.add_base) {
        assert.ok(tr.exitTime >= tr.entryTime);
        assert.ok(bars.some(b => b.time === tr.entryTime));
    }
});

test('signalBacktest: tek pozisyon kuralı ve filtreler (eşik, hacim, kalkan, genişlik) işlem sayısını daraltır', () => {
    const bars = makeSeries({ seed: 2, count: 600 });
    const variants = buildAblationVariants('1w');
    const res = runSignalBacktest(bars, { ...BT_OPTS, symbol: 'AAPL', variants });
    assert.ok(res.evaluatedBars > 0 && res.contextBars > 0);
    const n = id => res.trades[id].length;
    assert.ok(n('add_base') >= n('add_threshold70'), 'eşik işlemleri azaltır');
    assert.ok(n('loo_volRatio') >= n('full'));
    for (const list of Object.values(res.trades)) {
        for (let i = 1; i < list.length; i++) {
            assert.ok(list[i].entryTime > list[i - 1].exitTime, 'aynı anda tek pozisyon');
        }
    }
    const blocked = runSignalBacktest(bars, {
        ...BT_OPTS,
        symbol: 'AAPL',
        variants: variants.filter(v => v.id === 'add_base' || v.id === 'extra_flexibleShield'),
        shieldAt: () => false,
        breadthAt: () => false
    });
    assert.equal(blocked.trades.extra_flexibleShield.length, 0, 'kalkan kapalıyken işlem yok');
    assert.ok(blocked.trades.add_base.length > 0);
});

test('signalBacktest: calcTradeStats & calcPeriodStats doğru metrikleri üretir', () => {
    const t = y => Math.floor(Date.UTC(y, 5, 1) / 1000);
    const trades = [
        { entryTime: t(2012), exitTime: t(2012) + 10, r: 2 },
        { entryTime: t(2013), exitTime: t(2013) + 10, r: -1 },
        { entryTime: t(2014), exitTime: t(2014) + 10, r: -1 },
        { entryTime: t(2021), exitTime: t(2021) + 10, r: 1.5 },
        { entryTime: t(2024), exitTime: t(2024) + 10, r: -0.5 }
    ];
    const st = calcTradeStats(trades);
    assert.equal(st.trades, 5);
    assert.equal(st.winRate, 40);
    assert.equal(st.profitFactor, Number((3.5 / 2.5).toFixed(2)));
    assert.equal(st.netR, 1);
    assert.equal(st.avgR, 0.2);
    assert.equal(st.maxDrawdownR, 2);
    const per = calcPeriodStats(trades);
    assert.equal(per.dev.trades, 3);
    assert.equal(per.crisis.trades, 1);
    assert.equal(per.oos.trades, 1);
    assert.equal(per.oos.netR, -0.5);
    assert.equal(per.all.trades, 5);
});

test('archiveBenchmark: sektör genişliği ve Esnek Kalkan yardımcıları canlı kuralları izler', () => {
    const idx = buildSectorBreadthIndex([
        { etf: 'XLK', times: [100, 200], above: [1, 0] },
        { etf: 'XLK', times: [100, 200], above: [1, 0] },
        { etf: 'XLK', times: [100, 200], above: [0, 1] }
    ]);
    assert.deepEqual(idx.XLK.total, [3, 3]);
    assert.equal(isSectorBreadthPassAt(idx, 'AAPL', 150), true, '2/3 > %50');
    assert.equal(isSectorBreadthPassAt(idx, 'AAPL', 250), false, '1/3 <= %50');
    assert.equal(isSectorBreadthPassAt(idx, 'AAPL', 50), true, 'veri yok → engellemez');
    assert.equal(isSectorBreadthPassAt(idx, 'ZZZZ_BILINMEYEN', 150), true, 'sektörsüz → muaf');

    const spyTl = [{ time: 0, closeTime: 10, close: 110, ema50: 100, above50: true }, { time: 20, closeTime: 30, close: 90, ema50: 100, above50: false }];
    const vixTl = [{ time: 0, closeTime: 10, close: 35, ema20: 30 }, { time: 20, closeTime: 30, close: 20, ema20: 25 }];
    assert.equal(isFlexibleShieldPassAt(spyTl, vixTl, 'bull', 15), false, 'VIX 35 > 30 ve EMA20 üstü');
    assert.equal(isFlexibleShieldPassAt(spyTl, [], 'bull', 15), true, 'VIX yoksa yalnız SPY>EMA50');
    assert.equal(isFlexibleShieldPassAt(spyTl, vixTl, 'bull', 35), false, 'SPY EMA50 altında');
    assert.equal(isFlexibleShieldPassAt(spyTl, vixTl, 'bear', 35), true);
    assert.equal(isFlexibleShieldPassAt(spyTl, vixTl, 'bull', 5), true, 'kapanmış veri yok → engellemez');
});

test('archiveBenchmark --ablation: sahte arşivde uçtan uca rapor üretir', async () => {
    const parsed = parseCliArgs(['--dir', '/x', '--ablation', '--window', '300', '--warmup', '150', '--max-breakout-age', '3', '--all-dirs']);
    assert.equal(parsed.ablation, true);
    assert.equal(parsed.window, 300);
    assert.equal(parsed.warmup, 150);
    assert.equal(parsed.maxBreakoutAge, 3);
    assert.equal(parsed.allDirs, true);

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-ablation-'));
    try {
        const sub = path.join(root, '1W');
        fs.mkdirSync(sub);
        const count = 920; // ~2010–2027 haftalık: 2023–2026 (OOS) işlemlerinin kapanması için veri sonunda pay
        ['AAPL', 'MSFT', 'JPM'].forEach((sym, i) => {
            fs.writeFileSync(path.join(sub, `${sym}.json`), JSON.stringify(makeSeries({ seed: i + 3, count })));
        });
        fs.writeFileSync(path.join(sub, 'SPY.json'), JSON.stringify(makeSeries({ seed: 30, count, drift: 0.002 })));
        const vix = makeSeries({ seed: 31, count, drift: 0 }).map(b => ({ ...b, open: 18, high: 21, low: 15, close: 15 + (b.close % 12) }));
        fs.writeFileSync(path.join(sub, '_VIX.json'), JSON.stringify(vix));
        // Günlük SPY üst klasördeki 1D klasöründe: --dir doğrudan 1W alt klasörünü gösterse de bulunmalı
        fs.mkdirSync(path.join(root, '1D'));
        fs.writeFileSync(path.join(root, '1D', 'SPY.json'), JSON.stringify(makeSeries({ seed: 32, count: 6000, stepSec: 86400, drift: 0.0004 })));

        const outPrefix = path.join(root, 'out', 'abl');
        const res = await runAblationBenchmark({ dir: sub, tf: '1w', workers: 2, window: 300, warmup: 150, out: outPrefix, silent: true });
        assert.ok(fs.existsSync(`${outPrefix}.md`) && fs.existsSync(`${outPrefix}.json`));
        const { report, markdown } = res;
        assert.equal(report.meta.mode, 'ablation');
        assert.equal(report.meta.symbolsTested, 3);
        assert.equal(report.meta.benchSymbol, 'SPY');
        assert.equal(report.meta.hasShieldData, true);
        assert.equal(report.meta.shieldIsDaily, true, 'günlük SPY üst klasörden bulunmalı');
        assert.equal(report.variants.length, buildAblationVariants('1w').length);
        const full = report.variants.find(v => v.id === 'full');
        const adds = report.variants.filter(v => v.group === 'add');
        assert.deepEqual(adds[adds.length - 1].stats, full.stats, 'kümülatif son adım = tam sistem');
        const base = report.variants.find(v => v.id === 'add_base');
        assert.ok(base.stats.all.trades > 0, 'yalın formasyon işlem üretmeli');
        for (const v of report.variants) {
            for (const k of ['dev', 'crisis', 'oos', 'all']) {
                for (const m of ['trades', 'winRate', 'profitFactor', 'avgR', 'netR', 'maxDrawdownR']) {
                    assert.ok(Number.isFinite(v.stats[k][m]), `${v.id}.${k}.${m}`);
                }
            }
        }
        assert.match(markdown, /## A\. Tam sistem/);
        assert.match(markdown, /## B\. Tek tek çıkarma/);
        assert.match(markdown, /## C\. Kümülatif ekleme/);
        assert.match(markdown, /Esnek Makro Kalkan/);
        assert.match(markdown, /2023–2026 \(İleri Test\)/);
        assert.match(markdown, /## D\. Slot sınırlı portföy \(4 slot/);
        assert.match(markdown, /## E\. Eşik hassasiyeti/);
        assert.match(markdown, /## F\. Formasyon ve mum türü kırılımı/);
        assert.match(markdown, /### F1\. Formasyon türü — tam sistem/);
        assert.match(markdown, /### F4\. Kırılım mumu türü — yalın formasyon/);
        assert.equal(report.breakdowns.length, 4);
        const pb = report.breakdowns.find(b => b.id === 'pattern_base');
        const baseTrades = base.stats.all.trades;
        assert.equal(pb.rows.reduce((a, r) => a + r.stats.all.trades, 0), baseTrades, 'tür kırılımı işlemleri eksiksiz paylaştırmalı');
        const cb = report.breakdowns.find(b => b.id === 'candle_base');
        assert.equal(cb.rows.reduce((a, r) => a + r.stats.all.trades, 0), baseTrades);
        for (const r of pb.rows) assert.ok(r.key && r.key !== 'Bilinmeyen', 'her işlemin formasyon adı olmalı');
        const byId = id => report.variants.find(v => v.id === id);
        assert.deepEqual(byId('thr_70').stats, full.stats, 'eşik 70 = tam sistem');
        assert.deepEqual(byId('thr_70_noMc').stats, byId('loo_forecastCap').stats, 'eşik 70 MC tavansız = MC tavanı çıkarılmış');
        assert.equal(report.meta.slots, 4);
        assert.ok(full.ci && full.ci.oos && Number.isFinite(full.ci.oos.lo), 'tam sistem GA');
        assert.ok(report.portfolio.some(r => r.rankBy === 'random' && r.randomBand));
        assert.ok(report.portfolio.some(r => r.rankBy === 'smart' && r.pctVsRandom));
        // Kısa özet: varyant başına tek satır
        const typeRows = report.breakdowns.reduce((a, b) => a + Math.max(1, b.rows.length), 0);
        assert.ok(markdown.split('\n').length < report.variants.length + report.portfolio.length + typeRows + 70);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('signalBacktest: aday varyant eklenir ve bileşen kapatmaları uygulanır', () => {
    const base = buildAblationVariants('1d');
    const live = getLiveSignalFilters('1d');
    const cand = { label: 'Aday: MC tavanı yok', components: { forecastCap: false }, filters: { ...live } };
    const withCand = buildAblationVariants('1d', { candidate: cand });
    assert.equal(withCand.length, base.length + 1);
    assert.deepEqual(withCand.filter(v => v.id !== 'candidate'), base, 'mevcut varyantlar ve sıraları değişmez');
    const c = withCand.find(v => v.id === 'candidate');
    assert.equal(c.group, 'candidate');
    assert.equal(c.label, 'Aday: MC tavanı yok');
    assert.equal(c.components.forecastCap, false);
    assert.deepEqual(c.filters, { ...live });
    assert.equal(c.dirs, 'both');
    // Eksik filtre anahtarları kapalı sayılır; yön kısıtı korunur
    const bare = buildAblationVariants('1d', { candidate: { components: {}, filters: { volRatio: true }, dirs: 'long', minScore: 60 } })
        .find(v => v.id === 'candidate');
    assert.deepEqual(bare.filters, { threshold70: false, volRatio: true, flexibleShield: false, sectorBreadth: false });
    assert.equal(bare.dirs, 'long');
    assert.equal(bare.minScore, 60);
    assert.equal(bare.label, 'Aday sistem');
    assert.throws(() => buildAblationVariants('1d', { candidate: { dirs: 'yukarı' } }), /dirs/);
});

test('signalBacktest: yalnız LONG aday SHORT işlem açmaz', () => {
    const bars = makeSeries({ seed: 6, count: 640 });
    const spy = makeSeries({ seed: 40, count: 640, drift: 0.002 });
    const variants = buildAblationVariants('1w', { candidate: { components: {}, filters: {}, dirs: 'long' } })
        .filter(v => ['add_base', 'candidate'].includes(v.id));
    const run = runSignalBacktest(bars, { ...BT_OPTS, symbol: 'AAPL', benchBars: spy, variants, longOnly: false });
    assert.ok(run.trades.add_base.some(t => t.dir === 'bear'), 'yalın formasyonda SHORT olmalı');
    assert.ok(run.trades.candidate.length > 0);
    assert.ok(run.trades.candidate.every(t => t.dir === 'bull'));
});

// Geçici sahte haftalık arşiv (2010–2027): hisseler + SPY + VIX, üst klasörde günlük SPY
function makeFakeArchive(symbols = ['AAPL', 'MSFT', 'JPM']) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fta-split-'));
    const sub = path.join(root, '1W');
    fs.mkdirSync(sub);
    const count = 920;
    symbols.forEach((sym, i) => {
        fs.writeFileSync(path.join(sub, `${sym}.json`), JSON.stringify(makeSeries({ seed: i + 3, count })));
    });
    fs.writeFileSync(path.join(sub, 'SPY.json'), JSON.stringify(makeSeries({ seed: 30, count, drift: 0.002 })));
    const vix = makeSeries({ seed: 31, count, drift: 0 }).map(b => ({ ...b, open: 18, high: 21, low: 15, close: 15 + (b.close % 12) }));
    fs.writeFileSync(path.join(sub, '_VIX.json'), JSON.stringify(vix));
    fs.mkdirSync(path.join(root, '1D'));
    fs.writeFileSync(path.join(root, '1D', 'SPY.json'), JSON.stringify(makeSeries({ seed: 32, count: 6000, stepSec: 86400, drift: 0.0004 })));
    return { root, sub };
}
const SPLIT_RUN = { tf: '1w', workers: 1, window: 300, warmup: 150, bootstrap: 50, writeFiles: false, silent: true };

test('archiveBenchmark: parseCliArgs ayar/son sınav bayraklarını ayrıştırır', () => {
    const a = parseCliArgs(['--dir', '/x', '--ablation', '--split', 'tune', '--symbols-file', 's.txt', '--exclude-file', 'e.txt', '--min-bars', '500', '--candidate', 'c.json']);
    assert.equal(a.split, 'tune');
    assert.equal(a.symbolsFile, 's.txt');
    assert.equal(a.excludeFile, 'e.txt');
    assert.equal(a.minBars, 500);
    assert.equal(a.candidate, 'c.json');
    assert.equal(a.forceFinal, false);
    assert.equal(a.allDirs, false, 'tune varsayılanı yalnız LONG');
    const f = parseCliArgs(['--dir', '/x', '--split', 'final', '--force-final']);
    assert.equal(f.split, 'final');
    assert.equal(f.forceFinal, true);
    assert.equal(f.allDirs, true, 'son sınav LONG+SHORT');
    const d = parseCliArgs(['--dir', '/x']);
    assert.equal(d.split, '');
    assert.equal(d.minBars, 0);
    assert.equal(d.symbolsFile, '');
});

test('archiveBenchmark: tune 2023 barlarını keser, sembol listesi ve hariç listesi uygulanır', async () => {
    const { root, sub } = makeFakeArchive();
    try {
        fs.writeFileSync(path.join(root, 'set.txt'), 'AAPL\nmsft\n\n');
        fs.writeFileSync(path.join(root, 'ex.txt'), 'MSFT\n');
        const res = await runAblationBenchmark({ ...SPLIT_RUN, dir: sub, split: 'tune', symbolsFile: path.join(root, 'set.txt'), excludeFile: path.join(root, 'ex.txt') });
        const { report, entries } = res;
        assert.equal(report.meta.split, 'tune');
        assert.deepEqual(report.meta.periods.map(p => p.id), ['t1', 't2', 't3']);
        assert.deepEqual(entries.map(e => e.symbol), ['AAPL']);
        const cut = Date.UTC(2023, 0, 1) / 1000;
        let n = 0;
        for (const e of entries) {
            for (const [id, list] of Object.entries(e.trades)) {
                for (const tr of list) {
                    n++;
                    assert.ok(tr.entryTime < cut && tr.exitTime < cut, `${id} ${tr.entryTime}/${tr.exitTime}`);
                }
            }
            assert.ok(Array.isArray(e.trades.random_full), 'rastgele eşleşme işçide üretilmeli');
        }
        assert.ok(n > 0, 'işlem olmalı');
        assert.equal(report.meta.longOnly, true);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('archiveBenchmark: --candidate aday varyantı rapora, rastgele tabana ve portföye ekler', async () => {
    const { root, sub } = makeFakeArchive(['AAPL', 'MSFT']);
    try {
        const candPath = path.join(root, 'aday.json');
        fs.writeFileSync(candPath, JSON.stringify({ label: 'Aday: yalın LONG', components: {}, filters: {}, dirs: 'long' }));
        const { report, markdown, entries } = await runAblationBenchmark({ ...SPLIT_RUN, dir: sub, split: 'tune', candidate: candPath });
        const c = report.variants.find(v => v.id === 'candidate');
        assert.ok(c && c.stats.all.trades > 0, 'aday işlem üretmeli');
        assert.equal(report.meta.candidate.label, 'Aday: yalın LONG');
        assert.ok(report.baselines.some(b => b.id === 'candidate' && b.randomId === 'random_candidate'));
        assert.ok(report.verdict.candidate);
        assert.ok(report.portfolio.some(r => r.pool === 'candidate'));
        assert.equal(report.directions.candidate.bear.all.trades, 0);
        assert.ok(entries.every(e => Array.isArray(e.trades.random_candidate)));
        assert.match(markdown, /Aday: yalın LONG/);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('archiveBenchmark: son sınav kilidi, rastgele eşleşme, yön ve sermaye bölümleri', async () => {
    const { root, sub } = makeFakeArchive();
    const lockDir = path.join(root, 'bench');
    try {
        const res = await runAblationBenchmark({ ...SPLIT_RUN, dir: sub, split: 'final', lockDir });
        const lockPath = path.join(lockDir, '.final-1w.lock');
        assert.ok(fs.existsSync(lockPath), 'kilit yazılmalı');
        const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
        assert.equal(lock.tf, '1w');
        assert.equal(lock.symbols, 3);

        const { report, markdown } = res;
        assert.equal(report.meta.split, 'final');
        assert.equal(report.meta.longOnly, false, 'son sınav LONG+SHORT');
        assert.deepEqual(report.meta.periods.map(p => p.id), ['t1', 't2', 't3', 'oos']);
        assert.equal(report.baselines[0].id, 'full');
        assert.equal(report.baselines[0].randomId, 'random_full');
        assert.ok(report.baselines.some(b => b.id === 'add_base'));
        assert.ok(report.directions.full.bull && report.directions.full.bear);
        assert.ok(report.directions.full.bull.all.trades + report.directions.full.bear.all.trades === report.variants.find(v => v.id === 'full').stats.all.trades);
        assert.ok(report.spy && 'sharpe' in report.spy);
        assert.ok(report.equity.full && 'cagr' in report.equity.full);
        assert.deepEqual(report.verdict.full.checks.map(c => c.id), ['ci', 'random', 'spy', 'consistency']);
        assert.match(markdown, /## Başarı ölçütü/);
        assert.match(markdown, /## Rastgele girişe göre/);
        assert.match(markdown, /## Yön kırılımı/);
        assert.match(markdown, /## Sermaye eğrisi/);
        assert.ok(markdown.indexOf('## Başarı ölçütü') < markdown.indexOf('## A. Tam sistem'), 'başarı ölçütü en başta');
        assert.match(markdown, /2023–2026 \(Son Sınav\)/);

        await assert.rejects(
            runAblationBenchmark({ ...SPLIT_RUN, dir: sub, split: 'final', lockDir }),
            /son sınav zaten koşuldu/
        );
        assert.doesNotThrow(() => checkFinalLock('1d', { lockDir }), 'farklı TF engellenmez');
        assert.throws(() => checkFinalLock('1w', { lockDir }), /son sınav zaten koşuldu/);
        assert.doesNotThrow(() => checkFinalLock('1w', { lockDir, forceFinal: true }));
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('signalBacktest: slot sınırlı portföy sıralamaya göre seçer, slotu çıkıştan sonra boşaltır', () => {
    const mk = (symbol, entryTime, exitTime, r, fullScore, volRatio, smart) => ({ symbol, entryTime, exitTime, r, fullScore, volRatio, smart });
    const trades = [
        mk('A', 100, 300, 1, 90, 1.0, 10),
        mk('B', 100, 300, -1, 70, 3.0, 50),
        mk('C', 100, 150, 2, 80, 2.0, 30),
        mk('D', 200, 400, 0.5, 60, 1.0, 1), // C 150'de çıktı → 1 slot boş
        mk('E', 300, 500, 3, 99, 1.0, 1) // A/B 300'de çıkıyor: aynı mumda boşalmış sayılmaz
    ];
    const byScore = simulateSlotPortfolio(trades, { slots: 2, rankBy: 'score' }).map(t => t.symbol);
    assert.deepEqual(byScore, ['A', 'C', 'D']);
    const byVol = simulateSlotPortfolio(trades, { slots: 2, rankBy: 'volRatio' }).map(t => t.symbol);
    assert.deepEqual(byVol, ['B', 'C', 'D']);
    const bySmart = simulateSlotPortfolio(trades, { slots: 1, rankBy: 'smart' }).map(t => t.symbol);
    assert.deepEqual(bySmart, ['B']);
    const r1 = simulateSlotPortfolio(trades, { slots: 2, rankBy: 'random', seed: 3 }).map(t => t.symbol);
    const r2 = simulateSlotPortfolio(trades, { slots: 2, rankBy: 'random', seed: 3 }).map(t => t.symbol);
    assert.deepEqual(r1, r2, 'aynı tohum aynı seçim');
    assert.ok(r1.length >= 2);

    const cmp = computePortfolioComparison([{ symbol: 'X', trades: { full: trades } }], { slots: 2, seeds: 20, pools: [{ id: 'full', label: 'Havuz' }] });
    assert.equal(cmp.length, 4);
    for (const row of cmp.filter(x => x.rankBy !== 'random')) {
        for (const k of ['dev', 'crisis', 'oos']) assert.ok(row.pctVsRandom[k] === null || (row.pctVsRandom[k] >= 0 && row.pctVsRandom[k] <= 100));
    }
});

test('signalBacktest: kümeli bootstrap — referansın farkı 0, GA ortalamayı kapsar, net üstünlük ayrışır', () => {
    const t = y => Math.floor(Date.UTC(y, 5, 1) / 1000);
    const symbolTrades = [];
    for (let i = 0; i < 40; i++) {
        const base = [];
        const better = [];
        for (let k = 0; k < 6; k++) {
            const r = ((i * 7 + k * 3) % 5) - 1.5; // -1.5..2.5
            base.push({ entryTime: t(2024), r });
            better.push({ entryTime: t(2024), r: r + 1 });
        }
        symbolTrades.push({ symbol: `S${i}`, trades: { full: base, better } });
    }
    const ci = clusterBootstrapAvgR(symbolTrades, ['full', 'better'], { iterations: 400 });
    assert.equal(ci.full.oos.deltaLo, 0);
    assert.equal(ci.full.oos.deltaHi, 0);
    const mean = calcTradeStats(symbolTrades.flatMap(s => s.trades.full)).avgR;
    assert.ok(ci.full.oos.lo <= mean && mean <= ci.full.oos.hi);
    assert.ok(ci.better.oos.deltaLo > 0.9 && ci.better.oos.deltaHi < 1.1, 'sabit +1 fark');
    assert.equal(ci.full.dev.lo, null, 'işlem olmayan dönemde GA yok');
});

test('signalBacktest: eşik hassasiyeti varyantları minimum skoru uygular', () => {
    const variants = buildAblationVariants('1w');
    const full = variants.find(v => v.id === 'full');
    for (const thr of THRESHOLD_SWEEP) {
        const v = variants.find(x => x.id === `thr_${thr}`);
        const vNoMc = variants.find(x => x.id === `thr_${thr}_noMc`);
        assert.ok(v && vNoMc, `thr_${thr}`);
        assert.equal(v.minScore, thr);
        assert.deepEqual(v.filters, full.filters, 'canlı filtreler korunur');
        assert.deepEqual(vNoMc.components, { forecastCap: false });
    }
    const bars = makeSeries({ seed: 6, count: 640 });
    const spy = makeSeries({ seed: 40, count: 640, drift: 0.002 });
    const pick = variants.filter(v => ['full', 'thr_70', 'thr_55', 'thr_80'].includes(v.id));
    const run = runSignalBacktest(bars, { ...BT_OPTS, symbol: 'AAPL', benchBars: spy, variants: pick });
    assert.deepEqual(run.trades.thr_70, run.trades.full);
    for (const tr of run.trades.thr_55) assert.ok(tr.score >= 55);
    for (const tr of run.trades.thr_80) assert.ok(tr.score >= 80);
    assert.ok(run.trades.thr_55.length >= 1, 'düşük eşikte işlem olmalı');
});

test('signalBacktest: mum etiketi — teyit adı, ters yönlü mum, teyit yok', () => {
    assert.equal(candleBreakdownKey(null, 'bull'), CANDLE_NONE_KEY);
    assert.equal(candleBreakdownKey({ found: false, name: 'X' }, 'bull'), CANDLE_NONE_KEY);
    assert.equal(candleBreakdownKey({ found: true, dir: 'bear', name: 'Ayı Yutan (Engulfing)' }, 'bull'), CANDLE_CONFLICT_KEY);
    assert.equal(candleBreakdownKey({ found: true, dir: 'bull', name: 'Boğa Yutan (Engulfing)' }, 'bull'), 'Boğa Yutan (Engulfing)');
});

test('signalBacktest: tür kırılımı — diğerlerine göre fark, Eğitim/İleri ayrımı ve değerlendirme', () => {
    const t = y => Math.floor(Date.UTC(y, 5, 1) / 1000);
    const symbolTrades = [];
    for (let i = 0; i < 40; i++) {
        const list = [];
        for (let k = 0; k < 4; k++) {
            const noise = ((i * 7 + k * 3) % 5) * 0.1 - 0.2; // -0.2..+0.2
            // İyi: Eğitimde ve İleride diğerlerinden 1R iyi
            list.push({ entryTime: t(2015), r: 1 + noise, pattern: 'İyi' });
            list.push({ entryTime: t(2024), r: 1 + noise, pattern: 'İyi' });
            // Kötü: Eğitimde kötü, İleride de kötü
            list.push({ entryTime: t(2012), r: -1 + noise, pattern: 'Kötü' });
            list.push({ entryTime: t(2025), r: -1 + noise, pattern: 'Kötü' });
            // Dönen: Eğitimde kötü, İleride iyi
            list.push({ entryTime: t(2021), r: -1 + noise, pattern: 'Dönen' });
            list.push({ entryTime: t(2023), r: 1 + noise, pattern: 'Dönen' });
            list.push({ entryTime: t(2018), r: -1 / 3 + noise, pattern: 'Orta' }); // diğerlerinin Eğitim ortalaması
        }
        if (i < 2) list.push({ entryTime: t(2016), r: 5, pattern: 'Nadir' });
        symbolTrades.push({ symbol: `S${i}`, trades: { full: list } });
    }
    const res = breakdownTradesByKey(symbolTrades, 'full', 'pattern', { iterations: 300 });
    const row = k => res.rows.find(r => r.key === k);
    assert.equal(res.rows[0].segments.train.trades >= res.rows[res.rows.length - 1].segments.train.trades, true, 'Eğitim işlem sayısına göre sıralı');
    assert.equal(row('İyi').segments.train.trades, 160);
    assert.equal(row('İyi').segments.oos.trades, 160);
    assert.ok(row('İyi').trainDelta > 0.8 && row('İyi').ci.train.deltaLo > 0);
    assert.equal(row('İyi').verdict, 'güçlü (İleri teyitli)');
    assert.equal(row('Kötü').verdict, 'zayıf (İleri teyitli)');
    assert.equal(row('Dönen').verdict, 'zayıf (İleri teyit etmiyor)');
    assert.equal(row('Orta').verdict, 'fark yok');
    assert.equal(row('Nadir').verdict, 'yetersiz örnek');
    const totalTrades = symbolTrades.reduce((a, st) => a + st.trades.full.length, 0);
    assert.equal(res.rows.reduce((a, r) => a + r.stats.all.trades, 0), totalTrades);
    // Tek tür varsa "diğerleri" yoktur → fark tanımsız
    const solo = breakdownTradesByKey([{ symbol: 'A', trades: { full: [{ entryTime: t(2015), r: 1, pattern: 'Tek' }] } }], 'full', 'pattern', { iterations: 20 });
    assert.equal(solo.rows[0].trainDelta, null);
    assert.equal(solo.rows[0].verdict, 'yetersiz örnek');
});

test('signalBacktest: dönem seti parametresi — tune t1/t2/t3, final +oos, varsayılan birebir', () => {
    assert.deepEqual(PERIOD_SETS.tune.map(p => p.id), ['t1', 't2', 't3']);
    assert.deepEqual(PERIOD_SETS.tune.map(p => [p.minYear, p.maxYear]), [[2010, 2015], [2016, 2019], [2020, 2022]]);
    const last = PERIOD_SETS.final[PERIOD_SETS.final.length - 1];
    assert.deepEqual([last.id, last.minYear, last.maxYear], ['oos', 2023, 2026]);
    assert.deepEqual(PERIOD_SETS.final.slice(0, 3).map(p => p.id), ['t1', 't2', 't3']);
    assert.ok(Object.isFrozen(PERIOD_SETS.tune));

    const t = y => Math.floor(Date.UTC(y, 5, 1) / 1000);
    const list = [2012, 2017, 2021, 2024].map((y, i) => ({ entryTime: t(y), exitTime: t(y) + 10, r: i - 1 }));
    const fin = calcPeriodStats(list, PERIOD_SETS.final);
    for (const id of ['t1', 't2', 't3', 'oos']) assert.equal(fin[id].trades, 1, id);
    assert.equal(fin.all.trades, 4);
    const legacy = calcPeriodStats(list);
    assert.deepEqual(Object.keys(legacy), ['dev', 'crisis', 'oos', 'all']);
    assert.equal(legacy.dev.trades, 2);

    const ci = clusterBootstrapAvgR([{ symbol: 'A', trades: { full: list } }, { symbol: 'B', trades: { full: list } }], ['full'], { iterations: 20, periods: PERIOD_SETS.tune });
    assert.deepEqual(Object.keys(ci.full), ['t1', 't2', 't3']);
});
