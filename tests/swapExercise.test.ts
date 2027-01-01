import { describe, expect, it } from 'vitest';
import { swapExercise } from '../src/components/workout/swapExercise';
import { finishExercises } from '../src/components/workout/finishWorkout';

const set = (id: string, weightKg: number, reps: number, completed: boolean, type = 'normal') => ({ id, setNumber: 7, type, weightKg, reps, completed, isBodyweight: false });
const bench = (sets: any): any => ({
  id: 'we_bench', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press', isBodyweight: false,
  targetRestSeconds: 150, notes: 'grip', target: { repMin: 5, repMax: 6, weightKg: 60 }, sets
});
const other: any = { id: 'we_other', exerciseId: 'leg_extension', exerciseName: 'Leg Extension', sets: [set('o', 40, 10, true)] };
const incline: any = { id: 'incline_dumbbell_press', name: 'Incline Dumbbell Bench Press', equipment: 'dumbbell' };
const swap = (sets: any, to = incline) => swapExercise([other, bench(sets), other], 1, to, 'we_new');
const mixed = () => [set('a', 40, 10, true, 'warmup'), set('b', 60, 8, true), set('c', 60, 8, false, 'drop'), set('d', 0, 0, false)];

describe('TI-3 F5 swap', () => {
  it('F5a done sets stay with the old exercise; the rest go to the new one, empty', () => {
    const list = [other, bench(mixed()), other];
    const before = structuredClone(list);
    const result = swapExercise(list, 1, incline, 'we_new');
    expect(list).toEqual(before);
    expect(result.map(e => e.id)).toEqual(['we_other', 'we_bench', 'we_new', 'we_other']);
    expect(result[1]).toEqual({ ...before[1], sets: [{ ...mixed()[0], setNumber: 1 }, { ...mixed()[1], setNumber: 2 }] });
    expect(result[2]).toEqual({
      id: 'we_new', exerciseId: incline.id, exerciseName: incline.name, isBodyweight: false, targetRestSeconds: 150,
      target: { repMin: 5, repMax: 6 },
      sets: [
        { id: 'c', setNumber: 1, type: 'drop', weightKg: 0, reps: 0, completed: false, isBodyweight: false },
        { id: 'd', setNumber: 2, type: 'normal', weightKg: 0, reps: 0, completed: false, isBodyweight: false }
      ]
    });
  });

  it('F5b the finished workout has the done sets under the old exercise only', () => {
    const { exercises, summary } = finishExercises(swap(mixed()).slice(1, 3), []);
    expect(exercises[0].sets.map(s => [s.weightKg, s.reps, s.completed])).toEqual([[40, 10, true], [60, 8, true]]);
    expect(exercises[1].sets.some(s => s.completed)).toBe(false);
    expect(summary).toMatchObject({ setsDone: 1, warmupsDone: 1, setsNotDone: 2, volumeKg: 480 });
  });

  it('F5c with nothing done, the new exercise takes the place', () => {
    const result = swap([set('a', 60, 8, false), set('b', 0, 0, false), set('c', 0, 0, false)]);
    expect(result).toHaveLength(3);
    expect(result[1]).toMatchObject({ id: 'we_bench', exerciseId: incline.id, notes: 'grip', targetRestSeconds: 150, target: { repMin: 5, repMax: 6 } });
    expect(result[1].target).not.toHaveProperty('weightKg');
    expect(result[1].sets.map(s => [s.setNumber, s.weightKg, s.reps, s.completed])).toEqual([1, 2, 3].map(n => [n, 0, 0, false]));
  });

  it('F5d with everything done, the new exercise gets one empty set', () => {
    const result = swap([set('a', 60, 8, true), set('b', 60, 7, true)]);
    expect(result[1].sets).toHaveLength(2);
    expect(result[2].sets).toEqual([expect.objectContaining({ setNumber: 1, type: 'normal', weightKg: 0, reps: 0, completed: false })]);
    expect(result[2].sets[0].id).toBeTruthy();
  });

  it('F5e the same exercise, or no exercise there, changes nothing', () => {
    const list = [bench(mixed())];
    expect(swapExercise(list, 0, { id: 'barbell_bench_press', name: 'Barbell Bench Press', equipment: 'barbell' }, 'n')).toBe(list);
    expect(swapExercise(list, 5, incline, 'n')).toBe(list);
    expect(swapExercise(list, -1, incline, 'n')).toBe(list);
  });

  it('F5 to a bodyweight exercise, and without a target', () => {
    const list = [{ ...bench(mixed()), target: undefined }];
    const added = swapExercise(list, 0, { id: 'pull_up', name: 'Pull-Up', equipment: 'bodyweight' }, 'n')[1];
    expect(added.isBodyweight && added.sets.every(s => s.isBodyweight)).toBe(true);
    expect(added).not.toHaveProperty('target');
  });

  it('F5 copes with damaged sets', () => {
    for (const sets of [undefined, null, 3, [], [null]]) expect(swap(sets)[1].sets).toHaveLength(1);
    expect(swap({ a: set('a', 60, 8, true), b: set('b', 0, 0, false) })[2].sets).toHaveLength(1);
    expect(swap([null, set('a', 60, 8, true)])[1].sets).toHaveLength(1);
  });
});
