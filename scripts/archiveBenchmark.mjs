#!/usr/bin/env node
// =====================================================================
// ÇOK ÇEKİRDEKLİ YEREL ARŞİV BENCHMARK & A/B KIYASLAMA ARACI
// S&P 500 + Nasdaq-100 (1H / 4H / 1D / 1W, 2010–2026) yerel CSV/JSON arşivini
// uygulamanın gerçek motorlarından geçirerek kıyaslanabilir Baseline raporu üretir.
// =====================================================================

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

import { calcATR, calcEMA } from '../js/indicators.js';
import { runMiniBacktest } from '../js/tradePlanAndBacktest.js';
import {
    simulatePortfolioWalkForward,
    buildBenchmarkRegimeTimeline,
    buildVixTimeline,
    buildVixTimelineWithEma20,
    lookupRegimeAtTime,
    lookupVixEmaAtTime
} from '../js/portfolioBacktest.js';
import { resolveStockSectorEtf, getSectorEtfMeta } from '../js/sectorRotation.js';
import { RADAR_READY_MIN_SCORE } from '../js/radarUniverses.js';
import { isFlexibleMacroShieldPass, getPortfolioProfile, DEFAULT_PORTFOLIO_PROFILE } from '../js/strategyConfig.js';
import {
    ABLATION_PERIODS,
    PERIOD_SETS,
    DEFAULT_BACKTEST_WINDOW,
    PORTFOLIO_RANKINGS,
    buildAblationVariants,
    runSignalBacktest,
    calcPeriodStats,
    simulateSlotPortfolio,
    clusterBootstrapAvgR,
    breakdownTradesByKey,
    BREAKDOWN_SEGMENTS,
    BREAKDOWN_MIN_TRAIN_TRADES,
    BREAKDOWN_MIN_OOS_TRADES
} from '../js/signalBacktest.js';
import {
    buildRandomMatchedTrades,
    simulateEquityCurve,
    buyHoldEquity,
    calcEquityStats,
    evaluateSuccessCriteria
} from '../js/baselineBacktest.js';

const SUPPORTED_TFS = ['1h', '4h', '1d', '1w'];
const BENCHMARK_SYMBOLS = new Set(['SPY', 'QQQ']);
const VIX_SYMBOLS = new Set(['VIX', '^VIX']);
const EXCLUDED_INDEX_SYMBOLS = new Set(['SPY', 'QQQ', 'VIX', '^VIX']);

const REGIME_WINDOWS = [
    { id: 'dev_2010_2019', label: '2010–2019 (Geliştirme)', minYear: 2010, maxYear: 2019 },
    { id: 'crisis_2020_2022', label: '2020–2022 (Kriz & Ayı)', minYear: 2020, maxYear: 2022 },
    { id: 'oos_2023_2026', label: '2023–2026 (İleri Test)', minYear: 2023, maxYear: 2026 }
];

// ---------------------------------------------------------------------
// 1. CLI PARAMETRE AYRIŞTIRICI
// ---------------------------------------------------------------------
export function parseCliArgs(argv = []) {
    const out = {
        dir: '',
        tf: '1d',
        workers: Math.max(1, (os.cpus() || []).length - 1),
        maxBars: 0,
        limit: 0,
        risk: 1.0,
        maxConcurrent: 5,
        out: '',
        compare: '',
        pivotN: 4,
        feePct: 0.0015,
        ablation: false,
        window: 0,
        warmup: 200,
        maxBreakoutAge: 5,
        allDirs: false,
        slots: 0,
        bootstrap: 1000,
        split: '',
        symbolsFile: '',
        excludeFile: '',
        minBars: 0,
        forceFinal: false,
        candidate: '',
        help: false
    };

    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '-h' || a === '--help') {
            out.help = true;
            continue;
        }
        const next = () => (i + 1 < argv.length ? argv[++i] : '');
        if (a === '--dir') out.dir = next();
        else if (a === '--tf') out.tf = String(next() || '1d').toLowerCase().trim();
        else if (a === '--workers') out.workers = Math.max(1, Math.floor(Number(next()) || 1));
        else if (a === '--max-bars') out.maxBars = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--limit') out.limit = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--risk') out.risk = Math.max(0.1, Math.min(10, Number(next()) || 1.0));
        else if (a === '--max-concurrent') out.maxConcurrent = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--out') out.out = next();
        else if (a === '--compare') out.compare = next();
        else if (a === '--pivot-n') out.pivotN = Math.max(2, Math.min(8, Math.floor(Number(next()) || 4)));
        else if (a === '--fee-pct') out.feePct = Math.max(0, Number(next()) || 0.0015);
        else if (a === '--ablation') out.ablation = true;
        else if (a === '--window') out.window = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--warmup') out.warmup = Math.max(80, Math.floor(Number(next()) || 200));
        else if (a === '--max-breakout-age') out.maxBreakoutAge = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--all-dirs') out.allDirs = true;
        else if (a === '--slots') out.slots = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--bootstrap') out.bootstrap = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--split') out.split = String(next() || '').toLowerCase().trim();
        else if (a === '--symbols-file') out.symbolsFile = next();
        else if (a === '--exclude-file') out.excludeFile = next();
        else if (a === '--min-bars') out.minBars = Math.max(0, Math.floor(Number(next()) || 0));
        else if (a === '--force-final') out.forceFinal = true;
        else if (a === '--candidate') out.candidate = next();
    }
    // Son sınav canlıdaki her iki yönü de ölçer
    if (out.split === 'final') out.allDirs = true;

    return out;
}

// ---------------------------------------------------------------------
// 2. ESNEK DOSYA KEŞFİ & SEMBOL NORMALİZASYONU
// ---------------------------------------------------------------------
export function normalizeTfTag(raw) {
    const t = String(raw || '').toLowerCase().trim();
    if (t === '1h' || t === '60m' || t === '60min' || t === 'hourly') return '1h';
    if (t === '4h' || t === '240m' || t === '240min') return '4h';
    if (t === '1d' || t === 'd' || t === 'daily') return '1d';
    if (t === '1w' || t === '1wk' || t === 'w' || t === 'weekly') return '1w';
    return null;
}

function normalizeSymbolName(rawBase) {
    let s = String(rawBase || '').trim().toUpperCase();
    // Başta/sonda dosya sistemi güvenli VIX önekleri (_VIX, ^VIX, VIX)
    if (s === '_VIX' || s === 'VIX' || s === '^VIX') return '^VIX';
    return s;
}

function extractSymbolAndTfFromFilename(filename) {
    const ext = path.extname(filename).toLowerCase();
    if (ext !== '.csv' && ext !== '.json') return null;
    const base = path.basename(filename, ext);
    const m = base.match(/^(.+?)[_-](1h|4h|1d|1w|60m|240m|1wk|daily|weekly|hourly)$/i);
    if (m) {
        return {
            symbol: normalizeSymbolName(m[1]),
            tfTag: normalizeTfTag(m[2]),
            ext
        };
    }
    return {
        symbol: normalizeSymbolName(base),
        tfTag: null,
        ext
    };
}

/**
 * Verilen kök klasörde istenen zaman dilimine (1h/4h/1d/1w) ait CSV/JSON dosyalarını keşfeder.
 * Hem alt klasör düzenini (1D/, 1d/, 4H/, 1H/, 1W/) hem de dosya adı eklerini (AAPL_1d.csv, AAPL.csv, AAPL.json) destekler.
 */
export function discoverArchiveFiles(rootDir, tf = '1d') {
    const targetTf = normalizeTfTag(tf) || '1d';
    if (!rootDir || !fs.existsSync(rootDir)) {
        throw new Error(`Arşiv klasörü bulunamadı: ${rootDir}`);
    }

    const entries = fs.readdirSync(rootDir, { withFileTypes: true });
    const bySymbol = new Map(); // symbol -> { symbol, filePath, ext, priority }

    const addCandidate = (filePath, symbol, priority) => {
        if (!symbol) return;
        const prev = bySymbol.get(symbol);
        if (!prev || priority > prev.priority) {
            bySymbol.set(symbol, {
                symbol,
                filePath,
                ext: path.extname(filePath).toLowerCase(),
                priority
            });
        }
    };

    // 1) Önce tam eşleşen zaman dilimi alt klasörlerini tara (1D/, 1d/, 4H/, 1H/, 1W/ vb.)
    let hasDedicatedTfDir = false;
    for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const dirTf = normalizeTfTag(ent.name);
        if (dirTf !== targetTf) continue;
        hasDedicatedTfDir = true;
        const subDir = path.join(rootDir, ent.name);
        const subFiles = fs.readdirSync(subDir, { withFileTypes: true });
        for (const sf of subFiles) {
            if (!sf.isFile()) continue;
            const parsed = extractSymbolAndTfFromFilename(sf.name);
            if (!parsed) continue;
            if (parsed.tfTag && parsed.tfTag !== targetTf) continue;
            addCandidate(path.join(subDir, sf.name), parsed.symbol, parsed.tfTag ? 4 : 3);
        }
    }

    // 2) Kök klasördeki doğrudan dosyaları tara (AAPL_1d.csv, AAPL.csv, AAPL.json)
    for (const ent of entries) {
        if (!ent.isFile()) continue;
        const parsed = extractSymbolAndTfFromFilename(ent.name);
        if (!parsed) continue;
        if (parsed.tfTag) {
            if (parsed.tfTag === targetTf) {
                addCandidate(path.join(rootDir, ent.name), parsed.symbol, 2);
            }
        } else if (!hasDedicatedTfDir) {
            // Uzantısız düz dosyalar yalnızca özel tf klasörü yoksa bu tf için kullanılır
            addCandidate(path.join(rootDir, ent.name), parsed.symbol, 1);
        }
    }

    const allFiles = Array.from(bySymbol.values())
        .map(({ symbol, filePath, ext }) => ({ symbol, filePath, ext }))
        .sort((a, b) => a.symbol.localeCompare(b.symbol));

    const benchmarkFiles = {};
    let vixFile = null;
    const stockFiles = [];

    for (const f of allFiles) {
        if (BENCHMARK_SYMBOLS.has(f.symbol)) {
            benchmarkFiles[f.symbol] = f;
        } else if (VIX_SYMBOLS.has(f.symbol)) {
            vixFile = f;
        } else if (!EXCLUDED_INDEX_SYMBOLS.has(f.symbol)) {
            stockFiles.push(f);
        }
    }

    return {
        tf: targetTf,
        allFiles,
        stockFiles,
        benchmarkFiles,
        vixFile
    };
}

