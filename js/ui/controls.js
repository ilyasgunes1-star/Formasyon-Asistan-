// Kontroller: piyasa sekmeleri, sembol girişi, zaman dilimi, ölçek, aktif sembol başlığı.
import { MARKETS } from '../markets.js?v=20261211a11';
import { $ } from './dom.js?v=20261211a11';

export const TF_LABELS = Object.freeze({ '1h': 'Saatlik', '4h': '4 Saatlik', '1d': 'Günlük', '1w': 'Haftalık' });

const ON = ['bg-sky-400', 'text-slate-950', 'font-bold'];
const OFF = ['text-slate-400', 'hover:text-white'];
const SCALE_ON = ['bg-slate-700', 'text-white', 'font-bold'];

function setPressed(btn, on, onCls = ON) {
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.remove(...ON, ...SCALE_ON, ...OFF);
    btn.classList.add(...(on ? onCls : OFF));
}

/** viewMarket: seçili sekme; prefs: aktif sembolün piyasası, sembol, zaman dilimi, ölçek. */
export function renderControls(prefs, viewMarket) {
    document.querySelectorAll('[data-market]').forEach(b => setPressed(b, b.dataset.market === viewMarket));
    document.querySelectorAll('[data-tf]').forEach(b => setPressed(b, b.dataset.tf === prefs.tf));
    document.querySelectorAll('[data-scale]').forEach(b => setPressed(b, b.dataset.scale === prefs.scale, SCALE_ON));
    $('symbolInput').placeholder = MARKETS[viewMarket].ornek;
    $('activeSymbol').textContent = prefs.symbol;
    $('activeMeta').textContent = `${MARKETS[prefs.market].ad} · ${TF_LABELS[prefs.tf]}`;
}

export function bindControls({ onMarket, onSubmit, onTf, onScale }) {
    document.querySelectorAll('[data-market]').forEach(b => b.addEventListener('click', () => onMarket(b.dataset.market)));
    document.querySelectorAll('[data-tf]').forEach(b => b.addEventListener('click', () => onTf(b.dataset.tf)));
    document.querySelectorAll('[data-scale]').forEach(b => b.addEventListener('click', () => onScale(b.dataset.scale)));
    $('symbolForm').addEventListener('submit', e => {
        e.preventDefault();
        onSubmit($('symbolInput').value);
    });
}
