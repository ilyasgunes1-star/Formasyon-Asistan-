// =====================================================================
// GERÇEK VERİ PORTFÖY & WALK-FORWARD BACKTEST MOTORU
// Kronolojik eşzamanlı pozisyon sınırı, bileşik bakiye eğrisi,
// İlk %50 / Son %50 (Out-of-Sample) Walk-Forward doğrulaması ve Yıllık Kırılım
// =====================================================================

function toEpochSec(t) {
    const n = Number(t);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
}

function fmtDateYmd(sec) {
    if (!sec || !Number.isFinite(sec)) return '—';
    const d = new Date(sec * 1000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function getYearUtc(sec) {
    if (!sec || !Number.isFinite(sec)) return 0;
    return new Date(sec * 1000).getUTCFullYear();
}

function computeSegmentStats(trades, riskPct = 1.0) {
    let closed = 0;
    let wins = 0;
    let losses = 0;
    let grossWinR = 0;
    let grossLossR = 0;
    let netR = 0;
    let curLossStreak = 0;
    let maxConsecLoss = 0;
    let cumR = 0;
    let peakR = 0;
    let maxDdR = 0;
    let eq = 1.0;
    let peakEq = 1.0;
    let maxDdPct = 0;
    const riskFrac = Math.max(0.001, Number(riskPct) / 100);

    for (const tr of trades) {
        const r = Number(tr.pnlR) || 0;
        closed++;
        netR += r;
        if (r > 0) {
            wins++;
            grossWinR += r;
            curLossStreak = 0;
        } else if (r < 0) {
            losses++;
            grossLossR += Math.abs(r);
            curLossStreak++;
            if (curLossStreak > maxConsecLoss) maxConsecLoss = curLossStreak;
        }
        cumR += r;
        if (cumR > peakR) peakR = cumR;
        const ddR = peakR - cumR;
        if (ddR > maxDdR) maxDdR = ddR;

        eq = Math.max(0.01, eq * (1 + riskFrac * r));
        if (eq > peakEq) peakEq = eq;
        const ddPct = peakEq > 0 ? ((peakEq - eq) / peakEq) * 100 : 0;
        if (ddPct > maxDdPct) maxDdPct = ddPct;
    }

    const winRate = closed > 0 ? Math.round((wins / closed) * 100) : 0;
    const profitFactor = grossLossR > 0
        ? Number((grossWinR / grossLossR).toFixed(2))
        : (grossWinR > 0 ? 9.99 : 0);
    const expectancyR = closed > 0 ? Number((netR / closed).toFixed(2)) : 0;
    const returnPct = Number(((eq - 1) * 100).toFixed(1));
    const calmar = maxDdPct > 0.1
        ? Number((returnPct / maxDdPct).toFixed(2))
        : (returnPct > 0 ? 9.99 : 0);

    const startTime = trades.length ? trades[0].entryTime : 0;
    const endTime = trades.length ? trades[trades.length - 1].exitTime : 0;

    return {
        closed,
        wins,
        losses,
        winRate,
        profitFactor,
        netR: Number(netR.toFixed(2)),
        expectancyR,
        returnPct,
        maxDrawdownR: Number(maxDdR.toFixed(2)),
        maxDrawdownPct: Number(maxDdPct.toFixed(1)),
        maxConsecLoss,
        calmar,
        startDate: fmtDateYmd(startTime),
        endDate: fmtDateYmd(endTime)
    };
}

/**
 * Gerçek geçmiş veriler üzerinden kronolojik portföy + Walk-Forward (50/50) simülasyonu.
 *
 * @param {Array<{symbol:string, backtest:Object|null, error:string|null}>} entries
 * @param {Object} [options]
 * @param {number} [options.initialCapital=10000]
 * @param {number} [options.riskPct=1.0]         İşlem başı 1R risk yüzdesi (örn. 1.0 = %1)
 * @param {number} [options.maxConcurrent=5]     Aynı anda açık maks. pozisyon (0 = sınırsız)
 * @param {'runner'|'fixed'} [options.exitMode='runner']  'runner' = %20 TP1 / %80 Supertrend(10,3), 'fixed' = Sabit TP2
 * @param {'all'|'bull'|'bear'} [options.dirFilter='all']
 */
export function simulatePortfolioWalkForward(entries = [], options = {}) {
    const initialCapital = Math.max(100, Number(options.initialCapital) || 10000);
    const riskPct = Math.min(10, Math.max(0.1, Number(options.riskPct) || 1.0));
    const maxConcurrent = Number.isFinite(Number(options.maxConcurrent))
        ? Math.max(0, Math.floor(Number(options.maxConcurrent)))
        : 5;
    const exitMode = options.exitMode === 'fixed' ? 'fixed' : 'runner';
    const dirFilter = (options.dirFilter === 'bull' || options.dirFilter === 'bear') ? options.dirFilter : 'all';

    // 1) Tüm sembollerdeki kapanmış gerçek işlemleri kronolojik havuzda topla
    const pool = [];
    for (const entry of (entries || [])) {
        if (!entry || !entry.backtest || !Array.isArray(entry.backtest.trades)) continue;
        const sym = String(entry.symbol || '').toUpperCase().trim();
        for (const tr of entry.backtest.trades) {
            if (!tr || tr.outcome === 'OPEN') continue;
            if (dirFilter !== 'all' && tr.dir !== dirFilter) continue;
            const entryTime = toEpochSec(tr.time);
            if (!entryTime) continue;
            const rawExit = exitMode === 'runner'
                ? toEpochSec(tr.runnerExitTime || tr.exitTime || tr.time)
                : toEpochSec(tr.exitTime || tr.time);
            const exitTime = Math.max(entryTime + 60, rawExit);
            const pnlR = exitMode === 'runner'
                ? (Number.isFinite(Number(tr.runnerR)) ? Number(tr.runnerR) : Number(tr.rVal) || 0)
                : (Number(tr.rVal) || 0);
            pool.push({
                symbol: sym,
                entryTime,
                exitTime,
                dir: tr.dir || 'bull',
                name: tr.name || 'Formasyon',
                conceptKey: tr.conceptKey || 'unknown',
                quality: Number(tr.quality) || 0,
                outcome: tr.outcome,
                pnlR: Number(pnlR.toFixed(2))
            });
        }
    }

    // Kronolojik sıralama (aynı mumda birden fazla sinyal varsa yüksek kalite önce)
    pool.sort((a, b) => (a.entryTime - b.entryTime) || (b.quality - a.quality) || a.symbol.localeCompare(b.symbol));

    // 2) Eşzamanlı pozisyon sınırı ve aynı sembol çakışma kalkanı ile portföy yürütümü
    const taken = [];
    const active = []; // { symbol, exitTime, pnlR }
    let skippedByCapacity = 0;
    let skippedBySameSymbol = 0;

    let equity = initialCapital;
    let peakEquity = initialCapital;
    let maxDrawdownPct = 0;
    let cumR = 0;
    let peakR = 0;
    let maxDrawdownR = 0;
    const riskFrac = riskPct / 100;

    const curve = [];
    if (pool.length > 0) {
        curve.push({ time: pool[0].entryTime, equity: initialCapital, cumR: 0, ddPct: 0 });
    }

    const settleClosedUpTo = (cutoffTime) => {
        active.sort((a, b) => a.exitTime - b.exitTime);
        while (active.length > 0 && active[0].exitTime <= cutoffTime) {
            const done = active.shift();
            equity = Math.max(1, equity * (1 + riskFrac * done.pnlR));
            if (equity > peakEquity) peakEquity = equity;
            const ddPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
            if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

            cumR += done.pnlR;
            if (cumR > peakR) peakR = cumR;
            const ddR = peakR - cumR;
            if (ddR > maxDrawdownR) maxDrawdownR = ddR;

            curve.push({
                time: done.exitTime,
                equity: Number(equity.toFixed(2)),
                cumR: Number(cumR.toFixed(2)),
                ddPct: Number(ddPct.toFixed(2))
            });
        }
    };

    for (const tr of pool) {
        settleClosedUpTo(tr.entryTime);
        if (active.some(p => p.symbol === tr.symbol)) {
            skippedBySameSymbol++;
            continue;
        }
        if (maxConcurrent > 0 && active.length >= maxConcurrent) {
            skippedByCapacity++;
            continue;
        }
        active.push({ symbol: tr.symbol, exitTime: tr.exitTime, pnlR: tr.pnlR });
        taken.push(tr);
    }
    settleClosedUpTo(Number.MAX_SAFE_INTEGER);

    // 3) Genel portföy özet metrikleri
    const overall = computeSegmentStats(taken, riskPct);
    const finalEquity = Number(equity.toFixed(2));
    const totalReturnPct = Number((((finalEquity - initialCapital) / initialCapital) * 100).toFixed(1));
    const calmar = maxDrawdownPct > 0.1
        ? Number((totalReturnPct / maxDrawdownPct).toFixed(2))
        : (totalReturnPct > 0 ? 9.99 : 0);

    // 4) Walk-Forward (İlk %50 Gözlem vs Son %50 İleri Test / Out-of-Sample)
    const splitIdx = Math.floor(taken.length / 2);
    const isTrades = taken.slice(0, splitIdx);
    const oosTrades = taken.slice(splitIdx);
    const inSample = computeSegmentStats(isTrades, riskPct);
    const outOfSample = computeSegmentStats(oosTrades, riskPct);

    let stability;
    if (taken.length < 16 || oosTrades.length < 8) {
        stability = {
            code: 'low_sample',
            label: 'ℹ️ Yetersiz Örneklem',
            tone: 'amber',
            reason: `Sağlam Walk-Forward kıyaslaması için en az 16 portföy işlemi gerekir (şu an ${taken.length}).`
        };
    } else if (outOfSample.profitFactor >= 1.25 && outOfSample.netR > 0) {
        stability = {
            code: 'robust',
            label: '✅ Tutarlı (İleri Test Onaylı)',
            tone: 'emerald',
            reason: `Son %50 ileri testte PF ${outOfSample.profitFactor.toFixed(2)} ve ${outOfSample.netR >= 0 ? '+' : ''}${outOfSample.netR.toFixed(1)}R ile avantajını korudu.`
        };
    } else if (outOfSample.profitFactor >= 1.0 && outOfSample.netR >= 0) {
        stability = {
            code: 'regime_sensitive',
            label: '⚠️ Rejim Hassasiyeti',
            tone: 'amber',
            reason: `Son %50 ileri test pozitif ama zayıflamış (PF ${outOfSample.profitFactor.toFixed(2)}). Sıkı filtre (80+ / taze kırılım) önerilir.`
        };
    } else {
        stability = {
            code: 'weak_oos',
            label: '❌ İleri Testte Zayıf',
            tone: 'rose',
            reason: `Son %50 ileri test negatif (${outOfSample.netR.toFixed(1)}R, PF ${outOfSample.profitFactor.toFixed(2)}). Bu evren/zaman dilimi mevcut rejimde zorlanıyor.`
        };
    }

    // 5) Yıllık kırılım (giriş tarihine göre takvim yılı bazlı)
    const byYearMap = new Map();
    for (const tr of taken) {
        const y = getYearUtc(tr.entryTime);
        if (!y) continue;
        if (!byYearMap.has(y)) byYearMap.set(y, []);
        byYearMap.get(y).push(tr);
    }
    const annual = Array.from(byYearMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([year, list]) => ({
            year,
            ...computeSegmentStats(list, riskPct)
        }));

    return {
        config: { initialCapital, riskPct, maxConcurrent, exitMode, dirFilter },
        totalPoolTrades: pool.length,
        takenTrades: taken.length,
        skippedByCapacity,
        skippedBySameSymbol,
        finalEquity,
        totalReturnPct,
        maxDrawdownPct: Number(maxDrawdownPct.toFixed(1)),
        maxDrawdownR: Number(maxDrawdownR.toFixed(2)),
        calmar,
        winRate: overall.winRate,
        profitFactor: overall.profitFactor,
        netR: overall.netR,
        expectancyR: overall.expectancyR,
        maxConsecLoss: overall.maxConsecLoss,
        startDate: overall.startDate,
        endDate: overall.endDate,
        curve,
        walkForward: {
            inSample,
            outOfSample,
            stability
        },
        annual
    };
}

/**
 * Portföy bileşik bakiye eğrisini koyu temalı, duyarlı inline SVG olarak üretir.
 */
export function buildPortfolioSvgChart(curve = [], initialCapital = 10000) {
    if (!Array.isArray(curve) || curve.length < 2) {
        return '<div class="text-[11px] text-slate-500 text-center py-4">Bakiye eğrisi için en az 2 kapanmış işlem gerekir.</div>';
    }
    const W = 560;
    const H = 128;
    const padL = 8;
    const padR = 8;
    const padT = 12;
    const padB = 18;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const vals = curve.map(p => p.equity);
    const minVal = Math.min(initialCapital, ...vals);
    const maxVal = Math.max(initialCapital, ...vals);
    const span = Math.max(1, maxVal - minVal);

    const xAt = (i) => padL + (i / (curve.length - 1)) * plotW;
    const yAt = (v) => padT + (1 - (v - minVal) / span) * plotH;

    const pts = curve.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.equity).toFixed(1)}`).join(' ');
    const baseY = yAt(initialCapital).toFixed(1);
    const lastEq = curve[curve.length - 1].equity;
    const isUp = lastEq >= initialCapital;
    const strokeCol = isUp ? '#34d399' : '#fb7185';
    const fillCol = isUp ? 'rgba(52, 211, 153, 0.16)' : 'rgba(251, 113, 133, 0.16)';
    const areaPts = `${padL.toFixed(1)},${(padT + plotH).toFixed(1)} ${pts} ${(padL + plotW).toFixed(1)},${(padT + plotH).toFixed(1)}`;
    const startLbl = fmtDateYmd(curve[0].time);
    const endLbl = fmtDateYmd(curve[curve.length - 1].time);

    return `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-[120px] sm:h-[132px] block" preserveAspectRatio="none" role="img" aria-label="Portföy Bileşik Bakiye Eğrisi">
            <line x1="${padL}" y1="${baseY}" x2="${padL + plotW}" y2="${baseY}" stroke="#475569" stroke-width="1" stroke-dasharray="4 3" />
            <polygon points="${areaPts}" fill="${fillCol}" />
            <polyline points="${pts}" fill="none" stroke="${strokeCol}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
            <text x="${padL + 2}" y="${H - 4}" fill="#64748b" font-size="9.5" font-family="ui-monospace,monospace">${startLbl}</text>
            <text x="${padL + plotW - 2}" y="${H - 4}" text-anchor="end" fill="#64748b" font-size="9.5" font-family="ui-monospace,monospace">${endLbl}</text>
        </svg>`;
}

/**
 * Gerçek veri Portföy + Walk-Forward + Yıllık Kırılım raporunu kopyalanabilir Markdown olarak üretir.
 */
export function formatPortfolioReportMarkdown(sim, meta = {}) {
    if (!sim || !sim.takenTrades) return 'Henüz yeterli kapanmış portföy işlemi yok.';
    const uLabel = meta.universeLabel || 'Seçili Evren';
    const tf = String(meta.timeframe || '1d').toUpperCase();
    const exitLbl = sim.config.exitMode === 'runner'
        ? 'Supertrend (10,3) Koşucu (%20 TP1 / %80 Takip)'
        : 'Sabit TP2';
    const capLbl = sim.config.maxConcurrent > 0 ? `Maks. ${sim.config.maxConcurrent} eşzamanlı` : 'Sınırsız';
    const pfTxt = v => (v >= 9.99 ? '9.99+' : Number(v || 0).toFixed(2));
    const sgn = v => `${v >= 0 ? '+' : ''}${Number(v || 0).toFixed(1)}`;

    const lines = [
        `## 📊 Gerçek Veri Portföy & Walk-Forward Raporu`,
        `- **Evren / Periyot:** ${uLabel} (${tf}) | **Tarih:** ${sim.startDate} → ${sim.endDate}`,
        `- **Ayarlar:** ${exitLbl} | Risk: %${sim.config.riskPct}/işlem | Kapasite: ${capLbl}`,
        `- **Portföy Özeti:** ${sim.takenTrades} işlem alındı (${sim.skippedByCapacity} kapasite dolu, ${sim.skippedBySameSymbol} aynı sembol atlandı)`,
        `- **Sonuç:** Başlangıç ${sim.config.initialCapital.toLocaleString('en-US')} → **${sim.finalEquity.toLocaleString('en-US')} (${sgn(sim.totalReturnPct)}%)** | **PF ${pfTxt(sim.profitFactor)}** | İsabet **%${sim.winRate}** | Net **${sgn(sim.netR)}R** | Maks. DD **-%${sim.maxDrawdownPct}** (-${sim.maxDrawdownR}R) | Calmar **${sim.calmar}** | Maks. Seri **${sim.maxConsecLoss}**`,
        ``,
        `### 🔬 Walk-Forward Doğrulaması (${sim.walkForward.stability.label})`,
        `| Dönem | Tarih | İşlem | İsabet | PF | Net R | Getiri | Maks DD |`,
        `|---|---|---:|---:|---:|---:|---:|---:|`,
        `| İlk %50 (Gözlem) | ${sim.walkForward.inSample.startDate} → ${sim.walkForward.inSample.endDate} | ${sim.walkForward.inSample.closed} | %${sim.walkForward.inSample.winRate} | ${pfTxt(sim.walkForward.inSample.profitFactor)} | ${sgn(sim.walkForward.inSample.netR)}R | ${sgn(sim.walkForward.inSample.returnPct)}% | -%${sim.walkForward.inSample.maxDrawdownPct} |`,
        `| Son %50 (İleri Test) | ${sim.walkForward.outOfSample.startDate} → ${sim.walkForward.outOfSample.endDate} | ${sim.walkForward.outOfSample.closed} | %${sim.walkForward.outOfSample.winRate} | ${pfTxt(sim.walkForward.outOfSample.profitFactor)} | ${sgn(sim.walkForward.outOfSample.netR)}R | ${sgn(sim.walkForward.outOfSample.returnPct)}% | -%${sim.walkForward.outOfSample.maxDrawdownPct} |`
    ];

    if (sim.annual && sim.annual.length) {
        lines.push('', `### 📅 Yıllık Performans Kırılımı`, `| Yıl | İşlem | İsabet | PF | Net R | Getiri | Maks DD |`, `|---|---:|---:|---:|---:|---:|---:|`);
        for (const yr of sim.annual) {
            lines.push(`| ${yr.year} | ${yr.closed} | %${yr.winRate} | ${pfTxt(yr.profitFactor)} | ${sgn(yr.netR)}R | ${sgn(yr.returnPct)}% | -%${yr.maxDrawdownPct} |`);
        }
    }

    return lines.join('\n');
}
