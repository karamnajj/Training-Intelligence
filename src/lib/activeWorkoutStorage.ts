import { Workout, WorkoutExercise, WorkoutSet } from '../types';

export const DEFAULT_INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
export const INACTIVITY_WARNING_BEFORE_MS = 5 * 60 * 1000;
const INACTIVITY_TIMEOUT_STORAGE_KEY = 'training_intel_workout_inactivity_timeout_ms';

export interface ActiveWorkoutSession {
  id: string;
  /** Whose workout this is. Missing only on sessions saved by older versions. */
  userId?: string;
  name: string;
  notes: string;
  startedAt: string;
  workoutDateTime: string;
  exercises: WorkoutExercise[];
  accumulatedSeconds: number;
  lastResumedAt: number | null;
  isTimerRunning: boolean;
  lastActivityAt?: number;
  inactivityTimeoutMs?: number;
  pausedByInactivity?: boolean;
  restTimerSeconds: number | null;
  restTimerTotal: number;
  restEndTimestamp: number | null;
  isRestPaused: boolean;
  restPausedRemaining: number | null;
  /** The set whose Done started this rest; missing or null for a rest started by hand or by an older version */
  restSetId?: string | null;
  /** The user typed the name, so it is never replaced by a suggested one */
  nameTyped?: boolean;
  updatedAt: number;
}

/** Where older versions kept the one session of the device, without an owner. */
export const ACTIVE_WORKOUT_STORAGE_KEY = 'training_intel_active_workout_v2';
/** One session per person: this prefix plus their user id. */
const OWNED_SESSION_PREFIX = 'training_intel_active_workout_v3:';
const UNASSIGNED_SESSIONS_KEY = 'training_intel_active_workout_unassigned';
const OWNERS_SINCE_KEY = 'training_intel_active_workout_owners_since';
const MAX_SESSION_AGE_MS = 24 * 60 * 60 * 1000;

export const toDateTimeLocal = (d: Date): string => {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function getSavedInactivityTimeoutMs(): number {
  try {
    const value = Number(localStorage.getItem(INACTIVITY_TIMEOUT_STORAGE_KEY));
    return [15, 20, 30, 45, 60].includes(value / 60000) ? value : DEFAULT_INACTIVITY_TIMEOUT_MS;
  } catch {
    return DEFAULT_INACTIVITY_TIMEOUT_MS;
  }
}

export function saveInactivityTimeoutMs(value: number): void {
  const allowed = [15, 20, 30, 45, 60].map(minutes => minutes * 60000);
  try {
    localStorage.setItem(INACTIVITY_TIMEOUT_STORAGE_KEY, String(allowed.includes(value) ? value : DEFAULT_INACTIVITY_TIMEOUT_MS));
  } catch {
    // Keep the in-memory setting even when browser storage is unavailable.
  }
}

/** Sessions saved by an older version have no lastActivityAt; their last save is the best evidence. */
function lastActivityOf(session: ActiveWorkoutSession, lastResumedAt: number): number {
  return session.lastActivityAt || Math.max(lastResumedAt, session.updatedAt || 0);
}

function setsOf(session: ActiveWorkoutSession): WorkoutSet[] {
  return (Array.isArray(session.exercises) ? session.exercises : [])
    .flatMap(ex => (Array.isArray(ex?.sets) ? ex.sets : []))
    .filter(Boolean);
}

/** Ticked off, or with a weight or reps filled in: worth keeping however old it is. */
function hasEnteredSet(session: ActiveWorkoutSession): boolean {
  return setsOf(session).some(s => s.completed || Number(s.weightKg) > 0 || Number(s.reps) > 0);
}

/** Pause an idle session at the timeout boundary, not at the later time it is reopened. */
export function pauseSessionIfInactive(session: ActiveWorkoutSession, now = Date.now()): ActiveWorkoutSession {
  if (!session.isTimerRunning || !session.lastResumedAt) return session;
  const timeoutMs = session.inactivityTimeoutMs || DEFAULT_INACTIVITY_TIMEOUT_MS;
  const lastActivityAt = lastActivityOf(session, session.lastResumedAt);
  if (now - lastActivityAt < timeoutMs) return session;
  const pauseAt = Math.max(session.lastResumedAt, lastActivityAt + timeoutMs);
  const countedSeconds = Math.max(0, Math.floor((pauseAt - session.lastResumedAt) / 1000));
  return {
    ...session,
    accumulatedSeconds: Math.max(0, session.accumulatedSeconds || 0) + countedSeconds,
    lastResumedAt: null,
    isTimerRunning: false,
    pausedByInactivity: true,
    updatedAt: now
  };
}

const slotKey = (ownerId: string) => `${OWNED_SESSION_PREFIX}${encodeURIComponent(ownerId)}`;

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn('Failed to persist active workout session:', err);
    return false;
  }
}

