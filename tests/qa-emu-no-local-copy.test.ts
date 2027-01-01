/** TI-4 R8: this device can't keep the retry copy of a workout, so it only counts as saved once the cloud confirmed it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disableNetwork, enableNetwork, terminate } from 'firebase/firestore';
import {
  adminDb, brokenRules, closeAll, cloudAccount, cloudIds, cloudWorkouts, Device, EMULATORS, MemoryStorage, newMember, openApp, realRules, sleep, until, wipe, workout
} from './qa-support';

const PENDING = 'training_intel_pending_workouts_v2';

/** Storage that can be told to refuse writes, as a browser does when it is full or blocked */
class PickyStorage extends MemoryStorage {
  refuses = false;
  setItem(k: string, v: string) {
    if (this.refuses) throw new DOMException('refused', 'QuotaExceededError');
    super.setItem(k, v);
  }
}

/** Holds back the direct requests of this kind until let go: a slow network */
function holdRequests(kind: RegExp) {
  const real = globalThis.fetch;
  const waiting: Array<() => void> = [];
  vi.stubGlobal('fetch', (input: any, init: any) => {
    if (!kind.test(String(input?.url || input))) return real(input, init);
    return new Promise((resolve, reject) => waiting.push(() => real(input, init).then(resolve, reject)));
  });
  return { waiting, normal: () => vi.stubGlobal('fetch', real) };
}

