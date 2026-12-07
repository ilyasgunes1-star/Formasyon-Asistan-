// =====================================================================
// TARİHSEL FORMASYON & HİSSE KARNESİ (A / B / C / D KALİTE MOTORU)
// Gerçek geçmiş veri testlerinden (runBatchBacktestRadar) otomatik beslenir,
// çift sayım yapmaz, 2 katmanlı (Piyasa Geneli + Hisse Özelinde) karne üretir
// ve Firebase Bulut Senkronizasyonu ile tüm cihazlara canlı aktarılır.
// =====================================================================

export const PATTERN_REPORT_STORAGE_KEY = 'fta_pattern_report_card_v1';
export const MIN_GRADE_TRADES = 15;
export const MAX_SYMBOLS_PER_TF = 1000;

export const GRADE_META = Object.freeze({
    A: {
        grade: 'A',
        label: 'A Kalite',
        badgeText: 'A Kalite',
        desc: 'Geçmiş testlerde yüksek kâr faktörü (PF ≥ 1.60) ve pozitif net getiri.',
        pillCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45 hover:bg-emerald-500/30',
        dotCls: 'bg-emerald-400',
        textCls: 'text-emerald-300'
    },
    B: {
        grade: 'B',
        label: 'B Kalite',
        badgeText: 'B Kalite',
        desc: 'Geçmiş testlerde istikrarlı ve pozitif performans (PF 1.25 – 1.59).',
        pillCls: 'bg-sky-500/20 text-sky-200 border-sky-500/45 hover:bg-sky-500/30',
        dotCls: 'bg-sky-400',
        textCls: 'text-sky-300'
    },
    C: {
        grade: 'C',
        label: 'C Kalite',
        badgeText: 'C Kalite',
        desc: 'Geçmiş testlerde başa baş / seçici bölge (PF 0.95 – 1.24). Ek teyit önerilir.',
        pillCls: 'bg-amber-500/20 text-amber-200 border-amber-500/45 hover:bg-amber-500/30',
        dotCls: 'bg-amber-400',
        textCls: 'text-amber-300'
    },
    D: {
        grade: 'D',
        label: 'D Kalite',
        badgeText: 'D Kalite',
        desc: 'Geçmiş testlerde zayıf / kaybettiren profil (PF < 0.95). Yüksek dikkat veya pas geç.',
        pillCls: 'bg-rose-500/20 text-rose-200 border-rose-500/45 hover:bg-rose-500/30',
        dotCls: 'bg-rose-400',
        textCls: 'text-rose-300'
    },
    LOW_DATA: {
        grade: 'LOW_DATA',
        label: 'Veri Az',
        badgeText: 'Veri Az',
        desc: `İstatistiksel not için en az ${MIN_GRADE_TRADES} geçmiş işlem gerekir; şu an örneklem düşük.`,
        pillCls: 'bg-slate-700/40 text-slate-300 border-slate-600/50 hover:bg-slate-700/60',
        dotCls: 'bg-slate-400',
        textCls: 'text-slate-300'
    },
    NO_DATA: {
        grade: 'NO_DATA',
        label: 'Test Yok',
        badgeText: 'Test Yok',
        desc: 'Bu periyotta henüz toplu geçmiş veri testi yapılmamış.',
        pillCls: 'bg-card text-slate-400 border-borderc hover:bg-hoverc',
        dotCls: 'bg-slate-500',
        textCls: 'text-slate-400'
    }
});

function round2(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

export function normalizeTfKey(tf) {
    const s = String(tf || '1d').trim().toLowerCase();
    return s || '1d';
}

export function normalizeSymbolKey(sym) {
    return String(sym || '').toUpperCase().trim().replace(/[^A-Z0-9._\-^=]/g, '').slice(0, 24);
}

export function normalizeDirCode(dir) {
    const d = String(dir || 'bull').toLowerCase().trim();
    if (d === 's' || d === 'bear' || d === 'short' || d === 'ayı') return 's';
    return 'b';
}

export function dirCodeToFull(code) {
    return code === 's' ? 'bear' : 'bull';
}

export function normalizePatternKey(conceptKey, name) {
    const ck = String(conceptKey || '').trim().toLowerCase();
    if (ck && ck !== 'unknown' && ck !== 'none' && ck !== 'null') {
        return ck.replace(/[^a-z0-9_]/g, '_').slice(0, 48);
    }
    const nm = String(name || '').trim().toLowerCase()
        .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
        .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 48);
    return nm || 'unknown';
}

