// =====================================================================
// AŞAMA 1 — RADAR PORTFÖY AJANI (ÇOK ADIMLI ARAŞTIRMA & KARAR MOTORU)
// =====================================================================
// Mevcut matematik motorunun üstünde çalışan 4 adımlı portföy araştırma ajanı:
// 1) Aday Seçimi & Ön Denetim (Çifte Onay öncelikli en güçlü 5 kurulum)
// 2) Canlı Haber, Bilanço Takvimi, Makro & Piyasa Havası Araştırması
// 3) Korelasyon / Yoğunlaşma & Kasa Riski Bütçelemesi
// 4) Yapay Zeka Portföy Yöneticisi Çapraz Kıyaslama & Final Karar Raporu
//    (API anahtarı yoksa deterministik ön-rapor + harici sohbete kopyalama yedeği)

import {
    isCrypto,
    fetchWorkerNewsCached,
    fetchCryptoNewsCached,
    fetchCryptoFearGreedCached,
    fetchBinanceFundingCached,
    fetchMacroSnapshotCached
} from './dataService.js?v=20261209a1';
import { classifyAsset, scoreHeadline } from './impactEngine.js?v=20261209a1';
import {
    resolveStockSectorEtf,
    getSectorEtfMeta,
    getStockSectorBadgeInfo
} from './sectorRotation.js?v=20261209a1';
import {
    isRadarItemActionable,
    isRadarItemDoubleConfirmed,
    calcRadarSmartPriority
} from './radarUniverses.js?v=20261209a1';
import { getAiAuthBodyFields } from './aiAuth.js?v=20261209a1';

export const AGENT_MACRO_SPECS = [
    { key: 'vix', symbol: '^VIX', label: 'VIX (Korku Endeksi)' },
    { key: 'dxy', symbol: 'DX-Y.NYB', label: 'DXY (Dolar Endeksi)' },
    { key: 'spy', symbol: 'SPY', label: 'S&P 500 (SPY)' },
    { key: 'qqq', symbol: 'QQQ', label: 'Nasdaq-100 (QQQ)' },
    { key: 'tnx', symbol: '^TNX', label: 'ABD 10Y Tahvil Faizi' },
    { key: 'gold', symbol: 'GC=F', label: 'Altın (Ons)' }
];

const RISK_PATTERNS = {
    earnings: /\b(earnings|eps|guidance|quarterly|quarter results|revenue beat|revenue miss|bilanço|bilanco|finansal sonuç|finansal sonuc|çeyrek|ceyrek|kâr açıkladı|kar acikladi|temettü|temettu)\b/i,
    macro: /\b(fed|fomc|powell|cpi|inflation|payroll|interest rate|tcmb|faiz karar|enflasyon|tarım dışı|tarim disi|recession|resesyon|tariff|gümrük)\b/i
};

function fmtPriceCompact(v) {
    if (!Number.isFinite(v)) return '-';
    const a = Math.abs(v);
    if (a >= 100) return v.toFixed(2);
    if (a >= 1) return v.toFixed(3);
    return v.toFixed(5);
}

/**
 * Adım 1: Ajanın derin inceleyeceği en güçlü adayları seçer (maksimum 5).
 * Öncelik sırası: Çifte Onaylı -> 70+ Taze İşleme Hazır -> 58+ Kırılım Eşiğinde -> Diğer geçerli kurulumlar.
 * Aynı katman içinde doygun skor yerine kanıtlanmış Akıllı Öncelik (R:R + TP1−SL Avantajı) kullanılır.
 */
export function selectAgentCandidates(items = [], { maxCandidates = 5 } = {}) {
    const valid = (Array.isArray(items) ? items : []).filter(x => x && !x.error && x.pat);
    if (!valid.length) return [];

    // 4.600 piyasa kalibrasyonu: Çifte Onay (PF 2.43) > 80+ Elit/Güçlü (PF 1.90+) > 70-79 Sınır (PF 0.98) > 58+ Eşik
    const rankTier = item => {
        if (isRadarItemDoubleConfirmed(item)) return 5;
        if (isRadarItemActionable(item) && Number(item.totalScore) >= 80) return 4;
        if (isRadarItemActionable(item) && Number(item.totalScore) >= 70) return 3;
        if (isRadarItemActionable(item) && Number(item.totalScore) >= 58) return 2;
        return 1;
    };
    const freshnessBoost = item => (Number.isFinite(item.breakoutAge) && item.breakoutAge <= 1 ? 4 : 0);

    const sorted = [...valid].sort((a, b) => {
        const ta = rankTier(a);
        const tb = rankTier(b);
        if (tb !== ta) return tb - ta;
        const pa = calcRadarSmartPriority(a) + freshnessBoost(a);
        const pb = calcRadarSmartPriority(b) + freshnessBoost(b);
        if (pb !== pa) return pb - pa;
        if ((b.totalScore || 0) !== (a.totalScore || 0)) return (b.totalScore || 0) - (a.totalScore || 0);
        const rrA = (a.plan && Number.isFinite(a.plan.rr2)) ? a.plan.rr2 : -1;
        const rrB = (b.plan && Number.isFinite(b.plan.rr2)) ? b.plan.rr2 : -1;
        return rrB - rrA;
    });

    return sorted.slice(0, Math.max(1, maxCandidates));
}

/**
 * Haber başlıkları ve yaklaşan bilanço bilgisini tarayarak olay/tuzak risklerini etiketler.
 */
