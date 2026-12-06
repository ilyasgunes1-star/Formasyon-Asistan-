// =====================================================================
// 3 KATMANLI SEMBOL ARAMA SERVİSİ
// 1. Yerel Popüler Sözlük + 2. Binance USDT Kataloğu + 3. Canlı Worker /search
// =====================================================================

import { fetchWithTimeout } from './dataService.js?v=20261206d1';

export const STORAGE_BINANCE_CAT_KEY = 'fta_binance_usdt_cat_v1';
export const BINANCE_CAT_TTL = 24 * 60 * 60 * 1000;

export function normTr(s) {
    return (s || '').toLowerCase()
        .replace(/ı/g, 'i').replace(/İ/g, 'i')
        .replace(/ğ/g, 'g').replace(/ü/g, 'u')
        .replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c');
}

export const LOCAL_SYMBOLS = [
    { symbol: 'THYAO.IS', name: 'Türk Hava Yolları', exch: 'BIST', cat: 'BIST', kw: 'thy turk hava yollari havacilik' },
    { symbol: 'ASELS.IS', name: 'Aselsan Elektronik', exch: 'BIST', cat: 'BIST', kw: 'aselsan savunma' },
    { symbol: 'TUPRS.IS', name: 'Tüpraş Petrol Rafinerileri', exch: 'BIST', cat: 'BIST', kw: 'tupras rafineri enerji' },
    { symbol: 'GARAN.IS', name: 'Garanti BBVA', exch: 'BIST', cat: 'BIST', kw: 'garanti banka' },
    { symbol: 'AKBNK.IS', name: 'Akbank', exch: 'BIST', cat: 'BIST', kw: 'akbank banka' },
    { symbol: 'ISCTR.IS', name: 'İş Bankası (C)', exch: 'BIST', cat: 'BIST', kw: 'is bankasi isctr banka' },
    { symbol: 'YKBNK.IS', name: 'Yapı Kredi Bankası', exch: 'BIST', cat: 'BIST', kw: 'yapi kredi banka' },
    { symbol: 'KCHOL.IS', name: 'Koç Holding', exch: 'BIST', cat: 'BIST', kw: 'koc holding' },
    { symbol: 'SAHOL.IS', name: 'Sabancı Holding', exch: 'BIST', cat: 'BIST', kw: 'sabanci holding' },
    { symbol: 'SISE.IS', name: 'Şişecam', exch: 'BIST', cat: 'BIST', kw: 'sisecam cam' },
    { symbol: 'EREGL.IS', name: 'Erdemir Ereğli Demir Çelik', exch: 'BIST', cat: 'BIST', kw: 'erdemir eregli demir celik' },
    { symbol: 'BIMAS.IS', name: 'BİM Birleşik Mağazalar', exch: 'BIST', cat: 'BIST', kw: 'bim market perakende' },
    { symbol: 'FROTO.IS', name: 'Ford Otosan', exch: 'BIST', cat: 'BIST', kw: 'ford otosan otomotiv' },
    { symbol: 'TOASO.IS', name: 'Tofaş Oto Fabrikaları', exch: 'BIST', cat: 'BIST', kw: 'tofas otomotiv' },
    { symbol: 'TCELL.IS', name: 'Turkcell İletişim', exch: 'BIST', cat: 'BIST', kw: 'turkcell telekom' },
    { symbol: 'TTKOM.IS', name: 'Türk Telekom', exch: 'BIST', cat: 'BIST', kw: 'turk telekom' },
    { symbol: 'PGSUS.IS', name: 'Pegasus Hava Taşımacılığı', exch: 'BIST', cat: 'BIST', kw: 'pegasus havacilik' },
    { symbol: 'MGROS.IS', name: 'Migros Ticaret', exch: 'BIST', cat: 'BIST', kw: 'migros market' },
    { symbol: 'SASA.IS', name: 'SASA Polyester', exch: 'BIST', cat: 'BIST', kw: 'sasa polyester' },
    { symbol: 'HEKTS.IS', name: 'Hektaş Ticaret', exch: 'BIST', cat: 'BIST', kw: 'hektas tarim' },
    { symbol: 'ASTOR.IS', name: 'Astor Enerji', exch: 'BIST', cat: 'BIST', kw: 'astor enerji' },
    { symbol: 'KONTR.IS', name: 'Kontrolmatik Teknoloji', exch: 'BIST', cat: 'BIST', kw: 'kontrolmatik enerji' },
    { symbol: 'MIATK.IS', name: 'MİA Teknoloji', exch: 'BIST', cat: 'BIST', kw: 'mia teknoloji yazilim' },
    { symbol: 'XU100.IS', name: 'BIST 100 Endeksi', exch: 'BIST', cat: 'Endeks', kw: 'bist100 borsa istanbul endeks' },
    { symbol: 'NVDA', name: 'NVIDIA Corporation', exch: 'NASDAQ', cat: 'ABD', kw: 'nvidia ekran karti yapay zeka ai gpu' },
    { symbol: 'AAPL', name: 'Apple Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'apple iphone mac' },
    { symbol: 'MSFT', name: 'Microsoft Corporation', exch: 'NASDAQ', cat: 'ABD', kw: 'microsoft windows azure' },
    { symbol: 'TSLA', name: 'Tesla, Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'tesla elon musk elektrikli arac' },
    { symbol: 'AMZN', name: 'Amazon.com, Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'amazon aws' },
    { symbol: 'GOOGL', name: 'Alphabet Inc. (Google)', exch: 'NASDAQ', cat: 'ABD', kw: 'google alphabet youtube' },
    { symbol: 'META', name: 'Meta Platforms, Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'meta facebook instagram' },
    { symbol: 'AMD', name: 'Advanced Micro Devices', exch: 'NASDAQ', cat: 'ABD', kw: 'amd islemci cip' },
    { symbol: 'PLTR', name: 'Palantir Technologies', exch: 'NYSE', cat: 'ABD', kw: 'palantir ai veri' },
    { symbol: 'IREN', name: 'IREN Limited', exch: 'NASDAQ', cat: 'ABD', kw: 'iren iris energy bitcoin madencilik ai datacenter' },
    { symbol: 'NFLX', name: 'Netflix, Inc.', exch: 'NASDAQ', cat: 'ABD', kw: 'netflix dizi film' },
    { symbol: 'ASML', name: 'ASML Holding N.V.', exch: 'NASDAQ', cat: 'ABD', kw: 'asml yari iletken cip' },
    { symbol: 'SPY', name: 'SPDR S&P 500 ETF', exch: 'NYSE', cat: 'ETF', kw: 'sp500 s&p 500 abd endeks' },
    { symbol: 'QQQ', name: 'Invesco QQQ (Nasdaq 100)', exch: 'NASDAQ', cat: 'ETF', kw: 'nasdaq 100 teknoloji etf' },
    { symbol: 'GLD', name: 'SPDR Gold Shares (Altın ETF)', exch: 'NYSE', cat: 'Emtia', kw: 'altin gold ons xau' },
    { symbol: 'GC=F', name: 'Altın Vadeli (Gold Futures)', exch: 'COMEX', cat: 'Emtia', kw: 'altin gold ons xauusd' },
    { symbol: 'SI=F', name: 'Gümüş Vadeli (Silver Futures)', exch: 'COMEX', cat: 'Emtia', kw: 'gumus silver xagusd' },
    { symbol: 'CL=F', name: 'Ham Petrol (WTI Crude)', exch: 'NYMEX', cat: 'Emtia', kw: 'petrol oil brent wti' },
    { symbol: 'TRY=X', name: 'Dolar / Türk Lirası (USD/TRY)', exch: 'FOREX', cat: 'Döviz', kw: 'dolar usd try kur' },
    { symbol: 'EURTRY=X', name: 'Euro / Türk Lirası (EUR/TRY)', exch: 'FOREX', cat: 'Döviz', kw: 'euro eur try kur' },
    { symbol: 'BTCUSDT', name: 'Bitcoin / USDT', exch: 'Binance', cat: 'Kripto', kw: 'bitcoin btc kripto' },
    { symbol: 'ETHUSDT', name: 'Ethereum / USDT', exch: 'Binance', cat: 'Kripto', kw: 'ethereum eth kripto' },
    { symbol: 'SOLUSDT', name: 'Solana / USDT', exch: 'Binance', cat: 'Kripto', kw: 'solana sol kripto' },
    { symbol: 'XRPUSDT', name: 'Ripple / USDT', exch: 'Binance', cat: 'Kripto', kw: 'ripple xrp' },
    { symbol: 'AVAXUSDT', name: 'Avalanche / USDT', exch: 'Binance', cat: 'Kripto', kw: 'avalanche avax' },
    { symbol: 'THEUSDT', name: 'Thena / USDT', exch: 'Binance', cat: 'Kripto', kw: 'thena the' },
];

export async function preloadBinanceCatalog() {
    try {
        const cached = localStorage.getItem(STORAGE_BINANCE_CAT_KEY);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && Date.now() - parsed.ts < BINANCE_CAT_TTL && Array.isArray(parsed.list)) {
                return parsed.list;
            }
        }
    } catch (e) {}

    try {
        const r = await fetchWithTimeout('https://data-api.binance.vision/api/v3/exchangeInfo', 8000);
        if (!r.ok) return [];
        const data = await r.json();
        const list = (data.symbols || [])
            .filter(s => s.status === 'TRADING' && s.quoteAsset === 'USDT')
            .map(s => ({
                symbol: s.symbol,
                name: `${s.baseAsset} / USDT`,
                exch: 'Binance',
                cat: 'Kripto',
                kw: `${s.baseAsset.toLowerCase()} ${s.symbol.toLowerCase()} kripto`
            }));
        try {
            localStorage.setItem(STORAGE_BINANCE_CAT_KEY, JSON.stringify({ ts: Date.now(), list }));
        } catch (e) {}
        return list;
    } catch (e) {
        return [];
    }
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
            x.quoteType === 'CURRENCY'
        ))
        .map(x => ({
            symbol: x.symbol,
            name: x.shortname || x.longname || x.symbol,
            exch: x.exchDisp || x.exchange || '',
            cat: x.quoteType || '',
            kw: `${x.symbol} ${x.shortname || ''} ${x.longname || ''}`
        }));
}