export function createEmptyPatternReportStore() {
    return { v: 1, updatedAt: 0, byTf: {} };
}

function sanitizeTuple(t) {
    if (!Array.isArray(t) || t.length < 8) return null;
    const key = normalizePatternKey(t[0], t[1]);
    const name = String(t[1] || key).trim().slice(0, 64) || 'Formasyon';
    const dir = t[2] === 's' ? 's' : 'b';
    const trades = Math.max(0, Math.min(500, Math.round(Number(t[3]) || 0)));
    if (trades <= 0) return null;
    const wins = Math.max(0, Math.min(trades, Math.round(Number(t[4]) || 0)));
    const grossWinR = Math.max(0, round2(t[5]));
    const grossLossR = Math.max(0, round2(t[6]));
    const netR = round2(t[7]);
    return [key, name, dir, trades, wins, grossWinR, grossLossR, netR];
}

export function sanitizePatternReportStore(raw) {
    const out = createEmptyPatternReportStore();
    if (!raw || typeof raw !== 'object' || !raw.byTf || typeof raw.byTf !== 'object') {
        return out;
    }
    let maxUpdatedAt = Number(raw.updatedAt) || 0;
    const validTfs = Object.keys(raw.byTf).slice(0, 12);
    for (const rawTf of validTfs) {
        const tf = normalizeTfKey(rawTf);
        const tfObj = raw.byTf[rawTf];
        if (!tfObj || typeof tfObj !== 'object' || !tfObj.symbols || typeof tfObj.symbols !== 'object') continue;
        const cleanSyms = {};
        const entries = Object.entries(tfObj.symbols)
            .map(([rawSym, rec]) => {
                const sym = normalizeSymbolKey(rawSym);
                if (!sym || !rec || typeof rec !== 'object') return null;
                const ts = Math.max(0, Math.floor(Number(rec.ts) || 0));
                const p = Array.isArray(rec.p) ? rec.p.map(sanitizeTuple).filter(Boolean).slice(0, 40) : [];
                return [sym, { ts, p }];
            })
            .filter(Boolean)
            .sort((a, b) => (b[1].ts - a[1].ts) || a[0].localeCompare(b[0]))
            .slice(0, MAX_SYMBOLS_PER_TF);

        if (!entries.length) continue;
        let tfMaxTs = Number(tfObj.updatedAt) || 0;
        for (const [sym, rec] of entries) {
            cleanSyms[sym] = rec;
            if (rec.ts > tfMaxTs) tfMaxTs = rec.ts;
        }
        if (tfMaxTs > maxUpdatedAt) maxUpdatedAt = tfMaxTs;
        out.byTf[tf] = { updatedAt: tfMaxTs, symbols: cleanSyms };
    }
    out.updatedAt = maxUpdatedAt;
    return out;
}

export function loadPatternReportStore() {
    try {
        const raw = localStorage.getItem(PATTERN_REPORT_STORAGE_KEY);
        if (!raw) return createEmptyPatternReportStore();
        return sanitizePatternReportStore(JSON.parse(raw));
    } catch (e) {
        return createEmptyPatternReportStore();
    }
}

export function savePatternReportStore(store) {
    const clean = sanitizePatternReportStore(store);
    try {
        localStorage.setItem(PATTERN_REPORT_STORAGE_KEY, JSON.stringify(clean));
    } catch (e) {}
    return clean;
}

export function isPatternReportStoreEmpty(store) {
    if (!store || !store.byTf || typeof store.byTf !== 'object') return true;
    return Object.values(store.byTf).every(tfObj => !tfObj || !tfObj.symbols || Object.keys(tfObj.symbols).length === 0);
}

