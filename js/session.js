// Saat ve seans durumu (saf modül, DOM'a dokunmaz).
// Resmi tatiller ve yarım günler bilinmez.

export const TZ = Object.freeze({ ny: 'America/New_York', ist: 'Europe/Istanbul' });

const formatters = new Map();
function partsOf(date, timeZone) {
    let f = formatters.get(timeZone);
    if (!f) {
        f = new Intl.DateTimeFormat('en-US', {
            timeZone, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        });
        formatters.set(timeZone, f);
    }
    const out = {};
    for (const p of f.formatToParts(date)) out[p.type] = p.value;
    return out;
}

/** Verilen saat diliminde 'HH:MM:SS'. */
export function formatClock(date, timeZone) {
    const p = partsOf(date, timeZone);
    return `${p.hour}:${p.minute}:${p.second}`;
}

/** Verilen saat diliminde haftanın günü ('Mon'…'Sun'), gün içi dakika ve 'YYYY-MM-DD'. */
export function localTime(date, timeZone) {
    const p = partsOf(date, timeZone);
    return { weekday: p.weekday, min: Number(p.hour) * 60 + Number(p.minute), ymd: `${p.year}-${p.month}-${p.day}` };
}

const WEEKEND = new Set(['Sat', 'Sun']);
const SESSIONS = {
    us: { tz: TZ.ny, slots: [[240, 570, 'on', 'ÖN SEANS'], [570, 960, 'acik', 'AÇIK'], [960, 1200, 'sonra', 'SEANS SONRASI']] },
    bist: { tz: TZ.ist, slots: [[600, 1080, 'acik', 'AÇIK']] }
};
const KAPALI = Object.freeze({ durum: 'kapali', etiket: 'KAPALI' });

/** Piyasanın o andaki seans durumu. Dilimlerde başlangıç dahil, bitiş hariç. */
export function getSessionStatus(market, date) {
    if (market === 'crypto') return { durum: 'surekli', etiket: '7/24' };
    const spec = SESSIONS[market];
    if (!spec) return { ...KAPALI };
    const p = partsOf(date, spec.tz);
    if (WEEKEND.has(p.weekday)) return { ...KAPALI };
    const min = Number(p.hour) * 60 + Number(p.minute);
    for (const [from, to, durum, etiket] of spec.slots) {
        if (min >= from && min < to) return { durum, etiket };
    }
    return { ...KAPALI };
}
