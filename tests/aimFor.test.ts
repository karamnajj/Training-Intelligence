import { describe, expect, it } from 'vitest';
import { aimFor, aimText, nextWeightUp } from '../src/components/workout/aimFor';

const sets = (...list: Array<[number, number, object?]>): any[] =>
  list.map(([weightKg, reps, more]) => ({ weightKg, reps, type: 'normal', completed: true, ...more }));
const bw = { isBodyweight: true };
const range = (repMin: number, repMax: number) => ({ repMin, repMax });

describe('TI-3 F7 aim for', () => {
  it.each<[string, any[], any, string | null]>([
    ['barbell', sets([60, 10], [60, 10], [60, 10]), undefined, '62.5 kg × 8'],
    ['barbell', sets([60, 10], [60, 9], [60, 8]), undefined, '60 kg × 10'],
    ['barbell', sets([60, 8], [60, 8], [60, 8]), undefined, '60 kg × 9'],
    ['barbell', sets([60, 7], [60, 7], [60, 7]), undefined, null],
    ['barbell', sets([98.5, 10], [98.5, 10]), undefined, '100 kg × 8'],
    ['barbell', sets([100, 10], [100, 10], [95, 10]), undefined, '102.5 kg × 8'],
    ['barbell', sets([100, 6], [100, 6], [90, 6]), range(5, 6), '102.5 kg × 5'],
    ['barbell', sets([100, 5], [100, 5]), range(5, 6), '100 kg × 6'],
    ['barbell', sets([100, 5], [90, 8], [80, 10]), undefined, null],
    ['barbell', sets([100, 10, { type: 'warmup' }], [60, 8], [60, 8]), undefined, '60 kg × 9'],
    ['barbell', sets([60, 10], [60, 10], [70, 10, { completed: false }]), undefined, '62.5 kg × 8'],
    ['dumbbell', sets([8, 15], [8, 15]), range(12, 15), '9 kg × 12'],
    ['dumbbell', sets([22, 10], [22, 10]), undefined, '24 kg × 8'],
    ['dumbbell', sets([22.5, 10], [22.5, 10]), undefined, '25 kg × 8'],
    ['machine', sets([35, 15], [35, 15]), range(12, 15), '37.5 kg × 12'],
    ['cable', sets([50, 10], [50, 10]), undefined, '55 kg × 8'],
    ['bodyweight', sets([0, 8, bw], [0, 7, bw], [0, 6, bw]), undefined, 'BW × 9'],
    ['bodyweight', sets([0, 12, bw], [0, 12, bw]), range(8, 10), 'BW × 13'],
    ['bodyweight', sets([10, 10, bw], [10, 10, bw]), undefined, 'BW+12.5 kg × 8']
  ])('F7a %s, row %#', (equipment, done, target, expected) => {
    const before = structuredClone(done);
    const aim = aimFor({ done, equipment, isBW: equipment === 'bodyweight', target });
    expect(aim && aimText(aim)).toBe(expected);
    expect(done).toEqual(before);
  });

  it('F6c says nothing when the plan already gives a weight', () => {
    expect(aimFor({ done: sets([60, 10]), equipment: 'barbell', isBW: false, target: { ...range(8, 10), weightKg: 60 } })).toBeNull();
  });

  it('F3b, F7 says nothing without history, with only warm-ups, or for a weighted lift logged at 0 kg', () => {
    const aim = (done: any) => aimFor({ done, equipment: 'barbell', isBW: false });
    for (const done of [[], undefined, [null], sets([60, 10, { type: 'warmup' }]), sets([60, 0]), sets([0, 10])]) expect(aim(done)).toBeNull();
    // Outside the range in both directions is not "within the range"
    expect(aim(sets([60, 12], [60, 9]))).toBeNull();
  });

  it('F7 an outside weight on a bodyweight exercise, an assisted machine, and an unusable range', () => {
    const outside = aimFor({ done: sets([20, 10, { isBodyweight: false }]), equipment: 'bodyweight', isBW: true })!;
    expect(aimText(outside)).toBe('22.5 kg × 8');
    expect(aimText(aimFor({ done: sets([45, 10, bw]), equipment: 'machine', isBW: true })!)).toBe('BW+47.5 kg × 8');
    expect(aimText(aimFor({ done: sets([60, 10]), isBW: false, target: {} as any })!)).toBe('62.5 kg × 8');
  });

  it('F7 the next weight is always above the last one', () => {
    for (const equipment of ['barbell', 'smith_machine', 'kettlebell', 'dumbbell', 'machine', 'cable', undefined]) {
      for (let w = 0.5; w < 200; w += 0.5) expect(nextWeightUp(w, equipment, false), `${equipment} ${w}`).toBeGreaterThan(w);
    }
    expect([9.5, 10, 11, 12, 23.5].map(w => nextWeightUp(w, 'dumbbell', false))).toEqual([10, 12.5, 12, 14, 24]);
    expect([37.5, 38, 40, 42.5].map(w => nextWeightUp(w, 'machine', false))).toEqual([40, 40, 45, 45]);
  });
});
