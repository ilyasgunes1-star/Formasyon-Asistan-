// =====================================================================
// BULUT SENKRONİZASYON SAF YARDIMCILARI (ŞEMA DOĞRULAMA & BİRLEŞTİRME)
// firebase-blueprint.json ve firestore.rules ile birebir uyumlu sınırlar
// =====================================================================

export const OWNER_EMAIL = 'ilyasgunes1@gmail.com';
export const MAX_FAVORITES = 60;
export const MAX_WORKER_URL_LEN = 256;
export const MAX_JOURNAL_ITEMS = 80;

export const VALID_TFS = ['15m', '1h', '4h', '1d', '1w'];
export const VALID_DIRS = ['bull', 'bear'];
export const VALID_STATUSES = ['PENDING', 'OPEN', 'TP1', 'TP2', 'SL', 'CLOSED', 'CANCELLED'];
export const TERMINAL_STATUSES = new Set(['TP2', 'SL', 'CLOSED', 'CANCELLED']);

export const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const SYMBOL_REGEX = /^[A-Z0-9._=\-\^/]+$/;
export const WORKER_URL_REGEX = /^https?:\/\/.*$/;

export const VALID_PORTFOLIO_PROFILES = ['P1_BALANCED', 'P2_GROWTH'];
export const VALID_RISK_SIZING_MODES = ['budget', 'equity'];
export const VALID_FORECAST_HORIZONS = [5, 10, 20];
export const VALID_RADAR_PRESETS = ['all', 'ready', 'double', 'watchlist'];
export const VALID_RADAR_DIR_FILTERS = ['all', 'bull', 'bear'];
export const VALID_RADAR_SORT_BY = ['smart', 'score', 'rr', 'mcEdge', 'fresh'];
export const RADAR_UNIVERSE_REGEX = /^[a-z0-9_]{2,32}$/;
export const VALID_PBT_EXIT_MODES = ['runner', 'fixed', 'hybrid_c5'];
export const VALID_PBT_REGIME_GATES = ['off', 'ema50', 'strict', 'flexible'];
export const VALID_PBT_DIR_FILTERS = ['all', 'bull', 'bear'];

export const DEFAULT_RADAR_PREFS = {
    universe: 'nasdaq200',
    preset: 'ready',
    dirFilter: 'bull',
    sortBy: 'smart'
};

export const DEFAULT_PORTFOLIO_BT_CFG = {
    exitMode: 'runner',
    maxConcurrent: 5,
    maxPerSector: 2,
    riskPct: 0.85,
    initialCapital: 10000,
    regimeGate: 'flexible',
    vixMax: 0,
    dirFilter: 'bull',
    minQuality: 0,
    minVolRatio: 1.2
};

export const DEFAULT_OPTS = {
    trend: true,
    candle: true,
    rsiDiv: true,
    plan: true,
    mtf: true,
    mtfWalls: true,
    ema: true,
    pocVwap: true,
    bench: true,
    impact: true,
    strictTouches: false,
    forecastCone: true,
    supertrend: true
};

export const LEGACY_OPTS_KEYS = [
    'trend', 'candle', 'rsiDiv', 'plan', 'mtf',
    'mtfWalls', 'ema', 'pocVwap', 'bench', 'impact', 'strictTouches'
];
export const OPTS_KEYS = Object.keys(DEFAULT_OPTS);

const STATUS_RANK = {
    PENDING: -1,
    CANCELLED: 2,
    OPEN: 0,
    TP1: 1,
    CLOSED: 2,
    SL: 3,
    TP2: 4
};

function clampNum(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function clampInt(v, min, max, fallback) {
    return Math.round(clampNum(v, min, max, fallback));
}

export function sanitizeSymbol(raw) {
    const s = String(raw || '').toUpperCase().trim().slice(0, 32);
    if (!s || !SYMBOL_REGEX.test(s)) return '';
    return s;
}

export function sanitizeFavorites(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const item of list) {
        const clean = sanitizeSymbol(item);
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
        if (out.length >= MAX_FAVORITES) break;
    }
    return out;
}

export function sanitizeWorkerUrl(raw) {
    const s = String(raw || '').trim().replace(/\/+$/, '').slice(0, MAX_WORKER_URL_LEN);
    if (!s) return '';
    return WORKER_URL_REGEX.test(s) ? s : '';
}

export function sanitizeOpts(rawOpts) {
    const src = rawOpts && typeof rawOpts === 'object' ? rawOpts : {};
    const out = {};
    for (const k of OPTS_KEYS) {
        out[k] = typeof src[k] === 'boolean' ? src[k] : DEFAULT_OPTS[k];
    }
    return out;
}

export function sanitizePortfolioProfile(raw) {
    const v = String(raw || '').toUpperCase().trim();
    return VALID_PORTFOLIO_PROFILES.includes(v) ? v : 'P1_BALANCED';
}

export function sanitizeHybridExit4h(raw) {
    return typeof raw === 'boolean' ? raw : false;
}

export function sanitizeRiskSizingMode(raw) {
    const v = String(raw || '').toLowerCase().trim();
    return VALID_RISK_SIZING_MODES.includes(v) ? v : 'budget';
}

export function sanitizeForecastHorizon(raw) {
    const n = Number(raw);
    return VALID_FORECAST_HORIZONS.includes(n) ? n : 10;
}

export function sanitizeRadarPrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawU = String(src.universe || '').toLowerCase().trim().slice(0, 32);
    const universe = RADAR_UNIVERSE_REGEX.test(rawU) ? rawU : DEFAULT_RADAR_PREFS.universe;
    const rawP = String(src.preset || '').toLowerCase().trim();
    const preset = VALID_RADAR_PRESETS.includes(rawP) ? rawP : DEFAULT_RADAR_PREFS.preset;
    const rawD = String(src.dirFilter || '').toLowerCase().trim();
    const dirFilter = VALID_RADAR_DIR_FILTERS.includes(rawD) ? rawD : DEFAULT_RADAR_PREFS.dirFilter;
    const rawS = String(src.sortBy || '').trim();
    const sortBy = VALID_RADAR_SORT_BY.includes(rawS) ? rawS : DEFAULT_RADAR_PREFS.sortBy;
    return { universe, preset, dirFilter, sortBy };
}

