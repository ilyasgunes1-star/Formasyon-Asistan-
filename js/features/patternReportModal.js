// =====================================================================
// FORMASYON KARNESİ PENCERESİ (TARİHSEL İSABET KARTI)
// =====================================================================

import { $ } from '../ui/dom.js?v=20261209a1';
import { escHtml } from '../ui/format.js?v=20261209a1';

export function buildPatternReportTooltip(card) {
    if (!card || card.grade === 'NO_DATA') {
        return 'Henüz bu periyotta Toplu Geçmiş Testi yapılmadı. Detay için tıklayın.';
    }
    const m = card.market;
    const pfTxt = m.pf >= 9.99 ? '9.99+' : m.pf.toFixed(2);
    const netTxt = `${m.netR >= 0 ? '+' : ''}${m.netR.toFixed(1)}R`;
    const parts = [
        `${card.gradeMeta.label} (${card.patternName} • ${card.dirLabel} • ${card.tf.toUpperCase()})`,
        `Piyasa Geneli: ${m.trades} işlem | %${m.winRate} isabet | PF ${pfTxt} | Net ${netTxt}`
    ];
    if (card.symbolPattern) {
        const sp = card.symbolPattern;
        parts.push(`${card.symbol} (bu formasyon): ${sp.trades} işlem (${sp.wins}K/${sp.losses}S, ${sp.netR >= 0 ? '+' : ''}${sp.netR.toFixed(1)}R)`);
    } else if (card.symbolDirOverall || card.symbolAllOverall) {
        const so = card.symbolDirOverall || card.symbolAllOverall;
        parts.push(`${card.symbol} genel: ${so.trades} işlem (%${so.winRate} isabet, PF ${so.pf >= 9.99 ? '9.99+' : so.pf.toFixed(2)})`);
    }
    parts.push('Detaylı 2 katmanlı karne için tıklayın.');
    return parts.join('\n');
}

