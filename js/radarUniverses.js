// =====================================================================
// PİYASA TARAMA EVRENLERİ (FAVORİLER, NASDAQ 100, S&P 500, BIST 100, KRİPTO 50)
// =====================================================================

const RAW_NASDAQ_100 = [
    'AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'AVGO', 'GOOGL', 'GOOG', 'TSLA', 'COST',
    'NFLX', 'AMD', 'TMUS', 'CSCO', 'PEP', 'LIN', 'ADBE', 'QCOM', 'TXN', 'INTU',
    'ISRG', 'AMGN', 'CMCSA', 'AMAT', 'HON', 'BKNG', 'VRTX', 'PANW', 'ADP', 'SBUX',
    'GILD', 'MU', 'ADI', 'LRCX', 'MELI', 'KLAC', 'SNPS', 'CDNS', 'REGN', 'MDLZ',
    'PYPL', 'CRWD', 'MAR', 'ASML', 'CTAS', 'ORLY', 'CSX', 'FTNT', 'PCAR', 'CHTR',
    'ABNB', 'ROP', 'NXPI', 'MRNA', 'MNST', 'AEP', 'PAYX', 'FANG', 'ROST', 'KDP',
    'FAST', 'ODFL', 'EA', 'CCEP', 'VRSK', 'EXC', 'XEL', 'KHC', 'DDOG', 'IDXX',
    'TEAM', 'BKR', 'GEHC', 'CTSH', 'CSGP', 'ON', 'DXCM', 'CDW', 'GFS', 'BIIB',
    'TTWO', 'WBD', 'ILMN', 'MCHP', 'ZS', 'TTD', 'MDB', 'PDD', 'AZN', 'ARM',
    'CEG', 'DASH', 'PLTR', 'APP', 'MSTR', 'AXON', 'SHOP', 'COIN', 'INTC', 'SMCI'
];

const RAW_SP500_TOP = [
    'AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'GOOGL', 'BRK-B', 'LLY', 'AVGO', 'JPM',
    'TSLA', 'WMT', 'UNH', 'V', 'XOM', 'MA', 'ORCL', 'PG', 'COST', 'HD',
    'JNJ', 'ABBV', 'BAC', 'NFLX', 'KO', 'CRM', 'CVX', 'MRK', 'AMD', 'PEP',
    'TMO', 'LIN', 'ACN', 'MCD', 'CSCO', 'ADBE', 'WFC', 'GE', 'ABT', 'PM',
    'IBM', 'QCOM', 'NOW', 'CAT', 'TXN', 'INTU', 'ISRG', 'GS', 'MS', 'RTX',
    'SPGI', 'AMGN', 'PFE', 'BLK', 'HON', 'BKNG', 'NEE', 'AXP', 'LOW', 'UBER',
    'UNP', 'C', 'SYK', 'TJX', 'ETN', 'LMT', 'PGR', 'COP', 'SCHW', 'BSX',
    'BA', 'DE', 'BMY', 'DIS', 'SBUX', 'PANW', 'PLTR', 'CRWD', 'SO', 'DUK'
];

const RAW_BIST_100 = [
    'THYAO.IS', 'GARAN.IS', 'AKBNK.IS', 'YKBNK.IS', 'ISCTR.IS', 'KCHOL.IS', 'SAHOL.IS', 'TUPRS.IS', 'ASELS.IS', 'BIMAS.IS',
    'EREGL.IS', 'SISE.IS', 'FROTO.IS', 'TOASO.IS', 'TCELL.IS', 'TTKOM.IS', 'PGSUS.IS', 'MGROS.IS', 'AEFES.IS', 'CCOLA.IS',
    'ENKAI.IS', 'SASA.IS', 'HEKTS.IS', 'PETKM.IS', 'KRDMD.IS', 'KOZAL.IS', 'KOZAA.IS', 'IPEKE.IS', 'GUBRF.IS', 'VESTL.IS',
    'ARCLK.IS', 'TAVHL.IS', 'DOAS.IS', 'TTRAK.IS', 'OTKAR.IS', 'ULKER.IS', 'SOKM.IS', 'ASTOR.IS', 'KONTR.IS', 'ALFAS.IS',
    'GESAN.IS', 'SMRTG.IS', 'CWENE.IS', 'EUPWR.IS', 'MIATK.IS', 'ENJSA.IS', 'AKSEN.IS', 'ODAS.IS', 'ZOREN.IS', 'AYDEM.IS',
    'EKGYO.IS', 'ISGYO.IS', 'TRGYO.IS', 'ALARK.IS', 'DOHOL.IS', 'TKFEN.IS', 'AGHOL.IS', 'BERA.IS', 'BRYAT.IS', 'BRSAN.IS',
    'CIMSA.IS', 'AKCNS.IS', 'OYAKC.IS', 'BUCIM.IS', 'KONYA.IS', 'EGEEN.IS', 'KCAER.IS', 'ISDMR.IS', 'VESBE.IS', 'KORDS.IS',
    'MAVI.IS', 'VAKBN.IS', 'HALKB.IS', 'TSKB.IS', 'SKBNK.IS', 'ISMEN.IS', 'ANHYT.IS', 'AKGRT.IS', 'TURSG.IS', 'AGESA.IS',
    'MPARK.IS', 'LKMNH.IS', 'DEVA.IS', 'ECILC.IS', 'SELEC.IS', 'LOGO.IS', 'ARDYZ.IS', 'REEDR.IS', 'TABGD.IS', 'KLSER.IS',
    'KMPUR.IS', 'CANTE.IS', 'BSOKE.IS', 'BTCIM.IS', 'YEOTK.IS', 'SDTTR.IS', 'CLEBI.IS', 'RGYAS.IS', 'GWIND.IS', 'BIOEN.IS'
];

