// Formasyon Asistanı — uygulama girişi: durumu tutar, parçaları bağlar.
import { MARKETS, normalizeSymbol } from './markets.js?v=20261211a10';
import { PREFS_KEY, parsePrefs, serializePrefs } from './prefs.js?v=20261211a10';
import { DEFAULT_WATCHLIST, WATCHLIST_KEY, moveItem, parseWatchlist, removeAt, serializeWatchlist, toggleItem } from './watchlist.js?v=20261211a10';
import { $, showToast } from './ui/dom.js?v=20261211a10';
import { startClocks, updateSessionBadge } from './ui/header.js?v=20261211a10';
import { bindControls, renderControls } from './ui/controls.js?v=20261211a10';
import { bindWatchlist, renderWatchlist, updateWatchlistQuotes } from './ui/watchlistBar.js?v=20261211a10';
import { TZ, formatClock } from './session.js?v=20261211a10';
import { formatChange, formatPrice } from './format.js?v=20261211a10';
import { WORKER_URL_KEY, createWorkerClient, parseWorkerUrl } from './data/workerClient.js?v=20261211a10';
import { createBinanceClient } from './data/binanceClient.js?v=20261211a10';
import { createFeed } from './data/feed.js?v=20261211a10';
import { createQuotes } from './data/quotes.js?v=20261211a10';
import { marketTz } from './data/timeframes.js?v=20261211a10';
import { statusMessage } from './statusMessage.js?v=20261211a10';
import { mountChart } from './ui/chart.js?v=20261211a10';
import { bindWorkerModal } from './ui/workerModal.js?v=20261211a10';
import { bindSearchSuggest } from './ui/searchSuggest.js?v=20261211a10';
import { bindHeatmap, renderHeatPeriod, renderHeatmap } from './ui/heatmapBar.js?v=20261211a10';
import { createHeatmapFeed } from './data/heatmapFeed.js?v=20261211a10';

function readStore(key) {
    try { return localStorage.getItem(key); } catch { return null; }
}
function writeStore(key, value) {
    try { localStorage.setItem(key, value); } catch { /* gizli mod veya dolu depo: yalnız bu oturumda kalır */ }
}

export const state = {
    prefs: parsePrefs(readStore(PREFS_KEY)),
    watchlist: parseWatchlist(readStore(WATCHLIST_KEY)),
    viewMarket: 'us',
    workerUrl: parseWorkerUrl(readStore(WORKER_URL_KEY))
};
state.viewMarket = state.prefs.market;

// --- Veri katmanı ---
const timers = { set: (fn, ms) => setTimeout(fn, ms), clear: h => clearTimeout(h) };
const isHidden = () => document.hidden;
const worker = createWorkerClient({ getUrl: () => state.workerUrl });
const binance = createBinanceClient();
const chart = mountChart({ host: $('chartHost'), message: $('chartMessage') });
const view = { hasData: false, live: null, quotes: {} };

const CHANGE_CLS = { yukari: 'text-emerald-400', asagi: 'text-rose-400', notr: 'text-slate-500' };
function renderHeaderQuote() {
    const q = view.quotes[`${state.prefs.market}:${state.prefs.symbol}`];
    const fiyat = view.live ?? q?.fiyat ?? null;
    const degisim = q?.oncekiKapanis && fiyat !== null ? fiyat / q.oncekiKapanis - 1 : (q?.degisim ?? null);
    const ch = formatChange(degisim);
    $('activePrice').textContent = fiyat === null ? '' : formatPrice(fiyat);
    $('activeChange').textContent = fiyat === null ? '' : ch.metin;
    $('activeChange').className = `font-mono text-xs ${CHANGE_CLS[ch.yon]}`;
}

function renderStatus(st) {
    const label = $('sourceLabel');
    label.className = st.durum === 'hata' ? 'text-rose-400' : '';
    if (st.durum === 'yukleniyor') {
        view.hasData = false;
        view.live = null;
        chart.clear();
        chart.showMessage('Yükleniyor…');
        label.textContent = '';
        $('sourceTime').textContent = '';
        renderHeaderQuote();
        return;
    }
    if (st.durum === 'hata' && !view.hasData) {
        const m = statusMessage({ market: state.prefs.market, hata: st.hata, symbol: state.prefs.symbol });
        const ACTIONS = {
            worker: { label: 'Worker Ayarla', onClick: () => workerModal.open() },
            tekrar: { label: 'Tekrar dene', onClick: openCurrent }
        };
        chart.showMessage(m.metin, m.eylemler.map(e => ACTIONS[e]));
        label.textContent = '';
        return;
    }
    label.textContent = st.durum === 'hata' ? `${st.etiket} · bağlantı hatası, yeniden deneniyor` : st.etiket;
    if (st.guncelleme) $('sourceTime').textContent = formatClock(st.guncelleme, TZ.ist);
}

