import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canonicalExerciseId, EXERCISE_DATABASE, EXERCISES_MAP } from '../src/lib/exerciseDatabase';
import { computePersonalRecords } from '../src/lib/personalRecords';
import { checkActiveSetPR, computeAllWorkoutsPRs } from '../src/lib/prMath';
import {
  ACTIVE_WORKOUT_STORAGE_KEY,
  computeCurrentElapsedSeconds,
  getActiveWorkoutSession,
  pauseSessionIfInactive
} from '../src/lib/activeWorkoutStorage';
import { buildTrainingRadar } from '../src/lib/muscleMath';
import {
  computeAdaptiveRecommendation,
  extractLearnedWorkoutPlans,
  normalizePlanKey,
  readWorkoutPreference,
  recordWorkoutChoice
} from '../src/lib/workoutRecommendation';

const MIN = 60_000;
let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k)
  });
});
afterEach(() => vi.unstubAllGlobals());

const session = (id: string, day: number, exerciseId: string, weightKg: number, name = 'Pull'): any => ({
  id,
  name,
  startedAt: `2026-12-0${day}T10:00:00.000Z`,
  completedAt: `2026-12-0${day}T11:00:00.000Z`,
  durationSeconds: 3600,
  musclesTrained: ['latissimus_dorsi'],
  exercises: [{ id: 'we', exerciseId, exerciseName: 'Seated Cable Row', sets: [{ id: `s_${id}`, weightKg, reps: 8, completed: true }] }]
});

describe('renamed exercises', () => {
  it('maps aliases, and leaves real, unknown and missing ids alone', () => {
    expect(canonicalExerciseId('seated_cable_row')).toBe('seated_cable_row_narrow');
    expect(canonicalExerciseId('made_up')).toBe('made_up');
    expect(canonicalExerciseId('')).toBe('');
    expect(canonicalExerciseId(undefined as any)).toBeUndefined();
    for (const ex of EXERCISE_DATABASE) expect(canonicalExerciseId(ex.id)).toBe(ex.id);
    expect(EXERCISES_MAP.chest_supported_row.id).toBe('chest_supported_row');
  });

  it('keep one record and one PR history', () => {
    const workouts = [session('a', 1, 'seated_cable_row', 60), session('b', 2, 'seated_cable_row_narrow', 70)];
    const records = computePersonalRecords(workouts);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ exerciseId: 'seated_cable_row_narrow', maxWeightKg: 70, workoutId: 'b' });
    expect(records[0].exerciseName).toBe(EXERCISES_MAP.seated_cable_row_narrow.name);
    expect(computeAllWorkoutsPRs(workouts).get('b')?.weightPRCount).toBe(1);
    const set: any = { weightKg: 65, reps: 8, completed: true };
    expect(checkActiveSetPR(set, 'seated_cable_row_narrow', 'New name', [workouts[0]]).isPR).toBe(true);
  });
});

describe('workout in progress', () => {
  const now = Date.parse('2026-12-20T12:00:00.000Z');
  const active = (extra: object): any => ({
    id: 'x', name: 'Push', exercises: [], accumulatedSeconds: 0, isTimerRunning: true, inactivityTimeoutMs: 30 * MIN, ...extra
  });

  it('counts an older session up to its last save, not only its start', () => {
    const s = active({ lastResumedAt: now - 90 * MIN, updatedAt: now - 5 * MIN });
    expect(pauseSessionIfInactive(s, now)).toBe(s);
    expect(computeCurrentElapsedSeconds(s, now)).toBe(90 * 60);
  });

  it('pauses at the limit, not at the time it was reopened', () => {
    const s = active({ lastResumedAt: now - 300 * MIN, lastActivityAt: now - 200 * MIN, updatedAt: now - 200 * MIN });
    expect(pauseSessionIfInactive(s, now)).toMatchObject({ accumulatedSeconds: 130 * 60, isTimerRunning: false, pausedByInactivity: true });
  });

  it.each([[true], [false]])('after a day keeps logged sets (completed: %s)', completed => {
    const old = Date.now() - 48 * 60 * MIN;
    store.set(ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify(active({ lastResumedAt: old, updatedAt: old, exercises: [{ sets: [{ completed }] }] })));
    expect(Boolean(getActiveWorkoutSession())).toBe(completed);
  });
});

describe('repeated workouts', () => {
  it('"Push (Repeat)" is learned as "Push", however often it is repeated', () => {
    expect(normalizePlanKey('Push (Repeat)')).toBe('push');
    expect(normalizePlanKey('Push (Repeat) (Repeat)')).toBe('push');
    expect(normalizePlanKey('Repeat Push')).toBe('repeat push');

    const workouts = [
      session('a', 1, 'lat_pulldown', 50, 'Push'),
      session('b', 2, 'lat_pulldown', 50, 'Push (Repeat)'),
      session('c', 3, 'lat_pulldown', 50, 'Push (Repeat) (Repeat)')
    ];
    const plans = extractLearnedWorkoutPlans(workouts);
    expect(plans.map(p => p.name)).toEqual(['Push']);
    expect(workouts[1].name).toBe('Push (Repeat)');

    recordWorkoutChoice('u1', workouts[0]);
    recordWorkoutChoice('u1', workouts[1]);
    expect(readWorkoutPreference('u1').planCounts).toEqual({ push: 2 });
  });
});

describe('"Pick a different workout"', () => {
  const day = (n: number, name: string, muscle: string): any => ({
    ...session(`w${n}`, n, 'lat_pulldown', 50, name), totalSets: 3, musclesTrained: [muscle]
  });
  const history = [day(1, 'Push', 'chest_mid'), day(2, 'Pull', 'latissimus_dorsi'), day(3, 'Push (Repeat)', 'chest_mid'), day(4, 'Pull', 'latissimus_dorsi'), day(5, 'Legs', 'quadriceps')];
  const radar = (title: string) => {
    const r = buildTrainingRadar([], EXERCISES_MAP);
    return { ...r, suggestedFocusToday: { ...r.suggestedFocusToday, title } };
  };
  const tired = Object.fromEntries(
    ['chest_mid', 'latissimus_dorsi', 'quadriceps'].map(m => [m, { muscleId: m, daysSinceTraining: 0, freshnessStatus: 'high_recent_exposure', lastTrainedAt: new Date().toISOString(), effectiveSets7d: 20, volumeScore: 100 }])
  ) as any;

  it.each([
    ['rotation', history.slice(0, 4), {}, {}, 'Core'],
    ['habit', history, {}, {}, 'Core'],
    ['learned_override', history, { overrides: { core: { push: 3 } } }, {}, 'Core'],
    ['recovery', history, {}, tired, 'PUSH'],
    ['habit', history, { counts: { legs: 5 } }, tired, 'Core']
  ])('never offers the suggested one (%s)', (source, workouts, preference, muscles, title) => {
    const { radar: shown, meta } = computeAdaptiveRecommendation(radar(title as string), muscles as any, { counts: {}, ...(preference as any) }, workouts as any);
    expect(meta.source).toBe(source);
    const names = meta.alternatives.map(p => normalizePlanKey(p.name));
    expect(names).not.toContain(normalizePlanKey(meta.planName));
    expect(names).not.toContain(normalizePlanKey(shown.suggestedFocusToday.title));
    expect(names.length).toBeGreaterThan(0);
  });
});
