import { describe, expect, it } from 'vitest';
import { countSets, withoutSet } from '../src/components/workout/removeSets';

const exercise = (id: string, reps: number[]): any => ({
  id,
  exerciseId: id,
  exerciseName: id,
  sets: reps.map((r, i) => ({ id: `${id}_${i + 1}`, setNumber: i + 1, type: 'normal', weightKg: 50, reps: r, completed: true }))
});
const setIds = (list: any[]) => list.map(e => e.sets.map((s: any) => s.id));

describe('removing a set', () => {
  it('takes only that set and renumbers the ones after it', () => {
    const left = withoutSet([exercise('bench', [10, 8, 6]), exercise('row', [12])], 0, 1);
    expect(setIds(left)).toEqual([['bench_1', 'bench_3'], ['row_1']]);
    expect(left[0].sets.map(s => [s.setNumber, s.weightKg, s.reps])).toEqual([[1, 50, 10], [2, 50, 6]]);
  });

  it('drops an exercise with its last set, and reports nothing left when it was the only one', () => {
    expect(withoutSet([exercise('bench', [10]), exercise('row', [12])], 0, 0).map(e => e.id)).toEqual(['row']);
    const left = withoutSet([exercise('bench', [10])], 0, 0);
    expect(left).toEqual([]);
    expect(countSets(left)).toBe(0);
  });

  it.each([['missing', undefined], ['empty', []], ['text', '3x10'], ['null', null], ['a number', 3]])(
    'TI-3 C5: never removes or changes another exercise, whatever its sets hold: %s',
    (_, sets) => {
      const other: any = { ...exercise('row', []), sets, notes: 'keep me' };
      const left = withoutSet([other, exercise('bench', [10, 8]), other], 1, 0);
      expect(left).toHaveLength(3);
      expect(left[0]).toBe(other);
      expect(left[2]).toBe(other);
      expect(withoutSet([exercise('bench', [10]), other], 0, 0)).toEqual([other]);
    }
  );

  it('leaves the list it was given untouched, so keeping the workout changes nothing', () => {
    const before = [exercise('bench', [10, 8]), exercise('row', [12])];
    const copy = structuredClone(before);
    withoutSet(before, 0, 0);
    withoutSet(before, 1, 0);
    expect(before).toEqual(copy);
  });

  it('counts sets across exercises, also when old data has none', () => {
    expect(countSets([exercise('bench', [10, 8]), exercise('row', [12])])).toBe(3);
    expect(countSets([{ ...exercise('bench', []), sets: undefined }])).toBe(0);
    expect(countSets([])).toBe(0);
  });
});
