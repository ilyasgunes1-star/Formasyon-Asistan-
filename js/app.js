// =====================================================================
// ANA UYGULAMA ORKESTRATÖRÜ (DURUM YÖNETİMİ, OLAYLAR, SESSİZ GÜNCELLEME, UI)
// =====================================================================

import {
    STORAGE_WORKER_KEY,
    DEFAULT_WORKER_URL,
    STORAGE_SCALE_KEY,
    STORAGE_FAV_KEY,
    STORAGE_RISK_KEY,
    STORAGE_JOURNAL_KEY,
    DEFAULT_FAVORITES,
    REFRESH_MS_CRYPTO,
    REFRESH_MS_YAHOO,
    TF_SECONDS,
    WORKER_CODE,
    resolveSource,
    getUpperTf,
    getBenchmarkSpec,
    fetchWithTimeout,
    fetchBars,
    fetchYahooBars,
    fetchMtfCached,
    fetchBenchmarkCached,
    fetchCryptoFearGreedCached,
    fetchBinanceFundingCached,
    fetchCryptoNewsCached,
    fetchWorkerNewsCached,
    fetchMacroSnapshotCached,
    resolveSymbolInfo,
    parseCsvText
} from './dataService.js?v=20261208b1';

import {
    classifyAsset,
    buildImpactReport
} from './impactEngine.js?v=20261208b1';

import {
    LOCAL_SYMBOLS,
    normTr,
    preloadBinanceCatalog,
    rankSuggestions,
    searchRemoteYahoo
} from './autocompleteService.js?v=20261208b1';

import {
    calcEMA,
    calcATR,
    calcADX,
    calcVolatilitySqueeze,
    calcVolumeProfileAndVWAP,
    analyzePocVwapAlignment,
    analyzeOBV,
    analyzeTrendTemplateAndVCP,
    analyzeMarketStructure,
    calcRelativeStrength,
    calcMarketChopProfile,
    calcSupertrend
} from './indicators.js?v=20261208b1';

import {
    evaluateCandidate,
    detectAutoPattern,
    detectCandleConfirm,
    evaluateCandleAlignment,
    calcSignalQualityModifiers,
    calcEmaStretch,
    calcRsiScoreAndConflict,
    applySignalSafetyCaps,
    applyForecastSafetyCap
} from './patternEngine.js?v=20261208b1';

import { analyzeRSI } from './rsiEngine.js?v=20261208b1';

import {
    analyzeMtf,
    analyzeBenchmark,
    buildTradePlan,
    runMiniBacktest,
    aggregateBatchBacktest,
    calcBacktestFeedback,
    calcPositionSizing,
    calcAdaptiveRiskSuggestion,
    evaluateJournalEntry,
    calcJournalSummary
} from './tradePlanAndBacktest.js?v=20261208b1';

import {
    loadLightweightChartsLib,
    createChartManager
} from './chartManager.js?v=20261208b1';

import { buildForecastReport } from './forecastEngine.js?v=20261208b1';

import { GLOSSARY_CATS, CONCEPTS } from './glossaryData.js?v=20261208b1';
import {
    DEFAULT_OPTS,
    sanitizePortfolioProfile,
    sanitizeHybridExit4h,
    sanitizeRiskSizingMode,
    sanitizeAiMode,
    sanitizeForecastHorizon,
    sanitizeRadarPrefs,
    sanitizePortfolioBtCfg
} from './cloudSyncUtils.js?v=20261208b1';
import {
    initCloudSync,
    signInWithGoogle,
    signOutCloud,
    isCloudSynced,
    scheduleSettingsSync,
    scheduleAuditSync,
    schedulePatternReportSync,
    scheduleDrawingsSync,
    syncJournalCreate,
    syncJournalUpdate,
    syncJournalDelete,
    syncJournalDeleteMany,
    forcePullSync,
    forcePushLocalToCloud
} from './cloudSync.js?v=20261208b1';

import {
    STORAGE_JOURNAL_SNAPS_KEY,
    buildSignalSnapshot,
    renderTrackedSignalCardHtml,
    renderExpandedSignalModalHtml
} from './journalCardRenderer.js?v=20261208b1';

import {
    RADAR_READY_MIN_SCORE,
    RADAR_CATEGORIES,
    getRadarUniverse,
    getRadarUniversesByCategory,
    getRadarUniverseSymbols,
    getRadarScanThrottle,
    isRadarItemActionable,
    isRadarItemDoubleConfirmed,
    isRadarItemWatchlist,
    calcRadarMarketPulse,
    resampleToUpperTf,
    filterAndSortRadarResults,
    buildRadarBatchChatPrompt
} from './radarUniverses.js?v=20261208b1';

import { runRadarPortfolioAgent } from './radarAgent.js?v=20261208b1';
import {
    getUniverseRegimeBenchmark,
    buildVixTimeline,
    buildVixTimelineWithEma20,
    buildBenchmarkRegimeTimeline,
    evaluateCurrentBenchmarkRegime,
    evaluateUsTripleRegime,
    evaluateFlexibleMacroShield,
    simulatePortfolioWalkForward,
    buildPortfolioSvgChart,
    formatPortfolioReportMarkdown
} from './portfolioBacktest.js?v=20261208b1';
import { buildOptionsContractPlan } from './optionsPlanner.js?v=20261208b1';
import {
    US_SECTOR_ETFS,
    rankUsSectors,
    getStockSectorBadgeInfo,
    computeSectorBreadthMap
} from './sectorRotation.js?v=20261208b1';
import {
    DEFAULT_LONG_ONLY,
    DEFAULT_PORTFOLIO_PROFILE,
    MIN_BREAKOUT_VOL_RATIO,
    normalizeLiveTimeframe,
    getTfStrategyRule,
    getProfileRiskPctForTf
} from './strategyConfig.js?v=20261208b1';
import {
    analyzeTradingHistory,
    getCoachEdgeHintForSetup,
    runTradeCoachAgent
} from './tradeCoachAgent.js?v=20261208b1';
import {
    STORAGE_AUDIT_KEY,
    buildAuditRecord,
    appendAuditRecordIfNew,
    attachCommitteeVerdictToAudit,
    verifyAuditRecordWithBars,
    computeSelfAuditReport,
    buildCommitteeReliabilityBrief,
    exportAuditJson,
    importAuditJson,
    exportAuditCsv,
    buildDeterministicAuditAdvice,
    runSelfAuditAdvisor
} from './selfAuditAgent.js?v=20261208b1';

import { createDrawingOverlay, STORAGE_DRAWINGS_PREFIX } from './chartDrawings.js?v=20261208b1';
import {
    STORAGE_AI_PROVIDER_KEY,
    buildAnalystContext,
    buildChatExportPrompt,
    fetchAiWorkerStatus,
    requestAiAnalysis
} from './aiAnalyst.js?v=20261208b1';
import {
    buildCommitteeContext,
    buildCommitteeChatExportPrompt,
    runAgentCommittee
} from './agentCommittee.js?v=20261208b1';
import {
    loadPatternReportStore,
    savePatternReportStore,
    ingestBatchBacktestIntoStore,
    lookupPatternReportCard,
    formatReportCardForCommittee
} from './patternReportCard.js?v=20261208b1';

const $ = id => document.getElementById(id);
const STORAGE_OPTS_KEY = 'fmt_opts_v1';
const STORAGE_SUPERTREND_OPT_KEY = 'ta_supertrend_opt';
let applyingRemoteState = false;
let cloudUiState = { status: 'signed_out', detail: 'Yerel mod', user: null, configAvailable: false };

// =====================================================================
// UYGULAMA DURUMU
// =====================================================================
const state = {
    symbol: 'NVDA',
    symbolInfo: null,
    timeframe: '1d',
    forecastHorizon: 10,
    radarPreset: 'ready',
    radarDirFilter: DEFAULT_LONG_ONLY ? 'bull' : 'all',
    radarSortBy: 'smart',
    portfolioProfile: DEFAULT_PORTFOLIO_PROFILE,
    hybridExit4h: false,
    flexibleMacroShield: null,
    sourceMode: 'yahoo',
    patternReportStore: loadPatternReportStore(),
    activePatternReportCard: null,
    activeSource: 'Worker / Yahoo',
    scaleMode: localStorage.getItem(STORAGE_SCALE_KEY) || 'log',
    mode: 'auto',
    pivotN: 5,
    rsiPeriod: 14,
    workerUrl: (localStorage.getItem(STORAGE_WORKER_KEY) || DEFAULT_WORKER_URL).trim(),
    favorites: [],
    binanceCatalog: [],
    bars: [],
    hasVolume: true,
    mtfData: null,
    benchData: null,
    benchBars: null,
    usTripleRegime: null,
    sectorReport: null,
    sectorCompassOpen: false,
    impactFeed: {
        loading: false,
        macroMap: {},
        fearGreed: null,
        fundingRate: null,
        newsData: null
    },
    impactTab: 'all',
    impactExpanded: false,
    manualPoints: [],
    analysis: null,
    loadSeq: 0,
    refreshTimer: null,
    countdownTimer: null,
    nextRefreshAt: 0,
    isSilentRefreshing: false,
    lastUpdatedTs: 0,
    acItems: [],
    acIndex: -1,
    acDebounce: null,
    acSeq: 0,
    glossaryCat: 'Tümü',
    charts: null,
    drawings: null,
    radarUniverse: 'nasdaq200',
    radarLastByCat: { favorites: 'favorites', us_core: 'nasdaq200', us_growth: 'us_thematic', us_etf: 'us_sectors' },
    radarResults: [],
    radarScanning: false,
    radarSeq: 0,
    radarAutoTimer: null,
    radarAlertedKeys: new Set(),
    radarBarsCache: new Map(),
    radarViewMode: 'live',
    radarAgentRunning: false,
    radarAgentSeq: 0,
    radarAgentSteps: [],
    radarAgentResult: null,
    batchBtEntries: [],
    batchBtBenchTimelines: {},
    batchBtVixTimeline: [],
    radarRegimeInfo: null,
    portfolioBtCfg: { exitMode: 'runner', maxConcurrent: 5, maxPerSector: 2, riskPct: 0.85, initialCapital: 10000, regimeGate: 'flexible', vixMax: 0, dirFilter: 'bull', minQuality: 0, minVolRatio: 1.2 },
    riskEquity: 1000,
    riskPct: 1,
    riskSizingMode: 'budget',
    riskScalingApplied: null,
    journal: [],
    journalViewMode: 'list',
    tradeCoachRunning: false,
    tradeCoachSeq: 0,
    tradeCoachSteps: [],
    tradeCoachResult: null,
    auditRecords: [],
    auditTab: 'summary',
    auditVerifying: false,
    auditAdvisorRunning: false,
    auditAdvisorResult: null,
    journalSnapshots: {},
    trackedFilter: 'all',
    expandedCardId: null,
    aiProvider: (() => {
        try {
            const p = localStorage.getItem(STORAGE_AI_PROVIDER_KEY);
            return ['auto', 'gemini', 'openai'].includes(p) ? p : 'auto';
        } catch (e) {
            return 'auto';
        }
    })(),
    aiLoading: false,
    aiMode: 'committee',
    aiProgressText: '',
    aiSeq: 0,
    aiCache: new Map(),
    committeeCache: new Map(),
    aiLastError: null
};

// =====================================================================
// BİÇİMLENDİRME & YARDIMCILAR
// =====================================================================
function fmtPrice(v) {
    if (!Number.isFinite(v)) return '-';
    const a = Math.abs(v);
    if (a >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (a >= 1) return v.toFixed(2);
    if (a >= 0.01) return v.toFixed(4);
    return v.toFixed(6);
}

function fmtVol(v) {
    if (!Number.isFinite(v) || v <= 0) return '-';
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
    return v.toFixed(0);
}

function fmtDate(sec, intraday) {
    if (!Number.isFinite(sec)) return '-';
    const d = new Date(sec * 1000);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yy = d.getFullYear();
    if (!intraday) return `${dd}.${mm}.${yy}`;
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}.${mm} ${hh}:${mi}`;
}

function escHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeExternalUrl(raw) {
    const s = String(raw || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    return '';
}

function fmtTimeAgo(epochSec) {
    if (!Number.isFinite(epochSec) || epochSec <= 0) return '';
    const diffMin = Math.max(0, Math.floor((Date.now() / 1000 - epochSec) / 60));
    if (diffMin < 60) return `${diffMin}dk önce`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `${diffH}sa önce`;
    const diffD = Math.floor(diffH / 24);
    return `${diffD}g önce`;
}

function showToast(msg, tone) {
    const box = $('toastBox');
    if (!box) return;
    box.textContent = msg;
    box.className = `fixed bottom-5 right-4 z-50 px-4 py-2.5 rounded-xl shadow-2xl text-xs font-medium max-w-xs border ${
        tone === 'err' ? 'bg-rose-950/95 border-rose-500/50 text-rose-200' :
        tone === 'warn' ? 'bg-amber-950/95 border-amber-500/50 text-amber-200' :
        'bg-card border-sky-500/45 text-white'
    }`;
    box.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => box.classList.add('hidden'), 3200);
}

function copyText(text, successMsg = 'Panoya kopyalandı.') {
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
            () => showToast(successMsg),
            () => fallbackCopy(text, successMsg)
        );
        return;
    }
    fallbackCopy(text, successMsg);
}

function fallbackCopy(text, successMsg = 'Panoya kopyalandı.') {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
        document.execCommand('copy');
        showToast(successMsg);
    } catch (e) {
        showToast('Kopyalama başarısız.', 'err');
    }
    document.body.removeChild(ta);
}

// =====================================================================
// FAVORİLER YÖNETİMİ
// =====================================================================
function loadFavorites() {
    try {
        const raw = localStorage.getItem(STORAGE_FAV_KEY);
        if (raw !== null) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
                state.favorites = [...new Set(arr.map(x => String(x).toUpperCase().trim()).filter(Boolean))];
                return;
            }
        }
    } catch (e) { console.warn('[FavoriOkuma]', e); }
    state.favorites = [...DEFAULT_FAVORITES];
}

function saveFavorites() {
    try { localStorage.setItem(STORAGE_FAV_KEY, JSON.stringify(state.favorites)); } catch (e) { /* localStorage dolu veya gizli modda kapalı olabilir */ }
    renderFavoritesBar();
    updateCurFavButtons();
    renderFavModalList();
    if (!applyingRemoteState) triggerSettingsCloudSync();
}

function isFav(sym) {
    return state.favorites.includes((sym || '').toUpperCase().trim());
}

function toggleFavorite(sym) {
    const s = (sym || '').toUpperCase().trim();
    if (!s) return;
    const idx = state.favorites.indexOf(s);
    if (idx >= 0) {
        state.favorites.splice(idx, 1);
        showToast(`${s} favorilerden çıkarıldı.`);
    } else {
        state.favorites.push(s);
        showToast(`${s} favorilere eklendi.`);
    }
    saveFavorites();
}

function renderFavoritesBar() {
    const box = $('favoritesBarList');
    if (!box) return;
    box.innerHTML = state.favorites.map(s => {
        const active = s === state.symbol;
        const safeSym = escHtml(s);
        return `<button type="button" data-fav-sym="${safeSym}" class="px-2 py-1 rounded-lg font-mono text-[11px] font-semibold border transition ${
            active ? 'bg-sky-400/20 text-sky-200 border-sky-400/60' : 'bg-card hover:bg-hoverc text-slate-200 border-borderc'
        }">${safeSym}</button>`;
    }).join('');
}

function updateCurFavButtons() {
    const f = isFav(state.symbol);
    if ($('toggleCurFavIcon')) $('toggleCurFavIcon').textContent = f ? '★' : '☆';
    if ($('toggleCurFavText')) $('toggleCurFavText').textContent = f ? 'Favoride' : 'Ekle';
    if ($('hudFavStarBtn')) {
        $('hudFavStarBtn').textContent = f ? '★' : '☆';
        $('hudFavStarBtn').className = `text-sm leading-none transition ${f ? 'text-amber-400' : 'text-slate-400 hover:text-amber-300'}`;
    }
}

function renderFavModalList() {
    const box = $('favModalListContainer');
    if (!box) return;
    if (!state.favorites.length) {
        box.innerHTML = '<div class="text-slate-400 text-center py-4">Henüz favori eklenmedi.</div>';
        return;
    }
    box.innerHTML = state.favorites.map((s, i) => {
        const safeSym = escHtml(s);
        return `
        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-appbg border border-borderc">
            <button type="button" data-fav-open="${safeSym}" class="font-mono font-bold text-white hover:text-sky-300 text-left flex-1">${safeSym}</button>
            <div class="flex items-center gap-1">
                <button type="button" data-fav-up="${i}" aria-label="${safeSym} yukarı taşı" class="px-2 py-0.5 rounded bg-card hover:bg-hoverc border border-borderc text-slate-300 ${i === 0 ? 'opacity-40' : ''}">↑</button>
                <button type="button" data-fav-down="${i}" aria-label="${safeSym} aşağı taşı" class="px-2 py-0.5 rounded bg-card hover:bg-hoverc border border-borderc text-slate-300 ${i === state.favorites.length - 1 ? 'opacity-40' : ''}">↓</button>
                <button type="button" data-fav-del="${safeSym}" aria-label="${safeSym} favoriden çıkar" class="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300">✕</button>
            </div>
        </div>`;
    }).join('');
}

// =====================================================================
// AUTOCOMPLETE UI
// =====================================================================
function renderAc(items, footerText) {
    state.acItems = items;
    state.acIndex = -1;
    const dd = $('acDropdown');
    const list = $('acList');
    const foot = $('acFooter');
    if (!items.length && !footerText) {
        dd.classList.add('hidden');
        return;
    }
    list.innerHTML = items.length ? items.map((it, idx) => {
        const fav = isFav(it.symbol);
        const safeSym = escHtml(it.symbol);
        const safeExch = escHtml(it.exch || it.cat || '');
        const safeName = escHtml(it.name || '');
        return `
        <div data-ac-idx="${idx}" class="px-3 py-2 hover:bg-hoverc cursor-pointer flex items-center justify-between gap-2 transition">
            <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                    <span class="font-mono font-bold text-xs text-white">${safeSym}</span>
                    <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-card border border-borderc text-sky-300">${safeExch}</span>
                </div>
                <div class="text-[11px] text-slate-400 truncate">${safeName}</div>
            </div>
            <button type="button" data-ac-fav="${safeSym}" title="Favoriye Ekle / Çıkar" aria-label="${safeSym} favori"
                class="px-2 py-1 rounded-lg hover:bg-panel text-sm ${fav ? 'text-amber-400' : 'text-slate-500 hover:text-amber-300'}">${fav ? '★' : '☆'}</button>
        </div>`;
    }).join('') : '<div class="px-3 py-3 text-xs text-slate-400 text-center">Eşleşen sembol bulunamadı.</div>';

    if (footerText) {
        foot.textContent = footerText;
        foot.classList.remove('hidden');
    } else {
        foot.classList.add('hidden');
    }
    dd.classList.remove('hidden');
}

function highlightAcRow() {
    const rows = $('acList').querySelectorAll('[data-ac-idx]');
    rows.forEach((row, idx) => {
        row.classList.toggle('bg-hoverc', idx === state.acIndex);
    });
}

function triggerAutocomplete(val) {
    const q = (val || '').trim();
    const local = rankSuggestions(q, state.binanceCatalog, []);
    const needWorkerMsg = (!state.workerUrl && q.length >= 2)
        ? 'Dünya borsaları canlı araması için Worker Ayarla üzerinden /search kodunu ekleyin.'
        : '';
    renderAc(local, needWorkerMsg);

    clearTimeout(state.acDebounce);
    if (!state.workerUrl || q.length < 2) {
        $('acLoadingBar').classList.add('hidden');
        return;
    }

    const seq = ++state.acSeq;
    state.acDebounce = setTimeout(async () => {
        $('acLoadingBar').classList.remove('hidden');
        try {
            const remote = await searchRemoteYahoo(state.workerUrl, q);
            if (seq === state.acSeq) {
                renderAc(rankSuggestions(q, state.binanceCatalog, remote), '');
            }
        } catch (e) { console.warn('[OtomatikTamamlama]', e); } finally {
            if (seq === state.acSeq) $('acLoadingBar').classList.add('hidden');
        }
    }, 260);
}

// =====================================================================
// BİRLEŞİK ANALİZ ORKESTRASYONU
// =====================================================================
function getChartOptions() {
    return {
        showTrend: $('chkTrend').checked,
        showCandle: $('chkCandle').checked,
        showRsiDiv: $('chkRsiDiv').checked,
        showPlan: $('chkPlan').checked,
        showMtfWalls: $('chkMtfWalls').checked,
        showEma: $('chkEma').checked,
        showSupertrend: $('chkSupertrend') ? $('chkSupertrend').checked : true,
        showPocVwap: $('chkPocVwap') ? $('chkPocVwap').checked : false,
        showForecast: $('chkForecastCone') ? $('chkForecastCone').checked : true,
        forecastHorizon: state.forecastHorizon || 10
    };
}

function runAnalysis() {
    const bars = state.bars;
    if (!bars || bars.length < 25) return;
    const n = bars.length;

    const ema50 = calcEMA(bars, 50);
    const ema200 = calcEMA(bars, 200);
    const atrArr = calcATR(bars, 14);
    const lastAtr = atrArr[n - 1] || (bars[n - 1].close * 0.02);
    const squeeze = calcVolatilitySqueeze(bars, atrArr);
    const adx = calcADX(bars, 14);
    const volProfile = calcVolumeProfileAndVWAP(bars, 120, 24, { tf: state.timeframe });
    const obvData = analyzeOBV(bars, 90);
    const supertrend = calcSupertrend(bars, 10, 3.0);

    // Canlı (kapanmamış) son mum tespiti
    const tfSec = TF_SECONDS[state.timeframe] || 86400;
    const nowSec = Math.floor(Date.now() / 1000);
    const liveLastBar = state.activeSource !== 'CSV' && (nowSec - bars[n - 1].time) < tfSec;

    const strictTouches = Boolean($('chkStrictTouches') && $('chkStrictTouches').checked);
    let pat = null;
    if (state.mode === 'manual') {
        if (state.manualPoints.length === 4) {
            const [u1, u2, l1, l2] = state.manualPoints;
            const sU = u1.idx <= u2.idx ? [u1, u2] : [u2, u1];
            const sL = l1.idx <= l2.idx ? [l1, l2] : [l2, l1];
            pat = evaluateCandidate(
                bars,
                sU[0],
                sU[1],
                sL[0],
                sL[1],
                true,
                atrArr,
                squeeze,
                liveLastBar,
                state.scaleMode
            );
        }
    } else {
        pat = detectAutoPattern(bars, state.pivotN, atrArr, squeeze, liveLastBar, state.scaleMode, strictTouches);
    }

    const candle = detectCandleConfirm(bars, pat);
    const rsi = analyzeRSI(bars, state.rsiPeriod);

    // İşlem Yönü
    let dir = null;
    if (pat) {
        if (pat.breakoutDir) dir = pat.breakoutDir;
        else if (pat.bias === 'BOĞA') dir = 'bull';
        else if (pat.bias === 'AYI') dir = 'bear';
        else if (candle.dir) dir = candle.dir;
    }

    const emaStretch = calcEmaStretch({
        lastClose: bars[n - 1].close,
        e50: ema50[n - 1],
        e200: ema200[n - 1],
        lastAtr,
        dir
    });

    // RSI Puanlama (%30), Tazelik, Momentum Kırılımı & Çelişki Tespiti
    const { rsiScore, conflict } = calcRsiScoreAndConflict(rsi, dir, emaStretch);

    // MTF Katsayısı (-18 / +12)
    let mtfMod = 0;
    if ($('chkMtf').checked && state.mtfData && dir) {
        if ((dir === 'bull' && state.mtfData.trend === 'BOĞA') || (dir === 'bear' && state.mtfData.trend === 'AYI')) {
            mtfMod = 12;
        } else if ((dir === 'bull' && state.mtfData.trend === 'AYI') || (dir === 'bear' && state.mtfData.trend === 'BOĞA')) {
            mtfMod = -18;
        }
    }

    // Lider Endeks Rüzgarı Katsayısı (-10 / +5)
    let benchMod = 0;
    let benchStatus = 'neutral';
    if ($('chkBench').checked && state.benchData && !state.benchData.isSelf && !state.benchData.exempt && dir) {
        if ((dir === 'bull' && state.benchData.trend === 'BOĞA') || (dir === 'bear' && state.benchData.trend === 'AYI')) {
            benchMod = 5;
            benchStatus = 'tailwind';
        } else if ((dir === 'bull' && state.benchData.trend === 'AYI') || (dir === 'bear' && state.benchData.trend === 'BOĞA')) {
            benchMod = -10;
            benchStatus = 'headwind';
        }
    }

    // İşlem Planı (Düzeltme 1 + Düzeltme 2 + Stop-Loss v2 + Supertrend Kâr Takibi)
    const plan = buildTradePlan({
        bars,
        pat,
        dir,
        atrArr,
        lastAtr,
        scaleMode: state.scaleMode,
        mtfData: state.mtfData,
        useMtfWalls: $('chkMtfWalls').checked,
        supertrend,
        tf: state.timeframe,
        hybridExitMode: state.timeframe === '4h' && state.hybridExit4h
    });

    const backtest = runMiniBacktest(bars, state.pivotN, atrArr, state.scaleMode, strictTouches);
    const btFeedback = calcBacktestFeedback(backtest, pat ? pat.conceptKey : null);
    const pocVwapAlign = (plan && volProfile.hasVolume)
        ? analyzePocVwapAlignment({
            dir,
            entry: plan.entry,
            tp1: plan.tp1,
            lastClose: bars[n - 1].close,
            poc: volProfile.poc,
            vwap: volProfile.lastVwap
        })
        : null;

    const trendVcp = analyzeTrendTemplateAndVCP(bars);
    const marketStructure = analyzeMarketStructure(bars, state.pivotN, atrArr);
    const skipBenchRs = Boolean(state.benchData && (state.benchData.isSelf || state.benchData.exempt));
    const relStrength = (!skipBenchRs && $('chkBench') && $('chkBench').checked && state.benchBars)
        ? calcRelativeStrength(bars, state.benchBars, 50)
        : null;

    const chopProfile = calcMarketChopProfile(bars);

    const qualMods = calcSignalQualityModifiers({
        pat,
        dir,
        adxLast: adx.last,
        pocVwapAlign,
        obvData,
        btFeedback,
        trendVcp,
        marketStructure,
        relStrength,
        emaStretch,
        chopProfile,
        postBreakoutCandleWarning: Boolean(candle && candle.postBreakoutWarning)
    });

    const impactReport = buildImpactReport({
        symbol: state.symbol,
        source: resolveSource(state.symbol, state.sourceMode),
        dir,
        hasPattern: Boolean(pat),
        bars,
        benchData: (state.benchData && !state.benchData.exempt) ? state.benchData : null,
        benchBars: (state.benchData && !state.benchData.exempt) ? state.benchBars : null,
        benchAlreadyScored: Boolean(benchMod !== 0),
        macroMap: state.impactFeed.macroMap,
        fearGreed: state.impactFeed.fearGreed,
        fundingRate: state.impactFeed.fundingRate,
        newsData: state.impactFeed.newsData,
        journal: state.journal,
        isCsv: state.activeSource === 'CSV'
    });
    const impactEnabled = !$('chkImpact') || $('chkImpact').checked;
    const impactMod = impactEnabled ? impactReport.scoreMod : 0;

    const patScore = pat ? pat.score : 0;
    const cdlAlign = evaluateCandleAlignment(candle, dir);
    const cdlScore = cdlAlign.effectiveScore;
    const cdlMod = cdlAlign.mod;
    const candleConflict = cdlAlign.conflict;
    const rawScore = pat
        ? Math.max(0, Math.min(100, patScore + cdlScore + cdlMod + rsiScore + mtfMod + benchMod + qualMods.totalMod + impactMod))
        : 0;

    const isPreliminary = Boolean(pat && pat.isPreliminaryBreakout);
    const baseCap = applySignalSafetyCaps({
        rawScore,
        pat,
        plan,
        qualMods,
        cdlAlign,
        candle,
        earningsDaysAway: (impactReport && Number.isFinite(impactReport.earningsDaysAway))
            ? impactReport.earningsDaysAway
            : null
    });

    const forecast = buildForecastReport({
        bars,
        timeframe: state.timeframe,
        ema50,
        ema200,
        atrArr,
        lastAtr,
        rsi,
        adx,
        squeeze,
        volProfile,
        mtfData: state.mtfData,
        marketStructure,
        relStrength,
        pat,
        candle,
        plan,
        totalScore: baseCap.totalScore,
        btFeedback,
        impactReport,
        benchStatus
    });

    const fcCap = applyForecastSafetyCap({
        totalScore: baseCap.totalScore,
        rawScore,
        scoreCapped: baseCap.scoreCapped,
        capReasons: baseCap.capReasons,
        capCodes: baseCap.capCodes,
        dir,
        forecast
    });
    const totalScore = fcCap.totalScore;
    const scoreCapped = fcCap.scoreCapped;
    const capReasons = fcCap.capReasons;
    const capCodes = fcCap.capCodes || [];
    const forecastConflict = fcCap.forecastConflict;
    const mcStopRiskHigh = fcCap.mcStopRiskHigh;

    const fcH = (forecast && forecast.ready && forecast.horizons)
        ? (forecast.horizons[forecast.bestHorizon] || forecast.horizons[10] || null)
        : null;
    const fcDir = fcH ? fcH.direction : null;
    const fcGrade = forecast && forecast.ready ? forecast.confidenceGrade : null;
    const doubleConfirmed = Boolean(
        totalScore >= RADAR_READY_MIN_SCORE
        && dir
        && fcDir === dir
        && (fcGrade === 'A' || fcGrade === 'B')
        && !forecastConflict
        && !mcStopRiskHigh
    );
    const adaptiveRisk = calcAdaptiveRiskSuggestion({
        baseRiskPct: state.riskPct,
        lastClose: bars.length ? bars[bars.length - 1].close : null,
        lastAtr,
        totalScore,
        mtfMod,
        doubleConfirmed
    });

    state.analysis = {
        pat,
        candle,
        candleConflict,
        cdlMod,
        rawScore,
        scoreCapped,
        capReasons,
        capCodes,
        forecastConflict,
        mcStopRiskHigh,
        chopProfile,
        emaStretch,
        rsi,
        adx,
        volProfile,
        pocVwapAlign,
        obvData,
        trendVcp,
        marketStructure,
        relStrength,
        btFeedback,
        qualMods,
        impactReport,
        impactMod,
        forecast,
        ema50,
        ema200,
        supertrend,
        lastAtr,
        squeeze,
        liveLastBar,
        patScore,
        cdlScore,
        rsiScore,
        mtfMod,
        benchMod,
        benchStatus,
        totalScore,
        doubleConfirmed,
        adaptiveRisk,
        conflict,
        isPreliminary,
        plan,
        backtest,
        rsiByTime: rsi.rsiByTime
    };

    // Aktif sembolün açık günlük kayıtlarını aradaki tüm mumlarla kronolojik güncelle
    syncJournalForActiveSymbol(state.symbol, bars);
    if (state.activeSource !== 'CSV') {
        verifyAuditRecordsForSymbol(state.symbol, state.timeframe, bars);
        if (!state.impactFeed || !state.impactFeed.loading) {
            autoRecordChartSignalToAudit(state.analysis, bars);
        }
    }

    if (state.charts) {
        state.charts.render({
            bars: state.bars,
            analysis: state.analysis,
            mtfData: state.mtfData,
            mode: state.mode,
            manualPoints: state.manualPoints,
            scaleMode: state.scaleMode,
            options: getChartOptions()
        });
    }
    updateUI();
}

// =====================================================================
// ARAYÜZ GÜNCELLEME
// =====================================================================
function updateHudOhlcv(b) {
    const el = $('hudOhlcv');
    if (!el || !b) return;
    const col = b.close >= b.open ? 'text-emerald-400' : 'text-rose-400';
    el.innerHTML = `
        <span>A: <b class="${col}">${fmtPrice(b.open)}</b></span>
        <span>Y: <b class="${col}">${fmtPrice(b.high)}</b></span>
        <span>D: <b class="${col}">${fmtPrice(b.low)}</b></span>
        <span>K: <b class="${col}">${fmtPrice(b.close)}</b></span>
        <span>H: <b class="text-slate-200">${fmtVol(b.volume)}</b></span>`;
}

function getPriceStatusBadgeClasses(tone) {
    switch (tone) {
        case 'purple':
            return 'bg-purple-500/15 border-purple-500/40 text-purple-200';
        case 'emerald':
            return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200';
        case 'amber':
            return 'bg-amber-500/15 border-amber-500/40 text-amber-200';
        case 'rose':
            return 'bg-rose-500/15 border-rose-500/40 text-rose-200';
        case 'sky':
            return 'bg-sky-500/15 border-sky-500/40 text-sky-200';
        default:
            return 'bg-card border-borderc text-slate-300';
    }
}

function renderForecastCard() {
    if (!$('forecastCard')) return;
    const fc = state.analysis && state.analysis.forecast;

    // Aktif vade butonlarını vurgula
    document.querySelectorAll('#forecastHorizonSwitcher .fc-h-btn').forEach(btn => {
        const hVal = Number(btn.dataset.fcH);
        const active = hVal === (state.forecastHorizon || 10);
        const isBest = fc && fc.ready && fc.bestHorizon === hVal;
        btn.className = `fc-h-btn px-2 py-0.5 rounded-md transition ${
            active ? 'bg-cyan-500/25 text-cyan-200 font-bold' : 'text-slate-400 hover:text-white'
        }`;
        btn.textContent = isBest ? `${hVal}m ★` : `${hVal}m`;
        btn.title = isBest ? 'Bu sembolde en verimli tahmin vadesi' : `${hVal} mum ileri projeksiyon`;
    });

    if (!fc || !fc.ready) {
        $('forecastGradeBadge').textContent = '--';
        $('forecastDirLabel').textContent = (fc && fc.reason) || 'Veri bekleniyor...';
        $('forecastProbText').textContent = '--';
        $('forecastUpBar').style.width = '50%';
        $('forecastBearPrice').textContent = '-';
        $('forecastMedPrice').textContent = '-';
        $('forecastBullPrice').textContent = '-';
        $('forecastBearPct').textContent = '-';
        $('forecastMedPct').textContent = '-';
        $('forecastBullPct').textContent = '-';
        $('forecastPlanBox').classList.add('hidden');
        $('forecastInvalidBox').textContent = 'Yeterli mum verisi yüklendiğinde iptal eşiği hesaplanır.';
        $('forecastMetaBadges').innerHTML = '';
        $('forecastModelVotes').innerHTML = '';
        $('forecastCalibSummary').textContent = '';
        return;
    }

    const h = state.forecastHorizon || fc.bestHorizon || 10;
    const fh = fc.horizons[h] || fc.horizons[10];

    // Güven Derecesi Rozeti (A / B / C / D)
    const gEl = $('forecastGradeBadge');
    gEl.textContent = `Güven ${fc.confidenceGrade}`;
    gEl.title = `${fc.confidenceLabel} (Uzlaşı: ${fc.agreeCount}/${fc.totalModels})`;
    gEl.className = `text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
        fc.confidenceGrade === 'A'
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
            : fc.confidenceGrade === 'B'
            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
            : fc.confidenceGrade === 'C'
            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            : 'bg-card text-slate-400 border-borderc'
    }`;

    // Yön ve Olasılık Çubuğu
    const dirEl = $('forecastDirLabel');
    dirEl.textContent = `${h} Mum: ${fh.directionLabel}`;
    dirEl.className = `font-semibold ${
        fh.direction === 'bull' ? 'text-emerald-300' : fh.direction === 'bear' ? 'text-rose-300' : 'text-slate-300'
    }`;
    $('forecastProbText').textContent = fh.direction === 'bull'
        ? `↗ %${fh.upPct} Yükseliş`
        : fh.direction === 'bear'
        ? `↘ %${fh.downPct} Düşüş`
        : `↔ %${fh.upPct} / %${fh.downPct}`;
    $('forecastUpBar').style.width = `${fh.upPct}%`;
    $('forecastUpPctLbl').textContent = `Yükseliş: %${fh.upPct}`;
    $('forecastDownPctLbl').textContent = `Düşüş: %${fh.downPct}`;
    const asymTxt = fh.asymmetryRatio >= 1.25
        ? `Yukarı ${fh.asymmetryRatio}x`
        : fh.asymmetryRatio <= 0.80
        ? `Aşağı ${(1 / Math.max(fh.asymmetryRatio, 0.1)).toFixed(2)}x`
        : `Dengeli (${fh.asymmetryRatio}x)`;
    $('forecastAsymLbl').textContent = `Asimetri: ${asymTxt}`;

    // 3 Fiyat Koridoru
    const fmtPct = v => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
    $('forecastBearPrice').textContent = fmtPrice(fh.bearPrice);
    $('forecastBearPct').textContent = fmtPct(fh.bearPct);
    $('forecastMedPrice').textContent = fmtPrice(fh.medianPrice);
    $('forecastMedPct').textContent = fmtPct(fh.medianPct);
    $('forecastBullPrice').textContent = fmtPrice(fh.bullPrice);
    $('forecastBullPct').textContent = fmtPct(fh.bullPct);

    // TP1 vs Stop Temas Olasılığı + Tahmini Süre
    const planBox = $('forecastPlanBox');
    if (fh.planOutcome) {
        const po = fh.planOutcome;
        planBox.classList.remove('hidden');
        $('forecastEtaLbl').textContent = po.medianBarsToTp1 ? `Ort. TP1: ~${po.medianBarsToTp1} mum` : '';
        $('forecastPlanProbRow').innerHTML = `
            <span class="text-emerald-400 font-bold">TP1 Önce: %${po.tp1Pct}</span>
            <span class="text-rose-400 font-bold">Stop Önce: %${po.slPct}</span>
            <span class="text-slate-400">Arada: %${po.neitherPct}</span>
        `;
    } else {
        planBox.classList.add('hidden');
    }

    // Tahmin İptal Eşiği
    const invEl = $('forecastInvalidBox');
    if (Number.isFinite(fc.invalidationPrice)) {
        invEl.innerHTML = `<span class="text-amber-300 font-semibold">⚡ İptal Eşiği (${fmtPrice(fc.invalidationPrice)}):</span> ${escHtml(fc.invalidationText)}`;
    } else {
        invEl.textContent = fc.invalidationText;
    }

    // Meta Rozetler (Piyasa Hafızası, Üst Vade, Tarih Tekerrürü, Sıkışma, Mevsimsellik)
    const badges = [];
    if (fc.memory) {
        const memCls = fc.memory.regime === 'TREND'
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
            : fc.memory.regime === 'MEAN_REV'
            ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
            : 'bg-amber-500/15 text-amber-300 border-amber-500/35';
        badges.push(`<span class="text-[10px] font-mono px-2 py-0.5 rounded-md border ${memCls}">${escHtml(fc.memory.label)}</span>`);
    }
    if (fc.upperTf && fc.upperTf.ready) {
        const utCls = fh.upperTfStatus === 'aligned'
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
            : fh.upperTfStatus === 'conflict'
            ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
            : 'bg-card text-slate-300 border-borderc';
        const utPrefix = fh.upperTfStatus === 'aligned' ? '✓ ' : fh.upperTfStatus === 'conflict' ? '⚠ Çatışma: ' : '';
        badges.push(`<span class="text-[10px] font-mono px-2 py-0.5 rounded-md border ${utCls}">${utPrefix}${escHtml(fc.upperTf.label)}</span>`);
    }
    if (fh.analogSample >= 3) {
        badges.push(`<span class="text-[10px] font-mono px-2 py-0.5 rounded-md border bg-purple-500/15 text-purple-200 border-purple-500/35">Benzerlik: ${fh.analogSample} dönem (%${fh.analogUpPct} ↑)</span>`);
    }
    if (fc.squeezeExpansion) {
        badges.push(`<span class="text-[10px] font-mono px-2 py-0.5 rounded-md border bg-amber-500/15 text-amber-300 border-amber-500/35">⚡ Sıkışma Patlama Genişlemesi</span>`);
    }
    if (fc.seasonality && fc.seasonality.active) {
        badges.push(`<span class="text-[10px] font-mono px-2 py-0.5 rounded-md border bg-cyan-500/15 text-cyan-200 border-cyan-500/35">${escHtml(fc.seasonality.label)}</span>`);
    }
    $('forecastMetaBadges').innerHTML = badges.join('');

    // 4 Alt Modelin Uzlaşı Oyları
    $('forecastModelVotes').innerHTML = (fc.modelVotes || []).map(mv => {
        const dirTxt = !mv.active ? 'Veri Az' : mv.score > 0.08 ? '↗ Yükseliş' : mv.score < -0.08 ? '↘ Düşüş' : '↔ Nötr';
        const clr = !mv.active ? 'text-slate-500' : mv.score > 0.08 ? 'text-emerald-300' : mv.score < -0.08 ? 'text-rose-300' : 'text-slate-400';
        const wPct = Math.round((mv.weight || 0) * 100);
        return `<div class="bg-card/60 border border-borderc/80 rounded-lg px-2 py-1 flex items-center justify-between gap-1">
            <span class="text-slate-300 truncate">${escHtml(mv.label)} <span class="text-slate-500 font-mono">(%${wPct})</span></span>
            <span class="font-mono font-bold ${clr} shrink-0">${dirTxt}</span>
        </div>`;
    }).join('');

    // Sıfır Sızıntılı Doğruluk Karnesi Özeti
    $('forecastCalibSummary').textContent = fc.calibration ? fc.calibration.summary : '';
}

function renderImpactCard() {
    const a = state.analysis;
    const rep = a && a.impactReport;
    if (!rep || !$('impactCard')) return;

    const loading = Boolean(state.impactFeed && state.impactFeed.loading);
    const impactEnabled = !$('chkImpact') || $('chkImpact').checked;

    $('impactAssetClassText').textContent = rep.asset.labelTr;
    const vEl = $('impactVerdictText');
    vEl.textContent = loading && !rep.factors.length ? 'YÜKLENİYOR' : rep.verdictLabel;
    vEl.className = `font-bold ${
        rep.verdictTone === 'positive' ? 'text-emerald-400' :
        rep.verdictTone === 'negative' ? 'text-rose-400' :
        'text-slate-300'
    }`;

    const scoreEl = $('impactNetScoreVal');
    scoreEl.textContent = `${rep.netScore > 0 ? '+' : ''}${rep.netScore}`;
    scoreEl.className = `text-2xl font-bold ${
        rep.netScore >= 2 ? 'text-emerald-400' :
        rep.netScore <= -2 ? 'text-rose-400' :
        'text-white'
    }`;

    const perspSuffix = impactEnabled ? '' : ' · Skor kapalı';
    $('impactPerspectiveText').textContent = `${rep.dirPerspectiveTr}${perspSuffix}`;

    const barEl = $('impactBarFill');
    const magPct = Math.min(50, (Math.abs(rep.netScore) / 10) * 50);
    if (rep.netScore > 0) {
        barEl.style.left = '50%';
        barEl.style.width = `${magPct}%`;
        barEl.className = 'absolute top-0 bottom-0 bg-emerald-400 transition-all duration-300';
    } else if (rep.netScore < 0) {
        barEl.style.left = `${50 - magPct}%`;
        barEl.style.width = `${magPct}%`;
        barEl.className = 'absolute top-0 bottom-0 bg-rose-400 transition-all duration-300';
    } else {
        barEl.style.left = '50%';
        barEl.style.width = '0%';
        barEl.className = 'absolute top-0 bottom-0 bg-slate-500 transition-all duration-300';
    }

    $('impactSummaryText').textContent = loading && !rep.factors.length
        ? 'Seçili ürün için dış makro, fonlama ve haber verileri çekiliyor...'
        : rep.summaryTr;

    // Filtre sekme etiketleri (canlı sayılarla)
    const tabCounts = {
        all: rep.factors.length,
        positive: rep.posCount,
        negative: rep.negCount,
        news: rep.headlines.length
    };
    const tabLabels = {
        all: `Tümü (${tabCounts.all})`,
        positive: `Olumlu (${tabCounts.positive})`,
        negative: `Olumsuz (${tabCounts.negative})`,
        news: `Haberler (${tabCounts.news})`
    };
    document.querySelectorAll('.impact-tab-btn').forEach(btn => {
        const t = btn.dataset.impactTab;
        btn.textContent = tabLabels[t] || t;
        const active = state.impactTab === t;
        btn.className = `impact-tab-btn px-2 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap shrink-0 transition ${
            active
                ? 'bg-card text-white shadow-sm'
                : t === 'positive'
                ? 'text-slate-400 hover:text-emerald-300'
                : t === 'negative'
                ? 'text-slate-400 hover:text-rose-300'
                : 'text-slate-400 hover:text-sky-300'
        }`;
    });

    const toggleBtn = $('impactToggleDetailsBtn');
    if (toggleBtn) {
        toggleBtn.textContent = state.impactExpanded ? 'Daralt' : 'Detayları Aç';
        toggleBtn.setAttribute('aria-expanded', state.impactExpanded ? 'true' : 'false');
    }

    const listEl = $('impactListContainer');
    if (!listEl) return;

    if (loading && !rep.factors.length && state.impactTab !== 'news') {
        listEl.innerHTML = `
            <div class="py-3 space-y-2 animate-pulse">
                <div class="h-3 bg-card rounded w-2/3"></div>
                <div class="h-2.5 bg-card/70 rounded w-full"></div>
                <div class="h-3 bg-card rounded w-1/2 mt-2"></div>
            </div>`;
        return;
    }

    if (state.impactTab === 'news') {
        if (!rep.headlines.length) {
            if (rep.newsStatus === 'csv_mode') {
                listEl.innerHTML = '<div class="py-3 text-[11px] text-slate-400">CSV modunda canlı haber akışı kapalıdır. Canlı bir sembol açarak haber tonunu izleyebilirsiniz.</div>';
            } else if (rep.newsStatus === 'no_worker' || rep.newsStatus === 'worker_upgrade_needed') {
                const msg = rep.newsStatus === 'no_worker'
                    ? 'Canlı haber başlıkları ve bilanço takvimi için ücretsiz Cloudflare Worker adresinizi kaydedin.'
                    : 'Haber ve bilanço akışı (/news) için Worker kodunuzu güncelleyin.';
                listEl.innerHTML = `
                    <div class="py-3 space-y-2 text-[11px] text-slate-300">
                        <p>${escHtml(msg)}</p>
                        <button type="button" data-open-worker="1" class="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-200 font-semibold transition">
                            Worker Ayarla / Güncelle
                        </button>
                    </div>`;
            } else {
                listEl.innerHTML = '<div class="py-3 text-[11px] text-slate-400">Bu sembol için güncel finansal haber başlığı bulunamadı.</div>';
            }
            return;
        }

        const shownNews = state.impactExpanded ? rep.headlines : rep.headlines.slice(0, 4);
        listEl.innerHTML = shownNews.map(h => {
            const toneCls = h.polarity === 'positive' ? 'text-emerald-400'
                : h.polarity === 'negative' ? 'text-rose-400'
                : 'text-slate-400';
            const ptsStr = h.points > 0 ? `+${h.points}` : `${h.points}`;
            const safeUrl = safeExternalUrl(h.url);
            const ago = fmtTimeAgo(h.publishedAt);
            const metaLine = [escHtml(h.publisher), ago].filter(Boolean).join(' · ');
            const titleHtml = safeUrl
                ? `<a href="${escHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-slate-200 hover:text-sky-300 transition underline-offset-2 hover:underline">${escHtml(h.title)}</a>`
                : `<span class="text-slate-200">${escHtml(h.title)}</span>`;
            const recBadge = h.recencyTag
                ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                    h.recencyTag === 'Taze'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                        : h.recencyTag === 'Güncel'
                        ? 'bg-card text-slate-300 border-borderc'
                        : 'bg-appbg text-slate-500 border-borderc/60'
                }">${escHtml(h.recencyTag)}</span>`
                : '';
            return `
                <div class="py-2 space-y-1 text-[11px]">
                    <div class="flex items-center justify-between gap-2 font-mono tabular-nums">
                        <div class="flex items-center gap-1.5">
                            <span class="font-bold ${toneCls}">${escHtml(h.badgeTr)} (${ptsStr})</span>
                            ${recBadge}
                        </div>
                        <span class="text-[10px] text-slate-500 truncate">${metaLine}</span>
                    </div>
                    <p class="text-slate-300 leading-snug">${escHtml(h.reasonTr)}</p>
                    <div class="text-[11px] leading-snug">${titleHtml}</div>
                </div>`;
        }).join('');
        return;
    }

    // Etkenler listesi (all / positive / negative)
    let items = rep.factors;
    if (state.impactTab === 'positive') items = rep.factors.filter(f => f.polarity === 'positive');
    else if (state.impactTab === 'negative') items = rep.factors.filter(f => f.polarity === 'negative');

    if (!items.length) {
        const emptyTxt = state.impactTab === 'positive'
            ? 'Şu an bu ürün ve yön için belirgin olumlu dış etken tespit edilmedi.'
            : state.impactTab === 'negative'
            ? 'Şu an bu ürün ve yön için belirgin olumsuz dış baskı tespit edilmedi.'
            : rep.newsStatus === 'csv_mode'
            ? 'CSV modunda yalnızca açık günlük pozisyon yoğunlaşması izlenir.'
            : 'Henüz değerlendirilen dış etken yok.';
        listEl.innerHTML = `<div class="py-3 text-[11px] text-slate-400">${escHtml(emptyTxt)}</div>`;
        return;
    }

    const visibleItems = state.impactExpanded ? items : items.slice(0, 3);
    const hiddenCount = items.length - visibleItems.length;
    const rowsHtml = visibleItems.map(f => {
        const toneCls = f.polarity === 'positive' ? 'text-emerald-400'
            : f.polarity === 'negative' ? (f.badgeTr === 'DİKKAT' ? 'text-amber-400' : 'text-rose-400')
            : 'text-slate-400';
        const ptsStr = f.points > 0 ? `+${f.points}` : `${f.points}`;
        return `
            <div class="py-2 space-y-0.5 text-[11px]">
                <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 min-w-0">
                        <span class="font-mono font-bold tabular-nums shrink-0 ${toneCls}">${escHtml(f.badgeTr)} (${ptsStr})</span>
                        <span class="text-slate-600" aria-hidden="true">·</span>
                        <span class="font-semibold text-white truncate">${escHtml(f.title)}</span>
                    </div>
                    <span class="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">${escHtml(f.detailVal || '')}</span>
                </div>
                <p class="text-slate-300 leading-snug">${escHtml(f.reasonTr)}</p>
            </div>`;
    }).join('');

    const extraWorkerHint = (!state.impactExpanded && (rep.newsStatus === 'no_worker' || rep.newsStatus === 'worker_upgrade_needed') && rep.asset.assetClass !== 'crypto')
        ? `<div class="py-2 flex items-center justify-between gap-2 text-[10px] text-amber-300/90">
                <span>Haber ve bilanço verisi için Worker gerekli.</span>
                <button type="button" data-open-worker="1" class="underline hover:text-amber-200 font-semibold shrink-0">Ayarla</button>
           </div>`
        : '';

    const moreHint = hiddenCount > 0
        ? `<div class="pt-1.5 text-[10px] text-slate-400">+${hiddenCount} etken daha ("Detayları Aç" ile tümünü gör)</div>`
        : '';

    listEl.innerHTML = rowsHtml + extraWorkerHint + moreHint;
}

function updateUI() {
    const a = state.analysis;
    const bars = state.bars;
    if (!a || !bars.length) return;
    const n = bars.length;
    const last = bars[n - 1];
    const intraday = state.timeframe === '15m' || state.timeframe === '1h' || state.timeframe === '4h';

    const symSrc = state.activeSource === 'CSV' ? 'CSV' : resolveSource(state.symbol, state.sourceMode);
    const symInfo = resolveSymbolInfo(
        state.symbol,
        symSrc,
        LOCAL_SYMBOLS,
        a.impactReport ? a.impactReport.asset : null
    );
    state.symbolInfo = symInfo;

    $('hudSymbol').textContent = state.symbol;
    const hudNameEl = $('hudSymbolName');
    if (hudNameEl) {
        const showName = symInfo.name && symInfo.name.toUpperCase() !== state.symbol.toUpperCase();
        hudNameEl.textContent = showName ? symInfo.name : '';
        const range52 = (Number.isFinite(symInfo.low52w) && Number.isFinite(symInfo.high52w))
            ? ` • 52H: ${fmtPrice(symInfo.low52w)} - ${fmtPrice(symInfo.high52w)}`
            : '';
        hudNameEl.title = `${symInfo.name || state.symbol}${range52}`;
        hudNameEl.classList.toggle('hidden', !showName);
    }
    const curLabel = symInfo.currency
        ? (symInfo.currencySign && symInfo.currencySign !== symInfo.currency
            ? `${symInfo.currencySign} ${symInfo.currency}`
            : symInfo.currency)
        : '';
    const hudCurEl = $('hudCurrencyBadge');
    if (hudCurEl) {
        hudCurEl.textContent = curLabel;
        hudCurEl.classList.toggle('hidden', !curLabel);
    }
    const planCurEl = $('planCurrencyBadge');
    if (planCurEl) {
        planCurEl.textContent = curLabel;
        planCurEl.classList.toggle('hidden', !curLabel);
    }
    const hudExEl = $('hudExchangeTypeBadge');
    if (hudExEl) {
        const exParts = [symInfo.exchange, symInfo.typeLabel].filter(Boolean);
        hudExEl.textContent = exParts.join(' · ');
        hudExEl.classList.toggle('hidden', !exParts.length);
    }
    renderHudSectorBadge();
    $('hudTf').textContent = state.timeframe.toUpperCase();
    $('hudScaleBadge').textContent = state.scaleMode.toUpperCase();
    $('hudAtrBadge').textContent = `ATR: ${fmtPrice(a.lastAtr)}`;
    const adxBadge = $('hudAdxBadge');
    if (adxBadge && a.adx && a.adx.last) {
        const al = a.adx.last;
        if (Number.isFinite(al.adx)) {
            adxBadge.textContent = `ADX: ${al.adx.toFixed(1)} • ${al.regime}`;
            adxBadge.className = `text-[10px] font-mono px-1.5 py-0.5 rounded border tabular-nums hover:border-sky-400/60 transition ${
                al.regime === 'TREND' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' :
                al.regime === 'GELİŞEN' ? 'bg-sky-500/15 text-sky-300 border-sky-500/35' :
                'bg-amber-500/15 text-amber-300 border-amber-500/35'
            }`;
        } else {
            adxBadge.textContent = 'ADX: -';
            adxBadge.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-appbg text-slate-300 border border-borderc tabular-nums hover:border-sky-400/60 transition';
        }
    }
    updateHudOhlcv(last);
    updateCurFavButtons();

    const patTxt = a.pat ? `${a.pat.barCount} Bar` : 'Yok';
    $('hudBarInfoBadge').textContent = `${n} Bar • Formasyon: ${patTxt} • ${fmtDate(bars[0].time, intraday)} - ${fmtDate(last.time, intraday)}`;

    $('rsiHudPeriod').textContent = state.rsiPeriod;
    $('rsiHudVal').textContent = Number.isFinite(a.rsi.lastRSI) ? a.rsi.lastRSI.toFixed(2) : '-';
    $('rsiHudZone').textContent = a.rsi.zoneLabel;
    $('rsiHudZone').className = `px-1.5 py-0.5 rounded text-[10px] bg-card border border-borderc ${a.rsi.zoneCls}`;

    // MTF Kartı
    const upTf = getUpperTf(state.timeframe).toUpperCase();
    $('mtfCardTitle').textContent = `Üst Zaman Dilimi (${upTf})`;
    if (!$('chkMtf').checked) {
        $('mtfTrendBadge').textContent = 'KAPALI';
        $('mtfTrendBadge').className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-card text-slate-400 border border-borderc';
        $('mtfEmaVal').textContent = '- / -';
        $('mtfRsiVal').textContent = '-';
        $('mtfResVal').textContent = '-';
        $('mtfSupVal').textContent = '-';
    } else if (state.mtfData) {
        const m = state.mtfData;
        $('mtfTrendBadge').textContent = m.trend;
        $('mtfTrendBadge').className = `text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
            m.trend === 'BOĞA' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' :
            m.trend === 'AYI' ? 'bg-rose-500/15 text-rose-300 border-rose-500/35' :
            'bg-card text-slate-400 border-borderc'
        }`;
        $('mtfEmaVal').textContent = `${fmtPrice(m.e50)} / ${fmtPrice(m.e200)}`;
        $('mtfRsiVal').textContent = Number.isFinite(m.rsi) ? m.rsi.toFixed(1) : '-';
        $('mtfResVal').textContent = m.nearestRes ? fmtPrice(m.nearestRes) : 'Açık';
        $('mtfSupVal').textContent = m.nearestSup ? fmtPrice(m.nearestSup) : 'Açık';
    } else {
        $('mtfTrendBadge').textContent = state.activeSource === 'CSV' ? 'CSV' : 'YÜKLENİYOR';
        $('mtfEmaVal').textContent = '- / -';
        $('mtfRsiVal').textContent = '-';
        $('mtfResVal').textContent = '-';
        $('mtfSupVal').textContent = '-';
    }

    // Lider Endeks Rüzgarı Kartı + Göreceli Güç (RS)
    const bd = state.benchData;
    const rsEl = $('benchRsVal');
    if (rsEl) {
        if (!$('chkBench').checked) {
            rsEl.textContent = 'Kapalı';
            rsEl.className = 'font-mono font-bold text-slate-400 tabular-nums';
        } else if (bd && bd.exempt) {
            rsEl.textContent = 'Uygulanmaz';
            rsEl.className = 'font-mono font-bold text-slate-400 tabular-nums';
        } else if (bd && bd.isSelf) {
            rsEl.textContent = 'Doğrudan Lider';
            rsEl.className = 'font-mono font-bold text-sky-300 tabular-nums';
        } else if (a.relStrength) {
            const rs = a.relStrength;
            const sign = rs.rsChg20Pct >= 0 ? '+' : '';
            rsEl.textContent = `${rs.label} (${sign}${rs.rsChg20Pct.toFixed(1)}%)`;
            rsEl.className = `font-mono font-bold tabular-nums ${
                rs.status === 'LEADER' ? 'text-emerald-400' : rs.status === 'LAGGARD' ? 'text-rose-400' : 'text-slate-300'
            }`;
        } else {
            rsEl.textContent = state.activeSource === 'CSV' ? 'CSV' : '-';
            rsEl.className = 'font-mono font-bold text-slate-400 tabular-nums';
        }
    }
    if (!$('chkBench').checked) {
        $('benchTrendBadge').textContent = 'KAPALI';
        $('benchTrendBadge').className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-card text-slate-400 border border-borderc';
        $('benchSymbolVal').textContent = '-';
        $('benchRsiVal').textContent = '-';
        $('benchChgVal').textContent = '-';
        $('benchImpactText').textContent = 'Endeks rüzgarı filtresi kapalı.';
    } else if (bd && bd.exempt) {
        $('benchCardTitle').textContent = `Lider Endeks (${bd.market})`;
        $('benchTrendBadge').textContent = 'BAĞIMSIZ';
        $('benchTrendBadge').className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-card text-slate-300 border border-borderc';
        $('benchSymbolVal').textContent = 'Yok';
        $('benchRsiVal').textContent = '-';
        $('benchChgVal').textContent = '-';
        $('benchChgVal').className = 'font-semibold block mt-0.5 text-slate-400';
        $('benchImpactText').textContent = `Bu varlık (${bd.market}) hisse endekslerinden bağımsızdır; SPY/BIST rüzgar katsayısı uygulanmaz (0 puan).`;
    } else if (bd) {
        $('benchCardTitle').textContent = `Lider Endeks (${bd.market})`;
        $('benchTrendBadge').textContent = bd.isSelf ? `LİDER (${bd.trend})` : bd.trend;
        $('benchTrendBadge').className = `text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
            bd.trend === 'BOĞA' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' :
            bd.trend === 'AYI' ? 'bg-rose-500/15 text-rose-300 border-rose-500/35' :
            'bg-card text-slate-400 border-borderc'
        }`;
        $('benchSymbolVal').textContent = bd.symbol;
        $('benchRsiVal').textContent = Number.isFinite(bd.lastRsi) ? bd.lastRsi.toFixed(1) : '-';
        $('benchChgVal').textContent = `${bd.chg20 >= 0 ? '+' : ''}${bd.chg20.toFixed(2)}%`;
        $('benchChgVal').className = `font-semibold block mt-0.5 ${bd.chg20 >= 0 ? 'text-emerald-400' : 'text-rose-400'}`;
        if (bd.isSelf) {
            $('benchImpactText').textContent = `Şu an doğrudan piyasa lideri (${bd.symbol}) inceleniyor; ekstra katsayı uygulanmaz.`;
        } else if (a.benchStatus === 'tailwind') {
            $('benchImpactText').textContent = `✓ Kurulum yönü ${bd.symbol} trendiyle uyumlu (+5 puan rüzgar desteği).`;
        } else if (a.benchStatus === 'headwind') {
            $('benchImpactText').textContent = `⚠ Dikkat: ${bd.symbol} ters yönde (${bd.trend}) — rüzgara karşı işlem riski (-10 puan).`;
        } else {
            $('benchImpactText').textContent = `${bd.symbol} nötr bölgede veya aktif formasyon yönü yok (0 puan).`;
        }
    } else {
        $('benchCardTitle').textContent = 'Lider Endeks Rüzgarı';
        $('benchTrendBadge').textContent = state.activeSource === 'CSV' ? 'CSV' : 'YÜKLENİYOR';
        $('benchTrendBadge').className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-card text-slate-400 border border-borderc';
        $('benchSymbolVal').textContent = '-';
        $('benchRsiVal').textContent = '-';
        $('benchChgVal').textContent = '-';
        $('benchImpactText').textContent = state.activeSource === 'CSV'
            ? 'CSV modunda endeks verisi devre dışıdır.'
            : 'Lider endeks verisi çekiliyor...';
    }

    // Potansiyel Etki & Tahmin Kartları
    renderImpactCard();
    renderForecastCard();

    // Birleşik Güven Skoru
    $('totalScoreVal').textContent = a.totalScore;
    $('scorePatVal').textContent = `${a.patScore}/35`;
    if (a.candleConflict) {
        $('scoreCdlVal').textContent = `${a.cdlMod}/35 (Ters)`;
        $('scoreCdlVal').className = 'text-rose-400 font-bold';
    } else {
        $('scoreCdlVal').textContent = `${a.cdlScore}/35`;
        $('scoreCdlVal').className = 'text-slate-200';
    }
    $('scoreRsiVal').textContent = `${a.rsiScore}/30`;
    $('scoreMtfVal').textContent = a.mtfMod > 0 ? `+${a.mtfMod}` : `${a.mtfMod}`;
    $('scoreMtfVal').className = a.mtfMod > 0 ? 'text-emerald-400' : a.mtfMod < 0 ? 'text-rose-400' : 'text-slate-400';
    $('scoreBenchVal').textContent = a.benchMod > 0 ? `+${a.benchMod}` : `${a.benchMod}`;
    $('scoreBenchVal').className = a.benchMod > 0 ? 'text-emerald-400' : a.benchMod < 0 ? 'text-rose-400' : 'text-slate-400';
    const qMod = a.qualMods ? a.qualMods.totalMod : 0;
    if ($('scoreQualityVal')) {
        $('scoreQualityVal').textContent = qMod > 0 ? `+${qMod}` : `${qMod}`;
        $('scoreQualityVal').className = qMod > 0 ? 'text-emerald-400' : qMod < 0 ? 'text-rose-400' : 'text-slate-400';
    }
    const iMod = Number(a.impactMod) || 0;
    if ($('scoreImpactVal')) {
        $('scoreImpactVal').textContent = (!$('chkImpact') || $('chkImpact').checked)
            ? (iMod > 0 ? `+${iMod}` : `${iMod}`)
            : '0 (Kapalı)';
        $('scoreImpactVal').className = iMod > 0 ? 'text-emerald-400' : iMod < 0 ? 'text-rose-400' : 'text-slate-400';
    }
    $('totalScoreBar').style.width = `${a.totalScore}%`;
    $('totalScoreBar').className = `h-full rounded-full transition-all duration-300 ${
        a.totalScore >= 75 ? 'bg-emerald-400' : a.totalScore >= 50 ? 'bg-amber-400' : 'bg-rose-400'
    }`;

    // Kalkan Rozetleri
    const badges = [];
    if (a.isPreliminary) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40">⏳ Ön Sinyal (Mum Kapanmadı)</span>');
    if (a.pat && a.pat.retestConfirmed) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/40">✓ Retest Onaylı</span>');
    if (a.pat && a.pat.liquiditySweep && a.plan && a.pat.liquiditySweep.dir === a.plan.dir) {
        badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40">🎯 Likidite Süpürme</span>');
    }
    if (a.pat && a.pat.isStrongBreakoutClose) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">🔥 Güçlü Kapanış (${Math.round(a.pat.clv * 100)}% • ${a.pat.rvol}x)</span>`);
    }
    if (a.qualMods && a.qualMods.regimeAligned && a.adx && Number.isFinite(a.adx.last.adx)) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">✓ ADX Trend (${a.adx.last.adx.toFixed(0)})</span>`);
    }
    if (a.squeeze && a.squeeze.isSqueeze) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">⚡ Squeeze (%${a.squeeze.pct})</span>`);
    if (a.benchStatus === 'tailwind' && bd) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">✓ ${escHtml(bd.symbol)} Uyumlu</span>`);
    if (a.benchStatus === 'headwind' && bd) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ ${escHtml(bd.symbol)} Ters Rüzgar</span>`);
    if (a.qualMods && a.qualMods.chopShieldTriggered) {
        const ch = a.chopProfile || {};
        const chInfo = ch.isMeanReverting
            ? `Testere Kalkanı (VR ${ch.vr})`
            : `Yatay Kalkan (Verim ${Number.isFinite(ch.er) ? Math.round(ch.er * 100) + '%' : '-'})`;
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40" title="Yatay / geri dönüşlü piyasa tespit edildi — güçlü kurumsal hacim olmadan 70+ sinyale izin verilmez">🛡 ${chInfo}</span>`);
    } else if (a.qualMods && a.qualMods.isChoppyMarket && a.adx && Number.isFinite(a.adx.last.adx)) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40">⚠ Yatay Testere (ADX ${a.adx.last.adx.toFixed(0)})</span>`);
    }
    if (a.qualMods && a.qualMods.btStatus === 'strong' && a.qualMods.btLabel) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/40">${escHtml(a.qualMods.btLabel)}</span>`);
    }
    if (a.qualMods && a.qualMods.btStatus === 'weak' && a.qualMods.btLabel) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">${escHtml(a.qualMods.btLabel)}</span>`);
    }
    if (a.impactReport && Array.isArray(a.impactReport.shields)) {
        a.impactReport.shields.forEach(sh => {
            const cls = sh.tone === 'emerald'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : sh.tone === 'amber'
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                : 'bg-rose-500/15 text-rose-300 border-rose-500/40';
            badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${cls}">${escHtml(sh.text)}</span>`);
        });
    }
    const secInfo = getStockSectorBadgeInfo(state.symbol, state.sectorReport, state.symbolInfo && state.symbolInfo.sector);
    if (secInfo) {
        const secCls = secInfo.tone === 'emerald'
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
            : secInfo.tone === 'rose'
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                : 'bg-slate-500/15 text-slate-300 border-slate-500/35';
        badges.push(`<span data-active-sector-shield="1" class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${secCls}" data-tip-title="${escHtml(secInfo.fullBadge)}" data-tip="${escHtml(secInfo.tip)}">${escHtml(secInfo.fullBadge)}</span>`);
    }
    if (a.qualMods && a.qualMods.rsLeader && a.relStrength) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">🏆 Piyasa Lideri (RS ${a.relStrength.rsChg20Pct >= 0 ? '+' : ''}${a.relStrength.rsChg20Pct.toFixed(1)}%)</span>`);
    }
    if (a.qualMods && a.qualMods.rsLaggard && a.relStrength) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Piyasadan Zayıf (RS ${a.relStrength.rsChg20Pct.toFixed(1)}%)</span>`);
    }
    if (a.rsi && a.rsi.momentumShift) {
        const ms = a.rsi.momentumShift;
        const msAligned = a.plan && ms.dir === a.plan.dir;
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${msAligned ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' : 'bg-amber-500/15 text-amber-300 border-amber-500/40'}">${msAligned ? '✓' : '⚠'} ${escHtml(ms.label)}</span>`);
    }
    if (a.candle && a.candle.postBreakoutWarning) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Son Mum Ters Dönüş (${escHtml(a.candle.postBreakoutWarning.name)})</span>`);
    }
    if (a.candleConflict) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Ters Mum Çelişkisi (-10)</span>');
    if (a.mcStopRiskHigh) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40" title="500 senaryolu olasılık simülasyonunda önce Stop olma riski TP1 olasılığından en az 15 puan yüksek — puan 66 ile sınırlandı">⚠ Yüksek Stop Riski (Sim.)</span>');
    if (a.qualMods && a.qualMods.ema50Against && !(a.pat && a.pat.chartShape && a.pat.chartShape.kind === 'reversal')) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40" title="Fiyat EMA50 ana trendinin ters tarafında — 70+ güçlü sinyal sınırlandı">⚠ EMA50 Ters Taraf</span>');
    if (a.pat && a.pat.failedBreakout) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Sahte Kırılım (İçeri Döndü)</span>');
    if (a.pat && a.pat.isWeakCloseTrap) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Fitilli Tuzak Kapanış</span>');
    if (a.pat && a.pat.isWeakBreakout) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Cılız Kırılım</span>');
    if (a.pat && a.pat.isExhaustionBreakout) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40">⚠ Tükeniş Kırılımı (Retest Bekle)</span>');
    if (a.plan && a.plan.lowRR) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ ${a.plan.lowRr1 ? 'İlk Hedef R:R Düşük' : 'Düşük R:R (<1.5)'}</span>`);
    if (a.scoreCapped) {
        const capHint = a.capReasons && a.capReasons.length ? `: ${escHtml(a.capReasons[0])}` : '';
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40" title="${escHtml((a.capReasons || []).join(' • '))}">🔒 Güvenlik Tavanı (${a.rawScore}→${a.totalScore}${capHint})</span>`);
    }
    $('shieldBadgesRow').innerHTML = badges.join('');

    const vBadge = $('verdictBadge');
    const vBox = $('verdictNoticeBox');
    if (!a.pat) {
        vBadge.textContent = 'PAS GEÇ / FORMASYON YOK';
        vBadge.className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-card border border-borderc text-slate-400';
        vBox.className = 'mt-2 p-2.5 rounded-xl border bg-card border-borderc text-xs text-slate-300 leading-snug';
        vBox.textContent = state.mode === 'manual'
            ? 'Grafik üzerinde 4 nokta (U1, U2, L1, L2) seçerek manuel formasyonunuzu teyit edin.'
            : 'Sıkı gövde ihlali, gerçek daralma ve temas dağılımı kurallarını geçen temiz bir formasyon bulunamadı. Pivot hassasiyetini değiştirebilir veya Manuel 4 Nokta kullanabilirsiniz.';
    } else if (a.totalScore >= 75) {
        vBadge.textContent = 'YÜKSEK GÜVEN';
        vBadge.className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300';
        vBox.className = 'mt-2 p-2.5 rounded-xl border bg-emerald-500/10 border-emerald-500/35 text-xs text-emerald-200 leading-snug';
        vBox.textContent = `✓ Katmanlar uyumlu (${a.pat.name} + ${a.candle.name} + RSI/MTF). İşlem planındaki Kırılan Çizgi+ATR SL ve sabit TP1/TP2 seviyeleri değerlendirilebilir.`;
    } else if (a.totalScore >= 50) {
        const waitingBreakout = Boolean(a.pat && a.pat.breakoutIdx === null);
        vBadge.textContent = a.isPreliminary ? 'ÖN SİNYAL (BEKLE)' : waitingBreakout ? 'İZLEME (KIRILIM BEKLİYOR)' : 'ORTA GÜVEN / EK ONAY';
        vBadge.className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300';
        vBox.className = 'mt-2 p-2.5 rounded-xl border bg-amber-500/10 border-amber-500/35 text-xs text-amber-200 leading-snug';
        vBox.textContent = a.isPreliminary
            ? '⏳ Kırılım henüz kapanmamış canlı mumda oluştu. Sahte kırılım riskine karşı mum kapanışını bekleyin.'
            : waitingBreakout
            ? '👀 Formasyon hazır ancak henüz teyitli kırılım gerçekleşmedi. Kırılım kapanışı gelmeden erken giriş yapmayın.'
            : a.candle && a.candle.postBreakoutWarning
            ? `⚠ Kırılım sonrası son mumda ters dönüş uyarısı (${a.candle.postBreakoutWarning.name}) oluştu; temkinli olun.`
            : a.candleConflict
            ? '⚠ Son mum formasyon yönünün tersine işaret veriyor; ek onay ve temiz kapanış bekleyin.'
            : (a.capReasons && a.capReasons.length)
            ? `⚠ Güvenlik süzgeci devrede (${a.capReasons.join(' • ')}). Ek teyit veya daha temiz giriş bekleyin.`
            : 'Formasyon geçerli ancak kırılım hacmi, R:R oranı, MTF veya Endeks Rüzgarı katmanlarından biri tam onay vermiyor.';
    } else {
        vBadge.textContent = 'ZAYIF / ÇELİŞKİLİ';
        vBadge.className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-300';
        vBox.className = 'mt-2 p-2.5 rounded-xl border bg-rose-500/10 border-rose-500/35 text-xs text-rose-200 leading-snug';
        vBox.textContent = a.candleConflict
            ? '⚠ Mum teyidi formasyon yönüyle ters düşüyor; tuzak riski yüksek.'
            : a.conflict
            ? '⚠ Fiyat yönü ile RSI uyumsuzluğu çelişiyor; sahte kırılım riski yüksek.'
            : 'Üst zaman dilimi veya endeks rüzgarı ters yönde / teyit zayıf. İşlemden kaçının.';
    }

    // 1. Fiyat Formasyonu Kartı
    const patHelp = $('activePatternHelpBtn');
    const histGradeBtn = $('patternHistGradeBtn');
    if (a.pat) {
        $('patternStatusBadge').textContent = a.pat.breakoutDir ? 'Kırılım Var' : 'Sıkışma';
        $('patternStatusBadge').className = `text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
            a.pat.breakoutDir
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : 'bg-sky-500/15 text-sky-300 border-sky-500/35'
        }`;
        $('patternNameText').textContent = a.pat.name;
        patHelp.dataset.concept = a.pat.conceptKey;
        patHelp.classList.remove('hidden');
        $('patternBiasBadge').textContent = a.pat.bias;

        const patDir = a.pat.breakoutDir || (a.plan ? a.plan.dir : null) || (a.pat.bias && String(a.pat.bias).toUpperCase().includes('AYI') ? 'bear' : 'bull');
        const activePrc = lookupPatternReportCard(state.patternReportStore, {
            symbol: state.symbol,
            tf: state.timeframe,
            patternName: a.pat.name,
            conceptKey: a.pat.conceptKey,
            dir: patDir
        });
        state.activePatternReportCard = activePrc;
        if (histGradeBtn) {
            const gm = activePrc.gradeMeta;
            const icon = activePrc.grade === 'A' ? '🏅'
                : activePrc.grade === 'B' ? '🔷'
                : activePrc.grade === 'C' ? '🟡'
                : activePrc.grade === 'D' ? '🔴'
                : activePrc.grade === 'LOW_DATA' ? '⏳'
                : '📊';
            histGradeBtn.textContent = `${icon} ${gm.badgeText}`;
            histGradeBtn.className = `text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border transition cursor-pointer ${gm.pillCls}`;
            histGradeBtn.title = buildPatternReportTooltip(activePrc);
            histGradeBtn.classList.remove('hidden');
        }

        $('patternMetricsLine').textContent = `Kalite: %${a.pat.quality} • Örtüşme: %${a.pat.overlapPct} • Temas: Üst ${a.pat.upperTouch} / Alt ${a.pat.lowerTouch} • İhlal: G${a.pat.bodyBreach}/F${a.pat.wickBreach} • Hacim Daralması: %${a.pat.volContractPct}`;
        const clvTxt = a.pat.breakoutDir && Number.isFinite(a.pat.clv)
            ? ` • CLV: %${Math.round(a.pat.clv * 100)} (${a.pat.rvol}x RVOL)`
            : '';
        $('patternShieldLine').textContent = `Squeeze: ${a.squeeze.isSqueeze ? 'Aktif (%' + a.squeeze.pct + ')' : 'Normal (%' + a.squeeze.pct + ')'} • Kırılım: ${a.pat.breakoutDir ? a.pat.breakoutAtrRatio.toFixed(2) + 'x ATR' : '-'}${clvTxt} • Retest: ${a.pat.retestConfirmed ? 'Onaylı ✓' : 'Yok'}`;
        const isRev = Boolean(a.pat.chartShape && a.pat.chartShape.kind === 'reversal');
        const dispRes = isRev && a.pat.chartShape.dir === 'bear'
            ? (a.pat.conceptKey === 'inv_cup_handle' && a.pat.u2 ? a.pat.u2.price : a.pat.initRes)
            : a.pat.curRes;
        const dispSup = isRev && a.pat.chartShape.dir === 'bull'
            ? (a.pat.conceptKey === 'cup_handle' && a.pat.l2 ? a.pat.l2.price : a.pat.initSup)
            : a.pat.curSup;
        $('patResPrice').textContent = fmtPrice(dispRes);
        $('patSupPrice').textContent = fmtPrice(dispSup);
    } else {
        state.activePatternReportCard = null;
        if (histGradeBtn) histGradeBtn.classList.add('hidden');
        $('patternStatusBadge').textContent = 'Pas Geç';
        $('patternStatusBadge').className = 'text-[11px] font-semibold px-2 py-0.5 rounded-full bg-card text-slate-400 border border-borderc';
        $('patternNameText').textContent = state.mode === 'manual' ? '4 Nokta Seçimi Bekleniyor' : 'Temiz Formasyon Yok';
        patHelp.classList.add('hidden');
        $('patternBiasBadge').textContent = 'NÖTR';
        $('patternMetricsLine').textContent = 'Kalite: %0 • Örtüşme: - • Temas: - • İhlal: G0/F0';
        $('patternShieldLine').textContent = `Squeeze: ${a.squeeze.isSqueeze ? 'Aktif (%' + a.squeeze.pct + ')' : 'Normal (%' + a.squeeze.pct + ')'} • Kırılım Gücü: - • Retest: -`;
        $('patResPrice').textContent = '-';
        $('patSupPrice').textContent = '-';
    }

    // 2. Mum & Hacim Teyidi Kartı
    const cdlHelp = $('activeCandleHelpBtn');
    $('candleStatusBadge').textContent = a.candle.found ? 'Teyit Alındı' : 'Bekleniyor';
    $('candleStatusBadge').className = `text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
        a.candle.found
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
            : 'bg-card text-slate-400 border-borderc'
    }`;
    $('candleNameText').textContent = a.candle.name;
    if (cdlHelp) {
        if (a.candle.found && a.candle.conceptKey) {
            cdlHelp.dataset.concept = a.candle.conceptKey;
            cdlHelp.classList.remove('hidden');
        } else {
            cdlHelp.classList.add('hidden');
        }
    }
    $('candleVolBadge').textContent = a.candle.found ? `${a.candle.volRatio.toFixed(2)}x Hacim` : 'Hacim: -';
    $('candleDescText').textContent = a.candle.desc;

    // 3. RSI Kartı
    $('rsiCardValBadge').textContent = Number.isFinite(a.rsi.lastRSI) ? `RSI: ${a.rsi.lastRSI.toFixed(1)}` : 'RSI: -';
    $('rsiZoneText').textContent = a.rsi.zoneLabel;
    $('rsiZoneText').className = `font-semibold block mt-0.5 ${a.rsi.zoneCls}`;
    $('rsiMom50Text').textContent = Number.isFinite(a.rsi.lastRSI) ? (a.rsi.lastRSI >= 50 ? '50 Üstü Boğa' : '50 Altı Ayı') : '-';
    $('rsiSignalsList').innerHTML = a.rsi.signals.length
        ? a.rsi.signals.map(s => `
            <div class="p-2 rounded-xl border text-[11px] ${
                s.dir === 'bull'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
            }">
                <div class="font-bold">${escHtml(s.title)}</div>
                <div class="opacity-85 mt-0.5">${escHtml(s.desc)}</div>
            </div>`).join('')
        : '<div class="text-[11px] text-slate-400 text-center py-2.5 bg-appbg/60 rounded-xl border border-borderc/60">Görüş hattı temiz aktif RSI uyumsuzluğu yok.</div>';

    // 4. İşlem Planı Kartı (Düzeltme 1 + Düzeltme 2 + Supertrend Kâr Takibi)
    const guardBox = $('planGuardNotice');
    const statusBox = $('planPriceStatusBox');
    const trailingBox = $('planTrailingBox');
    const entryLabelEl = $('planEntryLabel');
    const slLabelEl = $('planSlLabel');

    if (a.plan) {
        const pl = a.plan;
        $('planDirBadge').textContent = pl.dir === 'bull' ? 'LONG' : 'SHORT';
        $('planDirBadge').className = `font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${
            pl.dir === 'bull'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
        }`;
        if (entryLabelEl) entryLabelEl.textContent = pl.entryLabel;
        if (slLabelEl) {
            const m = pl.slMeta;
            if (m) {
                const extras = [];
                if (m.roundProtected) extras.push(`${m.roundProtected} Korumalı`);
                else if (m.wickAdjusted) extras.push('Fitil Korumalı');
                const tag = extras.length ? ` • ${extras[0]}` : '';
                slLabelEl.textContent = `STOP-LOSS (${(m.anchorLabel || 'YAPISAL').toLocaleUpperCase('tr-TR')}${tag})`;
                slLabelEl.title = `Stop mesafesi: ${m.atrMultiple}×ATR${m.roundProtected ? ` • ${m.roundProtected} psikolojik yuvarlak sayı arkasına alındı` : ''}${m.wickAdjusted ? ' • Fitilli/oynak piyasa tamponu eklendi' : ''}`;
            } else {
                slLabelEl.textContent = pl.hasBreakout ? 'STOP-LOSS (KIRILAN ÇİZGİ+ATR)' : 'STOP-LOSS (YAPISAL+ATR)';
            }
        }
        $('planEntryVal').textContent = fmtPrice(pl.entry);
        $('planAtrInfo').textContent = pl.hasBreakout
            ? `Kırılım ATR: ${fmtPrice(pl.refAtr)}`
            : `ATR(14): ${fmtPrice(pl.refAtr)}`;
        $('planSlVal').textContent = fmtPrice(pl.sl);
        const slAtrTxt = pl.slMeta && pl.slMeta.atrMultiple ? ` · ${pl.slMeta.atrMultiple}×ATR` : '';
        $('planSlPct').textContent = `${pl.slPct >= 0 ? '+' : ''}${pl.slPct.toFixed(2)}%${slAtrTxt}`;
        $('planTp1Val').textContent = fmtPrice(pl.tp1);
        $('planTp1Pct').textContent = `${pl.tp1Pct >= 0 ? '+' : ''}${pl.tp1Pct.toFixed(2)}%`;
        $('planRr1Val').textContent = `R:R 1:${pl.rr1.toFixed(2)}`;
        $('planTp2Val').textContent = fmtPrice(pl.tp2);
        $('planTp2Pct').textContent = `${pl.tp2Pct >= 0 ? '+' : ''}${pl.tp2Pct.toFixed(2)}%`;
        $('planRr2Val').textContent = `R:R 1:${pl.rr2.toFixed(2)}`;

        if (statusBox && pl.priceStatus) {
            const ps = pl.priceStatus;
            const liveDiffStr = pl.hasBreakout
                ? `Canlı: ${fmtPrice(pl.lastClose)} (${ps.diffPct >= 0 ? '+' : ''}${ps.diffPct.toFixed(2)}%)`
                : `Canlı: ${fmtPrice(pl.lastClose)}`;
            statusBox.innerHTML = `
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-semibold">${escHtml(ps.text)}</span>
                    <span class="font-mono text-[10px] opacity-90 tabular-nums">${liveDiffStr}</span>
                </div>`;
            statusBox.className = `mt-2 p-2 rounded-xl border text-[11px] leading-snug ${getPriceStatusBadgeClasses(ps.tone)}`;
            statusBox.classList.remove('hidden');
        }

        if (trailingBox) {
            const tr = pl.trailingRunner;
            const isStoppedOut = Boolean(pl.priceStatus && pl.priceStatus.code === 'sl_zone');
            if (tr && tr.ready && !isStoppedOut) {
                const lockedBadge = tr.aboveBreakeven && tr.lockedR > 0
                    ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 font-mono text-[10px] font-bold">+${tr.lockedR.toFixed(2)}R Kilitli</span>`
                    : `<span class="px-1.5 py-0.5 rounded bg-card/80 text-slate-300 border border-borderc font-mono text-[10px]">Başabaş Tabanı</span>`;
                let toneCls;
                let noteTxt;
                if (tr.flippedAgainst) {
                    toneCls = 'bg-amber-500/10 border-amber-500/35 text-amber-200';
                    noteTxt = tr.tp1Reached
                        ? `Supertrend (${fmtPrice(tr.stLine)}) işlem yönüne ters döndü — kalan %80 için kârı koruyup çıkış değerlendirilebilir.`
                        : `Supertrend (${fmtPrice(tr.stLine)}) şu an ters yönde; TP1 görülünce kalan %80 en az başabaş (${fmtPrice(tr.activeStop)}) seviyesinde korunur.`;
                } else if (tr.tp1Reached || tr.aboveBreakeven) {
                    toneCls = 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100';
                    noteTxt = tr.tp1Reached
                        ? `TP1 görüldü ✓ Kalan %80'i sabit TP2'de kesmek yerine Supertrend (${fmtPrice(tr.stLine)}) ile sür.`
                        : `Supertrend (${fmtPrice(tr.stLine)}) şimdiden kâr bölgesinde; TP1 sonrası kalan %80 için hazır takip stopu.`;
                } else {
                    toneCls = 'bg-appbg/80 border-emerald-500/25 text-slate-200';
                    noteTxt = `TP1'de %20 kâr al; kalan %80'i en az başabaş (${fmtPrice(pl.entry)}) tabanıyla Supertrend (${fmtPrice(tr.stLine)}) üzerinden taşı.`;
                }
                trailingBox.innerHTML = `
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <span class="inline-flex items-center gap-1 font-semibold text-[10px] uppercase tracking-wide text-emerald-300">
                            <span>🚀 TP1 Sonrası Kalan %80 Takip (Supertrend 10, 3)</span>
                            <button type="button" data-concept="supertrend_runner" class="help-dot help-dot-xs" aria-label="Supertrend takip açıklaması">?</button>
                        </span>
                        <span class="inline-flex items-center gap-1.5">
                            <span class="font-mono font-bold text-white text-xs tabular-nums">${fmtPrice(tr.activeStop)}</span>
                            ${lockedBadge}
                        </span>
                    </div>
                    <div class="text-[10px] opacity-90 mt-1 leading-snug">${noteTxt}</div>`;
                trailingBox.className = `mt-2 p-2.5 rounded-xl border text-[11px] leading-snug ${toneCls}`;
                trailingBox.classList.remove('hidden');
            } else {
                trailingBox.classList.add('hidden');
            }
        }

        const notes = [];
        if (pl.lowRR) notes.push('⚠ Risk/Ödül oranı 1:1.5 altında; profesyonel kurala göre bu kurulumda risk yüksek.');
        if (pl.mtfCapped) notes.push('ℹ Hedef, önünde yer alan yakın MTF Direnç/Destek duvarına göre otomatik sınırlandı.');
        if (notes.length) {
            guardBox.textContent = notes.join(' ');
            guardBox.className = `mt-2 p-2 rounded-xl border text-[11px] leading-snug ${
                pl.lowRR ? 'bg-rose-500/10 border-rose-500/35 text-rose-200' : 'bg-sky-500/10 border-sky-500/35 text-sky-200'
            }`;
            guardBox.classList.remove('hidden');
        } else {
            guardBox.classList.add('hidden');
        }
    } else {
        $('planDirBadge').textContent = 'BEKLE';
        $('planDirBadge').className = 'font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-card text-slate-400 border border-borderc';
        if (entryLabelEl) entryLabelEl.textContent = 'GİRİŞ (ENTRY)';
        if (slLabelEl) slLabelEl.textContent = 'STOP-LOSS (KIRILAN ÇİZGİ+ATR)';
        $('planEntryVal').textContent = '-';
        $('planAtrInfo').textContent = `ATR(14): ${fmtPrice(a.lastAtr)}`;
        $('planSlVal').textContent = '-';
        $('planSlPct').textContent = '-%';
        $('planTp1Val').textContent = '-';
        $('planTp1Pct').textContent = '-%';
        $('planRr1Val').textContent = 'R:R -';
        $('planTp2Val').textContent = '-';
        $('planTp2Pct').textContent = '-%';
        $('planRr2Val').textContent = 'R:R -';
        if (statusBox) statusBox.classList.add('hidden');
        if (trailingBox) trailingBox.classList.add('hidden');
        guardBox.classList.add('hidden');
    }
    const coachHintEl = $('coachMemoryHint');
    if (coachHintEl) {
        const histStats = state.journal && state.journal.length >= 2 ? analyzeTradingHistory(state.journal) : null;
        const hint = histStats ? getCoachEdgeHintForSetup(a, histStats) : null;
        if (hint) {
            coachHintEl.classList.remove('hidden');
            coachHintEl.className = hint.tone === 'good'
                ? 'mt-2 p-2 rounded-xl border text-[11px] leading-snug bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                : 'mt-2 p-2 rounded-xl border text-[11px] leading-snug bg-amber-500/10 border-amber-500/35 text-amber-200';
            coachHintEl.innerHTML = `<span class="font-bold">${escHtml(hint.badge)}:</span> ${escHtml(hint.text)}`;
        } else {
            coachHintEl.classList.add('hidden');
        }
    }
    const trackBtn = $('trackSignalBtn');
    if (trackBtn) trackBtn.disabled = !a.plan;
    updateRiskSizingUI();

    // 5. Mini Backtest Karnesi
    const bt = a.backtest;
    const btAdapt = $('btAdaptiveNotice');
    if (btAdapt) {
        const bf = a.btFeedback;
        if (bf && bf.status !== 'neutral' && bf.label) {
            btAdapt.textContent = `${bf.label} (${bf.closed} kapalı işlem • Net ${bf.netR >= 0 ? '+' : ''}${bf.netR.toFixed(2)}R • Skor etkisi: ${bf.mod > 0 ? '+' : ''}${bf.mod})`;
            btAdapt.className = `mb-2 px-2.5 py-1.5 rounded-xl border text-[10px] font-mono leading-snug ${
                bf.status === 'strong'
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
            }`;
            btAdapt.classList.remove('hidden');
        } else if (bt && bt.total > 0 && bt.sampleWarning) {
            btAdapt.textContent = `⚠ Az örneklem (${bt.closed} kapalı işlem < 20) — istatistik güvenilir değil; daha sağlam ölçüm için Toplu Geçmiş Testi'ni kullanın.`;
            btAdapt.className = 'mb-2 px-2.5 py-1.5 rounded-xl border text-[10px] font-mono leading-snug bg-amber-500/10 border-amber-500/35 text-amber-200';
            btAdapt.classList.remove('hidden');
        } else {
            btAdapt.classList.add('hidden');
        }
    }
    if (bt && bt.total > 0) {
        $('btWinRateBadge').textContent = bt.closed > 0 ? `İsabet: %${bt.winRate}` : 'Açık İşlem';
        $('btWinRateBadge').className = `font-mono text-[11px] font-bold px-2 py-0.5 rounded-md border ${
            bt.winRate >= 55 ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' :
            bt.winRate >= 40 ? 'bg-amber-500/15 text-amber-300 border-amber-500/35' :
            'bg-rose-500/15 text-rose-300 border-rose-500/35'
        }`;
        $('btTotalVal').textContent = `${bt.total} (${bt.closed} kapalı)`;
        $('btSplitVal').textContent = bt.timeout > 0
            ? `${bt.tp2} / ${bt.tp1} / ${bt.sl} / ${bt.timeout}ZA`
            : `${bt.tp2} / ${bt.tp1} / ${bt.sl}`;
        $('btNetRVal').textContent = `${bt.netR >= 0 ? '+' : ''}${bt.netR.toFixed(2)}R`;
        $('btNetRVal').className = `font-bold text-xs block mt-0.5 ${
            bt.netR > 0 ? 'text-emerald-400' : bt.netR < 0 ? 'text-rose-400' : 'text-slate-300'
        }`;
        if ($('btPfVal')) {
            const pf = Number(bt.profitFactor || 0);
            $('btPfVal').textContent = bt.closed > 0 ? (pf >= 9.9 ? '∞' : pf.toFixed(2)) : '-';
            $('btPfVal').className = `font-bold text-xs block mt-0.5 ${
                pf >= 1.5 ? 'text-emerald-400' : pf >= 1.0 ? 'text-amber-300' : bt.closed > 0 ? 'text-rose-400' : 'text-slate-400'
            }`;
        }
        if ($('btExpVal')) {
            const exp = Number(bt.expectancyR || 0);
            $('btExpVal').textContent = bt.closed > 0 ? `${exp >= 0 ? '+' : ''}${exp.toFixed(2)}R` : '-';
            $('btExpVal').className = `font-bold text-xs block mt-0.5 ${
                exp > 0 ? 'text-emerald-400' : exp < 0 ? 'text-rose-400' : 'text-slate-300'
            }`;
        }
        if ($('btDdVal')) {
            const dd = Number(bt.maxDrawdownR || 0);
            const st = Number(bt.maxConsecLoss || 0);
            $('btDdVal').textContent = bt.closed > 0 ? `-${dd.toFixed(1)}R (${st} SL)` : '-';
            $('btDdVal').className = `font-bold text-xs block mt-0.5 ${
                dd <= 2.0 ? 'text-slate-200' : dd <= 4.0 ? 'text-amber-300' : 'text-rose-400'
            }`;
        }
        const btRunnerEl = $('btRunnerLine');
        if (btRunnerEl) {
            if (bt.closed > 0 && Number.isFinite(bt.runnerNetR)) {
                const fixedR = Number(bt.netR || 0);
                const runR = Number(bt.runnerNetR || 0);
                const diffR = Number((runR - fixedR).toFixed(2));
                const rPf = Number(bt.runnerProfitFactor || 0);
                const rPfTxt = rPf >= 9.9 ? '∞' : rPf.toFixed(2);
                btRunnerEl.className = `mb-2 px-2.5 py-1.5 rounded-xl border text-[10px] font-mono leading-snug flex items-center justify-between gap-2 flex-wrap ${
                    runR >= fixedR
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-appbg/80 border-borderc text-slate-300'
                }`;
                btRunnerEl.innerHTML = `
                    <span class="inline-flex items-center gap-1">
                        <span>🚀 TP1 Sonrası Supertrend:</span>
                        <b class="${runR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${runR >= 0 ? '+' : ''}${runR.toFixed(2)}R</b>
                        <span class="opacity-80">(KF ${rPfTxt})</span>
                    </span>
                    <span class="inline-flex items-center gap-1">
                        <span class="${diffR > 0 ? 'text-emerald-300 font-bold' : diffR < 0 ? 'text-amber-300' : 'text-slate-400'}">Sabit TP2'ye fark: ${diffR >= 0 ? '+' : ''}${diffR.toFixed(2)}R</span>
                        <button type="button" data-concept="supertrend_runner" class="help-dot help-dot-xs" aria-label="Supertrend takip açıklaması">?</button>
                    </span>`;
                btRunnerEl.classList.remove('hidden');
            } else {
                btRunnerEl.classList.add('hidden');
            }
        }
        $('btWinBar').style.width = `${bt.winRate}%`;
        $('btWinBar').className = `h-full rounded-full transition-all duration-300 ${
            bt.winRate >= 55 ? 'bg-emerald-400' : bt.winRate >= 40 ? 'bg-amber-400' : 'bg-rose-400'
        }`;

        $('btTradesList').innerHTML = bt.trades.map(tr => {
            const outCls = tr.outcome === 'TP2' ? 'bg-purple-500/20 text-purple-300 border-purple-500/40' :
                tr.outcome === 'TP1' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' :
                tr.outcome === 'SL' ? 'bg-rose-500/15 text-rose-300 border-rose-500/35' :
                tr.outcome === 'TIMEOUT' ? 'bg-amber-500/15 text-amber-300 border-amber-500/35' :
                'bg-card text-slate-300 border-borderc';
            const outTxt = tr.outcome === 'TP2' ? 'TP2 ✓' : tr.outcome === 'TP1' ? 'TP1 ✓' : tr.outcome === 'SL' ? 'SL ✕' : tr.outcome === 'TIMEOUT' ? 'SÜRE ⏱' : 'AÇIK';
            return `
            <div class="px-2.5 py-1.5 rounded-xl bg-appbg/80 border border-borderc/70 flex items-center justify-between gap-2 font-mono">
                <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                        <span class="text-[10px] font-bold ${tr.dir === 'bull' ? 'text-emerald-400' : 'text-rose-400'}">${tr.dir === 'bull' ? 'LONG' : 'SHORT'}</span>
                        <span class="text-slate-200 font-sans font-semibold truncate">${escHtml(tr.name)}</span>
                    </div>
                    <span class="text-[10px] text-slate-500">${fmtDate(tr.time, intraday)}</span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <span class="text-[10px] font-bold ${tr.rVal > 0 ? 'text-emerald-400' : tr.rVal < 0 ? 'text-rose-400' : 'text-slate-400'}">${tr.rVal > 0 ? '+' : ''}${tr.rVal.toFixed(2)}R</span>
                    <span class="text-[10px] font-bold px-1.5 py-0.5 rounded border ${outCls}">${outTxt}</span>
                </div>
            </div>`;
        }).join('');
    } else {
        $('btWinRateBadge').textContent = 'Sinyal Yok';
        $('btWinRateBadge').className = 'font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-card text-slate-400 border border-borderc';
        $('btTotalVal').textContent = '0';
        $('btSplitVal').textContent = '0 / 0 / 0';
        $('btNetRVal').textContent = '0.00R';
        $('btNetRVal').className = 'text-slate-400 font-bold text-xs block mt-0.5';
        if ($('btPfVal')) { $('btPfVal').textContent = '-'; $('btPfVal').className = 'text-slate-400 font-bold text-xs block mt-0.5'; }
        if ($('btExpVal')) { $('btExpVal').textContent = '-'; $('btExpVal').className = 'text-slate-400 font-bold text-xs block mt-0.5'; }
        if ($('btDdVal')) { $('btDdVal').textContent = '-'; $('btDdVal').className = 'text-slate-400 font-bold text-xs block mt-0.5'; }
        if ($('btRunnerLine')) $('btRunnerLine').classList.add('hidden');
        $('btWinBar').style.width = '0%';
        $('btTradesList').innerHTML = `<div class="text-slate-400 text-center py-2.5 bg-appbg/60 rounded-xl border border-borderc/60">Son ${state.bars.length} barda sıkı filtreleri geçen geçmiş kırılım bulunamadı.</div>`;
    }
    renderOptionsPlannerCard();
    renderAiAnalystCard();
}

// =====================================================================
// ÜÇLÜ ABD PİYASA REJİMİ KALKANI (SPY • QQQ • ^VIX) & OPSİYON KONTRAT REHBERİ
// =====================================================================
function renderUsTripleRegimeBar() {
    const r = state.usTripleRegime;
    const verdictEl = $('usRegimeVerdictPill');
    const spyEl = $('usRegimeSpyPill');
    const qqqEl = $('usRegimeQqqPill');
    const vixEl = $('usRegimeVixPill');
    const noteEl = $('usRegimeOptionsNote');
    if (!verdictEl) return;

    if (!r) {
        verdictEl.textContent = 'Worker bekleniyor';
        verdictEl.className = 'px-2 py-0.5 rounded-md border border-borderc bg-card text-slate-400 font-mono text-[10px] font-bold';
        return;
    }

    const vCls = r.tone === 'emerald'
        ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/45'
        : r.tone === 'rose'
            ? 'bg-rose-500/20 text-rose-200 border-rose-500/45'
            : 'bg-amber-500/15 text-amber-200 border-amber-500/45';
    verdictEl.textContent = r.badge;
    verdictEl.className = `px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${vCls}`;
    verdictEl.dataset.tipTitle = '🛡️ Üçlü ABD Rejim Kararı';
    verdictEl.dataset.tip = r.guidance;

    const fmtIdxPill = (el, idx) => {
        if (!el) return;
        if (!idx) { el.textContent = `${el.id.includes('Spy') ? 'SPY' : 'QQQ'}: —`; return; }
        const ok = idx.above50 === true;
        const sgn = idx.dist50Pct >= 0 ? '+' : '';
        el.textContent = `${idx.symbol} ${ok ? '▲' : '▼'} ${sgn}${idx.dist50Pct}% EMA50`;
        el.className = `px-2 py-0.5 rounded-md border font-mono text-[10px] font-semibold ${ok ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/35' : 'bg-rose-500/12 text-rose-300 border-rose-500/35'}`;
    };
    fmtIdxPill(spyEl, r.spy);
    fmtIdxPill(qqqEl, r.qqq);

    if (vixEl) {
        if (r.vix) {
            const vixToneCls = r.vix.band === 'low'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/35'
                : r.vix.band === 'high'
                    ? 'bg-rose-500/15 text-rose-200 border-rose-500/45 font-bold'
                    : 'bg-sky-500/10 text-sky-300 border-sky-500/35';
            vixEl.textContent = r.vix.label;
            vixEl.className = `px-2 py-0.5 rounded-md border font-mono text-[10px] ${vixToneCls}`;
            vixEl.dataset.tipTitle = '^VIX Korku & Opsiyon Primi';
            vixEl.dataset.tip = r.vix.optionsNote;
        } else {
            vixEl.textContent = 'VIX: —';
        }
    }
    if (noteEl) noteEl.textContent = r.optionsNote || r.guidance || '';

    const flexEl = $('flexMacroShieldPill');
    const flex = state.flexibleMacroShield;
    if (flexEl && flex) {
        const fCls = flex.tone === 'emerald'
            ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/45'
            : flex.tone === 'rose'
                ? 'bg-rose-500/20 text-rose-200 border-rose-500/45'
                : 'bg-card text-slate-300 border-borderc';
        flexEl.textContent = flex.badge;
        flexEl.className = `px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${fCls}`;
        flexEl.dataset.tipTitle = '🛡️ Esnek Makro Kalkan (Faz 4)';
        flexEl.dataset.tip = flex.summary;
    }
}

function renderHudSectorBadge() {
    const hudEl = $('hudSectorBadge');
    const activeDir = (state.analysis && state.analysis.dir) || 'bull';
    const secInfo = getStockSectorBadgeInfo(state.symbol, state.sectorReport, state.symbolInfo && state.symbolInfo.sector, activeDir);
    if (hudEl) {
        if (!secInfo) {
            hudEl.classList.add('hidden');
            hudEl.textContent = '';
        } else {
            const cls = secInfo.tone === 'emerald'
                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40'
                : secInfo.tone === 'rose'
                    ? 'bg-rose-500/15 text-rose-200 border-rose-500/40'
                    : 'bg-slate-500/15 text-slate-300 border-slate-500/35';
            hudEl.textContent = secInfo.shortBadge;
            hudEl.className = `text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${cls}`;
            hudEl.dataset.tipTitle = secInfo.fullBadge;
            hudEl.dataset.tip = secInfo.tip;
        }
    }
    const row = $('shieldBadgesRow');
    if (row) {
        const existing = row.querySelector('[data-active-sector-shield="1"]');
        if (!secInfo) {
            if (existing) existing.remove();
        } else {
            const secCls = secInfo.tone === 'emerald'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : secInfo.tone === 'rose'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    : 'bg-slate-500/15 text-slate-300 border-slate-500/35';
            const html = `<span data-active-sector-shield="1" class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${secCls}" data-tip-title="${escHtml(secInfo.fullBadge)}" data-tip="${escHtml(secInfo.tip)}">${escHtml(secInfo.fullBadge)}</span>`;
            if (existing) {
                existing.outerHTML = html;
            } else if (state.analysis) {
                row.insertAdjacentHTML('afterbegin', html);
            }
        }
    }
}

function toggleSectorCompassDrawer(forceOpen = null) {
    const drawer = $('usSectorCompassDrawer');
    const caret = $('sectorCompassCaret');
    if (!drawer) return;
    state.sectorCompassOpen = forceOpen === null ? !state.sectorCompassOpen : Boolean(forceOpen);
    drawer.classList.toggle('hidden', !state.sectorCompassOpen);
    if (caret) caret.textContent = state.sectorCompassOpen ? '▴' : '▾';
}

function renderSectorCompassUI() {
    const pillEl = $('usSectorLeadersPill');
    const gridEl = $('usSectorCompassGrid');
    const metaEl = $('usSectorCompassMeta');
    const rep = state.sectorReport;

    if (!rep || !rep.ready) {
        if (pillEl) {
            pillEl.textContent = state.workerUrl ? '🔥 Liderler: Yükleniyor...' : '📊 Sektör Pusulası';
        }
        if (gridEl && !gridEl.innerHTML.trim()) {
            gridEl.innerHTML = '<div class="col-span-full text-[11px] text-slate-400 py-2">12 ABD Sektör ETF verisi SPY karşısında hesaplanıyor...</div>';
        }
        renderHudSectorBadge();
        return;
    }

    if (pillEl) {
        const top3 = (rep.leaders.length ? rep.leaders : rep.list.slice(0, 3)).slice(0, 3);
        const topTxt = top3.map(x => `${x.etf}${x.rs20 >= 0 ? '+' : ''}${x.rs20}%`).join(' • ');
        const lagTxt = rep.lagging.slice(-3).map(x => x.etf).join(', ') || 'Yok';
        pillEl.textContent = rep.leaders.length
            ? `🔥 Liderler: ${topTxt}`
            : `📊 En Güçlüler: ${topTxt}`;
        pillEl.className = rep.leaders.length
            ? 'px-2 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-200 font-mono text-[10px] font-bold transition'
            : 'px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/20 text-amber-200 font-mono text-[10px] font-semibold transition';
        pillEl.dataset.tipTitle = '🔥 ABD Sektör Liderliği Pusulası (20g RS vs SPY)';
        pillEl.dataset.tip = `En güçlü sektörler: ${top3.map(x => `${x.name} (${x.etf} ${x.rs20 >= 0 ? '+' : ''}${x.rs20}%)`).join(', ')}. Zayıf sektörler: ${lagTxt}. 12 sektörün ısı haritasını açmak için tıklayın.`;
    }

    if (metaEl) {
        const s20 = `${rep.spyRet20 >= 0 ? '+' : ''}${rep.spyRet20}%`;
        const s60 = `${rep.spyRet60 >= 0 ? '+' : ''}${rep.spyRet60}%`;
        metaEl.textContent = `SPY Baz: 20g ${s20} • 60g ${s60} | ETF'e tıkla → grafiğini aç`;
    }

    if (gridEl) {
        gridEl.innerHTML = rep.list.map(sec => {
            const cardCls = sec.tier === 'leader'
                ? 'bg-emerald-500/12 border-emerald-500/40 hover:bg-emerald-500/20'
                : sec.tier === 'lagging'
                    ? 'bg-rose-500/10 border-rose-500/35 hover:bg-rose-500/18'
                    : 'bg-card/80 border-borderc hover:bg-hoverc';
            const badgeCls = sec.tier === 'leader'
                ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/45'
                : sec.tier === 'lagging'
                    ? 'bg-rose-500/20 text-rose-200 border-rose-500/40'
                    : 'bg-appbg text-slate-400 border-borderc';
            const rs20Cls = sec.rs20 >= 0 ? 'text-emerald-300' : 'text-rose-300';
            const rs60Cls = sec.rs60 >= 0 ? 'text-emerald-300' : 'text-rose-300';
            const emaTxt = sec.above50 === true
                ? '<span class="text-emerald-300">EMA50 ▲</span>'
                : sec.above50 === false
                    ? '<span class="text-rose-300">EMA50 ▼</span>'
                    : '<span class="text-slate-400">EMA50 —</span>';
            const icon = sec.tier === 'leader' ? '🔥' : sec.tier === 'lagging' ? '🧊' : '•';
            return `
                <button type="button" data-sector-open="${escHtml(sec.etf)}" class="text-left p-2 rounded-xl border transition cursor-pointer ${cardCls}" data-tip-title="${escHtml(sec.name)} (${escHtml(sec.etf)}) — #${sec.rank}" data-tip="20g Getiri: ${sec.ret20 >= 0 ? '+' : ''}${sec.ret20}% (vs SPY: ${sec.rs20 >= 0 ? '+' : ''}${sec.rs20}%) • 60g vs SPY: ${sec.rs60 >= 0 ? '+' : ''}${sec.rs60}% • Grafik için tıklayın.">
                    <div class="flex items-center justify-between gap-1">
                        <span class="font-mono font-bold text-white text-[11px]">${icon} ${escHtml(sec.etf)}</span>
                        <span class="font-mono text-[9px] font-bold px-1.5 py-0.2 rounded border ${badgeCls}">#${sec.rank} ${escHtml(sec.tierLabel)}</span>
                    </div>
                    <div class="text-[10px] text-slate-300 truncate mt-0.5">${escHtml(sec.name)}</div>
                    <div class="mt-1 flex items-center justify-between gap-1 font-mono text-[9.5px] tabular-nums">
                        <span class="${rs20Cls}">20g ${sec.rs20 >= 0 ? '+' : ''}${sec.rs20}%</span>
                        <span class="${rs60Cls}">60g ${sec.rs60 >= 0 ? '+' : ''}${sec.rs60}%</span>
                    </div>
                    <div class="mt-0.5 font-mono text-[9px] flex items-center justify-between text-slate-400">
                        ${emaTxt}
                        <span>$${fmtPrice(sec.close)}</span>
                    </div>
                </button>`;
        }).join('');
    }

    renderHudSectorBadge();
}

async function loadUsSectorRotation(forceRefresh = false, preloadedSpyBars = null) {
    if (!state.workerUrl) return;
    try {
        const fetchOne = async (sym) => {
            if (forceRefresh) {
                return await fetchYahooBars(sym, '1d', state.workerUrl);
            }
            return await fetchBenchmarkCached({ symbol: sym, src: 'yahoo', exempt: false }, '1d', state.workerUrl);
        };
        const spyBars = (Array.isArray(preloadedSpyBars) && preloadedSpyBars.length >= 25)
            ? preloadedSpyBars
            : await fetchOne('SPY').catch(() => []);
        const barsMap = {};
        const queue = US_SECTOR_ETFS.map(s => s.etf);
        let cursor = 0;
        const worker = async () => {
            while (cursor < queue.length) {
                const etf = queue[cursor++];
                try {
                    const b = await fetchOne(etf);
                    if (Array.isArray(b) && b.length >= 25) barsMap[etf] = b;
                } catch (_) {}
            }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);
        const rep = rankUsSectors(barsMap, spyBars);
        if (rep && rep.ready) {
            state.sectorReport = rep;
            renderSectorCompassUI();
            renderOptionsPlannerCard();
            if ($('radarModal') && !$('radarModal').classList.contains('hidden') && state.radarViewMode === 'live') {
                renderRadarResults();
            }
        }
    } catch (e) {
        console.warn('[UsSectorRotation]', e);
    }
}

async function loadUsTripleRegime(forceRefresh = false) {
    if (!state.workerUrl) return;
    const btn = $('refreshUsRegimeBtn');
    if (btn) btn.disabled = true;
    try {
        const fetchOne = async (sym) => {
            if (forceRefresh) {
                return await fetchYahooBars(sym, '1d', state.workerUrl);
            }
            return await fetchBenchmarkCached({ symbol: sym, src: 'yahoo', exempt: false }, '1d', state.workerUrl);
        };
        const [spyBars, qqqBars, vixBars] = await Promise.all([
            fetchOne('SPY').catch(() => []),
            fetchOne('QQQ').catch(() => []),
            fetchOne('^VIX').catch(() => [])
        ]);
        const res = evaluateUsTripleRegime({ spyBars, qqqBars, vixBars });
        state.flexibleMacroShield = evaluateFlexibleMacroShield({ spyBars, vixBars });
        if (res) {
            state.usTripleRegime = res;
            renderUsTripleRegimeBar();
            renderOptionsPlannerCard();
        }
        // 12 ABD Sektör ETF liderlik sıralamasını SPY barını yeniden kullanarak arka planda yükle
        loadUsSectorRotation(forceRefresh, spyBars);
    } catch (e) {
        console.warn('[UsTripleRegime]', e);
    } finally {
        if (btn) btn.disabled = false;
    }
}

function renderOptionsPlannerCard() {
    const badgeEl = $('optStatusBadge');
    const bodyEl = $('optBodyContainer');
    if (!badgeEl || !bodyEl) return;

    const a = state.analysis;
    if (!a || !state.bars || state.bars.length < 22) {
        badgeEl.textContent = 'BEKLENİYOR';
        badgeEl.className = 'font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-card text-slate-400 border border-borderc';
        bodyEl.innerHTML = 'ABD hissesi analiz edildiğinde HV20/HV60 prim ucuzluğu, bilanço IV Crush kalkanı, önerilen vade (DTE), Delta ve Theta zaman stopu burada otomatik hesaplanır.';
        return;
    }

    const pat = a.pat;
    const plan = a.plan;
    const breakoutAge = (pat && pat.breakoutIdx !== null && Number.isFinite(pat.breakoutIdx))
        ? Math.max(0, (state.bars.length - 1) - pat.breakoutIdx)
        : null;
    const statusCode = plan && plan.priceStatus ? plan.priceStatus.code : null;
    const actionable = Boolean(pat && plan && !plan.lowRR && !['tp1_hit', 'tp1_be', 'tp2_hit', 'sl_zone', 'late_entry'].includes(statusCode));
    const earningsDaysAway = a.impactReport && Number.isFinite(a.impactReport.earningsDaysAway)
        ? a.impactReport.earningsDaysAway
        : null;

    const opt = buildOptionsContractPlan({
        symbol: state.symbol,
        bars: state.bars,
        tf: state.timeframe,
        dir: a.dir,
        totalScore: a.totalScore,
        actionable,
        doubleConfirmed: Boolean(a.doubleConfirmed),
        breakoutAge,
        squeeze: a.squeeze,
        plan,
        forecast: a.forecast,
        earningsDaysAway,
        tripleRegime: state.usTripleRegime
    });

    const toneMap = {
        cyan: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
        emerald: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45',
        amber: 'bg-amber-500/15 text-amber-200 border-amber-500/45',
        rose: 'bg-rose-500/20 text-rose-200 border-rose-500/45',
        slate: 'bg-card text-slate-300 border-borderc'
    };
    badgeEl.textContent = opt.badge;
    badgeEl.className = `font-mono text-[10px] font-bold px-2 py-0.5 rounded-md border ${toneMap[opt.tone] || toneMap.slate}`;

    const hvLine = (opt.hv20 !== null && opt.hv60 !== null)
        ? `HV20: <b>%${opt.hv20}</b> • HV60: <b>%${opt.hv60}</b> (${opt.hvRatio}x)`
        : 'HV hesaplanıyor';
    const pricingCls = opt.pricingCode === 'cheap'
        ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
        : opt.pricingCode === 'expensive'
            ? 'bg-amber-500/12 border-amber-500/40 text-amber-200'
            : 'bg-sky-500/10 border-sky-500/30 text-sky-200';
    const curSign = (state.symbolInfo && state.symbolInfo.currencySign) || '$';
    const stopTxt = Number.isFinite(opt.stockStop) ? `${curSign}${fmtPrice(opt.stockStop)}` : '—';
    const tp1Txt = Number.isFinite(opt.stockTp1) ? `${curSign}${fmtPrice(opt.stockTp1)}` : '—';
    const isBudgetMode = state.riskSizingMode !== 'equity';
    const maxPremUsd = opt.maxRiskR > 0
        ? (isBudgetMode
            ? `${curSign}${Math.round(state.riskEquity * opt.maxRiskR).toLocaleString('en-US')} (%${Math.round(opt.maxRiskR * 100)} Bütçe)`
            : `${curSign}${Math.round((state.riskEquity * (state.riskPct / 100)) * opt.maxRiskR).toLocaleString('en-US')} (${opt.maxRiskR}R)`)
        : '0 (İşlem Yok)';

    const secInfo = getStockSectorBadgeInfo(state.symbol, state.sectorReport, state.symbolInfo && state.symbolInfo.sector);
    let sectorBannerHtml = '';
    if (secInfo) {
        const isAlignedCall = opt.direction === 'CALL' && secInfo.tier === 'leader';
        const isCounterCall = opt.direction === 'CALL' && secInfo.tier === 'lagging';
        const isAlignedPut = opt.direction === 'PUT' && secInfo.tier === 'lagging';
        const secBannerCls = (isAlignedCall || isAlignedPut)
            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
            : isCounterCall
                ? 'bg-rose-500/12 border-rose-500/40 text-rose-200'
                : 'bg-card/80 border-borderc/80 text-slate-300';
        const secHint = isAlignedCall
            ? 'Sektör rüzgarı CALL arkasında'
            : isCounterCall
                ? '⚠ Zayıf sektörde CALL — seçici olun'
                : isAlignedPut
                    ? 'Zayıf sektör PUT yönünü destekliyor'
                    : `RS 20g: ${secInfo.rs20 >= 0 ? '+' : ''}${secInfo.rs20}% vs SPY`;
        sectorBannerHtml = `
            <div class="px-2 py-1 rounded-lg border flex flex-wrap items-center justify-between gap-1 text-[10px] ${secBannerCls}" data-tip-title="${escHtml(secInfo.fullBadge)}" data-tip="${escHtml(secInfo.tip)}">
                <span class="font-mono font-bold">${escHtml(secInfo.fullBadge)}</span>
                <span class="text-[9.5px] opacity-90">${escHtml(secHint)}</span>
            </div>`;
    }

    const gridHtml = (opt.status === 'blocked' || opt.status === 'wait')
        ? ''
        : `
        <div class="grid grid-cols-2 gap-1.5 font-mono text-[10px] tabular-nums">
            <div class="p-2 rounded-lg bg-card/85 border border-borderc/80" data-tip-title="Önerilen Opsiyon Stratejisi" data-tip="Volatilite ucuz/normal ise tek bacaklı Long Call/Put; HV veya VIX şişmiş ise IV düşüşüne karşı korumalı Debit Spread önerilir.">
                <span class="font-sans text-[9px] text-slate-400 block">STRATEJİ</span>
                <b class="${opt.direction === 'CALL' ? 'text-emerald-300' : 'text-rose-300'} text-[11px]">${escHtml(opt.strategy)}</b>
            </div>
            <div class="p-2 rounded-lg bg-card/85 border border-borderc/80" data-tip-title="Önerilen Vade (DTE)" data-tip="Tahmin Motoru hedef süresine göre son 21 günlük sert Theta çöküş bölgesinden uzak tutan vade penceresi.">
                <span class="font-sans text-[9px] text-slate-400 block">ÖNERİLEN VADE</span>
                <b class="text-sky-200 text-[11px]">${escHtml(opt.dteLabel)}</b>
            </div>
            <div class="p-2 rounded-lg bg-card/85 border border-borderc/80" data-tip-title="Önerilen Delta / Strike" data-tip="0.55–0.65 Delta (ATM/Hafif ITM) yüksek yön hassasiyeti ve düşük zaman erimesi (Theta) dengesi sunar.">
                <span class="font-sans text-[9px] text-slate-400 block">HEDEF DELTA</span>
                <b class="text-white text-[10px]">${escHtml(opt.deltaLabel)}</b>
            </div>
            <div class="p-2 rounded-lg bg-card/85 border border-borderc/80" data-tip-title="Maksimum Kontrat Bütçesi (Prim)" data-tip="Opsiyonda yatırılan prim tam risk olabilir — tek işlemde toplam prim tutarı kasanızın ${opt.maxRiskR}R risk sınırını aşmamalıdır.">
                <span class="font-sans text-[9px] text-slate-400 block">MAKS. PRİM BÜTÇESİ</span>
                <b class="text-amber-300 text-[11px]">${escHtml(maxPremUsd)}</b>
            </div>
        </div>
        <div class="px-2 py-1.5 rounded-lg bg-panel/80 border border-borderc/70 flex flex-wrap items-center justify-between gap-1.5 font-mono text-[10px] text-slate-300" data-tip-title="Hisse Bazlı Çıkış + Theta Zaman Stopu" data-tip="Opsiyon fiyatına değil hissenin grafik Stop ve TP1 seviyesine göre çıkış yapın; ayrıca belirtilen sürede kırılım yönüne gitmezse Theta yemeden kapatın.">
            <span>Hisse Stop: <b class="text-rose-300">${escHtml(stopTxt)}</b></span>
            <span>•</span>
            <span>TP1 (%50 Al): <b class="text-emerald-300">${escHtml(tp1Txt)}</b></span>
            <span>•</span>
            <span class="text-cyan-300">⏱ Zaman Stopu: <b>${escHtml(opt.timeStopLabel)}</b></span>
        </div>`;

    bodyEl.innerHTML = `
        <div class="space-y-2">
            <div class="px-2 py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-1.5 text-[10px] ${pricingCls}" data-tip-title="Opsiyon Primi &amp; Volatilite Durumu" data-tip="${escHtml(opt.pricingDetail)}">
                <span class="font-bold">${escHtml(opt.pricingLabel)}</span>
                <span class="font-mono text-[9.5px] opacity-90">${hvLine}</span>
            </div>
            ${sectorBannerHtml}
            ${gridHtml}
            <p class="text-[11px] text-slate-300 leading-snug">${escHtml(opt.summary)}</p>
        </div>`;
}

// =====================================================================
// YAPAY ZEKA ANALİST YORUMU (CLOUDFLARE WORKER -> GEMINI / CHATGPT)
// =====================================================================
function getAiCacheKey() {
    const lastTime = state.bars && state.bars.length ? state.bars[state.bars.length - 1].time : 0;
    return `${state.symbol}|${state.timeframe}|${state.aiProvider}|${lastTime}`;
}

function updateAiProviderButtonsUI() {
    document.querySelectorAll('.ai-prov-btn').forEach(btn => {
        const active = btn.dataset.aiProvider === state.aiProvider;
        btn.className = active
            ? 'ai-prov-btn px-2 py-0.5 rounded-md bg-purple-500/25 text-purple-200 transition'
            : 'ai-prov-btn px-2 py-0.5 rounded-md text-slate-400 hover:text-white transition';
    });
}

function renderCommitteeResultHtml(res) {
    const j = res.judge || {};
    const t = res.technical || {};
    const m = res.macro || {};
    const d = res.devil || {};

    const verdictStyle = j.verdict === 'GİR'
        ? { icon: '✅', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45' }
        : j.verdict === 'PAS GEÇ'
        ? { icon: '⛔', cls: 'bg-rose-500/20 text-rose-200 border-rose-500/45' }
        : { icon: '⏳', cls: 'bg-amber-500/20 text-amber-200 border-amber-500/45' };

    const convCls = j.conviction === 'YÜKSEK'
        ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
        : j.conviction === 'DÜŞÜK'
        ? 'text-rose-300 bg-rose-500/10 border-rose-500/30'
        : 'text-sky-300 bg-sky-500/10 border-sky-500/30';

    const mult = Number.isFinite(Number(j.riskMultiplier)) ? Number(j.riskMultiplier) : 1.0;
    const baseRisk = (state.analysis && state.analysis.adaptiveRisk && Number.isFinite(state.analysis.adaptiveRisk.baseRiskPct))
        ? state.analysis.adaptiveRisk.baseRiskPct
        : state.riskPct;
    const suggestedPct = Number((baseRisk * mult).toFixed(2));
    const applyRiskBtn = (j.verdict !== 'PAS GEÇ' && Number.isFinite(suggestedPct) && suggestedPct > 0)
        ? `<button type="button" data-apply-committee-risk="${suggestedPct}" class="px-1.5 py-0.5 rounded bg-sky-400/20 hover:bg-sky-400/35 border border-sky-400/45 text-sky-200 font-mono text-[9.5px] font-bold transition">${mult}R (%${suggestedPct}) Uygula</button>`
        : `<span class="px-1.5 py-0.5 rounded bg-card border border-borderc text-slate-300 font-mono text-[9.5px]">${mult}R</span>`;

    const modeTag = res.mode === 'ai'
        ? `${res.provider === 'openai' ? 'ChatGPT' : 'Gemini'}${res.model ? ` · ${res.model}` : ''}`
        : res.mode === 'partial_ai'
        ? `${res.provider === 'openai' ? 'ChatGPT' : 'Gemini'} (Kısmi Yedek)`
        : 'Yerel Ön-Kurul';
    const timeStr = new Date(res.generatedAt || Date.now()).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

    const stanceTone = s => {
        const up = String(s || '').toUpperCase();
        if (up === 'GÜÇLÜ' || up === 'DESTEKLİYOR' || up === 'DÜŞÜK') return 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35';
        if (up === 'ZAYIF' || up === 'TEHLİKELİ' || up === 'KRİTİK' || up === 'YÜKSEK') return 'text-rose-300 bg-rose-500/15 border-rose-500/35';
        return 'text-amber-200 bg-amber-500/15 border-amber-500/35';
    };

    const briefNote = res.reliabilityBrief && res.reliabilityBrief.ready
        ? `<div class="text-[10px] text-purple-200/90 bg-purple-500/10 border border-purple-500/30 rounded-lg px-2 py-1">🛡️ <b>Meta-Denetmen Hafızası Aktif:</b> Baş Hakem son <b>${res.reliabilityBrief.closedCount}</b> doğrulanmış kurul kaydının ajan güvenilirlik karnesini dikkate aldı.</div>`
        : `<div class="text-[10px] text-slate-400 bg-card/60 border border-borderc/60 rounded-lg px-2 py-1">🛡️ <b>Meta-Denetmen:</b> Bu kurul kararı Öz-Denetim defterine mühürlendi; gerçek mumlarla izlenerek ajan karnesi oluşturulacak (${res.reliabilityBrief ? res.reliabilityBrief.closedCount : 0}/15 kapalı kayıt).</div>`;

    const fallbackWarn = res.fallbackReason
        ? `<div class="text-[10px] text-amber-200 bg-amber-500/10 border border-amber-500/35 rounded-lg px-2 py-1">ℹ ${escHtml(res.fallbackReason)}</div>`
        : '';

    return `
        <div class="space-y-2.5">
            <!-- ⚖️ BAŞ PORTFÖY HAKEMİ KARAR KARTI -->
            <div class="p-2.5 rounded-xl bg-gradient-to-br from-purple-500/12 via-appbg/90 to-cyan-500/10 border border-cyan-500/40 space-y-2">
                <div class="flex items-center justify-between gap-1.5 flex-wrap">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="px-2.5 py-0.5 rounded-lg border font-mono text-xs font-extrabold ${verdictStyle.cls}">${verdictStyle.icon} ${escHtml(j.verdict || 'BEKLE')}</span>
                        <span class="px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${convCls}">İnanç: ${escHtml(j.conviction || 'ORTA')}</span>
                        ${applyRiskBtn}
                    </div>
                    <span class="font-mono text-[9.5px] text-slate-400">⚖️ Baş Hakem · ${escHtml(modeTag)} · ${timeStr}</span>
                </div>
                <div class="font-bold text-white text-xs leading-snug">${escHtml(j.headline || '')}</div>
                ${j.consensusSummary ? `<p class="text-[11px] text-slate-300 leading-relaxed">${escHtml(j.consensusSummary)}</p>` : ''}
                ${j.devilRuling ? `<div class="text-[10.5px] text-amber-200/95 bg-amber-500/8 border border-amber-500/25 rounded-lg px-2 py-1"><b>😈 İtiraz Hükmü:</b> ${escHtml(j.devilRuling)}</div>` : ''}
                ${j.executionPlan ? `<div class="text-[10.5px] text-sky-100 bg-sky-500/10 border border-sky-500/30 rounded-lg px-2 py-1"><b>🎯 Uygulama (%20/%80):</b> ${escHtml(j.executionPlan)}</div>` : ''}
                ${j.invalidation ? `<div class="text-[10px] text-rose-200/90"><b>✖ Geçersizlik:</b> ${escHtml(j.invalidation)}</div>` : ''}
            </div>

            ${fallbackWarn}
            ${briefNote}

            <!-- 3 UZMAN AJAN RAPORLARI -->
            <div class="space-y-1.5">
                <details open class="rounded-xl bg-card/70 border border-borderc/80 overflow-hidden">
                    <summary class="px-2.5 py-1.5 cursor-pointer flex items-center justify-between gap-2 text-[11px] font-bold text-slate-200 hover:bg-hoverc/50 select-none">
                        <span>📊 1. Teknik &amp; Yapı Ajanı <span class="text-[9.5px] font-normal text-cyan-300">(+ Bağımsız 2. Göz)</span></span>
                        <span class="px-1.5 py-0.5 rounded border font-mono text-[9.5px] ${stanceTone(t.stance)}">${escHtml(t.stance || 'BELİRSİZ')}</span>
                    </summary>
                    <div class="px-2.5 pb-2 pt-1 space-y-1 text-[11px] text-slate-300 border-t border-borderc/50">
                        <p class="leading-snug">${escHtml(t.thesis || '')}</p>
                        ${t.secondEye && t.secondEye.length ? `<ul class="space-y-0.5 text-[10.5px] text-cyan-200/95">${t.secondEye.map(x => `<li>👁️ ${escHtml(x)}</li>`).join('')}</ul>` : ''}
                        ${t.entryTrigger ? `<div class="text-[10px] text-slate-400 font-mono">Tetik: ${escHtml(t.entryTrigger)}</div>` : ''}
                    </div>
                </details>

                <details class="rounded-xl bg-card/70 border border-borderc/80 overflow-hidden">
                    <summary class="px-2.5 py-1.5 cursor-pointer flex items-center justify-between gap-2 text-[11px] font-bold text-slate-200 hover:bg-hoverc/50 select-none">
                        <span>📰 2. Haber &amp; Makro Ajanı</span>
                        <span class="px-1.5 py-0.5 rounded border font-mono text-[9.5px] ${stanceTone(m.stance)}">${escHtml(m.stance || 'NÖTR')} · Olay: ${escHtml(m.eventRisk || 'ORTA')}</span>
                    </summary>
                    <div class="px-2.5 pb-2 pt-1 space-y-1 text-[11px] text-slate-300 border-t border-borderc/50">
                        <p class="leading-snug">${escHtml(m.newsNuance || '')}</p>
                        ${m.macroTailwind ? `<p class="text-[10.5px] text-slate-400">${escHtml(m.macroTailwind)}</p>` : ''}
                        ${m.catalysts && m.catalysts.length ? `<ul class="space-y-0.5 text-[10.5px] text-sky-200/90">${m.catalysts.map(x => `<li>• ${escHtml(x)}</li>`).join('')}</ul>` : ''}
                    </div>
                </details>

                <details open class="rounded-xl bg-rose-950/20 border border-rose-500/35 overflow-hidden">
                    <summary class="px-2.5 py-1.5 cursor-pointer flex items-center justify-between gap-2 text-[11px] font-bold text-rose-200 hover:bg-rose-500/10 select-none">
                        <span>😈 3. Şeytanın Avukatı (Risk &amp; İtiraz)</span>
                        <span class="px-1.5 py-0.5 rounded border font-mono text-[9.5px] ${stanceTone(d.riskLevel)}">${d.killSwitch ? '🚨 KILL-SWITCH · ' : ''}Risk: ${escHtml(d.riskLevel || 'ORTA')}</span>
                    </summary>
                    <div class="px-2.5 pb-2 pt-1 space-y-1 text-[11px] text-slate-300 border-t border-rose-500/20">
                        ${d.killSwitch && d.killReason ? `<div class="text-[10.5px] font-bold text-rose-300 bg-rose-500/15 border border-rose-500/40 rounded-lg px-2 py-1">🚨 Kritik İptal Gerekçesi: ${escHtml(d.killReason)}</div>` : ''}
                        ${d.objections && d.objections.length ? `<ul class="space-y-0.5 text-[10.5px] text-rose-100/90">${d.objections.map(x => `<li>⚠ ${escHtml(x)}</li>`).join('')}</ul>` : ''}
                        ${d.failureScenario ? `<div class="text-[10px] text-slate-400"><b>Çöküş Senaryosu:</b> ${escHtml(d.failureScenario)}</div>` : ''}
                    </div>
                </details>
            </div>
            <div class="text-[10px] text-slate-500 pt-0.5">Karar destek ve eğitim amaçlıdır; yatırım tavsiyesi değildir.</div>
        </div>`;
}

function renderAiAnalystCard() {
    const out = $('aiAnalystOutput');
    const btn = $('runAiAnalysisBtn');
    const btnTxt = $('runAiAnalysisBtnText');
    const cBtn = $('runCommitteeBtn');
    const cBtnTxt = $('runCommitteeBtnText');
    if (!out) return;
    updateAiProviderButtonsUI();

    const key = getAiCacheKey();
    const cachedFast = state.aiCache.get(key);
    const cachedCommittee = state.committeeCache.get(key);
    const hasData = Boolean(state.analysis && state.bars && state.bars.length >= 20);

    if (btn) btn.disabled = state.aiLoading || !hasData;
    if (cBtn) cBtn.disabled = state.aiLoading || !hasData;
    if (btnTxt) {
        btnTxt.textContent = (state.aiLoading && state.aiMode === 'fast') ? 'Çalışıyor...' : 'Hızlı';
    }
    if (cBtnTxt) {
        cBtnTxt.textContent = (state.aiLoading && state.aiMode === 'committee')
            ? 'Kurul İnceliyor...'
            : cachedCommittee
            ? 'Kurulu Yenile'
            : '4 Ajanlı Kurul';
    }

    if (state.aiLoading) {
        const provLabel = state.aiProvider === 'gemini' ? 'Gemini' : state.aiProvider === 'openai' ? 'ChatGPT' : 'Oto (Gemini / ChatGPT)';
        const statusMsg = state.aiProgressText || `${state.symbol} (${state.timeframe.toUpperCase()}) verileri ${provLabel} ile yorumlanıyor...`;
        out.innerHTML = `
            <div class="space-y-2 py-1 animate-pulse">
                <div class="flex items-center gap-2 text-cyan-200 font-semibold text-[11px]">
                    <span class="w-3 h-3 border-2 border-cyan-400/30 border-t-cyan-300 rounded-full animate-spin inline-block"></span>
                    <span>${escHtml(statusMsg)}</span>
                </div>
                <div class="h-2.5 bg-card rounded w-5/6"></div>
                <div class="h-2.5 bg-card rounded w-full"></div>
                <div class="h-2.5 bg-card rounded w-2/3"></div>
            </div>`;
        return;
    }

    if (state.aiLastError && state.aiLastError.key === key) {
        const err = state.aiLastError;
        const needsSetup = err.code === 'NO_WORKER' || err.code === 'WORKER_UPGRADE_NEEDED' || err.code === 'NO_API_KEY';
        out.innerHTML = `
            <div class="space-y-2 text-[11px]">
                <div class="text-rose-300 font-semibold">⚠ ${escHtml(err.message)}</div>
                ${needsSetup ? `
                <button type="button" data-open-worker="1" class="px-2.5 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 font-bold transition">
                    ⚙ Worker &amp; YZ Kurulumunu Aç
                </button>` : ''}
            </div>`;
        return;
    }

    if (state.aiMode === 'committee' && cachedCommittee) {
        out.innerHTML = renderCommitteeResultHtml(cachedCommittee);
        return;
    }
    const cached = cachedFast || (cachedCommittee ? null : null);
    if (!cached && cachedCommittee) {
        out.innerHTML = renderCommitteeResultHtml(cachedCommittee);
        return;
    }

    if (!cached) {
        out.innerHTML = `
            <div class="text-[11px] text-slate-400 leading-relaxed">
                <b class="text-cyan-300">🧠 4 Ajanlı Kurul</b> (Teknik + Haber/Makro + Şeytanın Avukatı → Baş Hakem) veya <b class="text-purple-200">⚡ Hızlı Analist</b> ile <b class="text-slate-200">${escHtml(state.symbol || 'bu grafik')}</b> için tek tıkla karar üretin; kararlar Öz-Denetim Meta-Denetmeni tarafından gerçek mumlarla ölçülür.
            </div>`;
        return;
    }

    const p = cached.parsed;
    const decStyle = p.decision === 'GİR'
        ? { icon: '✅', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45' }
        : p.decision === 'PAS GEÇ'
        ? { icon: '⛔', cls: 'bg-rose-500/20 text-rose-200 border-rose-500/45' }
        : { icon: '⏳', cls: 'bg-amber-500/20 text-amber-200 border-amber-500/45' };

    const confCls = p.confidence === 'Yüksek'
        ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
        : p.confidence === 'Düşük'
        ? 'text-rose-300 bg-rose-500/10 border-rose-500/30'
        : 'text-sky-300 bg-sky-500/10 border-sky-500/30';

    const provName = cached.provider === 'openai' ? 'ChatGPT' : 'Gemini';
    const timeStr = new Date(cached.generatedAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

    const strengthsHtml = p.strengths && p.strengths.length ? `
        <div class="p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/25 space-y-1">
            <div class="text-[10px] font-bold text-emerald-300 uppercase tracking-wider">💪 Güçlü Yanlar</div>
            <ul class="space-y-1 text-[11px] text-slate-200">
                ${p.strengths.map(item => `<li class="flex items-start gap-1.5"><span class="text-emerald-400 shrink-0">•</span><span>${escHtml(item)}</span></li>`).join('')}
            </ul>
        </div>` : '';

    const hiddenOppHtml = p.hiddenOpportunities && p.hiddenOpportunities.length ? `
        <div class="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 space-y-1">
            <div class="text-[10px] font-bold text-cyan-300 uppercase tracking-wider">👁️ Gözden Kaçabilecek Fırsatlar</div>
            <ul class="space-y-1 text-[11px] text-slate-200">
                ${p.hiddenOpportunities.map(item => `<li class="flex items-start gap-1.5"><span class="text-cyan-400 shrink-0">✦</span><span>${escHtml(item)}</span></li>`).join('')}
            </ul>
        </div>` : '';

    const risksHtml = p.risks && p.risks.length ? `
        <div class="p-2.5 rounded-xl bg-rose-500/8 border border-rose-500/25 space-y-1">
            <div class="text-[10px] font-bold text-rose-300 uppercase tracking-wider">⚠️ Açık Riskler</div>
            <ul class="space-y-1 text-[11px] text-slate-200">
                ${p.risks.map(item => `<li class="flex items-start gap-1.5"><span class="text-rose-400 shrink-0">•</span><span>${escHtml(item)}</span></li>`).join('')}
            </ul>
        </div>` : '';

    const blindSpotsHtml = p.blindSpots && p.blindSpots.length ? `
        <div class="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
            <div class="text-[10px] font-bold text-amber-300 uppercase tracking-wider">🕵️ Kör Noktalar &amp; Gizli Tuzaklar</div>
            <ul class="space-y-1 text-[11px] text-slate-200">
                ${p.blindSpots.map(item => `<li class="flex items-start gap-1.5"><span class="text-amber-400 shrink-0">!</span><span>${escHtml(item)}</span></li>`).join('')}
            </ul>
        </div>` : '';

    const actionHtml = p.actionPlan ? `
        <div class="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-0.5">
            <div class="text-[10px] font-bold text-sky-300 uppercase tracking-wider">🎯 Uygulama Notu</div>
            <p class="text-[11px] text-slate-200 leading-snug">${escHtml(p.actionPlan)}</p>
        </div>` : '';

    const altScenarioHtml = p.alternativeScenario ? `
        <div class="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/30 space-y-0.5">
            <div class="text-[10px] font-bold text-purple-300 uppercase tracking-wider">🔄 B Planı (Alternatif Senaryo)</div>
            <p class="text-[11px] text-slate-200 leading-snug">${escHtml(p.alternativeScenario)}</p>
        </div>` : '';

    const newsHtml = p.newsNote ? `
        <div class="p-2 rounded-xl bg-card/80 border border-borderc/80 text-[11px] text-slate-300 leading-snug">
            <span class="font-bold text-cyan-300">📰 Haber &amp; Piyasa:</span> ${escHtml(p.newsNote)}
        </div>` : '';

    out.innerHTML = `
        <div class="space-y-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2.5 py-0.5 rounded-lg border font-mono text-xs font-extrabold ${decStyle.cls}">${decStyle.icon} ${escHtml(p.decision)}</span>
                    <span class="px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${confCls}">Güven: ${escHtml(p.confidence)}</span>
                </div>
                <span class="font-mono text-[10px] text-slate-400">⚡ ${escHtml(provName)}${cached.model ? ` · ${escHtml(cached.model)}` : ''} · ${timeStr}</span>
            </div>
            <div class="space-y-1">
                <div class="font-bold text-white text-xs leading-snug">${escHtml(p.headline)}</div>
                <p class="text-[11px] text-slate-300 leading-relaxed">${escHtml(p.summary)}</p>
            </div>
            ${strengthsHtml}
            ${hiddenOppHtml}
            ${risksHtml}
            ${blindSpotsHtml}
            ${actionHtml}
            ${altScenarioHtml}
            ${newsHtml}
            <div class="text-[10px] text-slate-500 pt-0.5">Karar destek ve eğitim amaçlıdır; yatırım tavsiyesi değildir.</div>
        </div>`;
}

async function runCommitteeAnalysis() {
    if (!state.analysis || !state.bars || state.bars.length < 20) {
        showToast('Önce bir grafiğin yüklenmesini bekleyin.', 'err');
        return;
    }
    const key = getAiCacheKey();
    state.committeeCache.delete(key);

    const seq = ++state.aiSeq;
    const prevAiMode = state.aiMode;
    state.aiMode = 'committee';
    if (prevAiMode !== state.aiMode) triggerSettingsCloudSync();
    state.aiLoading = true;
    state.aiLastError = null;
    state.aiProgressText = 'Tur 1/2: Teknik, Haber/Makro ve Şeytanın Avukatı paralel inceliyor...';
    renderAiAnalystCard();

    try {
        const a = state.analysis;
        const analystContext = buildAnalystContext({
            symbol: state.symbol,
            symbolInfo: state.symbolInfo,
            timeframe: state.timeframe,
            source: state.activeSource,
            scaleMode: state.scaleMode,
            bars: state.bars,
            analysis: a,
            mtfData: state.mtfData,
            benchData: state.benchData,
            impactFeed: state.impactFeed
        });

        const auditReport = computeSelfAuditReport(state.auditRecords);
        const reliabilityBrief = buildCommitteeReliabilityBrief(auditReport);
        const coachHint = getCoachEdgeHintForSetup(state.journal, {
            patName: a.pat ? a.pat.name : null,
            dir: a.plan ? a.plan.dir : null,
            symbol: state.symbol
        });
        const auditSummary = auditReport.closedCount >= 5 ? {
            closedCount: auditReport.closedCount,
            winRate: auditReport.winRate,
            profitFactor: auditReport.profitFactor,
            stopHuntRatePct: auditReport.stopHuntRatePct,
            driftStatus: auditReport.drift ? auditReport.drift.status : 'insufficient'
        } : null;

        const committeeContext = buildCommitteeContext({
            analystContext,
            bars: state.bars,
            coachHint,
            auditSummary,
            adaptiveRisk: a.adaptiveRisk || null,
            impactFeed: state.impactFeed,
            patternReportCard: formatReportCardForCommittee(state.activePatternReportCard)
        });

        const result = await runAgentCommittee({
            workerUrl: state.workerUrl,
            provider: state.aiProvider,
            committeeContext,
            reliabilityBrief,
            onProgress: ({ text }) => {
                if (seq !== state.aiSeq) return;
                state.aiProgressText = text;
                renderAiAnalystCard();
            }
        });
        if (seq !== state.aiSeq) return;

        state.committeeCache.set(key, result);
        state.aiLoading = false;
        state.aiProgressText = '';

        // Öz-Denetim Meta-Denetmenine Kurul kararını ve 3 uzman duruşunu mühürle (CSV harici)
        if (state.activeSource !== 'CSV' && a.pat && a.plan) {
            const lastBar = state.bars[state.bars.length - 1];
            const stampRes = attachCommitteeVerdictToAudit(state.auditRecords, {
                symbol: state.symbol,
                tf: state.timeframe,
                dir: a.plan.dir,
                patName: a.pat.name,
                signalBarTime: lastBar ? lastBar.time : null,
                committeeResult: result,
                fallbackRecordArgs: {
                    symbol: state.symbol,
                    tf: state.timeframe,
                    source: 'chart',
                    signalBarTime: lastBar ? lastBar.time : null,
                    price: lastBar ? lastBar.close : a.plan.entry,
                    pat: a.pat,
                    candle: a.candle,
                    plan: a.plan,
                    adxLast: a.adx && a.adx.last,
                    totalScore: a.totalScore,
                    qualMods: a.qualMods,
                    forecast: a.forecast,
                    scoreBreakdown: {
                        form: a.patScore,
                        candle: (Number(a.cdlScore) || 0) + (Number(a.cdlMod) || 0),
                        rsi: a.rsiScore,
                        mtf: a.mtfMod,
                        bench: a.benchMod,
                        impact: a.impactMod,
                        qualTotal: a.qualMods ? a.qualMods.totalMod : 0
                    }
                }
            });
            if (stampRes.attached) {
                state.auditRecords = stampRes.records;
                saveAuditRecords();
            }
        }

        renderAiAnalystCard();
    } catch (err) {
        if (seq !== state.aiSeq) return;
        state.aiLoading = false;
        state.aiProgressText = '';
        state.aiLastError = {
            key,
            code: (err && err.code) || 'ERROR',
            message: (err && err.message) || '4 Ajanlı Kurul çalıştırılamadı.'
        };
        renderAiAnalystCard();
    }
}

async function runAiAnalyst(forceRefresh = false) {
    if (!state.analysis || !state.bars || state.bars.length < 20) {
        showToast('Önce bir grafiğin yüklenmesini bekleyin.', 'err');
        return;
    }
    const key = getAiCacheKey();
    if (!forceRefresh && state.aiCache.has(key)) {
        state.aiCache.delete(key);
    }

    const seq = ++state.aiSeq;
    const prevAiMode = state.aiMode;
    state.aiMode = 'fast';
    if (prevAiMode !== state.aiMode) triggerSettingsCloudSync();
    state.aiLoading = true;
    state.aiProgressText = '';
    state.aiLastError = null;
    renderAiAnalystCard();

    try {
        const context = buildAnalystContext({
            symbol: state.symbol,
            symbolInfo: state.symbolInfo,
            timeframe: state.timeframe,
            source: state.activeSource,
            scaleMode: state.scaleMode,
            bars: state.bars,
            analysis: state.analysis,
            mtfData: state.mtfData,
            benchData: state.benchData,
            impactFeed: state.impactFeed
        });
        const result = await requestAiAnalysis({
            workerUrl: state.workerUrl,
            provider: state.aiProvider,
            context
        });
        if (seq !== state.aiSeq) return;
        state.aiCache.set(key, result);
        state.aiLoading = false;
        renderAiAnalystCard();
    } catch (err) {
        if (seq !== state.aiSeq) return;
        state.aiLoading = false;
        state.aiLastError = {
            key,
            code: (err && err.code) || 'ERROR',
            message: (err && err.message) || 'Yapay zeka yorumu alınamadı.'
        };
        renderAiAnalystCard();
    }
}

function copyAiPromptForChat() {
    if (!state.analysis || !state.bars || state.bars.length < 20) {
        showToast('Önce bir grafiğin yüklenmesini bekleyin.', 'err');
        return;
    }
    const a = state.analysis;
    const analystContext = buildAnalystContext({
        symbol: state.symbol,
        symbolInfo: state.symbolInfo,
        timeframe: state.timeframe,
        source: state.activeSource,
        scaleMode: state.scaleMode,
        bars: state.bars,
        analysis: a,
        mtfData: state.mtfData,
        benchData: state.benchData,
        impactFeed: state.impactFeed
    });

    let promptText;
    if (state.aiMode === 'fast') {
        promptText = buildChatExportPrompt(analystContext);
    } else {
        const auditReport = computeSelfAuditReport(state.auditRecords);
        const reliabilityBrief = buildCommitteeReliabilityBrief(auditReport);
        const coachHint = getCoachEdgeHintForSetup(state.journal, {
            patName: a.pat ? a.pat.name : null,
            dir: a.plan ? a.plan.dir : null,
            symbol: state.symbol
        });
        const committeeContext = buildCommitteeContext({
            analystContext,
            bars: state.bars,
            coachHint,
            adaptiveRisk: a.adaptiveRisk || null,
            impactFeed: state.impactFeed,
            patternReportCard: formatReportCardForCommittee(state.activePatternReportCard)
        });
        promptText = buildCommitteeChatExportPrompt(committeeContext, reliabilityBrief);
    }

    copyText(
        promptText,
        `📋 ${state.symbol} ${state.aiMode === 'fast' ? 'analiz' : '4 Ajanlı Kurul'} paketi kopyalandı! Gemini, ChatGPT veya Claude sohbetine yapıştırabilirsiniz.`
    );
    const lbl = $('copyAiPromptBtnText');
    if (lbl) {
        lbl.textContent = 'Kopyalandı ✓';
        clearTimeout(copyAiPromptForChat._t);
        copyAiPromptForChat._t = setTimeout(() => {
            lbl.textContent = 'Kopyala';
        }, 2000);
    }
}

// =====================================================================
// AKILLI SESSİZ CANLI GÜNCELLEME & GERİ SAYIM
// =====================================================================
function stopAutoRefresh() {
    clearTimeout(state.refreshTimer);
    clearInterval(state.countdownTimer);
    state.refreshTimer = null;
    state.countdownTimer = null;
}

function updateLiveBadge() {
    const badge = $('liveSourceBadge');
    if (!badge) return;
    if (state.activeSource === 'CSV') {
        badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span><span>CSV (Sabit)</span>';
        return;
    }
    if (state.isSilentRefreshing) {
        badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-sky-400 animate-ping"></span><span>${state.activeSource} • Güncelleniyor...</span>`;
        return;
    }
    const rem = Math.max(0, Math.ceil((state.nextRefreshAt - Date.now()) / 1000));
    badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span><span>${state.activeSource} • ${rem}sn</span>`;
}

function scheduleAutoRefresh() {
    stopAutoRefresh();
    if (state.activeSource === 'CSV') {
        updateLiveBadge();
        return;
    }
    const intervalMs = state.activeSource === 'Binance' ? REFRESH_MS_CRYPTO : REFRESH_MS_YAHOO;
    state.nextRefreshAt = Date.now() + intervalMs;
    updateLiveBadge();

    state.countdownTimer = setInterval(updateLiveBadge, 1000);
    state.refreshTimer = setTimeout(async () => {
        if (document.hidden || state.activeSource === 'CSV') return;
        await silentRefresh();
    }, intervalMs);
}

async function silentRefresh() {
    if (state.isSilentRefreshing || state.activeSource === 'CSV' || !state.bars.length) return;
    state.isSilentRefreshing = true;
    updateLiveBadge();
    const seq = state.loadSeq;
    const prevRange = state.charts ? state.charts.getVisibleRange() : null;
    try {
        const src = resolveSource(state.symbol, state.sourceMode);
        const bars = await fetchBars(src, state.symbol, state.timeframe, state.workerUrl);
        if (seq !== state.loadSeq) return;
        state.bars = bars;
        state.lastUpdatedTs = Date.now();
        runAnalysis();
        if (prevRange && state.charts) {
            state.charts.setVisibleRange(prevRange);
        }
    } catch (e) { console.warn('[SessizYenileme]', e); } finally {
        state.isSilentRefreshing = false;
        if (seq === state.loadSeq) scheduleAutoRefresh();
    }
}

// =====================================================================
// ANA YÜKLEME AKIŞI
// =====================================================================
async function loadSymbol(sym, tf) {
    const clean = (sym || state.symbol || 'NVDA').toUpperCase().trim();
    const t = tf || state.timeframe;
    state.symbol = clean;
    if (state.drawings) state.drawings.setSymbol(clean);
    state.timeframe = t;
    $('symbolInput').value = clean;
    $('acDropdown').classList.add('hidden');
    state.manualPoints = [];
    updateManualBanner();
    renderFavoritesBar();
    updateCurFavButtons();

    document.querySelectorAll('.tf-btn').forEach(btn => {
        const act = btn.dataset.tf === t;
        btn.className = `tf-btn px-2.5 py-1.5 text-xs font-mono rounded-lg transition ${
            act ? 'font-bold bg-sky-400 text-slate-950' : 'font-semibold text-slate-400 hover:text-white'
        }`;
    });

    const seq = ++state.loadSeq;
    state.aiSeq++;
    state.aiLoading = false;
    state.aiLastError = null;
    stopAutoRefresh();
    $('chartErrorOverlay').classList.add('hidden');
    $('chartLoaderText').textContent = `${clean} (${t.toUpperCase()}) verisi çekiliyor...`;
    $('chartLoaderOverlay').classList.remove('hidden');

    const src = resolveSource(clean, state.sourceMode);
    const label = src === 'binance' ? 'Binance' : 'Worker / Yahoo';
    const radarCacheKey = `${src}:${clean}:${t}`;
    const radarCached = state.radarBarsCache ? state.radarBarsCache.get(radarCacheKey) : null;
    let bars;
    try {
        if (radarCached && Array.isArray(radarCached.bars) && radarCached.bars.length >= 25 && (Date.now() - radarCached.ts) < 3 * 60 * 1000) {
            bars = radarCached.bars;
        } else {
            bars = await fetchBars(src, clean, t, state.workerUrl);
        }
    } catch (err) {
        if (seq !== state.loadSeq) return;
        $('chartLoaderOverlay').classList.add('hidden');
        $('chartErrorTitle').textContent = 'Piyasa Verisi Alınamadı';
        $('chartErrorMsg').textContent = (err && err.message) || String(err);
        $('chartErrorOverlay').classList.remove('hidden');
        return;
    }
    if (seq !== state.loadSeq) return;

    try {
        state.bars = bars;
        state.hasVolume = bars.some(b => b.volume > 0);
        state.mtfData = null;
        state.benchData = null;
        state.benchBars = null;
        state.impactFeed = {
            loading: true,
            macroMap: {},
            fearGreed: null,
            fundingRate: null,
            newsData: null
        };
        state.activeSource = label;
        state.lastUpdatedTs = Date.now();
        $('hudSource').textContent = label;
        runAnalysis();
        if (state.charts) state.charts.fitRecent(200);
        $('chartLoaderOverlay').classList.add('hidden');
        scheduleAutoRefresh();
    } catch (err) {
        $('chartLoaderOverlay').classList.add('hidden');
        $('chartErrorTitle').textContent = 'Grafik / Analiz Hatası';
        $('chartErrorMsg').textContent = (err && err.message) || String(err);
        $('chartErrorOverlay').classList.remove('hidden');
        return;
    }

    // Arka planda MTF + Lider Endeks + Dış Etki (Makro, Fonlama, Duygu, Haber/Bilanço)
    const extraTasks = [];
    if ($('chkMtf').checked) {
        const upTf = getUpperTf(t);
        extraTasks.push(
            fetchMtfCached(src, clean, upTf, state.workerUrl)
                .then(mtfBars => {
                    if (seq !== state.loadSeq) return;
                    state.mtfData = analyzeMtf(mtfBars, bars[bars.length - 1].close, upTf);
                })
                .catch(() => {})
        );
    }
    if ($('chkBench').checked) {
        const spec = getBenchmarkSpec(clean);
        if (spec.exempt) {
            state.benchData = {
                symbol: null,
                market: spec.market,
                isSelf: false,
                exempt: true,
                trend: 'BAĞIMSIZ',
                lastRsi: NaN,
                chg20: 0,
                lastClose: NaN
            };
            state.benchBars = null;
        } else if (spec.isSelf || spec.symbol === clean) {
            state.benchData = analyzeBenchmark(bars, spec, true);
            state.benchBars = bars;
        } else {
            extraTasks.push(
                fetchBenchmarkCached(spec, t, state.workerUrl)
                    .then(bBars => {
                        if (seq !== state.loadSeq || !bBars) return;
                        state.benchData = analyzeBenchmark(bBars, spec, false);
                        state.benchBars = bBars;
                    })
                    .catch(() => {})
            );
        }
    }

    // Varlık sınıfına göre dış etki akışlarını paralel ve önbellekli çek
    const assetSpec = classifyAsset(clean, src);
    if (assetSpec.macroSpecs && assetSpec.macroSpecs.length && state.workerUrl) {
        extraTasks.push(
            fetchMacroSnapshotCached(assetSpec.macroSpecs, state.workerUrl).then(mm => {
                if (seq === state.loadSeq) state.impactFeed.macroMap = mm || {};
            }).catch(() => {})
        );
    }
    if (assetSpec.assetClass === 'crypto') {
        extraTasks.push(
            fetchCryptoFearGreedCached().then(fng => {
                if (seq === state.loadSeq) state.impactFeed.fearGreed = fng;
            }).catch(() => {}),
            fetchBinanceFundingCached(clean).then(fr => {
                if (seq === state.loadSeq) state.impactFeed.fundingRate = fr;
            }).catch(() => {}),
            fetchCryptoNewsCached(assetSpec.baseCoin || 'BTC', state.workerUrl).then(nd => {
                if (seq === state.loadSeq) state.impactFeed.newsData = nd;
            }).catch(() => {})
        );
    } else {
        extraTasks.push(
            fetchWorkerNewsCached(clean, state.workerUrl).then(nd => {
                if (seq === state.loadSeq) state.impactFeed.newsData = nd;
            }).catch(() => {})
        );
    }

    if (extraTasks.length) {
        await Promise.all(extraTasks);
        if (seq === state.loadSeq) {
            state.impactFeed.loading = false;
            runAnalysis();
        }
    } else {
        state.impactFeed.loading = false;
        runAnalysis();
    }
}

// =====================================================================
// CSV YÜKLEYİCİ
// =====================================================================
function handleCsvUpload(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const bars = parseCsvText(String(reader.result || ''));
            stopAutoRefresh();
            state.symbol = file.name.replace(/\.[^.]+$/, '').toUpperCase().slice(0, 14);
            if (state.drawings) state.drawings.setSymbol(state.symbol);
            state.bars = bars;
            state.hasVolume = bars.some(b => b.volume > 0);
            state.activeSource = 'CSV';
            state.mtfData = null;
            state.benchData = null;
            state.benchBars = null;
            state.impactFeed = {
                loading: false,
                macroMap: {},
                fearGreed: null,
                fundingRate: null,
                newsData: { status: 'csv_mode', headlines: [], earningsDaysAway: null }
            };
            state.manualPoints = [];
            updateManualBanner();
            $('symbolInput').value = state.symbol;
            $('hudSource').textContent = 'CSV';
            $('chartErrorOverlay').classList.add('hidden');
            updateLiveBadge();
            runAnalysis();
            if (state.charts) state.charts.fitRecent(200);
            showToast(`CSV yüklendi (${state.bars.length} bar).`);
        } catch (err) {
            showToast(err.message || 'CSV okunamadı.', 'err');
        }
    };
    reader.readAsText(file);
}

// =====================================================================
// MODALLAR, REHBER, WORKER TEST & OLAY BAĞLAYICILARI
// =====================================================================
function updateWorkerUi() {
    const ok = Boolean(state.workerUrl);
    $('workerStatusDot').className = `w-2 h-2 rounded-full ${ok ? 'bg-emerald-400' : 'bg-amber-400'}`;
    $('workerStatusText').textContent = ok ? 'Worker Aktif' : 'Worker Ayarla';
    $('workerUrlInput').value = state.workerUrl;
    $('workerCodePreview').textContent = WORKER_CODE;
}

async function testWorkerConnection() {
    const url = $('workerUrlInput').value.trim().replace(/\/+$/, '');
    const st = $('workerTestStatus');
    if (!url) {
        st.textContent = 'Önce geçerli bir HTTPS Worker adresi girin.';
        st.className = 'p-2.5 rounded-xl border text-xs bg-amber-500/10 border-amber-500/35 text-amber-200';
        st.classList.remove('hidden');
        return;
    }
    st.textContent = 'AAPL grafiği, haber ve Yapay Zeka bağlantısı test ediliyor...';
    st.className = 'p-2.5 rounded-xl border text-xs bg-card border-borderc text-sky-300';
    st.classList.remove('hidden');
    try {
        const bars = await fetchYahooBars('AAPL', '1d', url, '2mo');
        let searchOk = false;
        let newsOk = false;
        try {
            const sr = await fetchWithTimeout(`${url}/search?q=nvidia`, 5000);
            if (sr.ok) {
                const sj = await sr.json();
                searchOk = Array.isArray(sj.quotes) && sj.quotes.length > 0;
            }
        } catch (e) { console.warn('[WorkerAramaTesti]', e); }
        try {
            const nr = await fetchWithTimeout(`${url}/news?symbol=AAPL`, 6000);
            if (nr.ok) {
                const nj = await nr.json();
                newsOk = Boolean(nj && nj.ok === true);
            }
        } catch (e) { console.warn('[WorkerHaberTesti]', e); }
        const aiSt = await fetchAiWorkerStatus(url);
        let aiSummary = 'Eski Worker kodu (Kodu Kopyala ile güncelleyin)';
        if (aiSt.supported) {
            const activeList = [];
            if (aiSt.gemini) activeList.push('Gemini ✓');
            if (aiSt.openai) activeList.push('ChatGPT ✓');
            aiSummary = activeList.length
                ? activeList.join(' + ')
                : 'Kod güncel, fakat Cloudflare Secrets içinde GEMINI_API_KEY / OPENAI_API_KEY eksik';
        }
        st.textContent = `✓ Bağlantı başarılı! AAPL: ${bars.length} mum • Global Arama: ${searchOk ? 'Aktif ✓' : 'Güncelleme gerekir'} • Haber (/news): ${newsOk ? 'Aktif ✓' : 'Güncelleme gerekir'} • Yapay Zeka: ${aiSummary}`;
        st.className = 'p-2.5 rounded-xl border text-xs bg-emerald-500/10 border-emerald-500/35 text-emerald-200';
    } catch (err) {
        st.textContent = `✕ Bağlantı hatası: ${(err && err.message) || err}`;
        st.className = 'p-2.5 rounded-xl border text-xs bg-rose-500/10 border-rose-500/35 text-rose-200';
    }
}

function openConceptModal(key) {
    const c = CONCEPTS[key];
    if (!c) return;
    $('conceptCatBadge').textContent = c.category;
    $('conceptTitle').textContent = c.title;
    $('conceptNedir').textContent = c.nedir;
    $('conceptNeSoyler').textContent = c.neSoyler;
    $('conceptNasil').textContent = c.nasil;
    $('conceptModal').classList.remove('hidden');
}

function renderGlossaryTabs() {
    $('glossaryCatTabs').innerHTML = GLOSSARY_CATS.map(cat => `
        <button type="button" data-gcat="${cat}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
            state.glossaryCat === cat
                ? 'bg-sky-400 text-slate-950 border-sky-400'
                : 'bg-card text-slate-300 border-borderc hover:text-white'
        }">${cat}</button>`).join('');
}

function renderGlossaryList() {
    const q = normTr($('glossarySearchInput').value).trim();
    const items = Object.entries(CONCEPTS).filter(([, c]) => {
        if (state.glossaryCat !== 'Tümü' && c.category !== state.glossaryCat) return false;
        if (!q) return true;
        return normTr(`${c.title} ${c.category} ${c.nedir} ${c.neSoyler} ${c.nasil}`).includes(q);
    });
    $('glossaryListContainer').innerHTML = items.length
        ? items.map(([, c]) => `
            <div class="bg-card border border-borderc rounded-xl p-3.5 space-y-1.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h4 class="font-bold text-white">${escHtml(c.title)}</h4>
                    <span class="text-[10px] font-mono px-2 py-0.5 rounded bg-appbg border border-borderc text-sky-300">${escHtml(c.category)}</span>
                </div>
                <p class="text-slate-300"><b class="text-sky-400">Nedir:</b> ${escHtml(c.nedir)}</p>
                <p class="text-slate-300"><b class="text-emerald-400">Ne Söyler:</b> ${escHtml(c.neSoyler)}</p>
                <p class="text-slate-300 whitespace-pre-line"><b class="text-amber-400">Kullanım:</b> ${escHtml(c.nasil)}</p>
            </div>`).join('')
        : '<div class="text-center text-slate-400 py-8 text-xs">Aramanızla eşleşen kavram bulunamadı.</div>';
}

function updateManualBanner() {
    const b = $('manualBanner');
    if (state.mode !== 'manual') {
        b.classList.add('hidden');
        return;
    }
    b.classList.remove('hidden');
    const steps = [
        '1/4: Üst direnç için 1. tepeye (U1) tıklayın.',
        '2/4: Üst direnç için 2. tepeye (U2) tıklayın.',
        '3/4: Alt destek için 1. dibe (L1) tıklayın.',
        '4/4: Alt destek için 2. dibe (L2) tıklayın.',
        '✓ 4 nokta tamamlandı — formasyon analiz edildi.'
    ];
    $('manualStepText').textContent = steps[Math.min(4, state.manualPoints.length)];
}

function setScaleMode(mode, skipAnalysis) {
    state.scaleMode = mode;
    try { localStorage.setItem(STORAGE_SCALE_KEY, mode); } catch (e) { /* localStorage erişilemeyebilir */ }
    $('scaleLogBtn').className = `px-2.5 py-1.5 text-xs font-mono rounded-lg transition ${
        mode === 'log' ? 'font-bold bg-sky-400 text-slate-950' : 'font-semibold text-slate-400 hover:text-white'
    }`;
    $('scaleLinBtn').className = `px-2.5 py-1.5 text-xs font-mono rounded-lg transition ${
        mode === 'lin' ? 'font-bold bg-sky-400 text-slate-950' : 'font-semibold text-slate-400 hover:text-white'
    }`;
    if (state.charts) state.charts.setScaleMode(mode);
    if (!applyingRemoteState) triggerSettingsCloudSync();
    if (!skipAnalysis && state.bars.length) runAnalysis();
}

function setMode(m) {
    state.mode = m;
    state.manualPoints = [];
    if (m === 'manual' && state.drawings) {
        state.drawings.setTool('cursor');
    }
    $('modeAutoBtn').className = `px-2.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition ${
        m === 'auto' ? 'bg-card text-white border border-borderc' : 'text-slate-400 hover:text-white'
    }`;
    $('modeManualBtn').className = `px-2.5 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition ${
        m === 'manual' ? 'bg-card text-white border border-borderc' : 'text-slate-400 hover:text-white'
    }`;
    updateManualBanner();
    if (state.bars.length) runAnalysis();
}

async function onMtfToggle() {
    if (!state.bars.length) return;
    if ($('chkMtf').checked && !state.mtfData && state.activeSource !== 'CSV') {
        try {
            const up = getUpperTf(state.timeframe);
            const mb = await fetchMtfCached(resolveSource(state.symbol, state.sourceMode), state.symbol, up, state.workerUrl);
            state.mtfData = analyzeMtf(mb, state.bars[state.bars.length - 1].close, up);
    } catch (e) { console.warn('[MTFVerisi]', e); }
    }
    runAnalysis();
}

async function onBenchToggle() {
    if (!state.bars.length) return;
    if ($('chkBench').checked && !state.benchData && state.activeSource !== 'CSV') {
        const spec = getBenchmarkSpec(state.symbol);
        if (spec.exempt) {
            state.benchData = {
                symbol: null,
                market: spec.market,
                isSelf: false,
                exempt: true,
                trend: 'BAĞIMSIZ',
                lastRsi: NaN,
                chg20: 0,
                lastClose: NaN
            };
            state.benchBars = null;
        } else if (spec.isSelf || spec.symbol === state.symbol) {
            state.benchData = analyzeBenchmark(state.bars, spec, true);
            state.benchBars = state.bars;
        } else {
            try {
                const bb = await fetchBenchmarkCached(spec, state.timeframe, state.workerUrl);
                if (bb) {
                    state.benchData = analyzeBenchmark(bb, spec, false);
                    state.benchBars = bb;
                }
    } catch (e) { console.warn('[LiderEndeks]', e); }
        }
    }
    runAnalysis();
}

// =====================================================================
// FAVORİLER SİNYAL RADARI (ÇOKLU SEMBOL TARAYICI)
// =====================================================================
function evaluateRadarBars(sym, bars, sourceLabel, benchCtx = null, extraCtx = null) {
    const n = bars.length;
    const atrArr = calcATR(bars, 14);
    const lastAtr = atrArr[n - 1] || (bars[n - 1].close * 0.02);
    const squeeze = calcVolatilitySqueeze(bars, atrArr);
    const adx = calcADX(bars, 14);

    const tfSec = TF_SECONDS[state.timeframe] || 86400;
    const nowSec = Math.floor(Date.now() / 1000);
    const liveLastBar = (nowSec - bars[n - 1].time) < tfSec;

    const strictTouches = Boolean($('chkStrictTouches') && $('chkStrictTouches').checked);
    const pat = detectAutoPattern(bars, state.pivotN, atrArr, squeeze, liveLastBar, state.scaleMode, strictTouches);

    const ema50 = calcEMA(bars, 50);
    const aboveEma50 = Number.isFinite(ema50[n - 1]) ? (bars[n - 1].close >= ema50[n - 1]) : null;

    // Hızlı Erken Çıkış: Formasyon yoksa ağır göstergeleri (RSI, MTF, Hacim Profili, OBV, Trend/VCP,
    // Piyasa Yapısı, EMA200, Testere, İşlem Planı) hiç hesaplamadan "formasyon yok" sonucunu döndür.
    // Gerçek evren sektör genişliği (breadth) için aboveEma50 yine de hesaplanıp taşınır.
    if (!pat) {
        return {
            symbol: sym,
            symbolInfo: resolveSymbolInfo(sym, sourceLabel === 'Binance' ? 'binance' : 'yahoo', LOCAL_SYMBOLS),
            source: sourceLabel,
            error: null,
            price: bars[n - 1].close,
            aboveEma50,
            pat: null,
            candle: { found: false },
            adxLast: adx.last,
            dir: null,
            plan: null,
            slMeta: null,
            totalScore: 0,
            scoreCapped: false,
            capReasons: [],
            mtfMod: 0,
            benchMod: 0,
            isPreliminary: false,
            statusCode: null,
            statusText: '',
            statusTone: 'slate',
            structureAligned: false,
            structureEventLabel: '',
            hasBreakout: false,
            retestConfirmed: false,
            liquiditySweep: false,
            isStrongBreakoutClose: false,
            isExhaustionBreakout: false,
            postBreakoutWarning: null,
            rsiMomentumShift: null,
            forecastGrade: null,
            forecastDir: null,
            forecastUpPct: null,
            forecastDownPct: null,
            forecastTp1Pct: null,
            forecastSlPct: null,
            forecastAsymmetry: null,
            forecastEta: null,
            forecastInvalidation: null,
            forecastHorizon: null,
            forecastMemoryLabel: '',
            forecastAligned: false,
            forecastConflict: false,
            mcStopRiskHigh: false,
            actionable: false
        };
    }

    const candle = detectCandleConfirm(bars, pat);
    const rsi = analyzeRSI(bars, state.rsiPeriod);

    let dir = null;
    if (pat) {
        if (pat.breakoutDir) dir = pat.breakoutDir;
        else if (pat.bias === 'BOĞA') dir = 'bull';
        else if (pat.bias === 'AYI') dir = 'bear';
        else if (candle.dir) dir = candle.dir;
    }

    const ema200 = calcEMA(bars, 200);
    const emaStretch = calcEmaStretch({
        lastClose: bars[n - 1].close,
        e50: ema50[n - 1],
        e200: ema200[n - 1],
        lastAtr,
        dir
    });

    const { rsiScore, conflict } = calcRsiScoreAndConflict(rsi, dir, emaStretch);

    // 1) Üst zaman dilimi (MTF) hesabı — 2. adım doğrulamada gerçek üst vade verisi varsa onu kullanır
    let mtfData = null;
    let mtfMod = 0;
    const useMtf = Boolean($('chkMtf') && $('chkMtf').checked);
    const useMtfWalls = Boolean($('chkMtfWalls') && $('chkMtfWalls').checked);
    if ((useMtf || useMtfWalls) && pat) {
        if (extraCtx && extraCtx.mtfDataOverride) {
            mtfData = extraCtx.mtfDataOverride;
        } else {
            const upTf = getUpperTf(state.timeframe);
            const upBars = resampleToUpperTf(bars, state.timeframe);
            if (upBars.length >= 25) {
                mtfData = analyzeMtf(upBars, bars[n - 1].close, upTf);
            }
        }
    }
    if (useMtf && mtfData && dir) {
        if ((dir === 'bull' && mtfData.trend === 'BOĞA') || (dir === 'bear' && mtfData.trend === 'AYI')) {
            mtfMod = 12;
        } else if ((dir === 'bull' && mtfData.trend === 'AYI') || (dir === 'bear' && mtfData.trend === 'BOĞA')) {
            mtfMod = -18;
        }
    }

    // 2) Lider Endeks Rüzgarı + Göreceli Güç (RS) — piyasa başına tek önbellekli lider verisiyle
    const useBench = Boolean($('chkBench') && $('chkBench').checked);
    let benchMod = 0;
    let relStrength = null;
    if (useBench && benchCtx && benchCtx.benchData && !benchCtx.benchData.isSelf && !benchCtx.benchData.exempt) {
        if (dir) {
            if ((dir === 'bull' && benchCtx.benchData.trend === 'BOĞA') || (dir === 'bear' && benchCtx.benchData.trend === 'AYI')) {
                benchMod = 5;
            } else if ((dir === 'bull' && benchCtx.benchData.trend === 'AYI') || (dir === 'bear' && benchCtx.benchData.trend === 'BOĞA')) {
                benchMod = -10;
            }
        }
        if (benchCtx.benchBars && benchCtx.benchBars.length >= 25) {
            relStrength = calcRelativeStrength(bars, benchCtx.benchBars, 50);
        }
    }

    const volProfile = calcVolumeProfileAndVWAP(bars, 120, 24, { tf: state.timeframe });
    const obvData = analyzeOBV(bars, 90);
    const supertrend = calcSupertrend(bars, 10, 3.0);
    const plan = buildTradePlan({
        bars,
        pat,
        dir,
        atrArr,
        lastAtr,
        scaleMode: state.scaleMode,
        mtfData,
        useMtfWalls,
        supertrend,
        tf: state.timeframe,
        hybridExitMode: state.timeframe === '4h' && state.hybridExit4h
    });
    const pocVwapAlign = (plan && volProfile.hasVolume)
        ? analyzePocVwapAlignment({
            dir,
            entry: plan.entry,
            tp1: plan.tp1,
            lastClose: bars[n - 1].close,
            poc: volProfile.poc,
            vwap: volProfile.lastVwap
        })
        : null;
    const trendVcp = analyzeTrendTemplateAndVCP(bars);
    const marketStructure = analyzeMarketStructure(bars, state.pivotN, atrArr);

    const chopProfile = pat ? calcMarketChopProfile(bars) : null;

    let qualMods = calcSignalQualityModifiers({
        pat,
        dir,
        adxLast: adx.last,
        pocVwapAlign,
        obvData,
        trendVcp,
        marketStructure,
        relStrength,
        emaStretch,
        chopProfile,
        postBreakoutCandleWarning: Boolean(candle && candle.postBreakoutWarning)
    });

    const patScore = pat ? pat.score : 0;
    const cdlAlign = evaluateCandleAlignment(candle, dir);
    const cdlScore = cdlAlign.effectiveScore;
    const extraImpactMod = (extraCtx && Number.isFinite(Number(extraCtx.impactMod))) ? Number(extraCtx.impactMod) : 0;
    const extraEarningsDays = (extraCtx && Number.isFinite(Number(extraCtx.earningsDaysAway))) ? Number(extraCtx.earningsDaysAway) : null;

    const computeScoreInfo = qm => {
        if (!pat) return { totalScore: 0, rawScore: 0, scoreCapped: false, capReasons: [], capCodes: [] };
        const raw = Math.max(0, Math.min(100, patScore + cdlScore + cdlAlign.mod + rsiScore + mtfMod + benchMod + qm.totalMod + extraImpactMod));
        const capped = applySignalSafetyCaps({
            rawScore: raw,
            pat,
            plan,
            qualMods: qm,
            cdlAlign,
            candle,
            conflict,
            mtfMod,
            earningsDaysAway: extraEarningsDays
        });
        return { ...capped, rawScore: raw };
    };

    let scoreInfo = computeScoreInfo(qualMods);
    let totalScore = scoreInfo.totalScore;
    let btFeedback = null;

    // 3) 2. Aşama: Sadece güçlü adaylarda (58+ puan) Mini Backtest + Tahmin & Olasılık Motorunu çalıştır
    // (100 hissenin tamamında hızı düşürmeden ana grafikle birebir puan ve olasılık uyumu sağlar)
    if (pat && totalScore >= 60) {
        const backtest = runMiniBacktest(bars, state.pivotN, atrArr, state.scaleMode, strictTouches);
        btFeedback = calcBacktestFeedback(backtest, pat.conceptKey);
        if (btFeedback && btFeedback.mod !== 0) {
            qualMods = calcSignalQualityModifiers({
                pat,
                dir,
                adxLast: adx.last,
                pocVwapAlign,
                obvData,
                btFeedback,
                trendVcp,
                marketStructure,
                relStrength,
                emaStretch,
                chopProfile,
                postBreakoutCandleWarning: Boolean(candle && candle.postBreakoutWarning)
            });
            scoreInfo = computeScoreInfo(qualMods);
            totalScore = scoreInfo.totalScore;
        }
    }

    let forecastGrade = null;
    let forecastDir = null;
    let forecastUpPct = null;
    let forecastDownPct = null;
    let forecastTp1Pct = null;
    let forecastSlPct = null;
    let forecastAsymmetry = null;
    let forecastEta = null;
    let forecastInvalidation = null;
    let forecastHorizon = null;
    let forecastMemoryLabel = '';
    let mcStopRiskHigh = false;

    if (pat && totalScore >= 58 && bars.length >= 40) {
        const fc = buildForecastReport({
            bars,
            timeframe: state.timeframe,
            ema50,
            ema200,
            atrArr,
            lastAtr,
            rsi,
            adx,
            squeeze,
            volProfile,
            mtfData,
            marketStructure,
            relStrength,
            pat,
            candle,
            plan,
            totalScore,
            btFeedback
        });
        if (fc && fc.ready) {
            const fh = fc.horizons[fc.bestHorizon] || fc.horizons[10];
            forecastGrade = fc.confidenceGrade;
            forecastHorizon = fh ? fh.horizon : fc.bestHorizon;
            forecastDir = fh ? fh.direction : 'neutral';
            forecastUpPct = fh ? fh.upPct : null;
            forecastDownPct = fh ? fh.downPct : null;
            forecastAsymmetry = fh ? fh.asymmetryRatio : null;
            forecastTp1Pct = fh && fh.planOutcome ? fh.planOutcome.tp1Pct : null;
            forecastSlPct = fh && fh.planOutcome ? fh.planOutcome.slPct : null;
            forecastEta = fh && fh.planOutcome ? fh.planOutcome.medianBarsToTp1 : null;
            forecastInvalidation = fc.invalidationPrice;
            forecastMemoryLabel = fc.memory ? fc.memory.label : '';

            const fcCap = applyForecastSafetyCap({
                totalScore,
                rawScore: scoreInfo.rawScore,
                scoreCapped: scoreInfo.scoreCapped,
                capReasons: scoreInfo.capReasons,
                capCodes: scoreInfo.capCodes || [],
                dir,
                forecastDir,
                forecastTp1Pct,
                forecastSlPct
            });
            totalScore = fcCap.totalScore;
            mcStopRiskHigh = Boolean(fcCap.mcStopRiskHigh);
            scoreInfo = {
                ...scoreInfo,
                totalScore: fcCap.totalScore,
                scoreCapped: fcCap.scoreCapped,
                capReasons: fcCap.capReasons,
                capCodes: fcCap.capCodes || []
            };
        }
    }

    const isPreliminary = Boolean(pat && pat.isPreliminaryBreakout);
    const statusCode = plan && plan.priceStatus ? plan.priceStatus.code : null;
    const statusText = plan && plan.priceStatus ? plan.priceStatus.text : '';
    const statusTone = plan && plan.priceStatus ? plan.priceStatus.tone : 'slate';
    const symbolInfo = resolveSymbolInfo(sym, sourceLabel === 'Binance' ? 'binance' : 'yahoo', LOCAL_SYMBOLS);

    const result = {
        symbol: sym,
        symbolInfo,
        source: sourceLabel,
        error: null,
        price: bars[n - 1].close,
        pat,
        candle,
        adxLast: adx.last,
        dir,
        plan,
        volRatio: plan && Number.isFinite(plan.volRatio) ? plan.volRatio : 0,
        aboveEma50: Boolean(Number.isFinite(ema50[n - 1]) && bars[n - 1].close >= ema50[n - 1]),
        slMeta: plan && plan.slMeta ? plan.slMeta : null,
        totalScore,
        scoreBreakdown: {
            form: patScore,
            candle: cdlScore + cdlAlign.mod,
            rsi: rsiScore,
            mtf: mtfMod,
            bench: benchMod,
            impact: extraImpactMod,
            qualTotal: qualMods ? qualMods.totalMod : 0
        },
        scoreCapped: Boolean(scoreInfo.scoreCapped),
        capReasons: scoreInfo.capReasons || [],
        capCodes: scoreInfo.capCodes || [],
        mtfMod,
        benchMod,
        radarVerified: Boolean(extraCtx && extraCtx.radarVerified),
        earningsDaysAway: extraEarningsDays,
        isPreliminary,
        statusCode,
        statusText,
        statusTone,
        pocWallBlocked: Boolean(qualMods.pocWallBlocked),
        obvAligned: Boolean(qualMods.obvAligned),
        trendAligned: Boolean(qualMods.trendAligned),
        vcpConfirmed: Boolean(qualMods.vcpConfirmed),
        structureAligned: Boolean(qualMods.structureAligned),
        structureEventLabel: qualMods.structureEventLabel || '',
        hasBreakout: Boolean(pat && pat.breakoutDir),
        breakoutAge: (pat && pat.breakoutIdx !== null && Number.isFinite(pat.breakoutIdx)) ? Math.max(0, (bars.length - 1) - pat.breakoutIdx) : null,
        retestConfirmed: Boolean(pat && pat.retestConfirmed),
        liquiditySweep: Boolean(pat && pat.liquiditySweep && dir && pat.liquiditySweep.dir === dir),
        isStrongBreakoutClose: Boolean(pat && pat.isStrongBreakoutClose),
        isOverextended: Boolean(qualMods.isOverextended),
        isExhaustionBreakout: Boolean(pat && pat.isExhaustionBreakout),
        postBreakoutWarning: candle && candle.postBreakoutWarning ? candle.postBreakoutWarning : null,
        rsiMomentumShift: rsi && rsi.momentumShift ? rsi.momentumShift : null,
        forecastGrade,
        forecastDir,
        forecastUpPct,
        forecastDownPct,
        forecastTp1Pct,
        forecastSlPct,
        forecastAsymmetry,
        forecastEta,
        forecastInvalidation,
        forecastHorizon,
        forecastMemoryLabel,
        forecastAligned: Boolean(forecastDir && dir && forecastDir === dir && (forecastGrade === 'A' || forecastGrade === 'B')),
        forecastConflict: Boolean(forecastDir && forecastDir !== 'neutral' && dir && forecastDir !== dir),
        mcStopRiskHigh,
        squeeze
    };
    result.actionable = isRadarItemActionable(result);
    result.optionsPlan = buildOptionsContractPlan({
        symbol: sym,
        bars,
        tf: state.timeframe,
        dir,
        totalScore,
        actionable: result.actionable,
        doubleConfirmed: isRadarItemDoubleConfirmed(result),
        breakoutAge: result.breakoutAge,
        squeeze,
        plan,
        forecast: forecastEta ? { etaBars: forecastEta } : null,
        earningsDaysAway: extraEarningsDays,
        tripleRegime: state.usTripleRegime
    });
    return result;
}

function updateRadarUniverseTabsUI() {
    const u = getRadarUniverse(state.radarUniverse);
    const activeCat = (u && u.category) || 'favorites';
    if (u && state.radarLastByCat) {
        state.radarLastByCat[activeCat] = u.id;
    }
    if ($('radarUniverseDesc') && u) {
        const count = getRadarUniverseSymbols(u.id, state.favorites).length;
        $('radarUniverseDesc').textContent = `${u.description} (${count} sembol)`;
    }
    const isLive = state.radarViewMode === 'live';
    const isBatch = state.radarViewMode === 'batch_bt';
    if ($('radarSmartControls')) $('radarSmartControls').classList.toggle('hidden', !isLive);
    if ($('copyRadarTopBtn')) $('copyRadarTopBtn').classList.toggle('hidden', !isLive);
    if ($('runRadarAgentBtn')) $('runRadarAgentBtn').classList.toggle('hidden', isBatch);
    if (!isLive && $('radarMarketPulseBar')) $('radarMarketPulseBar').classList.add('hidden');

    const catWrap = $('radarCategoryTabs');
    if (catWrap) {
        catWrap.querySelectorAll('[data-radar-cat]').forEach(btn => {
            const active = btn.dataset.radarCat === activeCat;
            btn.className = active
                ? 'px-2.5 py-1 rounded-lg font-bold border transition bg-sky-400 text-slate-950 border-sky-300'
                : 'px-2.5 py-1 rounded-lg font-semibold border transition bg-appbg/80 hover:bg-hoverc text-slate-300 border-borderc';
        });
    }

    const tabs = $('radarUniverseTabs');
    if (!tabs) return;
    const list = getRadarUniversesByCategory(activeCat);
    tabs.innerHTML = list.map(item => {
        const count = getRadarUniverseSymbols(item.id, state.favorites).length;
        const active = item.id === (u ? u.id : state.radarUniverse);
        const cls = active
            ? 'px-2.5 py-1 rounded-lg font-bold border transition bg-sky-500/25 text-sky-100 border-sky-400/70'
            : 'px-2.5 py-1 rounded-lg font-semibold border transition bg-appbg/80 hover:bg-hoverc text-slate-300 border-borderc';
        const cntCls = active ? 'text-sky-200/90' : 'text-slate-400';
        return `<button type="button" data-radar-universe="${escHtml(item.id)}" class="${cls}">${escHtml(item.label)} <span class="font-mono text-[10px] ${cntCls}">(${count})</span></button>`;
    }).join('');
}

async function fetchRadarBarsWithRetry(src, sym, tf, workerUrl, throttle, isAliveFn) {
    const maxRetries = throttle && Number.isFinite(throttle.maxRetries) ? throttle.maxRetries : 1;
    const retryDelayMs = throttle && Number.isFinite(throttle.retryDelayMs) ? throttle.retryDelayMs : 550;
    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (isAliveFn && !isAliveFn()) return null;
        try {
            return await fetchBars(src, sym, tf, workerUrl);
        } catch (err) {
            lastErr = err;
            const msg = (err && err.message) ? err.message : '';
            if (msg.includes('Worker') || attempt >= maxRetries) throw err;
            await new Promise(r => setTimeout(r, retryDelayMs * (attempt + 1)));
        }
    }
    throw lastErr;
}

function fmtRadarEta(startedAt, completed, total) {
    if (total < 40 || completed < 4 || completed >= total) return '';
    const elapsedSec = (Date.now() - startedAt) / 1000;
    if (elapsedSec < 1) return '';
    const remSec = Math.max(1, Math.round((elapsedSec / completed) * (total - completed)));
    if (remSec >= 90) {
        const m = Math.floor(remSec / 60);
        const s = remSec % 60;
        return ` • ~${m} dk ${s} sn kaldı`;
    }
    return ` • ~${remSec} sn kaldı`;
}

function stopRadarScan(silent = false) {
    state.radarSeq++;
    state.radarAgentSeq++;
    const wasScanning = state.radarScanning;
    state.radarScanning = false;
    state.radarAgentRunning = false;
    if ($('runRadarScanBtn')) {
        $('runRadarScanBtn').disabled = false;
        $('runRadarScanBtn').textContent = '🔍 Tara';
    }
    if ($('runBatchBacktestBtn')) {
        $('runBatchBacktestBtn').disabled = false;
        $('runBatchBacktestBtn').textContent = '📊 Toplu Geçmiş Testi';
    }
    if ($('runRadarAgentBtn')) {
        $('runRadarAgentBtn').disabled = false;
        $('runRadarAgentBtn').textContent = '🤖 Ajanla Derin İncele';
    }
    if ($('stopRadarScanBtn')) {
        $('stopRadarScanBtn').classList.add('hidden');
    }
    if (wasScanning && !silent) {
        if (state.radarViewMode === 'batch_bt') {
            const agg = aggregateBatchBacktest(state.batchBtEntries);
            const pfTxt = agg.profitFactor >= 9.99 ? '9.99+' : agg.profitFactor.toFixed(2);
            if ($('radarProgressText')) {
                $('radarProgressText').textContent = `Durduruldu (${agg.symbolsTested} sembol • ${agg.closed} işlem • %${agg.winRate} isabet • PF ${pfTxt})`;
            }
            renderBatchBacktestReport();
        } else {
            const strongCount = state.radarResults.filter(x => !x.error && x.totalScore >= RADAR_READY_MIN_SCORE).length;
            if ($('radarProgressText')) {
                $('radarProgressText').textContent = `Durduruldu (${state.radarResults.length} tarandı • ${strongCount} fırsat ${RADAR_READY_MIN_SCORE}+)`;
            }
            renderRadarResults();
        }
    }
}

function renderBatchBacktestReport() {
    const box = $('radarResultsContainer');
    if (!box) return;
    const u = getRadarUniverse(state.radarUniverse);
    const agg = aggregateBatchBacktest(state.batchBtEntries);
    const errEntries = state.batchBtEntries.filter(x => x && x.error);
    const totalSyms = getRadarUniverseSymbols(u.id, state.favorites).length;

    const statusBadge = state.radarScanning
        ? '<span class="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-200 border border-purple-500/40 font-mono text-[10px] font-bold">⏳ Test Sürüyor</span>'
        : '<span class="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono text-[10px] font-bold">✓ Karne Hazır</span>';

    const headerHtml = `
        <div class="px-3.5 py-2.5 rounded-xl bg-purple-500/10 border border-purple-500/30 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-white text-xs">📊 ${escHtml(u.label)} — Toplu Geçmiş Başarı Karnesi</span>
                <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-card border border-borderc text-sky-300">${escHtml(state.timeframe.toUpperCase())}</span>
                ${statusBadge}
                <span class="text-[11px] text-slate-400 font-mono">${agg.symbolsTested}/${totalSyms} sembol${errEntries.length ? ` • ${errEntries.length} hata` : ''}</span>
            </div>
            <button type="button" data-radar-mode="live" class="px-2.5 py-1 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/40 text-sky-200 font-bold text-[11px] transition">
                📡 Canlı Sinyallere Dön
            </button>
        </div>`;

    if (agg.closed === 0) {
        let bodyMsg = '';
        if (state.radarScanning) {
            bodyMsg = `<div class="text-center py-8 text-purple-200">${escHtml(u.label)} geçmişi taranıyor... İlk kapanmış işlemler hesaplandığında karne burada canlı olarak güncellenecek.</div>`;
        } else if (errEntries.length > 0 && agg.symbolsTested === 0) {
            bodyMsg = `<div class="text-center py-8 text-rose-300">Veri alınamadığı için geçmiş testi yapılamadı.<br><span class="text-[11px] text-slate-400">${escHtml(errEntries[0].error)}</span></div>`;
        } else {
            bodyMsg = `<div class="text-center py-8 text-slate-400">${escHtml(u.label)} (${escHtml(state.timeframe.toUpperCase())}) içinde test edilen sembollerde kapanmış geçmiş formasyon işlemi bulunamadı.</div>`;
        }
        box.innerHTML = headerHtml + bodyMsg;
        return;
    }

    const wrCls = agg.winRate >= 55 ? 'text-emerald-300' : agg.winRate >= 45 ? 'text-sky-300' : 'text-rose-300';
    const pfStr = agg.profitFactor >= 9.99 ? '9.99+' : agg.profitFactor.toFixed(2);
    const pfCls = agg.profitFactor >= 1.5 ? 'text-emerald-300' : agg.profitFactor >= 1.15 ? 'text-sky-300' : agg.profitFactor >= 1.0 ? 'text-amber-300' : 'text-rose-300';
    const netCls = agg.netR >= 0 ? 'text-emerald-300' : 'text-rose-300';
    const expCls = agg.expectancyR >= 0 ? 'text-emerald-300' : 'text-rose-300';
    const fmtSignedR = v => `${v >= 0 ? '+' : ''}${v.toFixed(2)}R`;

    const kpiHtml = `
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc">
                <div class="text-[10px] text-slate-400">Kapanan İşlem</div>
                <div class="text-base font-mono font-extrabold text-white mt-0.5 tabular-nums">${agg.closed}</div>
                <div class="text-[10px] text-slate-500 mt-0.5">${agg.symbolsWithTrades} sembol • ${agg.open} açık</div>
            </div>
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc">
                <div class="text-[10px] text-slate-400">Genel İsabet</div>
                <div class="text-base font-mono font-extrabold ${wrCls} mt-0.5 tabular-nums">%${agg.winRate}</div>
                <div class="text-[10px] text-slate-400 mt-0.5 font-mono">TP2:${agg.tp2} • TP1:${agg.tp1} • SL:${agg.sl}${agg.timeout ? ` • ZA:${agg.timeout}` : ''}</div>${agg.sampleWarning ? '<div class="text-[10px] text-amber-300 mt-0.5">⚠ Az örneklem (&lt;20)</div>' : ''}
            </div>
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc">
                <div class="text-[10px] text-slate-400">Kâr Faktörü (PF)</div>
                <div class="text-base font-mono font-extrabold ${pfCls} mt-0.5 tabular-nums">${pfStr}</div>
                <div class="text-[10px] text-slate-500 mt-0.5">${agg.profitFactor >= 1.5 ? 'Güçlü avantaj' : agg.profitFactor >= 1.15 ? 'Pozitif avantaj' : agg.profitFactor >= 1.0 ? 'Başabaş üstü' : 'Zayıf verim'}</div>
            </div>
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc">
                <div class="text-[10px] text-slate-400">Toplam Net Getiri</div>
                <div class="text-base font-mono font-extrabold ${netCls} mt-0.5 tabular-nums">${agg.netR >= 0 ? '+' : ''}${agg.netR.toFixed(1)}R</div>
                <div class="text-[10px] ${expCls} mt-0.5 font-mono">İşlem başı: ${fmtSignedR(agg.expectancyR)}</div>
            </div>
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc col-span-2 sm:col-span-1">
                <div class="text-[10px] text-slate-400">En Zorlu Seri</div>
                <div class="text-base font-mono font-extrabold text-amber-300 mt-0.5 tabular-nums">${agg.maxConsecLoss} kayıp</div>
                <div class="text-[10px] text-rose-300/90 mt-0.5 font-mono">Maks. düşüş: -${agg.maxDrawdownR.toFixed(1)}R</div>
            </div>
        </div>`;

    // 🚀 TP1 Sonrası Supertrend (10, 3) Kâr Takibi ile Sabit TP2 Çıkışı Karşılaştırması
    let runnerHtml = '';
    if (Number.isFinite(agg.runnerNetR)) {
        const runDiff = Number((agg.runnerNetR - agg.netR).toFixed(2));
        const runBetter = runDiff >= 0;
        const runPfStr = agg.runnerProfitFactor >= 9.99 ? '9.99+' : Number(agg.runnerProfitFactor || 0).toFixed(2);
        const runNetCls = agg.runnerNetR >= 0 ? 'text-emerald-300' : 'text-rose-300';
        const diffCls = runBetter ? 'text-emerald-300' : 'text-amber-300';
        runnerHtml = `
        <div class="px-3 py-2 rounded-xl ${runBetter ? 'bg-emerald-500/8 border-emerald-500/30' : 'bg-amber-500/8 border-amber-500/30'} border flex flex-wrap items-center justify-between gap-2" title="TP1'de pozisyonun %20'si kapatılır; kalan %80 sabit TP2 yerine Supertrend (10, 3) takip stobu ile taşınır. Bu kutu iki yöntemin aynı işlemlerdeki toplam sonucunu karşılaştırır.">
            <span class="font-bold text-[11px] text-white">🚀 TP1 Sonrası Supertrend (10, 3) Kâr Takibi</span>
            <div class="font-mono text-[11px] flex flex-wrap items-center gap-2.5 tabular-nums">
                <span class="text-slate-400">Sabit TP2: <b class="${netCls}">${fmtSignedR(agg.netR)}</b></span>
                <span class="text-slate-400">ST Takip: <b class="${runNetCls}">${fmtSignedR(agg.runnerNetR)}</b></span>
                <span class="text-slate-400">PF: <b class="text-sky-300">${runPfStr}</b></span>
                <span class="text-slate-400">İşlem başı: <b class="${runNetCls}">${fmtSignedR(Number(agg.runnerExpectancyR || 0))}</b></span>
                <span class="px-1.5 py-0.5 rounded bg-appbg/80 border border-borderc ${diffCls} font-bold">Fark: ${fmtSignedR(runDiff)}</span>
            </div>
        </div>`;
    }

    // 💼 Gerçek Veri Portföy, Üçlü ABD Rejim/VIX Kalkanı & Walk-Forward (İlk %50 vs Son %50) Simülasyonu
    const pCfg = {
        exitMode: 'runner',
        maxConcurrent: 5,
        maxPerSector: 2,
        riskPct: 0.85,
        initialCapital: 10000,
        regimeGate: 'flexible',
        vixMax: 0,
        dirFilter: 'bull',
        minQuality: 0,
        minVolRatio: 1.2,
        ...(state.portfolioBtCfg || {})
    };
    const benchTimelines = state.batchBtBenchTimelines || {};
    const vixTimeline = state.batchBtVixTimeline || [];
    const hasBenchTimelines = Object.keys(benchTimelines).length > 0;
    const pSim = simulatePortfolioWalkForward(state.batchBtEntries, { ...pCfg, benchmarkTimelines: benchTimelines, vixTimeline });
    const shieldActive = (pCfg.regimeGate !== 'off' && hasBenchTimelines) || (pCfg.vixMax > 0 && vixTimeline.length > 0);
    const baseSim = shieldActive
        ? simulatePortfolioWalkForward(state.batchBtEntries, { ...pCfg, regimeGate: 'off', vixMax: 0, benchmarkTimelines: benchTimelines, vixTimeline })
        : null;

    let portfolioWfHtml = '';
    if (agg.closed > 0) {
        const pfFmt = v => (v >= 9.99 ? '9.99+' : Number(v || 0).toFixed(2));
        const pctFmt = v => `${v >= 0 ? '+' : ''}${Number(v || 0).toFixed(1)}%`;
        const pfColor = v => v >= 1.5 ? 'text-emerald-300' : v >= 1.15 ? 'text-sky-300' : v >= 1.0 ? 'text-amber-300' : 'text-rose-300';
        const pillCls = (active) => active
            ? 'px-2 py-0.5 rounded-md bg-sky-500/25 border border-sky-400/50 text-sky-200 font-bold'
            : 'px-2 py-0.5 rounded-md bg-card border border-borderc text-slate-400 hover:text-white';
        const shieldPillCls = (active) => active
            ? 'px-2 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/55 text-emerald-200 font-bold'
            : 'px-2 py-0.5 rounded-md bg-card border border-borderc text-slate-400 hover:text-white';
        const benchTag = (pSim.benchmarkSymbols && pSim.benchmarkSymbols.length)
            ? pSim.benchmarkSymbols.join(', ')
            : (hasBenchTimelines ? Object.keys(benchTimelines).join(', ') : '');

        const controlsHtml = `
            <div class="space-y-1.5 text-[10px]">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-1 flex-wrap" title="Ana ABD endeksinin (QQQ/SPY) ve ^VIX rejimine göre ters kırılımları filtreler (sıfır lookahead)">
                        <span class="text-slate-400 mr-0.5">🛡️ Rejim${benchTag ? ` (${escHtml(benchTag)})` : ''}:</span>
                        <button type="button" data-pbt-regime="off" class="${pillCls(pCfg.regimeGate === 'off')}">Kapalı</button>
                        <button type="button" data-pbt-regime="flexible" class="${shieldPillCls(pCfg.regimeGate === 'flexible')}" title="Faz 4 Esnek Kalkan: Endeks > EMA50 VE (VIX < 30 VEYA VIX < VIX_EMA20)">🛡️ Esnek Kalkan</button>
                        <button type="button" data-pbt-regime="ema50" class="${shieldPillCls(pCfg.regimeGate === 'ema50')}">🛡️ EMA50</button>
                        <button type="button" data-pbt-regime="strict" class="${shieldPillCls(pCfg.regimeGate === 'strict')}">🛡️ 50+200</button>
                    </div>
                    <div class="flex items-center gap-1 flex-wrap" title="Kırılım barı hacminin 20 barlık ortalamaya oranı (sıfır lookahead)">
                        <span class="text-slate-400 mr-0.5">📊 Hacim:</span>
                        <button type="button" data-pbt-vol="0" class="${pillCls(Number(pCfg.minVolRatio || 0) === 0)}">Tümü</button>
                        <button type="button" data-pbt-vol="1.2" class="${shieldPillCls(Number(pCfg.minVolRatio || 0) >= 1.2)}">Hacim ≥ 1.2x</button>
                    </div>
                    <div class="flex items-center gap-1 flex-wrap" title="^VIX korku endeksi 25 ve üzerindeyken (panik & pahalı opsiyon primi) Long kırılımları durdurur (sıfır lookahead)">
                        <span class="text-slate-400 mr-0.5">⚡ VIX:</span>
                        <button type="button" data-pbt-vix="0" class="${pillCls(Number(pCfg.vixMax) === 0)}">Kapalı</button>
                        <button type="button" data-pbt-vix="25" class="${shieldPillCls(Number(pCfg.vixMax) === 25)}">🛡️ VIX &lt; 25</button>
                    </div>
                    <div class="flex items-center gap-1 flex-wrap" title="Yalnız Long, yalnız Short veya her iki yönü birlikte test edin">
                        <span class="text-slate-400 mr-0.5">Yön:</span>
                        <button type="button" data-pbt-dir="all" class="${pillCls(pCfg.dirFilter === 'all')}">Tümü</button>
                        <button type="button" data-pbt-dir="bull" class="${pillCls(pCfg.dirFilter === 'bull')}">Long</button>
                        <button type="button" data-pbt-dir="bear" class="${pillCls(pCfg.dirFilter === 'bear')}">Short</button>
                    </div>
                    <div class="flex items-center gap-1 flex-wrap" title="Minimum formasyon kalite puanı filtresi">
                        <span class="text-slate-400 mr-0.5">Kalite:</span>
                        ${[0, 70, 80].map(q => `<button type="button" data-pbt-qual="${q}" class="${pillCls(Number(pCfg.minQuality) === q)}">${q === 0 ? 'Tümü' : `${q}+`}</button>`).join('')}
                    </div>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-1 flex-wrap" title="TP1 sonrası Supertrend(10,3) koşucu, 4H C5 Hibrit (+2R %40 / %60 ST) veya Sabit TP2 çıkışını kıyaslayın">
                        <span class="text-slate-400 mr-0.5">Çıkış:</span>
                        <button type="button" data-pbt-exit="runner" class="${pillCls(pCfg.exitMode !== 'fixed' && pCfg.exitMode !== 'hybrid_c5')}">🚀 ST Runner</button>
                        <button type="button" data-pbt-exit="hybrid_c5" class="${shieldPillCls(pCfg.exitMode === 'hybrid_c5')}" title="Faz 4 4H C5 Hibrit: +2R'de %40 kâr al, kalan %60 başabaş tabanlı Supertrend (10,3)">⚡ 4H C5</button>
                        <button type="button" data-pbt-exit="fixed" class="${pillCls(pCfg.exitMode === 'fixed')}">🎯 Sabit TP2</button>
                    </div>
                    <div class="flex items-center gap-1 flex-wrap" title="Aynı anda açık olabilecek maksimum pozisyon sayısı; doluysa gelen ek sinyaller gerçekçi biçimde atlanır">
                        <span class="text-slate-400 mr-0.5">Maks. Poz:</span>
                        ${[3, 5, 8, 0].map(c => `<button type="button" data-pbt-cap="${c}" class="${pillCls(Number(pCfg.maxConcurrent) === c)}">${c === 0 ? 'Sınırsız' : c}</button>`).join('')}
                    </div>
                    <div class="flex items-center gap-1 flex-wrap" title="Aynı ABD sektör ETF'inde aynı anda açık olabilecek maksimum pozisyon sayısı">
                        <span class="text-slate-400 mr-0.5">Sektör Kotası:</span>
                        ${[0, 2, 3].map(s => `<button type="button" data-pbt-sec="${s}" class="${pillCls(Number(pCfg.maxPerSector) === s)}">${s === 0 ? 'Sınırsız' : `Maks ${s}`}</button>`).join('')}
                    </div>
                    <div class="flex items-center gap-1 flex-wrap" title="Her 1R işlemde güncel hesap bakiyesinin yüzde kaçının riske edileceği (bileşik bakiye)">
                        <span class="text-slate-400 mr-0.5">Risk/1R:</span>
                        ${[0.5, 0.85, 1, 1.25, 1.5, 2].map(r => `<button type="button" data-pbt-risk="${r}" class="${pillCls(Number(pCfg.riskPct) === r)}">%${r}</button>`).join('')}
                    </div>
                </div>
            </div>`;

        if (pSim && pSim.takenTrades > 0) {
            const stab = pSim.walkForward.stability;
            const stabCls = stab.tone === 'emerald'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                : stab.tone === 'rose'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-200';
            const svgChart = buildPortfolioSvgChart(pSim.curve, pSim.config.initialCapital, pSim.benchmarkComparison && pSim.benchmarkComparison.ready ? pSim.benchmarkComparison.curve : null);
            const isSeg = pSim.walkForward.inSample;
            const oosSeg = pSim.walkForward.outOfSample;

            let abDiffHtml = '';
            if (baseSim && baseSim.takenTrades > 0 && shieldActive) {
                const pfDiff = Number((pSim.profitFactor - baseSim.profitFactor).toFixed(2));
                const rDiff = Number((pSim.netR - baseSim.netR).toFixed(1));
                const ddSaved = Number((baseSim.maxDrawdownPct - pSim.maxDrawdownPct).toFixed(1));
                const improved = pfDiff > 0 || ddSaved >= 2;
                const blockedTotal = (pSim.skippedByRegime || 0) + (pSim.skippedByVix || 0);
                abDiffHtml = `
                <div class="px-2.5 py-1.5 rounded-lg ${improved ? 'bg-emerald-500/10 border-emerald-500/35' : 'bg-amber-500/10 border-amber-500/35'} border flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                    <span class="font-sans font-bold text-slate-200">🛡️ Rejim/VIX Kalkanı A/B Farkı <span class="text-slate-400 font-normal">(${blockedTotal} riskli kırılım engellendi)</span></span>
                    <div class="flex flex-wrap items-center gap-2.5 tabular-nums">
                        <span class="text-slate-400">PF: ${pfFmt(baseSim.profitFactor)} → <b class="${pfDiff >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${pfFmt(pSim.profitFactor)} (${pfDiff >= 0 ? '+' : ''}${pfDiff.toFixed(2)})</b></span>
                        <span class="text-slate-400">Net R: ${fmtSignedR(baseSim.netR)} → <b class="${rDiff >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${fmtSignedR(pSim.netR)} (${rDiff >= 0 ? '+' : ''}${rDiff.toFixed(1)}R)</b></span>
                        <span class="text-slate-400">Maks DD: -%${baseSim.maxDrawdownPct} → <b class="${ddSaved >= 0 ? 'text-emerald-300' : 'text-rose-300'}">-%${pSim.maxDrawdownPct} (${ddSaved >= 0 ? `-${ddSaved}% azaldı` : `+${Math.abs(ddSaved)}% arttı`})</b></span>
                    </div>
                </div>`;
            } else if (!hasBenchTimelines && pCfg.regimeGate !== 'off') {
                abDiffHtml = `<div class="px-2.5 py-1 rounded-lg bg-slate-800/70 border border-borderc text-[10px] text-slate-400">ℹ️ Endeks referans verisi yüklenemedi. Rejim kalkanı uygulanmadı.</div>`;
            }

            const annualRows = (pSim.annual || []).map(yr => `
                <tr class="border-t border-borderc/60 hover:bg-card/50">
                    <td class="py-1 px-2 font-mono font-bold text-slate-200">${yr.year}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums text-slate-300">${yr.closed}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums ${yr.winRate >= 55 ? 'text-emerald-300' : yr.winRate >= 45 ? 'text-sky-300' : 'text-rose-300'}">%${yr.winRate}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums font-bold ${pfColor(yr.profitFactor)}">${pfFmt(yr.profitFactor)}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums ${yr.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${fmtSignedR(yr.netR)}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums font-bold ${yr.returnPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${pctFmt(yr.returnPct)}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums text-rose-300/90">-%${yr.maxDrawdownPct}</td>
                </tr>`).join('');

            const patternRows = (pSim.byPattern || []).map((pt, idx) => {
                const medal = idx === 0 && pt.netR > 0 ? '🥇 ' : idx === 1 && pt.netR > 0 ? '🥈 ' : idx === 2 && pt.netR > 0 ? '🥉 ' : '';
                const expCls = pt.expectancyR >= 0.25 ? 'text-emerald-300' : pt.expectancyR >= 0 ? 'text-sky-300' : 'text-rose-300';
                const expTxt = `${pt.expectancyR >= 0 ? '+' : ''}${Number(pt.expectancyR || 0).toFixed(2)}R`;
                return `
                <tr class="border-t border-borderc/60 hover:bg-card/50">
                    <td class="py-1 px-2 font-semibold text-slate-200">${medal}${escHtml(pt.name)}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums text-slate-300">${pt.closed}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums ${pt.winRate >= 55 ? 'text-emerald-300' : pt.winRate >= 45 ? 'text-sky-300' : 'text-rose-300'}">%${pt.winRate}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums font-bold ${pfColor(pt.profitFactor)}">${pfFmt(pt.profitFactor)}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums font-bold ${pt.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${fmtSignedR(pt.netR)}</td>
                    <td class="py-1 px-2 text-right font-mono tabular-nums ${expCls}">${expTxt}</td>
                </tr>`;
            }).join('');

            const skipParts = [];
            if (pSim.skippedByRegime > 0) skipParts.push(`${pSim.skippedByRegime} rejim`);
            if (pSim.skippedByVolume > 0) skipParts.push(`${pSim.skippedByVolume} hacim`);
            if (pSim.skippedBySectorCap > 0) skipParts.push(`${pSim.skippedBySectorCap} sektör`);
            skipParts.push(`${pSim.skippedByCapacity + pSim.skippedBySameSymbol} kap.`);
            const skipLabel = skipParts.join(' • ');
            const rolling12mBadge = (pSim.rolling12m && pSim.rolling12m.ready)
                ? `<span class="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 font-mono text-[10px]" title="12 aylık kayan pencere tutarlılığı">📈 ${escHtml(pSim.rolling12m.summary)}</span>`
                : '';

            const bc = pSim.benchmarkComparison;
            const benchCompHtml = (bc && bc.ready) ? `
                <div class="px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-slate-700/70 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="font-sans font-bold text-slate-200">📊 Referans Endeks Al-Tut Kıyaslaması (${escHtml(bc.symbol)})</span>
                        <span class="px-1.5 py-0.5 rounded border font-bold ${bc.beatBenchmark ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'}">Alfa: ${pctFmt(bc.alphaPct)}</span>
                    </div>
                    <div class="flex flex-wrap items-center gap-2.5 tabular-nums">
                        <span class="text-slate-400">${escHtml(bc.symbol)} Al-Tut: <b class="${bc.returnPct >= 0 ? 'text-slate-200' : 'text-rose-300'}">${pctFmt(bc.returnPct)}</b> (${bc.finalEquity.toLocaleString('en-US', { maximumFractionDigits: 0 })})</span>
                        <span class="text-slate-400">Maks DD: <b class="text-slate-300">-%${bc.maxDrawdownPct}</b> vs <b class="${bc.ddDiffPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}">-%${pSim.maxDrawdownPct}</b></span>
                        <span class="text-slate-400">Calmar: <b class="text-slate-300">${bc.calmar}</b> vs <b class="${pSim.calmar >= bc.calmar ? 'text-emerald-300' : 'text-amber-300'}">${pSim.calmar}</b></span>
                    </div>
                </div>` : '';

            portfolioWfHtml = `
            <div class="rounded-xl bg-appbg/90 border border-sky-500/35 overflow-hidden">
                <div class="px-3 py-2 bg-sky-500/10 border-b border-sky-500/25 flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-bold text-white text-[11px]">💼 Gerçek Veri Portföy &amp; Walk-Forward Testi</span>
                        <span class="px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${stabCls}" title="${escHtml(stab.reason)}">${escHtml(stab.label)}</span>
                        ${rolling12mBadge}
                        <span class="text-[10px] font-mono text-slate-400">${escHtml(pSim.startDate)} → ${escHtml(pSim.endDate)}</span>
                    </div>
                    <button type="button" data-pbt-copy="1" class="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-bold text-[10px] transition" title="Tüm portföy, Rejim Kalkanı A/B farkı, Walk-Forward, yıllık ve formasyon bazlı kırılım raporunu Markdown olarak kopyalar">
                        📋 Raporu Kopyala
                    </button>
                </div>
                <div class="p-3 space-y-2.5">
                    ${controlsHtml}
                    ${abDiffHtml}

                    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                        <div class="p-2 rounded-lg bg-card/80 border border-borderc">
                            <div class="text-[10px] text-slate-400">Bileşik Bakiye</div>
                            <div class="font-mono font-extrabold text-sm ${pSim.totalReturnPct >= 0 ? 'text-emerald-300' : 'text-rose-300'} tabular-nums">${pSim.finalEquity.toLocaleString('en-US', { maximumFractionDigits: 0 })}</div>
                            <div class="text-[10px] font-mono ${pSim.totalReturnPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${pctFmt(pSim.totalReturnPct)}</div>
                        </div>
                        <div class="p-2 rounded-lg bg-card/80 border border-borderc">
                            <div class="text-[10px] text-slate-400">Portföy PF</div>
                            <div class="font-mono font-extrabold text-sm ${pfColor(pSim.profitFactor)} tabular-nums">${pfFmt(pSim.profitFactor)}</div>
                            <div class="text-[10px] font-mono text-slate-400">%${pSim.winRate} isabet • ${fmtSignedR(pSim.netR)}</div>
                        </div>
                        <div class="p-2 rounded-lg bg-card/80 border border-borderc">
                            <div class="text-[10px] text-slate-400">Maks. Düşüş (DD)</div>
                            <div class="font-mono font-extrabold text-sm text-rose-300 tabular-nums">-%${pSim.maxDrawdownPct}</div>
                            <div class="text-[10px] font-mono text-slate-400">-${pSim.maxDrawdownR}R • Calmar ${pSim.calmar}</div>
                        </div>
                        <div class="p-2 rounded-lg bg-card/80 border border-borderc">
                            <div class="text-[10px] text-slate-400">Alınan İşlem</div>
                            <div class="font-mono font-extrabold text-sm text-white tabular-nums">${pSim.takenTrades}</div>
                            <div class="text-[10px] font-mono text-slate-400">${skipLabel}</div>
                        </div>
                        <div class="p-2 rounded-lg bg-card/80 border border-borderc col-span-2 sm:col-span-1">
                            <div class="text-[10px] text-slate-400">İleri Test (Son %50)</div>
                            <div class="font-mono font-extrabold text-sm ${pfColor(oosSeg.profitFactor)} tabular-nums">PF ${pfFmt(oosSeg.profitFactor)}</div>
                            <div class="text-[10px] font-mono ${oosSeg.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${fmtSignedR(oosSeg.netR)} • ${pctFmt(oosSeg.returnPct)}</div>
                        </div>
                    </div>

                    ${benchCompHtml}

                    <div class="rounded-lg bg-slate-950/70 border border-borderc/80 p-2">
                        <div class="flex items-center justify-between text-[10px] text-slate-400 mb-1 flex-wrap gap-1">
                            <span>📈 Bileşik Bakiye Eğrisi (Başlangıç: ${pSim.config.initialCapital.toLocaleString('en-US')})${bc && bc.ready ? ` <span class="text-slate-500">• Kesikli: ${escHtml(bc.symbol)} Al-Tut</span>` : ''}</span>
                            <span class="font-mono text-slate-300">${escHtml(stab.reason)}</span>
                        </div>
                        ${svgChart}
                    </div>

                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-2">
                        <div class="rounded-lg bg-card/50 border border-borderc overflow-hidden">
                            <div class="px-2.5 py-1.5 bg-card/80 border-b border-borderc text-[10px] font-bold text-slate-200">🔬 Walk-Forward (İlk %50 Gözlem vs Son %50 İleri Test)</div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-[10px]">
                                    <thead class="text-slate-400 font-mono">
                                        <tr>
                                            <th class="py-1 px-2 text-left">Dönem</th>
                                            <th class="py-1 px-1.5 text-right">İşlem</th>
                                            <th class="py-1 px-1.5 text-right">İsabet</th>
                                            <th class="py-1 px-1.5 text-right">PF</th>
                                            <th class="py-1 px-1.5 text-right">Net R</th>
                                            <th class="py-1 px-2 text-right">DD</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr class="border-t border-borderc/60">
                                            <td class="py-1 px-2 font-semibold text-slate-200">İlk %50 <span class="text-[9px] text-slate-500 font-mono block">${escHtml(isSeg.startDate)} → ${escHtml(isSeg.endDate)}</span></td>
                                            <td class="py-1 px-1.5 text-right font-mono">${isSeg.closed}</td>
                                            <td class="py-1 px-1.5 text-right font-mono">%${isSeg.winRate}</td>
                                            <td class="py-1 px-1.5 text-right font-mono font-bold ${pfColor(isSeg.profitFactor)}">${pfFmt(isSeg.profitFactor)}</td>
                                            <td class="py-1 px-1.5 text-right font-mono ${isSeg.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${fmtSignedR(isSeg.netR)}</td>
                                            <td class="py-1 px-2 text-right font-mono text-rose-300/90">-%${isSeg.maxDrawdownPct}</td>
                                        </tr>
                                        <tr class="border-t border-borderc/60 bg-sky-500/5">
                                            <td class="py-1 px-2 font-bold text-sky-200">Son %50 (OOS) <span class="text-[9px] text-slate-400 font-mono block">${escHtml(oosSeg.startDate)} → ${escHtml(oosSeg.endDate)}</span></td>
                                            <td class="py-1 px-1.5 text-right font-mono">${oosSeg.closed}</td>
                                            <td class="py-1 px-1.5 text-right font-mono">%${oosSeg.winRate}</td>
                                            <td class="py-1 px-1.5 text-right font-mono font-bold ${pfColor(oosSeg.profitFactor)}">${pfFmt(oosSeg.profitFactor)}</td>
                                            <td class="py-1 px-1.5 text-right font-mono font-bold ${oosSeg.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${fmtSignedR(oosSeg.netR)}</td>
                                            <td class="py-1 px-2 text-right font-mono text-rose-300/90">-%${oosSeg.maxDrawdownPct}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div class="rounded-lg bg-card/50 border border-borderc overflow-hidden">
                            <div class="px-2.5 py-1.5 bg-card/80 border-b border-borderc text-[10px] font-bold text-slate-200">📅 Yıllık Gerçek Piyasa Kırılımı</div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-[10px]">
                                    <thead class="text-slate-400 font-mono">
                                        <tr>
                                            <th class="py-1 px-2 text-left">Yıl</th>
                                            <th class="py-1 px-2 text-right">İşlem</th>
                                            <th class="py-1 px-2 text-right">İsabet</th>
                                            <th class="py-1 px-2 text-right">PF</th>
                                            <th class="py-1 px-2 text-right">Net R</th>
                                            <th class="py-1 px-2 text-right">Getiri</th>
                                            <th class="py-1 px-2 text-right">DD</th>
                                        </tr>
                                    </thead>
                                    <tbody>${annualRows || '<tr><td colspan="7" class="py-2 text-center text-slate-500">Yıllık veri yok</td></tr>'}</tbody>
                                </table>
                            </div>
                        </div>
                    </div>

                    <div class="rounded-lg bg-card/50 border border-borderc overflow-hidden">
                        <div class="px-2.5 py-1.5 bg-card/80 border-b border-borderc flex items-center justify-between gap-2 text-[10px]">
                            <span class="font-bold text-slate-200">🧩 Formasyon Bazlı Performans Kırılımı (En Kârlıdan En Zayıfa)</span>
                            <span class="text-slate-400 font-mono">${(pSim.byPattern || []).length} formasyon türü</span>
                        </div>
                        <div class="overflow-x-auto">
                            <table class="w-full text-[10px]">
                                <thead class="text-slate-400 font-mono">
                                    <tr>
                                        <th class="py-1 px-2 text-left">Formasyon</th>
                                        <th class="py-1 px-2 text-right">İşlem</th>
                                        <th class="py-1 px-2 text-right">İsabet</th>
                                        <th class="py-1 px-2 text-right">PF</th>
                                        <th class="py-1 px-2 text-right">Net R</th>
                                        <th class="py-1 px-2 text-right">Ort. R/İşlem</th>
                                    </tr>
                                </thead>
                                <tbody>${patternRows || '<tr><td colspan="6" class="py-2 text-center text-slate-500">Formasyon kırılımı yok</td></tr>'}</tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>`;
        } else {
            portfolioWfHtml = `
            <div class="rounded-xl bg-appbg/90 border border-sky-500/35 overflow-hidden">
                <div class="px-3 py-2 bg-sky-500/10 border-b border-sky-500/25 flex items-center justify-between gap-2">
                    <span class="font-bold text-white text-[11px]">💼 Gerçek Veri Portföy &amp; Walk-Forward Testi</span>
                    <span class="text-[10px] text-amber-300 font-mono">Seçili filtrelerle işlem bulunamadı</span>
                </div>
                <div class="p-3 space-y-2">
                    ${controlsHtml}
                    <div class="text-[11px] text-slate-400 text-center py-2">Aktif Rejim/Yön/Kalite filtreleriyle eşleşen işlem yok. Yukarıdan filtreleri gevşeterek yeniden görüntüleyebilirsiniz.</div>
                </div>
            </div>`;
        }
    }

    const bullRCls = agg.byDir.bull.netR >= 0 ? 'text-emerald-300' : 'text-rose-300';
    const bearRCls = agg.byDir.bear.netR >= 0 ? 'text-emerald-300' : 'text-rose-300';
    const dirHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div class="px-3 py-2 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 font-mono text-[10px] font-bold">LONG</span>
                    <span class="text-slate-300 font-semibold">${agg.byDir.bull.closed} işlem</span>
                </div>
                <div class="font-mono text-[11px] flex items-center gap-2.5 tabular-nums">
                    <span class="text-slate-200">%${agg.byDir.bull.winRate} isabet</span>
                    <span class="font-bold ${bullRCls}">${fmtSignedR(agg.byDir.bull.netR)}</span>
                </div>
            </div>
            <div class="px-3 py-2 rounded-xl bg-rose-500/8 border border-rose-500/25 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/35 font-mono text-[10px] font-bold">SHORT</span>
                    <span class="text-slate-300 font-semibold">${agg.byDir.bear.closed} işlem</span>
                </div>
                <div class="font-mono text-[11px] flex items-center gap-2.5 tabular-nums">
                    <span class="text-slate-200">%${agg.byDir.bear.winRate} isabet</span>
                    <span class="font-bold ${bearRCls}">${fmtSignedR(agg.byDir.bear.netR)}</span>
                </div>
            </div>
        </div>`;

    const patRows = agg.byPatternList.map(p => {
        const pWrCls = p.winRate >= 55 ? 'text-emerald-300' : p.winRate >= 45 ? 'text-sky-300' : 'text-rose-300';
        const pPfTxt = p.profitFactor >= 9.99 ? '9.99+' : p.profitFactor.toFixed(2);
        const pPfCls = p.profitFactor >= 1.5 ? 'text-emerald-300' : p.profitFactor >= 1.1 ? 'text-sky-300' : p.profitFactor >= 1.0 ? 'text-amber-300' : 'text-rose-300';
        const pNetCls = p.netR >= 0 ? 'text-emerald-300' : 'text-rose-300';
        return `
            <tr class="border-t border-borderc/60 hover:bg-card/60">
                <td class="py-1.5 px-2.5 font-semibold text-slate-200">${escHtml(p.name)}</td>
                <td class="py-1.5 px-2 text-right font-mono tabular-nums text-slate-300">${p.closed}</td>
                <td class="py-1.5 px-2 text-right font-mono tabular-nums font-bold ${pWrCls}">%${p.winRate}</td>
                <td class="py-1.5 px-2 text-right font-mono tabular-nums font-bold ${pPfCls}">${pPfTxt}</td>
                <td class="py-1.5 px-2 text-right font-mono tabular-nums ${p.expectancyR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${fmtSignedR(p.expectancyR)}</td>
                <td class="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold ${pNetCls}">${fmtSignedR(p.netR)}</td>
            </tr>`;
    }).join('');

    const patTableHtml = `
        <div class="rounded-xl bg-appbg/85 border border-borderc overflow-hidden">
            <div class="px-3 py-2 bg-card/80 border-b border-borderc flex items-center justify-between">
                <span class="font-bold text-slate-200 text-[11px]">🏆 Formasyon Bazlı Başarı Sıralaması</span>
                <span class="text-[10px] text-slate-400">Net R getirisine göre sıralı</span>
            </div>
            <div class="overflow-x-auto">
                <table class="w-full text-[11px]">
                    <thead class="bg-card/40 text-slate-400 font-mono text-[10px]">
                        <tr>
                            <th class="py-1.5 px-2.5 text-left">Formasyon</th>
                            <th class="py-1.5 px-2 text-right">İşlem</th>
                            <th class="py-1.5 px-2 text-right">İsabet</th>
                            <th class="py-1.5 px-2 text-right">Kâr Faktörü</th>
                            <th class="py-1.5 px-2 text-right">Ort. R</th>
                            <th class="py-1.5 px-2.5 text-right">Net R</th>
                        </tr>
                    </thead>
                    <tbody>${patRows}</tbody>
                </table>
            </div>
        </div>`;

    const symChip = (s, positive) => `
        <button type="button" data-radar-open="${escHtml(s.symbol)}" title="Grafiği aç"
            class="px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center gap-2 transition ${positive ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-200' : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-200'}">
            <span class="font-mono font-bold text-white">${escHtml(s.symbol)}</span>
            <span class="font-mono text-[10px] text-slate-300">%${s.winRate} (${s.closed})</span>
            <span class="font-mono font-bold tabular-nums">${fmtSignedR(s.netR)}</span>
        </button>`;

    const topHtml = agg.topSymbols.length ? `
        <div class="p-3 rounded-xl bg-appbg/85 border border-borderc space-y-2">
            <div class="text-[11px] font-bold text-emerald-300">🌟 En İyi Performans Gösteren Semboller (2+ işlem)</div>
            <div class="flex flex-wrap gap-1.5">${agg.topSymbols.map(s => symChip(s, true)).join('')}</div>
        </div>` : '';

    const weakHtml = agg.weakSymbols.length ? `
        <div class="p-3 rounded-xl bg-appbg/85 border border-borderc space-y-2">
            <div class="text-[11px] font-bold text-rose-300">⚠️ En Zayıf Kalan Semboller (2+ işlem)</div>
            <div class="flex flex-wrap gap-1.5">${agg.weakSymbols.map(s => symChip(s, false)).join('')}</div>
        </div>` : '';

    const symBlocks = (topHtml || weakHtml)
        ? `<div class="grid grid-cols-1 ${topHtml && weakHtml ? 'md:grid-cols-2' : ''} gap-2">${topHtml}${weakHtml}</div>`
        : '';

    const footNote = `
        <div class="text-[10px] text-slate-500 px-1">
            Not: Tüm işlemler geleceği görme hatası olmadan, komisyon/kayma payı düşülerek ve mum mum kronolojik Hedef/Stop sırasıyla hesaplanır. Sembol kartlarına tıklayarak grafiği doğrudan açabilirsiniz.
        </div>`;

    box.innerHTML = `<div class="space-y-2.5">${headerHtml}${kpiHtml}${runnerHtml}${portfolioWfHtml}${dirHtml}${patTableHtml}${symBlocks}${footNote}</div>`;
}

async function runBatchBacktestRadar(universeId = state.radarUniverse) {
    state.radarUniverse = universeId || 'favorites';
    state.radarViewMode = 'batch_bt';
    updateRadarUniverseTabsUI();

    const u = getRadarUniverse(state.radarUniverse);
    const syms = getRadarUniverseSymbols(u.id, state.favorites);
    if (!syms.length) {
        $('radarProgressText').textContent = u.id === 'favorites' ? 'Favori listesi boş' : 'Test listesi boş';
        if ($('radarProgressBar')) $('radarProgressBar').style.width = '0%';
        state.batchBtEntries = [];
        renderBatchBacktestReport();
        return;
    }

    const seq = ++state.radarSeq;
    state.radarScanning = true;
    state.batchBtEntries = [];
    state.batchBtBenchTimelines = {};
    state.batchBtVixTimeline = [];
    $('radarTfBadge').textContent = state.timeframe.toUpperCase();
    if ($('runRadarScanBtn')) $('runRadarScanBtn').disabled = true;
    if ($('runBatchBacktestBtn')) {
        $('runBatchBacktestBtn').disabled = true;
        $('runBatchBacktestBtn').textContent = 'Test Ediliyor...';
    }
    if ($('stopRadarScanBtn')) $('stopRadarScanBtn').classList.remove('hidden');
    if ($('radarProgressBar')) $('radarProgressBar').style.width = '0%';
    $('radarProgressText').textContent = 'Endeks rejim & ^VIX verisi hazırlanıyor...';
    renderBatchBacktestReport();

    // Piyasa Rejimi Kalkanı için ana endeks(lerin) + ^VIX günlük (1D) mumlarını tarama başında 1 kez önbellekli çek
    const symBenchMap = new Map();
    const uniqueBenchSpecs = new Map();
    for (const sym of syms) {
        const spec = getUniverseRegimeBenchmark(u.id, sym, getBenchmarkSpec(sym));
        if (spec && !spec.exempt && spec.symbol) {
            symBenchMap.set(sym, spec.symbol);
            if (!uniqueBenchSpecs.has(spec.symbol)) uniqueBenchSpecs.set(spec.symbol, spec);
        } else {
            symBenchMap.set(sym, null);
        }
    }
    const benchTf = state.timeframe === '1w' ? '1w' : '1d';
    const vixPromise = fetchBenchmarkCached({ symbol: '^VIX', src: 'yahoo', exempt: false }, benchTf, state.workerUrl)
        .then(vBars => {
            if (vBars && vBars.length >= 10 && seq === state.radarSeq) {
                state.batchBtVixTimeline = buildVixTimelineWithEma20(vBars);
            }
        })
        .catch(e => { console.warn('[PortfoyVix]', e); });

    await Promise.all([
        vixPromise,
        ...Array.from(uniqueBenchSpecs.values()).map(async spec => {
            try {
                const bBars = await fetchBenchmarkCached(spec, benchTf, state.workerUrl);
                if (bBars && bBars.length >= 52) {
                    state.batchBtBenchTimelines[spec.symbol] = buildBenchmarkRegimeTimeline(bBars);
                }
            } catch (e) { console.warn('[PortfoyRejimEndeksi]', spec.symbol, e); }
        })
    ]);
    if (seq !== state.radarSeq) return;

    $('radarProgressText').textContent = `0 / ${syms.length} test edildi...`;

    let completed = 0;
    let cursor = 0;
    const throttle = getRadarScanThrottle(u, syms.length);
    const concurrency = Math.min(throttle.concurrency, 3);
    const cacheTtlMs = 3 * 60 * 1000;
    const startedAt = Date.now();
    const strictTouches = $('chkStrictTouches') ? $('chkStrictTouches').checked : true;

    async function worker() {
        while (cursor < syms.length && seq === state.radarSeq) {
            const sym = syms[cursor++];
            const benchSymbol = symBenchMap.get(sym) || null;
            try {
                const src = u.sourceHint === 'auto'
                    ? resolveSource(sym, state.sourceMode)
                    : u.sourceHint;
                const cacheKey = `${src}:${sym}:${state.timeframe}`;
                const cached = state.radarBarsCache.get(cacheKey);
                let bars;
                if (sym === state.symbol && state.bars.length >= 25 && state.activeSource !== 'CSV') {
                    bars = state.bars;
                } else if (cached && (Date.now() - cached.ts) < cacheTtlMs) {
                    bars = cached.bars;
                } else {
                    if (src === 'yahoo' && throttle.delayMs > 0) {
                        await new Promise(r => setTimeout(r, throttle.delayMs));
                        if (seq !== state.radarSeq) return;
                    }
                    bars = await fetchRadarBarsWithRetry(
                        src, sym, state.timeframe, state.workerUrl, throttle,
                        () => seq === state.radarSeq
                    );
                    if (!bars || seq !== state.radarSeq) return;
                    state.radarBarsCache.set(cacheKey, { ts: Date.now(), bars });
                }
                if (seq !== state.radarSeq) return;

                const atrArr = calcATR(bars, 14);
                const backtest = runMiniBacktest(bars, state.pivotN, atrArr, state.scaleMode, strictTouches);
                state.batchBtEntries.push({ symbol: sym, benchSymbol, backtest, error: null });
            } catch (err) {
                if (seq !== state.radarSeq) return;
                const msg = (err && err.message) ? err.message : 'Veri alınamadı';
                const shortMsg = msg.includes('Worker') ? 'Hisse/BIST testi için Worker URL gerekli' : msg;
                state.batchBtEntries.push({ symbol: sym, benchSymbol, backtest: null, error: shortMsg });
            }
            completed++;
            if (seq === state.radarSeq) {
                const pct = Math.round((completed / syms.length) * 100);
                if ($('radarProgressBar')) $('radarProgressBar').style.width = `${pct}%`;
                const agg = aggregateBatchBacktest(state.batchBtEntries);
                const pfTxt = agg.profitFactor >= 9.99 ? '9.99+' : agg.profitFactor.toFixed(2);
                const etaTxt = fmtRadarEta(startedAt, completed, syms.length);
                $('radarProgressText').textContent = `${completed} / ${syms.length} test edildi • ${agg.closed} işlem • %${agg.winRate} isabet • PF ${pfTxt}${etaTxt}`;
                const refreshStep = syms.length > 200 ? 6 : 2;
                if (completed % refreshStep === 0 || completed === syms.length) {
                    renderBatchBacktestReport();
                }
            }
            // Tarayıcı arayüzünü akıcı tutmak ve Durdur butonuna anında yanıt vermek için kısa nefes
            await new Promise(r => setTimeout(r, 10));
        }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, syms.length) }, () => worker()));

    if (seq === state.radarSeq) {
        state.radarScanning = false;
        if ($('runRadarScanBtn')) {
            $('runRadarScanBtn').disabled = false;
            $('runRadarScanBtn').textContent = '🔍 Tara';
        }
        if ($('runBatchBacktestBtn')) {
            $('runBatchBacktestBtn').disabled = false;
            $('runBatchBacktestBtn').textContent = '📊 Toplu Geçmiş Testi';
        }
        if ($('stopRadarScanBtn')) $('stopRadarScanBtn').classList.add('hidden');
        if ($('radarProgressBar')) $('radarProgressBar').style.width = '100%';
        const agg = aggregateBatchBacktest(state.batchBtEntries);
        const pfTxt = agg.profitFactor >= 9.99 ? '9.99+' : agg.profitFactor.toFixed(2);

        // Tarihsel Formasyon & Hisse Karnesini otomatik güncelle + Firebase buluta eşitle
        let prcNote = '';
        try {
            const ing = ingestBatchBacktestIntoStore(state.patternReportStore, state.batchBtEntries, state.timeframe, Date.now());
            if (ing.updatedSymbols > 0) {
                state.patternReportStore = savePatternReportStore(ing.store);
                schedulePatternReportSync(state.patternReportStore);
                if (state.analysis) updateUI();
                prcNote = ` • 🏅 Karne güncellendi (${ing.tfSymbolCount} hisse)`;
            }
        } catch (e) { console.warn('[TarihselKarneKaydi]', e); }

        $('radarProgressText').textContent = `${u.shortLabel} Karnesi: ${agg.closed} işlem • %${agg.winRate} isabet • PF ${pfTxt} • ${agg.netR >= 0 ? '+' : ''}${agg.netR.toFixed(1)}R${prcNote}`;
        renderBatchBacktestReport();
    }
}

function getCurrentRadarFilteredList() {
    const onlyHigh = $('radarFilterHighOnly') ? $('radarFilterHighOnly').checked : true;
    const onlyFresh = $('radarFilterFreshOnly') ? $('radarFilterFreshOnly').checked : true;
    const preset = state.radarPreset || 'ready';
    const tfRule = getTfStrategyRule(state.timeframe, { hybridExit4h: state.hybridExit4h });
    const enforceFaz4Live = preset === 'ready' || preset === 'double';
    const breadthMap = tfRule.sectorBreadthShield ? computeSectorBreadthMap(state.radarResults) : null;
    const effSort = (state.radarSortBy === 'smart' && tfRule.rankByVolume) ? 'volRatio' : (state.radarSortBy || 'smart');
    return filterAndSortRadarResults(state.radarResults, {
        onlyStrong70: onlyHigh,
        onlyActionable: onlyFresh,
        minScore: 70,
        preset,
        dirFilter: state.radarDirFilter || (DEFAULT_LONG_ONLY ? 'bull' : 'all'),
        sortBy: effSort,
        minVolRatio: enforceFaz4Live ? (tfRule.minVolRatio ?? MIN_BREAKOUT_VOL_RATIO) : 0,
        sectorBreadthShield: enforceFaz4Live && Boolean(tfRule.sectorBreadthShield),
        sectorReport: state.sectorReport,
        breadthMap
    });
}

function updateRadarSmartControlsUI(pulse) {
    const presetTabs = $('radarPresetTabs');
    if (presetTabs) {
        const labels = {
            ready: `🔥 İşleme Hazır (${pulse.readyCount})`,
            double: `🎯 Çifte Onaylı (${pulse.doubleConfirmedCount})`,
            watchlist: `👀 Kırılım Eşiğinde (${pulse.watchlistCount})`,
            all: pulse.scanned > 0 ? `Tümü (${pulse.scanned})` : 'Tümü'
        };
        const activeStyleMap = {
            ready: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45 font-bold',
            double: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/45 font-bold',
            watchlist: 'bg-amber-500/20 text-amber-200 border-amber-500/45 font-bold',
            all: 'bg-sky-500/20 text-sky-200 border-sky-500/45 font-bold'
        };
        const inactiveStyle = 'bg-card hover:bg-hoverc text-slate-300 border-borderc font-semibold';
        presetTabs.querySelectorAll('[data-radar-preset]').forEach(btn => {
            const key = btn.dataset.radarPreset;
            if (labels[key]) btn.textContent = labels[key];
            const isActive = (state.radarPreset || 'ready') === key;
            btn.className = `px-2.5 py-1 rounded-lg border transition ${isActive ? (activeStyleMap[key] || activeStyleMap.ready) : inactiveStyle}`;
        });
    }

    const dirWrap = $('radarDirFilter');
    if (dirWrap) {
        const dirActiveMap = {
            all: 'bg-sky-500/25 text-sky-200',
            bull: 'bg-emerald-500/25 text-emerald-200',
            bear: 'bg-rose-500/25 text-rose-200'
        };
        const dirInactiveMap = {
            all: 'text-slate-400 hover:text-white',
            bull: 'text-slate-400 hover:text-emerald-300',
            bear: 'text-slate-400 hover:text-rose-300'
        };
        dirWrap.querySelectorAll('[data-radar-dir]').forEach(btn => {
            const d = btn.dataset.radarDir;
            const isActive = (state.radarDirFilter || 'all') === d;
            btn.className = `px-2 py-0.5 rounded-md transition ${isActive ? (dirActiveMap[d] || dirActiveMap.all) : (dirInactiveMap[d] || dirInactiveMap.all)}`;
        });
    }

    if ($('radarSortSelect') && $('radarSortSelect').value !== (state.radarSortBy || 'smart')) {
        $('radarSortSelect').value = state.radarSortBy || 'smart';
    }

    const pulseBar = $('radarMarketPulseBar');
    if (pulseBar) {
        if (state.radarViewMode !== 'live' || pulse.scanned === 0) {
            pulseBar.classList.add('hidden');
            pulseBar.innerHTML = '';
        } else {
            const tiltCls = pulse.bullBiasPct >= 62
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : pulse.bearBiasPct >= 62
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                : 'bg-sky-500/15 text-sky-300 border-sky-500/35';
            const regInfo = state.radarRegimeInfo;
            const regCls = regInfo
                ? (regInfo.tone === 'emerald'
                    ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40'
                    : regInfo.tone === 'rose'
                        ? 'bg-rose-500/15 text-rose-200 border-rose-500/45'
                        : 'bg-amber-500/15 text-amber-200 border-amber-500/40')
                : '';
            const regPillHtml = regInfo
                ? `<span class="px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${regCls}" data-tip-title="🛡️ Piyasa Rejimi Kalkanı (${escHtml(regInfo.symbol)})" data-tip="${escHtml(regInfo.guidance)}">${escHtml(regInfo.label)}</span>`
                : '';
            const secLeadersHtml = (state.sectorReport && state.sectorReport.ready && state.sectorReport.leaders.length)
                ? `<span class="px-2 py-0.5 rounded-md border bg-emerald-500/12 text-emerald-200 border-emerald-500/35 font-mono text-[10px] font-semibold" data-tip-title="🔥 Lider ABD Sektörleri (vs SPY)" data-tip="Şu an SPY üzerinde en güçlü göreceli güce sahip ilk 3 sektör: ${escHtml(state.sectorReport.leaders.slice(0, 3).map(s => `${s.name} (${s.etf} ${s.rs20 >= 0 ? '+' : ''}${s.rs20}%)`).join(', '))}.">🔥 Lider: ${escHtml(state.sectorReport.leaders.slice(0, 3).map(s => s.etf).join(' • '))}</span>`
                : '';
            pulseBar.classList.remove('hidden');
            pulseBar.innerHTML = `
                <div class="flex items-center gap-2.5 flex-wrap text-slate-300">
                    <span class="font-bold text-white">📊 Piyasa Nabzı</span>
                    <span class="font-mono text-[10px] text-slate-400">Taranan: <b class="text-slate-200">${pulse.scanned}</b></span>
                    <span class="font-mono text-[10px] text-emerald-300">Hazır (${RADAR_READY_MIN_SCORE}+): <b>${pulse.readyCount}</b> <span class="text-slate-400">(${pulse.readyLong}L / ${pulse.readyShort}S)</span></span>
                    <span class="font-mono text-[10px] text-cyan-300">Çifte Onay: <b>${pulse.doubleConfirmedCount}</b></span>
                    <span class="font-mono text-[10px] text-amber-300">Eşikte: <b>${pulse.watchlistCount}</b></span>
                </div>
                <div class="flex items-center gap-1.5 flex-wrap">
                    ${secLeadersHtml}
                    ${regPillHtml}
                    <span class="px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${tiltCls}">${escHtml(pulse.marketTiltLabel)}</span>
                </div>`;
        }
    }
}

function renderRadarResults() {
    const box = $('radarResultsContainer');
    if (!box) return;
    const pulse = calcRadarMarketPulse(state.radarResults);
    updateRadarSmartControlsUI(pulse);

    const list = getCurrentRadarFilteredList();
    const u = getRadarUniverse(state.radarUniverse);
    const preset = state.radarPreset || 'ready';
    const onlyFresh = $('radarFilterFreshOnly') ? $('radarFilterFreshOnly').checked : true;

    const copyBtn = $('copyRadarTopBtn');
    const validAllCount = state.radarResults.filter(x => x && !x.error && x.pat).length;
    if (copyBtn) {
        const validTopCount = list.filter(x => x && !x.error).length;
        copyBtn.disabled = validTopCount === 0;
        copyBtn.classList.toggle('opacity-50', validTopCount === 0);
        copyBtn.classList.toggle('cursor-not-allowed', validTopCount === 0);
    }
    const agentBtn = $('runRadarAgentBtn');
    if (agentBtn && !state.radarAgentRunning) {
        agentBtn.disabled = validAllCount === 0;
        agentBtn.classList.toggle('opacity-50', validAllCount === 0);
        agentBtn.classList.toggle('cursor-not-allowed', validAllCount === 0);
    }

    if (!list.length) {
        if (state.radarScanning) {
            box.innerHTML = `<div class="text-center py-8 text-sky-300">${escHtml(u.label)} taranıyor... Seçili sekmedeki fırsatlar bulunduğunda burada anında listelenecek.</div>`;
        } else if (state.radarResults.length === 0) {
            box.innerHTML = `<div class="text-center py-8 text-slate-400">Yukarıdan kategori ve piyasayı seçip <b class="text-sky-300">🔍 Tara</b> butonuna basın <span class="text-slate-500">(Seçili: <b class="text-slate-200">${escHtml(u.label)}</b>)</span>.</div>`;
        } else {
            let extraHint = '<br><span class="text-[11px] text-slate-500">Üstteki sekmeleri veya yön filtresini değiştirerek diğer fırsatları görebilirsiniz.</span>';
            if (preset === 'double' && pulse.readyCount > 0) {
                extraHint = `<br><span class="text-[11px] text-cyan-300/90">(${pulse.readyCount} adet "İşleme Hazır" kurulum var — Tahmin Motoru A/B eşleşmesi aramadan görmek için "🔥 İşleme Hazır" sekmesine geçebilirsiniz.)</span>`;
            } else if (preset === 'watchlist') {
                extraHint = `<br><span class="text-[11px] text-amber-300/90">(Kırılım eşiğinde 58+ puanlı temiz sıkışma bulunmadı — "🔥 İşleme Hazır" veya "Tümü" sekmesine bakabilirsiniz.)</span>`;
            } else if (preset === 'ready' && pulse.watchlistCount > 0) {
                extraHint = `<br><span class="text-[11px] text-amber-300/90">(${pulse.watchlistCount} adet kırılım eşiğinde izleme adayı var — görmek için "👀 Kırılım Eşiğinde" sekmesine tıklayın.)</span>`;
            } else if (preset === 'all' && onlyFresh) {
                const totalReady = state.radarResults.filter(x => !x.error && x.totalScore >= RADAR_READY_MIN_SCORE).length;
                if (totalReady > 0) {
                    extraHint = `<br><span class="text-[11px] text-amber-300/90">(${totalReady} adet ${RADAR_READY_MIN_SCORE}+ kurulum TP1/Geç Giriş/Stop nedeniyle elendi — görmek için "Sadece Taze" kutusunu kaldırabilirsiniz.)</span>`;
                }
            }
            box.innerHTML = `<div class="text-center py-8 text-slate-400">${escHtml(u.label)} içinde seçili filtrelere uyan fırsat bulunamadı.${extraHint}</div>`;
        }
        return;
    }

    const statusLabelMap = {
        entry_retest: { text: '✓ Giriş / Retest', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' },
        awaiting_breakout: { text: '⏳ Kırılım Bekliyor', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35' },
        late_entry: { text: '⚠ Geç Giriş', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' },
        tp1_hit: { text: 'TP1 Görüldü', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/35' },
        tp1_be: { text: 'TP1 Başabaş', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/35' },
        tp2_hit: { text: 'TP2 Görüldü', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/35' },
        sl_zone: { text: '⚠ Stop İhlali', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' }
    };

    const gradeClsMap = {
        A: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45',
        B: 'bg-sky-500/20 text-sky-200 border-sky-500/45',
        C: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
        D: 'bg-rose-500/15 text-rose-300 border-rose-500/40'
    };

    box.innerHTML = list.map(item => {
        if (item.error) {
            return `
            <div class="px-3.5 py-2.5 rounded-xl bg-appbg/70 border border-borderc/70 flex items-center justify-between gap-3">
                <div class="flex items-center gap-2 min-w-0">
                    <span class="font-mono font-bold text-white">${escHtml(item.symbol)}</span>
                    <span class="text-[11px] text-slate-400 truncate">${escHtml(item.error)}</span>
                </div>
                <button type="button" data-radar-open="${escHtml(item.symbol)}" class="px-2.5 py-1 rounded-lg bg-card hover:bg-hoverc border border-borderc text-slate-300 text-[11px] font-semibold shrink-0">Aç</button>
            </div>`;
        }

        const scoreCls = item.totalScore >= 75
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
            : item.totalScore >= RADAR_READY_MIN_SCORE
            ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
            : item.totalScore >= 58
            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            : 'bg-card text-slate-400 border-borderc';
        const dirBadge = item.dir === 'bull'
            ? '<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono text-[10px] font-bold" data-tip-title="LONG (Yükseliş Yönü)" data-tip="Yukarı yönlü kırılım / alış kurulumu.">LONG</span>'
            : item.dir === 'bear'
            ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/35 font-mono text-[10px] font-bold" data-tip-title="SHORT (Düşüş Yönü)" data-tip="Aşağı yönlü kırılım / satış kurulumu.">SHORT</span>'
            : '<span class="px-1.5 py-0.5 rounded bg-card text-slate-400 border border-borderc font-mono text-[10px]" data-tip-title="Nötr Yön" data-tip="Henüz net yönlü kırılım oluşmadı; kırılım yönünü bekleyin.">NÖTR</span>';

        const doubleConfirmed = isRadarItemDoubleConfirmed(item);
        const tags = [];
        if (doubleConfirmed) {
            tags.push(`<span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 text-[10px] font-mono font-bold" data-tip-title="🎯 Çifte Onay (En Yüksek Kalite)" data-tip="${RADAR_READY_MIN_SCORE}+ onaylı kırılım ile bağımsız Tahmin Motoru (A/B) aynı yönde eşleşti — en yüksek seçicilik önceliğine sahip grup.">🎯 Çifte Onay</span>`);
        }
        if (item.hasBreakout && Number.isFinite(item.breakoutAge)) {
            if (item.breakoutAge <= 1) {
                tags.push(`<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 text-[10px] font-mono font-bold" data-tip-title="⚡ Taze Kırılım (${item.breakoutAge === 0 ? 'Kırılım Mumu' : '1 Mum Önce'})" data-tip="Kırılımın ilk 0–1 mumu — risk/ödül (R:R) ve ivme açısından en temiz giriş penceresi.">⚡ Taze Kırılım (${item.breakoutAge}m)</span>`);
            } else if (item.breakoutAge <= 3) {
                tags.push(`<span class="px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-300 border border-borderc text-[10px] font-mono" data-tip-title="Kırılım Tazeliği (${item.breakoutAge} Mum Önce)" data-tip="Kırılım ${item.breakoutAge} mum önce gerçekleşti. Hâlâ giriş bölgesinde ancak 0–1 mumluk taze kırılımlara göre daha seçici olun.">⏱ ${item.breakoutAge}m önce</span>`);
            }
        }
        if (item.radarVerified) {
            tags.push('<span class="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300 border border-emerald-500/35 text-[10px] font-mono" data-tip-title="✓ MTF + Bilanço Doğrulandı" data-tip="Gerçek üst zaman dilimi (MTF) ve yaklaşan bilanço/haber takvimi ana grafikle birebir doğrulandı.">✓ MTF+Bilanço</span>');
        }
        if (Number.isFinite(item.earningsDaysAway) && item.earningsDaysAway >= 0 && item.earningsDaysAway <= 7) {
            const eCls = item.earningsDaysAway <= 4
                ? 'bg-rose-500/20 text-rose-200 border-rose-500/45 font-bold'
                : 'bg-amber-500/15 text-amber-200 border-amber-500/40';
            tags.push(`<span class="px-1.5 py-0.5 rounded border text-[10px] font-mono ${eCls}" data-tip-title="Yaklaşan Bilanço Riski" data-tip="Bilançoya 0–4 gün kaldıysa gece boşluğu (gap) riski nedeniyle 65 puan güvenlik tavanı uygulanır ve işlem önerilmez.">📅 Bilanço ${item.earningsDaysAway === 0 ? 'BUGÜN' : `${item.earningsDaysAway}g`}</span>`);
        }
        const stInfo = item.statusCode ? statusLabelMap[item.statusCode] : null;
        if (stInfo) {
            tags.push(`<span class="px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold ${stInfo.cls}" data-tip-title="Giriş Zamanlaması" data-tip="Fiyatın kırılım seviyesine, TP1 hedefine ve Stop-Loss sınırına göre güncel konumu.">${stInfo.text}</span>`);
        }
        if (item.retestConfirmed) tags.push('<span class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/35 text-[10px] font-mono" data-tip-title="Retest Onaylı" data-tip="Fiyat kırılım sonrası kırılan çizgiyi geri gelip test etti ve bu seviye tutundu.">Retest ✓</span>');
        if (item.liquiditySweep) tags.push('<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 text-[10px] font-mono" data-tip-title="Likidite Süpürmesi" data-tip="Kırılım öncesi karşı taraftaki stopları temizleyen fitil (stop avı) sonrası dönüş yakalandı.">Likidite</span>');
        if (item.isStrongBreakoutClose) tags.push('<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 text-[10px] font-mono" data-tip-title="Güçlü Hacimli Kırılım" data-tip="Kırılım mumu yüksek bağıl hacim (>=1.4x) ve güçlü gövde kapanışıyla kurumsal katılım gösterdi.">Güçlü Hacim</span>');
        if (item.rsiMomentumShift && item.rsiMomentumShift.label) {
            const msAligned = item.dir && item.rsiMomentumShift.dir === item.dir;
            const msCls = msAligned
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/35';
            const msShort = item.rsiMomentumShift.type === 'failure_swing'
                ? (item.rsiMomentumShift.dir === 'bull' ? 'RSI Boğa Swing' : 'RSI Ayı Swing')
                : (item.rsiMomentumShift.dir === 'bull' ? 'RSI 50↑' : 'RSI 50↓');
            tags.push(`<span class="px-1.5 py-0.5 rounded border text-[10px] font-mono ${msCls}" data-tip-title="RSI Momentum Değişimi" data-tip="${escHtml(item.rsiMomentumShift.label)}">${msShort}</span>`);
        }
        if (item.postBreakoutWarning && item.postBreakoutWarning.name) {
            tags.push(`<span class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/40 text-[10px] font-mono" data-tip-title="⚠ Kırılım Sonrası Ters Mum" data-tip="Kırılım sonrasında ters yönde güçlü mum (${escHtml(item.postBreakoutWarning.name)}) oluştu — sahte kırılım riskine dikkat.">⚠ Ters Mum</span>`);
        }
        if (item.isExhaustionBreakout) {
            tags.push('<span class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/35 text-[10px] font-mono" data-tip-title="⚠ Tükeniş Kırılımı" data-tip="Hacim patlamasına rağmen zayıf fitilli kapanış — geri çekilme/retest beklemek daha güvenlidir.">⚠ Tükeniş</span>');
        }
        if (state.radarRegimeInfo && (item.dir === 'bull' || item.dir === 'bear')) {
            const ri = state.radarRegimeInfo;
            const aligned = item.dir === 'bull' ? ri.above50 === true : ri.above50 === false;
            if (!aligned) {
                tags.push(`<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/45 text-[10px] font-mono font-bold" data-tip-title="🛑 Endeks Rejimi Ters (${escHtml(ri.symbol)})" data-tip="Bu ${item.dir === 'bull' ? 'LONG' : 'SHORT'} sinyali ana endeks (${escHtml(ri.symbol)} EMA50) rejiminin tersinde. Gerçek piyasa testlerinde rejim tersi kırılımlar yüksek stop riski taşır — ya pas geçin ya da riski küçültün (0.5R).">🛑 Endeks Ters</span>`);
            } else if (item.actionable && item.totalScore >= RADAR_READY_MIN_SCORE) {
                tags.push(`<span class="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300 border border-emerald-500/35 text-[10px] font-mono" data-tip-title="🛡️ Endeks Rejimi Uyumlu (${escHtml(ri.symbol)})" data-tip="Sinyal yönü ana endeksin (${escHtml(ri.symbol)} EMA50) mevcut trendiyle aynı yönde — gerçek piyasa rejim kalkanından geçti.">🛡️ Rejim ✓</span>`);
            }
        }
        const radarSec = getStockSectorBadgeInfo(item.symbol, state.sectorReport, item.symbolInfo && item.symbolInfo.sector, item.dir);
        if (radarSec) {
            const sCls = radarSec.tone === 'emerald'
                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40 font-bold'
                : radarSec.tone === 'rose'
                    ? 'bg-rose-500/15 text-rose-200 border-rose-500/40 font-semibold'
                    : 'bg-slate-500/12 text-slate-300 border-slate-500/35';
            tags.push(`<span class="px-1.5 py-0.5 rounded border text-[10px] font-mono ${sCls}" data-tip-title="${escHtml(radarSec.fullBadge)}" data-tip="${escHtml(radarSec.tip)}">${escHtml(radarSec.shortBadge)}</span>`);
        }
        const optInfo = item.optionsPlan;
        if (optInfo && optInfo.shortBadge) {
            const optClsMap = {
                cyan: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 font-bold',
                emerald: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40 font-bold',
                amber: 'bg-amber-500/15 text-amber-200 border-amber-500/40 font-semibold',
                rose: 'bg-rose-500/20 text-rose-200 border-rose-500/45 font-bold'
            };
            const oCls = optClsMap[optInfo.tone] || 'bg-card text-slate-300 border-borderc';
            const optTip = `${optInfo.strategy} • ${optInfo.dteLabel} • ${optInfo.deltaLabel} • ${optInfo.pricingLabel}. ${optInfo.summary}`;
            tags.push(`<span class="px-1.5 py-0.5 rounded border text-[10px] font-mono ${oCls}" data-tip-title="🎯 Opsiyon Rehberi: ${escHtml(optInfo.badge)}" data-tip="${escHtml(optTip)}">${escHtml(optInfo.shortBadge)}</span>`);
        }
        if (item.scoreCapped && Array.isArray(item.capReasons) && item.capReasons.length) {
            tags.push(`<span class="px-1.5 py-0.5 rounded bg-slate-500/15 text-amber-200 border border-amber-500/35 text-[10px] font-mono" data-tip-title="🛡 Güvenlik Kalkanı Aktif" data-tip="Güvenlik tavanı nedenleri: ${escHtml(item.capReasons.join(' • '))}">🛡 ${escHtml(item.capReasons[0])}</span>`);
        }

        const curSym = (item.symbolInfo && (item.symbolInfo.currencySign || item.symbolInfo.currencySymbol)) || '';
        const rawCompName = (item.symbolInfo && item.symbolInfo.name && item.symbolInfo.name !== item.symbol) ? item.symbolInfo.name : '';
        const compName = rawCompName
            ? `<span class="text-[11px] text-slate-400 truncate max-w-[160px] hidden sm:inline" title="${escHtml(rawCompName)}">${escHtml(rawCompName)}</span>`
            : '';

        const adxTxt = item.adxLast && Number.isFinite(item.adxLast.adx)
            ? `ADX ${item.adxLast.adx.toFixed(0)} (${item.adxLast.regime})`
            : 'ADX -';
        const rrTxt = item.plan ? `R:R 1:${item.plan.rr2.toFixed(1)}` : 'R:R -';
        const patName = item.pat ? item.pat.name : 'Temiz Formasyon Yok';
        const cdlName = item.candle && item.candle.found ? item.candle.name : 'Mum Teyidi Yok';
        const isFav = state.favorites.includes(item.symbol);

        const slChipHtml = item.slMeta
            ? `<span class="text-slate-500">•</span><span class="font-mono text-[10px] text-slate-300" title="Stop-Loss v2 çapası">${escHtml(item.slMeta.anchorLabel)} (${item.slMeta.atrMultiple}×ATR${item.slMeta.roundProtected ? ` • ${escHtml(item.slMeta.roundProtected)} koruma` : ''})</span>`
            : '';

        // Kompakt 1 satırlık İşlem Planı şeridi: Giriş • Stop (-%X) • TP1 (+%Y) • 🚀 ST Takip
        let planStripHtml = '';
        if (item.plan && Number.isFinite(item.plan.entry) && Number.isFinite(item.plan.sl) && Number.isFinite(item.plan.tp1)) {
            const p = item.plan;
            const slDist = Math.abs(p.slPct);
            const tp1Dist = Math.abs(p.tp1Pct);
            let stHtml = '';
            if (p.trailingRunner && p.trailingRunner.ready && Number.isFinite(p.trailingRunner.activeStop)) {
                const tr = p.trailingRunner;
                const lockTxt = tr.aboveBreakeven && tr.lockedR > 0 ? ` <b class="text-emerald-300">+${tr.lockedR.toFixed(2)}R</b>` : '';
                stHtml = `<span class="text-slate-500">•</span><span class="text-cyan-300" title="TP1'de %20 kâr alındıktan sonra kalan %80 pozisyon Supertrend (10, 3) takip stobuyla taşınır">🚀 ST Takip ${escHtml(curSym)}${fmtPrice(tr.activeStop)}${lockTxt}</span>`;
            }
            planStripHtml = `
                <div class="mt-1 px-2 py-1 rounded-lg bg-appbg/60 border border-borderc/60 flex items-center gap-1.5 flex-wrap font-mono text-[10px] text-slate-300 tabular-nums">
                    <span>${p.hasBreakout ? 'Giriş' : 'Tetik'} <b class="text-white">${escHtml(curSym)}${fmtPrice(p.entry)}</b></span>
                    <span class="text-slate-500">•</span>
                    <span>Stop <b class="text-rose-300">${escHtml(curSym)}${fmtPrice(p.sl)}</b> <span class="text-rose-300/80">(-%${slDist.toFixed(1)})</span></span>
                    <span class="text-slate-500">•</span>
                    <span>TP1 <b class="text-emerald-300">${escHtml(curSym)}${fmtPrice(p.tp1)}</b> <span class="text-emerald-300/80">(+%${tp1Dist.toFixed(1)})</span></span>
                    ${stHtml}
                </div>`;
        }

        let forecastStripHtml = '';
        if (item.forecastGrade) {
            const gCls = gradeClsMap[item.forecastGrade] || gradeClsMap.C;
            const dirProbTxt = item.forecastDir === 'bull'
                ? `<span class="text-emerald-300 font-bold">↑ %${item.forecastUpPct}</span>`
                : item.forecastDir === 'bear'
                ? `<span class="text-rose-300 font-bold">↓ %${item.forecastDownPct}</span>`
                : `<span class="text-slate-300 font-semibold">↔ %${item.forecastUpPct}/%${item.forecastDownPct}</span>`;
            const hasTpSl = Number.isFinite(item.forecastTp1Pct) && Number.isFinite(item.forecastSlPct);
            const tpSlHtml = hasTpSl
                ? `<span class="text-slate-500">•</span><span>Önce TP1 <b class="${item.forecastTp1Pct >= item.forecastSlPct ? 'text-emerald-300' : 'text-amber-300'}">%${item.forecastTp1Pct}</b> / SL <b class="text-rose-300">%${item.forecastSlPct}</b></span>`
                : '';
            const mcEdgeVal = hasTpSl ? Math.round(item.forecastTp1Pct - item.forecastSlPct) : null;
            const edgeHtml = mcEdgeVal !== null
                ? `<span class="text-slate-500">•</span><span title="Simülasyonda önce TP1 olasılığı ile önce Stop olasılığı arasındaki fark (puan)">Avantaj <b class="${mcEdgeVal >= 0 ? 'text-emerald-300' : 'text-amber-300'}">${mcEdgeVal >= 0 ? '+' : ''}${mcEdgeVal}p</b></span>`
                : '';
            const asymHtml = Number.isFinite(item.forecastAsymmetry)
                ? `<span class="text-slate-500">•</span><span class="text-slate-300">Asimetri <b>${item.forecastAsymmetry}x</b></span>`
                : '';
            const etaHtml = Number.isFinite(item.forecastEta)
                ? `<span class="text-slate-500">•</span><span class="text-cyan-300">~${item.forecastEta}m</span>`
                : '';
            forecastStripHtml = `
                <div class="mt-1 px-2 py-1 rounded-lg bg-card/75 border border-borderc/70 flex items-center gap-1.5 flex-wrap font-mono text-[10px] text-slate-300 tabular-nums">
                    <span class="px-1.5 py-0.5 rounded border font-bold ${gCls}">Tahmin ${escHtml(item.forecastGrade)}</span>
                    <span>${item.forecastHorizon || 10}m: ${dirProbTxt}</span>
                    ${tpSlHtml}${edgeHtml}${asymHtml}${etaHtml}
                </div>`;
        }

        let histBadgeHtml = '';
        if (item.pat) {
            const rDir = item.pat.breakoutDir || (item.plan ? item.plan.dir : null) || (item.dir === 'bear' ? 'bear' : 'bull');
            const prc = lookupPatternReportCard(state.patternReportStore, {
                symbol: item.symbol,
                tf: state.timeframe,
                patternName: item.pat.name,
                conceptKey: item.pat.conceptKey || '',
                dir: rDir
            });
            if (prc.testedSymbolCount > 0) {
                const gm = prc.gradeMeta;
                const icon = prc.grade === 'A' ? '🏅'
                    : prc.grade === 'B' ? '🔷'
                    : prc.grade === 'C' ? '🟡'
                    : prc.grade === 'D' ? '🔴'
                    : '⏳';
                histBadgeHtml = `<button type="button" data-prc-sym="${escHtml(item.symbol)}" data-prc-name="${escHtml(item.pat.name)}" data-prc-key="${escHtml(item.pat.conceptKey || '')}" data-prc-dir="${escHtml(rDir)}" title="${escHtml(buildPatternReportTooltip(prc))}" class="px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold transition cursor-pointer ${gm.pillCls}">${icon} ${escHtml(gm.badgeText)}</button>`;
            }
        }

        const cardBorder = doubleConfirmed
            ? 'border-cyan-500/45 bg-cyan-500/[0.04] hover:bg-card/85'
            : 'border-borderc bg-appbg/80 hover:bg-card/80';

        return `
        <div class="px-3.5 py-2.5 rounded-xl border ${cardBorder} flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition">
            <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="font-mono font-bold text-sm text-white">${escHtml(item.symbol)}</span>
                    ${compName}
                    <span class="font-mono text-[11px] text-slate-300 tabular-nums">${escHtml(curSym)}${fmtPrice(item.price)}</span>
                    ${dirBadge}
                    ${tags.join('')}
                </div>
                <div class="text-[11px] text-slate-300 flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-white">${escHtml(patName)}</span>
                    ${histBadgeHtml}
                    <span class="text-slate-500">•</span>
                    <span class="text-slate-400">${escHtml(cdlName)}</span>
                    <span class="text-slate-500">•</span>
                    <span class="font-mono text-[10px] text-sky-300">${adxTxt}</span>
                    ${slChipHtml}
                </div>
                ${planStripHtml}
                ${forecastStripHtml}
            </div>
            <div class="flex items-center gap-2 shrink-0">
                <div class="text-right font-mono">
                    <div class="text-[10px] text-slate-400">${rrTxt}</div>
                    <span class="inline-block mt-0.5 px-2 py-0.5 rounded-md border font-bold text-xs tabular-nums ${scoreCls}">${item.totalScore} / 100</span>
                </div>
                <button type="button" data-radar-fav="${escHtml(item.symbol)}" title="${isFav ? 'Favorilerde' : 'Favorilere ekle'}"
                    class="px-2 py-1.5 rounded-xl border text-xs font-bold transition ${isFav ? 'bg-amber-500/20 border-amber-500/40 text-amber-300' : 'bg-card hover:bg-hoverc border-borderc text-slate-400 hover:text-amber-300'}">${isFav ? '★' : '☆'}</button>
                <button type="button" data-radar-open="${escHtml(item.symbol)}" class="px-3 py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-[11px] transition">Grafiği Aç</button>
            </div>
        </div>`;
    }).join('');
}

function renderRadarAgentView() {
    const box = $('radarResultsContainer');
    if (!box) return;
    const u = getRadarUniverse(state.radarUniverse);
    const steps = state.radarAgentSteps || [];
    const res = state.radarAgentResult;

    const statusBadge = state.radarAgentRunning
        ? '<span class="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-200 border border-purple-500/40 font-mono text-[10px] font-bold animate-pulse">🤖 Ajan Çalışıyor</span>'
        : res && res.report && res.report.mode === 'ai'
        ? `<span class="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono text-[10px] font-bold">✓ ${escHtml((res.aiMeta && res.aiMeta.provider) || 'Yapay Zeka')}</span>`
        : '<span class="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-200 border border-amber-500/35 font-mono text-[10px] font-bold">⚡ Yerel Ajan Ön-Raporu</span>';

    const copyActionBtn = res && res.chatExportText
        ? `<button type="button" data-radar-agent-copy="1" class="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-bold text-[11px] transition">📋 Araştırmayı Sohbete Kopyala</button>`
        : '';

    const headerHtml = `
        <div class="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-purple-500/12 to-cyan-500/10 border border-purple-500/35 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-white text-xs">🤖 Radar Portföy Ajanı — ${escHtml(u ? u.label : 'Piyasa Radarı')}</span>
                <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-card border border-borderc text-sky-300">${escHtml(state.timeframe.toUpperCase())}</span>
                ${statusBadge}
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
                ${copyActionBtn}
                <button type="button" data-radar-mode="live" class="px-2.5 py-1 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/40 text-sky-200 font-bold text-[11px] transition">
                    📡 Canlı Listeye Dön
                </button>
            </div>
        </div>`;

    const stepIcon = st => st === 'done'
        ? '<span class="text-emerald-400 font-bold">✓</span>'
        : st === 'warn'
        ? '<span class="text-amber-300 font-bold">⚠</span>'
        : st === 'error'
        ? '<span class="text-rose-400 font-bold">✕</span>'
        : '<span class="text-cyan-300 font-bold animate-pulse">◌</span>';

    const stepsHtml = steps.length ? `
        <div class="p-3 rounded-xl bg-appbg/85 border border-borderc space-y-1.5">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Ajan Araştırma Adımları</div>
            <div class="space-y-1">
                ${steps.map(s => `
                    <div class="flex items-start gap-2 text-[11px] ${s.status === 'running' ? 'text-cyan-200 font-semibold' : s.status === 'warn' ? 'text-amber-200' : 'text-slate-300'}">
                        <span class="mt-0.5 shrink-0">${stepIcon(s.status)}</span>
                        <span>${escHtml(s.text)}</span>
                    </div>`).join('')}
            </div>
        </div>` : '';

    if (state.radarAgentRunning || !res || !res.ok || !res.report) {
        const waitBody = state.radarAgentRunning
            ? '<div class="text-center py-6 text-cyan-200 text-xs">Ajan her aday için canlı haberleri, bilanço takvimini, makro ortamı ve korelasyonu toplayıp kıyaslıyor...</div>'
            : '<div class="text-center py-6 text-slate-400 text-xs">İncelenecek geçerli formasyon adayı bulunamadı. Önce piyasayı tarayın.</div>';
        box.innerHTML = `<div class="space-y-2.5">${headerHtml}${stepsHtml}${waitBody}</div>`;
        return;
    }

    const r = res.report;
    const candBySym = new Map((res.candidates || []).map(c => [c.symbol, c]));
    const intelMap = res.intelMap || {};

    const fallbackNotice = (res.aiMeta && res.aiMeta.fallbackReason)
        ? `<div class="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center justify-between gap-2 flex-wrap">
            <span>⚠ Yapay zeka bağlantısı yanıt vermediği için <b>Yerel Ajan Ön-Raporu</b> gösteriliyor. Tüm canlı haber/bilanço verisini tek tıkla kopyalayıp Gemini/ChatGPT'ye yapıştırabilirsiniz.</span>
           </div>`
        : '';

    const verdictCard = `
        <div class="p-3.5 rounded-xl bg-card/90 border border-borderc space-y-1.5">
            <div class="text-xs font-extrabold text-white">📌 ${escHtml(r.marketVerdict || 'Portföy Ajanı Kararı')}</div>
            ${r.summary ? `<p class="text-[11px] text-slate-300 leading-relaxed">${escHtml(r.summary)}</p>` : ''}
        </div>`;

    let topPickHtml = '';
    if (r.topPick && r.topPick.symbol) {
        const tp = r.topPick;
        const cand = candBySym.get(tp.symbol);
        const curSym = cand && cand.symbolInfo ? (cand.symbolInfo.currencySign || cand.symbolInfo.currencySymbol || '') : '';
        const convCls = tp.conviction === 'Yüksek'
            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45'
            : tp.conviction === 'Düşük'
            ? 'bg-rose-500/15 text-rose-200 border-rose-500/40'
            : 'bg-sky-500/20 text-sky-200 border-sky-500/45';
        const dirBadge = cand && cand.dir === 'bull'
            ? '<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-mono text-[10px] font-bold">LONG</span>'
            : cand && cand.dir === 'bear'
            ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 font-mono text-[10px] font-bold">SHORT</span>'
            : '';
        topPickHtml = `
            <div class="p-3.5 rounded-xl bg-gradient-to-br from-emerald-500/10 via-card/90 to-cyan-500/10 border border-emerald-500/40 space-y-2">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="text-xs font-extrabold text-emerald-300">🏆 1 NUMARALI ÖNCELİK:</span>
                        <span class="font-mono font-extrabold text-sm text-white">${escHtml(tp.symbol)}</span>
                        ${cand ? `<span class="font-mono text-[11px] text-slate-300">${escHtml(curSym)}${fmtPrice(cand.price)}</span>` : ''}
                        ${dirBadge}
                        <span class="px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${convCls}">${escHtml(tp.action)} • Güven: ${escHtml(tp.conviction)}</span>
                    </div>
                    <button type="button" data-radar-open="${escHtml(tp.symbol)}" class="px-3 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-[11px] transition">Grafiği Aç</button>
                </div>
                ${tp.why ? `<p class="text-[11px] text-slate-200 leading-relaxed">${escHtml(tp.why)}</p>` : ''}
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    ${tp.entryNote ? `<div class="p-2 rounded-lg bg-appbg/80 border border-borderc/80"><span class="text-sky-300 font-bold">🎯 Giriş &amp; Stop:</span> <span class="text-slate-300">${escHtml(tp.entryNote)}</span></div>` : ''}
                    ${tp.riskNote ? `<div class="p-2 rounded-lg bg-appbg/80 border border-borderc/80"><span class="text-amber-300 font-bold">⚠ Ana Risk:</span> <span class="text-slate-300">${escHtml(tp.riskNote)}</span></div>` : ''}
                </div>
            </div>`;
    }

    const verdictStyleMap = {
        'GİR': 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45',
        'BEKLE': 'bg-amber-500/15 text-amber-200 border-amber-500/40',
        'PAS GEÇ': 'bg-rose-500/15 text-rose-300 border-rose-500/40'
    };

    const rankingsHtml = Array.isArray(r.rankings) && r.rankings.length ? `
        <div class="space-y-1.5">
            <div class="text-[11px] font-bold text-slate-200 px-0.5">📊 Aday Karşılaştırma ve Öncelik Sırası</div>
            ${r.rankings.map(row => {
                const cand = candBySym.get(row.symbol);
                const intel = intelMap[row.symbol] || {};
                const vCls = verdictStyleMap[row.verdict] || verdictStyleMap.BEKLE;
                const eventChips = [];
                if (intel.earningsDaysAway !== null && intel.earningsDaysAway !== undefined) {
                    eventChips.push(`<span class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/40 font-mono text-[10px]">📅 Bilanço: ${intel.earningsDaysAway === 0 ? 'BUGÜN' : `${intel.earningsDaysAway}g`}</span>`);
                }
                if (intel.headlines && intel.headlines.length) {
                    eventChips.push(`<span class="px-1.5 py-0.5 rounded bg-card text-slate-300 border border-borderc font-mono text-[10px]" title="${escHtml(intel.headlines[0].title)}">📰 ${intel.headlines.length} haber</span>`);
                }
                if (cand && isRadarItemDoubleConfirmed(cand)) {
                    eventChips.push('<span class="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/40 font-mono text-[10px] font-bold">🎯 Çifte Onay</span>');
                }
                return `
                    <div class="p-3 rounded-xl bg-appbg/85 border border-borderc flex flex-wrap sm:flex-nowrap items-start justify-between gap-2.5">
                        <div class="min-w-0 flex-1 space-y-1">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="w-5 h-5 rounded-md bg-card border border-borderc font-mono text-[10px] font-bold text-slate-300 flex items-center justify-center">#${row.rank}</span>
                                <span class="font-mono font-bold text-xs text-white">${escHtml(row.symbol)}</span>
                                <span class="px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${vCls}">${escHtml(row.verdict)}</span>
                                <span class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-200 border border-sky-500/35 font-mono text-[10px]">Risk: ${escHtml(row.allocation)}</span>
                                ${eventChips.join('')}
                            </div>
                            ${row.reason ? `<div class="text-[11px] text-slate-200 leading-snug">${escHtml(row.reason)}</div>` : ''}
                            ${row.trapOrRisk ? `<div class="text-[10px] text-amber-300/90 leading-snug">⚠ ${escHtml(row.trapOrRisk)}</div>` : ''}
                        </div>
                        <button type="button" data-radar-open="${escHtml(row.symbol)}" class="px-2.5 py-1 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-[11px] shrink-0 transition">Grafiği Aç</button>
                    </div>`;
            }).join('')}
        </div>` : '';

    const rulesBlock = (r.portfolioRule || (r.avoidWarnings && r.avoidWarnings.length)) ? `
        <div class="grid grid-cols-1 ${(r.portfolioRule && r.avoidWarnings && r.avoidWarnings.length) ? 'md:grid-cols-2' : ''} gap-2">
            ${r.portfolioRule ? `
                <div class="p-3 rounded-xl bg-appbg/85 border border-sky-500/30 space-y-1">
                    <div class="text-[11px] font-bold text-sky-300">🛡 Kasa &amp; Korelasyon Kuralı</div>
                    <p class="text-[11px] text-slate-300 leading-relaxed">${escHtml(r.portfolioRule)}</p>
                </div>` : ''}
            ${r.avoidWarnings && r.avoidWarnings.length ? `
                <div class="p-3 rounded-xl bg-appbg/85 border border-rose-500/30 space-y-1">
                    <div class="text-[11px] font-bold text-rose-300">🚨 Dikkat &amp; Tuzak Uyarıları</div>
                    <ul class="text-[11px] text-slate-300 space-y-0.5 list-disc pl-4">
                        ${r.avoidWarnings.map(w => `<li>${escHtml(w)}</li>`).join('')}
                    </ul>
                </div>` : ''}
        </div>` : '';

    box.innerHTML = `<div class="space-y-2.5">${headerHtml}${fallbackNotice}${verdictCard}${topPickHtml}${rankingsHtml}${rulesBlock}${stepsHtml}</div>`;
}

async function launchRadarPortfolioAgent() {
    if (state.radarAgentRunning) return;
    const filteredValid = getCurrentRadarFilteredList().filter(x => x && !x.error && x.pat);
    const pool = filteredValid.length > 0
        ? filteredValid
        : state.radarResults.filter(x => x && !x.error && x.pat);

    if (!pool.length) {
        showToast('Önce piyasayı tarayıp en az 1 formasyon adayı oluşturun.', 'err');
        return;
    }

    const seq = ++state.radarAgentSeq;
    state.radarViewMode = 'agent';
    state.radarAgentRunning = true;
    state.radarAgentSteps = [];
    state.radarAgentResult = null;
    updateRadarUniverseTabsUI();

    const btn = $('runRadarAgentBtn');
    if (btn) {
        btn.disabled = true;
        btn.textContent = '🤖 Ajan İnceliyor...';
    }
    renderRadarAgentView();

    const u = getRadarUniverse(state.radarUniverse);
    const pulse = calcRadarMarketPulse(state.radarResults);
    const res = await runRadarPortfolioAgent({
        items: pool,
        pulse,
        sectorReport: state.sectorReport,
        universeLabel: u ? u.label : 'Piyasa Radarı',
        timeframe: state.timeframe,
        workerUrl: state.workerUrl,
        provider: state.aiProvider,
        riskEquity: state.riskEquity,
        riskPct: state.riskPct,
        isCancelled: () => seq !== state.radarAgentSeq,
        onProgress: ({ steps }) => {
            if (seq !== state.radarAgentSeq) return;
            state.radarAgentSteps = steps;
            renderRadarAgentView();
        }
    });

    if (seq !== state.radarAgentSeq) return;
    state.radarAgentRunning = false;
    state.radarAgentSteps = res.steps || state.radarAgentSteps;
    state.radarAgentResult = res;
    if (btn) {
        btn.disabled = false;
        btn.textContent = '🤖 Ajanla Derin İncele';
    }
    renderRadarAgentView();
}

async function runMarketRadar(universeId = state.radarUniverse) {
    state.radarUniverse = universeId || 'favorites';
    state.radarViewMode = 'live';
    updateRadarUniverseTabsUI();

    const u = getRadarUniverse(state.radarUniverse);
    const syms = getRadarUniverseSymbols(u.id, state.favorites);
    if (!syms.length) {
        $('radarProgressText').textContent = u.id === 'favorites' ? 'Favori listesi boş' : 'Tarama listesi boş';
        if ($('radarProgressBar')) $('radarProgressBar').style.width = '0%';
        state.radarResults = [];
        renderRadarResults();
        return;
    }

    const seq = ++state.radarSeq;
    state.radarScanning = true;
    state.radarResults = [];
    state.radarRegimeInfo = null;
    $('radarTfBadge').textContent = state.timeframe.toUpperCase();
    $('runRadarScanBtn').disabled = true;
    $('runRadarScanBtn').textContent = 'Taranıyor...';
    if ($('runBatchBacktestBtn')) $('runBatchBacktestBtn').disabled = true;
    if ($('stopRadarScanBtn')) $('stopRadarScanBtn').classList.remove('hidden');
    if ($('radarProgressBar')) $('radarProgressBar').style.width = '0%';
    $('radarProgressText').textContent = 'Lider endeks ve rejim kalkanı hazırlanıyor...';
    renderRadarResults();

    // Piyasa liderlerini + günlük Endeks Rejimi Kalkanını tarama başında yalnızca 1 kez önbellekli çek
    const benchMap = new Map();
    const regimeSpec = getUniverseRegimeBenchmark(u.id, syms[0] || '', getBenchmarkSpec(syms[0] || ''));
    const regimePromise = (regimeSpec && !regimeSpec.exempt && regimeSpec.symbol)
        ? fetchBenchmarkCached(regimeSpec, state.timeframe === '1w' ? '1w' : '1d', state.workerUrl)
            .then(bBars => {
                if (bBars && bBars.length >= 52 && seq === state.radarSeq) {
                    state.radarRegimeInfo = evaluateCurrentBenchmarkRegime(bBars, regimeSpec.symbol);
                }
            })
            .catch(e => { console.warn('[RadarRejimKalkani]', regimeSpec.symbol, e); })
        : Promise.resolve();

    if ($('chkBench') && $('chkBench').checked) {
        const uniqueSpecs = new Map();
        for (const sym of syms) {
            const spec = getBenchmarkSpec(sym);
            if (!spec || spec.exempt || spec.isSelf || !spec.symbol) continue;
            if (!uniqueSpecs.has(spec.symbol)) uniqueSpecs.set(spec.symbol, spec);
        }
        await Promise.all([
            regimePromise,
            ...Array.from(uniqueSpecs.values()).map(async spec => {
                try {
                    const bBars = await fetchBenchmarkCached(spec, state.timeframe, state.workerUrl);
                    if (bBars && bBars.length >= 25) {
                        benchMap.set(spec.symbol, {
                            benchBars: bBars,
                            benchData: analyzeBenchmark(bBars, spec, false)
                        });
                    }
                } catch (e) { console.warn('[RadarLiderEndeks]', spec.symbol, e); }
            })
        ]);
        if (seq !== state.radarSeq) return;
    } else {
        await regimePromise;
        if (seq !== state.radarSeq) return;
    }

    $('radarProgressText').textContent = `0 / ${syms.length} tarandı • 0 taze fırsat (${RADAR_READY_MIN_SCORE}+)`;

    let completed = 0;
    let strongActionable = 0;
    let cursor = 0;
    const throttle = getRadarScanThrottle(u, syms.length);
    const concurrency = throttle.concurrency;
    const cacheTtlMs = 3 * 60 * 1000;
    const startedAt = Date.now();

    async function worker() {
        while (cursor < syms.length && seq === state.radarSeq) {
            const sym = syms[cursor++];
            let foundStrongThisStep = false;
            try {
                const src = u.sourceHint === 'auto'
                    ? resolveSource(sym, state.sourceMode)
                    : u.sourceHint;
                const label = src === 'binance' ? 'Binance' : 'Worker / Yahoo';
                const cacheKey = `${src}:${sym}:${state.timeframe}`;
                const cached = state.radarBarsCache.get(cacheKey);
                let bars;
                if (sym === state.symbol && state.bars.length >= 25 && state.activeSource !== 'CSV') {
                    bars = state.bars;
                } else if (cached && (Date.now() - cached.ts) < cacheTtlMs) {
                    bars = cached.bars;
                } else {
                    if (src === 'yahoo' && throttle.delayMs > 0) {
                        await new Promise(r => setTimeout(r, throttle.delayMs));
                        if (seq !== state.radarSeq) return;
                    }
                    bars = await fetchRadarBarsWithRetry(
                        src, sym, state.timeframe, state.workerUrl, throttle,
                        () => seq === state.radarSeq
                    );
                    if (!bars || seq !== state.radarSeq) return;
                    state.radarBarsCache.set(cacheKey, { ts: Date.now(), bars });
                }
                if (seq !== state.radarSeq) return;

                const bSpec = getBenchmarkSpec(sym);
                const benchCtx = (bSpec && !bSpec.exempt && !bSpec.isSelf && bSpec.symbol)
                    ? (benchMap.get(bSpec.symbol) || null)
                    : null;

                const evaluated = evaluateRadarBars(sym, bars, label, benchCtx);
                state.radarResults.push(evaluated);
                verifyAuditRecordsForSymbol(sym, state.timeframe, bars);
                autoRecordRadarSignalToAudit(evaluated, bars);
                if (!evaluated.error && evaluated.totalScore >= RADAR_READY_MIN_SCORE && evaluated.actionable) {
                    strongActionable++;
                    foundStrongThisStep = true;
                }
            } catch (err) {
                if (seq !== state.radarSeq) return;
                const msg = (err && err.message) ? err.message : 'Veri alınamadı';
                const shortMsg = msg.includes('Worker') ? 'Hisse/BIST taraması için Worker URL gerekli' : msg;
                state.radarResults.push({ symbol: sym, error: shortMsg, totalScore: -1, hasBreakout: false, actionable: false });
            }
            completed++;
            if (seq === state.radarSeq) {
                const pct = Math.round((completed / syms.length) * 100);
                if ($('radarProgressBar')) $('radarProgressBar').style.width = `${pct}%`;
                const etaTxt = fmtRadarEta(startedAt, completed, syms.length);
                $('radarProgressText').textContent = `${completed} / ${syms.length} tarandı • ${strongActionable} taze fırsat (${RADAR_READY_MIN_SCORE}+)${etaTxt}`;
                const renderStep = syms.length > 250 ? 8 : 4;
                if (foundStrongThisStep || completed % renderStep === 0 || completed === syms.length) {
                    renderRadarResults();
                }
            }
        }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, syms.length) }, () => worker()));

    // 2. Aşama Hızlı Doğrulama: İlk 12 taze 70+ adayı gerçek üst vade (MTF) ve canlı Bilanço/Haber takvimiyle ana grafiğe eşitle
    if (seq === state.radarSeq) {
        const topReady = state.radarResults
            .map((item, idx) => ({ item, idx }))
            .filter(({ item }) => item && !item.error && item.actionable && item.totalScore >= RADAR_READY_MIN_SCORE)
            .sort((a, b) => (b.item.totalScore - a.item.totalScore))
            .slice(0, 12);

        if (topReady.length > 0) {
            const upTf = getUpperTf(state.timeframe);
            const useMtf = Boolean(($('chkMtf') && $('chkMtf').checked) || ($('chkMtfWalls') && $('chkMtfWalls').checked));
            const useImpact = !$('chkImpact') || $('chkImpact').checked;
            let vCursor = 0;
            let vDone = 0;
            if ($('radarProgressText')) {
                $('radarProgressText').textContent = `Doğrulama: İlk ${topReady.length} güçlü aday için gerçek MTF & Bilanço kontrol ediliyor...`;
            }

            async function verifyWorker() {
                while (vCursor < topReady.length) {
                    if (seq !== state.radarSeq) return;
                    const slot = topReady[vCursor++];
                    const { item, idx } = slot;
                    const sym = item.symbol;
                    const src = resolveSource(sym, state.sourceMode);
                    const cacheKey = `${src}:${sym}:${state.timeframe}`;
                    const bars = (sym === state.symbol && state.bars.length >= 25 && state.activeSource !== 'CSV')
                        ? state.bars
                        : (state.radarBarsCache.get(cacheKey)?.bars || null);
                    if (!bars || bars.length < 25) {
                        vDone++;
                        continue;
                    }

                    let mtfDataOverride = null;
                    let newsData = null;
                    try {
                        const [mtfBarsRes, newsRes] = await Promise.allSettled([
                            useMtf ? fetchMtfCached(src, sym, upTf, state.workerUrl) : Promise.resolve(null),
                            (src !== 'binance' && state.workerUrl) ? fetchWorkerNewsCached(sym, state.workerUrl) : Promise.resolve(null)
                        ]);
                        if (seq !== state.radarSeq) return;
                        if (mtfBarsRes.status === 'fulfilled' && Array.isArray(mtfBarsRes.value) && mtfBarsRes.value.length >= 25) {
                            mtfDataOverride = analyzeMtf(mtfBarsRes.value, bars[bars.length - 1].close, upTf);
                        }
                        if (newsRes.status === 'fulfilled' && newsRes.value) {
                            newsData = newsRes.value;
                        }
                    } catch (e) { /* ağ hatasında ilk ön-tarama korunur */ }

                    if (seq !== state.radarSeq) return;

                    const bSpec = getBenchmarkSpec(sym);
                    const benchCtx = (bSpec && !bSpec.exempt && !bSpec.isSelf && bSpec.symbol)
                        ? (benchMap.get(bSpec.symbol) || null)
                        : null;
                    let impactMod = 0;
                    let earningsDaysAway = (newsData && Number.isFinite(newsData.earningsDaysAway)) ? newsData.earningsDaysAway : null;
                    if (useImpact && newsData) {
                        const rep = buildImpactReport({
                            symbol: sym,
                            source: src,
                            dir: item.dir,
                            hasPattern: Boolean(item.pat),
                            bars,
                            benchData: (benchCtx && benchCtx.benchData && !benchCtx.benchData.exempt) ? benchCtx.benchData : null,
                            benchBars: (benchCtx && benchCtx.benchBars) ? benchCtx.benchBars : null,
                            benchAlreadyScored: Boolean(item.benchMod !== 0),
                            macroMap: state.impactFeed ? state.impactFeed.macroMap : {},
                            fearGreed: state.impactFeed ? state.impactFeed.fearGreed : null,
                            fundingRate: null,
                            newsData,
                            journal: state.journal,
                            isCsv: false
                        });
                        if (rep && Number.isFinite(rep.scoreMod)) impactMod = rep.scoreMod;
                        if (rep && Number.isFinite(rep.earningsDaysAway)) earningsDaysAway = rep.earningsDaysAway;
                    }

                    const reEval = evaluateRadarBars(sym, bars, item.source, benchCtx, {
                        mtfDataOverride,
                        earningsDaysAway,
                        impactMod,
                        radarVerified: Boolean(mtfDataOverride || newsData)
                    });
                    state.radarResults[idx] = reEval;
                    vDone++;
                    if (seq === state.radarSeq && $('radarProgressText')) {
                        $('radarProgressText').textContent = `Doğrulama: ${vDone} / ${topReady.length} güçlü aday MTF & Bilanço ile eşitlendi`;
                    }
                }
            }

            await Promise.all(Array.from({ length: Math.min(4, topReady.length) }, () => verifyWorker()));
        }
    }

    if (seq === state.radarSeq) {
        state.radarScanning = false;
        $('runRadarScanBtn').disabled = false;
        $('runRadarScanBtn').textContent = '🔍 Tara';
        if ($('runBatchBacktestBtn')) $('runBatchBacktestBtn').disabled = false;
        if ($('stopRadarScanBtn')) $('stopRadarScanBtn').classList.add('hidden');
        if ($('radarProgressBar')) $('radarProgressBar').style.width = '100%';
        const freshCount = state.radarResults.filter(x => !x.error && x.totalScore >= RADAR_READY_MIN_SCORE && x.actionable).length;
        $('radarProgressText').textContent = `${u.shortLabel}: ${syms.length} tarandı • ${freshCount} doğrulanmış fırsat (${RADAR_READY_MIN_SCORE}+)`;
        renderRadarResults();
        checkRadarAudioAlerts(state.radarResults);
    }
}

function runFavoritesRadar() {
    return runMarketRadar(state.radarUniverse || 'favorites');
}

// =====================================================================
// RADAR SESLİ ALARM (WEB AUDIO API) & OTOMATİK TARAMA
// =====================================================================
function playRadarChime() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = [587.33, 880.0, 1174.66]; // D5 - A5 - D6 temiz harmonik akor
        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.11);
            gain.gain.setValueAtTime(0.001, now + idx * 0.11);
            gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.11 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.28);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.11);
            osc.stop(now + idx * 0.11 + 0.3);
        });
        setTimeout(() => { try { ctx.close(); } catch (e) { /* AudioContext zaten kapalı olabilir */ } }, 800);
    } catch (e) { /* Tarayıcı ses oynatma politikası engelleyebilir */ }
}

function checkRadarAudioAlerts(results) {
    const soundChk = $('radarSoundAlarm');
    if (!soundChk || !soundChk.checked) return;
    const freshHigh = results.filter(x => {
        if (x.error || x.isPreliminary || x.totalScore < 75 || !x.pat || !x.actionable) return false;
        const key = `${x.symbol}|${state.timeframe}|${x.pat.conceptKey}|${x.pat.breakoutIdx ?? 'sq'}`;
        if (state.radarAlertedKeys.has(key)) return false;
        state.radarAlertedKeys.add(key);
        return true;
    });
    if (freshHigh.length) {
        playRadarChime();
        const names = freshHigh.slice(0, 3).map(x => `${x.symbol} (${x.totalScore})`).join(', ');
        showToast(`🔔 75+ Yüksek Güven Sinyali: ${names}`);
    }
}

function stopRadarAutoScan() {
    if (state.radarAutoTimer) {
        clearInterval(state.radarAutoTimer);
        state.radarAutoTimer = null;
    }
}

function syncRadarAutoScan() {
    stopRadarAutoScan();
    const chk = $('radarAutoScan');
    const modal = $('radarModal');
    if (chk && chk.checked && modal && !modal.classList.contains('hidden')) {
        state.radarAutoTimer = setInterval(() => {
            if (!document.hidden && !state.radarScanning && state.radarViewMode !== 'batch_bt' && !$('radarModal').classList.contains('hidden')) {
                runFavoritesRadar();
            }
        }, 120000);
    }
}

// =====================================================================
// R-BAZLI POZİSYON BOYUTU & BREAKEVEN HESAPLAYICI
// =====================================================================
function updateRiskModeUI() {
    const isBudget = state.riskSizingMode !== 'equity';
    const eqLbl = $('riskEquityLabel');
    const pctWrap = $('riskPctFieldWrap');
    const amtLbl = $('riskAmountLabel');
    const posLbl = $('riskPosLabel');
    if (eqLbl) eqLbl.textContent = isBudget ? 'Bütçe:' : 'Kasa:';
    if (pctWrap) {
        pctWrap.classList.toggle('hidden', isBudget);
        pctWrap.classList.toggle('inline-flex', !isBudget);
    }
    if (amtLbl) amtLbl.textContent = isBudget ? 'Stop Riski' : 'Risk (1R)';
    if (posLbl) posLbl.textContent = isBudget ? 'Bütçe' : 'Tutar';
    const sw = $('riskModeSwitcher');
    if (sw) {
        sw.querySelectorAll('[data-risk-mode]').forEach(btn => {
            const active = btn.dataset.riskMode === (isBudget ? 'budget' : 'equity');
            btn.className = active
                ? 'px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 transition'
                : 'px-1.5 py-0.5 rounded text-slate-400 hover:text-white transition';
        });
    }
}

function loadRiskConfig() {
    try {
        const raw = localStorage.getItem(STORAGE_RISK_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Number.isFinite(parsed.equity) && parsed.equity > 0) state.riskEquity = parsed.equity;
            if (Number.isFinite(parsed.riskPct) && parsed.riskPct > 0) state.riskPct = parsed.riskPct;
            if (parsed.mode === 'equity' || parsed.mode === 'budget') state.riskSizingMode = parsed.mode;
        }
    } catch (e) { console.warn('[RiskAyariOkuma]', e); }
    if ($('riskEquityInput')) $('riskEquityInput').value = state.riskEquity;
    if ($('riskPctInput')) $('riskPctInput').value = state.riskPct;
    updateRiskModeUI();
}

function saveRiskConfig() {
    try {
        localStorage.setItem(STORAGE_RISK_KEY, JSON.stringify({
            equity: state.riskEquity,
            riskPct: state.riskPct,
            mode: state.riskSizingMode
        }));
    } catch (e) { /* localStorage dolu veya erişilemez olabilir */ }
    if (!applyingRemoteState) triggerSettingsCloudSync();
}

function fmtMoney(v) {
    if (!Number.isFinite(v)) return '-';
    return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtQty(q) {
    if (!Number.isFinite(q)) return '-';
    if (q >= 100) return q.toLocaleString('en-US', { maximumFractionDigits: 2 });
    if (q >= 1) return q.toFixed(3);
    return q.toFixed(5);
}

function updateRiskSizingUI() {
    const qtyEl = $('riskQtyVal');
    const riskEl = $('riskAmountVal');
    const tp1El = $('riskTp1ProfitVal');
    const tp2El = $('riskTp2ProfitVal');
    if (!qtyEl || !riskEl || !tp1El || !tp2El) return;

    const pl = state.analysis ? state.analysis.plan : null;
    if (!pl) {
        qtyEl.textContent = '-';
        riskEl.textContent = '-';
        tp1El.textContent = '-';
        tp2El.textContent = '-';
        return;
    }

    const sz = calcPositionSizing({
        equity: state.riskEquity,
        riskPct: state.riskPct,
        entry: pl.entry,
        sl: pl.sl,
        tp1: pl.tp1,
        tp2: pl.tp2,
        dir: pl.dir,
        mode: 'budget'
    });
    if (!sz) {
        qtyEl.textContent = '-';
        riskEl.textContent = '-';
        tp1El.textContent = '-';
        tp2El.textContent = '-';
        return;
    }

    const curSign = (state.symbolInfo && state.symbolInfo.currencySign) || '$';
    const tp1Pct = pl.entry > 0 && Number.isFinite(pl.tp1) ? (Math.abs(pl.tp1 - pl.entry) / pl.entry) * 100 : 0;
    const tp2Pct = pl.entry > 0 && Number.isFinite(pl.tp2) ? (Math.abs(pl.tp2 - pl.entry) / pl.entry) * 100 : 0;

    qtyEl.textContent = `${fmtQty(sz.qty)} adet`;
    riskEl.textContent = `-${curSign}${fmtMoney(sz.riskAmount)} (-%${sz.riskPct.toFixed(1)})`;
    tp1El.textContent = `+${curSign}${fmtMoney(sz.tp1Profit)} (+%${tp1Pct.toFixed(1)})`;
    tp2El.textContent = `+${curSign}${fmtMoney(sz.tp2Profit)} (+%${tp2Pct.toFixed(1)})`;
}

// =====================================================================
// SİNYAL GÜNLÜĞÜ (TRADE JOURNAL — localStorage)
// =====================================================================
function loadJournalSnapshots() {
    try {
        const raw = localStorage.getItem(STORAGE_JOURNAL_SNAPS_KEY);
        if (raw) {
            const obj = JSON.parse(raw);
            if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                state.journalSnapshots = obj;
                return;
            }
        }
    } catch (e) { console.warn('[GunlukKartOkuma]', e); }
    state.journalSnapshots = {};
}

function saveJournalSnapshots() {
    try {
        const validIds = new Set(state.journal.map(x => x.id));
        const pruned = {};
        for (const [k, v] of Object.entries(state.journalSnapshots || {})) {
            if (validIds.has(k) && v) pruned[k] = v;
        }
        state.journalSnapshots = pruned;
        localStorage.setItem(STORAGE_JOURNAL_SNAPS_KEY, JSON.stringify(pruned));
    } catch (e) { console.warn('[GunlukKartKaydi]', e); }
}

function loadJournal() {
    try {
        const raw = localStorage.getItem(STORAGE_JOURNAL_KEY);
        if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) state.journal = arr;
        }
    } catch (e) {
        state.journal = [];
    }
    loadJournalSnapshots();
    updateJournalBadge();
    renderTrackedSignalCards();
}

function saveJournal() {
    try { localStorage.setItem(STORAGE_JOURNAL_KEY, JSON.stringify(state.journal)); } catch (e) { console.warn('[GunlukKaydi]', e); }
    saveJournalSnapshots();
    updateJournalBadge();
    renderTrackedSignalCards();
}

function updateJournalBadge() {
    const b = $('journalCountBadge');
    if (!b) return;
    const openCount = state.journal.filter(x => x.status === 'OPEN' || x.status === 'TP1').length;
    b.textContent = openCount > 0 ? `${openCount}/${state.journal.length}` : `${state.journal.length}`;
}

function renderTrackedSignalCards() {
    const grid = $('trackedCardsGrid');
    if (!grid) return;

    const sum = calcJournalSummary(state.journal);
    const badge = $('trackedCardsCountBadge');
    if (badge) {
        badge.textContent = sum.open > 0 ? `${sum.open} Açık / ${sum.total}` : `${sum.total}`;
    }
    const summaryEl = $('trackedCardsSummary');
    if (summaryEl) {
        if (sum.total > 0) {
            const rSign = sum.netR >= 0 ? '+' : '';
            summaryEl.textContent = `İsabet %${sum.winRate} • Net ${rSign}${sum.netR.toFixed(2)}R`;
            summaryEl.className = `font-mono text-[11px] tabular-nums hidden sm:inline ${
                sum.netR > 0 ? 'text-emerald-300' : sum.netR < 0 ? 'text-rose-300' : 'text-slate-400'
            }`;
        } else {
            summaryEl.textContent = '';
        }
    }

    const filtered = state.journal.filter(tr => {
        if (state.trackedFilter === 'open') return tr.status === 'OPEN' || tr.status === 'TP1';
        if (state.trackedFilter === 'closed') return tr.status !== 'OPEN' && tr.status !== 'TP1';
        return true;
    });

    if (!filtered.length) {
        const emptyMsg = state.journal.length === 0
            ? 'Henüz takibe alınmış sinyal yok. Sağdaki <b>İşlem Planı</b> kartından <span class="text-emerald-300 font-semibold">"📌 Takibe Al"</span> butonuna tıkladığınızda, mini grafik ve tüm özet bilgileriyle burada kart olarak görünür.'
            : (state.trackedFilter === 'open'
                ? 'Şu anda açık durumda bekleyen takip sinyali bulunmuyor.'
                : 'Henüz sonuçlanmış (kapalı) takip sinyali bulunmuyor.');
        grid.innerHTML = `<div class="col-span-full text-center py-7 px-4 rounded-xl bg-appbg/60 border border-dashed border-borderc text-xs text-slate-400">${emptyMsg}</div>`;
        return;
    }

    grid.innerHTML = filtered
        .map(tr => renderTrackedSignalCardHtml(tr, state.journalSnapshots[tr.id] || null, fmtPrice, escHtml))
        .join('');
    renderExpandedCardModalIfOpen();
}

function ensureExpandedCardModal() {
    let modal = $('trackedCardExpandModal');
    let content = $('trackedCardExpandContent');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'trackedCardExpandModal';
        modal.className = 'hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5';
        modal.innerHTML = '<div id="trackedCardExpandContent" class="bg-panel border border-borderc rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"></div>';
        document.body.appendChild(modal);
        bindExpandedModalEvents(modal);
        content = $('trackedCardExpandContent');
    }
    return { modal, content };
}

function openExpandedCardModal(cardId) {
    const { modal, content } = ensureExpandedCardModal();
    if (!modal || !content) return;
    const tr = state.journal.find(x => String(x.id) === String(cardId));
    if (!tr) return;
    state.expandedCardId = String(tr.id);
    content.innerHTML = renderExpandedSignalModalHtml(tr, state.journalSnapshots[tr.id] || null, fmtPrice, escHtml);
    modal.classList.remove('hidden');
}

function closeExpandedCardModal() {
    const modal = $('trackedCardExpandModal');
    if (modal) modal.classList.add('hidden');
    state.expandedCardId = null;
}

function renderExpandedCardModalIfOpen() {
    if (!state.expandedCardId) return;
    const modal = $('trackedCardExpandModal');
    const content = $('trackedCardExpandContent');
    if (!modal || !content || modal.classList.contains('hidden')) return;
    const tr = state.journal.find(x => String(x.id) === String(state.expandedCardId));
    if (!tr) {
        closeExpandedCardModal();
        return;
    }
    content.innerHTML = renderExpandedSignalModalHtml(tr, state.journalSnapshots[tr.id] || null, fmtPrice, escHtml);
}

function bindExpandedModalEvents(modal) {
    if (!modal || modal.dataset.bound === '1') return;
    modal.dataset.bound = '1';
    modal.addEventListener('click', e => {
        if (e.target === modal || e.target.closest('#closeExpandModalBtn')) {
            closeExpandedCardModal();
            return;
        }
        const refreshBtn = e.target.closest('[data-expand-refresh]');
        if (refreshBtn) {
            refreshJournalPrices();
            return;
        }
        const openBtn = e.target.closest('[data-expand-open]');
        if (openBtn) {
            closeExpandedCardModal();
            loadSymbol(openBtn.dataset.expandOpen, openBtn.dataset.expandTf || state.timeframe);
            const chartEl = $('priceChartContainer');
            if (chartEl) chartEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        const delBtn = e.target.closest('[data-expand-del]');
        if (delBtn) {
            const delId = delBtn.dataset.expandDel;
            closeExpandedCardModal();
            state.journal = state.journal.filter(x => String(x.id) !== String(delId));
            saveJournal();
            if (delId) syncJournalDelete(delId);
            renderJournalModal();
            updateCloudUi();
            showToast('Sinyal takip listesinden kaldırıldı.');
        }
    });
}

function evaluateJournalWithBars(item, bars) {
    if (!item || !Array.isArray(bars) || !bars.length) return item;
    if (item.status !== 'OPEN' && item.status !== 'TP1') return item;
    const tfSec = TF_SECONDS[item.tf || '1d'] || 86400;
    const createdSec = Math.floor(Number(item.createdAt || 0) / 1000);
    const refSec = Math.floor(Number(item.updatedAt || item.createdAt || 0) / 1000);
    const newerBars = createdSec > 0
        ? bars.filter(b => b && Number(b.time) > createdSec && (Number(b.time) + tfSec) > refSec)
        : (refSec > 0 ? bars.filter(b => b && (Number(b.time) + tfSec) > refSec) : []);
    const seq = newerBars.length ? newerBars : [bars[bars.length - 1]];
    let acc = item;
    for (const b of seq) {
        if (!b) continue;
        acc = evaluateJournalEntry(acc, b.close, b.high, b.low, b.open);
        if (acc.status === 'TP2' || acc.status === 'SL' || acc.status === 'CLOSED') break;
    }
    return acc;
}

function syncJournalForActiveSymbol(sym, barsOrLastBar) {
    if (!sym || !barsOrLastBar || !state.journal.length) return;
    const barsArr = Array.isArray(barsOrLastBar) ? barsOrLastBar : [barsOrLastBar];
    if (!barsArr.length) return;
    let changed = false;
    const updatedItems = [];
    state.journal = state.journal.map(item => {
        if (item.symbol === sym && (item.status === 'OPEN' || item.status === 'TP1')) {
            changed = true;
            const next = evaluateJournalWithBars(item, barsArr);
            updatedItems.push(next);
            return next;
        }
        return item;
    });
    if (changed) {
        saveJournal();
        if (!applyingRemoteState && isCloudSynced()) {
            updatedItems.forEach(it => syncJournalUpdate(it));
        }
    }
}

function trackActiveSignal() {
    const a = state.analysis;
    if (!a || !a.plan || !a.pat) {
        showToast('Takibe alınacak aktif işlem planı bulunamadı.', 'warn');
        return;
    }
    const pl = a.plan;
    const sz = calcPositionSizing({
        equity: state.riskEquity,
        riskPct: state.riskPct,
        entry: pl.entry,
        sl: pl.sl,
        tp1: pl.tp1,
        tp2: pl.tp2,
        dir: pl.dir,
        mode: state.riskSizingMode !== 'equity' ? 'budget' : 'equity'
    });
    const fc = a.forecast && a.forecast.ready ? a.forecast : null;
    const fcH = fc ? (fc.horizons[fc.bestHorizon] || fc.horizons[10]) : null;
    const fcDir = fcH ? fcH.direction : null;
    const fcGrade = fc ? fc.confidenceGrade : null;
    const assetSpec = classifyAsset(state.symbol);

    const entryObj = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        symbol: state.symbol,
        tf: state.timeframe,
        dir: pl.dir,
        patName: a.pat.name,
        candleName: a.candle && a.candle.found ? a.candle.name : 'Mum Teyidi Yok',
        score: a.totalScore,
        hasBreakout: Boolean(a.pat && a.pat.breakoutDir),
        retestConfirmed: Boolean(a.pat && a.pat.retestConfirmed),
        entryStatusCode: pl.priceStatus ? pl.priceStatus.code : null,
        forecastGrade: fcGrade,
        forecastAligned: Boolean(fcDir && pl.dir && fcDir === pl.dir && (fcGrade === 'A' || fcGrade === 'B')),
        forecastConflict: Boolean(fcDir && fcDir !== 'neutral' && pl.dir && fcDir !== pl.dir),
        marketBucket: (assetSpec && assetSpec.labelTr) || 'Genel',
        entry: pl.entry,
        sl: pl.sl,
        tp1: pl.tp1,
        tp2: pl.tp2,
        qty: sz ? sz.qty : null,
        riskAmount: sz ? sz.riskAmount : null,
        status: 'OPEN',
        hitTp1: false,
        lastPrice: pl.lastClose,
        liveR: 0,
        realizedR: null,
        createdAt: Date.now()
    };
    const evaluated = evaluateJournalEntry(entryObj, pl.lastClose);
    const snap = buildSignalSnapshot({
        bars: state.bars,
        analysis: a,
        scaleMode: state.scaleMode
    });
    if (snap) {
        state.journalSnapshots[evaluated.id] = snap;
    }
    state.journal.unshift(evaluated);
    if (state.journal.length > 80) state.journal = state.journal.slice(0, 80);
    saveJournal();
    syncJournalCreate(snap ? { ...evaluated, snapshot: snap } : evaluated);
    renderJournalModal();
    updateCloudUi();
    showToast(`📌 ${state.symbol} (${pl.dir === 'bull' ? 'LONG' : 'SHORT'}) takibe alındı ve grafik altına eklendi.`);
}

function renderJournalModal() {
    const box = $('journalListContainer');
    if (!box) return;
    const sum = calcJournalSummary(state.journal);
    if ($('journalTotalVal')) $('journalTotalVal').textContent = sum.total;
    if ($('journalOpenVal')) $('journalOpenVal').textContent = sum.open;
    if ($('journalWinRateVal')) $('journalWinRateVal').textContent = `%${sum.winRate}`;
    if ($('journalNetRVal')) {
        $('journalNetRVal').textContent = `${sum.netR >= 0 ? '+' : ''}${sum.netR.toFixed(2)}R`;
        $('journalNetRVal').className = `font-bold text-xs block mt-0.5 ${
            sum.netR > 0 ? 'text-emerald-400' : sum.netR < 0 ? 'text-rose-400' : 'text-slate-300'
        }`;
    }

    if (state.journalViewMode === 'coach') {
        renderTradeCoachView();
        return;
    }

    if (!state.journal.length) {
        box.innerHTML = '<div class="text-center py-8 text-slate-400">Henüz takibe alınmış sinyal yok. İşlem Planı kartındaki "📌 Takibe Al" butonuyla ekleyin.</div>';
        return;
    }

    box.innerHTML = state.journal.map(tr => {
        const stCls = tr.status === 'TP2' ? 'bg-purple-500/20 text-purple-300 border-purple-500/40' :
            tr.status === 'TP1' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' :
            tr.status === 'CLOSED' ? 'bg-sky-500/15 text-sky-300 border-sky-500/35' :
            tr.status === 'SL' ? 'bg-rose-500/15 text-rose-300 border-rose-500/35' :
            'bg-card text-amber-300 border-amber-500/35';
        const stTxt = tr.status === 'TP2' ? 'TP2 ★' :
            tr.status === 'TP1' ? 'TP1 ✓ (BE)' :
            tr.status === 'CLOSED' ? 'KAPALI ✓' :
            tr.status === 'SL' ? 'STOP ✕' : 'AÇIK';
        const dispR = tr.realizedR !== null && tr.realizedR !== undefined ? tr.realizedR : (tr.liveR || 0);
        const rCls = dispR > 0 ? 'text-emerald-400' : dispR < 0 ? 'text-rose-400' : 'text-slate-400';
        const dt = new Date(tr.createdAt);
        const dateStr = `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        return `
        <div class="px-3.5 py-2.5 rounded-xl bg-appbg/80 border border-borderc flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
            <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-mono font-bold text-sm text-white">${escHtml(tr.symbol)}</span>
                    <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-card border border-borderc text-sky-300">${escHtml(String(tr.tf || '1d').toUpperCase())}</span>
                    <span class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${tr.dir === 'bull' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' : 'bg-rose-500/15 text-rose-300 border-rose-500/35'}">${tr.dir === 'bull' ? 'LONG' : 'SHORT'}</span>
                    <span class="font-mono text-[10px] px-1.5 py-0.5 rounded border ${stCls} font-bold">${stTxt}</span>
                    <span class="text-[10px] font-mono text-slate-500">${dateStr} • Skor ${tr.score}/100</span>
                </div>
                <div class="text-[11px] text-slate-300 flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-white">${escHtml(tr.patName)}</span>
                    <span class="text-slate-500">•</span>
                    <span class="text-slate-400">${escHtml(tr.candleName)}</span>
                </div>
                <div class="font-mono text-[10px] text-slate-400 flex items-center gap-3 flex-wrap tabular-nums">
                    <span>Giriş: <b class="text-sky-300">${fmtPrice(tr.entry)}</b></span>
                    <span>SL: <b class="text-rose-400">${fmtPrice(tr.sl)}</b></span>
                    <span>TP1: <b class="text-emerald-400">${fmtPrice(tr.tp1)}</b></span>
                    <span>TP2: <b class="text-purple-300">${fmtPrice(tr.tp2)}</b></span>
                    <span>Son: <b class="text-white">${fmtPrice(tr.lastPrice)}</b></span>
                </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
                <span class="font-mono font-bold text-xs tabular-nums ${rCls}">${dispR >= 0 ? '+' : ''}${Number(dispR).toFixed(2)}R</span>
                <button type="button" data-journal-open="${escHtml(tr.symbol)}" data-journal-tf="${escHtml(tr.tf || '1d')}" class="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[11px] font-semibold">Aç</button>
                <button type="button" data-journal-del="${escHtml(tr.id)}" class="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-[11px]">Sil</button>
            </div>
        </div>`;
    }).join('');
}

function renderTradeCoachView() {
    const box = $('journalListContainer');
    if (!box) return;
    const steps = state.tradeCoachSteps || [];
    const res = state.tradeCoachResult;

    const statusBadge = state.tradeCoachRunning
        ? '<span class="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-200 border border-purple-500/40 font-mono text-[10px] font-bold animate-pulse">🎓 Koç İnceliyor</span>'
        : res && res.report && res.report.mode === 'ai'
        ? `<span class="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono text-[10px] font-bold">✓ ${escHtml((res.aiMeta && res.aiMeta.provider) || 'Yapay Zeka Koçu')}</span>`
        : '<span class="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-200 border border-amber-500/35 font-mono text-[10px] font-bold">⚡ Yerel Koç Karnesi</span>';

    const copyBtnHtml = res && res.chatExportText
        ? '<button type="button" data-coach-copy="1" class="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-bold text-[11px] transition">📋 Koç Verisini Sohbete Kopyala</button>'
        : '';

    const headerHtml = `
        <div class="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-purple-500/12 to-sky-500/10 border border-purple-500/35 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-white text-xs">🎓 Kişisel İşlem Koçu Ajanı</span>
                ${statusBadge}
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
                ${copyBtnHtml}
                <button type="button" data-journal-mode="list" class="px-2.5 py-1 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/40 text-sky-200 font-bold text-[11px] transition">
                    📒 İşlem Listesine Dön
                </button>
            </div>
        </div>`;

    const stepIcon = st => st === 'done'
        ? '<span class="text-emerald-400 font-bold">✓</span>'
        : st === 'warn'
        ? '<span class="text-amber-300 font-bold">⚠</span>'
        : '<span class="text-cyan-300 font-bold animate-pulse">◌</span>';

    const stepsHtml = steps.length ? `
        <div class="p-3 rounded-xl bg-appbg/85 border border-borderc space-y-1.5">
            <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Koç İnceleme Adımları</div>
            <div class="space-y-1">
                ${steps.map(s => `
                    <div class="flex items-start gap-2 text-[11px] ${s.status === 'running' ? 'text-cyan-200 font-semibold' : s.status === 'warn' ? 'text-amber-200' : 'text-slate-300'}">
                        <span class="mt-0.5 shrink-0">${stepIcon(s.status)}</span>
                        <span>${escHtml(s.text)}</span>
                    </div>`).join('')}
            </div>
        </div>` : '';

    if (state.tradeCoachRunning || !res || !res.ok || !res.report) {
        const waitTxt = state.tradeCoachRunning
            ? '<div class="text-center py-6 text-cyan-200 text-xs">Koç ajanınız Sinyal Günlüğünüzü ve alışkanlık kırılımlarınızı çözümlüyor...</div>'
            : '<div class="text-center py-6 text-slate-400 text-xs">Koç raporu henüz oluşturulmadı.</div>';
        box.innerHTML = `<div class="space-y-2.5">${headerHtml}${stepsHtml}${waitTxt}</div>`;
        return;
    }

    const r = res.report;
    const st = res.stats;
    const gradeClsMap = {
        A: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45',
        B: 'bg-sky-500/20 text-sky-200 border-sky-500/45',
        C: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
        D: 'bg-rose-500/15 text-rose-300 border-rose-500/40'
    };
    const gCls = gradeClsMap[r.coachGrade] || gradeClsMap.B;

    const fallbackNotice = (res.aiMeta && res.aiMeta.fallbackReason)
        ? `<div class="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
            ⚠ Yapay zeka bağlantısı yanıt vermediği için <b>Yerel Koç Karnesi</b> gösteriliyor. Tüm istatistikleri tek tıkla kopyalayıp Gemini/ChatGPT'ye yapıştırabilirsiniz.
           </div>`
        : '';

    const headlineCard = `
        <div class="p-3.5 rounded-xl bg-card/90 border border-borderc space-y-2">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="text-xs font-extrabold text-white">📌 ${escHtml(r.headline)}</div>
                <span class="px-2.5 py-0.5 rounded-lg border font-mono text-xs font-extrabold ${gCls}">Disiplin Notu: ${escHtml(r.coachGrade)}</span>
            </div>
            ${r.summary ? `<p class="text-[11px] text-slate-300 leading-relaxed">${escHtml(r.summary)}</p>` : ''}
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[10px] tabular-nums">
                <div class="p-2 rounded-lg bg-appbg/80 border border-borderc/80">
                    <span class="text-slate-400 block font-sans">Kâr Faktörü</span>
                    <b class="text-white text-xs">${st.profitFactor >= 9.99 ? '9.99+' : st.profitFactor.toFixed(2)}</b>
                </div>
                <div class="p-2 rounded-lg bg-appbg/80 border border-borderc/80">
                    <span class="text-slate-400 block font-sans">İşlem Başı Ort.</span>
                    <b class="${st.expectancyR >= 0 ? 'text-emerald-300' : 'text-rose-300'} text-xs">${st.expectancyR >= 0 ? '+' : ''}${st.expectancyR.toFixed(2)}R</b>
                </div>
                <div class="p-2 rounded-lg bg-appbg/80 border border-borderc/80">
                    <span class="text-slate-400 block font-sans">Maks. Düşüş</span>
                    <b class="text-amber-300 text-xs">-${st.maxDrawdownR.toFixed(2)}R</b>
                </div>
                <div class="p-2 rounded-lg bg-appbg/80 border border-borderc/80">
                    <span class="text-slate-400 block font-sans">Güncel Seri</span>
                    <b class="${st.recentStreakType === 'win' ? 'text-emerald-300' : st.recentStreakType === 'loss' ? 'text-rose-300' : 'text-slate-300'} text-xs">${st.recentStreakLen > 0 ? `${st.recentStreakLen} ${st.recentStreakType === 'win' ? 'Kazanç' : 'Kayıp'}` : '-'}</b>
                </div>
            </div>
        </div>`;

    const slGrid = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div class="p-3 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/30 space-y-1.5">
                <div class="text-[11px] font-bold text-emerald-300">💪 Para Kazandıran Güçlü Alanların</div>
                ${r.strengths && r.strengths.length
                    ? `<ul class="text-[11px] text-slate-200 space-y-1 list-disc pl-4">${r.strengths.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>`
                    : '<p class="text-[11px] text-slate-400">Veri biriktikçe burada listelenecek.</p>'}
            </div>
            <div class="p-3 rounded-xl bg-rose-500/[0.06] border border-rose-500/30 space-y-1.5">
                <div class="text-[11px] font-bold text-rose-300">🕳 Para Kaçıran Alışkanlıklar &amp; Hatalar</div>
                ${r.leaks && r.leaks.length
                    ? `<ul class="text-[11px] text-slate-200 space-y-1 list-disc pl-4">${r.leaks.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>`
                    : '<p class="text-[11px] text-slate-400">Belirgin bir disiplin kaçağı saptanmadı.</p>'}
            </div>
        </div>`;

    const rulesHtml = r.goldenRules && r.goldenRules.length ? `
        <div class="p-3.5 rounded-xl bg-gradient-to-br from-amber-500/10 via-card/90 to-sky-500/10 border border-amber-500/35 space-y-2">
            <div class="text-xs font-extrabold text-amber-300">⭐ Senin Sisteminin 5 Altın Kuralı</div>
            <ol class="space-y-1.5 text-[11px] text-slate-200">
                ${r.goldenRules.map((rule, i) => `
                    <li class="flex items-start gap-2">
                        <span class="w-5 h-5 rounded-md bg-amber-500/20 text-amber-200 border border-amber-500/40 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">${i + 1}</span>
                        <span class="leading-snug">${escHtml(rule)}</span>
                    </li>`).join('')}
            </ol>
        </div>` : '';

    const focusHtml = (r.nextWeekFocus || r.positionAdvice) ? `
        <div class="grid grid-cols-1 ${(r.nextWeekFocus && r.positionAdvice) ? 'md:grid-cols-2' : ''} gap-2">
            ${r.nextWeekFocus ? `
                <div class="p-3 rounded-xl bg-appbg/85 border border-sky-500/30 space-y-1">
                    <div class="text-[11px] font-bold text-sky-300">🎯 Gelecek Hafta Tek Odak</div>
                    <p class="text-[11px] text-slate-200 leading-relaxed">${escHtml(r.nextWeekFocus)}</p>
                </div>` : ''}
            ${r.positionAdvice ? `
                <div class="p-3 rounded-xl bg-appbg/85 border border-purple-500/30 space-y-1">
                    <div class="text-[11px] font-bold text-purple-300">⚖️ Risk Boyutu Önerisi</div>
                    <p class="text-[11px] text-slate-200 leading-relaxed">${escHtml(r.positionAdvice)}</p>
                </div>` : ''}
        </div>` : '';

    const renderBreakdownChips = (title, rows) => {
        if (!rows || !rows.length) return '';
        return `
            <div class="p-2.5 rounded-xl bg-appbg/80 border border-borderc space-y-1.5">
                <div class="text-[10px] font-bold text-slate-400 uppercase">${title}</div>
                <div class="flex flex-wrap gap-1.5">
                    ${rows.slice(0, 6).map(row => {
                        const cls = row.netR > 0
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                            : row.netR < 0
                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                            : 'bg-card border-borderc text-slate-300';
                        return `<span class="px-2 py-0.5 rounded-lg border font-mono text-[10px] ${cls}">${escHtml(row.key)}: %${row.winRate} (${row.count}) • ${row.netR >= 0 ? '+' : ''}${row.netR}R</span>`;
                    }).join('')}
                </div>
            </div>`;
    };

    const breakdownHtml = (st.byMarket.length || st.byTimeframe.length || st.byDirection.length)
        ? `<div class="grid grid-cols-1 md:grid-cols-3 gap-2">
            ${renderBreakdownChips('Piyasa Kırılımı', st.byMarket)}
            ${renderBreakdownChips('Vade Kırılımı', st.byTimeframe)}
            ${renderBreakdownChips('Yön & Skor', [...st.byDirection, ...st.byScoreTier])}
           </div>`
        : '';

    box.innerHTML = `<div class="space-y-2.5">${headerHtml}${fallbackNotice}${headlineCard}${slGrid}${rulesHtml}${focusHtml}${breakdownHtml}${stepsHtml}</div>`;
}

async function launchTradeCoachAgent() {
    if (state.tradeCoachRunning) return;
    const seq = ++state.tradeCoachSeq;
    state.journalViewMode = 'coach';
    state.tradeCoachRunning = true;
    state.tradeCoachSteps = [];
    state.tradeCoachResult = null;

    const btn = $('runTradeCoachBtn');
    if (btn) {
        btn.disabled = true;
        btn.textContent = '🎓 Koç Hazırlıyor...';
    }
    renderTradeCoachView();

    const u = getRadarUniverse(state.radarUniverse);
    const res = await runTradeCoachAgent({
        journal: state.journal,
        batchBtEntries: state.batchBtEntries,
        universeLabel: u ? u.label : '',
        workerUrl: state.workerUrl,
        provider: state.aiProvider,
        riskEquity: state.riskEquity,
        riskPct: state.riskPct,
        isCancelled: () => seq !== state.tradeCoachSeq,
        onProgress: ({ steps }) => {
            if (seq !== state.tradeCoachSeq) return;
            state.tradeCoachSteps = steps;
            renderTradeCoachView();
        }
    });

    if (seq !== state.tradeCoachSeq) return;
    state.tradeCoachRunning = false;
    state.tradeCoachSteps = res.steps || state.tradeCoachSteps;
    state.tradeCoachResult = res;
    if (btn) {
        btn.disabled = false;
        btn.textContent = '🎓 Kişisel Koç Raporu';
    }
    renderTradeCoachView();
}

async function refreshJournalPrices() {
    const openEntries = state.journal.filter(x => x.status === 'OPEN' || x.status === 'TP1');
    if (!openEntries.length) {
        showToast('Güncellenecek açık işlem bulunmuyor.');
        return;
    }
    const btn = $('refreshJournalBtn');
    const cardBtn = $('trackedCardsRefreshBtn');
    const st = $('journalStatusText');
    if (btn) btn.disabled = true;
    if (cardBtn) {
        cardBtn.disabled = true;
        cardBtn.textContent = '⏳ Güncelleniyor...';
    }
    if (st) st.textContent = 'Canlı fiyatlar çekiliyor...';

    const uniquePairs = [...new Set(openEntries.map(x => `${x.symbol}|${x.tf || '1d'}`))];
    const barsMap = new Map();
    let failedPairs = 0;

    await Promise.all(uniquePairs.map(async pair => {
        const [sym, tf] = pair.split('|');
        try {
            const src = resolveSource(sym, state.sourceMode);
            const bars = await fetchBars(src, sym, tf, state.workerUrl);
            if (bars && bars.length) barsMap.set(pair, bars);
        } catch (e) { console.warn('[GunlukFiyatCekme]', sym, e); failedPairs++; }
    }));

    let updated = 0;
    const updatedItems = [];
    state.journal = state.journal.map(item => {
        if (item.status !== 'OPEN' && item.status !== 'TP1') return item;
        const bars = barsMap.get(`${item.symbol}|${item.tf || '1d'}`);
        if (!bars || !bars.length) return item;
        updated++;
        const next = evaluateJournalWithBars(item, bars);
        updatedItems.push(next);
        return next;
    });

    saveJournal();
    if (isCloudSynced()) {
        updatedItems.forEach(it => syncJournalUpdate(it));
    }
    renderJournalModal();
    if (btn) btn.disabled = false;
    if (cardBtn) {
        cardBtn.disabled = false;
        cardBtn.textContent = '🔄 Güncelle';
    }
    if (st) st.textContent = `${updated} açık işlem canlı fiyatla güncellendi${failedPairs ? ` (${failedPairs} sembol alınamadı)` : ''}`;
    showToast(failedPairs
        ? `${updated} açık sinyal güncellendi; ${failedPairs} sembol verisi çekilemedi.`
        : `${updated} açık sinyalin canlı fiyatı güncellendi.`);
}

// =====================================================================
// SİSTEM ÖZ-DENETİM AJANI (OTOMATİK KAYIT, MUM MUM DOĞRULAMA & KARNE)
// =====================================================================
function updateAuditCountBadge() {
    const el = $('auditCountBadge');
    if (el) el.textContent = String(state.auditRecords.filter(r => r && !r.isShadow).length);
}

function loadAuditRecords() {
    try {
        const raw = localStorage.getItem(STORAGE_AUDIT_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        state.auditRecords = Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        state.auditRecords = [];
    }
    updateAuditCountBadge();
}

function saveAuditRecords() {
    try {
        localStorage.setItem(STORAGE_AUDIT_KEY, JSON.stringify(state.auditRecords));
    } catch (e) { console.warn('[OzDenetimKaydi]', e); }
    updateAuditCountBadge();
    if (!applyingRemoteState) {
        scheduleAuditSync(state.auditRecords);
        updateCloudUi();
    }
}

function autoRecordChartSignalToAudit(a, bars) {
    if (!a || !Array.isArray(bars) || !bars.length) return;
    const lastBar = bars[bars.length - 1];
    const rec = buildAuditRecord({
        symbol: state.symbol,
        tf: state.timeframe,
        source: 'chart',
        signalBarTime: lastBar.time,
        price: lastBar.close,
        pat: a.pat,
        candle: a.candle,
        plan: a.plan,
        adxLast: a.adx && a.adx.last,
        totalScore: a.totalScore,
        qualMods: a.qualMods,
        forecast: a.forecast,
        scoreBreakdown: {
            form: a.patScore,
            candle: (Number(a.cdlScore) || 0) + (Number(a.cdlMod) || 0),
            rsi: a.rsiScore,
            mtf: a.mtfMod,
            bench: a.benchMod,
            impact: a.impactMod,
            qualTotal: a.qualMods ? a.qualMods.totalMod : 0
        },
        allowShadow: true
    });
    if (!rec) return;
    const res = appendAuditRecordIfNew(state.auditRecords, rec);
    if (res.added) {
        state.auditRecords = res.records;
        saveAuditRecords();
    }
}

function autoRecordRadarSignalToAudit(item, bars) {
    if (!item || item.error || !Array.isArray(bars) || !bars.length) return;
    const lastBar = bars[bars.length - 1];
    const rec = buildAuditRecord({
        symbol: item.symbol,
        tf: state.timeframe,
        source: 'radar',
        signalBarTime: lastBar.time,
        price: item.price,
        pat: item.pat,
        candle: item.candle,
        plan: item.plan,
        adxLast: item.adxLast,
        totalScore: item.totalScore,
        radarItem: item,
        scoreBreakdown: item.scoreBreakdown || null,
        allowShadow: true
    });
    if (!rec) return;
    const res = appendAuditRecordIfNew(state.auditRecords, rec);
    if (res.added) {
        state.auditRecords = res.records;
        saveAuditRecords();
    }
}

function verifyAuditRecordsForSymbol(symbol, tf, bars) {
    if (!state.auditRecords.length || !Array.isArray(bars) || bars.length < 2) return false;
    const cleanSym = String(symbol || '').toUpperCase().trim();
    const cleanTf = String(tf || '1d').toLowerCase().trim();
    let changed = false;
    state.auditRecords = state.auditRecords.map(rec => {
        if (!rec || rec.symbol !== cleanSym || rec.tf !== cleanTf) return rec;
        const needsTradeCheck = rec.status === 'OPEN' || rec.status === 'TP1_OPEN';
        const needsForecastCheck = Boolean(rec.forecast && !rec.forecastEvaluated);
        if (!needsTradeCheck && !needsForecastCheck) return rec;
        changed = true;
        return verifyAuditRecordWithBars(rec, bars);
    });
    if (changed) saveAuditRecords();
    return changed;
}

function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function verifyAllOpenAuditRecords() {
    if (state.auditVerifying) return;
    const pending = state.auditRecords.filter(r =>
        r && (r.status === 'OPEN' || r.status === 'TP1_OPEN' || (r.forecast && !r.forecastEvaluated))
    );
    if (!pending.length) {
        showToast('Doğrulanacak açık veya bekleyen öz-denetim kaydı yok.');
        renderAuditModal();
        return;
    }

    state.auditVerifying = true;
    const btn = $('verifyAuditBtn');
    const st = $('auditStatusText');
    if (btn) {
        btn.disabled = true;
        btn.textContent = '⏳ Doğrulanıyor...';
    }

    // Aynı sembol + vade çiftini yalnızca 1 kez çek
    const pairs = new Map();
    for (const r of pending) {
        const key = `${r.symbol}|${r.tf}`;
        if (!pairs.has(key)) pairs.set(key, { symbol: r.symbol, tf: r.tf });
    }

    let done = 0;
    let verifiedCount = 0;
    let failedCount = 0;
    const totalPairs = pairs.size;

    for (const { symbol, tf } of pairs.values()) {
        if (st) st.textContent = `${done}/${totalPairs} sembol mumlarıyla doğrulanıyor (${symbol})...`;
        try {
            const src = resolveSource(symbol, state.sourceMode);
            const cacheKey = `${src}:${symbol}:${tf}`;
            const cached = state.radarBarsCache.get(cacheKey);
            let bars;
            if (symbol === state.symbol && tf === state.timeframe && state.bars.length >= 10 && state.activeSource !== 'CSV') {
                bars = state.bars;
            } else if (cached && (Date.now() - cached.ts) < 3 * 60 * 1000) {
                bars = cached.bars;
            } else {
                bars = await fetchBars(src, symbol, tf, state.workerUrl);
                state.radarBarsCache.set(cacheKey, { ts: Date.now(), bars });
            }
            if (bars && bars.length >= 2) {
                if (verifyAuditRecordsForSymbol(symbol, tf, bars)) verifiedCount++;
            }
        } catch (e) { console.warn('[OzDenetimVeriCekme]', symbol, e); failedCount++; }
        done++;
    }

    state.auditVerifying = false;
    if (btn) {
        btn.disabled = false;
        btn.textContent = '🔄 Mumlarla Doğrula';
    }
    if (st) st.textContent = `${done} sembol grubunun gerçek mum doğrulaması tamamlandı${failedCount ? ` (${failedCount} hata)` : ''}`;
    renderAuditModal();
    showToast(failedCount
        ? `🛡️ ${done - failedCount}/${done} sembol doğrulandı; ${failedCount} sembol verisi alınamadı.`
        : `🛡️ ${done} sembol grubunun gerçek mumları kronolojik olarak doğrulandı.`);
}

async function launchAuditAdvisor() {
    if (state.auditAdvisorRunning) return;
    state.auditTab = 'advisor';
    state.auditAdvisorRunning = true;
    const btn = $('runAuditAdvisorBtn');
    if (btn) {
        btn.disabled = true;
        btn.textContent = '🤖 İnceleniyor...';
    }
    renderAuditModal();

    const report = computeSelfAuditReport(state.auditRecords);
    const res = await runSelfAuditAdvisor({
        report,
        workerUrl: state.workerUrl,
        provider: state.aiProvider
    });

    state.auditAdvisorRunning = false;
    state.auditAdvisorResult = res;
    if (btn) {
        btn.disabled = false;
        btn.textContent = '🤖 İyileştirme Raporu';
    }
    renderAuditModal();
}

function renderAuditModal() {
    const body = $('auditModalBody');
    if (!body) return;
    const report = computeSelfAuditReport(state.auditRecords);
    updateAuditCountBadge();

    // Sekme butonları güncelle
    const tabWrap = $('auditViewTabs');
    if (tabWrap) {
        tabWrap.querySelectorAll('[data-audit-tab]').forEach(btn => {
            const key = btn.dataset.auditTab;
            if (key === 'ledger') btn.textContent = `📋 Sinyal Defteri (${report.total})`;
            const active = state.auditTab === key;
            btn.className = active
                ? 'px-3 py-1 rounded-lg font-bold border transition bg-purple-500/25 text-purple-100 border-purple-400/60'
                : 'px-3 py-1 rounded-lg font-semibold border transition bg-card hover:bg-hoverc text-slate-300 border-borderc';
        });
    }

    // Drift (Performans Kayması) uyarı bandı
    const driftEl = $('auditDriftBar');
    if (driftEl) {
        if (report.drift && report.drift.status !== 'insufficient') {
            driftEl.classList.remove('hidden');
            driftEl.className = report.drift.status === 'warning'
                ? 'px-3 py-1.5 rounded-xl border text-[11px] font-semibold bg-rose-500/12 border-rose-500/40 text-rose-200'
                : report.drift.status === 'hot'
                ? 'px-3 py-1.5 rounded-xl border text-[11px] font-semibold bg-emerald-500/12 border-emerald-500/40 text-emerald-200'
                : 'px-3 py-1.5 rounded-xl border text-[11px] font-semibold bg-sky-500/10 border-sky-500/35 text-sky-200';
            driftEl.textContent = report.drift.label;
        } else {
            driftEl.classList.add('hidden');
        }
    }

    if (state.auditTab === 'advisor') {
        if (state.auditAdvisorRunning) {
            body.innerHTML = '<div class="text-center py-10 text-cyan-200">🤖 Sistem Öz-Denetim Ajanı canlı karne, Stop Avı oranı ve A/B bileşen verilerini inceleyerek kalibrasyon önerileri hazırlıyor...</div>';
            return;
        }
        const advWrap = state.auditAdvisorResult || {
            advice: buildDeterministicAuditAdvice(report),
            aiMeta: { provider: 'Yerel Denetim Motoru', fallbackReason: '' },
            chatExportText: ''
        };
        const adv = advWrap.advice;
        const gClsMap = {
            A: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45',
            B: 'bg-sky-500/20 text-sky-200 border-sky-500/45',
            C: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
            D: 'bg-rose-500/15 text-rose-300 border-rose-500/40'
        };
        const copyHtml = advWrap.chatExportText
            ? '<button type="button" data-audit-copy="1" class="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-bold text-[11px] transition">📋 Denetim Verisini Sohbete Kopyala</button>'
            : '';
        body.innerHTML = `
            <div class="space-y-3">
                <div class="p-3.5 rounded-xl bg-card/90 border border-purple-500/35 space-y-2">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="text-xs font-extrabold text-white">🤖 ${escHtml(adv.headline)}</div>
                        <div class="flex items-center gap-2">
                            ${copyHtml}
                            <span class="px-2.5 py-0.5 rounded-lg border font-mono text-xs font-extrabold ${gClsMap[adv.systemGrade] || gClsMap.B}">Sistem Notu: ${escHtml(adv.systemGrade)}</span>
                        </div>
                    </div>
                    ${adv.summary ? `<p class="text-[11px] text-slate-300 leading-relaxed">${escHtml(adv.summary)}</p>` : ''}
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div class="p-3 rounded-xl bg-appbg/85 border border-sky-500/30 space-y-1.5">
                        <div class="text-[11px] font-bold text-sky-300">🔍 Kanıta Dayalı Bulgular</div>
                        <ul class="text-[11px] text-slate-200 space-y-1 list-disc pl-4">
                            ${(adv.findings || []).map(x => `<li>${escHtml(x)}</li>`).join('')}
                        </ul>
                    </div>
                    <div class="p-3 rounded-xl bg-appbg/85 border border-emerald-500/30 space-y-1.5">
                        <div class="text-[11px] font-bold text-emerald-300">⚙️ Somut Kalibrasyon &amp; İyileştirme Önerileri</div>
                        <ul class="text-[11px] text-slate-200 space-y-1 list-disc pl-4">
                            ${(adv.calibrations || []).map(x => `<li>${escHtml(x)}</li>`).join('')}
                        </ul>
                    </div>
                </div>
            </div>`;
        return;
    }

    if (!report.total) {
        body.innerHTML = `
            <div class="text-center py-10 space-y-2 text-slate-400">
                <div class="text-sm font-bold text-slate-200">Henüz kayıtlı canlı sinyal yok</div>
                <p class="max-w-lg mx-auto text-xs leading-relaxed">
                    Sistem, ana grafikte veya <b class="text-sky-300">Sinyal Radarında</b> 70+ puanlı taze bir kırılım sinyali ürettiğinde buraya otomatik olarak kaydeder.
                    Sonrasında tarayıcı günlerce kapalı kalsa bile <b class="text-emerald-300">🔄 Mumlarla Doğrula</b> butonu aradaki gerçek mumları sırayla okuyup Stop / TP1 / TP2 / Stop Avı karnesini çıkarır.
                </p>
            </div>`;
        return;
    }

    if (state.auditTab === 'ledger') {
        const stBadgeMap = {
            TP2: { txt: 'TP2 ★', cls: 'bg-purple-500/20 text-purple-200 border-purple-500/45' },
            TP1_BE: { txt: 'TP1+BE ✓', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' },
            TP1_OPEN: { txt: 'TP1 AÇIK', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35' },
            SL: { txt: 'STOP ✕', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' },
            EXPIRED: { txt: 'SÜRE AŞIMI', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/35' },
            OPEN: { txt: 'AÇIK', cls: 'bg-amber-500/15 text-amber-200 border-amber-500/35' }
        };
        const ledgerList = state.auditRecords.filter(r => r && !r.isShadow);
        body.innerHTML = `<div class="space-y-2">${ledgerList.map(rec => {
            const st = stBadgeMap[rec.status] || stBadgeMap.OPEN;
            const rVal = rec.realizedR !== null && rec.realizedR !== undefined ? rec.realizedR : (rec.liveR || 0);
            const rCls = rVal > 0 ? 'text-emerald-400' : rVal < 0 ? 'text-rose-400' : 'text-slate-300';
            const dt = new Date(rec.recordedAt || Date.now());
            const dateStr = `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
            const extraBadges = [];
            if (rec.flags && rec.flags.doubleConfirmed) extraBadges.push('<span class="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/40 font-mono text-[10px] font-bold">🎯 Çifte Onay</span>');
            if (rec.stoppedThenTp1) extraBadges.push('<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/40 font-mono text-[10px] font-bold" title="Stop olduktan sonraki 10 mum içinde TP1\'e dönmüş">⚡ Kıl Payı Stop</span>');
            if (rec.forecast && rec.forecastEvaluated && rec.forecastDirHit !== null) {
                extraBadges.push(rec.forecastDirHit
                    ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono text-[10px]">Tahmin ${escHtml(rec.forecast.grade)} ✓</span>`
                    : `<span class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/35 font-mono text-[10px]">Tahmin ${escHtml(rec.forecast.grade)} ✕</span>`);
            }
            return `
                <div class="px-3.5 py-2.5 rounded-xl bg-appbg/85 border border-borderc flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                    <div class="min-w-0 flex-1 space-y-1">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="font-mono font-bold text-xs text-white">${escHtml(rec.symbol)}</span>
                            <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-card border border-borderc text-sky-300">${escHtml(String(rec.tf || '1d').toUpperCase())}</span>
                            <span class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${rec.dir === 'bull' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' : 'bg-rose-500/15 text-rose-300 border-rose-500/35'}">${rec.dir === 'bull' ? 'LONG' : 'SHORT'}</span>
                            <span class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${st.cls}">${st.txt}</span>
                            ${extraBadges.join('')}
                            <span class="text-[10px] font-mono text-slate-500">${dateStr} • Skor ${rec.score} • ${rec.source === 'radar' ? 'Radar' : 'Grafik'}</span>
                        </div>
                        <div class="text-[11px] text-slate-300 flex items-center gap-2 flex-wrap">
                            <span class="font-semibold text-white">${escHtml(rec.patName)}</span>
                            <span class="text-slate-500">•</span>
                            <span class="text-slate-400">${escHtml(rec.adxRegime || '-')}</span>
                            <span class="text-slate-500">•</span>
                            <span class="font-mono text-[10px] text-slate-400 tabular-nums">MAE ${Number(rec.maeR || 0).toFixed(2)}R / MFE ${Number(rec.mfeR || 0).toFixed(2)}R${rec.barsToTp1 ? ` • TP1: ${rec.barsToTp1}m` : ''}</span>
                        </div>
                        <div class="font-mono text-[10px] text-slate-400 flex items-center gap-2.5 flex-wrap tabular-nums">
                            <span>Giriş: <b class="text-sky-300">${fmtPrice(rec.entry)}</b></span>
                            <span>SL: <b class="text-rose-400">${fmtPrice(rec.sl)}</b></span>
                            <span>TP1: <b class="text-emerald-400">${fmtPrice(rec.tp1)}</b></span>
                            <span>TP2: <b class="text-purple-300">${fmtPrice(rec.tp2)}</b></span>
                            <span>Son: <b class="text-white">${fmtPrice(rec.lastPrice)}</b></span>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <span class="font-mono font-bold text-xs tabular-nums ${rCls}">${rVal >= 0 ? '+' : ''}${Number(rVal).toFixed(2)}R</span>
                        <button type="button" data-audit-open="${escHtml(rec.symbol)}" data-audit-tf="${escHtml(rec.tf || '1d')}" class="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[11px] font-semibold">Aç</button>
                        <button type="button" data-audit-del="${escHtml(rec.id)}" class="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-[11px]">Sil</button>
                    </div>
                </div>`;
        }).join('')}</div>`;
        return;
    }

    // Varsayılan sekme: 📊 Genel Karne & A/B Sınavı
    const wrCls = report.winRate >= 55 ? 'text-emerald-300' : report.winRate >= 45 ? 'text-sky-300' : 'text-rose-300';
    const pfTxt = report.profitFactor >= 9.99 ? '9.99+' : report.profitFactor.toFixed(2);
    const pfCls = report.profitFactor >= 1.5 ? 'text-emerald-300' : report.profitFactor >= 1.1 ? 'text-sky-300' : 'text-rose-300';
    const netCls = report.netR >= 0 ? 'text-emerald-300' : 'text-rose-300';
    const huntCls = report.stopHuntRatePct >= 35 ? 'text-rose-300' : report.stopHuntRatePct >= 20 ? 'text-amber-300' : 'text-emerald-300';

    const kpiHtml = `
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc">
                <div class="text-[10px] text-slate-400">Kayıtlı Sinyal</div>
                <div class="text-base font-mono font-extrabold text-white mt-0.5 tabular-nums">${report.total}</div>
                <div class="text-[10px] text-slate-400 mt-0.5 font-mono">${report.closedCount} kapalı • ${report.openCount} açık</div>
            </div>
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc">
                <div class="text-[10px] text-slate-400">Canlı İsabet</div>
                <div class="text-base font-mono font-extrabold ${wrCls} mt-0.5 tabular-nums">%${report.winRate}</div>
                <div class="text-[10px] text-slate-400 mt-0.5 font-mono">TP2:${report.tp2} • BE:${report.tp1Be} • SL:${report.sl}</div>
            </div>
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc">
                <div class="text-[10px] text-slate-400">Kâr Faktörü (PF)</div>
                <div class="text-base font-mono font-extrabold ${pfCls} mt-0.5 tabular-nums">${pfTxt}</div>
                <div class="text-[10px] text-slate-400 mt-0.5 font-mono">Ort: ${report.expectancyR >= 0 ? '+' : ''}${report.expectancyR}R</div>
            </div>
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc">
                <div class="text-[10px] text-slate-400">Toplam Net R</div>
                <div class="text-base font-mono font-extrabold ${netCls} mt-0.5 tabular-nums">${report.netR >= 0 ? '+' : ''}${report.netR.toFixed(2)}R</div>
                <div class="text-[10px] text-rose-300/90 mt-0.5 font-mono">Maks. Düşüş: -${report.maxDrawdownR}R</div>
            </div>
            <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc col-span-2 sm:col-span-1">
                <div class="text-[10px] text-slate-400">Kıl Payı Stop (Av)</div>
                <div class="text-base font-mono font-extrabold ${huntCls} mt-0.5 tabular-nums">%${report.stopHuntRatePct}</div>
                <div class="text-[10px] text-slate-400 mt-0.5 font-mono">${report.stopHuntCnt}/${report.sl} SL→TP1</div>
            </div>
        </div>`;

    const qualityStrip = `
        <div class="px-3 py-2 rounded-xl bg-card/80 border border-borderc flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-slate-300 tabular-nums">
            <span>⏱ Ort. TP1 Hızı: <b class="text-cyan-300">${report.avgBarsToTp1 ? `${report.avgBarsToTp1} mum` : '-'}</b></span>
            <span>📉 Ort. Ters Sapma (MAE): <b class="text-rose-300">${report.avgMaeR}R</b></span>
            <span>📈 Ort. Lehte Potansiyel (MFE): <b class="text-emerald-300">${report.avgMfeR}R</b></span>
            <span>⏳ Süre Aşımı (Zombi): <b class="text-amber-300">${report.expired}</b></span>
            <span>🎯 TP1'e %70+ Yaklaşıp SL: <b class="text-amber-300">%${report.nearMissRatePct}</b></span>
        </div>`;

    const compRows = report.componentAudit.filter(c => c.count > 0);
    const compTableHtml = compRows.length ? `
        <div class="rounded-xl bg-appbg/85 border border-borderc overflow-hidden">
            <div class="px-3 py-2 bg-card/80 border-b border-borderc flex items-center justify-between">
                <span class="font-bold text-slate-200 text-[11px]">🧪 Teyit Bileşenleri A/B Sınavı (Kapanan Sinyaller)</span>
                <span class="text-[10px] text-slate-400">Hangi filtre gerçekten kazandırıyor?</span>
            </div>
            <div class="overflow-x-auto">
                <table class="w-full text-[11px]">
                    <thead class="bg-card/40 text-slate-400 font-mono text-[10px]">
                        <tr>
                            <th class="py-1.5 px-2.5 text-left">Bileşen / Etiket</th>
                            <th class="py-1.5 px-2 text-right">Sinyal</th>
                            <th class="py-1.5 px-2 text-right">İsabet</th>
                            <th class="py-1.5 px-2 text-right">Ort. R</th>
                            <th class="py-1.5 px-2.5 text-right">Net R</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${compRows.map(c => `
                            <tr class="border-t border-borderc/60 hover:bg-card/60">
                                <td class="py-1.5 px-2.5 font-semibold text-slate-200">${escHtml(c.label)}</td>
                                <td class="py-1.5 px-2 text-right font-mono text-slate-300">${c.count}</td>
                                <td class="py-1.5 px-2 text-right font-mono font-bold ${c.winRate >= 55 ? 'text-emerald-300' : c.winRate >= 45 ? 'text-sky-300' : 'text-rose-300'}">%${c.winRate}</td>
                                <td class="py-1.5 px-2 text-right font-mono ${c.avgR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${c.avgR >= 0 ? '+' : ''}${c.avgR}R</td>
                                <td class="py-1.5 px-2.5 text-right font-mono font-bold ${c.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${c.netR >= 0 ? '+' : ''}${c.netR}R</td>
                            </tr>`).join('')}
                    </tbody>
                </table>
            </div>
        </div>` : '';

    const fc = report.forecastAudit;
    const forecastExamHtml = `
        <div class="p-3 rounded-xl bg-appbg/85 border border-cyan-500/30 space-y-2">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="font-bold text-cyan-300 text-[11px]">🔮 Tahmin Motoru Canlı Sınavı</span>
                <span class="font-mono text-[10px] text-slate-300">${fc.evaluatedCount} tamamlanmış vade • Yön İsabeti: <b class="${fc.dirHitRate >= 55 ? 'text-emerald-300' : 'text-amber-300'}">%${fc.dirHitRate}</b>${fc.corridorEvaluatedCount ? ` • Koridor: <b class="text-sky-300">%${fc.corridorHitRate}</b>` : ''}</span>
            </div>
            <div class="grid grid-cols-4 gap-2 font-mono text-center text-[10px]">
                ${fc.byGrade.map(g => `
                    <div class="p-1.5 rounded-lg bg-card/80 border border-borderc">
                        <div class="text-slate-400">Derece <b class="text-white">${g.grade}</b></div>
                        <div class="font-bold mt-0.5 ${g.count === 0 ? 'text-slate-500' : g.dirHitRate >= 55 ? 'text-emerald-300' : 'text-amber-300'}">${g.count > 0 ? `%${g.dirHitRate}` : '-'}</div>
                        <div class="text-[9px] text-slate-500">${g.count} ölçüm</div>
                    </div>`).join('')}
            </div>
        </div>`;

    const chipBox = (title, arr) => !arr.length ? '' : `
        <div class="p-2.5 rounded-xl bg-appbg/85 border border-borderc space-y-1.5">
            <div class="text-[10px] font-bold text-slate-400 uppercase">${title}</div>
            <div class="flex flex-wrap gap-1.5">
                ${arr.slice(0, 6).map(x => `
                    <span class="px-2 py-0.5 rounded-lg border font-mono text-[10px] ${x.netR > 0 ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200' : x.netR < 0 ? 'bg-rose-500/10 border-rose-500/30 text-rose-200' : 'bg-card border-borderc text-slate-300'}">${escHtml(x.key)}: %${x.winRate} (${x.count}) • ${x.netR >= 0 ? '+' : ''}${x.netR}R</span>`).join('')}
            </div>
        </div>`;

    const groupsHtml = report.closedCount > 0 ? `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
            ${chipBox('Piyasa Rejimi Karnesi', report.byRegime)}
            ${chipBox('Piyasa & Vade Kırılımı', [...report.byMarket, ...report.byTimeframe])}
            ${chipBox('Yön Kırılımı (LONG / SHORT)', report.byDirection)}
            ${chipBox('Formasyon Performansı', report.byPattern)}
        </div>` : `
        <div class="p-3 rounded-xl bg-card/70 border border-borderc text-[11px] text-slate-300">
            Şu an <b>${report.openCount}</b> adet açık sinyal izleniyor. Zaman ilerledikçe <b>🔄 Mumlarla Doğrula</b> butonuna basarak gerçek mum sonuçlarını işleyebilir ve tüm A/B tablolarını doldurabilirsiniz.
        </div>`;

    const ca = report.committeeAudit;
    let committeeExamHtml = '';
    if (ca && ca.totalEvaluated > 0) {
        const agentRows = [...ca.byAgent.technical, ...ca.byAgent.macro, ...ca.byAgent.devil].filter(x => x.count > 0);
        const vetoEdgeCls = ca.vetoed.netVetoEdgeR >= 0 ? 'text-emerald-300' : 'text-rose-300';
        const briefStatus = ca.closedCount >= 15
            ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono text-[9.5px] font-bold">✓ Hakem Hafızası Aktif (${ca.closedCount})</span>`
            : `<span class="px-1.5 py-0.5 rounded bg-card text-slate-400 border border-borderc font-mono text-[9.5px]">Hafıza için ${ca.closedCount}/15 kapalı kayıt</span>`;
        committeeExamHtml = `
            <div class="rounded-xl bg-appbg/85 border border-purple-500/35 overflow-hidden">
                <div class="px-3 py-2 bg-purple-500/10 border-b border-purple-500/25 flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-bold text-purple-200 text-[11px]">🧠 4 Ajanlı Yatırım Kurulu &amp; Veto Sınavı (Meta-Denetmen)</span>
                    ${briefStatus}
                </div>
                <div class="p-3 space-y-2.5">
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[10.5px] tabular-nums">
                        <div class="p-2 rounded-lg bg-emerald-500/8 border border-emerald-500/25">
                            <div class="text-[10px] text-emerald-300 font-bold">✅ Kurul GİR Kararları (${ca.entered.count} kapalı)</div>
                            <div class="mt-0.5 text-slate-200">İsabet: <b>%${ca.entered.winRate}</b> • PF: <b>${ca.entered.profitFactor}</b> • Net: <b class="${ca.entered.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${ca.entered.netR >= 0 ? '+' : ''}${ca.entered.netR}R</b></div>
                        </div>
                        <div class="p-2 rounded-lg bg-amber-500/8 border border-amber-500/25">
                            <div class="text-[10px] text-amber-200 font-bold">🛑 Kurul Veto Sınavı (${ca.vetoed.count} BEKLE/PAS GEÇ)</div>
                            <div class="mt-0.5 text-slate-200">Kurtarılan SL: <b class="text-emerald-300">${ca.vetoed.slSavedCount} (+${ca.vetoed.slSavedR}R)</b> • Kaçırılan: <b class="text-rose-300">${ca.vetoed.missedWinCount} (-${ca.vetoed.missedWinR}R)</b> → Net: <b class="${vetoEdgeCls}">${ca.vetoed.netVetoEdgeR >= 0 ? '+' : ''}${ca.vetoed.netVetoEdgeR}R</b></div>
                        </div>
                    </div>
                    ${agentRows.length ? `
                    <div class="overflow-x-auto">
                        <table class="w-full text-[10.5px]">
                            <thead class="bg-card/40 text-slate-400 font-mono text-[9.5px]">
                                <tr>
                                    <th class="py-1 px-2 text-left">Ajan / Duruş</th>
                                    <th class="py-1 px-2 text-right">Kapalı</th>
                                    <th class="py-1 px-2 text-right">İsabet</th>
                                    <th class="py-1 px-2 text-right">SL %</th>
                                    <th class="py-1 px-2 text-right">Net R</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${agentRows.map(x => `
                                    <tr class="border-t border-borderc/60">
                                        <td class="py-1 px-2 text-slate-200 font-semibold">${escHtml(x.label)}</td>
                                        <td class="py-1 px-2 text-right font-mono text-slate-300">${x.count}</td>
                                        <td class="py-1 px-2 text-right font-mono font-bold ${x.winRate >= 55 ? 'text-emerald-300' : x.winRate >= 45 ? 'text-sky-300' : 'text-rose-300'}">%${x.winRate}</td>
                                        <td class="py-1 px-2 text-right font-mono ${x.slRatePct >= 50 ? 'text-rose-300' : 'text-slate-300'}">%${x.slRatePct}</td>
                                        <td class="py-1 px-2 text-right font-mono font-bold ${x.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${x.netR >= 0 ? '+' : ''}${x.netR}R</td>
                                    </tr>`).join('')}
                            </tbody>
                        </table>
                    </div>` : `<div class="text-[10.5px] text-slate-400">Şu an <b>${ca.openCount}</b> kurul kararı açık — mumlar ilerledikçe her ajanın isabet ve SL karnesi burada otomatik dolacaktır.</div>`}
                </div>
            </div>`;
    }

    body.innerHTML = `<div class="space-y-3">${kpiHtml}${qualityStrip}${committeeExamHtml}${compTableHtml}${forecastExamHtml}${groupsHtml}</div>`;
}

// =====================================================================
// BULUT SENKRONİZASYONU (AYARLAR & GÜNLÜK KÖPRÜSÜ)
// =====================================================================
function readToolbarOptsFromDom() {
    return {
        trend: $('chkTrend') ? Boolean($('chkTrend').checked) : DEFAULT_OPTS.trend,
        candle: $('chkCandle') ? Boolean($('chkCandle').checked) : DEFAULT_OPTS.candle,
        rsiDiv: $('chkRsiDiv') ? Boolean($('chkRsiDiv').checked) : DEFAULT_OPTS.rsiDiv,
        plan: $('chkPlan') ? Boolean($('chkPlan').checked) : DEFAULT_OPTS.plan,
        mtf: $('chkMtf') ? Boolean($('chkMtf').checked) : DEFAULT_OPTS.mtf,
        mtfWalls: $('chkMtfWalls') ? Boolean($('chkMtfWalls').checked) : DEFAULT_OPTS.mtfWalls,
        ema: $('chkEma') ? Boolean($('chkEma').checked) : DEFAULT_OPTS.ema,
        pocVwap: $('chkPocVwap') ? Boolean($('chkPocVwap').checked) : DEFAULT_OPTS.pocVwap,
        bench: $('chkBench') ? Boolean($('chkBench').checked) : DEFAULT_OPTS.bench,
        impact: $('chkImpact') ? Boolean($('chkImpact').checked) : DEFAULT_OPTS.impact,
        strictTouches: $('chkStrictTouches') ? Boolean($('chkStrictTouches').checked) : DEFAULT_OPTS.strictTouches,
        forecastCone: $('chkForecastCone') ? Boolean($('chkForecastCone').checked) : DEFAULT_OPTS.forecastCone,
        supertrend: $('chkSupertrend') ? Boolean($('chkSupertrend').checked) : DEFAULT_OPTS.supertrend
    };
}

function applyToolbarOptsToDom(opts) {
    const o = { ...DEFAULT_OPTS, ...(opts || {}) };
    if ($('chkTrend')) $('chkTrend').checked = Boolean(o.trend);
    if ($('chkCandle')) $('chkCandle').checked = Boolean(o.candle);
    if ($('chkRsiDiv')) $('chkRsiDiv').checked = Boolean(o.rsiDiv);
    if ($('chkPlan')) $('chkPlan').checked = Boolean(o.plan);
    if ($('chkMtf')) $('chkMtf').checked = Boolean(o.mtf);
    if ($('chkMtfWalls')) $('chkMtfWalls').checked = Boolean(o.mtfWalls);
    if ($('chkEma')) $('chkEma').checked = Boolean(o.ema);
    if ($('chkPocVwap')) $('chkPocVwap').checked = Boolean(o.pocVwap);
    if ($('chkBench')) $('chkBench').checked = Boolean(o.bench);
    if ($('chkImpact')) $('chkImpact').checked = Boolean(o.impact);
    if ($('chkStrictTouches')) $('chkStrictTouches').checked = Boolean(o.strictTouches);
    if ($('chkForecastCone')) $('chkForecastCone').checked = Boolean(o.forecastCone);
    if ($('chkSupertrend')) $('chkSupertrend').checked = Boolean(o.supertrend);
}

function saveLocalOpts() {
    try {
        localStorage.setItem(STORAGE_OPTS_KEY, JSON.stringify({
            pivotN: state.pivotN,
            rsiPeriod: state.rsiPeriod,
            opts: readToolbarOptsFromDom()
        }));
    } catch (e) { /* localStorage erişilemez veya dolu olabilir */ }
}

function saveLocalSupertrendOpt() {
    try {
        if ($('chkSupertrend')) {
            localStorage.setItem(STORAGE_SUPERTREND_OPT_KEY, $('chkSupertrend').checked ? '1' : '0');
        }
    } catch (e) { /* localStorage erişilemez olabilir */ }
}

function loadLocalSupertrendOpt() {
    try {
        if (!$('chkSupertrend')) return;
        const saved = localStorage.getItem(STORAGE_SUPERTREND_OPT_KEY);
        $('chkSupertrend').checked = saved === null ? true : saved !== '0';
    } catch (e) { /* localStorage erişilemez olabilir */ }
}

function loadLocalOpts() {
    loadLocalSupertrendOpt();
    try {
        const raw = localStorage.getItem(STORAGE_OPTS_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
            if (Number.isFinite(Number(parsed.pivotN))) {
                state.pivotN = Math.max(3, Math.min(10, Math.round(Number(parsed.pivotN))));
                if ($('pivotSlider')) $('pivotSlider').value = state.pivotN;
                if ($('pivotValText')) $('pivotValText').textContent = state.pivotN;
            }
            if (Number.isFinite(Number(parsed.rsiPeriod))) {
                state.rsiPeriod = Math.max(5, Math.min(30, Math.round(Number(parsed.rsiPeriod))));
                if ($('rsiPeriodInput')) $('rsiPeriodInput').value = state.rsiPeriod;
            }
            if (parsed.opts) applyToolbarOptsToDom(parsed.opts);
            if (!parsed.opts || typeof parsed.opts.supertrend !== 'boolean') {
                loadLocalSupertrendOpt();
            }
        }
    } catch (e) { console.warn('[AyarOkuma]', e); }
}

function collectCurrentSettings() {
    return {
        favorites: [...state.favorites],
        workerUrl: state.workerUrl || '',
        scaleMode: state.scaleMode === 'lin' ? 'lin' : 'log',
        riskEquity: state.riskEquity,
        riskPct: state.riskPct,
        pivotN: state.pivotN,
        rsiPeriod: state.rsiPeriod,
        opts: readToolbarOptsFromDom(),
        aiProvider: state.aiProvider || 'auto',
        portfolioProfile: state.portfolioProfile || DEFAULT_PORTFOLIO_PROFILE,
        hybridExit4h: Boolean(state.hybridExit4h),
        riskSizingMode: state.riskSizingMode || 'budget',
        aiMode: state.aiMode || 'committee',
        forecastHorizon: state.forecastHorizon || 10,
        radarPrefs: {
            universe: state.radarUniverse || 'nasdaq200',
            preset: state.radarPreset || 'ready',
            dirFilter: state.radarDirFilter || (DEFAULT_LONG_ONLY ? 'bull' : 'all'),
            sortBy: state.radarSortBy || 'smart'
        },
        portfolioBtCfg: { ...(state.portfolioBtCfg || {}) }
    };
}

function collectLocalDrawingsMap() {
    const out = {};
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k || !k.startsWith(STORAGE_DRAWINGS_PREFIX)) continue;
            const sym = k.slice(STORAGE_DRAWINGS_PREFIX.length);
            if (!sym) continue;
            const raw = localStorage.getItem(k);
            const arr = raw ? JSON.parse(raw) : [];
            if (Array.isArray(arr) && arr.length) {
                out[sym] = arr;
            }
        }
    } catch (e) { console.warn('[CizimOkuma]', e); }
    return out;
}

function applyCloudAuditToApp(mergedRecords) {
    if (!Array.isArray(mergedRecords)) return;
    applyingRemoteState = true;
    try {
        state.auditRecords = mergedRecords;
        try {
            localStorage.setItem(STORAGE_AUDIT_KEY, JSON.stringify(state.auditRecords));
    } catch (e) { console.warn('[BulutOzDenetimKaydi]', e); }
        updateAuditCountBadge();
        if ($('auditModal') && !$('auditModal').classList.contains('hidden')) {
            renderAuditModal();
        }
    } finally {
        applyingRemoteState = false;
    }
    updateCloudUi();
}

function buildPatternReportTooltip(card) {
    if (!card || card.grade === 'NO_DATA') {
        return 'Henüz bu periyotta Toplu Geçmiş Testi yapılmadı. Detay için tıklayın.';
    }
    const m = card.market;
    const pfTxt = m.pf >= 9.99 ? '9.99+' : m.pf.toFixed(2);
    const netTxt = `${m.netR >= 0 ? '+' : ''}${m.netR.toFixed(1)}R`;
    const parts = [
        `${card.gradeMeta.label} (${card.patternName} • ${card.dirLabel} • ${card.tf.toUpperCase()})`,
        `Piyasa Geneli: ${m.trades} işlem | %${m.winRate} isabet | PF ${pfTxt} | Net ${netTxt}`
    ];
    if (card.symbolPattern) {
        const sp = card.symbolPattern;
        parts.push(`${card.symbol} (bu formasyon): ${sp.trades} işlem (${sp.wins}K/${sp.losses}S, ${sp.netR >= 0 ? '+' : ''}${sp.netR.toFixed(1)}R)`);
    } else if (card.symbolDirOverall || card.symbolAllOverall) {
        const so = card.symbolDirOverall || card.symbolAllOverall;
        parts.push(`${card.symbol} genel: ${so.trades} işlem (%${so.winRate} isabet, PF ${so.pf >= 9.99 ? '9.99+' : so.pf.toFixed(2)})`);
    }
    parts.push('Detaylı 2 katmanlı karne için tıklayın.');
    return parts.join('\n');
}

function openPatternReportModal(card) {
    const modal = $('patternReportModal');
    const titleEl = $('prcModalTitle');
    const subEl = $('prcModalSub');
    const bodyEl = $('prcModalBody');
    if (!modal || !bodyEl || !card) return;

    const gm = card.gradeMeta;
    const tfUpper = card.tf.toUpperCase();
    const dirCls = card.dir === 'bear' ? 'text-rose-300' : 'text-emerald-300';
    if (titleEl) titleEl.textContent = `${card.patternName} — ${card.symbol || 'Piyasa'}`;
    if (subEl) subEl.textContent = `${card.dirLabel} • ${tfUpper} • Tarihsel Gerçek Veri Karnesi`;

    const fmtDate = (ms) => {
        if (!ms) return '-';
        try {
            return new Date(ms).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        } catch (e) { return '-'; }
    };

    if (card.grade === 'NO_DATA') {
        bodyEl.innerHTML = `
            <div class="p-4 rounded-xl bg-card/80 border border-borderc text-center space-y-2">
                <div class="text-2xl">📊</div>
                <div class="text-sm font-bold text-white">Henüz ${escHtml(tfUpper)} Geçmiş Test Verisi Yok</div>
                <p class="text-[11px] text-slate-300 leading-relaxed">
                    <b>Piyasa Radarı → 📊 Toplu Geçmiş Testi</b> (ör. S&amp;P 100, Nasdaq 200 veya S&amp;P 500) çalıştırdığınızda sistem her hissenin gerçek geçmiş performansını otomatik kaydeder, <b>A / B / C / D</b> kalite notlarını hesaplar ve Firebase bulut ile tüm cihazlarınıza eşitler.
                </p>
            </div>`;
        modal.classList.remove('hidden');
        return;
    }

    const m = card.market;
    const mPf = m.pf >= 9.99 ? '9.99+' : m.pf.toFixed(2);
    const mNetCls = m.netR >= 0 ? 'text-emerald-300' : 'text-rose-300';
    const reliableNote = m.trades < card.minGradeTrades
        ? `<div class="mt-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-200">⏳ Bu formasyon+yön kombinasyonunda henüz <b>${m.trades}</b> geçmiş işlem var (güvenilir A/B/C/D notu için en az <b>${card.minGradeTrades}</b> işlem gerekir). Daha geniş evren (ör. S&amp;P 500) test ettikçe not otomatik oluşur.</div>`
        : '';

    let symHtml = '';
    if (!card.symbolTested) {
        symHtml = `
            <div class="p-3 rounded-xl bg-appbg/70 border border-borderc/80 text-[11px] text-slate-400">
                <b class="text-slate-200">${escHtml(card.symbol)}</b> hissesi henüz ${escHtml(tfUpper)} toplu geçmiş testinde taranmamış. Test edildikçe bu hissenin kendi kırılım karakteri burada görünecektir.
            </div>`;
    } else {
        const sp = card.symbolPattern;
        const so = card.symbolDirOverall || card.symbolAllOverall;
        const spLine = sp
            ? `<div class="flex items-center justify-between gap-2 py-1.5 border-b border-borderc/60">
                    <span class="text-slate-300">Bu formasyon (<b>${escHtml(card.patternName)}</b> • <span class="${dirCls}">${escHtml(card.dirLabel)}</span>)</span>
                    <span class="font-mono font-semibold text-white tabular-nums">${sp.trades} işlem (${sp.wins}K/${sp.losses}S) • <span class="${sp.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${sp.netR >= 0 ? '+' : ''}${sp.netR.toFixed(1)}R</span></span>
               </div>
               ${sp.trades < 5 ? '<div class="text-[10px] text-slate-400 pt-1">ℹ️ Tek hissede örneklem az olduğu için bu satır bilgi amaçlıdır; ana A/B/C/D notu piyasa genelinden hesaplanır.</div>' : ''}`
            : `<div class="py-1.5 border-b border-borderc/60 text-slate-400">Bu hissede son 3 yılda bu formasyon (<span class="text-slate-200">${escHtml(card.patternName)} • ${escHtml(card.dirLabel)}</span>) kapanmış kırılım üretmemiş.</div>`;

        const soLine = so
            ? `<div class="pt-2 flex items-center justify-between gap-2 flex-wrap">
                    <div>
                        <div class="text-[11px] text-slate-300 font-semibold">${escHtml(card.symbol)} Tüm Kırılımlar (${escHtml(tfUpper)})</div>
                        <div class="text-[10px] font-mono text-slate-400 mt-0.5">${so.trades} işlem • %${so.winRate} isabet • PF ${so.pf >= 9.99 ? '9.99+' : so.pf.toFixed(2)} • Net <span class="${so.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${so.netR >= 0 ? '+' : ''}${so.netR.toFixed(1)}R</span></div>
                    </div>
                    <span class="px-2 py-0.5 rounded-md bg-card border border-borderc text-[10px] font-bold ${card.symbolCharacter.cls}">${escHtml(card.symbolCharacter.label)}</span>
               </div>`
            : `<div class="pt-2 text-[11px] text-slate-400">Bu hissede son 3 yılda kapanmış formasyon kırılımı bulunamadı.</div>`;

        symHtml = `
            <div class="p-3 rounded-xl bg-appbg/70 border border-borderc/80 space-y-1">
                <div class="flex items-center justify-between gap-2 mb-1">
                    <span class="text-[11px] font-bold text-white uppercase tracking-wider">🏢 Bu Hisse Özelinde (${escHtml(card.symbol)})</span>
                    <span class="text-[10px] font-mono text-slate-400">${fmtDate(card.symbolTestedAt)}</span>
                </div>
                ${spLine}
                ${soLine}
            </div>`;
    }

    bodyEl.innerHTML = `
        <div class="p-3 rounded-xl bg-card border border-borderc flex items-center justify-between gap-3">
            <div class="min-w-0">
                <div class="text-[10px] font-mono text-slate-400 uppercase">Ana Tarihsel Not (Piyasa Geneli • ${escHtml(tfUpper)})</div>
                <div class="text-sm font-bold text-white mt-0.5">${escHtml(card.patternName)} <span class="${dirCls} text-xs">(${escHtml(card.dirLabel)})</span></div>
                <div class="text-[11px] text-slate-300 mt-1">${escHtml(gm.desc)}</div>
            </div>
            <span class="shrink-0 px-3 py-1.5 rounded-xl border font-mono text-xs font-extrabold ${gm.pillCls}">${escHtml(gm.label)}</span>
        </div>

        <div class="p-3 rounded-xl bg-appbg/70 border border-borderc/80">
            <div class="flex items-center justify-between gap-2 mb-2">
                <span class="text-[11px] font-bold text-sky-300 uppercase tracking-wider">🌍 Piyasa Geneli (${card.testedSymbolCount} Test Edilmiş Hisse)</span>
                <span class="text-[10px] font-mono text-slate-400">${card.matchedSymbols} hissede görüldü</span>
            </div>
            <div class="grid grid-cols-4 gap-1.5 font-mono tabular-nums text-center">
                <div class="p-2 rounded-lg bg-card border border-borderc/70">
                    <div class="text-[10px] font-sans text-slate-400">İşlem</div>
                    <div class="text-sm font-bold text-white mt-0.5">${m.trades}</div>
                </div>
                <div class="p-2 rounded-lg bg-card border border-borderc/70">
                    <div class="text-[10px] font-sans text-slate-400">İsabet</div>
                    <div class="text-sm font-bold text-sky-300 mt-0.5">%${m.winRate}</div>
                </div>
                <div class="p-2 rounded-lg bg-card border border-borderc/70">
                    <div class="text-[10px] font-sans text-slate-400">PF</div>
                    <div class="text-sm font-bold ${m.pf >= 1.25 ? 'text-emerald-300' : m.pf >= 0.95 ? 'text-amber-300' : 'text-rose-300'} mt-0.5">${mPf}</div>
                </div>
                <div class="p-2 rounded-lg bg-card border border-borderc/70">
                    <div class="text-[10px] font-sans text-slate-400">Net R</div>
                    <div class="text-sm font-bold ${mNetCls} mt-0.5">${m.netR >= 0 ? '+' : ''}${m.netR.toFixed(1)}R</div>
                </div>
            </div>
            ${reliableNote}
        </div>

        ${symHtml}

        <div class="text-[10px] text-slate-400 flex items-center justify-between gap-2 pt-1 border-t border-borderc/60 flex-wrap">
            <span>Supertrend (10,3) Koşucu R bazlı • 4 Ajanlı Kurul kararında aktiftir</span>
            <span class="font-mono">Güncelleme: ${fmtDate(card.tfUpdatedAt)}</span>
        </div>`;

    modal.classList.remove('hidden');
}

function closePatternReportModal() {
    if ($('patternReportModal')) $('patternReportModal').classList.add('hidden');
}

function applyCloudPatternReportToApp(mergedStore) {
    if (!mergedStore || typeof mergedStore !== 'object') return;
    applyingRemoteState = true;
    try {
        state.patternReportStore = savePatternReportStore(mergedStore);
        if (state.analysis) updateUI();
        if (state.radarViewMode === 'live' && state.radarResults && state.radarResults.length) {
            renderRadarResults();
        }
    } finally {
        applyingRemoteState = false;
    }
}

function applyCloudDrawingsToApp(drawingsMap) {
    if (!drawingsMap || typeof drawingsMap !== 'object') return;
    applyingRemoteState = true;
    try {
        const incomingKeys = new Set();
        for (const [sym, arr] of Object.entries(drawingsMap)) {
            if (!sym || !Array.isArray(arr)) continue;
            const cleanSym = String(sym).toUpperCase().trim();
            const storageKey = `${STORAGE_DRAWINGS_PREFIX}${cleanSym}`;
            incomingKeys.add(storageKey);
            try {
                if (arr.length) localStorage.setItem(storageKey, JSON.stringify(arr));
                else localStorage.removeItem(storageKey);
        } catch (e) { console.warn('[BulutCizimKaydi]', sym, e); }
        }
        // Bulutta temizlenmiş sembollerin eski yerel çizimlerini senkronize et
        const toRemove = [];
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(STORAGE_DRAWINGS_PREFIX) && !incomingKeys.has(k)) {
                    toRemove.push(k);
                }
            }
            for (const k of toRemove) localStorage.removeItem(k);
    } catch (e) { console.warn('[BulutCizimTemizleme]', e); }
        if (state.drawings && state.symbol) {
            state.drawings.setSymbol(state.symbol);
        }
    } finally {
        applyingRemoteState = false;
    }
    updateCloudUi();
}

function triggerSettingsCloudSync() {
    if (applyingRemoteState) return;
    scheduleSettingsSync(collectCurrentSettings());
    updateCloudUi();
}

function applyCloudSettingsToApp(cloudData) {
    if (!cloudData || typeof cloudData !== 'object') return;
    applyingRemoteState = true;
    try {
        if (Array.isArray(cloudData.favorites)) {
            state.favorites = [...cloudData.favorites];
            try { localStorage.setItem(STORAGE_FAV_KEY, JSON.stringify(state.favorites)); } catch (e) { /* localStorage erişilemez olabilir */ }
            renderFavoritesBar();
            updateCurFavButtons();
            renderFavModalList();
        }
        if (typeof cloudData.workerUrl === 'string') {
            const remoteW = cloudData.workerUrl.trim().replace(/\/+$/, '');
            state.workerUrl = remoteW || DEFAULT_WORKER_URL;
            try {
                if (remoteW) localStorage.setItem(STORAGE_WORKER_KEY, remoteW);
                else localStorage.removeItem(STORAGE_WORKER_KEY);
    } catch (e) { /* localStorage erişilemez olabilir */ }
            updateWorkerUi();
        }
        if (Number.isFinite(Number(cloudData.riskEquity)) && Number(cloudData.riskEquity) > 0) {
            state.riskEquity = Number(cloudData.riskEquity);
            if ($('riskEquityInput')) $('riskEquityInput').value = state.riskEquity;
        }
        if (Number.isFinite(Number(cloudData.riskPct)) && Number(cloudData.riskPct) > 0) {
            state.riskPct = Number(cloudData.riskPct);
            if ($('riskPctInput')) $('riskPctInput').value = state.riskPct;
        }
        if (cloudData.riskSizingMode !== undefined && cloudData.riskSizingMode !== null) {
            state.riskSizingMode = sanitizeRiskSizingMode(cloudData.riskSizingMode);
        }
        try {
            localStorage.setItem(STORAGE_RISK_KEY, JSON.stringify({ equity: state.riskEquity, riskPct: state.riskPct, mode: state.riskSizingMode }));
        } catch (e) { /* localStorage erişilemez olabilir */ }
        updateRiskSizingUI();

        if (cloudData.portfolioProfile !== undefined && cloudData.portfolioProfile !== null) {
            state.portfolioProfile = sanitizePortfolioProfile(cloudData.portfolioProfile);
            if ($('portfolioProfileSelect')) $('portfolioProfileSelect').value = state.portfolioProfile;
        }
        if (typeof cloudData.hybridExit4h === 'boolean') {
            state.hybridExit4h = sanitizeHybridExit4h(cloudData.hybridExit4h);
            if ($('hybridExit4hToggle')) $('hybridExit4hToggle').checked = state.hybridExit4h;
        }

        if (Number.isFinite(Number(cloudData.pivotN))) {
            state.pivotN = Math.max(3, Math.min(10, Math.round(Number(cloudData.pivotN))));
            if ($('pivotSlider')) $('pivotSlider').value = state.pivotN;
            if ($('pivotValText')) $('pivotValText').textContent = state.pivotN;
        }
        if (Number.isFinite(Number(cloudData.rsiPeriod))) {
            state.rsiPeriod = Math.max(5, Math.min(30, Math.round(Number(cloudData.rsiPeriod))));
            if ($('rsiPeriodInput')) $('rsiPeriodInput').value = state.rsiPeriod;
        }
        if (cloudData.opts) {
            applyToolbarOptsToDom(cloudData.opts);
            saveLocalSupertrendOpt();
        }
        if (typeof cloudData.aiProvider === 'string' && ['auto', 'gemini', 'openai'].includes(cloudData.aiProvider)) {
            state.aiProvider = cloudData.aiProvider;
            try { localStorage.setItem(STORAGE_AI_PROVIDER_KEY, state.aiProvider); } catch (e) { /* localStorage erişilemez olabilir */ }
            renderAiAnalystCard();
        }
        if (cloudData.aiMode !== undefined && cloudData.aiMode !== null) {
            state.aiMode = sanitizeAiMode(cloudData.aiMode);
            renderAiAnalystCard();
        }
        if (cloudData.forecastHorizon !== undefined && cloudData.forecastHorizon !== null) {
            state.forecastHorizon = sanitizeForecastHorizon(cloudData.forecastHorizon);
            renderForecastCard();
        }
        if (cloudData.radarPrefs && typeof cloudData.radarPrefs === 'object') {
            const rp = sanitizeRadarPrefs(cloudData.radarPrefs);
            const resolvedU = getRadarUniverse(rp.universe);
            state.radarUniverse = resolvedU ? resolvedU.id : 'nasdaq200';
            if (state.radarLastByCat && resolvedU && resolvedU.category) {
                state.radarLastByCat[resolvedU.category] = resolvedU.id;
            }
            state.radarPreset = rp.preset;
            state.radarDirFilter = rp.dirFilter;
            state.radarSortBy = rp.sortBy;
            if (rp.preset === 'all') {
                if ($('radarFilterHighOnly')) $('radarFilterHighOnly').checked = false;
                if ($('radarFilterFreshOnly')) $('radarFilterFreshOnly').checked = false;
            } else if (rp.preset === 'ready' || rp.preset === 'double') {
                if ($('radarFilterHighOnly')) $('radarFilterHighOnly').checked = true;
                if ($('radarFilterFreshOnly')) $('radarFilterFreshOnly').checked = true;
            }
            if ($('radarSortSelect')) $('radarSortSelect').value = state.radarSortBy;
            updateRadarUniverseTabsUI();
            if (state.radarViewMode === 'live' && state.radarResults && state.radarResults.length) {
                renderRadarResults();
            }
        }
        if (cloudData.portfolioBtCfg && typeof cloudData.portfolioBtCfg === 'object') {
            state.portfolioBtCfg = sanitizePortfolioBtCfg(cloudData.portfolioBtCfg);
            if (state.batchBtEntries && state.batchBtEntries.length) {
                renderBatchBacktestReport();
            }
        }
        saveLocalOpts();

        const nextScale = cloudData.scaleMode === 'lin' ? 'lin' : 'log';
        if (nextScale !== state.scaleMode) {
            setScaleMode(nextScale, true);
        }
    } finally {
        applyingRemoteState = false;
    }

    updateCloudUi();
    if (state.bars.length) runAnalysis();
}

function applyCloudJournalToApp(mergedJournal) {
    if (!Array.isArray(mergedJournal)) return;
    applyingRemoteState = true;
    try {
        const activeIds = new Set();
        state.journal = mergedJournal.map(item => {
            if (item && item.id) activeIds.add(String(item.id));
            if (item && item.snapshot) {
                state.journalSnapshots[item.id] = item.snapshot;
                const copy = { ...item };
                delete copy.snapshot;
                return copy;
            }
            return item;
        });
        for (const k of Object.keys(state.journalSnapshots || {})) {
            if (!activeIds.has(String(k))) delete state.journalSnapshots[k];
        }
        saveJournal();
        if ($('journalModal') && !$('journalModal').classList.contains('hidden')) {
            renderJournalModal();
        }
    } finally {
        applyingRemoteState = false;
    }
    updateCloudUi();
}

function updateCloudUi() {
    const dot = $('cloudStatusDot');
    const txt = $('cloudStatusText');
    const btn = $('openCloudBtn');
    const signedOutView = $('cloudSignedOutView');
    const signedInView = $('cloudSignedInView');
    const userNameEl = $('cloudUserName');
    const userEmailEl = $('cloudUserEmail');
    const modalBadge = $('cloudModalBadge');
    const favCountEl = $('cloudFavCountVal');
    const jCountEl = $('cloudJournalCountVal');
    const audCountEl = $('cloudAuditCountVal');
    const drawCountEl = $('cloudDrawCountVal');
    const rulesNotice = $('cloudRulesNotice');
    const detailNote = $('cloudDetailNote');
    const journalSt = $('journalStatusText');

    const st = cloudUiState.status;
    const u = cloudUiState.user;

    if (dot && txt) {
        if (st === 'synced') {
            dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
            txt.textContent = 'Bulut Aktif';
            if (btn) btn.title = `Bulut senkron aktif: ${u ? u.email : ''}`;
        } else if (st === 'syncing' || st === 'signing_in') {
            dot.className = 'w-2 h-2 rounded-full bg-sky-400 animate-pulse';
            txt.textContent = st === 'signing_in' ? 'Giriş...' : 'Eşitleniyor...';
        } else if (st === 'error' || st === 'unauthorized') {
            dot.className = 'w-2 h-2 rounded-full bg-rose-400';
            txt.textContent = 'Bulut Hata';
        } else {
            dot.className = 'w-2 h-2 rounded-full bg-slate-400';
            txt.textContent = 'Bulut Giriş';
            if (btn) btn.title = 'Google ile bulut senkronizasyonu (Sinyal Günlüğü, Öz-Denetim, Çizimler, Favoriler & Ayarlar)';
        }
    }

    if (signedOutView && signedInView) {
        const loggedIn = Boolean(u && (st === 'synced' || st === 'syncing'));
        signedOutView.classList.toggle('hidden', loggedIn);
        signedInView.classList.toggle('hidden', !loggedIn);
        if (loggedIn && u) {
            if (userNameEl) userNameEl.textContent = u.displayName || 'Google Hesabı';
            if (userEmailEl) userEmailEl.textContent = u.email || '';
            if (modalBadge) {
                modalBadge.textContent = st === 'syncing' ? 'Eşitleniyor...' : 'Senkron Aktif';
                modalBadge.className = `shrink-0 text-[10px] font-mono font-bold px-2 py-1 rounded-lg border ${
                    st === 'syncing'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                }`;
            }
            if (favCountEl) favCountEl.textContent = String(state.favorites.length);
            if (jCountEl) {
                const cloudCnt = Number.isFinite(cloudUiState.cloudJournalCount) ? cloudUiState.cloudJournalCount : null;
                jCountEl.textContent = (cloudCnt !== null && cloudCnt !== state.journal.length)
                    ? `${state.journal.length} (Bulut: ${cloudCnt})`
                    : String(state.journal.length);
            }
            if (audCountEl) audCountEl.textContent = String(state.auditRecords.filter(r => r && !r.isShadow).length);
            if (drawCountEl) drawCountEl.textContent = String(Object.keys(collectLocalDrawingsMap()).length);
            if (rulesNotice) rulesNotice.classList.toggle('hidden', !cloudUiState.needsRulesUpgrade);
            const errBox = $('cloudLastErrorBox');
            if (errBox) {
                const errTxt = cloudUiState.lastSyncError || '';
                errBox.textContent = errTxt ? `⚠ Son Bulut Uyarısı: ${errTxt}` : '';
                errBox.classList.toggle('hidden', !errTxt);
            }
            if (detailNote && cloudUiState.detail) {
                detailNote.textContent = `${cloudUiState.detail} • Değişiklikler diğer açık cihazlarınıza otomatik yansır.`;
            }
        }
    }

    if (journalSt && !journalSt.textContent.includes('canlı fiyatla güncellendi')) {
        journalSt.textContent = st === 'synced'
            ? 'Bulut senkron aktif (Google)'
            : 'Yerel kayıt (localStorage)';
    }
}

function bindEvents() {
    $('scanBtn').addEventListener('click', () => loadSymbol($('symbolInput').value, state.timeframe));
    $('sourceSelect').addEventListener('change', e => {
        state.sourceMode = e.target.value;
        loadSymbol(state.symbol, state.timeframe);
    });
    $('liveSourceBadge').addEventListener('click', () => silentRefresh());
    $('fitChartsBtn').addEventListener('click', () => { if (state.charts) state.charts.fitAll(); });
    $('retryLoadBtn').addEventListener('click', () => loadSymbol(state.symbol, state.timeframe));
    $('errWorkerBtn').addEventListener('click', () => $('workerModal').classList.remove('hidden'));
    $('errCsvBtn').addEventListener('click', () => $('csvFileInput').click());

    // Zaman dilimi butonları
    document.querySelectorAll('.tf-btn').forEach(btn => {
        btn.addEventListener('click', () => loadSymbol(state.symbol, btn.dataset.tf));
    });

    // Ölçek & Mod
    $('scaleLogBtn').addEventListener('click', () => setScaleMode('log'));
    $('scaleLinBtn').addEventListener('click', () => setScaleMode('lin'));
    $('modeAutoBtn').addEventListener('click', () => setMode('auto'));
    $('modeManualBtn').addEventListener('click', () => setMode('manual'));
    $('undoManualBtn').addEventListener('click', () => {
        state.manualPoints.pop();
        updateManualBanner();
        runAnalysis();
    });
    $('clearManualBtn').addEventListener('click', () => {
        state.manualPoints = [];
        updateManualBanner();
        runAnalysis();
    });

    // Arama & Autocomplete
    const symInp = $('symbolInput');
    symInp.addEventListener('input', e => triggerAutocomplete(e.target.value));
    symInp.addEventListener('focus', e => triggerAutocomplete(e.target.value));
    symInp.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (state.acIndex >= 0 && state.acItems[state.acIndex]) {
                loadSymbol(state.acItems[state.acIndex].symbol, state.timeframe);
            } else {
                loadSymbol(symInp.value, state.timeframe);
            }
        } else if (e.key === 'ArrowDown' && state.acItems.length) {
            e.preventDefault();
            state.acIndex = (state.acIndex + 1) % state.acItems.length;
            highlightAcRow();
        } else if (e.key === 'ArrowUp' && state.acItems.length) {
            e.preventDefault();
            state.acIndex = (state.acIndex - 1 + state.acItems.length) % state.acItems.length;
            highlightAcRow();
        } else if (e.key === 'Escape') {
            $('acDropdown').classList.add('hidden');
        }
    });

    $('acList').addEventListener('click', e => {
        const favBtn = e.target.closest('[data-ac-fav]');
        if (favBtn) {
            e.stopPropagation();
            toggleFavorite(favBtn.dataset.acFav);
            renderAc(state.acItems, '');
            return;
        }
        const row = e.target.closest('[data-ac-idx]');
        if (row) {
            const it = state.acItems[Number(row.dataset.acIdx)];
            if (it) loadSymbol(it.symbol, state.timeframe);
        }
    });

    document.addEventListener('click', e => {
        if (!e.target.closest('#acDropdown') && e.target !== symInp) {
            $('acDropdown').classList.add('hidden');
        }
    });

    // Favoriler
    $('favoritesBarList').addEventListener('click', e => {
        const btn = e.target.closest('[data-fav-sym]');
        if (btn) loadSymbol(btn.dataset.favSym, state.timeframe);
    });
    $('toggleCurFavBtn').addEventListener('click', () => toggleFavorite(state.symbol));
    $('hudFavStarBtn').addEventListener('click', () => toggleFavorite(state.symbol));
    $('openFavModalBtn').addEventListener('click', () => {
        renderFavModalList();
        $('favModal').classList.remove('hidden');
    });
    $('closeFavModalBtn').addEventListener('click', () => $('favModal').classList.add('hidden'));
    $('favModalAddBtn').addEventListener('click', () => {
        const v = $('favModalAddInput').value.toUpperCase().trim();
        if (!v) return;
        if (!isFav(v)) {
            state.favorites.push(v);
            saveFavorites();
        }
        $('favModalAddInput').value = '';
    });
    $('favModalListContainer').addEventListener('click', e => {
        const openBtn = e.target.closest('[data-fav-open]');
        if (openBtn) {
            $('favModal').classList.add('hidden');
            loadSymbol(openBtn.dataset.favOpen, state.timeframe);
            return;
        }
        const delBtn = e.target.closest('[data-fav-del]');
        if (delBtn) {
            toggleFavorite(delBtn.dataset.favDel);
            return;
        }
        const upBtn = e.target.closest('[data-fav-up]');
        if (upBtn) {
            const i = Number(upBtn.dataset.favUp);
            if (i > 0) {
                [state.favorites[i - 1], state.favorites[i]] = [state.favorites[i], state.favorites[i - 1]];
                saveFavorites();
            }
            return;
        }
        const dnBtn = e.target.closest('[data-fav-down]');
        if (dnBtn) {
            const i = Number(dnBtn.dataset.favDown);
            if (i < state.favorites.length - 1) {
                [state.favorites[i + 1], state.favorites[i]] = [state.favorites[i], state.favorites[i + 1]];
                saveFavorites();
            }
        }
    });
    $('copyFavShareLinkBtn').addEventListener('click', () => {
        const u = new URL(window.location.href);
        if (state.workerUrl) u.searchParams.set('worker', state.workerUrl);
        u.searchParams.set('fav', state.favorites.join(','));
        copyText(u.toString());
    });
    $('resetDefaultFavBtn').addEventListener('click', () => {
        state.favorites = [...DEFAULT_FAVORITES];
        saveFavorites();
        showToast('Favoriler varsayılana sıfırlandı.');
    });

    // Piyasa & Favori Sinyal Radarı (sadece 🔍 Tara butonuna basılınca seçili piyasayı tarar)
    function selectRadarUniverseOnly(nextId) {
        const u = getRadarUniverse(nextId);
        stopRadarScan(true);
        state.radarUniverse = u.id;
        state.radarViewMode = 'live';
        state.radarResults = [];
        state.radarAgentResult = null;
        if (state.radarLastByCat && u.category) {
            state.radarLastByCat[u.category] = u.id;
        }
        updateRadarUniverseTabsUI();
        if ($('radarProgressBar')) $('radarProgressBar').style.width = '0%';
        const count = getRadarUniverseSymbols(u.id, state.favorites).length;
        if ($('radarProgressText')) {
            $('radarProgressText').textContent = `${u.shortLabel} (${count} sembol) seçildi — başlatmak için "🔍 Tara" butonuna basın.`;
        }
        triggerSettingsCloudSync();
        renderRadarResults();
    }

    $('openRadarBtn').addEventListener('click', () => {
        $('radarTfBadge').textContent = state.timeframe.toUpperCase();
        updateRadarUniverseTabsUI();
        $('radarModal').classList.remove('hidden');
        syncRadarAutoScan();
        if (!state.radarScanning) {
            if (state.radarResults.length === 0 && $('radarProgressText')) {
                const u = getRadarUniverse(state.radarUniverse);
                const count = getRadarUniverseSymbols(u.id, state.favorites).length;
                $('radarProgressText').textContent = `${u.shortLabel} (${count} sembol) seçili — kategori/piyasa seçip "🔍 Tara" butonuna basın.`;
            }
            if (state.radarViewMode === 'live') renderRadarResults();
        }
    });
    $('closeRadarBtn').addEventListener('click', () => {
        stopRadarScan(true);
        stopRadarAutoScan();
        $('radarModal').classList.add('hidden');
    });
    if ($('radarCategoryTabs')) {
        $('radarCategoryTabs').addEventListener('click', e => {
            const btn = e.target.closest('[data-radar-cat]');
            if (!btn) return;
            const cat = btn.dataset.radarCat;
            if (!cat) return;
            const catList = getRadarUniversesByCategory(cat);
            if (!catList.length) return;
            const preferred = state.radarLastByCat && state.radarLastByCat[cat];
            const nextId = catList.some(x => x.id === preferred) ? preferred : catList[0].id;
            selectRadarUniverseOnly(nextId);
        });
    }
    if ($('radarUniverseTabs')) {
        $('radarUniverseTabs').addEventListener('click', e => {
            const btn = e.target.closest('[data-radar-universe]');
            if (!btn) return;
            const nextId = btn.dataset.radarUniverse;
            if (!nextId) return;
            selectRadarUniverseOnly(nextId);
        });
    }
    $('runRadarScanBtn').addEventListener('click', () => {
        if (!state.radarScanning) runMarketRadar(state.radarUniverse);
    });
    if ($('runBatchBacktestBtn')) {
        $('runBatchBacktestBtn').addEventListener('click', () => {
            if (!state.radarScanning) runBatchBacktestRadar(state.radarUniverse);
        });
    }
    if ($('stopRadarScanBtn')) {
        $('stopRadarScanBtn').addEventListener('click', () => {
            stopRadarScan(false);
        });
    }
    $('radarFilterHighOnly').addEventListener('change', () => {
        state.radarPreset = 'all';
        triggerSettingsCloudSync();
        if (state.radarViewMode === 'live') renderRadarResults();
    });
    if ($('radarFilterFreshOnly')) {
        $('radarFilterFreshOnly').addEventListener('change', () => {
            state.radarPreset = 'all';
            triggerSettingsCloudSync();
            if (state.radarViewMode === 'live') renderRadarResults();
        });
    }
    if ($('radarPresetTabs')) {
        $('radarPresetTabs').addEventListener('click', e => {
            const btn = e.target.closest('[data-radar-preset]');
            if (!btn) return;
            const nextPreset = btn.dataset.radarPreset;
            if (!nextPreset) return;
            state.radarPreset = nextPreset;
            if (nextPreset === 'all') {
                if ($('radarFilterHighOnly')) $('radarFilterHighOnly').checked = false;
                if ($('radarFilterFreshOnly')) $('radarFilterFreshOnly').checked = false;
            } else if (nextPreset === 'ready' || nextPreset === 'double') {
                if ($('radarFilterHighOnly')) $('radarFilterHighOnly').checked = true;
                if ($('radarFilterFreshOnly')) $('radarFilterFreshOnly').checked = true;
            }
            if (state.radarViewMode !== 'live') {
                state.radarViewMode = 'live';
                updateRadarUniverseTabsUI();
            }
            triggerSettingsCloudSync();
            renderRadarResults();
        });
    }
    if ($('radarDirFilter')) {
        $('radarDirFilter').addEventListener('click', e => {
            const btn = e.target.closest('[data-radar-dir]');
            if (!btn) return;
            state.radarDirFilter = btn.dataset.radarDir || 'all';
            triggerSettingsCloudSync();
            if (state.radarViewMode === 'live') renderRadarResults();
        });
    }
    if ($('radarSortSelect')) {
        $('radarSortSelect').addEventListener('change', e => {
            state.radarSortBy = e.target.value || 'smart';
            triggerSettingsCloudSync();
            if (state.radarViewMode === 'live') renderRadarResults();
        });
    }
    if ($('portfolioProfileSelect')) {
        $('portfolioProfileSelect').addEventListener('change', e => {
            state.portfolioProfile = e.target.value || DEFAULT_PORTFOLIO_PROFILE;
            const riskPct = getProfileRiskPctForTf(state.portfolioProfile, state.timeframe);
            if ($('riskPctInput')) {
                $('riskPctInput').value = String(riskPct);
                $('riskPctInput').dispatchEvent(new Event('input'));
            }
            triggerSettingsCloudSync();
            if (typeof showToast === 'function') {
                showToast(`Portföy profili: ${state.portfolioProfile} (${normalizeLiveTimeframe(state.timeframe).toUpperCase()} risk %${riskPct})`, 'ok');
            }
        });
    }
    if ($('hybridExit4hToggle')) {
        $('hybridExit4hToggle').addEventListener('change', e => {
            state.hybridExit4h = Boolean(e.target.checked);
            triggerSettingsCloudSync();
            if (state.timeframe === '4h' && state.bars && state.bars.length) {
                runAnalysis();
            }
        });
    }
    if ($('runRadarAgentBtn')) {
        $('runRadarAgentBtn').addEventListener('click', () => {
            launchRadarPortfolioAgent();
        });
    }
    if ($('copyRadarTopBtn')) {
        $('copyRadarTopBtn').addEventListener('click', () => {
            const topList = getCurrentRadarFilteredList().filter(x => x && !x.error).slice(0, 5);
            if (!topList.length) {
                showToast('Kopyalanacak radar fırsatı bulunamadı.', 'err');
                return;
            }
            const u = getRadarUniverse(state.radarUniverse);
            const pulse = calcRadarMarketPulse(state.radarResults);
            const prompt = buildRadarBatchChatPrompt(topList, {
                universeLabel: u ? u.label : 'Piyasa Radarı',
                timeframe: state.timeframe,
                pulse
            });
            copyText(prompt, `İlk ${topList.length} radar fırsatı sohbete kopyalandı! Gemini/ChatGPT'ye yapıştırabilirsiniz.`);
        });
    }
    if ($('radarAutoScan')) $('radarAutoScan').addEventListener('change', syncRadarAutoScan);
    if ($('testRadarAlarmBtn')) {
        $('testRadarAlarmBtn').addEventListener('click', () => {
            playRadarChime();
            showToast('🔔 Radar alarm sesi aktif.');
        });
    }
    $('radarResultsContainer').addEventListener('click', e => {
        const pbtRegimeBtn = e.target.closest('[data-pbt-regime]');
        if (pbtRegimeBtn) {
            const mode = pbtRegimeBtn.dataset.pbtRegime;
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), regimeGate: (mode === 'flexible' || mode === 'strict' || mode === 'ema50') ? mode : 'off' };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtVolBtn = e.target.closest('[data-pbt-vol]');
        if (pbtVolBtn) {
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), minVolRatio: Number(pbtVolBtn.dataset.pbtVol) || 0 };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtVixBtn = e.target.closest('[data-pbt-vix]');
        if (pbtVixBtn) {
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), vixMax: Number(pbtVixBtn.dataset.pbtVix) || 0 };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtDirBtn = e.target.closest('[data-pbt-dir]');
        if (pbtDirBtn) {
            const d = pbtDirBtn.dataset.pbtDir;
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), dirFilter: (d === 'bull' || d === 'bear') ? d : 'all' };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtQualBtn = e.target.closest('[data-pbt-qual]');
        if (pbtQualBtn) {
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), minQuality: Number(pbtQualBtn.dataset.pbtQual) || 0 };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtExitBtn = e.target.closest('[data-pbt-exit]');
        if (pbtExitBtn) {
            const em = pbtExitBtn.dataset.pbtExit;
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), exitMode: em === 'fixed' ? 'fixed' : em === 'hybrid_c5' ? 'hybrid_c5' : 'runner' };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtCapBtn = e.target.closest('[data-pbt-cap]');
        if (pbtCapBtn) {
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), maxConcurrent: Number(pbtCapBtn.dataset.pbtCap) || 0 };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtSecBtn = e.target.closest('[data-pbt-sec]');
        if (pbtSecBtn) {
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), maxPerSector: Number(pbtSecBtn.dataset.pbtSec) || 0 };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtRiskBtn = e.target.closest('[data-pbt-risk]');
        if (pbtRiskBtn) {
            state.portfolioBtCfg = { ...(state.portfolioBtCfg || {}), riskPct: Number(pbtRiskBtn.dataset.pbtRisk) || 1.0 };
            triggerSettingsCloudSync();
            renderBatchBacktestReport();
            return;
        }
        const pbtCopyBtn = e.target.closest('[data-pbt-copy]');
        if (pbtCopyBtn) {
            const u = getRadarUniverse(state.radarUniverse);
            const cfg = {
                ...(state.portfolioBtCfg || {}),
                benchmarkTimelines: state.batchBtBenchTimelines || {},
                vixTimeline: state.batchBtVixTimeline || []
            };
            const sim = simulatePortfolioWalkForward(state.batchBtEntries, cfg);
            const hasShield = (cfg.regimeGate && cfg.regimeGate !== 'off' && Object.keys(cfg.benchmarkTimelines).length > 0) || (cfg.vixMax > 0 && cfg.vixTimeline.length > 0);
            const baselineSim = hasShield
                ? simulatePortfolioWalkForward(state.batchBtEntries, { ...cfg, regimeGate: 'off', vixMax: 0 })
                : null;
            const md = formatPortfolioReportMarkdown(sim, { universeLabel: u.label, timeframe: state.timeframe, baselineSim });
            copyText(md, 'Gerçek veri Portföy, Rejim/VIX Kalkanı & Walk-Forward raporu panoya kopyalandı!');
            return;
        }
        const copyAgentBtn = e.target.closest('[data-radar-agent-copy]');
        if (copyAgentBtn) {
            const txt = state.radarAgentResult && state.radarAgentResult.chatExportText;
            if (txt) {
                copyText(txt, 'Ajan araştırması (haber + bilanço + teknik + korelasyon) kopyalandı! Gemini/ChatGPT\'ye yapıştırabilirsiniz.');
            }
            return;
        }
        const modeBtn = e.target.closest('[data-radar-mode="live"]');
        if (modeBtn) {
            stopRadarScan(true);
            state.radarViewMode = 'live';
            updateRadarUniverseTabsUI();
            if (state.radarResults.length > 0) {
                const u = getRadarUniverse(state.radarUniverse);
                const freshCount = state.radarResults.filter(x => !x.error && x.totalScore >= RADAR_READY_MIN_SCORE && x.actionable).length;
                if ($('radarProgressText')) {
                    $('radarProgressText').textContent = `${u.shortLabel}: ${state.radarResults.length} tarandı • ${freshCount} taze fırsat (${RADAR_READY_MIN_SCORE}+)`;
                }
                renderRadarResults();
            } else {
                runMarketRadar(state.radarUniverse);
            }
            return;
        }
        const favBtn = e.target.closest('[data-radar-fav]');
        if (favBtn) {
            toggleFavorite(favBtn.dataset.radarFav);
            if (state.radarViewMode === 'live') renderRadarResults();
            return;
        }
        const prcBtn = e.target.closest('[data-prc-sym]');
        if (prcBtn) {
            e.stopPropagation();
            const card = lookupPatternReportCard(state.patternReportStore, {
                symbol: prcBtn.dataset.prcSym,
                tf: state.timeframe,
                patternName: prcBtn.dataset.prcName,
                conceptKey: prcBtn.dataset.prcKey,
                dir: prcBtn.dataset.prcDir
            });
            openPatternReportModal(card);
            return;
        }
        const btn = e.target.closest('[data-radar-open]');
        if (btn) {
            stopRadarScan(true);
            stopRadarAutoScan();
            $('radarModal').classList.add('hidden');
            loadSymbol(btn.dataset.radarOpen, state.timeframe);
        }
    });

    // Tarihsel Formasyon Karnesi (A/B/C/D) etiket tıklaması & modal kapatma
    if ($('patternHistGradeBtn')) {
        $('patternHistGradeBtn').addEventListener('click', () => {
            if (state.activePatternReportCard) openPatternReportModal(state.activePatternReportCard);
        });
    }
    if ($('closePatternReportModalBtn')) {
        $('closePatternReportModalBtn').addEventListener('click', closePatternReportModal);
    }
    if ($('patternReportModal')) {
        $('patternReportModal').addEventListener('click', e => {
            if (e.target === $('patternReportModal')) closePatternReportModal();
        });
    }
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && $('patternReportModal') && !$('patternReportModal').classList.contains('hidden')) {
            closePatternReportModal();
        }
    });

    // R-Bazlı Pozisyon Boyutu Girdileri & Akıllı Risk Önerisi Tek Tıkla Uygulama
    if ($('refreshUsRegimeBtn')) {
        $('refreshUsRegimeBtn').addEventListener('click', () => {
            loadUsTripleRegime(true);
        });
    }
    if ($('toggleSectorCompassBtn')) {
        $('toggleSectorCompassBtn').addEventListener('click', () => {
            toggleSectorCompassDrawer();
            if (state.sectorCompassOpen && (!state.sectorReport || !state.sectorReport.ready)) {
                loadUsSectorRotation(false);
            }
        });
    }
    if ($('usSectorLeadersPill')) {
        $('usSectorLeadersPill').addEventListener('click', () => {
            toggleSectorCompassDrawer();
            if (state.sectorCompassOpen && (!state.sectorReport || !state.sectorReport.ready)) {
                loadUsSectorRotation(false);
            }
        });
    }
    if ($('usSectorCompassGrid')) {
        $('usSectorCompassGrid').addEventListener('click', e => {
            const btn = e.target.closest('[data-sector-open]');
            if (!btn) return;
            const sym = btn.dataset.sectorOpen;
            if (!sym) return;
            loadSymbol(sym, state.timeframe);
            toggleSectorCompassDrawer(false);
        });
    }
    if ($('riskModeSwitcher')) {
        $('riskModeSwitcher').addEventListener('click', e => {
            const btn = e.target.closest('[data-risk-mode]');
            if (!btn) return;
            const nextMode = btn.dataset.riskMode === 'equity' ? 'equity' : 'budget';
            if (state.riskSizingMode === nextMode) return;
            state.riskSizingMode = nextMode;
            state.riskScalingApplied = null;
            saveRiskConfig();
            updateRiskSizingUI();
            renderOptionsPlannerCard();
        });
    }
    if ($('riskEquityInput')) {
        $('riskEquityInput').addEventListener('input', e => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v > 0) {
                state.riskEquity = v;
                state.riskScalingApplied = null;
                saveRiskConfig();
                updateRiskSizingUI();
                renderOptionsPlannerCard();
            }
        });
    }
    if ($('riskPctInput')) {
        $('riskPctInput').addEventListener('input', e => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v > 0) {
                state.riskPct = Math.max(0.1, Math.min(25, v));
                state.riskScalingApplied = null;
                if (state.analysis && state.bars && state.bars.length) {
                    state.analysis.adaptiveRisk = calcAdaptiveRiskSuggestion({
                        baseRiskPct: state.riskPct,
                        lastClose: state.bars[state.bars.length - 1].close,
                        lastAtr: state.analysis.lastAtr,
                        totalScore: state.analysis.totalScore,
                        mtfMod: state.analysis.mtfMod,
                        doubleConfirmed: Boolean(state.analysis.doubleConfirmed)
                    });
                }
                saveRiskConfig();
                updateRiskSizingUI();
                renderOptionsPlannerCard();
            }
        });
    }
    if ($('riskBreakevenLine')) {
        $('riskBreakevenLine').addEventListener('click', e => {
            const undoBtn = e.target.closest('[data-undo-suggested-risk]');
            if (undoBtn && state.riskScalingApplied) {
                const prev = state.riskScalingApplied;
                state.riskScalingApplied = null;
                if (prev.mode === 'budget' && Number.isFinite(prev.prevEquity) && prev.prevEquity > 0) {
                    state.riskEquity = prev.prevEquity;
                    if ($('riskEquityInput')) $('riskEquityInput').value = state.riskEquity;
                } else if (prev.mode === 'equity' && Number.isFinite(prev.prevRiskPct) && prev.prevRiskPct > 0) {
                    state.riskPct = prev.prevRiskPct;
                    if ($('riskPctInput')) $('riskPctInput').value = state.riskPct;
                }
                saveRiskConfig();
                updateRiskSizingUI();
                renderOptionsPlannerCard();
                return;
            }
            const budgetBtn = e.target.closest('[data-apply-suggested-budget]');
            if (budgetBtn) {
                const suggestedB = Number(budgetBtn.dataset.applySuggestedBudget);
                if (!Number.isFinite(suggestedB) || suggestedB <= 0) return;
                state.riskScalingApplied = { mode: 'budget', prevEquity: state.riskEquity, prevRiskPct: state.riskPct };
                state.riskEquity = Math.max(10, Math.round(suggestedB));
                if ($('riskEquityInput')) $('riskEquityInput').value = state.riskEquity;
                saveRiskConfig();
                updateRiskSizingUI();
                renderOptionsPlannerCard();
                return;
            }
            const applyBtn = e.target.closest('[data-apply-suggested-risk]');
            if (!applyBtn) return;
            const suggested = Number(applyBtn.dataset.applySuggestedRisk);
            if (!Number.isFinite(suggested) || suggested <= 0) return;
            state.riskScalingApplied = { mode: 'equity', prevEquity: state.riskEquity, prevRiskPct: state.riskPct };
            state.riskPct = Math.max(0.1, Math.min(25, suggested));
            if ($('riskPctInput')) $('riskPctInput').value = state.riskPct;
            saveRiskConfig();
            updateRiskSizingUI();
            renderOptionsPlannerCard();
        });
    }

    // Sinyal Günlüğü (Trade Journal)
    if ($('trackSignalBtn')) $('trackSignalBtn').addEventListener('click', trackActiveSignal);
    if ($('openJournalBtn')) {
        $('openJournalBtn').addEventListener('click', () => {
            state.journalViewMode = 'list';
            renderJournalModal();
            $('journalModal').classList.remove('hidden');
        });
    }
    if ($('closeJournalBtn')) {
        $('closeJournalBtn').addEventListener('click', () => {
            state.tradeCoachSeq++;
            state.tradeCoachRunning = false;
            if ($('runTradeCoachBtn')) {
                $('runTradeCoachBtn').disabled = false;
                $('runTradeCoachBtn').textContent = '🎓 Kişisel Koç Raporu';
            }
            $('journalModal').classList.add('hidden');
        });
    }
    if ($('refreshJournalBtn')) $('refreshJournalBtn').addEventListener('click', refreshJournalPrices);
    if ($('runTradeCoachBtn')) {
        $('runTradeCoachBtn').addEventListener('click', () => {
            launchTradeCoachAgent();
        });
    }
    if ($('clearClosedJournalBtn')) {
        $('clearClosedJournalBtn').addEventListener('click', () => {
            const removedIds = state.journal
                .filter(x => x.status !== 'OPEN' && x.status !== 'TP1')
                .map(x => x.id);
            state.journal = state.journal.filter(x => x.status === 'OPEN' || x.status === 'TP1');
            saveJournal();
            if (removedIds.length) syncJournalDeleteMany(removedIds);
            renderJournalModal();
            updateCloudUi();
            showToast('Kapalı işlemler günlükten temizlendi.');
        });
    }
    if ($('journalListContainer')) {
        $('journalListContainer').addEventListener('click', e => {
            const coachCopyBtn = e.target.closest('[data-coach-copy]');
            if (coachCopyBtn) {
                const txt = state.tradeCoachResult && state.tradeCoachResult.chatExportText;
                if (txt) {
                    copyText(txt, 'Kişisel İşlem Koçu verisi kopyalandı! Gemini/ChatGPT sohbetine yapıştırabilirsiniz.');
                }
                return;
            }
            const listModeBtn = e.target.closest('[data-journal-mode="list"]');
            if (listModeBtn) {
                state.tradeCoachSeq++;
                state.tradeCoachRunning = false;
                state.journalViewMode = 'list';
                if ($('runTradeCoachBtn')) {
                    $('runTradeCoachBtn').disabled = false;
                    $('runTradeCoachBtn').textContent = '🎓 Kişisel Koç Raporu';
                }
                renderJournalModal();
                return;
            }
            const openBtn = e.target.closest('[data-journal-open]');
            if (openBtn) {
                $('journalModal').classList.add('hidden');
                loadSymbol(openBtn.dataset.journalOpen, openBtn.dataset.journalTf || state.timeframe);
                return;
            }
            const delBtn = e.target.closest('[data-journal-del]');
            if (delBtn) {
                const delId = delBtn.dataset.journalDel;
                state.journal = state.journal.filter(x => x.id !== delId);
                saveJournal();
                if (delId) syncJournalDelete(delId);
                renderJournalModal();
                updateCloudUi();
            }
        });
    }

    // Sistem Öz-Denetim Ajanı
    if ($('openAuditBtn')) {
        $('openAuditBtn').addEventListener('click', () => {
            renderAuditModal();
            $('auditModal').classList.remove('hidden');
        });
    }
    if ($('closeAuditBtn')) {
        $('closeAuditBtn').addEventListener('click', () => $('auditModal').classList.add('hidden'));
    }
    if ($('verifyAuditBtn')) {
        $('verifyAuditBtn').addEventListener('click', () => verifyAllOpenAuditRecords());
    }
    if ($('runAuditAdvisorBtn')) {
        $('runAuditAdvisorBtn').addEventListener('click', () => launchAuditAdvisor());
    }
    if ($('exportAuditCsvBtn')) {
        $('exportAuditCsvBtn').addEventListener('click', () => {
            if (!state.auditRecords.length) {
                showToast('Dışa aktarılacak öz-denetim kaydı yok.', 'err');
                return;
            }
            const csv = exportAuditCsv(state.auditRecords);
            const stamp = new Date().toISOString().slice(0, 10);
            downloadTextFile(`oz-denetim-karnesi-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
            showToast('📥 Excel uyumlu CSV raporu indirildi.');
        });
    }
    if ($('exportAuditJsonBtn')) {
        $('exportAuditJsonBtn').addEventListener('click', () => {
            if (!state.auditRecords.length) {
                showToast('Yedeklenecek öz-denetim kaydı yok.', 'err');
                return;
            }
            const json = exportAuditJson(state.auditRecords);
            const stamp = new Date().toISOString().slice(0, 10);
            downloadTextFile(`oz-denetim-yedek-${stamp}.json`, json, 'application/json;charset=utf-8');
            showToast('💾 Öz-denetim yedeği indirildi.');
        });
    }
    if ($('importAuditJsonBtn') && $('auditImportInput')) {
        $('importAuditJsonBtn').addEventListener('click', () => $('auditImportInput').click());
        $('auditImportInput').addEventListener('change', e => {
            const f = e.target.files && e.target.files[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const res = importAuditJson(String(reader.result || ''), state.auditRecords);
                    state.auditRecords = res.records;
                    saveAuditRecords();
                    renderAuditModal();
                    showToast(`📂 Yedek yüklendi (${res.added} yeni kayıt eklendi, toplam ${res.total}).`);
                } catch (err) {
                    showToast((err && err.message) || 'Yedek dosyası okunamadı.', 'err');
                }
                e.target.value = '';
            };
            reader.readAsText(f);
        });
    }
    if ($('clearAuditBtn')) {
        $('clearAuditBtn').addEventListener('click', () => {
            if (!state.auditRecords.length) return;
            if (!confirm(`${state.auditRecords.length} öz-denetim kaydının tamamı silinsin mi? (Önce Yedekle ile indirebilirsiniz.)`)) return;
            state.auditRecords = [];
            state.auditAdvisorResult = null;
            saveAuditRecords();
            renderAuditModal();
            showToast('Öz-denetim defteri sıfırlandı.');
        });
    }
    if ($('auditViewTabs')) {
        $('auditViewTabs').addEventListener('click', e => {
            const btn = e.target.closest('[data-audit-tab]');
            if (!btn) return;
            state.auditTab = btn.dataset.auditTab || 'summary';
            renderAuditModal();
        });
    }
    if ($('auditModalBody')) {
        $('auditModalBody').addEventListener('click', e => {
            const copyBtn = e.target.closest('[data-audit-copy]');
            if (copyBtn) {
                const txt = state.auditAdvisorResult && state.auditAdvisorResult.chatExportText;
                if (txt) {
                    copyText(txt, 'Öz-Denetim verisi kopyalandı! Gemini/ChatGPT sohbetine yapıştırabilirsiniz.');
                }
                return;
            }
            const openBtn = e.target.closest('[data-audit-open]');
            if (openBtn) {
                $('auditModal').classList.add('hidden');
                loadSymbol(openBtn.dataset.auditOpen, openBtn.dataset.auditTf || state.timeframe);
                return;
            }
            const delBtn = e.target.closest('[data-audit-del]');
            if (delBtn) {
                const delId = delBtn.dataset.auditDel;
                state.auditRecords = state.auditRecords.filter(x => x.id !== delId);
                saveAuditRecords();
                renderAuditModal();
            }
        });
    }

    // Ana grafik altı Takibe Alınan Sinyaller kart paneli olayları
    if ($('trackedCardsRefreshBtn')) {
        $('trackedCardsRefreshBtn').addEventListener('click', refreshJournalPrices);
    }
    if ($('trackedCardsOpenModalBtn')) {
        $('trackedCardsOpenModalBtn').addEventListener('click', () => {
            renderJournalModal();
            $('journalModal').classList.remove('hidden');
        });
    }
    document.querySelectorAll('.tracked-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            state.trackedFilter = btn.dataset.trackedFilter || 'all';
            document.querySelectorAll('.tracked-filter-btn').forEach(b => {
                const active = b.dataset.trackedFilter === state.trackedFilter;
                b.className = `tracked-filter-btn px-2 py-0.5 rounded-md font-semibold transition ${
                    active ? 'bg-card text-white' : 'text-slate-400 hover:text-white'
                }`;
            });
            renderTrackedSignalCards();
        });
    });
    if ($('trackedCardsGrid')) {
        $('trackedCardsGrid').addEventListener('click', e => {
            const openBtn = e.target.closest('[data-card-open]');
            if (openBtn) {
                loadSymbol(openBtn.dataset.cardOpen, openBtn.dataset.cardTf || state.timeframe);
                const chartEl = $('priceChartContainer');
                if (chartEl) chartEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                return;
            }
            const delBtn = e.target.closest('[data-card-del]');
            if (delBtn) {
                const delId = delBtn.dataset.cardDel;
                state.journal = state.journal.filter(x => String(x.id) !== String(delId));
                saveJournal();
                if (delId) syncJournalDelete(delId);
                renderJournalModal();
                updateCloudUi();
                showToast('Sinyal takip listesinden kaldırıldı.');
                return;
            }
            const expandEl = e.target.closest('[data-card-expand]');
            if (expandEl) {
                openExpandedCardModal(expandEl.dataset.cardExpand);
            }
        });
    }

    if ($('trackedCardExpandModal')) {
        bindExpandedModalEvents($('trackedCardExpandModal'));
    }

    // Grafik Çizim Araçları Kontrolleri
    if ($('drawToolButtons')) {
        $('drawToolButtons').addEventListener('click', e => {
            const btn = e.target.closest('[data-draw-tool]');
            if (!btn || !state.drawings) return;
            state.drawings.setTool(btn.dataset.drawTool);
        });
    }
    if ($('drawColorPicker')) {
        $('drawColorPicker').addEventListener('click', e => {
            const btn = e.target.closest('[data-draw-color]');
            if (!btn || !state.drawings) return;
            state.drawings.setColor(btn.dataset.drawColor);
        });
    }
    if ($('drawMagnetBtn')) {
        $('drawMagnetBtn').addEventListener('click', () => {
            if (!state.drawings) return;
            state.drawings.setMagnet(!state.drawings.getMagnet());
        });
    }
    if ($('drawUndoBtn')) {
        $('drawUndoBtn').addEventListener('click', () => {
            if (state.drawings) state.drawings.undo();
        });
    }
    if ($('drawClearBtn')) {
        $('drawClearBtn').addEventListener('click', () => {
            if (!state.drawings) return;
            const cnt = state.drawings.getDrawings().length;
            state.drawings.clearAll();
            if (cnt > 0) showToast(`${state.symbol} üzerindeki ${cnt} çizim temizlendi.`);
        });
    }

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            if (state.expandedCardId) {
                closeExpandedCardModal();
                return;
            }
            if (state.drawings && state.drawings.getTool() !== 'cursor') {
                if (!state.drawings.cancelDraft()) {
                    state.drawings.setTool('cursor');
                }
            }
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            const tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            if (state.drawings && state.drawings.undo()) {
                e.preventDefault();
            }
        }
    });

    // CSV
    $('csvFileInput').addEventListener('change', e => {
        handleCsvUpload(e.target.files[0]);
        e.target.value = '';
    });

    // Parametreler & Checkboxlar
    $('pivotSlider').addEventListener('input', e => {
        state.pivotN = Number(e.target.value) || 5;
        $('pivotValText').textContent = state.pivotN;
        saveLocalOpts();
        triggerSettingsCloudSync();
        if (state.bars.length) runAnalysis();
    });
    $('rsiPeriodInput').addEventListener('change', e => {
        state.rsiPeriod = Math.max(5, Math.min(30, Number(e.target.value) || 14));
        e.target.value = state.rsiPeriod;
        saveLocalOpts();
        triggerSettingsCloudSync();
        if (state.bars.length) runAnalysis();
    });
    document.querySelectorAll('.chart-opt-chk').forEach(chk => {
        chk.addEventListener('change', () => {
            saveLocalOpts();
            triggerSettingsCloudSync();
            if (state.bars.length) runAnalysis();
        });
    });
    if ($('chkSupertrend')) {
        $('chkSupertrend').addEventListener('change', () => {
            saveLocalSupertrendOpt();
            saveLocalOpts();
            triggerSettingsCloudSync();
            if (state.charts && state.bars.length && state.analysis) {
                state.charts.render({
                    bars: state.bars,
                    analysis: state.analysis,
                    mtfData: state.mtfData,
                    mode: state.mode,
                    manualPoints: state.manualPoints,
                    scaleMode: state.scaleMode,
                    options: getChartOptions()
                });
            }
        });
    }
    $('chkMtf').addEventListener('change', () => {
        saveLocalOpts();
        triggerSettingsCloudSync();
        onMtfToggle();
    });
    $('chkBench').addEventListener('change', () => {
        saveLocalOpts();
        triggerSettingsCloudSync();
        onBenchToggle();
    });
    if ($('chkImpact')) {
        $('chkImpact').addEventListener('change', () => {
            saveLocalOpts();
            triggerSettingsCloudSync();
            if (state.bars.length) runAnalysis();
        });
    }
    if ($('impactTabsRow')) {
        $('impactTabsRow').addEventListener('click', e => {
            const btn = e.target.closest('[data-impact-tab]');
            if (!btn) return;
            state.impactTab = btn.dataset.impactTab || 'all';
            renderImpactCard();
        });
    }
    if ($('impactToggleDetailsBtn')) {
        $('impactToggleDetailsBtn').addEventListener('click', () => {
            state.impactExpanded = !state.impactExpanded;
            renderImpactCard();
        });
    }
    if ($('impactListContainer')) {
        $('impactListContainer').addEventListener('click', e => {
            if (e.target.closest('[data-open-worker]')) {
                updateWorkerUi();
                $('workerTestStatus').classList.add('hidden');
                $('workerModal').classList.remove('hidden');
            }
        });
    }

    // Yapay Zeka Analist & 4 Ajanlı Kurul Olayları
    if ($('runCommitteeBtn')) {
        $('runCommitteeBtn').addEventListener('click', () => {
            if (!state.aiLoading) runCommitteeAnalysis();
        });
    }
    if ($('runAiAnalysisBtn')) {
        $('runAiAnalysisBtn').addEventListener('click', () => {
            if (!state.aiLoading) runAiAnalyst(false);
        });
    }
    if ($('copyAiPromptBtn')) {
        $('copyAiPromptBtn').addEventListener('click', copyAiPromptForChat);
    }
    if ($('openAiSetupBtn')) {
        $('openAiSetupBtn').addEventListener('click', () => {
            updateWorkerUi();
            $('workerTestStatus').classList.add('hidden');
            $('workerModal').classList.remove('hidden');
        });
    }
    if ($('forecastHorizonSwitcher')) {
        $('forecastHorizonSwitcher').addEventListener('click', e => {
            const btn = e.target.closest('[data-fc-h]');
            if (!btn) return;
            const nextH = Number(btn.dataset.fcH);
            if (![5, 10, 20].includes(nextH)) return;
            state.forecastHorizon = nextH;
            triggerSettingsCloudSync();
            renderForecastCard();
            if (state.charts && state.bars.length && state.analysis) {
                state.charts.render({
                    bars: state.bars,
                    analysis: state.analysis,
                    mtfData: state.mtfData,
                    mode: state.mode,
                    manualPoints: state.manualPoints,
                    scaleMode: state.scaleMode,
                    options: getChartOptions()
                });
            }
        });
    }
    if ($('aiProviderSwitcher')) {
        $('aiProviderSwitcher').addEventListener('click', e => {
            const btn = e.target.closest('[data-ai-provider]');
            if (!btn) return;
            const next = btn.dataset.aiProvider;
            if (!['auto', 'gemini', 'openai'].includes(next)) return;
            state.aiProvider = next;
            try { localStorage.setItem(STORAGE_AI_PROVIDER_KEY, next); } catch (err) { /* localStorage erişilemez olabilir */ }
            renderAiAnalystCard();
            triggerSettingsCloudSync();
        });
    }
    if ($('aiAnalystOutput')) {
        $('aiAnalystOutput').addEventListener('click', e => {
            const applyRiskBtn = e.target.closest('[data-apply-committee-risk]');
            if (applyRiskBtn) {
                const v = Number(applyRiskBtn.dataset.applyCommitteeRisk);
                if (Number.isFinite(v) && v > 0) {
                    state.riskPct = Math.max(0.1, Math.min(25, v));
                    if ($('riskPctInput')) $('riskPctInput').value = state.riskPct;
                    saveRiskConfig();
                    updateRiskSizingUI();
                    showToast(`⚖️ Hakem risk önerisi (%${state.riskPct}) Pozisyon Boyutuna uygulandı.`, 'ok');
                }
                return;
            }
            if (e.target.closest('[data-open-worker]')) {
                updateWorkerUi();
                $('workerTestStatus').classList.add('hidden');
                $('workerModal').classList.remove('hidden');
            }
        });
    }

    // Worker Modalı
    $('openWorkerBtn').addEventListener('click', () => {
        updateWorkerUi();
        $('workerTestStatus').classList.add('hidden');
        $('workerModal').classList.remove('hidden');
    });
    $('closeWorkerBtn').addEventListener('click', () => $('workerModal').classList.add('hidden'));
    $('workerTestBtn').addEventListener('click', testWorkerConnection);
    $('saveWorkerBtn').addEventListener('click', () => {
        const v = $('workerUrlInput').value.trim().replace(/\/+$/, '');
        state.workerUrl = v || DEFAULT_WORKER_URL;
        try {
            if (v) localStorage.setItem(STORAGE_WORKER_KEY, v);
            else localStorage.removeItem(STORAGE_WORKER_KEY);
            } catch (e) { /* localStorage erişilemez olabilir */ }
        updateWorkerUi();
        triggerSettingsCloudSync();
        $('workerModal').classList.add('hidden');
        showToast('Worker adresi kaydedildi.');
    });
    $('clearWorkerBtn').addEventListener('click', () => {
        state.workerUrl = DEFAULT_WORKER_URL;
        try { localStorage.removeItem(STORAGE_WORKER_KEY); } catch (e) { /* localStorage erişilemez olabilir */ }
        updateWorkerUi();
        triggerSettingsCloudSync();
        showToast('Varsayılan Worker adresine sıfırlandı.');
    });
    $('copyWorkerCodeBtn').addEventListener('click', () => copyText(WORKER_CODE));

    // Bulut Senkronizasyon Modalı
    if ($('openCloudBtn')) {
        $('openCloudBtn').addEventListener('click', () => {
            updateCloudUi();
            $('cloudSyncModal').classList.remove('hidden');
        });
    }
    if ($('closeCloudModalBtn')) {
        $('closeCloudModalBtn').addEventListener('click', () => $('cloudSyncModal').classList.add('hidden'));
    }
    if ($('cloudSignInBtn')) {
        $('cloudSignInBtn').addEventListener('click', async () => {
            const ok = await signInWithGoogle();
            if (ok) showToast('Google hesabıyla giriş yapıldı, bulut eşitleniyor...');
        });
    }
    if ($('cloudSignOutBtn')) {
        $('cloudSignOutBtn').addEventListener('click', async () => {
            await signOutCloud();
            $('cloudSyncModal').classList.add('hidden');
            showToast('Bulut oturumu kapatıldı. Yerel modda devam ediliyor.');
        });
    }
    if ($('cloudForceSyncBtn')) {
        $('cloudForceSyncBtn').addEventListener('click', async () => {
            const ok = await forcePullSync();
            if (ok) showToast('Bulut verileri bu cihaza eşitlendi.');
        });
    }
    if ($('cloudForcePushBtn')) {
        $('cloudForcePushBtn').addEventListener('click', async () => {
            const btn = $('cloudForcePushBtn');
            btn.disabled = true;
            try {
                const res = await forcePushLocalToCloud();
                if (res && res.ok) {
                    showToast(`Buluta yazıldı ✓ (+${res.uploaded || 0} eklendi, -${res.deleted || 0} silindi • Toplam: ${res.cloudCount || 0})`, 'ok');
                } else {
                    showToast(`Buluta yazma tamamlanamadı: ${(res && res.error) || 'Bilinmeyen hata'}`, 'warn');
                }
            } finally {
                btn.disabled = false;
                updateCloudUi();
            }
        });
    }

    // Evrensel Açıklama Balonu (Hover / Klavye Odak / Mobil Dokunma — tüm etiket, rozet ve kavramlar)
    const hoverTip = $('uiHoverTooltip');
    const hoverTipTitle = $('uiHoverTooltipTitle');
    const hoverTipBody = $('uiHoverTooltipBody');
    const hoverTipHint = $('uiHoverTooltipHint');
    let activeTipEl = null;
    let touchTipTimer = null;

    const UI_DYNAMIC_LABEL_TIPS = [
        { re: /^YÜKSEK GÜVEN$/i, title: 'Yüksek Güven (75–100)', body: 'Formasyon, mum/hacim, RSI, MTF ve rejim katmanları güçlü uyum içinde. 80+ bandı tüm katmanların güçlü uyum gösterdiği elit kurulum bölgesidir.' },
        { re: /^ORTA GÜVEN/i, title: 'Orta Güven / Ek Onay', body: 'Kurulum geçerli ancak bir kalkan veya eksik teyit nedeniyle temkin gerektirir; 4 Ajanlı Kurul onayı olmadan acele etmeyin.' },
        { re: /^DÜŞÜK GÜVEN/i, title: 'Düşük Güven', body: 'Katmanlar arasında çelişki veya kırılım eksikliği var — bu seviyede işlem açmak önerilmez.' },
        { re: /Squeeze/i, title: 'Volatilite Sıkışması (Squeeze)', body: 'Fiyat dar bir banda sıkışarak yay enerjisi biriktiriyor; kırılım anında sert yönlü hareket potansiyeli artar.' },
        { re: /Retest/i, title: 'Retest Onayı', body: 'Fiyat kırılım sonrasında kırılan çizgiye geri dönüp test etti ve o seviyeyi başarıyla savundu.' },
        { re: /VCP/i, title: 'VCP (Daralan Oynaklık Tabanı)', body: 'Minervini tarzı daralan geri çekilmeler ve kuruyan hacimle kurumsal birikim tabanı oluştu.' },
        { re: /BOS|CHoCH/i, title: 'Piyasa Yapısı (BOS / CHoCH)', body: 'BOS trend devamı yapı kırılımını, CHoCH ise ana trend karakter değişimini gösterir.' },
        { re: /POC|VWAP/i, title: 'POC / VWAP Hacim Dengesi', body: 'En yoğun işlem bölgesi (POC) ve hacim ağırlıklı ortalama fiyat (VWAP) ile kurulum yönünün uyumu.' },
        { re: /OBV/i, title: 'OBV (Denge Hacmi)', body: 'Fiyat yükselirken hacmin akıllı para tarafından desteklenip desteklenmediğini ölçer.' },
        { re: /Piyasadan Güçlü|Lider/i, title: 'Göreli Güç (RS) Lideri', body: 'Bu varlık kendi ana ABD endeksinden (SPY / QQQ) daha güçlü performans gösteriyor.' },
        { re: /Piyasadan Zayıf/i, title: 'Göreli Güç (RS) Zayıf', body: 'Bu varlık kendi ana endeksinin gerisinde kalıyor; LONG işlemlerde ekstra seçici olun.' },
        { re: /Portföy Yoğunlaşması/i, title: 'Portföy Yoğunlaşması Uyarısı', body: 'Aynı sektör veya aynı yönde birden fazla açık işleminiz var; korelasyon riskini katlamamak için toplam riski sınırlayın.' },
        { re: /Güvenlik Tavanı/i, title: 'Güvenlik Tavanı Aktif', body: 'Yalın-5 güvenlik kalkanlarından biri (bilanço, düşük R:R, yüksek stop riski, ters mum vb.) skoru otomatik olarak sınırlandırdı.' },
        { re: /İlk Hedef R:R Düşük/i, title: 'İlk Hedef (TP1) R:R Düşük', body: 'TP1 mesafesi Stop-Loss riskine göre dar (<1.05x) — risk/ödül dengesi zayıf olduğu için skor tavanlandı.' },
        { re: /1\.25R/i, title: '1.25R Elit Risk Ölçeği', body: 'Çifte Onaylı veya 80+ MTF uyumlu en kaliteli kurulumlar için kanıtlanmış %1.25× temel risk önerisi.' },
        { re: /0\.65R/i, title: '0.65R Temkinli Risk Freni', body: 'Üst zaman dilimi ters veya 70–79 sınır bandı kurulumlarda kaybı sınırlamak için %65 küçültülmüş risk.' },
        { re: /0\.81R/i, title: '0.81R Temkinli Çifte Onay', body: 'Çifte Onaylı güçlü kurulum ancak üst zaman dilimi ters yönde — dengeli temkinli risk ölçeği.' },
        { re: /1\.0R/i, title: '1.0R Standart Risk', body: 'Kasanızın %1 temel riskiyle standart işlem boyutu.' },
        { re: /^GİR$/i, title: 'Kurul Kararı: GİR', body: 'Yapay zekâ değerlendirmesi teknik, makro ve risk açısından işlemin uygulanabilir olduğunu onayladı.' },
        { re: /^BEKLE$/i, title: 'Kurul Kararı: BEKLE', body: 'Kurulum henüz tam olgunlaşmadı; kapanış teyidi, retest veya daha temiz giriş beklenmeli.' },
        { re: /^PAS GEÇ$/i, title: 'Kurul Kararı: PAS GEÇ', body: 'Kritik risk, bilanço tuzağı veya zayıf kurulum nedeniyle bu işlemden uzak durulması öneriliyor.' }
    ];

    function hideHoverTip() {
        activeTipEl = null;
        if (touchTipTimer) { clearTimeout(touchTipTimer); touchTipTimer = null; }
        if (hoverTip) hoverTip.classList.add('hidden');
    }

    function resolveTipForElement(startEl) {
        if (!startEl || !startEl.closest) return null;
        // 1) Explicit data-tip, data-concept, native title, or cached data-native-tip
        const el = startEl.closest('[data-tip], [data-concept], [title], [data-native-tip]');
        if (el) {
            const explicitBody = el.getAttribute('data-tip');
            if (explicitBody) {
                return {
                    el,
                    title: el.getAttribute('data-tip-title') || '',
                    body: explicitBody,
                    hasConcept: Boolean(el.getAttribute('data-concept') || el.querySelector('[data-concept]'))
                };
            }
            const conceptKey = el.getAttribute('data-concept');
            if (conceptKey && CONCEPTS[conceptKey]) {
                const c = CONCEPTS[conceptKey];
                return { el, title: c.title, body: c.nedir, hasConcept: true };
            }
            let nativeTitle = el.getAttribute('title');
            if (nativeTitle) {
                el.setAttribute('data-native-tip', nativeTitle);
                el.removeAttribute('title');
            } else {
                nativeTitle = el.getAttribute('data-native-tip');
            }
            if (nativeTitle) {
                const rawLabel = (el.textContent || '').replace(/\s+/g, ' ').trim();
                const cleanTitle = (rawLabel && rawLabel.length <= 36 && rawLabel !== '?' && rawLabel !== '☆' && rawLabel !== '★' && rawLabel !== '⚙')
                    ? rawLabel
                    : (el.getAttribute('aria-label') || '');
                return { el, title: cleanTitle, body: nativeTitle, hasConcept: false };
            }
        }
        // 2) Dynamic badge/pill text fallback (Score Card, Forecast, Committee, Journal, Audit)
        const badge = startEl.closest('span, button');
        if (badge && !badge.closest('#uiHoverTooltip')) {
            const txt = (badge.textContent || '').replace(/\s+/g, ' ').trim();
            if (txt && txt.length <= 42) {
                for (const item of UI_DYNAMIC_LABEL_TIPS) {
                    if (item.re.test(txt)) {
                        return { el: badge, title: item.title, body: item.body, hasConcept: false };
                    }
                }
            }
        }
        return null;
    }

    function showHoverTip(info) {
        if (!hoverTip || !info || !info.el || !info.body) return;
        activeTipEl = info.el;
        hoverTipTitle.textContent = info.title || '';
        hoverTipTitle.classList.toggle('hidden', !info.title);
        hoverTipBody.textContent = info.body;
        if (hoverTipHint) hoverTipHint.classList.toggle('hidden', !info.hasConcept);
        hoverTip.classList.remove('hidden');
        const rect = info.el.getBoundingClientRect();
        const tw = hoverTip.offsetWidth || 250;
        const th = hoverTip.offsetHeight || 72;
        const pad = 12;
        let left = rect.left + rect.width / 2 - tw / 2;
        left = Math.max(pad, Math.min(left, window.innerWidth - tw - pad));
        let top = rect.bottom + 8;
        if (top + th > window.innerHeight - pad) top = Math.max(pad, rect.top - th - 8);
        hoverTip.style.left = `${Math.round(left)}px`;
        hoverTip.style.top = `${Math.round(top)}px`;
    }

    document.addEventListener('mouseover', e => {
        const info = resolveTipForElement(e.target);
        if (info) {
            if (info.el !== activeTipEl) showHoverTip(info);
        } else if (activeTipEl) {
            hideHoverTip();
        }
    });
    document.addEventListener('focusin', e => {
        const info = resolveTipForElement(e.target);
        if (info) showHoverTip(info);
    });
    document.addEventListener('focusout', e => {
        if (activeTipEl && (!e.relatedTarget || !activeTipEl.contains(e.relatedTarget))) hideHoverTip();
    });
    document.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch') return;
        const info = resolveTipForElement(e.target);
        if (info && info.el.tagName !== 'BUTTON' && info.el.tagName !== 'INPUT' && info.el.tagName !== 'SELECT' && !info.el.closest('button, a, input, select, label')) {
            showHoverTip(info);
            if (touchTipTimer) clearTimeout(touchTipTimer);
            touchTipTimer = setTimeout(hideHoverTip, 3500);
        } else {
            hideHoverTip();
        }
    });
    window.addEventListener('scroll', hideHoverTip, true);

    // Kavram (?) & Rehber Modalları
    document.addEventListener('click', e => {
        const h = e.target.closest('[data-concept]');
        if (h && h.dataset.concept) {
            hideHoverTip();
            openConceptModal(h.dataset.concept);
        }
    });
    function setGlossaryMode(mode = 'playbook') {
        const isPlaybook = mode === 'playbook';
        const pPanel = $('glossaryPlaybookPanel');
        const cPanel = $('glossaryConceptsPanel');
        const pBtn = $('glossaryModePlaybookBtn');
        const cBtn = $('glossaryModeConceptsBtn');
        if (pPanel) pPanel.classList.toggle('hidden', !isPlaybook);
        if (cPanel) {
            cPanel.classList.toggle('hidden', isPlaybook);
            cPanel.classList.toggle('flex', !isPlaybook);
        }
        if (pBtn && cBtn) {
            pBtn.className = `px-2.5 py-1 rounded-lg transition ${isPlaybook ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'}`;
            cBtn.className = `px-2.5 py-1 rounded-lg transition ${!isPlaybook ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'}`;
        }
        if (!isPlaybook) {
            renderGlossaryTabs();
            renderGlossaryList();
        }
    }
    if ($('glossaryModePlaybookBtn')) $('glossaryModePlaybookBtn').addEventListener('click', () => setGlossaryMode('playbook'));
    if ($('glossaryModeConceptsBtn')) $('glossaryModeConceptsBtn').addEventListener('click', () => setGlossaryMode('concepts'));

    $('closeConceptTopBtn').addEventListener('click', () => $('conceptModal').classList.add('hidden'));
    $('closeConceptBottomBtn').addEventListener('click', () => $('conceptModal').classList.add('hidden'));
    $('openGlossaryFromConceptBtn').addEventListener('click', () => {
        $('conceptModal').classList.add('hidden');
        setGlossaryMode('concepts');
        $('glossaryModal').classList.remove('hidden');
    });
    $('openGlossaryBtn').addEventListener('click', () => {
        setGlossaryMode('playbook');
        $('glossaryModal').classList.remove('hidden');
    });
    $('closeGlossaryBtn').addEventListener('click', () => $('glossaryModal').classList.add('hidden'));
    $('glossarySearchInput').addEventListener('input', renderGlossaryList);
    $('glossaryCatTabs').addEventListener('click', e => {
        const b = e.target.closest('[data-gcat]');
        if (b) {
            state.glossaryCat = b.dataset.gcat;
            renderGlossaryTabs();
            renderGlossaryList();
        }
    });

    // Arka plan sekme koruması
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopAutoRefresh();
        else if (state.bars.length && state.activeSource !== 'CSV') silentRefresh();
    });
}

const STORAGE_ASIDE_COLLAPSE_KEY = 'fta_aside_collapsed_v1';

function initCollapsibleAsideCards() {
    const cards = [...document.querySelectorAll('[data-card-key]')];
    if (!cards.length) return;
    let saved = {};
    try {
        const raw = localStorage.getItem(STORAGE_ASIDE_COLLAPSE_KEY);
        if (raw) saved = JSON.parse(raw) || {};
    } catch (e) { saved = {}; }

    cards.forEach((card, idx) => {
        const header = card.firstElementChild;
        if (!header) return;
        const cardKey = card.dataset.cardKey || `card_${idx}`;
        const isCollapsed = Boolean(saved[cardKey]);
        if (isCollapsed) card.classList.add('aside-card-collapsed');

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.asideCollapse = cardKey;
        btn.title = isCollapsed ? 'Kartı genişlet' : 'Kartı küçült';
        btn.setAttribute('aria-label', isCollapsed ? 'Kartı genişlet' : 'Kartı küçült');
        btn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
        btn.className = 'w-6 h-6 rounded-lg bg-card hover:bg-hoverc border border-borderc text-slate-400 hover:text-white text-[11px] font-bold flex items-center justify-center shrink-0 transition ml-1';
        btn.textContent = isCollapsed ? '▸' : '▾';

        // Başlığın sağındaki gruba veya tekil rozeti bir flex grubunda sararak sağa yasla
        const rightGroup = header.lastElementChild;
        if (rightGroup && rightGroup.classList.contains('flex') && rightGroup !== header.firstElementChild) {
            rightGroup.appendChild(btn);
        } else if (rightGroup && rightGroup !== header.firstElementChild) {
            const wrap = document.createElement('div');
            wrap.className = 'flex items-center gap-1.5 shrink-0';
            header.insertBefore(wrap, rightGroup);
            wrap.appendChild(rightGroup);
            wrap.appendChild(btn);
        } else {
            header.appendChild(btn);
        }

        const toggle = () => {
            const nowCollapsed = card.classList.toggle('aside-card-collapsed');
            btn.textContent = nowCollapsed ? '▸' : '▾';
            btn.title = nowCollapsed ? 'Kartı genişlet' : 'Kartı küçült';
            btn.setAttribute('aria-label', nowCollapsed ? 'Kartı genişlet' : 'Kartı küçült');
            btn.setAttribute('aria-expanded', nowCollapsed ? 'false' : 'true');
            saved[cardKey] = nowCollapsed;
                try { localStorage.setItem(STORAGE_ASIDE_COLLAPSE_KEY, JSON.stringify(saved)); } catch (e) { /* localStorage erişilemez olabilir */ }
        };

        btn.addEventListener('click', e => {
            e.stopPropagation();
            toggle();
        });
        header.style.cursor = 'pointer';
        header.addEventListener('click', e => {
            if (e.target.closest('button, input, select, a, label')) return;
            toggle();
        });
    });
}

let worldClocksTimer = null;

function initWorldClocks() {
    const nyEl = $('clockNyVal');
    const istEl = $('clockIstVal');
    const sessEl = $('clockNySessionBadge');
    const wrapEl = $('worldClocksWidget');
    if (!nyEl || !istEl) return;

    const fmtNy = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/New_York',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
    const fmtIst = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Istanbul',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
    const fmtNyParts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });

    const tick = () => {
        const now = new Date();
        nyEl.textContent = fmtNy.format(now);
        istEl.textContent = fmtIst.format(now);

        if (sessEl) {
            const parts = {};
            for (const p of fmtNyParts.formatToParts(now)) {
                parts[p.type] = p.value;
            }
            const wd = parts.weekday || '';
            const h = Number(parts.hour) % 24;
            const m = Number(parts.minute) || 0;
            const mins = h * 60 + m;
            const isWeekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(wd);
            const isSunNight = wd === 'Sun' && mins >= 21 * 60;
            const isMonToThuNight = ['Mon', 'Tue', 'Wed', 'Thu'].includes(wd) && mins >= 21 * 60;
            const isMonToThuBreak = ['Mon', 'Tue', 'Wed', 'Thu'].includes(wd) && mins >= 20 * 60 && mins < 21 * 60;

            let label = 'KAPALI';
            let cls = 'bg-slate-500/15 text-slate-400 border-borderc';
            let statusDesc = 'ABD borsaları hafta sonu kapalı (Pazar NY 21:00\'de 5/23 gece seansı açılır).';

            if (isWeekday && mins >= 9 * 60 + 30 && mins < 16 * 60) {
                label = 'AÇIK';
                cls = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45';
                statusDesc = 'Normal Seans AÇIK (NY 09:30–16:00) — ABD Hisse + Opsiyon tam likidite.';
            } else if (isWeekday && mins >= 4 * 60 && mins < 9 * 60 + 30) {
                label = 'PRE';
                cls = 'bg-amber-500/15 text-amber-300 border-amber-500/40';
                statusDesc = 'Pre-Market açık (NY 04:00–09:30) — Hisse işlemleri aktif, hisse opsiyonları 09:30 NY\'de açılır.';
            } else if (isWeekday && mins >= 16 * 60 && mins < 20 * 60) {
                label = 'AFTER';
                cls = 'bg-purple-500/15 text-purple-300 border-purple-500/40';
                statusDesc = 'After-Hours açık (NY 16:00–20:00) — Hisse işlemleri aktif, hisse opsiyonları kapalı.';
            } else if (isMonToThuBreak) {
                label = 'ARA';
                cls = 'bg-slate-500/20 text-amber-200 border-amber-500/35';
                statusDesc = '5/23 Günlük 1 saatlik takas/bakım arası (NY 20:00–21:00). Gece seansı 21:00 NY\'de başlar.';
            } else if (isSunNight || isMonToThuNight || (isWeekday && mins < 4 * 60)) {
                label = 'GECE';
                cls = 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40';
                statusDesc = '5/23 Gece Seansı (Overnight) AÇIK (NY 21:00–04:00) — ABD hisseleri işlem görüyor (düşük likidite/geniş spread; opsiyonlar kapalı).';
            }

            sessEl.textContent = label;
            sessEl.className = `text-[9px] font-bold px-1.5 py-0.2 rounded border ${cls}`;
            if (wrapEl) {
                wrapEl.dataset.tip = `${statusDesc} | 5/23 Takvim (NY): Normal 09:30–16:00 • Pre 04:00–09:30 • After 16:00–20:00 • Ara 20:00–21:00 • Gece 21:00–04:00.`;
            }
        }
    };

    tick();
    if (worldClocksTimer) clearInterval(worldClocksTimer);
    worldClocksTimer = setInterval(tick, 1000);
}

// =====================================================================
// BAŞLATMA
// =====================================================================
async function bootApp() {
    try {
        initWorldClocks();
        // URL parametrelerinden ?worker=... ve ?fav=... otomatik al
        const params = new URLSearchParams(window.location.search);
        const urlW = (params.get('worker') || '').trim().replace(/\/+$/, '');
        if (urlW && urlW.startsWith('http')) {
            state.workerUrl = urlW;
        try { localStorage.setItem(STORAGE_WORKER_KEY, urlW); } catch (e) { /* localStorage erişilemez olabilir */ }
        }
        loadFavorites();
        const urlFav = (params.get('fav') || '').trim();
        if (urlFav) {
            const arr = urlFav.split(',').map(x => x.toUpperCase().trim()).filter(Boolean);
            if (arr.length) {
                state.favorites = [...new Set(arr)];
            try { localStorage.setItem(STORAGE_FAV_KEY, JSON.stringify(state.favorites)); } catch (e) { /* localStorage erişilemez olabilir */ }
            }
        }

        loadRiskConfig();
        loadLocalOpts();
        loadJournal();
        loadAuditRecords();
        updateWorkerUi();
        renderFavoritesBar();
        updateCurFavButtons();
        bindEvents();
        initCollapsibleAsideCards();
        setScaleMode(state.scaleMode, true);
        updateCloudUi();

        // Bulut senkronizasyonunu arka planda başlat (yerel yüklemeyi bloklamaz)
        initCloudSync({
            getLocalSettings: collectCurrentSettings,
            getLocalJournal: () => state.journal.map(item => {
                const snap = state.journalSnapshots[item.id];
                return snap ? { ...item, snapshot: snap } : item;
            }),
            getLocalAudit: () => state.auditRecords,
            getLocalPatternReport: () => state.patternReportStore,
            getLocalDrawings: collectLocalDrawingsMap,
            applyCloudSettings: applyCloudSettingsToApp,
            applyCloudJournal: applyCloudJournalToApp,
            applyCloudAudit: applyCloudAuditToApp,
            applyCloudPatternReport: applyCloudPatternReportToApp,
            applyCloudDrawings: applyCloudDrawingsToApp,
            onStatusChange: info => {
                cloudUiState = info;
                updateCloudUi();
            },
            onNotice: (msg, tone) => showToast(msg, tone)
        });

        $('chartLoaderText').textContent = 'Grafik motoru yükleniyor...';
        $('chartLoaderOverlay').classList.remove('hidden');

        await loadLightweightChartsLib();

        function updateDrawingToolbarUI(info) {
            const toolWrap = $('drawToolButtons');
            if (toolWrap) {
                toolWrap.querySelectorAll('[data-draw-tool]').forEach(btn => {
                    const active = btn.dataset.drawTool === info.tool;
                    btn.className = active
                        ? 'px-2 py-1 rounded-lg font-bold border transition bg-sky-400 text-slate-950 border-sky-300'
                        : 'px-2 py-1 rounded-lg font-semibold border transition bg-card hover:bg-hoverc text-slate-300 border-borderc';
                });
            }
            const colWrap = $('drawColorPicker');
            if (colWrap) {
                colWrap.querySelectorAll('[data-draw-color]').forEach(btn => {
                    const active = btn.dataset.drawColor === info.color;
                    btn.classList.toggle('ring-2', active);
                    btn.classList.toggle('ring-white', active);
                    btn.classList.toggle('opacity-75', !active);
                });
            }
            const magBtn = $('drawMagnetBtn');
            if (magBtn) {
                magBtn.className = info.magnet
                    ? 'px-2 py-1 rounded-lg font-semibold border transition bg-sky-500/15 text-sky-300 border-sky-500/40'
                    : 'px-2 py-1 rounded-lg font-semibold border transition bg-card hover:bg-hoverc text-slate-400 border-borderc';
            }
            const cntEl = $('drawCountBadge');
            if (cntEl) cntEl.textContent = `(${info.count})`;
            const hintEl = $('drawHintText');
            if (hintEl) {
                if (info.tool === 'cursor') hintEl.textContent = '';
                else if (info.tool === 'hline') hintEl.textContent = 'Seviye koymak için grafiğe tıklayın (ESC: İmleç)';
                else if (info.hasDraft) hintEl.textContent = '2. noktaya tıklayın (Sağ tık / ESC: İptal)';
                else hintEl.textContent = '1. noktaya tıklayın (ESC: İmleç)';
            }
            if (!applyingRemoteState && isCloudSynced()) {
                scheduleDrawingsSync(collectLocalDrawingsMap());
                updateCloudUi();
            }
        }

        state.charts = createChartManager({
            priceContainer: $('priceChartContainer'),
            rsiContainer: $('rsiChartContainer'),
            onViewportChange: () => {
                if (state.drawings) state.drawings.redraw();
            },
            onRawCrosshairMove: param => {
                if (state.drawings) state.drawings.handleMove(param);
            },
            onRawClick: param => {
                if (state.drawings && state.drawings.handleClick(param)) return true;
                return false;
            },
            onCrosshairMove: time => {
                const bar = state.bars.find(b => b.time === time);
                if (bar) updateHudOhlcv(bar);
                if (state.analysis && state.analysis.rsiByTime) {
                    const rv = state.analysis.rsiByTime.get(time);
                    if (Number.isFinite(rv)) {
                        $('rsiHudVal').textContent = rv.toFixed(2);
                        return rv;
                    }
                }
                return null;
            },
            onChartClick: time => {
                if (state.mode !== 'manual' || !state.bars.length) return;
                const idx = state.bars.findIndex(b => b.time === time);
                if (idx < 0) return;
                const b = state.bars[idx];
                const step = state.manualPoints.length;
                if (step >= 4) return;
                const price = step < 2 ? b.high : b.low;
                state.manualPoints.push({ idx, time: b.time, price });
                updateManualBanner();
                runAnalysis();
            }
        });
        state.charts.init(state.scaleMode);

        state.drawings = createDrawingOverlay({
            container: $('priceChartContainer'),
            getChartApi: () => (state.charts ? state.charts.getChartApi() : null),
            getBars: () => state.bars,
            fmtPrice,
            onStateChange: updateDrawingToolbarUI
        });
        state.drawings.mount();

        loadUsTripleRegime(false);
        await loadSymbol('NVDA', '1d');
    } catch (err) {
        $('chartLoaderOverlay').classList.add('hidden');
        $('chartErrorTitle').textContent = 'Başlatma Hatası';
        $('chartErrorMsg').textContent = (err && err.message) || String(err);
        $('chartErrorOverlay').classList.remove('hidden');
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootApp);
} else {
    bootApp();
}
