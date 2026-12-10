// =====================================================================
// CSV YÜKLEYİCİ
// =====================================================================

import { state } from '../appState.js?v=20261210a2';
import { parseCsvText } from '../dataService.js?v=20261210a2';
import { $, showToast } from '../ui/dom.js?v=20261210a2';
import { runAnalysis, stopAutoRefresh, updateLiveBadge, updateManualBanner } from '../app.js?v=20261210a2';

export function handleCsvUpload(file) {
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
