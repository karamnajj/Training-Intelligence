/** TI-1 checks that need no emulator: suggestions, timer, names, exercises, records, coach insight. */
import { describe, it, expect, beforeEach } from 'vitest';
import * as rec from '../src/lib/workoutRecommendation';
import * as session from '../src/lib/activeWorkoutStorage';
import * as muscle from '../src/lib/muscleMath';
import * as exerciseDb from '../src/lib/exerciseDatabase';
import { computePersonalRecords } from '../src/lib/personalRecords';
import { computeAllWorkoutsPRs, checkActiveSetPR } from '../src/lib/prMath';
import { DEFAULT_USER_PROFILE, WORKOUT_TEMPLATES } from '../src/lib/seedData';
import { isGenericWorkoutName } from '../src/lib/workoutRecommendation';

const { EXERCISE_DATABASE, EXERCISES_MAP } = exerciseDb;
const DAY = 86_400_000;
const NOW = new Date('2026-12-20T18:00:00.000Z');

class Storage {
  map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
  removeItem(k: string) { this.map.delete(k); }
}
beforeEach(() => Object.defineProperty(globalThis, 'localStorage', { value: new Storage(), configurable: true, writable: true }));

const w = (name: string, daysAgo: number, exerciseIds: string[], extra: any = {}): any => {
  const at = new Date(NOW.getTime() - daysAgo * DAY).toISOString();
  return {
    id: `w_${name}_${daysAgo}`, name, startedAt: at, completedAt: at, durationSeconds: 3000, totalVolumeKg: 1000,
    totalSets: exerciseIds.length * 3,
    musclesTrained: [...new Set(exerciseIds.flatMap(id => EXERCISES_MAP[id].muscles.filter(m => m.role === 'PRIMARY').map(m => m.muscleId)))],
    exercises: exerciseIds.map((exerciseId, i) => ({
      id: `we_${i}`, exerciseId, exerciseName: EXERCISES_MAP[exerciseId].name, targetRestSeconds: 90,
      sets: [1, 2, 3].map(n => ({ id: `s_${name}_${daysAgo}_${i}_${n}`, setNumber: n, type: 'normal', weightKg: 60, reps: 8, completed: true }))
    })),
    ...extra
  };
};
const firstWith = (m: string) => EXERCISE_DATABASE.find(e => e.muscles.some(x => x.muscleId === m && x.role === 'PRIMARY'))!.id;
const CHEST = firstWith('chest_mid');
const BACK = firstWith('latissimus_dorsi');
const LEGS = firstWith('quadriceps');
const suggest = (history: any[], pref: any = { counts: {} }, goal?: any) => {
  const data = muscle.calculateMuscleExposures(history, EXERCISES_MAP, NOW);
  const radar = muscle.buildTrainingRadar(history, EXERCISES_MAP);
  return rec.computeAdaptiveRecommendation(radar, data, pref, history, goal);
};

