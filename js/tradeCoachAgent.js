// =====================================================================
// AŞAMA 2 — KİŞİSEL İŞLEM KOÇU AJANI (HAFIZALI DİSİPLİN & PERFORMANS KOÇU)
// =====================================================================
// Sinyal Günlüğü geçmişinizi (+ varsa Toplu Geçmiş Testi karnenizi) okuyarak:
// 1) Piyasa, vade, yön, formasyon ve skor kırılımlarını çıkarır
// 2) Para kaybettiren tekrarlayan alışkanlık kaçaklarını tespit eder
// 3) Kişisel "5 Altın Kural" ve risk boyutu önerisi üretir
// 4) Yeni grafik açıldığında geçmiş hafızanıza göre canlı koç uyarısı verir

import { classifyAsset } from './impactEngine.js?v=20261209a1';
import { calcJournalSummary, aggregateBatchBacktest } from './tradePlanAndBacktest.js?v=20261209a1';
import { getAiAuthBodyFields } from './aiAuth.js?v=20261209a1';

function round2(v) {
    return Number((Number(v) || 0).toFixed(2));
}

function getEntryR(tr) {
    if (tr && tr.realizedR !== null && tr.realizedR !== undefined && Number.isFinite(Number(tr.realizedR))) {
        return Number(tr.realizedR);
    }
    if (tr && Number.isFinite(Number(tr.liveR))) return Number(tr.liveR);
    return 0;
}

function isClosedTrade(tr) {
    return Boolean(tr && (tr.status === 'TP2' || tr.status === 'SL' || tr.status === 'CLOSED'));
}

function isWinningTrade(tr) {
    if (!tr) return false;
    if (tr.status === 'TP2' || tr.status === 'TP1') return true;
    if (tr.status === 'CLOSED') return getEntryR(tr) > 0;
    return false;
}

function aggregateBucket(mapObj, key, rVal, win) {
    if (!key) return;
    if (!mapObj[key]) {
        mapObj[key] = { key, count: 0, wins: 0, losses: 0, netR: 0, grossWin: 0, grossLoss: 0 };
    }
    const b = mapObj[key];
    b.count++;
    if (win) {
        b.wins++;
        if (rVal > 0) b.grossWin += rVal;
    } else {
        b.losses++;
        if (rVal < 0) b.grossLoss += Math.abs(rVal);
    }
    b.netR += rVal;
}

function finalizeBuckets(mapObj) {
    return Object.values(mapObj)
        .map(b => ({
            key: b.key,
            count: b.count,
            wins: b.wins,
            losses: b.losses,
            winRate: b.count > 0 ? Math.round((b.wins / b.count) * 100) : 0,
            netR: round2(b.netR),
            avgR: b.count > 0 ? round2(b.netR / b.count) : 0,
            profitFactor: b.grossLoss > 0 ? round2(b.grossWin / b.grossLoss) : (b.grossWin > 0 ? 9.99 : 0)
        }))
        .sort((a, b) => b.netR - a.netR || b.winRate - a.winRate);
}

/**
 * Sinyal Günlüğü kayıtlarını çok boyutlu olarak çözümler (piyasa, vade, yön, formasyon, skor, seri, alışkanlık kaçakları).
 */
