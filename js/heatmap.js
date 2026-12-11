// Piyasa ısı haritası: şerit listeleri, dönem kıyası ve renk kademesi (saf modül, DOM'a dokunmaz).
import { localTime } from './session.js?v=20261211a10';

export const HEAT_PERIODS = Object.freeze(['1d', '1w', '1m']);
export const PERIOD_LABELS = Object.freeze({ '1d': '1G', '1w': '1H', '1m': '1A' });
/** Kıyas günü hangi saat dilimine göre: Binance günlük mumları UTC 00:00'da açılır. */
export const HEAT_TZ = Object.freeze({ us: 'America/New_York', bist: 'Europe/Istanbul', crypto: 'UTC' });

const item = grup => ([symbol, etiket]) => Object.freeze({ symbol, etiket, grup });

export const HEATMAP_SETS = Object.freeze({
    us: Object.freeze([
        ...[['^GSPC', 'S&P 500'], ['^IXIC', 'Nasdaq'], ['^NDX', 'Nasdaq 100'], ['^DJI', 'Dow'], ['^RUT', 'Russell 2000'], ['^VIX', 'VIX']].map(item('endeks')),
        ...[['XLK', 'Teknoloji'], ['XLF', 'Finans'], ['XLV', 'Sağlık'], ['XLY', 'İsteğe Bağlı'], ['XLP', 'Temel Tüketim'],
            ['XLE', 'Enerji'], ['XLI', 'Sanayi'], ['XLB', 'Malzeme'], ['XLU', 'Kamu Hizm.'], ['XLRE', 'Gayrimenkul'],
            ['XLC', 'İletişim'], ['SMH', 'Yarı İletken']].map(item('sektor'))
    ]),
    bist: Object.freeze([
        ...[['XU100', 'BIST 100'], ['XU030', 'BIST 30'], ['XU050', 'BIST 50'], ['XUTUM', 'BIST Tüm']].map(item('endeks')),
        ...[['XBANK', 'Banka'], ['XUSIN', 'Sınai'], ['XHOLD', 'Holding'], ['XUHIZ', 'Hizmetler'], ['XELKT', 'Elektrik'], ['XGIDA', 'Gıda'],
            ['XULAS', 'Ulaştırma'], ['XTCRT', 'Ticaret'], ['XMANA', 'Metal Ana'], ['XKMYA', 'Kimya'], ['XINSA', 'İnşaat'],
            ['XILTM', 'İletişim'], ['XUTEK', 'Teknoloji'], ['XSGRT', 'Sigorta'], ['XGMYO', 'GYO'], ['XTEKS', 'Tekstil']].map(item('sektor'))
    ]),
    crypto: Object.freeze([
        ['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['BNB', 'BNB'], ['XRP', 'XRP'], ['SOL', 'Solana'],
        ['TRX', 'Tron'], ['HYPE', 'Hyperliquid'], ['ZEC', 'Zcash'], ['DOGE', 'Dogecoin'], ['LINK', 'Chainlink'],
        ['ADA', 'Cardano'], ['XLM', 'Stellar'], ['BCH', 'Bitcoin Cash'], ['NEAR', 'NEAR'], ['LTC', 'Litecoin'],
        ['AVAX', 'Avalanche'], ['SUI', 'Sui'], ['UNI', 'Uniswap'], ['HBAR', 'Hedera'], ['SHIB', 'Shiba Inu'],
        ['TAO', 'Bittensor'], ['QNT', 'Quant'], ['PEPE', 'Pepe'], ['AAVE', 'Aave'], ['ENA', 'Ethena'],
        ['JST', 'JUST'], ['ONDO', 'Ondo'], ['ASTER', 'Aster'], ['DOT', 'Polkadot'], ['SKY', 'Sky'],
        ['MORPHO', 'Morpho'], ['ALGO', 'Algorand'], ['ICP', 'ICP'], ['PUMP', 'Pump.fun'], ['WLD', 'Worldcoin'],
        ['ETC', 'Eth Classic'], ['ARB', 'Arbitrum'], ['NIGHT', 'Midnight'], ['POL', 'Polygon'], ['JUP', 'Jupiter'],
        ['RENDER', 'Render'], ['ATOM', 'Cosmos'], ['NEXO', 'Nexo'], ['INJ', 'Injective'], ['CAKE', 'PancakeSwap'],
        ['ZRO', 'LayerZero'], ['STX', 'Stacks'], ['DASH', 'Dash'], ['VET', 'VeChain'], ['ETHFI', 'Ether.fi']
    ].map(item('coin')))
});

const pad = n => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' tarihini 1 hafta ya da 1 takvim ayı geri kaydırır (ay sonu hedef ayın son gününe sınırlanır). */
export function shiftDate(ymd, period) {
    const [y, m, d] = ymd.split('-').map(Number);
    if (period === '1w') {
        const t = new Date(Date.UTC(y, m - 1, d - 7));
        return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
    }
    const lastDay = new Date(Date.UTC(y, m - 1, 0)).getUTCDate(); // önceki ayın gün sayısı
    const t = new Date(Date.UTC(y, m - 2, Math.min(d, lastDay)));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/**
 * Takvimle kıyas kapanışı: bugünden 1 hafta / 1 ay önceki ya da ondan önceki son günlük kapanış.
 * Seri hedef tarihten sonra başlıyorsa (yetersiz geçmiş, ör. eski Worker) null. Bugünün çubuğu asla seçilmez.
 */
export function referenceClose(series, now, tz, period) {
    if (!series || !Array.isArray(series.t) || !series.t.length) return null;
    const target = shiftDate(localTime(now, tz).ymd, period);
    const ymd = i => localTime(new Date(series.t[i] * 1000), tz).ymd;
    if (ymd(0) > target) return null;
    let found = null;
    for (let i = 0; i < series.t.length; i++) {
        if (ymd(i) > target) break;
        found = series.c[i];
    }
    return typeof found === 'number' ? found : null;
}

/** Dönem değişimi (oran): 1G kaynağın günlük/24s değişimi, 1H/1A canlı fiyat ÷ kıyas − 1. */
export function changeFor(period, quote, ref) {
    if (period === '1d') return quote?.degisim ?? null;
    return quote && typeof quote.fiyat === 'number' && ref ? quote.fiyat / ref - 1 : null;
}

const THRESHOLD = { '1d': 0.03, '1w': 0.06, '1m': 0.12 };
const NEUTRAL = 0.001;

/** Renk kademesi: null (veri yok), 0 (nötr) ya da ±1…±4; eşikte ve üstünde ±4. */
export function heatLevel(degisim, period) {
    if (typeof degisim !== 'number' || !Number.isFinite(degisim)) return null;
    const a = Math.abs(degisim);
    if (a < NEUTRAL) return 0;
    const step = THRESHOLD[period] / 4;
    const lvl = Math.min(4, Math.max(1, Math.ceil(a / step - 1e-9)));
    return degisim > 0 ? lvl : -lvl;
}