const feed = createFeed({
    worker, binance, timers, isHidden,
    onHistory(bars, { tf, market }) {
        view.hasData = true;
        chart.showMessage(null);
        chart.setBars(bars, { tf, tz: marketTz(market) });
        chart.setScale(state.prefs.scale);
        view.live = bars.at(-1)?.c ?? null;
        renderHeaderQuote();
    },
    onReplace(bars) {
        chart.replaceBars(bars);
        view.live = bars.at(-1)?.c ?? view.live;
        renderHeaderQuote();
    },
    onBar(bar) {
        chart.updateBar(bar);
        view.live = bar.c;
        renderHeaderQuote();
    },
    onStatus: renderStatus
});

const quotes = createQuotes({
    worker, binance, timers, isHidden,
    onQuotes(map) {
        view.quotes = map;
        updateWatchlistQuotes(map);
        renderHeaderQuote();
    }
});

const heat = createHeatmapFeed({ worker, binance, timers, isHidden, onData: renderHeatmap });

function syncQuotes() {
    quotes.setSymbols([...state.watchlist, { market: state.prefs.market, symbol: state.prefs.symbol }]);
    quotes.refresh();
}

function openCurrent() {
    const { market, symbol, tf } = state.prefs;
    feed.open({ market, symbol, tf });
    syncQuotes();
}

function renderWorkerDot() {
    $('workerDot').className = `w-2 h-2 rounded-full ${state.workerUrl ? 'bg-emerald-400' : 'bg-amber-400'}`;
}

const workerModal = bindWorkerModal({
    getUrl: () => state.workerUrl,
    onSave(url) {
        state.workerUrl = url;
        writeStore(WORKER_URL_KEY, url || '');
        renderWorkerDot();
        openCurrent();
        heat.invalidate();
    }
});

export function render() {
    renderControls(state.prefs, state.viewMarket);
    updateSessionBadge(state.viewMarket);
    renderWatchlist(state);
    updateWatchlistQuotes(view.quotes);
    renderHeaderQuote();
    renderHeatPeriod(state.prefs.heatPeriod);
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
    syncQuotes();
}

/** Piyasa + sembolü aktif yapar ve verisini yükler. */
export function openSymbol(market, symbol) {
    if (state.viewMarket !== market) heat.setMarket(market);
    state.viewMarket = market;
    $('symbolInput').value = symbol;
    setPrefs({ market, symbol });
    openCurrent();
}

const suggest = bindSearchSuggest({
    input: $('symbolInput'),
    list: $('suggestList'),
    search: (q, signal) => worker.search(q, signal),
    onPick: it => openSymbol(it.market, it.symbol)
});

bindControls({
    onMarket(id) {
        if (state.viewMarket === id) return;
        state.viewMarket = id;
        heat.setMarket(id);
        $('symbolInput').value = '';
        render();
        $('symbolInput').focus();
    },
    onSubmit(text) {
        suggest.close();
        const market = state.viewMarket;
        const symbol = normalizeSymbol(market, text);
        if (!symbol) {
            const ornek = MARKETS[market].ornek.match(/\(([^,]+)/)?.[1] || '';
            showToast(`Geçerli bir ${MARKETS[market].ad} sembolü yazın, ör. ${ornek}`);
            return;
        }
        openSymbol(market, symbol);
    },
    onTf(tf) {
        if (tf === state.prefs.tf) return;
        setPrefs({ tf });
        openCurrent();
    },
    onScale(scale) {
        setPrefs({ scale });
        chart.setScale(scale);
    }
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

bindHeatmap({
    onPeriod(p) {
        if (p === state.prefs.heatPeriod) return;
        setPrefs({ heatPeriod: p });
        heat.setPeriod(p);
    },
    onPick(market, symbol) { openSymbol(market, symbol); },
    onWorker() { workerModal.open(); }
});

$('cloudBtn').addEventListener('click', () => showToast('Bu bölüm sonraki adımlarda kurulacak.'));

document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    feed.wake();
    quotes.refresh();
    heat.refresh();
});

$('symbolInput').value = state.prefs.symbol;
startClocks(() => state.viewMarket);
renderWorkerDot();
render();
openCurrent();
heat.setPeriod(state.prefs.heatPeriod);
heat.setMarket(state.viewMarket);
