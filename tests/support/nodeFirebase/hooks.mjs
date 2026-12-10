// Node testlerinde Firebase CDN modüllerini (gstatic) yerel taklitlere yönlendiren yükleyici kancası.
const base = new URL('./', import.meta.url).href;
export async function resolve(spec, ctx, next) {
    if (spec.includes('firebase-app.js')) return { url: base + 'app.mjs', shortCircuit: true };
    if (spec.includes('firebase-auth.js')) return { url: base + 'auth.mjs', shortCircuit: true };
    if (spec.includes('firebase-firestore.js')) return { url: base + 'firestore.mjs', shortCircuit: true };
    return next(spec, ctx);
}
