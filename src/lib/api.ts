/**
 * App data + account API.
 *
 * - Accounts: Firebase Authentication (email/password, Google, anonymous for the guest demo).
 * - Data: Firestore (see cloudStore.ts) — one source of truth, cached on the device.
 * - Server: only used for the AI coach, authenticated with a verified Firebase ID token.
 *
 * Guest demo data lives in memory only and is never written to the cloud.
 */
import {
  Workout,
  WorkoutTemplate,
  UserProfile,
  PersonalRecord,
  Exercise,
  AIWorkoutPlan,
  MuscleId,
  AuthResponse,
  AuthUser,
  AIMessage,
  PlanRequest,
  TrainingDataArchive
} from '../types';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInAnonymously,
  sendPasswordResetEmail,
  updateProfile as updateFirebaseProfile,
  User as FirebaseUser
} from 'firebase/auth';
import { waitForPendingWrites } from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { EXERCISE_DATABASE } from './exerciseDatabase';
import {
  DEFAULT_USER_PROFILE,
  WORKOUT_TEMPLATES,
  getGuestShowcaseWorkouts
} from './seedData';
import { storageVault, isDemoWorkoutId, isGenuineWorkout } from './storageVault';
import { auth, db, signInWithGoogle, signOutFromFirebase } from './firebase';
import * as cloud from './cloudStore';
import { computePersonalRecords, sortWorkoutsNewestFirst } from './personalRecords';
import { formatAthleteName } from './nameUtils';
import { planBackupImport, describeImport } from './backupImport';
import { deserializeWorkout, serializeWorkout, withReadableDates } from './serialize';

export { firebaseTargetName } from './firebase';

const configuredApiBase = import.meta.env.VITE_API_BASE_URL?.trim();
const BASE_URL = (configuredApiBase || (Capacitor.isNativePlatform()
  ? 'https://training-intelligence.ai.studio/api'
  : '/api')).replace(/\/+$/, '');

const GUEST_FLAG_KEY = 'training_intel_guest_mode';
export const GUEST_USER_ID = 'usr_guest_demo';

// ---------------------------------------------------------------------------
// Session helpers
// ---------------------------------------------------------------------------

export interface AthleteData {
  workouts: Workout[];
  templates: WorkoutTemplate[];
  profile: UserProfile | null;
  /** true until the first snapshot from the server (or cache) has arrived */
  loading: boolean;
}

export interface AthleteDataHandlers {
  onData: (data: AthleteData) => void;
  onError?: (err: Error) => void;
}

function realUser(): FirebaseUser | null {
  const u = auth.currentUser;
  return u && !u.isAnonymous ? u : null;
}

function requireUid(): string {
  const u = realUser();
  if (!u) throw new Error('You are signed out. Please sign in again.');
  return u.uid;
}

