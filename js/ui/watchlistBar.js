// İzleme listesi çubuğu (çipler + ekle/çıkar) ve düzenleme penceresi.
// Tüm metinler textContent ile yazılır; innerHTML kullanılmaz.
import { formatChange, formatPrice } from '../format.js?v=20261211a11';
import { MARKETS } from '../markets.js?v=20261211a11';
import { MAX_WATCHLIST, hasItem } from '../watchlist.js?v=20261211a11';
import { $ } from './dom.js?v=20261211a11';

const BADGE = {
    bist: { text: 'BIST', cls: 'bg-rose-500/20 text-rose-300' },
    crypto: { text: 'KRİPTO', cls: 'bg-amber-500/20 text-amber-300' }
};

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

function chip(item, active) {
    const b = el('button', 'shrink-0 px-2.5 py-1 rounded-lg font-mono border flex items-center gap-2 whitespace-nowrap '
        + (active ? 'bg-sky-400/10 border-sky-400/50' : 'bg-card border-borderc hover:bg-hoverc'));
    b.type = 'button';
    b.dataset.wlMarket = item.market;
    b.dataset.symbol = item.symbol;
    b.title = `${item.symbol} (${MARKETS[item.market].ad})`;
    b.append(el('span', 'font-semibold ' + (active ? 'text-sky-300' : 'text-slate-200'), item.symbol));
    const badge = BADGE[item.market];
    if (badge) b.append(el('span', `px-1 rounded text-[9px] font-sans font-bold ${badge.cls}`, badge.text));
    const price = el('span', 'text-slate-500', '—');
    price.dataset.price = '';
    const change = el('span', 'text-slate-500', '—');
    change.dataset.change = '';
    b.append(price, change);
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
    fav.className = 'ml-1 shrink-0 px-2.5 py-1 rounded-lg border '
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

const CHANGE_CLS = { yukari: 'text-emerald-400', asagi: 'text-rose-400', notr: 'text-slate-500' };

/** quotes: { 'market:SEMBOL': Quote } — çiplerdeki fiyat ve değişimi doldurur; veri yoksa '—'. */
export function updateWatchlistQuotes(quotes) {
    document.querySelectorAll('#watchlistChips button[data-symbol]').forEach(b => {
        const q = quotes[`${b.dataset.wlMarket}:${b.dataset.symbol}`];
        const price = b.querySelector('[data-price]');
        const change = b.querySelector('[data-change]');
        const ch = formatChange(q ? q.degisim : null);
        price.textContent = q ? formatPrice(q.fiyat) : '—';
        price.className = q ? 'text-slate-300' : 'text-slate-500';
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
