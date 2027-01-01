/** TI-3: what is saved, counted and suggested. Written from the criteria (F1 to F14), not from the code. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/firebase', () => ({ db: {}, auth: {}, firebaseTargetName: 'emulator' }));
import type { ExerciseTarget, Workout, WorkoutExercise, WorkoutSet } from '../src/types';
import { EXERCISES_MAP } from '../src/lib/exerciseDatabase';
import { buildTrainingRadar, calculateMuscleExposures, generateCoachInsight, generateRecommendedWorkoutSession, getMuscleBroName } from '../src/lib/muscleMath';
import { computePersonalRecords } from '../src/lib/personalRecords';
import { applyTrainingGoal } from '../src/lib/workoutRecommendation';
import { DEFAULT_USER_PROFILE, WORKOUT_TEMPLATES } from '../src/lib/seedData';
import { serializeWorkout } from '../src/lib/serialize';
import { isGenuineWorkout } from '../src/lib/storageVault';
import { countsAsTraining, isSetDone } from '../src/lib/workoutCounts';
import { lastPerformance } from '../src/lib/lastPerformance';
import { buildHistoryBrief } from '../src/lib/historyBrief';
import { changedProfileFields, profileFormValues } from '../src/components/profile/profileForm';
import { afterRepsEdit, repsHint, toggleDone, weightHint } from '../src/components/workout/setValues';
import { aimFor, aimText, nextWeightUp } from '../src/components/workout/aimFor';
import { exercisesFromPlan, makeTarget, targetText } from '../src/components/workout/exerciseTarget';
import { swapExercise } from '../src/components/workout/swapExercise';
import { RemovedExercise, removeExercise, restoreIndex, undoRemove } from '../src/components/workout/removeExercise';
import { finishExercises, finishedSeconds } from '../src/components/workout/finishWorkout';
import { calendarTotals, toLocalDateKey, trainingDays, workoutsByDay } from '../src/components/dashboard/streakCalendar';
import { workoutRequest } from '../src/components/ai/workoutRequest';
import { ODD_WORKOUTS } from './qa-odd-workouts';

const BENCH = 'barbell_bench_press';
const INCLINE = 'incline_dumbbell_press';
const SQUAT = 'barbell_back_squat';
const PULLUP = 'pull_ups';

/** Nothing under test may change what it is given: it all runs inside state updaters. */
function frozen<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value as object).forEach(frozen);
  }
  return value;
}
let n = 0;
const set = (weightKg: any, reps: any, completed: any = true, extra: object = {}): any =>
  ({ id: `s${++n}`, setNumber: 1, type: 'normal', weightKg, reps, isBodyweight: false, completed, ...extra });
const bw = (added: number, reps: number, completed = true) => set(added, reps, completed, { isBodyweight: true });
const numbered = (sets: any[]) => sets.map((s, i) => (s && typeof s === 'object' ? { ...s, setNumber: i + 1 } : s));
const ex = (exerciseId: string, sets: any, extra: object = {}): any => ({
  id: `we${++n}`, exerciseId, exerciseName: EXERCISES_MAP[exerciseId]?.name || exerciseId, targetRestSeconds: 90,
  isBodyweight: exerciseId === PULLUP, sets: Array.isArray(sets) ? numbered(sets) : sets, ...extra
});
const DAY = 86_400_000;
const NOW = new Date(2026, 11, 31, 12, 0, 0); // local noon
const wo = (id: string, when: Date | string, exercises: any, extra: object = {}): any => {
  const end = typeof when === 'string' ? when : when.toISOString();
  return { id, name: 'Push', startedAt: end, completedAt: end, durationSeconds: 3600, totalVolumeKg: 0, totalSets: 0, musclesTrained: [], exercises, ...extra };
};
const daysAgo = (d: number, hour = 12) => new Date(2026, 11, 31 - d, hour, 0, 0);
const short = (sets: any[]) => sets.map(s => (s ? [Number(s.weightKg), Number(s.reps)] : null));

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