export function scanHeadlineRisks(headlines = [], earningsDaysAway = null) {
    const list = Array.isArray(headlines) ? headlines : [];
    const flags = [];
    let earningsMentioned = false;
    let macroMentioned = false;
    let negativeCount = 0;
    let positiveCount = 0;

    if (Number.isFinite(earningsDaysAway) && earningsDaysAway >= 0) {
        if (earningsDaysAway <= 4) {
            flags.push({
                level: 'high',
                code: 'earnings_imminent',
                label: `Bilançoya ${earningsDaysAway === 0 ? 'BUGÜN' : `${earningsDaysAway} gün`} kaldı (Yüksek gap riski)`
            });
        } else if (earningsDaysAway <= 7) {
            flags.push({
                level: 'med',
                code: 'earnings_soon',
                label: `Bilançoya ${earningsDaysAway} gün kaldı`
            });
        }
    }

    for (const h of list) {
        const itemObj = (h && typeof h === 'object') ? h : { title: String(h || '') };
        const title = String(itemObj.title || '').trim();
        if (!title) continue;
        if (RISK_PATTERNS.earnings.test(title)) earningsMentioned = true;
        if (RISK_PATTERNS.macro.test(title)) macroMentioned = true;
        const scored = scoreHeadline(itemObj, 'bull');
        if (scored.assetRaw < 0) negativeCount++;
        else if (scored.assetRaw > 0) positiveCount++;
    }

    if (earningsMentioned && !flags.some(f => f.code.startsWith('earnings_'))) {
        flags.push({ level: 'med', code: 'earnings_news', label: 'Haberlerde bilanço/sonuç gündemi var' });
    }
    if (negativeCount > 0) {
        flags.push({
            level: 'high',
            code: 'negative_event',
            label: `${negativeCount} adet olumsuz olay/risk başlığı (dava/not indirimi/bedelli vb.)`
        });
    }
    if (macroMentioned) {
        flags.push({ level: 'low', code: 'macro_news', label: 'Makro/faiz gündemi başlıkları' });
    }
    if (positiveCount > 0) {
        flags.push({
            level: 'positive',
            code: 'positive_catalyst',
            label: `${positiveCount} adet pozitif katalizör haberi (anlaşma/hedef/geri alım vb.)`
        });
    }

    const highRiskCount = flags.filter(f => f.level === 'high').length;
    return {
        flags,
        highRiskCount,
        negativeCount,
        positiveCount,
        earningsDaysAway: Number.isFinite(earningsDaysAway) ? earningsDaysAway : null
    };
}

/**
 * Seçili adaylar arasında piyasa/sektör yoğunlaşmasını ve kasa risk bütçesini analiz eder.
 */
export function analyzeRadarConcentration(candidates = [], { riskEquity = 10000, riskPct = 1 } = {}) {
    const list = Array.isArray(candidates) ? candidates : [];
    const equity = Number.isFinite(riskEquity) && riskEquity > 0 ? riskEquity : 10000;
    const pct = Number.isFinite(riskPct) && riskPct > 0 ? riskPct : 1;
    const oneR = Number(((equity * pct) / 100).toFixed(2));

    const bucketCounts = {};
    const dirCounts = { bull: 0, bear: 0, neutral: 0 };
    const candidateSpecs = [];

    for (const item of list) {
        const secEtf = resolveStockSectorEtf(item.symbol, item.symbolInfo && item.symbolInfo.sector);
        const secMeta = secEtf ? getSectorEtfMeta(secEtf) : null;
        const spec = classifyAsset(item.symbol);
        const bucket = secEtf
            ? `${secEtf}${secMeta ? ` (${secMeta.name})` : ''}`
            : ((spec && spec.labelTr) || 'Genel');
        bucketCounts[bucket] = (bucketCounts[bucket] || 0) + 1;
        if (item.dir === 'bull') dirCounts.bull++;
        else if (item.dir === 'bear') dirCounts.bear++;
        else dirCounts.neutral++;
        candidateSpecs.push({ symbol: item.symbol, bucket, dir: item.dir || 'neutral' });
    }

    const warnings = [];
    let dominantBucket = null;
    let dominantCount = 0;
    for (const [b, cnt] of Object.entries(bucketCounts)) {
        if (cnt > dominantCount) {
            dominantBucket = b;
            dominantCount = cnt;
        }
    }

    if (list.length >= 3 && dominantCount >= Math.ceil(list.length * 0.6)) {
        warnings.push(`Yoğunlaşma uyarısı: ${list.length} adayın ${dominantCount} tanesi "${dominantBucket}" grubunda — hepsine aynı anda girmek korelasyon riskini katlar; en temiz 1–2 tanesini seçin.`);
    }
    if (list.length >= 3 && (dirCounts.bull === list.length || dirCounts.bear === list.length)) {
        const dirWord = dirCounts.bull === list.length ? 'LONG (yükseliş)' : 'SHORT (düşüş)';
        warnings.push(`Tek yön uyarısı: Tüm adaylar ${dirWord} yönünde — piyasa ters dönerse eşzamanlı stop riski oluşur; toplam açık riski 2R (%${(pct * 2).toFixed(1)}) ile sınırlayın.`);
    }

    const recommendedMaxConcurrent = list.length >= 2 && dominantCount >= 3 ? 2 : Math.min(3, Math.max(1, list.length));
    const maxTotalRiskAmount = Number((oneR * recommendedMaxConcurrent).toFixed(2));
    const maxTotalRiskPct = Number((pct * recommendedMaxConcurrent).toFixed(2));

    return {
        equity,
        riskPct: pct,
        oneR,
        bucketCounts,
        dirCounts,
        dominantBucket,
        dominantCount,
        recommendedMaxConcurrent,
        maxTotalRiskAmount,
        maxTotalRiskPct,
        warnings,
        candidateSpecs
    };
}

/**
 * Yapay zeka portföy yöneticisine gönderilecek sistem ve kullanıcı metinlerini oluşturur.
 */