export function isGuestMode(): boolean {
  try {
    return localStorage.getItem(GUEST_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

function setGuestMode(on: boolean) {
  try {
    if (on) localStorage.setItem(GUEST_FLAG_KEY, '1');
    else localStorage.removeItem(GUEST_FLAG_KEY);
  } catch {}
  emitSyncState();
}

export function toAuthUser(u: FirebaseUser, fallbackName?: string): AuthUser {
  const email = u.email || '';
  return {
    id: u.uid,
    email,
    username: formatAthleteName(fallbackName || u.displayName, email),
    createdAt: u.metadata.creationTime ? new Date(u.metadata.creationTime).toISOString() : new Date().toISOString(),
    avatarUrl: u.photoURL || undefined
  };
}

export const GUEST_USER: AuthUser = {
  id: GUEST_USER_ID,
  email: 'guest@trainingintel.demo',
  username: 'Alex Vance (Guest)',
  createdAt: new Date().toISOString()
};

const GUEST_PROFILE: UserProfile = {
  ...DEFAULT_USER_PROFILE,
  id: `prof_${GUEST_USER_ID}`,
  name: 'Alex Vance (Guest Reviewer)',
  experienceLevel: 'intermediate',
  primaryGoal: 'hypertrophy',
  trainingDaysPerWeek: 4,
  focusMuscles: ['latissimus_dorsi', 'chest_upper', 'chest_mid', 'hamstrings']
} as UserProfile;

/** Turns Firebase error codes into messages a person can act on. */
function friendlyAuthError(err: any): Error {
  const code: string = err?.code || '';
  const map: Record<string, string> = {
    'auth/invalid-credential':
      'Email or password is incorrect.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/user-not-found':
      'No account with this email yet.',
    'auth/email-already-in-use': 'An account with this email already exists. Please sign in instead.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/weak-password': 'Password must be at least 6 characters long.',
    'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
    'auth/network-request-failed': 'No internet connection. Please check your connection and try again.',
    'auth/popup-closed-by-user': 'Google sign-in was closed before it finished.',
    'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Please allow pop-ups and try again.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled yet. (Enable it in Firebase Console → Authentication → Sign-in method.)',
    'auth/admin-restricted-operation': 'Guest mode needs Anonymous sign-in enabled in Firebase Console.'
  };
  return new Error(map[code] || err?.message || 'Something went wrong. Please try again.');
}

// ---------------------------------------------------------------------------
// Guest demo store (in memory, per tab)
// ---------------------------------------------------------------------------

const guest = {
  workouts: [] as Workout[],
  templates: [] as WorkoutTemplate[],
  profile: GUEST_PROFILE,
  chat: [] as AIMessage[],
  listeners: new Set<(d: AthleteData) => void>(),
  reset() {
    this.workouts = sortWorkoutsNewestFirst(
      getGuestShowcaseWorkouts(new Date()).map(w => ({ ...w, userId: GUEST_USER_ID }))
    );
    this.templates = WORKOUT_TEMPLATES.map(t => ({ ...t, userId: GUEST_USER_ID }));
    this.profile = GUEST_PROFILE;
    this.emit();
  },
  emit() {
    const data: AthleteData = {
      workouts: this.workouts,
      templates: this.templates,
      profile: this.profile,
      loading: false
    };
    latest = { ...latest, ...data, username: GUEST_USER.username };
    this.listeners.forEach(l => l(data));
  }
};

// ---------------------------------------------------------------------------
// Background writes: the UI never waits on the network. Firestore applies each change
// to the on-device copy at once; if the cloud later rejects it, listeners are told.
// ---------------------------------------------------------------------------

type SyncErrorListener = (message: string) => void;
const syncErrorListeners = new Set<SyncErrorListener>();

/** What the cloud button shows. 'saved' is only ever claimed once the cloud has confirmed. */
export type SyncState = 'saved' | 'saving' | 'offline' | 'failed' | 'guest';

const sync = {
  inFlight: 0,
  /** every write queued before launch has been answered by the cloud */
  confirmed: false,
  failed: false,
  /** counts refused writes, so a sync can tell whether one happened while it ran */
  failures: 0,
  /** changes on sign-in / sign-out, so late answers for another person are ignored */
  epoch: 0,
  last: null as SyncState | null,
  listeners: new Set<(s: SyncState) => void>()
};

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function currentSyncState(): SyncState {
  if (isGuestMode()) return 'guest';
  if (sync.failed) return 'failed';
  if (isOffline()) return 'offline';
  const u = realUser();
  if (!u || sync.inFlight > 0 || !sync.confirmed || pendingFor(u.uid).length > 0) return 'saving';
  return 'saved';
}

function emitSyncState(): void {
  const state = currentSyncState();
  if (state === sync.last) return;
  sync.last = state;
  sync.listeners.forEach(l => l(state));
}

function markSyncFailed(): void {
  sync.failed = true;
  sync.failures++;
}

/** Counts a write as in flight until the cloud answers. */
function track<T>(p: Promise<T>): Promise<T> {
  const epoch = sync.epoch;
  sync.inFlight++;
  emitSyncState();
  return p.finally(() => {
    if (epoch !== sync.epoch) return;
    sync.inFlight--;
    emitSyncState();
  });
}

function resetSyncState(): void {
  sync.epoch++;
  confirmedInCloud.clear();
  sync.inFlight = 0;
  sync.confirmed = false;
  sync.failed = false;
  emitSyncState();
}

function reportSaveError(err: any, what: string): void {
  console.error(`[Sync] ${what} failed:`, err);
  const msg = err?.code === 'permission-denied'
    ? `Couldn't save ${what}: the cloud refused the change. Please sign out and back in.`
    : isOffline()
      ? `${what} is saved on this device and will upload when you're back online.`
      : `Couldn't save ${what}: ${err?.message || 'unknown error'}`;
  syncErrorListeners.forEach(l => l(msg));
}

function background(p: Promise<unknown>, what: string): void {
  const epoch = sync.epoch;
  track(p).catch(err => {
    if (epoch === sync.epoch) {
      markSyncFailed();
      emitSyncState();
    }
    reportSaveError(err, what);
  });
}

// Finished workouts are also kept in localStorage until the cloud confirms them, so a
// rejected or interrupted save can always be retried and never silently lost.
const PENDING_KEY = 'training_intel_pending_workouts_v2';

/**
 * pendingSavedAt: when this device saved it. cloudConfirmed: the cloud already had this workout.
 * Entries from an older version have neither, and count as never confirmed.
 */
type PendingWorkout = Workout & { pendingSavedAt?: string; cloudConfirmed?: boolean };

function readPending(): Record<string, PendingWorkout> {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

/** False if this device couldn't keep it. What was stored before is then still there. */
function writePending(map: Record<string, PendingWorkout>): boolean {
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(PENDING_KEY);
      return true;
    }
    const text = JSON.stringify(map);
    localStorage.setItem(PENDING_KEY, text);
    return localStorage.getItem(PENDING_KEY) === text;
  } catch (err) {
    console.warn('[Sync] Could not keep a retry copy on this device:', err);
    return false;
  }
}

function pendingFor(uid: string): Array<[string, PendingWorkout]> {
  return Object.entries(readPending()).filter(([key]) => key.startsWith(`${uid}:`));
}

/**
 * A cloud list together with this person's workouts still waiting on this device; the newer copy
 * of each wins. complete: the list came from the server, so a workout the cloud once had and that
 * is missing from it was deleted on another device.
 */
function withPending(uid: string, inCloud: Workout[], complete: boolean): Workout[] {
  type Dated = Workout & { updatedAt?: string };
  const at = (date?: string) => new Date(date || 0).getTime() || 0;
  const byId = new Map(inCloud.map(w => [cloud.toSafeId(w.id), w as Dated]));
  for (const [, { pendingSavedAt, cloudConfirmed, ...entry }] of pendingFor(uid)) {
    const id = cloud.toSafeId(entry.id);
    const other = byId.get(id);
    if (!other && complete && cloudConfirmed) continue;
    const updatedAt = pendingSavedAt || (entry as Dated).updatedAt;
    if (other && at(updatedAt) <= at(other.updatedAt)) continue;
    // The same shape it will have once uploaded.
    const w = deserializeWorkout(id, { ...serializeWorkout(uid, entry), updatedAt });
    if (w && !isDemoWorkoutId(w.id)) byId.set(id, w);
  }
  return Array.from(byId.values());
}

/** Told when a waiting workout is given up, which the cloud's own listing may never mention. */
const pendingDroppedListeners = new Set<() => void>();

/** Removes an entry, unless a newer save of the same workout has replaced it meanwhile. */
function settlePending(key: string, savedAt: string | undefined): void {
  const pending = readPending();
  if (!pending[key] || pending[key].pendingSavedAt !== savedAt) return;
  delete pending[key];
  writePending(pending);
}

/** Forgets retry copies of deleted workouts, so a retry can never bring one back. */
function forgetPending(uid: string, workoutId?: string): void {
  const pending = readPending();
  for (const [key, w] of pendingFor(uid)) {
    if (workoutId === undefined || cloud.toSafeId(w.id) === cloud.toSafeId(workoutId)) delete pending[key];
  }
  if (workoutId === undefined) {
    confirmedInCloud.clear();
    newestSave.clear();
  } else {
    confirmedInCloud.delete(confirmedKey(uid, workoutId));
    newestSave.delete(confirmedKey(uid, workoutId));
  }
  writePending(pending);
  emitSyncState();
  pendingDroppedListeners.forEach(l => l());
}

// Workouts the cloud is known to have had. One of these missing from the cloud was deleted on
// another device; any other missing workout has simply not been uploaded yet.
const confirmedInCloud = new Set<string>();
const confirmedKey = (uid: string, id: string) => `${uid}:${cloud.toSafeId(id)}`;

function noteConfirmed(uid: string, ids: string[]): void {
  ids.forEach(id => confirmedInCloud.add(confirmedKey(uid, id)));
  const pending = readPending();
  let changed = false;
  for (const [key, w] of pendingFor(uid)) {
    if (w.cloudConfirmed || !confirmedInCloud.has(confirmedKey(uid, w.id))) continue;
    pending[key] = { ...w, cloudConfirmed: true };
    changed = true;
  }
  if (changed) writePending(pending);
}

/** The cloud says this workout was deleted elsewhere: let it go, and tell the athlete. */
function dropDeletedElsewhere(uid: string, key: string, savedAt: string | undefined, workout: Workout): void {
  settlePending(key, savedAt);
  confirmedInCloud.delete(confirmedKey(uid, workout.id));
  pendingDroppedListeners.forEach(l => l());
  const msg = `"${workout.name || 'Workout'}" was deleted on another device, so your last change to it wasn't kept.`;
  syncErrorListeners.forEach(l => l(msg));
}

/** The latest upload of each workout that this tab is still waiting for */
const uploads = new Map<string, Promise<unknown>>();

/** Writes one pending copy and settles it once the cloud has answered. */
function uploadPending(uid: string, key: string, entry: PendingWorkout): Promise<Workout> {
  const id = confirmedKey(uid, entry.id);
  const run: Promise<Workout> = sendPending(uid, key, entry).finally(() => {
    if (uploads.get(id) === run) uploads.delete(id);
  });
  uploads.set(id, run);
  return run;
}

async function sendPending(uid: string, key: string, entry: PendingWorkout): Promise<Workout> {
  const { pendingSavedAt, cloudConfirmed, ...workout } = entry;
  try {
    const saved = await cloud.saveWorkout(uid, workout, Boolean(cloudConfirmed));
    noteConfirmed(uid, [saved.id]);
    settlePending(key, pendingSavedAt);
    return saved;
  } catch (err: any) {
    if (!cloudConfirmed || err?.code !== 'not-found') throw err;
    dropDeletedElsewhere(uid, key, pendingSavedAt, workout);
    return workout;
  }
}

/** The latest save of each workout in this tab, so an older one that is still under way gives way to it. */
const newestSave = new Map<string, object>();

const CONFIRM_LIMIT_MS = 8_000;
const EARLIER_CHANGE_LIMIT_MS = 4_000;

/**
 * Resolves once no earlier change to this workout can still go out from this device, and throws if
 * that can't be known. The time of the cloud's copy is no proof: another device's clock may be ahead.
 */
async function earlierChangesDone(uid: string, id: string): Promise<void> {
  const problem = (code: string) => Object.assign(new Error('An earlier change may still upload'), { code });
  const queueEmpty = async () => {
    try {
      await waitForPendingWrites(db);
    } catch {
      throw problem('queue-stopped');
    }
  };
  const answered = async () => {
    // A retry or upload that has started may not have reached Firestore's queue yet. If Firestore
    // has stopped these never answer, so ask it at the same time: then it throws at once.
    const started = async () => {
      if (pendingRetry?.uid === uid) await pendingRetry.run;
      await uploads.get(id)?.catch(() => {});
    };
    await Promise.all([started(), queueEmpty()]);
    await queueEmpty();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // Firestore may have stopped while we waited: then this throws, and only a reload helps
      queueEmpty().catch(reject);
      timer = setTimeout(() => reject(problem('earlier-change')), 100);
    }, EARLIER_CHANGE_LIMIT_MS);
  });
  try {
    await Promise.race([answered(), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * For a workout this device can't keep a copy of. Resolves only once the cloud has it, and rejects
 * after a time limit: then nothing here would try again, so whoever asked must keep the workout.
 * Never uses Firestore's own queue, which stops when the browser refuses localStorage.
 * older: the copy of an earlier change to it that is still kept here, if any.
 */
async function saveConfirmed(uid: string, key: string, entry: PendingWorkout, older?: PendingWorkout): Promise<void> {
  const { pendingSavedAt, cloudConfirmed, ...workout } = entry;
  const id = confirmedKey(uid, workout.id);
  const save = {};
  newestSave.set(id, save);
  const replaced = () => newestSave.get(id) !== save;
  let expired = false;

  const run = async () => {
    if (older) await earlierChangesDone(uid, id);
    await cloud.saveWorkoutDirect(uid, workout, {
      mustExist: Boolean(cloudConfirmed),
      notBefore: older?.pendingSavedAt,
      check: () => {
        if (expired || replaced() || auth.currentUser?.uid !== uid) throw new Error('No longer wanted');
      }
    });
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new Error('No answer in time'));
    }, CONFIRM_LIMIT_MS);
  });

  try {
    await Promise.race([run(), limit]);
    noteConfirmed(uid, [workout.id]);
    if (older) settlePending(key, older.pendingSavedAt);
  } catch (err: any) {
    // Saved again or deleted meanwhile: that is what counts now, and it reports for itself
    if (replaced()) return;
    if (cloudConfirmed && err?.code === 'not-found') {
      dropDeletedElsewhere(uid, key, older?.pendingSavedAt, workout);
      return;
    }
    console.error('[Sync] Not confirmed, and no copy on this device:', err);
    // Firestore has stopped until the page is loaded again, so on this page it can never finish
    const stopped = err?.code === 'queue-stopped';
    const next = stopped ? 'Finish any workout in progress and reload the page' : 'Check your connection and keep this page open';
    const why =
      stopped || err?.code === 'earlier-change'
        ? 'an earlier change to it is still waiting to upload'
        : err?.code === 'permission-denied'
          ? 'the cloud refused it'
          : "the cloud didn't confirm it";
    throw Object.assign(new Error(`${why}, and this device can't keep a copy. ${next}`), {
      name: 'NotKeptError'
    });
  } finally {
    clearTimeout(timer);
  }
}