const RAW_CRYPTO_50 = [
    'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT', 'ADAUSDT', 'TRXUSDT', 'AVAXUSDT', 'LINKUSDT',
    'SHIBUSDT', 'TONUSDT', 'XLMUSDT', 'SUIUSDT', 'DOTUSDT', 'HBARUSDT', 'BCHUSDT', 'LTCUSDT', 'UNIUSDT', 'NEARUSDT',
    'APTUSDT', 'ICPUSDT', 'AAVEUSDT', 'RENDERUSDT', 'FETUSDT', 'TAOUSDT', 'ARBUSDT', 'OPUSDT', 'FILUSDT', 'ATOMUSDT',
    'ETCUSDT', 'INJUSDT', 'VETUSDT', 'ALGOUSDT', 'IMXUSDT', 'STXUSDT', 'GRTUSDT', 'SEIUSDT', 'TIAUSDT', 'WLDUSDT',
    'JUPUSDT', 'PYTHUSDT', 'LDOUSDT', 'RUNEUSDT', 'PENDLEUSDT', 'ONDOUSDT', 'ENAUSDT', 'PEPEUSDT', 'WIFUSDT', 'BONKUSDT'
];

function dedupeSymbols(list) {
    const seen = new Set();
    const out = [];
    for (const raw of list) {
        const s = String(raw || '').toUpperCase().trim();
        if (!s || seen.has(s)) continue;
        seen.add(s);
        out.push(s);
    }
    return out;
}

export const RADAR_UNIVERSES = [
    {
        id: 'favorites',
        label: '⭐ Favorilerim',
        shortLabel: 'Favoriler',
        description: 'Kendi favori listenizdeki tüm semboller',
        sourceHint: 'auto',
        symbols: null
    },
    {
        id: 'nasdaq100',
        label: '🇺🇸 Nasdaq 100',
        shortLabel: 'Nasdaq 100',
        description: 'Nasdaq-100 endeksindeki 100 büyük teknoloji ve büyüme hissesi',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_NASDAQ_100)
    },
    {
        id: 'sp500_top',
        label: '🏛️ S&P 500 Öne Çıkanlar',
        shortLabel: 'S&P 500',
        description: 'ABD S&P 500 endeksinin en yüksek hacimli 80 lider şirketi',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_SP500_TOP)
    },
    {
        id: 'bist100',
        label: '🇹🇷 BIST 100',
        shortLabel: 'BIST 100',
        description: 'Borsa İstanbul 100 endeksindeki 100 hisse',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_BIST_100)
    },
    {
        id: 'crypto50',
        label: '🪙 Kripto Top 50',
        shortLabel: 'Kripto 50',
        description: 'Binance üzerinde en yüksek likiditeye sahip 50 kripto para',
        sourceHint: 'binance',
        symbols: dedupeSymbols(RAW_CRYPTO_50)
    }
];

export function getRadarUniverse(universeId) {
    return RADAR_UNIVERSES.find(u => u.id === universeId) || RADAR_UNIVERSES[0];
}

export function getRadarUniverseSymbols(universeId, favorites = []) {
    const u = getRadarUniverse(universeId);
    if (u.id === 'favorites') {
        return dedupeSymbols(Array.isArray(favorites) ? favorites : []);
    }
    return u.symbols ? [...u.symbols] : [];
}

/**
 * Radar sonuçlarını puan ve kırılım önceliğine göre sıralar ve uygular.
 * Varsayılan olarak yalnızca 70+ güçlü fırsatları süzüp döndürür.
 */
export function filterAndSortRadarResults(results, { onlyStrong70 = true, minScore = 70 } = {}) {
    const list = Array.isArray(results) ? [...results] : [];
    list.sort((a, b) => {
        if (a.error && !b.error) return 1;
        if (!a.error && b.error) return -1;
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        return Number(b.hasBreakout) - Number(a.hasBreakout);
    });
    if (onlyStrong70) {
        return list.filter(x => !x.error && Number(x.totalScore) >= minScore);
    }
    return list;
}