export function openPatternReportModal(card) {
    const modal = $('patternReportModal');
    const titleEl = $('prcModalTitle');
    const subEl = $('prcModalSub');
    const bodyEl = $('prcModalBody');
    if (!modal || !bodyEl || !card) return;

    const gm = card.gradeMeta;
    const tfUpper = card.tf.toUpperCase();
    const dirCls = card.dir === 'bear' ? 'text-rose-300' : 'text-emerald-300';
    if (titleEl) titleEl.textContent = `${card.patternName} — ${card.symbol || 'Piyasa'}`;
    if (subEl) subEl.textContent = `${card.dirLabel} • ${tfUpper} • Tarihsel Gerçek Veri Karnesi`;

    const fmtDate = (ms) => {
        if (!ms) return '-';
        try {
            return new Date(ms).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        } catch (e) { return '-'; }
    };

    if (card.grade === 'NO_DATA') {
        bodyEl.innerHTML = `
            <div class="p-4 rounded-xl bg-card/80 border border-borderc text-center space-y-2">
                <div class="text-2xl">📊</div>
                <div class="text-sm font-bold text-white">Henüz ${escHtml(tfUpper)} Geçmiş Test Verisi Yok</div>
                <p class="text-[11px] text-slate-300 leading-relaxed">
                    <b>Piyasa Radarı → 📊 Toplu Geçmiş Testi</b> (ör. S&amp;P 100, Nasdaq 200 veya S&amp;P 500) çalıştırdığınızda sistem her hissenin gerçek geçmiş performansını otomatik kaydeder, <b>A / B / C / D</b> kalite notlarını hesaplar ve Firebase bulut ile tüm cihazlarınıza eşitler.
                </p>
            </div>`;
        modal.classList.remove('hidden');
        return;
    }

    const m = card.market;
    const mPf = m.pf >= 9.99 ? '9.99+' : m.pf.toFixed(2);
    const mNetCls = m.netR >= 0 ? 'text-emerald-300' : 'text-rose-300';
    const reliableNote = m.trades < card.minGradeTrades
        ? `<div class="mt-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-200">⏳ Bu formasyon+yön kombinasyonunda henüz <b>${m.trades}</b> geçmiş işlem var (güvenilir A/B/C/D notu için en az <b>${card.minGradeTrades}</b> işlem gerekir). Daha geniş evren (ör. S&amp;P 500) test ettikçe not otomatik oluşur.</div>`
        : '';

    let symHtml = '';
    if (!card.symbolTested) {
        symHtml = `
            <div class="p-3 rounded-xl bg-appbg/70 border border-borderc/80 text-[11px] text-slate-400">
                <b class="text-slate-200">${escHtml(card.symbol)}</b> hissesi henüz ${escHtml(tfUpper)} toplu geçmiş testinde taranmamış. Test edildikçe bu hissenin kendi kırılım karakteri burada görünecektir.
            </div>`;
    } else {
        const sp = card.symbolPattern;
        const so = card.symbolDirOverall || card.symbolAllOverall;
        const spLine = sp
            ? `<div class="flex items-center justify-between gap-2 py-1.5 border-b border-borderc/60">
                    <span class="text-slate-300">Bu formasyon (<b>${escHtml(card.patternName)}</b> • <span class="${dirCls}">${escHtml(card.dirLabel)}</span>)</span>
                    <span class="font-mono font-semibold text-white tabular-nums">${sp.trades} işlem (${sp.wins}K/${sp.losses}S) • <span class="${sp.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${sp.netR >= 0 ? '+' : ''}${sp.netR.toFixed(1)}R</span></span>
               </div>
               ${sp.trades < 5 ? '<div class="text-[10px] text-slate-400 pt-1">ℹ️ Tek hissede örneklem az olduğu için bu satır bilgi amaçlıdır; ana A/B/C/D notu piyasa genelinden hesaplanır.</div>' : ''}`
            : `<div class="py-1.5 border-b border-borderc/60 text-slate-400">Bu hissede son 3 yılda bu formasyon (<span class="text-slate-200">${escHtml(card.patternName)} • ${escHtml(card.dirLabel)}</span>) kapanmış kırılım üretmemiş.</div>`;

        const soLine = so
            ? `<div class="pt-2 flex items-center justify-between gap-2 flex-wrap">
                    <div>
                        <div class="text-[11px] text-slate-300 font-semibold">${escHtml(card.symbol)} Tüm Kırılımlar (${escHtml(tfUpper)})</div>
                        <div class="text-[10px] font-mono text-slate-400 mt-0.5">${so.trades} işlem • %${so.winRate} isabet • PF ${so.pf >= 9.99 ? '9.99+' : so.pf.toFixed(2)} • Net <span class="${so.netR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${so.netR >= 0 ? '+' : ''}${so.netR.toFixed(1)}R</span></div>
                    </div>
                    <span class="px-2 py-0.5 rounded-md bg-card border border-borderc text-[10px] font-bold ${card.symbolCharacter.cls}">${escHtml(card.symbolCharacter.label)}</span>
               </div>`
            : `<div class="pt-2 text-[11px] text-slate-400">Bu hissede son 3 yılda kapanmış formasyon kırılımı bulunamadı.</div>`;

        symHtml = `
            <div class="p-3 rounded-xl bg-appbg/70 border border-borderc/80 space-y-1">
                <div class="flex items-center justify-between gap-2 mb-1">
                    <span class="text-[11px] font-bold text-white uppercase tracking-wider">🏢 Bu Hisse Özelinde (${escHtml(card.symbol)})</span>
                    <span class="text-[10px] font-mono text-slate-400">${fmtDate(card.symbolTestedAt)}</span>
                </div>
                ${spLine}
                ${soLine}
            </div>`;
    }

    bodyEl.innerHTML = `
        <div class="p-3 rounded-xl bg-card border border-borderc flex items-center justify-between gap-3">
            <div class="min-w-0">
                <div class="text-[10px] font-mono text-slate-400 uppercase">Ana Tarihsel Not (Piyasa Geneli • ${escHtml(tfUpper)})</div>
                <div class="text-sm font-bold text-white mt-0.5">${escHtml(card.patternName)} <span class="${dirCls} text-xs">(${escHtml(card.dirLabel)})</span></div>
                <div class="text-[11px] text-slate-300 mt-1">${escHtml(gm.desc)}</div>
            </div>
            <span class="shrink-0 px-3 py-1.5 rounded-xl border font-mono text-xs font-extrabold ${gm.pillCls}">${escHtml(gm.label)}</span>
        </div>

        <div class="p-3 rounded-xl bg-appbg/70 border border-borderc/80">
            <div class="flex items-center justify-between gap-2 mb-2">
                <span class="text-[11px] font-bold text-sky-300 uppercase tracking-wider">🌍 Piyasa Geneli (${card.testedSymbolCount} Test Edilmiş Hisse)</span>
                <span class="text-[10px] font-mono text-slate-400">${card.matchedSymbols} hissede görüldü</span>
            </div>
            <div class="grid grid-cols-4 gap-1.5 font-mono tabular-nums text-center">
                <div class="p-2 rounded-lg bg-card border border-borderc/70">
                    <div class="text-[10px] font-sans text-slate-400">İşlem</div>
                    <div class="text-sm font-bold text-white mt-0.5">${m.trades}</div>
                </div>
                <div class="p-2 rounded-lg bg-card border border-borderc/70">
                    <div class="text-[10px] font-sans text-slate-400">İsabet</div>
                    <div class="text-sm font-bold text-sky-300 mt-0.5">%${m.winRate}</div>
                </div>
                <div class="p-2 rounded-lg bg-card border border-borderc/70">
                    <div class="text-[10px] font-sans text-slate-400">PF</div>
                    <div class="text-sm font-bold ${m.pf >= 1.25 ? 'text-emerald-300' : m.pf >= 0.95 ? 'text-amber-300' : 'text-rose-300'} mt-0.5">${mPf}</div>
                </div>
                <div class="p-2 rounded-lg bg-card border border-borderc/70">
                    <div class="text-[10px] font-sans text-slate-400">Net R</div>
                    <div class="text-sm font-bold ${mNetCls} mt-0.5">${m.netR >= 0 ? '+' : ''}${m.netR.toFixed(1)}R</div>
                </div>
            </div>
            ${reliableNote}
        </div>

        ${symHtml}

        <div class="text-[10px] text-slate-400 flex items-center justify-between gap-2 pt-1 border-t border-borderc/60 flex-wrap">
            <span>Supertrend (10,3) Koşucu R bazlı • 4 Ajanlı Kurul kararında aktiftir</span>
            <span class="font-mono">Güncelleme: ${fmtDate(card.tfUpdatedAt)}</span>
        </div>`;

    modal.classList.remove('hidden');
}

export function closePatternReportModal() {
    if ($('patternReportModal')) $('patternReportModal').classList.add('hidden');
}