export function analyzeTradingHistory(journal = [], batchBtEntries = []) {
    const entries = Array.isArray(journal) ? journal.filter(Boolean) : [];
    const summary = calcJournalSummary(entries);

    // Kapanan işlemler + TP1 görmüş (kısmi kazançlı) işlemler performans analizine girer
    const closed = entries
        .filter(isClosedTrade)
        .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
    const active = entries.filter(tr => !isClosedTrade(tr));

    const byMarketMap = {};
    const byTfMap = {};
    const byDirMap = {};
    const byPatternMap = {};
    const byScoreTierMap = {};
    const bySymbolCount = {};

    let grossWin = 0;
    let grossLoss = 0;
    let equityR = 0;
    let peakR = 0;
    let maxDrawdownR = 0;
    let curLossStreak = 0;
    let maxLossStreak = 0;
    let curWinStreak = 0;
    let maxWinStreak = 0;

    let lowScoreTrades = 0;
    let lowScoreNetR = 0;
    let lateEntryTrades = 0;
    let lateEntryNetR = 0;
    let conflictTrades = 0;
    let conflictNetR = 0;
    let doubleConfirmedTrades = 0;
    let doubleConfirmedWins = 0;
    let doubleConfirmedNetR = 0;

    for (const tr of closed) {
        const rVal = getEntryR(tr);
        const win = isWinningTrade(tr);
        if (rVal > 0) grossWin += rVal;
        else if (rVal < 0) grossLoss += Math.abs(rVal);

        equityR += rVal;
        if (equityR > peakR) peakR = equityR;
        const dd = peakR - equityR;
        if (dd > maxDrawdownR) maxDrawdownR = dd;

        if (win) {
            curWinStreak++;
            curLossStreak = 0;
            if (curWinStreak > maxWinStreak) maxWinStreak = curWinStreak;
        } else {
            curLossStreak++;
            curWinStreak = 0;
            if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
        }

        const market = tr.marketBucket || (classifyAsset(tr.symbol).labelTr) || 'Genel';
        const tf = String(tr.tf || '1d').toUpperCase();
        const dir = tr.dir === 'bull' ? 'LONG' : tr.dir === 'bear' ? 'SHORT' : 'NÖTR';
        const pat = tr.patName || 'Diğer';
        const score = Number(tr.score) || 0;
        const scoreTier = score >= 75 ? '75+ Güçlü' : score >= 70 ? '70–74 Standart' : '70 Altı (Düşük)';

        aggregateBucket(byMarketMap, market, rVal, win);
        aggregateBucket(byTfMap, tf, rVal, win);
        aggregateBucket(byDirMap, dir, rVal, win);
        aggregateBucket(byPatternMap, pat, rVal, win);
        aggregateBucket(byScoreTierMap, scoreTier, rVal, win);

        const sym = String(tr.symbol || '').toUpperCase();
        if (sym) bySymbolCount[sym] = (bySymbolCount[sym] || 0) + 1;

        if (score > 0 && score < 70) {
            lowScoreTrades++;
            lowScoreNetR += rVal;
        }
        if (tr.entryStatusCode === 'late_entry') {
            lateEntryTrades++;
            lateEntryNetR += rVal;
        }
        if (tr.forecastConflict) {
            conflictTrades++;
            conflictNetR += rVal;
        }
        if (tr.forecastAligned && score >= 70 && tr.hasBreakout !== false) {
            doubleConfirmedTrades++;
            if (win) doubleConfirmedWins++;
            doubleConfirmedNetR += rVal;
        }
    }

    // Son kapanan işlemlerin güncel serisi (aktif kayıp / kazanç serisi)
    let recentStreakType = 'none';
    let recentStreakLen = 0;
    for (let i = closed.length - 1; i >= 0; i--) {
        const w = isWinningTrade(closed[i]);
        const t = w ? 'win' : 'loss';
        if (recentStreakType === 'none') {
            recentStreakType = t;
            recentStreakLen = 1;
        } else if (recentStreakType === t) {
            recentStreakLen++;
        } else {
            break;
        }
    }

    const closedCount = closed.length;
    const wins = closed.filter(isWinningTrade).length;
    const losses = closedCount - wins;
    const winRate = closedCount > 0 ? Math.round((wins / closedCount) * 100) : summary.winRate;
    const netR = round2(equityR);
    const expectancyR = closedCount > 0 ? round2(equityR / closedCount) : 0;
    const profitFactor = grossLoss > 0 ? round2(grossWin / grossLoss) : (grossWin > 0 ? 9.99 : 0);

    const byMarket = finalizeBuckets(byMarketMap);
    const byTimeframe = finalizeBuckets(byTfMap);
    const byDirection = finalizeBuckets(byDirMap);
    const byPattern = finalizeBuckets(byPatternMap);
    const byScoreTier = finalizeBuckets(byScoreTierMap);

    // Tekrarlayan alışkanlık kaçaklarını ve güçlü yönleri deterministik çıkar
    const leaks = [];
    const strengths = [];

    if (lowScoreTrades >= 2 && lowScoreNetR < 0) {
        leaks.push(`70 puan altı ${lowScoreTrades} işlem toplam ${round2(lowScoreNetR)}R kayıp yazmış — düşük skorlu kurulumları elemek performansı doğrudan yükseltir.`);
    }
    if (lateEntryTrades >= 2 && lateEntryNetR < 0) {
        leaks.push(`Geç giriş yapılan ${lateEntryTrades} işlem ${round2(lateEntryNetR)}R zarar üretmiş — kırılımdan uzaklaşmış fiyatların peşinden koşmayın.`);
    }
    if (conflictTrades >= 2 && conflictNetR < 0) {
        leaks.push(`Tahmin Motoru ile çatışan ${conflictTrades} işlem ${round2(conflictNetR)}R kaybettirmiş — çatışmalı sinyallerde pas geçin veya yarı risk kullanın.`);
    }
    if (doubleConfirmedTrades >= 2 && doubleConfirmedNetR > 0) {
        const dWr = Math.round((doubleConfirmedWins / doubleConfirmedTrades) * 100);
        strengths.push(`Çifte Onaylı işlemlerde %${dWr} isabet ve +${round2(doubleConfirmedNetR)}R net getiri yakalamışsınız (${doubleConfirmedTrades} işlem).`);
    }

    const bestPat = byPattern.find(p => p.count >= 2 && p.netR > 0);
    const worstPat = [...byPattern].reverse().find(p => p.count >= 2 && p.netR < 0);
    if (bestPat) {
        strengths.push(`En verimli formasyonunuz "${bestPat.key}": ${bestPat.count} işlemde %${bestPat.winRate} isabet ve +${bestPat.netR}R.`);
    }
    if (worstPat) {
        leaks.push(`"${worstPat.key}" formasyonunda ${worstPat.count} işlemde %${worstPat.winRate} isabet ve ${worstPat.netR}R kayıp var — bu yapıda daha seçici olun.`);
    }

    const bestTf = byTimeframe.find(t => t.count >= 2 && t.netR > 0);
    const worstTf = [...byTimeframe].reverse().find(t => t.count >= 2 && t.netR < 0);
    if (bestTf) {
        strengths.push(`En güçlü zaman diliminiz ${bestTf.key}: ${bestTf.count} işlemde %${bestTf.winRate} isabet, +${bestTf.netR}R.`);
    }
    if (worstTf && (!bestTf || worstTf.key !== bestTf.key)) {
        leaks.push(`${worstTf.key} zaman dilimi ${worstTf.count} işlemde ${worstTf.netR}R kaybettirmiş — gürültülü vadede işlem sıklığını azaltın.`);
    }

    const bestDir = byDirection.find(d => d.count >= 2 && d.netR > 0);
    const worstDir = [...byDirection].reverse().find(d => d.count >= 2 && d.netR < 0);
    if (bestDir) {
        strengths.push(`${bestDir.key} yönünde güçlü avantajınız var (${bestDir.count} işlem, %${bestDir.winRate} isabet, +${bestDir.netR}R).`);
    }
    if (worstDir && (!bestDir || worstDir.key !== bestDir.key)) {
        leaks.push(`${worstDir.key} yönlü işlemler ${worstDir.netR}R ekside (${worstDir.count} işlem, %${worstDir.winRate} isabet).`);
    }

    if (recentStreakType === 'loss' && recentStreakLen >= 3) {
        leaks.push(`Son ${recentStreakLen} kapanan işleminiz üst üste stop olmuş — seri kırılana kadar işlem başı riski yarıya (0.5R) indirin.`);
    }

    // Aynı sembolde aşırı ısrar (intikam işlemi) tespiti
    const repeatedSym = Object.entries(bySymbolCount).find(([, cnt]) => cnt >= 4);
    if (repeatedSym) {
        const symLosses = closed.filter(x => String(x.symbol || '').toUpperCase() === repeatedSym[0] && !isWinningTrade(x)).length;
        if (symLosses >= 3) {
            leaks.push(`${repeatedSym[0]} hissesinde/coininde ${repeatedSym[1]} kez işlem açıp ${symLosses} kez stop olmuşsunuz — tek sembole takılı kalmayın.`);
        }
    }

    // İsteğe bağlı Toplu Geçmiş Testi özeti
    const batchSummary = Array.isArray(batchBtEntries) && batchBtEntries.length > 0
        ? aggregateBatchBacktest(batchBtEntries)
        : null;

    return {
        totalEntries: entries.length,
        openCount: active.length,
        closedCount,
        wins,
        losses,
        winRate,
        netR,
        expectancyR,
        profitFactor,
        maxDrawdownR: round2(maxDrawdownR),
        maxLossStreak,
        maxWinStreak,
        recentStreakType,
        recentStreakLen,
        byMarket,
        byTimeframe,
        byDirection,
        byPattern,
        byScoreTier,
        leaks,
        strengths,
        batchSummary: batchSummary && batchSummary.closed > 0 ? batchSummary : null
    };
}

