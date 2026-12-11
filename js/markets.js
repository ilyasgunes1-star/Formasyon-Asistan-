// Piyasa tanımları ve sembol çevirme (saf modül, DOM'a dokunmaz).
// Kullanıcı kısa adı yazar (THYAO, BTC); Yahoo sembolüne çevirme burada yapılır.

export const MARKETS = Object.freeze({
    us: Object.freeze({ id: 'us', ad: 'ABD', ornek: 'ABD hissesi veya ETF (NVDA, AAPL, SPY…)' }),
    bist: Object.freeze({ id: 'bist', ad: 'BIST', ornek: 'BIST hissesi (THYAO, ASELS, SISE…)' }),
    crypto: Object.freeze({ id: 'crypto', ad: 'Kripto', ornek: 'Kripto (BTC, ETH, SOL…)' })
});

export const MARKET_IDS = Object.freeze(['us', 'bist', 'crypto']);

const PATTERNS = {
    us: /^\^?[A-Z0-9][A-Z0-9=-]{0,9}$/,
    bist: /^[A-Z0-9]{2,8}$/,
    crypto: /^[A-Z0-9]{2,10}$/
};

/**
 * Kullanıcı girişini piyasanın kısa sembol biçimine çevirir; geçersizse null.
 * Büyütme yerel ayarsızdır: Türkçe ayarda 'sise' → 'SİSE' olmamalı.
 */
export function normalizeSymbol(market, input) {
    if (!Object.hasOwn(PATTERNS, market) || typeof input !== 'string') return null;
    let s = input.trim().toUpperCase();
    if (market === 'us') s = s.replace(/\./g, '-');
    else if (market === 'bist') s = s.replace(/\.IS$/, '');
    else if (market === 'crypto') s = s.replace(/(-USD|USDT|USD)$/, '');
    return PATTERNS[market].test(s) ? s : null;
}

/** Kısa sembolü Yahoo Finance sembolüne çevirir. */
export function toYahooSymbol(market, shortSymbol) {
    if (market === 'bist') return `${shortSymbol}.IS`;
    if (market === 'crypto') return `${shortSymbol}-USD`;
    return shortSymbol;
}
