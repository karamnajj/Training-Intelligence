/** TI-3 on the emulators, under the real rules: F1d, F1e, F2f, F6g, R3, R4, R5. Members have an unverified email. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import {
  Device, EMULATORS, MemoryStorage, adminAuth, adminDb, brokenRules, closeAll, cloudAccount, cloudIds, cloudWorkouts,
  newMember, openApp, realRules, sleep, until, useStorage, wipe, workout
} from './qa-support';
import { ODD_WORKOUTS } from './qa-odd-workouts';
import { WORKOUT_TEMPLATES } from '../src/lib/seedData';
import { changedProfileFields } from '../src/components/profile/profileForm';
import { exercisesFromPlan } from '../src/components/workout/exerciseTarget';
import { finishExercises, finishedSeconds } from '../src/components/workout/finishWorkout';

const PENDING = 'training_intel_pending_workouts_v2';
const onLine = (value: boolean) => Object.defineProperty(globalThis.navigator, 'onLine', { value, configurable: true });

/** What the finish window hands over, for a routine with one set of the first exercise done */
const finished = (id: string, uid: string): any => {
  const running = exercisesFromPlan(WORKOUT_TEMPLATES[2].exercises as any)
    .map((e, i) => ({ ...e, sets: e.sets.map((s, k) => (i + k ? s : { ...s, weightKg: 100, reps: 5, completed: true, completedAt: new Date().toISOString() })) }));
  const { exercises, summary } = finishExercises(running, []);
  const now = new Date().toISOString();
  return { id, userId: uid, name: 'Legs', startedAt: now, completedAt: now, durationSeconds: finishedSeconds(5), notes: '', totalVolumeKg: summary.volumeKg, totalSets: summary.setsDone, musclesTrained: summary.muscles, exercises, prCount: summary.records.length };
};

