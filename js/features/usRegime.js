// =====================================================================
// ÜÇLÜ ABD PİYASA REJİMİ KALKANI (SPY • QQQ • ^VIX), SEKTÖR PUSULASI & OPSİYON KONTRAT REHBERİ
// =====================================================================

import { state } from '../appState.js?v=20261210a3';
import { fetchBenchmarkCached, fetchYahooBars } from '../dataService.js?v=20261210a3';
import { buildOptionsContractPlan } from '../optionsPlanner.js?v=20261210a3';
import { evaluateFlexibleMacroShield, evaluateUsTripleRegime } from '../portfolioBacktest.js?v=20261210a3';
import { US_SECTOR_ETFS, getStockSectorBadgeInfo, rankUsSectors } from '../sectorRotation.js?v=20261210a3';
import { $ } from '../ui/dom.js?v=20261210a3';
import { escHtml, fmtPrice } from '../ui/format.js?v=20261210a3';
import { renderRadarResults } from '../app.js?v=20261210a3';

function renderUsTripleRegimeBar() {
    const r = state.usTripleRegime;
    const verdictEl = $('usRegimeVerdictPill');
    const spyEl = $('usRegimeSpyPill');
    const qqqEl = $('usRegimeQqqPill');
    const vixEl = $('usRegimeVixPill');
    const noteEl = $('usRegimeOptionsNote');
    if (!verdictEl) return;

    if (!r) {
        verdictEl.textContent = 'Worker bekleniyor';
        verdictEl.className = 'px-2 py-0.5 rounded-md border border-borderc bg-card text-slate-400 font-mono text-[10px] font-bold';
        return;
    }

    const vCls = r.tone === 'emerald'
        ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/45'
        : r.tone === 'rose'
            ? 'bg-rose-500/20 text-rose-200 border-rose-500/45'
            : 'bg-amber-500/15 text-amber-200 border-amber-500/45';
    verdictEl.textContent = r.badge;
    verdictEl.className = `px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${vCls}`;
    verdictEl.dataset.tipTitle = '🛡️ Üçlü ABD Rejim Kararı';
    verdictEl.dataset.tip = r.guidance;

    const fmtIdxPill = (el, idx) => {
        if (!el) return;
        if (!idx) { el.textContent = `${el.id.includes('Spy') ? 'SPY' : 'QQQ'}: —`; return; }
        const ok = idx.above50 === true;
        const sgn = idx.dist50Pct >= 0 ? '+' : '';
        el.textContent = `${idx.symbol} ${ok ? '▲' : '▼'} ${sgn}${idx.dist50Pct}% EMA50`;
        el.className = `px-2 py-0.5 rounded-md border font-mono text-[10px] font-semibold ${ok ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/35' : 'bg-rose-500/12 text-rose-300 border-rose-500/35'}`;
    };
    fmtIdxPill(spyEl, r.spy);
    fmtIdxPill(qqqEl, r.qqq);

    if (vixEl) {
        if (r.vix) {
            const vixToneCls = r.vix.band === 'low'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/35'
                : r.vix.band === 'high'
                    ? 'bg-rose-500/15 text-rose-200 border-rose-500/45 font-bold'
                    : 'bg-sky-500/10 text-sky-300 border-sky-500/35';
            vixEl.textContent = r.vix.label;
            vixEl.className = `px-2 py-0.5 rounded-md border font-mono text-[10px] ${vixToneCls}`;
            vixEl.dataset.tipTitle = '^VIX Korku & Opsiyon Primi';
            vixEl.dataset.tip = r.vix.optionsNote;
        } else {
            vixEl.textContent = 'VIX: —';
        }
    }
    if (noteEl) noteEl.textContent = r.optionsNote || r.guidance || '';

    const flexEl = $('flexMacroShieldPill');
    const flex = state.flexibleMacroShield;
    if (flexEl && flex) {
        const fCls = flex.tone === 'emerald'
            ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/45'
            : flex.tone === 'rose'
                ? 'bg-rose-500/20 text-rose-200 border-rose-500/45'
                : 'bg-card text-slate-300 border-borderc';
        flexEl.textContent = flex.badge;
        flexEl.className = `px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${fCls}`;
        flexEl.dataset.tipTitle = '🛡️ Esnek Makro Kalkan (Faz 4)';
        flexEl.dataset.tip = flex.summary;
    }
}