export function patternReportStoreFingerprint(store) {
    if (isPatternReportStoreEmpty(store)) return 'empty';
    const tfs = Object.keys(store.byTf).sort();
    return tfs.map(tf => {
        const syms = store.byTf[tf]?.symbols || {};
        const keys = Object.keys(syms);
        let tradeSum = 0;
        let maxTs = 0;
        for (const k of keys) {
            const rec = syms[k];
            if (rec.ts > maxTs) maxTs = rec.ts;
            for (const tup of (rec.p || [])) {
                tradeSum += Number(tup[3]) || 0;
            }
        }
        return `${tf}:${keys.length}:${tradeSum}:${maxTs}`;
    }).join('|');
}

/**
 * İki cihazdaki (yerel + bulut) Tarihsel Karne veritabanını çift sayım olmadan birleştirir.
 * Aynı (tf, symbol) kaydı için daha yeni test zaman damgasına (ts) sahip olan korunur.
 */
export function mergePatternReportStores(localStore, cloudStore) {
    const loc = sanitizePatternReportStore(localStore);
    const cld = sanitizePatternReportStore(cloudStore);
    const out = createEmptyPatternReportStore();
    const allTfs = new Set([...Object.keys(loc.byTf), ...Object.keys(cld.byTf)]);

    let globalMaxTs = Math.max(loc.updatedAt || 0, cld.updatedAt || 0);

    for (const tf of allTfs) {
        const lSyms = loc.byTf[tf]?.symbols || {};
        const cSyms = cld.byTf[tf]?.symbols || {};
        const allSyms = new Set([...Object.keys(cSyms), ...Object.keys(lSyms)]);
        const mergedEntries = [];
        let tfMaxTs = 0;

        for (const sym of allSyms) {
            const lRec = lSyms[sym];
            const cRec = cSyms[sym];
            let winner = null;
            if (lRec && cRec) {
                winner = (lRec.ts >= cRec.ts) ? lRec : cRec;
            } else {
                winner = lRec || cRec;
            }
            if (winner) {
                mergedEntries.push([sym, winner]);
                if (winner.ts > tfMaxTs) tfMaxTs = winner.ts;
            }
        }

        if (!mergedEntries.length) continue;
        mergedEntries.sort((a, b) => (b[1].ts - a[1].ts) || a[0].localeCompare(b[0]));
        const trimmed = mergedEntries.slice(0, MAX_SYMBOLS_PER_TF);
        const symMap = {};
        for (const [sym, rec] of trimmed) symMap[sym] = rec;
        out.byTf[tf] = { updatedAt: tfMaxTs, symbols: symMap };
        if (tfMaxTs > globalMaxTs) globalMaxTs = tfMaxTs;
    }

    out.updatedAt = globalMaxTs;
    return out;
}

/**
 * Toplu geçmiş testi (runBatchBacktestRadar) çıktısını mevcut karne veritabanına işler.
 * Her hisse kendi güncel testiyle üzerine yazılır (çift sayım olmaz).
 * Supertrend Koşucu R (runnerR) varsa onu, yoksa klasik rVal değerini kullanır.
 */