export function sanitizePortfolioBtCfg(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawExit = String(src.exitMode || '').toLowerCase().trim();
    const exitMode = VALID_PBT_EXIT_MODES.includes(rawExit) ? rawExit : DEFAULT_PORTFOLIO_BT_CFG.exitMode;
    const rawGate = String(src.regimeGate || '').toLowerCase().trim();
    const regimeGate = VALID_PBT_REGIME_GATES.includes(rawGate) ? rawGate : DEFAULT_PORTFOLIO_BT_CFG.regimeGate;
    const rawDir = String(src.dirFilter || '').toLowerCase().trim();
    const dirFilter = VALID_PBT_DIR_FILTERS.includes(rawDir) ? rawDir : DEFAULT_PORTFOLIO_BT_CFG.dirFilter;
    return {
        exitMode,
        maxConcurrent: clampInt(src.maxConcurrent, 0, 50, DEFAULT_PORTFOLIO_BT_CFG.maxConcurrent),
        maxPerSector: clampInt(src.maxPerSector, 0, 20, DEFAULT_PORTFOLIO_BT_CFG.maxPerSector),
        riskPct: Number(clampNum(src.riskPct, 0.1, 10, DEFAULT_PORTFOLIO_BT_CFG.riskPct).toFixed(2)),
        initialCapital: clampNum(src.initialCapital, 100, 1000000000, DEFAULT_PORTFOLIO_BT_CFG.initialCapital),
        regimeGate,
        vixMax: clampNum(src.vixMax, 0, 100, DEFAULT_PORTFOLIO_BT_CFG.vixMax),
        dirFilter,
        minQuality: clampInt(src.minQuality, 0, 98, DEFAULT_PORTFOLIO_BT_CFG.minQuality),
        minVolRatio: Number(clampNum(src.minVolRatio, 0, 10, DEFAULT_PORTFOLIO_BT_CFG.minVolRatio).toFixed(2))
    };
}

export function sanitizeSettingsPayload(raw, uid) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const ownerId = String(uid || src.ownerId || '').trim().slice(0, 128);
    if (!ownerId || !ID_REGEX.test(ownerId)) {
        throw new Error('Geçersiz ownerId');
    }
    return {
        ownerId,
        favorites: sanitizeFavorites(src.favorites),
        workerUrl: sanitizeWorkerUrl(src.workerUrl),
        scaleMode: src.scaleMode === 'lin' ? 'lin' : 'log',
        riskEquity: clampNum(src.riskEquity, 1, 1000000000, 10000),
        riskPct: Number(clampNum(src.riskPct, 0.1, 25, 1).toFixed(2)),
        pivotN: clampInt(src.pivotN, 3, 10, 5),
        rsiPeriod: clampInt(src.rsiPeriod, 5, 30, 14),
        opts: sanitizeOpts(src.opts),
        portfolioProfile: sanitizePortfolioProfile(src.portfolioProfile),
        hybridExit4h: sanitizeHybridExit4h(src.hybridExit4h),
        riskSizingMode: sanitizeRiskSizingMode(src.riskSizingMode),
        forecastHorizon: sanitizeForecastHorizon(src.forecastHorizon),
        radarPrefs: sanitizeRadarPrefs(src.radarPrefs),
        portfolioBtCfg: sanitizePortfolioBtCfg(src.portfolioBtCfg)
    };
}

export function stripExtendedSettings(cleanSettings) {
    const legacyOpts = {};
    for (const k of LEGACY_OPTS_KEYS) {
        legacyOpts[k] = Boolean(cleanSettings.opts && cleanSettings.opts[k]);
    }
    const out = { ...cleanSettings, opts: legacyOpts };
    delete out.portfolioProfile;
    delete out.hybridExit4h;
    delete out.riskSizingMode;
    delete out.forecastHorizon;
    delete out.radarPrefs;
    delete out.portfolioBtCfg;
    return out;
}

export function settingsFingerprint(settings) {
    if (!settings || typeof settings !== 'object') return '';
    const clean = {
        favorites: sanitizeFavorites(settings.favorites),
        workerUrl: sanitizeWorkerUrl(settings.workerUrl),
        scaleMode: settings.scaleMode === 'lin' ? 'lin' : 'log',
        riskEquity: clampNum(settings.riskEquity, 1, 1000000000, 10000),
        riskPct: Number(clampNum(settings.riskPct, 0.1, 25, 1).toFixed(2)),
        pivotN: clampInt(settings.pivotN, 3, 10, 5),
        rsiPeriod: clampInt(settings.rsiPeriod, 5, 30, 14),
        opts: sanitizeOpts(settings.opts),
        portfolioProfile: sanitizePortfolioProfile(settings.portfolioProfile),
        hybridExit4h: sanitizeHybridExit4h(settings.hybridExit4h),
        riskSizingMode: sanitizeRiskSizingMode(settings.riskSizingMode),
        forecastHorizon: sanitizeForecastHorizon(settings.forecastHorizon),
        radarPrefs: sanitizeRadarPrefs(settings.radarPrefs),
        portfolioBtCfg: sanitizePortfolioBtCfg(settings.portfolioBtCfg)
    };
    return JSON.stringify(clean);
}

export function sanitizeSignalId(rawId) {
    const cleaned = String(rawId || '')
        .trim()
        .replace(/[^a-zA-Z0-9_\-]/g, '_')
        .slice(0, 64);
    if (!cleaned || !ID_REGEX.test(cleaned)) return '';
    return cleaned;
}

export const MAX_SNAPSHOT_JSON_LEN = 15500;

function utf8ByteLength(str) {
    if (typeof str !== 'string') return 0;
    try {
        return new TextEncoder().encode(str).length;
    } catch (e) {
        return str.length * 2;
    }
}

function compactNum(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Number(n.toPrecision(6));
}