describe('F2 suggestions learn', () => {
  const rotation = [w('Push', 12, [CHEST]), w('Legs', 10, [LEGS]), w('Push', 8, [CHEST]), w('Legs', 6, [LEGS]), w('Push', 4, [CHEST])];

  it('rotation: after Push this person usually does Legs', () => {
    const { meta } = suggest(rotation);
    expect(meta).toMatchObject({ source: 'rotation', planName: 'Legs' });
    expect(meta.sourceLabel).toBeTruthy();
  });
  it('learned: repeatedly picking Pull instead of Legs changes the suggestion', () => {
    const history = [...rotation, w('Pull', 14, [BACK])];
    for (let i = 0; i < 3; i++) rec.recordWorkoutChoice('alice', { name: 'Pull', musclesTrained: ['latissimus_dorsi'] }, 'Legs');
    expect(suggest(history, rec.readWorkoutPreference('alice')).meta).toMatchObject({ source: 'learned_override', planName: 'Pull' });
  });
  it('routine: the usual workout when there is no rotation', () => {
    expect(suggest([w('Pull', 14, [BACK]), w('Pull', 9, [BACK]), w('Pull', 5, [BACK])]).meta).toMatchObject({ source: 'habit', planName: 'Pull' });
  });
  it('recovery: used when there is no named history, and with no history at all', () => {
    expect(suggest([]).meta.source).toBe('recovery');
    expect(suggest([w('Workout', 5, [CHEST])]).meta.source).toBe('recovery');
  });
  it('"Push (Repeat)" counts as Push', () => {
    const plans = rec.extractLearnedWorkoutPlans([w('Push', 8, [CHEST]), w('Push (Repeat)', 4, [CHEST]), w('Push (Repeat) (Repeat)', 2, [CHEST])]);
    expect(plans.map(p => [p.name, p.count])).toEqual([['Push', 3]]);
  });
  it('two accounts on one device do not share learning', () => {
    rec.recordWorkoutChoice('alice', { name: 'Pull', musclesTrained: [] }, 'Legs', 'Push');
    expect(rec.readWorkoutPreference('alice').overrides).toHaveProperty('legs');
    expect(rec.readWorkoutPreference('bob')).toEqual({ counts: {} });
    rec.recordWorkoutChoice(undefined, { name: 'Pull', musclesTrained: [] }, 'Legs');
    expect(rec.readWorkoutPreference(null)).toEqual({ counts: {} });
  });
  it('F3 offers at most 3 other workouts, each startable', () => {
    const many = ['Push', 'Pull', 'Legs', 'Arms', 'Upper', 'Core'].map((n, i) => w(n, 4 + i, [CHEST]));
    const { alternatives, planName } = suggest(many).meta;
    expect(alternatives).toHaveLength(3);
    for (const a of alternatives) {
      expect(a.name).not.toBe(planName);
      expect(a.recentWorkout.exercises.length).toBeGreaterThan(0);
    }
  });
  it('B2 the suggestion is never among its own alternatives, in any branch', () => {
    const fresh = muscle.buildTrainingRadar([], EXERCISES_MAP);
    const names = ['Push', 'Pull', 'Legs', 'Arms', 'Upper', 'Core'];
    for (const title of names) for (const days of [0, 1, 5]) for (const counts of [{}, { push: 3 }, { pull: 3 }, { legs: 3 }] as any[]) {
      const history = names.map(n => w(n, days, [CHEST, BACK, LEGS]));
      const radar = { ...fresh, suggestedFocusToday: { ...fresh.suggestedFocusToday, title } };
      const { meta } = rec.computeAdaptiveRecommendation(radar, muscle.calculateMuscleExposures(history, EXERCISES_MAP, NOW), { counts }, history);
      expect(meta.alternatives.map(a => rec.normalizePlanKey(a.name)), `${title}, ${days} days, ${meta.sourceLabel}`).not.toContain(rec.normalizePlanKey(meta.planName));
    }
  });
  it('survives an empty history, a very large one, and odd old workouts', () => {
    const odd = [{ id: 'x', name: null, completedAt: 'nonsense', exercises: null }, { id: 'y', name: 'Push', completedAt: '2026-12-01', totalSets: 3, exercises: [{ exerciseId: 'gone', sets: null }] }] as any[];
    expect(() => rec.extractLearnedWorkoutPlans(odd)).not.toThrow();
    expect(() => rec.suggestWorkoutName([{ exerciseId: 'gone', exerciseName: 'Gone' }], odd, EXERCISES_MAP)).not.toThrow();
    const start = Date.now();
    suggest(Array.from({ length: 3000 }, (_, i) => w(['Push', 'Pull', 'Legs'][i % 3], i + 1, [CHEST, BACK, LEGS])));
    expect(Date.now() - start).toBeLessThan(5000);
  });
});

describe('F4 Start Workout', () => {
  const last = w('Push', 4, [CHEST, BACK]);
  const plan = () => rec.buildPlanFromPreviousWorkout(last, muscle.buildTrainingRadar([last], EXERCISES_MAP));
  it('uses the exercises of the last matching workout', () => {
    expect(plan().name).toBe('Push');
    expect(plan().exercises.map(e => e.exerciseId)).toEqual([CHEST, BACK]);
  });
  it('strength: 3-6 reps, 150s or more rest', () => {
    for (const e of rec.applyTrainingGoal(plan(), 'strength').exercises) {
      expect([e.repMin, e.repMax]).toEqual([3, 6]);
      expect(e.restSeconds).toBeGreaterThanOrEqual(150);
    }
  });
  it('endurance: 12-20 reps, at most 60s rest', () => {
    for (const e of rec.applyTrainingGoal(plan(), 'endurance').exercises) {
      expect([e.repMin, e.repMax]).toEqual([12, 20]);
      expect(e.restSeconds).toBeLessThanOrEqual(60);
    }
  });
});

