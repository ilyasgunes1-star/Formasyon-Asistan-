// =====================================================================
// 4 AJANLI YATIRIM KURULU ORKESTRATÖRÜ
// Tur 1 (Paralel): Teknik & Yapı (2. Göz) + Haber & Makro + Şeytanın Avukatı
// Tur 2 (Hakem): Baş Portföy Hakemi + Öz-Denetim Meta-Denetmen Hafızası
// Karma Kurul: Teknik + Makro Gemini, Şeytanın Avukatı ChatGPT, Baş Hakem Claude.
// =====================================================================

import { findPivots } from './indicators.js?v=20261209a2';
import { getAiAuthBodyFields } from './aiAuth.js?v=20261209a2';

function fmtNum(v, maxDec = 4) {
    if (!Number.isFinite(v)) return null;
    const a = Math.abs(v);
    if (a >= 100) return Number(v.toFixed(2));
    if (a >= 1) return Number(v.toFixed(2));
    if (a >= 0.01) return Number(v.toFixed(Math.min(4, maxDec)));
    if (a >= 0.0001) return Number(v.toFixed(6));
    return Number(v.toFixed(8));
}

function cleanList(arr, maxLen = 4) {
    if (!Array.isArray(arr)) return [];
    return arr
        .map(x => String(x || '').replace(/^[-•*\d.)]+\s*/, '').trim())
        .filter(Boolean)
        .slice(0, maxLen);
}

// Kod tabanlı (makine-okunur) kritik kalkanlar: AI kararı bunları geçersiz kılamaz.
export const HARD_KILL_CAP_CODES = ['EARNINGS_GAP', 'SL_BREACHED', 'MC_HIGH_STOP_RISK'];
// Hakemin seçebileceği risk çarpanları (0.81 = MTF freni 0.65 × elit artış 1.25).
export const RISK_MULTIPLIER_STEPS = [0.5, 0.65, 0.81, 1.0, 1.25];

function parseLooseBool(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    const s = String(v ?? '').toLocaleLowerCase('tr-TR').trim();
    return ['true', 'evet', 'yes', '1', 'doğru'].includes(s);
}

function extractJsonObject(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;
    let cand = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const s = cand.indexOf('{');
    const e = cand.lastIndexOf('}');
    if (s >= 0 && e > s) cand = cand.slice(s, e + 1);
    try {
        const obj = JSON.parse(cand);
        return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : null;
    } catch (err) {
        return null;
    }
}

/**
 * Bağımsız 2. Göz için son ham swing tepe/dip (pivot) yapısını çıkarır.
 * Deterministik formasyon motoru formasyon bulamasa bile Teknik Ajan ham fiyat yapısını görür.
 */
export function extractRecentSwingPivots(bars = [], maxPivots = 16) {
    if (!Array.isArray(bars) || bars.length < 15) {
        return { count: 0, pivots: [], structureHint: 'Yetersiz bar' };
    }
    const n = bars.length;
    const lookback = Math.min(n, 180);
    const slice = bars.slice(n - lookback);
    const { highs, lows } = findPivots(slice, 3);
    const merged = [
        ...highs.map(p => ({ type: 'H', idx: p.idx, price: p.price })),
        ...lows.map(p => ({ type: 'L', idx: p.idx, price: p.price }))
    ].sort((a, b) => a.idx - b.idx);

    const recent = merged.slice(-Math.max(4, maxPivots));
    const formatted = recent.map((p, i) => {
        const prev = i > 0 ? recent[i - 1] : null;
        const chgPct = prev && prev.price > 0
            ? Number((((p.price - prev.price) / prev.price) * 100).toFixed(2))
            : null;
        return {
            type: p.type,
            barsAgo: (slice.length - 1) - p.idx,
            price: fmtNum(p.price),
            chgFromPrevPct: chgPct
        };
    });

    const lastHighs = recent.filter(p => p.type === 'H').slice(-2);
    const lastLows = recent.filter(p => p.type === 'L').slice(-2);
    let structureHint = 'Karışık / Yatay salınım';
    if (lastHighs.length === 2 && lastLows.length === 2) {
        const hh = lastHighs[1].price > lastHighs[0].price;
        const hl = lastLows[1].price > lastLows[0].price;
        const lh = lastHighs[1].price < lastHighs[0].price;
        const ll = lastLows[1].price < lastLows[0].price;
        if (hh && hl) structureHint = 'Yükselen Tepe + Yükselen Dip (Boğa Yapısı)';
        else if (lh && ll) structureHint = 'Alçalan Tepe + Alçalan Dip (Ayı Yapısı)';
        else if (lh && hl) structureHint = 'Daralan Sıkışma (Alçalan Tepe + Yükselen Dip)';
        else if (hh && ll) structureHint = 'Genişleyen Oynaklık (Yükselen Tepe + Alçalan Dip)';
    }

    return {
        count: formatted.length,
        pivots: formatted,
        structureHint
    };
}

/**
 * 4 uzman ajanın ihtiyaç duyduğu yapılandırılmış veri bağlamını oluşturur.
 */