export function sanitizeSnapshotJson(rawSnap) {
    if (!rawSnap) return null;
    let obj = rawSnap;
    if (typeof rawSnap === 'string') {
        try {
            obj = JSON.parse(rawSnap);
        } catch (e) {
            return null;
        }
    }
    if (!obj || typeof obj !== 'object' || !Array.isArray(obj.candles) || obj.candles.length < 5) {
        return null;
    }

    const cleanCandles = obj.candles
        .filter(c => Array.isArray(c) && c.length >= 4 && c.slice(0, 4).every(x => Number.isFinite(Number(x))))
        .map(c => [compactNum(c[0]), compactNum(c[1]), compactNum(c[2]), compactNum(c[3])]);
    if (cleanCandles.length < 5) return null;

    const cleanLines = Array.isArray(obj.lines)
        ? obj.lines
            .filter(ln => ln && typeof ln.type === 'string' && Array.isArray(ln.pts) && ln.pts.length >= 2)
            .slice(0, 10)
            .map(ln => ({
                type: String(ln.type).slice(0, 24),
                pts: ln.pts
                    .filter(pt => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
                    .slice(0, 20)
                    .map(pt => [Math.round(Number(pt[0])), compactNum(pt[1])])
            }))
            .filter(ln => ln.pts.length >= 2)
        : [];

    const meta = obj.meta && typeof obj.meta === 'object' ? {
        patQuality: Number.isFinite(Number(obj.meta.patQuality)) ? Math.round(Number(obj.meta.patQuality)) : null,
        uTouches: Number.isFinite(Number(obj.meta.uTouches)) ? Math.round(Number(obj.meta.uTouches)) : null,
        lTouches: Number.isFinite(Number(obj.meta.lTouches)) ? Math.round(Number(obj.meta.lTouches)) : null,
        isBreakout: Boolean(obj.meta.isBreakout),
        candleVolRatio: Number.isFinite(Number(obj.meta.candleVolRatio)) ? Number(Number(obj.meta.candleVolRatio).toFixed(1)) : null,
        rr1: Number.isFinite(Number(obj.meta.rr1)) ? Number(Number(obj.meta.rr1).toFixed(2)) : null,
        rr2: Number.isFinite(Number(obj.meta.rr2)) ? Number(Number(obj.meta.rr2).toFixed(2)) : null,
        entryLabel: typeof obj.meta.entryLabel === 'string' ? obj.meta.entryLabel.slice(0, 32) : 'Giriş'
    } : {};

    const buildStr = candlesSlice => JSON.stringify({
        isLog: Boolean(obj.isLog),
        candles: candlesSlice,
        lines: cleanLines,
        breakoutIdx: Number.isFinite(Number(obj.breakoutIdx)) ? Math.round(Number(obj.breakoutIdx)) : null,
        meta
    });

    let serialized = buildStr(cleanCandles.slice(-85));
    if (utf8ByteLength(serialized) > MAX_SNAPSHOT_JSON_LEN) {
        serialized = buildStr(cleanCandles.slice(-45));
    }
    return utf8ByteLength(serialized) <= MAX_SNAPSHOT_JSON_LEN ? serialized : null;
}

export function parseSnapshotJson(rawStr) {
    if (typeof rawStr !== 'string' || !rawStr || rawStr.length > 16384) return null;
    try {
        const obj = JSON.parse(rawStr);
        if (!obj || typeof obj !== 'object' || !Array.isArray(obj.candles) || obj.candles.length < 5) {
            return null;
        }
        return obj;
    } catch (e) {
        return null;
    }
}

export function sanitizeJournalPayload(raw, uid) {
    if (!raw || typeof raw !== 'object') return null;
    const ownerId = String(uid || raw.ownerId || '').trim().slice(0, 128);
    const id = sanitizeSignalId(raw.id);
    const symbol = sanitizeSymbol(raw.symbol);
    if (!ownerId || !ID_REGEX.test(ownerId) || !id || !symbol) return null;

    const entry = Number(raw.entry);
    const sl = Number(raw.sl);
    const tp1 = Number(raw.tp1);
    const tp2 = Number(raw.tp2);
    const lastPrice = Number(raw.lastPrice);
    if (![entry, sl, tp1, tp2, lastPrice].every(n => Number.isFinite(n) && n > 0)) {
        return null;
    }

    const tf = VALID_TFS.includes(raw.tf) ? raw.tf : '1d';
    const dir = VALID_DIRS.includes(raw.dir) ? raw.dir : 'bull';
    const status = VALID_STATUSES.includes(raw.status) ? raw.status : 'OPEN';
    const patName = (String(raw.patName || 'Formasyon').trim() || 'Formasyon').slice(0, 100);
    const candleName = (String(raw.candleName || 'Mum Teyidi Yok').trim() || 'Mum Teyidi Yok').slice(0, 100);
    const score = Number(clampNum(raw.score, 0, 100, 0).toFixed(2));
    const qty = raw.qty === null || raw.qty === undefined
        ? null
        : (Number.isFinite(Number(raw.qty)) && Number(raw.qty) >= 0 ? Number(raw.qty) : null);
    const riskAmount = raw.riskAmount === null || raw.riskAmount === undefined
        ? null
        : (Number.isFinite(Number(raw.riskAmount)) && Number(raw.riskAmount) >= 0 ? Number(raw.riskAmount) : null);
    const hitTp1 = Boolean(raw.hitTp1 || status === 'TP1' || status === 'TP2');
    const liveR = Number(clampNum(raw.liveR, -100, 1000, 0).toFixed(4));
    const realizedR = raw.realizedR === null || raw.realizedR === undefined
        ? null
        : Number(clampNum(raw.realizedR, -100, 1000, 0).toFixed(4));
    const createdAtMs = Number.isFinite(Number(raw.createdAtMs || raw.createdAt)) && Number(raw.createdAtMs || raw.createdAt) > 0
        ? Math.floor(Number(raw.createdAtMs || raw.createdAt))
        : Date.now();

    const payload = {
        id,
        ownerId,
        symbol,
        tf,
        dir,
        patName,
        candleName,
        score,
        entry,
        sl,
        tp1,
        tp2,
        qty,
        riskAmount,
        status,
        hitTp1,
        lastPrice,
        liveR,
        realizedR,
        createdAtMs
    };

    const snapStr = sanitizeSnapshotJson(raw.snapshotJson || raw.snapshot);
    if (snapStr) {
        payload.snapshotJson = snapStr;
    }

    const coachMetaStr = sanitizeCoachMetaJson(raw);
    if (coachMetaStr) {
        payload.coachMetaJson = coachMetaStr;
    }

    return payload;
}

export function sanitizeCoachMetaJson(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.coachMetaJson === 'string' && raw.coachMetaJson.length <= 2048) {
        try {
            const p = JSON.parse(raw.coachMetaJson);
            if (p && typeof p === 'object') return JSON.stringify(p).slice(0, 2048);
        } catch (e) {}
    }
    const meta = {};
    if (typeof raw.hasBreakout === 'boolean') meta.hasBreakout = raw.hasBreakout;
    if (typeof raw.retestConfirmed === 'boolean') meta.retestConfirmed = raw.retestConfirmed;
    if (typeof raw.entryStatusCode === 'string' && raw.entryStatusCode) meta.entryStatusCode = raw.entryStatusCode.slice(0, 32);
    if (typeof raw.forecastGrade === 'string' && raw.forecastGrade) meta.forecastGrade = raw.forecastGrade.slice(0, 4);
    if (typeof raw.forecastAligned === 'boolean') meta.forecastAligned = raw.forecastAligned;
    if (typeof raw.forecastConflict === 'boolean') meta.forecastConflict = raw.forecastConflict;
    if (typeof raw.marketBucket === 'string' && raw.marketBucket) meta.marketBucket = raw.marketBucket.slice(0, 48);
    if (raw.pendingTrigger === true) meta.pendingTrigger = true;
    // Takibin başladığı mum ve o andaki yüksek/düşük (G3: başlangıç mumunda yalnız sonraki genişleme sayılır)
    if (['trackBarTime', 'trackBarHigh', 'trackBarLow'].every(k => Number.isFinite(Number(raw[k])) && raw[k] !== null && raw[k] !== '')) {
        meta.trackBarTime = Number(raw.trackBarTime);
        meta.trackBarHigh = Number(raw.trackBarHigh);
        meta.trackBarLow = Number(raw.trackBarLow);
    }
    if (!Object.keys(meta).length) return null;
    const str = JSON.stringify(meta);
    return str.length <= 2048 ? str : null;
}

