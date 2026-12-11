// Fiyat ve değişimin tek kaynağı (favori çipleri ve grafik başlığı):
// hisseler Worker /spark, kripto Binance ticker/24hr (yalnızca listede olduğu bilinen çiftler), yedek Yahoo spark.
import { toYahooSymbol } from '../markets.js?v=20261211a1';
import { toBinanceSymbol } from './binance.js?v=20261211a1';
import { quotesRefreshMs } from './timeframes.js?v=20261211a1';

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
        const viaYahoo = items.filter(i => i.market !== 'crypto');
        const cryptos = items.filter(i => i.market === 'crypto');
        if (cryptos.length) {
            const flags = await Promise.all(cryptos.map(c => binance.isListed(toBinanceSymbol(c.symbol)).catch(() => false)));
            const listed = cryptos.filter((_, i) => flags[i]);
            viaYahoo.push(...cryptos.filter((_, i) => !flags[i]));
            if (listed.length) {
                try {
                    const t = await binance.ticker24h(listed.map(c => toBinanceSymbol(c.symbol)));
                    for (const c of listed) {
                        const v = t[toBinanceSymbol(c.symbol)];
                        if (v) out[`crypto:${c.symbol}`] = v;
                    }
                } catch {
                    viaYahoo.push(...listed);
                }
            }
        }
        if (viaYahoo.length) {
            try {
                const s = await worker.spark(viaYahoo.map(i => toYahooSymbol(i.market, i.symbol)));
                for (const i of viaYahoo) {
                    const v = s[toYahooSymbol(i.market, i.symbol)];
                    if (v) out[`${i.market}:${i.symbol}`] = v;
                }
            } catch { /* Worker yok ya da hata: son değerler kalır */ }
        }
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
