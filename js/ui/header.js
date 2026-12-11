// Üst bar: NY ve İstanbul saatleri, seçili piyasanın seans rozeti.
import { MARKETS } from '../markets.js?v=20261211a12';
import { TZ, formatClock, getSessionStatus } from '../session.js?v=20261211a12';
import { $ } from './dom.js?v=20261211a12';

const BADGE_BASE = 'px-1.5 py-0.5 rounded-md border font-semibold whitespace-nowrap ';
const BADGE_TONE = {
    acik: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    on: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    sonra: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    kapali: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    surekli: 'bg-sky-500/15 text-sky-300 border-sky-500/30'
};

/** Seans rozetini seçili piyasaya göre hemen günceller. */
export function updateSessionBadge(market, now = new Date()) {
    const st = getSessionStatus(market, now);
    const badge = $('sessionBadge');
    badge.textContent = `${MARKETS[market].ad} · ${st.etiket}`;
    badge.className = BADGE_BASE + BADGE_TONE[st.durum];
}

/** Saatleri ve rozeti hemen ve her saniye günceller. */
export function startClocks(getMarket) {
    const tick = () => {
        const now = new Date();
        $('clockNy').textContent = formatClock(now, TZ.ny);
        $('clockIst').textContent = formatClock(now, TZ.ist);
        updateSessionBadge(getMarket(), now);
    };
    tick();
    return setInterval(tick, 1000);
}