export function buildRadarAgentPrompts({
    candidates = [],
    intelMap = {},
    macroSnapshot = {},
    fearGreed = null,
    pulse = null,
    concentration = null,
    sectorReport = null,
    universeLabel = 'Piyasa Radarı',
    timeframe = '1D',
    riskEquity = 10000,
    riskPct = 1
} = {}) {
    const systemPrompt = [
        'Sen disiplinli, risk odaklı bir kurumsal Portföy Araştırma Ajanısın.',
        'Görevin: Sinyal Radarından süzülen en güçlü adayları teknik yapı, kırılım tazeliği, üst vade (MTF) uyumu, Stop-Loss güvenliği, Tahmin Motoru olasılıkları, sektör liderliği, opsiyon/hisse uygunluğu, güncel haberler/bilanço riskleri ve portföy korelasyonu açısından çapraz sorgulayıp yatırımcıya net bir öncelik sırası çıkarmaktır.',
        'KARAR VE RİSK İLKELERİ:',
        '- Asla hayali veri uydurma; yalnızca sağlanan güncel rakamlara, sektör/opsiyon özetine ve haber başlıklarına dayan.',
        '- ÖNCELİK HİYERARŞİSİ: (1) 🎯 Çifte Onaylı (yüksek teknik + bağımsız tahmin uyumu) → (2) 80–100 puan + MTF uyumlu + taze kırılım (0–1 bar) → (3) 70–79 sınır bandı.',
        '- 70–79 SINIR DİSİPLİNİ: Bu banttaki adaylara YALNIZCA taze kırılım (0–1 bar) + temiz haber/bilanço + güçlü R:R varsa "0.65R (Temkinli)" ile GİR de; gecikmiş (2+ bar) veya kusurluysa BEKLE / PAS GEÇ ver.',
        '- TAZELİK: İlk 0–1 bardaki taze kırılımlar gecikmiş kırılımlara göre daha temiz risk/ödül sunar — taze kırılımları üst sıraya al.',
        '- RİSK ÖLÇEKLEME: Çifte Onaylı veya 80+ MTF uyumlu temiz kurulumda "1.25R (Elit)", standart 80+ kurulumda "1.0R (Standart)", üst vade ters (-18) veya sınır 70–79 kurulumda "0.65R (Temkinli)" öner.',
        '- KIRMIZI ÇİZGİLER: Bilançoya 0–4 gün kalan, olumsuz hukuki/bedelli haberi olan, ters dönüş mumu veya Yüksek Stop Riski (Monte Carlo simülasyonu) taşıyan adaylara kesinlikle PAS GEÇ (0R) ver.',
        '- ÇIKIŞ STRATEJİSİ: Hisse uygulama notunda TP1\'de %20 kâr alıp stopu başabaşa çekme ve kalan %80\'i Supertrend (10, 3) ile sürme kuralını vurgula; opsiyon planı varsa TP1 %50 + Zaman Stopu / 21 DTE çıkışını dikkate al.',
        '- KORELASYON: Aynı sektör/yöndeki adayların hepsine birden girme; en temiz 1–2 tanesini seç ve toplam açık portföy riskini disiplinli sınırda tut.',
        '- Tamamen sade, anlaşılır Türkçe kullan (yazılım/kod terimi kullanma).',
        '- YANITINI YALNIZCA AŞAĞIDAKİ GEÇERLİ JSON FORMATINDA VER (başında veya sonunda açıklama/kod bloğu olmasın):',
        '{',
        '  "marketVerdict": "Tek cümlelik genel piyasa ve risk tavrı",',
        '  "summary": "2-3 cümlelik net yönetici özeti",',
        '  "topPick": {',
        '    "symbol": "EN_IYI_SEMBOL",',
        '    "action": "ÖNCELİKLİ GİR | RETEST BEKLE | İZLE",',
        '    "conviction": "Yüksek | Orta | Düşük",',
        '    "why": "Neden 1 numara seçildiği (2 net cümle)",',
        '    "entryNote": "Giriş/tetik, stop-loss ve TP1 (%20) + kalan %80 Supertrend (10, 3) takip stratejisi",',
        '    "riskNote": "Bu işlemde izlenmesi gereken ana risk"',
        '  },',
        '  "rankings": [',
        '    {',
        '      "symbol": "SEMBOL",',
        '      "rank": 1,',
        '      "verdict": "GİR | BEKLE | PAS GEÇ",',
        '      "allocation": "1.25R (Elit) | 1.0R (Standart) | 0.65R (Temkinli) | 0R (Pas)",',
        '      "reason": "Kısa ve net gerekçe",',
        '      "trapOrRisk": "Gizli tuzak, haber/bilanço veya teknik risk"',
        '    }',
        '  ],',
        '  "portfolioRule": "Kasa, eşzamanlı işlem sayısı ve korelasyon kuralı",',
        '  "avoidWarnings": ["En kritik 2-4 tuzak / haber / bilanço uyarısı"]',
        '}'
    ].join('\n');

    const lines = [
        `PİYASA EVRENİ: ${universeLabel} | ZAMAN DİLİMİ: ${String(timeframe).toUpperCase()}`,
        `KASA: ${riskEquity} | İŞLEM BAŞI RİSK (1R): %${riskPct} (${concentration ? concentration.oneR : '-'})`
    ];

    if (pulse && pulse.scanned > 0) {
        lines.push(`PİYASA NABZI: ${pulse.scanned} taranan | ${pulse.readyCount} işleme hazır (${pulse.readyLong} LONG / ${pulse.readyShort} SHORT) | ${pulse.doubleConfirmedCount} çifte onaylı | ${pulse.watchlistCount} eşikte | Eğilim: ${pulse.marketTiltLabel}`);
    }

    const macroParts = [];
    for (const k of ['vix', 'dxy', 'spy', 'qqq', 'tnx', 'gold']) {
        const m = macroSnapshot && macroSnapshot[k];
        const mPrice = m && Number.isFinite(m.lastClose) ? m.lastClose : (m && Number.isFinite(m.last) ? m.last : null);
        if (m && mPrice !== null) {
            macroParts.push(`${m.label}: ${fmtPriceCompact(mPrice)} (5g %${Number(m.chg5 || 0).toFixed(1)})`);
        }
    }
    if (fearGreed && Number.isFinite(fearGreed.value)) {
        macroParts.push(`Kripto Korku/Açgözlülük: ${fearGreed.value}/100 (${fearGreed.labelTr || fearGreed.classification || ''})`);
    }
    if (macroParts.length) {
        lines.push(`MAKRO ORTAM: ${macroParts.join(' | ')}`);
    }

    if (concentration && concentration.warnings.length) {
        lines.push(`KORELASYON & KASA UYARILARI: ${concentration.warnings.join(' | ')}`);
    }

    lines.push('\n=== DERİN İNCELEME ADAYLARI ===');
    candidates.forEach((it, idx) => {
        const intel = intelMap[it.symbol] || {};
        const curSym = (it.symbolInfo && (it.symbolInfo.currencySign || it.symbolInfo.currencySymbol)) || '';
        const compName = (it.symbolInfo && it.symbolInfo.name && it.symbolInfo.name !== it.symbol) ? ` (${it.symbolInfo.name})` : '';
        const dirTxt = it.dir === 'bull' ? 'LONG' : it.dir === 'bear' ? 'SHORT' : 'NÖTR';
        const doubleTag = isRadarItemDoubleConfirmed(it) ? ' [ÇİFTE ONAY]' : '';
        const bandTag = Number(it.totalScore) >= 80 ? ' [80+ GÜÇLÜ BANT]' : Number(it.totalScore) >= 70 ? ' [70-79 SINIR BANT]' : '';
        const freshTag = Number.isFinite(it.breakoutAge)
            ? (it.breakoutAge <= 1 ? ` | ⚡ Taze Kırılım (${it.breakoutAge} mum)` : ` | Gecikmiş Kırılım (${it.breakoutAge} mum)`)
            : '';
        const mtfTag = Number(it.mtfMod) > 0 ? ' | MTF Uyumlu (+12)' : Number(it.mtfMod) < 0 ? ' | ⚠ MTF Ters (-18, 0.65R freni)' : '';

        lines.push(`\n${idx + 1}) ${it.symbol}${compName} — ${dirTxt} | Skor: ${it.totalScore}/100${doubleTag}${bandTag} | Fiyat: ${curSym}${fmtPriceCompact(it.price)}${freshTag}${mtfTag}`);
        lines.push(`   Formasyon: ${it.pat ? it.pat.name : '-'} | Mum: ${it.candle && it.candle.found ? it.candle.name : 'Yok'} | Durum: ${it.statusText || it.statusCode || '-'}`);
        if (it.plan) {
            const slInfo = it.slMeta ? ` (${it.slMeta.anchorLabel}, ${it.slMeta.atrMultiple}×ATR${it.slMeta.roundProtected ? `, ${it.slMeta.roundProtected} korumalı` : ''})` : '';
            lines.push(`   Plan: Giriş ${curSym}${fmtPriceCompact(it.plan.entry)} | Stop ${curSym}${fmtPriceCompact(it.plan.sl)}${slInfo} | TP1 ${curSym}${fmtPriceCompact(it.plan.tp1)} (1:${it.plan.rr1.toFixed(2)}) | TP2 ${curSym}${fmtPriceCompact(it.plan.tp2)} (1:${it.plan.rr2.toFixed(2)})`);
            if (it.plan.trailingRunner && it.plan.trailingRunner.ready) {
                const tr = it.plan.trailingRunner;
                const lockTxt = tr.aboveBreakeven && tr.lockedR > 0 ? ` (+${tr.lockedR}R kilitli)` : ' (Başabaş tabanı)';
                lines.push(`   TP1 (%20) Sonrası Kalan %80 Takip (Supertrend 10, 3): ${curSym}${fmtPriceCompact(tr.activeStop)}${lockTxt}`);
            }
        }
        if (it.forecastGrade) {
            const fDirTxt = it.forecastDir === 'bull' ? `Yükseliş %${it.forecastUpPct}` : it.forecastDir === 'bear' ? `Düşüş %${it.forecastDownPct}` : `Kararsız %${it.forecastUpPct}/%${it.forecastDownPct}`;
            const tpSl = Number.isFinite(it.forecastTp1Pct) ? ` | Önce TP1 %${it.forecastTp1Pct} vs SL %${it.forecastSlPct}` : '';
            const edgeVal = Number.isFinite(it.forecastTp1Pct) && Number.isFinite(it.forecastSlPct) ? (it.forecastTp1Pct - it.forecastSlPct) : null;
            const edgeTxt = edgeVal !== null ? ` (Avantaj: ${edgeVal >= 0 ? '+' : ''}${edgeVal}p)` : '';
            lines.push(`   Tahmin (${it.forecastHorizon || 10}m): Derece ${it.forecastGrade} (${fDirTxt})${tpSl}${edgeTxt} | Asimetri: ${it.forecastAsymmetry || '-'}x | İptal: ${curSym}${fmtPriceCompact(it.forecastInvalidation)}`);
        }
        const riskTags = [];
        if (it.retestConfirmed) riskTags.push('Retest Onaylı');
        if (it.isStrongBreakoutClose) riskTags.push('Güçlü Hacimli Kırılım');
        if (it.mcStopRiskHigh) riskTags.push('UYARI: Yüksek Stop Riski (Simülasyon)');
        if (it.isExhaustionBreakout) riskTags.push('UYARI: Tükeniş Kırılımı');
        if (it.postBreakoutWarning && it.postBreakoutWarning.name) riskTags.push(`UYARI: Ters Mum (${it.postBreakoutWarning.name})`);
        if (Array.isArray(it.capReasons) && it.capReasons.length) riskTags.push(`Güvenlik Tavanı: ${it.capReasons.join(', ')}`);
        if (riskTags.length) lines.push(`   Teknik Sinyaller: ${riskTags.join(' • ')}`);

        const secBadge = it.sectorBadge
            || (sectorReport ? getStockSectorBadgeInfo(it.symbol, sectorReport, it.symbolInfo && it.symbolInfo.sector, it.dir) : null);
        if (secBadge && (secBadge.fullBadge || secBadge.shortBadge)) {
            lines.push(`   Sektör: ${secBadge.fullBadge || secBadge.shortBadge}`);
        }
        const opt = it.optionsPlan || null;
        if (opt && opt.strategy) {
            lines.push(`   Opsiyon Özeti: ${opt.strategy} | ${opt.dteLabel || '-'} | ${opt.pricingLabel || '-'}`);
        }

        const fundPct = Number.isFinite(intel.fundingRatePct)
            ? intel.fundingRatePct
            : (Number.isFinite(intel.fundingRate) ? intel.fundingRate * 100 : null);
        if (fundPct !== null) {
            lines.push(`   Vadeli Fonlama Oranı: ${fundPct >= 0 ? '+' : ''}${fundPct.toFixed(4)}%`);
        }
        if (intel.riskScan && intel.riskScan.flags.length) {
            lines.push(`   Olay/Haber Risk Tarama: ${intel.riskScan.flags.map(f => f.label).join(' | ')}`);
        }
        if (Array.isArray(intel.headlines) && intel.headlines.length) {
            const topHeads = intel.headlines.slice(0, 3).map(h => `"${h.title}"`).join(' ; ');
            lines.push(`   Güncel Başlıklar: ${topHeads}`);
        } else {
            lines.push('   Güncel Başlıklar: Yeni özel başlık bulunamadı.');
        }
    });

    return { systemPrompt, userPrompt: lines.join('\n') };
}

