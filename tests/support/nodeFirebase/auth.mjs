// Sahip hesabıyla oturum açılmış sayılan Firebase Auth taklidi.
import { OWNER_EMAIL } from '../../../js/cloudSyncUtils.js';
export function getAuth() { return { currentUser: null }; }
export class GoogleAuthProvider { setCustomParameters() {} addScope() {} }
export async function signInWithPopup() {}
export async function signOut() {}
export function onAuthStateChanged(a, cb) {
    const u = { uid: 'owner1', email: OWNER_EMAIL, emailVerified: true, displayName: 'Test', photoURL: '', isAnonymous: false, providerData: [] };
    a.currentUser = u;
    setTimeout(() => cb(u), 0);
    return () => {};
}