// ---------------------------------------------------------------------------
describe('TI-3 F1 kilograms only', () => {
  const history = [wo('w1', daysAgo(1), [ex(BENCH, [set(100, 5)])], { totalVolumeKg: 500, totalSets: 1, musclesTrained: ['chest_mid'] })];
  const kg: any = { ...DEFAULT_USER_PROFILE, name: 'Sam', weightUnit: 'kg', preferredUnit: 'kg' };
  const lbs: any = { ...kg, weightUnit: 'lbs', preferredUnit: 'lbs' };

  it('F1b the note on Stats is the same for a pounds profile, and says kg', () => {
    let weightsSeen = 0;
    const cases: Array<[string, any[]]> = [
      ['last workout', history],
      ['a record', [...history, wo('w0', daysAgo(8), [ex(BENCH, [set(90, 5)])], { totalVolumeKg: 450, totalSets: 1 })]],
      ['three days off', [wo('w2', daysAgo(3), [ex(BENCH, [set(100, 5)])], { totalVolumeKg: 500, totalSets: 1 })]],
      ['nothing yet', []]
    ];
    for (const [label, workouts] of cases) for (const goal of ['hypertrophy', 'strength', 'endurance', 'general_fitness'] as any[]) {
      const note = (profile: any) => JSON.stringify(generateCoachInsight(
        buildTrainingRadar(workouts, EXERCISES_MAP), calculateMuscleExposures(workouts, EXERCISES_MAP), workouts, computePersonalRecords(workouts), { ...profile, primaryGoal: goal }));
      expect(note(lbs), `${label}, ${goal}`).toBe(note(kg));
      expect(note(lbs), `${label}, ${goal}`).not.toMatch(/lbs|pound/i);
      if (/\d ?kg/.test(note(lbs))) weightsSeen++;
    }
    expect(weightsSeen, 'notes that mention a weight').toBeGreaterThan(0);
  });

  it('F1c the history for the AI is in kg', () => {
    const user: any = { workouts: history, totalWorkouts: 1, personalRecords: computePersonalRecords(history), profile: lbs };
    const text = buildHistoryBrief(user);
    expect(text).toContain('100kg x 5');
    expect(text).toContain('weights in kg');
    expect(text).not.toMatch(/lbs|220/);
    expect(buildHistoryBrief({ ...user, profile: kg })).toBe(text);
  });
  it('F1c survives an empty, a damaged and a very large history', () => {
    expect(buildHistoryBrief({ workouts: [], totalWorkouts: 0, personalRecords: [] })).toMatch(/No workouts logged yet/);
    const odd = ODD_WORKOUTS.map(([, w]) => w).concat([wo('x', 'nonsense', null), wo('y', daysAgo(1), [null, { sets: 3 }, { exerciseId: BENCH, sets: { a: set(1, 1) } }])]);
    expect(() => buildHistoryBrief(frozen({ workouts: odd, totalWorkouts: odd.length, personalRecords: [] }) as any)).not.toThrow();
    const many = Array.from({ length: 3000 }, (_, i) => history[0] && { ...history[0], id: `w${i}` });
    const text = buildHistoryBrief({ workouts: many, totalWorkouts: 3000, personalRecords: [] });
    expect(text.match(/100kg x 5/g)).toHaveLength(40);
    expect(text).toContain('40 most recent of 3000');
  });

  it('F1d changing the name saves only the name, and leaves both stored units', () => {
    const changes = changedProfileFields(frozen(lbs), { name: 'Sammy' });
    expect(changes).toEqual({ name: 'Sammy' });
    expect({ ...lbs, ...changes }).toEqual({ ...lbs, name: 'Sammy' });
    expect(changedProfileFields(lbs, {})).toEqual({});
    expect(profileFormValues(lbs, {}, 'default')).not.toHaveProperty('weightUnit');
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F2 a workout with nothing done does not count', () => {
  const trained = () => wo('w_y', daysAgo(1), [ex(BENCH, [set(60, 8)])], { totalSets: 1, totalVolumeKg: 480 });
  const untrained = (id = 'w_t', when = daysAgo(0)) => wo(id, when, [ex(BENCH, [set(60, 8, false), set(0, 0, false), set(0, 0, false)])]);

  it('F2d streak, today, week and calendar', () => {
    const list = frozen([untrained(), trained()]);
    const radar = buildTrainingRadar(list, EXERCISES_MAP);
    expect(radar.streakDays).toBe(1);
    expect(radar.streakState?.workedOutToday).toBe(false);
    expect(radar.weeklyWorkoutsCount).toBe(1);
    const days = trainingDays(list);
    expect([...days.keys()]).toEqual([toLocalDateKey(daysAgo(1))]);
    expect(calendarTotals(days, radar.streakDays)).toEqual({ totalActiveDays: 1, bestStreak: 1 });
    // the list under the calendar still knows today's
    expect(workoutsByDay(list).get(toLocalDateKey(NOW)!)!.map(w => w.id)).toEqual(['w_t']);
  });
  it('F2d a second workout the same day with a done set makes the day count', () => {
    const radar = buildTrainingRadar([untrained(), wo('w_t2', daysAgo(0, 9), [ex(BENCH, [set(60, 8)])]), trained()], EXERCISES_MAP);
    expect(radar.streakDays).toBe(2);
    expect(radar.streakState?.workedOutToday).toBe(true);
    expect(radar.weeklyWorkoutsCount).toBe(2);
  });
  it('F2d a run of workouts with nothing done is no streak at all', () => {
    const list = [0, 1, 2].map(d => untrained(`w_${d}`, daysAgo(d)));
    const radar = buildTrainingRadar(list, EXERCISES_MAP);
    expect([radar.streakDays, radar.weeklyWorkoutsCount]).toEqual([0, 0]);
    expect(calendarTotals(trainingDays(list), 0)).toEqual({ totalActiveDays: 0, bestStreak: 0 });
  });
  it('F2d around midnight: a workout belongs to the local day it ended', () => {
    const over = wo('w_m', new Date(2026, 11, 31, 0, 10), [ex(BENCH, [set(60, 8)])], { startedAt: new Date(2026, 11, 30, 23, 40).toISOString() });
    expect([...trainingDays([over]).keys()]).toEqual(['2026-12-31']);
    expect(buildTrainingRadar([over], EXERCISES_MAP).streakState?.workedOutToday).toBe(true);
    const last = wo('w_l', new Date(2026, 11, 30, 23, 59, 59), [ex(BENCH, [set(60, 8)])]);
    expect([...trainingDays([last]).keys()]).toEqual(['2026-12-30']);
  });
  it('F2d all-time totals and weekly weight are not changed by the rule (F20 is out)', () => {
    const radar = buildTrainingRadar([{ ...untrained(), totalSets: 4, totalVolumeKg: 100 }, trained()], EXERCISES_MAP);
    expect(radar.weeklyVolumeKg).toBe(580);
  });
  it('F2d the best streak keeps the one-rest-day rule', () => {
    const on = [1, 2, 4, 5, 9].map(d => wo(`w${d}`, daysAgo(d), [ex(BENCH, [set(60, 8)])]));
    expect(calendarTotals(trainingDays(on), 0)).toEqual({ totalActiveDays: 5, bestStreak: 4 });
  });

  const legacy: Array<[string, any, boolean]> = [
    ['one done set among undone ones', [ex(BENCH, [set(1, 1, false), set(1, 1, true)])], true],
    ['only a warm-up done', [ex(BENCH, [set(1, 1, true, { type: 'warmup' })])], true],
    ['a set without a done mark', [ex(BENCH, [{ id: 's', weightKg: 60, reps: 5 }])], true],
    ['a set with completed: null', [ex(BENCH, [set(1, 1, null)])], true],
    ['sets as a number', [ex(BENCH, 3)], true],
    ['sets as 0', [ex(BENCH, 0)], false],
    ['sets as an object, one done', [ex(BENCH, { a: set(1, 1, false), b: set(1, 1, true) })], true],
    ['sets as an object, none done', [ex(BENCH, { a: set(1, 1, false) })], false],
    ['all undone', [ex(BENCH, [set(60, 8, false)])], false],
    ['undone here, done in the second exercise', [ex(BENCH, [set(1, 1, false)]), ex(SQUAT, [set(1, 1)])], true]
  ];
  it.each(legacy)('F2e %s', (_l, exercises, counts) => {
    expect(countsAsTraining(frozen(wo('w', daysAgo(0), exercises)))).toBe(counts);
    expect(countsAsTraining(wo('w', daysAgo(0), exercises, { totalSets: 9 })), 'readable sets win over the stored total').toBe(counts || exercises[0].sets === 0);
  });
  it('F2e without readable sets the stored total decides', () => {
    for (const exercises of [[], undefined, null, [ex(BENCH, [])], [null, 'text'], [ex(BENCH, null)], [ex(BENCH, [null, 'x'])]]) {
      for (const [total, counts] of [[3, true], ['3', true], [0, false], [undefined, false], ['x', false], [-1, false]] as const) {
        expect(countsAsTraining(wo('w', daysAgo(0), exercises, { totalSets: total })), JSON.stringify([exercises, total])).toBe(counts);
      }
    }
    for (const junk of [null, undefined, 5, 'x', [], {}]) expect(countsAsTraining(junk)).toBe(false);
  });
  it('F2e what counts as a done set', () => {
    expect([true, undefined, null, 1, 'yes'].map(completed => isSetDone({ completed }))).toEqual([true, true, true, true, true]);
    expect([false, 0].map(completed => isSetDone({ completed }))).toEqual([false, false]);
  });
  it.each(ODD_WORKOUTS)('F2e, R3 old record "%s" counts as before', (_label, w) => {
    expect(countsAsTraining(w)).toBe(true);
  });
  it('F2e a very large history is quick', () => {
    const many = Array.from({ length: 5000 }, (_, i) => wo(`w${i}`, new Date(NOW.getTime() - i * DAY / 2), [ex(BENCH, [set(60, 8), set(60, 8)])]));
    const t = performance.now();
    expect(calendarTotals(trainingDays(many), 0).totalActiveDays).toBeGreaterThan(2400);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F3 last time', () => {
  const none = wo('w3', daysAgo(1), [ex(BENCH, [set(70, 5, false), set(70, 5, false), set(70, 5, false)])]);
  const mixed = wo('w2', daysAgo(4), [ex(BENCH, [set(60, 8), set(60, 8), set(0, 0, false)])]);
  const old = wo('w1', daysAgo(8), [ex(BENCH, [set(55, 8)])]);
  const last = (list: any[], id = BENCH) => lastPerformance(id, EXERCISES_MAP[id]?.name || id, frozen(list));

  it('F3a skips a workout with nothing done; hints keep their places', () => {
    const r = last([none, mixed, old])!;
    expect(short(r.done)).toEqual([[60, 8], [60, 8]]);
    expect(short([r.hints[0], r.hints[1]] as any)).toEqual([[60, 8], [60, 8]]);
    expect(r.hints[2]).toBeUndefined();
  });
  it('F3a an undone first set leaves a gap, it does not move the others up', () => {
    const r = last([wo('w', daysAgo(1), [ex(BENCH, [set(80, 3, false), set(60, 8), set(62.5, 0), set(65, 6)])])])!;
    expect(short(r.done)).toEqual([[60, 8], [65, 6]]);
    expect(r.hints[0]).toBeUndefined();
    expect(r.hints[2], 'done, but no reps').toBeUndefined();
    expect(short([r.hints[1], r.hints[3]] as any)).toEqual([[60, 8], [65, 6]]);
  });
  it('F3b nothing done with reps anywhere: nothing', () => {
    expect(last([none])).toBeNull();
    expect(last([wo('w', daysAgo(1), [ex(BENCH, [set(60, 0)])])])).toBeNull();
    expect(last([])).toBeNull();
    expect(last([mixed], SQUAT)).toBeNull();
  });
  it('F3c goes by the date of the workout, whatever the order of the list', () => {
    const late = wo('w9', new Date(2026, 10, 30, 12), [ex(BENCH, [set(40, 12)])], { updatedAt: NOW.toISOString(), createdAt: NOW.toISOString() });
    for (const list of [[late, mixed, old], [old, mixed, late], [mixed, late, old]]) expect(short(last(list)!.done)).toEqual([[60, 8], [60, 8]]);
  });
  it('F3 finds an exercise by its name too, and counts warm-ups', () => {
    const renamed = wo('w', daysAgo(1), [{ ...ex('gone_id', [set(20, 10, true, { type: 'warmup' }), set(60, 8)]), exerciseName: ` ${EXERCISES_MAP[BENCH].name.toUpperCase()} ` }]);
    expect(short(last([renamed])!.done)).toEqual([[20, 10], [60, 8]]);
  });
  it('F3 damaged old records', () => {
    const odd = [null, wo('a', daysAgo(1), null), wo('b', daysAgo(1), [null, ex(BENCH, null), ex(BENCH, 3), ex(BENCH, [null, 'x'])]), wo('c', 'nonsense', [ex(BENCH, [set(1, 1)])])];
    const list = [...odd, wo('d', daysAgo(2), [ex(BENCH, [null, set('60', '8'), { id: 's', weightKg: 60, reps: 7 }])])];
    let r: any;
    expect(() => { r = lastPerformance(BENCH, EXERCISES_MAP[BENCH].name, frozen(list.filter(Boolean)) as any); }).not.toThrow();
    expect(short(r.done)).toEqual([[60, 8], [60, 7]]);
    expect(() => ODD_WORKOUTS.forEach(([, w]) => lastPerformance(BENCH, 'Bench', [w]))).not.toThrow();
  });
  it('F3 stays quick with a very large history, as it runs on every edit', () => {
    const many = Array.from({ length: 3000 }, (_, i) => wo(`w${i}`, new Date(NOW.getTime() - i * DAY), [ex(SQUAT, [set(60, 8)]), ex(BENCH, [set(60, 8)])]));
    const t = performance.now();
    for (let i = 0; i < 10; i++) lastPerformance(BENCH, 'Bench', many);
    expect((performance.now() - t) / 10).toBeLessThan(50);
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F4 done needs reps', () => {
  const s = (weightKg: any, reps: any, completed = false) => ({ weightKg, reps, completed });
  const last = { weightKg: 30, reps: 12 };
  it('F4a, F4b, F6e no reps and no hint: nothing may change', () => {
    for (const isBW of [false, true]) for (const hint of [undefined, { weightKg: 60, reps: 0 }, { weightKg: undefined, reps: undefined }, null] as any[]) {
      expect(toggleDone(s(60, 0), isBW, hint), `${isBW} ${JSON.stringify(hint)}`).toBeNull();
      expect(toggleDone({ completed: false } as any, isBW, hint)).toBeNull();
    }
  });
  it('F4a a negative or unreadable number of reps is no reps', () => {
    for (const reps of [-3, NaN, '', null]) expect(toggleDone(s(60, reps), false, undefined), String(reps)).toBeNull();
  });
  it('F4b, F4d an empty weight is fine', () => {
    expect(toggleDone(s(0, 12), true, undefined)).toEqual({ completed: true });
    expect(toggleDone(s(0, 8), false, undefined)).toEqual({ completed: true });
  });
  it('F4c untouched sets take the hints, typed ones stay', () => {
    expect(toggleDone(s(0, 0), false, last)).toEqual({ completed: true, weightKg: 30, reps: 12 });
    expect(toggleDone(s(0, 0), true, last)).toEqual({ completed: true, reps: 12 });
    expect(toggleDone(s(0, 5), false, last)).toEqual({ completed: true, weightKg: 30 });
    expect(weightHint(false, last)).toBe(30);
    expect(repsHint(last)).toBe(12);
  });
  it('F4e emptying the reps of a done set un-ticks it, retyping does not', () => {
    expect(afterRepsEdit(s(60, 0, true), 8)).toEqual({ completed: false });
    expect(afterRepsEdit(s(60, 10, true), 8)).toBeNull();
    expect(afterRepsEdit(s(60, 0, false), 8)).toBeNull();
  });
  it('F4f, R2 a set saved long ago as done with 0 reps is left alone, and can be un-ticked', () => {
    expect(afterRepsEdit(s(60, 0, true), 0)).toBeNull();
    expect(afterRepsEdit({ completed: true } as any, 0)).toBeNull();
    expect(toggleDone(s(60, 0, true), false, undefined)).toEqual({ completed: false });
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F5 swap', () => {
  const to: any = EXERCISES_MAP[INCLINE];
  const bench = (sets: any[], extra = {}) => ex(BENCH, sets, { id: 'old', targetRestSeconds: 150, target: { repMin: 6, repMax: 8, weightKg: 60 }, ...extra });
  const warm = () => set(40, 10, true, { type: 'warmup' });
  const empty = (e: WorkoutExercise) => e.sets.every(x => x.weightKg === 0 && x.reps === 0 && x.completed === false && !x.completedAt && !x.isPR && !x.prType);
  const others = () => [ex(SQUAT, [set(100, 5)]), ex(PULLUP, [bw(0, 5, false)])];

  it('F5a done sets stay, the rest move', () => {
    const [a, c] = others();
    const before = bench([warm(), set(60, 8, true, { completedAt: 'x', isPR: true, prType: 'weight' }), set(60, 8, false), set(0, 0, false, { type: 'drop' })]);
    const after = swapExercise(frozen([a, before, c]), 1, to, 'new');
    expect(after.map(e => e.exerciseId)).toEqual([SQUAT, BENCH, INCLINE, PULLUP]);
    expect(after[1]).toEqual({ ...before, sets: before.sets.slice(0, 2) });
    expect(after[0]).toEqual(a);
    expect(after[3]).toEqual(c);
    expect(after[2]).toMatchObject({ id: 'new', exerciseName: to.name, targetRestSeconds: 150, target: { repMin: 6, repMax: 8 } });
    expect(after[2].target).not.toHaveProperty('weightKg');
    expect(after[2].sets.map(x => [x.setNumber, x.type])).toEqual([[1, 'normal'], [2, 'drop']]);
    expect(empty(after[2])).toBe(true);
  });
  it('F5a done sets that are not next to each other are renumbered', () => {
    const after = swapExercise(frozen([bench([set(1, 1, false), set(60, 8), set(2, 2, false), set(61, 7)])]), 0, to, 'new');
    expect(after[0].sets.map(x => [x.setNumber, x.weightKg, x.reps, x.completed])).toEqual([[1, 60, 8, true], [2, 61, 7, true]]);
    expect(after[1].sets.map(x => x.setNumber)).toEqual([1, 2]);
  });
  it('F5b finished: everything is counted for the old exercise', () => {
    const swapped = swapExercise([bench([warm(), set(60, 8), set(60, 8, false), set(0, 0, false)])], 0, to, 'new');
    const { exercises, summary } = finishExercises(frozen(swapped), []);
    const records = computePersonalRecords([wo('w', NOW, exercises)]);
    expect(records.map(r => r.exerciseId)).toEqual([BENCH]);
    expect(records[0].maxWeightKg).toBe(60);
    expect(summary).toMatchObject({ setsDone: 1, warmupsDone: 1, setsNotDone: 2, volumeKg: 480 });
  });
  it('F5c nothing done: replaced in place with the same number of empty sets', () => {
    const [a, c] = others();
    const after = swapExercise(frozen([a, bench([set(60, 8, false), set(0, 0, false), set(50, 0, false)]), c]), 1, to, 'new');
    expect(after.map(e => e.exerciseId)).toEqual([SQUAT, INCLINE, PULLUP]);
    expect(after[1].sets).toHaveLength(3);
    expect(empty(after[1])).toBe(true);
    expect(after[1]).toMatchObject({ id: 'old', targetRestSeconds: 150, target: { repMin: 6, repMax: 8 } });
    expect(after[1].target).not.toHaveProperty('weightKg');
  });
  it('F5d all done: the old one is whole, the new one gets one empty set', () => {
    const before = bench([set(60, 8), set(60, 7)]);
    const after = swapExercise(frozen([before]), 0, to, 'new');
    expect(after[0]).toEqual(before);
    expect(after[1].sets).toHaveLength(1);
    expect(after[1].sets[0]).toMatchObject({ setNumber: 1, type: 'normal' });
    expect(empty(after[1])).toBe(true);
  });
  it('F5e the same exercise, or none there, changes nothing', () => {
    const list = frozen([bench([set(60, 8), set(0, 0, false)])]);
    expect(swapExercise(list, 0, EXERCISES_MAP[BENCH], 'new')).toBe(list);
    expect(swapExercise(list, 4, to, 'new')).toBe(list);
    expect(swapExercise(list, -1, to, 'new')).toBe(list);
  });
  it('F5 bodyweight marks follow the new exercise', () => {
    const toPullUp = swapExercise([bench([set(60, 8), set(60, 8, false)])], 0, EXERCISES_MAP[PULLUP], 'new')[1];
    expect([toPullUp.isBodyweight, toPullUp.sets[0].isBodyweight, toPullUp.sets[0].weightKg]).toEqual([true, true, 0]);
    const toBench = swapExercise([ex(PULLUP, [bw(0, 8), bw(10, 0, false)])], 0, EXERCISES_MAP[BENCH], 'new')[1];
    expect([toBench.isBodyweight, toBench.sets[0].isBodyweight]).toEqual([false, false]);
  });
  it('F5 swapped twice, and with damaged sets: no set done is ever lost and ids stay unique', () => {
    let list = swapExercise(frozen([bench([set(60, 8), set(0, 0, false), set(0, 0, false)])]), 0, to, 'n1');
    list = list.map(e => (e.id === 'n1' ? { ...e, sets: e.sets.map((x, i) => (i ? x : { ...x, weightKg: 20, reps: 10, completed: true })) } : e));
    list = swapExercise(frozen(list), 1, EXERCISES_MAP[SQUAT], 'n2');
    expect(list.map(e => [e.exerciseId, e.sets.filter(x => x.completed).length, e.sets.length])).toEqual([[BENCH, 1, 1], [INCLINE, 1, 1], [SQUAT, 0, 1]]);
    const ids = list.flatMap(e => [e.id, ...e.sets.map(x => x.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const sets of [undefined, null, [], [null], 3]) expect(() => swapExercise([ex(BENCH, sets)], 0, to, 'n'), JSON.stringify(sets)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F6 targets', () => {
  it('F6a, F6b routines, plans and goals carry their range into the workout', () => {
    const legs = WORKOUT_TEMPLATES.find(t => t.exercises.some(e => e.exerciseId === SQUAT))!;
    const started = exercisesFromPlan(frozen(legs.exercises) as any);
    expect(started.map(e => e.target)).toEqual(legs.exercises.map(e => ({ repMin: e.repMin, repMax: e.repMax })));
    expect(targetText(started[0].target!)).toBe('5 to 6 reps');
    const plan = generateRecommendedWorkoutSession(buildTrainingRadar([], EXERCISES_MAP));
    for (const [goal, text] of [['strength', '3 to 6 reps'], ['endurance', '12 to 20 reps']] as const) {
      const out = exercisesFromPlan(applyTrainingGoal(plan, goal).exercises as any);
      expect(out.length).toBeGreaterThan(0);
      expect(new Set(out.map(e => targetText(e.target!)))).toEqual(new Set([text]));
    }
  });
  it('F6a the sets start empty, as before', () => {
    const out = exercisesFromPlan([
      { exerciseId: BENCH, exerciseName: 'Bench', targetSets: 4, sets: 2, restSeconds: 150, repMin: 5, repMax: 6, suggestedWeightKg: 60 },
      { exerciseId: PULLUP, exerciseName: 'Pull-Ups', sets: 2, repMin: 8, repMax: 10 },
      { exerciseId: SQUAT, exerciseName: 'Squat' }
    ]);
    expect(out.map(e => e.sets.length)).toEqual([4, 2, 3]);
    expect(out.map(e => e.isBodyweight)).toEqual([false, true, false]);
    expect(out[0].targetRestSeconds).toBe(150);
    for (const e of out) e.sets.forEach((x, i) => expect(x).toMatchObject({ setNumber: i + 1, type: 'normal', weightKg: 0, reps: 0, completed: false, isBodyweight: e.isBodyweight }));
    const ids = out.flatMap(e => [e.id, ...e.sets.map(x => x.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(out[2]).not.toHaveProperty('target');
  });
  it('F6c a suggested weight is shown, and then there is no "Aim for"', () => {
    const target = makeTarget({ repMin: 6, repMax: 8, suggestedWeightKg: 60 })!;
    expect(targetText(target)).toBe('6 to 8 reps, 60 kg');
    expect(aimFor({ done: [set(50, 8)], equipment: 'barbell', isBW: false, target })).toBeNull();
    for (const w of [undefined, null, 0, -5, 'x', NaN, Infinity]) expect(makeTarget({ repMin: 6, repMax: 8, suggestedWeightKg: w }), String(w)).toEqual({ repMin: 6, repMax: 8 });
  });
  it('F6d odd values', () => {
    const text = (repMin: any, repMax: any) => { const t = makeTarget({ repMin, repMax }); return t && targetText(t); };
    expect(text(8, 8)).toBe('8 reps');
    expect(text(1, 1)).toBe('1 rep');
    expect(text(20, 12)).toBe('12 to 20 reps');
    expect(text('5', '6')).toBe('5 to 6 reps');
    const bad: any[] = [undefined, null, 0, -3, 'many', '', NaN, Infinity, {}, []];
    for (const b of bad) {
      expect(text(b, 8), `${String(b)}, 8`).toBeUndefined();
      expect(text(8, b), `8, ${String(b)}`).toBeUndefined();
      const [started] = exercisesFromPlan([{ exerciseId: BENCH, exerciseName: 'Bench', sets: 3, repMin: b, repMax: b, suggestedWeightKg: b }]);
      expect(started.sets).toHaveLength(3);
      expect(started).not.toHaveProperty('target');
    }
  });
  it('F6g the finished record has no field that the last version did not save', () => {
    const template = WORKOUT_TEMPLATES.find(t => t.exercises.some(e => e.exerciseId === SQUAT))!;
    const plan = [{ exerciseId: BENCH, exerciseName: 'Bench', sets: 2, restSeconds: 90, repMin: 6, repMax: 8, suggestedWeightKg: 60, coachingNote: 'x', rir: 2 }];
    for (const items of [template.exercises, plan] as any[]) {
      const running = exercisesFromPlan(items).map(e => ({ ...e, sets: e.sets.map(x => ({ ...x, weightKg: 60, reps: 5, completed: true, completedAt: NOW.toISOString() })) }));
      const swapped = swapExercise(running, 0, EXERCISES_MAP[INCLINE], 'new');
      const { exercises, summary } = finishExercises(frozen(swapped), [wo('w0', daysAgo(5), [ex(BENCH, [set(50, 5)])])]);
      const saved = serializeWorkout('uid', { id: 'workout_1', userId: 'uid', name: 'Legs', startedAt: NOW.toISOString(), completedAt: NOW.toISOString(), durationSeconds: finishedSeconds(5), notes: 'n', totalVolumeKg: summary.volumeKg, totalSets: summary.setsDone, musclesTrained: summary.muscles, exercises, prCount: summary.records.length });
      const keys = (list: any[]) => new Set(list.flatMap(o => Object.keys(o)));
      const allowed = ['id', 'exerciseId', 'exerciseName', 'targetRestSeconds', 'isBodyweight', 'sets'];
      expect([...keys(saved.exercises)].filter(k => !allowed.includes(k))).toEqual([]);
      const allowedSet = ['id', 'setNumber', 'type', 'weightKg', 'reps', 'isBodyweight', 'completed', 'completedAt', 'isPR', 'prType'];
      expect([...keys(saved.exercises.flatMap((e: any) => e.sets))].filter(k => !allowedSet.includes(k))).toEqual([]);
      const allowedTop = ['id', 'userId', 'name', 'startedAt', 'completedAt', 'updatedAt', 'durationSeconds', 'notes', 'totalVolumeKg', 'totalSets', 'musclesTrained', 'exercises', 'prCount'];
      expect(Object.keys(saved).filter(k => !allowedTop.includes(k))).toEqual([]);
      expect(JSON.stringify(saved)).not.toMatch(/target"|repMin|repMax|suggestedWeight/);
      expect(isGenuineWorkout(saved as any)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F7 aim for', () => {
  const rows: Array<[equipment: string, last: any[], range: [number, number] | null, aim: string | null]> = [
    ['barbell', [[60, 10], [60, 10], [60, 10]], null, '62.5 kg × 8'],
    ['barbell', [[60, 10], [60, 9], [60, 8]], null, '60 kg × 10'],
    ['barbell', [[60, 8], [60, 8], [60, 8]], null, '60 kg × 9'],
    ['barbell', [[60, 7], [60, 7], [60, 7]], null, null],
    ['barbell', [[98.5, 10], [98.5, 10]], null, '100 kg × 8'],
    ['barbell', [[100, 10], [100, 10], [95, 10]], null, '102.5 kg × 8'],
    ['barbell', [[100, 6], [100, 6], [90, 6]], [5, 6], '102.5 kg × 5'],
    ['barbell', [[100, 5], [100, 5]], [5, 6], '100 kg × 6'],
    ['barbell', [[100, 5], [90, 8], [80, 10]], null, null],
    ['barbell', [[100, 10, 'warmup'], [60, 8], [60, 8]], null, '60 kg × 9'],
    ['barbell', [[60, 10], [60, 10], [70, 10, 'undone']], null, '62.5 kg × 8'],
    ['dumbbell', [[8, 15], [8, 15]], [12, 15], '9 kg × 12'],
    ['dumbbell', [[22, 10], [22, 10]], null, '24 kg × 8'],
    ['dumbbell', [[22.5, 10], [22.5, 10]], null, '25 kg × 8'],
    ['machine', [[35, 15], [35, 15]], [12, 15], '37.5 kg × 12'],
    ['cable', [[50, 10], [50, 10]], null, '55 kg × 8'],
    ['bodyweight', [[0, 8], [0, 7], [0, 6]], null, 'BW × 9'],
    ['bodyweight', [[0, 12], [0, 12]], [8, 10], 'BW × 13'],
    ['bodyweight', [[10, 10], [10, 10]], null, 'BW+12.5 kg × 8']
  ];
  const aim = (equipment: string | undefined, last: any[], range: [number, number] | null) => {
    const isBW = equipment === 'bodyweight';
    const all = last.map(([w, r, kind]) => set(w, r, kind !== 'undone', { type: kind === 'warmup' ? 'warmup' : 'normal', isBodyweight: isBW }));
    // through F3, as the screen does it
    const done = lastPerformance(BENCH, 'x', [wo('w', daysAgo(2), [ex(BENCH, all)])])?.done || [];
    const target: ExerciseTarget | undefined = range ? { repMin: range[0], repMax: range[1] } : undefined;
    const got = aimFor(frozen({ done, equipment, isBW, target }));
    return got && aimText(got);
  };
  it.each(rows)('F7a %s, %j, range %j: %s', (equipment, last, range, wanted) => {
    expect(aim(equipment, last, range)).toBe(wanted);
  });
  it('F7a undone and warm-up sets do not count, even when passed in directly', () => {
    const done = [set(100, 10, true, { type: 'warmup' }), set(90, 10, false), set(60, 8), set(60, 0)];
    expect(aimText(aimFor({ done, equipment: 'barbell', isBW: false })!)).toBe('60 kg × 9');
  });
  it('F7 rule 5 nothing to go on', () => {
    expect(aim('barbell', [], null)).toBeNull();
    expect(aim('barbell', [[40, 10, 'warmup']], null)).toBeNull();
    expect(aim('barbell', [[60, 12], [60, 9]], null), 'the coordinator accepted: 12 is outside 8 to 10').toBeNull();
    expect(aim('barbell', [[0, 10]], null), 'a weighted lift logged at 0 kg').toBeNull();
    expect(aim('barbell', [[60, 15], [60, 12]], null)).toBe('62.5 kg × 8');
  });
  it('F7 rule 6 steps', () => {
    const steps: Array<[string | undefined, number, number, boolean?]> = [
      ['barbell', 60, 62.5], ['smith_machine', 61, 62.5], [undefined, 100, 102.5], ['kettlebell', 16, 17.5],
      ['dumbbell', 7, 8], ['dumbbell', 7.5, 8], ['dumbbell', 9, 10], ['dumbbell', 9.5, 10], ['dumbbell', 10, 12.5], ['dumbbell', 11, 12], ['dumbbell', 12, 14], ['dumbbell', 12.5, 15], ['dumbbell', 14, 16], ['dumbbell', 20, 22.5], ['dumbbell', 23, 24], ['dumbbell', 30, 32.5],
      ['machine', 37.5, 40], ['machine', 40, 45], ['cable', 42.5, 45], ['cable', 12, 12.5],
      ['bodyweight', 10, 12.5, true], ['machine', 45, 47.5, true]
    ];
    for (const [equipment, from, to, isBW = false] of steps) expect(nextWeightUp(from, equipment, isBW), `${equipment} ${from}`).toBe(to);
  });
  it('F7 rule 6 never below, or the same as, the top weight, and never a long fraction', () => {
    for (const equipment of ['barbell', 'smith_machine', 'dumbbell', 'machine', 'cable', 'kettlebell', undefined]) {
      for (let w = 0.1; w < 260; w = Math.round((w + 0.1) * 10) / 10) {
        const up = nextWeightUp(w, equipment, false);
        if (!(up > w && up - w <= 5 && Number.isInteger(up * 2))) throw new Error(`${equipment} ${w} gives ${up}`);
      }
    }
  });
  it('F7 rule 7 weight is never suggested for a plain bodyweight set; text numbers do not join up', () => {
    for (const reps of [1, 10, 30]) expect(aim('bodyweight', [[0, reps]], null)).toBe(`BW × ${reps + 1}`);
    expect(aimText(aimFor({ done: [set('60', '8')], equipment: 'barbell', isBW: false })!)).toBe('60 kg × 9');
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F9 what the finish window shows is what is saved', () => {
  const previous = () => frozen([wo('w0', daysAgo(5), [ex(BENCH, [set(60, 5)])])]);
  it('F9a, F9b two done, one not, one record', () => {
    const list = frozen([ex(BENCH, [set(62.5, 5), set(60, 5), set(0, 0, false)], { target: { repMin: 5, repMax: 6 } })]);
    const { exercises, summary } = finishExercises(list, previous());
    expect(summary).toMatchObject({ setsDone: 2, warmupsDone: 0, setsNotDone: 1, volumeKg: 613 });
    expect(summary.records).toEqual([{ exerciseName: EXERCISES_MAP[BENCH].name, text: '62.5 kg × 5' }]);
    expect(exercises[0].sets.map(x => [x.completed, Boolean(x.isPR)])).toEqual([[true, true], [true, false], [false, false]]);
    expect(exercises[0]).not.toHaveProperty('target');
    expect(new Set(summary.muscleNames).size).toBe(summary.muscleNames.length);
    expect(new Set(summary.muscleNames)).toEqual(new Set(EXERCISES_MAP[BENCH].muscles.map(m => getMuscleBroName(m.muscleId))));
    expect(new Set(summary.muscles)).toEqual(new Set(EXERCISES_MAP[BENCH].muscles.map(m => m.muscleId)));
  });
  it('F9c all done, no record', () => {
    const { summary } = finishExercises([ex(BENCH, [set(60, 5)])], previous());
    expect(summary).toMatchObject({ setsNotDone: 0, records: [] });
    expect(finishExercises([ex(BENCH, [set(200, 5)])], []).summary.records, 'the first time is a start, not a record').toEqual([]);
  });
  it('F9d warm-ups', () => {
    const { summary } = finishExercises([ex(BENCH, [set(40, 10, true, { type: 'warmup' }), set(40, 10, false, { type: 'warmup' })])], []);
    expect(summary).toMatchObject({ setsDone: 0, warmupsDone: 1, setsNotDone: 1, volumeKg: 0, muscles: [], muscleNames: [] });
  });
  it('F9a muscles of undone exercises are left out, and shared ones are listed once', () => {
    const { summary } = finishExercises([ex(BENCH, [set(60, 5)]), ex(INCLINE, [set(20, 5)]), ex(SQUAT, [set(100, 5, false)])], []);
    expect(new Set(summary.muscleNames).size).toBe(summary.muscleNames.length);
    expect(summary.muscles).not.toContain('quadriceps');
  });
  it('F9a the words for bodyweight records', () => {
    const before = [wo('w0', daysAgo(5), [ex(PULLUP, [bw(0, 8)])])];
    expect(finishExercises([ex(PULLUP, [bw(0, 12)])], before).summary.records.map(r => r.text)).toEqual(['BW × 12']);
  });
  it('F9b duration: at least a minute, never not-a-number', () => {
    expect([0, 59, 60, 61, 3599].map(finishedSeconds)).toEqual([60, 60, 60, 61, 3599]);
    for (const x of [NaN, Infinity, -5]) expect(finishedSeconds(x)).toBe(60);
  });
  it('F2, F9 damaged and empty workouts do not throw', () => {
    expect(finishExercises([], []).summary).toMatchObject({ setsDone: 0, warmupsDone: 0, setsNotDone: 0, volumeKg: 0, records: [] });
    for (const sets of [undefined, null, [null], 3]) expect(() => finishExercises([ex(BENCH, sets)], [wo('x', 'nonsense', null)]), JSON.stringify(sets)).not.toThrow();
  });
  it('R2, F9 a set done with 0 reps from the last version still counts as done', () => {
    expect(finishExercises([ex(BENCH, [set(60, 0), set(0, 0, false)])], []).summary).toMatchObject({ setsDone: 1, setsNotDone: 1, volumeKg: 0 });
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F11 undo', () => {
  const make = () => ['a', 'b', 'c', 'd'].map(id => ex(BENCH, [set(60, 8), set(60, 6, false)], { id, targetRestSeconds: 120, target: { repMin: 5, repMax: 6 } }));
  const ids = (l: WorkoutExercise[]) => l.map(e => e.id).join('');
  it('F11a back in its place, exactly as it was', () => {
    for (let i = 0; i < 4; i++) {
      const list = frozen(make());
      const { exercises, removed } = removeExercise(list, i);
      expect(exercises).toHaveLength(3);
      expect(restoreIndex(exercises, removed)).toBe(i);
      expect(undoRemove(exercises, removed)).toEqual(list);
    }
  });
  it('F11b edits made in between stay', () => {
    const { exercises, removed } = removeExercise(frozen(make()), 1);
    const edited = exercises.map(e => (e.id === 'c' ? { ...e, sets: [...e.sets, set(70, 5)] } : e));
    const back = undoRemove(frozen(edited), removed);
    expect(ids(back)).toBe('abcd');
    expect(back[2].sets).toHaveLength(3);
  });
  it('F11 undo after others were added, removed or swapped', () => {
    const { exercises, removed } = removeExercise(frozen(make()), 2);
    expect(ids(undoRemove([...exercises, ex(SQUAT, [], { id: 'n' })], removed))).toBe('abcdn');
    expect(ids(undoRemove(exercises.filter(e => e.id !== 'b'), removed))).toBe('acd');
    expect(ids(undoRemove([], removed))).toBe('c');
    const swapped = swapExercise(exercises, 1, EXERCISES_MAP[INCLINE], 'n'); // b had a done set, so its new exercise is under it
    expect(ids(undoRemove(swapped, removed)).replace('n', '')).toBe('abcd');
  });
  it('F11 any number removed, undone in any order: the first order comes back', () => {
    const orders = (list: number[]): number[][] => (list.length < 2 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map(o => [x, ...o])));
    const start = frozen(make());
    for (const removals of [[0, 1], [1, 1], [2, 1], [1, 0], [0, 0], [3, 0], [1, 1, 1], [2, 1, 0], [0, 1, 1], [0, 0, 0]]) {
      let list = start as WorkoutExercise[];
      const pending: RemovedExercise[] = [];
      for (const i of removals) {
        const r = removeExercise(list, i, pending);
        list = r.exercises;
        pending.push(r.removed);
      }
      for (const order of orders(pending.map((_, i) => i))) {
        const back = order.reduce((l, k) => undoRemove(l, pending[k]), list);
        expect(ids(back), `removed ${removals}, undone ${order}`).toBe('abcd');
      }
    }
  });
  it('F11 a double tap on Undo does not make two', () => {
    const { exercises, removed } = removeExercise(make(), 1);
    const once = undoRemove(exercises, removed);
    expect(ids(undoRemove(once, removed))).toBe('abcd');
  });
});

// ---------------------------------------------------------------------------
describe('TI-3 F14 coach requests', () => {
  const form = Object.freeze({ focus: 'Upper Body Hypertrophy', durationMinutes: 50, equipment: 'Standard Gym' });
  const ask = (text: string) => workoutRequest(text, form);
  const G = 'Standard Gym', D = 'Dumbbells Only', H = 'Home & Bodyweight', U = 'Upper Body Hypertrophy';
  const rows: Array<[string, RegExp, number, string]> = [
    // the ticket's five
    ['Generate a 30 minute leg workout', /^legs?$/i, 30, G],
    ['Generate a chest and triceps workout, 1 hour', /^chest and triceps$/i, 60, G],
    ['Generate a back workout with dumbbells only', /^back$/i, 50, D],
    ['Generate a 20 min full body workout at home', /^full body$/i, 20, H],
    ['Generate a workout for me', new RegExp(`^${U}$`), 50, G],
    // buttons the app itself offers
    ['Generate a workout for today', new RegExp(`^${U}$`), 50, G],
    // focus
    ['generate BACK, BICEPS and core', /^back, biceps and core$/i, 50, G],
    ['Generate a lower back workout', /^lower back$/i, 50, G],
    ["I'm back at the gym, generate a workout", new RegExp(`^${U}$`), 50, G],
    ['Generate a workout with no legs', new RegExp(`^${U}$`), 50, G],
    ['Generate a chest workout without arms', /^chest$/i, 50, G],
    ['My shoulders are sore, generate a leg workout', /^legs?$/i, 50, G],
    ['Generate a workout with push-ups', new RegExp(`^${U}$`), 50, G],
    ['Generate a workout, I am at a charming place', new RegExp(`^${U}$`), 50, G],
    // minutes
    ['Generate a 45 mins push workout', /^push$/i, 45, G],
    ['Generate a 1.5 hours leg workout', /^legs?$/i, 90, G],
    ['Generate a leg workout of 1 h 15 min', /^legs?$/i, 75, G],
    ['Generate half an hour of legs', /^legs?$/i, 30, G],
    ['Generate a leg workout, an hour and a half', /^legs?$/i, 90, G],
    ['Generate a leg workout with 3 minutes rest', /^legs?$/i, 50, G],
    ['Generate a leg workout with 10 min cardio', /^legs?$/i, 50, G],
    ['Generate a 500 minute leg workout', /^legs?$/i, 50, G],
    ['Generate a 5 minute leg workout', /^legs?$/i, 50, G],
    // equipment
    ['Generate a leg workout with a barbell and dumbbells', /^legs?$/i, 50, G],
    ['Generate a leg workout with no equipment', /^legs?$/i, 50, H],
    ['Generate a bodyweight leg workout', /^legs?$/i, 50, H]
  ];
  it.each(rows)('F14a "%s"', (text, focus, durationMinutes, equipment) => {
    const got = ask(text)!;
    expect(got.focus).toMatch(focus);
    expect(got).toMatchObject({ durationMinutes, equipment });
  });
  it('F14 equipment that is ruled out, or a home gym, leaves the form\'s choice', () => {
    for (const equipment of [G, D, H]) for (const text of ['Generate a leg workout, no machines', 'Generate a leg workout for my home gym']) {
      expect(workoutRequest(text, { ...form, equipment })!.equipment, `${text} / ${equipment}`).toBe(equipment);
    }
  });
  it('F14b the form is never changed; F14c other messages are for the chat', () => {
    for (const text of ['What should I train today?', 'How was my last workout?', 'Did I hit any PRs recently?', 'Is my chest recovered after 30 minutes?', '', 'legs']) expect(ask(text), text).toBeNull();
    for (const text of ['please CREATE WORKOUT', 'Workout for today']) expect(ask(text), text).toMatchObject(form);
  });
  it('F14 long and strange messages answer quickly', () => {
    const t = performance.now();
    for (const text of ['generate ' + 'no '.repeat(20_000), 'generate ' + '1'.repeat(20_000) + ' min', 'generate ' + 'back and '.repeat(5_000), 'generate \u0000 💪 <b>']) expect(ask(text)).not.toBeNull();
    expect(performance.now() - t).toBeLessThan(2000);
  });
});
