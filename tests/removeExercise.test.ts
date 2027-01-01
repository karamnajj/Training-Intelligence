import { describe, expect, it } from 'vitest';
import { removeExercise, RemovedExercise, restoreIndex, undoRemove } from '../src/components/workout/removeExercise';

const ex = (id: string): any => ({ id, exerciseId: id, exerciseName: id, targetRestSeconds: 120, target: { repMin: 5, repMax: 6 }, sets: [{ id: `${id}_1`, setNumber: 1, weightKg: 60, reps: 8, completed: true }] });
const ids = (list: any[]) => list.map(e => e.id).join('');
const list = (names: string) => [...names].map(ex);

/** Removes the named exercises one after the other, as the screen does. */
function removeAll(names: string, order: string) {
  let exercises = list(names);
  const pending: RemovedExercise[] = [];
  for (const id of order) {
    const result = removeExercise(exercises, exercises.findIndex(e => e.id === id), pending);
    exercises = result.exercises;
    pending.push(result.removed);
  }
  return { exercises, pending };
}
const orders = (s: string): string[] => (s.length < 2 ? [s] : [...s].flatMap((c, i) => orders(s.slice(0, i) + s.slice(i + 1)).map(rest => c + rest)));

describe('TI-3 F11 undo', () => {
  it('F11a comes back in its place, exactly as it was', () => {
    const before = list('abc');
    const { exercises, removed } = removeExercise(before, 1);
    expect(ids(exercises)).toBe('ac');
    expect(restoreIndex(exercises, removed)).toBe(1);
    expect(undoRemove(exercises, removed)).toEqual(list('abc'));
    expect(before).toEqual(list('abc'));
  });

  it('F11b edits made since then stay', () => {
    const { exercises, removed } = removeExercise(list('abc'), 1);
    const edited = exercises.map(e => (e.id === 'c' ? { ...e, sets: [...e.sets, { id: 'new' } as any] } : e));
    const result = undoRemove([...edited, ex('d')], removed);
    expect(ids(result)).toBe('abcd');
    expect(result[2].sets).toHaveLength(2);
  });

  it('F11a the first one, and one whose neighbours above are gone, go to the top', () => {
    const first = removeExercise(list('abc'), 0);
    expect(ids(undoRemove(first.exercises, first.removed))).toBe('abc');
    const { removed } = removeExercise(list('abc'), 1);
    expect(ids(undoRemove(list('c'), removed))).toBe('bc');
  });

  it('F11a several removed, undone in any order, end up where they were', () => {
    for (const order of orders('bcd')) {
      for (const back of orders('bcd')) {
        const { exercises, pending } = removeAll('abcde', order);
        const result = [...back].reduce((now, id) => undoRemove(now, pending.find(p => p.exercise.id === id)!), exercises);
        expect(ids(result), `removed ${order}, undone ${back}`).toBe('abcde');
      }
    }
  });

  it('F11 a double tap on Undo gives it back once', () => {
    const { exercises, removed } = removeExercise(list('ab'), 0);
    const once = undoRemove(exercises, removed);
    expect(undoRemove(once, removed)).toBe(once);
  });

  it('B4 exercises without an id come back too, and once', () => {
    const [a, b, c] = list('abc').map(({ id, ...rest }) => rest as any);
    const { exercises, removed } = removeExercise([a, b, c], 1);
    const back = undoRemove(exercises, removed);
    expect(back).toHaveLength(3);
    expect(back).toContain(b);
    expect(undoRemove(back, removed)).toBe(back);
  });

  it('F11 nothing at that place: nothing changes', () => {
    const { exercises, removed } = removeExercise(list('ab'), 9);
    expect(ids(exercises)).toBe('ab');
    expect(undoRemove(exercises, removed)).toBe(exercises);
    expect(() => removeExercise([null, ex('a')] as any, 1)).not.toThrow();
  });
});
