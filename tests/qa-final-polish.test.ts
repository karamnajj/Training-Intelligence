/**
 * TI-4: checks written from the ticket's acceptance criteria, not from the code. Modules are loaded
 * inside each test, so a helper that is missing fails its own test and not the whole file.
 */
import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const load = (file: string): Promise<any> => import(/* @vite-ignore */ path.resolve('src', file));
const set = (n: number, weightKg: number, reps: number, completed = true, extra: object = {}): any =>
  ({ id: `s${n}`, setNumber: n, type: 'normal', weightKg, reps, isBodyweight: false, completed, ...extra });
const ex = (id: string, exerciseId: string, sets: any): any => ({ id, exerciseId, exerciseName: exerciseId, sets });
const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
const workout = (id: string, when: string, exercises: any[], extra: object = {}): any =>
  ({ id, userId: 'u', name: 'Push', startedAt: when, completedAt: when, durationSeconds: 3600, totalVolumeKg: 1000, totalSets: 3, musclesTrained: [], exercises, ...extra });
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(path.join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [path.join(dir, f.name)] : []));
/** Lines of code without comments: what a rule about the source applies to */
const code = (file: string) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, ''));
const frozen = <T,>(v: T): T => {
  if (v && typeof v === 'object') { Object.values(v).forEach(frozen); Object.freeze(v); }
  return v;
};

