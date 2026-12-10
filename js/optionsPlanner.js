// =====================================================================
// ABD OPSİYON KONTRAT PLANLAYICI (HV20/HV60 + IV CRUSH + DTE + DELTA + THETA)
// Ücretsiz OHLCV + Bilanço Takvimi + Tahmin Motoru + VIX ile sıfır ek maliyetli
// yönlü CALL / PUT / Debit Spread karar ve risk çerçevesi
// =====================================================================

import { EARNINGS_OPTIONS_BLOCK_DAYS, isEarningsOptionsBlock } from './earningsPolicy.js?v=20261210a2';

function annualizationFactor(tf) {
    switch (String(tf || '1d').toLowerCase()) {
        case '1w':  return Math.sqrt(52);
        case '1d':  return Math.sqrt(252);
        case '4h':  return Math.sqrt(252 * 2); // ABD normal seansı gün başına 2 temiz 4H bloğu (Faz 5A)
        case '1h':  return Math.sqrt(252 * 6.5);
        case '15m': return Math.sqrt(252 * 26);
        default:    return Math.sqrt(252);
    }
}

/**
 * Yıllıklandırılmış Tarihsel Volatilite (Realized / Historical Volatility — %) hesaplar.
 * @param {Array<{close:number}>} bars
 * @param {number} period
 * @param {string} [tf='1d']
 * @returns {number|null} Yüzde cinsinden yıllık HV (örn. 38.4)
 */
export function calcHistoricalVolatility(bars = [], period = 20, tf = '1d') {
    if (!Array.isArray(bars) || bars.length < period + 2) return null;
    const start = bars.length - period - 1;
    const rets = [];
    for (let i = start + 1; i < bars.length; i++) {
        const prev = Number(bars[i - 1] && bars[i - 1].close);
        const cur = Number(bars[i] && bars[i].close);
        if (prev > 0 && cur > 0) rets.push(Math.log(cur / prev));
    }
    if (rets.length < Math.max(5, Math.floor(period * 0.7))) return null;
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
    const variance = rets.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) / Math.max(1, rets.length - 1);
    const hvPct = Math.sqrt(Math.max(0, variance)) * annualizationFactor(tf) * 100;
    return Number.isFinite(hvPct) ? Number(hvPct.toFixed(1)) : null;
}

/**
 * ABD Hisse / ETF kurulumundan yönlü opsiyon kontrat çerçevesi üretir.
 *
 * @param {Object} input
 * @param {string} [input.symbol]
 * @param {Array} [input.bars]
 * @param {string} [input.tf='1d']
 * @param {'bull'|'bear'|null} [input.dir]
 * @param {number} [input.totalScore=0]
 * @param {boolean} [input.actionable=false]
 * @param {boolean} [input.doubleConfirmed=false]
 * @param {number|null} [input.breakoutAge=null]
 * @param {Object|null} [input.squeeze=null]
 * @param {Object|null} [input.plan=null]
 * @param {Object|null} [input.forecast=null]
 * @param {number|null} [input.earningsDaysAway=null]
 * @param {number|null} [input.vixValue=null]
 * @param {Object|null} [input.tripleRegime=null]
 */