export function ingestBatchBacktestIntoStore(store, entries = [], tf = '1d', nowMs = Date.now()) {
    const next = sanitizePatternReportStore(store);
    const tfKey = normalizeTfKey(tf);
    if (!next.byTf[tfKey]) {
        next.byTf[tfKey] = { updatedAt: 0, symbols: {} };
    }
    const symMap = next.byTf[tfKey].symbols;
    let updatedSymbols = 0;
    let totalClosedTrades = 0;

    for (const entry of (Array.isArray(entries) ? entries : [])) {
        if (!entry || entry.error || !entry.backtest || !Array.isArray(entry.backtest.trades)) continue;
        const sym = normalizeSymbolKey(entry.symbol);
        if (!sym) continue;

        const bucket = new Map();
        for (const tr of entry.backtest.trades) {
            if (!tr || tr.outcome === 'OPEN') continue;
            const pKey = normalizePatternKey(tr.conceptKey, tr.name);
            const pName = String(tr.name || pKey).trim().slice(0, 64) || 'Formasyon';
            const dCode = normalizeDirCode(tr.dir);
            const mapKey = `${pKey}|${dCode}`;

            const pnlR = Number.isFinite(Number(tr.runnerR))
                ? Number(tr.runnerR)
                : (Number(tr.rVal) || 0);

            if (!bucket.has(mapKey)) {
                bucket.set(mapKey, {
                    key: pKey,
                    name: pName,
                    dir: dCode,
                    trades: 0,
                    wins: 0,
                    grossWinR: 0,
                    grossLossR: 0,
                    netR: 0
                });
            }
            const agg = bucket.get(mapKey);
            agg.trades++;
            agg.netR += pnlR;
            if (pnlR > 0) {
                agg.wins++;
                agg.grossWinR += pnlR;
            } else if (pnlR < 0) {
                agg.grossLossR += Math.abs(pnlR);
            }
            totalClosedTrades++;
        }

        const tuples = Array.from(bucket.values())
            .sort((a, b) => b.trades - a.trades || b.netR - a.netR)
            .slice(0, 40)
            .map(a => [
                a.key,
                a.name,
                a.dir,
                a.trades,
                a.wins,
                round2(a.grossWinR),
                round2(a.grossLossR),
                round2(a.netR)
            ]);

        symMap[sym] = { ts: Math.floor(nowMs), p: tuples };
        updatedSymbols++;
    }

    if (updatedSymbols > 0) {
        // MAX_SYMBOLS_PER_TF sınırını koru
        const allEntries = Object.entries(symMap);
        if (allEntries.length > MAX_SYMBOLS_PER_TF) {
            allEntries.sort((a, b) => (b[1].ts - a[1].ts) || a[0].localeCompare(b[0]));
            const trimmed = {};
            for (const [k, v] of allEntries.slice(0, MAX_SYMBOLS_PER_TF)) trimmed[k] = v;
            next.byTf[tfKey].symbols = trimmed;
        }
        next.byTf[tfKey].updatedAt = Math.floor(nowMs);
        next.updatedAt = Math.max(next.updatedAt || 0, Math.floor(nowMs));
    }

    return {
        store: next,
        updatedSymbols,
        totalClosedTrades,
        tfSymbolCount: Object.keys(next.byTf[tfKey].symbols).length
    };
}

function finalizeStats(agg) {
    const trades = agg.trades || 0;
    const wins = agg.wins || 0;
    const losses = Math.max(0, trades - wins);
    const grossWinR = round2(agg.grossWinR || 0);
    const grossLossR = round2(agg.grossLossR || 0);
    const netR = round2(agg.netR || 0);
    const winRate = trades > 0 ? Math.round((wins / trades) * 100) : 0;
    const pf = grossLossR > 0
        ? Math.min(9.99, round2(grossWinR / grossLossR))
        : (grossWinR > 0 ? 9.99 : 0);
    const avgR = trades > 0 ? round2(netR / trades) : 0;
    return { trades, wins, losses, winRate, grossWinR, grossLossR, pf, netR, avgR };
}

export function classifyGrade(stats, minTrades = MIN_GRADE_TRADES) {
    if (!stats || !stats.trades) return 'NO_DATA';
    if (stats.trades < minTrades) return 'LOW_DATA';
    if (stats.pf >= 1.60 && stats.netR > 0) return 'A';
    if (stats.pf >= 1.25 && stats.netR > 0) return 'B';
    if (stats.pf >= 0.95) return 'C';
    return 'D';
}

function classifySymbolCharacter(stats) {
    if (!stats || stats.trades < 3) {
        return { code: 'LOW', label: 'Örneklem Az', cls: 'text-slate-400' };
    }
    if (stats.pf >= 1.35 && stats.netR > 0) {
        return { code: 'GOOD', label: 'Kırılımlara Uyumlu', cls: 'text-emerald-300' };
    }
    if (stats.pf < 0.90 || stats.netR < -1.5) {
        return { code: 'WEAK', label: 'Zorlayıcı / Tuzaklı', cls: 'text-rose-300' };
    }
    return { code: 'NEUTRAL', label: 'Nötr / Dengeli', cls: 'text-amber-300' };
}

