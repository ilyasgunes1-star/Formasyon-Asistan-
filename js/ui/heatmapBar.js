// Piyasa ısı haritası şeridi: dönem seçici, endeks/sektör kutuları, kaynak ve tazelik.
// Tüm metinler textContent ile yazılır; innerHTML kullanılmaz.
import { formatChange, formatPrice } from '../format.js?v=20261211a10';
import { PERIOD_LABELS, heatLevel } from '../heatmap.js?v=20261211a10';
import { TZ, formatClock } from '../session.js?v=20261211a10';
import { $ } from './dom.js?v=20261211a10';

// Sınıflar burada tam yazılır ki Tailwind derleyicisi görsün.
const LEVEL_CLS = {
    4: 'bg-emerald-600 text-white',
    3: 'bg-emerald-700/80 text-emerald-50',
    2: 'bg-emerald-800/70 text-emerald-100',
    1: 'bg-emerald-900/60 text-emerald-200',
    0: 'bg-slate-700/50 text-slate-200',
    '-1': 'bg-rose-900/60 text-rose-200',
    '-2': 'bg-rose-800/70 text-rose-100',
    '-3': 'bg-rose-700/80 text-rose-50',
    '-4': 'bg-rose-600 text-white',
    yok: 'bg-card text-slate-500'
};
const GROUP_TITLES = { endeks: 'Endeksler', sektor: 'Sektörler', coin: 'Büyük coinler' };
const PERIOD_TEXT = { '1d': 'günlük değişim', '1w': '1 haftalık değişim', '1m': '1 aylık değişim' };
const ON = ['bg-sky-400', 'text-slate-950', 'font-bold'];
const OFF = ['text-slate-400', 'hover:text-white'];

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

export function renderHeatPeriod(period) {
    document.querySelectorAll('[data-heat-period]').forEach(b => {
        const on = b.dataset.heatPeriod === period;
        b.setAttribute('aria-pressed', String(on));
        b.classList.remove(...ON, ...OFF);
        b.classList.add(...(on ? ON : OFF));
    });
}

const OUTER_COLS = {
    9: 'grid grid-cols-1 md:grid-cols-9 gap-2.5',
    10: 'grid grid-cols-1 md:grid-cols-10 gap-2.5'
};
const PANEL_SPAN = {
    2: 'md:col-span-2',
    3: 'md:col-span-3',
    6: 'md:col-span-6',
    8: 'md:col-span-8'
};
const INNER_GRID = {
    2: 'grid grid-cols-2 auto-rows-fr gap-1.5',
    3: 'grid grid-cols-3 auto-rows-fr gap-1.5',
    5: 'grid grid-cols-2 sm:grid-cols-5 auto-rows-fr gap-1.5',
    6: 'grid grid-cols-3 sm:grid-cols-6 auto-rows-fr gap-1.5',
    8: 'grid grid-cols-4 sm:grid-cols-8 auto-rows-fr gap-1.5',
    10: 'grid grid-cols-2 sm:grid-cols-5 md:grid-cols-10 auto-rows-fr gap-1.5'
};

function tile(it, view) {
    const lvl = heatLevel(it.degisim, view.period);
    const b = el('button', `w-full h-full min-w-0 rounded-lg px-2 py-1.5 text-left leading-tight hover:ring-1 hover:ring-sky-400/60 ${LEVEL_CLS[lvl ?? 'yok']}`);
    b.type = 'button';
    b.dataset.heatSymbol = it.symbol;
    b.dataset.heatMarket = view.market;
    const donem = view.market === 'crypto' && view.period === '1d' && view.kaynak === 'binance' ? 'son 24 saat' : PERIOD_TEXT[view.period];
    b.title = `${it.symbol} · ${it.fiyat === null ? '—' : formatPrice(it.fiyat)} · ${donem}`;
    b.append(
        el('div', 'text-[11px] font-semibold truncate', it.etiket),
        el('div', 'font-mono text-xs tabular-nums', it.degisim === null ? '—' : formatChange(it.degisim).metin)
    );
    return b;
}

/** view: createHeatmapFeed onData çıktısı. */
export function renderHeatmap(view) {
    const host = $('heatTiles');
    const src = $('heatSource');
    host.replaceChildren();
    if (view.hata === 'worker-yok' && !view.items.some(i => i.fiyat !== null)) {
        host.className = 'grid grid-cols-1 gap-2.5';
        const msg = el('div', 'flex flex-wrap items-center gap-2 text-xs text-slate-400 py-1');
        const btn = el('button', 'px-2.5 py-1 rounded-lg border border-borderc text-slate-200 hover:bg-hoverc', 'Worker Ayarla');
        btn.type = 'button';
        btn.dataset.heatWorker = '';
        msg.append(el('span', '', 'Endeks verisi için Worker\'ı ayarlayın'), btn);
        host.append(msg);
        src.textContent = '';
        return;
    }
    const groups = [];
    for (const it of view.items) {
        if (groups.at(-1)?.grup !== it.grup) groups.push({ grup: it.grup, items: [] });
        groups.at(-1).items.push(it);
    }
    const ORDER = { endeks: 0, sektor: 1, coin: 0 };
    groups.sort((a, b) => (ORDER[a.grup] ?? 9) - (ORDER[b.grup] ?? 9));
    const multi = groups.length > 1;
    const colCounts = groups.map(g => {
        const n = Math.max(1, Math.ceil(g.items.length / 2));
        return multi ? n : Math.min(10, n);
    });
    const totalCols = colCounts.reduce((sum, n) => sum + n, 0);
    host.className = multi && OUTER_COLS[totalCols] ? OUTER_COLS[totalCols] : 'grid grid-cols-1 gap-2.5';
    groups.forEach((g, gi) => {
        const cols = colCounts[gi];
        const span = multi ? (PANEL_SPAN[cols] || '') : '';
        const col = el('div', `${span} bg-appbg/50 border border-borderc/80 rounded-xl p-2 flex flex-col gap-1.5 min-w-0`.trim());
        col.append(el('div', 'text-[10px] font-semibold uppercase tracking-wider text-slate-400', GROUP_TITLES[g.grup]));
        const grid = el('div', INNER_GRID[cols] || 'grid grid-cols-2 sm:grid-cols-5 auto-rows-fr gap-1.5');
        for (const it of g.items) grid.append(tile(it, view));
        col.append(grid);
        host.append(col);
    });
    const parts = [view.etiket];
    if (view.guncelleme) parts.push(formatClock(view.guncelleme, TZ.ist));
    src.replaceChildren(el('span', '', parts.join(' · ')));
    if (view.kiyasEksik) src.append(el('span', 'block text-amber-400', `${PERIOD_LABELS[view.period]} için Worker'ı güncelleyin`));
    else if (view.hata) src.append(el('span', 'block text-rose-400', 'bağlantı hatası, yeniden deneniyor'));
}

export function bindHeatmap({ onPeriod, onPick, onWorker }) {
    document.querySelectorAll('[data-heat-period]').forEach(b => b.addEventListener('click', () => onPeriod(b.dataset.heatPeriod)));
    $('heatTiles').addEventListener('click', e => {
        const t = e.target.closest('button');
        if (!t) return;
        if (t.dataset.heatSymbol) onPick(t.dataset.heatMarket, t.dataset.heatSymbol);
        else if ('heatWorker' in t.dataset) onWorker();
    });
}
