// Bellek içi Firestore taklidi. Aynı süreçteki tüm "cihazlar" globalThis.__fs deposunu paylaşır.
// runTransaction iyimser eşzamanlılıkla çalışır: okuma ile yazma arasında belge değiştiyse yeniden dener.
const G = globalThis.__fs || (globalThis.__fs = { store: new Map(), ver: new Map(), listeners: [], retries: 0 });
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const tick = ms => new Promise(r => setTimeout(r, ms));
const bump = path => G.ver.set(path, (G.ver.get(path) || 0) + 1);
function docSnap(path) {
    const raw = G.store.get(path);
    return { id: path.split('/').pop(), exists: () => raw !== undefined, data: () => clone(raw), metadata: { hasPendingWrites: false } };
}
function colSnap(path) {
    const pre = path + '/';
    const docs = [...G.store.keys()].filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')).sort().map(docSnap);
    return { docs, size: docs.length, forEach: f => docs.forEach(f), metadata: { hasPendingWrites: false } };
}
function notify() { for (const l of G.listeners) setTimeout(() => l.cb(l.isCol ? colSnap(l.path) : docSnap(l.path)), 5); }
export function getFirestore() { return {}; }
export function doc(db, ...s) { return { path: s.join('/'), isCol: false }; }
export function collection(db, ...s) { return { path: s.join('/'), isCol: true }; }
export function query(c) { return c; }
export function where() { return {}; }
export function limit() { return {}; }
export async function getDoc(r) { await tick(2); return docSnap(r.path); }
export async function getDocs(q) { return colSnap(q.path); }
export async function setDoc(r, d) { await tick(2); bump(r.path); G.store.set(r.path, clone(d)); notify(); }
export async function updateDoc(r, p) { bump(r.path); G.store.set(r.path, { ...G.store.get(r.path), ...clone(p) }); notify(); }
export async function deleteDoc(r) { bump(r.path); G.store.delete(r.path); notify(); }
export function onSnapshot(r, cb) {
    const l = { path: r.path, isCol: r.isCol, cb };
    G.listeners.push(l);
    setTimeout(() => cb(r.isCol ? colSnap(r.path) : docSnap(r.path)), 0);
    return () => { const i = G.listeners.indexOf(l); if (i >= 0) G.listeners.splice(i, 1); };
}
export async function runTransaction(db, fn) {
    for (let attempt = 0; attempt < 5; attempt++) {
        const reads = new Map();
        const writes = [];
        const tx = {
            get: async r => { await tick(2); reads.set(r.path, G.ver.get(r.path) || 0); return docSnap(r.path); },
            set(r, d) { writes.push([r, d]); return tx; }
        };
        const out = await fn(tx);
        await tick(2);
        if ([...reads].some(([p, v]) => (G.ver.get(p) || 0) !== v)) { G.retries++; continue; }
        for (const [r, d] of writes) { bump(r.path); G.store.set(r.path, clone(d)); }
        if (writes.length) notify();
        return out;
    }
    throw new Error('transaction failed');
}
export function serverTimestamp() { return { __ts: Date.now() }; }
