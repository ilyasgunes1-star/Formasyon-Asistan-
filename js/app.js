// =====================================================================
// ANA UYGULAMA ORKESTRATÖRÜ (DURUM YÖNETİMİ, OLAYLAR, SESSİZ GÜNCELLEME, UI)
// =====================================================================

import {
    STORAGE_WORKER_KEY,
    DEFAULT_WORKER_URL,
    STORAGE_SCALE_KEY,
    STORAGE_FAV_KEY,
    DEFAULT_FAVORITES,
    REFRESH_MS_YAHOO,
    isBarLive,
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
    fetchCryptoNewsCached,
    fetchWorkerNewsCached,
    fetchMacroSnapshotCached,
    resolveSymbolInfo
} from './dataService.js?v=20261210a7';

import {
    classifyAsset,
    buildImpactReport
} from './impactEngine.js?v=20261210a7';

import {
    LOCAL_SYMBOLS,
    normTr,
    rankSuggestions,
    searchRemoteYahoo
} from './autocompleteService.js?v=20261210a7';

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
} from './indicators.js?v=20261210a7';

import {
    evaluateCandidate,
    detectAutoPattern,
    detectCandleConfirm
} from './patternEngine.js?v=20261210a7';

import { analyzeRSI } from './rsiEngine.js?v=20261210a7';

import {
    analyzeMtf,
    analyzeBenchmark,
    buildTradePlan,
    calcAdaptiveRiskSuggestion,
    isJournalActiveStatus
} from './tradePlanAndBacktest.js?v=20261210a7';

import {
    loadLightweightChartsLib,
    createChartManager
} from './chartManager.js?v=20261210a7';

import { EARNINGS_GAP_RISK_TRADING_DAYS, isEarningsGapRisk, isEarningsOptionsBlock } from './earningsPolicy.js?v=20261210a7';
import { evaluateSignalBars } from './signalPipeline.js?v=20261210a7';

import { GLOSSARY_CATS, CONCEPTS } from './glossaryData.js?v=20261210a7';
import {
    initCloudSync,
    signInWithGoogle,
    signOutCloud,
    isCloudSynced,
    scheduleDrawingsSync,
    syncJournalDelete,
    syncJournalDeleteMany,
    forcePullSync,
    forcePushLocalToCloud
} from './cloudSync.js?v=20261210a7';


import {
    isRadarItemReady,
    isRadarItemActionable,
    getRadarUniverse,
    getRadarUniversesByCategory,
    getRadarUniverseSymbols,
    getRadarScanThrottle,
    calcRadarMarketPulse,
    DEFAULT_RADAR_SORT,
    RADAR_SORT_OPTIONS,
    filterAndSortRadarResults,
    buildRadarBatchChatPrompt,
    mtfTfLabel,
    prepareMtfBars
} from './radarUniverses.js?v=20261210a7';

import { getUniverseRegimeBenchmark, evaluateCurrentBenchmarkRegime } from './marketRegime.js?v=20261210a7';
import { buildOptionsContractPlan } from './optionsPlanner.js?v=20261210a7';
import {
    getStockSectorBadgeInfo,
    computeSectorBreadthMap
} from './sectorRotation.js?v=20261210a7';
import {
    DEFAULT_LONG_ONLY,
    DEFAULT_PORTFOLIO_PROFILE,
    MIN_BREAKOUT_VOL_RATIO,
    normalizeLiveTimeframe,
    getTfStrategyRule,
    getProfileRiskPctForTf
} from './strategyConfig.js?v=20261210a7';
import {
    exportAuditJson,
    importAuditJson,
    exportAuditCsv
} from './selfAuditAgent.js?v=20261210a7';

import { createDrawingOverlay } from './chartDrawings.js?v=20261210a7';

import { state } from './appState.js?v=20261210a7';
import { fmtPrice, fmtVol, fmtDate, escHtml, safeExternalUrl, fmtTimeAgo } from './ui/format.js?v=20261210a7';
import { $, showToast, copyText, downloadTextFile } from './ui/dom.js?v=20261210a7';
import { checkRadarAudioAlerts, playRadarChime, stopRadarAutoScan, syncRadarAutoScan } from './features/radarAlarm.js?v=20261210a7';
import { loadRiskConfig, saveRiskConfig, updateRiskSizingUI } from './features/riskSizing.js?v=20261210a7';
import { handleCsvUpload } from './features/csvUpload.js?v=20261210a7';
import {
    bindExpandedModalEvents,
    clearJournalArchive,
    closeExpandedCardModal,
    loadJournal,
    openExpandedCardModal,
    refreshJournalPrices,
    renderJournalModal,
    renderTrackedSignalCards,
    saveJournal,
    syncJournalForActiveSymbol,
    trackActiveSignal
} from './features/journal.js?v=20261210a7';
import {
    autoRecordChartSignalToAudit,
    autoRecordRadarSignalToAudit,
    loadAuditRecords,
    renderAuditModal,
    saveAuditRecords,
    verifyAllOpenAuditRecords,
    verifyAuditRecordsForSymbol
} from './features/selfAudit.js?v=20261210a7';
import {
    loadLocalOpts,
    saveLocalOpts,
    saveLocalSupertrendOpt
} from './features/toolbarOptions.js?v=20261210a7';
import {
    applyCloudAuditToApp,
    applyCloudDrawingsToApp,
    applyCloudJournalToApp,
    applyCloudSettingsToApp,
    applyingRemoteState,
    collectCurrentSettings,
    collectLocalDrawingsMap,
    setCloudUiState,
    triggerSettingsCloudSync,
    updateCloudUi
} from './features/cloudBridge.js?v=20261210a7';
import {
    loadUsSectorRotation,
    loadUsTripleRegime,
    renderHudSectorBadge,
    renderOptionsPlannerCard,
    toggleSectorCompassDrawer
} from './features/usRegime.js?v=20261210a7';
import {
    copySymbolReport,
    renderSymbolReportCard
} from './features/symbolReportCard.js?v=20261210a7';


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

