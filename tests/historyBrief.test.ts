import { describe, expect, it } from 'vitest';
import { buildHistoryBrief } from '../src/lib/historyBrief';
import { buildTrainingRadar, calculateMuscleExposures, generateCoachInsight } from '../src/lib/muscleMath';
import { computePersonalRecords } from '../src/lib/personalRecords';
import { EXERCISES_MAP } from '../src/lib/exerciseDatabase';
import { DEFAULT_USER_PROFILE } from '../src/lib/seedData';
import { ODD_WORKOUTS } from './qa-odd-workouts';

const workout: any = {
  id: 'w_1', name: 'Push', startedAt: '2026-12-29T10:00:00.000Z', completedAt: '2026-12-29T11:00:00.000Z',
  durationSeconds: 3600, totalVolumeKg: 500, totalSets: 1, musclesTrained: ['chest_mid'],
  exercises: [{ id: 'we_1', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press', sets: [{ id: 's', setNumber: 1, type: 'normal', weightKg: 100, reps: 5, completed: true }] }]
};
const personalRecords = computePersonalRecords([workout]);

describe('TI-3 F1 always kg', () => {
  it('F1c the history the AI gets says kg, also when a profile with lbs is passed along', () => {
    const user: any = { profile: { weightUnit: 'lbs', preferredUnit: 'lbs' }, workouts: [workout], totalWorkouts: 1, personalRecords };
    const text = buildHistoryBrief(user);
    expect(text).toContain('weights in kg');
    expect(text).toContain('- 2026-12-29 Push (60 min, 500kg volume): Barbell Bench Press 1 sets (best 100kg x 5)');
    expect(text).toContain('- Barbell Bench Press: 100kg x 5 (est. 1RM 116.7kg, 2026-12-29)');
    expect(text).not.toMatch(/lbs|220/);
  });

  it('F1c copes with old records and an empty history, and changes neither', () => {
    const user: any = { workouts: [null, ...ODD_WORKOUTS.map(([, w]) => w), { exercises: [null, { sets: 3 }] }], totalWorkouts: 99, personalRecords: [null, ...personalRecords] };
    const before = structuredClone(user);
    expect(() => buildHistoryBrief(user)).not.toThrow();
    expect(user).toEqual(before);
    expect(buildHistoryBrief({ workouts: [], totalWorkouts: 0, personalRecords: [] })).toContain('No workouts logged yet');
    expect(buildHistoryBrief({ workouts: [workout, workout, workout], totalWorkouts: 3, personalRecords: [] }, 2)).toContain('(2 most recent of 3');
  });

  it('F1b the coach\'s note is the same for a stored lbs preference as for kg', () => {
    const note = (unit: 'kg' | 'lbs') =>
      generateCoachInsight(
        buildTrainingRadar([workout], EXERCISES_MAP),
        calculateMuscleExposures([workout], EXERCISES_MAP),
        [workout],
        personalRecords,
        { ...DEFAULT_USER_PROFILE, weightUnit: unit, preferredUnit: unit }
      );
    const text = JSON.stringify(note('lbs'));
    expect(text).toContain('kg');
    expect(text).not.toContain('lbs');
    expect(note('lbs')).toEqual(note('kg'));
  });
});