/**
 * Yeni bir grafik açıldığında kullanıcının kendi Sinyal Günlüğü hafızasına bakarak
 * anlık kişisel koç ipucu/uyarısı üretir (en az 2 ilgili kapalı işlem gerektirir).
 */
export function getCoachEdgeHintForSetup(analysis, historyStats) {
    if (!analysis || !analysis.pat || !historyStats || historyStats.closedCount < 2) return null;

    const patName = analysis.pat.name;
    const dirKey = analysis.plan && analysis.plan.dir === 'bull'
        ? 'LONG'
        : analysis.plan && analysis.plan.dir === 'bear'
        ? 'SHORT'
        : null;

    // Öncelik 1: Aktif kayıp serisi uyarısı
    if (historyStats.recentStreakType === 'loss' && historyStats.recentStreakLen >= 3) {
        return {
            tone: 'warn',
            badge: '🎓 Koç Risk Freni',
            text: `Son ${historyStats.recentStreakLen} kapanan işleminiz stop oldu. Seri kırılana kadar bu kurulumda yarı risk (0.5R) kullanmanız önerilir.`
        };
    }

    // Öncelik 2: Aynı formasyonda kişisel geçmiş (en az 2 kapalı işlem)
    const patStat = historyStats.byPattern.find(p => p.key === patName && p.count >= 2);
    if (patStat) {
        if (patStat.netR > 0 && patStat.winRate >= 55) {
            return {
                tone: 'good',
                badge: '🎓 Koç Hafızası',
                text: `Kendi günlüğünüzde "${patName}" formasyonunda güçlüsünüz: ${patStat.wins}/${patStat.count} isabet (%${patStat.winRate}, +${patStat.netR}R).`
            };
        }
        if (patStat.netR < 0 && patStat.winRate <= 45) {
            return {
                tone: 'warn',
                badge: '🎓 Koç Uyarısı',
                text: `Günlüğünüzde "${patName}" kurulumları zorlamış: ${patStat.count} işlemde %${patStat.winRate} isabet (${patStat.netR}R). Ek teyit veya retest bekleyin.`
            };
        }
    }

    // Öncelik 3: Yön performansı (LONG / SHORT)
    if (dirKey) {
        const dirStat = historyStats.byDirection.find(d => d.key === dirKey && d.count >= 3);
        if (dirStat) {
            if (dirStat.netR < -1.5 && dirStat.winRate <= 40) {
                return {
                    tone: 'warn',
                    badge: '🎓 Koç Uyarısı',
                    text: `Kişisel günlüğünüzde ${dirKey} işlemleri şu an ekside (${dirStat.count} işlem, %${dirStat.winRate} isabet, ${dirStat.netR}R) — sadece Çifte Onaylıları seçin.`
                };
            }
            if (dirStat.netR >= 2 && dirStat.winRate >= 60) {
                return {
                    tone: 'good',
                    badge: '🎓 Koç Hafızası',
                    text: `Günlüğünüzde ${dirKey} kurulumlarında yüksek veriminiz var (${dirStat.count} işlem, %${dirStat.winRate} isabet, +${dirStat.netR}R).`
                };
            }
        }
    }

    return null;
}

