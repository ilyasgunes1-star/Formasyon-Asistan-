// Arama kutusu öneri listesi: yazmayı bırakınca Yahoo araması, klavye ve fareyle seçim.
// Tüm metinler textContent ile yazılır; innerHTML kullanılmaz.

const BADGE = {
    us: { text: 'ABD', cls: 'bg-sky-500/20 text-sky-300' },
    bist: { text: 'BIST', cls: 'bg-rose-500/20 text-rose-300' },
    crypto: { text: 'KRİPTO', cls: 'bg-amber-500/20 text-amber-300' }
};
const ROW = 'flex items-center gap-2 px-3 py-1.5 cursor-pointer text-sm';
const ROW_ACTIVE = 'bg-hoverc';

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

/**
 * input: arama kutusu; list: <ul role="listbox">; search(q, signal) → Promise<[{market, symbol, ad}]>;
 * onPick(item): öneri seçildiğinde.
 */
export function bindSearchSuggest({ input, list, search, onPick, delayMs = 250 }) {
    let timer = null;
    let ctrl = null;
    let items = [];
    let active = -1;

    function close() {
        clearTimeout(timer);
        timer = null;
        ctrl?.abort();
        ctrl = null;
        items = [];
        active = -1;
        list.replaceChildren();
        list.classList.add('hidden');
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    }

    function setActive(i) {
        active = i;
        list.querySelectorAll('[role="option"]').forEach((li, j) => {
            li.className = `${ROW} ${j === i ? ROW_ACTIVE : 'hover:bg-hoverc'}`;
            li.setAttribute('aria-selected', String(j === i));
        });
        if (i >= 0) input.setAttribute('aria-activedescendant', `suggest-${i}`);
        else input.removeAttribute('aria-activedescendant');
    }

    function pick(i) {
        const it = items[i];
        if (!it) return;
        close();
        onPick(it);
    }

    function show(results) {
        items = results;
        active = -1;
        list.replaceChildren();
        if (!results.length) {
            list.append(el('li', 'px-3 py-2 text-sm text-slate-500', 'Eşleşme yok'));
        }
        results.forEach((it, i) => {
            const li = el('li', `${ROW} hover:bg-hoverc`);
            li.id = `suggest-${i}`;
            li.setAttribute('role', 'option');
            li.setAttribute('aria-selected', 'false');
            const b = BADGE[it.market];
            li.append(
                el('span', `w-14 shrink-0 text-center px-1 rounded text-[9px] font-bold ${b.cls}`, b.text),
                el('span', 'font-mono font-semibold text-slate-100 shrink-0', it.symbol),
                el('span', 'text-xs text-slate-500 truncate', it.ad)
            );
            // mousedown: girişin blur'undan önce seçilsin
            li.addEventListener('mousedown', e => { e.preventDefault(); pick(i); });
            list.append(li);
        });
        list.classList.remove('hidden');
        input.setAttribute('aria-expanded', 'true');
    }

    async function run(q) {
        ctrl?.abort();
        const my = new AbortController();
        ctrl = my;
        let results;
        try {
            results = await search(q, my.signal);
        } catch {
            if (ctrl === my) close(); // Worker yok / eski Worker / ağ: liste açılmaz, Tara çalışmaya devam eder
            return;
        }
        if (ctrl !== my || input.value.trim() !== q) return; // eski sorgunun geç gelen yanıtı
        show(results);
    }

    input.addEventListener('input', () => {
        clearTimeout(timer);
        const q = input.value.trim();
        if (!q) { close(); return; }
        timer = setTimeout(() => run(q), delayMs);
    });

    input.addEventListener('keydown', e => {
        const open = !list.classList.contains('hidden') && items.length > 0;
        if (e.key === 'ArrowDown' && open) {
            e.preventDefault();
            setActive((active + 1) % items.length);
        } else if (e.key === 'ArrowUp' && open) {
            e.preventDefault();
            setActive(active <= 0 ? items.length - 1 : active - 1);
        } else if (e.key === 'Enter' && open && active >= 0) {
            e.preventDefault();
            pick(active);
        } else if (e.key === 'Escape') {
            close();
        }
    });

    input.addEventListener('blur', () => close());

    return { close };
}
