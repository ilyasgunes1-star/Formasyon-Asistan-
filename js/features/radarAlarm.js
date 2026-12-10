// =====================================================================
// RADAR SESLİ ALARM (WEB AUDIO API) & OTOMATİK TARAMA
// =====================================================================

import { state } from '../appState.js?v=20261210a6';
import { radarAlertKey, isRadarItemReady } from '../radarUniverses.js?v=20261210a6';
import { $, showToast } from '../ui/dom.js?v=20261210a6';
import { runFavoritesRadar } from '../app.js?v=20261210a6';

export function playRadarChime() {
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

export function checkRadarAudioAlerts(results, barsBySymbol = null) {
    const soundChk = $('radarSoundAlarm');
    if (!soundChk || !soundChk.checked) return;
    const freshHigh = results.filter(x => {
        // Taze onaylı kırılım: kapanmış mumla kırılım + geçerli plan, kırılım en fazla 1 mum önce
        if (!isRadarItemReady(x)) return false;
        if (Number.isFinite(x.breakoutAge) && x.breakoutAge > 1) return false;
        // Anahtar kırılım mumunun zamanına bağlı (Rd2): yeni mumla kayan dizi indeksi tekrar alarm çaldırıyordu
        const key = radarAlertKey(x, state.timeframe, barsBySymbol && barsBySymbol.get ? barsBySymbol.get(x.symbol) : null);
        if (state.radarAlertedKeys.has(key)) return false;
        state.radarAlertedKeys.add(key);
        return true;
    });
    if (freshHigh.length) {
        playRadarChime();
        const names = freshHigh.slice(0, 3).map(x => `${x.symbol} (${x.dir === 'bear' ? 'SHORT' : 'LONG'})`).join(', ');
        showToast(`🔔 Taze Onaylı Kırılım: ${names}`);
    }
}

export function stopRadarAutoScan() {
    if (state.radarAutoTimer) {
        clearInterval(state.radarAutoTimer);
        state.radarAutoTimer = null;
    }
}

export function syncRadarAutoScan() {
    stopRadarAutoScan();
    const chk = $('radarAutoScan');
    const modal = $('radarModal');
    if (chk && chk.checked && modal && !modal.classList.contains('hidden')) {
        state.radarAutoTimer = setInterval(() => {
            if (!document.hidden && !state.radarScanning && !$('radarModal').classList.contains('hidden')) {
                runFavoritesRadar();
            }
        }, 120000);
    }
}
