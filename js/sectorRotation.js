// =====================================================================
// ABD SEKTÖR LİDERLİĞİ PUSULASI (SECTOR ROTATION & RELATIVE STRENGTH)
// 11 Resmî S&P 500 Sektör ETF'i + SMH (Yarı İletken) vs SPY (20g / 60g RS + EMA50)
// Lider sektördeki lider ABD hissesini öne çıkarır (O'Neil / Minervini disiplini)
// =====================================================================

export const US_SECTOR_ETFS = [
    { etf: 'SMH',  name: 'Yarı İletken',  short: 'Çip',       color: 'cyan' },
    { etf: 'XLK',  name: 'Teknoloji',     short: 'Teknoloji', color: 'sky' },
    { etf: 'XLC',  name: 'İletişim',      short: 'İletişim',  color: 'indigo' },
    { etf: 'XLY',  name: 'Tüketim/Büy.',  short: 'Tüketim',   color: 'purple' },
    { etf: 'XLF',  name: 'Finans',        short: 'Finans',    color: 'emerald' },
    { etf: 'XLI',  name: 'Sanayi/Sav.',   short: 'Sanayi',    color: 'amber' },
    { etf: 'XLV',  name: 'Sağlık',        short: 'Sağlık',    color: 'teal' },
    { etf: 'XLE',  name: 'Enerji',        short: 'Enerji',    color: 'orange' },
    { etf: 'XLU',  name: 'Altyapı/Güç',   short: 'Altyapı',   color: 'yellow' },
    { etf: 'XLP',  name: 'Temel Tük.',    short: 'Temel Tük.',color: 'slate' },
    { etf: 'XLB',  name: 'Hammadde',      short: 'Hammadde',  color: 'lime' },
    { etf: 'XLRE', name: 'GYO',           short: 'GYO',       color: 'pink' }
];

