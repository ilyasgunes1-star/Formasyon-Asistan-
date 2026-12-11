// Grafik alanındaki hata mesajı (saf modül): piyasaya ve hata koduna göre metin ve önerilen eylemler.
// eylemler: 'worker' (Worker Ayarla penceresi), 'tekrar' (yeniden yükle).

/** { market, hata, symbol } → { metin, eylemler } */
export function statusMessage({ market, hata, symbol }) {
    const crypto = market === 'crypto';
    if (hata === 'bulunamadi') return { metin: `${symbol} bulunamadı`, eylemler: [] };
    if (hata === 'worker-yok') {
        return crypto
            ? { metin: "Binance'e ulaşılamadı. Yedek kaynak için Worker'ı ayarlayın.", eylemler: ['worker', 'tekrar'] }
            : { metin: "Hisse verisi için Worker'ı ayarlayın", eylemler: ['worker'] };
    }
    if (!crypto) return { metin: "Worker'a ulaşılamadı. Adresi ve kurulumu kontrol edin.", eylemler: ['worker', 'tekrar'] };
    return { metin: 'Veri alınamadı, kısa süre sonra yeniden denenecek', eylemler: ['tekrar'] };
}
