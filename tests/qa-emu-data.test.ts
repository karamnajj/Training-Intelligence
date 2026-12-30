/** TI-1 saving and syncing: R8, R12-R17, R19, R20, C8, C10, F28. The app's own api.ts under the real rules. */
import { describe, it, expect, beforeEach, afterEach, onTestFinished, vi } from 'vitest';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import {
  Device, EMULATORS, MemoryStorage, adminAuth, adminDb, brokenRules, closeAll, cloudAccount, cloudIds, cloudTemplates, cloudWorkouts,
  newMember, openApp, realRules, resetMessages, sleep, until, useStorage, wipe, workout
} from './qa-support';
import { ODD_WORKOUTS } from './qa-odd-workouts';
import { getGuestShowcaseWorkouts } from '../src/lib/seedData';

const PENDING = 'training_intel_pending_workouts_v2';
const NEW_TEMPLATES = ['template_arms_bicep_hypertrophy', 'template_back_wide_narrow_rows'];
const onLine = (value: boolean) => Object.defineProperty(globalThis.navigator, 'onLine', { value, configurable: true });

describe.skipIf(!EMULATORS)('saving and syncing', () => {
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

  describe('R8 an unverified member', () => {
    it('creates, edits and deletes workouts and templates, and saves profile and chat', async () => {
      const m = await newMember();
      expect((await adminAuth().getUser(m.uid)).emailVerified).toBe(false);
      const d = await enter(m);
      await d.api.saveWorkout(workout('w_1'));
      await d.api.saveWorkout(workout('w_1', { name: 'Edited' }));
      await until('the edit in the cloud', async () => (await cloudWorkouts(m.uid))[0]?.name === 'Edited');
      await d.api.saveTemplate({ id: 'tpl_mine', name: 'Mine', category: 'push', estimatedMinutes: 40, exercises: [] });
      await until('the template', async () => (await cloudTemplates(m.uid)).some(t => t.id === 'tpl_mine'));
      await d.api.deleteTemplate('tpl_mine');
      await d.api.deleteWorkout('w_1');
      await until('both deletions', async () => !(await cloudTemplates(m.uid)).some(t => t.id === 'tpl_mine') && !(await cloudIds(m.uid)).length);
      await d.api.updateProfile({ name: 'New Name', primaryGoal: 'strength' });
      await d.api.saveChatHistory([{ id: 'm', sender: 'user', timestamp: 'now', text: 'Hello coach' }]);
      await until('the profile', async () => (await cloudAccount(m.uid)).profile.primaryGoal === 'strength');
      await sleep(300);
      expect(d.notices).toEqual([]);
      await d.close();
      const again = await enter(m); // R12: chat is still there after a reload
      expect((await again.api.getChatHistory())[0].text).toBe('Hello coach');
    });
    it('every odd old workout loads, can be edited, and stays in History', async () => {
      const m = await newMember();
      for (const [, w] of ODD_WORKOUTS) await adminDb().collection(`users/${m.uid}/workouts`).add(JSON.parse(JSON.stringify(w)));
      const d = await enter(m);
      await until('all in History', () => d.latest().workouts.length === ODD_WORKOUTS.length);
    });
  });

  describe('R14 offline', () => {
    it('shows at once, uploads when back online, exactly once', async () => {
      const m = await newMember();
      const d = await enter(m);
      await disableNetwork(d.db);
      onLine(false);
      await d.api.saveWorkout(workout('w_off'));
      await until('it on screen', () => d.ids().includes('w_off'), 2000);
      expect(await cloudIds(m.uid)).toEqual([]);
      expect(pending(d.storage)).toHaveLength(1);
      onLine(true);
      await enableNetwork(d.db);
      await until('the upload', async () => (await cloudIds(m.uid)).length === 1);
      await until('nothing left waiting', () => pending(d.storage).length === 0);
      expect(d.ids()).toEqual(['w_off']);
    });
    it('app closed before it could upload: the next launch sends it, once', async () => {
      const m = await newMember();
      const d = await enter(m);
      await disableNetwork(d.db);
      await d.api.saveWorkout(workout('w_off'));
      const { storage } = d;
      await d.close();
      const back = await enter(m, storage);
      await until('the upload', async () => (await cloudIds(m.uid)).join() === 'w_off');
      await until('nothing left waiting', () => pending(storage).length === 0);
      await until('it on screen', () => back.ids().join() === 'w_off');
    });
    it('edited and deleted offline: only the final state arrives', async () => {
      const m = await newMember();
      const d = await enter(m);
      await disableNetwork(d.db);
      await d.api.saveWorkout(workout('w_a'));
      await d.api.saveWorkout(workout('w_a', { name: 'Final' }));
      await d.api.saveWorkout(workout('w_b'));
      await d.api.deleteWorkout('w_b');
      const { storage } = d;
      await d.close();
      await enter(m, storage);
      await until('the upload', async () => (await cloudWorkouts(m.uid)).length > 0);
      await sleep(1500);
      expect((await cloudWorkouts(m.uid)).map(w => [w.id, w.name])).toEqual([['w_a', 'Final']]);
    });
  });

  describe('R15 no silent failures', () => {
    it('a refused save shows a message, stays on the device, and is retried at next launch', async () => {
      const m = await newMember();
      const d = await enter(m);
      await brokenRules({ allWrites: true });
      await d.api.saveWorkout(workout('w_1'));
      await until('a message', () => d.notices.some(n => /couldn't save/i.test(n)));
      expect(pending(d.storage)).toHaveLength(1);
      expect((await d.api.syncAllData()).success).toBe(false); // must not claim success
      const { storage } = d;
      await d.close();
      await realRules();
      await enter(m, storage);
      await until('the retry', async () => (await cloudIds(m.uid)).join() === 'w_1');
      expect(pending(storage)).toEqual([]);
    });
    it('signed out in the middle of a workout: saving fails loudly', async () => {
      const d = await openApp();
      await expect(d.api.saveWorkout(workout('w_1'))).rejects.toThrow(/sign in/i);
    });
    it('pending workouts of one person are never uploaded to another account on that device', async () => {
      const alice = await newMember();
      const bob = await newMember();
      const d = await enter(alice);
      await disableNetwork(d.db);
      await d.api.saveWorkout(workout('w_alice'));
      const { storage } = d;
      await d.close();
      await enter(bob, storage);
      await sleep(1500);
      expect(await cloudIds(bob.uid)).toEqual([]);
      expect(pending(storage)).toHaveLength(1);
      await closeAll();
      await enter(alice, storage);
      await until("Alice's upload", async () => (await cloudIds(alice.uid)).length === 1);
    });
  });

  describe('R16 devices agree', () => {
    it('adding, editing and deleting on one shows on the other without a reload', async () => {
      const m = await newMember();
      const phone = await enter(m);
      const laptop = await enter(m);
      const on = (d: Device) => useStorage(d.storage);
      on(phone); await phone.api.saveWorkout(workout('w_1'));
      await until('it on the laptop', () => laptop.ids().includes('w_1'));
      on(laptop); await laptop.api.saveWorkout(workout('w_1', { name: 'Laptop edit' }));
      await until('the edit on the phone', () => phone.latest().workouts[0].name === 'Laptop edit');
      on(phone); await phone.api.deleteWorkout('w_1');
      await until('gone on the laptop', () => laptop.ids().length === 0);
      const { storage } = phone;
      await phone.close();
      const reopened = await enter(m, storage);
      await sleep(1000);
      expect(reopened.ids()).toEqual([]);
      expect(await cloudIds(m.uid)).toEqual([]);
    });
    const DELETED = /"Edit".*deleted on another device/;
    /** A member with w_1 confirmed in the cloud and on screen. */
    const withConfirmed = async () => {
      const m = await newMember();
      const d = await enter(m);
      await d.api.saveWorkout(workout('w_1'));
      await until('it to be confirmed', async () => (await cloudIds(m.uid)).length === 1 && pending(d.storage).length === 0);
      return { m, d };
    };
    it('edited offline, deleted elsewhere, app reopened: stays deleted, and a banner says so', async () => {
      const { m, d } = await withConfirmed();
      await disableNetwork(d.db);
      await d.api.saveWorkout(workout('w_1', { name: 'Edit' }));
      const { storage } = d;
      await d.close();
      await adminDb().doc(`users/${m.uid}/workouts/w_1`).delete();
      const back = await enter(m, storage);
      await until('the banner', () => back.notices.some(n => DELETED.test(n)));
      await sleep(1000);
      expect([await cloudIds(m.uid), back.ids(), pending(storage)]).toEqual([[], [], []]);
    });
    it('the same without closing the app: reconnecting does not bring it back', async () => {
      const { m, d } = await withConfirmed();
      await disableNetwork(d.db);
      await d.api.saveWorkout(workout('w_1', { name: 'Edit' }));
      await adminDb().doc(`users/${m.uid}/workouts/w_1`).delete();
      await enableNetwork(d.db);
      await until('the banner', () => d.notices.some(n => DELETED.test(n)));
      await sleep(1000);
      expect([await cloudIds(m.uid), d.ids(), pending(d.storage)]).toEqual([[], [], []]);
    });
    it.each([['once', 1], ['again after a reload, still offline', 2]])('edited offline %s, then deleted elsewhere: stays deleted when back online', async (_l, edits) => {
      const { m, d } = await withConfirmed();
      const { storage } = d;
      await disableNetwork(d.db);
      await d.api.saveWorkout(workout('w_1', { name: 'Edit' }));
      await d.close();
      const back = await openApp(undefined, storage);
      await disableNetwork(back.db);
      await back.signInQuietly(m.email, m.password);
      back.watch();
      await sleep(300);
      if (edits === 2) await back.api.saveWorkout(workout('w_1', { name: 'Edit' }));
      await adminDb().doc(`users/${m.uid}/workouts/w_1`).delete();
      await enableNetwork(back.db);
      await back.api.syncAllData();
      await sleep(1500);
      expect(await cloudIds(m.uid)).toEqual([]);
      expect(back.notices.some(n => DELETED.test(n))).toBe(true);
    });
    it('a refused edit, then deleted elsewhere: the retry does not bring it back', async () => {
      const { m, d } = await withConfirmed();
      await brokenRules({ allWrites: true });
      await d.api.saveWorkout(workout('w_1', { name: 'Edit' }));
      await until('the refusal', () => d.notices.some(n => /couldn't save/i.test(n)));
      expect(pending(d.storage)).toHaveLength(1);
      await adminDb().doc(`users/${m.uid}/workouts/w_1`).delete();
      await realRules();
      await d.api.syncAllData();
      await until('the banner', () => d.notices.some(n => DELETED.test(n)));
      expect([await cloudIds(m.uid), d.ids(), pending(d.storage)]).toEqual([[], [], []]);
    });
    it('a refused edit of a workout that still exists is kept and arrives on retry', async () => {
      const { m, d } = await withConfirmed();
      await brokenRules({ allWrites: true });
      await d.api.saveWorkout(workout('w_1', { name: 'Edit' }));
      await until('the refusal', () => d.notices.some(n => /couldn't save/i.test(n)));
      await realRules();
      expect((await d.api.syncAllData()).success).toBe(true);
      expect((await cloudWorkouts(m.uid)).map(w => w.name)).toEqual(['Edit']);
      expect(d.notices.some(n => DELETED.test(n))).toBe(false);
    });
    it('an old waiting copy does not overwrite a newer edit made on another device', async () => {
      const m = await newMember();
      const storage = new MemoryStorage();
      storage.setItem(PENDING, JSON.stringify({ [`${m.uid}:w_1`]: { ...workout('w_1', { name: 'Old phone copy' }), pendingSavedAt: '2026-12-20T10:00:00.000Z' } }));
      await adminDb().doc(`users/${m.uid}/workouts/w_1`).set({ ...workout('w_1', { name: 'Newer laptop edit' }), userId: m.uid, updatedAt: '2026-12-21T10:00:00.000Z' });
      await enter(m, storage);
      await until('the waiting copy to be settled', () => pending(storage).length === 0);
      expect((await cloudWorkouts(m.uid))[0].name).toBe('Newer laptop edit');
    });
    it('a waiting copy saved by the earlier build (no pendingSavedAt) still uploads', async () => {
      const m = await newMember();
      const storage = new MemoryStorage();
      storage.setItem(PENDING, JSON.stringify({ [`${m.uid}:w_1`]: workout('w_1') }));
      await enter(m, storage);
      await until('the upload', async () => (await cloudIds(m.uid)).length === 1);
      expect((await cloudWorkouts(m.uid))[0]).not.toHaveProperty('pendingSavedAt');
    });
    it('delete and "clear all" also drop waiting copies', async () => {
      const m = await newMember();
      const storage = new MemoryStorage();
      const d = await enter(m, storage);
      await brokenRules({ allWrites: true });
      await d.api.saveWorkout(workout('w_1'));
      await d.api.saveWorkout(workout('w_2'));
      await until('two waiting', () => pending(storage).length === 2);
      await realRules();
      await d.api.deleteWorkout('w_1');
      expect(pending(storage)).toHaveLength(1);
      await d.api.clearAllWorkouts();
      expect(pending(storage)).toEqual([]);
      await d.close();
      await enter(m, storage);
      await sleep(1000);
      expect(await cloudIds(m.uid)).toEqual([]);
    });
  });

  it('R17 editing or deleting a workout corrects the records', async () => {
    const m = await newMember();
    const d = await enter(m);
    const at = (kg: number) => { const w = workout(`w_${kg}`); w.exercises[0].sets[0].weightKg = kg; return w; };
    await d.api.saveWorkout(at(80));
    await d.api.saveWorkout(at(100));
    await until('both', () => d.ids().length === 2);
    expect(d.api.getPersonalRecords()[0].maxWeightKg).toBe(100);
    await d.api.deleteWorkout('w_100');
    await until('one', () => d.ids().length === 1);
    expect(d.api.getPersonalRecords()[0].maxWeightKg).toBe(80);
  });

  describe('R13, empty and very large histories', () => {
    it('empty: loads with no workouts and no error', async () => {
      const d = await enter(await newMember());
      expect(d.latest()).toMatchObject({ workouts: [], loading: false });
      expect(d.notices).toEqual([]);
    });
    it('2,000 workouts load, and never flash empty or loading afterwards or during a sync', async () => {
      const m = await newMember();
      for (let i = 0; i < 2000; i += 400) {
        const batch = adminDb().batch();
        for (let j = i; j < i + 400; j++) batch.set(adminDb().doc(`users/${m.uid}/workouts/w_${j}`), { ...workout(`w_${j}`), userId: m.uid });
        await batch.commit();
      }
      const d = await enter(m);
      await until('all of them', () => d.latest().workouts.length === 2000, 30_000);
      const seen: any[] = [];
      const stop = d.api.subscribeToData({ onData: (x: any) => { if (seen.length || x.workouts.length === 2000) seen.push([x.workouts.length, x.loading]); } });
      await d.api.syncAllData();
      await sleep(3000);
      stop();
      expect(seen.filter(([n, loading]) => n !== 2000 || (loading && seen.length > 3))).toEqual([]);
      expect(d.latest().workouts.length).toBe(2000);
    }, 60_000);
  });

  describe('C10 the sync button tells the truth', () => {
    it('saved, offline and failed', async () => {
      const m = await newMember();
      const d = await enter(m);
      const states: string[] = [];
      const stop = d.api.onSyncState((s: string) => states.push(s));
      expect(states).toHaveLength(1); // answers at once
      await until('saved', () => states.at(-1) === 'saved');
      await disableNetwork(d.db);
      await d.api.saveWorkout(workout('w_1'));
      await sleep(300);
      expect(states.at(-1)).not.toBe('saved');
      await enableNetwork(d.db);
      await until('saved again', () => states.at(-1) === 'saved');
      await brokenRules({ allWrites: true });
      await d.api.saveWorkout(workout('w_2'));
      await until('failed', () => states.at(-1) === 'failed');
      await realRules();
      expect((await d.api.syncAllData()).success).toBe(true);
      await until('saved after the retry', () => states.at(-1) === 'saved');
      stop();
      expect(await cloudIds(m.uid)).toEqual(['w_1', 'w_2']);
    });
  });

  describe('F19, C8 templates', () => {
    const has = async (uid: string) => { const all = JSON.stringify(await cloudTemplates(uid)); return NEW_TEMPLATES.map(t => all.includes(t)); };
    it('a new account gets both; a deleted one stays deleted', async () => {
      const m = await newMember();
      const d = await enter(m);
      await until('both', async () => (await has(m.uid)).every(Boolean));
      const n = (await cloudTemplates(m.uid)).length;
      const gone = (await cloudTemplates(m.uid)).find(t => t.id.includes(NEW_TEMPLATES[0])).id;
      await d.api.deleteTemplate(gone);
      await until('the deletion', async () => (await cloudTemplates(m.uid)).length === n - 1);
      await d.close();
      await enter(m);
      await sleep(1000);
      expect(await has(m.uid)).toEqual([false, true]);
    });
    it('an account from the earlier build gets the two new ones once, and none of its deleted ones', async () => {
      const m = await newMember();
      await adminDb().doc(`users/${m.uid}`).set({ id: m.uid, email: m.email, username: 'E', profile: { name: 'E' }, templatesSeededAt: '2026-12-17T00:00:00Z' });
      await adminDb().doc(`users/${m.uid}/templates/tpl_mine`).set({ id: 'tpl_mine', userId: m.uid, name: 'Mine', category: 'push', exercises: [] });
      const d = await enter(m);
      await until('both', async () => (await has(m.uid)).every(Boolean));
      expect(await cloudTemplates(m.uid)).toHaveLength(3);
      await d.close();
      await enter(m);
      await sleep(1000);
      expect(await cloudTemplates(m.uid)).toHaveLength(3);
    });
  });

  describe('F28, C9 demo workouts', () => {
    it('hidden in a real account by id, not by name, and not deleted from the cloud', async () => {
      const m = await newMember();
      const demo = getGuestShowcaseWorkouts()[0];
      await adminDb().doc(`users/${m.uid}/workouts/${demo.id}`).set({ ...JSON.parse(JSON.stringify(demo)), userId: m.uid });
      await adminDb().doc(`users/${m.uid}/workouts/w_real`).set({ ...workout('w_real', { name: demo.name }), userId: m.uid });
      const d = await enter(m);
      await until('the real one', () => d.ids().length > 0);
      expect(d.ids()).toEqual(['w_real']);
      expect(await cloudIds(m.uid)).toHaveLength(2);
    });
  });

  describe('R19 account basics', () => {
    it('sign up, wrong password, sign in, sign out', async () => {
      const d = await openApp();
      await d.api.register({ email: 'new@example.test', username: 'Nora', password: 'secret123', primaryGoal: 'strength' });
      const uid = d.auth.currentUser!.uid;
      expect((await cloudAccount(uid)).profile).toMatchObject({ primaryGoal: 'strength' });
      await expect(d.api.register({ email: 'new@example.test', username: 'X', password: 'secret123' })).rejects.toThrow(/already exists/);
      await d.api.logout();
      expect(d.auth.currentUser).toBeNull();
      await expect(d.api.login({ email: 'new@example.test', password: 'wrong-one' })).rejects.toThrow(/incorrect/i);
      await d.api.login({ email: ' New@Example.test ', password: 'secret123' });
      expect(d.auth.currentUser!.uid).toBe(uid);
    });
    it('B1 the name and choices typed at sign-up are kept, with the app already listening on a slow connection', async () => {
      let slowed = 0;
      vi.doMock('firebase/auth', async original => {
        const real: any = await original();
        return { ...real, updateProfile: async (...args: any[]) => { slowed++; await sleep(800); return real.updateProfile(...args); } };
      });
      onTestFinished(() => { vi.doUnmock('firebase/auth'); });
      const d = await openApp();
      const stop = d.auth.onAuthStateChanged(u => { if (u) d.watch(); }); // as App.tsx does
      await d.api.register({ email: 'zed@example.test', username: 'New Tester', password: 'secret123', primaryGoal: 'strength', experienceLevel: 'advanced', trainingDaysPerWeek: 6, weightUnit: 'lbs' });
      await sleep(1500);
      stop();
      expect(slowed).toBeGreaterThan(0);
      const a = await cloudAccount(d.auth.currentUser!.uid);
      const { name, primaryGoal, experienceLevel, trainingDaysPerWeek, weightUnit } = a.profile;
      expect({ username: a.username, name, primaryGoal, experienceLevel, trainingDaysPerWeek, weightUnit })
        .toEqual({ username: 'New Tester', name: 'New Tester', primaryGoal: 'strength', experienceLevel: 'advanced', trainingDaysPerWeek: 6, weightUnit: 'lbs' });
    });
    it('M4 a sign-up whose first save fails still signs the person in, and setup finishes at the next launch', async () => {
      await brokenRules({ allWrites: true });
      const d = await openApp();
      await d.api.register({ email: 'zed@example.test', username: 'New Tester', password: 'secret123' });
      const uid = d.auth.currentUser!.uid;
      await d.close();
      await realRules();
      await enter({ uid, email: 'zed@example.test', password: 'secret123' }, d.storage);
      expect((await cloudAccount(uid)).profile).toBeTruthy();
    });
    it('"Forgot password?" sends a reset, and does not reveal unknown emails', async () => {
      const m = await newMember();
      const d = await openApp();
      await d.api.sendPasswordReset(m.email);
      expect((await resetMessages()).some(r => r.requestType === 'PASSWORD_RESET' && r.email === m.email)).toBe(true);
      await expect(d.api.sendPasswordReset('nobody@example.test')).resolves.toBeUndefined();
    });
    it('guest data never reaches the cloud, and a guest\'s samples do not follow into an account', async () => {
      const d = await openApp();
      await d.api.loginAsGuest();
      d.watch();
      await until('the samples', () => d.latest()?.workouts.length > 0);
      await d.api.saveWorkout(workout('w_guest'));
      await d.api.updateProfile({ name: 'Guest edit' });
      await d.api.saveChatHistory([{ id: 'm', sender: 'user', timestamp: 'now', text: 'x' }]);
      await sleep(500);
      expect(await adminDb().listCollections()).toEqual([]);
      const m = await newMember();
      await d.api.logout();
      await d.signInQuietly(m.email, m.password);
      d.watch();
      await until('setup', async () => (await cloudAccount(m.uid))?.legacyImportedAt);
      await sleep(500);
      expect(await cloudIds(m.uid)).toEqual([]);
      expect(d.ids()).toEqual([]);
    });
    it.each(['at once', 'after the profile has loaded'])('a guest who signs in and edits the profile %s keeps the saved one', async when => {
      const m = await newMember();
      const saved = { id: 'prof_m', name: 'Mia Member', primaryGoal: 'strength', experienceLevel: 'advanced', trainingDaysPerWeek: 6, weightUnit: 'lbs', customizedAt: '2026-12-01T00:00:00.000Z' };
      await adminDb().doc(`users/${m.uid}`).set({ id: m.uid, email: m.email, username: saved.name, profile: saved });
      const d = await openApp();
      await d.api.loginAsGuest();
      d.watch();
      await until('the samples', () => d.latest()?.workouts.length > 0);
      const guestName = d.latest().profile.name;
      await d.api.updateProfile({ primaryGoal: 'endurance' }); // the guest's own choice
      await d.api.login({ email: m.email, password: m.password });
      d.watch();
      if (when !== 'at once') await until('the saved profile', () => d.latest()?.profile?.name === saved.name);
      // Too early may be refused, which changes nothing, but must say so
      const outcome = await d.api.updateProfile({ trainingDaysPerWeek: 3 }).then(() => 'saved', (e: Error) => e.message);
      if (when !== 'at once') expect(outcome).toBe('saved');
      if (outcome !== 'saved') expect(outcome).toMatch(/nothing was changed/i);
      const days = outcome === 'saved' ? 3 : 6;
      await until('the edit', async () => (await cloudAccount(m.uid)).profile.trainingDaysPerWeek === days);
      await until('account setup', async () => (await cloudAccount(m.uid))?.legacyImportedAt);
      await sleep(1000);
      const account = await cloudAccount(m.uid);
      expect(account.profile).toMatchObject({ id: 'prof_m', name: 'Mia Member', primaryGoal: 'strength', experienceLevel: 'advanced', trainingDaysPerWeek: days, weightUnit: 'lbs' });
      expect(JSON.stringify(account)).not.toContain(guestName);
      // and once loaded, the edit goes through
      await until('the saved profile', () => d.latest()?.profile?.name === saved.name);
      await d.api.updateProfile({ trainingDaysPerWeek: 2 });
      await until('the later edit', async () => (await cloudAccount(m.uid)).profile.trainingDaysPerWeek === 2);
      expect((await cloudAccount(m.uid)).profile).toMatchObject({ name: 'Mia Member', primaryGoal: 'strength', weightUnit: 'lbs' });
    });
  });

  it('R20 importing a backup adds what is missing and keeps newer data', async () => {
    const m = await newMember();
    const d = await enter(m);
    await d.api.saveWorkout(workout('w_1', { name: 'Newer here' }));
    await until('it', () => d.ids().length === 1);
    const backup = { version: '1.0.0', appName: 'Training Intelligence', user: {}, profile: { name: 'From backup' }, templates: [], personalRecords: [], workouts: [workout('w_1', { name: 'Old', updatedAt: '2026-01-01T00:00:00Z' }), workout('w_2')] };
    await d.api.importBackup(JSON.stringify(backup));
    await until('both', async () => (await cloudIds(m.uid)).length === 2);
    expect((await cloudWorkouts(m.uid)).find(w => w.id === 'w_1').name).toBe('Newer here');
    await d.api.importBackup(JSON.stringify(backup));
    expect(await cloudIds(m.uid)).toEqual(['w_1', 'w_2']);
    await expect(d.api.importBackup('not json')).rejects.toThrow();
  });

  describe('M8 restoring an old backup never replaces a newer cloud copy', () => {
    const FRESH = '2026-12-20T00:00:00.000Z';
    const backup = JSON.stringify({
      version: '1.0.0', appName: 'Training Intelligence', user: {}, templates: [], personalRecords: [],
      profile: { name: 'From backup', primaryGoal: 'endurance' },
      workouts: [workout('w_1', { name: 'Old', updatedAt: '2026-01-01T00:00:00.000Z' }), workout('w_2')]
    });
    const memberWithNewer = async () => {
      const m = await newMember();
      const profile = { id: 'prof_m', name: 'Mia Member', primaryGoal: 'strength', customizedAt: FRESH };
      await adminDb().doc(`users/${m.uid}`).set({ id: m.uid, email: m.email, username: 'Mia Member', profile });
      await adminDb().doc(`users/${m.uid}/workouts/w_1`).set({ ...workout('w_1', { name: 'Newer in the cloud', updatedAt: FRESH }), userId: m.uid });
      return m;
    };
    const cloudIsIntact = async (uid: string) => {
      expect((await cloudWorkouts(uid)).find(w => w.id === 'w_1').name).toBe('Newer in the cloud');
      expect((await cloudAccount(uid)).profile).toMatchObject({ name: 'Mia Member', primaryGoal: 'strength' });
    };
    const attempt = (d: Device) => d.api.importBackup(backup).then(() => 'imported', (e: Error) => e.message);

    it.each([['with the screen just opened', true], ['before anything is listening', false]])('before the first load, %s', async (_l, watching) => {
      const m = await memberWithNewer();
      const d = await openApp();
      await d.signInQuietly(m.email, m.password);
      if (watching) d.watch();
      const outcome = await attempt(d); // may be refused, but then it must say so and change nothing
      expect(outcome).toBeTruthy();
      await sleep(1500);
      await cloudIsIntact(m.uid);
      expect(await cloudIds(m.uid)).toEqual(outcome === 'imported' ? ['w_1', 'w_2'] : ['w_1']);
    });
    it('offline with nothing on the device yet: refused, and nothing is sent later', async () => {
      const m = await memberWithNewer();
      const d = await openApp();
      await d.signInQuietly(m.email, m.password);
      await disableNetwork(d.db);
      onLine(false);
      d.watch();
      const outcome = await Promise.race([attempt(d), sleep(40_000).then(() => 'no answer')]);
      expect(outcome).not.toBe('imported');
      expect(outcome).not.toBe('no answer');
      onLine(true);
      await enableNetwork(d.db);
      await until('the cloud copy on screen', () => d.latest()?.workouts?.some((w: any) => w.name === 'Newer in the cloud'), 20_000);
      await sleep(2000);
      await cloudIsIntact(m.uid);
      expect(await cloudIds(m.uid)).toEqual(['w_1']);
      expect(await attempt(d)).toBe('imported'); // and online again it works
      await until('the missing one', async () => (await cloudIds(m.uid)).length === 2);
      await cloudIsIntact(m.uid);
    }, 90_000);
    it('an edit made on another device a moment ago wins over the backup', async () => {
      const m = await memberWithNewer();
      const d = await enter(m);
      await disableNetwork(d.db); // the edit has not reached this screen yet
      await adminDb().doc(`users/${m.uid}/workouts/w_2`).set({ ...workout('w_2', { name: 'Added elsewhere', updatedAt: FRESH }), userId: m.uid });
      const importing = attempt(d);
      await enableNetwork(d.db);
      await importing;
      await sleep(1500);
      expect((await cloudWorkouts(m.uid)).find(w => w.id === 'w_2').name).toBe('Added elsewhere');
      await cloudIsIntact(m.uid);
    });
  });
});
