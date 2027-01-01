import * as storage from '../src/lib/activeWorkoutStorage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kg, REST_CHOICES, repRange, restText } from '../src/components/ui/format';
import { daysAWeek, GOALS, goalLabel, TRAINING_DAYS } from '../src/lib/profileChoices';
import { COLOR_MODE_KEY, getSavedColorMode, getSavedThemePalette, saveColorMode } from '../src/lib/theme';
import { claimRestAlarm, clearActiveWorkoutSession, restLeftSeconds, saveActiveWorkoutSession, getActiveWorkoutSession } from '../src/lib/activeWorkoutStorage';
import { exercisesWithDoneSets, exerciseVolumeKg, isSetDone, setsOf } from '../src/lib/workoutCounts';
import { targetMusclesOf } from '../src/components/workout/exerciseTarget';
import { hintFor, repsHint, toggleDone, weightHint } from '../src/components/workout/setValues';
import { canUndoRemoveSet, removeSet, undoRemoveSet } from '../src/components/workout/removeSets';
import { swapExercise } from '../src/components/workout/swapExercise';
import { finishExercises } from '../src/components/workout/finishWorkout';
import { exercisesToSave, isUntouched, openExercises } from '../src/components/history/storedSets';
import { currentReplies, MAKE_IT_45, unansweredText } from '../src/components/ai/unanswered';
import { planRequestFor } from '../src/components/ai/workoutRequest';
import { buildTrainingRadar, calculateEstimated1RM, calculateMuscleExposures, generateCoachInsight, stillRecovering } from '../src/lib/muscleMath';
import { computeAdaptiveRecommendation, normalizePlanKey, repeatName } from '../src/lib/workoutRecommendation';
import { EXERCISES_MAP } from '../src/lib/exerciseDatabase';
import * as seed from '../src/lib/seedData';

