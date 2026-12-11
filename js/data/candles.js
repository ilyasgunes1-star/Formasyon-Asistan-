// Mum işlemleri (saf modül): 4 saatlik toplama, kuyruk birleştirme, grafik zamanı.
import { localTime } from '../session.js?v=20261211a10';

const H4 = 4 * 3600;

/** 60m mumları 4 saatlik demetlere toplar. Hisse: her günün ilk mumundan; kripto: UTC 00:00'dan. */
export function aggregate4h(bars, { tz, crypto }) {
    const anchors = new Map();
    const out = [];
    let lastKey;
    for (const b of bars) {
        let key;
        if (crypto) {
            key = Math.floor(b.t / H4) * H4;
        } else {
            const ymd = localTime(new Date(b.t * 1000), tz).ymd;
            if (!anchors.has(ymd)) anchors.set(ymd, b.t);
            const a = anchors.get(ymd);
            key = a + Math.floor((b.t - a) / H4) * H4;
        }
        const cur = out.at(-1);
        if (cur && key === lastKey) {
            cur.h = Math.max(cur.h, b.h);
            cur.l = Math.min(cur.l, b.l);
            cur.c = b.c;
            cur.v += b.v;
        } else {
            out.push({ t: key, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
            lastKey = key;
        }
    }
    return out;
}

const DAYS = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

function mondayOf(ymd, weekday) {
    const d = new Date(`${ymd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - DAYS[weekday]);
    return d.toISOString().slice(0, 10);
}

function localMidnight(ymd, tz) {
    const noon = Date.parse(`${ymd}T12:00:00Z`) / 1000;
    return noon - localTime(new Date(noon * 1000), tz).min * 60;
}

/** 60m mumları günlük ('1d') ya da haftalık ('1w', Pazartesi) OHLCV mumlarına toplar. */
export function aggregatePeriod(bars, tf, tz) {
    const zone = tz || 'UTC';
    const out = [];
    let lastKey;
    for (const b of bars) {
        const l = localTime(new Date(b.t * 1000), zone);
        const key = tf === '1w' ? mondayOf(l.ymd, l.weekday) : l.ymd;
        const cur = out.at(-1);
        if (cur && key === lastKey) {
            cur.h = Math.max(cur.h, b.h);
            cur.l = Math.min(cur.l, b.l);
            cur.c = b.c;
            cur.v += b.v;
        } else {
            out.push({ t: localMidnight(key, zone), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
            lastKey = key;
        }
    }
    return out;
}

/** Kuyruğu mevcut mumlarla birleştirir: aynı zaman değiştirilir, yeniler eklenir. Yeni dizi döner. */
export function mergeTail(bars, tail) {
    if (!tail.length) return bars.slice();
    const map = new Map(bars.map(b => [b.t, b]));
    for (const b of tail) map.set(b.t, b);
    return [...map.values()].sort((a, b) => a.t - b.t);
}

/** Grafik zamanı: gün içi mumlar piyasa saatine kaydırılmış saniye; 1D/1W 'YYYY-MM-DD'. */
export function toChartTime(t, tf, tz) {
    const l = localTime(new Date(t * 1000), tz);
    if (tf === '1d' || tf === '1w') return l.ymd;
    const minuteStart = t - (((t % 60) + 60) % 60);
    const localAsUtc = Date.parse(`${l.ymd}T00:00:00Z`) / 1000 + l.min * 60;
    return t + (localAsUtc - minuteStart);
}