export function buildOptionsContractPlan(input = {}) {
    const tf = String(input.tf || '1d').toLowerCase();
    const dir = (input.dir === 'bull' || input.dir === 'bear') ? input.dir : null;
    const totalScore = Number(input.totalScore) || 0;
    const actionable = Boolean(input.actionable);
    const doubleConfirmed = Boolean(input.doubleConfirmed);
    const breakoutAge = Number.isFinite(input.breakoutAge) ? Number(input.breakoutAge) : null;
    const isSqueeze = Boolean(input.squeeze && input.squeeze.isSqueeze);
    const plan = input.plan || null;
    const earningsDaysAway = Number.isFinite(input.earningsDaysAway) ? Number(input.earningsDaysAway) : null;
    const vixValue = Number.isFinite(input.vixValue)
        ? Number(input.vixValue)
        : (input.tripleRegime && input.tripleRegime.vix && Number.isFinite(input.tripleRegime.vix.close)
            ? Number(input.tripleRegime.vix.close)
            : null);

    // 1) HV20 / HV60 Volatilite Sıkışması & Opsiyon Primi Ucuzluk Ölçümü
    const hv20 = calcHistoricalVolatility(input.bars, 20, tf);
    const hv60 = calcHistoricalVolatility(input.bars, 60, tf);
    const hvRatio = (Number.isFinite(hv20) && Number.isFinite(hv60) && hv60 > 0)
        ? Number((hv20 / hv60).toFixed(2))
        : null;

    let pricingCode = 'fair';
    let pricingLabel = '🔵 Normal Prim';
    let pricingDetail = 'Kısa/orta vade volatilite dengeli — standart tek bacaklı Call/Put veya Spread değerlendirilebilir.';
    if ((hvRatio !== null && hvRatio > 1.25) || (vixValue !== null && vixValue >= 25)) {
        pricingCode = 'expensive';
        pricingLabel = vixValue !== null && vixValue >= 25
            ? `🟡 Prim Pahalı (VIX ${vixValue.toFixed(1)})`
            : `🟡 Prim Şişmiş (HV ${hvRatio}x)`;
        pricingDetail = 'Volatilite yüksek olduğu için opsiyon primleri şişmiş — tek bacaklı alım yerine Debit Spread (IV korumalı) veya hisse daha verimlidir.';
    } else if ((hvRatio !== null && hvRatio <= 0.85) || isSqueeze) {
        pricingCode = 'cheap';
        pricingLabel = hvRatio !== null
            ? `🟢 Prim Sıkışık (HV ${hvRatio}x)`
            : '🟢 Sıkışma (Ucuz Gamma)';
        pricingDetail = 'Volatilite ortalamanın altında sıkışmış — kırılım anında hem yön hem volatilite genişlemesi (Vega/Gamma) avantajı oluşur. İşlem öncesi aracı kurumda IV Rank ve Bid-Ask makası (mid fiyatın <%5–8\'i) teyidi yapın.';
    }

    // 2) Tahmini Hedef Süresinden (ETA) Vade (DTE) ve Zaman Stopu (Theta Kalkanı) Hesabı
    let etaBars = null;
    if (input.forecast) {
        // O4: Süre en uzun vadeden (20 mum) ve tüm senaryoların medyanından ölçülür; "en verimli vade" 5 seçildiğinde
        // yalnız 5 mum içinde değenlerin medyanı ETA'yı aşağı çekiyordu.
        const longH = input.forecast.horizons && input.forecast.horizons[20];
        const longPo = longH && longH.planOutcome;
        const bestH = input.forecast.bestHorizon || 10;
        const hObj = input.forecast.horizons && input.forecast.horizons[bestH];
        if (longPo && longPo.etaBeyondHorizon === true) {
            etaBars = 21;
        } else if (longPo && Number.isFinite(longPo.etaBarsAll)) {
            etaBars = Math.round(longPo.etaBarsAll);
        } else if (hObj && hObj.planOutcome && Number.isFinite(hObj.planOutcome.medianBarsToTp1)) {
            etaBars = Math.round(hObj.planOutcome.medianBarsToTp1);
        } else if (hObj && Number.isFinite(hObj.etaBars)) {
            etaBars = Math.round(hObj.etaBars);
        } else if (Number.isFinite(input.forecast.etaBars)) {
            etaBars = Math.round(input.forecast.etaBars);
        }
    }

    let dteLabel = '30–45 DTE';
    let dteMax = 45;
    let timeStopLabel = '5 işlem günü';
    if (tf === '1w') {
        dteLabel = '60–90 DTE';
        dteMax = 90;
        timeStopLabel = '3 hafta';
    } else if (tf === '4h') {
        dteLabel = '21–30 DTE';
        dteMax = 30;
        timeStopLabel = '3 işlem günü';
    } else if (tf === '1h' || tf === '15m') {
        dteLabel = '14–21 DTE';
        dteMax = 21;
        timeStopLabel = '2 işlem günü';
    } else {
        // 1D (ABD Swing ana periyodu)
        if (etaBars !== null && etaBars > 11) {
            dteLabel = '45–60 DTE';
            dteMax = 60;
        } else {
            dteLabel = '30–45 DTE';
            dteMax = 45;
        }
        timeStopLabel = '5 işlem günü';
    }

    const earningsInsideDte = Boolean(earningsDaysAway !== null && earningsDaysAway > EARNINGS_OPTIONS_BLOCK_DAYS && earningsDaysAway <= dteMax);
    const earningsInsideDteNote = earningsInsideDte
        ? `Bilanço vade içinde (${earningsDaysAway} gün sonra) — bilanço öncesi zorunlu çıkış veya bilanço sonrası kurulum planlayın`
        : '';
    if (earningsInsideDte) {
        timeStopLabel = `${timeStopLabel} (bilanço öncesi zorunlu çıkış: ≤${Math.max(1, earningsDaysAway - 1)}g)`;
    }

    const OPTIONS_EXIT_PLAN = "TP1'de %50 kâr al + kalan için Zaman Stopu / 21 DTE çıkışı (Hisse Supertrend yerine Theta korumalı çıkış)";
    const finalize = (obj) => {
        const out = {
            ...obj,
            earningsInsideDte,
            exitPlan: OPTIONS_EXIT_PLAN
        };
        if (earningsInsideDte && out.status !== 'blocked') {
            out.summary = `${out.summary} ⚠️ ${earningsInsideDteNote}.`;
        }
        return out;
    };

    const stockStop = plan && Number.isFinite(plan.sl) ? plan.sl : null;
    const stockTp1 = plan && Number.isFinite(plan.tp1) ? plan.tp1 : null;
    const stockEntry = plan && Number.isFinite(plan.entry) ? plan.entry : null;

    // 3) Rejim Uyumu Kontrolü (SPY/QQQ)
    let regimeConflict = false;
    let regimeAligned = false;
    if (dir && input.tripleRegime && input.tripleRegime.regime) {
        if (dir === 'bull' && input.tripleRegime.regime === 'bear') regimeConflict = true;
        else if (dir === 'bear' && input.tripleRegime.regime === 'bull') regimeConflict = true;
        else if ((dir === 'bull' && input.tripleRegime.regime === 'bull') || (dir === 'bear' && input.tripleRegime.regime === 'bear')) {
            regimeAligned = true;
        }
    }

    const reasons = [];
    if (hv20 !== null && hv60 !== null) {
        reasons.push(`HV20 %${hv20} / HV60 %${hv60} (${hvRatio}x)`);
    }
    if (isSqueeze) reasons.push('Volatilite sıkışması (Squeeze) aktif');
    if (vixValue !== null) reasons.push(`VIX ${vixValue.toFixed(1)}`);
    if (earningsInsideDte) reasons.push(earningsInsideDteNote);

    // 4) Sert Güvenlik Kapıları (IV Crush / Bekle / Geç Kırılım / Karar)
    if (earningsDaysAway !== null && isEarningsOptionsBlock(earningsDaysAway)) {
        const dayTxt = earningsDaysAway === 0 ? 'BUGÜN' : `${earningsDaysAway} gün`;
        reasons.unshift(`Bilançoya ${dayTxt} kaldı — IV Crush riski çok yüksek`);
        return finalize({
            status: 'blocked',
            tone: 'rose',
            badge: `🚫 IV Crush (${earningsDaysAway === 0 ? 'BUGÜN' : `${earningsDaysAway}g`})`,
            shortBadge: `🚫 IV Crush`,
            direction: 'BEKLE',
            strategy: 'OPSİYON ALMA',
            dteLabel: 'Bilanço Sonrası',
            deltaLabel: '—',
            maxRiskR: 0,
            timeStopLabel,
            pricingCode,
            pricingLabel,
            pricingDetail,
            hv20,
            hv60,
            hvRatio,
            vixValue,
            etaBars,
            stockEntry,
            stockStop,
            stockTp1,
            regimeConflict,
            reasons,
            summary: `Bilanço açıklamasına ${dayTxt} kaldığı için opsiyon primleri şişmiş durumdadır. Yön doğru bilinse bile bilanço ertesi IV Crush (volatilite çöküşü) kontratı eritebilir — bilanço sonrasını bekleyin.`
        });
    }

    if (!dir || !plan || !actionable || totalScore < 70) {
        return finalize({
            status: 'wait',
            tone: 'slate',
            badge: '⏳ Kırılım / 70+ Bekle',
            shortBadge: '',
            direction: 'BEKLE',
            strategy: 'BEKLE',
            dteLabel,
            deltaLabel: '—',
            maxRiskR: 0,
            timeStopLabel,
            pricingCode,
            pricingLabel,
            pricingDetail,
            hv20,
            hv60,
            hvRatio,
            vixValue,
            etaBars,
            stockEntry,
            stockStop,
            stockTp1,
            regimeConflict,
            reasons,
            summary: 'Yönlü opsiyonda zaman erimesi (Theta) aleyhinize çalışır. Temiz kırılım teyidi ve en az 70+ konfluans skoru oluşmadan kontrat açmayın.'
        });
    }

    const optDir = dir === 'bull' ? 'CALL' : 'PUT';

    if (breakoutAge !== null && breakoutAge >= 3) {
        reasons.unshift(`Kırılım üzerinden ${breakoutAge} mum geçmiş (gecikmiş giriş)`);
        return finalize({
            status: 'caution',
            tone: 'amber',
            badge: `⚠️ Geç Kırılım (${breakoutAge}m)`,
            shortBadge: `⚠️ Geç ${optDir}`,
            direction: optDir,
            strategy: 'GERİ ÇEKİLME / SPREAD',
            dteLabel,
            deltaLabel: '0.60 Al / 0.30 Sat (Spread)',
            maxRiskR: 0.5,
            timeStopLabel,
            pricingCode,
            pricingLabel,
            pricingDetail,
            hv20,
            hv60,
            hvRatio,
            vixValue,
            etaBars,
            stockEntry,
            stockStop,
            stockTp1,
            regimeConflict,
            reasons,
            summary: `Kırılım üzerinden ${breakoutAge} mum geçmiş. Hareketin ilk ivmesi tüketildiği için çıplak ${optDir} yerine kırılım çizgisine retest beklemek, hisse almak veya Debit Spread kullanmak daha güvenlidir.`
        });
    }

    if (regimeConflict) {
        reasons.unshift(`ABD endeks rejimi (SPY/QQQ) bu ${optDir} yönünün tersinde`);
        return finalize({
            status: 'caution',
            tone: 'amber',
            badge: `🛑 Rejim Tersi (${optDir} 0.5R)`,
            shortBadge: `⚠️ Rejim Tersi`,
            direction: optDir,
            strategy: dir === 'bull' ? 'BULL CALL SPREAD (0.5R)' : 'BEAR PUT SPREAD (0.5R)',
            dteLabel,
            deltaLabel: '0.60 Al / 0.30 Sat (Spread)',
            maxRiskR: 0.5,
            timeStopLabel,
            pricingCode,
            pricingLabel,
            pricingDetail,
            hv20,
            hv60,
            hvRatio,
            vixValue,
            etaBars,
            stockEntry,
            stockStop,
            stockTp1,
            regimeConflict,
            reasons,
            summary: `Hisse grafiği ${optDir} verse de ABD ana endeks rejimi ters yönde. Çıplak kontrat riski yüksektir — ya pas geçin ya da en fazla 0.5R bütçeyle Debit Spread kullanın.`
        });
    }

    // 5) İşleme Uygun CALL / PUT veya Debit Spread
    const isExpensive = pricingCode === 'expensive';
    const isFresh = breakoutAge === null || breakoutAge <= 1;
    const isElite = (doubleConfirmed || totalScore >= 80) && isFresh && !isExpensive && (regimeAligned || !input.tripleRegime);
    const isBorderline = totalScore < 80;

    if (isExpensive) {
        const spreadName = dir === 'bull' ? 'BULL CALL SPREAD' : 'BEAR PUT SPREAD';
        reasons.unshift('Volatilite/VIX yüksek — Debit Spread prim ve IV düşüşüne karşı korur');
        return finalize({
            status: 'spread',
            tone: 'amber',
            badge: `⚖️ ${optDir} SPREAD`,
            shortBadge: `⚖️ ${optDir} Spread`,
            direction: optDir,
            strategy: spreadName,
            dteLabel,
            deltaLabel: '0.60 Al / 0.30 Sat (Debit Spread)',
            maxRiskR: isBorderline ? 0.5 : 0.75,
            timeStopLabel,
            pricingCode,
            pricingLabel,
            pricingDetail,
            hv20,
            hv60,
            hvRatio,
            vixValue,
            etaBars,
            stockEntry,
            stockStop,
            stockTp1,
            regimeConflict: false,
            reasons,
            summary: `Kurulum güçlü (${totalScore}/100) ancak volatilite/VIX yüksek olduğu için çıplak opsiyon pahalı. ${spreadName} ile üst bacağı satarak prim maliyetini ve IV riskini düşürün.`
        });
    }

    if (isElite) {
        reasons.unshift(`${doubleConfirmed ? 'Çifte Onaylı' : `${totalScore} puan`} + taze kırılım + uygun volatilite`);
        return finalize({
            status: 'elite',
            tone: 'cyan',
            badge: `🔥 ELİT ${optDir}`,
            shortBadge: `🔥 ${optDir}`,
            direction: optDir,
            strategy: `LONG ${optDir}`,
            dteLabel,
            deltaLabel: '0.55–0.65 Delta (ATM / Hafif ITM)',
            maxRiskR: 1.0,
            timeStopLabel,
            pricingCode,
            pricingLabel,
            pricingDetail,
            hv20,
            hv60,
            hvRatio,
            vixValue,
            etaBars,
            stockEntry,
            stockStop,
            stockTp1,
            regimeConflict: false,
            reasons,
            summary: `Elit ${optDir} kurulumu: Taze kırılım, ${pricingCode === 'cheap' ? 'sıkışmış/ucuz volatilite' : 'dengeli volatilite'} ve güçlü konfluans. Toplam kontrat primi ≤ 1.0R olacak şekilde ${dteLabel} vade ve 0.55–0.65 Delta seçin.`
        });
    }

    const maxRiskR = isBorderline ? 0.5 : 1.0;
    const deltaLabel = isBorderline ? '0.65–0.70 Delta (ITM • 0.5R)' : '0.55–0.65 Delta (ATM / Hafif ITM)';
    return finalize({
        status: 'ready',
        tone: 'emerald',
        badge: `🎯 ${optDir} UYGUN`,
        shortBadge: `🎯 ${optDir}`,
        direction: optDir,
        strategy: `LONG ${optDir}`,
        dteLabel,
        deltaLabel,
        maxRiskR,
        timeStopLabel,
        pricingCode,
        pricingLabel,
        pricingDetail,
        hv20,
        hv60,
        hvRatio,
        vixValue,
        etaBars,
        stockEntry,
        stockStop,
        stockTp1,
        regimeConflict: false,
        reasons,
        summary: `İşleme uygun ${optDir} kurulumu (${totalScore}/100). ${isBorderline ? '70–79 sınır bandında olduğu için yarım bütçe (0.5R) ve daha yüksek Delta (ITM) tercih edin.' : `Toplam prim ≤ 1.0R sınırıyla ${dteLabel} vade ve hisse stopuna bağlı çıkış uygulayın.`}`
    });
}
