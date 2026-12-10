// =====================================================================
// TAKİBE ALINAN SİNYAL KARTLARI & MİNİ SVG GRAFİK OLUŞTURUCU
// =====================================================================

import { lineValAt } from './patternEngine.js?v=20261210a1';

export const STORAGE_JOURNAL_SNAPS_KEY = 'fta_journal_snaps_v1';

function safeNum(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/**
 * Aktif analiz ve mum verisinden, localStorage'da hafifçe saklanabilecek
 * bir görsel özet (snapshot) oluşturur. Firestore şemasını etkilemez.
 */
export function buildSignalSnapshot({ bars, analysis, scaleMode = 'log' }) {
    if (!Array.isArray(bars) || bars.length < 10 || !analysis || !analysis.pat || !analysis.plan) {
        return null;
    }

    const pat = analysis.pat;
    const plan = analysis.plan;
    const candle = analysis.candle || null;
    const n = bars.length;
    const isLog = scaleMode === 'log';

    // Formasyonun başlangıç indeksini belirle
    let patStartIdx = n - 60;
    const candidateStarts = [];
    if (pat.u1 && Number.isFinite(pat.u1.idx)) candidateStarts.push(pat.u1.idx);
    if (pat.l1 && Number.isFinite(pat.l1.idx)) candidateStarts.push(pat.l1.idx);
    if (pat.chartShape && Array.isArray(pat.chartShape.contour)) {
        pat.chartShape.contour.forEach(pt => {
            if (pt && Number.isFinite(pt.idx)) candidateStarts.push(pt.idx);
        });
    }
    const rawPole = (pat.chartShape && (Array.isArray(pat.chartShape.polePoints) ? pat.chartShape.polePoints : pat.chartShape.pole)) || null;
    if (Array.isArray(rawPole)) {
        rawPole.forEach(pt => {
            if (!pt) return;
            let idx = Number.isFinite(pt.idx) ? pt.idx : -1;
            if (idx < 0 && Number.isFinite(pt.time)) {
                idx = bars.findIndex(b => b.time === pt.time);
            }
            if (idx >= 0) candidateStarts.push(idx);
        });
    }
    if (candidateStarts.length) {
        patStartIdx = Math.min(...candidateStarts);
    }

    const maxWindow = 85;
    let startIdx = Math.max(0, patStartIdx - 6);
    if (n - startIdx > maxWindow) {
        startIdx = Math.max(0, n - maxWindow);
    }
    if (n - startIdx < 28) {
        startIdx = Math.max(0, n - 28);
    }

    const slice = bars.slice(startIdx);
    const candles = slice.map(b => [
        Number(b.open),
        Number(b.high),
        Number(b.low),
        Number(b.close)
    ]);

    // Formasyon çizgilerini pencere-içi (0..slice.length-1) indekslere dönüştür
    const lines = [];
    const lastLocal = slice.length - 1;

    if (pat.chartShape && pat.chartShape.kind === 'reversal') {
        const isBullRev = pat.chartShape.dir === 'bull';
        const n1 = isBullRev ? pat.u1 : pat.l1;
        const n2 = isBullRev ? pat.u2 : pat.l2;
        if (n1 && n2 && Number.isFinite(n1.idx) && Number.isFinite(n2.idx)) {
            const x1 = Math.max(0, n1.idx - startIdx);
            const p1 = lineValAt(n1, n2, startIdx + x1, isLog);
            const p2 = lineValAt(n1, n2, n - 1, isLog);
            if (Number.isFinite(p1) && Number.isFinite(p2)) {
                lines.push({
                    type: isBullRev ? 'neck_bull' : 'neck_bear',
                    pts: [[x1, p1], [lastLocal, p2]]
                });
            }
        }
        if (Array.isArray(pat.chartShape.contour) && pat.chartShape.contour.length >= 2) {
            const cPts = [];
            pat.chartShape.contour.forEach(pt => {
                if (!pt || !Number.isFinite(pt.price)) return;
                let idx = Number.isFinite(pt.idx) ? pt.idx : -1;
                if (idx < 0 && Number.isFinite(pt.time)) {
                    idx = bars.findIndex(b => b.time === pt.time);
                }
                if (idx >= startIdx && idx < n) {
                    cPts.push([idx - startIdx, Number(pt.price)]);
                }
            });
            if (cPts.length >= 2) {
                lines.push({ type: 'contour', pts: cPts });
            }
        }
    } else {
        if (pat.u1 && pat.u2 && Number.isFinite(pat.u1.idx) && Number.isFinite(pat.u2.idx)) {
            const x1 = Math.max(0, pat.u1.idx - startIdx);
            const p1 = lineValAt(pat.u1, pat.u2, startIdx + x1, isLog);
            const p2 = lineValAt(pat.u1, pat.u2, n - 1, isLog);
            if (Number.isFinite(p1) && Number.isFinite(p2)) {
                lines.push({ type: 'upper', pts: [[x1, p1], [lastLocal, p2]] });
            }
        }
        if (pat.l1 && pat.l2 && Number.isFinite(pat.l1.idx) && Number.isFinite(pat.l2.idx)) {
            const x1 = Math.max(0, pat.l1.idx - startIdx);
            const p1 = lineValAt(pat.l1, pat.l2, startIdx + x1, isLog);
            const p2 = lineValAt(pat.l1, pat.l2, n - 1, isLog);
            if (Number.isFinite(p1) && Number.isFinite(p2)) {
                lines.push({ type: 'lower', pts: [[x1, p1], [lastLocal, p2]] });
            }
        }
        if (Array.isArray(rawPole) && rawPole.length >= 2) {
            const pPts = [];
            rawPole.forEach(pt => {
                if (!pt) return;
                const pVal = Number.isFinite(pt.price) ? Number(pt.price) : Number(pt.value);
                if (!Number.isFinite(pVal)) return;
                let idx = Number.isFinite(pt.idx) ? pt.idx : -1;
                if (idx < 0 && Number.isFinite(pt.time)) {
                    idx = bars.findIndex(b => b.time === pt.time);
                }
                if (idx >= startIdx && idx < n) {
                    pPts.push([idx - startIdx, pVal]);
                }
            });
            if (pPts.length >= 2) {
                lines.push({ type: 'pole', pts: pPts });
            }
        }
    }

    const breakoutLocalIdx = Number.isFinite(pat.breakoutIdx) && pat.breakoutIdx >= startIdx && pat.breakoutIdx < n
        ? pat.breakoutIdx - startIdx
        : null;

    const rr1 = Number.isFinite(plan.rr1) ? Number(plan.rr1.toFixed(2)) : null;
    const rr2 = Number.isFinite(plan.rr2) ? Number(plan.rr2.toFixed(2)) : null;
    const rawUTouch = pat.upperTouch ?? pat.uTouches;
    const rawLTouch = pat.lowerTouch ?? pat.lTouches;

    return {
        isLog,
        candles,
        lines,
        breakoutIdx: breakoutLocalIdx,
        meta: {
            patQuality: Number.isFinite(pat.quality) ? Math.round(pat.quality) : null,
            uTouches: Number.isFinite(rawUTouch) ? rawUTouch : null,
            lTouches: Number.isFinite(rawLTouch) ? rawLTouch : null,
            isBreakout: Boolean(pat.breakoutDir),
            candleVolRatio: candle && Number.isFinite(candle.volRatio) ? Number(candle.volRatio.toFixed(1)) : null,
            rr1,
            rr2,
            entryLabel: plan.entryLabel || 'Giriş'
        }
    };
}

/**
 * Etiketlerin Y ekseninde üst üste binmesini önler.
 */
function resolveLabelPositions(items, minY, maxY, minGap = 13) {
    const sorted = [...items].sort((a, b) => a.rawY - b.rawY);
    for (let i = 0; i < sorted.length; i++) {
        sorted[i].y = Math.max(minY, Math.min(maxY, sorted[i].rawY));
        if (i > 0 && sorted[i].y - sorted[i - 1].y < minGap) {
            sorted[i].y = sorted[i - 1].y + minGap;
        }
    }
    for (let i = sorted.length - 1; i >= 0; i--) {
        if (sorted[i].y > maxY) {
            sorted[i].y = maxY;
        }
        if (i > 0 && sorted[i].y - sorted[i - 1].y < minGap) {
            sorted[i - 1].y = sorted[i].y - minGap;
        }
    }
    return sorted;
}

/**
 * Küçük grafik penceresi (SVG): Mumlar, formasyon çizgileri, Giriş, SL, TP1, TP2 ve Canlı Fiyat.
 */
export function renderMiniChartSvg(entry, snapshot, fmtPriceFn, opts = {}) {
    const fmt = typeof fmtPriceFn === 'function' ? fmtPriceFn : (v => String(v));
    const large = Boolean(opts && opts.large);
    const W = large ? 820 : 460;
    const H = large ? 330 : 172;
    const padL = large ? 14 : 8;
    const padR = large ? 128 : 92;
    const padT = large ? 18 : 12;
    const padB = large ? 18 : 12;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const entryP = safeNum(entry.entry);
    const slP = safeNum(entry.sl);
    const tp1P = safeNum(entry.tp1);
    const tp2P = safeNum(entry.tp2);
    const lastP = safeNum(entry.lastPrice) || entryP;

    const hasCandles = Boolean(snapshot && Array.isArray(snapshot.candles) && snapshot.candles.length >= 5);
    const isLog = Boolean(snapshot && snapshot.isLog);

    // Y aralığını hesapla (tüm mumlar + plan seviyeleri + son fiyat dahil)
    const vals = [];
    [entryP, slP, tp1P, tp2P, lastP].forEach(v => { if (v && v > 0) vals.push(v); });
    if (hasCandles) {
        snapshot.candles.forEach(c => {
            if (Number.isFinite(c[1]) && c[1] > 0) vals.push(c[1]);
            if (Number.isFinite(c[2]) && c[2] > 0) vals.push(c[2]);
        });
    }
    if (!vals.length) {
        return `<div class="${large ? 'h-[330px]' : 'h-[172px]'} flex items-center justify-center text-xs text-slate-500 bg-appbg rounded-xl border border-borderc">Grafik verisi yok</div>`;
    }

    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const useLog = isLog && rawMin > 0;
    const toScale = v => (useLog ? Math.log(Math.max(v, 1e-9)) : v);
    let sMin = toScale(rawMin);
    let sMax = toScale(rawMax);
    if (Math.abs(sMax - sMin) < 1e-9) {
        sMin -= 0.05;
        sMax += 0.05;
    }
    const margin = (sMax - sMin) * 0.09;
    sMin -= margin;
    sMax += margin;

    const yOf = price => {
        const s = toScale(price);
        const ratio = (s - sMin) / (sMax - sMin);
        return padT + (1 - ratio) * plotH;
    };

    const parts = [];
    const svgHeightCls = large ? 'h-[260px] sm:h-[330px]' : 'h-[172px]';
    parts.push(`<svg viewBox="0 0 ${W} ${H}" class="w-full ${svgHeightCls} block select-none" role="img" aria-label="${entry.symbol} mini grafik">`);
    parts.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="10" fill="#0b1120" />`);

    // Yatay arka plan ızgarası
    for (let g = 1; g <= 3; g++) {
        const gy = padT + (plotH * g) / 4;
        parts.push(`<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="rgba(30,41,59,0.55)" stroke-width="1" />`);
    }
    // Sağ fiyat ekseni ayırıcı çizgisi
    parts.push(`<line x1="${W - padR}" y1="0" x2="${W - padR}" y2="${H}" stroke="rgba(30,41,59,0.85)" stroke-width="1" />`);

    // Kâr ve Zarar Bölgesi transparan dolguları
    if (entryP && tp2P) {
        const y1 = yOf(entryP);
        const y2 = yOf(tp2P);
        const top = Math.min(y1, y2);
        const h = Math.max(1, Math.abs(y2 - y1));
        parts.push(`<rect x="${padL}" y="${top.toFixed(1)}" width="${plotW}" height="${h.toFixed(1)}" fill="rgba(16,185,129,0.06)" />`);
    }
    if (entryP && slP) {
        const y1 = yOf(entryP);
        const y2 = yOf(slP);
        const top = Math.min(y1, y2);
        const h = Math.max(1, Math.abs(y2 - y1));
        parts.push(`<rect x="${padL}" y="${top.toFixed(1)}" width="${plotW}" height="${h.toFixed(1)}" fill="rgba(244,63,94,0.07)" />`);
    }

    // Mumlar ve Formasyon Çizgileri
    if (hasCandles) {
        const cList = snapshot.candles;
        const count = cList.length;
        const step = plotW / Math.max(count + 2, 10);
        const bodyW = Math.max(1.8, Math.min(6, step * 0.62));
        const xOf = idx => padL + (idx + 0.8) * step;

        for (let i = 0; i < count; i++) {
            const [o, h, l, c] = cList[i];
            if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
            const cx = xOf(i);
            const yH = yOf(h);
            const yL = yOf(l);
            const yO = yOf(o);
            const yC = yOf(c);
            const bull = c >= o;
            const col = bull ? '#10b981' : '#f43f5e';
            parts.push(`<line x1="${cx.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${col}" stroke-width="1" opacity="0.85" />`);
            const bTop = Math.min(yO, yC);
            const bH = Math.max(1.2, Math.abs(yC - yO));
            parts.push(`<rect x="${(cx - bodyW / 2).toFixed(1)}" y="${bTop.toFixed(1)}" width="${bodyW.toFixed(1)}" height="${bH.toFixed(1)}" fill="${col}" rx="0.6" />`);
        }

        // Formasyon çizgileri
        if (Array.isArray(snapshot.lines)) {
            snapshot.lines.forEach(ln => {
                if (!ln || !Array.isArray(ln.pts) || ln.pts.length < 2) return;
                const d = ln.pts
                    .filter(pt => Number.isFinite(pt[0]) && Number.isFinite(pt[1]) && pt[1] > 0)
                    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(pt[0]).toFixed(1)},${yOf(pt[1]).toFixed(1)}`)
                    .join(' ');
                if (!d) return;
                let stroke = '#38bdf8';
                let dash = '';
                let width = '1.8';
                if (ln.type === 'upper' || ln.type === 'neck_bear') {
                    stroke = '#fb7185';
                } else if (ln.type === 'lower' || ln.type === 'neck_bull') {
                    stroke = '#34d399';
                } else if (ln.type === 'contour') {
                    stroke = '#f59e0b';
                    dash = ' stroke-dasharray="4 3"';
                } else if (ln.type === 'pole') {
                    stroke = '#38bdf8';
                    dash = ' stroke-dasharray="3 2"';
                }
                parts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"${dash} stroke-linecap="round" stroke-linejoin="round" />`);
            });
        }

        // Kırılım noktası işareti
        if (Number.isFinite(snapshot.breakoutIdx) && snapshot.breakoutIdx >= 0 && snapshot.breakoutIdx < count) {
            const bx = xOf(snapshot.breakoutIdx);
            const bc = cList[snapshot.breakoutIdx];
            const by = yOf(bc[3]);
            const bCol = entry.dir === 'bull' ? '#34d399' : '#fb7185';
            parts.push(`<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="3.5" fill="${bCol}" stroke="#0b1120" stroke-width="1.2" />`);
        }
    } else {
        // Yerel mum verisi olmayan (buluttan gelen) kayıtlar için bilgilendirici seviye şeması
        parts.push(`<text x="${(padL + plotW / 2).toFixed(1)}" y="${(H / 2 + 3).toFixed(1)}" text-anchor="middle" fill="#64748b" font-size="10" font-family="Inter, sans-serif">Seviye Önizlemesi • Detay için "Grafikte Aç"</text>`);
    }

    // İşlem Planı Yatay Çizgileri + Sağ Etiketler
    const levelDefs = [];
    if (tp2P) levelDefs.push({ key: 'TP2', label: 'TP2', price: tp2P, color: '#c084fc', bg: 'rgba(192,132,252,0.16)', dash: '4 3', sw: 1.2 });
    if (tp1P) levelDefs.push({ key: 'TP1', label: 'TP1', price: tp1P, color: '#34d399', bg: 'rgba(52,211,153,0.16)', dash: '4 3', sw: 1.2 });
    if (entryP) levelDefs.push({ key: 'ENTRY', label: 'GİRİŞ', price: entryP, color: '#38bdf8', bg: 'rgba(56,189,248,0.18)', dash: '', sw: 1.4 });
    if (slP) levelDefs.push({ key: 'SL', label: 'SL', price: slP, color: '#fb7185', bg: 'rgba(251,113,133,0.18)', dash: '3 2', sw: 1.3 });
    if (lastP) levelDefs.push({ key: 'LAST', label: 'SON', price: lastP, color: '#fbbf24', bg: 'rgba(251,191,36,0.22)', dash: '2 2', sw: 1.1 });

    levelDefs.forEach(lv => {
        lv.rawY = yOf(lv.price);
        const dashAttr = lv.dash ? ` stroke-dasharray="${lv.dash}"` : '';
        parts.push(`<line x1="${padL}" y1="${lv.rawY.toFixed(1)}" x2="${W - padR}" y2="${lv.rawY.toFixed(1)}" stroke="${lv.color}" stroke-width="${lv.sw}"${dashAttr} opacity="0.9" />`);
    });

    // Sağ taraftaki fiyat etiketleri (çakışma önlemeli)
    const minGap = large ? 20 : 14;
    const placed = resolveLabelPositions(levelDefs, large ? 14 : 10, H - (large ? 14 : 10), minGap);
    placed.forEach(lv => {
        const rx = W - padR + (large ? 6 : 4);
        const boxH = large ? 18 : 13;
        const ry = lv.y - boxH / 2;
        const rw = padR - (large ? 12 : 8);
        const fSize = large ? '11.2' : '8.2';
        const textDy = large ? 4 : 3;
        parts.push(`<rect x="${rx}" y="${ry.toFixed(1)}" width="${rw}" height="${boxH}" rx="4" fill="${lv.bg}" stroke="${lv.color}" stroke-width="0.7" />`);
        parts.push(`<text x="${rx + (large ? 6 : 3)}" y="${(lv.y + textDy).toFixed(1)}" fill="${lv.color}" font-size="${fSize}" font-weight="700" font-family="JetBrains Mono, monospace">${lv.label} ${fmt(lv.price)}</text>`);
    });

    parts.push('</svg>');
    return parts.join('');
}

