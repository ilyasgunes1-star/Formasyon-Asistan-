// =====================================================================
// GRAFİK ÇİZİM ARAÇLARI MOTORU (TREND, YATAY, KUTU, FİBONACCİ, CETVEL)
// =====================================================================

export const STORAGE_DRAWINGS_PREFIX = 'fmt_drawings_v1:';
export const MAX_DRAWINGS_PER_SYMBOL = 50;

export const DRAWING_TOOLS = [
    { id: 'cursor', label: 'İmleç', icon: '↖', points: 0 },
    { id: 'trendline', label: 'Trend', icon: '╱', points: 2 },
    { id: 'hline', label: 'Yatay', icon: '━', points: 1 },
    { id: 'rect', label: 'Bölge', icon: '▭', points: 2 },
    { id: 'fib', label: 'Fib', icon: '📐', points: 2 },
    { id: 'measure', label: 'Cetvel', icon: '📏', points: 2 }
];

export const DRAWING_COLORS = [
    { hex: '#38bdf8', name: 'Mavi' },
    { hex: '#10b981', name: 'Yeşil' },
    { hex: '#f43f5e', name: 'Kırmızı' },
    { hex: '#f59e0b', name: 'Sarı' }
];

export const FIB_LEVELS = [
    { ratio: 0, label: '0', color: '#94a3b8' },
    { ratio: 0.236, label: '0.236', color: '#38bdf8' },
    { ratio: 0.382, label: '0.382', color: '#22d3ee' },
    { ratio: 0.5, label: '0.5', color: '#f59e0b' },
    { ratio: 0.618, label: '0.618', color: '#10b981' },
    { ratio: 0.786, label: '0.786', color: '#a855f7' },
    { ratio: 1, label: '1', color: '#94a3b8' }
];