/**
 * Yapay zeka işlem koçuna gönderilecek sistem ve kullanıcı metinlerini hazırlar.
 */
export function buildTradeCoachPrompts(stats, { riskEquity = 10000, riskPct = 1, universeLabel = '' } = {}) {
    const systemPrompt = [
        'Sen son derece dürüst, rakamlara dayalı ve yapıcı bir Kişisel İşlem Koçu Ajanısın.',
        'Görevin: Yatırımcının Sinyal Günlüğü performansını ve (varsa) Toplu Geçmiş Testi verisini inceleyip hangi alışkanlıkların para kazandırdığını, hangilerinin para kaçırdığını yüzüne net şekilde söylemek ve ona özel "5 Altın Kural" yazmaktır.',
        'KURALLAR:',
        '- Sadece verilen gerçek rakamlara dayan, asla istatistik uydurma.',
        '- İşlem sayısı azsa (<10 kapalı işlem) bunu dürüstçe belirt ve erken genelleme yapmadan disiplin odaklı öneri ver.',
        '- Tamamen sade, günlük ve anlaşılır Türkçe kullan (yazılım/kod terimi kullanma).',
        '- YANITINI YALNIZCA AŞAĞIDAKİ GEÇERLİ JSON FORMATINDA VER (başında veya sonunda kod bloğu/açıklama olmasın):',
        '{',
        '  "coachGrade": "A | B | C | D",',
        '  "headline": "Tek cümlelik dürüst teşhis",',
        '  "summary": "2-3 cümlelik genel koç değerlendirmesi",',
        '  "strengths": ["Rakamlı güçlü yön 1", "Rakamlı güçlü yön 2"],',
        '  "leaks": ["Para kaybettiren alışkanlık / kaçak 1", "Kaçak 2"],',
        '  "goldenRules": ["Kural 1", "Kural 2", "Kural 3", "Kural 4", "Kural 5"],',
        '  "nextWeekFocus": "Önümüzdeki hafta odaklanılacak tek net eylem",',
        '  "positionAdvice": "Mevcut seriye ve kasa riskine göre somut risk boyutu önerisi"',
        '}'
    ].join('\n');

    const lines = [
        `KASA PROFİLİ: Kasa ${riskEquity} | İşlem Başı Risk (1R): %${riskPct}`,
        `SİNYAL GÜNLÜĞÜ ÖZETİ: Toplam ${stats.totalEntries} kayıt | Açık: ${stats.openCount} | Kapanan: ${stats.closedCount}`,
        `KAPALI PERFORMANS: Kazanma %${stats.winRate} (${stats.wins} kazanç / ${stats.losses} kayıp) | Net Getiri: ${stats.netR >= 0 ? '+' : ''}${stats.netR}R | İşlem Başı Beklenti: ${stats.expectancyR >= 0 ? '+' : ''}${stats.expectancyR}R | Kâr Faktörü: ${stats.profitFactor}`,
        `SERİ & DÜŞÜŞ: Maks. Düşüş -${stats.maxDrawdownR}R | En Uzun Kayıp Serisi: ${stats.maxLossStreak} | Güncel Seri: ${stats.recentStreakLen > 0 ? `${stats.recentStreakLen} ${stats.recentStreakType === 'win' ? 'kazanç' : 'kayıp'}` : 'Yok'}`
    ];

    const fmtList = arr => arr.map(x => `${x.key}: ${x.count} işlem, %${x.winRate} isabet, ${x.netR >= 0 ? '+' : ''}${x.netR}R`).join(' | ');
    if (stats.byMarket.length) lines.push(`PİYASA KIRILIMI: ${fmtList(stats.byMarket)}`);
    if (stats.byTimeframe.length) lines.push(`VADE KIRILIMI: ${fmtList(stats.byTimeframe)}`);
    if (stats.byDirection.length) lines.push(`YÖN KIRILIMI: ${fmtList(stats.byDirection)}`);
    if (stats.byScoreTier.length) lines.push(`SKOR KIRILIMI: ${fmtList(stats.byScoreTier)}`);
    if (stats.byPattern.length) lines.push(`FORMASYON KIRILIMI: ${fmtList(stats.byPattern.slice(0, 8))}`);

    if (stats.strengths.length) lines.push(`OTOMATİK GÜÇLÜ YÖNLER: ${stats.strengths.join(' ; ')}`);
    if (stats.leaks.length) lines.push(`OTOMATİK TESPİT EDİLEN KAÇAKLAR: ${stats.leaks.join(' ; ')}`);

    if (stats.batchSummary) {
        const b = stats.batchSummary;
        lines.push(`\nTOPLU GEÇMİŞ TESTİ REFERANSI (${universeLabel || 'Son Taranan Piyasa'}): ${b.closed} kapalı işlem | %${b.winRate} isabet | PF ${b.profitFactor} | Net ${b.netR >= 0 ? '+' : ''}${b.netR}R | LONG %${b.byDir.bull.winRate} (${b.byDir.bull.netR}R) vs SHORT %${b.byDir.bear.winRate} (${b.byDir.bear.netR}R)`);
        if (Array.isArray(b.byPatternList) && b.byPatternList.length) {
            const topP = b.byPatternList.slice(0, 3).map(p => `${p.name} (%${p.winRate}, ${p.netR >= 0 ? '+' : ''}${p.netR}R)`).join(', ');
            const weakP = b.byPatternList.slice(-2).map(p => `${p.name} (%${p.winRate}, ${p.netR >= 0 ? '+' : ''}${p.netR}R)`).join(', ');
            lines.push(`GEÇMİŞ TESTİ EN İYİ FORMASYONLAR: ${topP}`);
            lines.push(`GEÇMİŞ TESTİ ZAYIF FORMASYONLAR: ${weakP}`);
        }
    }

    return { systemPrompt, userPrompt: lines.join('\n') };
}