/**
 * Ajanın topladığı tüm canlı haber/bilanço/korelasyon araştırmasını harici sohbete (Gemini/ChatGPT/Claude)
 * yapıştırılacak zengin Türkçe brifing metnine dönüştürür.
 */
export function buildRadarAgentChatExportText(params) {
    const { userPrompt } = buildRadarAgentPrompts(params);
    return [
        'Sen disiplinli ve risk odaklı bir Portföy Araştırma Ajanısın.',
        'Aşağıdaki canlı tarama, Tahmin Motoru, Stop-Loss v2, korelasyon ve güncel haber/bilanço verilerini incele:',
        '1) En temiz 1 numaralı fırsatı seç ve nedenini net anlat.',
        '2) Her aday için GİR / BEKLE / PAS GEÇ kararı ve kasa risk dağılımı ver.',
        '3) Bilanço, olumsuz haber veya aynı sektör yoğunlaşması nedeniyle gizli tuzakları açıkça belirt.',
        '',
        userPrompt
    ].join('\n');
}

function normalizeAgentVerdict(val) {
    const up = String(val || '').toUpperCase().trim();
    if (up.includes('PAS') || up.includes('UZAK') || up.includes('GİRME') || up.includes('GIRME') || up.includes('SKIP')) return 'PAS GEÇ';
    if (up.includes('BEKLE') || up.includes('İZLE') || up.includes('IZLE') || up.includes('WAIT')) return 'BEKLE';
    if (up.includes('GİR') || up.includes('GIR') || up.includes('ALIM') || up.includes('ENTER')) return 'GİR';
    return 'BEKLE';
}

