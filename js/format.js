// Türkçe sayı biçimi (saf modül): binlik nokta, ondalık virgül, eksi için U+2212.

const MINUS = '−';
const formatters = new Map();
function nf(digits) {
    let f = formatters.get(digits);
    if (!f) {
        f = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
        formatters.set(digits, f);
    }
    return f;
}

/** Fiyat için ondalık basamak: 1 ve üstü 2; altında 4 anlamlı basamak (en az 4, en çok 8). */
export function pricePrecision(n) {
    const a = Math.abs(Number(n));
    if (!Number.isFinite(a) || a >= 1) return 2;
    if (a === 0) return 2;
    const firstSig = Math.ceil(-Math.log10(a));
    return Math.min(8, Math.max(4, firstSig + 3));
}

/** 1234.5 → '1.234,50'; geçersizse '—'. digits verilirse sabit ondalık (grafik ekseni için). */
export function formatPrice(n, digits) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
    const v = Number(n);
    const s = nf(digits ?? pricePrecision(v)).format(Math.abs(v));
    return v < 0 ? MINUS + s : s;
}

/** Oran → işaretli yüzde: 0.0125 → { metin: '+1,25%', yon: 'yukari' }. */
export function formatChange(oran) {
    if (oran === null || oran === undefined || !Number.isFinite(Number(oran))) return { metin: '—', yon: 'notr' };
    const pct = Math.round(Number(oran) * 10000) / 100;
    if (pct === 0) return { metin: `${nf(2).format(0)}%`, yon: 'notr' };
    const s = nf(2).format(Math.abs(pct));
    return pct > 0 ? { metin: `+${s}%`, yon: 'yukari' } : { metin: `${MINUS}${s}%`, yon: 'asagi' };
}
