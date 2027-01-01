import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
  onAuthStateChanged
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  connectFirestoreEmulator,
  Firestore
} from 'firebase/firestore';
import { connectFirestoreEmulator as connectDirect, initializeFirestore as initializeDirect } from 'firebase/firestore/lite';
import type { FirebaseTarget, FirebaseTargetName } from '../../firebaseTarget';

/**
 * The server (or the build) writes the Firebase project into the page; see firebaseTarget.ts.
 * There is deliberately no fallback: starting on the wrong project could split someone's data.
 */
function readFirebaseTarget(): FirebaseTarget {
  let target: FirebaseTarget | null = null;
  try {
    target = JSON.parse(document.getElementById('ti-firebase-target')?.textContent || 'null');
  } catch {}
  const c = target?.config;
  if (!target?.name || !c?.projectId || !c.appId || !c.apiKey || !c.authDomain || !c.firestoreDatabaseId) {
    throw new Error('This page has no valid Firebase settings (ti-firebase-target). Reload, or rebuild the app.');
  }
  return target;
}

const firebaseTarget = readFirebaseTarget();
const firebaseConfig = firebaseTarget.config;

export const firebaseTargetName: FirebaseTargetName = firebaseTarget.name;

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

/**
 * Firestore is the single source of truth for every signed-in athlete.
 *
 * - persistentLocalCache keeps a full copy on the device (IndexedDB), so the app
 *   opens instantly, works offline, and queues writes until the network returns.
 * - ignoreUndefinedProperties stops a stray `undefined` deep inside a workout from
 *   making the whole save fail.
 */
function createFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        ignoreUndefinedProperties: true
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch (err) {
    // Already initialised (hot reload) or IndexedDB unavailable (private mode): fall back safely.
    try {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    } catch {
      console.warn('[Firebase] Persistent cache unavailable, using memory cache:', err);
      return initializeFirestore(
        app,
        { localCache: memoryLocalCache(), ignoreUndefinedProperties: true },
        firebaseConfig.firestoreDatabaseId
      );
    }
  }
}

export const db = createFirestore();
export const auth = getAuth(app);

let direct: ReturnType<typeof initializeDirect> | undefined;

/**
 * A plain connection to the same database: no cache, no queue, and it only answers once the cloud
 * did. `db` stops for good, until a reload, as soon as the browser refuses one of its localStorage
 * writes; this one uses no storage at all, so it still works then.
 */
export function directDb() {
  if (!direct) {
    direct = initializeDirect(app, { ignoreUndefinedProperties: true }, firebaseConfig.firestoreDatabaseId);
    if (firebaseTargetName === 'emulator') connectDirect(direct, '127.0.0.1', 8080);
  }
  return direct;
}

// Local testing against the Firebase Emulator Suite
if (firebaseTargetName === 'emulator') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export async function signInWithGoogle(): Promise<FirebaseUser> {
  const googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFromFirebase(): Promise<void> {
  await signOut(auth);
}

export function subscribeToFirebaseAuth(callback: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

/** Resolves once Firebase has restored (or ruled out) the saved session. */
export function waitForFirebaseAuth(): Promise<FirebaseUser | null> {
  return new Promise(resolve => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      unsubscribe();
      resolve(user);
    });
  });
}