/**
 * Sessions the browser refused to store, as text. They last until the page is closed, so leaving
 * the workout screen doesn't bring back an older copy with fewer sets.
 */
const refusedSessions = new Map<string, string>();

function writeSession(key: string, session: ActiveWorkoutSession): boolean {
  const stored = writeJson(key, session);
  if (stored) refusedSessions.delete(key);
  else refusedSessions.set(key, JSON.stringify(session));
  return stored;
}

function removeSession(key: string): void {
  refusedSessions.delete(key);
  localStorage.removeItem(key);
}

/** The newest copy, and whether that one is really on the device */
function readCopies(key: string): { session: ActiveWorkoutSession | null; onDevice: boolean } {
  const parse = (read: () => string | null | undefined): ActiveWorkoutSession | null => {
    try {
      const session = JSON.parse(read() || 'null');
      return session && typeof session === 'object' && session.id ? session : null;
    } catch (err) {
      console.warn('Failed to parse active workout session:', err);
      return null;
    }
  };
  const stored = parse(() => localStorage.getItem(key));
  const refused = parse(() => refusedSessions.get(key));
  // Another tab may have stored a newer one since
  const newer = refused && (refused.updatedAt || 0) >= (stored?.updatedAt || 0);
  return newer ? { session: refused, onDevice: false } : { session: stored, onDevice: true };
}

const readSession = (key: string): ActiveWorkoutSession | null => readCopies(key).session;

/**
 * False while the newest copy of a workout in progress, anyone's, is only in memory: a reload would
 * lose it. getActiveWorkoutSession returns such a copy too, so it is no proof that it is stored.
 */
export function allSessionsStored(): boolean {
  return [...refusedSessions.keys()].every(key => readCopies(key).onDevice);
}

/**
 * The workout in progress of one person, with an abandoned timer frozen at the inactivity
 * deadline. Pass who is signed in: nobody (null or undefined) gets nothing. Called without
 * an argument it reads the place used before sessions had owners.
 */
export function getActiveWorkoutSession(...owner: [] | [ownerId: string | null | undefined]): ActiveWorkoutSession | null {
  const ownerId = owner[0];
  if (owner.length > 0 && !ownerId) return null;
  const key = ownerId ? slotKey(ownerId) : ACTIVE_WORKOUT_STORAGE_KEY;
  const session = readSession(key);
  if (!session || (ownerId && session.userId !== ownerId)) return null;
  const now = Date.now();
  if (session.updatedAt && now - session.updatedAt > MAX_SESSION_AGE_MS && !hasEnteredSet(session)) {
    removeSession(key);
    return null;
  }
  const recovered = pauseSessionIfInactive(session, now);
  if (recovered !== session) writeSession(key, recovered);
  return recovered;
}

/** Saves to the place of the person the session belongs to, whoever is signed in by now. */
export function saveActiveWorkoutSession(session: ActiveWorkoutSession): void {
  session.updatedAt = Date.now();
  writeSession(session.userId ? slotKey(session.userId) : ACTIVE_WORKOUT_STORAGE_KEY, session);
}