export function renderHudSectorBadge() {
    const hudEl = $('hudSectorBadge');
    const activeDir = (state.analysis && state.analysis.dir) || 'bull';
    const secInfo = getStockSectorBadgeInfo(state.symbol, state.sectorReport, state.symbolInfo && state.symbolInfo.sector, activeDir);
    if (hudEl) {
        if (!secInfo) {
            hudEl.classList.add('hidden');
            hudEl.textContent = '';
        } else {
            const cls = secInfo.tone === 'emerald'
                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40'
                : secInfo.tone === 'rose'
                    ? 'bg-rose-500/15 text-rose-200 border-rose-500/40'
                    : 'bg-slate-500/15 text-slate-300 border-slate-500/35';
            hudEl.textContent = secInfo.shortBadge;
            hudEl.className = `text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${cls}`;
            hudEl.dataset.tipTitle = secInfo.fullBadge;
            hudEl.dataset.tip = secInfo.tip;
        }
    }
    const row = $('shieldBadgesRow');
    if (row) {
        const existing = row.querySelector('[data-active-sector-shield="1"]');
        if (!secInfo) {
            if (existing) existing.remove();
        } else {
            const secCls = secInfo.tone === 'emerald'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : secInfo.tone === 'rose'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    : 'bg-slate-500/15 text-slate-300 border-slate-500/35';
            const html = `<span data-active-sector-shield="1" class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${secCls}" data-tip-title="${escHtml(secInfo.fullBadge)}" data-tip="${escHtml(secInfo.tip)}">${escHtml(secInfo.fullBadge)}</span>`;
            if (existing) {
                existing.outerHTML = html;
            } else if (state.analysis) {
                row.insertAdjacentHTML('afterbegin', html);
            }
        }
    }
}

export function toggleSectorCompassDrawer(forceOpen = null) {
    const drawer = $('usSectorCompassDrawer');
    const caret = $('sectorCompassCaret');
    if (!drawer) return;
    state.sectorCompassOpen = forceOpen === null ? !state.sectorCompassOpen : Boolean(forceOpen);
    drawer.classList.toggle('hidden', !state.sectorCompassOpen);
    if (caret) caret.textContent = state.sectorCompassOpen ? '▴' : '▾';
}