// ---------------------------------------------------------------------
// 3. ESNEK CSV & JSON OKUYUCU
// ---------------------------------------------------------------------
function parseTimestampSec(raw) {
    if (raw === null || raw === undefined) return NaN;
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw) || raw <= 0) return NaN;
        return raw > 1e12 ? Math.floor(raw / 1000) : Math.floor(raw);
    }
    const s = String(raw).trim().replace(/^["']|["']$/g, '');
    if (!s) return NaN;
    if (/^\d+(\.\d+)?$/.test(s)) {
        const num = Number(s);
        if (!Number.isFinite(num) || num <= 0) return NaN;
        return num > 1e12 ? Math.floor(num / 1000) : Math.floor(num);
    }
    // "YYYY-MM-DD HH:MM:SS" -> UTC ISO uyumlu parse
    const isoLike = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(s) && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)
        ? s.replace(' ', 'T') + 'Z'
        : s;
    const ms = Date.parse(isoLike);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : NaN;
}

function finalizeBars(rawBars, maxBars = 0) {
    const seen = new Set();
    const clean = [];
    for (const b of rawBars) {
        if (!b) continue;
        if (!Number.isFinite(b.time) || b.time <= 0) continue;
        if (!Number.isFinite(b.open) || !Number.isFinite(b.high) || !Number.isFinite(b.low) || !Number.isFinite(b.close)) continue;
        if (b.open <= 0 || b.high <= 0 || b.low <= 0 || b.close <= 0) continue;
        if (seen.has(b.time)) continue;
        seen.add(b.time);
        clean.push({
            time: b.time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: Number.isFinite(b.volume) && b.volume >= 0 ? b.volume : 0
        });
    }
    clean.sort((a, b) => a.time - b.time);
    if (Number.isFinite(maxBars) && maxBars > 0 && clean.length > maxBars) {
        return clean.slice(-Math.floor(maxBars));
    }
    return clean;
}

