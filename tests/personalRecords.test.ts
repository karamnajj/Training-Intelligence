import { describe, it, expect } from 'vitest';
import { computePersonalRecords, sortWorkoutsNewestFirst } from '../src/lib/personalRecords';
import type { Workout } from '../src/types';

const w = (id: string, date: string, sets: Array<[number, number, boolean?]>, exerciseId = 'barbell_bench_press'): Workout =>
  ({
    id,
    name: id,
    startedAt: date,
    completedAt: date,
    exercises: [
      {
        id: `we_${id}`,
        exerciseId,
        exerciseName: 'Bench Press',
        sets: sets.map(([weightKg, reps, completed = true], i) => ({ id: `s_${id}_${i}`, setNumber: i + 1, type: 'normal', weightKg, reps, completed }))
      }
    ]
  }) as any;

describe('computePersonalRecords', () => {
  it('keeps the heaviest set and the workout it came from', () => {
    const prs = computePersonalRecords([
      w('w_1', '2026-11-01T10:00:00Z', [[80, 8], [90, 5]]),
      w('w_2', '2026-11-08T10:00:00Z', [[100, 3]]),
      w('w_3', '2026-11-15T10:00:00Z', [[95, 4]])
    ]);
    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({ maxWeightKg: 100, maxReps: 3, workoutId: 'w_2' });
  });

  it('ignores sets that were not completed', () => {
    const prs = computePersonalRecords([w('w_1', '2026-11-01T10:00:00Z', [[80, 8], [200, 1, false]])]);
    expect(prs[0].maxWeightKg).toBe(80);
  });

  it('is independent of input order', () => {
    const a = w('w_1', '2026-11-01T10:00:00Z', [[100, 5]]);
    const b = w('w_2', '2026-11-08T10:00:00Z', [[100, 5]]);
    expect(computePersonalRecords([b, a])[0].workoutId).toBe('w_1');
    expect(computePersonalRecords([a, b])[0].workoutId).toBe('w_1');
  });

  it('returns nothing for no workouts', () => {
    expect(computePersonalRecords([])).toEqual([]);
  });
});

describe('sortWorkoutsNewestFirst', () => {
  it('orders by completion date, newest first, without mutating input', () => {
    const list = [w('w_old', '2026-01-01T00:00:00Z', []), w('w_new', '2026-12-01T00:00:00Z', [])];
    const sorted = sortWorkoutsNewestFirst(list);
    expect(sorted.map(x => x.id)).toEqual(['w_new', 'w_old']);
    expect(list[0].id).toBe('w_old');
  });
});