function renderSectorCompassUI() {
    const pillEl = $('usSectorLeadersPill');
    const gridEl = $('usSectorCompassGrid');
    const metaEl = $('usSectorCompassMeta');
    const rep = state.sectorReport;

    if (!rep || !rep.ready) {
        if (pillEl) {
            pillEl.textContent = state.workerUrl ? '🔥 Liderler: Yükleniyor...' : '📊 Sektör Pusulası';
        }
        if (gridEl && !gridEl.innerHTML.trim()) {
            gridEl.innerHTML = '<div class="col-span-full text-[11px] text-slate-400 py-2">12 ABD Sektör ETF verisi SPY karşısında hesaplanıyor...</div>';
        }
        renderHudSectorBadge();
        return;
    }

    if (pillEl) {
        const top3 = (rep.leaders.length ? rep.leaders : rep.list.slice(0, 3)).slice(0, 3);
        const topTxt = top3.map(x => `${x.etf}${x.rs20 >= 0 ? '+' : ''}${x.rs20}%`).join(' • ');
        const lagTxt = rep.lagging.slice(-3).map(x => x.etf).join(', ') || 'Yok';
        pillEl.textContent = rep.leaders.length
            ? `🔥 Liderler: ${topTxt}`
            : `📊 En Güçlüler: ${topTxt}`;
        pillEl.className = rep.leaders.length
            ? 'px-2 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-200 font-mono text-[10px] font-bold transition'
            : 'px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/20 text-amber-200 font-mono text-[10px] font-semibold transition';
        pillEl.dataset.tipTitle = '🔥 ABD Sektör Liderliği Pusulası (20g RS vs SPY)';
        pillEl.dataset.tip = `En güçlü sektörler: ${top3.map(x => `${x.name} (${x.etf} ${x.rs20 >= 0 ? '+' : ''}${x.rs20}%)`).join(', ')}. Zayıf sektörler: ${lagTxt}. 12 sektörün ısı haritasını açmak için tıklayın.`;
    }

    if (metaEl) {
        const s20 = `${rep.spyRet20 >= 0 ? '+' : ''}${rep.spyRet20}%`;
        const s60 = `${rep.spyRet60 >= 0 ? '+' : ''}${rep.spyRet60}%`;
        metaEl.textContent = `SPY Baz: 20g ${s20} • 60g ${s60} | ETF'e tıkla → grafiğini aç`;
    }

    if (gridEl) {
        gridEl.innerHTML = rep.list.map(sec => {
            const cardCls = sec.tier === 'leader'
                ? 'bg-emerald-500/12 border-emerald-500/40 hover:bg-emerald-500/20'
                : sec.tier === 'lagging'
                    ? 'bg-rose-500/10 border-rose-500/35 hover:bg-rose-500/18'
                    : 'bg-card/80 border-borderc hover:bg-hoverc';
            const badgeCls = sec.tier === 'leader'
                ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/45'
                : sec.tier === 'lagging'
                    ? 'bg-rose-500/20 text-rose-200 border-rose-500/40'
                    : 'bg-appbg text-slate-400 border-borderc';
            const rs20Cls = sec.rs20 >= 0 ? 'text-emerald-300' : 'text-rose-300';
            const rs60Cls = sec.rs60 >= 0 ? 'text-emerald-300' : 'text-rose-300';
            const emaTxt = sec.above50 === true
                ? '<span class="text-emerald-300">EMA50 ▲</span>'
                : sec.above50 === false
                    ? '<span class="text-rose-300">EMA50 ▼</span>'
                    : '<span class="text-slate-400">EMA50 —</span>';
            const icon = sec.tier === 'leader' ? '🔥' : sec.tier === 'lagging' ? '🧊' : '•';
            return `
                <button type="button" data-sector-open="${escHtml(sec.etf)}" class="text-left p-2 rounded-xl border transition cursor-pointer ${cardCls}" data-tip-title="${escHtml(sec.name)} (${escHtml(sec.etf)}) — #${sec.rank}" data-tip="20g Getiri: ${sec.ret20 >= 0 ? '+' : ''}${sec.ret20}% (vs SPY: ${sec.rs20 >= 0 ? '+' : ''}${sec.rs20}%) • 60g vs SPY: ${sec.rs60 >= 0 ? '+' : ''}${sec.rs60}% • Grafik için tıklayın.">
                    <div class="flex items-center justify-between gap-1">
                        <span class="font-mono font-bold text-white text-[11px]">${icon} ${escHtml(sec.etf)}</span>
                        <span class="font-mono text-[9px] font-bold px-1.5 py-0.2 rounded border ${badgeCls}">#${sec.rank} ${escHtml(sec.tierLabel)}</span>
                    </div>
                    <div class="text-[10px] text-slate-300 truncate mt-0.5">${escHtml(sec.name)}</div>
                    <div class="mt-1 flex items-center justify-between gap-1 font-mono text-[9.5px] tabular-nums">
                        <span class="${rs20Cls}">20g ${sec.rs20 >= 0 ? '+' : ''}${sec.rs20}%</span>
                        <span class="${rs60Cls}">60g ${sec.rs60 >= 0 ? '+' : ''}${sec.rs60}%</span>
                    </div>
                    <div class="mt-0.5 font-mono text-[9px] flex items-center justify-between text-slate-400">
                        ${emaTxt}
                        <span>$${fmtPrice(sec.close)}</span>
                    </div>
                </button>`;
        }).join('');
    }

    renderHudSectorBadge();
}

