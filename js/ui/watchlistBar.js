// İzleme listesi çubuğu (çipler + ekle/çıkar) ve düzenleme penceresi.
// Tüm metinler textContent ile yazılır; innerHTML kullanılmaz.
import { formatChange, formatPrice } from '../format.js?v=20261211a12';
import { MARKETS } from '../markets.js?v=20261211a12';
import { MAX_WATCHLIST, hasItem } from '../watchlist.js?v=20261211a12';
import { $ } from './dom.js?v=20261211a12';

const BADGE = {
    bist: { text: 'BIST', cls: 'bg-rose-500/20 text-rose-300' },
    crypto: { text: '₿', cls: 'bg-amber-500/20 text-amber-300' }
};
const PRICE_BASE = 'font-mono text-[11px] leading-tight tabular-nums truncate w-full ';
const CHANGE_BASE = 'font-mono text-[11px] font-semibold leading-tight tabular-nums truncate w-full ';

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

function chip(item, active) {
    const b = el('button', 'w-[76px] h-[76px] shrink-0 p-1.5 rounded-xl border flex flex-col justify-between text-left transition-colors '
        + (active ? 'bg-sky-400/15 border-sky-400/60 ring-1 ring-sky-400/30' : 'bg-card border-borderc hover:bg-hoverc hover:border-slate-600'));
    b.type = 'button';
    b.dataset.wlMarket = item.market;
    b.dataset.symbol = item.symbol;
    b.title = `${item.symbol} (${MARKETS[item.market].ad})`;
    const head = el('div', 'w-full flex items-center justify-between gap-1');
    head.append(el('span', 'font-mono text-[11px] font-bold leading-none truncate ' + (active ? 'text-sky-300' : 'text-slate-100'), item.symbol));
    const badge = BADGE[item.market];
    if (badge) head.append(el('span', `px-1 py-px rounded text-[8px] font-sans font-bold leading-none shrink-0 ${badge.cls}`, badge.text));
    const metrics = el('div', 'w-full flex flex-col gap-0.5');
    const price = el('span', PRICE_BASE + 'text-slate-500', '—');
    price.dataset.price = '';
    const change = el('span', CHANGE_BASE + 'text-slate-500', '—');
    change.dataset.change = '';
    metrics.append(price, change);
    b.append(head, metrics);
    return b;
}

/** state: { prefs, watchlist } */
export function renderWatchlist(state) {
    const { prefs, watchlist } = state;
    const current = { market: prefs.market, symbol: prefs.symbol };
    const wrap = $('watchlistChips');
    wrap.replaceChildren();
    if (!watchlist.length) {
        wrap.append(el('span', 'text-slate-500', 'Liste boş — ☆ ile ekleyin'));
    }
    for (const item of watchlist) {
        wrap.append(chip(item, item.market === current.market && item.symbol === current.symbol));
    }
    const inList = hasItem(watchlist, current);
    const fav = $('toggleFavBtn');
    fav.textContent = inList ? '★ Çıkar' : '☆ Ekle';
    fav.className = 'shrink-0 px-2.5 py-0.5 rounded-lg border text-[11px] '
        + (inList ? 'border-amber-400/40 text-amber-300' : 'border-borderc text-slate-300 hover:text-white');
    fav.title = inList ? `${current.symbol} listeden çıkar` : `${current.symbol} listeye ekle`;
    fav.disabled = !inList && watchlist.length >= MAX_WATCHLIST;

    const list = $('watchlistEditList');
    list.replaceChildren();
    watchlist.forEach((item, i) => {
        const li = el('li', 'flex items-center gap-2 px-4 py-2 text-sm');
        li.append(el('span', 'font-mono font-semibold flex-1', item.symbol), el('span', 'text-xs text-slate-500 w-14', MARKETS[item.market].ad));
        for (const [act, label, aria, disabled] of [
            ['up', '↑', 'Yukarı taşı', i === 0],
            ['down', '↓', 'Aşağı taşı', i === watchlist.length - 1],
            ['remove', 'Sil', 'Sil', false]
        ]) {
            const b = el('button', 'px-2 py-1 rounded-md border border-borderc text-xs text-slate-300 hover:text-white disabled:opacity-30', label);
            b.type = 'button';
            b.dataset.act = act;
            b.dataset.index = String(i);
            b.disabled = disabled;
            b.setAttribute('aria-label', `${item.symbol}: ${aria}`);
            li.append(b);
        }
        list.append(li);
    });
    if (!watchlist.length) list.append(el('li', 'px-4 py-6 text-sm text-slate-500 text-center', 'Liste boş.'));
    $('watchlistCount').textContent = `${watchlist.length} / ${MAX_WATCHLIST}`;
}

function openModal() {
    $('watchlistModal').classList.remove('hidden');
    $('watchlistModal').querySelector('[role="dialog"]').focus();
}
function closeModal() {
    $('watchlistModal').classList.add('hidden');
    $('editListBtn').focus();
}

const CHANGE_CLS = {
    yukari: CHANGE_BASE + 'text-emerald-400',
    asagi: CHANGE_BASE + 'text-rose-400',
    notr: CHANGE_BASE + 'text-slate-500'
};

/** quotes: { 'market:SEMBOL': Quote } — karelerdeki fiyat ve değişimi doldurur; veri yoksa '—'. */
export function updateWatchlistQuotes(quotes) {
    document.querySelectorAll('#watchlistChips button[data-symbol]').forEach(b => {
        const q = quotes[`${b.dataset.wlMarket}:${b.dataset.symbol}`];
        const price = b.querySelector('[data-price]');
        const change = b.querySelector('[data-change]');
        const ch = formatChange(q ? q.degisim : null);
        price.textContent = q ? formatPrice(q.fiyat) : '—';
        price.className = PRICE_BASE + (q ? 'text-slate-300' : 'text-slate-500');
        change.textContent = ch.metin;
        change.className = CHANGE_CLS[ch.yon];
    });
}

export function bindWatchlist({ onSelect, onToggleCurrent, onRemove, onMove, onReset }) {
    $('watchlistChips').addEventListener('click', e => {
        const b = e.target.closest('button[data-symbol]');
        if (b) onSelect({ market: b.dataset.wlMarket, symbol: b.dataset.symbol });
    });
    $('toggleFavBtn').addEventListener('click', onToggleCurrent);
    $('editListBtn').addEventListener('click', openModal);
    $('closeListBtn').addEventListener('click', closeModal);
    $('resetListBtn').addEventListener('click', onReset);
    $('watchlistModal').addEventListener('click', e => { if (e.target.id === 'watchlistModal') closeModal(); });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !$('watchlistModal').classList.contains('hidden')) closeModal();
    });
    $('watchlistEditList').addEventListener('click', e => {
        const b = e.target.closest('button[data-act]');
        if (!b) return;
        const i = Number(b.dataset.index);
        if (b.dataset.act === 'remove') onRemove(i);
        else onMove(i, b.dataset.act === 'up' ? -1 : 1);
    });
}
