import { Workout, WorkoutExercise } from '../types';

export const DEFAULT_INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
export const INACTIVITY_WARNING_BEFORE_MS = 5 * 60 * 1000;
const INACTIVITY_TIMEOUT_STORAGE_KEY = 'training_intel_workout_inactivity_timeout_ms';

export interface ActiveWorkoutSession {
  id: string;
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
  updatedAt: number;
}

export const ACTIVE_WORKOUT_STORAGE_KEY = 'training_intel_active_workout_v2';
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

/** Pause an idle session at the timeout boundary, not at the later time it is reopened. */
export function pauseSessionIfInactive(session: ActiveWorkoutSession, now = Date.now()): ActiveWorkoutSession {
  if (!session.isTimerRunning || !session.lastResumedAt) return session;
  const timeoutMs = session.inactivityTimeoutMs || DEFAULT_INACTIVITY_TIMEOUT_MS;
  const lastActivityAt = session.lastActivityAt || session.lastResumedAt;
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

/** Retrieve active workout, safely freezing an abandoned timer at the inactivity deadline. */
export function getActiveWorkoutSession(): ActiveWorkoutSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_WORKOUT_STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as ActiveWorkoutSession;
    if (!session || typeof session !== 'object' || !session.id) {
      localStorage.removeItem(ACTIVE_WORKOUT_STORAGE_KEY);
      return null;
    }
    const now = Date.now();
    if (session.updatedAt && now - session.updatedAt > MAX_SESSION_AGE_MS) {
      localStorage.removeItem(ACTIVE_WORKOUT_STORAGE_KEY);
      return null;
    }
    const recovered = pauseSessionIfInactive(session, now);
    if (recovered !== session) localStorage.setItem(ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify(recovered));
    return recovered;
  } catch (err) {
    console.warn('Failed to parse active workout session:', err);
    return null;
  }
}

export function saveActiveWorkoutSession(session: ActiveWorkoutSession): void {
  try {
    session.updatedAt = Date.now();
    localStorage.setItem(ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify(session));
  } catch (err) {
    console.warn('Failed to persist active workout session:', err);
  }
}

export function clearActiveWorkoutSession(): void {
  try {
    localStorage.removeItem(ACTIVE_WORKOUT_STORAGE_KEY);
  } catch (err) {
    console.warn('Failed to clear active workout session:', err);
  }
}

export function computeCurrentElapsedSeconds(session: ActiveWorkoutSession, now = Date.now()): number {
  const accumulated = Math.max(0, session.accumulatedSeconds || 0);
  if (!session.isTimerRunning || !session.lastResumedAt) return accumulated;
  const timeoutMs = session.inactivityTimeoutMs || DEFAULT_INACTIVITY_TIMEOUT_MS;
  const lastActivityAt = session.lastActivityAt || session.lastResumedAt;
  const cutoff = Math.min(now, lastActivityAt + timeoutMs);
  const currentSlice = Math.max(0, Math.floor((cutoff - session.lastResumedAt) / 1000));
  return accumulated + currentSlice;
}

export function sessionToPartialWorkout(session: ActiveWorkoutSession): Partial<Workout> {
  return {
    id: session.id,
    name: session.name,
    startedAt: session.startedAt,
    notes: session.notes,
    exercises: session.exercises,
    durationSeconds: computeCurrentElapsedSeconds(session)
  };
}

export function createAndSaveActiveSession(data: {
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
