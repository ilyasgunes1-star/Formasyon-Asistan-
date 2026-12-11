// Zaman dilimi planı ve yenileme aralıkları (saf modül).
import { TZ, getSessionStatus, localTime } from '../session.js?v=20261211a1';

const YAHOO_HISTORY = {
    '1h': { interval: '60m', range: '1y', aggregate: false },
    '4h': { interval: '60m', range: '2y', aggregate: true },
    '1d': { interval: '1d', range: '10y', aggregate: false },
    '1w': { interval: '1wk', range: 'max', aggregate: false }
};
const YAHOO_TAIL = {
    '1h': { interval: '60m', range: '1d', aggregate: false },
    '4h': { interval: '60m', range: '5d', aggregate: true },
    '1d': { interval: '1d', range: '5d', aggregate: false },
    '1w': { interval: '1wk', range: '1mo', aggregate: false }
};
const BINANCE_DAYS = { '1h': 365, '4h': 730, '1d': 3650, '1w': null };
const INITIAL_DAYS = { '1h': 30, '4h': 90, '1d': 182, '1w': 1095 };

export const LIVE_FALLBACK_MS = 5000;
const US_MS = 5000;
const BIST_MS = 15000;
const CLOSED_MS = 60000;
const QUOTES_MS = 15000;
const BIST_ACTIVE = [570, 1090]; // 09:30–18:10 İST (Yahoo mumları 09:30'da başlar)
const WEEKEND = new Set(['Sat', 'Sun']);

export function marketTz(market) {
    return market === 'us' ? TZ.ny : TZ.ist;
}

export function historyPlan(source, tf) {
    return source === 'binance' ? { interval: tf, days: BINANCE_DAYS[tf] } : { ...YAHOO_HISTORY[tf] };
}

export function tailPlan(source, tf) {
    return source === 'binance' ? { interval: tf, limit: 3 } : { ...YAHOO_TAIL[tf] };
}

export function initialRangeDays(tf) {
    return INITIAL_DAYS[tf];
}

function isActive(market, now) {
    if (market === 'crypto') return true;
    if (market === 'us') return getSessionStatus('us', now).durum !== 'kapali';
    if (market === 'bist') {
        const l = localTime(now, TZ.ist);
        return !WEEKEND.has(l.weekday) && l.min >= BIST_ACTIVE[0] && l.min < BIST_ACTIVE[1];
    }
    return false;
}

/** Grafik yenileme aralığı (ms); Binance canlı akışta null. */
export function refreshMs(market, source, now, { live }) {
    if (market === 'crypto') return source === 'binance' && live ? null : LIVE_FALLBACK_MS;
    if (!isActive(market, now)) return CLOSED_MS;
    return market === 'bist' ? BIST_MS : US_MS;
}

/** Favori fiyatları yenileme aralığı: aktif piyasa ya da kripto varsa 15 sn, yoksa 1 dk. */
export function quotesRefreshMs(markets, now) {
    return markets.some(m => isActive(m, now)) ? QUOTES_MS : CLOSED_MS;
}

/** Grafik başlığındaki kaynak etiketi. */
export function sourceLabel({ market, source, ms, live }) {
    if (source === 'binance') return live ? 'Binance · canlı' : `Binance · ${ms / 1000} sn`;
    if (ms >= CLOSED_MS && market !== 'crypto') return 'Yahoo · 1 dk · piyasa kapalı';
    const base = `Yahoo · ${ms / 1000} sn`;
    return market === 'bist' ? `${base} · ~15 dk gecikmeli` : base;
}
