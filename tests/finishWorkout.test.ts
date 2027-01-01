import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/firebase', () => ({ db: {}, auth: {}, firebaseTargetName: 'emulator' }));
import { finishedSeconds, finishExercises } from '../src/components/workout/finishWorkout';
import { exercisesFromPlan } from '../src/components/workout/exerciseTarget';
import { isGenuineWorkout } from '../src/lib/storageVault';
import { WORKOUT_TEMPLATES } from '../src/lib/seedData';
import { ODD_WORKOUTS } from './qa-odd-workouts';

const set = (weightKg: any, reps: any, completed = true, more = {}): any => ({ id: `s_${weightKg}_${reps}`, setNumber: 1, type: 'normal', weightKg, reps, completed, ...more });
const bench = (...sets: any[]): any => ({ id: 'we', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press', sets });
const pullUp = (...sets: any[]): any => ({ id: 'wp', exerciseId: 'pull_up', exerciseName: 'Pull-Up', isBodyweight: true, sets });
const before = (...exercises: any[]): any => ({ id: 'w_old', completedAt: '2026-12-01T10:00:00.000Z', exercises });
const summary = (exercises: any, history: any = []) => finishExercises(exercises, history).summary;

describe('TI-3 F9 finish window', () => {
  it('F9a, F9b the numbers shown are the numbers saved', () => {
    const history = [before(bench(set(60, 5)))];
    const current = [bench(set(62.5, 5), set(60, 5), set(0, 0, false))];
    const copy = structuredClone([current, history]);
    const { exercises, summary } = finishExercises(current, history);
    expect(summary).toMatchObject({ setsDone: 2, warmupsDone: 0, setsNotDone: 1, volumeKg: 613 });
    expect(summary.records).toEqual([{ exerciseName: 'Barbell Bench Press', text: '62.5 kg × 5' }]);
    expect(summary.muscles).toContain('chest_mid');
    expect(new Set(summary.muscleNames).size).toBe(summary.muscleNames.length);
    expect(exercises[0].sets.map(s => [s.completed, s.isPR, s.prType])).toEqual([[true, true, 'weight'], [true, undefined, undefined], [false, undefined, undefined]]);
    expect([current, history]).toEqual(copy);
  });

  it('F9c no records on a first time, and no undone sets when all are done', () => {
    expect(summary([bench(set(60, 5))])).toMatchObject({ setsNotDone: 0, records: [] });
  });

  it('F9d, F2c warm-ups are counted apart', () => {
    const warmup = { type: 'warmup' };
    expect(summary([bench(set(40, 10, true, warmup), set(40, 10, true, warmup), set(50, 5, false, warmup))])).toMatchObject({
      setsDone: 0, warmupsDone: 2, setsNotDone: 1, volumeKg: 0, muscles: [], muscleNames: []
    });
  });

  it('F2a nothing done is zero done', () => {
    expect(summary([bench(set(60, 8, false), set(0, 0, false), set(0, 0, false))])).toMatchObject({ setsDone: 0, warmupsDone: 0, setsNotDone: 3 });
  });

  it('F9a names records of bodyweight sets', () => {
    const history = [before(pullUp(set(0, 8, true, { isBodyweight: true })))];
    expect(summary([pullUp(set(0, 12, true, { isBodyweight: true }))], history).records[0].text).toBe('BW × 12');
    expect(summary([pullUp(set(10, 9, true, { isBodyweight: true }))], history).records[0].text).toBe('BW+10 kg × 9');
  });

  it('F9b the saved length is what is shown, and at least a minute', () => {
    expect([0, 59, 61, NaN, undefined as any].map(finishedSeconds)).toEqual([60, 60, 61, 60, 60]);
  });

  it('R2 a set done with 0 reps by the previous version can be finished', () => {
    expect(summary([bench(set(60, 0))])).toMatchObject({ setsDone: 1, volumeKg: 0, records: [] });
  });

  it('copes with old and damaged shapes', () => {
    expect(summary([null, bench(null, set('60', '5')), { id: 'x', exerciseId: 'y', sets: 3 }, { exerciseName: 5, sets: { a: set(10, 1) } }]))
      .toMatchObject({ setsDone: 2, volumeKg: 310 });
    expect(summary(undefined, undefined).setsDone).toBe(0);
    const history = [null, { exercises: null }, before(null, { exerciseId: 'z', exerciseName: 5, sets: 2 }), ...ODD_WORKOUTS.map(([, w]) => w)];
    expect(() => summary([bench(set(60, 5))], history)).not.toThrow();
  });
});

describe('TI-3 F6 targets never reach a saved workout', () => {
  it.each(WORKOUT_TEMPLATES.map(t => [t.name, t] as const))('F6g %s', (_name, template) => {
    const started = exercisesFromPlan(template.exercises.map(e => ({ ...e, suggestedWeightKg: 60 })));
    expect(started.every(e => e.target?.weightKg === 60)).toBe(true);
    started[0].sets[0] = { ...started[0].sets[0], weightKg: 60, reps: 6, completed: true };
    const { exercises } = finishExercises(started, []);
    expect(JSON.stringify(exercises)).not.toMatch(/target"|repMin|repMax|suggestedWeightKg/);
    for (const ex of exercises) {
      expect(Object.keys(ex).sort()).toEqual(['exerciseId', 'exerciseName', 'id', 'isBodyweight', 'sets', 'targetRestSeconds']);
    }
    expect(started[0].target).toBeDefined();
    expect(isGenuineWorkout({ id: 'w_1', startedAt: '2026-12-30T10:00:00.000Z', completedAt: '2026-12-30T11:00:00.000Z', durationSeconds: 3600, exercises })).toBe(true);
  });
});
