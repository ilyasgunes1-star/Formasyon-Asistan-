// =====================================================================
// BİÇİMLENDİRME YARDIMCILARI (saf fonksiyonlar, DOM/durum bağımlılığı yok)
// =====================================================================

export function fmtPrice(v) {
    if (!Number.isFinite(v)) return '-';
    const a = Math.abs(v);
    if (a >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (a >= 1) return v.toFixed(2);
    if (a >= 0.01) return v.toFixed(4);
    return v.toFixed(6);
}

export function fmtVol(v) {
    if (!Number.isFinite(v) || v <= 0) return '-';
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
    return v.toFixed(0);
}

export function fmtDate(sec, intraday) {
    if (!Number.isFinite(sec)) return '-';
    const d = new Date(sec * 1000);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yy = d.getFullYear();
    if (!intraday) return `${dd}.${mm}.${yy}`;
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}.${mm} ${hh}:${mi}`;
}

export function escHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function safeExternalUrl(raw) {
    const s = String(raw || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    return '';
}

export function fmtTimeAgo(epochSec) {
    if (!Number.isFinite(epochSec) || epochSec <= 0) return '';
    const diffMin = Math.max(0, Math.floor((Date.now() / 1000 - epochSec) / 60));
    if (diffMin < 60) return `${diffMin}dk önce`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `${diffH}sa önce`;
    const diffD = Math.floor(diffH / 24);
    return `${diffD}g önce`;
}

export function fmtMoney(v) {
    if (!Number.isFinite(v)) return '-';
    return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtQty(q) {
    if (!Number.isFinite(q)) return '-';
    if (q >= 100) return q.toLocaleString('en-US', { maximumFractionDigits: 2 });
    if (q >= 1) return q.toFixed(3);
    return q.toFixed(5);
}