export async function loadUsSectorRotation(forceRefresh = false, preloadedSpyBars = null) {
    if (!state.workerUrl) return;
    try {
        const fetchOne = async (sym) => {
            if (forceRefresh) {
                return await fetchYahooBars(sym, '1d', state.workerUrl);
            }
            return await fetchBenchmarkCached({ symbol: sym, src: 'yahoo', exempt: false }, '1d', state.workerUrl);
        };
        const spyBars = (Array.isArray(preloadedSpyBars) && preloadedSpyBars.length >= 25)
            ? preloadedSpyBars
            : await fetchOne('SPY').catch(() => []);
        const barsMap = {};
        const queue = US_SECTOR_ETFS.map(s => s.etf);
        let cursor = 0;
        const worker = async () => {
            while (cursor < queue.length) {
                const etf = queue[cursor++];
                try {
                    const b = await fetchOne(etf);
                    if (Array.isArray(b) && b.length >= 25) barsMap[etf] = b;
                } catch (_) {}
            }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);
        const rep = rankUsSectors(barsMap, spyBars);
        if (rep && rep.ready) {
            state.sectorReport = rep;
            renderSectorCompassUI();
            renderOptionsPlannerCard();
            if ($('radarModal') && !$('radarModal').classList.contains('hidden') && state.radarViewMode === 'live') {
                renderRadarResults();
            }
        }
    } catch (e) {
        console.warn('[UsSectorRotation]', e);
    }
}

export async function loadUsTripleRegime(forceRefresh = false) {
    if (!state.workerUrl) return;
    const btn = $('refreshUsRegimeBtn');
    if (btn) btn.disabled = true;
    try {
        const fetchOne = async (sym) => {
            if (forceRefresh) {
                return await fetchYahooBars(sym, '1d', state.workerUrl);
            }
            return await fetchBenchmarkCached({ symbol: sym, src: 'yahoo', exempt: false }, '1d', state.workerUrl);
        };
        const [spyBars, qqqBars, vixBars] = await Promise.all([
            fetchOne('SPY').catch(() => []),
            fetchOne('QQQ').catch(() => []),
            fetchOne('^VIX').catch(() => [])
        ]);
        const res = evaluateUsTripleRegime({ spyBars, qqqBars, vixBars });
        state.flexibleMacroShield = evaluateFlexibleMacroShield({ spyBars, vixBars });
        if (res) {
            state.usTripleRegime = res;
            renderUsTripleRegimeBar();
            renderOptionsPlannerCard();
        }
        // 12 ABD Sektör ETF liderlik sıralamasını SPY barını yeniden kullanarak arka planda yükle
        loadUsSectorRotation(forceRefresh, spyBars);
    } catch (e) {
        console.warn('[UsTripleRegime]', e);
    } finally {
        if (btn) btn.disabled = false;
    }
}

/** Açık sembolün opsiyon kontrat planını hesaplar; analiz yoksa null döner. */
export function computeActiveOptionsPlan() {
    const a = state.analysis;
    if (!a || !state.bars || state.bars.length < 22) return null;

    const pat = a.pat;
    const plan = a.plan;
    const breakoutAge = (pat && pat.breakoutIdx !== null && Number.isFinite(pat.breakoutIdx))
        ? Math.max(0, (state.bars.length - 1) - pat.breakoutIdx)
        : null;
    const statusCode = plan && plan.priceStatus ? plan.priceStatus.code : null;
    const actionable = Boolean(pat && plan && !plan.lowRR && !plan.liveLowRR && !['tp1_hit', 'tp1_be', 'tp2_hit', 'sl_zone', 'late_entry'].includes(statusCode));
    const earningsDaysAway = a.impactReport && Number.isFinite(a.impactReport.earningsDaysAway)
        ? a.impactReport.earningsDaysAway
        : null;

    return buildOptionsContractPlan({
        symbol: state.symbol,
        bars: state.bars,
        tf: state.timeframe,
        dir: a.dir,
        totalScore: a.totalScore,
        actionable,
        doubleConfirmed: Boolean(a.doubleConfirmed),
        breakoutAge,
        squeeze: a.squeeze,
        plan,
        forecast: a.forecast,
        earningsDaysAway,
        tripleRegime: state.usTripleRegime
    });
}