export function buildCommitteeContext({
    analystContext,
    bars = [],
    coachHint = null,
    auditSummary = null,
    adaptiveRisk = null,
    impactFeed = null,
    patternReportCard = null
} = {}) {
    const ctx = analystContext || {};
    const swingPivots = extractRecentSwingPivots(bars, 16);
    const scores = ctx.scores && typeof ctx.scores === 'object' ? ctx.scores : null;

    // 1) Meta (buildAnalystContext düz alanları + eski meta şekli uyumu)
    const meta = ctx.meta || {
        symbol: ctx.symbol || '-',
        symbolName: ctx.symbolName || null,
        timeframe: ctx.timeframe || '1D',
        lastClose: ctx.lastPrice ?? null,
        lastBarChangePct: ctx.lastBarChangePct ?? null,
        liveUnclosedBar: Boolean(ctx.liveUnclosedBar)
    };

    // 2) Formasyon (buildAnalystContext: null veya { name, direction, state, ... })
    let pattern = { found: false };
    if (ctx.pattern && typeof ctx.pattern === 'object') {
        const hasFoundFlag = Object.prototype.hasOwnProperty.call(ctx.pattern, 'found');
        const found = hasFoundFlag ? Boolean(ctx.pattern.found) : Boolean(ctx.pattern.name);
        const hasBreakoutFlag = Object.prototype.hasOwnProperty.call(ctx.pattern, 'hasBreakout');
        const stateStr = String(ctx.pattern.state || '');
        const hasBreakout = hasBreakoutFlag
            ? Boolean(ctx.pattern.hasBreakout)
            : /kırılım onaylı|ön kırılım/i.test(stateStr);
        pattern = {
            ...ctx.pattern,
            found,
            hasBreakout
        };
    }

    // 3) İşlem Planı (stopLoss <-> sl, priceStatusCode <-> priceStatus uyumu)
    let tradePlan = null;
    if (ctx.tradePlan && typeof ctx.tradePlan === 'object') {
        const slVal = ctx.tradePlan.sl ?? ctx.tradePlan.stopLoss ?? null;
        const priceStatus = ctx.tradePlan.priceStatus || (
            ctx.tradePlan.priceStatusCode
                ? { code: ctx.tradePlan.priceStatusCode, text: ctx.tradePlan.priceStatusText || ctx.tradePlan.priceStatusCode }
                : null
        );
        tradePlan = {
            ...ctx.tradePlan,
            sl: slVal,
            stopLoss: ctx.tradePlan.stopLoss ?? slVal,
            priceStatus
        };
    }

    // 4) Sinyal Özeti (buildAnalystContext.scores -> signalSummary uyumu)
    const signalSummary = ctx.signalSummary || {
        totalScore: scores ? (Number(scores.total) || 0) : 0,
        rawBeforeCaps: scores ? (Number(scores.rawBeforeCaps ?? scores.total) || 0) : 0,
        capped: scores ? Boolean(scores.capped) : false,
        capReasons: scores && Array.isArray(scores.capReasons) ? scores.capReasons : [],
        capCodes: scores && Array.isArray(scores.capCodes) ? scores.capCodes : [],
        direction: (pattern && pattern.direction) || (tradePlan && tradePlan.direction) || 'NÖTR',
        mtfMod: scores ? (Number(scores.mtfMod) || 0) : 0,
        benchMod: scores ? (Number(scores.benchMod) || 0) : 0,
        impactMod: scores ? (Number(scores.impactMod) || 0) : 0
    };

    // 5) MTF & Lider Endeks (upperTimeframe + benchmark -> mtfAndBenchmark uyumu)
    let mtfAndBenchmark = ctx.mtfAndBenchmark || null;
    if (!mtfAndBenchmark) {
        const bm = ctx.benchmark || null;
        const benchmarkLabel = bm && bm.symbol
            ? `${bm.symbol} ${bm.trend || 'Nötr'}${Number.isFinite(bm.chg20Pct) ? ` (${bm.chg20Pct >= 0 ? '+' : ''}${bm.chg20Pct}%)` : ''}`
            : null;
        mtfAndBenchmark = {
            mtfMod: scores ? (Number(scores.mtfMod) || 0) : 0,
            benchMod: scores ? (Number(scores.benchMod) || 0) : 0,
            upperTimeframe: ctx.upperTimeframe || null,
            benchmark: bm,
            benchmarkLabel
        };
    }

    // 6) Tahmin (horizonBest / horizon10 planOutcome -> üst düzey planOutcome uyumu)
    let forecast = null;
    if (ctx.forecast && typeof ctx.forecast === 'object') {
        const planOutcome = ctx.forecast.planOutcome
            || (ctx.forecast.horizonBest && ctx.forecast.horizonBest.planOutcome)
            || (ctx.forecast.horizon10 && ctx.forecast.horizon10.planOutcome)
            || null;
        forecast = {
            ...ctx.forecast,
            planOutcome
        };
    }

    // 7) Dış Etki (netScore <-> score uyumu)
    let externalImpact = null;
    if (ctx.externalImpact && typeof ctx.externalImpact === 'object') {
        const extScore = ctx.externalImpact.score ?? ctx.externalImpact.netScore ?? 0;
        externalImpact = {
            ...ctx.externalImpact,
            score: extScore,
            netScore: ctx.externalImpact.netScore ?? extScore
        };
    }

    const tapeIntuition = ctx.tapeIntuition || ctx.marketTapeIntuition || null;

    const rawHeadlines = (impactFeed && impactFeed.newsData && Array.isArray(impactFeed.newsData.headlines))
        ? impactFeed.newsData.headlines.slice(0, 8).map(h => ({
            title: String(h.title || '').trim(),
            publisher: String(h.publisher || '').trim(),
            ageHours: Number.isFinite(h.ageHours) ? Math.round(h.ageHours) : null
        })).filter(h => h.title)
        : (externalImpact && Array.isArray(externalImpact.headlines))
        ? externalImpact.headlines.slice(0, 8).map(h => ({
            title: String(h.title || '').trim(),
            publisher: String(h.publisher || '').trim(),
            ageHours: null
        })).filter(h => h.title)
        : [];

    return {
        meta,
        signalSummary,
        pattern,
        tradePlan,
        indicators: ctx.indicators || {},
        mtfAndBenchmark,
        backtest: ctx.backtest || null,
        forecast,
        tapeIntuition,
        swingPivots,
        externalImpact,
        rawHeadlines,
        adaptiveRisk: adaptiveRisk || null,
        coachHint: coachHint || null,
        auditSummary: auditSummary || null,
        patternReportCard: patternReportCard || null
    };
}

/**
 * Tur 1'de paralel çalışacak 3 uzman ajanın (Teknik, Haber/Makro, Şeytanın Avukatı) promptlarını üretir.
 */