// muscleMath (main's, unchanged) counts whole days, so 0.8 / 2.2 / 3.2 take effect at 1, 3 and 4 days.
describe('F10 recovery timing and names', () => {
  const status = (daysAgo: number, sets: number) => {
    const at = new Date(NOW.getTime() - daysAgo * DAY).toISOString();
    const one = w('Legs', 0, [LEGS], { startedAt: at, completedAt: at });
    one.exercises[0].sets = Array.from({ length: sets }, (_, i) => ({ id: `s${i}`, setNumber: i + 1, type: 'normal', weightKg: 100, reps: 8, completed: true }));
    return muscle.calculateMuscleExposures([one], EXERCISES_MAP, NOW).quadriceps.freshnessStatus;
  };
  it('0.8: fatigued on the first day only', () => {
    expect(status(0.9, 12)).toBe('high_recent_exposure');
    expect(status(1, 12)).toBe('recently_trained');
  });
  it('2.2: recently trained for three days at normal volume', () => {
    expect(status(2.9, 3)).toBe('recently_trained');
    expect(status(3, 3)).not.toBe('recently_trained');
  });
  it('3.2: a day longer at high volume', () => {
    expect(status(3.9, 16)).toBe('recently_trained');
    expect(status(4, 16)).not.toBe('recently_trained');
  });
  it('F8/F9 percentages: 40% recently trained, 20% fatigued, 100% untrained', () => {
    const pct = (freshnessStatus: string) => muscle.getRecoveryPercentage({ freshnessStatus } as any);
    expect([pct('recently_trained'), pct('high_recent_exposure'), pct('untrained')]).toEqual([40, 20, 100]);
  });
  it('uses the new muscle names', () => {
    const names = Object.values(muscle.MUSCLE_CATALOG).map(m => m.name);
    expect(names).toEqual(expect.arrayContaining(['Upper Back & Traps', 'Lats & Back']));
  });
});

