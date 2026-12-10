// =====================================================================
// SEMBOL RAPORU KARTI — "Raporu Kopyala" butonu
// Açık sembolün tüm teknik verilerini ve sistemin ürettiği sonuçları
// düz metin olarak panoya kopyalar (istenen yapay zeka sohbetine yapıştırmak için).
// =====================================================================

import { state } from '../appState.js?v=20261210a4';
import { computeActiveOptionsPlan } from '../features/usRegime.js?v=20261210a4';
import { formatReportCardSummary } from '../patternReportCard.js?v=20261210a4';
import { getStockSectorBadgeInfo } from '../sectorRotation.js?v=20261210a4';
import { buildSymbolReport, buildSymbolReportText } from '../symbolReport.js?v=20261210a4';
import { calcPositionSizing, sizingModeOf } from '../tradePlanAndBacktest.js?v=20261210a4';
import { $, copyText, showToast } from '../ui/dom.js?v=20261210a4';

function safe(fn) {
    try {
        return fn();
    } catch (err) {
        console.warn('Sembol raporu parçası atlandı:', err);
        return null;
    }
}

/** Uygulama durumundan açık sembolün rapor metnini üretir; veri yoksa null döner. */
export function buildActiveSymbolReportText() {
    const a = state.analysis;
    if (!a || !state.bars || state.bars.length < 20) return null;
    const pl = a.plan || null;

    const positionSizing = pl ? safe(() => calcPositionSizing({
        equity: state.riskEquity,
        riskPct: state.riskPct,
        entry: pl.entry,
        sl: pl.sl,
        tp1: pl.tp1,
        tp2: pl.tp2,
        dir: pl.dir,
        mode: sizingModeOf(state.riskSizingMode)
    })) : null;

    const report = buildSymbolReport({
        symbol: state.symbol,
        symbolInfo: state.symbolInfo,
        timeframe: state.timeframe,
        source: state.activeSource,
        scaleMode: state.scaleMode,
        bars: state.bars,
        analysis: a,
        mtfData: state.mtfData,
        benchData: state.benchData,
        impactFeed: state.impactFeed,
        patternReportCard: safe(() => formatReportCardSummary(state.activePatternReportCard)),
        positionSizing,
        sizingConfig: { mode: state.riskSizingMode, equity: state.riskEquity, riskPct: state.riskPct },
        optionsPlan: safe(() => computeActiveOptionsPlan()),
        usRegime: state.usTripleRegime,
        flexibleMacroShield: state.flexibleMacroShield,
        sector: safe(() => getStockSectorBadgeInfo(
            state.symbol,
            state.sectorReport,
            state.symbolInfo && state.symbolInfo.sector,
            a.dir === 'bear' ? 'bear' : 'bull'
        ))
    });
    return buildSymbolReportText(report);
}

export function renderSymbolReportCard() {
    const btn = $('copySymbolReportBtn');
    const hint = $('symbolReportHint');
    const hasData = Boolean(state.analysis && state.bars && state.bars.length >= 20);
    if (btn) btn.disabled = !hasData;
    if (hint) {
        hint.textContent = hasData
            ? `${state.symbol} (${String(state.timeframe || '').toUpperCase()}) için formasyon, işlem planı, göstergeler, tahmin, geçmiş test, rejim, opsiyon ve haber verileri tek metin olarak kopyalanır.`
            : 'Bir grafik yüklendiğinde açık sembolün tüm verileri buradan kopyalanabilir.';
    }
}

export function copySymbolReport() {
    const text = buildActiveSymbolReportText();
    if (!text) {
        showToast('Önce bir grafiğin yüklenmesini bekleyin.', 'err');
        return;
    }
    copyText(text, `📋 ${state.symbol} raporu kopyalandı. İstediğiniz yapay zeka sohbetine yapıştırabilirsiniz.`);
    const lbl = $('copySymbolReportBtnText');
    if (lbl) {
        lbl.textContent = 'Kopyalandı ✓';
        clearTimeout(copySymbolReport._t);
        copySymbolReport._t = setTimeout(() => {
            lbl.textContent = 'Raporu Kopyala';
        }, 2000);
    }
}
