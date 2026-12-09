// =====================================================================
// DOM YARDIMCILARI (öğe erişimi, bildirim, panoya kopyalama)
// =====================================================================

export const $ = id => document.getElementById(id);

export function showToast(msg, tone) {
    const box = $('toastBox');
    if (!box) return;
    box.textContent = msg;
    box.className = `fixed bottom-5 right-4 z-50 px-4 py-2.5 rounded-xl shadow-2xl text-xs font-medium max-w-xs border ${
        tone === 'err' ? 'bg-rose-950/95 border-rose-500/50 text-rose-200' :
        tone === 'warn' ? 'bg-amber-950/95 border-amber-500/50 text-amber-200' :
        'bg-card border-sky-500/45 text-white'
    }`;
    box.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => box.classList.add('hidden'), 3200);
}

export function copyText(text, successMsg = 'Panoya kopyalandı.') {
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
            () => showToast(successMsg),
            () => fallbackCopy(text, successMsg)
        );
        return;
    }
    fallbackCopy(text, successMsg);
}

function fallbackCopy(text, successMsg = 'Panoya kopyalandı.') {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
        document.execCommand('copy');
        showToast(successMsg);
    } catch (e) {
        showToast('Kopyalama başarısız.', 'err');
    }
    document.body.removeChild(ta);
}

export function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