describe('F11, F12, R18 workout timer', () => {
  const MIN = 60_000;
  const t0 = NOW.getTime();
  const base = (extra: any = {}): any => ({
    id: 'workout_1', name: 'Push', notes: '', startedAt: NOW.toISOString(), workoutDateTime: '',
    exercises: w('Push', 0, [CHEST]).exercises, accumulatedSeconds: 0, lastResumedAt: t0, isTimerRunning: true,
    lastActivityAt: t0, inactivityTimeoutMs: 30 * MIN, restTimerSeconds: null, restTimerTotal: 90, restEndTimestamp: null,
    isRestPaused: false, restPausedRemaining: null, updatedAt: t0, ...extra
  });

  it('default is 30 minutes, the warning comes 5 minutes before, and a choice is remembered', () => {
    expect(session.DEFAULT_INACTIVITY_TIMEOUT_MS).toBe(30 * MIN);
    expect(session.INACTIVITY_WARNING_BEFORE_MS).toBe(5 * MIN);
    expect(session.getSavedInactivityTimeoutMs()).toBe(30 * MIN);
    for (const m of [15, 20, 45, 60]) {
      session.saveInactivityTimeoutMs(m * MIN);
      expect(session.getSavedInactivityTimeoutMs()).toBe(m * MIN);
    }
    session.saveInactivityTimeoutMs(7 * MIN);
    expect(session.getSavedInactivityTimeoutMs()).toBe(30 * MIN);
  });
  it('keeps running inside the limit', () => {
    expect(session.pauseSessionIfInactive(base(), t0 + 29 * MIN).isTimerRunning).toBe(true);
  });
  it('reopened hours later: counts time only up to the limit and keeps the sets', () => {
    const s = base({ lastActivityAt: t0 + 10 * MIN });
    const paused = session.pauseSessionIfInactive(s, t0 + 300 * MIN);
    expect(paused).toMatchObject({ isTimerRunning: false, pausedByInactivity: true, accumulatedSeconds: 40 * 60 });
    expect(paused.exercises).toEqual(s.exercises);
    expect(session.computeCurrentElapsedSeconds(paused, t0 + 900 * MIN)).toBe(40 * 60);
  });
  it('a session saved by the older app (no lastActivityAt) loses no time', () => {
    const s = base({ updatedAt: t0 + 50 * MIN });
    delete s.lastActivityAt;
    delete s.inactivityTimeoutMs;
    expect(session.computeCurrentElapsedSeconds(s, t0 + 55 * MIN)).toBe(55 * 60);
    expect(session.pauseSessionIfInactive(s, t0 + 55 * MIN).isTimerRunning).toBe(true);
    expect(session.pauseSessionIfInactive(s, t0 + 300 * MIN).accumulatedSeconds).toBe(80 * 60);
  });
  it('a workout with logged sets is still there after 24 hours; an empty one is dropped', () => {
    const old = Date.now() - 30 * 60 * MIN;
    const put = (s: any) => localStorage.setItem(session.ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify({ ...s, lastResumedAt: old, lastActivityAt: old, updatedAt: old }));
    put(base());
    expect(session.getActiveWorkoutSession()?.exercises[0].sets.filter((s: any) => s.completed)).toHaveLength(3);
    put(base({ exercises: [] }));
    expect(session.getActiveWorkoutSession()).toBeNull();
  });
  it('R18 reload restores sets, name and timer', () => {
    session.saveActiveWorkoutSession(base({ name: 'My push', lastResumedAt: Date.now() - 5 * MIN, lastActivityAt: Date.now() }));
    const back = session.getActiveWorkoutSession()!;
    expect(back.name).toBe('My push');
    expect(back.exercises[0].sets).toHaveLength(3);
    expect(session.computeCurrentElapsedSeconds(back)).toBeGreaterThanOrEqual(299);
  });
  it('unreadable saved data does not crash the app', () => {
    localStorage.setItem(session.ACTIVE_WORKOUT_STORAGE_KEY, '{broken');
    expect(session.getActiveWorkoutSession()).toBeNull();
  });
});

