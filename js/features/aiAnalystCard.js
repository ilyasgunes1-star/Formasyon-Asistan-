// =====================================================================
// YAPAY ZEKA ANALİST KARTI (CLOUDFLARE WORKER -> GEMINI / CHATGPT) & 4 AJANLI KURUL
// =====================================================================

import { buildCommitteeChatExportPrompt, buildCommitteeContext, runAgentCommittee } from '../agentCommittee.js?v=20261209a1';
import { buildAnalystContext, buildChatExportPrompt, requestAiAnalysis } from '../aiAnalyst.js?v=20261209a1';
import { AI_AUTH_ERROR_CODES } from '../aiAuth.js?v=20261209a1';
import { state } from '../appState.js?v=20261209a1';
import { triggerSettingsCloudSync } from '../features/cloudBridge.js?v=20261209a1';
import { saveAuditRecords } from '../features/selfAudit.js?v=20261209a1';
import { formatReportCardForCommittee } from '../patternReportCard.js?v=20261209a1';
import { attachCommitteeVerdictToAudit, buildCommitteeReliabilityBrief, computeSelfAuditReport } from '../selfAuditAgent.js?v=20261209a1';
import { getCoachEdgeHintForSetup } from '../tradeCoachAgent.js?v=20261209a1';
import { $, copyText, showToast } from '../ui/dom.js?v=20261209a1';
import { escHtml } from '../ui/format.js?v=20261209a1';

function getAiCacheKey() {
    const lastTime = state.bars && state.bars.length ? state.bars[state.bars.length - 1].time : 0;
    return `${state.symbol}|${state.timeframe}|${state.aiProvider}|${lastTime}`;
}

function updateAiProviderButtonsUI() {
    document.querySelectorAll('.ai-prov-btn').forEach(btn => {
        const active = btn.dataset.aiProvider === state.aiProvider;
        btn.className = active
            ? 'ai-prov-btn px-2 py-0.5 rounded-md bg-purple-500/25 text-purple-200 transition'
            : 'ai-prov-btn px-2 py-0.5 rounded-md text-slate-400 hover:text-white transition';
    });
}

