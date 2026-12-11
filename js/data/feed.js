// Grafik veri akışı: geçmişi yükler, kaynağı seçer (kripto: Binance → Yahoo), yenilemeyi yürütür.
// Her open() bir istek kimliği alır; eski isteğin geç gelen yanıtı yok sayılır.
import { toYahooSymbol } from '../markets.js?v=20261211a10';
import { toBinanceSymbol } from './binance.js?v=20261211a10';
import { aggregate4h, aggregatePeriod, mergeTail } from './candles.js?v=20261211a10';
import { DataError } from './errors.js?v=20261211a10';
import { historyPlan, marketTz, refreshMs, sourceLabel, tailFor } from './timeframes.js?v=20261211a10';

export function createFeed({ worker, binance, now = () => new Date(), timers, isHidden = () => false, onHistory, onBar, onStatus, onReplace = () => {} }) {
    const RETRY_MS = 30000;
    let reqId = 0;
    let cur = null;

    function ms() {
        return refreshMs(cur.market, cur.source, now(), { live: cur.live });
    }
    function status(durum, extra = {}) {
        const etiket = cur.source ? sourceLabel({ market: cur.market, source: cur.source, ms: ms(), live: cur.live }) : '';
        onStatus({ durum, source: cur.source, etiket, ...extra });
    }
    function stopTimer() {
        if (cur?.timer) { timers.clear(cur.timer); cur.timer = null; }
    }

    async function yahooBars(plan, market, symbol) {
        const res = await worker.chart(toYahooSymbol(market, symbol), plan.interval, plan.range);
        if (!plan.aggregate) return res.bars;
        const tz = res.meta.tz || marketTz(market);
        if (plan.aggregate === '1d' || plan.aggregate === '1w') return aggregatePeriod(res.bars, plan.aggregate, tz);
        return aggregate4h(res.bars, { tz, crypto: market === 'crypto' });
    }

    function apply(bars) {
        if (!bars.length) return;
        const prevLast = cur.bars.at(-1)?.t ?? -Infinity;
        const known = new Set(cur.bars.map(b => b.t));
        const fillsGap = bars.some(b => b.t < prevLast && !known.has(b.t));
        cur.bars = mergeTail(cur.bars, bars);
        // Ortaya yeni mum girdiyse grafik update() ile güncellenemez: tüm seri yeniden verilir.
        if (fillsGap) { onReplace(cur.bars); return; }
        for (const b of bars) if (b.t >= prevLast) onBar(b);
    }

    async function pullTail() {
        const me = cur;
        try {
            const gap = now() / 1000 - (me.bars.at(-1)?.t ?? 0);
            const p = tailFor(me.source, me.tf, gap);
            if (!p) { // boşluk kuyrukla kapanamayacak kadar uzun: baştan yükle
                await open({ market: me.market, symbol: me.symbol, tf: me.tf });
                return;
            }
            let bars;
            if (me.source === 'binance') {
                bars = await binance.klines(me.pair, p.interval, { limit: p.limit });
            } else if (me.hourlyFallback) {
                bars = await yahooBars({ interval: '60m', range: p.range, aggregate: me.tf }, me.market, me.symbol);
                // Kayan saatlik pencerenin ilk kovası eksik başlayabilir; daha önce yüklenmiş eski mumu ezme.
                const prevLast = me.bars.at(-1)?.t ?? -Infinity;
                if (bars.length > 1 && bars[0].t < prevLast) bars = bars.slice(1);
            } else {
                bars = await yahooBars(p, me.market, me.symbol);
            }
            if (me !== cur) return;
            // Akış canlıyken son mum akıştan daha tazedir: REST yalnızca aradaki eksikleri doldurur.
            if (me.live) { const last = me.bars.at(-1)?.t ?? -Infinity; bars = bars.filter(b => b.t < last); }
            apply(bars);
            status('hazir', { guncelleme: now() });
        } catch (e) {
            if (me !== cur) return;
            status('hata', { hata: e?.kod || 'ag' });
        }
    }

    function schedule() {
        stopTimer();
        if (!cur || isHidden()) return;
        const wait = ms();
        if (wait === null) return;
        const me = cur;
        cur.timer = timers.set(async () => {
            if (me !== cur) return;
            me.timer = null;
            await pullTail();
            if (me === cur) schedule();
        }, wait);
    }

    function startStream() {
        const me = cur;
        let opened = false;
        cur.stream = binance.stream(cur.pair, historyPlan('binance', cur.tf).interval, {
            onBar(bar) {
                if (me !== cur) return;
                apply([bar]);
            },
            onState(st) {
                if (me !== cur) return;
                if (st === 'acik') {
                    me.live = true;
                    stopTimer();
                    if (opened) pullTail();
                    opened = true;
                    status('hazir', { guncelleme: now() });
                } else {
                    me.live = false;
                    schedule();
                    status('hazir');
                }
            }
        });
    }

    function close() {
        reqId++;
        if (!cur) return;
        stopTimer();
        cur.stream?.close();
        cur = null;
    }

    async function open({ market, symbol, tf }) {
        close();
        const id = ++reqId;
        const me = { market, symbol, tf, source: null, pair: null, bars: [], live: false, hourlyFallback: false, stream: null, timer: null };
        cur = me;
        status('yukleniyor');
        try {
            let bars = null;
            if (market === 'crypto') {
                const pair = toBinanceSymbol(symbol);
                let listed = false;
                try { listed = await binance.isListed(pair); } catch { listed = false; }
                if (id !== reqId) return;
                if (listed) {
                    const p = historyPlan('binance', tf);
                    try { bars = await binance.history(pair, p.interval, p.days); } catch { bars = null; }
                    if (id !== reqId) return;
                    if (bars?.length) { me.source = 'binance'; me.pair = pair; } else bars = null;
                }
            }
            if (!bars) {
                bars = await yahooBars(historyPlan('yahoo', tf), market, symbol);
                if (id !== reqId) return;
                // Yahoo, BIST alt endekslerinin çoğunda 1d/1wk geçmişte tek mum döner; 60m/2y veriden topla.
                if (market === 'bist' && (tf === '1d' || tf === '1w') && bars.length <= 1) {
                    try {
                        const agg = await yahooBars({ interval: '60m', range: '2y', aggregate: tf }, market, symbol);
                        if (id !== reqId) return;
                        if (agg.length > bars.length) {
                            bars = agg;
                            me.hourlyFallback = true;
                        }
                    } catch { /* yedek de yoksa eldeki sonucu kullan */ }
                }
                if (!bars.length) throw new DataError('bulunamadi');
                me.source = 'yahoo';
            }
            me.bars = bars;
            onHistory(bars, { source: me.source, tf, market });
            if (me.source === 'binance') startStream();
            schedule();
            status('hazir', { guncelleme: now() });
        } catch (e) {
            if (id !== reqId) return;
            const kod = e?.kod || 'ag';
            // Geçici hatada (ağ/sunucu) kendiliğinden yeniden dene; sembol yok ya da Worker yoksa bekleme anlamsız.
            me.retriable = kod === 'ag' || kod === 'http';
            if (me.retriable && !isHidden()) me.timer = timers.set(() => { if (me === cur) open({ market, symbol, tf }); }, RETRY_MS);
            status('hata', { hata: kod });
        }
    }

    return {
        open,
        close,
        async wake() {
            if (!cur) return;
            if (!cur.source) {
                if (cur.retriable) await open({ market: cur.market, symbol: cur.symbol, tf: cur.tf });
                return;
            }
            await pullTail();
            schedule();
        }
    };
}
