// Mum grafiği: lightweight-charts 5.4.0 (vendor/ altında, CDN yok). Mum + hacim, LOG/LIN, Türkçe fiyat ekseni.
import { CandlestickSeries, HistogramSeries, PriceScaleMode, createChart } from '../../vendor/lightweight-charts/lightweight-charts.standalone.production.mjs?v=20261211a10';
import { formatPrice, pricePrecision } from '../format.js?v=20261211a10';
import { toChartTime } from '../data/candles.js?v=20261211a10';
import { initialRangeDays } from '../data/timeframes.js?v=20261211a10';

const UP = '#10b981';
const DOWN = '#f43f5e';
const UP_VOL = 'rgba(16,185,129,0.35)';
const DOWN_VOL = 'rgba(244,63,94,0.35)';

/** host: grafiğin kurulacağı (absolute inset-0) div; message: ortadaki mesaj katmanı. */
export function mountChart({ host, message }) {
    let precision = 2; // eksendeki tüm etiketler serinin hassasiyetiyle (0,9990 ile 1,00 karışmasın)
    const chart = createChart(host, {
        autoSize: true,
        layout: { background: { color: '#111827' }, textColor: '#94a3b8', fontFamily: 'JetBrains Mono, ui-monospace, monospace', fontSize: 11 },
        grid: { vertLines: { color: 'rgba(30,41,59,0.6)' }, horzLines: { color: 'rgba(30,41,59,0.6)' } },
        rightPriceScale: { borderColor: '#1e293b' },
        timeScale: { borderColor: '#1e293b', rightOffset: 4 },
        localization: { locale: 'tr-TR', priceFormatter: p => formatPrice(p, precision) },
        crosshair: { mode: 0 }
    });
    const candles = chart.addSeries(CandlestickSeries, {
        upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN
    });
    const volume = chart.addSeries(HistogramSeries, { priceScaleId: '', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });

    let ctx = { tf: '1d', tz: 'UTC' };
    const toCandle = b => ({ time: toChartTime(b.t, ctx.tf, ctx.tz), open: b.o, high: b.h, low: b.l, close: b.c });
    const toVolume = b => ({ time: toChartTime(b.t, ctx.tf, ctx.tz), value: b.v, color: b.c >= b.o ? UP_VOL : DOWN_VOL });

    function setPrecision(price) {
        precision = pricePrecision(price);
        candles.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } });
    }

    return {
        setBars(bars, { tf, tz }) {
            ctx = { tf, tz };
            candles.setData(bars.map(toCandle));
            volume.setData(bars.map(toVolume));
            if (!bars.length) return;
            setPrecision(bars.at(-1).c);
            const since = bars.at(-1).t - initialRangeDays(tf) * 86400;
            const visible = bars.filter(b => b.t >= since).length;
            chart.timeScale().setVisibleLogicalRange({ from: bars.length - Math.max(visible, 10), to: bars.length + 3 });
        },
        /** Görünür aralığı koruyarak tüm seriyi yeniler (kuyruk ortadaki eksik mumları doldurduğunda). */
        replaceBars(bars) {
            candles.setData(bars.map(toCandle));
            volume.setData(bars.map(toVolume));
        },
        updateBar(bar) {
            candles.update(toCandle(bar));
            volume.update(toVolume(bar));
        },
        clear() {
            candles.setData([]);
            volume.setData([]);
        },
        setScale(scale) {
            chart.priceScale('right').applyOptions({ mode: scale === 'log' ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal });
        },
        /** text null ise gizler; actions { label, onClick } ya da bunların dizisi ise altına düğmeler ekler. */
        showMessage(text, actions) {
            message.replaceChildren();
            if (text === null) { message.classList.add('hidden'); return; }
            const p = document.createElement('p');
            p.textContent = text;
            message.append(p);
            const list = actions ? [].concat(actions) : [];
            if (list.length) {
                const row = document.createElement('div');
                row.className = 'flex flex-wrap justify-center gap-2';
                for (const action of list) {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'bg-card border border-borderc hover:bg-hoverc rounded-xl px-3 py-1.5 text-xs text-slate-200';
                    b.textContent = action.label;
                    b.addEventListener('click', action.onClick);
                    row.append(b);
                }
                message.append(row);
            }
            message.classList.remove('hidden');
        }
    };
}