const SECTOR_GROUPS = {
    SMH: [
        'NVDA', 'AVGO', 'AMD', 'TSM', 'ASML', 'MU', 'ARM', 'QCOM', 'TXN', 'AMAT',
        'LRCX', 'KLAC', 'ADI', 'MRVL', 'INTC', 'NXPI', 'ON', 'MCHP', 'MPWR', 'GFS',
        'ALAB', 'CRDO', 'COHR', 'LITE', 'FN', 'CAMT', 'ONTO', 'LSCC', 'SMCI', 'SNDK',
        'WDC', 'STX', 'TER', 'ENTG', 'MKSI', 'SWKS', 'ACLS', 'AMBA', 'AMKR', 'KLIC',
        'MTSI', 'MXL', 'RMBS', 'SITM', 'SMTC', 'VECO', 'SMH'
    ],
    XLK: [
        'AAPL', 'MSFT', 'ORCL', 'CRM', 'ADBE', 'INTU', 'NOW', 'PLTR', 'CRWD', 'PANW',
        'SNPS', 'CDNS', 'ANET', 'CSCO', 'IBM', 'ACN', 'FTNT', 'APP', 'DELL',
        'NET', 'SNOW', 'DDOG', 'MDB', 'ZS', 'S', 'TEAM', 'WDAY', 'ADSK', 'ROP',
        'CTSH', 'CDW', 'FICO', 'GDDY', 'TYL', 'KEYS', 'HPQ', 'HPE', 'NTAP',
        'ZBRA', 'TRMB', 'OKTA', 'DOCU', 'DT', 'ESTC', 'GTLB', 'IOT', 'KVYO', 'PATH',
        'TWLO', 'U', 'NBIS', 'AI', 'SOUN', 'APLD', 'CORZ', 'IREN', 'CIFR', 'CLS',
        'VRSN', 'FFIV', 'GEN', 'LOGI', 'MANH', 'MNDY', 'NTNX', 'PCTY', 'PEGA', 'PTC',
        'QLYS', 'RBRK', 'TENB', 'DOCN', 'ASAN', 'BILL', 'BOX', 'BRZE', 'DBX', 'FRSH',
        'FSLY', 'GLOB', 'SHOP', 'XLK', 'IGV'
    ],
    XLC: [
        'META', 'GOOGL', 'GOOG', 'NFLX', 'TMUS', 'DIS', 'CMCSA', 'T', 'VZ', 'CHTR',
        'EA', 'TTWO', 'WBD', 'LYV', 'MTCH', 'NWS', 'NWSA', 'FOX', 'FOXA', 'OMC',
        'RDDT', 'SPOT', 'RBLX', 'PINS', 'SNAP', 'ROKU', 'TTD', 'BIDU', 'TCOM', 'GRAB',
        'SE', 'SIRI', 'NXST', 'NYT', 'XLC'
    ],
    XLY: [
        'AMZN', 'TSLA', 'HD', 'MCD', 'LOW', 'NKE', 'SBUX', 'BKNG', 'TJX', 'MAR',
        'HLT', 'CMG', 'ORLY', 'AZO', 'ROST', 'ABNB', 'DASH', 'RCL', 'CCL',
        'NCLH', 'LVS', 'WYNN', 'MGM', 'GM', 'F', 'APTV', 'BWA', 'DECK', 'LULU',
        'ULTA', 'TSCO', 'BBY', 'DPZ', 'DRI', 'YUM', 'EBAY', 'EXPE', 'GRMN', 'LEN',
        'DHI', 'PHM', 'NVR', 'KBH', 'MHO', 'POOL', 'TPR', 'RL', 'HAS', 'MAT',
        'CAVA', 'BROS', 'WING', 'SHAK', 'CVNA', 'ONON', 'CROX', 'ANF', 'BURL', 'FIVE',
        'CHWY', 'DKNG', 'DUOL', 'MELI', 'BABA', 'PDD', 'JD', 'XPEV', 'LI', 'RIVN',
        'LYFT', 'CART', 'EAT', 'BOOT', 'DKS', 'AEO', 'XLY', 'XHB'
    ],
    XLF: [
        'BRK-B', 'JPM', 'V', 'MA', 'BAC', 'WFC', 'GS', 'MS', 'SPGI', 'BLK',
        'AXP', 'C', 'SCHW', 'CB', 'MMC', 'PGR', 'BX', 'KKR', 'APO', 'ICE',
        'CME', 'MCO', 'AON', 'AJG', 'USB', 'PNC', 'TFC', 'COF', 'AIG', 'MET',
        'PRU', 'TRV', 'ALL', 'AFL', 'HIG', 'ACGL', 'WRB', 'CINF', 'PYPL', 'FI',
        'FIS', 'GPN', 'CPAY', 'NDAQ', 'CBOE', 'BK', 'STT', 'NTRS', 'TROW', 'AMP',
        'RJF', 'DFS', 'SYF', 'FITB', 'HBAN', 'RF', 'KEY', 'CFG', 'MTB', 'PFG',
        'HOOD', 'COIN', 'SOFI', 'AFRM', 'UPST', 'NU', 'XYZ', 'TOST', 'IBKR',
        'ALLY', 'ARES', 'JEF', 'LPLA', 'EWBC',
        'FUTU', 'XLF', 'KRE'
    ],
    XLI: [
        'GE', 'CAT', 'RTX', 'HON', 'UNP', 'UBER', 'BA', 'DE', 'LMT', 'ETN',
        'ADP', 'UPS', 'FDX', 'CSX', 'NSC', 'GD', 'NOC', 'LHX', 'TDG', 'HWM',
        'GEV', 'VRT', 'PH', 'EMR', 'ITW', 'CMI', 'PCAR', 'CTAS', 'FAST', 'ODFL',
        'URI', 'PWR', 'GWW', 'AME', 'ROK', 'IR', 'OTIS', 'CARR', 'TT', 'JCI',
        'WM', 'RSG', 'VRSK', 'EFX', 'PAYX', 'DAL', 'UAL', 'LUV', 'JBHT', 'CHRW',
        'AXON', 'LDOS', 'SAIC', 'PSN', 'BWXT', 'KTOS', 'AVAV', 'RKLB', 'ASTS', 'LUNR',
        'PL', 'JOBY', 'ACHR', 'CW', 'ATI', 'EME', 'FIX', 'MOD', 'MTZ', 'NVT',
        'XPO', 'SAIA', 'FTAI', 'WWD', 'DY', 'FLR', 'ACM', 'AIR', 'XLI', 'ITA'
    ],
    XLV: [
        'LLY', 'UNH', 'JNJ', 'ABBV', 'MRK', 'TMO', 'ABT', 'DHR', 'PFE', 'AMGN',
        'ISRG', 'SYK', 'BSX', 'VRTX', 'REGN', 'GILD', 'BMY', 'ELV', 'CI', 'CVS',
        'MCK', 'COR', 'CAH', 'HCA', 'MDT', 'ZTS', 'BDX', 'EW', 'IDXX', 'IQV',
        'A', 'MTD', 'WAT', 'RMD', 'DXCM', 'PODD', 'GEHC', 'HUM', 'CNC', 'MOH',
        'BIIB', 'MRNA', 'ILMN', 'ALGN', 'HOLX', 'HSIC', 'DGX', 'LH', 'BAX', 'ZBH',
        'HIMS', 'VKTX', 'ALNY', 'INSM', 'NVO', 'AXSM', 'CRSP', 'EXAS', 'EXEL', 'INCY',
        'LNTH', 'NBIX', 'PCVX', 'RGEN', 'ROIV', 'RXRX', 'RVMD', 'SMMT', 'UTHR', 'MEDP',
        'DOCS', 'HALO', 'IONS', 'KRYS', 'BMRN', 'ACAD', 'ADMA', 'TEM', 'XLV', 'XBI'
    ],
    XLE: [
        'XOM', 'CVX', 'COP', 'EOG', 'SLB', 'MPC', 'PSX', 'VLO', 'OXY', 'WMB',
        'OKE', 'KMI', 'TRGP', 'FANG', 'HAL', 'BKR', 'DVN', 'CTRA', 'EQT', 'EXE',
        'APA', 'TPL', 'AR', 'AROC', 'CNX', 'DINO', 'MTDR', 'OVV', 'PR', 'RRC',
        'PAA', 'XLE', 'XOP', 'USO'
    ],
    XLU: [
        'NEE', 'SO', 'DUK', 'CEG', 'VST', 'SRE', 'AEP', 'D', 'PCG', 'EXC',
        'XEL', 'ED', 'PEG', 'WEC', 'AWK', 'DTE', 'ETR', 'ES', 'FE', 'PPL',
        'AEE', 'CMS', 'CNP', 'ATO', 'NI', 'LNT', 'EVRG', 'NRG', 'PNW', 'AES',
        'OKLO', 'SMR', 'TLN', 'CCJ', 'LEU', 'UEC', 'UUUU', 'BE', 'FSLR', 'ENPH',
        'NXT', 'FLNC', 'XLU'
    ],
    XLP: [
        'WMT', 'COST', 'PG', 'KO', 'PEP', 'PM', 'MO', 'MDLZ', 'CL', 'TGT',
        'KR', 'SYY', 'KMB', 'GIS', 'KDP', 'MNST', 'HSY', 'KHC', 'STZ',
        'ADM', 'BG', 'CHD', 'CLX', 'EL', 'KVUE', 'MKC', 'SJM', 'TSN', 'CAG',
        'CPB', 'HRL', 'TAP', 'BF-B', 'CCEP', 'DLTR', 'DG', 'SFM', 'CELH', 'ELF',
        'CASY', 'XLP'
    ],
    XLB: [
        'LIN', 'SHW', 'APD', 'ECL', 'FCX', 'NEM', 'CTVA', 'DD', 'DOW', 'NUE',
        'STLD', 'VMC', 'MLM', 'PPG', 'ALB', 'IFF', 'LYB', 'CF', 'MOS', 'CE',
        'EMN', 'FMC', 'BALL', 'PKG', 'IP', 'AMCR', 'AVY', 'SW', 'CLF', 'MP',
        'HL', 'AA', 'CENX', 'CMC', 'KGC', 'PAAS', 'XLB'
    ],
    XLRE: [
        'PLD', 'AMT', 'EQIX', 'WELL', 'DLR', 'PSA', 'O', 'SPG', 'CCI', 'VICI',
        'EXR', 'AVB', 'EQR', 'CBRE', 'CSGP', 'SBAC', 'WY', 'VTR', 'IRM', 'INVH',
        'ESS', 'MAA', 'UDR', 'ARE', 'BXP', 'HST', 'KIM', 'REG', 'FRT', 'DOC',
        'GLPI', 'LAMR', 'XLRE'
    ]
};