describe('M5 a workout in progress stays with its owner', () => {
  const s = session as any;
  // The only place that knows how the owner is passed; adjust here if the signatures differ.
  const as = (userId: string | null) => ({
    start: (name: string) => s.createAndSaveActiveSession({ userId, name, exercises: w(name, 0, [CHEST]).exercises }),
    get: () => s.getActiveWorkoutSession(userId),
    clear: () => s.clearActiveWorkoutSession(userId)
  });
  const [anna, ben, nobody] = [as('uid_anna'), as('uid_ben'), as(null)];

  it('is shown to its owner only', () => {
    anna.start("Anna's push");
    expect(anna.get()?.name).toBe("Anna's push");
    expect(ben.get()).toBeNull();
    expect(nobody.get()).toBeNull();
  });
  it('is still there, sets included, after someone else trained on the same device', () => {
    const before = anna.start("Anna's push").exercises;
    ben.start("Ben's legs");
    expect(ben.get()?.name).toBe("Ben's legs");
    ben.clear(); // Ben finishes or discards his
    expect(ben.get()).toBeNull();
    expect(anna.get()).toMatchObject({ name: "Anna's push", exercises: before });
  });
  it("someone else's clear leaves it alone, the owner's removes it", () => {
    anna.start("Anna's push");
    ben.clear();
    expect(anna.get()?.name).toBe("Anna's push");
    anna.clear();
    expect(anna.get()).toBeNull();
  });
  it('later saves keep the owner (each tick saves the session again)', () => {
    anna.start("Anna's push");
    s.saveActiveWorkoutSession({ ...anna.get(), name: 'Renamed' });
    expect(ben.get()).toBeNull();
    expect(anna.get()?.name).toBe('Renamed');
  });
  it('a guest and a member do not see each other\'s', () => {
    const guest = as('usr_guest_demo');
    guest.start('Demo workout');
    expect(anna.get()).toBeNull();
    expect(guest.get()?.name).toBe('Demo workout');
  });

  describe('a workout from before owners were saved', () => {
    const plant = (extra: any = {}) => {
      const old = { ...anna.start('Before the update'), id: 'workout_old', ...extra };
      anna.clear();
      delete old.userId;
      localStorage.setItem(s.ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify(old));
      return old;
    };
    const launch = (userId: string | null) => s.assignSessionFromOlderVersion(userId);
    const stillOnDevice = () => [...(localStorage as any).map.values()].filter((v: string) => v.includes('workout_old')).length;
    const everyoneSees = () => [anna.get(), ben.get(), nobody.get(), as('usr_guest_demo').get()].map(x => x?.id ?? null);

    it('goes to whoever is signed in at the first launch, sets included, and to nobody else', () => {
      const old = plant();
      launch('uid_anna');
      expect(anna.get()).toMatchObject({ id: 'workout_old', userId: 'uid_anna', exercises: old.exercises });
      expect(everyoneSees()).toEqual(['workout_old', null, null, null]);
      launch('uid_ben');
      expect(everyoneSees()).toEqual(['workout_old', null, null, null]);
      expect(stillOnDevice()).toBe(1);
    });
    it('is set aside when nobody is signed in: hidden from everyone at every later launch, never deleted', () => {
      plant();
      for (const who of [null, 'uid_ben', 'uid_anna', null, 'uid_anna']) {
        launch(who);
        if (who) s.reclaimUnassignedSession(who);
        expect(everyoneSees()).toEqual([null, null, null, null]);
        expect(stillOnDevice()).toBe(1);
      }
    });
    it('is set aside when it turns up after the first launch', () => {
      launch('uid_ben');
      plant();
      launch('uid_anna');
      expect(everyoneSees()).toEqual([null, null, null, null]);
      expect(stillOnDevice()).toBe(1);
    });
    it('does not replace a workout the person already has in progress', () => {
      plant();
      anna.start('Newer one');
      launch('uid_anna');
      expect(anna.get()?.name).toBe('Newer one');
      expect(stillOnDevice()).toBe(1);
    });
    it('is still handed over days later, if sets were logged', () => {
      plant({ updatedAt: Date.now() - 5 * DAY });
      launch('uid_anna');
      expect(anna.get()?.id).toBe('workout_old');
    });
    it('several set aside one after another are all kept', () => {
      plant();
      launch(null);
      plant({ id: 'workout_second' });
      launch(null);
      const all = [...(localStorage as any).map.values()].join();
      expect(all).toContain('workout_old');
      expect(all).toContain('workout_second');
    });
  });
});

describe('F14 workout names', () => {
  const ex = (...ids: string[]) => ids.map(id => ({ exerciseId: id, exerciseName: EXERCISES_MAP[id].name }));
  it("reuses the person's own past name", () => {
    expect(rec.suggestWorkoutName(ex(CHEST), [w('Monster Chest', 5, [CHEST])], EXERCISES_MAP)).toBe('Monster Chest');
  });
  it('gives a short name without history', () => {
    expect(rec.suggestWorkoutName(ex(LEGS), [], EXERCISES_MAP)).toBe('Legs');
    for (const ids of [[CHEST], [BACK], [CHEST, BACK], [CHEST, BACK, LEGS]]) {
      const name = rec.suggestWorkoutName(ex(...ids), [], EXERCISES_MAP);
      expect(name.split(' ').length).toBeLessThanOrEqual(3);
      expect(isGenericWorkoutName(name)).toBe(false);
    }
  });
  it('only generic names are replaced; a typed name counts as the person\'s own', () => {
    for (const n of ['', '  ', 'Workout', 'workout #3', 'Custom Workout', 'Untitled', 'Blank Session']) expect(isGenericWorkoutName(n)).toBe(true);
    for (const n of ['Push', 'Workout with Sam', 'Leg day', 'Session of doom']) expect(isGenericWorkoutName(n)).toBe(false);
  });
});