export function buildSpecialistPrompts(committeeContext) {
    const c = committeeContext || {};
    const sym = (c.meta && c.meta.symbol) || 'VARLIK';
    const tf = (c.meta && c.meta.timeframe) || '1D';

    // 1) Teknik & Yapı Ajanı (Savcı + Bağımsız 2. Göz)
    const techPayload = {
        meta: c.meta,
        signalSummary: c.signalSummary,
        pattern: c.pattern,
        tradePlan: c.tradePlan,
        indicators: c.indicators,
        mtfAndBenchmark: c.mtfAndBenchmark,
        backtest: c.backtest,
        patternReportCard: c.patternReportCard,
        forecast: c.forecast,
        tapeIntuition: c.tapeIntuition,
        swingPivots: c.swingPivots
    };
    const technical = {
        systemPrompt: [
            'Sen 4 Ajanlı Yatırım Kurulunun "Baş Teknik & Yapı Ajanı"sın (Savcı + Bağımsız 2. Göz).',
            'Görevin: Deterministik formasyon/işlem planı/gösterge verilerini doğrulamak VE bağımsız 2. göz olarak ham mum şeridi (tapeIntuition) ile son 16 ham swing pivotunu (swingPivots) inceleyip motorun göremediği teknik detayları (fitil baskısı, gap mıknatısı, tepe/dip direnci veya formasyon yokken erken sıkışma) yakalamaktır.',
            'KURALLAR:',
            '- Asla yeni SL/TP fiyatı uydurma; varsa mevcut işlem planının kalitesini ölç.',
            '- patternReportCard (Tarihsel Karne) varsa formasyonun piyasa genelindeki A/B/C/D kalitesini ve bu hissenin kırılımlara geçmiş tepkisini yorumuna yansıt; tek hissede örneklem azsa (<5) bunu abartma.',
            '- Sade Türkçe kullan, yazılım/kod terimi yazma.',
            '- YALNIZCA aşağıdaki geçerli JSON formatını döndür:',
            '{',
            '  "stance": "GÜÇLÜ | ORTA | ZAYIF | BELİRSİZ",',
            '  "setupQuality": 0,',
            '  "thesis": "2-3 cümlelik net teknik tez",',
            '  "secondEye": ["Bağımsız 2. göz bulgusu 1", "Bulgu 2"],',
            '  "entryTrigger": "Net giriş veya bekleme şartı"',
            '}'
        ].join('\n'),
        userPrompt: `VARLIK: ${sym} (${tf})\nTEKNİK & HAM YAPI VERİSİ:\n${JSON.stringify(techPayload)}`
    };

    // 2) Haber & Makro Ajanı (Dış Dünya Okuyucusu)
    const macroPayload = {
        meta: c.meta,
        direction: (c.signalSummary && c.signalSummary.direction) || 'NÖTR',
        score: c.signalSummary ? c.signalSummary.totalScore : 0,
        mtfAndBenchmark: c.mtfAndBenchmark,
        externalImpact: c.externalImpact,
        rawHeadlines: c.rawHeadlines || []
    };
    const macro = {
        systemPrompt: [
            'Sen 4 Ajanlı Yatırım Kurulunun "Haber & Makro Ajanı"sın.',
            'Görevin: Kural tabanlı anahtar kelime puanlamasının kaçırabileceği nüansları yakalamaktır (ör. kâr iyi ama gelecek çeyrek öngörüsü düşürüldü, bilanço yaklaşımı, VIX/DXY/faiz baskısı, kripto fonlama/korku aşırı uçları, sektör korelasyonu).',
            'KURALLAR:',
            '- Asla haber veya bilanço tarihi uydurma! rawHeadlines boşsa açıkça "Canlı haber akışı bulunamadı" de ve yalnızca makro/endeks verisini yorumla.',
            '- Sade Türkçe kullan, yazılım/kod terimi yazma.',
            '- YALNIZCA aşağıdaki geçerli JSON formatını döndür:',
            '{',
            '  "stance": "DESTEKLİYOR | NÖTR | RİSKLİ | TEHLİKELİ",',
            '  "eventRisk": "DÜŞÜK | ORTA | YÜKSEK",',
            '  "newsNuance": "Haber ve bilanço başlıklarının gerçek anlamı (2 cümle)",',
            '  "macroTailwind": "Lider endeks ve makro rüzgar özeti (1-2 cümle)",',
            '  "catalysts": ["Katalizör veya olay riski 1", "Risk 2"]',
            '}'
        ].join('\n'),
        userPrompt: `VARLIK: ${sym} (${tf})\nHABER & MAKRO VERİSİ:\n${JSON.stringify(macroPayload)}`
    };

    // 3) Şeytanın Avukatı (Risk & İtiraz Ajanı)
    const devilPayload = {
        meta: c.meta,
        signalSummary: c.signalSummary,
        pattern: c.pattern,
        tradePlan: c.tradePlan,
        indicators: c.indicators,
        forecast: c.forecast,
        tapeIntuition: c.tapeIntuition,
        externalImpact: c.externalImpact,
        coachHint: c.coachHint,
        auditSummary: c.auditSummary,
        patternReportCard: c.patternReportCard
    };
    const devil = {
        systemPrompt: [
            'Sen 4 Ajanlı Yatırım Kurulunun "Şeytanın Avukatı (Risk & İtiraz Ajanı)"sın.',
            'TEK GÖREVİN: Onay yanlılığını kırmak ve "Bu işlem neden ve nasıl stop olur?" sorusuna somut delillerle karşı tez üretmektir.',
            'KURALLAR:',
            '- İşlemi ÖVMEN YASAKTIR! Yalnızca riskleri, tuzakları, stop avı tehlikesini, direnç duvarlarını, düşük hacmi, ters MTF/tahmini, yaklaşan bilançoyu ve kayıp serisini ara.',
            '- patternReportCard D Kalite (PF < 0.95) veya bu hissenin kırılımlara geçmişi zayıfsa bunu mutlaka somut itiraz olarak belirt.',
            '- Gerçekten kritik bir tehlike yoksa bunu dürüstçe "DÜŞÜK" veya "ORTA" risk olarak bildir; hayali tehlike uydurma.',
            '- Sade Türkçe kullan, yazılım/kod terimi yazma.',
            '- YALNIZCA aşağıdaki geçerli JSON formatını döndür:',
            '{',
            '  "riskLevel": "DÜŞÜK | ORTA | YÜKSEK | KRİTİK",',
            '  "killSwitch": false,',
            '  "killReason": "İşlemi tek başına iptal ettirecek kritik sebep varsa yaz, yoksa boş bırak",',
            '  "objections": ["Somut itiraz 1", "Somut itiraz 2", "Somut itiraz 3"],',
            '  "failureScenario": "Hangi fiyat/koşul kırılırsa bu işlem tamamen çöker?"',
            '}'
        ].join('\n'),
        userPrompt: `VARLIK: ${sym} (${tf})\nRİSK & TUZAK DENETİM VERİSİ:\n${JSON.stringify(devilPayload)}`
    };

    return { technical, macro, devil };
}

/**
 * Tur 2: 3 uzman raporunu + Öz-Denetim Meta-Denetmeninin güvenilirlik hafızasını okuyup
 * nihai kararı mühürleyen Baş Portföy Hakemi promptunu üretir.
 */
export function buildJudgePrompt(committeeContext, specialistReports, reliabilityBrief = null) {
    const c = committeeContext || {};
    const sym = (c.meta && c.meta.symbol) || 'VARLIK';
    const tf = (c.meta && c.meta.timeframe) || '1D';
    const rBrief = (reliabilityBrief && reliabilityBrief.ready && Array.isArray(reliabilityBrief.summaryLines) && reliabilityBrief.summaryLines.length)
        ? reliabilityBrief.summaryLines
        : ['Henüz yeterli doğrulanmış kurul geçmişi yok (en az 15 kapalı kurul kaydı gerekir) — tüm 3 uzmanı dengeli ağırlıkla değerlendir.'];

    const systemPrompt = [
        'Sen 4 Ajanlı Yatırım Kurulunun "Baş Portföy Hakemi"sin.',
        `Görevin: Birbirinden bağımsız çalışan Teknik Ajan, Haber & Makro Ajanı ve Şeytanın Avukatı raporlarını okuyup çelişkileri çözmek ve tek bir net, uygulanabilir karar (GİR / BEKLE / PAS GEÇ) ile risk çarpanı (${RISK_MULTIPLIER_STEPS.join(' / ')}) mühürlemektir.`,
        'KURALLAR:',
        '- Öz-Denetim Meta-Denetmeninin geçmiş güvenilirlik brifingini mutlaka dikkate al.',
        '- patternReportCard (Tarihsel Karne) varsa: A/B Kalite güveni destekler; D Kalite (istatistiksel olarak güvenilir n>=15 iken) temkin, risk çarpanı küçültme veya PAS GEÇ yönünde ağırlık taşır; Veri Az (LOW_DATA) ise nötr kal.',
        '- Şeytanın Avukatı killSwitch=true dediyse bunu açıkça değerlendir (kabul veya somut gerekçeyle reddet); gerekçesiz GİR kararı otomatik olarak BEKLE\'ye çekilir.',
        `- capCodes içinde ${HARD_KILL_CAP_CODES.join(' / ')} varsa GİR veremezsin (kod tabanlı güvenlik rayı kararı PAS GEÇ'e çeker).`,
        '- Formasyon veya işlem planı yoksa GİR veremezsin. adaptiveRiskSuggestion çarpanı 1\'in altındaysa onu aşan çarpan verme.',
        '- Uzman raporlarında çelişki varken mathScore değerini geçersiz kılıyorsan veya onaylıyorsan bunu consensusSummary içinde somut gerekçeyle açıkla (skora körce çapalanma).',
        '- Uygulama planında hisse işlemleri için sistemin doğrulanmış %20 TP1 / %80 Supertrend (10, 3) Runner stratejisini koru; ancak aktif kurulum opsiyon planı içeriyorsa hisse Supertrend (10,3) kuralı yerine opsiyon çıkış planını (TP1 %50 + 21 DTE / Zaman Stopu) esneterek uygula; hayali fiyat üretme.',
        '- Sade Türkçe kullan, yazılım/kod terimi yazma.',
        '- YALNIZCA aşağıdaki geçerli JSON formatını döndür:',
        '{',
        '  "verdict": "GİR | BEKLE | PAS GEÇ",',
        '  "conviction": "YÜKSEK | ORTA | DÜŞÜK",',
        '  "riskMultiplier": 1.0,',
        '  "headline": "Tek cümlelik net kurul kararı",',
        '  "consensusSummary": "3 uzman arasındaki anlaşma ve çelişkiyi nasıl çözdüğünü 2-3 cümlede açıkla",',
        '  "devilRuling": "Şeytanın Avukatının hangi itirazını haklı buldun, hangisini reddettin?",',
        '  "executionPlan": "Giriş, Stop, %20 TP1 + %80 Supertrend (10,3) uygulama adımı",',
        '  "invalidation": "Planı geçersiz kılacak net seviye veya koşul"',
        '}'
    ].join('\n');

    const judgeInput = {
        asset: `${sym} (${tf})`,
        mathScore: c.signalSummary ? c.signalSummary.totalScore : 0,
        direction: c.signalSummary ? c.signalSummary.direction : 'NÖTR',
        capReasons: c.signalSummary ? (c.signalSummary.capReasons || []) : [],
        capCodes: c.signalSummary ? (c.signalSummary.capCodes || []) : [],
        adaptiveRiskSuggestion: c.adaptiveRisk || null,
        patternReportCard: c.patternReportCard || null,
        tradePlan: c.tradePlan || null,
        metaAuditorReliabilityBrief: rBrief,
        specialistReports: {
            technical: specialistReports.technical,
            macro: specialistReports.macro,
            devil: specialistReports.devil
        }
    };

    return {
        systemPrompt,
        userPrompt: `KURUL DOSYASI:\n${JSON.stringify(judgeInput)}`
    };
}