export const US_TICKER_SECTOR_MAP = {};
for (const [etf, tickers] of Object.entries(SECTOR_GROUPS)) {
    for (const t of tickers) {
        if (!US_TICKER_SECTOR_MAP[t]) US_TICKER_SECTOR_MAP[t] = etf;
    }
}

const YAHOO_SECTOR_TO_ETF = {
    'technology': 'XLK',
    'communication services': 'XLC',
    'consumer cyclical': 'XLY',
    'financial services': 'XLF',
    'industrials': 'XLI',
    'healthcare': 'XLV',
    'energy': 'XLE',
    'utilities': 'XLU',
    'consumer defensive': 'XLP',
    'basic materials': 'XLB',
    'real estate': 'XLRE'
};

export function getSectorEtfMeta(etf) {
    return US_SECTOR_ETFS.find(s => s.etf === etf) || null;
}

/**
 * Bir ABD hissesi veya ETF'inin bağlı olduğu sektör ETF kodunu döndürür.
 */
export function resolveStockSectorEtf(symbol, yahooSectorName = '') {
    const clean = String(symbol || '').toUpperCase().trim();
    if (!clean) return null;
    if (US_TICKER_SECTOR_MAP[clean]) return US_TICKER_SECTOR_MAP[clean];
    const norm = String(yahooSectorName || '').toLowerCase().trim();
    if (norm && YAHOO_SECTOR_TO_ETF[norm]) return YAHOO_SECTOR_TO_ETF[norm];
    return null;
}