export function renderFavoritesBar() {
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

export function updateCurFavButtons() {
    const f = isFav(state.symbol);
    if ($('toggleCurFavIcon')) $('toggleCurFavIcon').textContent = f ? '★' : '☆';
    if ($('toggleCurFavText')) $('toggleCurFavText').textContent = f ? 'Favoride' : 'Ekle';
    if ($('hudFavStarBtn')) {
        $('hudFavStarBtn').textContent = f ? '★' : '☆';
        $('hudFavStarBtn').className = `text-sm leading-none transition ${f ? 'text-amber-400' : 'text-slate-400 hover:text-amber-300'}`;
    }
}

export function renderFavModalList() {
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
        showPocVwap: $('chkPocVwap') ? $('chkPocVwap').checked : false
    };
}

export function runAnalysis() {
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
    // Seans kapanışını (16:00 ET) bilen canlılık tespiti (A2)
    const liveLastBar = state.activeSource !== 'CSV' && isBarLive(bars[n - 1].time, state.timeframe, undefined, state.symbol);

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
                state.scaleMode,
                false,
                state.timeframe
            );
        }
    } else {
        pat = detectAutoPattern(bars, state.pivotN, atrArr, squeeze, liveLastBar, state.scaleMode, strictTouches, state.timeframe);
    }

    const candle = detectCandleConfirm(bars, pat, liveLastBar);
    const rsi = analyzeRSI(bars, state.rsiPeriod);

    // İşlem Yönü
    let dir = null;
    if (pat) {
        if (pat.breakoutDir) dir = pat.breakoutDir;
        else if (pat.bias === 'BOĞA') dir = 'bull';
        else if (pat.bias === 'AYI') dir = 'bear';
        else if (candle.dir) dir = candle.dir;
    }

    // Üst Zaman Dilimi uyumu: 1 = uyumlu, -1 = ters, 0 = nötr/kapalı (risk ölçekleme için)
    let mtfAlign = 0;
    if ($('chkMtf').checked && state.mtfData && dir) {
        if ((dir === 'bull' && state.mtfData.trend === 'BOĞA') || (dir === 'bear' && state.mtfData.trend === 'AYI')) {
            mtfAlign = 1;
        } else if ((dir === 'bull' && state.mtfData.trend === 'AYI') || (dir === 'bear' && state.mtfData.trend === 'BOĞA')) {
            mtfAlign = -1;
        }
    }

    // Lider Endeks Rüzgarı durumu (bilgi amaçlı)
    let benchStatus = 'neutral';
    if ($('chkBench').checked && state.benchData && !state.benchData.isSelf && !state.benchData.exempt && dir) {
        if ((dir === 'bull' && state.benchData.trend === 'BOĞA') || (dir === 'bear' && state.benchData.trend === 'AYI')) {
            benchStatus = 'tailwind';
        } else if ((dir === 'bull' && state.benchData.trend === 'AYI') || (dir === 'bear' && state.benchData.trend === 'BOĞA')) {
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

    const impactReport = buildImpactReport({
        symbol: state.symbol,
        source: resolveSource(state.symbol, state.sourceMode),
        dir,
        hasPattern: Boolean(pat),
        bars,
        benchData: (state.benchData && !state.benchData.exempt) ? state.benchData : null,
        benchBars: (state.benchData && !state.benchData.exempt) ? state.benchBars : null,
        benchAlreadyScored: false,
        macroMap: state.impactFeed.macroMap,
        fearGreed: state.impactFeed.fearGreed,
        fundingRate: state.impactFeed.fundingRate,
        newsData: state.impactFeed.newsData,
        journal: state.journal,
        isCsv: state.activeSource === 'CSV'
    });
    const isPreliminary = Boolean(pat && pat.isPreliminaryBreakout);
    const adaptiveRisk = calcAdaptiveRiskSuggestion({
        baseRiskPct: state.riskPct,
        lastClose: bars.length ? bars[bars.length - 1].close : null,
        lastAtr,
        mtfMod: mtfAlign
    });

    state.analysis = {
        pat,
        candle,
        chopProfile,
        rsi,
        adx,
        volProfile,
        pocVwapAlign,
        obvData,
        trendVcp,
        marketStructure,
        relStrength,
        impactReport,
        ema50,
        ema200,
        supertrend,
        lastAtr,
        squeeze,
        liveLastBar,
        mtfAlign,
        benchStatus,
        adaptiveRisk,
        isPreliminary,
        plan,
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

function renderImpactCard() {
    const a = state.analysis;
    const rep = a && a.impactReport;
    if (!rep || !$('impactCard')) return;

    const loading = Boolean(state.impactFeed && state.impactFeed.loading);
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

    $('impactPerspectiveText').textContent = rep.dirPerspectiveTr;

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

export function updateUI() {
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
    const upTf = mtfTfLabel(state.timeframe, getUpperTf(state.timeframe)).toUpperCase();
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

    // Potansiyel Etki Kartı
    renderImpactCard();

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
    if (a.adx && a.adx.last && a.adx.last.regime === 'TREND' && Number.isFinite(a.adx.last.adx)) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">✓ ADX Trend (${a.adx.last.adx.toFixed(0)})</span>`);
    }
    if (a.squeeze && a.squeeze.isSqueeze) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">⚡ Squeeze (%${a.squeeze.pct})</span>`);
    if (a.benchStatus === 'tailwind' && bd) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">✓ ${escHtml(bd.symbol)} Uyumlu</span>`);
    if (a.benchStatus === 'headwind' && bd) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ ${escHtml(bd.symbol)} Ters Rüzgar</span>`);
    if (a.adx && a.adx.last && a.adx.last.regime !== 'TREND' && a.adx.last.regime !== 'GELİŞEN' && Number.isFinite(a.adx.last.adx)) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40">⚠ Yatay Testere (ADX ${a.adx.last.adx.toFixed(0)})</span>`);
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
    if (a.relStrength && a.relStrength.status === 'LEADER') {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">🏆 Piyasa Lideri (RS ${a.relStrength.rsChg20Pct >= 0 ? '+' : ''}${a.relStrength.rsChg20Pct.toFixed(1)}%)</span>`);
    }
    if (a.relStrength && a.relStrength.status === 'LAGGARD') {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Piyasadan Zayıf (RS ${a.relStrength.rsChg20Pct.toFixed(1)}%)</span>`);
    }
    if (a.rsi && a.rsi.momentumShift) {
        const ms = a.rsi.momentumShift;
        const msAligned = a.plan && ms.dir === a.plan.dir;
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${msAligned ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' : 'bg-amber-500/15 text-amber-300 border-amber-500/40'}">${msAligned ? '✓' : '⚠'} ${escHtml(ms.label)}</span>`);
    }
    if (a.candle && a.candle.postBreakoutWarning) {
        badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Son Mum Ters Dönüş (${escHtml(a.candle.postBreakoutWarning.name)})${a.candle.postBreakoutWarning.preliminary ? ' — mum kapanmadı' : ''}</span>`);
    }
    if (a.pat && a.pat.failedBreakout) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Sahte Kırılım (İçeri Döndü)</span>');
    if (a.pat && a.pat.isWeakCloseTrap) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Fitilli Tuzak Kapanış</span>');
    if (a.pat && a.pat.isWeakBreakout) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ Cılız Kırılım</span>');
    if (a.pat && a.pat.isExhaustionBreakout) badges.push('<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40">⚠ Tükeniş Kırılımı (Retest Bekle)</span>');
    if (a.plan && a.plan.liveLowRR) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40" title="Güncel fiyattan kalan risk/ödül">⚠ Kalan R:R 1:${a.plan.liveRr1.toFixed(2)}</span>`);
    if (a.plan && a.plan.lowRR) badges.push(`<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/40">⚠ ${a.plan.lowRr1 ? 'İlk Hedef R:R Düşük' : 'Düşük R:R (<1.5)'}</span>`);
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
    } else if (a.isPreliminary) {
        vBadge.textContent = 'ÖN SİNYAL (BEKLE)';
        vBadge.className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300';
        vBox.className = 'mt-2 p-2.5 rounded-xl border bg-amber-500/10 border-amber-500/35 text-xs text-amber-200 leading-snug';
        vBox.textContent = '⏳ Kırılım henüz kapanmamış canlı mumda oluştu. Sahte kırılım riskine karşı mum kapanışını bekleyin.';
    } else if (a.pat.breakoutIdx === null || a.pat.breakoutIdx === undefined || !a.pat.breakoutDir) {
        vBadge.textContent = 'İZLEME (KIRILIM BEKLİYOR)';
        vBadge.className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/40 text-sky-300';
        vBox.className = 'mt-2 p-2.5 rounded-xl border bg-sky-500/10 border-sky-500/35 text-xs text-sky-200 leading-snug';
        vBox.textContent = '👀 Formasyon hazır ancak henüz teyitli kırılım gerçekleşmedi. Kırılım kapanışı gelmeden erken giriş yapmayın.';
    } else if (a.plan && isRadarItemActionable({ pat: a.pat, plan: a.plan })) {
        vBadge.textContent = 'ONAYLI KIRILIM';
        vBadge.className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300';
        vBox.className = 'mt-2 p-2.5 rounded-xl border bg-emerald-500/10 border-emerald-500/35 text-xs text-emerald-200 leading-snug';
        vBox.textContent = a.candle && a.candle.postBreakoutWarning
            ? `✓ Kırılım onaylı (${a.pat.name}); ancak son mumda ters dönüş uyarısı (${a.candle.postBreakoutWarning.name}) var — temkinli olun.`
            : `✓ Kapanışla onaylanmış kırılım (${a.pat.name}). İşlem planındaki SL ve TP1/TP2 seviyelerini kendi kurallarınızla değerlendirin.`;
    } else {
        vBadge.textContent = 'KIRILIM VAR / PLAN GEÇERSİZ';
        vBadge.className = 'text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-300';
        vBox.className = 'mt-2 p-2.5 rounded-xl border bg-rose-500/10 border-rose-500/35 text-xs text-rose-200 leading-snug';
        vBox.textContent = '⚠ Kırılım gerçekleşti ancak geçerli bir işlem planı yok (giriş kaçmış veya R:R yetersiz). Yeni kurulum bekleyin.';
    }

    // 1. Fiyat Formasyonu Kartı
    const patHelp = $('activePatternHelpBtn');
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
        // P1: fiyat girişten ilerlediyse güncel fiyattan kalan R:R'yi de göster
        const liveRrTxt = (v, planV) => (Number.isFinite(v) && Math.abs(v - planV) >= 0.05) ? ` · kalan 1:${v.toFixed(2)}` : '';
        $('planRr1Val').textContent = `R:R 1:${pl.rr1.toFixed(2)}${liveRrTxt(pl.liveRr1, pl.rr1)}`;
        $('planTp2Val').textContent = fmtPrice(pl.tp2);
        $('planTp2Pct').textContent = `${pl.tp2Pct >= 0 ? '+' : ''}${pl.tp2Pct.toFixed(2)}%`;
        $('planRr2Val').textContent = `R:R 1:${pl.rr2.toFixed(2)}${liveRrTxt(pl.liveRr2, pl.rr2)}`;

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
        if (pl.liveLowRR) notes.push(`⚠ Fiyat girişten uzaklaştı: güncel fiyattan kalan R:R TP1 1:${pl.liveRr1.toFixed(2)} / TP2 1:${pl.liveRr2.toFixed(2)}. Şimdi girmek planın R:R'sini vermez; retest bekleyin.`);
        if (pl.slMeta && pl.slMeta.wideRisk) notes.push(`⚠ Yapısal stop girişten ${pl.slMeta.atrMultiple}×ATR uzakta (tavan 3,5×ATR); stop yapının içine çekilmedi — pozisyonu bu riske göre küçültün.`);
        if (pl.mtfCapped) notes.push('ℹ Hedef, önünde yer alan yakın MTF Direnç/Destek duvarına göre otomatik sınırlandı.');
        if (notes.length) {
            guardBox.textContent = notes.join(' ');
            guardBox.className = `mt-2 p-2 rounded-xl border text-[11px] leading-snug ${
                (pl.lowRR || pl.liveLowRR || (pl.slMeta && pl.slMeta.wideRisk)) ? 'bg-rose-500/10 border-rose-500/35 text-rose-200' : 'bg-sky-500/10 border-sky-500/35 text-sky-200'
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
    const trackBtn = $('trackSignalBtn');
    if (trackBtn) trackBtn.disabled = !a.plan;
    updateRiskSizingUI();

    renderOptionsPlannerCard();
    renderSymbolReportCard();
}

// =====================================================================
// AKILLI SESSİZ CANLI GÜNCELLEME & GERİ SAYIM
// =====================================================================
export function stopAutoRefresh() {
    clearTimeout(state.refreshTimer);
    clearInterval(state.countdownTimer);
    state.refreshTimer = null;
    state.countdownTimer = null;
}

export function updateLiveBadge() {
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
    const intervalMs = REFRESH_MS_YAHOO;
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
export async function loadSymbol(sym, tf) {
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
    stopAutoRefresh();
    $('chartErrorOverlay').classList.add('hidden');
    $('chartLoaderText').textContent = `${clean} (${t.toUpperCase()}) verisi çekiliyor...`;
    $('chartLoaderOverlay').classList.remove('hidden');

    const src = resolveSource(clean, state.sourceMode);
    const label = 'Worker / Yahoo';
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
                    state.mtfData = analyzeMtf(prepareMtfBars(mtfBars, t), bars[bars.length - 1].close, mtfTfLabel(t, upTf));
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
// MODALLAR, REHBER, WORKER TEST & OLAY BAĞLAYICILARI
// =====================================================================
export function updateWorkerUi() {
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
        st.textContent = `✓ Bağlantı başarılı! AAPL: ${bars.length} mum • Global Arama: ${searchOk ? 'Aktif ✓' : 'Güncelleme gerekir'} • Haber (/news): ${newsOk ? 'Aktif ✓' : 'Güncelleme gerekir'}`;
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

export function updateManualBanner() {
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

export function setScaleMode(mode, skipAnalysis) {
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
            state.mtfData = analyzeMtf(prepareMtfBars(mb, state.timeframe), state.bars[state.bars.length - 1].close, mtfTfLabel(state.timeframe, up));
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
function evaluateRadarBars(sym, bars, sourceLabel, extraCtx = null) {
    // Sinyal hesabı saf sinyal hattındadır (js/signalPipeline.js); burada yalnızca arayüz ayarları okunur.
    const core = evaluateSignalBars(bars, {
        timeframe: state.timeframe,
        pivotN: state.pivotN,
        scaleMode: state.scaleMode,
        rsiPeriod: state.rsiPeriod,
        strictTouches: Boolean($('chkStrictTouches') && $('chkStrictTouches').checked),
        useMtfWalls: Boolean($('chkMtfWalls') && $('chkMtfWalls').checked),
        hybridExit4h: state.hybridExit4h,
        nowSec: Math.floor(Date.now() / 1000),
        symbol: sym,
        extraCtx
    });
    const result = {
        symbol: sym,
        symbolInfo: resolveSymbolInfo(sym, 'yahoo', LOCAL_SYMBOLS),
        source: sourceLabel,
        ...core
    };
    if (!core.pat) return result;
    result.optionsPlan = buildOptionsContractPlan({
        symbol: sym,
        bars,
        tf: state.timeframe,
        dir: result.dir,
        actionable: isRadarItemReady(result),
        breakoutAge: result.breakoutAge,
        squeeze: result.squeeze,
        plan: result.plan,
        earningsDaysAway: result.earningsDaysAway,
        tripleRegime: state.usTripleRegime
    });
    return result;
}

export function updateRadarUniverseTabsUI() {
    const u = getRadarUniverse(state.radarUniverse);
    const activeCat = (u && u.category) || 'favorites';
    if (u && state.radarLastByCat) {
        state.radarLastByCat[activeCat] = u.id;
    }
    if ($('radarUniverseDesc') && u) {
        const count = getRadarUniverseSymbols(u.id, state.favorites).length;
        $('radarUniverseDesc').textContent = `${u.description} (${count} sembol)`;
    }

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
    const wasScanning = state.radarScanning;
    state.radarScanning = false;
    if ($('runRadarScanBtn')) {
        $('runRadarScanBtn').disabled = false;
        $('runRadarScanBtn').textContent = '🔍 Tara';
    }
    if ($('stopRadarScanBtn')) {
        $('stopRadarScanBtn').classList.add('hidden');
    }
    if (wasScanning && !silent) {
        const readyCount = state.radarResults.filter(isRadarItemReady).length;
        if ($('radarProgressText')) {
            $('radarProgressText').textContent = `Durduruldu (${state.radarResults.length} tarandı • ${readyCount} onaylı kırılım)`;
        }
        renderRadarResults();
    }
}

// 2. aşama doğrulamada (gerçek MTF + bilanço) en fazla kaç onaylı kırılım yeniden değerlendirilir
const RADAR_VERIFY_MAX = 40;

// Eski kayıtlı seçimler (ör. 'double' sekmesi, 'smart'/'score' sıralaması) yeni seçeneklere eşlenir.
function getRadarPreset() {
    const p = state.radarPreset || 'ready';
    return ['ready', 'watchlist', 'all'].includes(p) ? p : 'ready';
}

function getRadarSortBy() {
    const s = state.radarSortBy;
    return RADAR_SORT_OPTIONS.includes(s) ? s : DEFAULT_RADAR_SORT;
}

function getCurrentRadarFilteredList() {
    const onlyConfirmed = $('radarFilterHighOnly') ? $('radarFilterHighOnly').checked : true;
    const onlyFresh = $('radarFilterFreshOnly') ? $('radarFilterFreshOnly').checked : true;
    const preset = getRadarPreset();
    const tfRule = getTfStrategyRule(state.timeframe, { hybridExit4h: state.hybridExit4h });
    const enforceFaz4Live = preset === 'ready';
    const breadthMap = tfRule.sectorBreadthShield ? computeSectorBreadthMap(state.radarResults) : null;
    const userSort = getRadarSortBy();
    const effSort = (userSort === DEFAULT_RADAR_SORT && tfRule.rankByVolume) ? 'volRatio' : userSort;
    return filterAndSortRadarResults(state.radarResults, {
        onlyConfirmed,
        onlyActionable: onlyFresh,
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
            watchlist: `👀 Kırılım Eşiğinde (${pulse.watchlistCount})`,
            all: pulse.scanned > 0 ? `Tümü (${pulse.scanned})` : 'Tümü'
        };
        const activeStyleMap = {
            ready: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45 font-bold',
            watchlist: 'bg-amber-500/20 text-amber-200 border-amber-500/45 font-bold',
            all: 'bg-sky-500/20 text-sky-200 border-sky-500/45 font-bold'
        };
        const inactiveStyle = 'bg-card hover:bg-hoverc text-slate-300 border-borderc font-semibold';
        presetTabs.querySelectorAll('[data-radar-preset]').forEach(btn => {
            const key = btn.dataset.radarPreset;
            if (labels[key]) btn.textContent = labels[key];
            const isActive = getRadarPreset() === key;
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

    if ($('radarSortSelect') && $('radarSortSelect').value !== getRadarSortBy()) {
        $('radarSortSelect').value = getRadarSortBy();
    }

    const pulseBar = $('radarMarketPulseBar');
    if (pulseBar) {
        if (pulse.scanned === 0) {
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
                    <span class="font-mono text-[10px] text-emerald-300">Hazır (Onaylı Kırılım): <b>${pulse.readyCount}</b> <span class="text-slate-400">(${pulse.readyLong}L / ${pulse.readyShort}S)</span></span>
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

export function renderRadarResults() {
    const box = $('radarResultsContainer');
    if (!box) return;
    const pulse = calcRadarMarketPulse(state.radarResults);
    updateRadarSmartControlsUI(pulse);

    const list = getCurrentRadarFilteredList();
    const u = getRadarUniverse(state.radarUniverse);
    const preset = getRadarPreset();
    const onlyFresh = $('radarFilterFreshOnly') ? $('radarFilterFreshOnly').checked : true;

    const copyBtn = $('copyRadarTopBtn');
    if (copyBtn) {
        const validTopCount = list.filter(x => x && !x.error).length;
        copyBtn.disabled = validTopCount === 0;
        copyBtn.classList.toggle('opacity-50', validTopCount === 0);
        copyBtn.classList.toggle('cursor-not-allowed', validTopCount === 0);
    }

    if (!list.length) {
        if (state.radarScanning) {
            box.innerHTML = `<div class="text-center py-8 text-sky-300">${escHtml(u.label)} taranıyor... Seçili sekmedeki fırsatlar bulunduğunda burada anında listelenecek.</div>`;
        } else if (state.radarResults.length === 0) {
            box.innerHTML = `<div class="text-center py-8 text-slate-400">Yukarıdan kategori ve piyasayı seçip <b class="text-sky-300">🔍 Tara</b> butonuna basın <span class="text-slate-500">(Seçili: <b class="text-slate-200">${escHtml(u.label)}</b>)</span>.</div>`;
        } else {
            let extraHint = '<br><span class="text-[11px] text-slate-500">Üstteki sekmeleri veya yön filtresini değiştirerek diğer fırsatları görebilirsiniz.</span>';
            if (preset === 'watchlist') {
                extraHint = `<br><span class="text-[11px] text-amber-300/90">(Kırılım eşiğinde temiz sıkışma bulunmadı — "🔥 İşleme Hazır" veya "Tümü" sekmesine bakabilirsiniz.)</span>`;
            } else if (preset === 'ready' && pulse.watchlistCount > 0) {
                extraHint = `<br><span class="text-[11px] text-amber-300/90">(${pulse.watchlistCount} adet kırılım eşiğinde izleme adayı var — görmek için "👀 Kırılım Eşiğinde" sekmesine tıklayın.)</span>`;
            } else if (preset === 'all' && onlyFresh) {
                const totalBreakouts = state.radarResults.filter(x => !x.error && x.pat && x.hasBreakout && !x.isPreliminary).length;
                if (totalBreakouts > 0) {
                    extraHint = `<br><span class="text-[11px] text-amber-300/90">(${totalBreakouts} adet onaylı kırılım TP1/Geç Giriş/Stop nedeniyle elendi — görmek için "Sadece Taze" kutusunu kaldırabilirsiniz.)</span>`;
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

        const isReady = isRadarItemReady(item);
        const patQuality = item.pat && Number.isFinite(item.pat.quality) ? item.pat.quality : null;
        const readyCls = isReady
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
            : item.pat && item.hasBreakout
            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
            : item.pat
            ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
            : 'bg-card text-slate-400 border-borderc';
        const readyLabel = isReady
            ? 'Onaylı Kırılım'
            : item.pat && item.hasBreakout
            ? (item.isPreliminary ? 'Ön Sinyal' : 'Plan Geçersiz')
            : item.pat
            ? 'Kırılım Bekliyor'
            : 'Formasyon Yok';
        const dirBadge = item.dir === 'bull'
            ? '<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-mono text-[10px] font-bold" data-tip-title="LONG (Yükseliş Yönü)" data-tip="Yukarı yönlü kırılım / alış kurulumu.">LONG</span>'
            : item.dir === 'bear'
            ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/35 font-mono text-[10px] font-bold" data-tip-title="SHORT (Düşüş Yönü)" data-tip="Aşağı yönlü kırılım / satış kurulumu.">SHORT</span>'
            : '<span class="px-1.5 py-0.5 rounded bg-card text-slate-400 border border-borderc font-mono text-[10px]" data-tip-title="Nötr Yön" data-tip="Henüz net yönlü kırılım oluşmadı; kırılım yönünü bekleyin.">NÖTR</span>';

        const tags = [];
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
        if (Number.isFinite(item.earningsDaysAway) && item.earningsDaysAway >= 0 && (isEarningsOptionsBlock(item.earningsDaysAway) || isEarningsGapRisk(item.earningsDaysAway))) {
            const eCls = isEarningsGapRisk(item.earningsDaysAway)
                ? 'bg-rose-500/20 text-rose-200 border-rose-500/45 font-bold'
                : 'bg-amber-500/15 text-amber-200 border-amber-500/40';
            tags.push(`<span class="px-1.5 py-0.5 rounded border text-[10px] font-mono ${eCls}" data-tip-title="Yaklaşan Bilanço Riski" data-tip="Bilançoya ${EARNINGS_GAP_RISK_TRADING_DAYS} işlem günü veya daha az kaldıysa gece boşluğu (gap) riski nedeniyle işlem önerilmez.">📅 Bilanço ${item.earningsDaysAway === 0 ? 'BUGÜN' : `${item.earningsDaysAway}g`}</span>`);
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
            } else if (isReady) {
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

        const cardBorder = 'border-borderc bg-appbg/80 hover:bg-card/80';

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
                    <span class="text-slate-500">•</span>
                    <span class="text-slate-400">${escHtml(cdlName)}</span>
                    <span class="text-slate-500">•</span>
                    <span class="font-mono text-[10px] text-sky-300">${adxTxt}</span>
                    ${slChipHtml}
                </div>
                ${planStripHtml}
            </div>
            <div class="flex items-center gap-2 shrink-0">
                <div class="text-right font-mono">
                    <div class="text-[10px] text-slate-400">${rrTxt}</div>
                    <span class="inline-block mt-0.5 px-2 py-0.5 rounded-md border font-bold text-[11px] ${readyCls}" title="Formasyon kalitesi${patQuality !== null ? `: %${patQuality}` : ''}">${readyLabel}${patQuality !== null ? ` • %${patQuality}` : ''}</span>
                </div>
                <button type="button" data-radar-fav="${escHtml(item.symbol)}" title="${isFav ? 'Favorilerde' : 'Favorilere ekle'}"
                    class="px-2 py-1.5 rounded-xl border text-xs font-bold transition ${isFav ? 'bg-amber-500/20 border-amber-500/40 text-amber-300' : 'bg-card hover:bg-hoverc border-borderc text-slate-400 hover:text-amber-300'}">${isFav ? '★' : '☆'}</button>
                <button type="button" data-radar-open="${escHtml(item.symbol)}" class="px-3 py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-[11px] transition">Grafiği Aç</button>
            </div>
        </div>`;
    }).join('');
}