export function buildTradeCoachChatExportText(stats, opts = {}) {
    const { userPrompt } = buildTradeCoachPrompts(stats, opts);
    return [
        'Sen dürüst ve rakamlara dayalı bir Kişisel İşlem Koçusun.',
        'Aşağıdaki Sinyal Günlüğü ve geçmiş testi verilerimi inceleyerek:',
        '1) En çok nerede kazandığımı ve nerede gereksiz para kaçırdığımı açıkça söyle.',
        '2) Bana özel "5 Altın Kural" listesi çıkar.',
        '3) Önümüzdeki hafta tek odaklanmam gereken disiplin hedefini ve risk boyutunu belirt.',
        '',
        userPrompt
    ].join('\n');
}

function normalizeCoachGrade(g) {
    const up = String(g || '').toUpperCase().trim().slice(0, 1);
    return ['A', 'B', 'C', 'D'].includes(up) ? up : 'B';
}

function normalizeStrList(arr, max = 5) {
    if (!Array.isArray(arr)) return [];
    return arr.map(x => String(x || '').replace(/^[-•*\d.)]+\s*/, '').trim()).filter(Boolean).slice(0, max);
}

/**
 * Yapay zekadan dönen İşlem Koçu JSON yanıtını güvenli şekilde ayrıştırır.
 */