export function renderOptionsPlannerCard() {
    const badgeEl = $('optStatusBadge');
    const bodyEl = $('optBodyContainer');
    if (!badgeEl || !bodyEl) return;

    const opt = computeActiveOptionsPlan();
    if (!opt) {
        badgeEl.textContent = 'BEKLENİYOR';
        badgeEl.className = 'font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-card text-slate-400 border border-borderc';
        bodyEl.innerHTML = 'ABD hissesi analiz edildiğinde HV20/HV60 prim ucuzluğu, bilanço IV Crush kalkanı, önerilen vade (DTE), Delta ve Theta zaman stopu burada otomatik hesaplanır.';
        return;
    }

    const toneMap = {
        cyan: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
        emerald: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/45',
        amber: 'bg-amber-500/15 text-amber-200 border-amber-500/45',
        rose: 'bg-rose-500/20 text-rose-200 border-rose-500/45',
        slate: 'bg-card text-slate-300 border-borderc'
    };
    badgeEl.textContent = opt.badge;
    badgeEl.className = `font-mono text-[10px] font-bold px-2 py-0.5 rounded-md border ${toneMap[opt.tone] || toneMap.slate}`;

    const hvLine = (opt.hv20 !== null && opt.hv60 !== null)
        ? `HV20: <b>%${opt.hv20}</b> • HV60: <b>%${opt.hv60}</b> (${opt.hvRatio}x)`
        : 'HV hesaplanıyor';
    const pricingCls = opt.pricingCode === 'cheap'
        ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
        : opt.pricingCode === 'expensive'
            ? 'bg-amber-500/12 border-amber-500/40 text-amber-200'
            : 'bg-sky-500/10 border-sky-500/30 text-sky-200';
    const curSign = (state.symbolInfo && state.symbolInfo.currencySign) || '$';
    const stopTxt = Number.isFinite(opt.stockStop) ? `${curSign}${fmtPrice(opt.stockStop)}` : '—';
    const tp1Txt = Number.isFinite(opt.stockTp1) ? `${curSign}${fmtPrice(opt.stockTp1)}` : '—';
    const isBudgetMode = state.riskSizingMode !== 'equity';
    const maxPremUsd = opt.maxRiskR > 0
        ? (isBudgetMode
            ? `${curSign}${Math.round(state.riskEquity * opt.maxRiskR).toLocaleString('en-US')} (%${Math.round(opt.maxRiskR * 100)} Bütçe)`
            : `${curSign}${Math.round((state.riskEquity * (state.riskPct / 100)) * opt.maxRiskR).toLocaleString('en-US')} (${opt.maxRiskR}R)`)
        : '0 (İşlem Yok)';

    const secInfo = getStockSectorBadgeInfo(state.symbol, state.sectorReport, state.symbolInfo && state.symbolInfo.sector);
    let sectorBannerHtml = '';
    if (secInfo) {
        const isAlignedCall = opt.direction === 'CALL' && secInfo.tier === 'leader';
        const isCounterCall = opt.direction === 'CALL' && secInfo.tier === 'lagging';
        const isAlignedPut = opt.direction === 'PUT' && secInfo.tier === 'lagging';
        const secBannerCls = (isAlignedCall || isAlignedPut)
            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
            : isCounterCall
                ? 'bg-rose-500/12 border-rose-500/40 text-rose-200'
                : 'bg-card/80 border-borderc/80 text-slate-300';
        const secHint = isAlignedCall
            ? 'Sektör rüzgarı CALL arkasında'
            : isCounterCall
                ? '⚠ Zayıf sektörde CALL — seçici olun'
                : isAlignedPut
                    ? 'Zayıf sektör PUT yönünü destekliyor'
                    : `RS 20g: ${secInfo.rs20 >= 0 ? '+' : ''}${secInfo.rs20}% vs SPY`;
        sectorBannerHtml = `
            <div class="px-2 py-1 rounded-lg border flex flex-wrap items-center justify-between gap-1 text-[10px] ${secBannerCls}" data-tip-title="${escHtml(secInfo.fullBadge)}" data-tip="${escHtml(secInfo.tip)}">
                <span class="font-mono font-bold">${escHtml(secInfo.fullBadge)}</span>
                <span class="text-[9.5px] opacity-90">${escHtml(secHint)}</span>
            </div>`;
    }

    const gridHtml = (opt.status === 'blocked' || opt.status === 'wait')
        ? ''
        : `
        <div class="grid grid-cols-2 gap-1.5 font-mono text-[10px] tabular-nums">
            <div class="p-2 rounded-lg bg-card/85 border border-borderc/80" data-tip-title="Önerilen Opsiyon Stratejisi" data-tip="Volatilite ucuz/normal ise tek bacaklı Long Call/Put; HV veya VIX şişmiş ise IV düşüşüne karşı korumalı Debit Spread önerilir.">
                <span class="font-sans text-[9px] text-slate-400 block">STRATEJİ</span>
                <b class="${opt.direction === 'CALL' ? 'text-emerald-300' : 'text-rose-300'} text-[11px]">${escHtml(opt.strategy)}</b>
            </div>
            <div class="p-2 rounded-lg bg-card/85 border border-borderc/80" data-tip-title="Önerilen Vade (DTE)" data-tip="Tahmin Motoru hedef süresine göre son 21 günlük sert Theta çöküş bölgesinden uzak tutan vade penceresi.">
                <span class="font-sans text-[9px] text-slate-400 block">ÖNERİLEN VADE</span>
                <b class="text-sky-200 text-[11px]">${escHtml(opt.dteLabel)}</b>
            </div>
            <div class="p-2 rounded-lg bg-card/85 border border-borderc/80" data-tip-title="Önerilen Delta / Strike" data-tip="0.55–0.65 Delta (ATM/Hafif ITM) yüksek yön hassasiyeti ve düşük zaman erimesi (Theta) dengesi sunar.">
                <span class="font-sans text-[9px] text-slate-400 block">HEDEF DELTA</span>
                <b class="text-white text-[10px]">${escHtml(opt.deltaLabel)}</b>
            </div>
            <div class="p-2 rounded-lg bg-card/85 border border-borderc/80" data-tip-title="Maksimum Kontrat Bütçesi (Prim)" data-tip="Opsiyonda yatırılan prim tam risk olabilir — tek işlemde toplam prim tutarı kasanızın ${opt.maxRiskR}R risk sınırını aşmamalıdır.">
                <span class="font-sans text-[9px] text-slate-400 block">MAKS. PRİM BÜTÇESİ</span>
                <b class="text-amber-300 text-[11px]">${escHtml(maxPremUsd)}</b>
            </div>
        </div>
        <div class="px-2 py-1.5 rounded-lg bg-panel/80 border border-borderc/70 flex flex-wrap items-center justify-between gap-1.5 font-mono text-[10px] text-slate-300" data-tip-title="Hisse Bazlı Çıkış + Theta Zaman Stopu" data-tip="Opsiyon fiyatına değil hissenin grafik Stop ve TP1 seviyesine göre çıkış yapın; ayrıca belirtilen sürede kırılım yönüne gitmezse Theta yemeden kapatın.">
            <span>Hisse Stop: <b class="text-rose-300">${escHtml(stopTxt)}</b></span>
            <span>•</span>
            <span>TP1 (%50 Al): <b class="text-emerald-300">${escHtml(tp1Txt)}</b></span>
            <span>•</span>
            <span class="text-cyan-300">⏱ Zaman Stopu: <b>${escHtml(opt.timeStopLabel)}</b></span>
        </div>`;

    bodyEl.innerHTML = `
        <div class="space-y-2">
            <div class="px-2 py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-1.5 text-[10px] ${pricingCls}" data-tip-title="Opsiyon Primi &amp; Volatilite Durumu" data-tip="${escHtml(opt.pricingDetail)}">
                <span class="font-bold">${escHtml(opt.pricingLabel)}</span>
                <span class="font-mono text-[9.5px] opacity-90">${hvLine}</span>
            </div>
            ${sectorBannerHtml}
            ${gridHtml}
            <p class="text-[11px] text-slate-300 leading-snug">${escHtml(opt.summary)}</p>
        </div>`;
}