function normalizeConviction(val) {
    const up = String(val || '').toUpperCase().trim();
    if (up.includes('YÜKSEK') || up.includes('YUKSEK') || up.includes('HIGH')) return 'Yüksek';
    if (up.includes('DÜŞÜK') || up.includes('DUSUK') || up.includes('LOW')) return 'Düşük';
    return 'Orta';
}

/**
 * Yapay zeka ajanından dönen JSON yanıtını güvenli şekilde standart nesneye çevirir.
 */
export function parseRadarAgentPayload(rawText, candidates = []) {
    const text = String(rawText || '').trim();
    if (!text) return null;

    let candidateStr = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const first = candidateStr.indexOf('{');
    const last = candidateStr.lastIndexOf('}');
    if (first >= 0 && last > first) {
        candidateStr = candidateStr.slice(first, last + 1);
    }

    try {
        const obj = JSON.parse(candidateStr);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            const rawRankings = Array.isArray(obj.rankings) ? obj.rankings : [];
            const rankings = rawRankings
                .filter(r => r && r.symbol)
                .map((r, i) => ({
                    symbol: String(r.symbol).toUpperCase().trim(),
                    rank: Number.isFinite(Number(r.rank)) ? Number(r.rank) : (i + 1),
                    verdict: normalizeAgentVerdict(r.verdict),
                    allocation: String(r.allocation || '').trim() || (normalizeAgentVerdict(r.verdict) === 'GİR' ? '1R' : '0R'),
                    reason: String(r.reason || '').trim(),
                    trapOrRisk: String(r.trapOrRisk || '').trim()
                }))
                .sort((a, b) => a.rank - b.rank);

            const tp = obj.topPick && typeof obj.topPick === 'object' ? obj.topPick : null;
            const fallbackSym = candidates[0] ? candidates[0].symbol : '';
            const topPick = tp && tp.symbol ? {
                symbol: String(tp.symbol).toUpperCase().trim(),
                action: String(tp.action || 'RETEST BEKLE').trim(),
                conviction: normalizeConviction(tp.conviction),
                why: String(tp.why || '').trim(),
                entryNote: String(tp.entryNote || '').trim(),
                riskNote: String(tp.riskNote || '').trim()
            } : (fallbackSym ? {
                symbol: fallbackSym,
                action: 'İZLE',
                conviction: 'Orta',
                why: String(obj.summary || '').trim(),
                entryNote: '',
                riskNote: ''
            } : null);

            const avoidWarnings = Array.isArray(obj.avoidWarnings)
                ? obj.avoidWarnings.map(x => String(x || '').replace(/^[-•*]\s*/, '').trim()).filter(Boolean).slice(0, 5)
                : [];

            return {
                mode: 'ai',
                marketVerdict: String(obj.marketVerdict || 'Seçici ve disiplinli ilerleyin').trim(),
                summary: String(obj.summary || '').trim(),
                topPick,
                rankings,
                portfolioRule: String(obj.portfolioRule || '').trim(),
                avoidWarnings
            };
        }
    } catch (e) {}

    return {
        mode: 'ai',
        marketVerdict: 'Yapay Zeka Portföy Değerlendirmesi',
        summary: text.replace(/```[\s\S]*?```/g, '').trim().slice(0, 700),
        topPick: candidates[0] ? {
            symbol: candidates[0].symbol,
            action: 'İZLE',
            conviction: 'Orta',
            why: 'Detaylı değerlendirme yukarıdaki özet metinde yer alıyor.',
            entryNote: '',
            riskNote: ''
        } : null,
        rankings: [],
        portfolioRule: '',
        avoidWarnings: []
    };
}

