// =====================================================================
// YAPAY ZEKA İSTEKLERİ İÇİN KİMLİK (FIREBASE ID TOKEN)
// Worker'ın /ai-analyze ucu, Gemini/OpenAI kotasını yalnızca sahip hesabın
// kullanabilmesi için Firebase kimlik jetonunu doğrular. Jeton, CORS ön
// kontrolünü değiştirmemek (eski Worker'larla uyumlu kalmak) için başlık yerine
// istek gövdesindeki `idToken` alanında gönderilir.
// =====================================================================

let tokenProvider = null;

/** Uygulama açılışında bir kez çağrılır; fn → Promise<string|null> */
export function setAiAuthTokenProvider(fn) {
    tokenProvider = typeof fn === 'function' ? fn : null;
}

/** /ai-analyze gövdesine eklenecek kimlik alanları ({ idToken } veya {}) */
export async function getAiAuthBodyFields() {
    if (!tokenProvider) return {};
    try {
        const token = await tokenProvider();
        return token ? { idToken: String(token) } : {};
    } catch (e) {
        return {};
    }
}

/** Worker'ın kimlik doğrulama hata kodları */
export const AI_AUTH_ERROR_CODES = ['AUTH_REQUIRED', 'AUTH_INVALID', 'AUTH_FORBIDDEN'];
