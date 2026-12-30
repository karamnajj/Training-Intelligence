/** A workout in progress belongs to one person, also on a shared device. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACTIVE_WORKOUT_STORAGE_KEY,
  assertSessionOwner,
  assignSessionFromOlderVersion,
  clearActiveWorkoutSession,
  createAndSaveActiveSession,
  getActiveWorkoutSession,
  isNewAccount,
  moveGuestSession,
  reclaimUnassignedSession,
  saveActiveWorkoutSession,
  sessionToPartialWorkout
} from '../src/lib/activeWorkoutStorage';

const ANA = 'uid_ana';
const BEN = 'uid_ben';
const GUEST = 'usr_guest_demo';
const HOUR = 60 * 60 * 1000;

const store = new Map<string, string>();
let full = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new Error('QuotaExceededError');
    store.set(k, String(v));
  },
  removeItem: (k: string) => void store.delete(k)
};

const exercises = (...completed: boolean[]): any[] => [
  { id: 'e', exerciseId: 'bench', exerciseName: 'Bench', sets: completed.map((c, i) => ({ id: `s${i}`, setNumber: i + 1, type: 'normal', weightKg: 60, reps: 8, completed: c })) }
];
const start = (userId: string, id: string, ...completed: boolean[]) =>
  createAndSaveActiveSession({ userId, id, name: id, exercises: exercises(...completed) });
/** What an older version left on the device: one session, usually without an owner. */
const leaveOld = (id: string, extra: object = {}) =>
  store.set(ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify({
    id, name: id, exercises: exercises(true), accumulatedSeconds: 60, lastResumedAt: Date.now(), isTimerRunning: true, updatedAt: Date.now(), ...extra
  }));
const onDevice = (id: string) => [...store.values()].some(v => v.includes(`"id":"${id}"`));

beforeEach(() => {
  store.clear();
  full = false;
});

describe('one session per person', () => {
  it('each person sees only their own, and nobody signed in sees none', () => {
    start(ANA, 'ana_push', true);
    expect(getActiveWorkoutSession(BEN)).toBeNull();
    expect(getActiveWorkoutSession(null)).toBeNull();
    expect(getActiveWorkoutSession(undefined)).toBeNull();
    start(BEN, 'ben_legs', true);
    expect(getActiveWorkoutSession(ANA)?.id).toBe('ana_push');
    expect(getActiveWorkoutSession(BEN)?.id).toBe('ben_legs');
  });

  it('finishing or discarding removes only that workout of that person', () => {
    start(ANA, 'ana_push', true);
    start(BEN, 'ben_legs', true);
    clearActiveWorkoutSession(BEN, 'ana_push');
    expect(getActiveWorkoutSession(BEN)?.id).toBe('ben_legs');
    clearActiveWorkoutSession(BEN, 'ben_legs');
    expect(getActiveWorkoutSession(BEN)).toBeNull();
    expect(getActiveWorkoutSession(ANA)?.id).toBe('ana_push');
  });

  it('a screen still open for Ana saves to Ana, even after Ben signed in', () => {
    const ana = start(ANA, 'ana_push', true, false);
    start(BEN, 'ben_legs', true);
    saveActiveWorkoutSession({ ...ana, exercises: exercises(true, true) });
    expect(getActiveWorkoutSession(ANA)?.exercises[0].sets.filter(s => s.completed)).toHaveLength(2);
    expect(getActiveWorkoutSession(BEN)?.id).toBe('ben_legs');
  });

  it('the finished workout carries its owner', () => {
    expect(sessionToPartialWorkout(start(ANA, 'ana_push'))).toMatchObject({ id: 'ana_push', userId: ANA });
  });

  it.each([['ticked off', exercises(true)], ['filled in but not ticked off', exercises(false)]])(
    'sets %s are still there days after signing out', (_, sets) => {
      const s = start(ANA, 'ana_push');
      const old = Date.now() - 72 * HOUR;
      saveActiveWorkoutSession({ ...s, exercises: sets, lastResumedAt: old, lastActivityAt: old });
      for (const [k, v] of store) if (v.includes('ana_push')) store.set(k, v.replace(/"updatedAt":\d+/, `"updatedAt":${old}`));
      const back = getActiveWorkoutSession(ANA)!;
      expect(back.exercises).toEqual(sets);
      expect(back).toMatchObject({ isTimerRunning: false, pausedByInactivity: true, accumulatedSeconds: 30 * 60 });
    }
  );
});