export function parseTechnicalPayload(rawText) {
    const obj = extractJsonObject(rawText);
    if (!obj) return null;
    const rawStance = String(obj.stance || 'BELİRSİZ').toLocaleUpperCase('tr-TR').trim();
    const stance = rawStance.includes('GÜÇLÜ') ? 'GÜÇLÜ'
        : rawStance.includes('ORTA') ? 'ORTA'
        : rawStance.includes('ZAYIF') ? 'ZAYIF'
        : 'BELİRSİZ';
    const q = Number(obj.setupQuality);
    return {
        mode: 'ai',
        stance,
        setupQuality: Number.isFinite(q) ? Math.max(0, Math.min(100, Math.round(q))) : null,
        thesis: String(obj.thesis || '').trim() || 'Teknik analiz özeti üretildi.',
        secondEye: cleanList(obj.secondEye, 3),
        entryTrigger: String(obj.entryTrigger || '').trim() || 'Kırılım/retest kapanışını izleyin.'
    };
}

export function parseMacroPayload(rawText) {
    const obj = extractJsonObject(rawText);
    if (!obj) return null;
    const rawStance = String(obj.stance || 'NÖTR').toLocaleUpperCase('tr-TR').trim();
    const stance = rawStance.includes('TEHLİKE') ? 'TEHLİKELİ'
        : rawStance.includes('RİSK') ? 'RİSKLİ'
        : rawStance.includes('DESTEK') ? 'DESTEKLİYOR'
        : 'NÖTR';
    const rawEv = String(obj.eventRisk || 'ORTA').toLocaleUpperCase('tr-TR').trim();
    const eventRisk = rawEv.includes('YÜKSEK') ? 'YÜKSEK'
        : rawEv.includes('DÜŞÜK') ? 'DÜŞÜK'
        : 'ORTA';
    return {
        mode: 'ai',
        stance,
        eventRisk,
        newsNuance: String(obj.newsNuance || '').trim() || 'Belirgin haber nüansı bildirilmedi.',
        macroTailwind: String(obj.macroTailwind || '').trim() || 'Makro görünüm dengeli.',
        catalysts: cleanList(obj.catalysts, 3)
    };
}

export function parseDevilPayload(rawText) {
    const obj = extractJsonObject(rawText);
    if (!obj) return null;
    const rawRisk = String(obj.riskLevel || 'ORTA').toLocaleUpperCase('tr-TR').trim();
    const riskLevel = rawRisk.includes('KRİTİK') ? 'KRİTİK'
        : rawRisk.includes('YÜKSEK') ? 'YÜKSEK'
        : rawRisk.includes('DÜŞÜK') ? 'DÜŞÜK'
        : 'ORTA';
    return {
        mode: 'ai',
        riskLevel,
        killSwitch: parseLooseBool(obj.killSwitch),
        killReason: String(obj.killReason || '').trim(),
        objections: cleanList(obj.objections, 4),
        failureScenario: String(obj.failureScenario || '').trim() || 'Stop seviyesi altında kapanışta tez geçersiz olur.'
    };
}

export function parseJudgePayload(rawText) {
    const obj = extractJsonObject(rawText);
    if (!obj) return null;
    const rawV = String(obj.verdict || 'BEKLE').toLocaleUpperCase('tr-TR').trim();
    const verdict = rawV.includes('PAS') ? 'PAS GEÇ'
        : (rawV.includes('GİR') || rawV.includes('GIR')) && !rawV.includes('BEKLE') ? 'GİR'
        : 'BEKLE';
    const rawC = String(obj.conviction || 'ORTA').toLocaleUpperCase('tr-TR').trim();
    const conviction = rawC.includes('YÜKSEK') ? 'YÜKSEK'
        : rawC.includes('DÜŞÜK') ? 'DÜŞÜK'
        : 'ORTA';
    const rm = Number(obj.riskMultiplier);
    let riskMultiplier = 1.0;
    if (Number.isFinite(rm) && rm > 0) {
        riskMultiplier = RISK_MULTIPLIER_STEPS.reduce((best, cur) => (Math.abs(cur - rm) < Math.abs(best - rm) ? cur : best), 1.0);
    }
    return {
        mode: 'ai',
        verdict,
        conviction,
        riskMultiplier,
        headline: String(obj.headline || 'Kurul kararı hazırlandı.').trim(),
        consensusSummary: String(obj.consensusSummary || '').trim(),
        devilRuling: String(obj.devilRuling || '').trim(),
        executionPlan: String(obj.executionPlan || '').trim(),
        invalidation: String(obj.invalidation || '').trim()
    };
}

/**
 * API anahtarı yokken veya tekil bir ajan yanıt veremediğinde devreye giren
 * deterministik 4-rol yerel ön-kurul sentezleyici.
 */
