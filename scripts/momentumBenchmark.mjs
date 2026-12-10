#!/usr/bin/env node
// =====================================================================
// MOMENTUM / GÖRELİ GÜÇ GEÇMİŞ TESTİ KOŞUCUSU (Proje B)
// Tüm evreni tek süreçte belleğe alır (kesitsel sıralama tüm hisseleri aynı anda ister).
//   --split tune     : 2010–2022 ayar verisinde 14 varyant + önceden sabit aday seçimi
//   --split final    : kilitli aday(lar), 2023–2026 görülmemiş hisseler, BİR KEZ (kilit dosyası)
//   --split forward  : kilitli aday(lar), --from tarihinden sonraki yeni veri, BİR KEZ
// Tasarım: docs/superpowers/specs/2026-12-10-momentum-design.md
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
    discoverArchiveFiles,
    loadArchiveBars,
    checkFinalLock,
    writeFinalLock,
    readSymbolList,
    TUNE_MAX_TIME
} from './archiveBenchmark.mjs';
import { PERIOD_SETS, calcPeriodStats, clusterBootstrapAvgR, simulateSlotPortfolio } from '../js/signalBacktest.js';
import { simulateEquityCurve, buyHoldEquity, calcEquityStats, evaluateSuccessCriteria } from '../js/baselineBacktest.js';
import {
    buildMomentumVariants,
    buildRankIndex,
    findMomentumSignals,
    findGapSignals,
    prepareSymbol,
    simulateFixedTrades,
    buildRandomStockTrades,
    buildRandomDayTrades,
    classicMomentumPortfolio,
    selectMomentumCandidate,
    TUNE_UNION_PERIOD
} from '../js/momentumBacktest.js';

const SPLITS = ['tune', 'final', 'forward'];
const LOCK_NAMES = { final: '1d-momentum', forward: '1d-momentum-forward' };
/** İleriye dönük testte karar için gereken en az işlem */
export const FORWARD_MIN_TRADES = 30;
const SLOTS = 4;

export function parseMomentumArgs(argv = []) {
    const out = { dir: '', split: 'tune', symbolsFile: '', excludeFile: '', minBars: 0, candidate: '', from: '', forceFinal: false, out: '', bootstrap: 1000, help: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const next = () => argv[++i];
        if (a === '--dir') out.dir = next();
        else if (a === '--split') out.split = next();
        else if (a === '--symbols-file') out.symbolsFile = next();
        else if (a === '--exclude-file') out.excludeFile = next();
        else if (a === '--min-bars') out.minBars = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--candidate') out.candidate = next();
        else if (a === '--from') out.from = next();
        else if (a === '--force-final') out.forceFinal = true;
        else if (a === '--out') out.out = next();
        else if (a === '--bootstrap') out.bootstrap = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--help' || a === '-h') out.help = true;
    }
    if (!SPLITS.includes(out.split)) throw new Error(`Geçersiz --split: ${out.split} (beklenen: ${SPLITS.join(', ')})`);
    return out;
}

const yearOf = t => new Date(t * 1000).getUTCFullYear();

function readCandidate(file, grid) {
    if (!file || !fs.existsSync(file)) throw new Error('Aday dosyası gerekli (--candidate benchmarks/momentum_aday_1d.json); önce --split tune koşup adayı kilitleyin.');
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const ids = Array.isArray(json.ids) ? json.ids : [];
    if (!ids.length) throw new Error(`Aday dosyasında ids boş: ${file}`);
    for (const id of ids) if (!grid.some(v => v.id === id)) throw new Error(`Aday ızgarada yok: ${id}`);
    return { ids, file, selectedAt: json.selectedAt || null };
}

function periodsFor(split, fromTime) {
    if (split === 'tune') return PERIOD_SETS.tune;
    if (split === 'final') return PERIOD_SETS.final;
    const d = new Date(fromTime * 1000).toISOString().slice(0, 10);
    return [...PERIOD_SETS.tune, { id: 'fwd', label: `İleri test (${d} →)`, short: 'İleri test', minYear: 2023, maxYear: 2100 }];
}

function lastPeriodRange(periods, spyBars) {
    const last = periods[periods.length - 1];
    const fromTime = Date.UTC(last.minYear, 0, 1) / 1000;
    let toTime = Math.min(Date.UTC(last.maxYear + 1, 0, 1) / 1000 - 1, Date.UTC(2100, 0, 1) / 1000);
    if (spyBars.length) toTime = Math.min(toTime, spyBars[spyBars.length - 1].time);
    return { last, fromTime, toTime };
}

