// =====================================================================
// SİSTEM ÖZ-DENETİM AJANI (OTOMATİK KAYIT, MUM MUM DOĞRULAMA & KARNE)
// =====================================================================

import { state } from '../appState.js?v=20261209a1';
import { scheduleAuditSync } from '../cloudSync.js?v=20261209a1';
import { fetchBars, resolveSource } from '../dataService.js?v=20261209a1';
import { STORAGE_AUDIT_KEY, appendAuditRecordIfNew, buildAuditRecord, buildDeterministicAuditAdvice, computeSelfAuditReport, runSelfAuditAdvisor, verifyAuditRecordWithBars } from '../selfAuditAgent.js?v=20261209a1';
import { $, showToast } from '../ui/dom.js?v=20261209a1';
import { escHtml, fmtPrice } from '../ui/format.js?v=20261209a1';
import { applyingRemoteState, updateCloudUi } from './cloudBridge.js?v=20261209a1';

export function updateAuditCountBadge() {
    const el = $('auditCountBadge');
    if (el) el.textContent = String(state.auditRecords.filter(r => r && !r.isShadow).length);
}

export function loadAuditRecords() {
    try {
        const raw = localStorage.getItem(STORAGE_AUDIT_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        state.auditRecords = Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        state.auditRecords = [];
    }
    updateAuditCountBadge();
}

export function saveAuditRecords() {
    try {
        localStorage.setItem(STORAGE_AUDIT_KEY, JSON.stringify(state.auditRecords));
    } catch (e) { console.warn('[OzDenetimKaydi]', e); }
    updateAuditCountBadge();
    if (!applyingRemoteState) {
        scheduleAuditSync(state.auditRecords);
        updateCloudUi();
    }
}

export function autoRecordChartSignalToAudit(a, bars) {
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

export function autoRecordRadarSignalToAudit(item, bars) {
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

export function verifyAuditRecordsForSymbol(symbol, tf, bars) {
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

export async function verifyAllOpenAuditRecords() {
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
                verifyAuditRecordsForSymbol(symbol, tf, bars);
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

export async function launchAuditAdvisor() {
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

export function renderAuditModal() {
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
        const comp = ca.byComposition;
        const compCell = (label, x) => x && x.closedCount > 0
            ? `${label} (${x.closedCount}): GİR PF <b>${x.entered.profitFactor}</b> • Veto net <b class="${x.vetoed.netVetoEdgeR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${x.vetoed.netVetoEdgeR >= 0 ? '+' : ''}${x.vetoed.netVetoEdgeR}R</b>`
            : `${label}: henüz kapalı kayıt yok`;
        const compositionHtml = comp && ((comp.mixed && comp.mixed.closedCount > 0) || (comp.single && comp.single.closedCount > 0))
            ? `<div class="text-[10px] text-slate-300 font-mono tabular-nums bg-card/60 border border-borderc/60 rounded-lg px-2 py-1">🔀 ${compCell('Karma Kurul', comp.mixed)} &nbsp;|&nbsp; ${compCell('Tek Model', comp.single)}</div>`
            : '';
        const judgeNames = { gemini: 'Gemini', openai: 'ChatGPT', claude: 'Claude' };
        const judgeEntries = Object.entries(ca.byJudgeProvider || {}).filter(([, x]) => x && x.closedCount > 0);
        const judgeHtml = judgeEntries.length
            ? `<div class="text-[10px] text-slate-300 font-mono tabular-nums bg-card/60 border border-borderc/60 rounded-lg px-2 py-1">⚖️ Hakem modeli: ${judgeEntries.map(([p, x]) => compCell(judgeNames[p] || escHtml(p), x)).join(' &nbsp;|&nbsp; ')}</div>`
            : '';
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
                    ${compositionHtml}
                    ${judgeHtml}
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