export function buildDeterministicCommitteeReport(committeeContext, reliabilityBrief = null) {
    const c = committeeContext || {};
    const sig = c.signalSummary || {};
    const pat = c.pattern || {};
    const pl = c.tradePlan || null;
    const ext = c.externalImpact || null;
    const fc = c.forecast || null;
    const tape = c.tapeIntuition || null;
    const piv = c.swingPivots || { structureHint: 'Veri yok' };
    const score = Number(sig.totalScore) || 0;
    const caps = Array.isArray(sig.capReasons) ? sig.capReasons : [];
    const ar = c.adaptiveRisk || null;

    // 1) Teknik Ajan (Yerel)
    const techStance = (!pat.found) ? 'BELİRSİZ'
        : (score >= 76 && pat.hasBreakout && !caps.length) ? 'GÜÇLÜ'
        : (score >= 65) ? 'ORTA'
        : 'ZAYIF';
    const secondEye = [];
    if (piv.structureHint) secondEye.push(`Ham pivot yapısı: ${piv.structureHint}`);
    if (tape) {
        if (Array.isArray(tape.hiddenClues) && tape.hiddenClues.length) {
            secondEye.push(...tape.hiddenClues.slice(0, 2));
        }
        if (tape.volumePriceAnomaly) secondEye.push(String(tape.volumePriceAnomaly));
        if (tape.roundNumberNote) secondEye.push(String(tape.roundNumberNote));
        if (Array.isArray(tape.unfilledGaps) && tape.unfilledGaps.length) {
            const g = tape.unfilledGaps[tape.unfilledGaps.length - 1];
            secondEye.push(`Kapanmamış fiyat boşluğu: ${g.from}–${g.to} (%${g.distPct})`);
        }
        if (tape.wickPressureLast6 && (tape.wickPressureLast6.upperRejects >= 3 || tape.wickPressureLast6.lowerAbsorbs >= 3)) {
            secondEye.push(`Son 6 mum fitil baskısı: ${tape.wickPressureLast6.upperRejects} üst ret / ${tape.wickPressureLast6.lowerAbsorbs} alt emilim.`);
        }
    }
    if (!secondEye.length) secondEye.push('Son 10 mum şeridinde aşırı fitil reddi veya gap anomalisi saptanmadı.');

    const technical = {
        mode: 'deterministic',
        stance: techStance,
        setupQuality: score,
        thesis: pat.found
            ? `${pat.name || 'Formasyon'} (${sig.direction || 'NÖTR'}) için birleşik skor ${score}/100. ${pat.hasBreakout ? 'Kırılım gerçekleşmiş' : 'Henüz kırılım aşamasında'}${pl ? `, R:R 1:${pl.rr2}` : ''}.`
            : `Matematik motoru temiz bir formasyon tespit etmedi; ham yapı "${piv.structureHint}" görünümünde.`,
        secondEye: secondEye.slice(0, 3),
        entryTrigger: pl
            ? `${pat.hasBreakout ? 'Giriş' : 'Tetik'}: ${pl.entry} • Stop: ${pl.sl} • TP1: ${pl.tp1}`
            : 'Temiz kırılım mumu kapanışını bekleyin.'
    };

    // 2) Haber & Makro Ajanı (Yerel)
    const earningsDays = ext && Number.isFinite(ext.earningsDaysAway) ? ext.earningsDaysAway : null;
    const extScore = ext && Number.isFinite(ext.score) ? ext.score : 0;
    const macroStance = (earningsDays !== null && earningsDays <= 4) || extScore <= -5 ? 'TEHLİKELİ'
        : extScore <= -2 ? 'RİSKLİ'
        : extScore >= 3 ? 'DESTEKLİYOR'
        : 'NÖTR';
    const eventRisk = (earningsDays !== null && earningsDays <= 4) ? 'YÜKSEK'
        : (earningsDays !== null && earningsDays <= 7) || extScore <= -3 ? 'ORTA'
        : 'DÜŞÜK';
    const catalysts = [];
    if (earningsDays !== null && earningsDays <= 10) catalysts.push(`Yaklaşan bilanço (${earningsDays === 0 ? 'BUGÜN' : `${earningsDays} gün`})`);
    if (ext && Array.isArray(ext.factors)) {
        ext.factors.slice(0, 2).forEach(f => {
            if (f && f.title) catalysts.push(`${f.title}: ${f.impactLabel || f.tone || ''}`.trim());
        });
    }
    const macro = {
        mode: 'deterministic',
        stance: macroStance,
        eventRisk,
        newsNuance: (c.rawHeadlines && c.rawHeadlines.length)
            ? `${c.rawHeadlines.length} güncel başlık tarandı; tam bağlamsal haber yorumu için AI Kurulunu çalıştırın.`
            : 'Canlı haber akışı bulunamadı — değerlendirme makro ve lider endeks verisine dayanıyor.',
        macroTailwind: (c.mtfAndBenchmark && c.mtfAndBenchmark.benchmarkLabel)
            ? `Lider endeks durumu: ${c.mtfAndBenchmark.benchmarkLabel}`
            : 'Lider endeks rüzgarı nötr.',
        catalysts: catalysts.length ? catalysts.slice(0, 3) : ['Yakın vadeli kritik olay takvimi saptanmadı.']
    };

    // 3) Şeytanın Avukatı (Yerel — öncelikle makine-okunur capCodes, eski kayıtlar için metin yedeği)
    const objections = [];
    let killSwitch = false;
    let killReason = '';
    const capCodes = Array.isArray(sig.capCodes) ? sig.capCodes : [];
    const matchedKillCode = capCodes.find(code => HARD_KILL_CAP_CODES.includes(code));
    if (matchedKillCode) {
        killSwitch = true;
        killReason = caps[0] || `Kritik güvenlik kalkanı aktif (${matchedKillCode})`;
        if (!caps.length) {
            objections.push(`Kritik güvenlik kalkanı aktif (${matchedKillCode})`);
        }
    }
    if (caps.length) {
        objections.push(`Güvenlik kalkanı aktif: ${caps.join(' • ')}`);
        if (!capCodes.length && caps.some(x => x.includes('Bilanço') || x.includes('Stop Seviyesi') || x.includes('Yüksek Stop Riski'))) {
            killSwitch = true;
            killReason = caps[0];
        }
    }
    if (pl && pl.priceStatus && ['sl_zone', 'tp1_hit', 'tp1_be', 'tp2_hit', 'late_entry'].includes(pl.priceStatus.code)) {
        objections.push(`Giriş zamanlaması olumsuz: ${pl.priceStatus.text || pl.priceStatus.code}`);
        if (pl.priceStatus.code === 'sl_zone') {
            killSwitch = true;
            killReason = 'Stop seviyesi zaten ihlal edilmiş.';
        }
    }
    if (c.mtfAndBenchmark && Number(c.mtfAndBenchmark.mtfMod) < 0) {
        objections.push('Üst zaman dilimi (MTF) trendi işlem yönüne ters — karşı-trend riski var.');
    }
    if (fc && fc.planOutcome && (fc.planOutcome.slPct - fc.planOutcome.tp1Pct) >= 10) {
        objections.push(`Simülasyonda Stop olasılığı (%${fc.planOutcome.slPct}) TP1 olasılığından (%${fc.planOutcome.tp1Pct}) belirgin yüksek.`);
    }
    if (c.coachHint && c.coachHint.tone === 'rose') {
        objections.push(`Kişisel Koç uyarısı: ${c.coachHint.text}`);
    }
    const prc = c.patternReportCard;
    if (prc && prc.grade === 'D' && prc.marketStats && prc.marketStats.statisticallyReliable) {
        objections.push(`Tarihsel Karne D Kalite: ${prc.pattern} (${prc.direction} • ${prc.timeframe}) geçmiş ${prc.marketStats.trades} işlemde PF ${prc.marketStats.profitFactor} (%${prc.marketStats.winRatePct} isabet).`);
    } else if (prc && prc.symbolOverallStats && prc.symbolOverallStats.trades >= 3 && prc.symbolOverallStats.profitFactor < 0.9) {
        objections.push(`Bu hisse geçmiş kırılımlarda zorlayıcı (PF ${prc.symbolOverallStats.profitFactor}, ${prc.symbolOverallStats.trades} işlem).`);
    }
    if (!objections.length) {
        objections.push('Kırılım sonrası sahte fitil (stop avı) riskine karşı kapanış teyidi ve disiplinli stop şarttır.');
    }
    const riskLevel = killSwitch ? 'KRİTİK'
        : (objections.length >= 3 || macroStance === 'TEHLİKELİ') ? 'YÜKSEK'
        : objections.length >= 2 ? 'ORTA'
        : 'DÜŞÜK';

    const devil = {
        mode: 'deterministic',
        riskLevel,
        killSwitch,
        killReason,
        objections: objections.slice(0, 3),
        failureScenario: pl ? `${pl.sl} seviyesi kırılırsa kurulum tamamen geçersiz olur.` : 'Kırılım seviyesi kaybedilirse senaryo iptal olur.'
    };

    // 4) Baş Hakem (Yerel)
    let verdict = 'BEKLE';
    let conviction = 'ORTA';
    const isReliableD = Boolean(prc && prc.grade === 'D' && prc.marketStats && prc.marketStats.statisticallyReliable);
    if (!pat.found || killSwitch || score < 60 || macroStance === 'TEHLİKELİ') {
        verdict = 'PAS GEÇ';
        conviction = killSwitch ? 'YÜKSEK' : 'ORTA';
    } else if (score >= 70 && pat.hasBreakout && !caps.length && riskLevel !== 'KRİTİK') {
        verdict = isReliableD && score < 82 ? 'BEKLE' : 'GİR';
        conviction = (score >= 80 && riskLevel === 'DÜŞÜK' && !isReliableD) ? 'YÜKSEK' : 'ORTA';
    }
    const baseMult = ar && Number.isFinite(ar.multiplier) ? ar.multiplier : 1.0;
    const riskMultiplier = verdict === 'PAS GEÇ' ? 0.5 : (isReliableD ? Math.min(baseMult, 0.65) : baseMult);

    const judge = {
        mode: 'deterministic',
        verdict,
        conviction,
        riskMultiplier,
        headline: verdict === 'GİR'
            ? `Yerel Ön-Kurul: ${score}/100 skorlu kurulum işleme uygun (${riskMultiplier}R önerisi).`
            : verdict === 'PAS GEÇ'
            ? `Yerel Ön-Kurul: Kritik kalkan veya yetersiz kurulum nedeniyle PAS GEÇ.`
            : `Yerel Ön-Kurul: Ek teyit veya retest için BEKLE.`,
        consensusSummary: `Teknik: ${techStance} • Makro: ${macroStance} • Risk: ${riskLevel}. (Tam yapay zeka tartışması için Worker AI anahtarı veya "Sohbete Kopyala" kullanılabilir.)`,
        devilRuling: killSwitch
            ? `Şeytanın Avukatının kritik itirazı (${killReason}) kabul edildi.`
            : 'Şeytanın Avukatının uyarıları risk ölçeği ve stop disiplini içinde dengelendi.',
        executionPlan: pl
            ? `Giriş ${pl.entry} • Stop ${pl.sl} • TP1'de (%20) ${pl.tp1} kâr al, kalan %80'i Başabaş tabanıyla Supertrend (10, 3) üzerinden sür.`
            : 'Temiz formasyon ve işlem planı oluşmasını bekleyin.',
        invalidation: devil.failureScenario
    };

    return {
        ok: true,
        mode: 'deterministic',
        provider: 'local',
        model: 'deterministik-ön-kurul',
        fallbackReason: '',
        degradedRoles: [],
        mixedCommittee: false,
        roleModels: {
            technical: { provider: 'local', model: '', failedOver: false },
            macro: { provider: 'local', model: '', failedOver: false },
            devil: { provider: 'local', model: '', failedOver: false },
            judge: { provider: 'local', model: '', failedOver: false }
        },
        technical,
        macro,
        devil,
        judge,
        reliabilityBrief: reliabilityBrief || null,
        generatedAt: Date.now()
    };
}

