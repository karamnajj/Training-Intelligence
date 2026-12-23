import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  limit,
  orderBy
} from 'firebase/firestore';
import rawFirebaseConfig from '../../firebase-applet-config.json';
import { Workout, WorkoutTemplate, PersonalRecord, UserProfile } from '../types';
import { isGenuineWorkout, isShowcaseOrSeedWorkout } from './storageVault';
import { formatAthleteName } from './nameUtils';

// Support runtime environment variables for deployment (Render / Vercel / GitHub)
// while gracefully falling back to local firebase-applet-config.json
const firebaseConfig = {
  projectId: (import.meta as any).env?.VITE_FIREBASE_PROJECT_ID || rawFirebaseConfig.projectId,
  appId: (import.meta as any).env?.VITE_FIREBASE_APP_ID || rawFirebaseConfig.appId,
  apiKey: (import.meta as any).env?.VITE_FIREBASE_API_KEY || rawFirebaseConfig.apiKey,
  authDomain: (import.meta as any).env?.VITE_FIREBASE_AUTH_DOMAIN || rawFirebaseConfig.authDomain,
  firestoreDatabaseId: (import.meta as any).env?.VITE_FIREBASE_FIRESTORE_DATABASE_ID || rawFirebaseConfig.firestoreDatabaseId,
  storageBucket: (import.meta as any).env?.VITE_FIREBASE_STORAGE_BUCKET || rawFirebaseConfig.storageBucket,
  messagingSenderId: (import.meta as any).env?.VITE_FIREBASE_MESSAGING_SENDER_ID || rawFirebaseConfig.messagingSenderId,
  measurementId: (import.meta as any).env?.VITE_FIREBASE_MEASUREMENT_ID || rawFirebaseConfig.measurementId || '',
  oAuthClientId: (import.meta as any).env?.VITE_FIREBASE_OAUTH_CLIENT_ID || rawFirebaseConfig.oAuthClientId || '',
};

// 1. Initialize Firebase App and Services
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

/* CRITICAL: The app will break without specifying firestoreDatabaseId */
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// 2. Structured Error Handling as mandated by the Firebase skill
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

// Quota & Permission Circuit Breaker & Deduplication Cache to prevent Firestore storms
let firestoreQuotaPausedUntil = 0;
let firestorePermissionPausedUntil = 0;
const syncedWorkoutSignatures = new Map<string, string>();
const syncedTemplateSignatures = new Map<string, string>();
const syncedRecordSignatures = new Map<string, string>();
const syncedProfileSignatures = new Map<string, string>();

export function isFirestoreWriteQuotaPaused(): boolean {
  return Date.now() < firestoreQuotaPausedUntil;
}

export function isFirestorePermissionPaused(): boolean {
  return Date.now() < firestorePermissionPausedUntil;
}

function getAuthorizedFirestoreUserId(targetUserId?: string): string | null {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  if (Date.now() < firestorePermissionPausedUntil) return null;
  if (targetUserId && targetUserId.trim() && targetUserId.trim() !== uid) {
    return null;
  }
  return uid;
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as any)?.code;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('Missing or insufficient permissions')
  );
}

function markPermissionErrorIfApplicable(error: unknown): boolean {
  if (isPermissionDeniedError(error)) {
    firestorePermissionPausedUntil = Date.now() + 5 * 60 * 1000;
    console.warn('[Firebase] Firestore access denied for current session; pausing background Firestore sync for 5 minutes while local/server storage remains active.');
    return true;
  }
  return false;
}

function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('resource-exhausted') ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('quota')
  );
}

function markQuotaErrorIfApplicable(error: unknown): boolean {
  if (isQuotaError(error)) {
    firestoreQuotaPausedUntil = Date.now() + 10 * 60 * 1000;
    console.warn('[Firebase] Daily write quota reached; pausing background Firestore writes for 10 minutes while keeping local/server storage active.');
    return true;
  }
  return false;
}

function computeStableSignature(obj: any): string {
  try {
    const { updatedAt: _omit, ...rest } = obj || {};
    return JSON.stringify(rest);
  } catch {
    return `${obj?.id || ''}:${obj?.totalSets || 0}`;
  }
}

