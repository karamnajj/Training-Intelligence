import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countsAsTraining, isSetDone, setsOf } from '../src/lib/workoutCounts';
import { buildTrainingRadar, calculateMuscleExposures, generateCoachInsight } from '../src/lib/muscleMath';
import { computePersonalRecords } from '../src/lib/personalRecords';
import { EXERCISES_MAP } from '../src/lib/exerciseDatabase';
import { ODD_WORKOUTS } from './qa-odd-workouts';

const withSets = (sets: any, more = {}): any => ({ exercises: [{ exerciseId: 'barbell_bench_press', sets }], ...more });
const undone = { weightKg: 60, reps: 8, completed: false };

describe('TI-3 F2 which workouts count', () => {
  it('F2e a set is done, or older than the done mark', () => {
    for (const set of [{ completed: true }, {}, { completed: null }, { completed: 1 }]) expect(isSetDone(set)).toBe(true);
    for (const set of [{ completed: false }, { completed: 0 }, null, undefined, 3, 'x']) expect(isSetDone(set)).toBe(false);
  });

  it('F2e counts when anything was done', () => {
    expect(countsAsTraining(withSets([undone, { ...undone, completed: true }]))).toBe(true);
    expect(countsAsTraining(withSets([undone, { weightKg: 60, reps: 8 }]))).toBe(true);
    expect(countsAsTraining(withSets([null, { type: 'warmup', completed: true }]))).toBe(true);
    expect(countsAsTraining(withSets({ a: { completed: true } }))).toBe(true);
    expect(countsAsTraining(withSets(3))).toBe(true);
    expect(countsAsTraining({ exercises: [], totalSets: 4 })).toBe(true);
    expect(countsAsTraining(withSets(undefined, { totalSets: '4' }))).toBe(true);
    expect(countsAsTraining({ totalSets: 4 })).toBe(true);
  });

  it('F2d, F2e does not count when nothing was done', () => {
    expect(countsAsTraining(withSets([undone, undone]))).toBe(false);
    // The sets say more than an old total does
    expect(countsAsTraining(withSets([undone], { totalSets: 3 }))).toBe(false);
    expect(countsAsTraining(withSets(0))).toBe(false);
    for (const w of [null, undefined, 'x', 5, {}, { exercises: [null, 'x'] }, { exercises: null, totalSets: 'x' }]) {
      expect(countsAsTraining(w)).toBe(false);
    }
  });

  it.each(ODD_WORKOUTS)('F2e old record still counts: %s', (_label, w) => expect(countsAsTraining(w)).toBe(true));
});

describe('TI-3 F2 streak and week', () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 30, 18) }));
  afterEach(() => void vi.useRealTimers());

  it('F2d a workout with nothing done adds nothing to the streak or the week', () => {
    const on = (day: number, completed: boolean): any => ({
      id: `w_${day}`, name: 'W', startedAt: new Date(2026, 11, day, 10).toISOString(), durationSeconds: 600,
      totalVolumeKg: 480, totalSets: 1, musclesTrained: [], ...withSets([1, 2, 3].map(n => ({ ...undone, completed: completed && n === 1 })))
    });
    const workouts = [on(30, false), on(29, true)];
    const before = structuredClone(workouts);
    const radar = buildTrainingRadar(workouts, EXERCISES_MAP);
    expect(radar.streakDays).toBe(1);
    expect(radar.streakState?.workedOutToday).toBe(false);
    expect(radar.streakState?.daysThisWeek.filter(d => d.trained)).toHaveLength(1);
    expect(radar.weeklyWorkoutsCount).toBe(1);
    // Volume and sets stay as they were
    expect(radar.weeklyVolumeKg).toBe(960);
    expect(radar.weeklyTotalSets).toBe(2);
    expect(workouts).toEqual(before);
  });
});

describe('TI-3 B1 Stats with old set shapes', () => {
  const done = { weightKg: 60, reps: 8, completed: true };

  it('reads every shape', () => {
    expect(setsOf({ sets: [null, done] })).toEqual([done]);
    expect(setsOf({ sets: { a: done, b: null } })).toEqual([done]);
    expect(setsOf({ sets: 2, weightKg: '60', reps: 8 })).toEqual(Array(2).fill({ ...done, type: 'normal' }));
    expect(setsOf({ sets: '3' })).toHaveLength(3);
    for (const sets of [undefined, null, 0, -1, NaN, 'x', '']) expect(setsOf({ sets })).toEqual([]);
    expect(setsOf({ sets: Infinity })).toHaveLength(100);
    expect(setsOf(null)).toEqual([]);
  });

  it.each<[string, any]>([
    ['a number', 3], ['text', '3'], ['an object', { a: done, b: null }], ['a list with a gap', [null, done]], ['missing', undefined]
  ])('the coach\'s note opens with sets as %s', (_label, sets) => {
    const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
    const workout = (id: string, hoursAgo: number): any => ({ id, name: 'Push', startedAt: at(hoursAgo), completedAt: at(hoursAgo), durationSeconds: 600, musclesTrained: [], exercises: [{ exerciseId: 'barbell_bench_press', exerciseName: 'Bench', sets }] });
    const workouts = [workout('w_2', 5), workout('w_1', 60)];
    const before = structuredClone(workouts);
    const best = { exerciseId: 'barbell_bench_press', exerciseName: 'Bench', maxWeightKg: 100, maxReps: 5, estimated1RMKg: 116, achievedAt: at(5) };
    // With no records, with one from this workout, and with one from another: each reads the sets elsewhere
    for (const records of [[], [{ ...best, workoutId: 'w_2' }], [{ ...best, workoutId: 'w_0' }], computePersonalRecords(workouts)]) {
      expect(generateCoachInsight(buildTrainingRadar(workouts, EXERCISES_MAP), calculateMuscleExposures(workouts, EXERCISES_MAP), workouts, records).summary).toBeTruthy();
    }
    expect(workouts).toEqual(before);
  });
});