function log(silent, msg) {
    if (!silent) console.log(msg);
}

/**
 * @param opts { dir, split, symbolsFile, excludeFile, minBars, candidate, from, forceFinal, out, bootstrap, lockDir, silent }
 */
export async function runMomentumBenchmark(opts = {}) {
    const t0 = Date.now();
    const split = opts.split || 'tune';
    if (!SPLITS.includes(split)) throw new Error(`Geçersiz split: ${split}`);
    const silent = Boolean(opts.silent);
    const lockDir = opts.lockDir || 'benchmarks';
    const bootstrap = Number.isFinite(opts.bootstrap) ? opts.bootstrap : 1000;
    const grid = buildMomentumVariants();

    let candidate = null;
    let lockName = null;
    let fromTime = null;
    if (split !== 'tune') {
        candidate = readCandidate(opts.candidate, grid);
        if (split === 'forward') {
            fromTime = opts.from ? Date.parse(`${opts.from}T00:00:00Z`) / 1000 : NaN;
            if (!Number.isFinite(fromTime)) throw new Error('İleriye dönük test --from YYYY-MM-DD ister (aday kilit tarihi).');
        }
        lockName = LOCK_NAMES[split];
        checkFinalLock(lockName, { lockDir, forceFinal: Boolean(opts.forceFinal) });
    }
    const variants = split === 'tune' ? grid : grid.filter(v => candidate.ids.includes(v.id));
    const periods = periodsFor(split, fromTime);
    const maxTime = split === 'tune' ? TUNE_MAX_TIME : Infinity;

    // 1) Yükleme
    const discovered = discoverArchiveFiles(opts.dir, '1d');
    let stockFiles = discovered.stockFiles;
    if (opts.symbolsFile) {
        const keep = readSymbolList(opts.symbolsFile);
        stockFiles = stockFiles.filter(f => keep.has(String(f.symbol).toUpperCase()));
    }
    if (opts.excludeFile) {
        const drop = readSymbolList(opts.excludeFile);
        stockFiles = stockFiles.filter(f => !drop.has(String(f.symbol).toUpperCase()));
    }
    log(silent, `  Yükleniyor: ${stockFiles.length} hisse (${split})`);
    const universe = [];
    const skipped = [];
    for (const f of stockFiles) {
        const bars = loadArchiveBars(f.filePath, 0).filter(b => b.time < maxTime);
        if (opts.minBars > 0 && bars.length < opts.minBars) {
            skipped.push({ symbol: f.symbol, bars: bars.length });
            continue;
        }
        universe.push({ symbol: f.symbol, bars });
    }
    const spyFile = discovered.benchmarkFiles.SPY || null;
    const spyBars = spyFile ? loadArchiveBars(spyFile.filePath, 0).filter(b => b.time < maxTime) : [];

    // 2) Kesitsel sıralama ve sembol hazırlığı
    log(silent, '  Kesitsel momentum sıralaması çıkarılıyor');
    const rankIndex = buildRankIndex(universe);
    const preps = new Map(universe.map(u => [u.symbol, prepareSymbol(u.symbol, u.bars)]));

    // 3) İşlemler ve rastgele tabanlar
    log(silent, `  ${variants.length} varyant: işlemler ve rastgele hisse/gün tabanları`);
    const keepTrade = t => split !== 'forward' || t.entryTime < TUNE_MAX_TIME || t.entryTime >= fromTime;
    const inPeriods = t => periods.some(p => yearOf(t.entryTime) >= p.minYear && yearOf(t.entryTime) <= p.maxYear);
    const entries = universe.map(u => ({ symbol: u.symbol, trades: {} }));
    const entryBySym = new Map(entries.map(e => [e.symbol, e]));
    for (const v of variants) {
        const rsId = `rs_${v.id}`;
        const rdId = `rd_${v.id}`;
        for (const e of entries) {
            e.trades[v.id] = [];
            e.trades[rsId] = [];
            e.trades[rdId] = [];
        }
        let seedBase = 0;
        for (const u of universe) {
            seedBase++;
            const prep = preps.get(u.symbol);
            let trades;
            if (v.family === 'M') {
                const pct = rankIndex.get(u.symbol)[v.lookback];
                const sig = findMomentumSignals(u.bars, pct, v);
                trades = simulateFixedTrades(prep, sig, { variantId: v.id, scoreAt: i => pct[i] });
            } else {
                const sig = findGapSignals(u.bars, v);
                const bars = u.bars;
                trades = simulateFixedTrades(prep, sig, { variantId: v.id, scoreAt: i => Math.abs(bars[i].open / bars[i - 1].close - 1) });
            }
            trades = trades.filter(t => keepTrade(t) && inPeriods(t));
            entryBySym.get(u.symbol).trades[v.id] = trades;
            const rd = buildRandomDayTrades(prep, trades, { periods, seed: 1000 + seedBase }).filter(keepTrade);
            entryBySym.get(u.symbol).trades[rdId] = rd;
        }
        const allReal = entries.flatMap(e => e.trades[v.id]);
        const rs = buildRandomStockTrades(allReal, preps, { seed: 13 });
        for (const t of rs) entryBySym.get(t.symbol).trades[rsId].push(t);
    }

    // 4) İstatistik, GA ve sermaye
    log(silent, `  Güven aralıkları (${bootstrap} bootstrap) ve sermaye eğrileri`);
    const { last, fromTime: lastFrom, toTime: lastTo } = lastPeriodRange(periods, spyBars);
    const inLast = t => yearOf(t.entryTime) >= last.minYear && yearOf(t.entryTime) <= last.maxYear;
    const spy = calcEquityStats(buyHoldEquity(spyBars, { fromTime: lastFrom, toTime: lastTo }), { fromTime: lastFrom, toTime: lastTo });
    const tuneIds = PERIOD_SETS.tune.map(p => p.id);
    const rows = variants.map(v => {
        const rsId = `rs_${v.id}`;
        const rdId = `rd_${v.id}`;
        const all = entries.flatMap(e => e.trades[v.id]);
        const stats = calcPeriodStats(all, periods);
        const statsRs = calcPeriodStats(entries.flatMap(e => e.trades[rsId]), periods);
        const statsRd = calcPeriodStats(entries.flatMap(e => e.trades[rdId]), periods);
        let vsStock = null;
        let vsDay = null;
        let union = null;
        if (bootstrap > 0) {
            vsStock = clusterBootstrapAvgR(entries, [v.id, rsId], { refId: rsId, iterations: bootstrap, periods })[v.id] || null;
            vsDay = clusterBootstrapAvgR(entries, [v.id, rdId], { refId: rdId, iterations: bootstrap, periods })[v.id] || null;
            if (split === 'tune') union = clusterBootstrapAvgR(entries, [v.id, rsId], { refId: rsId, iterations: bootstrap, periods: TUNE_UNION_PERIOD })[v.id] || null;
        }
        const taken = simulateSlotPortfolio(all.filter(inLast), { slots: SLOTS, rankBy: 'smart' });
        const equity = calcEquityStats(simulateEquityCurve(taken, { riskPct: 0.01 }), { fromTime: lastFrom, toTime: lastTo });
        const consistencyPositive = tuneIds.filter(id => stats[id] && stats[id].trades > 0 && stats[id].avgR > 0).length;
        const lastEntryTime = all.length ? Math.max(...all.map(t => t.entryTime)) : null;
        return {
            id: v.id,
            family: v.family,
            label: v.label,
            stats,
            statsRandomStock: statsRs,
            statsRandomDay: statsRd,
            vsStock,
            vsDay,
            ciUnion: union && union.tuneAll ? { lo: union.tuneAll.lo, hi: union.tuneAll.hi } : null,
            vsStockUnion: union && union.tuneAll ? { deltaLo: union.tuneAll.deltaLo, deltaHi: union.tuneAll.deltaHi } : null,
            consistencyPositive,
            equity,
            lastEntryTime
        };
    });

    const classic = classicMomentumPortfolio(preps, rankIndex, { fromTime: lastFrom, toTime: lastTo });

    const report = {
        meta: {
            mode: 'momentum',
            split,
            generatedAt: new Date().toISOString(),
            elapsedSec: Math.round((Date.now() - t0) / 100) / 10,
            dir: opts.dir,
            symbolsTested: universe.length,
            skipped,
            periods,
            slots: SLOTS,
            bootstrap,
            candidate: candidate ? { ids: candidate.ids, file: candidate.file, selectedAt: candidate.selectedAt } : null,
            from: split === 'forward' ? opts.from : null
        },
        variants: rows,
        spy,
        classic
    };

    if (split === 'tune') {
        report.candidates = {
            M: selectMomentumCandidate(rows, { family: 'M' }),
            G: selectMomentumCandidate(rows, { family: 'G' })
        };
    } else {
        report.verdict = Object.fromEntries(rows.map(r => {
            const v = evaluateSuccessCriteria({ stats: r.stats, ci: r.vsStock || {}, ciVsRandom: r.vsStock || {}, equity: r.equity, spy, periods });
            if (split === 'forward') {
                const n = r.stats[last.id] ? r.stats[last.id].trades : 0;
                if (n < FORWARD_MIN_TRADES) return [r.id, { ...v, passed: false, insufficient: true, minTrades: FORWARD_MIN_TRADES }];
            }
            return [r.id, v];
        }));
        writeFinalLock(lockName, { lockDir, symbols: universe.length });
    }

    const markdown = formatMomentumMarkdown(report);
    let outJsonPath = '';
    let outMdPath = '';
    if (opts.out) {
        fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
        outJsonPath = `${opts.out}.json`;
        outMdPath = `${opts.out}.md`;
        fs.writeFileSync(outJsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
        fs.writeFileSync(outMdPath, markdown, 'utf8');
    }
    return { report, markdown, outJsonPath, outMdPath };
}

// ---------------------------------------------------------------------
// MARKDOWN
// ---------------------------------------------------------------------
const nf = (v, d = 2) => (Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(d)}` : '—');
const pctf = (v, d = 1) => (Number.isFinite(v) ? `%${(v * 100).toFixed(d)}` : '—');
const ddf = v => (Number.isFinite(v) ? `%${v.toFixed(1)}` : '—');

function statCell(st) {
    if (!st || !st.trades) return '—';
    return `${st.trades} · %${Math.round(st.winRate)} · ${nf(st.avgR)}`;
}

function deltaCell(ci) {
    if (!ci || !Number.isFinite(ci.deltaLo)) return '';
    const mark = ci.deltaLo > 0 || ci.deltaHi < 0 ? ' ✱' : '';
    return `[${nf(ci.deltaLo)}, ${nf(ci.deltaHi)}]${mark}`;
}

const CHECK_LABELS = { ci: 'GA > 0', random: 'Rastgele hisseden iyi', spy: "SPY'ye karşı", consistency: 'Tutarlılık' };

export function formatMomentumMarkdown(report) {
    const m = report.meta;
    const per = m.periods;
    const L = [];
    const splitLabel = { tune: 'Ayar (2010–2022)', final: 'Ön sınav (2023–2026, görülmemiş hisseler)', forward: `İleriye dönük test (${m.from} →)` }[m.split];
    L.push(`# Momentum / Göreli Güç Testi — ${splitLabel}`);
    L.push('');
    L.push(`- Oluşturma: ${m.generatedAt} · Süre: ${m.elapsedSec}s · Evren: ${m.symbolsTested} hisse${m.skipped.length ? ` · Kısa geçmiş nedeniyle atlanan: ${m.skipped.length}` : ''}`);
    L.push('- Kural: sinyal t kapanışında, giriş t+1 açılışında; stop 2×ATR14, TP1 1,5R (%20), TP2 3R, kalan Supertrend ile; en çok 45 bar; ücret %0,15.');
    L.push(`- Rastgele hisse: aynı gün aynı evrenden başka bir hisse, işlem başı 20 eşleşme. Rastgele gün: aynı hissede aynı dönemde rastgele gün.`);
    if (m.candidate) L.push(`- Aday: ${m.candidate.ids.join(', ')} (${m.candidate.file}${m.candidate.selectedAt ? `, kilit ${m.candidate.selectedAt}` : ''})`);
    L.push('');

    if (report.verdict) {
        L.push('## Başarı ölçütü');
        L.push(`Önceden sabit dört koşul, ${per[per.length - 1].label} üzerinden. Hepsi geçmeden aday "avantajlı" sayılmaz.`);
        L.push('');
        L.push(`| Varyant | ${Object.values(CHECK_LABELS).join(' | ')} | Sonuç |`);
        L.push(`|---|${Object.keys(CHECK_LABELS).map(() => '---').join('|')}|---|`);
        for (const r of report.variants) {
            const v = report.verdict[r.id];
            const cells = Object.keys(CHECK_LABELS).map(id => {
                const c = v.checks.find(x => x.id === id);
                return c ? `${c.pass ? '✅' : '❌'} ${c.detail}` : '—';
            });
            const result = v.insufficient ? `YETERSİZ VERİ (< ${v.minTrades} işlem)` : (v.passed ? 'GEÇTİ' : 'KALDI');
            L.push(`| ${r.label} | ${cells.join(' | ')} | ${result} |`);
        }
        L.push('');
    }

    L.push('## Varyantlar');
    L.push('Hücre: **işlem · %kazanç · R/işlem**; altında rastgele hisseye (RH) ve rastgele güne (RG) göre fark %95 GA (✱ = sıfırdan ayrışıyor).');
    L.push('');
    L.push(`| Varyant | ${per.map(p => p.label).join(' | ')} |`);
    L.push(`|---|${per.map(() => '---:').join('|')}|`);
    for (const r of report.variants) {
        const cells = per.map(p => {
            const parts = [statCell(r.stats[p.id])];
            const rs = r.statsRandomStock[p.id];
            const rd = r.statsRandomDay[p.id];
            if (rs && rs.trades) parts.push(`RH ${nf(rs.avgR)} ${deltaCell(r.vsStock && r.vsStock[p.id])}`.trim());
            if (rd && rd.trades) parts.push(`RG ${nf(rd.avgR)} ${deltaCell(r.vsDay && r.vsDay[p.id])}`.trim());
            return parts.join('<br>');
        });
        L.push(`| ${r.label} | ${cells.join(' | ')} |`);
    }
    L.push('');

    if (report.candidates) {
        L.push('## Seçilen aday');
        L.push('Kural (koşudan önce sabit): 2010–2022 birleşik GA alt sınırı > 0, rastgele hisseye göre fark GA alt sınırı > 0 ve en az 2/3 ayar döneminde R/işlem > 0; uygunlar arasında fark alt sınırı en yüksek olan.');
        L.push('');
        for (const fam of ['M', 'G']) {
            const c = report.candidates[fam];
            const famLabel = fam === 'M' ? 'Momentum + tetik (M)' : 'Sert tepki sonrası sürüklenme (G)';
            L.push(`- **${famLabel}:** ${c ? `\`${c.id}\` — ${c.reason}` : 'aday yok (hiçbir varyant üç koşulu birlikte geçmedi)'}`);
        }
        L.push('');
        L.push('| Varyant | 2010–2022 GA | Rastgele hisseye göre fark GA | Pozitif ayar dönemi |');
        L.push('|---|---:|---:|---:|');
        for (const r of report.variants) {
            L.push(`| ${r.label} | ${r.ciUnion ? `[${nf(r.ciUnion.lo)}, ${nf(r.ciUnion.hi)}]` : '—'} | ${r.vsStockUnion ? `[${nf(r.vsStockUnion.deltaLo)}, ${nf(r.vsStockUnion.deltaHi)}]` : '—'} | ${r.consistencyPositive}/3 |`);
        }
        L.push('');
    }

    const lastLabel = per[per.length - 1].label;
    L.push(`## Klasik momentum portföyü (${lastLabel})`);
    L.push('Her ayın ilk işlem gününde 12-1 ay momentumunda en güçlü %10 eşit ağırlıkla; rastgele = aynı gün aynı sayıda rastgele hisse (100 çekiliş medyanı).');
    L.push('');
    L.push('| Portföy | Yıllık getiri | Maks düşüş | Sharpe |');
    L.push('|---|---:|---:|---:|');
    const c = report.classic;
    L.push(`| Momentum (en güçlü %10, ~${c.holdings ?? '—'} hisse) | ${pctf(c.momentum.cagr)} | ${ddf(c.momentum.maxDrawdownPct)} | ${nf(c.momentum.sharpe)} |`);
    L.push(`| Rastgele aynı sayıda hisse (medyan) | ${pctf(c.randomMedian.cagr)} | ${ddf(c.randomMedian.maxDrawdownPct)} | ${nf(c.randomMedian.sharpe)} |`);
    L.push(`| SPY al-tut | ${pctf(report.spy.cagr)} | ${ddf(report.spy.maxDrawdownPct)} | ${nf(report.spy.sharpe)} |`);
    L.push('');

    L.push(`## Sermaye eğrisi vs SPY (${lastLabel})`);
    L.push(`İşlem başı %1 risk, ${m.slots} slot, sıralama: momentum yüzdeliği (G'de boşluk büyüklüğü). Sharpe aylık getirilerden yıllıklandırılmıştır.`);
    L.push('');
    L.push('| Eğri | Yıllık getiri | Maks düşüş | Sharpe |');
    L.push('|---|---:|---:|---:|');
    for (const r of report.variants) L.push(`| ${r.label} | ${pctf(r.equity.cagr)} | ${ddf(r.equity.maxDrawdownPct)} | ${nf(r.equity.sharpe)} |`);
    L.push(`| SPY al-tut | ${pctf(report.spy.cagr)} | ${ddf(report.spy.maxDrawdownPct)} | ${nf(report.spy.sharpe)} |`);
    L.push('');

    L.push('## İleriye dönük test nasıl koşulur');
    L.push('Aday kilitlendikten 3–6 ay sonra arşiv güncellenir ve kilitli aday, kilit tarihinden sonraki veride **bir kez** koşulur:');
    L.push('');
    L.push('```bash');
    L.push('node scripts/momentumBenchmark.mjs --dir <arşiv> --split forward --from <kilit tarihi YYYY-MM-DD> --exclude-file benchmarks/ayar_seti_1d.txt --min-bars 600 --candidate benchmarks/momentum_aday_1d.json --out benchmarks/momentum_ileri_1d_<tarih>');
    L.push('```');
    L.push('');
    L.push(`Kilit dosyası: \`benchmarks/.final-${LOCK_NAMES.forward}.lock\`. Son dönemde ${FORWARD_MIN_TRADES} işlemden az varsa sonuç "yetersiz veri" sayılır.`);
    L.push('');
    return L.join('\n');
}

function printUsage() {
    console.log(`Kullanım: node scripts/momentumBenchmark.mjs --dir <arşiv> [seçenekler]

  --split tune|final|forward   tune: 2010–2022 ayar + aday seçimi (varsayılan)
                               final: kilitli aday, 2023–2026, bir kez
                               forward: kilitli aday, --from sonrası yeni veri, bir kez
  --symbols-file <dosya>       yalnız bu semboller
  --exclude-file <dosya>       bu sembolleri dışla
  --min-bars <n>               daha kısa geçmişli hisseleri atla
  --candidate <json>           final/forward için aday dosyası ({ "ids": [...] })
  --from YYYY-MM-DD            forward başlangıcı (aday kilit tarihi)
  --force-final                kilidi yok say (sonucu ayar verisine çevirir!)
  --bootstrap <n>              bootstrap örnek sayısı (varsayılan 1000)
  --out <önek>                 <önek>.md ve <önek>.json yaz`);
}

async function main() {
    const args = parseMomentumArgs(process.argv.slice(2));
    if (args.help || !args.dir) {
        printUsage();
        process.exit(args.help ? 0 : 1);
    }
    console.log(`\n▶ Momentum testi: ${args.split}`);
    const { report, outJsonPath, outMdPath } = await runMomentumBenchmark(args);
    console.log(`✓ Tamamlandı (${report.meta.elapsedSec}s): ${report.meta.symbolsTested} hisse, ${report.variants.length} varyant`);
    if (report.candidates) {
        for (const [fam, c] of Object.entries(report.candidates)) console.log(`  Aday (${fam}): ${c ? c.id : 'yok'}`);
    }
    if (report.verdict) {
        for (const [id, v] of Object.entries(report.verdict)) {
            console.log(`  Başarı ölçütü (${id}): ${v.insufficient ? 'YETERSİZ VERİ' : (v.passed ? 'GEÇTİ' : 'KALDI')} — ${v.checks.map(c => `${c.id} ${c.pass ? '✓' : '✗'}`).join(', ')}`);
        }
    }
    if (outMdPath) console.log(`  Raporlar yazıldı: ${outMdPath} & ${outJsonPath}`);
}

const isDirectCli = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirectCli) {
    main().catch(err => {
        console.error('Momentum testi hatası:', err && err.message ? err.message : err);
        process.exit(1);
    });
}