/**
 * Yapay zeka API anahtarı tanımlı değilse veya servis yanıt vermezse,
 * ajanın topladığı tüm teknik + tahmin + haber/bilanço + korelasyon verisinden
 * anında deterministik bir Portföy Ön-Karar Raporu üretir.
 */
export function buildDeterministicFallbackBrief({ candidates = [], intelMap = {}, concentration = null, pulse = null } = {}) {
    const scored = candidates.map(item => {
        const intel = intelMap[item.symbol] || {};
        const riskScan = intel.riskScan || { flags: [], highRiskCount: 0, negativeCount: 0, positiveCount: 0, earningsDaysAway: null };
        const doubleOk = isRadarItemDoubleConfirmed(item);
        const actionable = isRadarItemActionable(item);
        const score = Number(item.totalScore) || 0;
        const mtfMod = Number(item.mtfMod) || 0;
        const mtfBrake = mtfMod < 0;
        const boAge = Number.isFinite(item.breakoutAge) ? item.breakoutAge : null;
        const isFreshBo = boAge !== null && boAge <= 1;
        const isDelayedBo = boAge !== null && boAge >= 2;
        const mcEdge = (Number.isFinite(item.forecastTp1Pct) && Number.isFinite(item.forecastSlPct))
            ? (item.forecastTp1Pct - item.forecastSlPct)
            : null;
        const mcStopRisk = Boolean(item.mcStopRiskHigh || (mcEdge !== null && mcEdge <= -15));

        let agentScore = calcRadarSmartPriority(item);
        if (doubleOk) agentScore += 14;               // 4.600 piyasa: PF 2.43, max 3 ardışık stop
        if (score >= 80) agentScore += 8;             // 4.600 piyasa: 80-100 asıl kâr bandı (PF 1.90+)
        else if (score >= 70 && !doubleOk) agentScore -= 6; // 70-79 tek başına başabaş (PF 0.98)
        if (isFreshBo) agentScore += 5;               // 0-1 bar taze kırılım (~2x verim)
        else if (isDelayedBo) agentScore -= 3;
        if (mtfBrake) agentScore -= 7;                // MTF ters freni
        if (mcStopRisk) agentScore -= 16;
        if (item.postBreakoutWarning) agentScore -= 14;
        if (item.isExhaustionBreakout) agentScore -= 10;
        if (riskScan.earningsDaysAway !== null && riskScan.earningsDaysAway <= 4) agentScore -= 22;
        else if (riskScan.earningsDaysAway !== null && riskScan.earningsDaysAway <= 7) agentScore -= 6;
        if (riskScan.negativeCount > 0) agentScore -= 10 * Math.min(2, riskScan.negativeCount);
        if (riskScan.positiveCount > 0) agentScore += 4;

        let verdict = 'BEKLE';
        let allocation = '0R (Onay Bekle)';
        if (riskScan.earningsDaysAway !== null && riskScan.earningsDaysAway <= 4) {
            verdict = 'PAS GEÇ';
            allocation = '0R (Bilanço Riski)';
        } else if (mcStopRisk || item.postBreakoutWarning || riskScan.highRiskCount >= 2 || !actionable) {
            verdict = 'PAS GEÇ';
            allocation = '0R (Pas)';
        } else if (doubleOk && riskScan.highRiskCount === 0) {
            verdict = 'GİR';
            allocation = mtfBrake ? '0.81R (Temkinli Çifte Onay)' : '1.25R (Elit Çifte Onay)';
        } else if (actionable && score >= 80 && riskScan.highRiskCount === 0) {
            verdict = 'GİR';
            allocation = mtfBrake ? '0.65R (MTF Ters Freni)' : (mtfMod > 0 ? '1.25R (Elit 80+)' : '1.0R (Standart)');
        } else if (actionable && score >= 70 && riskScan.highRiskCount === 0) {
            // 70-79 sınır bandı: sadece taze (0-1 bar) + MTF ters değil + R:R>=2.0 ise temkinli 0.65R GİR
            const cleanBorderline = !isDelayedBo && !mtfBrake && (!item.plan || item.plan.rr2 >= 2.0) && (mcEdge === null || mcEdge >= 0);
            if (cleanBorderline) {
                verdict = 'GİR';
                allocation = '0.65R (Temkinli 70-79)';
            } else {
                verdict = 'BEKLE';
                allocation = '0R (70-79 Sınır — Teyit Bekle)';
            }
        }

        const reasons = [];
        if (doubleOk) reasons.push(`🎯 Çifte Onay (${score}/100 + Tahmin ${item.forecastGrade})`);
        else reasons.push(`Skor ${score}/100 (${item.pat ? item.pat.name : 'Kurulum'})`);
        if (isFreshBo) reasons.push(`⚡ Taze Kırılım (${boAge}m)`);
        if (item.plan) reasons.push(`R:R 1:${item.plan.rr2.toFixed(1)}`);
        if (mcEdge !== null) reasons.push(`TP1−SL Avantaj ${mcEdge >= 0 ? '+' : ''}${mcEdge}p`);
        else if (Number.isFinite(item.forecastTp1Pct)) reasons.push(`Önce TP1 %${item.forecastTp1Pct}`);
        if (item.retestConfirmed) reasons.push('Retest ✓');

        const traps = [];
        if (riskScan.flags.length) traps.push(...riskScan.flags.filter(f => f.level !== 'positive').map(f => f.label));
        if (mtfBrake) traps.push('Üst vade (MTF) işlem yönüne ters (0.65R freni)');
        if (score >= 70 && score < 80 && !doubleOk) traps.push('70–79 sınır bandı (testte tek başına başabaş — seçici olun)');
        if (isDelayedBo) traps.push(`Gecikmiş kırılım (${boAge} mum önce)`);
        if (mcStopRisk) traps.push('Monte Carlo simülasyonunda Stop olasılığı belirgin yüksek');
        if (item.postBreakoutWarning) traps.push(`Kırılım sonrası ters mum (${item.postBreakoutWarning.name})`);
        if (item.isExhaustionBreakout) traps.push('Tükeniş kırılımı — geri çekilme/retest beklenmeli');

        return {
            item,
            agentScore,
            verdict,
            allocation,
            reason: reasons.join(' • '),
            trapOrRisk: traps.length ? traps.join(' • ') : 'Belirgin olay/tuzak riski saptanmadı'
        };
    }).sort((a, b) => b.agentScore - a.agentScore);

    const rankings = scored.map((s, idx) => ({
        symbol: s.item.symbol,
        rank: idx + 1,
        verdict: s.verdict,
        allocation: s.allocation,
        reason: s.reason,
        trapOrRisk: s.trapOrRisk
    }));

    const best = scored[0] || null;
    const bestRunner = best && best.item.plan && best.item.plan.trailingRunner && best.item.plan.trailingRunner.ready
        ? ` • Kalan %80 ST Takip: ${fmtPriceCompact(best.item.plan.trailingRunner.activeStop)}`
        : ' • Kalan %80 Supertrend (10, 3) ile sür';
    const topPick = best ? {
        symbol: best.item.symbol,
        action: best.verdict === 'GİR' ? 'ÖNCELİKLİ GİR' : best.verdict === 'BEKLE' ? 'RETEST BEKLE' : 'İZLE',
        conviction: best.verdict === 'GİR' && (isRadarItemDoubleConfirmed(best.item) || Number(best.item.totalScore) >= 80) ? 'Yüksek' : best.verdict === 'GİR' ? 'Orta' : 'Düşük',
        why: best.reason,
        entryNote: best.item.plan
            ? `Giriş ${fmtPriceCompact(best.item.plan.entry)} • Stop ${fmtPriceCompact(best.item.plan.sl)} • TP1 (%20) ${fmtPriceCompact(best.item.plan.tp1)}${bestRunner}`
            : 'Kırılım/retest kapanışını teyit edin.',
        riskNote: best.trapOrRisk
    } : null;

    const avoidWarnings = [];
    if (concentration && concentration.warnings.length) {
        avoidWarnings.push(...concentration.warnings);
    }
    scored.forEach(s => {
        if (s.verdict === 'PAS GEÇ' && s.trapOrRisk) {
            avoidWarnings.push(`${s.item.symbol}: ${s.trapOrRisk}`);
        }
    });

    const enterCount = rankings.filter(r => r.verdict === 'GİR').length;
    const marketVerdict = enterCount > 0
        ? `Adaylar arasında ${enterCount} temiz fırsat öne çıkıyor — disiplinli stop ile seçici ilerleyin.`
        : 'Adaylarda risk/tuzak veya teyit eksikliği baskın — acele etmeden kırılım/retest bekleyin.';

    const portfolioRule = concentration
        ? `Kasa: ${concentration.equity} • İşlem başı risk (1R): ${concentration.oneR} (%${concentration.riskPct}). Aynı anda en fazla ${concentration.recommendedMaxConcurrent} işlem (toplam en fazla %${concentration.maxTotalRiskPct} risk) önerilir.`
        : 'Toplam açık riskinizi tek seferde %2–3 ile sınırlı tutun.';

    const summary = pulse && pulse.scanned > 0
        ? `${pulse.scanned} sembollük taramadan en güçlü ${candidates.length} aday teknik, tahmin olasılığı, korelasyon ve canlı haber/bilanço süzgecinden geçirildi.`
        : `Seçilen ${candidates.length} aday teknik, olasılık ve haber risklerine göre sıralandı.`;

    return {
        mode: 'deterministic',
        marketVerdict,
        summary,
        topPick,
        rankings,
        portfolioRule,
        avoidWarnings: avoidWarnings.slice(0, 5)
    };
}

