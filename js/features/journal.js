// =====================================================================
// SİNYAL GÜNLÜĞÜ (TRADE JOURNAL — localStorage)
// =====================================================================

import { state } from '../appState.js?v=20261209a7';
import { isCloudSynced, syncJournalCreate, syncJournalDelete, syncJournalUpdate } from '../cloudSync.js?v=20261209a7';
import { MAX_JOURNAL_ITEMS, archiveDroppedJournal, trimJournalToMax } from '../cloudSyncUtils.js?v=20261209a7';
import { STORAGE_JOURNAL_KEY, TF_SECONDS, fetchBars, resolveSource } from '../dataService.js?v=20261209a7';
import { classifyAsset } from '../impactEngine.js?v=20261209a7';
import { STORAGE_JOURNAL_SNAPS_KEY, buildSignalSnapshot, journalStatusBadge, renderExpandedSignalModalHtml, renderTrackedSignalCardHtml } from '../journalCardRenderer.js?v=20261209a7';
import { calcJournalSummary, calcPositionSizing, evaluateJournalEntry, findOpenDuplicateJournalEntry, isJournalActiveStatus, journalTrackBlockReason, replayJournalEntry } from '../tradePlanAndBacktest.js?v=20261209a7';
import { $, showToast } from '../ui/dom.js?v=20261209a7';
import { escHtml, fmtPrice } from '../ui/format.js?v=20261209a7';
import { applyingRemoteState, updateCloudUi } from './cloudBridge.js?v=20261209a7';
import { loadSymbol } from '../app.js?v=20261209a7';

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

// Sınırdan düşen kapanmış kayıtların sonuç özeti (G4): isabet / net R istatistiği eski kayıtlar silinince değişmez
const STORAGE_JOURNAL_ARCHIVE_KEY = 'fta_journal_archive_v1';

function readJournalArchive() {
    try {
        const obj = JSON.parse(localStorage.getItem(STORAGE_JOURNAL_ARCHIVE_KEY) || 'null');
        return obj && typeof obj === 'object' ? obj : null;
    } catch (e) {
        return null;
    }
}

function addToJournalArchive(droppedItems) {
    if (!droppedItems.length) return;
    try {
        localStorage.setItem(STORAGE_JOURNAL_ARCHIVE_KEY, JSON.stringify(archiveDroppedJournal(readJournalArchive(), droppedItems)));
    } catch (e) { console.warn('[GunlukArsiv]', e); }
}

/** "Kapalıları temizle": kullanıcı geçmişi bilerek sildiğinde arşiv özeti de sıfırlanır */
export function clearJournalArchive() {
    try { localStorage.removeItem(STORAGE_JOURNAL_ARCHIVE_KEY); } catch (e) {}
}