describe('sessions saved before they had an owner', () => {
  it('go to the account signed in at the first launch', () => {
    leaveOld('old');
    assignSessionFromOlderVersion(ANA);
    expect(getActiveWorkoutSession(ANA)).toMatchObject({ id: 'old', userId: ANA });
    expect(getActiveWorkoutSession(BEN)).toBeNull();
    expect(store.has(ACTIVE_WORKOUT_STORAGE_KEY)).toBe(false);
  });

  it('with nobody signed in: kept, but not given to whoever comes next', () => {
    leaveOld('old');
    assignSessionFromOlderVersion(null);
    reclaimUnassignedSession(BEN);
    assignSessionFromOlderVersion(BEN);
    expect(getActiveWorkoutSession(BEN)).toBeNull();
    expect(onDevice('old')).toBe(true);
  });

  it('with an owner on it: goes to that person only, once they sign in', () => {
    leaveOld('old', { userId: ANA });
    assignSessionFromOlderVersion(BEN);
    reclaimUnassignedSession(BEN);
    expect(getActiveWorkoutSession(BEN)).toBeNull();
    reclaimUnassignedSession(ANA);
    expect(getActiveWorkoutSession(ANA)?.id).toBe('old');
  });

  it('waits when its owner already has another workout, then comes back', () => {
    start(ANA, 'new', true);
    leaveOld('old', { userId: ANA });
    assignSessionFromOlderVersion(null);
    reclaimUnassignedSession(ANA);
    expect(getActiveWorkoutSession(ANA)?.id).toBe('new');
    clearActiveWorkoutSession(ANA, 'new');
    reclaimUnassignedSession(ANA);
    expect(getActiveWorkoutSession(ANA)?.id).toBe('old');
  });

  it('a later one is only taken as the same workout, keeping the copy with more sets', () => {
    leaveOld('old');
    assignSessionFromOlderVersion(ANA);
    saveActiveWorkoutSession({ ...getActiveWorkoutSession(ANA)!, exercises: exercises(true, true) });
    leaveOld('old', { updatedAt: Date.now() + HOUR });
    assignSessionFromOlderVersion(ANA);
    expect(getActiveWorkoutSession(ANA)?.exercises[0].sets).toHaveLength(2);
    leaveOld('stranger');
    assignSessionFromOlderVersion(ANA);
    expect(getActiveWorkoutSession(ANA)?.id).toBe('old');
    expect(onDevice('stranger')).toBe(true);
  });

  it('is not removed when the device has no room to move it', () => {
    leaveOld('old');
    full = true;
    assignSessionFromOlderVersion(ANA);
    expect(onDevice('old')).toBe(true);
    full = false;
    assignSessionFromOlderVersion(ANA);
    expect(getActiveWorkoutSession(ANA)?.id).toBe('old');
  });
});

describe('a guest who creates an account', () => {
  it('keeps the workout, and the next guest does not see it', () => {
    start(GUEST, 'guest_push', true);
    moveGuestSession(GUEST, ANA);
    expect(getActiveWorkoutSession(ANA)).toMatchObject({ id: 'guest_push', userId: ANA });
    expect(getActiveWorkoutSession(GUEST)).toBeNull();
  });

  it('a last save by the guest screen leaves no copy behind once moved again', () => {
    const s = start(GUEST, 'guest_push', true);
    moveGuestSession(GUEST, ANA);
    saveActiveWorkoutSession({ ...s, exercises: exercises(true, true) });
    moveGuestSession(GUEST, ANA);
    expect(getActiveWorkoutSession(GUEST)).toBeNull();
    expect(getActiveWorkoutSession(ANA)?.exercises[0].sets).toHaveLength(2);
  });

  it('never replaces a different workout of that account', () => {
    start(GUEST, 'guest_push', true);
    start(ANA, 'ana_legs', true);
    moveGuestSession(GUEST, ANA);
    expect(getActiveWorkoutSession(ANA)?.id).toBe('ana_legs');
    expect(getActiveWorkoutSession(GUEST)?.id).toBe('guest_push');
  });

  it('is told apart from someone signing in to an existing account', () => {
    const creationTime = 'Sun, 20 Dec 2026 12:00:00 GMT';
    expect(isNewAccount({ creationTime, lastSignInTime: 'Sun, 20 Dec 2026 12:00:01 GMT' })).toBe(true);
    expect(isNewAccount({ creationTime, lastSignInTime: 'Mon, 21 Dec 2026 12:00:00 GMT' })).toBe(false);
    expect(isNewAccount({})).toBe(false);
  });
});

describe('finishing', () => {
  it("is refused unless the workout's owner is the one signed in at that moment", () => {
    expect(() => assertSessionOwner(ANA, ANA)).not.toThrow();
    expect(() => assertSessionOwner(ANA, BEN)).toThrow(/different account/);
    expect(() => assertSessionOwner(ANA, GUEST)).toThrow(/different account/);
    expect(() => assertSessionOwner(ANA, null)).toThrow(/signed out/);
    expect(() => assertSessionOwner(undefined, BEN)).toThrow();
  });
});
