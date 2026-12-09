// =====================================================================
// İŞLEM KOÇU AJANI (GÜNLÜK ÜZERİNDE DAVRANIŞ ANALİZİ)
// =====================================================================

import { state } from '../appState.js?v=20261209a1';
import { getRadarUniverse } from '../radarUniverses.js?v=20261209a1';
import { runTradeCoachAgent } from '../tradeCoachAgent.js?v=20261209a1';
import { $ } from '../ui/dom.js?v=20261209a1';
import { escHtml } from '../ui/format.js?v=20261209a1';

export function renderTradeCoachView() {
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

export async function launchTradeCoachAgent() {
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