describe.skipIf(!EMULATORS)('TI-3 training data in the cloud', () => {
  beforeEach(async () => { await wipe(); await realRules(); onLine(true); });
  afterEach(async () => { await closeAll(); onLine(true); await realRules(); });

  type Member = { uid: string; email: string; password: string };
  const enter = async (m: Member, storage?: MemoryStorage): Promise<Device> => {
    const d = await openApp(undefined, storage);
    await d.signInQuietly(m.email, m.password);
    d.watch();
    await until('the first load', () => d.latest() && !d.latest().loading);
    await until('account setup', async () => (await cloudAccount(m.uid))?.legacyImportedAt);
    return d;
  };
  const pending = (s: MemoryStorage) => Object.keys(JSON.parse(s.getItem(PENDING) || '{}'));

  it('F1d changing the name keeps both stored pounds fields and every stored workout', async () => {
    const m = await newMember();
    for (const id of ['w_1', 'w_2']) await adminDb().doc(`users/${m.uid}/workouts/${id}`).set(workout(id, { userId: m.uid }));
    await (await enter(m)).close();
    await adminDb().doc(`users/${m.uid}`).set({ profile: { weightUnit: 'lbs', preferredUnit: 'lbs', name: 'Lena', primaryGoal: 'strength' } }, { merge: true });
    const before = { profile: (await cloudAccount(m.uid)).profile, workouts: await cloudWorkouts(m.uid) };

    const d = await enter(m);
    await until('the real profile', () => d.latest().profile?.weightUnit === 'lbs');
    const changes = changedProfileFields(d.latest().profile, { name: 'Lena Lift' });
    expect(changes).toEqual({ name: 'Lena Lift' });
    await d.api.updateProfile({ ...changes, updatedAt: new Date().toISOString() });
    await until('the new name', async () => (await cloudAccount(m.uid)).profile.name === 'Lena Lift');
    // customizedAt is the cloud store's own note that the person has edited the profile
    const { updatedAt: _a, name: _b, customizedAt: _e, ...now } = (await cloudAccount(m.uid)).profile;
    const { updatedAt: _c, name: _d, customizedAt: _f, ...was } = before.profile;
    expect(now).toEqual(was);
    expect(now).toMatchObject({ weightUnit: 'lbs', preferredUnit: 'lbs' });
    expect(await cloudWorkouts(m.uid)).toEqual(before.workouts);
    expect(d.notices).toEqual([]);
  });

  it('F1e an account made without a unit works, unverified, and stores kg', async () => {
    const d = await openApp();
    await d.api.register({ email: 'nora@example.test', username: 'Nora', password: 'secret123', primaryGoal: 'endurance', experienceLevel: 'beginner', trainingDaysPerWeek: 5 });
    const uid = d.auth.currentUser!.uid;
    expect((await adminAuth().getUser(uid)).emailVerified).toBe(false);
    expect((await cloudAccount(uid)).profile).toMatchObject({ name: 'Nora', primaryGoal: 'endurance', experienceLevel: 'beginner', trainingDaysPerWeek: 5, weightUnit: 'kg', preferredUnit: 'kg' });
    d.watch();
    await until('the first load', () => d.latest() && !d.latest().loading);
    await d.api.saveWorkout(workout('w_1'));
    await until('the workout in the cloud', async () => (await cloudIds(uid)).join() === 'w_1');
    expect(d.notices).toEqual([]);
  });

  it('F2f, R3 opening the app rewrites no stored workout, also not one with nothing done or an odd one', async () => {
    const m = await newMember();
    const undone = workout('w_undone', { userId: m.uid, totalSets: 0, totalVolumeKg: 0 });
    undone.exercises[0].sets = [1, 2, 3].map(i => ({ id: `s${i}`, setNumber: i, type: 'normal', weightKg: 0, reps: 0, completed: false }));
    await adminDb().doc(`users/${m.uid}/workouts/w_undone`).set(undone);
    for (const [, w] of ODD_WORKOUTS) await adminDb().collection(`users/${m.uid}/workouts`).add(JSON.parse(JSON.stringify(w)));
    const times = async () => (await adminDb().collection(`users/${m.uid}/workouts`).get()).docs.map(x => [x.id, x.updateTime.toMillis()]);
    const before = [await cloudWorkouts(m.uid), await times()];
    const d = await enter(m);
    await until('all in History', () => d.latest().workouts.length === ODD_WORKOUTS.length + 1);
    await d.api.syncAllData();
    await sleep(500);
    expect([await cloudWorkouts(m.uid), await times()]).toEqual(before);
    await d.api.saveWorkout({ ...d.latest().workouts.find((w: any) => w.id === 'w_undone'), name: 'Edited' }); // it can still be edited and deleted
    await until('the edit', async () => (await cloudWorkouts(m.uid)).some(w => w.name === 'Edited'));
    await d.api.deleteWorkout('w_undone');
    await until('the deletion', async () => !(await cloudIds(m.uid)).includes('w_undone'));
  });

  it('F6g a finished routine is accepted and holds no target', async () => {
    const m = await newMember();
    const d = await enter(m);
    await d.api.saveWorkout(finished('workout_1', m.uid));
    await until('it in the cloud', async () => (await cloudIds(m.uid)).length === 1);
    expect(JSON.stringify(await cloudWorkouts(m.uid))).not.toMatch(/target"|repMin|repMax|suggestedWeight/);
    await until('it on screen', () => d.ids().join() === 'workout_1');
  });

  it('R4 signed out: saving throws; signed in again, two tries give one workout', async () => {
    const m = await newMember();
    const d = await enter(m);
    const w = finished('workout_1', m.uid);
    await d.auth.signOut();
    await expect(d.api.saveWorkout(w)).rejects.toThrow(/signed out/i);
    await d.signInQuietly(m.email, m.password);
    await Promise.all([d.api.saveWorkout(w), d.api.saveWorkout(w)]);
    await until('it in the cloud', async () => (await cloudIds(m.uid)).length === 1);
    await sleep(400);
    expect(await cloudIds(m.uid)).toEqual(['workout_1']);
  });

  it('R4 the cloud refuses the workout: a notice, a copy on the device, and one workout after the retry', async () => {
    const m = await newMember();
    const d = await enter(m);
    await brokenRules({ workout: 'workout_1' });
    await d.api.saveWorkout(finished('workout_1', m.uid));
    await until('a notice', () => d.notices.length > 0);
    expect(pending(d.storage)).toHaveLength(1);
    expect(await cloudIds(m.uid)).toEqual([]);
    await realRules();
    const { storage } = d;
    await d.close();
    useStorage(storage);
    await enter(m, storage);
    await until('the retry', async () => (await cloudIds(m.uid)).join() === 'workout_1');
    await until('nothing left waiting', () => pending(storage).length === 0);
  });

  it('R5 finished offline: on screen at once, in the cloud once the connection is back', async () => {
    const m = await newMember();
    const d = await enter(m);
    await disableNetwork(d.db);
    onLine(false);
    await d.api.saveWorkout(finished('workout_1', m.uid));
    await until('it on screen', () => d.ids().includes('workout_1'), 2000);
    expect(await cloudIds(m.uid)).toEqual([]);
    onLine(true);
    await enableNetwork(d.db);
    await until('the upload', async () => (await cloudIds(m.uid)).join() === 'workout_1');
    await until('nothing left waiting', () => pending(d.storage).length === 0);
    expect((await cloudWorkouts(m.uid))[0]).toMatchObject({ totalSets: 1, totalVolumeKg: 500 });
  });

  it('R6 a second account sees nothing of the first', async () => {
    const [a, b] = [await newMember(), await newMember()];
    const da = await enter(a);
    await da.api.saveWorkout(finished('workout_1', a.uid));
    await until('it in the cloud', async () => (await cloudIds(a.uid)).length === 1);
    const { storage } = da;
    await da.close();
    const d = await enter(b, storage); // the same device
    await sleep(500);
    expect(d.ids()).toEqual([]);
    expect(await cloudIds(b.uid)).toEqual([]);
  });
});