export function parseTradeCoachPayload(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;

    let candidate = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    if (first >= 0 && last > first) {
        candidate = candidate.slice(first, last + 1);
    }

    try {
        const obj = JSON.parse(candidate);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            return {
                mode: 'ai',
                coachGrade: normalizeCoachGrade(obj.coachGrade),
                headline: String(obj.headline || 'Kişisel İşlem Koçu Değerlendirmesi').trim(),
                summary: String(obj.summary || '').trim(),
                strengths: normalizeStrList(obj.strengths, 4),
                leaks: normalizeStrList(obj.leaks, 4),
                goldenRules: normalizeStrList(obj.goldenRules, 5),
                nextWeekFocus: String(obj.nextWeekFocus || '').trim(),
                positionAdvice: String(obj.positionAdvice || '').trim()
            };
        }
    } catch (e) {}

    return {
        mode: 'ai',
        coachGrade: 'B',
        headline: 'Kişisel İşlem Koçu Raporu',
        summary: text.replace(/```[\s\S]*?```/g, '').trim().slice(0, 700),
        strengths: [],
        leaks: [],
        goldenRules: [],
        nextWeekFocus: '',
        positionAdvice: ''
    };
}

/**
 * Yapay zeka bağlantısı yoksa veya kapalı işlem sayısı azsa bile
 * gerçek günlük + geçmiş testi verisinden deterministik Kişisel Koç Raporu üretir.
 */
