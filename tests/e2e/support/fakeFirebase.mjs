// Firebase CDN modüllerinin yerine sunulan test taklitleri.
// - Oturum: window.__fakeAuthSignedIn = true ise sahip hesabıyla (OWNER_EMAIL) oturum açılmış sayılır.
// - Firestore: bellek içi; başlangıç verisi window.__fakeFsSeed, güncel durum window.__fakeFs.

export function firebaseStubs(origin, version) {
    const APP = 'export function initializeApp(){ return {}; }';

    const AUTH = `
import { OWNER_EMAIL } from '${origin}/js/cloudSyncUtils.js?v=${version}';
const auth = { currentUser: null };
export function getAuth(){ return auth; }
export class GoogleAuthProvider { setCustomParameters(){} addScope(){} }
export async function signInWithPopup(){ throw new Error('test taklidi: açılır pencere yok'); }
export async function signOut(){ auth.currentUser = null; }
export function onAuthStateChanged(a, cb){
  const u = window.__fakeAuthSignedIn
    ? { uid: 'owner1', email: OWNER_EMAIL, emailVerified: true, displayName: 'Test', photoURL: '', isAnonymous: false, providerData: [] }
    : null;
  auth.currentUser = u;
  setTimeout(() => cb(u), 0);
  return () => {};
}`;

    const FS = `
const store = window.__fakeFs = new Map(Object.entries(window.__fakeFsSeed || {}));
const listeners = [];
const TS = '__serverTimestamp__';
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
function ts(ms){ return { seconds: Math.floor(ms / 1000), nanoseconds: 0, toMillis(){ return ms; }, toDate(){ return new Date(ms); } }; }
function hydrate(v){
  if (v && typeof v === 'object') {
    if (v.__ts) return ts(v.__ts);
    if (Array.isArray(v)) return v.map(hydrate);
    const o = {}; for (const [k, x] of Object.entries(v)) o[k] = hydrate(x); return o;
  }
  return v;
}
function dehydrate(v){
  if (v === TS) return { __ts: Date.now() };
  if (v && typeof v === 'object') {
    if (typeof v.toMillis === 'function') return { __ts: v.toMillis() };
    if (Array.isArray(v)) return v.map(dehydrate);
    const o = {}; for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = dehydrate(x); return o;
  }
  return v;
}
function docSnap(path){
  const raw = store.get(path);
  return { id: path.split('/').pop(), ref: { path }, exists: () => raw !== undefined, data: () => raw === undefined ? undefined : hydrate(clone(raw)), metadata: { hasPendingWrites: false } };
}
function colSnap(path){
  const pre = path + '/';
  const docs = [...store.keys()].filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')).sort().map(docSnap);
  return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f), metadata: { hasPendingWrites: false } };
}
function notify(){ for (const l of listeners) setTimeout(() => l.cb(l.isCol ? colSnap(l.path) : docSnap(l.path)), 0); }
export function getFirestore(){ return {}; }
export function doc(db, ...segs){ return { path: segs.join('/'), isCol: false }; }
export function collection(db, ...segs){ return { path: segs.join('/'), isCol: true }; }
export function query(col){ return col; }
export function where(){ return {}; }
export function limit(){ return {}; }
export function orderBy(){ return {}; }
export async function getDoc(ref){ return docSnap(ref.path); }
export async function getDocs(q){ return colSnap(q.path); }
export async function setDoc(ref, data, opts){
  const next = clone(dehydrate(data));
  store.set(ref.path, opts && opts.merge ? { ...(store.get(ref.path) || {}), ...next } : next);
  notify();
}
export async function updateDoc(ref, patch){
  if (!store.has(ref.path)) { const e = new Error('not-found'); e.code = 'not-found'; throw e; }
  store.set(ref.path, { ...store.get(ref.path), ...clone(dehydrate(patch)) });
  notify();
}
export async function deleteDoc(ref){ store.delete(ref.path); notify(); }
export function onSnapshot(ref, cb){
  const l = { path: ref.path, isCol: ref.isCol, cb };
  listeners.push(l);
  setTimeout(() => cb(ref.isCol ? colSnap(ref.path) : docSnap(ref.path)), 0);
  return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
}
export async function runTransaction(db, fn){
  const writes = [];
  const tx = { get: async ref => docSnap(ref.path), set(ref, data){ writes.push([ref, data]); return tx; } };
  const out = await fn(tx);
  for (const [ref, data] of writes) await setDoc(ref, data);
  return out;
}
export function serverTimestamp(){ return TS; }`;

    return { APP, AUTH, FS };
}
