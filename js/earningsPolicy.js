// =====================================================================
// BİLANÇO EŞİKLERİ — TEK KAYNAK (O3)
// Skor tavanı, etki motoru, opsiyon planlayıcı ve radar etiketleri aynı eşikleri buradan kullanır.
// Gap (açılış boşluğu) riski seansa bağlı olduğundan İŞLEM GÜNÜYLE ölçülür; opsiyon vadesi (DTE)
// takvim günüyle sayıldığı için IV kilidi TAKVİM GÜNÜYLE ölçülür. Saf modül (DOM'a dokunmaz).
// =====================================================================

/** Bu kadar işlem günü içindeki bilanço: skor tavanı 65, etki −3, radarda kırmızı etiket */
export const EARNINGS_GAP_RISK_TRADING_DAYS = 4;
/** Bu kadar işlem günü içindeki bilanço: etki −1 (vadeyi bilanço öncesine göre planla) */
export const EARNINGS_WATCH_TRADING_DAYS = 10;
/** Opsiyon: bu kadar takvim günü içindeki bilançoda opsiyon alma (IV çöküşü) */
export const EARNINGS_OPTIONS_BLOCK_DAYS = 7;
/** Skor tavanı */
export const EARNINGS_SCORE_CAP = 65;

const nyDateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

function nyDayNum(ms) {
    const [y, m, d] = nyDateFmt.format(new Date(ms)).split('-').map(Number);
    return Date.UTC(y, m - 1, d) / 86400000;
}

/**
 * Takvim günü farkını (0 = bugün, New York) işlem gününe çevirir: yarından bilanço gününe kadar (dahil)
 * hafta içi günler sayılır. Resmî tatiller ayrıca bilinmez.
 */
export function earningsTradingDays(calendarDays, nowMs = Date.now()) {
    const cal = Number(calendarDays);
    if (!Number.isFinite(cal) || cal < 0) return null;
    const today = nyDayNum(nowMs);
    let count = 0;
    for (let d = 1; d <= Math.floor(cal); d++) {
        const wd = (today + d + 4) % 7; // 0 = Pazar
        if (wd !== 0 && wd !== 6) count++;
    }
    return count;
}

/** Bilanço gap riski penceresinde mi? (skor tavanı, etki −3, radar kırmızı etiket) */
export function isEarningsGapRisk(calendarDays, nowMs = Date.now()) {
    const td = earningsTradingDays(calendarDays, nowMs);
    return td !== null && td <= EARNINGS_GAP_RISK_TRADING_DAYS;
}

/** Bilanço izleme penceresinde mi (gap riski dışında)? (etki −1) */
export function isEarningsWatch(calendarDays, nowMs = Date.now()) {
    const td = earningsTradingDays(calendarDays, nowMs);
    return td !== null && td > EARNINGS_GAP_RISK_TRADING_DAYS && td <= EARNINGS_WATCH_TRADING_DAYS;
}

/** Opsiyon IV kilidi (takvim günü) */
export function isEarningsOptionsBlock(calendarDays) {
    const cal = Number(calendarDays);
    return Number.isFinite(cal) && cal >= 0 && cal <= EARNINGS_OPTIONS_BLOCK_DAYS;
}
