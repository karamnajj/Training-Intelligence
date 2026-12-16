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
  AIMessage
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
import { storageVault, isGenuineWorkout } from './storageVault';
import { auth, db, signInWithGoogle, signOutFromFirebase } from './firebase';
import * as cloud from './cloudStore';
import { computePersonalRecords, sortWorkoutsNewestFirst } from './personalRecords';
import { formatAthleteName } from './nameUtils';
import { planBackupImport, describeImport } from './backupImport';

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

function background(p: Promise<unknown>, what: string): void {
  p.catch(err => {
    console.error(`[Sync] ${what} failed:`, err);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const msg = err?.code === 'permission-denied'
      ? `Couldn't save ${what}: the cloud refused the change. Please sign out and back in.`
      : offline
        ? `${what} is saved on this device and will upload when you're back online.`
        : `Couldn't save ${what}: ${err?.message || 'unknown error'}`;
    syncErrorListeners.forEach(l => l(msg));
  });
}

// Finished workouts are also kept in localStorage until the cloud confirms them, so a
// rejected or interrupted save can always be retried and never silently lost.
const PENDING_KEY = 'training_intel_pending_workouts_v2';

function readPending(): Record<string, Workout> {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function writePending(map: Record<string, Workout>) {
  try {
    if (Object.keys(map).length === 0) localStorage.removeItem(PENDING_KEY);
    else localStorage.setItem(PENDING_KEY, JSON.stringify(map));
  } catch {}
}

function cloudSaveWorkout(uid: string, workout: Workout): Promise<Workout> {
  const key = `${uid}:${workout.id}`;
  writePending({ ...readPending(), [key]: workout });
  return cloud.saveWorkout(uid, workout).then(saved => {
    const pending = readPending();
    delete pending[key];
    writePending(pending);
    return saved;
  });
}

function retryPendingWorkouts(uid: string) {
  const pending = readPending();
  for (const [key, w] of Object.entries(pending)) {
    if (key.startsWith(`${uid}:`)) background(cloudSaveWorkout(uid, w), `workout "${w.name}"`);
  }
}

// Latest known data, used to give the AI coach context and to build backups.
let latest: AthleteData & { username: string } = {
  workouts: [],
  templates: [],
  profile: null,
  loading: true,
  username: 'Athlete'
};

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
let legacyRun: Promise<TransferResult> | null = null;

function isGoogleUser(u: FirebaseUser): boolean {
  return u.providerData.some(p => p.providerId === 'google.com');
}

async function legacyPost<T>(path: string, body: unknown, token?: string): Promise<{ status: number; data: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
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

/**
 * Copies the athlete's workouts, templates, profile and AI chat from the old server into
 * Firestore. Runs once per account (retried on the next sign-in if anything fails) and
 * merges without overwriting: see planBackupImport.
 */
interface TransferResult {
  status: 'moved' | 'nothing-new' | 'not-found' | 'needs-password' | 'disabled' | 'skipped';
  message?: string;
}

const LEGACY_RECHECK_KEY = 'training_intel_legacy_checked_at';
const LEGACY_RECHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Copies the athlete's workouts, templates, profile and AI chat from the old server into
 * Firestore, merging without overwriting (see planBackupImport). The first run moves
 * everything; later runs ("re-checks") add only workouts that appeared on the previous
 * version since, e.g. ones the old app had kept on a phone and uploaded later. Workouts
 * already moved once are never re-added, so deleting one here keeps it deleted.
 */
function transferFromPreviousVersion(password?: string, knownOldAccount = false, manual = false): Promise<TransferResult> {
  if (legacyRun) return legacyRun;
  legacyRun = (async (): Promise<TransferResult> => {
    const u = realUser();
    if (!u || !u.email) return { status: 'skipped' };
    const uid = u.uid;
    if (!isGoogleUser(u) && !password) return { status: 'needs-password' }; // email accounts are matched by their old password

    const current = await cloud.fetchAccountFromServer(uid);
    const recheck = Boolean(current.legacyServerImportedAt);

    const token = await u.getIdToken();
    const { status, data } = await legacyPost<any>('/legacy/export', { password }, token);
    if (status === 429) throw new Error(data?.error || 'Too many attempts. Please wait 15 minutes.');
    if (status !== 200) throw new Error(data?.error || `Transfer failed (HTTP ${status})`);
    if (data.disabled) return { status: 'disabled' };
    if (!data.found) {
      // Google: no data on the old server. Email: either no old account or a different password.
      if (isGoogleUser(u) && !recheck) await cloud.markLegacyServerImported(uid, { found: false });
      return { status: 'not-found' };
    }

    const archive = storageVault.parseArchive(JSON.stringify(data.archive));
    if (!archive) throw new Error('The previous version sent data in an unexpected format.');
    const cloudIds = new Set(current.workouts.map(w => cloud.toSafeId(w.id)));
    const movedBefore = new Set(current.legacyMovedIds);
    if (recheck) {
      // Only workouts never moved before; templates/profile/chat were handled the first time.
      archive.workouts = (archive.workouts || []).filter((w: any) => w && typeof w.id === 'string' && !movedBefore.has(cloud.toSafeId(w.id)) && !cloudIds.has(cloud.toSafeId(w.id)));
      archive.templates = [];
      archive.profile = undefined as any;
    }
    const plan = planBackupImport(archive, current);

    const writes: Promise<unknown>[] = [];
    if (plan.workoutsToWrite.length) writes.push(cloud.saveWorkouts(uid, plan.workoutsToWrite));
    for (const t of plan.templatesToWrite) writes.push(cloud.saveTemplate(uid, t));
    if (plan.profileToWrite) writes.push(cloud.saveProfile(uid, u.email, plan.profileToWrite));
    const chat = Array.isArray(data.chatHistory) ? data.chatHistory : [];
    const moveChat = !recheck && !current.hasChat && chat.length > 0;
    if (moveChat) writes.push(cloud.saveChatHistory(uid, chat));
    // Only record the transfer once every write is confirmed by the cloud.
    await Promise.all(writes);

    const allMoved = new Set(movedBefore);
    for (const w of plan.workoutsToWrite) allMoved.add(cloud.toSafeId(w.id));
    if (!recheck) for (const w of (data.archive.workouts || [])) if (w && typeof w.id === 'string') allMoved.add(cloud.toSafeId(w.id));
    await cloud.markLegacyServerImported(uid, { ...plan.stats, chatMessages: moveChat ? chat.length : 0 }, [...allMoved], recheck);
    try { localStorage.setItem(`${LEGACY_RECHECK_KEY}_${uid}`, String(Date.now())); } catch {}

    const moved = plan.stats.added + plan.stats.updated;
    if (moved > 0 || plan.stats.profileRestored) {
      const message = recheck
        ? `Found ${plan.stats.added} more workout${plan.stats.added === 1 ? '' : 's'} on the previous version and added ${plan.stats.added === 1 ? 'it' : 'them'} to your history.`
        : `Moved your data from the previous version: ${describeImport(plan.stats)}`;
      legacyListeners.forEach(l => l(message));
      return { status: 'moved', message };
    }
    return { status: 'nothing-new', message: 'Everything from the previous version is already here.' };
  })()
    .catch((err): TransferResult => {
      console.warn('[Transfer] Will retry next sign-in:', err);
      if (manual) throw err;
      // Only worry the athlete when we know they have data on the previous version.
      const u = realUser();
      if (knownOldAccount || (u && isGoogleUser(u))) {
        syncErrorListeners.forEach(l => l(`Couldn't finish moving your data from the previous version yet (${err?.message || err}). Nothing was lost — it will retry next time you sign in.`));
      }
      return { status: 'skipped' };
    })
    .finally(() => {
      legacyRun = null;
    });
  return legacyRun;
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
async function previousVersionAccepts(email: string, password: string): Promise<boolean> {
  try {
    const { status, data } = await legacyPost<any>('/legacy/verify', { email, password });
    if (status === 429 && data?.error) throw new Error(data.error);
    return status === 200 && Boolean(data?.valid);
  } catch (err: any) {
    if (err?.message?.includes('Too many')) throw err;
    return false;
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
    setGuestMode(false);
    const email = params.email.trim().toLowerCase();
    const name = formatAthleteName(params.username, email);
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(auth, email, params.password);
    } catch (err) {
      throw friendlyAuthError(err);
    }
    await updateFirebaseProfile(cred.user, { displayName: name }).catch(() => {});
    const initial: Partial<UserProfile> = {
      primaryGoal: (params.primaryGoal || 'hypertrophy') as any,
      experienceLevel: (params.experienceLevel || 'intermediate') as any,
      trainingDaysPerWeek: params.trainingDaysPerWeek || 4,
      weightUnit: params.weightUnit || 'kg',
      preferredUnit: params.weightUnit || 'kg'
    };
    await cloud.ensureAthleteAccount(cred.user.uid, email, name, initial);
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
    setGuestMode(false);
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
      if (notFound && (await previousVersionAccepts(email, password))) {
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
      } else if (password.length < 6) {
        throw new Error('Email or password is incorrect.');
      } else {
        throw friendlyAuthError(err);
      }
    }
    await cloud.ensureAthleteAccount(cred.user.uid, email, formatAthleteName(cred.user.displayName, email)).catch(() => {});
    // The old password is what unlocks the data on the previous version.
    transferFromPreviousVersion(password, createdFromOldAccount);
    const user = toAuthUser(cred.user);
    return { success: true, token: '', user, profile: { ...DEFAULT_USER_PROFILE, name: user.username } as UserProfile };
  },


  /** Signs in with Google (or completes a sign-in already done with signInWithGoogle). */
  async loginWithGoogle(_params?: { uid?: string; email?: string; displayName?: string }): Promise<AuthResponse> {
    setGuestMode(false);
    let u = realUser();
    if (!u) {
      try {
        u = await signInWithGoogle();
      } catch (err) {
        throw friendlyAuthError(err);
      }
    }
    const user = toAuthUser(u);
    await cloud.ensureAthleteAccount(u.uid, user.email, user.username).catch(() => {});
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
          : 'That password doesn\'t match your account on the previous version.');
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

    const push = () => {
      state.loading = !(gotWorkouts && gotAccount);
      latest = { ...state, username: state.profile?.name || formatAthleteName(u.displayName, email) };
      handlers.onData({ ...state });
    };

    const unsub = cloud.subscribeToAthleteData(uid, {
      onWorkouts: workouts => {
        gotWorkouts = true;
        state.workouts = workouts;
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
          : { ...DEFAULT_USER_PROFILE, id: `prof_${uid}`, name: formatAthleteName(u.displayName, email) } as UserProfile;
        push();
      },
      onError: err => {
        console.error('[Firestore] Live sync error:', err);
        handlers.onError?.(err);
      }
    });

    retryPendingWorkouts(uid);

    // First-time setup and one-off import of anything the old app left on this device.
    cloud
      .ensureAthleteAccount(uid, email, formatAthleteName(u.displayName, email))
      .then(() => cloud.importLegacyDeviceData(uid, email))
      .then(n => {
        if (isGoogleUser(u)) maybeRecheckPreviousVersion(u.uid);
        return n;
      })
      .then(n => {
        if (n > 0) console.info(`[Migration] Uploaded ${n} workouts saved on this device by the previous app version.`);
      })
      .catch(err => console.warn('[Account] Setup will retry next launch:', err));

    return unsub;
  },

  // ----- Workouts -----------------------------------------------------------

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
    background(cloudSaveWorkout(uid, workout), `workout "${workout.name || 'session'}"`);
    return { ...workout, id: cloud.toSafeId(workout.id), userId: uid };
  },

  async deleteWorkout(id: string): Promise<void> {
    if (isGuestMode()) {
      guest.workouts = guest.workouts.filter(w => w.id !== id);
      guest.emit();
      return;
    }
    background(cloud.deleteWorkout(requireUid(), id), 'the workout deletion');
  },

  async clearAllWorkouts(): Promise<void> {
    if (isGuestMode()) {
      guest.workouts = [];
      guest.emit();
      return;
    }
    await cloud.deleteAllWorkouts(requireUid());
  },

  async purgeInvalidWorkouts(): Promise<number> {
    if (isGuestMode()) return 0;
    return cloud.deleteInvalidWorkouts(requireUid());
  },

  /** Waits until every change made on this device is confirmed by the cloud. */
  async syncAllData(): Promise<{ success: boolean; message?: string }> {
    if (isGuestMode()) return { success: true, message: 'Guest demo data lives on this device only.' };
    requireUid();
    const timeout = new Promise<'timeout'>(r => setTimeout(() => r('timeout'), 15_000));
    const result = await Promise.race([waitForPendingWrites(db).then(() => 'ok' as const), timeout]);
    return result === 'ok'
      ? { success: true, message: 'Everything is saved to the cloud.' }
      : { success: false, message: 'Saved on this device. It will upload automatically when you are back online.' };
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
    const base = latest.profile || DEFAULT_USER_PROFILE;
    const now = new Date().toISOString();
    // customizedAt marks a profile the athlete has edited, so a backup import never overwrites it
    const merged = { ...base, ...changes, id: base.id || `prof_${Date.now()}`, updatedAt: now, customizedAt: now } as UserProfile;
    if (isGuestMode()) {
      guest.profile = merged;
      guest.emit();
      return merged;
    }
    const u = realUser();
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
    const plan = planBackupImport(archive, {
      workouts: latest.workouts,
      templates: latest.templates === WORKOUT_TEMPLATES ? [] : latest.templates,
      profile: latest.profile
    });

    if (isGuestMode()) {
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
    if (mode === 'empty') await cloud.deleteAllWorkouts(requireUid());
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
    return callServer('/ai/chat', {
      message,
      conversationHistory: conversationHistory.slice(-20),
      context: aiContext()
    });
  },

  async generateAIWorkout(params: {
    focus?: string;
    durationMinutes?: number;
    equipment?: string;
  }): Promise<AIWorkoutPlan> {
    return callServer('/ai/workout', { ...params, context: aiContext() });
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
    cloud.saveChatHistory(u.uid, history).catch(err => console.warn('[Chat] Could not save history:', err));
  },

  async clearChatHistory(): Promise<void> {
    await this.saveChatHistory([]);
  }
};