function renderCommitteeResultHtml(res) {
    const j = res.judge || {};
    const t = res.technical || {};
    const m = res.macro || {};
    const d = res.devil || {};

    const verdictStyle = j.verdict === 'GİR'
        ? { icon: '✅', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45' }
        : j.verdict === 'PAS GEÇ'
        ? { icon: '⛔', cls: 'bg-rose-500/20 text-rose-200 border-rose-500/45' }
        : { icon: '⏳', cls: 'bg-amber-500/20 text-amber-200 border-amber-500/45' };

    const convCls = j.conviction === 'YÜKSEK'
        ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
        : j.conviction === 'DÜŞÜK'
        ? 'text-rose-300 bg-rose-500/10 border-rose-500/30'
        : 'text-sky-300 bg-sky-500/10 border-sky-500/30';

    const mult = Number.isFinite(Number(j.riskMultiplier)) ? Number(j.riskMultiplier) : 1.0;
    const baseRisk = (state.analysis && state.analysis.adaptiveRisk && Number.isFinite(state.analysis.adaptiveRisk.baseRiskPct))
        ? state.analysis.adaptiveRisk.baseRiskPct
        : state.riskPct;
    const suggestedPct = Number((baseRisk * mult).toFixed(2));
    const applyRiskBtn = (j.verdict !== 'PAS GEÇ' && Number.isFinite(suggestedPct) && suggestedPct > 0)
        ? `<button type="button" data-apply-committee-risk="${suggestedPct}" class="px-1.5 py-0.5 rounded bg-sky-400/20 hover:bg-sky-400/35 border border-sky-400/45 text-sky-200 font-mono text-[9.5px] font-bold transition">${mult}R (%${suggestedPct}) Uygula</button>`
        : `<span class="px-1.5 py-0.5 rounded bg-card border border-borderc text-slate-300 font-mono text-[9.5px]">${mult}R</span>`;

    const provName = p => (p === 'openai' ? 'ChatGPT' : p === 'gemini' ? 'Gemini' : 'Yerel');
    const modeTag = res.mode === 'ai'
        ? (res.mixedCommittee ? 'Karma Kurul (Gemini + ChatGPT)' : `${provName(res.provider)}${res.model ? ` · ${res.model}` : ''}`)
        : res.mode === 'partial_ai'
        ? `${res.mixedCommittee ? 'Karma Kurul' : provName(res.provider)} (Kısmi Yedek)`
        : 'Yerel Ön-Kurul';
    const rms = res.roleModels || {};
    const roleTag = key => {
        const rm = rms[key];
        if (!rm) return '';
        const title = rm.model ? ` title="${escHtml(rm.model)}"` : '';
        const fo = rm.failedOver ? ' ↺' : '';
        return ` <span class="text-[9.5px] font-normal text-slate-400"${title}>· ${escHtml(provName(rm.provider))}${fo}</span>`;
    };
    const timeStr = new Date(res.generatedAt || Date.now()).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

    const stanceTone = s => {
        const up = String(s || '').toUpperCase();
        if (up === 'GÜÇLÜ' || up === 'DESTEKLİYOR' || up === 'DÜŞÜK') return 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35';
        if (up === 'ZAYIF' || up === 'TEHLİKELİ' || up === 'KRİTİK' || up === 'YÜKSEK') return 'text-rose-300 bg-rose-500/15 border-rose-500/35';
        return 'text-amber-200 bg-amber-500/15 border-amber-500/35';
    };

    const briefNote = res.reliabilityBrief && res.reliabilityBrief.ready
        ? `<div class="text-[10px] text-purple-200/90 bg-purple-500/10 border border-purple-500/30 rounded-lg px-2 py-1">🛡️ <b>Meta-Denetmen Hafızası Aktif:</b> Baş Hakem son <b>${res.reliabilityBrief.closedCount}</b> doğrulanmış kurul kaydının ajan güvenilirlik karnesini dikkate aldı.</div>`
        : `<div class="text-[10px] text-slate-400 bg-card/60 border border-borderc/60 rounded-lg px-2 py-1">🛡️ <b>Meta-Denetmen:</b> Bu kurul kararı Öz-Denetim defterine mühürlendi; gerçek mumlarla izlenerek ajan karnesi oluşturulacak (${res.reliabilityBrief ? res.reliabilityBrief.closedCount : 0}/15 kapalı kayıt).</div>`;

    const fallbackWarn = res.fallbackReason
        ? `<div class="text-[10px] text-amber-200 bg-amber-500/10 border border-amber-500/35 rounded-lg px-2 py-1">ℹ ${escHtml(res.fallbackReason)}</div>`
        : '';

    const guardrails = Array.isArray(res.guardrails) ? res.guardrails : [];
    const guardrailNote = guardrails.length
        ? `<div class="text-[10px] text-rose-200/90 bg-rose-500/15 border border-rose-500/40 rounded-lg px-2 py-1 space-y-0.5"><div><b>🛡️ Güvenlik Rayı Devrede${j.guardrailOverride ? ` (AI kararı: ${escHtml(j.originalVerdict || '-')})` : ''}:</b></div><ul class="space-y-0.5">${guardrails.map(g => `<li>• ${escHtml(g.text)}</li>`).join('')}</ul></div>`
        : '';

    return `
        <div class="space-y-2.5">
            <!-- ⚖️ BAŞ PORTFÖY HAKEMİ KARAR KARTI -->
            <div class="p-2.5 rounded-xl bg-gradient-to-br from-purple-500/12 via-appbg/90 to-cyan-500/10 border border-cyan-500/40 space-y-2">
                <div class="flex items-center justify-between gap-1.5 flex-wrap">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="px-2.5 py-0.5 rounded-lg border font-mono text-xs font-extrabold ${verdictStyle.cls}">${verdictStyle.icon} ${escHtml(j.verdict || 'BEKLE')}</span>
                        <span class="px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${convCls}">İnanç: ${escHtml(j.conviction || 'ORTA')}</span>
                        ${applyRiskBtn}
                    </div>
                    <span class="font-mono text-[9.5px] text-slate-400">⚖️ Baş Hakem${rms.judge ? ` (${escHtml(provName(rms.judge.provider))})` : ''} · ${escHtml(modeTag)} · ${timeStr}</span>
                </div>
                <div class="font-bold text-white text-xs leading-snug">${escHtml(j.headline || '')}</div>
                ${j.consensusSummary ? `<p class="text-[11px] text-slate-300 leading-relaxed">${escHtml(j.consensusSummary)}</p>` : ''}
                ${j.devilRuling ? `<div class="text-[10.5px] text-amber-200/95 bg-amber-500/8 border border-amber-500/25 rounded-lg px-2 py-1"><b>😈 İtiraz Hükmü:</b> ${escHtml(j.devilRuling)}</div>` : ''}
                ${j.executionPlan ? `<div class="text-[10.5px] text-sky-100 bg-sky-500/10 border border-sky-500/30 rounded-lg px-2 py-1"><b>🎯 Uygulama (%20/%80):</b> ${escHtml(j.executionPlan)}</div>` : ''}
                ${j.invalidation ? `<div class="text-[10px] text-rose-200/90"><b>✖ Geçersizlik:</b> ${escHtml(j.invalidation)}</div>` : ''}
            </div>

            ${guardrailNote}
            ${fallbackWarn}
            ${briefNote}

            <!-- 3 UZMAN AJAN RAPORLARI -->
            <div class="space-y-1.5">
                <details open class="rounded-xl bg-card/70 border border-borderc/80 overflow-hidden">
                    <summary class="px-2.5 py-1.5 cursor-pointer flex items-center justify-between gap-2 text-[11px] font-bold text-slate-200 hover:bg-hoverc/50 select-none">
                        <span>📊 1. Teknik &amp; Yapı Ajanı <span class="text-[9.5px] font-normal text-cyan-300">(+ Bağımsız 2. Göz)</span>${roleTag('technical')}</span>
                        <span class="px-1.5 py-0.5 rounded border font-mono text-[9.5px] ${stanceTone(t.stance)}">${escHtml(t.stance || 'BELİRSİZ')}</span>
                    </summary>
                    <div class="px-2.5 pb-2 pt-1 space-y-1 text-[11px] text-slate-300 border-t border-borderc/50">
                        <p class="leading-snug">${escHtml(t.thesis || '')}</p>
                        ${t.secondEye && t.secondEye.length ? `<ul class="space-y-0.5 text-[10.5px] text-cyan-200/95">${t.secondEye.map(x => `<li>👁️ ${escHtml(x)}</li>`).join('')}</ul>` : ''}
                        ${t.entryTrigger ? `<div class="text-[10px] text-slate-400 font-mono">Tetik: ${escHtml(t.entryTrigger)}</div>` : ''}
                    </div>
                </details>

                <details class="rounded-xl bg-card/70 border border-borderc/80 overflow-hidden">
                    <summary class="px-2.5 py-1.5 cursor-pointer flex items-center justify-between gap-2 text-[11px] font-bold text-slate-200 hover:bg-hoverc/50 select-none">
                        <span>📰 2. Haber &amp; Makro Ajanı${roleTag('macro')}</span>
                        <span class="px-1.5 py-0.5 rounded border font-mono text-[9.5px] ${stanceTone(m.stance)}">${escHtml(m.stance || 'NÖTR')} · Olay: ${escHtml(m.eventRisk || 'ORTA')}</span>
                    </summary>
                    <div class="px-2.5 pb-2 pt-1 space-y-1 text-[11px] text-slate-300 border-t border-borderc/50">
                        <p class="leading-snug">${escHtml(m.newsNuance || '')}</p>
                        ${m.macroTailwind ? `<p class="text-[10.5px] text-slate-400">${escHtml(m.macroTailwind)}</p>` : ''}
                        ${m.catalysts && m.catalysts.length ? `<ul class="space-y-0.5 text-[10.5px] text-sky-200/90">${m.catalysts.map(x => `<li>• ${escHtml(x)}</li>`).join('')}</ul>` : ''}
                    </div>
                </details>

                <details open class="rounded-xl bg-rose-950/20 border border-rose-500/35 overflow-hidden">
                    <summary class="px-2.5 py-1.5 cursor-pointer flex items-center justify-between gap-2 text-[11px] font-bold text-rose-200 hover:bg-rose-500/10 select-none">
                        <span>😈 3. Şeytanın Avukatı (Risk &amp; İtiraz)${roleTag('devil')}</span>
                        <span class="px-1.5 py-0.5 rounded border font-mono text-[9.5px] ${stanceTone(d.riskLevel)}">${d.killSwitch ? '🚨 KILL-SWITCH · ' : ''}Risk: ${escHtml(d.riskLevel || 'ORTA')}</span>
                    </summary>
                    <div class="px-2.5 pb-2 pt-1 space-y-1 text-[11px] text-slate-300 border-t border-rose-500/20">
                        ${d.killSwitch && d.killReason ? `<div class="text-[10.5px] font-bold text-rose-300 bg-rose-500/15 border border-rose-500/40 rounded-lg px-2 py-1">🚨 Kritik İptal Gerekçesi: ${escHtml(d.killReason)}</div>` : ''}
                        ${d.objections && d.objections.length ? `<ul class="space-y-0.5 text-[10.5px] text-rose-100/90">${d.objections.map(x => `<li>⚠ ${escHtml(x)}</li>`).join('')}</ul>` : ''}
                        ${d.failureScenario ? `<div class="text-[10px] text-slate-400"><b>Çöküş Senaryosu:</b> ${escHtml(d.failureScenario)}</div>` : ''}
                    </div>
                </details>
            </div>
            <div class="text-[10px] text-slate-500 pt-0.5">Karar destek ve eğitim amaçlıdır; yatırım tavsiyesi değildir.</div>
        </div>`;
}

export function renderAiAnalystCard() {
    const out = $('aiAnalystOutput');
    const btn = $('runAiAnalysisBtn');
    const btnTxt = $('runAiAnalysisBtnText');
    const cBtn = $('runCommitteeBtn');
    const cBtnTxt = $('runCommitteeBtnText');
    if (!out) return;
    updateAiProviderButtonsUI();

    const key = getAiCacheKey();
    const cachedFast = state.aiCache.get(key);
    const cachedCommittee = state.committeeCache.get(key);
    const hasData = Boolean(state.analysis && state.bars && state.bars.length >= 20);

    if (btn) btn.disabled = state.aiLoading || !hasData;
    if (cBtn) cBtn.disabled = state.aiLoading || !hasData;
    if (btnTxt) {
        btnTxt.textContent = (state.aiLoading && state.aiMode === 'fast') ? 'Çalışıyor...' : 'Hızlı';
    }
    if (cBtnTxt) {
        cBtnTxt.textContent = (state.aiLoading && state.aiMode === 'committee')
            ? 'Kurul İnceliyor...'
            : cachedCommittee
            ? 'Kurulu Yenile'
            : '4 Ajanlı Kurul';
    }

    if (state.aiLoading) {
        const provLabel = state.aiProvider === 'gemini' ? 'Gemini' : state.aiProvider === 'openai' ? 'ChatGPT' : 'Oto (Karma: Gemini + ChatGPT)';
        const statusMsg = state.aiProgressText || `${state.symbol} (${state.timeframe.toUpperCase()}) verileri ${provLabel} ile yorumlanıyor...`;
        out.innerHTML = `
            <div class="space-y-2 py-1 animate-pulse">
                <div class="flex items-center gap-2 text-cyan-200 font-semibold text-[11px]">
                    <span class="w-3 h-3 border-2 border-cyan-400/30 border-t-cyan-300 rounded-full animate-spin inline-block"></span>
                    <span>${escHtml(statusMsg)}</span>
                </div>
                <div class="h-2.5 bg-card rounded w-5/6"></div>
                <div class="h-2.5 bg-card rounded w-full"></div>
                <div class="h-2.5 bg-card rounded w-2/3"></div>
            </div>`;
        return;
    }

    if (state.aiLastError && state.aiLastError.key === key) {
        const err = state.aiLastError;
        const needsSetup = err.code === 'NO_WORKER' || err.code === 'WORKER_UPGRADE_NEEDED' || err.code === 'NO_API_KEY';
        const needsCloudSignIn = AI_AUTH_ERROR_CODES.includes(err.code);
        out.innerHTML = `
            <div class="space-y-2 text-[11px]">
                <div class="text-rose-300 font-semibold">⚠ ${escHtml(err.message)}</div>
                ${needsSetup ? `
                <button type="button" data-open-worker="1" class="px-2.5 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 font-bold transition">
                    ⚙ Worker &amp; YZ Kurulumunu Aç
                </button>` : ''}
                ${needsCloudSignIn ? `
                <button type="button" data-open-cloud="1" class="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-bold transition">
                    ☁ Bulut Girişini Aç
                </button>` : ''}
            </div>`;
        return;
    }

    if (state.aiMode === 'committee' && cachedCommittee) {
        out.innerHTML = renderCommitteeResultHtml(cachedCommittee);
        return;
    }
    const cached = cachedFast || (cachedCommittee ? null : null);
    if (!cached && cachedCommittee) {
        out.innerHTML = renderCommitteeResultHtml(cachedCommittee);
        return;
    }

    if (!cached) {
        out.innerHTML = `
            <div class="text-[11px] text-slate-400 leading-relaxed">
                <b class="text-cyan-300">🧠 4 Ajanlı Kurul</b> (Teknik + Haber/Makro + Şeytanın Avukatı → Baş Hakem) veya <b class="text-purple-200">⚡ Hızlı Analist</b> ile <b class="text-slate-200">${escHtml(state.symbol || 'bu grafik')}</b> için tek tıkla karar üretin; kararlar Öz-Denetim Meta-Denetmeni tarafından gerçek mumlarla ölçülür.
            </div>`;
        return;
    }

    const p = cached.parsed;
    const decStyle = p.decision === 'GİR'
        ? { icon: '✅', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45' }
        : p.decision === 'PAS GEÇ'
        ? { icon: '⛔', cls: 'bg-rose-500/20 text-rose-200 border-rose-500/45' }
        : { icon: '⏳', cls: 'bg-amber-500/20 text-amber-200 border-amber-500/45' };

    const confCls = p.confidence === 'Yüksek'
        ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
        : p.confidence === 'Düşük'
        ? 'text-rose-300 bg-rose-500/10 border-rose-500/30'
        : 'text-sky-300 bg-sky-500/10 border-sky-500/30';

    const provName = cached.provider === 'openai' ? 'ChatGPT' : 'Gemini';
    const timeStr = new Date(cached.generatedAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

    const strengthsHtml = p.strengths && p.strengths.length ? `
        <div class="p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/25 space-y-1">
            <div class="text-[10px] font-bold text-emerald-300 uppercase tracking-wider">💪 Güçlü Yanlar</div>
            <ul class="space-y-1 text-[11px] text-slate-200">
                ${p.strengths.map(item => `<li class="flex items-start gap-1.5"><span class="text-emerald-400 shrink-0">•</span><span>${escHtml(item)}</span></li>`).join('')}
            </ul>
        </div>` : '';

    const hiddenOppHtml = p.hiddenOpportunities && p.hiddenOpportunities.length ? `
        <div class="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 space-y-1">
            <div class="text-[10px] font-bold text-cyan-300 uppercase tracking-wider">👁️ Gözden Kaçabilecek Fırsatlar</div>
            <ul class="space-y-1 text-[11px] text-slate-200">
                ${p.hiddenOpportunities.map(item => `<li class="flex items-start gap-1.5"><span class="text-cyan-400 shrink-0">✦</span><span>${escHtml(item)}</span></li>`).join('')}
            </ul>
        </div>` : '';

    const risksHtml = p.risks && p.risks.length ? `
        <div class="p-2.5 rounded-xl bg-rose-500/8 border border-rose-500/25 space-y-1">
            <div class="text-[10px] font-bold text-rose-300 uppercase tracking-wider">⚠️ Açık Riskler</div>
            <ul class="space-y-1 text-[11px] text-slate-200">
                ${p.risks.map(item => `<li class="flex items-start gap-1.5"><span class="text-rose-400 shrink-0">•</span><span>${escHtml(item)}</span></li>`).join('')}
            </ul>
        </div>` : '';

    const blindSpotsHtml = p.blindSpots && p.blindSpots.length ? `
        <div class="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
            <div class="text-[10px] font-bold text-amber-300 uppercase tracking-wider">🕵️ Kör Noktalar &amp; Gizli Tuzaklar</div>
            <ul class="space-y-1 text-[11px] text-slate-200">
                ${p.blindSpots.map(item => `<li class="flex items-start gap-1.5"><span class="text-amber-400 shrink-0">!</span><span>${escHtml(item)}</span></li>`).join('')}
            </ul>
        </div>` : '';

    const actionHtml = p.actionPlan ? `
        <div class="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-0.5">
            <div class="text-[10px] font-bold text-sky-300 uppercase tracking-wider">🎯 Uygulama Notu</div>
            <p class="text-[11px] text-slate-200 leading-snug">${escHtml(p.actionPlan)}</p>
        </div>` : '';

    const altScenarioHtml = p.alternativeScenario ? `
        <div class="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/30 space-y-0.5">
            <div class="text-[10px] font-bold text-purple-300 uppercase tracking-wider">🔄 B Planı (Alternatif Senaryo)</div>
            <p class="text-[11px] text-slate-200 leading-snug">${escHtml(p.alternativeScenario)}</p>
        </div>` : '';

    const newsHtml = p.newsNote ? `
        <div class="p-2 rounded-xl bg-card/80 border border-borderc/80 text-[11px] text-slate-300 leading-snug">
            <span class="font-bold text-cyan-300">📰 Haber &amp; Piyasa:</span> ${escHtml(p.newsNote)}
        </div>` : '';

    out.innerHTML = `
        <div class="space-y-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2.5 py-0.5 rounded-lg border font-mono text-xs font-extrabold ${decStyle.cls}">${decStyle.icon} ${escHtml(p.decision)}</span>
                    <span class="px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${confCls}">Güven: ${escHtml(p.confidence)}</span>
                </div>
                <span class="font-mono text-[10px] text-slate-400">⚡ ${escHtml(provName)}${cached.model ? ` · ${escHtml(cached.model)}` : ''} · ${timeStr}</span>
            </div>
            <div class="space-y-1">
                <div class="font-bold text-white text-xs leading-snug">${escHtml(p.headline)}</div>
                <p class="text-[11px] text-slate-300 leading-relaxed">${escHtml(p.summary)}</p>
            </div>
            ${strengthsHtml}
            ${hiddenOppHtml}
            ${risksHtml}
            ${blindSpotsHtml}
            ${actionHtml}
            ${altScenarioHtml}
            ${newsHtml}
            <div class="text-[10px] text-slate-500 pt-0.5">Karar destek ve eğitim amaçlıdır; yatırım tavsiyesi değildir.</div>
        </div>`;
}

export async function runCommitteeAnalysis() {
    if (!state.analysis || !state.bars || state.bars.length < 20) {
        showToast('Önce bir grafiğin yüklenmesini bekleyin.', 'err');
        return;
    }
    const key = getAiCacheKey();
    state.committeeCache.delete(key);

    const seq = ++state.aiSeq;
    const prevAiMode = state.aiMode;
    state.aiMode = 'committee';
    if (prevAiMode !== state.aiMode) triggerSettingsCloudSync();
    state.aiLoading = true;
    state.aiLastError = null;
    state.aiProgressText = 'Tur 1/2: Teknik, Haber/Makro ve Şeytanın Avukatı paralel inceliyor...';
    renderAiAnalystCard();

    try {
        const a = state.analysis;
        const analystContext = buildAnalystContext({
            symbol: state.symbol,
            symbolInfo: state.symbolInfo,
            timeframe: state.timeframe,
            source: state.activeSource,
            scaleMode: state.scaleMode,
            bars: state.bars,
            analysis: a,
            mtfData: state.mtfData,
            benchData: state.benchData,
            impactFeed: state.impactFeed
        });

        const auditReport = computeSelfAuditReport(state.auditRecords);
        const reliabilityBrief = buildCommitteeReliabilityBrief(auditReport);
        const coachHint = getCoachEdgeHintForSetup(state.journal, {
            patName: a.pat ? a.pat.name : null,
            dir: a.plan ? a.plan.dir : null,
            symbol: state.symbol
        });
        const auditSummary = auditReport.closedCount >= 5 ? {
            closedCount: auditReport.closedCount,
            winRate: auditReport.winRate,
            profitFactor: auditReport.profitFactor,
            stopHuntRatePct: auditReport.stopHuntRatePct,
            driftStatus: auditReport.drift ? auditReport.drift.status : 'insufficient'
        } : null;

        const committeeContext = buildCommitteeContext({
            analystContext,
            bars: state.bars,
            coachHint,
            auditSummary,
            adaptiveRisk: a.adaptiveRisk || null,
            impactFeed: state.impactFeed,
            patternReportCard: formatReportCardForCommittee(state.activePatternReportCard)
        });

        const result = await runAgentCommittee({
            workerUrl: state.workerUrl,
            provider: state.aiProvider,
            committeeContext,
            reliabilityBrief,
            onProgress: ({ text }) => {
                if (seq !== state.aiSeq) return;
                state.aiProgressText = text;
                renderAiAnalystCard();
            }
        });
        if (seq !== state.aiSeq) return;

        state.committeeCache.set(key, result);
        state.aiLoading = false;
        state.aiProgressText = '';

        // Öz-Denetim Meta-Denetmenine Kurul kararını ve 3 uzman duruşunu mühürle (CSV harici)
        if (state.activeSource !== 'CSV' && a.pat && a.plan) {
            const lastBar = state.bars[state.bars.length - 1];
            const stampRes = attachCommitteeVerdictToAudit(state.auditRecords, {
                symbol: state.symbol,
                tf: state.timeframe,
                dir: a.plan.dir,
                patName: a.pat.name,
                signalBarTime: lastBar ? lastBar.time : null,
                committeeResult: result,
                fallbackRecordArgs: {
                    symbol: state.symbol,
                    tf: state.timeframe,
                    source: 'chart',
                    signalBarTime: lastBar ? lastBar.time : null,
                    price: lastBar ? lastBar.close : a.plan.entry,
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
                    }
                }
            });
            if (stampRes.attached) {
                state.auditRecords = stampRes.records;
                saveAuditRecords();
            }
        }

        renderAiAnalystCard();
    } catch (err) {
        if (seq !== state.aiSeq) return;
        state.aiLoading = false;
        state.aiProgressText = '';
        state.aiLastError = {
            key,
            code: (err && err.code) || 'ERROR',
            message: (err && err.message) || '4 Ajanlı Kurul çalıştırılamadı.'
        };
        renderAiAnalystCard();
    }
}

export async function runAiAnalyst(forceRefresh = false) {
    if (!state.analysis || !state.bars || state.bars.length < 20) {
        showToast('Önce bir grafiğin yüklenmesini bekleyin.', 'err');
        return;
    }
    const key = getAiCacheKey();
    if (!forceRefresh && state.aiCache.has(key)) {
        state.aiCache.delete(key);
    }

    const seq = ++state.aiSeq;
    const prevAiMode = state.aiMode;
    state.aiMode = 'fast';
    if (prevAiMode !== state.aiMode) triggerSettingsCloudSync();
    state.aiLoading = true;
    state.aiProgressText = '';
    state.aiLastError = null;
    renderAiAnalystCard();

    try {
        const context = buildAnalystContext({
            symbol: state.symbol,
            symbolInfo: state.symbolInfo,
            timeframe: state.timeframe,
            source: state.activeSource,
            scaleMode: state.scaleMode,
            bars: state.bars,
            analysis: state.analysis,
            mtfData: state.mtfData,
            benchData: state.benchData,
            impactFeed: state.impactFeed
        });
        const result = await requestAiAnalysis({
            workerUrl: state.workerUrl,
            provider: state.aiProvider,
            context
        });
        if (seq !== state.aiSeq) return;
        state.aiCache.set(key, result);
        state.aiLoading = false;
        renderAiAnalystCard();
    } catch (err) {
        if (seq !== state.aiSeq) return;
        state.aiLoading = false;
        state.aiLastError = {
            key,
            code: (err && err.code) || 'ERROR',
            message: (err && err.message) || 'Yapay zeka yorumu alınamadı.'
        };
        renderAiAnalystCard();
    }
}

export function copyAiPromptForChat() {
    if (!state.analysis || !state.bars || state.bars.length < 20) {
        showToast('Önce bir grafiğin yüklenmesini bekleyin.', 'err');
        return;
    }
    const a = state.analysis;
    const analystContext = buildAnalystContext({
        symbol: state.symbol,
        symbolInfo: state.symbolInfo,
        timeframe: state.timeframe,
        source: state.activeSource,
        scaleMode: state.scaleMode,
        bars: state.bars,
        analysis: a,
        mtfData: state.mtfData,
        benchData: state.benchData,
        impactFeed: state.impactFeed
    });

    let promptText;
    if (state.aiMode === 'fast') {
        promptText = buildChatExportPrompt(analystContext);
    } else {
        const auditReport = computeSelfAuditReport(state.auditRecords);
        const reliabilityBrief = buildCommitteeReliabilityBrief(auditReport);
        const coachHint = getCoachEdgeHintForSetup(state.journal, {
            patName: a.pat ? a.pat.name : null,
            dir: a.plan ? a.plan.dir : null,
            symbol: state.symbol
        });
        const committeeContext = buildCommitteeContext({
            analystContext,
            bars: state.bars,
            coachHint,
            adaptiveRisk: a.adaptiveRisk || null,
            impactFeed: state.impactFeed,
            patternReportCard: formatReportCardForCommittee(state.activePatternReportCard)
        });
        promptText = buildCommitteeChatExportPrompt(committeeContext, reliabilityBrief);
    }

    copyText(
        promptText,
        `📋 ${state.symbol} ${state.aiMode === 'fast' ? 'analiz' : '4 Ajanlı Kurul'} paketi kopyalandı! Gemini, ChatGPT veya Claude sohbetine yapıştırabilirsiniz.`
    );
    const lbl = $('copyAiPromptBtnText');
    if (lbl) {
        lbl.textContent = 'Kopyalandı ✓';
        clearTimeout(copyAiPromptForChat._t);
        copyAiPromptForChat._t = setTimeout(() => {
            lbl.textContent = 'Kopyala';
        }, 2000);
    }
}