export function parseCoachMetaJson(rawStr) {
    if (typeof rawStr !== 'string' || !rawStr || rawStr.length > 2048) return null;
    try {
        const obj = JSON.parse(rawStr);
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
    } catch (e) {
        return null;
    }
}

export function cloudDocToLocalJournal(docData) {
    if (!docData || typeof docData !== 'object') return null;
    const createdAtMs = Number.isFinite(Number(docData.createdAtMs)) && Number(docData.createdAtMs) > 0
        ? Number(docData.createdAtMs)
        : Date.now();
    const out = {
        id: docData.id,
        symbol: docData.symbol,
        tf: docData.tf,
        dir: docData.dir,
        patName: docData.patName,
        candleName: docData.candleName,
        score: docData.score,
        entry: docData.entry,
        sl: docData.sl,
        tp1: docData.tp1,
        tp2: docData.tp2,
        qty: docData.qty ?? null,
        riskAmount: docData.riskAmount ?? null,
        status: docData.status,
        hitTp1: Boolean(docData.hitTp1),
        lastPrice: docData.lastPrice,
        liveR: Number.isFinite(Number(docData.liveR)) ? Number(docData.liveR) : 0,
        realizedR: docData.realizedR === null || docData.realizedR === undefined ? null : Number(docData.realizedR),
        createdAt: createdAtMs
    };
    const parsedSnap = parseSnapshotJson(docData.snapshotJson);
    if (parsedSnap) {
        out.snapshot = parsedSnap;
    }
    const coachMeta = parseCoachMetaJson(docData.coachMetaJson);
    if (coachMeta) {
        Object.assign(out, coachMeta);
    }
    return out;
}

export function buildJournalUpdatePatch(prevEntry, nextEntry) {
    if (!prevEntry || !nextEntry) return null;
    // Terminal state lock: once TP2/SL/CLOSED, never emit an update
    if (TERMINAL_STATUSES.has(prevEntry.status)) return null;

    const nextStatus = VALID_STATUSES.includes(nextEntry.status) ? nextEntry.status : prevEntry.status;
    // Prevent TP1 -> OPEN regression
    if (prevEntry.status === 'TP1' && nextStatus === 'OPEN') return null;
    // Dolmuş emir tekrar "bekliyor"a dönemez; İPTAL yalnız bekleyen kayıttan gelir
    if (prevEntry.status !== 'PENDING' && nextStatus === 'PENDING') return null;
    if (nextStatus === 'CANCELLED' && prevEntry.status !== 'PENDING') return null;

    const nextHitTp1 = Boolean(prevEntry.hitTp1 || nextEntry.hitTp1 || nextStatus === 'TP1' || nextStatus === 'TP2');
    const nextLastPrice = Number(nextEntry.lastPrice);
    if (!Number.isFinite(nextLastPrice) || nextLastPrice <= 0) return null;

    const nextLiveR = Number(clampNum(nextEntry.liveR, -100, 1000, prevEntry.liveR || 0).toFixed(4));
    const nextRealizedR = nextEntry.realizedR === null || nextEntry.realizedR === undefined
        ? null
        : Number(clampNum(nextEntry.realizedR, -100, 1000, 0).toFixed(4));

    const prevLastPrice = Number(prevEntry.lastPrice);
    const prevLiveR = Number(clampNum(prevEntry.liveR, -100, 1000, 0).toFixed(4));
    const prevRealizedR = prevEntry.realizedR === null || prevEntry.realizedR === undefined
        ? null
        : Number(clampNum(prevEntry.realizedR, -100, 1000, 0).toFixed(4));

    // Skip no-op write if status, hitTp1, realizedR, liveR, and price didn't meaningfully change
    const priceRelDiff = prevLastPrice > 0 ? Math.abs(nextLastPrice - prevLastPrice) / prevLastPrice : 1;
    const changed =
        nextStatus !== prevEntry.status ||
        nextHitTp1 !== Boolean(prevEntry.hitTp1) ||
        nextRealizedR !== prevRealizedR ||
        Math.abs(nextLiveR - prevLiveR) >= 0.01 ||
        priceRelDiff >= 0.0005;

    if (!changed) return null;

    return {
        status: nextStatus,
        hitTp1: nextHitTp1,
        lastPrice: nextLastPrice,
        liveR: nextLiveR,
        realizedR: nextRealizedR
    };
}