/** kept: a copy stays on this device until the cloud has it, so nobody has to wait for `answer`. */
function cloudSaveWorkout(uid: string, workout: Workout): { kept: boolean; answer: Promise<unknown> } {
  const key = `${uid}:${workout.id}`;
  const pending = readPending();
  const entry: PendingWorkout = {
    ...workout,
    pendingSavedAt: new Date().toISOString(),
    // After a reload only the copy being replaced may still know this.
    cloudConfirmed: confirmedInCloud.has(confirmedKey(uid, workout.id)) || Boolean(pending[key]?.cloudConfirmed)
  };
  if (!writePending({ ...pending, [key]: entry })) {
    return { kept: false, answer: saveConfirmed(uid, key, entry, readPending()[key]) };
  }
  newestSave.set(confirmedKey(uid, workout.id), {});
  return { kept: true, answer: uploadPending(uid, key, entry) };
}

/** Retries one leftover save, unless the cloud already has this copy or a newer one, or it was deleted. */
async function retryPendingWorkout(uid: string, key: string, entry: PendingWorkout): Promise<void> {
  const savedAt = entry.pendingSavedAt;
  if (savedAt) {
    // Throws if the cloud can't be reached: the copy is kept, because not knowing is not "deleted".
    const inCloud = await cloud.fetchWorkoutStatus(uid, entry.id);
    if (!inCloud.exists && entry.cloudConfirmed) {
      if (readPending()[key]?.pendingSavedAt === savedAt) dropDeletedElsewhere(uid, key, savedAt, entry);
      return;
    }
    if (inCloud.updatedAt && new Date(inCloud.updatedAt).getTime() >= new Date(savedAt).getTime()) {
      settlePending(key, savedAt);
      return;
    }
  }
  // Deleted or saved again while we were asking: nothing left to retry.
  const now = readPending()[key];
  if (!now || now.pendingSavedAt !== savedAt) return;
  await uploadPending(uid, key, entry);
}

let retryTimer: ReturnType<typeof setTimeout> | undefined;

/** The browser is online but the cloud isn't answering yet: try again shortly. */
function retryLater(uid: string): void {
  clearTimeout(retryTimer);
  const epoch = sync.epoch;
  retryTimer = setTimeout(() => {
    if (epoch === sync.epoch) syncEverything(uid).catch(err => console.warn('[Sync] Will retry:', err));
  }, 30_000);
}

let pendingRetry: { uid: string; run: Promise<void> } | null = null;

function retryPendingWorkouts(uid: string): Promise<void> {
  if (pendingRetry?.uid === uid) return pendingRetry.run;
  const epoch = sync.epoch;
  const run = track(
    Promise.all(
      pendingFor(uid).map(([key, w]) =>
        retryPendingWorkout(uid, key, w).catch(err => {
          // The copy stays on the device for the next try. Being offline is not a failure.
          if (epoch !== sync.epoch || isOffline()) return;
          if (err?.code === 'unavailable') {
            retryLater(uid);
            return;
          }
          markSyncFailed();
          reportSaveError(err, `workout "${w.name || 'session'}"`);
        })
      )
    )
  ).then(() => {
    if (pendingRetry?.run === run) pendingRetry = null;
  });
  pendingRetry = { uid, run };
  return run;
}

/** Retries what is left, then waits for the cloud to answer every write. True only if nothing is left over. */
async function syncEverything(uid: string): Promise<boolean> {
  const { epoch, failures } = sync;
  await retryPendingWorkouts(uid);
  await waitForPendingWrites(db);
  await new Promise(r => setTimeout(r, 0)); // let refused writes report themselves first
  if (epoch !== sync.epoch) return false;
  const ok = sync.failures === failures && pendingFor(uid).length === 0;
  if (ok) {
    sync.confirmed = true;
    sync.failed = false;
  }
  emitSyncState();
  return ok;
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', emitSyncState);
  window.addEventListener('online', () => {
    emitSyncState();
    const u = realUser();
    if (u && !isGuestMode()) syncEverything(u.uid).catch(err => console.warn('[Sync] Will retry:', err));
  });
}

// Latest known data, used to give the AI coach context and to build backups.
/** The signed-in person's own profile, once it has loaded. Never defaults or the guest's. */
let loadedProfile: { uid: string; profile: UserProfile } | null = null;

let latest: AthleteData & { username: string } = {
  workouts: [],
  templates: [],
  profile: null,
  loading: true,
  username: 'Athlete'
};

// ---------------------------------------------------------------------------
// Account setup. The live subscription starts as soon as Firebase creates the account, often
// before register() continues, so whichever runs first must know what was typed at sign-up.
// ---------------------------------------------------------------------------