export function parseArchiveCsv(csvText, maxBars = 0) {
    const raw = String(csvText || '').replace(/^\uFEFF/, '').trim();
    if (!raw) return [];
    const lines = raw.split(/\r?\n/);
    if (!lines.length) return [];

    // Ayırıcıyı ilk boş olmayan satırdan algıla
    let firstIdx = 0;
    while (firstIdx < lines.length && !lines[firstIdx].trim()) firstIdx++;
    if (firstIdx >= lines.length) return [];
    const firstLine = lines[firstIdx].trim();
    const delim = (firstLine.split(';').length > firstLine.split(',').length) ? ';' : ',';

    const splitLine = (line) => line.split(delim).map(s => s.trim().replace(/^["']|["']$/g, ''));
    const firstCols = splitLine(firstLine);

    let idxTime = 0;
    let idxOpen = 1;
    let idxHigh = 2;
    let idxLow = 3;
    let idxClose = 4;
    let idxVol = 5;
    let startRow = firstIdx;

    const lowerCols = firstCols.map(c => c.toLowerCase());
    const looksLikeHeader = lowerCols.some(c =>
        ['date', 'datetime', 'time', 'timestamp', 'open', 'high', 'low', 'close', 'volume', 'vol'].includes(c)
    );

    if (looksLikeHeader) {
        const findCol = (names) => lowerCols.findIndex(c => names.includes(c));
        const tCol = findCol(['date', 'datetime', 'time', 'timestamp', 't', 'dt']);
        const oCol = findCol(['open', 'o']);
        const hCol = findCol(['high', 'h']);
        const lCol = findCol(['low', 'l']);
        const cCol = findCol(['close', 'c', 'adj close', 'adj_close', 'adjclose']);
        const vCol = findCol(['volume', 'vol', 'v']);

        if (tCol >= 0) idxTime = tCol;
        if (oCol >= 0) idxOpen = oCol;
        if (hCol >= 0) idxHigh = hCol;
        if (lCol >= 0) idxLow = lCol;
        if (cCol >= 0) idxClose = cCol;
        idxVol = vCol; // -1 ise hacim sütunu yok
        startRow = firstIdx + 1;
    }

    const bars = [];
    for (let i = startRow; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const cols = splitLine(line);
        if (cols.length < 5) continue;
        const time = parseTimestampSec(cols[idxTime]);
        const open = Number(cols[idxOpen]);
        const high = Number(cols[idxHigh]);
        const low = Number(cols[idxLow]);
        const close = Number(cols[idxClose]);
        const volume = (idxVol >= 0 && idxVol < cols.length) ? (Number(cols[idxVol]) || 0) : 0;
        if (!Number.isFinite(time) || !Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) {
            continue;
        }
        bars.push({ time, open, high, low, close, volume });
    }

    return finalizeBars(bars, maxBars);
}

export function parseArchiveJson(jsonText, maxBars = 0) {
    const parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    const arr = Array.isArray(parsed)
        ? parsed
        : (parsed && Array.isArray(parsed.bars))
            ? parsed.bars
            : (parsed && Array.isArray(parsed.data))
                ? parsed.data
                : [];

    const bars = arr.map(item => {
        if (!item || typeof item !== 'object') return null;
        if (Array.isArray(item)) {
            if (item.length < 5) return null;
            const time = parseTimestampSec(item[0]);
            const open = Number(item[1]);
            const high = Number(item[2]);
            const low = Number(item[3]);
            const close = Number(item[4]);
            const volume = Number(item[5] ?? 0) || 0;
            return { time, open, high, low, close, volume };
        }
        const time = parseTimestampSec(item.time ?? item.timestamp ?? item.datetime ?? item.date ?? item.t);
        const open = Number(item.open ?? item.o);
        const high = Number(item.high ?? item.h);
        const low = Number(item.low ?? item.l);
        const close = Number(item.close ?? item.c);
        const volume = Number(item.volume ?? item.vol ?? item.v ?? 0) || 0;
        return { time, open, high, low, close, volume };
    });

    return finalizeBars(bars, maxBars);
}

export function loadArchiveBars(filePath, maxBars = 0) {
    const content = fs.readFileSync(filePath, 'utf8');
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.json') return parseArchiveJson(content, maxBars);
    return parseArchiveCsv(content, maxBars);
}

/** maxTime (sn) verilirse yalnız time < maxTime barları tutar; maxBars kesimden sonra uygulanır. */
function loadArchiveBarsUntil(filePath, maxBars = 0, maxTime = 0) {
    if (!(maxTime > 0)) return loadArchiveBars(filePath, maxBars);
    const bars = loadArchiveBars(filePath, 0).filter(b => b.time < maxTime);
    return maxBars > 0 && bars.length > maxBars ? bars.slice(-maxBars) : bars;
}

// ---------------------------------------------------------------------
// 4. DÖNEM (3 REJİM), SEKTÖR VE A/B KIYASLAMA METRİKLERİ
// ---------------------------------------------------------------------
function calcBucketStats(trades = [], riskPct = 1.0) {
    let closed = 0;
    let wins = 0;
    let losses = 0;
    let grossWinR = 0;
    let grossLossR = 0;
    let netR = 0;
    let eq = 1.0;
    let peakEq = 1.0;
    let maxDdPct = 0;
    const riskFrac = Math.max(0.001, Number(riskPct) / 100);

    for (const tr of trades) {
        const r = Number(tr.pnlR) || 0;
        closed++;
        netR += r;
        if (r > 0) {
            wins++;
            grossWinR += r;
        } else if (r < 0) {
            losses++;
            grossLossR += Math.abs(r);
        }
        eq = Math.max(0.01, eq * (1 + riskFrac * r));
        if (eq > peakEq) peakEq = eq;
        const ddPct = peakEq > 0 ? ((peakEq - eq) / peakEq) * 100 : 0;
        if (ddPct > maxDdPct) maxDdPct = ddPct;
    }

    const winRate = closed > 0 ? Math.round((wins / closed) * 100) : 0;
    const profitFactor = grossLossR > 0
        ? Number((grossWinR / grossLossR).toFixed(2))
        : (grossWinR > 0 ? 9.99 : 0);
    const expectancyR = closed > 0 ? Number((netR / closed).toFixed(2)) : 0;
    const returnPct = Number(((eq - 1) * 100).toFixed(1));

    return {
        closed,
        wins,
        losses,
        winRate,
        profitFactor,
        netR: Number(netR.toFixed(2)),
        expectancyR,
        returnPct,
        maxDrawdownPct: Number(maxDdPct.toFixed(1))
    };
}

export function computeRegimeBreakdown(takenTrades = [], riskPct = 1.0) {
    return REGIME_WINDOWS.map(w => {
        const sub = takenTrades.filter(tr => {
            const yr = tr && tr.entryTime ? new Date(tr.entryTime * 1000).getUTCFullYear() : 0;
            return yr >= w.minYear && yr <= w.maxYear;
        });
        return {
            id: w.id,
            label: w.label,
            minYear: w.minYear,
            maxYear: w.maxYear,
            ...calcBucketStats(sub, riskPct)
        };
    });
}

export function computeSectorBreakdown(takenTrades = [], riskPct = 1.0) {
    const bySec = new Map();
    for (const tr of takenTrades) {
        const etf = resolveStockSectorEtf(tr.symbol) || 'OTHER';
        if (!bySec.has(etf)) bySec.set(etf, []);
        bySec.get(etf).push(tr);
    }

    return Array.from(bySec.entries())
        .map(([etf, list]) => {
            const meta = getSectorEtfMeta(etf);
            return {
                etf,
                name: meta ? meta.name : 'Diğer / Sınıfsız',
                ...calcBucketStats(list, riskPct)
            };
        })
        .sort((a, b) => (b.netR - a.netR) || (b.profitFactor - a.profitFactor) || (b.closed - a.closed));
}

function roundDelta(cur, prev, digits = 2) {
    if (!Number.isFinite(cur) || !Number.isFinite(prev)) return null;
    return Number((cur - prev).toFixed(digits));
}

export function computeComparisonDiff(currentReport, prevReport) {
    if (!currentReport || !prevReport) return null;
    const curBase = currentReport.scenarios && currentReport.scenarios.runner_unshielded;
    const prevBase = prevReport.scenarios && prevReport.scenarios.runner_unshielded;
    if (!curBase || !prevBase) return null;

    const curOosPf = curBase.walkForward && curBase.walkForward.outOfSample ? curBase.walkForward.outOfSample.profitFactor : 0;
    const prevOosPf = prevBase.walkForward && prevBase.walkForward.outOfSample ? prevBase.walkForward.outOfSample.profitFactor : 0;

    const overall = {
        profitFactor: { prev: prevBase.profitFactor, cur: curBase.profitFactor, delta: roundDelta(curBase.profitFactor, prevBase.profitFactor, 2) },
        netR: { prev: prevBase.netR, cur: curBase.netR, delta: roundDelta(curBase.netR, prevBase.netR, 2) },
        winRate: { prev: prevBase.winRate, cur: curBase.winRate, delta: roundDelta(curBase.winRate, prevBase.winRate, 0) },
        maxDrawdownPct: { prev: prevBase.maxDrawdownPct, cur: curBase.maxDrawdownPct, delta: roundDelta(curBase.maxDrawdownPct, prevBase.maxDrawdownPct, 1) },
        oosProfitFactor: { prev: prevOosPf, cur: curOosPf, delta: roundDelta(curOosPf, prevOosPf, 2) }
    };

    const prevRegMap = new Map((prevReport.regimes || []).map(r => [r.id, r]));
    const regimes = (currentReport.regimes || []).map(curR => {
        const prevR = prevRegMap.get(curR.id) || { closed: 0, winRate: 0, profitFactor: 0, netR: 0, maxDrawdownPct: 0 };
        return {
            id: curR.id,
            label: curR.label,
            closedDelta: curR.closed - (prevR.closed || 0),
            winRateDelta: roundDelta(curR.winRate, prevR.winRate || 0, 0),
            profitFactorDelta: roundDelta(curR.profitFactor, prevR.profitFactor || 0, 2),
            netRDelta: roundDelta(curR.netR, prevR.netR || 0, 2),
            maxDrawdownPctDelta: roundDelta(curR.maxDrawdownPct, prevR.maxDrawdownPct || 0, 1),
            prev: { closed: prevR.closed || 0, winRate: prevR.winRate || 0, profitFactor: prevR.profitFactor || 0, netR: prevR.netR || 0, maxDrawdownPct: prevR.maxDrawdownPct || 0 },
            cur: { closed: curR.closed, winRate: curR.winRate, profitFactor: curR.profitFactor, netR: curR.netR, maxDrawdownPct: curR.maxDrawdownPct }
        };
    });

    return {
        comparedAgainst: prevReport.meta ? `${prevReport.meta.tf.toUpperCase()} (${prevReport.meta.generatedAt})` : 'Önceki Rapor',
        overall,
        regimes
    };
}

// ---------------------------------------------------------------------
// 5. MARKDOWN RAPOR FORMATLAYICI
// ---------------------------------------------------------------------
function fmtSigned(v, digits = 1) {
    const n = Number(v) || 0;
    return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}`;
}

function fmtPf(v) {
    const n = Number(v) || 0;
    return n >= 9.99 ? '9.99+' : n.toFixed(2);
}

export function formatBenchmarkMarkdown(report) {
    const m = report.meta;
    const sc = report.scenarios;
    const lines = [
        `# 📊 Yerel Arşiv Benchmark Raporu — ${String(m.tf || '1d').toUpperCase()}`,
        ``,
        `- **Oluşturulma:** ${m.generatedAt}`,
        `- **Arşiv Klasörü:** \`${m.dir}\``,
        `- **Taranan Hisse:** ${m.symbolsTested} (${m.symbolsWithTrades} sembolde sinyal, ${m.errorsCount} hata) | **Süre:** ${m.elapsedSec}s`,
        `- **Rejim Referansları:** Endeks: ${(m.benchmarksLoaded || []).join(', ') || 'Yok'} | VIX: ${m.hasVix ? 'Var' : 'Yok'}`,
        `- **Portföy Ayarları:** Risk %${m.riskPct}/işlem | Maks. Eşzamanlı: ${m.maxConcurrent} | Maks. Bar: ${m.maxBars > 0 ? m.maxBars : 'Tümü (2010–2026)'}`,
        ``,
        `## 1. Senaryo Matrisi`,
        `| Senaryo | İşlem | İsabet% | PF | Net R | Getiri% | Maks DD% | OOS PF |`,
        `|---|---:|---:|---:|---:|---:|---:|---:|`
    ];

    const matrixOrder = [
        { key: 'runner_unshielded', label: 'Runner + Kalkansız (Ham Baseline)' },
        { key: 'fixed_unshielded', label: 'Sabit TP2 + Kalkansız' },
        { key: 'runner_shielded', label: 'Runner + EMA50 Rejim + VIX<25 (Kalkanlı)' },
        { key: 'runner_long', label: 'Sadece Long (Runner)' },
        { key: 'runner_short', label: 'Sadece Short (Runner)' }
    ];

    for (const row of matrixOrder) {
        const s = sc[row.key];
        if (!s) continue;
        const oosPf = s.walkForward && s.walkForward.outOfSample ? s.walkForward.outOfSample.profitFactor : 0;
        lines.push(`| ${row.label} | ${s.takenTrades} | %${s.winRate} | ${fmtPf(s.profitFactor)} | ${fmtSigned(s.netR, 2)}R | ${fmtSigned(s.totalReturnPct, 1)}% | -%${s.maxDrawdownPct} | ${fmtPf(oosPf)} |`);
    }

    lines.push(
        ``,
        `## 2. 3 Rejimli Dönem Kırılımı (Ham Baseline: Runner + Kalkansız)`,
        `| Dönem | İşlem | İsabet% | PF | Net R | Getiri% | Maks DD% |`,
        `|---|---:|---:|---:|---:|---:|---:|`
    );
    for (const r of (report.regimes || [])) {
        lines.push(`| ${r.label} | ${r.closed} | %${r.winRate} | ${fmtPf(r.profitFactor)} | ${fmtSigned(r.netR, 2)}R | ${fmtSigned(r.returnPct, 1)}% | -%${r.maxDrawdownPct} |`);
    }

    const base = sc.runner_unshielded;
    if (base && Array.isArray(base.annual) && base.annual.length) {
        lines.push(
            ``,
            `## 3. Yıllık Performans Kırılımı`,
            `| Yıl | İşlem | İsabet% | PF | Net R | Getiri% | Maks DD% |`,
            `|---|---:|---:|---:|---:|---:|---:|`
        );
        for (const yr of base.annual) {
            lines.push(`| ${yr.year} | ${yr.closed} | %${yr.winRate} | ${fmtPf(yr.profitFactor)} | ${fmtSigned(yr.netR, 2)}R | ${fmtSigned(yr.returnPct, 1)}% | -%${yr.maxDrawdownPct} |`);
        }
    }

    if (base && Array.isArray(base.byPattern) && base.byPattern.length) {
        lines.push(
            ``,
            `## 4. Formasyon Bazlı Performans`,
            `| Formasyon | İşlem | İsabet% | PF | Net R | Ort. R/İşlem |`,
            `|---|---:|---:|---:|---:|---:|`
        );
        for (const pt of base.byPattern) {
            lines.push(`| ${pt.name} | ${pt.closed} | %${pt.winRate} | ${fmtPf(pt.profitFactor)} | ${fmtSigned(pt.netR, 2)}R | ${fmtSigned(pt.expectancyR, 2)}R |`);
        }
    }

    if (Array.isArray(report.bySector) && report.bySector.length) {
        lines.push(
            ``,
            `## 5. Sektör Bazlı Performans`,
            `| Sektör ETF | Sektör | İşlem | İsabet% | PF | Net R | Getiri% | Maks DD% |`,
            `|---|---|---:|---:|---:|---:|---:|---:|`
        );
        for (const sec of report.bySector) {
            lines.push(`| ${sec.etf} | ${sec.name} | ${sec.closed} | %${sec.winRate} | ${fmtPf(sec.profitFactor)} | ${fmtSigned(sec.netR, 2)}R | ${fmtSigned(sec.returnPct, 1)}% | -%${sec.maxDrawdownPct} |`);
        }
    }

    if (report.comparison) {
        const c = report.comparison;
        const ov = c.overall;
        lines.push(
            ``,
            `## 6. A/B Karşılaştırma Farkı (Δ) — Önceki: ${c.comparedAgainst}`,
            `| Metrik | Önceki | Yeni | Fark (Δ) |`,
            `|---|---:|---:|---:|`,
            `| PF | ${fmtPf(ov.profitFactor.prev)} | ${fmtPf(ov.profitFactor.cur)} | ${fmtSigned(ov.profitFactor.delta, 2)} |`,
            `| Net R | ${fmtSigned(ov.netR.prev, 2)}R | ${fmtSigned(ov.netR.cur, 2)}R | ${fmtSigned(ov.netR.delta, 2)}R |`,
            `| İsabet% | %${ov.winRate.prev} | %${ov.winRate.cur} | ${fmtSigned(ov.winRate.delta, 0)} puan |`,
            `| Maks DD% | -%${ov.maxDrawdownPct.prev} | -%${ov.maxDrawdownPct.cur} | ${fmtSigned(ov.maxDrawdownPct.delta, 1)}% |`,
            `| OOS PF | ${fmtPf(ov.oosProfitFactor.prev)} | ${fmtPf(ov.oosProfitFactor.cur)} | ${fmtSigned(ov.oosProfitFactor.delta, 2)} |`,
            ``,
            `### 3-Rejim A/B Farkı (Δ)`,
            `| Dönem | Δ İşlem | Δ İsabet% | Δ PF | Δ Net R | Δ Maks DD% |`,
            `|---|---:|---:|---:|---:|---:|`
        );
        for (const rg of (c.regimes || [])) {
            lines.push(`| ${rg.label} | ${fmtSigned(rg.closedDelta, 0)} | ${fmtSigned(rg.winRateDelta, 0)} | ${fmtSigned(rg.profitFactorDelta, 2)} | ${fmtSigned(rg.netRDelta, 2)}R | ${fmtSigned(rg.maxDrawdownPctDelta, 1)}% |`);
        }
    }

    return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------
// 6. TEK DOSYA BACKTEST ÇALIŞTIRICISI (ANA & WORKER ORTAK)
// ---------------------------------------------------------------------
function processSingleStockFile(fileInfo, { pivotN = 4, maxBars = 0, feePct = 0.0015, benchSymbol = null } = {}) {
    try {
        const bars = loadArchiveBars(fileInfo.filePath, maxBars);
        if (bars.length < 70) {
            return { symbol: fileInfo.symbol, benchSymbol, backtest: null, barCount: bars.length, error: 'Yetersiz bar (<70)' };
        }
        const atrArr = calcATR(bars, 14);
        const bt = runMiniBacktest(bars, pivotN, atrArr, 'log', false, feePct, { maxLookback: 0 });
        return {
            symbol: fileInfo.symbol,
            benchSymbol,
            barCount: bars.length,
            backtest: {
                total: bt.total,
                closed: bt.closed,
                allTrades: bt.allTrades
            },
            error: null
        };
    } catch (err) {
        return {
            symbol: fileInfo.symbol,
            benchSymbol,
            barCount: 0,
            backtest: null,
            error: (err && err.message) || String(err)
        };
    }
}

// ---------------------------------------------------------------------
// 6b. ABLASYON: BİRLEŞİK GÜVEN SKORU BİLEŞENLERİNİN GERÇEK KATKISI
// Her mumda yalnızca o ana kadarki veriyle skor hesaplanır (js/signalBacktest.js).
// Sektör genişliği kesitsel olduğundan önce tüm evrende zaman bazlı EMA50 üstü oranı çıkarılır.
// ---------------------------------------------------------------------
function processBreadthFile(fileInfo, { maxBars = 0, maxTime = 0 } = {}) {
    try {
        const etf = resolveStockSectorEtf(fileInfo.symbol);
        if (!etf) return { symbol: fileInfo.symbol, etf: null, times: [], above: [], error: null };
        const bars = loadArchiveBarsUntil(fileInfo.filePath, maxBars, maxTime);
        const ema50 = calcEMA(bars, 50);
        const times = [];
        const above = [];
        for (let i = 0; i < bars.length; i++) {
            if (!Number.isFinite(ema50[i])) continue;
            times.push(bars[i].time);
            above.push(bars[i].close >= ema50[i] ? 1 : 0);
        }
        return { symbol: fileInfo.symbol, etf, times, above, error: null };
    } catch (err) {
        return { symbol: fileInfo.symbol, etf: null, times: [], above: [], error: (err && err.message) || String(err) };
    }
}

/** Sembol bazlı EMA50 üstü serilerinden sektör → zaman sıralı { times, above, total } indeksi üretir. */
export function buildSectorBreadthIndex(breadthRows = []) {
    const bySector = new Map();
    for (const row of breadthRows) {
        if (!row || !row.etf || !Array.isArray(row.times)) continue;
        if (!bySector.has(row.etf)) bySector.set(row.etf, new Map());
        const m = bySector.get(row.etf);
        for (let i = 0; i < row.times.length; i++) {
            const t = row.times[i];
            const cur = m.get(t) || [0, 0];
            cur[0] += row.above[i] ? 1 : 0;
            cur[1] += 1;
            m.set(t, cur);
        }
    }
    const out = {};
    for (const [etf, m] of bySector.entries()) {
        const times = Array.from(m.keys()).sort((a, b) => a - b);
        out[etf] = {
            times,
            above: times.map(t => m.get(t)[0]),
            total: times.map(t => m.get(t)[1])
        };
    }
    return out;
}

/** Canlı isSectorBreadthBullish kuralı: en az 2 hisse ölçüldüyse EMA50 üstü oranı > %50; aksi halde engellemez. */
export function isSectorBreadthPassAt(breadthIndex, symbol, time, minPct = 50) {
    const etf = resolveStockSectorEtf(symbol);
    if (!etf || !breadthIndex || !breadthIndex[etf]) return true;
    const { times, above, total } = breadthIndex[etf];
    let lo = 0;
    let hi = times.length - 1;
    let ans = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= time) {
            ans = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    if (ans < 0 || total[ans] < 2) return true;
    return (above[ans] / total[ans]) * 100 > minPct;
}

/**
 * Esnek Makro Kalkan (günlük SPY & ^VIX, sıfır lookahead): LONG için SPY > EMA50 VE (VIX < 30 VEYA VIX < EMA20);
 * VIX yoksa yalnız SPY > EMA50. SHORT için SPY < EMA50. Rejim verisi yoksa engellemez.
 */
export function isFlexibleShieldPassAt(spyTimeline, vixTimeline, dir, entryTime) {
    const regPt = lookupRegimeAtTime(spyTimeline, entryTime);
    if (!regPt) return true;
    if (dir === 'bear') return regPt.above50 === false;
    const vixPt = Array.isArray(vixTimeline) && vixTimeline.length ? lookupVixEmaAtTime(vixTimeline, entryTime) : null;
    if (vixPt && Number.isFinite(vixPt.close)) {
        return isFlexibleMacroShieldPass({
            spyClose: regPt.close,
            spyEma50: regPt.ema50,
            vixClose: vixPt.close,
            vixEma20: Number.isFinite(vixPt.ema20) ? vixPt.ema20 : null
        }).pass;
    }
    return regPt.above50 === true;
}

function createAblationEnv(wd = {}) {
    const tf = wd.tf || '1d';
    let benchBars = null;
    if (wd.benchFilePath) {
        try {
            benchBars = loadArchiveBarsUntil(wd.benchFilePath, wd.maxBars || 0, wd.maxTime || 0);
        } catch (e) {
            benchBars = null;
        }
    }
    const spyTl = wd.spyDailyTimeline || [];
    const vixTl = wd.vixDailyTimeline || [];
    const breadthIndex = wd.breadthIndex || null;
    return {
        maxBars: wd.maxBars || 0,
        maxTime: wd.maxTime || 0,
        minBars: wd.minBars || 0,
        periods: Array.isArray(wd.periods) && wd.periods.length ? wd.periods : ABLATION_PERIODS,
        baselineIds: Array.isArray(wd.baselineIds) ? wd.baselineIds : [],
        runOpts: {
            timeframe: tf,
            pivotN: wd.pivotN || 4,
            feePct: wd.feePct ?? 0.0015,
            window: wd.window || DEFAULT_BACKTEST_WINDOW[tf] || 1260,
            warmup: wd.warmup || 200,
            maxBreakoutAge: Number.isFinite(wd.maxBreakoutAge) ? wd.maxBreakoutAge : 5,
            longOnly: wd.longOnly !== false,
            benchBars,
            shieldAt: spyTl.length ? (dir, time) => isFlexibleShieldPassAt(spyTl, vixTl, dir, time) : null,
            breadthAt: breadthIndex ? (sym, time) => isSectorBreadthPassAt(breadthIndex, sym, time) : null,
            variants: buildAblationVariants(tf, { candidate: wd.candidate || null })
        }
    };
}

function symbolSeed(symbol) {
    let h = 2166136261;
    for (const ch of String(symbol)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    return (h % 1000003) + 11;
}

function processAblationFile(fileInfo, env) {
    try {
        const bars = loadArchiveBarsUntil(fileInfo.filePath, env.maxBars, env.maxTime);
        if (env.minBars > 0 && bars.length < env.minBars) {
            return { symbol: fileInfo.symbol, barCount: bars.length, evaluatedBars: 0, contextBars: 0, trades: {}, error: `yetersiz bar (${bars.length} < ${env.minBars})` };
        }
        const res = runSignalBacktest(bars, { ...env.runOpts, symbol: fileInfo.symbol });
        // Rastgele giriş eşleşmesi: aynı sembol, dönem, yön, risk katı ve çıkış kuralı
        for (const id of env.baselineIds) {
            if (!res.trades[id]) continue;
            res.trades[`random_${id}`] = buildRandomMatchedTrades(bars, res.trades[id], {
                periods: env.periods,
                feePct: env.runOpts.feePct,
                warmup: env.runOpts.warmup,
                seed: symbolSeed(fileInfo.symbol),
                symbol: fileInfo.symbol
            });
        }
        return { ...res, error: null };
    } catch (err) {
        return { symbol: fileInfo.symbol, barCount: 0, evaluatedBars: 0, contextBars: 0, trades: {}, error: (err && err.message) || String(err) };
    }
}

/** Sembol sonuçlarını varyant bazında birleştirip üç dönem + toplam istatistiğini üretir. */
export function aggregateAblationResults(entries = [], variants = [], periods = ABLATION_PERIODS) {
    return variants.map(v => {
        const all = [];
        for (const e of entries) {
            const list = e && e.trades && e.trades[v.id];
            if (Array.isArray(list)) all.push(...list);
        }
        return { id: v.id, group: v.group, label: v.label, stats: calcPeriodStats(all, periods) };
    });
}

function fmtAblCell(st) {
    if (!st || !st.trades) return '—';
    return `${st.trades} · %${Math.round(st.winRate)} · ${fmtPf(st.profitFactor)} · ${fmtSigned(st.avgR, 2)} · ${fmtSigned(st.netR, 1)} · ${st.maxDrawdownR.toFixed(1)}`;
}

function fmtCi(lo, hi) {
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return '—';
    return `[${fmtSigned(lo, 2)}, ${fmtSigned(hi, 2)}]`;
}

/** Δ R/işlem; %95 GA sıfırı dışlıyorsa ✱ ile işaretlenir (fark gürültü değil). */
function fmtDelta(cur, ref, ci) {
    if (!cur || !ref || !cur.trades || !ref.trades) return '—';
    const d = fmtSigned(cur.avgR - ref.avgR, 2);
    const sig = ci && Number.isFinite(ci.deltaLo) && Number.isFinite(ci.deltaHi) && (ci.deltaLo > 0 || ci.deltaHi < 0);
    return sig ? `${d}✱` : d;
}

/** Slot sınırlı portföy kıyası: aday havuzu × sıralama; rastgele sıralama çok tohumla dağılım verir. */
export function computePortfolioComparison(entries = [], { slots = 4, seeds = 100, pools = null, periods = ABLATION_PERIODS } = {}) {
    const perIds = periods.map(p => p.id);
    const poolDefs = pools || [
        { id: 'full', label: 'Tam sistem adayları' },
        { id: 'loo_threshold70', label: '70+ eşiksiz adaylar' },
        { id: 'add_base', label: 'Yalın formasyon adayları' },
        { id: 'candidate', label: 'Aday sistem adayları' }
    ];
    const out = [];
    for (const pool of poolDefs) {
        const trades = [];
        for (const e of entries) {
            const list = e && e.trades && e.trades[pool.id];
            if (Array.isArray(list)) trades.push(...list);
        }
        if (!trades.length) continue;

        const randomRuns = [];
        for (let sd = 1; sd <= seeds; sd++) {
            randomRuns.push(calcPeriodStats(simulateSlotPortfolio(trades, { slots, rankBy: 'random', seed: sd }), periods));
        }
        const keys = [...perIds, 'all'];
        const fields = ['trades', 'winRate', 'profitFactor', 'avgR', 'netR', 'maxDrawdownR'];
        const randomMean = {};
        const randomDist = {};
        for (const k of keys) {
            randomMean[k] = {};
            for (const f of fields) {
                const avg = randomRuns.reduce((a, r) => a + (Number(r[k][f]) || 0), 0) / randomRuns.length;
                randomMean[k][f] = f === 'trades' ? Math.round(avg) : Number(avg.toFixed(f === 'avgR' ? 3 : 2));
            }
            randomDist[k] = randomRuns.map(r => r[k].avgR).sort((a, b) => a - b);
        }

        for (const rk of PORTFOLIO_RANKINGS) {
            if (rk.key === 'random') {
                out.push({
                    pool: pool.id,
                    poolLabel: pool.label,
                    rankBy: 'random',
                    label: `${pool.label} · Rastgele (${seeds} tohum ort.)`,
                    stats: randomMean,
                    randomBand: Object.fromEntries(perIds.map(k => [k, {
                        p5: Number(randomDist[k][Math.floor(0.05 * (randomDist[k].length - 1))].toFixed(3)),
                        p95: Number(randomDist[k][Math.ceil(0.95 * (randomDist[k].length - 1))].toFixed(3))
                    }]))
                });
                continue;
            }
            const stats = calcPeriodStats(simulateSlotPortfolio(trades, { slots, rankBy: rk.key }), periods);
            const pctVsRandom = Object.fromEntries(perIds.map(k => {
                const dist = randomDist[k];
                const v = stats[k].avgR;
                const below = dist.filter(x => x < v).length;
                const equal = dist.filter(x => x === v).length;
                return [k, dist.length ? Math.round(((below + 0.5 * equal) / dist.length) * 100) : null];
            }));
            out.push({ pool: pool.id, poolLabel: pool.label, rankBy: rk.key, label: `${pool.label} · ${rk.label}`, stats, pctVsRandom });
        }
    }
    return out;
}

/** Formasyon ve mum türü kırılımları: tam sistem ve yalın formasyon işlemleri üzerinde. */
export const BREAKDOWN_TABLES = Object.freeze([
    { id: 'pattern_full', variantId: 'full', field: 'pattern', title: 'Formasyon türü — tam sistem (canlı radar)' },
    { id: 'pattern_base', variantId: 'add_base', field: 'pattern', title: 'Formasyon türü — yalın formasyon kırılımı' },
    { id: 'candle_full', variantId: 'full', field: 'candle', title: 'Kırılım mumu türü — tam sistem (canlı radar)' },
    { id: 'candle_base', variantId: 'add_base', field: 'candle', title: 'Kırılım mumu türü — yalın formasyon kırılımı' }
]);

export function computeTypeBreakdowns(entries = [], { iterations = 1000 } = {}) {
    return BREAKDOWN_TABLES.map(t => ({ ...t, ...breakdownTradesByKey(entries, t.variantId, t.field, { iterations }) }));
}

function fmtTypeCell(st) {
    if (!st || !st.trades) return '—';
    return `${st.trades} · %${Math.round(st.winRate)} · ${fmtSigned(st.avgR, 2)}`;
}

function fmtTypeDelta(point, ci) {
    if (!Number.isFinite(point)) return '—';
    const sig = ci && Number.isFinite(ci.deltaLo) && Number.isFinite(ci.deltaHi) && (ci.deltaLo > 0 || ci.deltaHi < 0);
    return `${fmtSigned(point, 2)}${sig ? '✱' : ''}`;
}

function formatBreakdownSection(breakdowns = [], per = ABLATION_PERIODS) {
    const [trainSeg, oosSeg] = BREAKDOWN_SEGMENTS;
    const lines = [
        ``,
        `## F. Formasyon ve mum türü kırılımı`,
        `Hücre: **işlem · isabet% · R/işlem**. Δ = o türün R/işlemi − aynı listedeki diğer türlerin R/işlemi (sembol kümeli bootstrap; ✱ = %95 GA sıfırı dışlıyor).`,
        `Karar kuralı: tür **${trainSeg.label}** verisiyle değerlendirilir (en az ${BREAKDOWN_MIN_TRAIN_TRADES} işlem), **${oosSeg.label}** yalnızca doğrular (en az ${BREAKDOWN_MIN_OOS_TRADES} işlem). Yalnız "zayıf (İleri teyitli)" türler kapatma adayıdır.`
    ];
    for (const [i, b] of breakdowns.entries()) {
        lines.push(
            ``,
            `### F${i + 1}. ${b.title}`,
            `| Tür | ${per.map(p => p.label).join(' | ')} | ${trainSeg.label} | Δ Eğitim / İleri | Eğitim Δ %95 GA | Değerlendirme |`,
            `|---|${per.map(() => '---:').join('|')}|---:|---:|---:|---|`
        );
        if (!b.rows.length) {
            lines.push(`| (işlem yok) | ${per.map(() => '—').join(' | ')} | — | — | — | — |`);
            continue;
        }
        for (const r of b.rows) {
            const ci = r.ci && r.ci.train;
            const ciTxt = ci ? fmtCi(ci.deltaLo, ci.deltaHi) : '—';
            lines.push(`| ${r.key} | ${per.map(p => fmtTypeCell(r.stats[p.id])).join(' | ')} | ${fmtTypeCell(r.segments.train)} | ${fmtTypeDelta(r.trainDelta, ci)} / ${fmtTypeDelta(r.oosDelta, r.ci && r.ci.oos)} | ${ciTxt} | ${r.verdict} |`);
        }
    }
    return lines;
}

export function formatAblationMarkdown(report) {
    const m = report.meta;
    const rows = report.variants || [];
    const full = rows.find(r => r.id === 'full');
    const per = Array.isArray(m.periods) && m.periods.length ? m.periods : ABLATION_PERIODS;
    const last = per[per.length - 1];
    const shortLabel = p => p.short || String(p.label).replace(/^.*\(([^)]*)\).*$/, '$1');
    const head = `| Varyant | ${per.map(p => p.label).join(' | ')} | ${shortLabel(last)} R/işlem %95 GA | Δ R/işlem ${per.map(shortLabel).join(' / ')} | Δ Net R (${shortLabel(last)}) |`;
    const sep = `|---|${per.map(() => '---:').join('|')}|---:|---:|---:|`;
    const line = r => {
        const ci = r.ci || null;
        const oosCi = ci && ci[last.id] ? fmtCi(ci[last.id].lo, ci[last.id].hi) : '—';
        const deltas = full && r.id !== 'full'
            ? per.map(p => fmtDelta(r.stats[p.id], full.stats[p.id], ci && ci[p.id])).join(' / ')
            : '';
        const dNet = full && r.id !== 'full' ? fmtSigned(r.stats[last.id].netR - full.stats[last.id].netR, 1) : '';
        return `| ${r.label} | ${per.map(p => fmtAblCell(r.stats[p.id])).join(' | ')} | ${oosCi} | ${deltas} | ${dNet} |`;
    };
    const lines = [
        `# Ablasyon Raporu — ${String(m.tf).toUpperCase()} (Birleşik Güven Skoru Bileşenleri)`,
        ``,
        `- ${m.generatedAt} · ${m.symbolsTested} hisse (${m.errorsCount} hata) · ${m.elapsedSec}s · pencere ${m.window} bar · ısınma ${m.warmup} · kırılım yaşı ≤${m.maxBreakoutAge} · ${m.longOnly ? 'yalnız LONG' : 'LONG+SHORT'} · komisyon %${(m.feePct * 100).toFixed(2)}`,
        `- Endeks: ${m.benchSymbol || 'yok'} · Esnek Kalkan verisi: ${m.hasShieldData ? (m.shieldIsDaily === false ? 'var (günlük bulunamadı, aynı TF SPY ile yaklaşık)' : 'var') : 'yok (filtre etkisiz)'}${m.hasShieldData && !m.hasVix ? ' · VIX yok' : ''} · Sektör genişliği: ${m.breadthSectors} sektör`,
        `- Hücre: **işlem · isabet% · KF · R/işlem · net R · maks DD(R)**. R = TP1 %20 + Supertrend runner, komisyon dahil.`,
        `- GA: sembol kümeli bootstrap (${m.bootstrapIterations || 0} örnek), R/işlem için %95 güven aralığı. Δ = tam sisteme göre R/işlem farkı; **✱ = fark %95 GA'da sıfırdan ayrışıyor** (gürültü değil).`,
        `- Karar İleri Test'e göre verilmeli, üç dönemde tutarlı farklara güvenilmeli; evren bugünkü endeks bileşenleri (hayatta kalma yanlılığı) → rakamlar satırlar arası kıyas içindir.`,
        ...(m.split ? formatSplitSections(report, per) : []),
        ``,
        `## A. Tam sistem & ek filtreler`,
        head,
        sep,
        ...rows.filter(r => r.group === 'full' || r.group === 'extra' || r.group === 'candidate').map(line),
        ``,
        `## B. Tek tek çıkarma (leave-one-out)`,
        head,
        sep,
        ...rows.filter(r => r.group === 'loo').map(line),
        ``,
        `## C. Kümülatif ekleme (yalın formasyondan tam sisteme)`,
        `Her satır bir öncekine o bileşeni ekler; son satır tam sistemdir. Skor bileşenleri yalnız eşik/tavanlar üzerinden etkilidir.`,
        ``,
        head,
        sep,
        ...rows.filter(r => r.group === 'add').map(line)
    ];

    const thrRows = rows.filter(r => r.group === 'thr');
    if (thrRows.length) {
        lines.push(
            ``,
            `## E. Eşik hassasiyeti (canlı filtrelerle, farklı minimum skor)`,
            `Δ ve GA tam sisteme (canlı ${RADAR_READY_MIN_SCORE}+ eşiği, MC tavanlı) göredir. Güvenlik tavanları 58–68 aralığında olduğundan eşik düştükçe tavana takılmış sinyaller de listeye girer.`,
            ``,
            head,
            sep,
            ...thrRows.map(line)
        );
    }

    const pf = report.portfolio || [];
    if (pf.length) {
        lines.push(
            ``,
            `## D. Slot sınırlı portföy (${m.slots} slot, sembol başına 1 pozisyon)`,
            `Aynı gün çıkan adaylar sıralanır, boş slot kadarı alınır. "Rastgeleden iyi" = sıralamanın R/işlem'i rastgele sıralamaların yüzde kaçından yüksek (${per.map(shortLabel).join(' / ')}); %95 üstü anlamlı kabul edilebilir.`,
            ``,
            `| Havuz · Sıralama | ${per.map(p => p.label).join(' | ')} | Rastgeleden iyi % | Rastgele R/işlem p5–p95 (${shortLabel(last)}) |`,
            `|---|${per.map(() => '---:').join('|')}|---:|---:|`
        );
        for (const r of pf) {
            const pct = r.pctVsRandom ? per.map(p => (r.pctVsRandom[p.id] === null ? '—' : `%${r.pctVsRandom[p.id]}`)).join(' / ') : '';
            const band = r.randomBand && r.randomBand[last.id] ? `[${fmtSigned(r.randomBand[last.id].p5, 2)}, ${fmtSigned(r.randomBand[last.id].p95, 2)}]` : '';
            lines.push(`| ${r.label} | ${per.map(p => fmtAblCell(r.stats[p.id])).join(' | ')} | ${pct} | ${band} |`);
        }
        lines.push(``, `Not: Aday işlemler sembol bazında tek pozisyon varsayımıyla üretildi; slot yüzünden atlanan bir işlemin yerine o sembolde sonradan gelebilecek sinyal yeniden değerlendirilmez (yaklaşık).`);
    }

    if (Array.isArray(report.breakdowns) && report.breakdowns.length) {
        lines.push(...formatBreakdownSection(report.breakdowns, per));
    }
    return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------
// AYAR / SON SINAV AYRIMI
// ---------------------------------------------------------------------
/** Ayar setinin kesim anı: 2023 ve sonrası barlar ayar koşusunda hiç okunmaz. */
export const TUNE_MAX_TIME = Date.UTC(2023, 0, 1) / 1000;

function finalLockPath(tf, lockDir = 'benchmarks') {
    return path.join(lockDir, `.final-${tf}.lock`);
}

/** Son sınav her zaman dilimi için bir kez koşulur; kilit varsa (forceFinal yoksa) hata fırlatır. */
export function checkFinalLock(tf, { lockDir = 'benchmarks', forceFinal = false } = {}) {
    const p = finalLockPath(tf, lockDir);
    if (!forceFinal && fs.existsSync(p)) {
        let when = '';
        try {
            when = JSON.parse(fs.readFileSync(p, 'utf8')).generatedAt || '';
        } catch (e) {
            when = '';
        }
        throw new Error(`${String(tf).toUpperCase()} son sınav zaten koşuldu${when ? ` (${when})` : ''}: ${p}. Yeniden koşmak sonucu ayar verisine çevirir; gerçekten gerekiyorsa --force-final.`);
    }
    return p;
}

export function writeFinalLock(tf, { lockDir = 'benchmarks', symbols = 0 } = {}) {
    fs.mkdirSync(lockDir, { recursive: true });
    fs.writeFileSync(finalLockPath(tf, lockDir), JSON.stringify({ generatedAt: new Date().toISOString(), tf, symbols }, null, 2), 'utf8');
}

export function readSymbolList(filePath) {
    return new Set(fs.readFileSync(filePath, 'utf8').split(/\r?\n/).map(x => x.trim().toUpperCase()).filter(Boolean));
}

const CHECK_LABELS = Object.freeze({ ci: 'GA > 0', random: 'Rastgeleden iyi', spy: "SPY'ye karşı", consistency: 'Tutarlılık' });

function fmtPctCell(v, digits = 1) {
    return Number.isFinite(v) ? `%${(v * 100).toFixed(digits)}` : '—';
}

/** Ayar/son sınav koşularında raporun başına eklenen dört bölüm. */
function formatSplitSections(report, per) {
    const m = report.meta;
    const last = per[per.length - 1];
    const labelOf = id => {
        const r = (report.variants || []).find(v => v.id === id);
        return r ? r.label : id;
    };
    const bl = report.baselines || [];
    const lines = [
        ``,
        `## Başarı ölçütü`,
        m.split === 'tune'
            ? `Ayar koşusu: son sınav dönemi yok. Karar için yalnız **Tutarlılık** anlamlıdır; diğer koşullar son ayar dönemi (${last.label}) üzerinden bilgi amaçlıdır.`
            : `Önceden sabitlenmiş dört koşul, ${last.label} üzerinden. Hepsi geçmeden sistem "tahmin gücü var" sayılmaz.`,
        ``,
        `| Varyant | ${Object.values(CHECK_LABELS).join(' | ')} | Sonuç |`,
        `|---|---|---|---|---|---|`
    ];
    for (const b of bl) {
        const v = report.verdict && report.verdict[b.id];
        if (!v) continue;
        const cells = Object.keys(CHECK_LABELS).map(id => {
            const c = v.checks.find(x => x.id === id);
            return c ? `${c.pass ? '✅' : '❌'} ${c.detail}` : '—';
        });
        lines.push(`| ${labelOf(b.id)} | ${cells.join(' | ')} | ${v.passed ? '**GEÇTİ**' : 'KALDI'} |`);
    }

    lines.push(
        ``,
        `## Rastgele girişe göre`,
        `Her gerçek işleme aynı sembol, dönem ve yönde rastgele bir günde, aynı ATR katı stop, aynı hedefler ve aynı çıkış kuralıyla 20 eşleşme. Hücre: **gerçek R/işlem / rastgele R/işlem · fark %95 GA** (✱ = fark sıfırdan ayrışıyor).`,
        ``,
        `| Varyant | ${per.map(p => p.label).join(' | ')} |`,
        `|---|${per.map(() => '---:').join('|')}|`
    );
    for (const b of bl) {
        const row = (report.variants || []).find(v => v.id === b.id);
        const cells = per.map(p => {
            const real = row && row.stats[p.id];
            const rnd = b.stats && b.stats[p.id];
            if (!real || !real.trades || !rnd || !rnd.trades) return '—';
            const d = b.ciVsRandom && b.ciVsRandom[p.id];
            const sig = d && Number.isFinite(d.deltaLo) && (d.deltaLo > 0 || d.deltaHi < 0) ? ' ✱' : '';
            return `${fmtSigned(real.avgR, 2)} / ${fmtSigned(rnd.avgR, 2)} · ${d ? fmtCi(d.deltaLo, d.deltaHi) : '—'}${sig}`;
        });
        lines.push(`| ${labelOf(b.id)} | ${cells.join(' | ')} |`);
    }

    lines.push(
        ``,
        `## Yön kırılımı (LONG/SHORT)`,
        `| Varyant · Yön | ${per.map(p => p.label).join(' | ')} |`,
        `|---|${per.map(() => '---:').join('|')}|`
    );
    for (const b of bl) {
        const d = report.directions && report.directions[b.id];
        if (!d) continue;
        lines.push(`| ${labelOf(b.id)} · LONG | ${per.map(p => fmtAblCell(d.bull[p.id])).join(' | ')} |`);
        lines.push(`| ${labelOf(b.id)} · SHORT | ${per.map(p => fmtAblCell(d.bear[p.id])).join(' | ')} |`);
    }

    const eq = report.equity || {};
    lines.push(
        ``,
        `## Sermaye eğrisi vs SPY al-tut (${last.label})`,
        `İşlem başı %1 risk, ${m.slots} slot, sıralama: ${m.equityRankBy}. Sharpe aylık getirilerden yıllıklandırılmıştır (risksiz faiz 0).`,
        ``,
        `| Eğri | Yıllık getiri | Maks düşüş | Sharpe | Ay |`,
        `|---|---:|---:|---:|---:|`
    );
    const eqRow = (label, st) => {
        const x = st || {};
        return `| ${label} | ${fmtPctCell(x.cagr)} | ${Number.isFinite(x.maxDrawdownPct) ? `%${x.maxDrawdownPct.toFixed(1)}` : '—'} | ${Number.isFinite(x.sharpe) ? x.sharpe.toFixed(2) : '—'} | ${Number.isFinite(x.months) ? x.months : '—'} |`;
    };
    for (const b of bl) lines.push(eqRow(labelOf(b.id), eq[b.id]));
    lines.push(eqRow('SPY al-tut', report.spy));
    return lines;
}

export async function runAblationBenchmark(opts = {}) {
    const startMs = Date.now();
    const tf = normalizeTfTag(opts.tf) || '1d';
    const split = String(opts.split || '').toLowerCase();
    if (split && split !== 'tune' && split !== 'final') throw new Error(`Bilinmeyen --split: ${split} (beklenen: tune, final)`);
    const lockDir = opts.lockDir || 'benchmarks';
    if (split === 'final') checkFinalLock(tf, { lockDir, forceFinal: Boolean(opts.forceFinal) });
    const maxTime = split === 'tune' ? TUNE_MAX_TIME : 0;
    let candidate = null;
    if (opts.candidate) {
        candidate = typeof opts.candidate === 'string'
            ? JSON.parse(fs.readFileSync(opts.candidate, 'utf8'))
            : opts.candidate;
        buildAblationVariants(tf, { candidate }); // geçersiz tanım erken hata versin
    }
    const periods = split
        ? PERIOD_SETS[split]
        : (Array.isArray(opts.periods) && opts.periods.length ? opts.periods : ABLATION_PERIODS);
    const discovered = discoverArchiveFiles(opts.dir, tf);
    let stockFiles = discovered.stockFiles;
    if (opts.symbolsFile) {
        const keep = readSymbolList(opts.symbolsFile);
        stockFiles = stockFiles.filter(f => keep.has(String(f.symbol).toUpperCase()));
    }
    if (opts.excludeFile) {
        const drop = readSymbolList(opts.excludeFile);
        stockFiles = stockFiles.filter(f => !drop.has(String(f.symbol).toUpperCase()));
    }
    if (opts.limit && opts.limit > 0) stockFiles = stockFiles.slice(0, opts.limit);
    const workers = opts.workers || 1;
    const maxBars = opts.maxBars || 0;
    const silent = Boolean(opts.silent);

    // Esnek Kalkan canlıda günlük SPY & ^VIX ile hesaplanır. --dir doğrudan bir zaman dilimi alt klasörünü
    // (ör. arsiv/4H) gösteriyorsa günlük veriler üst klasördeki 1D klasöründe aranır.
    let dailyFiles = discovered;
    if (tf !== '1d') {
        const dailyRoot = normalizeTfTag(path.basename(path.resolve(opts.dir))) === tf ? path.dirname(path.resolve(opts.dir)) : opts.dir;
        try {
            dailyFiles = discoverArchiveFiles(dailyRoot, '1d');
        } catch (e) {
            dailyFiles = discovered;
        }
    }
    let spyDailyTimeline = [];
    let vixDailyTimeline = [];
    const spyDailyFile = dailyFiles.benchmarkFiles.SPY || discovered.benchmarkFiles.SPY || null;
    // Günlük SPY yalnızca ayrı bir günlük taramadan geldiyse (veya TF zaten 1D ise) canlıyla birebir
    const shieldIsDaily = tf === '1d' || Boolean(dailyFiles !== discovered && dailyFiles.benchmarkFiles.SPY);
    const vixDailyFile = dailyFiles.vixFile || discovered.vixFile || null;
    try {
        if (spyDailyFile) spyDailyTimeline = buildBenchmarkRegimeTimeline(loadArchiveBarsUntil(spyDailyFile.filePath, 0, maxTime));
    } catch (e) { spyDailyTimeline = []; }
    try {
        if (vixDailyFile) vixDailyTimeline = buildVixTimelineWithEma20(loadArchiveBarsUntil(vixDailyFile.filePath, 0, maxTime));
    } catch (e) { vixDailyTimeline = []; }

    const benchFile = discovered.benchmarkFiles.SPY || discovered.benchmarkFiles.QQQ || null;

    if (!silent) console.log(`  1/2 Sektör genişliği (EMA50) çıkarılıyor: ${stockFiles.length} hisse`);
    const breadthRows = await runPoolWithWorkers(stockFiles, { workers, maxBars, silent, mode: 'breadth', extraWorkerData: { maxTime } });
    const breadthIndex = buildSectorBreadthIndex(breadthRows);

    const extraWorkerData = {
        tf,
        window: opts.window || DEFAULT_BACKTEST_WINDOW[tf],
        warmup: opts.warmup || 200,
        maxBreakoutAge: Number.isFinite(opts.maxBreakoutAge) ? opts.maxBreakoutAge : 5,
        longOnly: split === 'final' ? false : !opts.allDirs,
        maxTime,
        minBars: opts.minBars || 0,
        periods: periods.map(p => ({ ...p })),
        baselineIds: split ? ['full', 'add_base', ...(candidate ? ['candidate'] : [])] : [],
        candidate,
        benchFilePath: benchFile ? benchFile.filePath : null,
        spyDailyTimeline,
        vixDailyTimeline,
        breadthIndex
    };
    if (!silent) console.log(`  2/2 Sinyal hattı her mumda çalıştırılıyor (${buildAblationVariants(tf, { candidate }).length} varyant)`);
    const entries = await runPoolWithWorkers(stockFiles, {
        workers,
        pivotN: opts.pivotN || 4,
        maxBars,
        feePct: opts.feePct ?? 0.0015,
        silent,
        mode: 'ablation',
        extraWorkerData
    });

    const variants = buildAblationVariants(tf, { candidate });
    const rows = aggregateAblationResults(entries, variants, periods);
    const okEntries = entries.filter(e => !e.error);
    const bootstrapIterations = Number.isFinite(opts.bootstrap) ? opts.bootstrap : 1000;
    if (bootstrapIterations > 0) {
        if (!silent) console.log(`  Güven aralıkları hesaplanıyor (${bootstrapIterations} bootstrap örneği)`);
        const ci = clusterBootstrapAvgR(okEntries, variants.map(v => v.id), { iterations: bootstrapIterations, periods });
        for (const r of rows) r.ci = ci[r.id] || null;
    }
    const slots = opts.slots > 0
        ? opts.slots
        : (getPortfolioProfile(DEFAULT_PORTFOLIO_PROFILE).maxSlotsByTf[tf] || 4);
    const portfolio = computePortfolioComparison(okEntries, { slots, periods });

    // Ayar/son sınav: rastgele giriş tabanı, yön kırılımı, sermaye eğrisi vs SPY ve başarı ölçütü
    let splitReport = {};
    const equityRankBy = tf === '1d' ? 'smart' : 'volRatio';
    if (split) {
        if (!silent) console.log('  Rastgele giriş tabanı, yön ve sermaye eğrisi hesaplanıyor');
        const baselineIds = extraWorkerData.baselineIds.filter(id => rows.some(r => r.id === id));
        const tradesOf = id => okEntries.flatMap(e => (e.trades && e.trades[id]) || []);
        const baselines = baselineIds.map(id => {
            const randomId = `random_${id}`;
            let ci = null;
            let ciVsRandom = null;
            if (bootstrapIterations > 0) {
                const bs = clusterBootstrapAvgR(okEntries, [id, randomId], { refId: randomId, iterations: bootstrapIterations, periods });
                ci = bs[randomId] || null;
                ciVsRandom = bs[id] || null;
            }
            return { id, randomId, stats: calcPeriodStats(tradesOf(randomId), periods), ci, ciVsRandom };
        });
        const directions = Object.fromEntries(baselineIds.map(id => {
            const all = tradesOf(id);
            return [id, {
                bull: calcPeriodStats(all.filter(t => t.dir === 'bull'), periods),
                bear: calcPeriodStats(all.filter(t => t.dir === 'bear'), periods)
            }];
        }));
        const last = periods[periods.length - 1];
        const fromTime = Date.UTC(last.minYear, 0, 1) / 1000;
        let toTime = Date.UTC(last.maxYear + 1, 0, 1) / 1000 - 1;
        let spyBars = [];
        try {
            if (spyDailyFile) spyBars = loadArchiveBarsUntil(spyDailyFile.filePath, 0, maxTime);
        } catch (e) {
            spyBars = [];
        }
        if (spyBars.length) toTime = Math.min(toTime, spyBars[spyBars.length - 1].time);
        const inLast = t => {
            const y = new Date(t.entryTime * 1000).getUTCFullYear();
            return y >= last.minYear && y <= last.maxYear;
        };
        const equity = Object.fromEntries(baselineIds.map(id => {
            const taken = simulateSlotPortfolio(tradesOf(id).filter(inLast), { slots, rankBy: equityRankBy });
            return [id, calcEquityStats(simulateEquityCurve(taken, { riskPct: 0.01 }), { fromTime, toTime })];
        }));
        const spy = calcEquityStats(buyHoldEquity(spyBars, { fromTime, toTime }), { fromTime, toTime });
        const verdict = Object.fromEntries(baselineIds.map(id => {
            const row = rows.find(r => r.id === id);
            const b = baselines.find(x => x.id === id);
            return [id, evaluateSuccessCriteria({
                stats: row.stats,
                ci: row.ci || {},
                ciVsRandom: b.ciVsRandom || {},
                equity: equity[id],
                spy,
                periods
            })];
        }));
        splitReport = { baselines, directions, equity, spy, verdict };
    }
    if (!silent) console.log('  Formasyon ve mum türü kırılımı hesaplanıyor');
    const breakdowns = computeTypeBreakdowns(okEntries, { iterations: bootstrapIterations });
    const elapsedSec = Number(((Date.now() - startMs) / 1000).toFixed(1));
    const report = {
        meta: {
            mode: 'ablation',
            split: split || null,
            candidate: candidate || null,
            periods: periods.map(p => ({ ...p })),
            generatedAt: new Date().toISOString(),
            dir: path.resolve(opts.dir),
            tf,
            symbolsProcessed: entries.length,
            symbolsTested: entries.filter(e => !e.error).length,
            errorsCount: entries.filter(e => Boolean(e.error)).length,
            evaluatedBars: entries.reduce((a, e) => a + (e.evaluatedBars || 0), 0),
            contextBars: entries.reduce((a, e) => a + (e.contextBars || 0), 0),
            window: extraWorkerData.window,
            warmup: extraWorkerData.warmup,
            maxBreakoutAge: extraWorkerData.maxBreakoutAge,
            longOnly: extraWorkerData.longOnly,
            pivotN: opts.pivotN || 4,
            feePct: opts.feePct ?? 0.0015,
            maxBars,
            benchSymbol: benchFile ? benchFile.symbol : null,
            hasShieldData: spyDailyTimeline.length > 0,
            shieldIsDaily,
            hasVix: vixDailyTimeline.length > 0,
            breadthSectors: Object.keys(breadthIndex).length,
            bootstrapIterations,
            slots,
            equityRankBy,
            elapsedSec
        },
        variants: rows,
        portfolio,
        breakdowns,
        ...splitReport
    };
    const markdown = formatAblationMarkdown(report);

    let outJsonPath = null;
    let outMdPath = null;
    if (opts.writeFiles !== false) {
        const today = new Date().toISOString().slice(0, 10);
        const prefix = opts.out || path.join('benchmarks', `ablation_${tf}_${today}`);
        const dirName = path.dirname(prefix);
        if (dirName && dirName !== '.') fs.mkdirSync(dirName, { recursive: true });
        outJsonPath = `${prefix}.json`;
        outMdPath = `${prefix}.md`;
        fs.writeFileSync(outJsonPath, JSON.stringify(report, null, 2), 'utf8');
        fs.writeFileSync(outMdPath, markdown, 'utf8');
    }
    if (split === 'final') writeFinalLock(tf, { lockDir, symbols: report.meta.symbolsTested });
    return { report, markdown, outJsonPath, outMdPath, entries };
}

// ---------------------------------------------------------------------
// 7. WORKER THREAD GİRİŞ NOKTASI
// ---------------------------------------------------------------------
if (!isMainThread && parentPort) {
    const { pivotN, maxBars, feePct, benchSymbol, mode } = workerData || {};
    let ablationEnv = null;
    parentPort.on('message', (msg) => {
        if (!msg || msg.type === 'exit') {
            parentPort.close();
            return;
        }
        if (msg.type === 'task' && msg.fileInfo) {
            let res;
            if (mode === 'breadth') {
                res = processBreadthFile(msg.fileInfo, { maxBars, maxTime: (workerData && workerData.maxTime) || 0 });
            } else if (mode === 'ablation') {
                if (!ablationEnv) ablationEnv = createAblationEnv(workerData);
                res = processAblationFile(msg.fileInfo, ablationEnv);
            } else {
                res = processSingleStockFile(msg.fileInfo, { pivotN, maxBars, feePct, benchSymbol });
            }
            parentPort.postMessage({ type: 'result', data: res });
        }
    });
}

// ---------------------------------------------------------------------
// 8. ÇOK ÇEKİRDEKLİ ORKESTRASYON & RAPOR ÜRETİMİ
// ---------------------------------------------------------------------
function renderProgress(done, total, startMs, silent = false) {
    if (silent || !total) return;
    const pct = Math.min(100, Math.round((done / total) * 100));
    const width = 24;
    const filled = Math.round((pct / 100) * width);
    const bar = '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled));
    const elapsed = ((Date.now() - startMs) / 1000).toFixed(1);
    process.stdout.write(`\r[${bar}] ${done}/${total} (${pct}%) · ${elapsed}s`);
    if (done >= total) process.stdout.write('\n');
}

export async function runPoolWithWorkers(stockFiles, { workers, pivotN, maxBars, feePct, benchSymbol, silent = false, mode = 'baseline', extraWorkerData = null }) {
    const startMs = Date.now();
    const total = stockFiles.length;
    if (!total) return [];

    // Küçük işlerde veya tek çekirdekte doğrudan ana thread'de çalıştır
    const numWorkers = Math.min(Math.max(1, workers), total);
    if (numWorkers <= 1 || total <= 2) {
        const results = [];
        const env = mode === 'ablation' ? createAblationEnv({ pivotN, maxBars, feePct, ...(extraWorkerData || {}) }) : null;
        for (let i = 0; i < total; i++) {
            if (mode === 'breadth') results.push(processBreadthFile(stockFiles[i], { maxBars, maxTime: (extraWorkerData && extraWorkerData.maxTime) || 0 }));
            else if (mode === 'ablation') results.push(processAblationFile(stockFiles[i], env));
            else results.push(processSingleStockFile(stockFiles[i], { pivotN, maxBars, feePct, benchSymbol }));
            renderProgress(i + 1, total, startMs, silent);
        }
        return results;
    }

    return new Promise((resolve, reject) => {
        const results = [];
        let nextIdx = 0;
        let completed = 0;
        let failed = false;
        const workerList = [];
        const scriptUrl = new URL(import.meta.url);

        const dispatchNext = (w) => {
            if (nextIdx < total) {
                const fileInfo = stockFiles[nextIdx++];
                w.postMessage({ type: 'task', fileInfo });
            } else {
                w.postMessage({ type: 'exit' });
            }
        };

        for (let i = 0; i < numWorkers; i++) {
            const w = new Worker(scriptUrl, {
                workerData: { pivotN, maxBars, feePct, benchSymbol, mode, ...(extraWorkerData || {}) }
            });
            workerList.push(w);

            w.on('message', (msg) => {
                if (failed) return;
                if (msg && msg.type === 'result') {
                    results.push(msg.data);
                    completed++;
                    renderProgress(completed, total, startMs, silent);
                    if (completed >= total) {
                        workerList.forEach(wk => wk.terminate());
                        resolve(results);
                    } else {
                        dispatchNext(w);
                    }
                }
            });

            w.on('error', (err) => {
                if (failed) return;
                failed = true;
                workerList.forEach(wk => wk.terminate());
                reject(err);
            });

            dispatchNext(w);
        }
    });
}

function compactSimForJson(sim) {
    if (!sim) return null;
    const { trades, curve, ...rest } = sim;
    return rest;
}

export async function runArchiveBenchmark(opts = {}) {
    const startMs = Date.now();
    const tf = normalizeTfTag(opts.tf) || '1d';
    const discovered = discoverArchiveFiles(opts.dir, tf);

    // Endeks ve VIX zaman çizelgelerini oluştur
    const benchmarkTimelines = {};
    for (const [bSym, bFile] of Object.entries(discovered.benchmarkFiles)) {
        try {
            const bBars = loadArchiveBars(bFile.filePath, opts.maxBars || 0);
            const tl = buildBenchmarkRegimeTimeline(bBars);
            if (tl.length) benchmarkTimelines[bSym] = tl;
        } catch (e) {}
    }

    let vixTimeline = [];
    if (discovered.vixFile) {
        try {
            const vBars = loadArchiveBars(discovered.vixFile.filePath, opts.maxBars || 0);
            vixTimeline = buildVixTimeline(vBars);
        } catch (e) {}
    }

    const defaultBenchSymbol = benchmarkTimelines.SPY ? 'SPY' : (benchmarkTimelines.QQQ ? 'QQQ' : null);
    let stockFiles = discovered.stockFiles;
    if (opts.limit && opts.limit > 0) {
        stockFiles = stockFiles.slice(0, opts.limit);
    }

    const entries = await runPoolWithWorkers(stockFiles, {
        workers: opts.workers || 1,
        pivotN: opts.pivotN || 4,
        maxBars: opts.maxBars || 0,
        feePct: opts.feePct ?? 0.0015,
        benchSymbol: defaultBenchSymbol,
        silent: Boolean(opts.silent)
    });

    const basePortOpts = {
        initialCapital: 10000,
        riskPct: opts.risk || 1.0,
        maxConcurrent: opts.maxConcurrent ?? 5,
        benchmarkTimelines,
        vixTimeline
    };

    const simRunnerUnshielded = simulatePortfolioWalkForward(entries, {
        ...basePortOpts,
        exitMode: 'runner',
        regimeGate: 'off',
        vixMax: 0,
        dirFilter: 'all',
        includeTrades: true
    });
    const simFixedUnshielded = simulatePortfolioWalkForward(entries, {
        ...basePortOpts,
        exitMode: 'fixed',
        regimeGate: 'off',
        vixMax: 0,
        dirFilter: 'all'
    });
    const simRunnerShielded = simulatePortfolioWalkForward(entries, {
        ...basePortOpts,
        exitMode: 'runner',
        regimeGate: 'ema50',
        vixMax: 25,
        dirFilter: 'all'
    });
    const simRunnerLong = simulatePortfolioWalkForward(entries, {
        ...basePortOpts,
        exitMode: 'runner',
        regimeGate: 'off',
        vixMax: 0,
        dirFilter: 'bull'
    });
    const simRunnerShort = simulatePortfolioWalkForward(entries, {
        ...basePortOpts,
        exitMode: 'runner',
        regimeGate: 'off',
        vixMax: 0,
        dirFilter: 'bear'
    });

    const baselineTakenTrades = simRunnerUnshielded.trades || [];
    const regimes = computeRegimeBreakdown(baselineTakenTrades, basePortOpts.riskPct);
    const bySector = computeSectorBreakdown(baselineTakenTrades, basePortOpts.riskPct);

    const symbolsTested = entries.filter(e => !e.error).length;
    const symbolsWithTrades = entries.filter(e => !e.error && e.backtest && e.backtest.closed > 0).length;
    const errorsCount = entries.filter(e => Boolean(e.error)).length;
    const elapsedSec = Number(((Date.now() - startMs) / 1000).toFixed(2));

    const report = {
        meta: {
            generatedAt: new Date().toISOString(),
            dir: path.resolve(opts.dir),
            tf,
            symbolsDiscovered: discovered.stockFiles.length,
            symbolsProcessed: entries.length,
            symbolsTested,
            symbolsWithTrades,
            errorsCount,
            benchmarksLoaded: Object.keys(benchmarkTimelines),
            hasVix: vixTimeline.length > 0,
            riskPct: basePortOpts.riskPct,
            maxConcurrent: basePortOpts.maxConcurrent,
            maxBars: opts.maxBars || 0,
            pivotN: opts.pivotN || 4,
            feePct: opts.feePct ?? 0.0015,
            elapsedSec
        },
        scenarios: {
            runner_unshielded: compactSimForJson(simRunnerUnshielded),
            fixed_unshielded: compactSimForJson(simFixedUnshielded),
            runner_shielded: compactSimForJson(simRunnerShielded),
            runner_long: compactSimForJson(simRunnerLong),
            runner_short: compactSimForJson(simRunnerShort)
        },
        regimes,
        bySector,
        comparison: null
    };

    if (opts.compare) {
        const prevRaw = fs.readFileSync(opts.compare, 'utf8');
        const prevReport = JSON.parse(prevRaw);
        report.comparison = computeComparisonDiff(report, prevReport);
    }

    const markdown = formatBenchmarkMarkdown(report);

    let outJsonPath = null;
    let outMdPath = null;
    if (opts.writeFiles !== false) {
        const today = new Date().toISOString().slice(0, 10);
        const prefix = opts.out || path.join('benchmarks', `report_${tf}_${today}`);
        const dirName = path.dirname(prefix);
        if (dirName && dirName !== '.') {
            fs.mkdirSync(dirName, { recursive: true });
        }
        outJsonPath = `${prefix}.json`;
        outMdPath = `${prefix}.md`;
        fs.writeFileSync(outJsonPath, JSON.stringify(report, null, 2), 'utf8');
        fs.writeFileSync(outMdPath, markdown, 'utf8');
    }

    return { report, markdown, outJsonPath, outMdPath };
}

function printUsage() {
    console.log(`
Kullanım:
  node scripts/archiveBenchmark.mjs --dir <arşiv_klasörü> [seçenekler]

Seçenekler:
  --dir <klasör>          Arşiv kök klasörü (zorunlu)
  --tf <1h|4h|1d|1w|all>  Zaman dilimi (varsayılan: 1d)
  --workers <N>           Paralel iş parçacığı sayısı (varsayılan: CPU-1)
  --max-bars <N>          Dosya başına son N bar (varsayılan: 0 = tüm tarihçe)
  --limit <N>             İlk N sembolle sınırla (varsayılan: 0 = tümü)
  --risk <yüzde>          İşlem başı risk % (varsayılan: 1.0)
  --max-concurrent <N>    Eşzamanlı maks pozisyon (varsayılan: 5)
  --out <dosya_önek>      Çıktı önek yolu (varsayılan: benchmarks/report_<tf>_<tarih>)
  --compare <eski.json>   Önceki JSON raporuyla A/B fark (Δ) tablosu ekle

Ablasyon (Birleşik Güven Skoru bileşenlerinin katkısı):
  --ablation              Her mumda skor hattını çalıştır; tam sistem, tek tek çıkarma ve
                          kümülatif ekleme varyantlarını 3 dönem için kıyasla; formasyon ve
                          kırılım mumu türü kırılımı (Eğitim 2010–2022 / İleri 2023–2026)
  --window <N>            Kayan pencere (bar; varsayılan canlı geçmiş: 1H 1750, 4H 1000, 1D 1260, 1W 1040)
  --warmup <N>            İlk sinyalden önce gereken bar (varsayılan: 200)
  --max-breakout-age <N>  Kırılımdan sonra en fazla kaç bar içinde girilebilir (varsayılan: 5)
  --all-dirs              LONG+SHORT (varsayılan: canlı gibi yalnız LONG)
  --slots <N>             Portföy kıyasında eşzamanlı slot (varsayılan: P1 profili, 4)
  --bootstrap <N>         Güven aralığı için bootstrap örneği (varsayılan: 1000, 0 = kapalı)

Tahmin gücü ölçümü (ablasyonla birlikte):
  --split <tune|final>    tune: yalnız 2010–2022 (2023+ barlar hiç okunmaz), dönemler Ayar 1/2/3;
                          final: Ayar 1/2/3 + 2023–2026 Son Sınav, LONG+SHORT, başarı ölçütü.
                          İkisinde de rastgele giriş tabanı, yön kırılımı ve SPY al-tut kıyası eklenir.
  --symbols-file <txt>    Yalnız bu sembolleri test et (satır başı bir sembol)
  --exclude-file <txt>    Bu sembolleri dışarıda bırak (ör. ayar setini son sınavdan ayırmak için)
  --min-bars <N>          Bundan az barı olan sembolleri atla (varsayılan: 0)
  --force-final           Son sınav kilidini (benchmarks/.final-<tf>.lock) yok say — yalnız bilerek
  --candidate <json>      Ayar koşusunda seçilmiş aday varyant tanımı
`);
}

async function main() {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.help || !args.dir) {
        printUsage();
        process.exit(args.help ? 0 : 1);
    }

    const tfList = args.tf === 'all' ? SUPPORTED_TFS : [args.tf];
    for (const tf of tfList) {
        if (!SUPPORTED_TFS.includes(tf)) {
            console.error(`Desteklenmeyen zaman dilimi: ${tf} (beklenen: 1h, 4h, 1d, 1w, all)`);
            process.exit(1);
        }
        const outPrefix = args.out
            ? (tfList.length > 1 ? `${args.out}_${tf}` : args.out)
            : '';
        if (args.ablation) {
            console.log(`\n▶ Ablasyon başlatılıyor: TF=${tf.toUpperCase()} | Workers=${args.workers}`);
            const { report, outJsonPath, outMdPath } = await runAblationBenchmark({ ...args, tf, out: outPrefix });
            const full = report.variants.find(v => v.id === 'full');
            const lastPer = report.meta.periods[report.meta.periods.length - 1];
            const o = full ? full.stats[lastPer.id] : null;
            console.log(`✓ Tamamlandı (${report.meta.elapsedSec}s): ${report.meta.symbolsTested} hisse` + (o ? ` | Tam sistem ${lastPer.label}: ${o.trades} işlem, KF ${fmtPf(o.profitFactor)}, ${fmtSigned(o.avgR, 2)}R/işlem` : ''));
            if (report.verdict) {
                for (const [id, v] of Object.entries(report.verdict)) {
                    console.log(`  Başarı ölçütü (${id}): ${v.passed ? 'GEÇTİ' : 'KALDI'} — ${v.checks.map(c => `${c.id} ${c.pass ? '✓' : '✗'}`).join(', ')}`);
                }
            }
            console.log(`  Raporlar yazıldı: ${outMdPath} & ${outJsonPath}`);
            continue;
        }
        console.log(`\n▶ Yerel Arşiv Benchmark başlatılıyor: TF=${tf.toUpperCase()} | Workers=${args.workers}`);
        const { report, outJsonPath, outMdPath } = await runArchiveBenchmark({
            ...args,
            tf,
            out: outPrefix
        });
        const base = report.scenarios.runner_unshielded;
        console.log(`✓ Tamamlandı (${report.meta.elapsedSec}s): ${report.meta.symbolsTested} sembol, ${base.takenTrades} işlem | PF ${fmtPf(base.profitFactor)} | Net ${fmtSigned(base.netR, 2)}R | İsabet %${base.winRate} | Maks DD -%${base.maxDrawdownPct}`);
        console.log(`  Raporlar yazıldı: ${outMdPath} & ${outJsonPath}`);
    }
}

const isDirectCli = isMainThread && process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirectCli) {
    main().catch((err) => {
        console.error('Benchmark hatası:', err && err.message ? err.message : err);
        process.exit(1);
    });
}
