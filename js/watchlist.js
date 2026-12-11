// İzleme listesi işlemleri (saf modül). Öğe: { market, symbol } — symbol kısa addır (THYAO, BTC).
import { normalizeSymbol } from './markets.js?v=20261211a12';

export const WATCHLIST_KEY = 'fa_watchlist_v1';
export const MAX_WATCHLIST = 60;

export const DEFAULT_WATCHLIST = Object.freeze([
    Object.freeze({ market: 'us', symbol: 'NVDA' }),
    Object.freeze({ market: 'us', symbol: 'AAPL' }),
    Object.freeze({ market: 'us', symbol: 'SPY' }),
    Object.freeze({ market: 'bist', symbol: 'THYAO' }),
    Object.freeze({ market: 'crypto', symbol: 'BTC' })
]);

const copyDefault = () => DEFAULT_WATCHLIST.map(x => ({ ...x }));
const same = (a, b) => a.market === b.market && a.symbol === b.symbol;

/** Saklanan metni listeye çevirir; bozuksa varsayılan, geçersiz/tekrar öğeler atılır. */
export function parseWatchlist(raw) {
    if (raw === null || raw === undefined) return copyDefault();
    let arr;
    try { arr = JSON.parse(raw); } catch { return copyDefault(); }
    if (!Array.isArray(arr)) return copyDefault();
    const out = [];
    for (const it of arr) {
        if (!it || typeof it !== 'object') continue;
        const symbol = normalizeSymbol(it.market, it.symbol);
        if (!symbol) continue;
        const item = { market: it.market, symbol };
        if (out.some(x => same(x, item))) continue;
        out.push(item);
        if (out.length >= MAX_WATCHLIST) break;
    }
    return out;
}

export function serializeWatchlist(items) {
    return JSON.stringify(items.map(({ market, symbol }) => ({ market, symbol })));
}

export function hasItem(items, item) {
    return items.some(x => same(x, item));
}

/** Yoksa sona ekler, varsa çıkarır; dolu listeye eklemez. */
export function toggleItem(items, item) {
    if (hasItem(items, item)) return items.filter(x => !same(x, item));
    if (items.length >= MAX_WATCHLIST) return [...items];
    return [...items, { market: item.market, symbol: item.symbol }];
}

export function removeAt(items, index) {
    return items.filter((_, i) => i !== index);
}

/** Öğeyi bir yukarı (-1) veya aşağı (+1) taşır; sınırdaysa sıra değişmez. */
export function moveItem(items, index, delta) {
    const out = [...items];
    const j = index + delta;
    if (index < 0 || index >= out.length || j < 0 || j >= out.length) return out;
    [out[index], out[j]] = [out[j], out[index]];
    return out;
}
