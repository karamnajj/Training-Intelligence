import { describe, expect, it } from 'vitest';
import { dropEmptyEntries } from '../src/lib/dropEmptyEntries';
import { serializeWorkout } from '../src/lib/serialize';

const set = (n: number) => ({ id: `s${n}`, setNumber: n, weightKg: 50 + n, reps: 8, completed: true });
const workout = (exercises: any): any => ({ id: 'w1', name: 'Legs', startedAt: '2026-01-02T10:00:00.000Z', exercises });

describe('dropEmptyEntries', () => {
  it('returns the same object when nothing is damaged', () => {
    const w = workout([{ id: 'e1', sets: [set(1), set(2)] }, { id: 'e2' }, {}]);
    expect(dropEmptyEntries(w)).toBe(w);
    for (const odd of [undefined, null, 'x', {}]) {
      const o = workout(odd);
      expect(dropEmptyEntries(o)).toBe(o);
    }
  });

  it('leaves out empty exercises and sets, keeps every real one, and does not change its input', () => {
    const w = workout([null, { id: 'e1', sets: [set(1), null, set(3)] }, { id: 'e2', sets: [] }]);
    const before = JSON.stringify(w);
    expect(dropEmptyEntries(w).exercises).toEqual([{ id: 'e1', sets: [set(1), set(3)] }, { id: 'e2', sets: [] }]);
    expect(JSON.stringify(w)).toBe(before);
  });

  it('saves the same exercises as the damaged original would', () => {
    const w = workout([null, { id: 'e1', sets: [null, set(2)] }]);
    expect(serializeWorkout('u', dropEmptyEntries(w)).exercises).toEqual(serializeWorkout('u', w).exercises);
  });
});
