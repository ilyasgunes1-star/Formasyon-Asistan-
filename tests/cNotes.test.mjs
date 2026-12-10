// C notları (docs/mantik-denetimi.md): mum tanımları, haftalık MTF, mum hacim ortalaması, Supertrend
import test from 'node:test';
import assert from 'node:assert/strict';
import { resampleToUpperTf, prepareMtfBars, mtfTfLabel } from '../js/radarUniverses.js';
import { detectCandleConfirm, evaluateCandleAlignment } from '../js/patternEngine.js';
import { calcSupertrend } from '../js/indicators.js';

const DAY = 86400;
function flat(count, price = 100, vol = 100000) {
    return Array.from({ length: count }, (_, i) => {
        const c = price + Math.sin(i * 0.7) * 0.6;
        return { time: 1700000000 + i * DAY, open: c - 0.2, high: c + 0.6, low: c - 0.8, close: c, volume: vol };
    });
}

test('C: haftalık grafiğin üst vadesi aylık mumlardır (aynı grafik değil)', () => {
    const weekly = Array.from({ length: 60 }, (_, i) => ({ time: Date.UTC(2024, 0, 5) / 1000 + i * 7 * DAY, open: 1, high: 2, low: 0.5, close: 1 + i, volume: 1 }));
    const monthly = resampleToUpperTf(weekly, '1w');
    assert.ok(monthly.length >= 13 && monthly.length <= 15, `aylık mum sayısı ${monthly.length}`);
    assert.equal(monthly[monthly.length - 1].close, weekly[weekly.length - 1].close);
    assert.equal(prepareMtfBars(weekly, '1w').length, monthly.length);
    assert.equal(prepareMtfBars(weekly, '1d'), weekly);
    assert.equal(mtfTfLabel('1w', '1w'), '1mo');
    assert.equal(mtfTfLabel('1d', '1w'), '1w');
});

test('C: yön mumdan alındıysa mum kendini "uyumlu" teyit etmez, yarım puan alır', () => {
    const candle = { found: true, dir: 'bull', score: 24 };
    const self = evaluateCandleAlignment(candle, 'bull', true);
    assert.equal(self.aligned, false);
    assert.equal(self.effectiveScore, 12);
    const normal = evaluateCandleAlignment(candle, 'bull');
    assert.equal(normal.aligned, true);
    assert.equal(normal.effectiveScore, 24);
});

test('C: Sabah Yıldızı yıldız gövdesi ilk mumun gövdesinin altında olmalı', () => {
    const t = 1700000000 + 30 * DAY;
    const mk = (starOpen, starClose) => {
        const bars = flat(30);
        bars.push({ time: t, open: 103, high: 103.2, low: 99.8, close: 100, volume: 100000 });              // uzun kırmızı
        bars.push({ time: t + DAY, open: starOpen, high: 103.5, low: 99.0, close: starClose, volume: 100000 }); // geniş yıldız (iç mum değil)
        bars.push({ time: t + 2 * DAY, open: 100, high: 102.8, low: 99.9, close: 102.6, volume: 150000 });  // güçlü yeşil
        return detectCandleConfirm(bars, null, false);
    };
    assert.match(mk(99.4, 99.6).name, /Sabah Yıldızı/);
    // Yıldız gövdesi kırmızı gövdenin ortasında (boşluk yok) → Sabah Yıldızı değil
    assert.doesNotMatch(mk(101.2, 101.4).name, /Sabah Yıldızı/);
});

test('C: bağlamsız (yükseliş/yerel tepe yok) uzun üst fitil Kayan Yıldız sayılmaz', () => {
    const bars = flat(30);
    const t = bars[29].time;
    bars.push({ time: t + DAY, open: 100.0, high: 100.4, low: 99.6, close: 100.2, volume: 100000 });   // yeşil (Ters Çekiç değil)
    bars.push({ time: t + 2 * DAY, open: 99.2, high: 100.9, low: 98.4, close: 98.6, volume: 100000 }); // uzun üst fitil, düşüşte (doji değil)
    const res = detectCandleConfirm(bars, null, false);
    assert.doesNotMatch(res.name || '', /Kayan Yıldız/);
});

test('C: mum teyidi hacim ortalaması sıfır hacimli mumları saymaz', () => {
    const bars = flat(30);
    for (let i = 10; i < 29; i += 2) bars[i].volume = 0;
    const t = bars[29].time;
    bars.push({ time: t + DAY, open: 100.6, high: 100.7, low: 99.3, close: 99.4, volume: 100000 });
    bars.push({ time: t + 2 * DAY, open: 99.3, high: 102.6, low: 99.2, close: 102.5, volume: 150000 });
    const res = detectCandleConfirm(bars, null, false);
    assert.ok(Math.abs(res.volRatio - 1.5) < 0.01, `RVOL ${res.volRatio}`);
});

test('C: Supertrend yön dönüşü önceki mumun bandıyla kontrol edilir', () => {
    // Yükselişten sonra sert düşüş: dönüş mumu, bu mumun (yeni, daha yüksek) alt bandına göre değil önceki banda göre değerlendirilir
    const bars = [];
    let p = 100;
    for (let i = 0; i < 40; i++) { p *= 1.01; bars.push({ time: 1700000000 + i * DAY, open: p * 0.995, high: p * 1.005, low: p * 0.99, close: p, volume: 1 }); }
    const st = calcSupertrend(bars, 10, 3);
    const lastLower = st.last.value;
    // Kapanış önceki alt bandın hemen üstünde: dönüş olmamalı
    const c = lastLower * 1.001;
    // Uzun üst fitil bu mumun bandını kapanışın üstüne taşır; eski kod bu yeni banda bakıp yanlış dönüş verirdi
    bars.push({ time: 1700000000 + 40 * DAY, open: p, high: p * 1.3, low: c * 0.999, close: c, volume: 1 });
    const st2 = calcSupertrend(bars, 10, 3);
    assert.equal(st2.last.dir, 'bull');
});