/**
 * Günlük kaydı durum rozeti (sınıf + metin). PENDING: tetik bekleniyor, CANCELLED: tetik görülmeden iptal (G2).
 */
export function journalStatusBadge(status, { tp1Text = 'TP1 ✓', openCls = 'bg-amber-500/15 text-amber-300 border-amber-500/35', exitReason = null } = {}) {
    if (status === 'CLOSED' && exitReason === 'timeout') return { cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35', txt: 'SÜRE ⏱' };
    if (status === 'TP2') return { cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40', txt: 'TP2 ★' };
    if (status === 'TP1') return { cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35', txt: tp1Text };
    if (status === 'CLOSED') return { cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35', txt: 'KAPALI ✓' };
    if (status === 'SL') return { cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35', txt: 'STOP ✕' };
    if (status === 'PENDING') return { cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35', txt: 'TETİK BEKLENİYOR ⏳' };
    if (status === 'CANCELLED') return { cls: 'bg-card text-slate-400 border-borderc', txt: 'İPTAL (dolmadı)' };
    return { cls: openCls, txt: 'AÇIK' };
}

/**
 * Bir sinyal kaydı için ana grafik altında gösterilecek tam kart HTML'ini üretir.
 */
export function renderTrackedSignalCardHtml(tr, snapshot, fmtPriceFn, escHtmlFn) {
    const fmt = typeof fmtPriceFn === 'function' ? fmtPriceFn : (v => String(v));
    const esc = typeof escHtmlFn === 'function' ? escHtmlFn : (s => String(s ?? ''));

    const isBull = tr.dir === 'bull';
    const { cls: stCls, txt: stTxt } = journalStatusBadge(tr.status, { exitReason: tr.exitReason });

    const dispR = tr.realizedR !== null && tr.realizedR !== undefined ? Number(tr.realizedR) : Number(tr.liveR || 0);
    const rCls = dispR > 0 ? 'text-emerald-400' : dispR < 0 ? 'text-rose-400' : 'text-slate-300';

    const score = Number.isFinite(Number(tr.score)) ? Math.round(Number(tr.score)) : 0;
    const scoreCol = score >= 75 ? 'bg-emerald-400' : score >= 55 ? 'bg-sky-400' : score >= 40 ? 'bg-amber-400' : 'bg-rose-400';
    const scoreTxtCol = score >= 75 ? 'text-emerald-300' : score >= 55 ? 'text-sky-300' : score >= 40 ? 'text-amber-300' : 'text-rose-300';
    const verdictTxt = score >= 75 ? 'GÜÇLÜ' : score >= 55 ? 'ORTA' : 'TEMKİNLİ';

    const risk = Math.abs((Number(tr.entry) || 0) - (Number(tr.sl) || 0));
    const rr1Calc = risk > 0 ? Math.abs((Number(tr.tp1) || 0) - (Number(tr.entry) || 0)) / risk : null;
    const rr2Calc = risk > 0 ? Math.abs((Number(tr.tp2) || 0) - (Number(tr.entry) || 0)) / risk : null;
    const meta = (snapshot && snapshot.meta) || {};
    const rr1Str = Number.isFinite(meta.rr1) ? meta.rr1.toFixed(1) : (rr1Calc ? rr1Calc.toFixed(1) : '-');
    const rr2Str = Number.isFinite(meta.rr2) ? meta.rr2.toFixed(1) : (rr2Calc ? rr2Calc.toFixed(1) : '-');

    const dt = new Date(tr.createdAt || Date.now());
    const dateStr = `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

    const patSubParts = [];
    if (Number.isFinite(meta.patQuality)) patSubParts.push(`Kalite %${meta.patQuality}`);
    if (Number.isFinite(meta.uTouches) && Number.isFinite(meta.lTouches)) {
        patSubParts.push(`Temas ${meta.uTouches}/${meta.lTouches}`);
    }
    if (meta.isBreakout === true) patSubParts.push('Kırılımlı');
    else if (meta.isBreakout === false) patSubParts.push('Sıkışma');
    const patSubText = patSubParts.length ? patSubParts.join(' • ') : (isBull ? 'Yükseliş Kurulumu' : 'Düşüş Kurulumu');

    const candleSubText = Number.isFinite(meta.candleVolRatio)
        ? `Hacim: ${meta.candleVolRatio}x ortalama`
        : (tr.candleName && tr.candleName !== 'Mum Teyidi Yok' ? 'Kapanış teyitli' : 'Ek teyit bekleniyor');

    const miniSvg = renderMiniChartSvg(tr, snapshot, fmt);

    return `
    <article data-card-expand="${esc(tr.id)}" class="bg-card/85 hover:bg-card border border-borderc hover:border-sky-500/50 rounded-2xl overflow-hidden flex flex-col shadow-lg transition cursor-pointer group">
        <!-- Üst Şerit: Sembol, Yön, Durum, Canlı R ve İşlemler -->
        <div class="px-3 py-2 bg-panel/90 border-b border-borderc flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                <span class="font-mono font-bold text-sm text-white">${esc(tr.symbol)}</span>
                <span class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-appbg border border-borderc text-sky-300">${esc(String(tr.tf || '1d').toUpperCase())}</span>
                <span class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${isBull ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' : 'bg-rose-500/15 text-rose-300 border-rose-500/35'}">${isBull ? 'LONG' : 'SHORT'}</span>
                <span class="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${stCls}">${stTxt}</span>
                <span class="text-[10px] font-mono text-slate-500">${dateStr}</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <span class="font-mono font-bold text-xs tabular-nums ${rCls}">${dispR >= 0 ? '+' : ''}${dispR.toFixed(2)}R</span>
                <button type="button" data-card-expand="${esc(tr.id)}" title="Kartı büyüt" aria-label="Kartı büyüt" class="px-2 py-0.5 rounded-lg bg-panel hover:bg-hoverc border border-borderc text-slate-300 hover:text-white text-[10px] font-semibold transition">🔍 Büyüt</button>
                <button type="button" data-card-open="${esc(tr.symbol)}" data-card-tf="${esc(tr.tf || '1d')}" class="px-2 py-0.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[10px] font-semibold transition">Grafikte Aç</button>
                <button type="button" data-card-del="${esc(tr.id)}" title="Takipten kaldır" aria-label="Takipten kaldır" class="px-1.5 py-0.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[10px] transition">✕</button>
            </div>
        </div>

        <!-- Küçük Grafik Penceresi -->
        <div class="p-2 bg-appbg/70 border-b border-borderc/80 relative">
            <div class="rounded-xl overflow-hidden border border-borderc/80 group-hover:border-sky-500/40 transition">
                ${miniSvg}
            </div>
        </div>

        <!-- Alt Satır: Genel Bilgiler (Güven Skoru, Formasyon, Mum/Hacim, İşlem Planı) -->
        <div class="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <!-- Birleşik Güven Skoru -->
            <div class="bg-appbg/75 rounded-xl p-2 border border-borderc/70 flex flex-col justify-between gap-1">
                <div class="flex items-center justify-between gap-1">
                    <span class="text-[10px] text-slate-400 font-semibold uppercase tracking-wide">Güven Skoru</span>
                    <span class="font-mono text-[10px] font-bold ${scoreTxtCol}">${verdictTxt}</span>
                </div>
                <div class="flex items-baseline gap-1 font-mono tabular-nums">
                    <span class="text-base font-bold text-white">${score}</span>
                    <span class="text-[10px] text-slate-400">/ 100</span>
                </div>
                <div class="w-full h-1.5 bg-panel rounded-full overflow-hidden border border-borderc/70">
                    <div class="h-full ${scoreCol} rounded-full" style="width: ${Math.max(0, Math.min(100, score))}%;"></div>
                </div>
            </div>

            <!-- Fiyat Formasyonu -->
            <div class="bg-appbg/75 rounded-xl p-2 border border-borderc/70 flex flex-col justify-between gap-1 min-w-0">
                <span class="text-[10px] text-slate-400 font-semibold uppercase tracking-wide">Fiyat Formasyonu</span>
                <div class="text-xs font-bold text-white truncate" title="${esc(tr.patName)}">${esc(tr.patName)}</div>
                <div class="text-[10px] font-mono text-sky-300/90 truncate">${esc(patSubText)}</div>
            </div>

            <!-- Mum & Hacim Teyidi -->
            <div class="bg-appbg/75 rounded-xl p-2 border border-borderc/70 flex flex-col justify-between gap-1 min-w-0">
                <span class="text-[10px] text-slate-400 font-semibold uppercase tracking-wide">Mum &amp; Hacim Teyidi</span>
                <div class="text-xs font-bold text-slate-100 truncate" title="${esc(tr.candleName)}">${esc(tr.candleName)}</div>
                <div class="text-[10px] font-mono text-slate-400 truncate">${esc(candleSubText)}</div>
            </div>

            <!-- İşlem Planı -->
            <div class="bg-appbg/75 rounded-xl p-2 border border-borderc/70 flex flex-col justify-between gap-1">
                <div class="flex items-center justify-between gap-1">
                    <span class="text-[10px] text-slate-400 font-semibold uppercase tracking-wide">İşlem Planı</span>
                    <span class="font-mono text-[10px] text-amber-300">R:R ${rr1Str} / ${rr2Str}</span>
                </div>
                <div class="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono text-[10px] tabular-nums">
                    <div class="flex justify-between"><span class="text-slate-400">Giriş</span><span class="text-sky-300 font-semibold">${fmt(tr.entry)}</span></div>
                    <div class="flex justify-between"><span class="text-slate-400">SL</span><span class="text-rose-400 font-semibold">${fmt(tr.sl)}</span></div>
                    <div class="flex justify-between"><span class="text-slate-400">TP1</span><span class="text-emerald-400 font-semibold">${fmt(tr.tp1)}</span></div>
                    <div class="flex justify-between"><span class="text-slate-400">TP2</span><span class="text-purple-300 font-semibold">${fmt(tr.tp2)}</span></div>
                </div>
                <div class="flex items-center justify-between text-[10px] font-mono pt-0.5 border-t border-borderc/60 tabular-nums">
                    <span class="text-slate-400">Son: <b class="text-amber-300">${fmt(tr.lastPrice)}</b></span>
                    ${Number.isFinite(Number(tr.riskAmount)) && Number(tr.riskAmount) > 0
                        ? `<span class="text-slate-400">Risk: <b class="text-slate-200">${Number(tr.riskAmount).toFixed(0)}</b></span>`
                        : `<span class="text-slate-500">${isBull ? 'Alım' : 'Satım'} Planı</span>`}
                </div>
            </div>
        </div>
    </article>`;
}

/**
 * Büyütülmüş sinyal kartı penceresi (Modal) içeriğini üretir.
 */
export function renderExpandedSignalModalHtml(tr, snapshot, fmtPriceFn, escHtmlFn) {
    const fmt = typeof fmtPriceFn === 'function' ? fmtPriceFn : (v => String(v));
    const esc = typeof escHtmlFn === 'function' ? escHtmlFn : (s => String(s ?? ''));

    const isBull = tr.dir === 'bull';
    const { cls: stCls, txt: stTxt } = journalStatusBadge(tr.status, { tp1Text: 'TP1 ✓ (BE)', exitReason: tr.exitReason });

    const dispR = tr.realizedR !== null && tr.realizedR !== undefined ? Number(tr.realizedR) : Number(tr.liveR || 0);
    const rCls = dispR > 0 ? 'text-emerald-400' : dispR < 0 ? 'text-rose-400' : 'text-slate-300';

    const score = Number.isFinite(Number(tr.score)) ? Math.round(Number(tr.score)) : 0;
    const scoreCol = score >= 75 ? 'bg-emerald-400' : score >= 55 ? 'bg-sky-400' : score >= 40 ? 'bg-amber-400' : 'bg-rose-400';
    const scoreTxtCol = score >= 75 ? 'text-emerald-300' : score >= 55 ? 'text-sky-300' : score >= 40 ? 'text-amber-300' : 'text-rose-300';
    const verdictTxt = score >= 75 ? 'GÜÇLÜ KURULUM' : score >= 55 ? 'ORTA / İZLENEBİLİR' : 'TEMKİNLİ';

    const risk = Math.abs((Number(tr.entry) || 0) - (Number(tr.sl) || 0));
    const rr1Calc = risk > 0 ? Math.abs((Number(tr.tp1) || 0) - (Number(tr.entry) || 0)) / risk : null;
    const rr2Calc = risk > 0 ? Math.abs((Number(tr.tp2) || 0) - (Number(tr.entry) || 0)) / risk : null;
    const meta = (snapshot && snapshot.meta) || {};
    const rr1Str = Number.isFinite(meta.rr1) ? meta.rr1.toFixed(2) : (rr1Calc ? rr1Calc.toFixed(2) : '-');
    const rr2Str = Number.isFinite(meta.rr2) ? meta.rr2.toFixed(2) : (rr2Calc ? rr2Calc.toFixed(2) : '-');

    const dt = new Date(tr.createdAt || Date.now());
    const dateStr = `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}.${dt.getFullYear()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

    const patSubParts = [];
    if (Number.isFinite(meta.patQuality)) patSubParts.push(`Kalite: %${meta.patQuality}`);
    if (Number.isFinite(meta.uTouches) && Number.isFinite(meta.lTouches)) {
        patSubParts.push(`Temas: Üst ${meta.uTouches} / Alt ${meta.lTouches}`);
    }
    if (meta.isBreakout === true) patSubParts.push('Kırılım Onaylı');
    else if (meta.isBreakout === false) patSubParts.push('Sıkışma (Kırılım Bekliyor)');
    const patSubText = patSubParts.length ? patSubParts.join(' • ') : (isBull ? 'Yükseliş Kurulumu' : 'Düşüş Kurulumu');

    const candleSubText = Number.isFinite(meta.candleVolRatio)
        ? `Hacim: Ortalama ${meta.candleVolRatio}x`
        : (tr.candleName && tr.candleName !== 'Mum Teyidi Yok' ? 'Kapanış teyitli mum' : 'Ek mum teyidi bekleniyor');

    const largeSvg = renderMiniChartSvg(tr, snapshot, fmt, { large: true });

    return `
        <!-- Modal Üst Başlık -->
        <div class="px-5 py-3.5 bg-card border-b border-borderc flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
                <span class="font-mono font-bold text-base sm:text-lg text-white">${esc(tr.symbol)}</span>
                <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-appbg border border-borderc text-sky-300">${esc(String(tr.tf || '1d').toUpperCase())}</span>
                <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-md border ${isBull ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' : 'bg-rose-500/15 text-rose-300 border-rose-500/35'}">${isBull ? 'LONG' : 'SHORT'}</span>
                <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-md border ${stCls}">${stTxt}</span>
                <span class="font-mono font-bold text-sm tabular-nums ${rCls} ml-1">${dispR >= 0 ? '+' : ''}${dispR.toFixed(2)}R</span>
                <span class="text-[11px] font-mono text-slate-400">• Kayıt: ${dateStr}</span>
            </div>
            <div class="flex items-center gap-2">
                <button type="button" data-expand-refresh="1" class="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold transition">🔄 Fiyatı Güncelle</button>
                <button type="button" data-expand-open="${esc(tr.symbol)}" data-expand-tf="${esc(tr.tf || '1d')}" class="px-3 py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold transition">Ana Grafikte Aç</button>
                <button type="button" data-expand-del="${esc(tr.id)}" class="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-semibold transition">Sil</button>
                <button id="closeExpandModalBtn" type="button" aria-label="Büyütülmüş kartı kapat" class="text-slate-400 hover:text-white px-2.5 py-1 rounded-lg text-base">✕</button>
            </div>
        </div>

        <!-- İçerik -->
        <div class="p-4 sm:p-5 overflow-y-auto space-y-4">
            <!-- Büyük Grafik Alanı -->
            <div class="rounded-2xl overflow-hidden border border-borderc bg-appbg shadow-inner">
                ${largeSvg}
            </div>

            <!-- Geniş Özet Kutuları -->
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <!-- Birleşik Güven Skoru -->
                <div class="bg-card/85 rounded-xl p-3.5 border border-borderc flex flex-col justify-between gap-2">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-[11px] text-slate-400 font-semibold uppercase tracking-wide">Birleşik Güven Skoru</span>
                        <span class="font-mono text-[10px] font-bold ${scoreTxtCol}">${verdictTxt}</span>
                    </div>
                    <div class="flex items-baseline gap-1.5 font-mono tabular-nums">
                        <span class="text-2xl font-bold text-white">${score}</span>
                        <span class="text-xs text-slate-400">/ 100</span>
                    </div>
                    <div class="w-full h-2 bg-appbg rounded-full overflow-hidden border border-borderc">
                        <div class="h-full ${scoreCol} rounded-full" style="width: ${Math.max(0, Math.min(100, score))}%;"></div>
                    </div>
                </div>

                <!-- Fiyat Formasyonu -->
                <div class="bg-card/85 rounded-xl p-3.5 border border-borderc flex flex-col justify-between gap-1.5 min-w-0">
                    <span class="text-[11px] text-slate-400 font-semibold uppercase tracking-wide">Fiyat Formasyonu</span>
                    <div class="text-sm font-bold text-white leading-snug">${esc(tr.patName)}</div>
                    <div class="text-[11px] font-mono text-sky-300/90">${esc(patSubText)}</div>
                </div>

                <!-- Mum & Hacim Teyidi -->
                <div class="bg-card/85 rounded-xl p-3.5 border border-borderc flex flex-col justify-between gap-1.5 min-w-0">
                    <span class="text-[11px] text-slate-400 font-semibold uppercase tracking-wide">Mum &amp; Hacim Teyidi</span>
                    <div class="text-sm font-bold text-slate-100 leading-snug">${esc(tr.candleName)}</div>
                    <div class="text-[11px] font-mono text-slate-400">${esc(candleSubText)}</div>
                </div>

                <!-- İşlem Planı -->
                <div class="bg-card/85 rounded-xl p-3.5 border border-borderc flex flex-col justify-between gap-2">
                    <div class="flex items-center justify-between gap-1">
                        <span class="text-[11px] text-slate-400 font-semibold uppercase tracking-wide">İşlem Planı</span>
                        <span class="font-mono text-[11px] text-amber-300">R:R ${rr1Str} / ${rr2Str}</span>
                    </div>
                    <div class="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-xs tabular-nums">
                        <div class="flex justify-between"><span class="text-slate-400">Giriş</span><span class="text-sky-300 font-bold">${fmt(tr.entry)}</span></div>
                        <div class="flex justify-between"><span class="text-slate-400">SL</span><span class="text-rose-400 font-bold">${fmt(tr.sl)}</span></div>
                        <div class="flex justify-between"><span class="text-slate-400">TP1</span><span class="text-emerald-400 font-bold">${fmt(tr.tp1)}</span></div>
                        <div class="flex justify-between"><span class="text-slate-400">TP2</span><span class="text-purple-300 font-bold">${fmt(tr.tp2)}</span></div>
                    </div>
                    <div class="flex items-center justify-between text-[11px] font-mono pt-1.5 border-t border-borderc/80 tabular-nums">
                        <span class="text-slate-400">Son: <b class="text-amber-300">${fmt(tr.lastPrice)}</b></span>
                        ${Number.isFinite(Number(tr.riskAmount)) && Number(tr.riskAmount) > 0
                            ? `<span class="text-slate-400">Risk: <b class="text-slate-200">${Number(tr.riskAmount).toFixed(0)}</b></span>`
                            : `<span class="text-slate-500">${isBull ? 'Alım' : 'Satım'} Planı</span>`}
                    </div>
                </div>
            </div>
        </div>
    `;
}