describe('TI-4 F16 one 1RM', () => {
  it('100 kg × 5 is 116.7 kg by the shared formula and in a new record', async () => {
    const { calculateEstimated1RM } = await load('lib/muscleMath.ts');
    const { computePersonalRecords } = await load('lib/personalRecords.ts');
    expect(calculateEstimated1RM(100, 5)).toBe(116.7);
    expect(computePersonalRecords([workout('w', daysAgo(1), [ex('e', 'barbell_bench_press', [set(1, 100, 5)])])])[0].estimated1RMKg).toBe(116.7);
  });
  it('the coach\'s note says 116.7 kg for that lift, with and without a stored record', async () => {
    const m = await load('lib/muscleMath.ts');
    const { EXERCISES_MAP } = await load('lib/exerciseDatabase.ts');
    const { computePersonalRecords } = await load('lib/personalRecords.ts');
    // The note has several wordings, picked by the day, so a week of days is read
    vi.useFakeTimers();
    try {
      const texts: string[] = [];
      for (let day = 0; day < 8; day++) {
        vi.setSystemTime(new Date(2027, 0, 10 + day, 12));
        const list = [
          workout('new', daysAgo(0.05), [ex('e', 'barbell_bench_press', [set(1, 100, 5, true, { isPR: true, prType: 'weight' })])], { prCount: 1 }),
          workout('old', daysAgo(6), [ex('e', 'barbell_bench_press', [set(1, 90, 5)])])
        ];
        for (const records of [computePersonalRecords(list), []]) {
          texts.push(JSON.stringify(m.generateCoachInsight(m.buildTrainingRadar(list, EXERCISES_MAP), m.calculateMuscleExposures(list, EXERCISES_MAP), list, records)));
        }
      }
      expect(texts.filter(t => t.includes('116.7')).length).toBeGreaterThan(0);
      expect(texts.filter(t => /1RM/.test(t) && !t.includes('116.7'))).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
  it('no other 1RM formula is left in src or server.ts', () => {
    const other = [...files('src'), 'server.ts'].flatMap(f => code(f).flatMap((l, i) => (/1\.0278|0\.0278|\b37 ?-|\b36 ?\/|0\.0333|\/ ?30\)/.test(l) ? [`${f}:${i + 1} ${l.trim()}`] : [])));
    expect(other).toHaveLength(1);
    expect(other[0]).toContain('muscleMath.ts');
  });
  it('every demo record holds the 1RM of its own set', async () => {
    const seed = await load('lib/seedData.ts');
    const { calculateEstimated1RM } = await load('lib/muscleMath.ts');
    for (const r of [...seed.getGuestShowcasePersonalRecords(), ...seed.SEED_PERSONAL_RECORDS]) {
      expect(`${r.exerciseName} ${r.estimated1RMKg}`).toBe(`${r.exerciseName} ${calculateEstimated1RM(r.maxWeightKg, r.maxReps)}`);
    }
  });
});

describe('TI-4 F20 totals', () => {
  it('F20a every demo workout stores what its done sets add up to', async () => {
    const seed = await load('lib/seedData.ts');
    const all = [...seed.getSeedWorkouts(), ...seed.getGuestShowcaseWorkouts()];
    expect(all.length).toBeGreaterThanOrEqual(7);
    const wrong = all.flatMap((w: any) => {
      const sets = w.exercises.flatMap((e: any) => e.sets).filter((s: any) => s.completed && s.type !== 'warmup');
      const kg = sets.reduce((sum: number, s: any) => sum + s.weightKg * s.reps, 0);
      return Math.abs(kg - w.totalVolumeKg) > 0.5 || sets.length !== w.totalSets ? [`${w.name}: stored ${w.totalSets} sets ${w.totalVolumeKg} kg, sets give ${sets.length} and ${kg}`] : [];
    });
    expect(wrong).toEqual([]);
  });
  it('F20b exerciseVolumeKg: done sets without warm-ups, in every old shape, input untouched', async () => {
    const { exerciseVolumeKg } = await load('lib/workoutCounts.ts');
    const sets = [set(1, 40, 10, true, { type: 'warmup' }), set(2, 60, 8), set(3, 60, 8, false)];
    expect(exerciseVolumeKg(frozen(ex('e', 'x', sets)))).toBe(480);
    expect(exerciseVolumeKg(ex('e', 'x', { 0: sets[0], 1: null, 2: sets[1] }))).toBe(480);
    expect(exerciseVolumeKg(ex('e', 'x', [{ weightKg: 50, reps: 5 }]))).toBe(250);
    expect(exerciseVolumeKg({ ...ex('e', 'x', 3), weightKg: 50, reps: 10 })).toBe(1500);
    expect(exerciseVolumeKg({ ...ex('e', 'x', '3'), weightKg: 50, reps: 10 })).toBe(1500);
    for (const odd of [null, undefined, 5, {}, ex('e', 'x', 'three'), ex('e', 'x', null), ex('e', 'x', [null, 7, { weightKg: 'x', reps: 5 }])]) expect(exerciseVolumeKg(odd)).toBe(0);
  });
  it('F20b agrees with the total the finish window saves', async () => {
    const { exerciseVolumeKg } = await load('lib/workoutCounts.ts');
    const { finishExercises } = await load('components/workout/finishWorkout.ts');
    const list = [ex('a', 'barbell_bench_press', [set(1, 40, 10, true, { type: 'warmup' }), set(2, 62.5, 8), set(3, 62.5, 7, false)]), ex('b', 'pull_ups', [set(1, 10, 6), set(2, 0, 9)])];
    expect(Math.round(list.reduce((sum, e) => sum + exerciseVolumeKg(e), 0))).toBe(finishExercises(list, []).summary.volumeKg);
  });
});

describe('TI-4 F12 undo of a removed set', () => {
  const list = () => frozen([
    ex('a', 'squat', [set(1, 100, 5)]),
    ex('b', 'bench', [set(1, 40, 10, true, { type: 'warmup' }), set(2, 60, 6, true, { completedAt: 'x', isPR: true }), set(3, 60, 5, false)])
  ]);
  it('F12a it comes back second with everything it held, and the numbers are 1, 2, 3', async () => {
    const { removeSet, undoRemoveSet } = await load('components/workout/removeSets.ts');
    const { exercises, removed } = removeSet(list(), 1, 1);
    expect(exercises[1].sets.map((s: any) => [s.id, s.setNumber])).toEqual([['s1', 1], ['s3', 2]]);
    expect(exercises[0]).toEqual(list()[0]);
    expect(undoRemoveSet(exercises, removed)).toEqual(list());
  });
  it('F12b what was added or typed in between stays; twice gives one set', async () => {
    const { removeSet, undoRemoveSet } = await load('components/workout/removeSets.ts');
    const { exercises, removed } = removeSet(list(), 1, 1);
    const edited = exercises.map((e: any) => (e.id === 'b' ? { ...e, sets: [...e.sets.map((s: any) => (s.id === 's3' ? { ...s, reps: 9, completed: true } : s)), set(3, 70, 3, true, { id: 'new' })] } : e));
    const back = undoRemoveSet(edited, removed);
    expect(back[1].sets.map((s: any) => [s.id, s.setNumber, s.reps])).toEqual([['s1', 1, 10], ['s2', 2, 6], ['s3', 3, 9], ['new', 4, 3]]);
    expect(undoRemoveSet(back, removed)).toEqual(back);
  });
  it('F12b every order of removing two or three sets and undoing them gives the first list back', async () => {
    const { removeSet, undoRemoveSet } = await load('components/workout/removeSets.ts');
    const orders = (l: string[]): string[][] => (l.length < 2 ? [l] : l.flatMap((x, i) => orders([...l.slice(0, i), ...l.slice(i + 1)]).map(r => [x, ...r])));
    const four = [ex('b', 'bench', [1, 2, 3, 4].map(n => set(n, n * 10, n, n % 2 === 0)))];
    const wrong: string[] = [];
    for (const out of [['s1', 's2'], ['s2', 's3'], ['s1', 's4'], ['s1', 's2', 's3'], ['s2', 's3', 's4']].flatMap(orders)) {
      for (const back of orders(out)) {
        let now: any[] = frozen(four);
        const kept: any[] = [];
        for (const id of out) {
          const r = removeSet(now, 0, now[0].sets.findIndex((s: any) => s.id === id), kept);
          now = r.exercises;
          kept.push(r.removed);
        }
        const pending = [...kept];
        for (const id of back) now = undoRemoveSet(now, pending.splice(pending.findIndex(p => p.set.id === id), 1)[0]);
        if (JSON.stringify(now) !== JSON.stringify(four)) wrong.push(`${out} back ${back}: ${now[0]?.sets.map((s: any) => s.id)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
  it('the exercise is gone or swapped away: nothing changes, nothing throws', async () => {
    const { removeSet, undoRemoveSet } = await load('components/workout/removeSets.ts');
    const { exercises, removed } = removeSet(list(), 1, 1);
    expect(undoRemoveSet([exercises[0]], removed)).toEqual([exercises[0]]);
    expect(undoRemoveSet([], removed)).toEqual([]);
  });
  it('sets without an id and odd entries beside it do not lose the set', async () => {
    const { removeSet, undoRemoveSet } = await load('components/workout/removeSets.ts');
    const bare = [ex('b', 'bench', [{ weightKg: 1, reps: 1 }, { weightKg: 2, reps: 2 }, { weightKg: 3, reps: 3 }]), ex('c', 'x', 3), ex('d', 'x', null)];
    const { exercises, removed } = removeSet(frozen(bare), 0, 1);
    expect(exercises.slice(1)).toEqual(bare.slice(1));
    expect(undoRemoveSet(exercises, removed)[0].sets.map((s: any) => s.weightKg).sort()).toEqual([1, 2, 3]);
  });
});

describe('TI-4 F26 hints that carry down', () => {
  const last = (...l: Array<[number, number] | null>) => l.map(x => (x ? { weightKg: x[0], reps: x[1] } : undefined));
  const empty = (n: number, extra: object = {}) => set(n, 0, 0, false, extra);
  it('F26a 62.5 typed in set 1 of 60 × 8: hints 62.5 × 8 below, and Done saves that', async () => {
    const { hintFor, toggleDone, weightHint, repsHint } = await load('components/workout/setValues.ts');
    const sets = frozen([set(1, 62.5, 0, false), empty(2), empty(3)]);
    for (const i of [1, 2]) {
      const hint = hintFor(sets, i, last([60, 8], [60, 8], [60, 8]));
      expect([weightHint(false, hint), repsHint(hint)]).toEqual([62.5, 8]);
      expect(toggleDone(sets[i], false, hint)).toMatchObject({ completed: true, weightKg: 62.5, reps: 8 });
    }
  });
  it('F26b last time\'s own weights win until the user departs from them', async () => {
    const { hintFor, weightHint } = await load('components/workout/setValues.ts');
    const before = last([60, 8], [65, 6], [70, 4]);
    expect(weightHint(false, hintFor([set(1, 60, 8), empty(2), empty(3)], 1, before))).toBe(65);
    expect(weightHint(false, hintFor([set(1, 60, 8), empty(2), empty(3)], 2, before))).toBe(70);
  });
  it('F26b no history: 40 carries down, but Done without reps is still refused', async () => {
    const { hintFor, toggleDone, weightHint, repsHint } = await load('components/workout/setValues.ts');
    const hint = hintFor([set(1, 40, 0, false), empty(2)], 1, []);
    expect([weightHint(false, hint), repsHint(hint)]).toEqual([40, null]);
    expect(toggleDone(empty(2), false, hint)).toBeNull();
    expect(repsHint(hintFor([set(1, 40, 12), empty(2)], 1, []))).toBeNull();
  });
  it('F26b a warm-up never hints a working set, nor the other way round', async () => {
    const { hintFor, weightHint } = await load('components/workout/setValues.ts');
    expect(weightHint(false, hintFor([set(1, 20, 10, true, { type: 'warmup' }), empty(2)], 1, []))).toBeNull();
    expect(weightHint(false, hintFor([set(1, 80, 5), empty(2, { type: 'warmup' })], 1, []))).toBeNull();
  });
  it('F26b nothing typed: exactly last time\'s sets, as before', async () => {
    const { hintFor, weightHint, repsHint } = await load('components/workout/setValues.ts');
    const before = last([60, 8], null, [70, 4]);
    [0, 1, 2, 3].forEach(i => {
      const hint = hintFor([1, 2, 3, 4].map(n => empty(n)), i, before);
      expect([weightHint(false, hint), repsHint(hint)]).toEqual([before[i]?.weightKg ?? null, before[i]?.reps ?? null]);
    });
  });
});

describe('TI-4 F24 the rest of a minimised workout', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; }, clear: () => store.clear()
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  const T = 1_800_000_000_000;
  const session = (extra: object = {}): any => ({
    id: 'workout_1', userId: 'ann', name: 'Push', notes: '', startedAt: new Date(T).toISOString(), workoutDateTime: '2027-01-15T08:00', exercises: [ex('e', 'bench', [set(1, 60, 8)])],
    accumulatedSeconds: 0, lastResumedAt: T, isTimerRunning: true, restTimerSeconds: 120, restTimerTotal: 120, restEndTimestamp: T + 120000, isRestPaused: false, restPausedRemaining: null, updatedAt: T, ...extra
  });
  it('F24a time left, paused, over and no rest', async () => {
    const { restLeftSeconds } = await load('lib/activeWorkoutStorage.ts');
    expect(restLeftSeconds(session(), T)).toBe(120);
    expect(restLeftSeconds(session(), T + 30000)).toBe(90);
    expect(restLeftSeconds(session(), T + 120000)).toBe(0);
    expect(restLeftSeconds(session(), T + 999000)).toBe(0);
    expect(restLeftSeconds(session({ isRestPaused: true, restPausedRemaining: 45, restEndTimestamp: null }), T + 999000)).toBe(45);
    expect(restLeftSeconds(session({ restTimerSeconds: null, restEndTimestamp: null }), T)).toBeNull();
  });
  it('F24c one signal per rest, also after a reload; a new rest signals again', async () => {
    let m = await load('lib/activeWorkoutStorage.ts');
    expect(m.claimRestAlarm(session(), T + 1000)).toBe(false);
    expect(m.claimRestAlarm(session(), T + 120000)).toBe(true);
    expect(m.claimRestAlarm(session(), T + 120250)).toBe(false);
    vi.resetModules();
    m = await load('lib/activeWorkoutStorage.ts');
    expect(m.claimRestAlarm(session(), T + 121000)).toBe(false);
    expect(m.claimRestAlarm(session({ restEndTimestamp: T + 300000 }), T + 300000)).toBe(true);
  });
  it('F24c none for a paused or skipped rest', async () => {
    const { claimRestAlarm } = await load('lib/activeWorkoutStorage.ts');
    expect(claimRestAlarm(session({ isRestPaused: true, restPausedRemaining: 45, restEndTimestamp: null }), T + 999000)).toBe(false);
    expect(claimRestAlarm(session({ restTimerSeconds: null, restEndTimestamp: null }), T + 999000)).toBe(false);
  });
  it('F24c storage that refuses to write does not throw', async () => {
    const { claimRestAlarm } = await load('lib/activeWorkoutStorage.ts');
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => {}, key: () => null, length: 0 });
    expect(() => claimRestAlarm(session(), T + 120000)).not.toThrow();
  });
});

describe('TI-4 F21, F22 the coach\'s unanswered message and replies', () => {
  const msg = (sender: string, text: string, extra: object = {}) => ({ id: text, sender, timestamp: daysAgo(0), text, ...extra });
  it('F21 only a chat that ends in a message of the user is unanswered', async () => {
    const { unansweredText } = await load('components/ai/unanswered.ts');
    expect(unansweredText([msg('assistant', 'Hi'), msg('user', 'How was my last workout?')])).toBe('How was my last workout?');
    expect(unansweredText([msg('user', 'A'), msg('assistant', 'B')])).toBeNull();
    expect(unansweredText([])).toBeNull();
    // A failure an older version saved as an answer stays what it was
    expect(unansweredText([msg('user', 'A'), msg('assistant', "I couldn't reach the coach just now, so please try again in a moment.")])).toBeNull();
  });
  it('F22 the two old replies are gone, others stay in order', async () => {
    const { currentReplies } = await load('components/ai/unanswered.ts');
    const left = currentReplies(['Start this workout now', 'Adjust duration to 45 mins', 'Which muscles are neglected?']);
    expect(left).toContain('Which muscles are neglected?');
    expect(left.join()).not.toMatch(/Start this workout now|Adjust duration/);
    expect(currentReplies(['What should I train today?', 'Generate a workout for me'])).toEqual(['What should I train today?', 'Generate a workout for me']);
    expect(currentReplies(undefined)).toEqual([]);
  });
});

describe('TI-4 names and lists', () => {
  it('F37 only exercises with a done set name the workout', async () => {
    const { exercisesWithDoneSets } = await load('lib/workoutCounts.ts');
    const list = [ex('a', 'barbell_bench_press', [set(1, 60, 8)]), ex('b', 'barbell_back_squat', [set(1, 100, 5, false)]), ex('c', 'x', null)];
    expect(exercisesWithDoneSets(frozen(list)).map((e: any) => e.id)).toEqual(['a']);
  });
  it('F41 squats and leg curls target legs, not the chest; an unknown exercise adds none', async () => {
    const { targetMusclesOf } = await load('components/workout/exerciseTarget.ts');
    const { EXERCISES_MAP } = await load('lib/exerciseDatabase.ts');
    const curl = Object.keys(EXERCISES_MAP).find(id => /leg_curl/.test(id))!;
    const muscles = targetMusclesOf([{ exerciseId: 'barbell_back_squat' }, { exerciseId: curl }]);
    expect(muscles).toEqual(expect.arrayContaining(['quadriceps', 'hamstrings']));
    expect(muscles.join()).not.toMatch(/chest|pector|deltoid/);
    expect(new Set(muscles).size).toBe(muscles.length);
    expect(targetMusclesOf([{ exerciseId: 'made_up', exerciseName: 'Made up' }])).toEqual([]);
    expect(targetMusclesOf([{ exerciseId: 'made_up' }, { exerciseId: 'barbell_back_squat' }])).toEqual(targetMusclesOf([{ exerciseId: 'barbell_back_squat' }]));
  });
  it('F42 a repeat keeps the plain name and still counts as the same plan', async () => {
    const { repeatName, normalizePlanKey } = await load('lib/workoutRecommendation.ts');
    expect(repeatName('Push (Repeat) (Repeat)')).toBe('Push');
    expect(repeatName('Push')).toBe('Push');
    expect(repeatName('Push (heavy)')).toBe('Push (heavy)');
    expect(repeatName('(Repeat)').trim()).not.toBe('');
    expect(normalizePlanKey('Push (Repeat) (Repeat)')).toBe(normalizePlanKey('Push'));
  });
  it('F49 five goals with the ticket\'s words; the stored "recomp" is known', async () => {
    const { GOALS, goalLabel } = await load('lib/profileChoices.ts');
    expect(GOALS.map((g: any) => g[1])).toEqual(['Build muscle', 'Get stronger', 'Endurance', 'Lose fat and keep muscle', 'General health']);
    for (const stored of ['recomp', 'recomposition']) expect(goalLabel(stored)).toBe('Lose fat and keep muscle');
    expect(goalLabel('general_fitness')).toBe('General health');
    for (const odd of [undefined, '', 'something']) expect(typeof goalLabel(odd)).toBe('string');
  });
  it('F51 1 to 7 days, and one day is "1 day a week"', async () => {
    const { TRAINING_DAYS, daysAWeek } = await load('lib/profileChoices.ts');
    expect([...TRAINING_DAYS]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([1, 2, 7].map(daysAWeek)).toEqual(['1 day a week', '2 days a week', '7 days a week']);
  });
  it('F51 the coach\'s note for 1 and 7 days', async () => {
    const m = await load('lib/muscleMath.ts');
    const { EXERCISES_MAP } = await load('lib/exerciseDatabase.ts');
    for (const [days, right] of [[1, '1 day a week'], [7, '7 days a week']] as const) {
      for (const list of [[], [workout('w', daysAgo(0.1), [ex('e', 'barbell_bench_press', [set(1, 60, 8)])])], [workout('w', daysAgo(2), [ex('e', 'barbell_bench_press', [set(1, 60, 8)])])]]) {
        const text = JSON.stringify(m.generateCoachInsight(m.buildTrainingRadar(list, EXERCISES_MAP), m.calculateMuscleExposures(list, EXERCISES_MAP), list, [], { name: 'Ann', trainingDaysPerWeek: days, primaryGoal: 'strength', experienceLevel: 'beginner' }));
        expect(text).not.toMatch(/\b1 days|\b1 workouts|-\d+ (?:left|more)|all 1 planned/);
        if (!list.length) expect(text).toContain(right);
      }
    }
  });
  it('N1 a weight has a space before kg; N2 rest in words; N3 "to" between reps', async () => {
    const f = await load('components/ui/format.ts');
    expect([35, 62.5].map(f.kg)).toEqual(['35 kg', '62.5 kg']);
    expect([30, 60, 90, 120, 150, 75, 180, 300].map(f.restText)).toEqual(['30 s', '1 min', '1 min 30 s', '2 min', '2 min 30 s', '1 min 15 s', '3 min', '5 min']);
    expect([...f.REST_CHOICES]).toEqual([30, 60, 90, 120, 150, 180, 300]);
    expect([f.repRange(8, 12), f.repRange(8, 8)]).toEqual(['8 to 12', '8']);
  });
  it('N1 no weight is written without the space, demo notes included', () => {
    // Text for the AI keeps its form (TI-3 F1c)
    const glued = files('src').filter(f => !/historyBrief/.test(f)).flatMap(f => code(f).flatMap((l, i) => (/(?:\}|\d)kg\b/.test(l) ? [`${f}:${i + 1} ${l.trim().slice(0, 90)}`] : [])));
    expect(glued).toEqual([]);
  });
});

describe('TI-4 F23 light or dark is remembered', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('no choice is null, a choice comes back, and blocked storage never throws', async () => {
    const theme = await load('lib/theme.ts');
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    expect(theme.COLOR_MODE_KEY).toBe('training_intel_color_mode');
    expect(theme.getSavedColorMode()).toBeNull();
    theme.saveColorMode('light');
    expect(theme.getSavedColorMode()).toBe('light');
    store.set(theme.COLOR_MODE_KEY, 'purple');
    expect(theme.getSavedColorMode()).toBeNull();
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(() => theme.saveColorMode('dark')).not.toThrow();
    expect(theme.getSavedColorMode()).toBeNull();
  });
});
