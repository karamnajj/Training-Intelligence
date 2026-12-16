import { describe, it, expect, vi } from 'vitest';

// cloudStore talks to Firestore through ./firebase; the serialisers under test are pure.
vi.mock('../src/lib/firebase', () => ({ db: {}, auth: {} }));

import { serializeWorkout, deserializeWorkout, toSafeId } from '../src/lib/cloudStore';

const base = {
  id: 'w_1734300000000_ab12',
  name: 'Push Day',
  startedAt: '2026-12-01T10:00:00.000Z',
  completedAt: '2026-12-01T11:00:00.000Z',
  durationSeconds: 3600,
  totalVolumeKg: 5400,
  totalSets: 12,
  exercises: [
    {
      id: 'we_1',
      exerciseId: 'barbell_bench_press',
      exerciseName: 'Bench Press',
      notes: undefined,
      sets: [{ id: 's_1', setNumber: 1, weightKg: 100, reps: 5, completed: true, rpe: undefined }]
    }
  ]
} as any;

describe('serializeWorkout', () => {
  it('stamps the owner and strips undefined values Firestore would reject', () => {
    const out = serializeWorkout('uid_123', base);
    expect(out.userId).toBe('uid_123');
    expect(out.id).toBe(base.id);
    expect(JSON.stringify(out)).not.toContain('undefined');
    expect('notes' in out.exercises[0]).toBe(false);
    expect('rpe' in out.exercises[0].sets[0]).toBe(false);
  });

  it('keeps values inside the limits enforced by firestore.rules', () => {
    const out = serializeWorkout('uid', {
      ...base,
      name: 'x'.repeat(500),
      notes: 'n'.repeat(5000),
      exercises: Array.from({ length: 150 }, (_, i) => ({ id: `we_${i}`, exerciseId: 'e', exerciseName: 'E', sets: [] }))
    });
    expect(out.name.length).toBeLessThanOrEqual(120);
    expect(out.notes.length).toBeLessThanOrEqual(2000);
    expect(out.exercises.length).toBeLessThanOrEqual(100);
  });

  it('drops non-numeric totals instead of sending NaN', () => {
    const out = serializeWorkout('uid', { ...base, totalVolumeKg: NaN, durationSeconds: 'abc' });
    expect('totalVolumeKg' in out).toBe(false);
    expect('durationSeconds' in out).toBe(false);
  });

  it('turns ids Firestore rules would reject into safe ones', () => {
    expect(toSafeId('w.1/2')).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(toSafeId('w_ok-1')).toBe('w_ok-1');
    expect(serializeWorkout('uid', { ...base, id: 'w.bad id' }).id).toMatch(/^[a-zA-Z0-9_-]+$/);
  });
});

describe('deserializeWorkout', () => {
  it('round-trips a saved workout', () => {
    const back = deserializeWorkout(base.id, serializeWorkout('uid', base));
    expect(back).toMatchObject({ id: base.id, name: 'Push Day', totalSets: 12 });
    expect(back!.exercises[0].sets[0]).toMatchObject({ weightKg: 100, reps: 5 });
  });

  it('accepts Firestore Timestamp dates', () => {
    const ts = { toDate: () => new Date('2026-12-02T09:00:00.000Z') };
    const back = deserializeWorkout('w_ts', { ...serializeWorkout('uid', base), startedAt: ts, completedAt: ts });
    expect(back?.completedAt).toBe('2026-12-02T09:00:00.000Z');
  });

  it('rejects documents that are not real workout sessions', () => {
    expect(deserializeWorkout('tpl_push', { id: 'tpl_push', name: 'Template', category: 'push', exercises: [] })).toBeNull();
    expect(deserializeWorkout('w_x', { id: 'w_x', name: 'No date', exercises: [] })).toBeNull();
  });
});