/**
 * Tek tıkla Gemini / ChatGPT / Claude sohbetine yapıştırılabilecek 4 Ajanlı Kurul promptu.
 */
export function buildCommitteeChatExportPrompt(committeeContext, reliabilityBrief = null) {
    const c = committeeContext || {};
    const sym = (c.meta && c.meta.symbol) || 'VARLIK';
    const tf = (c.meta && c.meta.timeframe) || '1D';
    const rLines = (reliabilityBrief && reliabilityBrief.ready && reliabilityBrief.summaryLines && reliabilityBrief.summaryLines.length)
        ? reliabilityBrief.summaryLines.join('\n- ')
        : 'Henüz yeterli kapalı kurul kaydı yok (dengeli ağırlık kullan).';

    return [
        `Aşağıdaki ${sym} (${tf}) verisini "4 Ajanlı Yatırım Kurulu" formatında incele ve sade Türkçe yanıtla:`,
        '1) 📊 TEKNİK & YAPI AJANI (Savcı + 2. Göz): Formasyonu, planı, mum şeridini ve ham swing pivotlarını yorumla.',
        '2) 📰 HABER & MAKRO AJANI: Canlı haber başlıklarını (varsa), bilanço riskini ve makro rüzgarı değerlendir.',
        '3) 😈 ŞEYTANIN AVUKATI (Risk Ajanı): İşlemi övme! Yalnızca neden stop olabileceğini ve en tehlikeli tuzakları yaz.',
        `4) ⚖️ BAŞ PORTFÖY HAKEMİ: 3 raporu + Öz-Denetim hafızasını tartıp tek bir net karar (GİR / BEKLE / PAS GEÇ), risk çarpanı (${RISK_MULTIPLIER_STEPS.map(m => `${m}R`).join(' / ')}) ve %20 TP1 / %80 Supertrend (10, 3) uygulama planı ver.`,
        `   Kesin kural: capCodes içinde ${HARD_KILL_CAP_CODES.join(' / ')} varsa veya formasyon/işlem planı yoksa GİR verme.`,
        '',
        `=== ÖZ-DENETİM HAFIZASI ===\n- ${rLines}`,
        '',
        '=== TAM VERİ PAKETİ ===',
        JSON.stringify(c, null, 2)
    ].join('\n');
}