/**
 * Cloudflare Worker (/ai-analyze) üzerinden ham yapay zeka yanıtı alır.
 */
async function requestWorkerAgentRaw({ workerUrl, provider = 'auto', systemPrompt, userPrompt }) {
    const base = String(workerUrl || '').trim().replace(/\/+$/, '');
    if (!base) {
        const err = new Error('Cloudflare Worker adresi kayıtlı değil.');
        err.code = 'NO_WORKER';
        throw err;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000);
    let res;
    try {
        res = await fetch(`${base}/ai-analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                provider: ['auto', 'gemini', 'openai'].includes(provider) ? provider : 'auto',
                systemPrompt,
                userPrompt,
                ...(await getAiAuthBodyFields())
            }),
            signal: ctrl.signal
        });
    } catch (e) {
        const err = new Error(e && e.name === 'AbortError'
            ? 'Yapay zeka yanıtı zaman aşımına uğradı.'
            : 'Worker sunucusuna ulaşılamadı.');
        err.code = 'NETWORK_ERROR';
        throw err;
    } finally {
        clearTimeout(timer);
    }

    let payload = null;
    try {
        payload = await res.json();
    } catch (e) {}

    if (!res.ok || !payload || payload.ok !== true || !payload.rawText) {
        const err = new Error((payload && payload.error) || `Yapay zeka isteği başarısız (HTTP ${res.status})`);
        err.code = (payload && payload.errorCode) || `HTTP_${res.status}`;
        throw err;
    }

    return {
        provider: payload.provider || provider,
        model: payload.model || '',
        rawText: payload.rawText
    };
}

/**
 * 4 Adımlı Canlı Radar Portföy Ajanını çalıştırır ve her adımı `onProgress` ile arayüze bildirir.
 */
export async function runRadarPortfolioAgent({
    items = [],
    pulse = null,
    sectorReport = null,
    universeLabel = 'Piyasa Radarı',
    timeframe = '1D',
    workerUrl = '',
    provider = 'auto',
    riskEquity = 10000,
    riskPct = 1,
    onProgress = null,
    isCancelled = () => false
} = {}) {
    const steps = [];
    const pushStep = (id, status, text) => {
        const idx = steps.findIndex(s => s.id === id);
        if (idx >= 0) steps[idx] = { id, status, text };
        else steps.push({ id, status, text });
        if (typeof onProgress === 'function') {
            onProgress({ steps: [...steps] });
        }
    };

    // ADIM 1: Aday Seçimi
    pushStep('select', 'running', 'En güçlü adaylar Çifte Onay ve güven skoruna göre ayıklanıyor...');
    const candidates = selectAgentCandidates(items, { maxCandidates: 5 });
    if (!candidates.length) {
        pushStep('select', 'error', 'İncelenecek geçerli formasyon adayı bulunamadı.');
        return { ok: false, reason: 'NO_CANDIDATES', steps, candidates: [] };
    }
    const dblCnt = candidates.filter(isRadarItemDoubleConfirmed).length;
    pushStep('select', 'done', `${candidates.length} aday seçildi (${candidates.map(c => c.symbol).join(', ')})${dblCnt ? ` • ${dblCnt} Çifte Onaylı` : ''}`);
    if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, candidates };

    // ADIM 2: Canlı Haber, Bilanço, Makro & Fonlama Araştırması
    pushStep('intel', 'running', `${candidates.length} aday için canlı haberler, bilanço takvimi ve makro göstergeler taranıyor...`);
    const hasCrypto = candidates.some(c => isCrypto(c.symbol));

    const [macroSnapshot, fearGreed, ...candidateIntelList] = await Promise.all([
        workerUrl ? fetchMacroSnapshotCached(AGENT_MACRO_SPECS, workerUrl).catch(() => ({})) : Promise.resolve({}),
        hasCrypto ? fetchCryptoFearGreedCached().catch(() => null) : Promise.resolve(null),
        ...candidates.map(async c => {
            const cryptoFlag = isCrypto(c.symbol);
            const baseCoin = cryptoFlag ? c.symbol.replace(/(USDT|USDC|BUSD|FDUSD|TRY|BTC|ETH)$/, '') : '';
            const [newsData, fundingData] = await Promise.all([
                (cryptoFlag
                    ? fetchCryptoNewsCached(baseCoin || c.symbol, workerUrl)
                    : fetchWorkerNewsCached(c.symbol, workerUrl)
                ).catch(() => ({ status: 'error', headlines: [], earningsDaysAway: null })),
                cryptoFlag
                    ? fetchBinanceFundingCached(c.symbol).catch(() => null)
                    : Promise.resolve(null)
            ]);
            const headlines = (newsData && Array.isArray(newsData.headlines)) ? newsData.headlines : [];
            const earningsDaysAway = (newsData && Number.isFinite(newsData.earningsDaysAway)) ? newsData.earningsDaysAway : null;
            const riskScan = scanHeadlineRisks(headlines, earningsDaysAway);
            return {
                symbol: c.symbol,
                headlines,
                earningsDaysAway,
                fundingRatePct: fundingData && Number.isFinite(fundingData.ratePct) ? fundingData.ratePct : null,
                riskScan
            };
        })
    ]);

    if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, candidates };

    const intelMap = {};
    let totalHeadlines = 0;
    let flaggedCount = 0;
    for (const ci of candidateIntelList) {
        intelMap[ci.symbol] = ci;
        totalHeadlines += ci.headlines.length;
        if (ci.riskScan.highRiskCount > 0 || ci.earningsDaysAway !== null) flaggedCount++;
    }
    pushStep('intel', 'done', `${totalHeadlines} güncel başlık ve makro veri incelendi${flaggedCount ? ` • ${flaggedCount} adayda bilanço/olay uyarısı bulundu` : ' • Kritik haber şoku görülmedi'}`);

    // ADIM 3: Korelasyon & Kasa Risk Bütçesi Analizi
    pushStep('risk', 'running', 'Sektör yoğunlaşması ve kasa risk bütçesi denetleniyor...');
    const concentration = analyzeRadarConcentration(candidates, { riskEquity, riskPct });
    pushStep('risk', 'done', concentration.warnings.length
        ? `Korelasyon/risk uyarısı tespit edildi • Önerilen en fazla ${concentration.recommendedMaxConcurrent} eşzamanlı işlem`
        : `Portföy dağılımı dengeli • İşlem başı 1R: ${concentration.oneR} (%${concentration.riskPct})`);
    if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, candidates };

    const promptBundle = {
        candidates,
        intelMap,
        macroSnapshot,
        fearGreed,
        pulse,
        sectorReport,
        concentration,
        universeLabel,
        timeframe,
        riskEquity,
        riskPct
    };
    const { systemPrompt, userPrompt } = buildRadarAgentPrompts(promptBundle);
    const chatExportText = buildRadarAgentChatExportText(promptBundle);

    // ADIM 4: Yapay Zeka Portföy Yöneticisi Kıyaslaması (veya Deterministik Ön-Rapor Yedeği)
    pushStep('ai', 'running', 'Yapay zeka portföy yöneticisi tüm adayları kıyaslayıp karar raporunu hazırlıyor...');
    let report = null;
    let aiMeta = { provider: '', model: '', fallbackReason: '' };

    try {
        const res = await requestWorkerAgentRaw({ workerUrl, provider, systemPrompt, userPrompt });
        if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, candidates };
        report = parseRadarAgentPayload(res.rawText, candidates);
        aiMeta = { provider: res.provider, model: res.model, fallbackReason: '' };
        pushStep('ai', 'done', `Karar raporu hazırlandı (${res.provider}${res.model ? ` / ${res.model}` : ''})`);
    } catch (err) {
        if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, candidates };
        report = buildDeterministicFallbackBrief({ candidates, intelMap, concentration, pulse });
        aiMeta = {
            provider: 'Yerel Ajan Motoru',
            model: 'Deterministik Ön-Rapor',
            fallbackReason: (err && err.message) ? err.message : 'Yapay zeka servisi şu an yanıt vermedi.'
        };
        pushStep('ai', 'warn', `Yapay zeka servisi erişilemedi — yerel ajan ön-raporu oluşturuldu (${aiMeta.fallbackReason})`);
    }

    return {
        ok: true,
        generatedAt: Date.now(),
        universeLabel,
        timeframe,
        steps,
        candidates,
        intelMap,
        macroSnapshot,
        fearGreed,
        concentration,
        report,
        aiMeta,
        chatExportText
    };
}
