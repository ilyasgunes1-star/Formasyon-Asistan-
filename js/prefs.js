// Kullanıcı tercihleri: son piyasa, sembol, zaman dilimi, ölçek, ısı haritası dönemi (saf modül).
import { normalizeSymbol } from './markets.js?v=20261211a11';
import { HEAT_PERIODS } from './heatmap.js?v=20261211a11';

export const PREFS_KEY = 'fa_prefs_v1';
export const TIMEFRAMES = Object.freeze(['1h', '4h', '1d', '1w']);
export const DEFAULT_PREFS = Object.freeze({ market: 'us', symbol: 'NVDA', tf: '1d', scale: 'log', heatPeriod: '1d' });

/** Saklanan metni tercihe çevirir; her alan ayrı doğrulanır, geçersiz alan varsayılana döner. */
export function parsePrefs(raw) {
    const out = { ...DEFAULT_PREFS };
    let src;
    try { src = JSON.parse(raw); } catch { return out; }
    if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
    const symbol = normalizeSymbol(src.market, src.symbol);
    if (symbol) { out.market = src.market; out.symbol = symbol; }
    if (TIMEFRAMES.includes(src.tf)) out.tf = src.tf;
    if (src.scale === 'log' || src.scale === 'lin') out.scale = src.scale;
    if (HEAT_PERIODS.includes(src.heatPeriod)) out.heatPeriod = src.heatPeriod;
    return out;
}

export function serializePrefs(prefs) {
    const { market, symbol, tf, scale, heatPeriod } = prefs;
    return JSON.stringify({ market, symbol, tf, scale, heatPeriod });
}
