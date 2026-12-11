// Fiyat ve değişimin tek kaynağı (favori çipleri ve grafik başlığı):
// hisseler Worker /spark, kripto Binance ticker/24hr (yalnızca listede olduğu bilinen çiftler), yedek Yahoo spark.
import { toYahooSymbol } from '../markets.js?v=20261211a12';
import { toBinanceSymbol } from './binance.js?v=20261211a12';
import { quotesRefreshMs } from './timeframes.js?v=20261211a12';

export function createQuotes({ worker, binance, now = () => new Date(), timers, isHidden = () => false, onQuotes }) {
    let items = [];
    let latest = {};
    let timer = null;
    let gen = 0;

    function stopTimer() {
        if (timer) { timers.clear(timer); timer = null; }
    }

    async function refresh() {
        stopTimer();
        const my = ++gen;
        const out = {};
        const put = (list, map, keyOf) => { for (const i of list) { const v = map[keyOf(i)]; if (v) out[`${i.market}:${i.symbol}`] = v; } };
        const ySym = i => toYahooSymbol(i.market, i.symbol);
        const viaSpark = async list => {
            if (!list.length) return;
            try { put(list, await worker.spark(list.map(ySym)), ySym); } catch { /* Worker yok ya da hata: son değerler kalır */ }
        };
        // Hisse ve kripto kolları paralel: Binance askıda kalsa da hisse fiyatları gelir.
        const stocks = viaSpark(items.filter(i => i.market !== 'crypto'));
        const crypto = (async () => {
            const cryptos = items.filter(i => i.market === 'crypto');
            if (!cryptos.length) return;
            const flags = await Promise.all(cryptos.map(c => binance.isListed(toBinanceSymbol(c.symbol)).catch(() => false)));
            const listed = cryptos.filter((_, i) => flags[i]);
            const fallback = cryptos.filter((_, i) => !flags[i]);
            if (listed.length) {
                try {
                    put(listed, await binance.ticker24h(listed.map(c => toBinanceSymbol(c.symbol))), c => toBinanceSymbol(c.symbol));
                } catch {
                    fallback.push(...listed);
                }
            }
            await viaSpark(fallback);
        })();
        // Kollardan biri biter bitmez ara sonuç bildirilir; diğeri bitince tamamı.
        stocks.then(() => { if (my === gen) onQuotes({ ...latest, ...out }); });
        await Promise.all([stocks, crypto]);
        if (my !== gen) return;
        latest = { ...latest, ...out };
        onQuotes(latest);
        if (!isHidden() && items.length) {
            timer = timers.set(refresh, quotesRefreshMs([...new Set(items.map(i => i.market))], now()));
        }
    }

    return {
        setSymbols(list) {
            const seen = new Set();
            items = list.filter(i => { const k = `${i.market}:${i.symbol}`; if (seen.has(k)) return false; seen.add(k); return true; });
        },
        refresh,
        stop() { stopTimer(); gen++; }
    };
}