function computeCanonicalWorkoutSignature(w: any): string {
  try {
    const exs = Array.isArray(w?.exercises)
      ? w.exercises.map((ex: any) => ({
          id: ex?.exerciseId || ex?.id || '',
          name: ex?.exerciseName || '',
          sets: (Array.isArray(ex?.sets) ? ex.sets : []).map((s: any) => ({
            w: Number(s?.weightKg) || 0,
            r: Number(s?.reps) || 0,
            c: Boolean(s?.completed),
            t: s?.type || 'normal',
            bw: Boolean(s?.isBodyweight),
            pr: Boolean(s?.isPR)
          }))
        }))
      : [];
    return JSON.stringify({
      id: w?.id || '',
      n: w?.name || '',
      sa: w?.startedAt || '',
      ca: w?.completedAt || '',
      d: Math.round(Number(w?.durationSeconds) || 0),
      v: Math.round(Number(w?.totalVolumeKg) || 0),
      ts: Math.round(Number(w?.totalSets) || 0),
      no: w?.notes || '',
      e: exs
    });
  } catch {
    return `${w?.id || ''}:${w?.totalSets || 0}:${w?.completedAt || ''}`;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  markQuotaErrorIfApplicable(error);
  markPermissionErrorIfApplicable(error);
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// 3. Boot-time Connection Probe to Firestore
export async function testConnection(): Promise<boolean> {
  try {
    const probeRef = doc(db, 'test', 'connection');
    await getDocFromServer(probeRef);
    console.info('[Firebase] Cloud Firestore connected and online');
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[Firebase] Firestore client is offline or network is degraded');
    } else {
      console.info('[Firebase] Connection probe completed:', error instanceof Error ? error.message : error);
    }
    return false;
  }
}

// Run connection probe on module evaluation
testConnection().catch(() => {});

// 4. Google Authentication Helper (configured via OAuth Client ID in project)
export async function signInWithGoogle(): Promise<FirebaseUser> {
  try {
    const googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    firestorePermissionPausedUntil = 0;

    // Ensure user record is initialized in Firestore
    if (!isFirestoreWriteQuotaPaused()) {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(
        userDocRef,
        {
          id: user.uid,
          email: user.email || '',
          username: formatAthleteName(user.displayName, user.email),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch(err => {
        if (!markQuotaErrorIfApplicable(err) && !markPermissionErrorIfApplicable(err)) {
          console.warn('[Firebase] Non-fatal user doc sync warning:', err);
        }
      });
    }

    return user;
  } catch (error) {
    console.error('[Firebase] Google sign-in failed:', error);
    throw error;
  }
}

export async function signOutFromFirebase(): Promise<void> {
  await signOut(auth);
}

// 4b. Firebase Authentication Listener & Session Helpers
export function subscribeToFirebaseAuth(callback: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    callback(user);
  });
}

export async function waitForFirebaseAuth(timeoutMs = 1500): Promise<FirebaseUser | null> {
  if (auth.currentUser) return auth.currentUser;
  return new Promise((resolve) => {
    let resolved = false;
    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve(auth.currentUser);
      }
    }, timeoutMs);

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timer);
        unsubscribe();
        resolve(user);
      }
    });
  });
}

export async function tryAnonymousAuth(): Promise<FirebaseUser | null> {
  if (auth.currentUser) return auth.currentUser;
  try {
    const { signInAnonymously } = await import('firebase/auth');
    const res = await signInAnonymously(auth);
    return res.user;
  } catch {
    return null;
  }
}

// Helper: Deeply sanitize an object to strip undefined values and NaN, conforming to Firestore's strict serializability
export function deepSanitizeFirestore<T>(data: T): T {
  if (data === null || data === undefined) return null as any;
  return JSON.parse(
    JSON.stringify(data, (_, val) => {
      if (val === undefined) return undefined;
      if (typeof val === 'number' && isNaN(val)) return 0;
      return val;
    })
  );
}