/**
 * Aktif hisse + formasyon + yön + periyot için 2 Katmanlı Tarihsel Karne döndürür:
 *  - Katman 1 (market): Tüm test edilmiş hisselerde bu (formasyon + yön + periyot) performansı -> A/B/C/D notu
 *  - Katman 2 (symbolPattern & symbolOverall): Bu hissenin kendi özelindeki performansı & karakteri
 */
export function lookupPatternReportCard(store, {
    symbol = '',
    tf = '1d',
    patternName = '',
    conceptKey = '',
    dir = 'bull'
} = {}) {
    const tfKey = normalizeTfKey(tf);
    const symKey = normalizeSymbolKey(symbol);
    const dCode = normalizeDirCode(dir);
    const pKey = normalizePatternKey(conceptKey, patternName);
    const normNameKey = normalizePatternKey('', patternName);

    const tfObj = store && store.byTf ? store.byTf[tfKey] : null;
    const symMap = tfObj && tfObj.symbols ? tfObj.symbols : {};
    const testedSymbolCount = Object.keys(symMap).length;

    const marketAgg = { trades: 0, wins: 0, grossWinR: 0, grossLossR: 0, netR: 0 };
    let matchedSymbols = 0;

    for (const rec of Object.values(symMap)) {
        if (!rec || !Array.isArray(rec.p)) continue;
        let symMatched = false;
        for (const tup of rec.p) {
            if (tup[2] !== dCode) continue;
            const tKey = tup[0];
            const tNameKey = normalizePatternKey('', tup[1]);
            if (tKey === pKey || (normNameKey && normNameKey !== 'unknown' && (tKey === normNameKey || tNameKey === normNameKey))) {
                marketAgg.trades += tup[3];
                marketAgg.wins += tup[4];
                marketAgg.grossWinR += tup[5];
                marketAgg.grossLossR += tup[6];
                marketAgg.netR += tup[7];
                symMatched = true;
            }
        }
        if (symMatched) matchedSymbols++;
    }

    const marketStats = finalizeStats(marketAgg);
    const grade = testedSymbolCount === 0 ? 'NO_DATA' : classifyGrade(marketStats, MIN_GRADE_TRADES);
    const gradeMeta = GRADE_META[grade] || GRADE_META.NO_DATA;

    // Katman 2: Hisse özelinde
    const symRec = symKey && symMap[symKey] ? symMap[symKey] : null;
    let symbolPattern = null;
    let symbolDirOverall = null;
    let symbolAllOverall = null;

    if (symRec) {
        const spAgg = { trades: 0, wins: 0, grossWinR: 0, grossLossR: 0, netR: 0 };
        const sdAgg = { trades: 0, wins: 0, grossWinR: 0, grossLossR: 0, netR: 0 };
        const saAgg = { trades: 0, wins: 0, grossWinR: 0, grossLossR: 0, netR: 0 };

        for (const tup of (symRec.p || [])) {
            saAgg.trades += tup[3];
            saAgg.wins += tup[4];
            saAgg.grossWinR += tup[5];
            saAgg.grossLossR += tup[6];
            saAgg.netR += tup[7];

            if (tup[2] === dCode) {
                sdAgg.trades += tup[3];
                sdAgg.wins += tup[4];
                sdAgg.grossWinR += tup[5];
                sdAgg.grossLossR += tup[6];
                sdAgg.netR += tup[7];

                const tKey = tup[0];
                const tNameKey = normalizePatternKey('', tup[1]);
                if (tKey === pKey || (normNameKey && normNameKey !== 'unknown' && (tKey === normNameKey || tNameKey === normNameKey))) {
                    spAgg.trades += tup[3];
                    spAgg.wins += tup[4];
                    spAgg.grossWinR += tup[5];
                    spAgg.grossLossR += tup[6];
                    spAgg.netR += tup[7];
                }
            }
        }

        if (spAgg.trades > 0) symbolPattern = finalizeStats(spAgg);
        if (sdAgg.trades > 0) symbolDirOverall = finalizeStats(sdAgg);
        if (saAgg.trades > 0) symbolAllOverall = finalizeStats(saAgg);
    }

    const charSource = symbolDirOverall || symbolAllOverall;
    const symbolCharacter = classifySymbolCharacter(charSource);

    return {
        symbol: symKey,
        tf: tfKey,
        dir: dirCodeToFull(dCode),
        dirLabel: dCode === 's' ? 'Short' : 'Long',
        patternKey: pKey,
        patternName: String(patternName || pKey),
        grade,
        gradeMeta,
        minGradeTrades: MIN_GRADE_TRADES,
        testedSymbolCount,
        matchedSymbols,
        symbolTested: Boolean(symRec),
        symbolTestedAt: symRec ? symRec.ts : 0,
        tfUpdatedAt: tfObj ? (tfObj.updatedAt || 0) : 0,
        market: marketStats,
        symbolPattern,
        symbolDirOverall,
        symbolAllOverall,
        symbolCharacter
    };
}