/**
 * Kurul raporunu kod tabanlı güvenlik raylarından geçirir (saf fonksiyon).
 * AI Hakemi deterministik kritik kalkanları, eksik kurulumu veya risk tavanlarını aşamaz.
 * Her müdahale `guardrails` listesine { code, text } olarak yazılır; orijinal karar `judge.originalVerdict`te saklanır.
 */
export function applyCommitteeGuardrails(report, committeeContext, localReport = null) {
    if (!report || !report.judge) return report;
    const c = committeeContext || {};
    const local = localReport || buildDeterministicCommitteeReport(c);
    const guardrails = [];
    const judge = { ...report.judge };
    let devil = report.devil ? { ...report.devil } : { ...local.devil };
    const originalVerdict = judge.verdict;
    const originalMult = Number.isFinite(Number(judge.riskMultiplier)) ? Number(judge.riskMultiplier) : 1.0;

    // 1) Kod tabanlı kritik kalkan: AI Avukat kaçırdıysa rapora işle, GİR'i PAS GEÇ'e çek.
    const hardKill = Boolean(local.devil && local.devil.killSwitch);
    const hardReason = (local.devil && local.devil.killReason) || 'Kritik güvenlik kalkanı aktif';
    if (hardKill && !devil.killSwitch) {
        devil = {
            ...devil,
            killSwitch: true,
            killReason: devil.killReason || hardReason,
            riskLevel: 'KRİTİK'
        };
        guardrails.push({ code: 'DEVIL_HARD_KILL', text: `Kod tabanlı kritik kalkan Şeytanın Avukatı raporuna eklendi: ${hardReason}` });
    }
    if (hardKill && judge.verdict === 'GİR') {
        judge.verdict = 'PAS GEÇ';
        guardrails.push({ code: 'HARD_KILL_VETO', text: `Hakemin GİR kararı kritik kalkan nedeniyle PAS GEÇ'e çekildi: ${hardReason}` });
    } else if (devil.killSwitch && judge.verdict === 'GİR' && !String(judge.devilRuling || '').trim()) {
        // 2) AI Avukatın iptal talebi gerekçesiz yok sayılamaz.
        judge.verdict = 'BEKLE';
        guardrails.push({ code: 'DEVIL_UNANSWERED', text: 'Şeytanın Avukatının iptal talebi gerekçesiz reddedildiği için karar BEKLE\'ye çekildi.' });
    }

    // 3) Uygulanabilir kurulum yoksa GİR verilemez.
    const pat = c.pattern || {};
    if (judge.verdict === 'GİR' && (!pat.found || !c.tradePlan)) {
        judge.verdict = 'BEKLE';
        guardrails.push({
            code: 'NO_SETUP',
            text: !pat.found
                ? 'Doğrulanmış formasyon olmadığı için GİR kararı BEKLE\'ye çekildi.'
                : 'İşlem planı (giriş/stop/hedef) olmadığı için GİR kararı BEKLE\'ye çekildi.'
        });
    }

    // 4) Risk çarpanı tavanları.
    let cap = Infinity;
    const capNotes = [];
    if (judge.verdict === 'PAS GEÇ') {
        cap = 0.5;
    } else {
        if (hardKill) { cap = Math.min(cap, 0.65); capNotes.push('kritik kalkan'); }
        if (judge.conviction === 'DÜŞÜK') { cap = Math.min(cap, 1.0); capNotes.push('düşük inanç'); }
        const arMult = c.adaptiveRisk ? Number(c.adaptiveRisk.multiplier) : NaN;
        if (Number.isFinite(arMult) && arMult < 1) {
            cap = Math.min(cap, arMult);
            capNotes.push(`uyarlanır risk freni ${arMult}R`);
        }
        const prc = c.patternReportCard;
        if (prc && prc.grade === 'D' && prc.marketStats && prc.marketStats.statisticallyReliable) {
            cap = Math.min(cap, 0.65);
            capNotes.push('güvenilir D Kalite karne');
        }
    }
    let riskMultiplier = originalMult;
    if (riskMultiplier > cap + 1e-9) {
        const allowed = RISK_MULTIPLIER_STEPS.filter(m => m <= cap + 1e-9);
        riskMultiplier = allowed.length ? allowed[allowed.length - 1] : RISK_MULTIPLIER_STEPS[0];
        if (judge.verdict !== 'PAS GEÇ') {
            guardrails.push({ code: 'RISK_CAP', text: `Risk çarpanı ${originalMult}R → ${riskMultiplier}R sınırlandı (${capNotes.join(', ')}).` });
        }
    }

    return {
        ...report,
        devil,
        judge: {
            ...judge,
            riskMultiplier,
            originalVerdict,
            guardrailOverride: judge.verdict !== originalVerdict
        },
        guardrails
    };
}

export const COMMITTEE_ROLES = ['technical', 'macro', 'devil', 'judge'];

export const COMMITTEE_PROVIDERS = ['gemini', 'openai', 'claude'];

/**
 * Karma Kurul rol → sağlayıcı zinciri. İlk sağlayıcı rolün asıl modelidir; sonrakiler
 * yalnız sağlayıcıya özgü hatada (anahtar yok, servis hatası) sırayla denenen yedeklerdir.
 * - Teknik + Makro: Gemini (veri okuma; ucuz ve hızlı).
 * - Şeytanın Avukatı: ChatGPT (uzmanlarla aynı kör noktaları paylaşmasın).
 * - Baş Hakem: Claude (raporu yazan üç ajandan hiçbiriyle aynı model olmasın → kendi
 *   metnini kayırma yanlılığı oluşmaz; en zor görev olan uzlaştırma ona düşer).
 */
export const COMMITTEE_ROLE_CHAINS = Object.freeze({
    technical: ['gemini', 'openai', 'claude'],
    macro: ['gemini', 'openai', 'claude'],
    devil: ['openai', 'claude', 'gemini'],
    judge: ['claude', 'gemini', 'openai']
});

// Hakem düşünen bir modelde çalıştığı için daha uzun süre tanınır.
const ROLE_TIMEOUT_MS = { technical: 45000, macro: 45000, devil: 45000, judge: 60000 };

// Sıradaki sağlayıcıyla yeniden denemeye değer hatalar
// (zaman aşımı, hız sınırı ve kimlik hataları hariç: onlar diğer sağlayıcıda da tekrarlar).
const PROVIDER_FAILOVER_CODES = ['NO_API_KEY', 'UPSTREAM_ERROR', 'UPSTREAM_EXCEPTION'];
function isFailoverWorthy(err) {
    const code = String((err && err.code) || '');
    return PROVIDER_FAILOVER_CODES.includes(code) || /^HTTP_5\d\d$/.test(code);
}

