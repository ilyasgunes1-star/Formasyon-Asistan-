// =====================================================================
// ARAÇ ÇUBUĞU SEÇENEKLERİ (YEREL KAYIT/YÜKLEME)
// =====================================================================

import { state } from '../appState.js?v=20261209a2';
import { DEFAULT_OPTS } from '../cloudSyncUtils.js?v=20261209a2';
import { $ } from '../ui/dom.js?v=20261209a2';

const STORAGE_OPTS_KEY = 'fmt_opts_v1';
const STORAGE_SUPERTREND_OPT_KEY = 'ta_supertrend_opt';

export function readToolbarOptsFromDom() {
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

export function applyToolbarOptsToDom(opts) {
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

export function saveLocalOpts() {
    try {
        localStorage.setItem(STORAGE_OPTS_KEY, JSON.stringify({
            pivotN: state.pivotN,
            rsiPeriod: state.rsiPeriod,
            opts: readToolbarOptsFromDom()
        }));
    } catch (e) { /* localStorage erişilemez veya dolu olabilir */ }
}

export function saveLocalSupertrendOpt() {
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

export function loadLocalOpts() {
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
