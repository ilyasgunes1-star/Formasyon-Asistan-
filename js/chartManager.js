// =====================================================================
// GRAFİK MOTORU (LIGHTWEIGHT CHARTS v4.1.3 PİKSEL HİZALI FİYAT + RSI)
// =====================================================================

import { lineValAt } from './patternEngine.js?v=20261210a3';

export function loadLightweightChartsLib() {
    if (window.LightweightCharts) return Promise.resolve(window.LightweightCharts);
    const urls = [
        'https://unpkg.com/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js',
        'https://cdn.jsdelivr.net/npm/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js'
    ];
    return new Promise((resolve, reject) => {
        let idx = 0;
        function tryNext() {
            if (window.LightweightCharts) return resolve(window.LightweightCharts);
            if (idx >= urls.length) {
                return reject(new Error('Lightweight Charts kütüphanesi yüklenemedi.'));
            }
            const sc = document.createElement('script');
            sc.src = urls[idx++];
            sc.async = true;
            sc.onload = () => (window.LightweightCharts ? resolve(window.LightweightCharts) : tryNext());
            sc.onerror = () => tryNext();
            document.head.appendChild(sc);
        }
        tryNext();
    });
}

export function createChartManager({
    priceContainer,
    rsiContainer,
    onCrosshairMove,
    onChartClick,
    onViewportChange,
    onRawCrosshairMove,
    onRawClick
}) {
    let priceChart = null;
    let rsiChart = null;
    let candleSeries = null;
    let volSeries = null;
    let ema50Series = null;
    let ema200Series = null;
    let rsiSeries = null;
    let priceOverlays = [];
    let priceLines = [];
    let rsiOverlays = [];
    let isSyncingRange = false;
    let resizeObserver = null;
    let lastBarCount = 0;
    let lastForecastBars = 0;

    function init(scaleMode = 'log') {
        const LWC = window.LightweightCharts;
        if (!LWC) throw new Error('LightweightCharts bulunamadı.');
        if (!priceContainer || !rsiContainer) throw new Error('Grafik konteyneri bulunamadı.');

        if (resizeObserver) {
            try { resizeObserver.disconnect(); } catch (e) {}
            resizeObserver = null;
        }
        if (priceChart) {
            try { priceChart.remove(); } catch (e) {}
        }
        if (rsiChart) {
            try { rsiChart.remove(); } catch (e) {}
        }

        priceContainer.innerHTML = '';
        rsiContainer.innerHTML = '';

        const baseOpts = {
            layout: {
                background: { color: '#0b1120' },
                textColor: '#94a3b8',
                fontFamily: 'JetBrains Mono, monospace',
                fontSize: 11
            },
            grid: {
                vertLines: { color: 'rgba(30,41,59,0.55)' },
                horzLines: { color: 'rgba(30,41,59,0.55)' }
            },
            crosshair: { mode: LWC.CrosshairMode.Normal },
            rightPriceScale: { borderColor: '#1e293b', minimumWidth: 88 },
            timeScale: { borderColor: '#1e293b', timeVisible: true, secondsVisible: false }
        };

        priceChart = LWC.createChart(priceContainer, {
            ...baseOpts,
            width: priceContainer.clientWidth || 640,
            height: priceContainer.clientHeight || 420,
            rightPriceScale: {
                borderColor: '#1e293b',
                minimumWidth: 88,
                mode: scaleMode === 'log' ? LWC.PriceScaleMode.Logarithmic : LWC.PriceScaleMode.Normal,
                scaleMargins: { top: 0.08, bottom: 0.22 }
            }
        });

        rsiChart = LWC.createChart(rsiContainer, {
            ...baseOpts,
            width: rsiContainer.clientWidth || 640,
            height: rsiContainer.clientHeight || 165,
            rightPriceScale: {
                borderColor: '#1e293b',
                minimumWidth: 88,
                scaleMargins: { top: 0.1, bottom: 0.1 }
            }
        });

        candleSeries = priceChart.addCandlestickSeries({
            upColor: '#10b981',
            downColor: '#f43f5e',
            borderUpColor: '#10b981',
            borderDownColor: '#f43f5e',
            wickUpColor: '#10b981',
            wickDownColor: '#f43f5e'
        });

        // Hacim serisi ayrı gizli ölçekte (sağ eksen genişliğini bozmaz)
        volSeries = priceChart.addHistogramSeries({
            priceFormat: { type: 'volume' },
            priceScaleId: '',
            lastValueVisible: false,
            priceLineVisible: false
        });
        priceChart.priceScale('').applyOptions({
            scaleMargins: { top: 0.80, bottom: 0 },
            visible: false
        });

        ema50Series = priceChart.addLineSeries({
            color: '#38bdf8',
            lineWidth: 1.5,
            priceLineVisible: false,
            lastValueVisible: false
        });
        ema200Series = priceChart.addLineSeries({
            color: '#f59e0b',
            lineWidth: 1.5,
            priceLineVisible: false,
            lastValueVisible: false
        });

        rsiSeries = rsiChart.addLineSeries({
            color: '#a855f7',
            lineWidth: 2,
            priceLineVisible: false
        });
        rsiSeries.createPriceLine({ price: 70, color: 'rgba(244,63,94,0.6)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '70' });
        rsiSeries.createPriceLine({ price: 50, color: 'rgba(148,163,184,0.45)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '50' });
        rsiSeries.createPriceLine({ price: 30, color: 'rgba(16,185,129,0.6)', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '30' });

        // Zaman ölçeği 1:1 senkronizasyonu
        priceChart.timeScale().subscribeVisibleLogicalRangeChange(range => {
            if (typeof onViewportChange === 'function') onViewportChange();
            if (isSyncingRange || !range) return;
            isSyncingRange = true;
            try { rsiChart.timeScale().setVisibleLogicalRange(range); } catch (e) {}
            isSyncingRange = false;
        });
        rsiChart.timeScale().subscribeVisibleLogicalRangeChange(range => {
            if (isSyncingRange || !range) return;
            isSyncingRange = true;
            try { priceChart.timeScale().setVisibleLogicalRange(range); } catch (e) {}
            isSyncingRange = false;
            if (typeof onViewportChange === 'function') onViewportChange();
        });

        // Senkronize Crosshair + HUD OHLCV + Çizim Önizleme
        priceChart.subscribeCrosshairMove(param => {
            if (typeof onRawCrosshairMove === 'function') onRawCrosshairMove(param);
            if (!param || !param.time) return;
            if (typeof onCrosshairMove === 'function') {
                const rsiVal = onCrosshairMove(param.time);
                if (Number.isFinite(rsiVal)) {
                    try { rsiChart.setCrosshairPosition(rsiVal, param.time, rsiSeries); } catch (e) {}
                }
            }
        });

        // Çizim Araçları & Manuel 4 Nokta Tıklama
        priceChart.subscribeClick(param => {
            if (typeof onRawClick === 'function' && onRawClick(param) === true) return;
            if (!param || !param.time) return;
            if (typeof onChartClick === 'function') onChartClick(param.time);
        });

        // Responsive Resize
        resizeObserver = new ResizeObserver(() => {
            if (priceChart && priceContainer.clientWidth > 0) {
                priceChart.applyOptions({
                    width: priceContainer.clientWidth,
                    height: priceContainer.clientHeight
                });
            }
            if (rsiChart && rsiContainer.clientWidth > 0) {
                rsiChart.applyOptions({
                    width: rsiContainer.clientWidth,
                    height: rsiContainer.clientHeight
                });
            }
            if (typeof onViewportChange === 'function') onViewportChange();
        });
        resizeObserver.observe(priceContainer);
        resizeObserver.observe(rsiContainer);
        if (typeof onViewportChange === 'function') onViewportChange();
    }

    function setScaleMode(mode) {
        if (!priceChart || !window.LightweightCharts) return;
        priceChart.priceScale('right').applyOptions({
            mode: mode === 'log'
                ? window.LightweightCharts.PriceScaleMode.Logarithmic
                : window.LightweightCharts.PriceScaleMode.Normal
        });
        if (typeof onViewportChange === 'function') {
            requestAnimationFrame(() => onViewportChange());
        }
    }

    function clearOverlays() {
        priceOverlays.forEach(s => { try { priceChart.removeSeries(s); } catch (e) {} });
        priceOverlays = [];
        priceLines.forEach(l => { try { candleSeries.removePriceLine(l); } catch (e) {} });
        priceLines = [];
        rsiOverlays.forEach(s => { try { rsiChart.removeSeries(s); } catch (e) {} });
        rsiOverlays = [];
    }

    function fitAll() {
        if (!priceChart || !rsiChart) return;
        requestAnimationFrame(() => {
            try {
                priceChart.timeScale().fitContent();
                const r = priceChart.timeScale().getVisibleLogicalRange();
                if (r) rsiChart.timeScale().setVisibleLogicalRange(r);
                if (typeof onViewportChange === 'function') onViewportChange();
            } catch (e) {}
        });
    }

    function fitRecent(visibleBars = 200) {
        if (!priceChart || !rsiChart) return;
        if (!lastBarCount || lastBarCount <= visibleBars) {
            fitAll();
            return;
        }
        const range = {
            from: Math.max(0, lastBarCount - visibleBars),
            to: lastBarCount + (lastForecastBars > 0 ? lastForecastBars + 4 : 6)
        };
        requestAnimationFrame(() => {
            try {
                priceChart.timeScale().setVisibleLogicalRange(range);
                rsiChart.timeScale().setVisibleLogicalRange(range);
            } catch (e) {}
        });
    }

    function getVisibleRange() {
        if (!priceChart) return null;
        try {
            return priceChart.timeScale().getVisibleLogicalRange();
        } catch (e) {
            return null;
        }
    }

    function setVisibleRange(range) {
        if (!range || !priceChart || !rsiChart) return;
        requestAnimationFrame(() => {
            try {
                priceChart.timeScale().setVisibleLogicalRange(range);
                rsiChart.timeScale().setVisibleLogicalRange(range);
            } catch (e) {}
        });
    }

    function render({ bars, analysis, mtfData, mode, manualPoints, scaleMode, options }) {
        if (!priceChart || !bars || !bars.length || !analysis) return;
        const a = analysis;
        const n = bars.length;
        lastBarCount = n;
        const isLog = scaleMode === 'log';
        clearOverlays();

        const activeForecastH = (options.showForecast && a.forecast && a.forecast.ready)
            ? (a.forecast.horizons[options.forecastHorizon] || a.forecast.horizons[a.forecast.bestHorizon] || a.forecast.horizons[10] || null)
            : null;
        lastForecastBars = activeForecastH ? activeForecastH.horizon : 0;

        candleSeries.setData(bars.map(b => ({
            time: b.time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close
        })));

        volSeries.setData(bars.map(b => ({
            time: b.time,
            value: b.volume,
            color: b.close >= b.open ? 'rgba(16,185,129,0.28)' : 'rgba(244,63,94,0.28)'
        })));

        if (options.showEma) {
            ema50Series.setData(bars.map((b, i) => (
                Number.isFinite(a.ema50[i]) ? { time: b.time, value: a.ema50[i] } : { time: b.time }
            )));
            ema200Series.setData(bars.map((b, i) => (
                Number.isFinite(a.ema200[i]) ? { time: b.time, value: a.ema200[i] } : { time: b.time }
            )));
        } else {
            ema50Series.setData([]);
            ema200Series.setData([]);
        }

        // Supertrend: Lightweight Charts LineSeries boşluk (whitespace) üzerinde
        // çapraz köprü çizdiği için her kesintisiz boğa/ayı segmentini ayrı seri olarak çiz.
        if (options.showSupertrend && a.supertrend && a.supertrend.ready) {
            let stSegments = Array.isArray(a.supertrend.segments) ? a.supertrend.segments : null;
            if (!stSegments && Array.isArray(a.supertrend.dir) && Array.isArray(a.supertrend.line)) {
                stSegments = [];
                let cur = null;
                for (let i = 0; i < n; i++) {
                    const d = a.supertrend.dir[i];
                    const v = a.supertrend.line[i];
                    if ((d !== 1 && d !== -1) || !Number.isFinite(v)) {
                        cur = null;
                        continue;
                    }
                    const segDir = d === 1 ? 'bull' : 'bear';
                    if (!cur || cur.dir !== segDir) {
                        cur = { dir: segDir, points: [{ time: bars[i].time, value: v }] };
                        stSegments.push(cur);
                    } else {
                        cur.points.push({ time: bars[i].time, value: v });
                    }
                }
            }
            if (stSegments && stSegments.length) {
                for (const seg of stSegments) {
                    if (!seg || !Array.isArray(seg.points) || !seg.points.length) continue;
                    const stLine = priceChart.addLineSeries({
                        color: seg.dir === 'bull' ? 'rgba(16,185,129,0.9)' : 'rgba(244,63,94,0.9)',
                        lineWidth: 2,
                        priceLineVisible: false,
                        lastValueVisible: false,
                        pointMarkersVisible: seg.points.length === 1,
                        pointMarkersRadius: 2.5
                    });
                    stLine.setData(seg.points);
                    priceOverlays.push(stLine);
                }
            }
        }

        const rsiPlotData = activeForecastH && activeForecastH.futureSeries && activeForecastH.futureSeries.whitespace.length
            ? a.rsi.rsiData.concat(activeForecastH.futureSeries.whitespace)
            : a.rsi.rsiData;
        rsiSeries.setData(rsiPlotData);

        const markers = [];

        // Trend Çizgileri / Dönüş Formasyonu Kontur & Boyun Çizgisi / Bayrak Direği
        if (options.showTrend && a.pat) {
            const p = a.pat;
            if (p.chartShape && p.chartShape.kind === 'reversal') {
                // Boyun Çizgisi (BOĞA: u1->u2, AYI: l1->l2)
                const isBullRev = p.chartShape.dir === 'bull';
                const n1 = isBullRev ? p.u1 : p.l1;
                const n2 = isBullRev ? p.u2 : p.l2;
                const neckLine = priceChart.addLineSeries({
                    color: isBullRev ? '#10b981' : '#f43f5e',
                    lineWidth: 2,
                    priceLineVisible: false,
                    lastValueVisible: false
                });
                const neckPts = [];
                for (let i = n1.idx; i < n; i++) {
                    neckPts.push({ time: bars[i].time, value: lineValAt(n1, n2, i, isLog) });
                }
                if (neckPts.length >= 2) {
                    neckLine.setData(neckPts);
                    priceOverlays.push(neckLine);
                }

                // Formasyon Kontur Çizgisi (SO-Baş-SA / M / W / Fincan-Kulp)
                if (Array.isArray(p.chartShape.contour) && p.chartShape.contour.length >= 2) {
                    const contourPts = [];
                    let prevT = -Infinity;
                    p.chartShape.contour.forEach(pt => {
                        if (pt && Number.isFinite(pt.time) && Number.isFinite(pt.price) && pt.time > prevT) {
                            contourPts.push({ time: pt.time, value: pt.price });
                            prevT = pt.time;
                        }
                    });
                    if (contourPts.length >= 2) {
                        const contourLine = priceChart.addLineSeries({
                            color: '#f59e0b',
                            lineWidth: 2,
                            lineStyle: 2,
                            priceLineVisible: false,
                            lastValueVisible: false
                        });
                        contourLine.setData(contourPts);
                        priceOverlays.push(contourLine);
                    }
                }

                if (Array.isArray(p.chartShape.markers)) {
                    p.chartShape.markers.forEach(m => markers.push(m));
                }
            } else {
                const uLine = priceChart.addLineSeries({
                    color: '#f43f5e',
                    lineWidth: 2,
                    priceLineVisible: false,
                    lastValueVisible: false
                });
                const uPts = [];
                for (let i = p.u1.idx; i < n; i++) {
                    uPts.push({ time: bars[i].time, value: lineValAt(p.u1, p.u2, i, isLog) });
                }
                uLine.setData(uPts);
                priceOverlays.push(uLine);

                const lLine = priceChart.addLineSeries({
                    color: '#10b981',
                    lineWidth: 2,
                    priceLineVisible: false,
                    lastValueVisible: false
                });
                const lPts = [];
                for (let i = p.l1.idx; i < n; i++) {
                    lPts.push({ time: bars[i].time, value: lineValAt(p.l1, p.l2, i, isLog) });
                }
                lLine.setData(lPts);
                priceOverlays.push(lLine);

                // Bayrak / Flama Direği (Flagpole)
                if (
                    p.chartShape &&
                    p.chartShape.kind === 'flagpole' &&
                    Array.isArray(p.chartShape.polePoints) &&
                    p.chartShape.polePoints.length === 2 &&
                    p.chartShape.polePoints[1].time > p.chartShape.polePoints[0].time
                ) {
                    const poleLine = priceChart.addLineSeries({
                        color: '#38bdf8',
                        lineWidth: 2,
                        lineStyle: 2,
                        priceLineVisible: false,
                        lastValueVisible: false
                    });
                    poleLine.setData(p.chartShape.polePoints);
                    priceOverlays.push(poleLine);
                }

                markers.push(
                    { time: p.u1.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'U1' },
                    { time: p.u2.time, position: 'aboveBar', color: '#f43f5e', shape: 'circle', text: 'U2' },
                    { time: p.l1.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'L1' },
                    { time: p.l2.time, position: 'belowBar', color: '#10b981', shape: 'circle', text: 'L2' }
                );
            }

            if (p.retestConfirmed && p.retestIdx !== null) {
                markers.push({
                    time: bars[p.retestIdx].time,
                    position: p.breakoutDir === 'bull' ? 'belowBar' : 'aboveBar',
                    color: '#38bdf8',
                    shape: p.breakoutDir === 'bull' ? 'arrowUp' : 'arrowDown',
                    text: 'Retest ✓'
                });
            }

            if (p.liquiditySweep && Number.isFinite(p.liquiditySweep.time)) {
                markers.push({
                    time: p.liquiditySweep.time,
                    position: p.liquiditySweep.dir === 'bull' ? 'belowBar' : 'aboveBar',
                    color: '#f59e0b',
                    shape: p.liquiditySweep.dir === 'bull' ? 'arrowUp' : 'arrowDown',
                    text: 'Likidite Avı ✓'
                });
            }
        }

        // Manuel noktalar (4'e ulaşmadan önce)
        if (mode === 'manual' && manualPoints.length < 4) {
            const lbls = ['U1', 'U2', 'L1', 'L2'];
            manualPoints.forEach((pt, idx) => {
                markers.push({
                    time: pt.time,
                    position: idx < 2 ? 'aboveBar' : 'belowBar',
                    color: idx < 2 ? '#f43f5e' : '#10b981',
                    shape: 'circle',
                    text: lbls[idx]
                });
            });
        }

        // Mum Teyit İşareti
        if (options.showCandle && a.candle && a.candle.found && Number.isFinite(a.candle.idx)) {
            const cb = bars[a.candle.idx];
            markers.push({
                time: cb.time,
                position: a.candle.dir === 'bull' ? 'belowBar' : 'aboveBar',
                color: a.candle.dir === 'bull' ? '#10b981' : '#f43f5e',
                shape: a.candle.dir === 'bull' ? 'arrowUp' : 'arrowDown',
                text: a.candle.name
            });
        }

        markers.sort((x, y) => x.time - y.time);
        candleSeries.setMarkers(markers);

        // RSI Uyumsuzluk Çizgileri
        const rsiMarkers = [];
        if (options.showRsiDiv && a.rsi.divConnectors.length) {
            a.rsi.divConnectors.forEach(dc => {
                const col = dc.dir === 'bull' ? '#10b981' : '#f43f5e';
                const rLine = rsiChart.addLineSeries({
                    color: col,
                    lineWidth: 2,
                    lineStyle: 2,
                    priceLineVisible: false,
                    lastValueVisible: false
                });
                rLine.setData([
                    { time: dc.a.time, value: dc.a.rsi },
                    { time: dc.b.time, value: dc.b.rsi }
                ]);
                rsiOverlays.push(rLine);

                const pLine = priceChart.addLineSeries({
                    color: col,
                    lineWidth: 1.5,
                    lineStyle: 2,
                    priceLineVisible: false,
                    lastValueVisible: false
                });
                pLine.setData([
                    { time: dc.a.time, value: dc.a.price },
                    { time: dc.b.time, value: dc.b.price }
                ]);
                priceOverlays.push(pLine);

                rsiMarkers.push({
                    time: dc.b.time,
                    position: dc.dir === 'bull' ? 'belowBar' : 'aboveBar',
                    color: col,
                    shape: dc.dir === 'bull' ? 'arrowUp' : 'arrowDown',
                    text: dc.label
                });
            });
        }
        rsiMarkers.sort((x, y) => x.time - y.time);
        rsiSeries.setMarkers(rsiMarkers);

        // MTF Duvarları
        if (options.showMtfWalls && mtfData) {
            const u = mtfData.upperTf.toUpperCase();
            if (mtfData.nearestRes) {
                priceLines.push(candleSeries.createPriceLine({
                    price: mtfData.nearestRes,
                    color: '#f43f5e',
                    lineWidth: 1,
                    lineStyle: 2,
                    axisLabelVisible: true,
                    title: `MTF Direnç (${u})`
                }));
            }
            if (mtfData.nearestSup) {
                priceLines.push(candleSeries.createPriceLine({
                    price: mtfData.nearestSup,
                    color: '#10b981',
                    lineWidth: 1,
                    lineStyle: 2,
                    axisLabelVisible: true,
                    title: `MTF Destek (${u})`
                }));
            }
        }

        // Hacim Profili POC & Kurumsal VWAP
        if (options.showPocVwap && a.volProfile && a.volProfile.hasVolume) {
            if (Number.isFinite(a.volProfile.poc)) {
                priceLines.push(candleSeries.createPriceLine({
                    price: a.volProfile.poc,
                    color: 'rgba(245,158,11,0.75)',
                    lineWidth: 1,
                    lineStyle: 1,
                    axisLabelVisible: true,
                    title: `POC (%${a.volProfile.pocVolPct})`
                }));
            }
            if (Array.isArray(a.volProfile.vwapSeries) && a.volProfile.vwapSeries.length) {
                const vwapLine = priceChart.addLineSeries({
                    color: '#22d3ee',
                    lineWidth: 1.5,
                    lineStyle: 1,
                    priceLineVisible: false,
                    lastValueVisible: false
                });
                vwapLine.setData(a.volProfile.vwapSeries);
                priceOverlays.push(vwapLine);
            }
        }

        // Giriş / SL / TP1 / TP2 Çizgileri (kırılımda sabit, kırılım yoksa Beklenen Tetik)
        if (options.showPlan && a.plan) {
            const pl = a.plan;
            priceLines.push(
                candleSeries.createPriceLine({
                    price: pl.entry,
                    color: '#38bdf8',
                    lineWidth: 1,
                    lineStyle: 2,
                    axisLabelVisible: true,
                    title: pl.entryLineTitle || 'GİRİŞ'
                }),
                candleSeries.createPriceLine({
                    price: pl.sl,
                    color: '#f43f5e',
                    lineWidth: 2,
                    lineStyle: 2,
                    axisLabelVisible: true,
                    title: 'STOP-LOSS'
                }),
                candleSeries.createPriceLine({
                    price: pl.tp1,
                    color: '#10b981',
                    lineWidth: 2,
                    lineStyle: 2,
                    axisLabelVisible: true,
                    title: 'TP1'
                }),
                candleSeries.createPriceLine({
                    price: pl.tp2,
                    color: '#a855f7',
                    lineWidth: 2,
                    lineStyle: 2,
                    axisLabelVisible: true,
                    title: 'TP2'
                })
            );
        }

        // Tahmin & Olasılık Motoru İleri Projeksiyon Koridoru (Üst / Orta / Alt Bant)
        if (activeForecastH && activeForecastH.futureSeries && activeForecastH.futureSeries.median.length >= 2) {
            const fs = activeForecastH.futureSeries;
            const upperLine = priceChart.addLineSeries({
                color: 'rgba(16,185,129,0.62)',
                lineWidth: 1.5,
                lineStyle: 2,
                priceLineVisible: false,
                lastValueVisible: true,
                title: 'İyimser'
            });
            upperLine.setData(fs.upper);
            priceOverlays.push(upperLine);

            const medianLine = priceChart.addLineSeries({
                color: '#38bdf8',
                lineWidth: 2,
                lineStyle: 2,
                priceLineVisible: false,
                lastValueVisible: true,
                title: `Tahmin (${activeForecastH.horizon}m)`
            });
            medianLine.setData(fs.median);
            priceOverlays.push(medianLine);

            const lowerLine = priceChart.addLineSeries({
                color: 'rgba(244,63,94,0.62)',
                lineWidth: 1.5,
                lineStyle: 2,
                priceLineVisible: false,
                lastValueVisible: true,
                title: 'Temkinli'
            });
            lowerLine.setData(fs.lower);
            priceOverlays.push(lowerLine);
        }

        if (typeof onViewportChange === 'function') {
            requestAnimationFrame(() => onViewportChange());
        }
    }

    function getChartApi() {
        return { priceChart, rsiChart, candleSeries, priceContainer };
    }

    return {
        init,
        setScaleMode,
        render,
        fitAll,
        fitRecent,
        getVisibleRange,
        setVisibleRange,
        getChartApi
    };
}
