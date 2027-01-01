import { describe, expect, it } from 'vitest';
import { lastPerformance } from '../src/lib/lastPerformance';
import { ODD_WORKOUTS } from './qa-odd-workouts';

const set = (weightKg: any, reps: any, completed: any = true, more = {}) => ({ id: `s${weightKg}`, weightKg, reps, completed, ...more });
const on = (day: number, sets: any, more = {}): any => ({
  id: `w_${day}`,
  completedAt: new Date(2026, 11, day, 12).toISOString(),
  exercises: [{ exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press', sets }],
  ...more
});
const last = (workouts: any) => lastPerformance('barbell_bench_press', 'Barbell Bench Press', workouts);

describe('TI-3 F3 last time', () => {
  it('F3a skips a workout with nothing done, and hints only at done sets', () => {
    const workouts = [
      on(20, [set(80, 8, false), set(80, 8, false), set(80, 8, false)]),
      on(18, [set(60, 8), set(60, 8), set(0, 0, false)]),
      on(16, [set(55, 8)])
    ];
    const before = structuredClone(workouts);
    const result = last(workouts)!;
    expect(result.done.map(s => [s.weightKg, s.reps])).toEqual([[60, 8], [60, 8]]);
    expect(result.hints.map(s => s && [s.weightKg, s.reps])).toEqual([[60, 8], [60, 8], undefined]);
    expect(workouts).toEqual(before);
  });

  it('F3a hints keep their position when an earlier set was not done', () => {
    expect(last([on(1, [set(60, 8, false), set(60, 0), set(62.5, 6, true, { type: 'warmup' })])])!.hints.map(s => s?.reps)).toEqual([
      undefined, undefined, 6
    ]);
  });

  it('F3b nothing when no set was done with reps', () => {
    expect(last([on(3, [set(60, 8, false)]), on(2, [set(60, 0)]), on(1, [])])).toBeNull();
    expect(last([])).toBeNull();
    expect(lastPerformance('leg_extension', 'Leg Extension', [on(1, [set(60, 8)])])).toBeNull();
  });

  it('F3c goes by workout date, not by list order', () => {
    const lastWeek = on(20, [set(70, 5)]);
    const loggedLater = on(1, [set(40, 5)]);
    expect(last([loggedLater, lastWeek])!.done[0].weightKg).toBe(70);
    expect(last([lastWeek, loggedLater])!.done[0].weightKg).toBe(70);
  });

  it('finds a renamed exercise by name, and a second entry when the first was not done', () => {
    const entry = (sets: any[]) => ({ exerciseId: 'old_custom_id', exerciseName: ' barbell BENCH press ', sets });
    expect(last([on(1, [], { exercises: [entry([set(50, 5, false)]), entry([set(52, 5)])] })])!.done[0].weightKg).toBe(52);
  });

  it('reads old shapes: no done mark, an object of sets, numbers as text, gaps', () => {
    expect(last([on(1, [null, { weightKg: 60, reps: 8 }])])!.hints).toEqual([undefined, { weightKg: 60, reps: 8 }]);
    expect(last([on(1, { a: set(60, 8), b: set(65, 6) })])!.done).toHaveLength(2);
    expect(last([on(1, [set('60', '8')])])!.done[0]).toMatchObject({ weightKg: 60, reps: 8 });
    expect(last([on(1, [set(undefined, 8)])])!.done[0].weightKg).toBe(0);
    expect(last([on(2, 3), on(1, [set(60, 8)])])!.done[0].weightKg).toBe(60);
    expect(last([null, {}, { exercises: [null, 'x', { sets: null }, { exerciseId: 5, exerciseName: 5, sets: [1] }] }])).toBeNull();
    expect(last(undefined)).toBeNull();
    expect(() => last(ODD_WORKOUTS.map(([, w]) => w))).not.toThrow();
  });
});