describe.skipIf(!EMULATORS)('TI-4 R8 no local copy', () => {
  beforeEach(async () => { await wipe(); await realRules(); });
  afterEach(async () => { vi.unstubAllGlobals(); await closeAll(); await realRules(); });

  const enter = async (m: { uid: string; email: string; password: string }, storage = new PickyStorage()) => {
    const d = (await openApp(undefined, storage)) as Device & { storage: PickyStorage };
    await d.signInQuietly(m.email, m.password);
    d.watch();
    await until('the first load', () => d.latest() && !d.latest().loading);
    await until('account setup', async () => (await cloudAccount(m.uid))?.legacyImportedAt);
    return d;
  };
  const pending = (s: MemoryStorage) => Object.values(JSON.parse(s.getItem(PENDING) || '{}')) as any[];

  it('answers only when the cloud has it, also when Firestore itself has stopped', async () => {
    const m = await newMember();
    const d = await enter(m);
    d.storage.refuses = true;
    await d.api.saveWorkout(workout('w_1'));
    expect(await cloudIds(m.uid)).toEqual(['w_1']);
    await until('it on screen', () => d.ids().join() === 'w_1');
    await terminate(d.db); // as after "INTERNAL ASSERTION FAILED": every call fails until a reload
    await d.api.saveWorkout(workout('w_2'));
    await d.api.saveWorkout(workout('w_2', { name: 'Again' }));
    expect((await cloudWorkouts(m.uid)).map(w => [w.docId, w.name])).toEqual([['w_1', 'Push Day'], ['w_2', 'Again']]);
  });

  it('refused by the cloud: an error, and finishing again saves exactly one', async () => {
    const m = await newMember();
    const d = await enter(m);
    d.storage.refuses = true;
    await brokenRules({ allWrites: true });
    await expect(d.api.saveWorkout(workout('w_1'))).rejects.toThrow();
    await realRules();
    await d.api.saveWorkout(workout('w_1'));
    await sleep(500);
    expect(await cloudIds(m.uid)).toEqual(['w_1']);
  });

  it('no answer: an error within 10 s, and what arrives late neither doubles nor overwrites', async () => {
    const m = await newMember();
    const d = await enter(m);
    d.storage.refuses = true;
    const held = holdRequests(/:commit/);
    const start = Date.now();
    await expect(d.api.saveWorkout(workout('w_1', { name: 'First try' }))).rejects.toThrow(/cloud/i);
    expect(Date.now() - start).toBeLessThan(10_000);
    held.normal();
    await d.api.saveWorkout(workout('w_1', { name: 'Second try' }));
    held.waiting.forEach(go => go());
    await sleep(2500);
    expect((await cloudWorkouts(m.uid)).map(w => w.name)).toEqual(['Second try']);
  }, 30_000);

  it('a late try does not overwrite a newer save that did get its copy', async () => {
    const m = await newMember();
    const d = await enter(m);
    await d.api.saveWorkout(workout('w_1'));
    await until('it in the cloud', async () => (await cloudIds(m.uid)).length === 1 && pending(d.storage).length === 0);
    d.storage.refuses = true;
    const held = holdRequests(/:commit/);
    const late = d.api.saveWorkout(workout('w_1', { name: 'Older edit' })).catch(() => {});
    await until('the request', () => held.waiting.length > 0);
    held.normal();
    d.storage.refuses = false;
    await d.api.saveWorkout(workout('w_1', { name: 'Newer edit' }));
    await until('the newer one', async () => (await cloudWorkouts(m.uid))[0].name === 'Newer edit');
    held.waiting.forEach(go => go());
    await late;
    await sleep(500);
    expect((await cloudWorkouts(m.uid)).map(w => w.name)).toEqual(['Newer edit']);
  }, 30_000);

  it('an edit is confirmed too, replaces the old fields, and never brings back a workout deleted elsewhere', async () => {
    const m = await newMember();
    const d = await enter(m);
    await d.api.saveWorkout(workout('w_1', { notes: 'old note' }));
    await until('it in the cloud', async () => (await cloudIds(m.uid)).length === 1 && pending(d.storage).length === 0);
    d.storage.refuses = true;
    await d.api.saveWorkout(workout('w_1', { name: 'Edited' }));
    expect(await cloudWorkouts(m.uid)).toMatchObject([{ name: 'Edited' }]);
    expect((await cloudWorkouts(m.uid))[0].notes).toBeUndefined();
    await adminDb().doc(`users/${m.uid}/workouts/w_1`).delete();
    await until('the deletion here', () => d.ids().length === 0);
    await d.api.saveWorkout(workout('w_1', { name: 'Edited again' }));
    expect(await cloudIds(m.uid)).toEqual([]);
    expect(d.notices.join()).toMatch(/deleted on another device/);
  });

  it('an earlier edit is still waiting to upload: it can never land on top of the new one', async () => {
    const m = await newMember();
    const d = await enter(m);
    await d.api.saveWorkout(workout('w_1'));
    await until('it in the cloud', async () => (await cloudIds(m.uid)).length === 1 && pending(d.storage).length === 0);
    await disableNetwork(d.db);
    await d.api.saveWorkout(workout('w_1', { name: 'Offline edit' }));
    d.storage.refuses = true;
    await expect(d.api.saveWorkout(workout('w_1', { name: 'New edit' }))).rejects.toThrow(/earlier change/i);
    expect(pending(d.storage).map(w => w.name)).toEqual(['Offline edit']);
    await enableNetwork(d.db);
    await d.api.saveWorkout(workout('w_1', { name: 'New edit' }));
    await sleep(1000);
    expect((await cloudWorkouts(m.uid)).map(w => w.name)).toEqual(['New edit']);
  }, 30_000);

  /** The cloud copy looks an hour newer than anything saved here, as when another device's clock is ahead. */
  const cloudAhead = (uid: string) =>
    adminDb().doc(`users/${uid}/workouts/w_1`).update({ updatedAt: new Date(Date.now() + 3_600_000).toISOString() });
  const savedOnce = async (d: Device & { storage: PickyStorage }, uid: string) => {
    await d.api.saveWorkout(workout('w_1'));
    await until('it in the cloud', async () => (await cloudIds(uid)).length === 1 && pending(d.storage).length === 0);
  };

  it('R8c an earlier edit is still waiting and the cloud looks newer: refused all the same', async () => {
    const m = await newMember();
    const d = await enter(m);
    await savedOnce(d, m.uid);
    await disableNetwork(d.db);
    await d.api.saveWorkout(workout('w_1', { name: 'Offline edit' }));
    await cloudAhead(m.uid);
    d.storage.refuses = true;
    const start = Date.now();
    await expect(d.api.saveWorkout(workout('w_1', { name: 'New edit' }))).rejects.toThrow(/earlier change/i);
    expect(Date.now() - start).toBeLessThan(10_000);
    await enableNetwork(d.db);
    await d.api.saveWorkout(workout('w_1', { name: 'New edit' }));
    await sleep(1500);
    expect((await cloudWorkouts(m.uid)).map(w => w.name)).toEqual(['New edit']);
  }, 30_000);

  it('R8c two edits right after each other: the first, only just sent, never lands on the second', async () => {
    const m = await newMember();
    const d = await enter(m);
    await savedOnce(d, m.uid);
    await cloudAhead(m.uid);
    const first = d.api.saveWorkout(workout('w_1', { name: 'First edit' }));
    d.storage.refuses = true;
    await d.api.saveWorkout(workout('w_1', { name: 'Second edit' }));
    await first;
    await sleep(1500);
    expect((await cloudWorkouts(m.uid)).map(w => w.name)).toEqual(['Second edit']);
  }, 30_000);

  it('R8c Firestore has stopped with an earlier edit waiting: says to reload, and a reload brings them on', async () => {
    const m = await newMember();
    const d = await enter(m);
    await savedOnce(d, m.uid);
    await disableNetwork(d.db);
    await d.api.saveWorkout(workout('w_1', { name: 'Offline edit' }));
    await cloudAhead(m.uid);
    d.storage.refuses = true;
    await terminate(d.db);
    await expect(d.api.saveWorkout(workout('w_1', { name: 'New edit' }))).rejects.toThrow(/earlier change.*reload the page/i);
    expect((await cloudWorkouts(m.uid)).map(w => w.name)).toEqual(['Push Day']);
    d.storage.refuses = false;
    const again = await enter(m, d.storage);
    await until('nothing waiting', () => pending(d.storage).length === 0);
    d.storage.refuses = true;
    await again.api.saveWorkout(workout('w_1', { name: 'New edit' }));
    await sleep(1000);
    expect((await cloudWorkouts(m.uid)).map(w => w.name)).toEqual(['New edit']);
  }, 30_000);

  it('R8c Firestore stops while we wait for the earlier edit: also says to reload', async () => {
    const m = await newMember();
    const d = await enter(m);
    await savedOnce(d, m.uid);
    await disableNetwork(d.db);
    await d.api.saveWorkout(workout('w_1', { name: 'Offline edit' }));
    d.storage.refuses = true;
    const save = expect(d.api.saveWorkout(workout('w_1', { name: 'New edit' }))).rejects.toThrow(/earlier change.*reload the page/i);
    await sleep(1000);
    await terminate(d.db);
    await save;
  }, 30_000);

  it('signed out before it was saved: nothing is sent, and the next person gets nothing', async () => {
    const m = await newMember();
    const bob = await newMember();
    const d = await enter(m);
    d.storage.refuses = true;
    const held = holdRequests(/:(commit|batchGet)/);
    const save = d.api.saveWorkout(workout('w_1')).then(() => 'saved', () => 'refused');
    await until('the request', () => held.waiting.length > 0);
    await d.api.logout();
    held.normal();
    await d.signInQuietly(bob.email, bob.password);
    held.waiting.forEach(go => go());
    expect(await save).toBe('refused');
    expect([await cloudIds(m.uid), await cloudIds(bob.uid)]).toEqual([[], []]);
  }, 30_000);

  it('R8d Firestore has stopped: closing the live data and signing out work, and the next account gets its own', async () => {
    const ann = await newMember();
    const bob = await newMember();
    const d = await enter(ann);
    await savedOnce(d, ann.uid);
    await adminDb().doc(`users/${bob.uid}/workouts/b_1`).set({ ...workout('b_1', { name: 'Of Bob' }), userId: bob.uid });
    const close = d.api.subscribeToData({ onData: () => {} });
    await sleep(500);
    d.storage.refuses = true;
    // What one refused write does to it: this and every later call fail with an internal assertion
    await (d.db as any)._queue.enqueue(async () => { throw new Error('refused'); }).catch(() => {});
    expect(() => (d.db as any)._queue.enqueueAndForget(async () => {})).toThrow(/INTERNAL ASSERTION/);
    expect(close).not.toThrow();
    await d.api.logout();
    expect(d.auth.currentUser).toBeNull();
    await d.signInQuietly(bob.email, bob.password);
    const seen: any[] = [];
    const errors: string[] = [];
    let closeBob = () => {};
    expect(() => { closeBob = d.api.subscribeToData({ onData: data => seen.push(data), onError: e => errors.push(e.message) }); }).not.toThrow();
    await until('his data', () => seen.at(-1) && !seen.at(-1).loading);
    expect(seen.at(-1).workouts.map((w: any) => w.name)).toEqual(['Of Bob']);
    expect(JSON.stringify(seen)).not.toMatch(/Push Day/);
    await until('the advice', () => errors.length > 0);
    expect(errors.join()).toMatch(/reload/);
    expect(closeBob).not.toThrow();
    // The stopped client's connection is still open. A message arriving during a later test would
    // throw there with nobody listening, and vitest then reports a failed run.
    (d.db as any)._queue.enqueueAndForget = () => {};
  }, 30_000);

  it('with working storage nothing changes: it answers at once, offline, and uploads later', async () => {
    const m = await newMember();
    const d = await enter(m);
    await disableNetwork(d.db);
    const start = Date.now();
    await d.api.saveWorkout(workout('w_1'));
    expect(Date.now() - start).toBeLessThan(500);
    expect(pending(d.storage)).toHaveLength(1);
    await enableNetwork(d.db);
    await until('the upload', async () => (await cloudIds(m.uid)).join() === 'w_1');
  });
});