let store: Map<string, string>;
let blocked = false;
beforeEach(() => {
  store = new Map();
  blocked = false;
  const use = <T,>(f: () => T): T => {
    if (blocked) throw new Error('storage is blocked');
    return f();
  };
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => use(() => store.get(k) ?? null),
    setItem: (k: string, v: string) => use(() => void store.set(k, String(v))),
    removeItem: (k: string) => use(() => void store.delete(k))
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const set = (id: string, weightKg: number, reps: number, more = {}): any => ({ id, setNumber: 0, type: 'normal', weightKg, reps, completed: false, ...more });
const lift = (id: string, sets: any, exerciseId = 'barbell_bench_press'): any => ({ id, exerciseId, exerciseName: exerciseId, sets });
const deepFreeze = <T,>(value: T): T => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

describe('TI-4 words', () => {
  it('N1, N2, N3', () => {
    expect([kg(35), kg(62.5), kg(0.1 + 0.2)]).toEqual(['35 kg', '62.5 kg', '0.3 kg']);
    expect([...REST_CHOICES, 75, 45].map(restText)).toEqual(['30 s', '1 min', '1 min 30 s', '2 min', '2 min 30 s', '3 min', '5 min', '1 min 15 s', '45 s']);
    expect([repRange(8, 12), repRange(8, 8), repRange(20, 12)]).toEqual(['8 to 12', '8', '12 to 20']);
  });

  it('F49 and F51', () => {
    expect(GOALS.map(([id]) => goalLabel(id))).toEqual(['Build muscle', 'Get stronger', 'Endurance', 'Lose fat and keep muscle', 'General health']);
    expect(goalLabel('recomp')).toBe('Lose fat and keep muscle');
    expect([goalLabel(undefined), goalLabel('some_goal')]).toEqual(['Build muscle', 'Some goal']);
    expect(TRAINING_DAYS).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([1, 7].map(daysAWeek)).toEqual(['1 day a week', '7 days a week']);
  });

  it('F42 a repeated name is the plain name', () => {
    expect(['Push (Repeat) (Repeat)', 'Push (repeat) ', 'Push', '(Repeat)'].map(repeatName)).toEqual(['Push', 'Push', 'Push', '(Repeat)']);
    expect(normalizePlanKey('Push (Repeat) (Repeat)')).toBe(normalizePlanKey('Push'));
  });
});

describe('TI-4 F23 light or dark', () => {
  it('is remembered, and null without a choice or with a value that makes no sense', () => {
    expect(getSavedColorMode()).toBeNull();
    saveColorMode('light');
    expect(getSavedColorMode()).toBe('light');
    store.set(COLOR_MODE_KEY, 'purple');
    expect(getSavedColorMode()).toBeNull();
  });

  it('F23b blocked storage throws nothing', () => {
    blocked = true;
    expect(() => saveColorMode('light')).not.toThrow();
    expect([getSavedColorMode(), getSavedThemePalette()]).toEqual([null, 'default']);
  });
});

describe('TI-4 F24 rest', () => {
  const now = Date.now() + 60_000;
  const session = (extra: object): any => ({
    id: 'w1', userId: 'ann', restTimerSeconds: 90, restTimerTotal: 90, restEndTimestamp: now, isRestPaused: false, restPausedRemaining: null, ...extra
  });

  it('F24a time left, running, paused, over and none', () => {
    expect(restLeftSeconds(session({}), now - 1500)).toBe(2);
    expect(restLeftSeconds(session({}), now + 9000)).toBe(0);
    // While paused the old end time is still there
    expect(restLeftSeconds(session({ isRestPaused: true, restPausedRemaining: 40 }), now + 9000)).toBe(40);
    expect(restLeftSeconds(session({ restEndTimestamp: null, restTimerSeconds: null }), now)).toBeNull();
    expect(restLeftSeconds({} as any, now)).toBeNull();
  });

  it('F24b, F24c one signal per rest, also after a reload', async () => {
    const rest = session({ id: 'once' });
    expect(claimRestAlarm(rest, now - 1)).toBe(false);
    expect([1, 2, 3].map(n => claimRestAlarm(rest, now + n))).toEqual([true, false, false]);
    // A reload: nothing in memory, only what was stored
    vi.resetModules();
    const reloaded = await import('../src/lib/activeWorkoutStorage');
    expect(reloaded.claimRestAlarm(rest, now + 5)).toBe(false);
    expect(reloaded.claimRestAlarm({ ...rest, restEndTimestamp: now + 30_000 }, now + 30_000)).toBe(true);
  });

  it('F24c none for a paused, skipped or old rest', () => {
    expect(claimRestAlarm(session({ id: 'p', isRestPaused: true, restPausedRemaining: 5 }), now + 1)).toBe(false);
    expect(claimRestAlarm(session({ id: 's', restEndTimestamp: null }), now + 1)).toBe(false);
    // Over before this page was opened
    expect(claimRestAlarm(session({ id: 'o', restEndTimestamp: Date.now() - 3_600_000 }), now)).toBe(false);
  });

  it('F24c one signal with blocked storage, and one account does not use up another one\'s', () => {
    expect(claimRestAlarm(session({ id: 'a1' }), now + 1)).toBe(true);
    expect(claimRestAlarm(session({ id: 'b1', userId: 'ben' }), now + 1)).toBe(true);
    expect(claimRestAlarm(session({ id: 'a1' }), now + 2)).toBe(false);
    blocked = true;
    expect([1, 2].map(n => claimRestAlarm(session({ id: 'blocked' }), now + n))).toEqual([true, false]);
  });

  it('F28 the set that started a rest is kept, and a session without it opens', () => {
    const base = { exercises: [lift('e', [set('s', 60, 8)])], accumulatedSeconds: 0, lastResumedAt: null, isTimerRunning: false };
    saveActiveWorkoutSession(session({ ...base, restSetId: 's' }));
    expect(getActiveWorkoutSession('ann')?.restSetId).toBe('s');
    saveActiveWorkoutSession(session(base));
    expect(getActiveWorkoutSession('ann')).toMatchObject({ id: 'w1', restEndTimestamp: now });
    clearActiveWorkoutSession('ann');
    expect(getActiveWorkoutSession('ann')).toBeNull();
  });
});

describe('TI-4 R8 a workout in progress the browser refuses to store', () => {
  const running = (sets: number, extra = {}): any => ({ id: 'w', userId: 'ann', accumulatedSeconds: 0, isTimerRunning: false, exercises: [lift('e', Array.from({ length: sets }, (_, i) => set(`s${i}`, 60, 8)))], ...extra });
  const setsNow = () => getActiveWorkoutSession('ann')?.exercises[0].sets.length;

  it('keeps every set until the page is closed, for its owner only, and is gone once cleared', () => {
    saveActiveWorkoutSession(running(1));
    const works = localStorage.setItem;
    localStorage.setItem = () => { throw new Error('refused'); };
    saveActiveWorkoutSession(running(3));
    expect(setsNow()).toBe(3);
    expect(getActiveWorkoutSession('ben')).toBeNull();
    localStorage.setItem = works;
    saveActiveWorkoutSession(running(4));
    expect([setsNow(), JSON.parse([...store.values()][0]).exercises[0].sets.length]).toEqual([4, 4]);
    localStorage.setItem = () => { throw new Error('refused'); };
    saveActiveWorkoutSession(running(5));
    clearActiveWorkoutSession('ann', 'w');
    expect(getActiveWorkoutSession('ann')).toBeNull();
  });

  it('R8b counts as stored only while the newest copy of every workout really is', () => {
    expect(storage.allSessionsStored()).toBe(true);
    const works = localStorage.setItem;
    const refuse = () => { localStorage.setItem = () => { throw new Error('refused'); }; };
    refuse();
    saveActiveWorkoutSession(running(1)); // never stored at all
    expect(getActiveWorkoutSession('ann')).not.toBeNull();
    expect(storage.allSessionsStored()).toBe(false);
    localStorage.setItem = works;
    saveActiveWorkoutSession(running(1));
    expect(storage.allSessionsStored()).toBe(true);
    refuse();
    saveActiveWorkoutSession(running(2)); // an older copy is stored
    expect(storage.allSessionsStored()).toBe(false);
    const [key] = store.keys();
    store.set(key, JSON.stringify(running(6, { updatedAt: Date.now() + 1000 }))); // another tab stored a newer one
    expect(storage.allSessionsStored()).toBe(true);
    store.delete(key);
    expect(storage.allSessionsStored()).toBe(false);
    clearActiveWorkoutSession('ann', 'w');
    expect(storage.allSessionsStored()).toBe(true);
  });

  it('gives way to a newer copy stored by another tab', () => {
    saveActiveWorkoutSession(running(1));
    const [key] = store.keys();
    localStorage.setItem = () => { throw new Error('refused'); };
    saveActiveWorkoutSession(running(2));
    store.set(key, JSON.stringify(running(6, { updatedAt: Date.now() + 1000 })));
    expect(setsNow()).toBe(6);
  });
});

describe('TI-4 F12 undo a removed set', () => {
  const start = () => [lift('bench', [set('a', 50, 10), set('b', 60, 6, { completed: true, type: 'failure' }), set('c', 70, 4)]), lift('row', [set('r', 40, 8)])];
  const ids = (list: any[]) => list[0].sets.map((s: any) => s.id).join('');

  it('F12a comes back in place with its values, renumbered, without touching the input', () => {
    const before = deepFreeze(start());
    const { exercises, removed } = removeSet(before, 0, 1);
    expect(exercises[0].sets.map(s => [s.id, s.setNumber])).toEqual([['a', 1], ['c', 2]]);
    const back = undoRemoveSet(deepFreeze(exercises), deepFreeze(removed));
    expect(back[0].sets.map(s => [s.id, s.setNumber])).toEqual([['a', 1], ['b', 2], ['c', 3]]);
    expect(back[0].sets[1]).toMatchObject({ weightKg: 60, reps: 6, completed: true, type: 'failure' });
    expect(undoRemoveSet(back, removed)).toBe(back);
  });

  it('F12b what changed in between stays', () => {
    const { exercises, removed } = removeSet(start(), 0, 1);
    exercises[0] = { ...exercises[0], sets: [...exercises[0].sets.map(s => ({ ...s, reps: 99 })), set('d', 80, 2)] };
    const back = undoRemoveSet(exercises, removed);
    expect(ids(back)).toBe('abcd');
    expect(back[0].sets.map(s => s.reps)).toEqual([99, 6, 99, 2]);
  });

  it('F12b any two sets, removed and undone in any order, come back in order', () => {
    for (const first of ['a', 'b', 'c']) for (const second of ['a', 'b', 'c'].filter(id => id !== first)) for (const swap of [false, true]) {
      const at = (list: any[], id: string) => list[0].sets.findIndex((s: any) => s.id === id);
      const one = removeSet(start(), 0, at(start(), first));
      const two = removeSet(one.exercises, 0, at(one.exercises, second), [one.removed]);
      const order = swap ? [one.removed, two.removed] : [two.removed, one.removed];
      expect(ids(order.reduce(undoRemoveSet, two.exercises)), `${first}${second}${swap}`).toBe('abc');
    }
  });

  it('old sets without an id, or with the same one twice', () => {
    const { exercises, removed } = removeSet([lift('bench', [set('x', 1, 1), set('x', 2, 2), set(undefined as any, 3, 3)])], 0, 1);
    const back = undoRemoveSet(exercises, removed);
    expect(back[0].sets.map(s => s.weightKg)).toEqual([1, 2, 3]);
    expect(undoRemoveSet(back, removed)).toBe(back);
  });

  it('F12c opened from History, every id is there once, and untouched means saved as it was', () => {
    const stored = deepFreeze([lift(undefined as any, [set('x', 1, 1), set('x', 2, 2)]), lift('e', [set('x', 3, 3), set(undefined as any, 4, 4)]), lift('e', 2)]);
    const opened = openExercises(stored);
    const list = [...opened.keys()];
    const ids = [...list, ...list.flatMap(e => e.sets)].map(x => x.id);
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect([list[1].id, list[0].sets[0].id]).toEqual(['e', 'x']);
    expect(isUntouched(list, opened)).toBe(true);
    exercisesToSave(list, opened).forEach((e, i) => expect(e).toBe(stored[i]));
  });

  it('nothing to go back to: the exercise was removed or swapped', () => {
    const { exercises, removed } = removeSet(start(), 0, 0);
    expect(canUndoRemoveSet(exercises, removed)).toBe(true);
    const gone = exercises.slice(1);
    expect([canUndoRemoveSet(gone, removed), undoRemoveSet(gone, removed)]).toEqual([false, gone]);
    const fresh = [lift('bench', [set('a', 0, 0), set('b', 0, 0)])];
    const cut = removeSet(fresh, 0, 0);
    const swapped = swapExercise(cut.exercises, 0, EXERCISES_MAP.leg_extension, 'new');
    expect(swapped[0].id).toBe('bench');
    expect([canUndoRemoveSet(swapped, cut.removed), undoRemoveSet(swapped, cut.removed)]).toEqual([false, swapped]);
  });
});

describe('TI-4 F26 weight carries down', () => {
  const last = (...weights: number[]) => weights.map(weightKg => ({ weightKg, reps: 8 }));
  const hints = (sets: any[], lastTime: any[]) => sets.map((_, i) => hintFor(sets, i, lastTime)).map(h => [weightHint(false, h), repsHint(h)]);
  const empty = (n: number) => Array.from({ length: n }, (_, i) => set(`e${i}`, 0, 0));

  it('F26a from the first set that departs from last time', () => {
    const sets = [set('1', 62.5, 0), ...empty(2)];
    expect(hints(sets, last(60, 60, 60)).slice(1)).toEqual([[62.5, 8], [62.5, 8]]);
    expect(toggleDone(sets[1], false, hintFor(sets, 1, last(60, 60, 60)))).toEqual({ completed: true, weightKg: 62.5, reps: 8 });
  });

  it('F26b last time wins until then', () => {
    expect(hints([set('1', 60, 8, { completed: true }), ...empty(2)], last(60, 65, 70)).slice(1)).toEqual([[65, 8], [70, 8]]);
    expect(hints(empty(3), last(60, 65))).toEqual([[60, 8], [65, 8], [null, null]]);
    // Back to last time's weight in the second set
    expect(hints([set('1', 62.5, 8), set('2', 65, 8), ...empty(1)], last(60, 65, 70))[2]).toEqual([70, 8]);
  });

  it('F26b no history: weight only, so Done still needs reps', () => {
    const sets = [set('1', 40, 8), ...empty(1)];
    expect(hints(sets, [])[1]).toEqual([40, null]);
    expect(toggleDone(sets[1], false, hintFor(sets, 1, []))).toBeNull();
  });

  it('F26b warm-ups and working sets do not mix', () => {
    const sets = [set('w', 20, 10, { type: 'warmup' }), set('w2', 0, 0, { type: 'warmup' }), ...empty(1)];
    expect(hints(sets, []).slice(1)).toEqual([[20, null], [null, null]]);
    expect(hintFor([set('1', 60, 5), set('w', 0, 0, { type: 'warmup' })], 1, [])).toBeUndefined();
  });

  it('F26c a drop set gives no weight to a normal set, only to another drop set', () => {
    const drop = { type: 'drop' };
    const sets = [set('1', 62.5, 8), set('d', 40, 8, drop), set('d2', 0, 0, drop), ...empty(1), set('d3', 0, 0, drop)];
    expect(hints(sets, []).slice(1)).toEqual([[62.5, null], [40, null], [62.5, null], [40, null]]);
    expect(hints(sets, last(60, 60, 60, 60, 60))[3]).toEqual([62.5, 8]);
    expect(hintFor([set('d', 40, 8, drop), ...empty(1)], 1, [])).toBeUndefined();
    expect(weightHint(false, hintFor([set('1', 60, 8), set('d', 0, 0, drop)], 1, []))).toBe(60);
  });

  it('a bodyweight set still hints no weight', () => {
    expect(weightHint(true, hintFor([set('1', 10, 5), ...empty(1)], 1, []))).toBeNull();
  });
});

describe('TI-4 F20, F37, F41 sets and muscles', () => {
  it('F20 volume: done, without warm-ups, any old shape', () => {
    const sets = [set('w', 40, 10, { type: 'warmup', completed: true }), set('1', 60, 8, { completed: true }), set('2', 60, 8), { weightKg: '50', reps: '5' }, null];
    expect(exerciseVolumeKg(deepFreeze(lift('e', sets)))).toBe(730);
    expect(exerciseVolumeKg(lift('e', { ...sets }))).toBe(730);
    expect(exerciseVolumeKg({ sets: 3, weightKg: 50, reps: 10 })).toBe(1500);
    for (const odd of [null, undefined, 3, {}, lift('e', 'x')]) expect(exerciseVolumeKg(odd)).toBe(0);
  });

  it('F20a every demo workout stores what its sets give', () => {
    const demo = [...seed.getSeedWorkouts(), ...seed.getGuestShowcaseWorkouts()];
    for (const w of demo) {
      expect(w.totalVolumeKg, w.name).toBe(Math.round(w.exercises.reduce((sum, e) => sum + exerciseVolumeKg(e), 0)));
      expect(w.totalSets, w.name).toBe(w.exercises.flatMap(setsOf).filter(s => isSetDone(s) && s.type !== 'warmup').length);
      const { summary } = finishExercises(w.exercises, []);
      expect([summary.volumeKg, summary.setsDone]).toEqual([w.totalVolumeKg, w.totalSets]);
    }
  });

  it('F16 demo records follow the one formula', () => {
    expect(calculateEstimated1RM(100, 5)).toBe(116.7);
    for (const r of [...seed.SEED_PERSONAL_RECORDS, ...seed.getGuestShowcasePersonalRecords()]) {
      expect(r.estimated1RMKg, r.exerciseName).toBe(calculateEstimated1RM(r.maxWeightKg, r.maxReps));
    }
  });

  it('F20b push, pull and legs count those same sets', () => {
    const at = new Date().toISOString();
    const done = { completed: true, weightKg: 60, reps: 8 };
    const ratio = (push: any, pull: any) =>
      buildTrainingRadar([{ id: 'w', startedAt: at, completedAt: at, exercises: [lift('p', push), lift('r', pull, 'barbell_bent_over_row')] } as any], EXERCISES_MAP).pushPullRatio;
    expect(ratio([{ ...done, type: 'warmup' }, done, { ...done, completed: false }], [done])).toBe(1);
    expect(ratio({ 0: done, 1: { weightKg: 60, reps: 8 }, 2: null }, 1)).toBe(2);
    expect(ratio('4', 2)).toBe(2);
  });

  it('F37 only exercises something was done for', () => {
    const list = [lift('a', [set('1', 60, 8, { completed: true })]), lift('b', [set('2', 0, 0)], 'barbell_back_squat'), lift('c', null)];
    expect(exercisesWithDoneSets(list).map(e => e.id)).toEqual(['a']);
    expect(exercisesWithDoneSets(undefined as any)).toEqual([]);
  });

  it('F41 the muscles of a plan', () => {
    const muscles = targetMusclesOf([{ exerciseId: 'barbell_back_squat' }, { exerciseId: 'x', exerciseName: EXERCISES_MAP.leg_extension.name }, { exerciseId: 'made_up' }]);
    expect(muscles).toContain('quadriceps');
    expect(muscles.filter(m => /chest|pectoralis/.test(m))).toEqual([]);
    expect(new Set(muscles).size).toBe(muscles.length);
    expect(targetMusclesOf([{ exerciseId: 'made_up' }, null, {}] as any)).toEqual([]);
  });
});

describe('TI-4 F21, F22 coach chat', () => {
  const user = (text: string): any => ({ id: 'u', sender: 'user', text });
  const plan = (focus: string, more = {}): any => ({ id: 'a', sender: 'assistant', text: 'Here', recommendedWorkout: { name: focus, targetFocus: focus, durationMinutes: 30, exercises: [] }, ...more });
  const form = deepFreeze({ focus: 'FORM', durationMinutes: 77, equipment: 'FORM' });

  it('F21 the unanswered message', () => {
    expect(unansweredText([plan('Legs'), user('Hi coach ')])).toBe('Hi coach ');
    for (const none of [[], undefined, [user('Hi'), plan('Legs')], [user(' ')]]) expect(unansweredText(none as any)).toBeNull();
  });

  it('F22 the two old replies are gone, the others stay', () => {
    expect(currentReplies(['Start this workout now', 'Adjust duration to 45 mins', 'Which muscles are neglected?'])).toEqual(['Which muscles are neglected?']);
    expect(currentReplies(undefined)).toEqual([]);
  });

  it('F22 45 minutes with the focus and equipment of the latest plan', () => {
    const asked = 'Generate a 30 minute leg workout with dumbbells only';
    const request = planRequestFor(MAKE_IT_45, [user(asked), plan('Lower')], form)!;
    expect(request).toMatchObject({ focus: 'Legs', durationMinutes: 45, equipment: 'Dumbbells Only', exactDuration: true });
    expect(request.request).toBe(`Make it 45 minutes, whatever length is mentioned next. ${asked}`);
    // Again, from what was saved with that plan: the words don't pile up
    const again = planRequestFor('make it 60 min', [user(asked), plan('Lower'), user(MAKE_IT_45), plan('Lower', { planRequest: request })], form)!;
    expect(again).toMatchObject({ focus: 'Legs', durationMinutes: 60, equipment: 'Dumbbells Only' });
    expect(again.request).toBe(`Make it 60 minutes, whatever length is mentioned next. ${asked}`);
    // The same from an old chat, which saved nothing with the plan
    expect(planRequestFor(MAKE_IT_45, [user(asked), plan('Lower'), user(MAKE_IT_45), plan('Lower'), user('Thanks'), { ...plan('x'), recommendedWorkout: undefined }], form)).toEqual(request);
  });

  it('F22 a plan from the Plan form, and no plan at all', () => {
    const saved = { focus: 'Push', durationMinutes: 30, equipment: 'Dumbbells Only' };
    expect(planRequestFor(MAKE_IT_45, [plan('Upper', { planRequest: saved })], form)).toMatchObject({ ...saved, durationMinutes: 45 });
    expect(planRequestFor(MAKE_IT_45, [plan('Upper')], form)).toMatchObject({ focus: 'Upper', durationMinutes: 45, equipment: 'FORM' });
    expect(planRequestFor(MAKE_IT_45, [user('Hi')], form)).toBeNull();
    expect(planRequestFor('How was my last workout?', [plan('Upper')], form)).toBeNull();
    expect(planRequestFor('Generate a leg workout', [], form)).toEqual({ focus: 'Legs', durationMinutes: 77, equipment: 'FORM', request: 'Generate a leg workout' });
  });
});

describe('TI-4 F19, F52 the reason of the suggestion', () => {
  const muscle = (freshnessStatus: string): any => ({ freshnessStatus });
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const workout = (id: string, ago: number, name: string, muscles: string[], exerciseId = 'barbell_bench_press'): any => ({
    id, name, startedAt: day(ago), completedAt: day(ago), durationSeconds: 3600, totalSets: 1, totalVolumeKg: 480, musclesTrained: muscles,
    exercises: [lift('e', [set('s', 60, 8, { completed: true })], exerciseId)]
  });
  const history = [workout('1', 1, 'Pull', ['latissimus_dorsi']), workout('2', 3, 'Push', ['chest_mid', 'triceps']), workout('3', 5, 'Pull', ['latissimus_dorsi']), workout('4', 7, 'Push', ['chest_mid', 'triceps'])];
  const suggest = (workouts: any[], data: any, preference: any = { counts: {} }, goal: any = 'general_fitness') =>
    computeAdaptiveRecommendation(buildTrainingRadar(workouts, EXERCISES_MAP), data, preference, workouts, goal);

  it('names each muscle under 100% with its level', () => {
    expect(stillRecovering(['chest_mid', 'triceps', 'biceps', 'calves'], { chest_mid: muscle('moderate'), triceps: muscle('moderate'), biceps: muscle('recently_trained'), calves: muscle('fresh') }))
      .toBe('Still recovering: biceps at 40%, mid chest and triceps at 70%.');
    expect(stillRecovering(['chest_mid'], {})).toBe('');
  });

  const cases: Array<[string, any[], any]> = [
    ['rotation', history, { counts: {} }],
    ['habit', [history[1], { ...history[3], name: 'Push' }], { counts: {} }],
    ['learned_override', history, { counts: {}, overrides: { pull: { push: 1 }, push: { push: 1 } } }]
  ];
  it.each(cases)('F19 %s: "recovered" only at 100%', (_source, workouts, preference) => {
    const tired = suggest(workouts, { chest_mid: muscle('moderate') }, preference);
    expect(tired.meta.planName).toBe('Push');
    expect(tired.radar.suggestedFocusToday.rationale).toContain('mid chest at 70%');
    expect(tired.radar.suggestedFocusToday.rationale + tired.meta.sourceLabel).not.toMatch(/recovered|ready/i);
    const rested = suggest(workouts, { chest_mid: muscle('fresh') }, preference);
    expect(rested.radar.suggestedFocusToday.rationale).toContain('recovered');
    expect(rested.meta.planName).toBe('Push');
  });

  it('F19 a favourite kind of workout without a named history', () => {
    const { radar } = suggest([], { triceps: muscle('moderate') }, { counts: { arms: 3 } });
    expect(radar.suggestedFocusToday.title).toBe('Arms');
    expect(radar.suggestedFocusToday.rationale).toContain('triceps at 70%');
  });

  it('F19 the radar\'s own suggestion never says recovered below 100%', () => {
    const lifts = ['barbell_bench_press', 'barbell_back_squat', 'lat_pulldown', 'barbell_bicep_curl', 'standing_calf_raise', 'hanging_leg_raise', 'romanian_deadlift', 'dumbbell_lateral_raise', 'face_pulls', 'triceps_rope_pushdown'];
    let low = 0;
    for (let ago = 0; ago < 9; ago++) for (let count = 1; count <= 8; count++) for (const spread of [0, 1]) {
      const workouts = lifts.map((id, i) => ({ ...workout(id, ago + 0.1 + spread * (i % 4), 'Workout', []), exercises: [lift('e', Array.from({ length: count }, () => set('s', 60, 8, { completed: true })), id)] }));
      const { rationale, title, muscles } = buildTrainingRadar(workouts, EXERCISES_MAP).suggestedFocusToday;
      const note = stillRecovering(muscles, calculateMuscleExposures(workouts, EXERCISES_MAP));
      if (note) low++;
      expect(rationale.includes('Still recovering')).toBe(Boolean(note));
      if (note) expect(rationale).not.toMatch(/recovered|fully rested/);
      expect(`${title} ${rationale}`).not.toMatch(/hypertrophy/i);
    }
    expect(low).toBeGreaterThan(0);
  });

  it('F52 the goal in the words of the profile', () => {
    for (const goal of ['hypertrophy', 'strength', 'endurance', 'recomposition', 'recomp', 'general_fitness']) {
      const { rationale } = suggest(history, {}, { counts: {} }, goal).radar.suggestedFocusToday;
      expect(rationale).toContain(`Your goal: ${goalLabel(goal).toLowerCase()}.`);
      expect(rationale).not.toMatch(/general fitness|hypertrophy|recomp|_/);
    }
  });

  it('F52 what was learned under an old title still counts', () => {
    const plain = [workout('1', 9, 'Push', ['chest_mid'])];
    const radar = buildTrainingRadar([], EXERCISES_MAP);
    radar.suggestedFocusToday = { ...radar.suggestedFocusToday, title: 'Shoulders & Arms' };
    const learned = { counts: {}, overrides: { [normalizePlanKey('Shoulders & Arms Hypertrophy (Delts & Arms Blast)')]: { push: 2 } } };
    const other = workout('2', 8, 'Legs', ['quadriceps']);
    expect(computeAdaptiveRecommendation(radar, {}, learned, [other, ...plain]).meta.source).toBe('learned_override');
  });

  it('F51 the coach\'s note for one day a week, and its goal', () => {
    const note = (workouts: any[], profile: any) => JSON.stringify(generateCoachInsight(buildTrainingRadar(workouts, EXERCISES_MAP), calculateMuscleExposures(workouts, EXERCISES_MAP), workouts, [], profile));
    expect(note([], { trainingDaysPerWeek: 1, primaryGoal: 'recomp' })).toMatch(/Your plan is 1 day a week.*Lose fat and keep muscle/);
    for (let ago = 0; ago < 9; ago++) for (let i = 0; i < 12; i++) {
      expect(note([workout(`w${i}`, ago, 'Push', ['chest_mid'])], { trainingDaysPerWeek: 1 })).not.toMatch(/\b1 (?:days|workouts|times|sets)\b|of 1 planned workouts|all 1 /);
    }
  });
});