export function mergeJournalLists(localList, cloudList, maxItems = MAX_JOURNAL_ITEMS, opts = {}) {
    const authoritativeCloud = Boolean(opts && opts.authoritativeCloud);
    const lastCloudSyncAt = Number(opts && opts.lastCloudSyncAt) || 0;
    // Buluta yazılamamış (yüklenmeyi bekleyen) kayıtlar: "başka cihazda silinmiş" sayılmaz
    const pendingIds = new Set(
        (Array.isArray(opts && opts.pendingUploadIds) ? opts.pendingUploadIds : [])
            .map(id => sanitizeSignalId(id))
            .filter(Boolean)
    );

    const byId = new Map();
    const cloudIds = new Set();

    for (const item of (Array.isArray(cloudList) ? cloudList : [])) {
        if (!item || !item.id) continue;
        const cleanId = sanitizeSignalId(item.id);
        if (!cleanId) continue;
        cloudIds.add(cleanId);
        byId.set(cleanId, { ...item, id: cleanId });
    }

    const localOnlyToUpload = [];
    const localAheadToUpdate = [];
    for (const item of (Array.isArray(localList) ? localList : [])) {
        if (!item || !item.id) continue;
        const cleanId = sanitizeSignalId(item.id);
        if (!cleanId) continue;
        const normalized = { ...item, id: cleanId };
        if (!cloudIds.has(cleanId)) {
            if (authoritativeCloud) {
                // Bu cihaz daha önce bulutla eşitlendiyse bulutta olmayan eski kayıtlar
                // başka bir cihazda SİLİNMİŞTİR — asla diriltme! Yalnızca son eşitlemeden
                // SONRA çevrimdışı eklenmiş gerçek yeni kayıtları yükle.
                const createdMs = Number(normalized.createdAt || normalized.createdAtMs || 0);
                if (pendingIds.has(cleanId) || (lastCloudSyncAt > 0 && createdMs > lastCloudSyncAt)) {
                    byId.set(cleanId, normalized);
                    localOnlyToUpload.push(normalized);
                }
            } else {
                byId.set(cleanId, normalized);
                localOnlyToUpload.push(normalized);
            }
        } else {
            const existing = byId.get(cleanId);
            const locRank = STATUS_RANK[normalized.status] ?? 0;
            const cldRank = STATUS_RANK[existing.status] ?? 0;
            if (locRank > cldRank) {
                byId.set(cleanId, normalized);
                localAheadToUpdate.push({ prev: existing, next: normalized });
            }
        }
    }

    const merged = selectJournalWithinMax([...byId.values()]
        .sort((a, b) => Number(b.createdAt || b.createdAtMs || 0) - Number(a.createdAt || a.createdAtMs || 0)), maxItems);

    const keptIds = new Set(merged.map(x => x.id));
    return {
        merged,
        localOnlyToUpload: localOnlyToUpload.filter(x => keptIds.has(x.id)),
        localAheadToUpdate: localAheadToUpdate.filter(x => keptIds.has(x.next.id)),
        // Sınırın (maxItems) dışında kalan eski bulut kayıtları: hiçbir cihazda görünmezler,
        // bulutta birikmeleri okuma maliyetini büyütür; çağıran taraf bunları buluttan siler.
        cloudOverflowToDelete: [...cloudIds].filter(id => !keptIds.has(id))
    };
}

/**
 * Canlı günlük dinleyicisi bulut listesini uygularken, buluta henüz yazılamamış (bekleyen)
 * yerel kayıtları korur. Bulutta görünen bekleyen kimlikler `confirmedIds` ile döner.
 */
export function mergePendingLocalJournal(cloudList, localList, pendingUploadIds = [], maxItems = MAX_JOURNAL_ITEMS) {
    const cloudArr = Array.isArray(cloudList) ? cloudList.filter(x => x && x.id) : [];
    const cloudIds = new Set(cloudArr.map(x => String(x.id)));
    const pending = new Set((Array.isArray(pendingUploadIds) ? pendingUploadIds : []).map(String));
    const confirmedIds = [...pending].filter(id => cloudIds.has(id));
    const extras = (Array.isArray(localList) ? localList : [])
        .filter(x => x && x.id && pending.has(String(x.id)) && !cloudIds.has(String(x.id)));
    const list = selectJournalWithinMax([...cloudArr, ...extras]
        .sort((a, b) => Number(b.createdAt || b.createdAtMs || 0) - Number(a.createdAt || a.createdAtMs || 0)), maxItems);
    return { list, confirmedIds };
}

/**
 * Yerel günlüğü (en yeni başta) maxItems'a kırpar ve düşen kayıtların kimliklerini döndürür;
 * düşen kayıtlar buluttan da silinmelidir (aksi hâlde bulut sınırsız büyür).
 */
export function trimJournalToMax(list, maxItems = MAX_JOURNAL_ITEMS) {
    const arr = Array.isArray(list) ? list : [];
    if (arr.length <= maxItems) return { kept: arr, droppedIds: [] };
    const kept = selectJournalWithinMax(arr, maxItems);
    const keptSet = new Set(kept);
    return {
        kept,
        droppedIds: arr.filter(x => !keptSet.has(x)).map(x => x && x.id).filter(Boolean).map(String)
    };
}

/**
 * Sınır aşılınca hangi kayıtlar kalır (G4): izlenen (PENDING/OPEN/TP1) kayıtlar önce korunur, kalan yer en
 * yeni kapanmış kayıtlarla doldurulur. Girdi sırası (en yeni başta) korunur.
 */
export function selectJournalWithinMax(list, maxItems = MAX_JOURNAL_ITEMS) {
    const arr = (Array.isArray(list) ? list : []).filter(Boolean);
    if (arr.length <= maxItems) return arr;
    const active = arr.filter(x => !TERMINAL_STATUSES.has(x.status));
    const keep = new Set(active.slice(0, maxItems));
    for (const x of arr) {
        if (keep.size >= maxItems) break;
        keep.add(x);
    }
    return arr.filter(x => keep.has(x));
}

/**
 * Sınırdan düşen kapanmış kayıtların sonuçlarını arşiv özetine ekler (G4): böylece isabet ve net R
 * istatistiği eski kayıtlar silinince değişmez. Aynı kimlik iki kez sayılmaz. İptal ve açık kayıtlar sayılmaz.
 */
export function archiveDroppedJournal(prevArchive, droppedItems) {
    const prev = prevArchive && typeof prevArchive === 'object' ? prevArchive : {};
    const out = {
        wins: Number(prev.wins) || 0,
        losses: Number(prev.losses) || 0,
        netR: Number(prev.netR) || 0,
        ids: Array.isArray(prev.ids) ? prev.ids.map(String) : []
    };
    const seen = new Set(out.ids);
    for (const e of (Array.isArray(droppedItems) ? droppedItems : [])) {
        if (!e || !e.id || seen.has(String(e.id))) continue;
        const r = Number(e.realizedR);
        const isWin = e.status === 'TP2' || (e.status === 'CLOSED' && r > 0);
        const isLoss = e.status === 'SL' || (e.status === 'CLOSED' && !(r > 0));
        if (!isWin && !isLoss) continue;
        if (isWin) out.wins++;
        else out.losses++;
        out.netR += Number.isFinite(r) ? r : (e.status === 'SL' ? -1 : 0);
        seen.add(String(e.id));
        out.ids.push(String(e.id));
    }
    out.netR = Number(out.netR.toFixed(4));
    if (out.ids.length > 2000) out.ids = out.ids.slice(-2000);
    return out;
}