/**
 * 4 Ajanlı Yatırım Kurulu (buildCommitteeContext) için kompakt ve okunabilir özet üretir.
 */
export function formatReportCardForCommittee(card) {
    if (!card || card.grade === 'NO_DATA') return null;
    return {
        grade: card.grade,
        gradeLabel: card.gradeMeta.label,
        pattern: card.patternName,
        direction: card.dirLabel,
        timeframe: card.tf.toUpperCase(),
        testedSymbolCount: card.testedSymbolCount,
        marketStats: {
            trades: card.market.trades,
            winRatePct: card.market.winRate,
            profitFactor: card.market.pf,
            netR: card.market.netR,
            avgR: card.market.avgR,
            statisticallyReliable: card.market.trades >= card.minGradeTrades
        },
        symbolTested: card.symbolTested,
        symbolPatternStats: card.symbolPattern
            ? {
                trades: card.symbolPattern.trades,
                wins: card.symbolPattern.wins,
                losses: card.symbolPattern.losses,
                netR: card.symbolPattern.netR,
                note: card.symbolPattern.trades < 5 ? 'Tek hissede örneklem az — bilgi amaçlı' : 'Hisse özelinde anlamlı'
            }
            : null,
        symbolOverallStats: (card.symbolDirOverall || card.symbolAllOverall)
            ? {
                trades: (card.symbolDirOverall || card.symbolAllOverall).trades,
                winRatePct: (card.symbolDirOverall || card.symbolAllOverall).winRate,
                profitFactor: (card.symbolDirOverall || card.symbolAllOverall).pf,
                netR: (card.symbolDirOverall || card.symbolAllOverall).netR,
                character: card.symbolCharacter.label
            }
            : null
    };
}

/**
 * Veritabanının genel özetini (ör. toplam test edilen hisse & periyot sayısı) döndürür.
 */
export function getPatternReportStoreSummary(store) {
    if (isPatternReportStoreEmpty(store)) {
        return { totalSymbols: 0, totalTrades: 0, timeframes: [], updatedAt: 0 };
    }
    const timeframes = [];
    let totalSymbols = 0;
    let totalTrades = 0;
    for (const [tf, tfObj] of Object.entries(store.byTf || {})) {
        const syms = tfObj && tfObj.symbols ? tfObj.symbols : {};
        const symCount = Object.keys(syms).length;
        if (!symCount) continue;
        let tfTrades = 0;
        for (const rec of Object.values(syms)) {
            for (const tup of (rec.p || [])) tfTrades += Number(tup[3]) || 0;
        }
        totalSymbols += symCount;
        totalTrades += tfTrades;
        timeframes.push({ tf, symbolCount: symCount, tradeCount: tfTrades, updatedAt: tfObj.updatedAt || 0 });
    }
    return {
        totalSymbols,
        totalTrades,
        timeframes,
        updatedAt: store.updatedAt || 0
    };
}
