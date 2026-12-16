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
      'Email or password is incorrect. If you created your account before the December 2026 upgrade, use "Forgot password?" or create the account again with the same email — your workouts on this device will be carried over.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/user-not-found':
      'No account with this email yet. If you signed up before the December 2026 upgrade, create the account again with the same email — your workouts on this device will be carried over.',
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
    const profile = { ...DEFAULT_USER_PROFILE, ...initial, id: `prof_${cred.user.uid}`, name } as UserProfile;
    return { success: true, token: '', user: toAuthUser(cred.user, name), profile };
  },

  async login(params: { email: string; password: string }): Promise<AuthResponse> {
    setGuestMode(false);
    let cred;
    try {
      cred = await signInWithEmailAndPassword(auth, params.email.trim().toLowerCase(), params.password);
    } catch (err) {
      throw friendlyAuthError(err);
    }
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
    const merged = { ...base, ...changes, id: base.id || `prof_${Date.now()}`, updatedAt: new Date().toISOString() } as UserProfile;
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

  async importBackup(rawJson: string): Promise<{ success: boolean; message?: string }> {
    const archive = storageVault.parseArchive(rawJson);
    if (!archive) {
      throw new Error('Invalid training intelligence backup file. Please check the JSON format.');
    }
    const workouts = (archive.workouts || []).filter(isGenuineWorkout);
    const templates = archive.templates || [];

    if (isGuestMode()) {
      const map = new Map(guest.workouts.map(w => [w.id, w]));
      workouts.forEach(w => map.set(w.id, w));
      guest.workouts = sortWorkoutsNewestFirst(Array.from(map.values()));
      guest.emit();
    } else {
      const uid = requireUid();
      background(cloud.saveWorkouts(uid, workouts), 'the restored workouts');
      for (const t of templates) background(cloud.saveTemplate(uid, t), `template "${t.name}"`);
    }
    return {
      success: true,
      message: `Restored ${workouts.length} workouts and ${templates.length} templates from backup.`
    };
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