const SETTINGS_OBJECT_FIELDS = new Set(['opts', 'radarPrefs', 'portfolioBtCfg']);

/**
 * Ayarlar için alan bazında üç yönlü seçim (S4). `base` = bu cihazın son eşitlediği bulut ayarları.
 * Yerelde tabana göre değişen alan yerelden, değişmeyen alan buluttan alınır; nesne alanlarında
 * (opts, radarPrefs, portfolioBtCfg) aynı kural anahtar bazında, favorilerde ekleme/silme bazında uygulanır.
 * Dönen nesne "etkin bulut" gibi davranır; temizleme mergeSettingsWithCloud içinde yapılır.
 */
function threeWaySettingsSource(baseSettings, localSettings, cloudSettings) {
    const b = JSON.parse(settingsFingerprint(baseSettings));
    const l = JSON.parse(settingsFingerprint(localSettings));
    const c = JSON.parse(settingsFingerprint(cloudSettings));
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    const out = { ...cloudSettings };
    for (const field of Object.keys(c)) {
        if (field === 'favorites') {
            const baseSet = new Set(b.favorites);
            const localSet = new Set(l.favorites);
            const kept = c.favorites.filter(sym => !(baseSet.has(sym) && !localSet.has(sym)));
            const added = l.favorites.filter(sym => !baseSet.has(sym) && !kept.includes(sym));
            out.favorites = [...kept, ...added];
        } else if (SETTINGS_OBJECT_FIELDS.has(field)) {
            const merged = { ...c[field] };
            for (const k of Object.keys(l[field] || {})) {
                if (!same((l[field] || {})[k], (b[field] || {})[k])) merged[k] = l[field][k];
            }
            out[field] = merged;
        } else if (!same(l[field], b[field])) {
            out[field] = l[field];
        }
    }
    return out;
}

export function mergeSettingsWithCloud(localSettings, cloudSettings, baseSettings = null) {
    if (cloudSettings && baseSettings && typeof baseSettings === 'object') {
        const effective = threeWaySettingsSource(baseSettings, localSettings || {}, cloudSettings);
        const res = mergeSettingsWithCloud(localSettings, effective, null);
        return {
            ...res,
            shouldPatchCloud: settingsFingerprint(res.resolved) !== settingsFingerprint(cloudSettings)
        };
    }
    if (!cloudSettings) {
        return {
            resolved: localSettings,
            shouldUploadInitial: true,
            shouldPatchCloud: false
        };
    }
    const resolved = {
        favorites: Array.isArray(cloudSettings.favorites)
            ? sanitizeFavorites(cloudSettings.favorites)
            : sanitizeFavorites(localSettings.favorites),
        workerUrl: sanitizeWorkerUrl(cloudSettings.workerUrl) || sanitizeWorkerUrl(localSettings.workerUrl),
        scaleMode: cloudSettings.scaleMode === 'lin' ? 'lin' : 'log',
        riskEquity: clampNum(cloudSettings.riskEquity, 1, 1000000000, localSettings.riskEquity || 10000),
        riskPct: Number(clampNum(cloudSettings.riskPct, 0.1, 25, localSettings.riskPct || 1).toFixed(2)),
        pivotN: clampInt(cloudSettings.pivotN, 3, 10, localSettings.pivotN || 5),
        rsiPeriod: clampInt(cloudSettings.rsiPeriod, 5, 30, localSettings.rsiPeriod || 14),
        opts: sanitizeOpts({ ...(localSettings.opts || {}), ...(cloudSettings.opts || {}) }),
        portfolioProfile: cloudSettings.portfolioProfile !== undefined && cloudSettings.portfolioProfile !== null
            ? sanitizePortfolioProfile(cloudSettings.portfolioProfile)
            : sanitizePortfolioProfile(localSettings.portfolioProfile),
        hybridExit4h: typeof cloudSettings.hybridExit4h === 'boolean'
            ? cloudSettings.hybridExit4h
            : sanitizeHybridExit4h(localSettings.hybridExit4h),
        riskSizingMode: cloudSettings.riskSizingMode !== undefined && cloudSettings.riskSizingMode !== null
            ? sanitizeRiskSizingMode(cloudSettings.riskSizingMode)
            : sanitizeRiskSizingMode(localSettings.riskSizingMode),
        forecastHorizon: cloudSettings.forecastHorizon !== undefined && cloudSettings.forecastHorizon !== null
            ? sanitizeForecastHorizon(cloudSettings.forecastHorizon)
            : sanitizeForecastHorizon(localSettings.forecastHorizon),
        radarPrefs: sanitizeRadarPrefs({
            ...(localSettings.radarPrefs && typeof localSettings.radarPrefs === 'object' ? localSettings.radarPrefs : {}),
            ...(cloudSettings.radarPrefs && typeof cloudSettings.radarPrefs === 'object' ? cloudSettings.radarPrefs : {})
        }),
        portfolioBtCfg: sanitizePortfolioBtCfg({
            ...(localSettings.portfolioBtCfg && typeof localSettings.portfolioBtCfg === 'object' ? localSettings.portfolioBtCfg : {}),
            ...(cloudSettings.portfolioBtCfg && typeof cloudSettings.portfolioBtCfg === 'object' ? cloudSettings.portfolioBtCfg : {})
        })
    };
    const shouldPatchCloud = settingsFingerprint(resolved) !== settingsFingerprint(cloudSettings);
    return {
        resolved,
        shouldUploadInitial: false,
        shouldPatchCloud
    };
}

// =====================================================================
// ÖZ-DENETİM DEFTERİ & GRAFİK ÇİZİMLERİ BULUT EŞİTLEME YARDIMCILARI
// =====================================================================
export const MAX_CLOUD_AUDIT_ITEMS = 350;
export const MAX_APPDATA_JSON_LEN = 650000;

const AUDIT_STATUS_RANK = {
    OPEN: 0,
    TP1_OPEN: 1,
    EXPIRED: 2,
    SL: 3,
    TP1_BE: 3,
    TP2: 4
};