async function callWorkerRole({ workerUrl, provider, systemPrompt, userPrompt, fetchFn = fetch, timeoutMs = 45000 }) {
    const base = String(workerUrl || '').trim().replace(/\/+$/, '');
    if (!base) {
        const err = new Error('Worker URL tanımlı değil.');
        err.code = 'NO_WORKER';
        throw err;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
        res = await fetchFn(`${base}/ai-analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                provider: ['auto', ...COMMITTEE_PROVIDERS].includes(provider) ? provider : 'auto',
                systemPrompt,
                userPrompt,
                ...(await getAiAuthBodyFields())
            }),
            signal: ctrl.signal
        });
    } catch (e) {
        const err = new Error(e && e.name === 'AbortError' ? 'Ajan yanıtı zaman aşımına uğradı.' : 'Worker bağlantısı başarısız.');
        err.code = 'NETWORK_ERROR';
        throw err;
    } finally {
        clearTimeout(timer);
    }

    let payload = null;
    try { payload = await res.json(); } catch (e) {}

    if (!res.ok || !payload || payload.ok !== true || !payload.rawText) {
        const err = new Error((payload && payload.error) || `AI isteği başarısız (HTTP ${res.status}).`);
        err.code = (payload && payload.errorCode) || `HTTP_${res.status}`;
        throw err;
    }
    return {
        rawText: payload.rawText,
        provider: payload.provider || provider,
        model: payload.model || ''
    };
}

/**
 * Bir rolü zincirindeki ilk sağlayıcıda çalıştırır; sağlayıcıya özgü hata olursa zincirdeki
 * sıradaki sağlayıcıyı dener. Sonuca `requestedProvider` ve `failedOver` eklenir.
 */
async function callRoleWithFailover({ chain, ...rest }) {
    let lastErr = null;
    for (let i = 0; i < chain.length; i++) {
        try {
            const res = await callWorkerRole({ ...rest, provider: chain[i] });
            return { ...res, requestedProvider: chain[0], failedOver: i > 0 };
        } catch (err) {
            lastErr = err;
            if (!isFailoverWorthy(err)) break;
        }
    }
    throw lastErr;
}

/**
 * 4 Ajanlı Yatırım Kurulunu çalıştırır:
 * - Tur 1: 3 uzman ajan (Teknik, Makro, Şeytanın Avukatı) paralel (Promise.allSettled)
 * - Tur 2: Baş Portföy Hakemi (3 rapor + Öz-Denetim güvenilirlik brifingi)
 * - Worker/anahtar yoksa veya tüm ajanlar başarısız olursa deterministik ön-kurul döner.
 */
export async function runAgentCommittee({
    workerUrl,
    committeeContext,
    reliabilityBrief = null,
    onProgress = null,
    fetchFn = fetch
} = {}) {
    const fallback = buildDeterministicCommitteeReport(committeeContext, reliabilityBrief);
    const base = String(workerUrl || '').trim();
    if (!base) {
        return applyCommitteeGuardrails({
            ...fallback,
            fallbackReason: 'Cloudflare Worker adresi tanımlı değil — yerel ön-kurul raporu üretildi.'
        }, committeeContext, fallback);
    }

    const notify = (step, text) => {
        if (typeof onProgress === 'function') {
            try { onProgress({ step, text }); } catch (e) {}
        }
    };

    const prompts = buildSpecialistPrompts(committeeContext);
    // Her rolün gerçekte hangi sağlayıcı/modelde çalıştığı (deterministik yedek: 'local').
    const roleModels = {};
    COMMITTEE_ROLES.forEach(r => { roleModels[r] = { provider: 'local', model: '', failedOver: false }; });
    const callRole = (roleKey, prompt) => callRoleWithFailover({
        chain: COMMITTEE_ROLE_CHAINS[roleKey], workerUrl: base, ...prompt, fetchFn, timeoutMs: ROLE_TIMEOUT_MS[roleKey]
    });

    notify(1, 'Tur 1/2: Teknik ve Haber/Makro (Gemini) ile Şeytanın Avukatı (ChatGPT) paralel inceliyor...');

    const [techRes, macroRes, devilRes] = await Promise.allSettled([
        callRole('technical', prompts.technical),
        callRole('macro', prompts.macro),
        callRole('devil', prompts.devil)
    ]);

    const degradedRoles = [];
    let activeProvider = 'auto';
    let activeModel = '';
    let firstErrorMsg = '';

    const unwrap = (res, parser, fallbackRole, roleKey) => {
        if (res.status === 'fulfilled') {
            activeProvider = res.value.provider || activeProvider;
            activeModel = res.value.model || activeModel;
            const parsed = parser(res.value.rawText);
            if (parsed) {
                roleModels[roleKey] = {
                    provider: res.value.provider || COMMITTEE_ROLE_CHAINS[roleKey][0],
                    model: res.value.model || '',
                    failedOver: Boolean(res.value.failedOver)
                };
                return parsed;
            }
            degradedRoles.push(roleKey);
            return fallbackRole;
        }
        if (!firstErrorMsg && res.reason && res.reason.message) firstErrorMsg = res.reason.message;
        degradedRoles.push(roleKey);
        return fallbackRole;
    };

    const technical = unwrap(techRes, parseTechnicalPayload, fallback.technical, 'technical');
    const macro = unwrap(macroRes, parseMacroPayload, fallback.macro, 'macro');
    const devil = unwrap(devilRes, parseDevilPayload, fallback.devil, 'devil');

    // Eğer Tur 1'deki 3 ajanın tamamı başarısız olduysa Tur 2'yi boşuna bekletme
    if (degradedRoles.length === 3) {
        return applyCommitteeGuardrails({
            ...fallback,
            fallbackReason: firstErrorMsg || 'Yapay zeka servisi yanıt vermedi — yerel ön-kurul gösteriliyor.'
        }, committeeContext, fallback);
    }

    notify(2, 'Tur 2/2: Baş Portföy Hakemi (Claude) 3 uzman raporunu ve Öz-Denetim hafızasını tartıyor...');
    const judgePrompt = buildJudgePrompt(committeeContext, { technical, macro, devil }, reliabilityBrief);
    let judge = fallback.judge;
    try {
        const jRes = await callRole('judge', judgePrompt);
        activeProvider = jRes.provider || activeProvider;
        activeModel = jRes.model || activeModel;
        const parsedJudge = parseJudgePayload(jRes.rawText);
        if (parsedJudge) {
            judge = parsedJudge;
            roleModels.judge = { provider: jRes.provider || COMMITTEE_ROLE_CHAINS.judge[0], model: jRes.model || '', failedOver: Boolean(jRes.failedOver) };
        } else {
            degradedRoles.push('judge');
        }
    } catch (err) {
        degradedRoles.push('judge');
    }
    const aiProviders = new Set(COMMITTEE_ROLES.map(r => roleModels[r].provider).filter(p => p !== 'local'));

    return applyCommitteeGuardrails({
        ok: true,
        mode: judge.mode === 'ai' ? 'ai' : 'partial_ai',
        provider: activeProvider,
        model: activeModel,
        fallbackReason: degradedRoles.length
            ? `Bazı ajanlar (${degradedRoles.join(', ')}) yanıt vermediği veya okunamayan yanıt verdiği için yerel yedekle tamamlandı.`
            : '',
        degradedRoles,
        mixedCommittee: aiProviders.size > 1,
        roleModels,
        technical,
        macro,
        devil,
        judge,
        reliabilityBrief: reliabilityBrief || null,
        generatedAt: Date.now()
    }, committeeContext, fallback);
}