describe('F18, F19 new exercises and templates', () => {
  it.each([
    [/^lat pulldown.*machine|machine lat pulldown/i], [/seated cable row.*narrow|narrow.*seated cable row/i], [/seated cable row.*wide|wide.*seated cable row/i],
    [/chest.supported seated back row.*narrow/i], [/chest.supported seated back row.*wide/i], [/single.arm seated back row/i], [/lower back extension/i],
    [/standing dumbbell bicep curl/i], [/^cable bicep curl/i], [/single.arm cable tricep pushdown/i]
  ])('has %s', re => {
    const found = EXERCISE_DATABASE.filter(e => re.test(e.name));
    expect(found.length).toBeGreaterThan(0);
    expect(found[0].muscles.length).toBeGreaterThan(0);
    expect(EXERCISES_MAP[found[0].id]).toBe(found[0]);
  });
  it('exercise ids are unique, and no alias replaces a real exercise', () => {
    expect(new Set(EXERCISE_DATABASE.map(e => e.id)).size).toBe(EXERCISE_DATABASE.length);
    for (const e of EXERCISE_DATABASE) expect(EXERCISES_MAP[e.id].id, e.id).toBe(e.id);
  });
  it('has both new templates, made of real exercises', () => {
    for (const id of ['template_arms_bicep_hypertrophy', 'template_back_wide_narrow_rows']) {
      const t = WORKOUT_TEMPLATES.find(x => x.id === id)!;
      expect(t.exercises.length).toBeGreaterThan(0);
      for (const e of t.exercises) expect(EXERCISES_MAP[e.exerciseId], e.exerciseId).toBeTruthy();
    }
  });
  it('F20 every suggested session is made of real exercises, arms and back use the new ones', () => {
    const radar = muscle.buildTrainingRadar([], EXERCISES_MAP);
    const make = (title: string, muscles: any[]) => muscle.generateRecommendedWorkoutSession({ ...radar, suggestedFocusToday: { ...radar.suggestedFocusToday, title, muscles } });
    const arms = make('Arms', ['biceps', 'triceps']).exercises.map(e => e.exerciseId);
    const back = make('Pull & Back', ['latissimus_dorsi', 'rhomboids']).exercises.map(e => e.exerciseId);
    for (const id of [...arms, ...back]) expect(EXERCISES_MAP[id], id).toBeTruthy();
    expect(arms.join()).toMatch(/standing_dumbbell_bicep_curl|cable_bicep_curl|single_arm_cable_tricep_pushdown/);
    expect(back.join()).toMatch(/lat_pulldown_machine|seated_cable_row_(narrow|wide)|chest_supported_seated_back_row|single_arm_seated_back_row/);
  });
});

