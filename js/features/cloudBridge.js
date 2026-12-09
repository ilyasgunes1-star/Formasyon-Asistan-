// =====================================================================
// BULUT SENKRONİZASYONU KÖPRÜSÜ (AYARLAR, GÜNLÜK, DENETİM, KARNE, ÇİZİMLER)
// =====================================================================

import { STORAGE_AI_PROVIDER_KEY } from '../aiAnalyst.js?v=20261208b1';
import { state } from '../appState.js?v=20261208b1';
import { STORAGE_DRAWINGS_PREFIX } from '../chartDrawings.js?v=20261208b1';
import { scheduleSettingsSync } from '../cloudSync.js?v=20261208b1';
import { sanitizeAiMode, sanitizeForecastHorizon, sanitizeHybridExit4h, sanitizePortfolioBtCfg, sanitizePortfolioProfile, sanitizeRadarPrefs, sanitizeRiskSizingMode } from '../cloudSyncUtils.js?v=20261208b1';
import { DEFAULT_WORKER_URL, STORAGE_FAV_KEY, STORAGE_RISK_KEY, STORAGE_WORKER_KEY } from '../dataService.js?v=20261208b1';
import { renderJournalModal, saveJournal } from './journal.js?v=20261208b1';
import { updateRiskSizingUI } from './riskSizing.js?v=20261208b1';
import { renderAuditModal, updateAuditCountBadge } from './selfAudit.js?v=20261208b1';
import { applyToolbarOptsToDom, readToolbarOptsFromDom, saveLocalOpts, saveLocalSupertrendOpt } from './toolbarOptions.js?v=20261208b1';
import { savePatternReportStore } from '../patternReportCard.js?v=20261208b1';
import { getRadarUniverse } from '../radarUniverses.js?v=20261208b1';
import { STORAGE_AUDIT_KEY } from '../selfAuditAgent.js?v=20261208b1';
import { DEFAULT_LONG_ONLY, DEFAULT_PORTFOLIO_PROFILE } from '../strategyConfig.js?v=20261208b1';
import { $ } from '../ui/dom.js?v=20261208b1';
import { renderBatchBacktestReport, renderFavModalList, renderFavoritesBar, renderForecastCard, renderRadarResults, runAnalysis, setScaleMode, updateCurFavButtons, updateRadarUniverseTabsUI, updateUI, updateWorkerUi } from '../app.js?v=20261208b1';
import { renderAiAnalystCard } from './aiAnalystCard.js?v=20261208b1';

// Buluttan gelen veri uygulanırken true; bu sırada yerel değişiklikler tekrar buluta gönderilmez.
export let applyingRemoteState = false;
let cloudUiState = { status: 'signed_out', detail: 'Yerel mod', user: null, configAvailable: false };

export function setCloudUiState(info) {
    cloudUiState = info;
}

export function collectCurrentSettings() {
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

export function collectLocalDrawingsMap() {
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

export function applyCloudAuditToApp(mergedRecords) {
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

export function applyCloudPatternReportToApp(mergedStore) {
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

export function applyCloudDrawingsToApp(drawingsMap) {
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

export function triggerSettingsCloudSync() {
    if (applyingRemoteState) return;
    scheduleSettingsSync(collectCurrentSettings());
    updateCloudUi();
}

export function applyCloudSettingsToApp(cloudData) {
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

export function applyCloudJournalToApp(mergedJournal) {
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

export function updateCloudUi() {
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