const MAX_CLOUD_SHADOW_AUDIT_ITEMS = 150;

function trimAuditByPrimaryQuota(records, maxItems = MAX_CLOUD_AUDIT_ITEMS) {
    const primary = [];
    const shadow = [];
    for (const r of records) {
        if (!r) continue;
        if (r.isShadow) shadow.push(r);
        else primary.push(r);
    }
    const keptPrimary = primary.slice(0, maxItems);
    const remainingCap = Math.max(0, maxItems - keptPrimary.length);
    const keptShadow = shadow.slice(0, Math.min(MAX_CLOUD_SHADOW_AUDIT_ITEMS, remainingCap));
    return [...keptPrimary, ...keptShadow]
        .sort((a, b) => (Number(b.recordedAt) || 0) - (Number(a.recordedAt) || 0));
}

function pickBetterAudit(a, b) {
    if (!a) return b;
    if (!b) return a;
    const mergeCommittee = (winner, other) => {
        if (!winner.committee && other.committee) return { ...winner, committee: other.committee };
        if (winner.committee && other.committee) {
            const ta = Number(winner.committee.evaluatedAt) || 0;
            const tb = Number(other.committee.evaluatedAt) || 0;
            if (tb > ta) return { ...winner, committee: other.committee };
        }
        return winner;
    };
    const ra = AUDIT_STATUS_RANK[a.status] ?? 0;
    const rb = AUDIT_STATUS_RANK[b.status] ?? 0;
    if (rb !== ra) return rb > ra ? mergeCommittee(b, a) : mergeCommittee(a, b);
    const fa = a.forecastEvaluated ? 1 : 0;
    const fb = b.forecastEvaluated ? 1 : 0;
    if (fb !== fa) return fb > fa ? mergeCommittee(b, a) : mergeCommittee(a, b);
    const ba = Number(a.barsElapsed) || 0;
    const bb = Number(b.barsElapsed) || 0;
    if (bb !== ba) return bb > ba ? mergeCommittee(b, a) : mergeCommittee(a, b);
    return (Number(b.lastVerifiedAt) || 0) >= (Number(a.lastVerifiedAt) || 0)
        ? mergeCommittee(b, a)
        : mergeCommittee(a, b);
}

export function mergeAuditLists(localRecords = [], cloudRecords = [], maxItems = MAX_CLOUD_AUDIT_ITEMS) {
    const byId = new Map();
    const pickBetter = pickBetterAudit;

    for (const r of (Array.isArray(cloudRecords) ? cloudRecords : [])) {
        if (!r || !r.id || !r.symbol) continue;
        byId.set(String(r.id), r);
    }
    for (const r of (Array.isArray(localRecords) ? localRecords : [])) {
        if (!r || !r.id || !r.symbol) continue;
        const k = String(r.id);
        byId.set(k, pickBetter(byId.get(k), r));
    }

    const sortedAll = Array.from(byId.values())
        .sort((a, b) => (Number(b.recordedAt) || 0) - (Number(a.recordedAt) || 0));
    return trimAuditByPrimaryQuota(sortedAll, maxItems);
}

/**
 * Öz-denetim defteri için üç yönlü birleştirme. `base` = bu cihazın son eşitlediği bulut durumu.
 * - Yerelde eklenen (tabanda yok) kayıtlar eklenir; yerelde silinen (tabanda var, yerelde yok) silinir.
 * - Uzakta eklenenler korunur; uzakta silinenler (tabanda var, uzakta yok) yeniden eklenmez.
 * - İki tarafta da olan kayıtta ilerlemiş durum kazanır.
 * Taban yoksa (ilk eşitleme) silme varsayılmaz: düz birleşim yapılır.
 */
export function threeWayMergeAudit(base, local, remote, maxItems = MAX_CLOUD_AUDIT_ITEMS) {
    const valid = arr => (Array.isArray(arr) ? arr : []).filter(r => r && r.id && r.symbol);
    if (!Array.isArray(base)) return mergeAuditLists(local, remote, maxItems);
    const baseIds = new Set(valid(base).map(r => String(r.id)));
    const localById = new Map(valid(local).map(r => [String(r.id), r]));
    const out = new Map();
    for (const r of valid(remote)) {
        const k = String(r.id);
        if (baseIds.has(k) && !localById.has(k)) continue; // bu cihazda silindi
        out.set(k, localById.has(k) ? pickBetterAudit(r, localById.get(k)) : r);
    }
    for (const [k, r] of localById) {
        if (out.has(k)) continue;
        if (baseIds.has(k)) continue; // uzakta silindi
        out.set(k, r); // bu cihazda eklendi
    }
    const sorted = [...out.values()].sort((a, b) => (Number(b.recordedAt) || 0) - (Number(a.recordedAt) || 0));
    return trimAuditByPrimaryQuota(sorted, maxItems);
}

export function sanitizeAuditCloudPayload(records = [], uid, patternReportStore = null) {
    const ownerId = String(uid || '').trim().slice(0, 128);
    if (!ownerId || !ID_REGEX.test(ownerId)) return null;
    const valid = (Array.isArray(records) ? records : [])
        .filter(r => r && r.id && r.symbol && Number.isFinite(Number(r.entry)));
    let slice = trimAuditByPrimaryQuota(valid, MAX_CLOUD_AUDIT_ITEMS);

    const hasPatternReport = Boolean(
        patternReportStore &&
        typeof patternReportStore === 'object' &&
        patternReportStore.byTf &&
        Object.values(patternReportStore.byTf).some(tf => tf && tf.symbols && Object.keys(tf.symbols).length > 0)
    );

    const pack = (arr) => hasPatternReport
        ? JSON.stringify({ v: 2, records: arr, patternReport: patternReportStore })
        : JSON.stringify(arr);

    let payloadJson = pack(slice);
    // Boyut sınırını aşarsa önce gölge (55–69) kayıtları düşür, gerçek 70+ kayıtları koru
    if (payloadJson.length > MAX_APPDATA_JSON_LEN && slice.some(r => r.isShadow)) {
        slice = slice.filter(r => !r.isShadow);
        payloadJson = pack(slice);
    }
    while (payloadJson.length > MAX_APPDATA_JSON_LEN && slice.length > 10) {
        slice = slice.slice(0, Math.floor(slice.length * 0.8));
        payloadJson = pack(slice);
    }
    if (payloadJson.length > MAX_APPDATA_JSON_LEN) return null;
    return {
        ownerId,
        docKey: 'self_audit',
        payloadJson,
        itemCount: Math.min(1000, slice.length)
    };
}