describe('R17, C12 records match workouts', () => {
  const lift = (id: string, day: number, exerciseId: string, weightKg: number, reps = 5): any =>
    ({ id, name: id, startedAt: `2026-11-${10 + day}T10:00:00Z`, completedAt: `2026-11-${10 + day}T10:00:00Z`, exercises: [{ id: 'we', exerciseId, exerciseName: exerciseId, sets: [{ id: `s_${id}`, weightKg, reps, completed: true }] }] });

  it('editing or deleting a workout corrects the record', () => {
    const a = lift('a', 1, 'barbell_bench_press', 80);
    const b = lift('b', 2, 'barbell_bench_press', 100);
    expect(computePersonalRecords([a, b])[0].maxWeightKg).toBe(100);
    expect(computePersonalRecords([a, lift('b', 2, 'barbell_bench_press', 90)])[0].maxWeightKg).toBe(90);
    expect(computePersonalRecords([a])[0]).toMatchObject({ maxWeightKg: 80, workoutId: 'a' });
  });
  it.each([['seated_cable_row', 'seated_cable_row_narrow'], ['chest_supported_seated_back_row', 'chest_supported_seated_back_row_narrow']])(
    'old %s and new %s are one record', (oldId, newId) => {
      const history = [lift('a', 1, oldId, 80), lift('b', 2, newId, 70)];
      const prs = computePersonalRecords(history);
      expect(prs).toHaveLength(1);
      expect(prs[0]).toMatchObject({ exerciseId: newId, maxWeightKg: 80 });
      expect(prs[0].exerciseName).toBe(EXERCISES_MAP[newId].name);
      // 70kg after 80kg is no record; 85kg is
      expect(computeAllWorkoutsPRs(history).get('b')!.hasPR).toBe(false);
      expect(computeAllWorkoutsPRs([...history, lift('c', 3, newId, 85)]).get('c')!.hasPR).toBe(true);
      const live = (weightKg: number) => checkActiveSetPR({ id: 's', setNumber: 1, type: 'normal', weightKg, reps: 5, completed: true }, newId, EXERCISES_MAP[newId].name, [history[0]]);
      expect(live(75).isPR).toBe(false);
      expect(live(85)).toMatchObject({ isPR: true, prType: 'weight' });
    });
  it('narrow and wide stay separate, and a real id is never remapped', () => {
    const canonical = (exerciseDb as any).canonicalExerciseId;
    expect(canonical).toBeTypeOf('function');
    for (const e of EXERCISE_DATABASE) expect(canonical(e.id)).toBe(e.id);
    expect(canonical('seated_cable_row')).toBe('seated_cable_row_narrow');
    expect(canonical('my_own_exercise')).toBe('my_own_exercise');
    expect(computePersonalRecords([lift('a', 1, 'seated_cable_row_narrow', 80), lift('b', 2, 'seated_cable_row_wide', 70)])).toHaveLength(2);
  });
  it('F13 the current workout never counts as previous, and an unfinished set is no record', () => {
    const set = { id: 's', setNumber: 1, type: 'normal' as const, weightKg: 100, reps: 5, completed: true };
    expect(checkActiveSetPR(set, 'barbell_bench_press', 'Bench', []).isPR).toBe(false);
    expect(checkActiveSetPR({ ...set, completed: false }, 'barbell_bench_press', 'Bench', [lift('a', 1, 'barbell_bench_press', 50)]).isPR).toBe(false);
  });
  it('odd old workouts do not break records', () => {
    const odd = [{ id: 'x', exercises: null }, { id: 'y', exercises: [null, { exerciseId: 'e', sets: 3 }, { exerciseId: 'f', sets: { a: { weightKg: '50', reps: '5', completed: true } } }] }] as any[];
    expect(() => computePersonalRecords(odd)).not.toThrow();
    expect(() => computeAllWorkoutsPRs(odd.slice(0, 1))).not.toThrow();
  });
});

describe('F23 coach insight', () => {
  const insight = (history: any[], profile: any = {}, prs = computePersonalRecords(history)) => {
    const exposures = muscle.calculateMuscleExposures(history, EXERCISES_MAP);
    return muscle.generateCoachInsight(muscle.buildTrainingRadar(history, EXERCISES_MAP), exposures, history, prs, { ...DEFAULT_USER_PROFILE, name: 'Alice Test', primaryGoal: 'strength', birthday: undefined, ...profile });
  };
  const recent = (hours: number, weightKg: number) => {
    const at = new Date(Date.now() - hours * 3_600_000).toISOString();
    const one = w('Push', hours, [CHEST], { startedAt: at, completedAt: at });
    one.exercises[0].sets.forEach((s: any) => (s.weightKg = weightKg));
    return one;
  };
  it('no workouts: greets by name and goal', () => {
    const i = insight([]);
    expect(i.title).toContain('Alice');
    expect(i.badge).toContain('Get stronger');
  });
  it('new record: mentions the new weight', () => {
    const i = insight([recent(2, 120), recent(100, 60), recent(200, 60)]);
    expect(JSON.stringify(i)).toMatch(/120/);
    expect(JSON.stringify(i)).toMatch(/PR|record/i);
  });
  it('birthday: celebrates today, not on another day', () => {
    const d = new Date();
    const iso = `1990-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T12:00:00`;
    expect(insight([recent(30, 60)], { birthday: iso })).toMatchObject({ category: 'celebration' });
    expect(insight([recent(30, 60)], { birthday: '1990-02-31x' }).badge).not.toMatch(/birthday/i);
  });
});