interface SignUp {
  email: string;
  name: string;
  choices: Partial<UserProfile>;
}

/** Kept until the cloud has the profile, so closing the app or a failed save doesn't lose it. */
const SIGN_UP_KEY = 'training_intel_sign_up_v1';
let currentSignUp: SignUp | null = null;

function rememberSignUp(signUp: SignUp): void {
  currentSignUp = signUp;
  try { localStorage.setItem(SIGN_UP_KEY, JSON.stringify(signUp)); } catch {}
}

function forgetSignUp(): void {
  currentSignUp = null;
  try { localStorage.removeItem(SIGN_UP_KEY); } catch {}
}

function readSignUp(email: string): SignUp | null {
  let signUp = currentSignUp;
  if (!signUp) {
    try { signUp = JSON.parse(localStorage.getItem(SIGN_UP_KEY) || 'null'); } catch {}
  }
  return signUp && signUp.email === email.toLowerCase() ? signUp : null;
}

function starterProfile(u: FirebaseUser): { name: string; choices: Partial<UserProfile> } {
  const signUp = readSignUp(u.email || '');
  return { name: signUp?.name || formatAthleteName(u.displayName, u.email || ''), choices: signUp?.choices || {} };
}

const setups = new Map<string, Promise<boolean>>();

/** Creates the account's documents if they are missing. False: the cloud couldn't be reached. */
function setUpAccount(u: FirebaseUser): Promise<boolean> {
  const running = setups.get(u.uid);
  if (running) return running;
  const email = u.email || '';
  const { name, choices } = starterProfile(u);
  const run = cloud
    .ensureAthleteAccount(u.uid, email, name, choices)
    .then(done => {
      if (done && readSignUp(email)) {
        try { localStorage.removeItem(SIGN_UP_KEY); } catch {}
      }
      return done;
    })
    .finally(() => setups.delete(u.uid));
  setups.set(u.uid, run);
  return run;
}

/** Sets the account up, and keeps trying while the athlete stays signed in. */
async function setUpAccountUntilDone(u: FirebaseUser): Promise<void> {
  const epoch = sync.epoch;
  while (epoch === sync.epoch) {
    const done = await setUpAccount(u).catch(err => {
      console.warn('[Account] Setup will retry:', err);
      return false;
    });
    if (done) return;
    await new Promise(r => setTimeout(r, 30_000));
  }
  throw new Error('signed out before the account was set up');
}

// ---------------------------------------------------------------------------
// Network helper for the AI server (verified token, timeout, retries)
// ---------------------------------------------------------------------------

