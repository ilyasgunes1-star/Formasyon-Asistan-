// Veri katmanı hatası: kod ∈ 'worker-yok' | 'bulunamadi' | 'ag' | 'http'.
export class DataError extends Error {
    constructor(kod, message = kod) {
        super(message);
        this.name = 'DataError';
        this.kod = kod;
    }
}
