// Formasyon Asistanı — uygulama girişi: durumu tutar, parçaları bağlar.
import { MARKETS, normalizeSymbol } from './markets.js?v=20261211a1';
import { PREFS_KEY, parsePrefs, serializePrefs } from './prefs.js?v=20261211a1';
import { DEFAULT_WATCHLIST, WATCHLIST_KEY, moveItem, parseWatchlist, removeAt, serializeWatchlist, toggleItem } from './watchlist.js?v=20261211a1';
import { $, showToast } from './ui/dom.js?v=20261211a1';
import { startClocks, updateSessionBadge } from './ui/header.js?v=20261211a1';
import { bindControls, renderControls } from './ui/controls.js?v=20261211a1';
import { bindWatchlist, renderWatchlist } from './ui/watchlistBar.js?v=20261211a1';

function readStore(key) {
    try { return localStorage.getItem(key); } catch { return null; }
}
function writeStore(key, value) {
    try { localStorage.setItem(key, value); } catch { /* gizli mod veya dolu depo: yalnız bu oturumda kalır */ }
}

export const state = {
    prefs: parsePrefs(readStore(PREFS_KEY)),
    watchlist: parseWatchlist(readStore(WATCHLIST_KEY)),
    viewMarket: 'us'
};
state.viewMarket = state.prefs.market;

export function render() {
    renderControls(state.prefs, state.viewMarket);
    updateSessionBadge(state.viewMarket);
    renderWatchlist(state);
}

export function setPrefs(patch) {
    state.prefs = { ...state.prefs, ...patch };
    writeStore(PREFS_KEY, serializePrefs(state.prefs));
    render();
}

export function setWatchlist(items) {
    state.watchlist = items;
    writeStore(WATCHLIST_KEY, serializeWatchlist(items));
    render();
}

/** Piyasa + sembolü aktif yapar (veri çekme sonraki parçada). */
export function openSymbol(market, symbol) {
    state.viewMarket = market;
    $('symbolInput').value = symbol;
    setPrefs({ market, symbol });
}

bindControls({
    onMarket(id) {
        if (state.viewMarket === id) return;
        state.viewMarket = id;
        $('symbolInput').value = '';
        render();
        $('symbolInput').focus();
    },
    onSubmit(text) {
        const market = state.viewMarket;
        const symbol = normalizeSymbol(market, text);
        if (!symbol) {
            const ornek = MARKETS[market].ornek.match(/\(([^,]+)/)?.[1] || '';
            showToast(`Geçerli bir ${MARKETS[market].ad} sembolü yazın, ör. ${ornek}`);
            return;
        }
        openSymbol(market, symbol);
    },
    onTf(tf) { setPrefs({ tf }); },
    onScale(scale) { setPrefs({ scale }); }
});

bindWatchlist({
    onSelect(item) { openSymbol(item.market, item.symbol); },
    onToggleCurrent() {
        const cur = { market: state.prefs.market, symbol: state.prefs.symbol };
        setWatchlist(toggleItem(state.watchlist, cur));
    },
    onRemove(i) { setWatchlist(removeAt(state.watchlist, i)); },
    onMove(i, delta) { setWatchlist(moveItem(state.watchlist, i, delta)); },
    onReset() { setWatchlist(DEFAULT_WATCHLIST.map(x => ({ ...x }))); }
});

for (const id of ['cloudBtn', 'workerBtn']) {
    $(id).addEventListener('click', () => showToast('Bu bölüm sonraki adımlarda kurulacak.'));
}

$('symbolInput').value = state.prefs.symbol;
startClocks(() => state.viewMarket);
render();