async function callServer<T>(path: string, body: unknown, opts: { timeoutMs?: number; retries?: number } = {}): Promise<T> {
  const { timeoutMs = 60_000, retries = 2 } = opts;
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to use the AI coach.');

  let lastErr: any;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const token = await user.getIdToken(attempt > 0);
      const res = await fetch(`${BASE_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        throw Object.assign(new Error(`The AI server sent an unexpected response (HTTP ${res.status}).`), {
          retryable: res.status >= 500
        });
      }
      if (res.ok) return data as T;
      const retryable = res.status >= 500 || res.status === 401;
      throw Object.assign(new Error(data?.error || `AI request failed (HTTP ${res.status}).`), { retryable });
    } catch (err: any) {
      lastErr = err?.name === 'AbortError' ? Object.assign(new Error('The AI coach took too long to answer. Please try again.'), { retryable: true }) : err;
      const networkError = err instanceof TypeError; // fetch failed (offline, DNS, CORS)
      if (attempt < retries && (networkError || lastErr?.retryable)) {
        await new Promise(r => setTimeout(r, 800 * 2 ** attempt));
        continue;
      }
      break;
    } finally {
      clearTimeout(timer);
    }
  }
  if (lastErr instanceof TypeError) throw new Error('Could not reach the AI coach. Check your internet connection.');
  throw lastErr;
}

/** Compact snapshot of the athlete's training that the server feeds into the AI prompt. */
function aiContext() {
  const cutoff = Date.now() - 120 * 24 * 60 * 60 * 1000;
  const recent = latest.workouts.filter(w => {
    const t = new Date(w.completedAt || w.startedAt || 0).getTime();
    return t >= cutoff;
  });
  const workouts = (recent.length >= 10 ? recent : latest.workouts.slice(0, 10)).slice(0, 150);
  return {
    username: latest.profile?.name || latest.username,
    profile: latest.profile || DEFAULT_USER_PROFILE,
    workouts,
    totalWorkouts: latest.workouts.length,
    personalRecords: computePersonalRecords(latest.workouts)
  };
}

// ---------------------------------------------------------------------------
// Automatic transfer from the previous version (old AI Studio server)
// ---------------------------------------------------------------------------

type LegacyListener = (message: string) => void;
const legacyListeners = new Set<LegacyListener>();
let legacyRun: { uid: string; session: number; password?: string; run: Promise<TransferResult> } | null = null;
/** Goes up at every sign-out, so a transfer still running for the last person is recognised. */
let session = 0;

/** How this person signed in this time. An account can have both Google and a password. */
let signedInWith: { uid: string; provider: string } | null = null;

async function learnSignInMethod(u: FirebaseUser): Promise<void> {
  try {
    const provider = (await u.getIdTokenResult()).signInProvider;
    if (provider && auth.currentUser?.uid === u.uid) signedInWith = { uid: u.uid, provider };
  } catch {
    // offline with an expired token: go by the linked providers until it is known
  }
}

/** Decided by the current sign-in, as the server does, not by which providers are linked. */
function isGoogleUser(u: FirebaseUser): boolean {
  if (signedInWith?.uid === u.uid) return signedInWith.provider === 'google.com';
  return u.providerData.some(p => p.providerId === 'google.com');
}

async function legacyPost<T>(path: string, body: unknown, token?: string): Promise<{ status: number; data: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000); // the server gives each old server 60s
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

const USED_GOOGLE_BEFORE = 'If you used Google on the previous version, sign in with Google to bring your workouts over.';

interface TransferResult {
  status: 'moved' | 'nothing-new' | 'not-found' | 'needs-password' | 'disabled' | 'skipped';
  message?: string;
}

const LEGACY_RECHECK_KEY = 'training_intel_legacy_checked_at';
const LEGACY_RECHECK_EVERY_MS = 6 * 60 * 60 * 1000;

interface LegacyExport {
  found: boolean;
  needsPassword?: boolean;
  disabled?: boolean;
  error?: string;
  sources?: Array<{
    name: string;
    status: 'found' | 'not-found' | 'unavailable';
    archive?: TrainingDataArchive;
    chatHistory?: AIMessage[];
  }>;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Copies the athlete's workouts, templates, profile and AI chat from the old servers into
 * Firestore, merging without overwriting (see planBackupImport). Each old server is handled
 * and marked done on its own: the first time it brings everything, later only workouts that
 * appeared there since. Workouts brought in once, from anywhere, are never re-added, so
 * deleting one here keeps it deleted.
 */
function transferFromPreviousVersion(password?: string, knownOldAccount = false, manual = false): Promise<TransferResult> {
  const u = realUser();
  if (!u || !u.email) return Promise.resolve({ status: 'skipped' });
  if (!isGoogleUser(u) && !password) return Promise.resolve({ status: 'needs-password' }); // email accounts are matched by their old password
  const uid = u.uid;
  const email = u.email;
  const mySession = session;
  const stillHere = () => session === mySession && realUser()?.uid === uid;

  // Join a run only if it is this person's, with this password. Otherwise start another: at
  // once for a different person, after the first one for the same person.
  const previous = legacyRun?.uid === uid && legacyRun.session === mySession ? legacyRun : null;
  if (previous && previous.password === password) return previous.run;

  const run = (async (): Promise<TransferResult> => {
    await previous?.run.catch(() => {});
    if (!stillHere()) return { status: 'skipped' };
    // The profile must exist first, or the one from the previous version has nothing to replace.
    if (!(await setUpAccount(u))) throw new Error("couldn't reach the cloud");

    const token = await u.getIdToken();
    const { status, data } = await legacyPost<LegacyExport>('/legacy/export', { password }, token);
    if (status === 429) throw new Error(data?.error || 'Too many attempts. Please wait 15 minutes.');
    if (status !== 200) throw new Error(data?.error || `Transfer failed (HTTP ${status})`);
    if (data.disabled) return { status: 'disabled' };
    const sources = Array.isArray(data.sources) ? data.sources : [];

    if (!stillHere()) return { status: 'skipped' };
    const account = await cloud.fetchAccountFromServer(uid);
    const doneBefore = account.legacyServerSources;
    const movedBefore = new Set(account.legacyMovedIds);
    // Kept up to date between sources, so the second one merges with what the first brought.
    const current = { workouts: account.workouts, templates: account.templates, profile: account.profile };
    let hasChat = account.hasChat;

    const totals = { added: 0, updated: 0, templatesAdded: 0, profileRestored: false };
    let anyFirstTime = false;
    let firstError: unknown = null;

    for (const source of sources) {
      if (source.status !== 'found') continue;
      if (!stillHere()) return { status: 'skipped' };
      const firstTime = !doneBefore[source.name];
      try {
        const archive = storageVault.parseArchive(JSON.stringify(source.archive ?? null));
        if (!archive) throw new Error('The previous version sent data in an unexpected format.');
        const everyId = (archive.workouts || [])
          .filter(w => isGenuineWorkout(withReadableDates(w)))
          .map(w => cloud.toSafeId(w.id));
        archive.workouts = (archive.workouts || []).filter(w => !movedBefore.has(cloud.toSafeId(w?.id)));
        if (firstTime) {
          anyFirstTime = true;
          // parseArchive makes up a profile when there is none; that must not replace a real one.
          if (!source.archive?.profile) archive.profile = undefined as any;
        } else {
          const here = new Set(current.workouts.map(w => cloud.toSafeId(w.id)));
          archive.workouts = archive.workouts.filter(w => !here.has(cloud.toSafeId(w?.id)));
          archive.templates = [];
          archive.profile = undefined as any;
        }
        const plan = planBackupImport(archive, current);
        const chat = firstTime && !hasChat && Array.isArray(source.chatHistory) ? source.chatHistory : [];

        const writes: Promise<unknown>[] = [];
        if (plan.workoutsToWrite.length) writes.push(cloud.saveWorkouts(uid, plan.workoutsToWrite));
        for (const t of plan.templatesToWrite) writes.push(cloud.saveTemplate(uid, t));
        if (plan.profileToWrite) writes.push(cloud.saveProfile(uid, email, plan.profileToWrite));
        if (chat.length) writes.push(cloud.saveChatHistory(uid, chat));
        // Only record the transfer once every write is confirmed by the cloud.
        await track(Promise.all(writes));
        await track(cloud.markLegacySourceImported(uid, source.name, { ...plan.stats, chatMessages: chat.length }, everyId, firstTime));

        const written = new Set(plan.workoutsToWrite.map(w => cloud.toSafeId(w.id)));
        current.workouts = [...current.workouts.filter(w => !written.has(cloud.toSafeId(w.id))), ...plan.workoutsToWrite];
        current.templates = [...current.templates, ...plan.templatesToWrite];
        if (plan.profileToWrite) current.profile = plan.profileToWrite;
        hasChat = hasChat || chat.length > 0;
        totals.added += plan.stats.added;
        totals.updated += plan.stats.updated;
        totals.templatesAdded += plan.stats.templatesAdded;
        totals.profileRestored = totals.profileRestored || plan.stats.profileRestored;
      } catch (err) {
        firstError = firstError || err; // this source is retried next time; carry on with the others
      }
    }

    if (!stillHere()) return { status: 'skipped' };
    const missing = sources.filter(s => s.status === 'unavailable');
    if (!firstError && missing.length === 0) {
      try { localStorage.setItem(`${LEGACY_RECHECK_KEY}_${uid}`, String(Date.now())); } catch {}
    }

    let message = '';
    if (totals.added + totals.updated > 0 || totals.profileRestored) {
      message = anyFirstTime
        ? `Moved your data from the previous version: ${[
            `${plural(totals.added, 'workout')} added`,
            totals.updated ? `${totals.updated} updated to the newer copy` : '',
            `${plural(totals.templatesAdded, 'template')} added`,
            totals.profileRestored ? 'profile restored' : ''
          ].filter(Boolean).join(', ')}.`
        : `Found ${plural(totals.added, 'more workout')} on the previous version and added ${totals.added === 1 ? 'it' : 'them'} to your history.`;
      legacyListeners.forEach(l => l(message));
    }
    if (firstError) throw firstError;
    if (missing.some(s => !doneBefore[s.name])) {
      const notice = "Part of the previous version didn't answer, so some older workouts may still be missing. Nothing was lost. We'll look again next time you sign in, or use \"Bring Over Missing Workouts\" in Settings.";
      if (manual) message = [message, notice].filter(Boolean).join(' ');
      else if (data.found) syncErrorListeners.forEach(l => l(notice));
    }
    // Google: no data on the old servers. Email: either no old account or a different password.
    if (!data.found) return { status: 'not-found' };
    if (message) return { status: 'moved', message };
    return { status: 'nothing-new', message: 'Everything from the previous version is already here.' };
  })()
    .catch((err): TransferResult => {
      console.warn('[Transfer] Will retry next sign-in:', err);
      if (!stillHere()) return { status: 'skipped' };
      if (manual) throw err;
      // Only worry the athlete when we know they have data on the previous version.
      if (knownOldAccount || isGoogleUser(u)) {
        syncErrorListeners.forEach(l => l(`Couldn't finish moving your data from the previous version yet (${err?.message || err}). Nothing was lost — it will retry next time you sign in.`));
      }
      return { status: 'skipped' };
    })
    .finally(() => {
      if (legacyRun?.run === run) legacyRun = null;
    });
  legacyRun = { uid, session: mySession, password, run };
  return run;
}

/** Google accounts: look for new workouts on the previous version now and then (cheap, silent). */
function maybeRecheckPreviousVersion(uid: string): void {
  try {
    const last = Number(localStorage.getItem(`${LEGACY_RECHECK_KEY}_${uid}`) || 0);
    if (Date.now() - last < LEGACY_RECHECK_EVERY_MS) return;
  } catch {}
  transferFromPreviousVersion();
}

/** Old (pre-Firebase) email account? Checks the email + password against the previous version. */
async function previousVersionAccepts(email: string, password: string): Promise<boolean | 'unavailable'> {
  try {
    const { status, data } = await legacyPost<any>('/legacy/verify', { email, password });
    if (status === 429 && data?.error) throw new Error(data.error);
    if (status >= 500) return 'unavailable';
    return status === 200 && Boolean(data?.valid);
  } catch (err: any) {
    if (err?.message?.includes('Too many')) throw err;
    return 'unavailable';
  }
}

/**
 * What a backup file is compared with. Always read from the server: what is on screen may not
 * have loaded yet, and a workout missing from it would let an old file replace a newer copy.
 */
