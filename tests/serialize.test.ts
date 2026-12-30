import { describe, expect, it } from 'vitest';
import { deserializeWorkout, normalizeDate, serializeTemplate, serializeWorkout } from '../src/lib/serialize';
import { planBackupImport } from '../src/lib/backupImport';

const iso = '2024-12-16T00:00:00.000Z';
const ms = Date.parse(iso);
const base: any = { id: 'w1', name: 'Push', startedAt: iso, exercises: [] };

describe('dates from older versions', () => {
  it.each([[ms], [String(ms)], [ms / 1000], [{ seconds: ms / 1000 }], [{ _seconds: ms / 1000 }], [new Date(iso)], [iso]])(
    'reads %j',
    value => {
      expect(normalizeDate(value)).toBe(iso);
      expect(serializeWorkout('u', { ...base, startedAt: value as any }).startedAt).toBe(iso);
      expect(deserializeWorkout('w1', { ...base, startedAt: value })?.startedAt).toBe(iso);
    }
  );

  it('omits unreadable dates and falls back to completedAt', () => {
    const out = serializeWorkout('u', { ...base, startedAt: 'nonsense', completedAt: ms as any, createdAt: 'x' } as any);
    expect(out).toMatchObject({ startedAt: iso, completedAt: iso });
    expect('createdAt' in out).toBe(false);
  });

  it('imports a backup workout with a numeric date instead of skipping it', () => {
    const plan = planBackupImport(
      { workouts: [{ ...base, startedAt: { _seconds: ms / 1000 } }], templates: [] } as any,
      { workouts: [], templates: [], profile: null }
    );
    expect(plan.workoutsToWrite.map(w => w.startedAt)).toEqual([iso]);
  });
});

describe('trimming', () => {
  it('keeps numbers inside the limits and drops junk', () => {
    const out = serializeWorkout('u', {
      ...base,
      createdAt: iso,
      durationSeconds: 9e9,
      totalVolumeKg: -5,
      totalSets: 5000,
      musclesTrained: ['biceps', null, 3],
      exercises: [null, 'x', { exerciseId: 'a', sets: [null, 4, { reps: 5 }] }],
      ...Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`extra${i}`, i]))
    } as any);
    expect(out).toMatchObject({ durationSeconds: 864000, totalVolumeKg: 0, totalSets: 1000, createdAt: iso });
    expect(out.musclesTrained).toEqual(['biceps']);
    expect(out.exercises).toEqual([{ exerciseId: 'a', sets: [{ reps: 5 }] }]);
    expect(Object.keys(out).filter(k => k.startsWith('extra'))).toHaveLength(30);
  });

  it('drops template fields of the wrong type but keeps the minutes', () => {
    const out = serializeTemplate('u', { id: 't1', name: 'A', category: 5, estimatedMinutes: 45, exercises: { a: 1 } } as any);
    expect(out).toMatchObject({ id: 't1', userId: 'u', estimatedMinutes: 45, exercises: [] });
    expect('category' in out).toBe(false);
  });
});

describe('demo workouts', () => {
  it('are recognised by id, never by name', () => {
    const plan = planBackupImport(
      { workouts: [{ ...base, id: 'workout_seed_1' }, { ...base, id: 'mine', name: 'Lat Hypertrophy & Posterior Chain' }], templates: [] } as any,
      { workouts: [], templates: [], profile: null }
    );
    expect(plan.workoutsToWrite.map(w => w.id)).toEqual(['mine']);
    expect(plan.stats.skippedNotAWorkout).toBe(1);
  });
});
