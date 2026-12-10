// =====================================================================
// R-BAZLI POZİSYON BOYUTU & BREAKEVEN HESAPLAYICI
// =====================================================================

import { state } from '../appState.js?v=20261210a1';
import { STORAGE_RISK_KEY } from '../dataService.js?v=20261210a1';
import { calcPositionSizing, sizingModeOf } from '../tradePlanAndBacktest.js?v=20261210a1';
import { $ } from '../ui/dom.js?v=20261210a1';
import { fmtMoney, fmtQty } from '../ui/format.js?v=20261210a1';
import { applyingRemoteState, triggerSettingsCloudSync } from './cloudBridge.js?v=20261210a1';

export function updateRiskModeUI() {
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

export function loadRiskConfig() {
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

export function saveRiskConfig() {
    try {
        localStorage.setItem(STORAGE_RISK_KEY, JSON.stringify({
            equity: state.riskEquity,
            riskPct: state.riskPct,
            mode: state.riskSizingMode
        }));
    } catch (e) { /* localStorage dolu veya erişilemez olabilir */ }
    if (!applyingRemoteState) triggerSettingsCloudSync();
}

export function updateRiskSizingUI() {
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
        mode: sizingModeOf(state.riskSizingMode)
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
