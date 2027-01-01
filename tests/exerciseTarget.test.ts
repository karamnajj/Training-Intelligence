import { describe, expect, it } from 'vitest';
import { exercisesFromPlan, makeTarget, targetText } from '../src/components/workout/exerciseTarget';
import { WORKOUT_TEMPLATES } from '../src/lib/seedData';

const text = (repMin: any, repMax: any, suggestedWeightKg?: any) => {
  const target = makeTarget({ repMin, repMax, suggestedWeightKg });
  return target && targetText(target);
};

describe('TI-3 F6 targets', () => {
  it('F6a, F6c, F6d the words shown', () => {
    expect(text(5, 6)).toBe('5 to 6 reps');
    expect(text(8, 8)).toBe('8 reps');
    expect(text(1, 1)).toBe('1 rep');
    expect(text(20, 12)).toBe('12 to 20 reps');
    expect(text('5', '6', '60')).toBe('5 to 6 reps, 60 kg');
    expect(text(7.6, 10.2)).toBe('8 to 10 reps');
  });

  it('F6d no target from values that make no sense', () => {
    for (const bad of [undefined, null, 0, -5, '', 'many', NaN, Infinity, {}, [8], true]) {
      expect(makeTarget({ repMin: bad, repMax: 10 })).toBeUndefined();
      expect(makeTarget({ repMin: 8, repMax: bad })).toBeUndefined();
      expect(makeTarget({ repMin: 8, repMax: 10, suggestedWeightKg: bad })).toEqual({ repMin: 8, repMax: 10 });
    }
    expect(makeTarget(undefined as any)).toBeUndefined();
  });

  it('F6a starts a routine with empty sets and its targets', () => {
    const [squat, pullUp] = exercisesFromPlan([
      { exerciseId: 'barbell_back_squat', exerciseName: 'Barbell Back Squat', targetSets: 3, sets: 9, restSeconds: 180, repMin: 5, repMax: 6 },
      { exerciseId: 'pull_up', exerciseName: 'Pull-Up', sets: 2 }
    ]);
    expect(squat).toMatchObject({ exerciseId: 'barbell_back_squat', targetRestSeconds: 180, isBodyweight: false, target: { repMin: 5, repMax: 6 } });
    expect(squat.sets.map(s => [s.setNumber, s.type, s.weightKg, s.reps, s.completed])).toEqual([1, 2, 3].map(n => [n, 'normal', 0, 0, false]));
    expect(pullUp).not.toHaveProperty('target');
    expect(pullUp.isBodyweight).toBe(true);
    expect(pullUp.sets).toHaveLength(2);
    expect(new Set([squat.id, pullUp.id, ...squat.sets.map(s => s.id), ...pullUp.sets.map(s => s.id)]).size).toBe(7);
  });

  it('F6d the workout starts whatever the plan holds', () => {
    const start = (more: any) => exercisesFromPlan([{ exerciseId: 'x', exerciseName: 'X', repMin: 'a', repMax: null, ...more }])[0];
    for (const sets of [undefined, null, 0, -2, 'three', Infinity, 1e9]) expect(start({ sets }).sets).toHaveLength(3);
    expect(start({ sets: '4' }).sets).toHaveLength(4);
    expect(start({})).not.toHaveProperty('target');
    expect(exercisesFromPlan([null] as any)).toEqual([]);
    expect(exercisesFromPlan(undefined as any)).toEqual([]);
  });

  it('F6a every starter routine shows a range on every exercise', () => {
    for (const template of WORKOUT_TEMPLATES) {
      const before = structuredClone(template.exercises);
      for (const ex of exercisesFromPlan(template.exercises)) expect(ex.target, `${template.name}: ${ex.exerciseName}`).toBeDefined();
      expect(template.exercises).toEqual(before);
    }
  });
});