function calcReturnPct(bars, lookback) {
    if (!Array.isArray(bars) || bars.length <= lookback) return null;
    const prev = Number(bars[bars.length - 1 - lookback] && bars[bars.length - 1 - lookback].close);
    const cur = Number(bars[bars.length - 1] && bars[bars.length - 1].close);
    if (!Number.isFinite(prev) || prev <= 0 || !Number.isFinite(cur) || cur <= 0) return null;
    return Number((((cur - prev) / prev) * 100).toFixed(2));
}

function calcLastEma(bars, period = 50) {
    if (!Array.isArray(bars) || bars.length < period) return null;
    let sum = 0;
    for (let i = 0; i < period; i++) sum += Number(bars[i].close) || 0;
    let ema = sum / period;
    const k = 2 / (period + 1);
    for (let i = period; i < bars.length; i++) {
        ema = (Number(bars[i].close) || ema) * k + ema * (1 - k);
    }
    return Number.isFinite(ema) ? ema : null;
}

/**
 * 12 ABD Sektör ETF'ini SPY karşısında 20g/60g Göreceli Güç (RS) ve EMA50 trendine göre sıralar.
 *
 * @param {Object<string, Array>} sectorBarsMap  { SMH: bars[], XLK: bars[], ... }
 * @param {Array} spyBars
 */
export function rankUsSectors(sectorBarsMap = {}, spyBars = []) {
    const spyArr = Array.isArray(spyBars) ? spyBars : [];
    const spyLastTime = spyArr.length ? Number(spyArr[spyArr.length - 1].time) : null;
    const trimTo = (arr, endTime) => {
        if (!Number.isFinite(endTime)) return arr;
        let k = arr.length;
        while (k > 0 && Number(arr[k - 1].time) > endTime) k--;
        return k === arr.length ? arr : arr.slice(0, k);
    };

    const list = [];
    for (const meta of US_SECTOR_ETFS) {
        const bars = sectorBarsMap[meta.etf];
        if (!Array.isArray(bars) || bars.length < 25) continue;
        const lastClose = Number(bars[bars.length - 1].close);
        // O5: RS, ETF ile SPY'nin ortak son tarihine kadar ve aynı mum sayısıyla ölçülür (canlı/eksik mum farkı karışmaz)
        const etfLastTime = Number(bars[bars.length - 1].time);
        const endTime = Number.isFinite(spyLastTime) && Number.isFinite(etfLastTime) ? Math.min(spyLastTime, etfLastTime) : null;
        const etfAl = trimTo(bars, endTime);
        const spyAl = trimTo(spyArr, endTime);
        const w60 = Math.min(60, etfAl.length - 1, Math.max(1, spyAl.length - 1));
        const ret20 = calcReturnPct(etfAl, 20);
        const ret60 = calcReturnPct(etfAl, w60);
        const spyRet20 = calcReturnPct(spyAl, 20) ?? 0;
        const spyRet60 = calcReturnPct(spyAl, w60) ?? 0;
        const ema50 = calcLastEma(bars, 50);
        const above50 = Number.isFinite(ema50) ? lastClose >= ema50 : null;
        const rs20 = ret20 !== null ? Number((ret20 - spyRet20).toFixed(1)) : 0;
        const rs60 = ret60 !== null ? Number((ret60 - spyRet60).toFixed(1)) : 0;
        const score = Number((0.55 * rs20 + 0.45 * rs60 + (above50 === true ? 2.5 : above50 === false ? -2.5 : 0)).toFixed(2));

        list.push({
            etf: meta.etf,
            name: meta.name,
            short: meta.short,
            close: lastClose,
            ret20: ret20 ?? 0,
            ret60: ret60 ?? 0,
            rs20,
            rs60,
            above50,
            score,
            rank: 0,
            tier: 'neutral',
            tierLabel: 'Nötr'
        });
    }

    list.sort((a, b) => b.score - a.score);
    const total = list.length;
    const byEtf = {};
    list.forEach((item, idx) => {
        item.rank = idx + 1;
        if (item.rank <= 3 && item.above50 !== false && item.score > 0) {
            item.tier = 'leader';
            item.tierLabel = 'Lider';
        } else if (item.rank > Math.max(3, total - 3) || (item.above50 === false && item.rs20 < -1.5)) {
            item.tier = 'lagging';
            item.tierLabel = 'Zayıf';
        } else {
            item.tier = 'neutral';
            item.tierLabel = 'Nötr';
        }
        byEtf[item.etf] = item;
    });

    const leaders = list.filter(x => x.tier === 'leader');
    const lagging = list.filter(x => x.tier === 'lagging');

    return {
        ready: list.length >= 4,
        updatedAt: Date.now(),
        spyRet20: calcReturnPct(spyArr, 20) ?? 0,
        spyRet60: calcReturnPct(spyArr, 60) ?? 0,
        list,
        byEtf,
        leaders,
        lagging
    };
}