export function buildDeterministicCoachReport(stats, { riskPct = 1 } = {}) {
    const hasClosed = stats.closedCount > 0;
    const hasBatch = Boolean(stats.batchSummary);

    let coachGrade = 'B';
    if (!hasClosed) {
        coachGrade = hasBatch && stats.batchSummary.profitFactor >= 1.3 ? 'B' : 'C';
    } else if (stats.profitFactor >= 1.6 && stats.netR > 0 && stats.leaks.length <= 1) {
        coachGrade = 'A';
    } else if (stats.netR >= 0 && stats.profitFactor >= 1.1) {
        coachGrade = 'B';
    } else if (stats.netR > -3) {
        coachGrade = 'C';
    } else {
        coachGrade = 'D';
    }

    let headline;
    if (!hasClosed && hasBatch) {
        headline = `Kişisel günlüğünüzde henüz kapanan işlem yok — Toplu Geçmiş Testi (${stats.batchSummary.closed} işlem) rehber alınıyor.`;
    } else if (!hasClosed) {
        headline = 'Kişisel koç karnesi için en az 5–10 kapanmış Sinyal Günlüğü işlemi biriktirin.';
    } else if (stats.netR > 0 && stats.profitFactor >= 1.4) {
        headline = `Disiplinli ilerliyorsunuz: ${stats.closedCount} işlemde +${stats.netR}R net getiri ve ${stats.profitFactor} Kâr Faktörü.`;
    } else if (stats.netR >= 0) {
        headline = `Başabaş üstündesiniz (+${stats.netR}R) — birkaç alışkanlık kaçağını kapatarak net verimi hızla artırabilirsiniz.`;
    } else {
        headline = `Gelişim alanı net: ${stats.closedCount} işlemde ${stats.netR}R — önce para kaçıran kurulumları elemeye odaklanın.`;
    }

    const strengths = [...stats.strengths];
    if (!strengths.length && hasBatch && stats.batchSummary.byPatternList.length) {
        const top = stats.batchSummary.byPatternList[0];
        strengths.push(`Geçmiş testinde en yüksek verim "${top.name}" formasyonunda (%${top.winRate} isabet, ${top.netR >= 0 ? '+' : ''}${top.netR}R).`);
    }
    if (!strengths.length) {
        strengths.push('Sinyal Günlüğünü kullanarak işlemlerinizi kayıt altına almanız uzun vadeli disiplinin en önemli adımıdır.');
    }

    const leaks = [...stats.leaks];
    if (!leaks.length && hasClosed && stats.closedCount < 10) {
        leaks.push(`Henüz yalnızca ${stats.closedCount} kapanmış işlem var — istatistiklerin oturması için en az 15–20 işlem aynı kuralla biriktirilmeli.`);
    } else if (!leaks.length && !hasClosed) {
        leaks.push('Henüz kapanmış işlem kaydı yok — açık işlemleri "Canlı Fiyatları Güncelle" ile takip edip sonuçlandırın.');
    }

    const goldenRules = [
        '70 puanın altındaki veya kırılımı henüz kapanmamış yapılarda acele giriş yapmayın.',
        'Önceliği her zaman 🎯 Çifte Onaylı (70+ kırılım + Tahmin A/B aynı yönde) kurulumlara verin.',
        stats.byTimeframe.length && stats.byTimeframe[0].netR > 0
            ? `Ana odağınızı en verimli vadeniz olan ${stats.byTimeframe[0].key} grafiklerinde tutun.`
            : 'Yüksek gürültülü çok kısa vadeler yerine 4 Saatlik ve Günlük grafiklere ağırlık verin.',
        'Bilançoya 0–3 gün kalan hisselerde ve olumsuz haber akışında teknik ne kadar temiz olsa da pas geçin.',
        `Tek işlemde riskinizi %${riskPct} (1R) ile sınırlayın ve aynı sektörde en fazla 2 eşzamanlı pozisyon taşıyın.`
    ];

    const positionAdvice = stats.recentStreakType === 'loss' && stats.recentStreakLen >= 3
        ? `Son ${stats.recentStreakLen} işleminiz stop olduğu için seri kırılana kadar işlem başı riski yarıya (%${(riskPct / 2).toFixed(2)} / 0.5R) çekin.`
        : `Mevcut risk planınız (%${riskPct} / 1R) ile devam edebilirsiniz; kazanç serisinde bile tek işlemde riski artırmayın.`;

    const nextWeekFocus = stats.leaks.length
        ? `Önümüzdeki hafta tek hedef: "${stats.leaks[0]}" kaçağını tamamen sıfırlamak.`
        : 'Önümüzdeki hafta yalnızca 70+ taze ve Çifte Onaylı 3–5 kurulumu seçip günlüğe eksiksiz kaydedin.';

    const summary = hasClosed
        ? `${stats.closedCount} kapanmış işleminizde %${stats.winRate} isabet, ${stats.netR >= 0 ? '+' : ''}${stats.netR}R net getiri ve ${stats.profitFactor} Kâr Faktörü elde ettiniz. Aşağıdaki 5 kurala sadık kalarak gereksiz kayıpları kesebilirsiniz.`
        : 'Sinyal Günlüğünde daha fazla işlem kapandıkça koçunuz kendi verilerinizden çok daha keskin kişisel kurallar çıkaracaktır.';

    return {
        mode: 'deterministic',
        coachGrade,
        headline,
        summary,
        strengths: strengths.slice(0, 4),
        leaks: leaks.slice(0, 4),
        goldenRules,
        nextWeekFocus,
        positionAdvice
    };
}

