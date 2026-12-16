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
import rawFirebaseConfig from '../../firebase-applet-config.json';

// Runtime env vars (Render / Vercel) override the bundled firebase-applet-config.json
const env = (import.meta as any).env || {};
const firebaseConfig = {
  projectId: env.VITE_FIREBASE_PROJECT_ID || rawFirebaseConfig.projectId,
  appId: env.VITE_FIREBASE_APP_ID || rawFirebaseConfig.appId,
  apiKey: env.VITE_FIREBASE_API_KEY || rawFirebaseConfig.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || rawFirebaseConfig.authDomain,
  firestoreDatabaseId: env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || rawFirebaseConfig.firestoreDatabaseId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || rawFirebaseConfig.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || rawFirebaseConfig.messagingSenderId,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || rawFirebaseConfig.measurementId || ''
};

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

// Local testing against the Firebase Emulator Suite (never enabled in production builds)
if (env.VITE_USE_FIREBASE_EMULATORS === 'true') {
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