async function runMarketRadar(universeId = state.radarUniverse) {
    state.radarUniverse = universeId || 'favorites';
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
    if ($('stopRadarScanBtn')) $('stopRadarScanBtn').classList.remove('hidden');
    if ($('radarProgressBar')) $('radarProgressBar').style.width = '0%';
    $('radarProgressText').textContent = 'Lider endeks ve rejim kalkanı hazırlanıyor...';
    renderRadarResults();

    // Günlük Endeks Rejimi Kalkanını tarama başında yalnızca 1 kez önbellekli çek
    const regimeSpec = getUniverseRegimeBenchmark(u.id, syms[0] || '', getBenchmarkSpec(syms[0] || ''));
    if (regimeSpec && !regimeSpec.exempt && regimeSpec.symbol) {
        try {
            const bBars = await fetchBenchmarkCached(regimeSpec, state.timeframe === '1w' ? '1w' : '1d', state.workerUrl);
            if (bBars && bBars.length >= 52 && seq === state.radarSeq) {
                state.radarRegimeInfo = evaluateCurrentBenchmarkRegime(bBars, regimeSpec.symbol);
            }
        } catch (e) { console.warn('[RadarRejimKalkani]', regimeSpec.symbol, e); }
    }
    if (seq !== state.radarSeq) return;

    $('radarProgressText').textContent = `0 / ${syms.length} tarandı • 0 onaylı kırılım`;

    let completed = 0;
    let readyCount = 0;
    let cursor = 0;
    const throttle = getRadarScanThrottle(u, syms.length);
    const concurrency = throttle.concurrency;
    const cacheTtlMs = 3 * 60 * 1000;
    const startedAt = Date.now();
    // Bu taramada kullanılan mumlar ve kaynak: doğrulama aynı veriyi kullanır (Rd3), alarm kırılım zamanını bulur (Rd2)
    const scanBars = new Map();
    const scanSrc = new Map();
    // Doğrulama adayları öz-denetime doğrulama SONRASI sonuçla kaydedilir (Rd4)
    const deferredAuditSyms = new Set();

    async function worker() {
        while (cursor < syms.length && seq === state.radarSeq) {
            const sym = syms[cursor++];
            let foundStrongThisStep = false;
            try {
                const src = u.sourceHint === 'auto'
                    ? resolveSource(sym, state.sourceMode)
                    : u.sourceHint;
                const label = 'Worker / Yahoo';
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

                const evaluated = evaluateRadarBars(sym, bars, label);
                state.radarResults.push(evaluated);
                scanBars.set(sym, bars);
                scanSrc.set(sym, src);
                verifyAuditRecordsForSymbol(sym, state.timeframe, bars);
                if (isRadarItemReady(evaluated)) {
                    deferredAuditSyms.add(sym);
                    readyCount++;
                    foundStrongThisStep = true;
                }
            } catch (err) {
                if (seq !== state.radarSeq) return;
                const msg = (err && err.message) ? err.message : 'Veri alınamadı';
                const shortMsg = msg.includes('Worker') ? 'Hisse/BIST taraması için Worker URL gerekli' : msg;
                state.radarResults.push({ symbol: sym, error: shortMsg, hasBreakout: false, actionable: false });
            }
            completed++;
            if (seq === state.radarSeq) {
                const pct = Math.round((completed / syms.length) * 100);
                if ($('radarProgressBar')) $('radarProgressBar').style.width = `${pct}%`;
                const etaTxt = fmtRadarEta(startedAt, completed, syms.length);
                $('radarProgressText').textContent = `${completed} / ${syms.length} tarandı • ${readyCount} onaylı kırılım${etaTxt}`;
                const renderStep = syms.length > 250 ? 8 : 4;
                if (foundStrongThisStep || completed % renderStep === 0 || completed === syms.length) {
                    renderRadarResults();
                }
            }
        }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, syms.length) }, () => worker()));

    // 2. Aşama Doğrulama (Rd1): İşleme Hazır (onaylı kırılım + plan) adaylar, formasyon kalitesine göre en fazla
    // RADAR_VERIFY_MAX tanesi, gerçek üst vade (MTF) ve canlı Bilanço takvimiyle ana grafiğe eşitlenir.
    if (seq === state.radarSeq) {
        const topReady = state.radarResults
            .map((item, idx) => ({ item, idx }))
            .filter(x => isRadarItemReady(x.item))
            .sort((x, y) => ((y.item.pat && y.item.pat.quality) || 0) - ((x.item.pat && x.item.pat.quality) || 0))
            .slice(0, RADAR_VERIFY_MAX);

        if (topReady.length > 0) {
            const upTf = getUpperTf(state.timeframe);
            const useMtf = Boolean(($('chkMtf') && $('chkMtf').checked) || ($('chkMtfWalls') && $('chkMtfWalls').checked));
            let vCursor = 0;
            let vDone = 0;
            if ($('radarProgressText')) {
                $('radarProgressText').textContent = `Doğrulama: ${topReady.length} aday için gerçek MTF & Bilanço kontrol ediliyor...`;
            }

            async function verifyWorker() {
                while (vCursor < topReady.length) {
                    if (seq !== state.radarSeq) return;
                    const slot = topReady[vCursor++];
                    const { item, idx } = slot;
                    const sym = item.symbol;
                    // İlk taramayla aynı kaynak ve mumlar (Rd3: kaynak modu farklıysa önbellek anahtarı tutmuyordu)
                    const src = scanSrc.get(sym) || resolveSource(sym, state.sourceMode);
                    const bars = scanBars.get(sym) || null;
                    if (!bars || bars.length < 25) {
                        vDone++;
                        continue;
                    }

                    let mtfDataOverride = null;
                    let newsData = null;
                    try {
                        const [mtfBarsRes, newsRes] = await Promise.allSettled([
                            useMtf ? fetchMtfCached(src, sym, upTf, state.workerUrl) : Promise.resolve(null),
                            state.workerUrl ? fetchWorkerNewsCached(sym, state.workerUrl) : Promise.resolve(null)
                        ]);
                        if (seq !== state.radarSeq) return;
                        if (mtfBarsRes.status === 'fulfilled' && Array.isArray(mtfBarsRes.value) && mtfBarsRes.value.length >= 25) {
                            mtfDataOverride = analyzeMtf(prepareMtfBars(mtfBarsRes.value, state.timeframe), bars[bars.length - 1].close, mtfTfLabel(state.timeframe, upTf));
                        }
                        if (newsRes.status === 'fulfilled' && newsRes.value) {
                            newsData = newsRes.value;
                        }
                    } catch (e) { /* ağ hatasında ilk ön-tarama korunur */ }

                    if (seq !== state.radarSeq) return;

                    const earningsDaysAway = (newsData && Number.isFinite(newsData.earningsDaysAway)) ? newsData.earningsDaysAway : null;

                    const reEval = evaluateRadarBars(sym, bars, item.source, {
                        mtfDataOverride,
                        earningsDaysAway,
                        radarVerified: Boolean(mtfDataOverride || newsData)
                    });
                    state.radarResults[idx] = reEval;
                    vDone++;
                    if (seq === state.radarSeq && $('radarProgressText')) {
                        $('radarProgressText').textContent = `Doğrulama: ${vDone} / ${topReady.length} onaylı kırılım MTF & Bilanço ile eşitlendi`;
                    }
                }
            }

            await Promise.all(Array.from({ length: Math.min(4, topReady.length) }, () => verifyWorker()));
        }

        // Öz-denetim kaydı (Rd4): doğrulama adaylarının son (doğrulama sonrası) sonucu kaydedilir
        if (seq === state.radarSeq) {
            for (const item of state.radarResults) {
                if (item && !item.error && deferredAuditSyms.has(item.symbol) && scanBars.has(item.symbol)) {
                    autoRecordRadarSignalToAudit(item, scanBars.get(item.symbol));
                }
            }
        }
    }

    if (seq === state.radarSeq) {
        state.radarScanning = false;
        $('runRadarScanBtn').disabled = false;
        $('runRadarScanBtn').textContent = '🔍 Tara';
        if ($('stopRadarScanBtn')) $('stopRadarScanBtn').classList.add('hidden');
        if ($('radarProgressBar')) $('radarProgressBar').style.width = '100%';
        const readyItems = state.radarResults.filter(isRadarItemReady);
        const verifiedCount = readyItems.filter(x => x.radarVerified).length;
        const unverifiedCount = readyItems.length - verifiedCount;
        $('radarProgressText').textContent = `${u.shortLabel}: ${syms.length} tarandı • ${readyItems.length} onaylı kırılım`
            + ` — ${verifiedCount} doğrulandı${unverifiedCount ? `, ${unverifiedCount} doğrulanamadı` : ''}`;
        renderRadarResults();
        checkRadarAudioAlerts(state.radarResults, scanBars);
    }
}

