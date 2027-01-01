import { describe, expect, it } from 'vitest';
import { editableSets, exercisesToSave, isUntouched, openExercises } from '../src/components/history/storedSets';
import { countsAsTraining } from '../src/lib/workoutCounts';

const ex = (sets: any, more = {}): any => ({ id: 'e1', exerciseId: 'barbell_bench_press', exerciseName: 'Bench', sets, ...more });
const shapes: [string, any][] = [
  ['a number', 3],
  ['a numeric string', '3'],
  ['an object of sets', { 0: { id: 'a', weightKg: 60, reps: 8, completed: true }, 1: null, 2: { id: 'b', weightKg: 60, reps: 7 } }],
  ['a list without done marks', [{ id: 'a', weightKg: 60, reps: 8 }, null]],
  ['nothing', undefined]
];

describe('TI-3 C3 editing a workout with an old set shape', () => {
  it.each(shapes)('gives an untouched exercise back as stored: %s', (_, sets) => {
    const stored = [ex(sets), ex([{ id: 'x', weightKg: 1, reps: 1, completed: true }], { id: 'e2' })];
    const copy = structuredClone(stored);
    const opened = openExercises(stored);
    const shown = [...opened.keys()];
    expect(isUntouched(shown, opened)).toBe(true);
    // Only the other exercise is edited
    const edited = [shown[0], { ...shown[1], sets: [] }];
    expect(isUntouched(edited, opened)).toBe(false);
    expect(exercisesToSave(edited, opened)[0]).toBe(stored[0]);
    expect(stored).toEqual(copy);
  });

  it.each(shapes.slice(0, 4))('shows sets that counted as done as done, so an edited day still counts: %s', (_, sets) => {
    const shown = editableSets(ex(sets));
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every(s => s.completed === true)).toBe(true);
    const edited = ex(shown.map((s, n) => (n === 0 ? { ...s, reps: 5 } : s)));
    expect(countsAsTraining({ exercises: [edited] })).toBe(true);
  });

  it('leaves a set marked not done as it is, and makes up no reps', () => {
    expect(editableSets(ex([{ id: 'a', weightKg: 60, reps: 8, completed: false }]))[0].completed).toBe(false);
    expect(editableSets(ex(2))).toMatchObject([{ weightKg: 0, reps: 0 }, { weightKg: 0, reps: 0 }]);
    expect(editableSets(ex('2', { weightKg: '40', reps: 6 }))[1]).toMatchObject({ setNumber: 2, weightKg: 40, reps: 6 });
  });

  it('notices a removed exercise', () => {
    const opened = openExercises([ex(3), ex(3)]);
    expect(isUntouched([...opened.keys()].slice(1), opened)).toBe(false);
  });
});