/**
 * Tek bir ABD hissesi için sektör liderliği rozeti / bağlamı döndürür.
 * dir === 'bear' iken zayıf sektör destekleyici (emerald), lider sektör uyarıcı (rose) döner.
 */
export function getStockSectorBadgeInfo(symbol, sectorReport, yahooSectorName = '', dir = 'bull') {
    if (!sectorReport || !sectorReport.ready) return null;
    const etf = resolveStockSectorEtf(symbol, yahooSectorName);
    if (!etf || !sectorReport.byEtf[etf]) return null;
    const sec = sectorReport.byEtf[etf];
    const rsTxt = `${sec.rs20 >= 0 ? '+' : ''}${sec.rs20}% vs SPY (20g)`;
    const isBear = String(dir || 'bull').toLowerCase() === 'bear';
    if (sec.tier === 'leader') {
        if (isBear) {
            return {
                ...sec,
                shortBadge: `⚠ ${sec.etf} #${sec.rank}`,
                fullBadge: `⚠ Lider Sektör (Short Uyarısı): ${sec.name} (${sec.etf} #${sec.rank})`,
                tone: 'rose',
                tip: `${sec.name} (${sec.etf}) şu an en güçlü #${sec.rank} ABD sektörü (${rsTxt}, EMA50 üstünde). Lider sektörde Short işlemleri kurumsal alım akışına karşıdır — yüksek squeeze riski.`
            };
        }
        return {
            ...sec,
            shortBadge: `🔥 ${sec.etf} #${sec.rank}`,
            fullBadge: `🔥 Lider Sektör: ${sec.name} (${sec.etf} #${sec.rank})`,
            tone: 'emerald',
            tip: `${sec.name} (${sec.etf}) şu an en güçlü #${sec.rank} ABD sektörü (${rsTxt}, EMA50 üstünde). Lider sektördeki kırılımlar kurumsal akış desteğiyle daha yüksek devam potansiyeli taşır.`
        };
    }
    if (sec.tier === 'lagging') {
        if (isBear) {
            return {
                ...sec,
                shortBadge: `✅ ${sec.etf} #${sec.rank}`,
                fullBadge: `✅ Zayıf Sektör (Short Desteği): ${sec.name} (${sec.etf} #${sec.rank})`,
                tone: 'emerald',
                tip: `${sec.name} (${sec.etf}) şu an zayıf sektörler arasında (#${sec.rank}, ${rsTxt}). Zayıf sektördeki Short kırılımları zayıf kurumsal talep tarafından desteklenir.`
            };
        }
        return {
            ...sec,
            shortBadge: `🧊 ${sec.etf} #${sec.rank}`,
            fullBadge: `🧊 Zayıf Sektör: ${sec.name} (${sec.etf} #${sec.rank})`,
            tone: 'rose',
            tip: `${sec.name} (${sec.etf}) şu an zayıf sektörler arasında (#${sec.rank}, ${rsTxt}). Zayıf sektördeki Long kırılımlarda sahte kırılım riski daha yüksektir — seçici olun.`
        };
    }
    return {
        ...sec,
        shortBadge: `${sec.etf} #${sec.rank}`,
        fullBadge: `📊 Sektör: ${sec.name} (${sec.etf} #${sec.rank})`,
        tone: 'slate',
        tip: `${sec.name} (${sec.etf}) şu an orta/nötr güçte (#${sec.rank}, ${rsTxt}).`
    };
}