async function readAccountForImport(uid: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const account = await Promise.race([
      cloud.fetchAccountFromServer(uid),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out')), 20_000);
      })
    ]);
    // Finished workouts still waiting on this device count too, dated when they were saved.
    return { ...account, workouts: withPending(uid, account.workouts, true) };
  } catch (err) {
    console.warn('[Backup] Could not read the account:', err);
    throw new Error("Couldn't read your account in the cloud to compare it with the backup, so nothing was changed. Please check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export const api = {
  // ----- Accounts ---------------------------------------------------------

  async register(params: {
    email: string;
    username: string;
    password: string;
    primaryGoal?: string;
    experienceLevel?: string;
    trainingDaysPerWeek?: number;
    weightUnit?: 'kg' | 'lbs';
  }): Promise<AuthResponse> {
    const email = params.email.trim().toLowerCase();
    const name = formatAthleteName(params.username, email);
    const initial: Partial<UserProfile> = {
      primaryGoal: (params.primaryGoal || 'hypertrophy') as any,
      experienceLevel: (params.experienceLevel || 'intermediate') as any,
      trainingDaysPerWeek: params.trainingDaysPerWeek || 4,
      weightUnit: params.weightUnit || 'kg',
      preferredUnit: params.weightUnit || 'kg'
    };
    rememberSignUp({ email, name, choices: initial });
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, email, params.password);
    } catch (err) {
      forgetSignUp(); // nothing was created, so these must not reach an account that already exists
      throw friendlyAuthError(err);
    }
    setGuestMode(false); // only now: a failed attempt leaves the demo as it was
    signedInWith = { uid: cred.user.uid, provider: 'password' };
    await updateFirebaseProfile(cred.user, { displayName: name }).catch(() => {});
    // The account exists now, so a failure here is not a failed sign-up: it is tried again.
    const saved = await setUpAccount(cred.user).catch(err => {
      console.warn('[Account] Setup will retry:', err);
      return false;
    });
    if (!saved) {
      syncErrorListeners.forEach(l => l("Your account is ready, but your profile isn't saved to the cloud yet. Your choices are kept on this device and we'll keep trying."));
    }
    transferFromPreviousVersion(params.password);
    const profile = { ...DEFAULT_USER_PROFILE, ...initial, id: `prof_${cred.user.uid}`, name } as UserProfile;
    return { success: true, token: '', user: toAuthUser(cred.user, name), profile };
  },

  /**
   * Signs in. People from the previous version sign in with their old email + password the
   * first time; their account is created here and their data moved across. Firebase needs
   * passwords of 6+ characters, so if the old one is shorter this throws an error with
   * code NEEDS_NEW_PASSWORD and the form asks for a new one (sent as newPassword).
   */
  async login(params: { email: string; password: string; newPassword?: string }): Promise<AuthResponse> {
    const email = params.email.trim().toLowerCase();
    const password = params.password;
    const newPassword = params.newPassword?.trim() || '';
    let cred;
    let createdFromOldAccount = false;
    try {
      // A Firebase password is never shorter than 6, so skip the guaranteed failure.
      if (password.length < 6) throw Object.assign(new Error('short'), { code: 'auth/invalid-credential' });
      cred = await signInWithEmailAndPassword(auth, email, password);
    } catch (err: any) {
      const notFound = ['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password'].includes(err?.code);
      // First sign-in since the upgrade: if the previous version knows this email + password,
      // create the account here and bring the data across.
      const oldAccount = notFound ? await previousVersionAccepts(email, password) : false;
      if (oldAccount === 'unavailable') {
        throw new Error("Email or password is incorrect. If this is your first time on the new version, we couldn't reach the previous one to check your account just now: please try again in a minute.");
      }
      if (oldAccount) {
        let finalPassword = password;
        if (password.length < 6) {
          if (!newPassword) {
            throw Object.assign(
              new Error('Welcome back! We found your account and your data is safe. The upgraded app needs passwords of at least 6 characters, so please choose a new password below.'),
              { code: 'NEEDS_NEW_PASSWORD' }
            );
          }
          if (newPassword.length < 6) throw new Error('Your new password must be at least 6 characters long.');
          finalPassword = newPassword;
        }
        try {
          cred = await createUserWithEmailAndPassword(auth, email, finalPassword);
          createdFromOldAccount = true;
        } catch (createErr: any) {
          if (createErr?.code === 'auth/email-already-in-use') {
            throw new Error('Email or password is incorrect. Your account has already moved to the upgraded app, so use the password you chose then, or "Forgot password?".');
          }
          throw friendlyAuthError(createErr);
        }
      } else if (notFound) {
        // The same words for every reason, so they tell a stranger nothing about an account.
        throw new Error(`Email or password is incorrect. ${USED_GOOGLE_BEFORE}`);
      } else {
        throw friendlyAuthError(err);
      }
    }
    setGuestMode(false); // only now: a failed attempt leaves the demo as it was
    signedInWith = { uid: cred.user.uid, provider: 'password' };
    await setUpAccount(cred.user).catch(() => {});
    // The old password is what unlocks the data on the previous version.
    transferFromPreviousVersion(password, createdFromOldAccount);
    const user = toAuthUser(cred.user);
    return { success: true, token: '', user, profile: { ...DEFAULT_USER_PROFILE, name: user.username } as UserProfile };
  },


  /** Signs in with Google (or completes a sign-in already done with signInWithGoogle). */
  async loginWithGoogle(_params?: { uid?: string; email?: string; displayName?: string }): Promise<AuthResponse> {
    let u = realUser();
    if (!u) {
      try {
        u = await signInWithGoogle();
      } catch (err) {
        throw friendlyAuthError(err);
      }
    }
    const user = toAuthUser(u);
    setGuestMode(false); // only now: a failed attempt leaves the demo as it was
    signedInWith = { uid: u.uid, provider: 'google.com' };
    await setUpAccount(u).catch(() => {});
    transferFromPreviousVersion();
    return { success: true, token: '', user, profile: { ...DEFAULT_USER_PROFILE, name: user.username } as UserProfile };
  },

  /**
   * Guest demo. Signs in anonymously so the AI coach still works (server needs a verified
   * token); if anonymous sign-in is disabled the demo still runs, just without the AI.
   */
  async loginAsGuest(): Promise<AuthResponse> {
    if (realUser()) await signOutFromFirebase().catch(() => {});
    setGuestMode(true);
    guest.reset();
    if (!auth.currentUser) {
      await signInAnonymously(auth).catch(err => console.warn('[Auth] Anonymous sign-in unavailable:', err?.code || err));
    }
    return { success: true, token: '', user: GUEST_USER, profile: GUEST_PROFILE };
  },

  async sendPasswordReset(email: string): Promise<void> {
    const clean = email.trim().toLowerCase();
    if (!clean) throw new Error('Enter your email address first.');
    try {
      await sendPasswordResetEmail(auth, clean);
    } catch (err: any) {
      // Don't reveal whether an account exists for this email
      if (err?.code === 'auth/user-not-found') return;
      throw friendlyAuthError(err);
    }
  },

  async logout(): Promise<void> {
    setGuestMode(false);
    guest.listeners.clear();
    session++;
    loadedProfile = null;
    signedInWith = null;
    currentSignUp = null; // the stored copy stays until the cloud has the profile
    resetSyncState();
    latest = { workouts: [], templates: [], profile: null, loading: true, username: 'Athlete' };
    const u = auth.currentUser;
    if (u?.isAnonymous) {
      await u.delete().catch(() => signOutFromFirebase().catch(() => {}));
    } else {
      await signOutFromFirebase().catch(() => {});
    }
  },

  /**
   * Looks on the previous version for workouts that aren't here yet and adds them.
   * Email accounts need the password they used on the previous version.
   */
  async recheckPreviousVersion(oldPassword?: string): Promise<string> {
    const u = realUser();
    if (!u) throw new Error('Please sign in first.');
    const r = await transferFromPreviousVersion(oldPassword?.trim() || undefined, true, true);
    switch (r.status) {
      case 'moved':
      case 'nothing-new':
        return r.message || 'Done.';
      case 'needs-password':
        throw new Error('Enter the password you used on the previous version.');
      case 'not-found':
        throw new Error(isGoogleUser(u)
          ? 'No account for this Google address was found on the previous version.'
          : `That password doesn't match an email account on the previous version. ${USED_GOOGLE_BEFORE}`);
      case 'disabled':
        throw new Error('Moving data from the previous version has been switched off.');
      default:
        throw new Error('Could not check the previous version right now. Please try again.');
    }
  },

  usesGoogleSignIn(): boolean {
    const u = realUser();
    return Boolean(u && isGoogleUser(u));
  },

  /** Called once with a summary after data is moved from the previous version. */
  onTransferComplete(listener: (message: string) => void): () => void {
    legacyListeners.add(listener);
    return () => legacyListeners.delete(listener);
  },

  /** Called with a human-readable message whenever a background save fails. */
  onSyncError(listener: SyncErrorListener): () => void {
    syncErrorListeners.add(listener);
    return () => syncErrorListeners.delete(listener);
  },

  /** Tells the listener the current state at once, then every time it changes. */
  onSyncState(listener: (s: SyncState) => void): () => void {
    sync.last = currentSyncState();
    sync.listeners.add(listener);
    listener(sync.last);
    return () => sync.listeners.delete(listener);
  },

  // ----- Live data ---------------------------------------------------------

  /**
   * Streams the athlete's data. Firestore serves the on-device copy first (instant, offline),
   * then live updates from any device. Returns an unsubscribe function.
   */
  subscribeToData(handlers: AthleteDataHandlers): () => void {
    if (isGuestMode()) {
      if (guest.workouts.length === 0) guest.reset();
      guest.listeners.add(handlers.onData);
      handlers.onData({ workouts: guest.workouts, templates: guest.templates, profile: guest.profile, loading: false });
      return () => guest.listeners.delete(handlers.onData);
    }

    const u = realUser();
    if (!u) return () => {};
    const uid = u.uid;
    const email = u.email || '';
    const state: AthleteData = { workouts: [], templates: [], profile: null, loading: true };
    let gotWorkouts = false;
    let gotAccount = false;
    let listed: Workout[] = []; // the cloud's list, or the device's copy of it
    let serverAnswered = false;

    // Nothing from the guest demo or the last person may stand in for this person's data.
    if (loadedProfile?.uid !== uid) loadedProfile = null;
    latest = { ...state, username: formatAthleteName(u.displayName, email) };

    const push = () => {
      if (realUser()?.uid !== uid) return; // someone else has signed in since
      state.loading = !(gotWorkouts && gotAccount);
      if (gotWorkouts) state.workouts = sortWorkoutsNewestFirst(withPending(uid, listed, serverAnswered));
      latest = { ...state, username: state.profile?.name || formatAthleteName(u.displayName, email) };
      handlers.onData({ ...state });
    };

    const unsub = cloud.subscribeToAthleteData(uid, {
      onWorkouts: (workouts, fromCache, confirmedIds) => {
        noteConfirmed(uid, confirmedIds);
        gotWorkouts = true;
        listed = workouts;
        serverAnswered = serverAnswered || !fromCache;
        push();
      },
      onTemplates: templates => {
        state.templates = templates.length > 0 ? templates : WORKOUT_TEMPLATES;
        push();
      },
      onAccount: account => {
        gotAccount = true;
        state.profile = account?.profile
          ? { ...account.profile, name: formatAthleteName(account.profile.name || account.username, email) }
          : { ...DEFAULT_USER_PROFILE, ...starterProfile(u).choices, id: `prof_${uid}`, name: starterProfile(u).name } as UserProfile;
        if (realUser()?.uid === uid) loadedProfile = account?.profile ? { uid, profile: state.profile } : null;
        push();
      },
      onError: err => {
        console.error('[Firestore] Live sync error:', err);
        handlers.onError?.(err);
      }
    });

    const onDropped = () => {
      // Only for one that was on screen because it was waiting; the listing reports the rest.
      if (gotWorkouts && withPending(uid, listed, serverAnswered).length < state.workouts.length) push();
    };
    pendingDroppedListeners.add(onDropped);

    resetSyncState();
    syncEverything(uid).catch(err => console.warn('[Sync] Will retry:', err));

    // First-time setup and one-off import of anything the old app left on this device.
    learnSignInMethod(u)
      .then(() => setUpAccountUntilDone(u))
      .then(() => cloud.importLegacyDeviceData(uid, email))
      .then(n => {
        if (isGoogleUser(u)) maybeRecheckPreviousVersion(u.uid);
        return n;
      })
      .then(n => {
        if (n > 0) console.info(`[Migration] Uploaded ${n} workouts saved on this device by the previous app version.`);
      })
      .catch(err => console.warn('[Account] Setup will retry next launch:', err));

    return () => {
      pendingDroppedListeners.delete(onDropped);
      unsub();
    };
  },

  // ----- Workouts -----------------------------------------------------------

  /** Answers at once if this device keeps a copy; otherwise only when the cloud has it. Throws if neither. */
  async saveWorkout(workout: Workout): Promise<Workout> {
    if (!isGenuineWorkout(workout)) {
      throw new Error('Invalid workout session: must have an exercises array and timing.');
    }
    if (isGuestMode()) {
      const w = { ...workout, userId: GUEST_USER_ID };
      guest.workouts = sortWorkoutsNewestFirst([w, ...guest.workouts.filter(x => x.id !== w.id)]);
      guest.emit();
      return w;
    }
    const uid = requireUid();
    const { kept, answer } = cloudSaveWorkout(uid, workout);
    if (kept) background(answer, `workout "${workout.name || 'session'}"`);
    else await track(answer);
    return { ...workout, id: cloud.toSafeId(workout.id), userId: uid };
  },

  async deleteWorkout(id: string): Promise<void> {
    if (isGuestMode()) {
      guest.workouts = guest.workouts.filter(w => w.id !== id);
      guest.emit();
      return;
    }
    const uid = requireUid();
    forgetPending(uid, id);
    background(cloud.deleteWorkout(uid, id), 'the workout deletion');
  },

  async clearAllWorkouts(): Promise<void> {
    if (isGuestMode()) {
      guest.workouts = [];
      guest.emit();
      return;
    }
    const uid = requireUid();
    forgetPending(uid);
    await track(cloud.deleteAllWorkouts(uid));
  },

  async purgeInvalidWorkouts(): Promise<number> {
    if (isGuestMode()) return 0;
    return cloud.deleteInvalidWorkouts(requireUid());
  },

  /** Retries anything left over, then waits until the cloud has confirmed every change. */
  async syncAllData(): Promise<{ success: boolean; message?: string }> {
    if (isGuestMode()) return { success: true, message: 'Guest demo data lives on this device only.' };
    const uid = requireUid();
    const timeout = new Promise<'timeout'>(r => setTimeout(() => r('timeout'), 15_000));
    // A sign-in that finishes meanwhile restarts the bookkeeping: that is no failed save, so check again.
    const check = async (): Promise<boolean | 'switched'> => {
      for (;;) {
        const { epoch } = sync;
        const ok = await syncEverything(uid).catch(() => false);
        if (epoch === sync.epoch) return ok;
        if (auth.currentUser?.uid !== uid) return 'switched';
      }
    };
    const result = await Promise.race([check(), timeout]);
    if (auth.currentUser?.uid !== uid || result === 'switched') return { success: false };
    if (result === true) return { success: true, message: 'Everything is saved to the cloud.' };
    return result === 'timeout' || isOffline()
      ? { success: false, message: 'Saved on this device. It will upload automatically when you are back online.' }
      : {
          success: false,
          message: Object.keys(readPending()).length > 0
            ? "Some changes couldn't be saved to the cloud. Finished workouts are kept on this device and will be tried again."
            : "Some changes couldn't be saved to the cloud. Finish any workout in progress, then reload the page."
        };
  },

  // ----- Templates ----------------------------------------------------------

  async saveTemplate(template: WorkoutTemplate): Promise<WorkoutTemplate> {
    if (isGuestMode()) {
      guest.templates = [...guest.templates.filter(t => t.id !== template.id), template];
      guest.emit();
      return template;
    }
    background(cloud.saveTemplate(requireUid(), template), `template "${template.name}"`);
    return template;
  },

  async deleteTemplate(id: string): Promise<void> {
    if (isGuestMode()) {
      guest.templates = guest.templates.filter(t => t.id !== id);
      guest.emit();
      return;
    }
    background(cloud.deleteTemplate(requireUid(), id), 'the template deletion');
  },

  // ----- Profile ------------------------------------------------------------

  async updateProfile(changes: Partial<UserProfile>): Promise<UserProfile> {
    const u = realUser();
    if (!isGuestMode()) {
      if (!u) throw new Error('You are signed out. Please sign in again.');
      // The form sends every field, so one filled in from defaults would replace the real
      // profile. Refused, not kept for later, for the same reason.
      if (loadedProfile?.uid !== u.uid) {
        throw new Error("your profile hasn't loaded yet, so nothing was changed. Please try again in a moment.");
      }
    }
    const base = isGuestMode() ? guest.profile : loadedProfile!.profile;
    const now = new Date().toISOString();
    // customizedAt marks a profile the athlete has edited, so a backup import never overwrites it
    const merged = { ...base, ...changes, id: base.id || `prof_${Date.now()}`, updatedAt: now, customizedAt: now } as UserProfile;
    if (isGuestMode()) {
      guest.profile = merged;
      guest.emit();
      return merged;
    }
    if (!u) throw new Error('You are signed out. Please sign in again.');
    background(cloud.saveProfile(u.uid, u.email || '', merged), 'your profile');
    if (changes.name && changes.name !== u.displayName) {
      updateFirebaseProfile(u, { displayName: changes.name }).catch(() => {});
    }
    return merged;
  },

  // ----- Derived / static data ---------------------------------------------

  async getExercises(): Promise<Exercise[]> {
    return EXERCISE_DATABASE;
  },

  getPersonalRecords(workouts: Workout[] = latest.workouts): PersonalRecord[] {
    return computePersonalRecords(workouts);
  },

  // ----- Backups ------------------------------------------------------------

  async exportBackup(currentUser?: AuthUser | null, profile?: UserProfile | null): Promise<void> {
    const u = realUser();
    const user = currentUser || (u ? toAuthUser(u) : isGuestMode() ? GUEST_USER : null);
    const archive = storageVault.createArchive(
      user,
      profile || latest.profile,
      latest.workouts,
      latest.templates,
      computePersonalRecords(latest.workouts)
    );
    storageVault.downloadArchive(archive);
  },

  /**
   * Restores a backup file (including ones exported from the old version of the app)
   * without losing anything already in the account. See backupImport.ts for the rules.
   */
  async importBackup(rawJson: string): Promise<{ success: boolean; message?: string }> {
    const archive = storageVault.parseArchive(rawJson);
    if (!archive) {
      throw new Error('Invalid training intelligence backup file. Please check the JSON format.');
    }
    if (isGuestMode()) {
      const plan = planBackupImport(archive, { workouts: guest.workouts, templates: guest.templates, profile: guest.profile });
      const map = new Map(guest.workouts.map(w => [w.id, w]));
      plan.workoutsToWrite.forEach(w => map.set(w.id, w));
      guest.workouts = sortWorkoutsNewestFirst(Array.from(map.values()));
      guest.templates = [...guest.templates, ...plan.templatesToWrite];
      if (plan.profileToWrite) guest.profile = plan.profileToWrite;
      guest.emit();
      return { success: true, message: describeImport(plan.stats) };
    }

    const u = realUser();
    if (!u) throw new Error('You are signed out. Please sign in again.');
    const mySession = session;
    const account = await readAccountForImport(u.uid);
    if (session !== mySession || realUser()?.uid !== u.uid) {
      throw new Error('You signed out before the backup was restored, so nothing was changed.');
    }
    const plan = planBackupImport(archive, account);
    const writes: Promise<unknown>[] = [];
    if (plan.workoutsToWrite.length) writes.push(cloud.saveWorkouts(u.uid, plan.workoutsToWrite));
    for (const t of plan.templatesToWrite) writes.push(cloud.saveTemplate(u.uid, t));
    if (plan.profileToWrite) writes.push(cloud.saveProfile(u.uid, u.email || '', plan.profileToWrite));
    writes.forEach(p => background(p, 'the restored backup'));

    // Tell the athlete whether it has actually reached the cloud yet.
    const confirmed = await Promise.race([
      Promise.all(writes).then(() => true, () => false),
      new Promise<boolean>(r => setTimeout(() => r(false), 20_000))
    ]);
    const where = confirmed ? 'Saved to the cloud.' : 'Saved on this device; it will finish uploading when you are online.';
    return { success: true, message: `${describeImport(plan.stats)} ${where}` };
  },

  // ----- Guest demo -----------------------------------------------------------

  async resetData(mode: 'seed' | 'empty'): Promise<void> {
    if (isGuestMode()) {
      if (mode === 'seed') guest.reset();
      else {
        guest.workouts = [];
        guest.emit();
      }
      return;
    }
    if (mode === 'empty') await this.clearAllWorkouts();
  },

  // ----- Health ---------------------------------------------------------------

  async getHealth(): Promise<{ status: string; healthy: boolean }> {
    try {
      const res = await fetch(`${BASE_URL}/health`);
      return await res.json();
    } catch {
      return { status: 'offline', healthy: false };
    }
  },

  // ----- AI coach -------------------------------------------------------------

  async askAICoach(
    message: string,
    conversationHistory: any[] = []
  ): Promise<{ reply: string; referencedMuscles?: MuscleId[]; suggestedActions?: string[] }> {
    // Older versions saved "I couldn't reach the coach" as an answer of the coach, and on Retry the
    // message itself is already the last one
    const history = conversationHistory.filter(m => m && !String(m.id).startsWith('msg_err_'));
    const last = history[history.length - 1];
    if (last?.sender === 'user' && last.text === message) history.pop();
    return callServer('/ai/chat', {
      message,
      conversationHistory: history.slice(-20),
      context: aiContext()
    });
  },

  async generateAIWorkout({ exactDuration, ...params }: Partial<PlanRequest>): Promise<AIWorkoutPlan> {
    const plan: AIWorkoutPlan = await callServer('/ai/workout', { ...params, context: aiContext() });
    return exactDuration && params.durationMinutes ? { ...plan, durationMinutes: params.durationMinutes } : plan;
  },

  async getChatHistory(): Promise<AIMessage[]> {
    if (isGuestMode()) return guest.chat;
    const u = realUser();
    if (!u) return [];
    try {
      return await cloud.getChatHistory(u.uid);
    } catch (err) {
      console.warn('[Chat] Could not load history:', err);
      return [];
    }
  },

  async saveChatHistory(history: AIMessage[]): Promise<void> {
    if (isGuestMode()) {
      guest.chat = history;
      return;
    }
    const u = realUser();
    if (!u) return;
    background(cloud.saveChatHistory(u.uid, history), 'your AI coach chat');
  },

  async clearChatHistory(): Promise<void> {
    await this.saveChatHistory([]);
  }
};