// 5. Cloud Firestore Persistence Operations for Workouts
export async function saveWorkoutToFirestore(userId: string, workout: Workout): Promise<boolean> {
  if (isFirestoreWriteQuotaPaused()) {
    return false;
  }
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) {
    return false;
  }
  const path = `users/${effectiveUserId}/workouts/${workout.id}`;

  try {
    const workoutRef = doc(db, 'users', effectiveUserId, 'workouts', workout.id);

    // Clean exercises and sets to strictly eliminate undefined properties
    const cleanExercises = (workout.exercises || []).map((ex: any, exIdx: number) => {
      const cleanSets = (Array.isArray(ex.sets) ? ex.sets : []).map((s: any, sIdx: number) => {
        const cleanSet: Record<string, any> = {
          id: String(s.id || `s_${sIdx + 1}`).slice(0, 128),
          setNumber: typeof s.setNumber === 'number' ? s.setNumber : sIdx + 1,
          type: typeof s.type === 'string' ? s.type : 'normal',
          weightKg: typeof s.weightKg === 'number' && !isNaN(s.weightKg) ? s.weightKg : Number(s.weightKg) || 0,
          reps: typeof s.reps === 'number' && !isNaN(s.reps) ? s.reps : Number(s.reps) || 0,
          completed: Boolean(s.completed),
        };
        if (typeof s.isBodyweight === 'boolean') cleanSet.isBodyweight = s.isBodyweight;
        if (typeof s.addedWeightKg === 'number' && !isNaN(s.addedWeightKg)) cleanSet.addedWeightKg = s.addedWeightKg;
        if (typeof s.rpe === 'number' && !isNaN(s.rpe)) cleanSet.rpe = s.rpe;
        if (typeof s.completedAt === 'string') cleanSet.completedAt = s.completedAt.slice(0, 64);
        if (typeof s.isPR === 'boolean') cleanSet.isPR = s.isPR;
        if (typeof s.prType === 'string' && s.prType) cleanSet.prType = s.prType;
        return cleanSet;
      });

      const cleanEx: Record<string, any> = {
        id: String(ex.id || `we_${exIdx + 1}`).slice(0, 128),
        exerciseId: String(ex.exerciseId || `ex_${exIdx}`).slice(0, 128),
        exerciseName: String(ex.exerciseName || 'Exercise').slice(0, 128),
        sets: cleanSets,
      };
      if (ex.notes) cleanEx.notes = String(ex.notes).slice(0, 500);
      if (typeof ex.targetRestSeconds === 'number' && !isNaN(ex.targetRestSeconds)) {
        cleanEx.targetRestSeconds = ex.targetRestSeconds;
      }
      if (typeof ex.isBodyweight === 'boolean') cleanEx.isBodyweight = ex.isBodyweight;
      return cleanEx;
    });

    const cleanWorkout: Record<string, any> = {
      id: String(workout.id).slice(0, 128),
      userId: String(effectiveUserId).slice(0, 128),
      name: String(workout.name || 'Workout Session').slice(0, 120),
      startedAt: String(workout.startedAt || new Date().toISOString()).slice(0, 64),
      updatedAt: new Date().toISOString(),
      exercises: cleanExercises,
      musclesTrained: Array.isArray(workout.musclesTrained)
        ? workout.musclesTrained.map(String).slice(0, 50)
        : [],
    };

    if (workout.completedAt) cleanWorkout.completedAt = String(workout.completedAt).slice(0, 64);
    if (typeof workout.durationSeconds === 'number' && !isNaN(workout.durationSeconds)) {
      cleanWorkout.durationSeconds = Math.min(864000, Math.max(0, Math.round(workout.durationSeconds)));
    }
    if (typeof workout.totalVolumeKg === 'number' && !isNaN(workout.totalVolumeKg)) {
      cleanWorkout.totalVolumeKg = Math.min(10000000, Math.max(0, Math.round(workout.totalVolumeKg)));
    }
    if (typeof workout.totalSets === 'number' && !isNaN(workout.totalSets)) {
      cleanWorkout.totalSets = Math.min(1000, Math.max(0, Math.round(workout.totalSets)));
    }
    if (workout.notes) cleanWorkout.notes = String(workout.notes).slice(0, 2000);

    const payload = deepSanitizeFirestore(cleanWorkout);
    const cacheKey = `${effectiveUserId}:${workout.id}`;
    const sig = computeCanonicalWorkoutSignature(payload);
    if (syncedWorkoutSignatures.get(cacheKey) === sig) {
      return true;
    }

    await setDoc(workoutRef, payload, { merge: true });
    syncedWorkoutSignatures.set(cacheKey, sig);
    console.info(`[Firebase] Workout ${workout.id} synchronized to Cloud Firestore successfully for ${effectiveUserId}.`);
    return true;
  } catch (error) {
    if (markQuotaErrorIfApplicable(error) || markPermissionErrorIfApplicable(error)) {
      return false;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteWorkoutFromFirestore(userId: string, workoutId: string): Promise<void> {
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return;
  syncedWorkoutSignatures.delete(`${effectiveUserId}:${workoutId}`);
  if (isFirestoreWriteQuotaPaused()) return;
  const path = `users/${effectiveUserId}/workouts/${workoutId}`;
  try {
    const workoutRef = doc(db, 'users', effectiveUserId, 'workouts', workoutId);
    await deleteDoc(workoutRef);
  } catch (error) {
    if (markQuotaErrorIfApplicable(error) || markPermissionErrorIfApplicable(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getWorkoutsFromFirestore(userId: string, deletedIds?: Set<string>): Promise<Workout[]> {
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return [];
  const path = `users/${effectiveUserId}/workouts`;
  try {
    const workoutsQuery = query(
      collection(db, 'users', effectiveUserId, 'workouts'),
      where('userId', '==', effectiveUserId),
      limit(500)
    );
    const snap = await getDocs(workoutsQuery);
    const results: Workout[] = [];
    
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const docId = data.id || docSnap.id;

      // 1. Tombstone check: If explicitly deleted by user, purge from Firestore
      if (deletedIds && (deletedIds.has(docId) || deletedIds.has(docSnap.id))) {
        deleteDoc(doc(db, 'users', effectiveUserId, 'workouts', docSnap.id)).catch(() => {});
        continue;
      }

      // Helper to safely extract ISO date string from strings, Timestamps, or dates
      const normalizeDate = (val: any): string | undefined => {
        if (!val) return undefined;
        if (typeof val === 'string' && val.trim()) return val;
        if (typeof val.toDate === 'function') {
          try { return val.toDate().toISOString(); } catch {}
        }
        if (typeof val.seconds === 'number') {
          return new Date(val.seconds * 1000).toISOString();
        }
        if (typeof val._seconds === 'number') {
          return new Date(val._seconds * 1000).toISOString();
        }
        if (val instanceof Date && !isNaN(val.getTime())) {
          return val.toISOString();
        }
        return undefined;
      };

      const startedAt = normalizeDate(data.startedAt);
      const completedAt = normalizeDate(data.completedAt);

      if (!startedAt && !completedAt) {
        continue;
      }

      const candidate: Workout = {
        id: docId,
        userId: data.userId || effectiveUserId,
        name: data.name || 'Workout',
        startedAt,
        completedAt,
        durationSeconds: data.durationSeconds || 0,
        totalVolumeKg: data.totalVolumeKg || 0,
        totalSets: data.totalSets || 0,
        notes: data.notes || '',
        exercises: Array.isArray(data.exercises) ? data.exercises : [],
        musclesTrained: data.musclesTrained || []
      };

      if (!isGenuineWorkout(candidate)) {
        continue;
      }

      if (effectiveUserId !== 'usr_guest_demo' && isShowcaseOrSeedWorkout(candidate)) {
        if (!isFirestoreWriteQuotaPaused()) {
          deleteDoc(doc(db, 'users', effectiveUserId, 'workouts', docSnap.id)).catch(() => {});
        }
        continue;
      }

      syncedWorkoutSignatures.set(`${effectiveUserId}:${docId}`, computeCanonicalWorkoutSignature(candidate));
      results.push(candidate);
    }

    // Sort by completedAt or startedAt descending
    results.sort((a, b) => {
      const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
      const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
      return tB - tA;
    });
    return results;
  } catch (error) {
    if (markPermissionErrorIfApplicable(error) || markQuotaErrorIfApplicable(error)) {
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

/**
 * Real-time Firestore subscription for user workouts with automatic reconnection.
 * Pushes updates immediately whenever workouts are created, updated, or removed across devices.
 */
export function subscribeToWorkoutsFromFirestore(
  userId: string,
  onUpdate: (workouts: Workout[]) => void,
  onError?: (error: unknown) => void
): () => void {
  let isSubscribed = true;
  let activeUnsubscribe: (() => void) | null = null;
  let retryTimeout: any = null;

  async function attach() {
    if (!isSubscribed) return;
    const effectiveUserId = getAuthorizedFirestoreUserId(userId);
    if (!effectiveUserId) return;

    try {
      const workoutsQuery = query(
        collection(db, 'users', effectiveUserId, 'workouts'),
        where('userId', '==', effectiveUserId),
        limit(500)
      );
      activeUnsubscribe = onSnapshot(
        workoutsQuery,
        (snap) => {
          if (!isSubscribed) return;
          const results: Workout[] = [];
          for (const docSnap of snap.docs) {
            const data = docSnap.data();
            const docId = data.id || docSnap.id;

            const normalizeDate = (val: any): string | undefined => {
              if (!val) return undefined;
              if (typeof val === 'string' && val.trim()) return val;
              if (typeof val.toDate === 'function') {
                try { return val.toDate().toISOString(); } catch {}
              }
              if (typeof val.seconds === 'number') {
                return new Date(val.seconds * 1000).toISOString();
              }
              if (typeof val._seconds === 'number') {
                return new Date(val._seconds * 1000).toISOString();
              }
              if (val instanceof Date && !isNaN(val.getTime())) {
                return val.toISOString();
              }
              return undefined;
            };

            const startedAt = normalizeDate(data.startedAt);
            const completedAt = normalizeDate(data.completedAt);
            if (!startedAt && !completedAt) continue;

            const candidate: Workout = {
              id: docId,
              userId: data.userId || effectiveUserId,
              name: data.name || 'Workout',
              startedAt,
              completedAt,
              durationSeconds: data.durationSeconds || 0,
              totalVolumeKg: data.totalVolumeKg || 0,
              totalSets: data.totalSets || 0,
              notes: data.notes || '',
              exercises: Array.isArray(data.exercises) ? data.exercises : [],
              musclesTrained: data.musclesTrained || []
            };

            if (isGenuineWorkout(candidate)) {
              if (effectiveUserId !== 'usr_guest_demo' && isShowcaseOrSeedWorkout(candidate)) {
                continue;
              }
              syncedWorkoutSignatures.set(`${effectiveUserId}:${docId}`, computeCanonicalWorkoutSignature(candidate));
              results.push(candidate);
            }
          }

          results.sort((a, b) => {
            const tA = a.completedAt ? new Date(a.completedAt).getTime() : (a.startedAt ? new Date(a.startedAt).getTime() : 0);
            const tB = b.completedAt ? new Date(b.completedAt).getTime() : (b.startedAt ? new Date(b.startedAt).getTime() : 0);
            return tB - tA;
          });

          onUpdate(results);
        },
        (error) => {
          console.warn('[Firestore] Real-time workouts listener event:', error);
          if (onError) onError(error);
          if (markQuotaErrorIfApplicable(error) || markPermissionErrorIfApplicable(error)) {
            return;
          }
          if (isSubscribed) {
            retryTimeout = setTimeout(attach, 30000);
          }
        }
      );
    } catch (error) {
      console.warn('[Firestore] Subscription attachment notice:', error);
      if (isSubscribed && !isQuotaError(error) && !isPermissionDeniedError(error)) {
        retryTimeout = setTimeout(attach, 30000);
      }
    }
  }

  attach();

  return () => {
    isSubscribed = false;
    if (retryTimeout) clearTimeout(retryTimeout);
    if (activeUnsubscribe) activeUnsubscribe();
  };
}

export async function clearAllWorkoutsFromFirestore(userId: string): Promise<void> {
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return;
  const path = `users/${effectiveUserId}/workouts`;
  try {
    const workoutsQuery = query(
      collection(db, 'users', effectiveUserId, 'workouts'),
      where('userId', '==', effectiveUserId),
      limit(500)
    );
    const snap = await getDocs(workoutsQuery);
    const deletePromises = snap.docs.map(d => deleteDoc(d.ref));
    await Promise.all(deletePromises);
  } catch (error) {
    if (markPermissionErrorIfApplicable(error) || markQuotaErrorIfApplicable(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function purgeInvalidWorkoutsFromFirestore(userId: string, deletedIds?: Set<string>): Promise<number> {
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return 0;
  const path = `users/${effectiveUserId}/workouts`;
  try {
    const workoutsQuery = query(
      collection(db, 'users', effectiveUserId, 'workouts'),
      where('userId', '==', effectiveUserId),
      limit(500)
    );
    const snap = await getDocs(workoutsQuery);
    let purged = 0;
    const promises: Promise<void>[] = [];

    for (const d of snap.docs) {
      const data = d.data();
      const docId = data.id || d.id;
      const isDeleted = deletedIds && (deletedIds.has(docId) || deletedIds.has(d.id));
      const hasTiming = !!(data.startedAt || data.completedAt);
      const genuine = hasTiming && isGenuineWorkout({
        id: docId,
        name: data.name,
        startedAt: data.startedAt,
        completedAt: data.completedAt,
        exercises: data.exercises,
        durationSeconds: data.durationSeconds
      });

      if (isDeleted || !genuine) {
        promises.push(deleteDoc(d.ref).catch(() => {}));
        purged++;
      }
    }
    await Promise.all(promises);
    return purged;
  } catch (error) {
    if (markPermissionErrorIfApplicable(error) || markQuotaErrorIfApplicable(error)) return 0;
    handleFirestoreError(error, OperationType.DELETE, path);
    return 0;
  }
}

// 6. Templates Cloud Persistence
export async function saveTemplateToFirestore(userId: string, template: WorkoutTemplate): Promise<void> {
  if (isFirestoreWriteQuotaPaused()) return;
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return;
  const path = `users/${effectiveUserId}/templates/${template.id}`;
  try {
    const docRef = doc(db, 'users', effectiveUserId, 'templates', template.id);
    const cleanTpl = deepSanitizeFirestore({
      id: template.id,
      userId: effectiveUserId,
      name: String(template.name || 'Template').slice(0, 120),
      description: String(template.description || '').slice(0, 1000),
      category: String(template.category || 'other').slice(0, 64),
      exercises: Array.isArray(template.exercises) ? template.exercises.slice(0, 50) : [],
      updatedAt: new Date().toISOString(),
    });
    const cacheKey = `${effectiveUserId}:${template.id}`;
    const sig = computeStableSignature(cleanTpl);
    if (syncedTemplateSignatures.get(cacheKey) === sig) return;

    await setDoc(docRef, cleanTpl, { merge: true });
    syncedTemplateSignatures.set(cacheKey, sig);
  } catch (error) {
    if (markQuotaErrorIfApplicable(error) || markPermissionErrorIfApplicable(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getTemplatesFromFirestore(userId: string): Promise<WorkoutTemplate[]> {
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return [];
  const path = `users/${effectiveUserId}/templates`;
  try {
    const tplQuery = query(
      collection(db, 'users', effectiveUserId, 'templates'),
      where('userId', '==', effectiveUserId),
      limit(200)
    );
    const snap = await getDocs(tplQuery);
    const list: WorkoutTemplate[] = [];
    snap.forEach(d => {
      const tpl = d.data() as WorkoutTemplate;
      syncedTemplateSignatures.set(`${effectiveUserId}:${tpl.id || d.id}`, computeStableSignature(tpl));
      list.push(tpl);
    });
    return list;
  } catch (error) {
    if (markPermissionErrorIfApplicable(error) || markQuotaErrorIfApplicable(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// 7. Personal Records Cloud Persistence
export async function savePersonalRecordToFirestore(userId: string, record: PersonalRecord): Promise<void> {
  if (isFirestoreWriteQuotaPaused()) return;
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return;
  const recordId = String(record.exerciseId || '').slice(0, 128);
  if (!recordId) return;

  const path = `users/${effectiveUserId}/personalRecords/${recordId}`;
  try {
    const docRef = doc(db, 'users', effectiveUserId, 'personalRecords', recordId);
    const cleanRecord = deepSanitizeFirestore({
      id: recordId,
      userId: effectiveUserId,
      exerciseId: recordId,
      exerciseName: String(record.exerciseName || '').slice(0, 128),
      maxWeightKg: Math.min(10000, Math.max(0, Number(record.maxWeightKg || 0))),
      maxReps: Math.min(10000, Math.max(0, Number(record.maxReps || 0))),
      estimated1RMKg: Math.min(20000, Math.max(0, Number(record.estimated1RMKg || 0))),
      achievedAt: String(record.achievedAt || new Date().toISOString()).slice(0, 64),
      workoutId: String(record.workoutId || '').slice(0, 128),
      updatedAt: new Date().toISOString(),
    });
    const cacheKey = `${effectiveUserId}:${recordId}`;
    const sig = computeStableSignature(cleanRecord);
    if (syncedRecordSignatures.get(cacheKey) === sig) return;

    await setDoc(docRef, cleanRecord, { merge: true });
    syncedRecordSignatures.set(cacheKey, sig);
  } catch (error) {
    if (markQuotaErrorIfApplicable(error) || markPermissionErrorIfApplicable(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getPersonalRecordsFromFirestore(userId: string): Promise<PersonalRecord[]> {
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return [];
  const path = `users/${effectiveUserId}/personalRecords`;
  try {
    const prQuery = query(
      collection(db, 'users', effectiveUserId, 'personalRecords'),
      where('userId', '==', effectiveUserId),
      limit(300)
    );
    const snap = await getDocs(prQuery);
    const list: PersonalRecord[] = [];
    snap.forEach(d => {
      const data = d.data();
      const rec: PersonalRecord = {
        exerciseId: data.exerciseId || d.id,
        exerciseName: data.exerciseName || '',
        maxWeightKg: Number(data.maxWeightKg ?? (data as any).weightKg ?? 0),
        maxReps: Number(data.maxReps ?? (data as any).reps ?? 0),
        estimated1RMKg: Number(data.estimated1RMKg ?? (data as any).estimated1RM ?? 0),
        achievedAt: data.achievedAt || new Date().toISOString(),
        workoutId: data.workoutId || ''
      };
      syncedRecordSignatures.set(`${effectiveUserId}:${rec.exerciseId}`, computeStableSignature(rec));
      list.push(rec);
    });
    return list;
  } catch (error) {
    if (markPermissionErrorIfApplicable(error) || markQuotaErrorIfApplicable(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// 8. User Profile Cloud Persistence
export async function saveUserProfileToFirestore(userId: string, profile: UserProfile, email?: string, username?: string): Promise<void> {
  if (isFirestoreWriteQuotaPaused()) return;
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return;
  const path = `users/${effectiveUserId}`;
  try {
    const userDoc = doc(db, 'users', effectiveUserId);
    const userEmail = String(email || auth.currentUser?.email || '').slice(0, 256);
    const userDisplayName = String(username || profile.name || auth.currentUser?.displayName || 'Athlete').slice(0, 100);

    // Strip undefined values to prevent Firestore serialization exceptions
    const sanitizedProfile: Record<string, any> = {};
    for (const [k, v] of Object.entries(profile)) {
      if (v !== undefined) {
        sanitizedProfile[k] = v;
      }
    }

    const payload = {
      id: effectiveUserId,
      email: userEmail,
      username: userDisplayName,
      profile: sanitizedProfile,
      updatedAt: new Date().toISOString(),
    };
    const sig = computeStableSignature({ id: effectiveUserId, email: userEmail, username: userDisplayName, profile: sanitizedProfile });
    if (syncedProfileSignatures.get(effectiveUserId) === sig) return;

    await setDoc(userDoc, payload, { merge: true });
    syncedProfileSignatures.set(effectiveUserId, sig);
  } catch (error) {
    if (markQuotaErrorIfApplicable(error) || markPermissionErrorIfApplicable(error)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserProfileFromFirestore(userId: string): Promise<UserProfile | null> {
  const effectiveUserId = getAuthorizedFirestoreUserId(userId);
  if (!effectiveUserId) return null;
  const path = `users/${effectiveUserId}`;
  try {
    const userDoc = doc(db, 'users', effectiveUserId);
    const snap = await getDoc(userDoc);
    if (snap.exists() && snap.data().profile) {
      const data = snap.data();
      syncedProfileSignatures.set(effectiveUserId, computeStableSignature({
        id: effectiveUserId,
        email: data.email || '',
        username: data.username || 'Athlete',
        profile: data.profile
      }));
      return data.profile as UserProfile;
    }
    return null;
  } catch (error) {
    if (markPermissionErrorIfApplicable(error) || markQuotaErrorIfApplicable(error)) return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}