/**
 * Tarama sonuçlarından veya hisse EMA50 durumlarından sektör bazlı dinamik breadth (% EMA50 üstü) hesaplar.
 * @param {Array<{symbol:string, aboveEma50?:boolean, yahooSectorName?:string}>} items
 */
export function computeSectorBreadthMap(items = []) {
    const acc = {};
    for (const it of (items || [])) {
        if (!it || !it.symbol || typeof it.aboveEma50 !== 'boolean') continue;
        const etf = resolveStockSectorEtf(it.symbol, it.yahooSectorName || '');
        if (!etf) continue;
        if (!acc[etf]) acc[etf] = { total: 0, above: 0 };
        acc[etf].total++;
        if (it.aboveEma50) acc[etf].above++;
    }
    const out = {};
    for (const [etf, st] of Object.entries(acc)) {
        const pct = st.total > 0 ? Number(((st.above / st.total) * 100).toFixed(1)) : 0;
        out[etf] = { etf, total: st.total, above: st.above, above50Pct: pct };
    }
    return out;
}

/**
 * Canlı 1W / 4H (Faz 4 C3/C4) için dinamik sektör breadth (> %50 EMA50 üstü) kalkanı.
 * - Öncelik 1: `breadthMap[etf]` (en az 3 hisse, ya da oybirlikli 2 hisse ölçüldüyse `above50Pct > minBreadthPct`)
 * - Öncelik 2: `sectorReport.byEtf[etf].above50` (sektör ETF'i EMA50 üstündeyse true)
 * - Sektör eşleşmesi yoksa veya veri henüz hazır değilse (non-US / emtia vb.) engellemez (`pass: true`).
 */
export function isSectorBreadthBullish(symbol, sectorReport = null, opts = {}) {
    const minPct = Number.isFinite(opts.minBreadthPct) ? opts.minBreadthPct : 50;
    const yahooSectorName = opts.yahooSectorName || '';
    const etf = resolveStockSectorEtf(symbol, yahooSectorName);
    if (!etf) {
        return { pass: true, etf: null, breadthPct: null, source: 'exempt', reason: 'Sektör eşleşmesi yok (muaf)' };
    }
    const bMap = opts.breadthMap || (sectorReport && sectorReport.breadthByEtf) || null;
    const bEntry = bMap && bMap[etf];
    // O5: 2 hisselik örneklemde 1/1 bölünme (%50) tek hisseye bağlı; ancak oybirliği (0/2, 2/2) karar verir,
    // aksi hâlde ETF EMA50'ye düşülür
    const bTotal = bEntry ? (bEntry.total || 0) : 0;
    const bDecisive = bTotal >= 3 || (bTotal === 2 && (bEntry.above === 0 || bEntry.above === 2));
    if (bEntry && Number.isFinite(bEntry.above50Pct) && bDecisive) {
        const pass = bEntry.above50Pct > minPct;
        return {
            pass,
            etf,
            breadthPct: bEntry.above50Pct,
            total: bEntry.total,
            above: bEntry.above,
            source: 'constituents',
            reason: pass
                ? `${etf} sektör breadth %${bEntry.above50Pct} (>%${minPct})`
                : `${etf} sektör breadth %${bEntry.above50Pct} (<=%${minPct} kalkan)`
        };
    }
    const sec = sectorReport && sectorReport.ready && sectorReport.byEtf ? sectorReport.byEtf[etf] : null;
    if (sec && typeof sec.above50 === 'boolean') {
        const pass = sec.above50 === true;
        return {
            pass,
            etf,
            breadthPct: pass ? 100 : 0,
            source: 'etf_ema50',
            reason: pass
                ? `${etf} ETF EMA50 üstünde`
                : `${etf} ETF EMA50 altında (sektör kalkanı)`
        };
    }
    return { pass: true, etf, breadthPct: null, source: 'unready', reason: `${etf} sektör verisi henüz hazır değil` };
}