async function requestWorkerCoachRaw({ workerUrl, provider = 'auto', systemPrompt, userPrompt }) {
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
            ? 'Yapay zeka koçu zaman aşımına uğradı.'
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
        const err = new Error((payload && payload.error) || `Yapay zeka koçu isteği başarısız (HTTP ${res.status})`);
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
 * 4 Adımlı Kişisel İşlem Koçu Ajanını çalıştırır.
 */
export async function runTradeCoachAgent({
    journal = [],
    batchBtEntries = [],
    universeLabel = '',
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
        if (typeof onProgress === 'function') onProgress({ steps: [...steps] });
    };

    // ADIM 1: Günlük verilerini çözümle
    pushStep('audit', 'running', 'Sinyal Günlüğü işlemleri ve kasa risk geçmişiniz taranıyor...');
    const stats = analyzeTradingHistory(journal, batchBtEntries);
    pushStep('audit', 'done', `${stats.totalEntries} kayıt incelendi (${stats.closedCount} kapalı, ${stats.openCount} açık • Net ${stats.netR >= 0 ? '+' : ''}${stats.netR}R)`);
    if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, stats };

    // ADIM 2: Alışkanlık kaçakları ve güçlü yönler
    pushStep('habits', 'running', 'Piyasa, vade, yön, formasyon ve skor kırılımları denetleniyor...');
    pushStep('habits', 'done', `${stats.strengths.length} güçlü alan ve ${stats.leaks.length} geliştirilebilir alışkanlık belirlendi`);
    if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, stats };

    // ADIM 3: Toplu Geçmiş Testi kıyaslaması
    pushStep('bench', 'done', stats.batchSummary
        ? `Toplu Geçmiş Testi (${stats.batchSummary.closed} işlem, %${stats.batchSummary.winRate} isabet) referans olarak eklendi`
        : 'Kişisel Sinyal Günlüğü baz alındı (isterseniz Radarda Toplu Geçmiş Testi çalıştırıp kıyaslayabilirsiniz)');

    const promptOpts = { riskEquity, riskPct, universeLabel };
    const { systemPrompt, userPrompt } = buildTradeCoachPrompts(stats, promptOpts);
    const chatExportText = buildTradeCoachChatExportText(stats, promptOpts);

    // ADIM 4: Yapay Zeka İşlem Koçu Raporu (veya Deterministik Koç Yedeği)
    pushStep('coach', 'running', 'Kişisel İşlem Koçu size özel "5 Altın Kural" raporunu hazırlıyor...');
    let report = null;
    let aiMeta = { provider: '', model: '', fallbackReason: '' };

    try {
        const res = await requestWorkerCoachRaw({ workerUrl, provider, systemPrompt, userPrompt });
        if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, stats };
        report = parseTradeCoachPayload(res.rawText);
        aiMeta = { provider: res.provider, model: res.model, fallbackReason: '' };
        pushStep('coach', 'done', `Kişisel Koç Raporu hazırlandı (${res.provider}${res.model ? ` / ${res.model}` : ''})`);
    } catch (err) {
        if (isCancelled()) return { ok: false, reason: 'CANCELLED', steps, stats };
        report = buildDeterministicCoachReport(stats, { riskPct });
        aiMeta = {
            provider: 'Yerel Koç Motoru',
            model: 'Deterministik Karne',
            fallbackReason: (err && err.message) ? err.message : 'Yapay zeka servisi şu an yanıt vermedi.'
        };
        pushStep('coach', 'warn', `Yapay zeka erişilemedi — yerel koç raporu oluşturuldu (${aiMeta.fallbackReason})`);
    }

    return {
        ok: true,
        generatedAt: Date.now(),
        steps,
        stats,
        report,
        aiMeta,
        chatExportText
    };
}
