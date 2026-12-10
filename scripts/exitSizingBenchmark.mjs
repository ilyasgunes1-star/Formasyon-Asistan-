#!/usr/bin/env node
// =====================================================================
// ÇIKIŞ KURALI VE POZİSYON BÜYÜKLÜĞÜ KOŞUCUSU (Proje C)
//   --split tune     : 2010–2022 ayar verisi; Aşama 1 (6 çıkış, nötr girişler) + gerekirse Aşama 2 (20 ayar)
//   --split pre      : kilitli aday (çıkış + risk + slot), 2023 → veri sonu, görülmemiş hisseler, BİR KEZ
//   --split forward  : kilitli aday, --from tarihinden sonraki yeni veri, BİR KEZ (en az 60 işlem)
// Tasarım: docs/superpowers/specs/2026-12-10-cikis-ve-buyukluk-design.md
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { discoverArchiveFiles, loadArchiveBars, checkFinalLock, writeFinalLock, readSymbolList, TUNE_MAX_TIME } from './archiveBenchmark.mjs';
import { PERIOD_SETS, calcPeriodStats, clusterBootstrapAvgR } from '../js/signalBacktest.js';
import { TUNE_UNION_PERIOD, prepareSymbol } from '../js/momentumBacktest.js';
import { buyHoldEquity, calcEquityStats } from '../js/baselineBacktest.js';
import {
    EXIT_VARIANTS,
    SIZING_GRID,
    MAX_DD_PCT,
    buildRandomEntryStream,
    simulateStream,
    dropOverlaps,
    medianHoldDays,
    evaluateExitValue,
    simulateSizedPortfolio,
    spyTrendEquity,
    selectSizingCandidate,
    evaluatePreExam
} from '../js/exitSizingBacktest.js';

const SPLITS = ['tune', 'pre', 'forward'];
const LOCK_NAMES = { pre: '1d-buyukluk-on', forward: '1d-buyukluk-forward' };
export const FORWARD_MIN_TRADES = 60;
const TUNE_FROM = Date.UTC(2010, 0, 1) / 1000;
const HOLD_REFS = ['h10', 'h20', 'h45'];

export function parseExitSizingArgs(argv = []) {
    const out = { dir: '', split: 'tune', symbolsFile: '', excludeFile: '', minBars: 0, candidate: '', writeCandidate: '', from: '', forceFinal: false, out: '', bootstrap: 1000, lockDir: 'benchmarks', help: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const next = () => argv[++i];
        if (a === '--dir') out.dir = next();
        else if (a === '--split') out.split = next();
        else if (a === '--symbols-file') out.symbolsFile = next();
        else if (a === '--exclude-file') out.excludeFile = next();
        else if (a === '--min-bars') out.minBars = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--candidate') out.candidate = next();
        else if (a === '--write-candidate') out.writeCandidate = next();
        else if (a === '--from') out.from = next();
        else if (a === '--force-final') out.forceFinal = true;
        else if (a === '--out') out.out = next();
        else if (a === '--bootstrap') out.bootstrap = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--lock-dir') out.lockDir = next();
        else if (a === '--help' || a === '-h') out.help = true;
    }
    if (!SPLITS.includes(out.split)) throw new Error(`Geçersiz --split: ${out.split} (beklenen: ${SPLITS.join(', ')})`);
    return out;
}

const yearOf = t => new Date(t * 1000).getUTCFullYear();
const yearStart = y => Date.UTC(y, 0, 1) / 1000;
const yearEnd = y => Date.UTC(y + 1, 0, 1) / 1000 - 1;

function readCandidate(file) {
    if (!file || !fs.existsSync(file)) throw new Error('Aday dosyası gerekli (--candidate benchmarks/buyukluk_aday_1d.json); önce --split tune --write-candidate ile adayı kilitleyin.');
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const exit = EXIT_VARIANTS.find(v => v.id === json.exitId && v.kind === 'stop');
    const grid = SIZING_GRID.find(g => g.riskPct === json.riskPct && g.slots === json.slots);
    if (!exit || !grid) throw new Error(`Aday ızgarada yok: ${JSON.stringify({ exitId: json.exitId, riskPct: json.riskPct, slots: json.slots })}`);
    return { exitId: json.exitId, riskPct: json.riskPct, slots: json.slots, selectedAt: json.selectedAt || null, file };
}