/** Removes the owner's workout in progress; with a workout id, only if it is still that one. */
export function clearActiveWorkoutSession(ownerId: string, workoutId?: string): void {
  try {
    if (!workoutId || readSession(slotKey(ownerId))?.id === workoutId) removeSession(slotKey(ownerId));
  } catch (err) {
    console.warn('Failed to clear active workout session:', err);
  }
}

// ---------------------------------------------------------------------------
// Giving sessions an owner
// ---------------------------------------------------------------------------

/** Of two copies of the same workout, the one with more logged sets; then the newer one. */
function fullerCopy(a: ActiveWorkoutSession, b: ActiveWorkoutSession): ActiveWorkoutSession {
  const logged = (s: ActiveWorkoutSession) => setsOf(s).filter(set => set.completed).length;
  const diff = logged(a) - logged(b);
  if (diff !== 0) return diff > 0 ? a : b;
  return (a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b;
}

/** Gives a session to a person, unless they already have a different workout in progress. */
function giveTo(ownerId: string, session: ActiveWorkoutSession): boolean {
  const existing = readSession(slotKey(ownerId));
  if (existing && existing.id !== session.id) return false;
  const kept = existing ? fullerCopy(existing, session) : session;
  return writeSession(slotKey(ownerId), { ...kept, userId: ownerId });
}

function readUnassigned(): Record<string, ActiveWorkoutSession> {
  try {
    return JSON.parse(localStorage.getItem(UNASSIGNED_SESSIONS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

/**
 * Finds an owner for a session saved before sessions had one. Call once per launch, as soon
 * as it is known who is signed in (null: nobody). Only the first launch after the update may
 * give it to whoever is signed in; otherwise it is set aside, hidden but never deleted.
 */
export function assignSessionFromOlderVersion(signedInId: string | null): void {
  try {
    const firstLaunch = !localStorage.getItem(OWNERS_SINCE_KEY);
    const session = readSession(ACTIVE_WORKOUT_STORAGE_KEY);
    if (session) {
      const sameWorkout = Boolean(signedInId) && readSession(slotKey(signedInId!))?.id === session.id;
      const ownerId = session.userId || (firstLaunch || sameWorkout ? signedInId : null);
      const moved =
        (ownerId && giveTo(ownerId, session)) ||
        writeJson(UNASSIGNED_SESSIONS_KEY, {
          ...readUnassigned(),
          [session.id]: ownerId ? { ...session, userId: ownerId } : session
        });
      if (moved) localStorage.removeItem(ACTIVE_WORKOUT_STORAGE_KEY);
    }
    if (firstLaunch) localStorage.setItem(OWNERS_SINCE_KEY, new Date().toISOString());
  } catch (err) {
    console.warn('Failed to assign a saved workout session:', err);
  }
}

/** Hands back a session that was set aside, if it names this person as its owner. */
export function reclaimUnassignedSession(ownerId: string): void {
  const unassigned = readUnassigned();
  const mine = Object.values(unassigned).find(s => s?.userId === ownerId);
  if (!mine || !giveTo(ownerId, mine)) return;
  delete unassigned[mine.id];
  writeJson(UNASSIGNED_SESSIONS_KEY, unassigned);
}

/** A guest who creates an account keeps the workout they started as a guest. */
export function moveGuestSession(guestId: string, newOwnerId: string): void {
  const session = readSession(slotKey(guestId));
  if (session && giveTo(newOwnerId, session)) clearActiveWorkoutSession(guestId, session.id);
}

/** True right after an account is created: Firebase then reports both times (nearly) equal. */
export function isNewAccount(metadata: { creationTime?: string; lastSignInTime?: string }): boolean {
  const created = Date.parse(metadata.creationTime || '');
  const signedIn = Date.parse(metadata.lastSignInTime || '');
  return Math.abs(signedIn - created) <= 5000;
}

/** Stops a workout from being saved to another person's account. Check right before saving. */
export function assertSessionOwner(ownerId: string | undefined, signedInId: string | null): void {
  if (ownerId && ownerId === signedInId) return;
  throw new Error(
    signedInId
      ? 'this device is now signed in to a different account. The workout is kept for the account that started it'
      : 'you are signed out. Sign in again and it will be there'
  );
}

export function computeCurrentElapsedSeconds(session: ActiveWorkoutSession, now = Date.now()): number {
  const accumulated = Math.max(0, session.accumulatedSeconds || 0);
  if (!session.isTimerRunning || !session.lastResumedAt) return accumulated;
  const timeoutMs = session.inactivityTimeoutMs || DEFAULT_INACTIVITY_TIMEOUT_MS;
  const lastActivityAt = lastActivityOf(session, session.lastResumedAt);
  const cutoff = Math.min(now, lastActivityAt + timeoutMs);
  const currentSlice = Math.max(0, Math.floor((cutoff - session.lastResumedAt) / 1000));
  return accumulated + currentSlice;
}

// ---------------------------------------------------------------------------
// Rest between sets
// ---------------------------------------------------------------------------

/** Whole seconds of rest left, running or paused. Null: no rest. 0: the rest is over. */
export function restLeftSeconds(session: ActiveWorkoutSession, now = Date.now()): number | null {
  if (session.isRestPaused) {
    const left = Math.ceil(Number(session.restPausedRemaining || session.restTimerSeconds) || 0);
    return left > 0 ? left : null;
  }
  if (session.restEndTimestamp) return Math.max(0, Math.ceil((session.restEndTimestamp - now) / 1000));
  return session.restTimerSeconds === 0 ? 0 : null;
}

const REST_ALARMS_KEY = 'training_intel_rest_alarms';
const PAGE_OPENED_AT = Date.now();
/** Also kept here, so there is one signal per rest when storage is blocked */
const claimedAlarms = new Set<string>();

function readClaimedAlarms(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(REST_ALARMS_KEY) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/**
 * True exactly once when a rest has run out: whoever gets true gives the sound or vibration. It
 * stays claimed over a reload and in other tabs. A rest that ended while the page was closed gives
 * no late signal. Extending or resuming a rest gives it a new end, and so its own signal.
 */
export function claimRestAlarm(session: ActiveWorkoutSession, now = Date.now()): boolean {
  const end = session.restEndTimestamp;
  if (!end || session.isRestPaused || now < end || end < PAGE_OPENED_AT) return false;
  const rest = `${session.id}:${end}`;
  const saved = readClaimedAlarms();
  if (claimedAlarms.has(rest) || saved.includes(rest)) return false;
  claimedAlarms.add(rest);
  writeJson(REST_ALARMS_KEY, [...saved, rest].slice(-20));
  return true;
}

export function sessionToPartialWorkout(session: ActiveWorkoutSession): Partial<Workout> {
  return {
    id: session.id,
    userId: session.userId,
    name: session.name,
    startedAt: session.startedAt,
    notes: session.notes,
    exercises: session.exercises,
    durationSeconds: computeCurrentElapsedSeconds(session)
  };
}

export function createAndSaveActiveSession(data: {
  userId: string;
  id?: string;
  name: string;
  notes?: string;
  startedAt?: string;
  exercises?: WorkoutExercise[];
  inactivityTimeoutMs?: number;
}): ActiveWorkoutSession {
  const now = Date.now();
  const session: ActiveWorkoutSession = {
    id: data.id || `workout_${now}`,
    userId: data.userId,
    name: data.name,
    notes: data.notes || '',
    startedAt: data.startedAt || new Date(now).toISOString(),
    workoutDateTime: toDateTimeLocal(new Date(data.startedAt || now)),
    exercises: data.exercises || [],
    accumulatedSeconds: 0,
    lastResumedAt: now,
    isTimerRunning: true,
    lastActivityAt: now,
    inactivityTimeoutMs: data.inactivityTimeoutMs || getSavedInactivityTimeoutMs(),
    restTimerSeconds: null,
    restTimerTotal: 90,
    restEndTimestamp: null,
    isRestPaused: false,
    restPausedRemaining: null,
    updatedAt: now
  };
  saveActiveWorkoutSession(session);
  return session;
}