export function parseAuditCloudPayload(docData) {
    if (!docData || typeof docData.payloadJson !== 'string') return [];
    try {
        const parsed = JSON.parse(docData.payloadJson);
        const arr = Array.isArray(parsed)
            ? parsed
            : (parsed && typeof parsed === 'object' && Array.isArray(parsed.records) ? parsed.records : []);
        return arr.filter(r => r && r.id && r.symbol);
    } catch (e) {
        return [];
    }
}

export function parsePatternReportCloudPayload(docData) {
    if (!docData || typeof docData.payloadJson !== 'string') return null;
    try {
        const parsed = JSON.parse(docData.payloadJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.patternReport && typeof parsed.patternReport === 'object') {
            return parsed.patternReport;
        }
        return null;
    } catch (e) {
        return null;
    }
}

export function auditFingerprint(records = [], patternReportFp = '') {
    const recPart = (!Array.isArray(records) || !records.length)
        ? '0'
        : `${records.length}:${records.map(r => `${r.id}|${r.status}|${r.barsElapsed || 0}|${r.forecastEvaluated ? 1 : 0}`).join(',')}`;
    const prPart = (patternReportFp && patternReportFp !== 'empty') ? `#pr:${patternReportFp}` : '';
    return `${recPart}${prPart}`;
}

export function mergeDrawingsMaps(localMap = {}, cloudMap = {}) {
    const out = {};
    const cMap = cloudMap && typeof cloudMap === 'object' ? cloudMap : {};
    const lMap = localMap && typeof localMap === 'object' ? localMap : {};
    const syms = new Set([...Object.keys(cMap), ...Object.keys(lMap)]);
    for (const rawSym of syms) {
        const sym = sanitizeSymbol(rawSym);
        if (!sym) continue;
        const cArr = Array.isArray(cMap[rawSym]) ? cMap[rawSym] : [];
        const lArr = Array.isArray(lMap[rawSym]) ? lMap[rawSym] : [];
        if (!cArr.length && !lArr.length) continue;
        // Çizimleri id veya geometrik imza üzerinden çakışmasız birleştir
        const byKey = new Map();
        const keyOf = d => d && d.id ? String(d.id) : JSON.stringify(d);
        for (const d of cArr) { if (d && typeof d === 'object') byKey.set(keyOf(d), d); }
        for (const d of lArr) { if (d && typeof d === 'object') byKey.set(keyOf(d), d); }
        const combined = Array.from(byKey.values()).slice(-60);
        if (combined.length) out[sym] = combined;
    }
    return out;
}

/**
 * Grafik çizimleri için üç yönlü birleştirme (sembol bazında, çizim kimliği / imzası üzerinden).
 * Kurallar `threeWayMergeAudit` ile aynı; aynı çizim iki tarafta da varsa ve bu cihazda tabana göre
 * değiştiyse yerel sürüm, değilse uzak sürüm kullanılır. Taban yoksa düz birleşim yapılır.
 */
export function threeWayMergeDrawings(base, local, remote) {
    if (!base || typeof base !== 'object') return mergeDrawingsMaps(local, remote);
    const keyOf = d => (d && d.id ? String(d.id) : JSON.stringify(d));
    const asMap = (obj) => {
        const m = new Map();
        const src = obj && typeof obj === 'object' ? obj : {};
        for (const [rawSym, arr] of Object.entries(src)) {
            const sym = sanitizeSymbol(rawSym);
            if (!sym || !Array.isArray(arr)) continue;
            const inner = m.get(sym) || new Map();
            for (const d of arr) if (d && typeof d === 'object') inner.set(keyOf(d), d);
            m.set(sym, inner);
        }
        return m;
    };
    const bMap = asMap(base);
    const lMap = asMap(local);
    const rMap = asMap(remote);
    const out = {};
    const syms = new Set([...bMap.keys(), ...lMap.keys(), ...rMap.keys()]);
    for (const sym of syms) {
        const b = bMap.get(sym) || new Map();
        const l = lMap.get(sym) || new Map();
        const r = rMap.get(sym) || new Map();
        const result = [];
        for (const [k, d] of r) {
            if (b.has(k) && !l.has(k)) continue; // bu cihazda silindi
            if (l.has(k)) {
                const changedLocally = !b.has(k) || JSON.stringify(b.get(k)) !== JSON.stringify(l.get(k));
                result.push(changedLocally ? l.get(k) : d);
            } else {
                result.push(d);
            }
        }
        for (const [k, d] of l) {
            if (r.has(k) || b.has(k)) continue; // zaten eklendi ya da uzakta silindi
            result.push(d);
        }
        const trimmed = result.slice(-60);
        if (trimmed.length) out[sym] = trimmed;
    }
    return out;
}

export function sanitizeDrawingsCloudPayload(drawingsMap = {}, uid) {
    const ownerId = String(uid || '').trim().slice(0, 128);
    if (!ownerId || !ID_REGEX.test(ownerId)) return null;
    const clean = {};
    let totalCount = 0;
    const entries = Object.entries(drawingsMap && typeof drawingsMap === 'object' ? drawingsMap : {}).slice(0, 120);
    for (const [rawSym, arr] of entries) {
        const sym = sanitizeSymbol(rawSym);
        if (!sym || !Array.isArray(arr) || !arr.length) continue;
        const items = arr.filter(d => d && typeof d === 'object' && d.type).slice(-40);
        if (items.length) {
            clean[sym] = items;
            totalCount += items.length;
        }
    }
    const payloadJson = JSON.stringify(clean);
    if (payloadJson.length > MAX_APPDATA_JSON_LEN) return null;
    return {
        ownerId,
        docKey: 'drawings',
        payloadJson,
        itemCount: Math.min(1000, totalCount)
    };
}

export function parseDrawingsCloudPayload(docData) {
    if (!docData || typeof docData.payloadJson !== 'string') return {};
    try {
        const obj = JSON.parse(docData.payloadJson);
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    } catch (e) {
        return {};
    }
}

export function drawingsFingerprint(drawingsMap = {}) {
    if (!drawingsMap || typeof drawingsMap !== 'object') return '{}';
    const keys = Object.keys(drawingsMap).sort();
    return JSON.stringify(keys.map(k => [k, Array.isArray(drawingsMap[k]) ? drawingsMap[k] : []]));
}