function log(silent, msg) {
    if (!silent) console.log(msg);
}

/** Sermaye eğrisini dönem pencerelerinde ölçer (eğri sürekli; pencere veriyle kırpılır). */
function windowStats(points, periods, union) {
    const lastT = points.length ? points[points.length - 1].time : 0;
    const one = p => calcEquityStats(points, { fromTime: yearStart(p.minYear), toTime: Math.min(yearEnd(p.maxYear), lastT) });
    return { perPeriod: Object.fromEntries(periods.map(p => [p.id, one(p)])), union: one(union) };
}

function loadUniverse(opts, maxTime, silent) {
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
    log(silent, `  Yükleniyor: ${stockFiles.length} hisse`);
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
    if (!spyBars.length) throw new Error('SPY verisi bulunamadı (takvim ve karşılaştırma için gerekli).');
    return { universe, skipped, spyBars };
}

export async function runExitSizingBenchmark(opts = {}) {
    const t0 = Date.now();
    const split = opts.split || 'tune';
    if (!SPLITS.includes(split)) throw new Error(`Geçersiz split: ${split}`);
    const silent = Boolean(opts.silent);
    const lockDir = opts.lockDir || 'benchmarks';
    const bootstrap = Number.isFinite(opts.bootstrap) ? opts.bootstrap : 1000;

    let candidate = null;
    let lockName = null;
    let fromTime = TUNE_FROM;
    if (split !== 'tune') {
        candidate = readCandidate(opts.candidate);
        if (split === 'forward') {
            fromTime = opts.from ? Date.parse(`${opts.from}T00:00:00Z`) / 1000 : NaN;
            if (!Number.isFinite(fromTime)) throw new Error('İleriye dönük test --from YYYY-MM-DD ister (aday kilit tarihi).');
        } else {
            fromTime = TUNE_MAX_TIME;
        }
        lockName = LOCK_NAMES[split];
        checkFinalLock(lockName, { lockDir, forceFinal: Boolean(opts.forceFinal) });
    }
    if (split === 'tune' && opts.writeCandidate && fs.existsSync(opts.writeCandidate)) {
        throw new Error(`Aday dosyası zaten var: ${opts.writeCandidate} (kilitli aday değiştirilmez).`);
    }
    const maxTime = split === 'tune' ? TUNE_MAX_TIME : Infinity;
    const { universe, skipped, spyBars } = loadUniverse(opts, maxTime, silent);
    const toTime = spyBars[spyBars.length - 1].time;
    const calendar = spyBars.map(b => b.time).filter(t => t >= fromTime && t <= toTime);
    const preps = new Map(universe.map(u => [u.symbol, prepareSymbol(u.symbol, u.bars)]));
    const stream = buildRandomEntryStream(preps, calendar, { fromTime, toTime });
    log(silent, `  ${universe.length} hisse, ${stream.length} nötr giriş`);

    const lastYear = yearOf(toTime);
    const periods = split === 'tune'
        ? PERIOD_SETS.tune
        : [{ id: split === 'pre' ? 'oos' : 'fwd', label: split === 'pre' ? `${yearOf(fromTime)}–${lastYear} (Ön sınav)` : `İleri test (${opts.from} →)`, short: split === 'pre' ? 'Ön sınav' : 'İleri test', minYear: yearOf(fromTime), maxYear: lastYear }];
    const union = split === 'tune' ? TUNE_UNION_PERIOD[0] : periods[0];

    // Karşılaştırma: SPY al-tut ve SPY + 200 GO (aynı pencere)
    const winFrom = split === 'forward' ? fromTime : yearStart(union.minYear);
    const spyBh = buyHoldEquity(spyBars, { fromTime: winFrom, toTime });
    const spyTr = spyTrendEquity(spyBars, { fromTime: winFrom, toTime });
    const statsOf = pts => (split === 'forward'
        ? { perPeriod: { fwd: calcEquityStats(pts, { fromTime: winFrom, toTime }) }, union: calcEquityStats(pts, { fromTime: winFrom, toTime }) }
        : windowStats(pts, periods, union));
    const compare = { spyBuyHold: statsOf(spyBh), spyTrend: statsOf(spyTr) };

    const report = {
        meta: {
            mode: 'exitSizing',
            split,
            generatedAt: new Date().toISOString(),
            elapsedSec: 0,
            dir: opts.dir,
            symbolsTested: universe.length,
            skipped,
            periods,
            union,
            bootstrap,
            entries: stream.length,
            maxDdPct: MAX_DD_PCT,
            candidate,
            from: split === 'forward' ? opts.from : null
        },
        stage1: null,
        stage2: null,
        compare
    };

    if (split === 'tune') {
        // Aşama 1
        log(silent, '  Aşama 1: 6 çıkış');
        const tradesByExit = {};
        for (const v of EXIT_VARIANTS) tradesByExit[v.id] = dropOverlaps(simulateStream(preps, stream, v.id)).filter(t => t.entryTime < TUNE_MAX_TIME);
        const entries = universe.map(u => ({ symbol: u.symbol, trades: {} }));
        const bySym = new Map(entries.map(e => [e.symbol, e]));
        for (const v of EXIT_VARIANTS) {
            for (const e of entries) e.trades[v.id] = [];
            for (const t of tradesByExit[v.id]) bySym.get(t.symbol).trades[v.id].push(t);
        }
        const ids = EXIT_VARIANTS.map(v => v.id);
        const ciByRef = {};
        const unionCiByRef = {};
        if (bootstrap > 0) {
            for (const ref of HOLD_REFS) {
                ciByRef[ref] = clusterBootstrapAvgR(entries, ids, { refId: ref, iterations: bootstrap, periods });
                unionCiByRef[ref] = clusterBootstrapAvgR(entries, ids, { refId: ref, iterations: bootstrap, periods: TUNE_UNION_PERIOD });
            }
        }
        const medians = Object.fromEntries(ids.map(id => [id, medianHoldDays(tradesByExit[id])]));
        const decision = evaluateExitValue({ medians, ciByRef, unionCiByRef, periods, unionPeriodId: union.id });
        report.stage1 = {
            selected: decision.selected,
            rows: EXIT_VARIANTS.map(v => {
                const list = tradesByExit[v.id];
                const d = decision.rows.find(r => r.exitId === v.id) || null;
                const own = (ciByRef.h10 || {})[v.id] || {};
                const ownU = ((unionCiByRef.h10 || {})[v.id] || {})[union.id] || null;
                const vsRef = d && d.refId ? (ciByRef[d.refId] || {})[v.id] || null : null;
                return {
                    exitId: v.id,
                    kind: v.kind,
                    label: v.label,
                    stats: calcPeriodStats(list, [...periods, union]),
                    medianDays: medians[v.id],
                    avgPctRet: list.length ? list.reduce((a, t) => a + t.pctRet, 0) / list.length : null,
                    ci: Object.fromEntries([...periods.map(p => [p.id, own[p.id] ? { lo: own[p.id].lo, hi: own[p.id].hi } : null]), [union.id, ownU ? { lo: ownU.lo, hi: ownU.hi } : null]]),
                    refId: d ? d.refId : null,
                    vsRef: vsRef ? Object.fromEntries(periods.map(p => [p.id, vsRef[p.id] ? { deltaLo: vsRef[p.id].deltaLo, deltaHi: vsRef[p.id].deltaHi } : null])) : null,
                    passCount: d ? d.passCount : null,
                    adds: d ? d.adds : null,
                    unionDeltaLo: d ? d.unionDeltaLo : null,
                    lastEntryTime: list.length ? Math.max(...list.map(t => t.entryTime)) : null
                };
            })
        };
        // Aşama 2
        if (decision.selected) {
            log(silent, `  Aşama 2: ${decision.selected} ile 20 ayar`);
            const all = simulateStream(preps, stream, decision.selected).filter(t => t.entryTime < TUNE_MAX_TIME);
            const rows = SIZING_GRID.map(g => {
                const sim = simulateSizedPortfolio(all, preps, calendar, g);
                return { riskPct: g.riskPct, slots: g.slots, ...windowStats(sim.points, periods, union), taken: sim.taken, exposureAvg: sim.exposureAvg };
            });
            const pick = selectSizingCandidate(rows, { periods });
            report.stage2 = { exitId: decision.selected, rows, candidate: pick ? { exitId: decision.selected, riskPct: pick.riskPct, slots: pick.slots } : null };
            if (pick && opts.writeCandidate) {
                fs.mkdirSync(path.dirname(path.resolve(opts.writeCandidate)), { recursive: true });
                fs.writeFileSync(opts.writeCandidate, JSON.stringify({ exitId: decision.selected, riskPct: pick.riskPct, slots: pick.slots, selectedAt: new Date().toISOString().slice(0, 10) }, null, 2) + '\n', 'utf8');
            }
        }
    } else {
        log(silent, `  Aday: ${candidate.exitId}, risk %${candidate.riskPct * 100}, ${candidate.slots} slot`);
        const all = simulateStream(preps, stream, candidate.exitId).filter(t => t.entryTime >= fromTime);
        const sim = simulateSizedPortfolio(all, preps, calendar, { riskPct: candidate.riskPct, slots: candidate.slots });
        const strat = calcEquityStats(sim.points, { fromTime: winFrom, toTime });
        report.result = {
            exitId: candidate.exitId,
            riskPct: candidate.riskPct,
            slots: candidate.slots,
            stats: strat,
            tradeStats: calcPeriodStats(dropOverlaps(all), periods),
            trades: sim.taken,
            exposureAvg: sim.exposureAvg,
            firstEntryTime: all.length ? all[0].entryTime : null
        };
        report.verdict = evaluatePreExam({ strat, spyTrend: compare.spyTrend.union, trades: sim.taken, minTrades: split === 'forward' ? FORWARD_MIN_TRADES : 0 });
        writeFinalLock(lockName, { lockDir, symbols: universe.length });
    }

    report.meta.elapsedSec = Math.round((Date.now() - t0) / 100) / 10;
    const markdown = formatExitSizingMarkdown(report);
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
const statCell = st => (st && st.trades ? `${st.trades} · %${Math.round(st.winRate)} · ${nf(st.avgR)}` : '—');
const ciCell = c => (c && Number.isFinite(c.deltaLo) ? `[${nf(c.deltaLo)}, ${nf(c.deltaHi)}]${c.deltaLo > 0 ? ' ✱' : ''}` : '—');
const eqCell = s => (s ? `${pctf(s.cagr)} / ${ddf(s.maxDrawdownPct)} / ${nf(s.sharpe)}` : '—');

export function formatExitSizingMarkdown(report) {
    const { meta, stage1, stage2, compare } = report;
    const periods = meta.periods;
    const L = [];
    const title = meta.split === 'tune' ? 'Ayar koşusu' : meta.split === 'pre' ? 'Ön sınav' : 'İleriye dönük test';
    L.push(`# Proje C — Çıkış kuralı ve pozisyon büyüklüğü · ${title} (1D)`);
    L.push('');
    L.push(`${meta.generatedAt.slice(0, 10)} · ${meta.symbolsTested} hisse · ${meta.entries} nötr giriş (her gün 2 rastgele hisse, yalnız LONG) · ücret %0,15 · bootstrap ${meta.bootstrap} · ${meta.elapsedSec}s`);
    L.push('');

    L.push('## Sonuç');
    L.push('');
    if (meta.split === 'tune') {
        if (!stage1.selected) L.push('- Aşama 1: **hiçbir çıkış kuralı düz tutmaktan iyi değil.** Aşama 2 koşulmadı; ön sınav yok.');
        else L.push(`- Aşama 1: **${stage1.selected}** değer katıyor.`);
        if (stage2) {
            const c = stage2.candidate;
            L.push(c ? `- Aşama 2 adayı: **${c.exitId}, işlem başı risk ${pctf(c.riskPct)}, ${c.slots} slot** (her ayar döneminde düşüş ≤ %${meta.maxDdPct}).`
                : `- Aşama 2: hiçbir ayar her dönemde %${meta.maxDdPct} düşüş sınırında kalmadı; aday yok, ön sınav yok.`);
        }
    } else {
        const r = report.result;
        L.push(`- Aday: **${r.exitId}, risk ${pctf(r.riskPct)}, ${r.slots} slot** (${meta.candidate.file})`);
        L.push(`- Karar: **${report.verdict.pass ? 'GEÇTİ' : 'KALDI'}**`);
        for (const c of report.verdict.checks) L.push(`  - ${c.pass ? '✓' : '✗'} ${c.detail}`);
        L.push(`- Strateji (yıllık getiri / en büyük düşüş / Sharpe): ${eqCell(r.stats)} · ${r.trades} işlem · ortalama doluluk ${pctf(r.exposureAvg, 0)}`);
    }
    L.push('');

    L.push('## Aşama 1 — Çıkış teşhisi');
    L.push('');
    if (!stage1) {
        L.push('Bu koşuda yalnız kilitli aday ölçüldü.');
    } else {
        L.push('Hücre: işlem · kazanç oranı · R/işlem. Fark GA: aynı girişlerde, medyan tutmaya en yakın düz tutmaya göre R/işlem farkının %95 GA\'sı (✱ = alt sınır > 0).');
        L.push('');
        L.push(`| Çıkış | ${periods.map(p => p.short || p.id).join(' | ')} | Birleşik | %getiri/işlem | Medyan gün | Ref | ${periods.map(p => `Fark GA ${p.short || p.id}`).join(' | ')} | Değer katıyor |`);
        L.push(`|---|${periods.map(() => '---').join('|')}|---|---|---|---|${periods.map(() => '---').join('|')}|---|`);
        for (const r of stage1.rows) {
            const vs = periods.map(p => (r.vsRef ? ciCell(r.vsRef[p.id]) : '—'));
            const adds = r.kind === 'hold' ? '(referans)' : (r.adds ? `**evet** (${r.passCount}/${periods.length})` : `hayır (${r.passCount ?? 0}/${periods.length})`);
            L.push(`| ${r.exitId} | ${periods.map(p => statCell(r.stats[p.id])).join(' | ')} | ${statCell(r.stats[meta.union.id])} | ${pctf(r.avgPctRet, 2)} | ${r.medianDays ?? '—'} | ${r.kind === 'hold' ? '—' : (r.refId || '—')} | ${r.kind === 'hold' ? periods.map(() => '—').join(' | ') : vs.join(' | ')} | ${adds} |`);
        }
    }
    L.push('');

    L.push('## Aşama 2 — Pozisyon büyüklüğü');
    L.push('');
    if (meta.split !== 'tune') {
        L.push('Bu koşuda yalnız kilitli ayar ölçüldü (yukarıda).');
    } else if (!stage2) {
        L.push('**Koşulmadı:** çıkış kuralı düz tutmaktan iyi değil; büyüklük var olmayan bir avantajı ölçekleyemez.');
    } else {
        L.push(`Çıkış: ${stage2.exitId}. Hücre: yıllık getiri / en büyük düşüş / Sharpe. Kaldıraç yok.`);
        L.push('');
        L.push(`| Risk | Slot | ${periods.map(p => `${p.short || p.id} düşüş`).join(' | ')} | Birleşik | İşlem | Doluluk |`);
        L.push(`|---|---|${periods.map(() => '---').join('|')}|---|---|---|`);
        for (const r of stage2.rows) {
            const isPick = stage2.candidate && stage2.candidate.riskPct === r.riskPct && stage2.candidate.slots === r.slots;
            L.push(`| ${isPick ? '**' : ''}${pctf(r.riskPct)}${isPick ? '**' : ''} | ${r.slots} | ${periods.map(p => ddf(r.perPeriod[p.id] && r.perPeriod[p.id].maxDrawdownPct)).join(' | ')} | ${eqCell(r.union)} | ${r.taken} | ${pctf(r.exposureAvg, 0)} |`);
        }
    }
    L.push('');

    L.push('## Karşılaştırma');
    L.push('');
    L.push('Yıllık getiri / en büyük düşüş / Sharpe. SPY + 200 GO: kapanış 200 günlük ortalamanın üstündeyse ertesi açılışta al/tut, değilse nakit.');
    L.push('');
    L.push(`| Satır | ${periods.map(p => p.short || p.id).join(' | ')} | Birleşik |`);
    L.push(`|---|${periods.map(() => '---').join('|')}|---|`);
    L.push(`| SPY al-tut | ${periods.map(p => eqCell(compare.spyBuyHold.perPeriod[p.id])).join(' | ')} | ${eqCell(compare.spyBuyHold.union)} |`);
    L.push(`| SPY + 200 GO | ${periods.map(p => eqCell(compare.spyTrend.perPeriod[p.id])).join(' | ')} | ${eqCell(compare.spyTrend.union)} |`);
    L.push('');

    L.push('## Ön sınav nasıl koşulur');
    L.push('');
    L.push('Aday dosyası (`benchmarks/buyukluk_aday_1d.json`) kilitlendikten sonra **bir kez**:');
    L.push('');
    L.push('```bash');
    L.push('node scripts/exitSizingBenchmark.mjs --dir <arşiv>/1D --split pre --exclude-file benchmarks/ayar_seti_1d.txt --min-bars 600 --candidate benchmarks/buyukluk_aday_1d.json --out benchmarks/buyukluk_on_sinav_1d_<tarih>');
    L.push('```');
    L.push('');
    L.push(`Geçme ölçütü (hepsi): düşüş ≤ %${meta.maxDdPct}; Sharpe > SPY + 200 GO; yıllık getiri ≥ SPY + 200 GO'nun %80'i. İleriye dönük test kilit tarihinden 3–6 ay sonra \`--split forward --from <kilit tarihi>\`, en az ${FORWARD_MIN_TRADES} işlem.`);
    L.push('');
    return L.join('\n');
}

function printUsage() {
    console.log(`Kullanım: node scripts/exitSizingBenchmark.mjs --dir <arşiv>/1D [seçenekler]
  --split tune|pre|forward      (varsayılan tune)
  --symbols-file <txt>          yalnız bu semboller
  --exclude-file <txt>          bu sembolleri çıkar
  --min-bars <n>                daha kısa geçmişli hisseleri atla
  --candidate <json>            pre/forward için kilitli aday
  --write-candidate <json>      tune: aday çıkarsa buraya yaz (varsa hata)
  --from YYYY-MM-DD             forward: aday kilit tarihi
  --force-final                 kilidi yok say (önerilmez)
  --bootstrap <n>               GA tekrar sayısı (varsayılan 1000)
  --lock-dir <dizin>            kilit dizini (varsayılan benchmarks)
  --out <önek>                  <önek>.md ve <önek>.json yaz`);
}

async function main() {
    const args = parseExitSizingArgs(process.argv.slice(2));
    if (args.help || !args.dir) {
        printUsage();
        process.exit(args.help ? 0 : 1);
    }
    console.log(`\n▶ Çıkış ve büyüklük testi: ${args.split}`);
    const { report, outJsonPath, outMdPath } = await runExitSizingBenchmark(args);
    console.log(`✓ Tamamlandı (${report.meta.elapsedSec}s): ${report.meta.symbolsTested} hisse, ${report.meta.entries} giriş`);
    if (report.stage1) console.log(`  Aşama 1 seçimi: ${report.stage1.selected || 'yok'}`);
    if (report.stage2) console.log(`  Aşama 2 adayı: ${report.stage2.candidate ? JSON.stringify(report.stage2.candidate) : 'yok'}`);
    if (report.verdict) console.log(`  Karar: ${report.verdict.pass ? 'GEÇTİ' : 'KALDI'} — ${report.verdict.checks.map(c => `${c.id} ${c.pass ? '✓' : '✗'}`).join(', ')}`);
    if (outMdPath) console.log(`  Raporlar yazıldı: ${outMdPath} & ${outJsonPath}`);
}

const isDirectCli = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirectCli) {
    main().catch(err => {
        console.error('Çıkış ve büyüklük testi hatası:', err && err.message ? err.message : err);
        process.exit(1);
    });
}