export function runFavoritesRadar() {
    return runMarketRadar(state.radarUniverse || 'favorites');
}

// =====================================================================
// OLAY BAĞLAYICILARI (bindEvents)
// =====================================================================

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
        state.radarResults = [];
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
            renderRadarResults();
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
    if ($('stopRadarScanBtn')) {
        $('stopRadarScanBtn').addEventListener('click', () => {
            stopRadarScan(false);
        });
    }
    $('radarFilterHighOnly').addEventListener('change', () => {
        state.radarPreset = 'all';
        triggerSettingsCloudSync();
        renderRadarResults();
    });
    if ($('radarFilterFreshOnly')) {
        $('radarFilterFreshOnly').addEventListener('change', () => {
            state.radarPreset = 'all';
            triggerSettingsCloudSync();
            renderRadarResults();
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
            } else if (nextPreset === 'ready') {
                if ($('radarFilterHighOnly')) $('radarFilterHighOnly').checked = true;
                if ($('radarFilterFreshOnly')) $('radarFilterFreshOnly').checked = true;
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
            renderRadarResults();
        });
    }
    if ($('radarSortSelect')) {
        $('radarSortSelect').addEventListener('change', e => {
            state.radarSortBy = e.target.value || DEFAULT_RADAR_SORT;
            triggerSettingsCloudSync();
            renderRadarResults();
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
            copyText(prompt, `İlk ${topList.length} radar fırsatı kopyalandı! İstediğiniz yapay zeka sohbetine yapıştırabilirsiniz.`);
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
        const favBtn = e.target.closest('[data-radar-fav]');
        if (favBtn) {
            toggleFavorite(favBtn.dataset.radarFav);
            renderRadarResults();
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
                        mtfMod: state.analysis.mtfAlign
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
            renderJournalModal();
            $('journalModal').classList.remove('hidden');
        });
    }
    if ($('closeJournalBtn')) {
        $('closeJournalBtn').addEventListener('click', () => {
            $('journalModal').classList.add('hidden');
        });
    }
    if ($('refreshJournalBtn')) $('refreshJournalBtn').addEventListener('click', refreshJournalPrices);
    if ($('clearClosedJournalBtn')) {
        $('clearClosedJournalBtn').addEventListener('click', () => {
            const removedIds = state.journal
                .filter(x => !isJournalActiveStatus(x.status))
                .map(x => x.id);
            state.journal = state.journal.filter(x => isJournalActiveStatus(x.status));
            clearJournalArchive();
            saveJournal();
            if (removedIds.length) syncJournalDeleteMany(removedIds);
            renderJournalModal();
            updateCloudUi();
            showToast('Kapalı işlemler günlükten temizlendi.');
        });
    }
    if ($('journalListContainer')) {
        $('journalListContainer').addEventListener('click', e => {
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
            saveAuditRecords();
            renderAuditModal();
            showToast('Öz-denetim defteri sıfırlandı.');
        });
    }
    if ($('auditViewTabs')) {
        $('auditViewTabs').addEventListener('click', e => {
            const btn = e.target.closest('[data-audit-tab]');
            if (!btn) return;
            state.auditTab = btn.dataset.auditTab === 'ledger' ? 'ledger' : 'summary';
            renderAuditModal();
        });
    }
    if ($('auditModalBody')) {
        $('auditModalBody').addEventListener('click', e => {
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

    // Sembol Raporu (yapay zeka sohbetine kopyala)
    if ($('copySymbolReportBtn')) {
        $('copySymbolReportBtn').addEventListener('click', copySymbolReport);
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
        { re: /^ONAYLI KIRILIM$/i, title: 'Onaylı Kırılım', body: 'Kırılım kapanmış mumla gerçekleşti ve işlem planı geçerli (taze giriş, yeterli R:R). Kararı rozetlere ve kendi kurallarınıza göre verin.' },
        { re: /^İZLEME \(KIRILIM BEKLİYOR\)$/i, title: 'İzleme (Kırılım Bekliyor)', body: 'Formasyon hazır ancak henüz kapanışla onaylanmış kırılım yok; erken giriş yapmayın.' },
        { re: /^KIRILIM VAR \/ PLAN GEÇERSİZ$/i, title: 'Kırılım Var / Plan Geçersiz', body: 'Kırılım gerçekleşti ancak giriş kaçmış, hedef/stop görülmüş veya R:R yetersiz — yeni kurulum bekleyin.' },
        { re: /Squeeze/i, title: 'Volatilite Sıkışması (Squeeze)', body: 'Fiyat dar bir banda sıkışarak yay enerjisi biriktiriyor; kırılım anında sert yönlü hareket potansiyeli artar.' },
        { re: /Retest/i, title: 'Retest Onayı', body: 'Fiyat kırılım sonrasında kırılan çizgiye geri dönüp test etti ve o seviyeyi başarıyla savundu.' },
        { re: /VCP/i, title: 'VCP (Daralan Oynaklık Tabanı)', body: 'Minervini tarzı daralan geri çekilmeler ve kuruyan hacimle kurumsal birikim tabanı oluştu.' },
        { re: /BOS|CHoCH/i, title: 'Piyasa Yapısı (BOS / CHoCH)', body: 'BOS trend devamı yapı kırılımını, CHoCH ise ana trend karakter değişimini gösterir.' },
        { re: /POC|VWAP/i, title: 'POC / VWAP Hacim Dengesi', body: 'En yoğun işlem bölgesi (POC) ve hacim ağırlıklı ortalama fiyat (VWAP) ile kurulum yönünün uyumu.' },
        { re: /OBV/i, title: 'OBV (Denge Hacmi)', body: 'Fiyat yükselirken hacmin akıllı para tarafından desteklenip desteklenmediğini ölçer.' },
        { re: /Piyasadan Güçlü|Lider/i, title: 'Göreli Güç (RS) Lideri', body: 'Bu varlık kendi ana ABD endeksinden (SPY / QQQ) daha güçlü performans gösteriyor.' },
        { re: /Piyasadan Zayıf/i, title: 'Göreli Güç (RS) Zayıf', body: 'Bu varlık kendi ana endeksinin gerisinde kalıyor; LONG işlemlerde ekstra seçici olun.' },
        { re: /Portföy Yoğunlaşması/i, title: 'Portföy Yoğunlaşması Uyarısı', body: 'Aynı sektör veya aynı yönde birden fazla açık işleminiz var; korelasyon riskini katlamamak için toplam riski sınırlayın.' },
        { re: /İlk Hedef R:R Düşük/i, title: 'İlk Hedef (TP1) R:R Düşük', body: 'TP1 mesafesi Stop-Loss riskine göre dar (<1.05x) — risk/ödül dengesi zayıf; plan işleme uygun sayılmaz.' },
        { re: /0\.65R/i, title: '0.65R MTF Ters Freni', body: 'Üst zaman dilimi işlem yönüne ters olduğunda kaybı sınırlamak için %65 küçültülmüş risk.' },
        { re: /1\.0R/i, title: '1.0R Standart Risk', body: 'Girdiğiniz sabit risk yüzdesiyle standart işlem boyutu.' },
        { re: /^BEKLE$/i, title: 'Plan Durumu: BEKLE', body: 'Kurulum henüz tam olgunlaşmadı; kapanış teyidi, retest veya daha temiz giriş beklenmeli.' }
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

    // Kavram (?) & Sözlük Modalları
    document.addEventListener('click', e => {
        const h = e.target.closest('[data-concept]');
        if (h && h.dataset.concept) {
            hideHoverTip();
            openConceptModal(h.dataset.concept);
        }
    });
    function openGlossary() {
        renderGlossaryTabs();
        renderGlossaryList();
        $('glossaryModal').classList.remove('hidden');
    }

    $('closeConceptTopBtn').addEventListener('click', () => $('conceptModal').classList.add('hidden'));
    $('closeConceptBottomBtn').addEventListener('click', () => $('conceptModal').classList.add('hidden'));
    $('openGlossaryFromConceptBtn').addEventListener('click', () => {
        $('conceptModal').classList.add('hidden');
        openGlossary();
    });
    $('openGlossaryBtn').addEventListener('click', openGlossary);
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
            getLocalDrawings: collectLocalDrawingsMap,
            applyCloudSettings: applyCloudSettingsToApp,
            applyCloudJournal: applyCloudJournalToApp,
            applyCloudAudit: applyCloudAuditToApp,
            applyCloudDrawings: applyCloudDrawingsToApp,
            onStatusChange: info => {
                setCloudUiState(info);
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
