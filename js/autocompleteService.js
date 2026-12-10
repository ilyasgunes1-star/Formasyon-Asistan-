// =====================================================================
// 3 KATMANLI SEMBOL ARAMA SERVİSİ
// 1. Yerel Popüler Sözlük + 2. Binance USDT Kataloğu + 3. Canlı Worker /search
// =====================================================================

import { fetchWithTimeout } from './dataService.js?v=20261210a6';

export const STORAGE_BINANCE_CAT_KEY = 'fta_binance_usdt_cat_v1';
export const BINANCE_CAT_TTL = 24 * 60 * 60 * 1000;

export function normTr(s) {
    return (s || '').toLowerCase()
        .replace(/ı/g, 'i').replace(/İ/g, 'i')
        .replace(/ğ/g, 'g').replace(/ü/g, 'u')
        .replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c');
}

export const LOCAL_SYMBOLS = [
    { symbol: 'NVDA', name: 'NVIDIA Corporation', exch: 'NASDAQ', cat: 'ABD', kw: 'nvidia ekran karti yapay zeka ai gpu' },
    { symbol: 'AAPL', name: 'Apple Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'apple iphone mac' },
    { symbol: 'MSFT', name: 'Microsoft Corporation', exch: 'NASDAQ', cat: 'ABD', kw: 'microsoft windows azure' },
    { symbol: 'AMZN', name: 'Amazon.com, Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'amazon aws e-ticaret' },
    { symbol: 'META', name: 'Meta Platforms, Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'meta facebook instagram' },
    { symbol: 'GOOGL', name: 'Alphabet Inc. (Google)', exch: 'NASDAQ', cat: 'ABD', kw: 'google alphabet youtube' },
    { symbol: 'TSLA', name: 'Tesla, Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'tesla elon musk elektrikli arac' },
    { symbol: 'AVGO', name: 'Broadcom Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'broadcom cip yari iletken ai' },
    { symbol: 'AMD', name: 'Advanced Micro Devices', exch: 'NASDAQ', cat: 'ABD', kw: 'amd islemci cip' },
    { symbol: 'PLTR', name: 'Palantir Technologies', exch: 'NASDAQ', cat: 'ABD', kw: 'palantir ai veri savunma' },
    { symbol: 'NFLX', name: 'Netflix, Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'netflix dizi film' },
    { symbol: 'TSM', name: 'Taiwan Semiconductor (ADR)', exch: 'NYSE', cat: 'ABD', kw: 'tsmc yari iletken cip' },
    { symbol: 'ASML', name: 'ASML Holding N.V.', exch: 'NASDAQ', cat: 'ABD', kw: 'asml yari iletken cip' },
    { symbol: 'MU', name: 'Micron Technology', exch: 'NASDAQ', cat: 'ABD', kw: 'micron bellek dram hbm' },
    { symbol: 'ARM', name: 'Arm Holdings plc', exch: 'NASDAQ', cat: 'ABD', kw: 'arm islemci cip' },
    { symbol: 'CRWD', name: 'CrowdStrike Holdings', exch: 'NASDAQ', cat: 'ABD', kw: 'crowdstrike siber guvenlik' },
    { symbol: 'PANW', name: 'Palo Alto Networks', exch: 'NASDAQ', cat: 'ABD', kw: 'palo alto siber guvenlik' },
    { symbol: 'APP', name: 'AppLovin Corporation', exch: 'NASDAQ', cat: 'ABD', kw: 'applovin mobil reklam ai' },
    { symbol: 'HOOD', name: 'Robinhood Markets', exch: 'NASDAQ', cat: 'ABD', kw: 'robinhood fintech broker' },
    { symbol: 'COIN', name: 'Coinbase Global', exch: 'NASDAQ', cat: 'ABD', kw: 'coinbase fintech' },
    { symbol: 'MSTR', name: 'Strategy (MicroStrategy)', exch: 'NASDAQ', cat: 'ABD', kw: 'microstrategy strategy' },
    { symbol: 'RKLB', name: 'Rocket Lab USA', exch: 'NASDAQ', cat: 'ABD', kw: 'rocket lab uzay roket savunma' },
    { symbol: 'IREN', name: 'IREN Limited', exch: 'NASDAQ', cat: 'ABD', kw: 'iren ai datacenter veri merkezi' },
    { symbol: 'OKLO', name: 'Oklo Inc.', exch: 'NYSE', cat: 'ABD', kw: 'oklo nukleer enerji' },
    { symbol: 'VRT', name: 'Vertiv Holdings', exch: 'NYSE', cat: 'ABD', kw: 'vertiv veri merkezi sogutma' },
    { symbol: 'SOFI', name: 'SoFi Technologies', exch: 'NASDAQ', cat: 'ABD', kw: 'sofi fintech banka' },
    { symbol: 'HIMS', name: 'Hims & Hers Health', exch: 'NYSE', cat: 'ABD', kw: 'hims saglik telemed' },
    { symbol: 'LLY', name: 'Eli Lilly and Company', exch: 'NYSE', cat: 'ABD', kw: 'eli lilly ilac saglik' },
    { symbol: 'JPM', name: 'JPMorgan Chase & Co.', exch: 'NYSE', cat: 'ABD', kw: 'jpmorgan banka finans' },
    { symbol: 'SPY', name: 'SPDR S&P 500 ETF', exch: 'NYSE', cat: 'ETF', kw: 'sp500 s&p 500 abd endeks' },
    { symbol: 'QQQ', name: 'Invesco QQQ (Nasdaq 100)', exch: 'NASDAQ', cat: 'ETF', kw: 'nasdaq 100 teknoloji etf' },
    { symbol: 'IWM', name: 'iShares Russell 2000 ETF', exch: 'NYSE', cat: 'ETF', kw: 'russell 2000 kucuk olcek etf' },
    { symbol: 'SMH', name: 'VanEck Semiconductor ETF', exch: 'NASDAQ', cat: 'ETF', kw: 'yari iletken cip etf' },
    { symbol: 'XLK', name: 'Technology Select Sector SPDR', exch: 'NYSE', cat: 'ETF', kw: 'teknoloji sektor etf' },
    { symbol: 'XLF', name: 'Financial Select Sector SPDR', exch: 'NYSE', cat: 'ETF', kw: 'finans banka sektor etf' },
    { symbol: 'XLE', name: 'Energy Select Sector SPDR', exch: 'NYSE', cat: 'ETF', kw: 'enerji petrol sektor etf' },
    { symbol: 'XLI', name: 'Industrial Select Sector SPDR', exch: 'NYSE', cat: 'ETF', kw: 'sanayi savunma sektor etf' },
    { symbol: 'XLV', name: 'Health Care Select Sector SPDR', exch: 'NYSE', cat: 'ETF', kw: 'saglik ilac sektor etf' },
    { symbol: 'ITA', name: 'iShares U.S. Aerospace & Defense ETF', exch: 'NYSE', cat: 'ETF', kw: 'havacilik savunma etf' },
    { symbol: 'GLD', name: 'SPDR Gold Shares (Altın ETF)', exch: 'NYSE', cat: 'ETF', kw: 'altin gold etf' },
    { symbol: 'SLV', name: 'iShares Silver Trust (Gümüş ETF)', exch: 'NYSE', cat: 'ETF', kw: 'gumus silver etf' },
    { symbol: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', exch: 'NASDAQ', cat: 'ETF', kw: 'tahvil hazine faiz etf' },
    { symbol: 'IBIT', name: 'iShares Bitcoin Trust ETF', exch: 'NASDAQ', cat: 'ETF', kw: 'bitcoin etf blackrock' }
];

// ABD odaklı sürümde Binance kataloğu yüklenmez (geriye uyumlu boş dönüş)
export async function preloadBinanceCatalog() {
    return [];
}

export function rankSuggestions(q, binanceCatalog = [], remoteList = []) {
    const nq = normTr(q).trim();
    const merged = new Map();

    function addItem(item, boost) {
        const key = item.symbol.toUpperCase();
        const ns = normTr(item.symbol);
        const nn = normTr(item.name);
        const nk = normTr(item.kw || '');
        let sc = boost;
        if (!nq) sc += 5;
        else if (ns === nq) sc += 120;
        else if (ns.startsWith(nq)) sc += 90;
        else if (nn.startsWith(nq)) sc += 75;
        else if (ns.includes(nq) || nn.includes(nq) || nk.includes(nq)) sc += 50;
        else return;
        const prev = merged.get(key);
        if (!prev || sc > prev._sc) merged.set(key, { ...item, _sc: sc });
    }

    LOCAL_SYMBOLS.forEach(x => addItem(x, 20));
    (binanceCatalog || []).forEach(x => addItem(x, 8));
    (remoteList || []).forEach(x => addItem(x, 15));

    return [...merged.values()].sort((a, b) => b._sc - a._sc).slice(0, 14);
}

export async function searchRemoteYahoo(workerUrl, query) {
    if (!workerUrl || !query || query.trim().length < 2) return [];
    const base = workerUrl.replace(/\/+$/, '');
    const r = await fetchWithTimeout(`${base}/search?q=${encodeURIComponent(query.trim())}`, 5000);
    if (!r.ok) return [];
    const data = await r.json();
    return (data.quotes || [])
        .filter(x => x && x.symbol && (
            x.quoteType === 'EQUITY' ||
            x.quoteType === 'ETF' ||
            x.quoteType === 'INDEX' ||
            x.quoteType === 'FUTURE' ||
            x.quoteType === 'CURRENCY' ||
            x.quoteType === 'CRYPTOCURRENCY'
        ))
        .map(x => ({
            symbol: x.symbol,
            name: x.shortname || x.longname || x.symbol,
            exch: x.exchDisp || x.exchange || '',
            cat: x.quoteType === 'CRYPTOCURRENCY' ? 'Kripto' : (x.quoteType || ''),
            kw: `${x.symbol} ${x.shortname || ''} ${x.longname || ''}`
        }));
}
