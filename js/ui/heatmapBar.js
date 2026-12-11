// Piyasa ısı haritası şeridi: dönem seçici, endeks/sektör kutuları, kaynak ve tazelik.
// Tüm metinler textContent ile yazılır; innerHTML kullanılmaz.
import { formatChange, formatPrice } from '../format.js?v=20261211a3';
import { PERIOD_LABELS, heatLevel } from '../heatmap.js?v=20261211a3';
import { TZ, formatClock } from '../session.js?v=20261211a3';
import { $ } from './dom.js?v=20261211a3';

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

function tile(it, view) {
    const lvl = heatLevel(it.degisim, view.period);
    const b = el('button', `w-full min-w-0 rounded-lg px-2 py-1.5 text-left leading-tight hover:ring-1 hover:ring-sky-400/60 ${LEVEL_CLS[lvl ?? 'yok']}`);
    b.type = 'button';
    b.dataset.heatSymbol = it.symbol;
    b.dataset.heatMarket = view.market;
    const donem = view.market === 'crypto' && view.period === '1d' && view.kaynak === 'binance' ? 'son 24 saat' : PERIOD_TEXT[view.period];
    b.title = `${it.symbol} · ${it.fiyat === null ? '—' : formatPrice(it.fiyat)} · ${donem}`;
    b.append(
        el('div', 'text-[11px] font-semibold truncate', it.etiket),
        el('div', 'font-mono text-xs', it.degisim === null ? '—' : formatChange(it.degisim).metin)
    );
    return b;
}

/** view: createHeatmapFeed onData çıktısı. */
export function renderHeatmap(view) {
    const host = $('heatTiles');
    const src = $('heatSource');
    host.replaceChildren();
    if (view.hata === 'worker-yok' && !view.items.some(i => i.fiyat !== null)) {
        const msg = el('div', 'col-span-full flex flex-wrap items-center gap-2 text-xs text-slate-400 py-1');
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
    const ORDER = { sektor: 0, endeks: 1, coin: 0 };
    groups.sort((a, b) => (ORDER[a.grup] ?? 9) - (ORDER[b.grup] ?? 9));
    const multi = groups.length > 1;
    groups.forEach(g => {
        const isEndeks = multi && g.grup === 'endeks';
        const colCls = !multi
            ? 'col-span-full bg-appbg/50 border border-borderc/80 rounded-xl p-2.5 flex flex-col gap-1.5 min-w-0'
            : isEndeks
                ? 'sm:col-span-4 xl:col-span-3 bg-appbg/50 border border-borderc/80 rounded-xl p-2.5 flex flex-col gap-1.5 min-w-0'
                : 'sm:col-span-8 xl:col-span-9 bg-appbg/50 border border-borderc/80 rounded-xl p-2.5 flex flex-col gap-1.5 min-w-0';
        const gridCls = !multi
            ? 'grid grid-cols-[repeat(auto-fill,minmax(105px,1fr))] gap-1.5'
            : isEndeks
                ? 'grid grid-cols-[repeat(auto-fill,minmax(90px,1fr))] gap-1.5'
                : 'grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-1.5';
        const col = el('div', colCls);
        col.append(el('div', 'text-[10px] font-semibold uppercase tracking-wider text-slate-400', GROUP_TITLES[g.grup]));
        const grid = el('div', gridCls);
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