export function loadJournal() {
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

export function saveJournal() {
    try { localStorage.setItem(STORAGE_JOURNAL_KEY, JSON.stringify(state.journal)); } catch (e) { console.warn('[GunlukKaydi]', e); }
    saveJournalSnapshots();
    updateJournalBadge();
    renderTrackedSignalCards();
}

function updateJournalBadge() {
    const b = $('journalCountBadge');
    if (!b) return;
    const openCount = state.journal.filter(x => isJournalActiveStatus(x.status)).length;
    b.textContent = openCount > 0 ? `${openCount}/${state.journal.length}` : `${state.journal.length}`;
}

export function renderTrackedSignalCards() {
    const grid = $('trackedCardsGrid');
    if (!grid) return;

    const sum = calcJournalSummary(state.journal, readJournalArchive());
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
        if (state.trackedFilter === 'open') return isJournalActiveStatus(tr.status);
        if (state.trackedFilter === 'closed') return !isJournalActiveStatus(tr.status);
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

export function openExpandedCardModal(cardId) {
    const { modal, content } = ensureExpandedCardModal();
    if (!modal || !content) return;
    const tr = state.journal.find(x => String(x.id) === String(cardId));
    if (!tr) return;
    state.expandedCardId = String(tr.id);
    content.innerHTML = renderExpandedSignalModalHtml(tr, state.journalSnapshots[tr.id] || null, fmtPrice, escHtml);
    modal.classList.remove('hidden');
}

export function closeExpandedCardModal() {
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

export function bindExpandedModalEvents(modal) {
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
    if (!isJournalActiveStatus(item.status)) return item;
    // Takip anından itibaren tüm mumlar baştan değerlendirilir (aynı canlı mum tekrar gelse de sonuç değişmez)
    return replayJournalEntry(item, bars, TF_SECONDS[item.tf || '1d'] || 86400);
}

export function syncJournalForActiveSymbol(sym, barsOrLastBar) {
    if (!sym || !barsOrLastBar || !state.journal.length) return;
    const barsArr = Array.isArray(barsOrLastBar) ? barsOrLastBar : [barsOrLastBar];
    if (!barsArr.length) return;
    let changed = false;
    const updatedItems = [];
    state.journal = state.journal.map(item => {
        if (item.symbol === sym && isJournalActiveStatus(item.status)) {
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

export function trackActiveSignal() {
    const a = state.analysis;
    if (!a || !a.plan || !a.pat) {
        showToast('Takibe alınacak aktif işlem planı bulunamadı.', 'warn');
        return;
    }
    const pl = a.plan;
    const blockReason = journalTrackBlockReason(pl);
    if (blockReason) {
        showToast(blockReason, 'warn');
        return;
    }
    const dup = findOpenDuplicateJournalEntry(state.journal, {
        symbol: state.symbol,
        tf: state.timeframe,
        dir: pl.dir,
        patName: a.pat.name,
        entry: pl.entry,
        sl: pl.sl
    });
    if (dup) {
        showToast(`${state.symbol} için bu işlem zaten takipte (${dup.status === 'TP1' ? 'TP1 alındı' : 'açık'}).`, 'warn');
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
        mode: state.riskSizingMode !== 'equity' ? 'budget' : 'equity'
    });
    const fc = a.forecast && a.forecast.ready ? a.forecast : null;
    const fcH = fc ? (fc.horizons[fc.bestHorizon] || fc.horizons[10]) : null;
    const fcDir = fcH ? fcH.direction : null;
    const fcGrade = fc ? fc.confidenceGrade : null;
    const assetSpec = classifyAsset(state.symbol);
    const pendingTrigger = pl.hasBreakout === false;
    // Takibin başladığı mum ve o andaki yüksek/düşük: sonraki değerlendirmelerde bu mumda yalnız bunların
    // ötesine geçen hareket sayılır (takipten önceki gün içi dip/tepe SL/TP sayılmaz)
    const nowMs = Date.now();
    const tfSecNow = TF_SECONDS[state.timeframe] || 86400;
    const curBar = Array.isArray(state.bars) && state.bars.length ? state.bars[state.bars.length - 1] : null;
    const trackBar = curBar && Number(curBar.time) <= nowMs / 1000 && nowMs / 1000 < Number(curBar.time) + tfSecNow
        ? { trackBarTime: Number(curBar.time), trackBarHigh: Number(curBar.high), trackBarLow: Number(curBar.low) }
        : {};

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
        // Kırılım yoksa giriş = beklenen tetik seviyesi: emir dolana kadar PENDING (G2)
        status: pendingTrigger ? 'PENDING' : 'OPEN',
        ...(pendingTrigger ? { pendingTrigger: true } : {}),
        hitTp1: false,
        lastPrice: pl.lastClose,
        liveR: 0,
        realizedR: null,
        ...trackBar,
        createdAt: nowMs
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
    const { kept, droppedIds } = trimJournalToMax(state.journal, MAX_JOURNAL_ITEMS);
    const droppedSet = new Set(droppedIds);
    addToJournalArchive(state.journal.filter(x => x && droppedSet.has(String(x.id))));
    state.journal = kept;
    saveJournal();
    syncJournalCreate(snap ? { ...evaluated, snapshot: snap } : evaluated);
    // Yerelde sınırdan düşen kayıtlar buluttan da silinir (aksi hâlde bulut sınırsız büyür)
    for (const oldId of droppedIds) syncJournalDelete(oldId);
    renderJournalModal();
    updateCloudUi();
    showToast(pendingTrigger
        ? `📌 ${state.symbol} (${pl.dir === 'bull' ? 'LONG' : 'SHORT'}) takibe alındı: tetik ${fmtPrice(pl.entry)} görülünce açılacak.`
        : `📌 ${state.symbol} (${pl.dir === 'bull' ? 'LONG' : 'SHORT'}) takibe alındı ve grafik altına eklendi.`);
}

export function renderJournalModal() {
    const box = $('journalListContainer');
    if (!box) return;
    const sum = calcJournalSummary(state.journal, readJournalArchive());
    if ($('journalTotalVal')) $('journalTotalVal').textContent = sum.total;
    if ($('journalOpenVal')) $('journalOpenVal').textContent = sum.open;
    if ($('journalWinRateVal')) $('journalWinRateVal').textContent = `%${sum.winRate}`;
    if ($('journalNetRVal')) {
        $('journalNetRVal').textContent = `${sum.netR >= 0 ? '+' : ''}${sum.netR.toFixed(2)}R`;
        $('journalNetRVal').className = `font-bold text-xs block mt-0.5 ${
            sum.netR > 0 ? 'text-emerald-400' : sum.netR < 0 ? 'text-rose-400' : 'text-slate-300'
        }`;
    }

    if (!state.journal.length) {
        box.innerHTML = '<div class="text-center py-8 text-slate-400">Henüz takibe alınmış sinyal yok. İşlem Planı kartındaki "📌 Takibe Al" butonuyla ekleyin.</div>';
        return;
    }

    box.innerHTML = state.journal.map(tr => {
        const { cls: stCls, txt: stTxt } = journalStatusBadge(tr.status, { tp1Text: 'TP1 ✓ (BE)', openCls: 'bg-card text-amber-300 border-amber-500/35', exitReason: tr.exitReason });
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

export async function refreshJournalPrices() {
    const openEntries = state.journal.filter(x => isJournalActiveStatus(x.status));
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
        if (!isJournalActiveStatus(item.status)) return item;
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
