// Küçük DOM yardımcıları.

export const $ = id => document.getElementById(id);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
}

let toastTimer = null;
/** Sağ altta 2,5 sn görünen tek bildirim. */
export function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2500);
}