export function hexToRgba(hex, alpha = 0.15) {
    const clean = String(hex || '#38bdf8').replace('#', '');
    if (clean.length !== 6) return `rgba(56,189,248,${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
        return `rgba(56,189,248,${alpha})`;
    }
    return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Mıknatıs modu açıksa tıklanan fiyatı en yakın mum ucuna (High/Low/Open/Close) yapıştırır.
 */
export function snapPriceToBar(rawPrice, bar, magnetEnabled = false) {
    if (!magnetEnabled || !bar || !Number.isFinite(rawPrice)) return rawPrice;
    const candidates = [bar.high, bar.low, bar.close, bar.open].filter(Number.isFinite);
    if (!candidates.length) return rawPrice;
    let best = candidates[0];
    let minDist = Math.abs(rawPrice - best);
    for (let i = 1; i < candidates.length; i++) {
        const d = Math.abs(rawPrice - candidates[i]);
        if (d < minDist) {
            minDist = d;
            best = candidates[i];
        }
    }
    return best;
}

/**
 * İki fiyat noktası arasında klasik Fibonacci düzeltme seviyelerini hesaplar.
 * p1: başlangıç ucu (1.0), p2: bitiş ucu (0.0)
 */
export function calcFibLevels(p1Price, p2Price) {
    if (!Number.isFinite(p1Price) || !Number.isFinite(p2Price)) return [];
    const diff = p1Price - p2Price;
    return FIB_LEVELS.map(lv => ({
        ...lv,
        price: p2Price + diff * lv.ratio
    }));
}

/**
 * İki nokta arasındaki ölçüm cetveli metriklerini (fark, yüzde, bar sayısı) hesaplar.
 */
export function calcMeasureMetrics(p1, p2, bars = []) {
    if (!p1 || !p2 || !Number.isFinite(p1.price) || !Number.isFinite(p2.price)) {
        return { diff: 0, pct: 0, barDelta: 0, isUp: true };
    }
    const diff = p2.price - p1.price;
    const pct = p1.price !== 0 ? (diff / Math.abs(p1.price)) * 100 : 0;
    const i1 = findNearestBarIndex(bars, p1.time);
    const i2 = findNearestBarIndex(bars, p2.time);
    const barDelta = (i1 >= 0 && i2 >= 0) ? Math.abs(i2 - i1) : 0;
    return {
        diff,
        pct,
        barDelta,
        isUp: diff >= 0
    };
}

export function findNearestBarIndex(bars, time) {
    if (!Array.isArray(bars) || !bars.length || !Number.isFinite(time)) return -1;
    let lo = 0;
    let hi = bars.length - 1;
    if (time <= bars[0].time) return 0;
    if (time >= bars[hi].time) return hi;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (bars[mid].time === time) return mid;
        if (bars[mid].time < time) lo = mid + 1;
        else hi = mid - 1;
    }
    const dLo = Math.abs(bars[lo].time - time);
    const dHi = Math.abs(bars[hi].time - time);
    return dLo < dHi ? lo : hi;
}

export function sanitizeDrawingsList(list) {
    if (!Array.isArray(list)) return [];
    const validTypes = new Set(['trendline', 'hline', 'rect', 'fib', 'measure']);
    const out = [];
    for (const d of list) {
        if (!d || typeof d !== 'object' || !validTypes.has(d.type)) continue;
        if (!d.p1 || !Number.isFinite(Number(d.p1.price)) || !Number.isFinite(Number(d.p1.time))) continue;
        const clean = {
            id: String(d.id || `drw_${Date.now()}_${out.length}`),
            type: d.type,
            color: String(d.color || '#38bdf8'),
            p1: { time: Number(d.p1.time), price: Number(d.p1.price) }
        };
        if (d.type !== 'hline') {
            if (!d.p2 || !Number.isFinite(Number(d.p2.price)) || !Number.isFinite(Number(d.p2.time))) continue;
            clean.p2 = { time: Number(d.p2.time), price: Number(d.p2.price) };
        }
        out.push(clean);
        if (out.length >= MAX_DRAWINGS_PER_SYMBOL) break;
    }
    return out;
}

export function loadSymbolDrawings(symbol, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    if (!symbol || !storage) return [];
    try {
        const raw = storage.getItem(`${STORAGE_DRAWINGS_PREFIX}${String(symbol).toUpperCase().trim()}`);
        if (!raw) return [];
        return sanitizeDrawingsList(JSON.parse(raw));
    } catch (e) {
        return [];
    }
}

export function saveSymbolDrawings(symbol, drawings, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    if (!symbol || !storage) return;
    try {
        const key = `${STORAGE_DRAWINGS_PREFIX}${String(symbol).toUpperCase().trim()}`;
        const clean = sanitizeDrawingsList(drawings);
        if (!clean.length) storage.removeItem(key);
        else storage.setItem(key, JSON.stringify(clean));
    } catch (e) {}
}

/**
 * Lightweight Charts fiyat grafiğinin üzerine tam hizalı, zoom/pan/LOG uyumlu
 * interaktif çizim katmanı oluşturur.
 */
export function createDrawingOverlay({ container, getChartApi, getBars, fmtPrice, onStateChange }) {
    let canvas = null;
    let activeTool = 'cursor';
    let activeColor = '#38bdf8';
    let magnetEnabled = true;
    let drawings = [];
    let draft = null; // { type, color, p1, p2 }
    let activeSymbol = '';
    let rafId = 0;
    let pointerDown = false;

    function notify() {
        if (typeof onStateChange === 'function') {
            onStateChange({
                tool: activeTool,
                color: activeColor,
                magnet: magnetEnabled,
                count: drawings.length,
                hasDraft: Boolean(draft)
            });
        }
    }

    function ensureCanvas() {
        if (!container) return null;
        if (!canvas || !container.contains(canvas)) {
            canvas = document.createElement('canvas');
            canvas.dataset.testid = 'drawing-canvas';
            canvas.style.position = 'absolute';
            canvas.style.top = '0';
            canvas.style.left = '0';
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.pointerEvents = activeTool === 'cursor' ? 'none' : 'auto';
            canvas.style.cursor = activeTool === 'cursor' ? '' : 'crosshair';
            canvas.style.zIndex = '12';
            canvas.style.touchAction = 'none';
            container.appendChild(canvas);
            attachCanvasEvents(canvas);
        }
        return canvas;
    }

    function syncChartScrollLock() {
        const api = getChartApi();
        const isDrawing = activeTool !== 'cursor';
        if (canvas) {
            canvas.style.pointerEvents = isDrawing ? 'auto' : 'none';
            canvas.style.cursor = isDrawing ? 'crosshair' : '';
        }
        if (container) {
            container.style.cursor = isDrawing ? 'crosshair' : '';
        }
        if (api && api.priceChart) {
            try {
                api.priceChart.applyOptions({
                    handleScroll: {
                        mouseWheel: true,
                        pressedMouseMove: !isDrawing,
                        horzTouchDrag: !isDrawing,
                        vertTouchDrag: !isDrawing
                    }
                });
            } catch (e) {}
        }
    }

    function getPlotWidth(totalW) {
        const api = getChartApi();
        let axisW = 88;
        if (api && api.priceChart) {
            try {
                const w = api.priceChart.priceScale('right').width();
                if (Number.isFinite(w) && w > 20) axisW = w;
            } catch (e) {}
        }
        return Math.max(40, totalW - axisW);
    }

    function estimateStepSec(bars) {
        if (!Array.isArray(bars) || bars.length < 2) return 86400;
        const diffs = [];
        const start = Math.max(1, bars.length - 6);
        for (let i = start; i < bars.length; i++) {
            const d = Number(bars[i].time) - Number(bars[i - 1].time);
            if (Number.isFinite(d) && d > 0) diffs.push(d);
        }
        if (!diffs.length) return 86400;
        diffs.sort((a, b) => a - b);
        const mid = Math.floor(diffs.length / 2);
        const med = diffs.length % 2 === 1 ? diffs[mid] : (diffs[mid - 1] + diffs[mid]) / 2;
        return Math.max(60, med);
    }

    function timeToX(time) {
        const api = getChartApi();
        if (!api || !api.priceChart) return null;
        const ts = api.priceChart.timeScale();
        let x = ts.timeToCoordinate(time);
        if (x !== null && Number.isFinite(x)) return x;

        const bars = getBars() || [];
        if (!bars.length) return null;
        if (bars.length === 1) return ts.logicalToCoordinate(0);

        const stepSec = estimateStepSec(bars);
        if (time < bars[0].time) {
            const diffBars = (bars[0].time - time) / stepSec;
            return ts.logicalToCoordinate(-diffBars);
        }
        if (time > bars[bars.length - 1].time) {
            const diffBars = (time - bars[bars.length - 1].time) / stepSec;
            return ts.logicalToCoordinate((bars.length - 1) + diffBars);
        }
        const idx = findNearestBarIndex(bars, time);
        if (idx < 0) return null;
        return ts.logicalToCoordinate(idx);
    }

    function priceToY(price) {
        const api = getChartApi();
        if (!api || !api.candleSeries) return null;
        const y = api.candleSeries.priceToCoordinate(price);
        return (y !== null && Number.isFinite(y)) ? y : null;
    }

    function coordsToPoint(x, y, explicitTime = null) {
        const api = getChartApi();
        if (!api || !api.priceChart || !api.candleSeries) return null;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        const rawPrice = api.candleSeries.coordinateToPrice(y);
        if (!Number.isFinite(rawPrice)) return null;

        const bars = getBars() || [];
        if (!bars.length) return null;

        let time = explicitTime;
        let bar = null;
        if (Number.isFinite(time)) {
            const idx = findNearestBarIndex(bars, time);
            if (idx >= 0 && bars[idx].time === time) bar = bars[idx];
        } else {
            const logical = api.priceChart.timeScale().coordinateToLogical(x);
            if (!Number.isFinite(logical)) return null;
            const rounded = Math.round(logical);
            if (rounded >= 0 && rounded < bars.length) {
                bar = bars[rounded];
                time = bar.time;
            } else if (bars.length >= 2) {
                const stepSec = estimateStepSec(bars);
                if (rounded < 0) {
                    time = bars[0].time + rounded * stepSec;
                } else {
                    time = bars[bars.length - 1].time + (rounded - (bars.length - 1)) * stepSec;
                }
            } else {
                time = bars[0].time;
            }
        }

        const price = snapPriceToBar(rawPrice, bar, magnetEnabled && activeTool !== 'hline');
        return { time, price };
    }

    function paramToPoint(param) {
        if (!param || !param.point) return null;
        return coordsToPoint(param.point.x, param.point.y, Number.isFinite(param.time) ? param.time : null);
    }

    function clientEventToLocal(e) {
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function drawRoundedBox(ctx, x, y, w, h, r) {
        if (typeof ctx.roundRect === 'function') {
            ctx.beginPath();
            ctx.roundRect(x, y, w, h, r);
            ctx.fill();
            return;
        }
        const rad = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + rad, y);
        ctx.lineTo(x + w - rad, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
        ctx.lineTo(x + w, y + h - rad);
        ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
        ctx.lineTo(x + rad, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
        ctx.lineTo(x, y + rad);
        ctx.quadraticCurveTo(x, y, x + rad, y);
        ctx.closePath();
        ctx.fill();
    }

    function drawTag(ctx, text, x, y, bgColor, textColor = '#f8fafc', align = 'left') {
        ctx.font = '600 10px "JetBrains Mono", monospace';
        const metrics = ctx.measureText(text);
        const padX = 6;
        const boxW = metrics.width + padX * 2;
        const boxH = 18;
        const bx = align === 'right' ? (x - boxW) : align === 'center' ? (x - boxW / 2) : x;
        const by = y - boxH / 2;

        ctx.fillStyle = bgColor;
        drawRoundedBox(ctx, bx, by, boxW, boxH, 5);

        ctx.fillStyle = textColor;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + padX, y + 0.5);
    }

    function drawItem(ctx, item, plotW, plotH, isDraft = false) {
        const col = item.color || '#38bdf8';
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, plotW, plotH);
        ctx.clip();

        if (item.type === 'hline') {
            const y = priceToY(item.p1.price);
            if (y !== null) {
                ctx.strokeStyle = col;
                ctx.lineWidth = 1.6;
                ctx.setLineDash(isDraft ? [5, 4] : []);
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(plotW, y);
                ctx.stroke();
                ctx.setLineDash([]);
                drawTag(ctx, fmtPrice(item.p1.price), plotW - 6, y, col, '#0b1120', 'right');
            }
            ctx.restore();
            return;
        }

        if (!item.p2) {
            ctx.restore();
            return;
        }

        const x1 = timeToX(item.p1.time);
        const y1 = priceToY(item.p1.price);
        const x2 = timeToX(item.p2.time);
        const y2 = priceToY(item.p2.price);
        if (x1 === null || y1 === null || x2 === null || y2 === null) {
            ctx.restore();
            return;
        }

        if (item.type === 'trendline') {
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.setLineDash(isDraft ? [6, 4] : []);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = '#0b1120';
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            for (const [px, py] of [[x1, y1], [x2, y2]]) {
                ctx.beginPath();
                ctx.arc(px, py, 3.8, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }
        } else if (item.type === 'rect') {
            const rx = Math.min(x1, x2);
            const ry = Math.min(y1, y2);
            const rw = Math.abs(x2 - x1);
            const rh = Math.abs(y2 - y1);

            ctx.fillStyle = hexToRgba(col, 0.14);
            ctx.fillRect(rx, ry, rw, rh);

            ctx.strokeStyle = col;
            ctx.lineWidth = 1.5;
            ctx.setLineDash(isDraft ? [5, 4] : []);
            ctx.strokeRect(rx, ry, rw, rh);
            ctx.setLineDash([]);
        } else if (item.type === 'fib') {
            const leftX = Math.min(x1, x2);
            const rightX = Math.max(x1, x2, leftX + 110);
            const levels = calcFibLevels(item.p1.price, item.p2.price);

            const l50 = levels.find(l => l.ratio === 0.5);
            const l618 = levels.find(l => l.ratio === 0.618);
            if (l50 && l618) {
                const gy1 = priceToY(l50.price);
                const gy2 = priceToY(l618.price);
                if (gy1 !== null && gy2 !== null) {
                    ctx.fillStyle = 'rgba(16,185,129,0.10)';
                    ctx.fillRect(leftX, Math.min(gy1, gy2), rightX - leftX, Math.abs(gy2 - gy1));
                }
            }

            ctx.strokeStyle = 'rgba(148,163,184,0.45)';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.setLineDash([]);

            for (const lv of levels) {
                const ly = priceToY(lv.price);
                if (ly === null) continue;
                ctx.strokeStyle = lv.color;
                ctx.lineWidth = (lv.ratio === 0.618 || lv.ratio === 0.5) ? 1.6 : 1.1;
                ctx.beginPath();
                ctx.moveTo(leftX, ly);
                ctx.lineTo(rightX, ly);
                ctx.stroke();

                ctx.font = '600 10px "JetBrains Mono", monospace';
                ctx.fillStyle = lv.color;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'bottom';
                ctx.fillText(`${lv.label} (${fmtPrice(lv.price)})`, leftX + 4, ly - 2);
            }
        } else if (item.type === 'measure') {
            const m = calcMeasureMetrics(item.p1, item.p2, getBars());
            const mCol = m.isUp ? '#10b981' : '#f43f5e';
            const rx = Math.min(x1, x2);
            const ry = Math.min(y1, y2);
            const rw = Math.abs(x2 - x1);
            const rh = Math.abs(y2 - y1);

            ctx.fillStyle = hexToRgba(mCol, 0.14);
            ctx.fillRect(rx, ry, rw, rh);
            ctx.strokeStyle = mCol;
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(rx, ry, rw, rh);

            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.setLineDash([]);

            const sign = m.pct >= 0 ? '+' : '';
            const label = `${sign}${m.pct.toFixed(2)}% (${sign}${fmtPrice(m.diff)}) • ${m.barDelta} Bar`;
            const tagX = Math.max(70, Math.min(plotW - 70, (x1 + x2) / 2));
            const tagY = m.isUp ? Math.max(14, ry - 12) : Math.min(plotH - 14, ry + rh + 12);
            drawTag(ctx, label, tagX, tagY, mCol, '#0b1120', 'center');
        }

        ctx.restore();
    }

    function redraw() {
        const cvs = ensureCanvas();
        if (!cvs || !container) return;
        const w = container.clientWidth || 0;
        const h = container.clientHeight || 0;
        if (w <= 0 || h <= 0) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(w * dpr);
        const targetH = Math.round(h * dpr);
        if (cvs.width !== targetW || cvs.height !== targetH) {
            cvs.width = targetW;
            cvs.height = targetH;
        }

        const ctx = cvs.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        if (!drawings.length && !draft) return;

        const plotW = getPlotWidth(w);
        const plotH = Math.max(20, h - 26);

        for (const item of drawings) {
            drawItem(ctx, item, plotW, plotH, false);
        }
        if (draft) {
            drawItem(ctx, draft, plotW, plotH, true);
        }
    }

    function scheduleRedraw() {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = 0;
            redraw();
        });
    }

    function commitDraft(endPoint) {
        if (!draft) return;
        drawings.push({
            id: `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: draft.type,
            color: draft.color,
            p1: draft.p1,
            p2: endPoint || draft.p2
        });
        if (drawings.length > MAX_DRAWINGS_PER_SYMBOL) drawings.shift();
        draft = null;
        saveSymbolDrawings(activeSymbol, drawings);
        scheduleRedraw();
        notify();
    }

    function placeHline(pt) {
        drawings.push({
            id: `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'hline',
            color: activeColor,
            p1: pt
        });
        if (drawings.length > MAX_DRAWINGS_PER_SYMBOL) drawings.shift();
        draft = null;
        saveSymbolDrawings(activeSymbol, drawings);
        scheduleRedraw();
        notify();
    }

    // Doğrudan tuval etkileşimi: hem tıkla-tıkla hem basılı tut-sürükle-bırak destekler
    let dragStartPx = null;
    let startedOnDown = false;

    function attachCanvasEvents(cvs) {
        cvs.addEventListener('pointerdown', e => {
            if (activeTool === 'cursor' || e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            const pos = clientEventToLocal(e);
            if (!pos) return;
            const pt = coordsToPoint(pos.x, pos.y);
            if (!pt) return;

            if (activeTool === 'hline') {
                placeHline(pt);
                return;
            }

            if (!draft) {
                draft = {
                    type: activeTool,
                    color: activeColor,
                    p1: pt,
                    p2: pt
                };
                dragStartPx = pos;
                startedOnDown = true;
                scheduleRedraw();
                notify();
            } else {
                // İkinci tıklama → bitir
                startedOnDown = false;
                dragStartPx = null;
                commitDraft(pt);
            }
        });

        cvs.addEventListener('pointermove', e => {
            if (activeTool === 'cursor') return;
            const pos = clientEventToLocal(e);
            if (!pos) return;
            const pt = coordsToPoint(pos.x, pos.y);
            if (!pt) return;

            if (activeTool === 'hline') {
                draft = { type: 'hline', color: activeColor, p1: pt };
                scheduleRedraw();
                return;
            }
            if (draft) {
                draft.p2 = pt;
                scheduleRedraw();
            }
        });

        cvs.addEventListener('pointerup', e => {
            if (activeTool === 'cursor' || e.button !== 0) return;
            if (!draft || !startedOnDown || !dragStartPx) return;
            const pos = clientEventToLocal(e);
            startedOnDown = false;
            const dist = pos ? Math.hypot(pos.x - dragStartPx.x, pos.y - dragStartPx.y) : 0;
            dragStartPx = null;
            // Kullanıcı basılı tutup >10px sürüklediyse bırakınca çizimi tamamla;
            // sadece tek tıklayıp bıraktıysa ikinci tıklama için taslağı canlı tut!
            if (dist >= 10 && pos) {
                const pt = coordsToPoint(pos.x, pos.y);
                commitDraft(pt || draft.p2);
            }
        });

        cvs.addEventListener('mouseleave', () => {
            if (activeTool === 'hline' && draft) {
                draft = null;
                scheduleRedraw();
            }
        });

        cvs.addEventListener('contextmenu', e => {
            if (activeTool !== 'cursor' || draft) {
                e.preventDefault();
                if (!cancelDraft()) setTool('cursor');
            }
        });
    }

    function setTool(toolId) {
        activeTool = DRAWING_TOOLS.some(t => t.id === toolId) ? toolId : 'cursor';
        draft = null;
        dragStartPx = null;
        startedOnDown = false;
        ensureCanvas();
        syncChartScrollLock();
        scheduleRedraw();
        notify();
    }

    function setColor(hex) {
        activeColor = hex || '#38bdf8';
        if (draft) draft.color = activeColor;
        scheduleRedraw();
        notify();
    }

    function setMagnet(enabled) {
        magnetEnabled = Boolean(enabled);
        notify();
    }

    function setSymbol(sym) {
        activeSymbol = String(sym || '').toUpperCase().trim();
        draft = null;
        drawings = loadSymbolDrawings(activeSymbol);
        scheduleRedraw();
        notify();
    }

    function cancelDraft() {
        if (!draft) return false;
        draft = null;
        dragStartPx = null;
        startedOnDown = false;
        scheduleRedraw();
        notify();
        return true;
    }

    function undo() {
        if (draft) {
            return cancelDraft();
        }
        if (!drawings.length) return false;
        drawings.pop();
        saveSymbolDrawings(activeSymbol, drawings);
        scheduleRedraw();
        notify();
        return true;
    }

    function clearAll() {
        draft = null;
        drawings = [];
        saveSymbolDrawings(activeSymbol, drawings);
        scheduleRedraw();
        notify();
    }

    function handleClick(param) {
        if (activeTool === 'cursor') return false;
        const pt = paramToPoint(param);
        if (!pt) return true;
        if (activeTool === 'hline') {
            placeHline(pt);
            return true;
        }
        if (!draft) {
            draft = { type: activeTool, color: activeColor, p1: pt, p2: pt };
            scheduleRedraw();
            notify();
            return true;
        }
        commitDraft(pt);
        return true;
    }

    function handleMove(param) {
        if (activeTool === 'cursor') return;
        const pt = paramToPoint(param);
        if (!pt) return;
        if (activeTool === 'hline') {
            draft = { type: 'hline', color: activeColor, p1: pt };
            scheduleRedraw();
            return;
        }
        if (draft) {
            draft.p2 = pt;
            scheduleRedraw();
        }
    }

    // Dikey ölçek (Y-ekseni) sürükleme ve tekerlek zoom sırasında canlı hizalama
    if (container) {
        container.addEventListener('pointerdown', () => { pointerDown = true; });
        window.addEventListener('pointerup', () => {
            if (pointerDown) {
                pointerDown = false;
                scheduleRedraw();
            }
        });
        container.addEventListener('pointermove', () => {
            if (pointerDown && (drawings.length || draft)) scheduleRedraw();
        });
        container.addEventListener('wheel', () => {
            if (drawings.length || draft) scheduleRedraw();
        }, { passive: true });
    }

    return {
        getTool: () => activeTool,
        getColor: () => activeColor,
        getMagnet: () => magnetEnabled,
        getDrawings: () => drawings,
        setTool,
        setColor,
        setMagnet,
        setSymbol,
        cancelDraft,
        undo,
        clearAll,
        handleClick,
        handleMove,
        redraw: scheduleRedraw,
        mount: () => { ensureCanvas(); syncChartScrollLock(); scheduleRedraw(); }
    };
}
