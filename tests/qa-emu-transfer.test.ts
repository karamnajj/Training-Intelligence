/** TI-1 moving people from the two old servers: R2-R7, C9. Real server, real api.ts, two stand-in old servers. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getIdToken } from 'firebase/auth';
import {
  EMULATORS, MemoryStorage, RunningServer, adminAuth, adminDb, brokenRules, closeAll, cloudAccount, cloudIds, cloudTemplates, cloudWorkouts,
  newMember, openApp, realRules, sleep, startServer, until, wipe, workout
} from './qa-support';
import { NOT_TESTED, OLD_IDS, REFUSED_IDS, TestOldServer, oldWorkout, privateTransferTests, type OldServer } from './qa-old-server';
import { ODD_WORKOUTS } from './qa-odd-workouts';
import { getGuestShowcaseWorkouts } from '../src/lib/seedData';

const EMAIL = 'old.member@example.test';
const PASSWORD = 'oldpass1';
const OTHER = () => ({ id: OLD_IDS.other, email: 'other@example.test', password: 'otherpass', workouts: [oldWorkout('w_other_private')] });
const chatHistory = [{ id: 'm1', sender: 'user', timestamp: '2026-11-01T00:00:00Z', text: 'Old chat' }];
const profile = { id: `prof_${OLD_IDS.fourChars}`, name: 'Olga Old', primaryGoal: 'strength', experienceLevel: 'advanced', trainingDaysPerWeek: 5, weightUnit: 'kg' };
const customTemplate = { id: 'tpl_custom', name: 'My Arm Day', category: 'arms', estimatedMinutes: 40, exercises: [{ exerciseId: 'barbell_bench_press', exerciseName: 'Bench', repMin: 5, repMax: 8 }] };

describe.skipIf(!EMULATORS)('transfer from the old servers', () => {
  let studio: OldServer;
  let render: OldServer;
  let server: RunningServer;

  const start = async () => {
    server = await startServer({ LEGACY_SERVER_URLS: `aistudio=${studio.url},render=${render.url}` });
  };
  beforeEach(async () => {
    await wipe();
    await realRules();
    studio = await new TestOldServer([OTHER(), { id: OLD_IDS.fourChars, email: EMAIL, password: PASSWORD, username: 'Olga Old', profile, workouts: [oldWorkout('w_studio'), oldWorkout('w_shared')], templates: [customTemplate], chatHistory }]).start();
    render = await new TestOldServer([OTHER(), { id: OLD_IDS.sixChars, email: EMAIL, password: PASSWORD, username: 'Olga Old', profile, workouts: [oldWorkout('w_render'), oldWorkout('w_shared')], templates: [{ ...customTemplate, id: 'tpl_other_id' }] }]).start();
    await start();
  });
  afterEach(async () => {
    await closeAll();
    await server?.stop();
    await studio.stop();
    await render.stop();
    await realRules();
  });

  const uidOf = async (email = EMAIL) => (await adminAuth().getUserByEmail(email)).uid;
  const sources = async (uid: string) => Object.keys((await cloudAccount(uid))?.legacyServerSources || {}).sort();
  const done = (uid: string, ...names: string[]) => until(`${names} marked as moved`, async () => (await sources(uid)).join() === [...names].sort().join(), 20_000);
  /** Signs in, waits for the transfer and closes the app. */
  const signIn = async (names: string[], password = PASSWORD, storage?: MemoryStorage) => {
    const app = await openApp(server.url, storage);
    await app.api.login({ email: EMAIL, password });
    const uid = await uidOf();
    if (names.length) await done(uid, ...names);
    return { app, uid };
  };

  describe('R2 email accounts', () => {
    it('first sign-in with the old password brings everything from both servers, each workout once', async () => {
      const { app, uid } = await signIn(['aistudio', 'render']);
      expect((await adminAuth().getUser(uid)).emailVerified).toBe(false);
      expect(await cloudIds(uid)).toEqual(['w_render', 'w_shared', 'w_studio']);
      expect((await cloudTemplates(uid)).filter(t => t.name === 'My Arm Day')).toHaveLength(1);
      expect((await cloudAccount(uid)).profile).toMatchObject({ primaryGoal: 'strength', experienceLevel: 'advanced', trainingDaysPerWeek: 5 });
      expect((await app.api.getChatHistory()).map((m: any) => m.text)).toEqual(['Old chat']);
      expect((await cloudAccount(uid)).legacyMovedIds.sort()).toEqual(['w_render', 'w_shared', 'w_studio']);
      app.watch();
      await until('History to show them', () => app.ids().length === 3);
      expect(app.notices).toEqual([]);
    });
    it('a workout on both servers keeps the newer copy, whichever server has it', async () => {
      studio.accounts[1].workouts = [oldWorkout('w_a', { name: 'newer', updatedAt: '2026-12-10T00:00:00Z' }), oldWorkout('w_b', { name: 'older', updatedAt: '2026-12-01T00:00:00Z' })];
      render.accounts[1].workouts = [oldWorkout('w_a', { name: 'older', updatedAt: '2026-12-01T00:00:00Z' }), oldWorkout('w_b', { name: 'newer', updatedAt: '2026-12-10T00:00:00Z' })];
      const { uid } = await signIn(['aistudio', 'render']);
      expect((await cloudWorkouts(uid)).map(w => [w.id, w.name]).sort()).toEqual([['w_a', 'newer'], ['w_b', 'newer']]);
    });
    it('without dates it keeps the copy with more finished sets', async () => {
      studio.accounts[1].workouts = [oldWorkout('w_a', {}, 2)];
      render.accounts[1].workouts = [oldWorkout('w_a', {}, 5)];
      const { uid } = await signIn(['aistudio', 'render']);
      expect((await cloudWorkouts(uid))[0].exercises[0].sets).toHaveLength(5);
    });
    it('oddly shaped old workouts all arrive and show in History', async () => {
      const odd = ODD_WORKOUTS.map(([, w]) => JSON.parse(JSON.stringify(w)));
      studio.accounts[1].workouts = odd;
      render.accounts[1].workouts = [];
      const { app, uid } = await signIn(['aistudio', 'render']);
      expect(await cloudIds(uid)).toHaveLength(odd.length);
      app.watch();
      await until('all of them in History', () => app.ids().length === odd.length);
    });
    it('demo workouts are left behind, a real one with a demo name comes across (C9)', async () => {
      const demo = getGuestShowcaseWorkouts();
      studio.accounts[1].workouts = [...demo, oldWorkout('w_real', { name: demo[0].name })];
      render.accounts[1].workouts = [];
      const { uid } = await signIn(['aistudio', 'render']);
      expect(await cloudIds(uid)).toEqual(['w_real']);
    });
    it('a large history (1,200 workouts) arrives complete', async () => {
      studio.accounts[1].workouts = Array.from({ length: 1200 }, (_, i) => oldWorkout(`w_${i}`));
      const { uid } = await signIn(['aistudio', 'render']);
      expect(await cloudIds(uid)).toHaveLength(1202);
    }, 60_000);
  });

  describe('R3 Google accounts', () => {
    it('first Google sign-in brings both, without a password', async () => {
      const app = await openApp(server.url);
      const uid = await app.google(EMAIL);
      await done(uid, 'aistudio', 'render');
      expect(await cloudIds(uid)).toEqual(['w_render', 'w_shared', 'w_studio']);
      expect(studio.count('/api/auth/login') + render.count('/api/auth/login')).toBe(0);
    });
    it('someone unknown to the old servers gets a clean account', async () => {
      const app = await openApp(server.url);
      const uid = await app.google('new.person@example.test');
      await until('the account', () => cloudAccount(uid));
      await sleep(1500);
      expect(await cloudIds(uid)).toEqual([]);
      expect(app.notices).toEqual([]);
    });
  });

  describe('R4 the transfer is safe', () => {
    it('never changes the old servers', async () => {
      const before = JSON.stringify([studio.accounts, render.accounts]);
      await signIn(['aistudio', 'render']);
      expect([...studio.writes, ...render.writes]).toEqual([]);
      expect(JSON.stringify([studio.accounts, render.accounts])).toBe(before);
    });
    it('never overwrites a newer copy or an edited profile already here', async () => {
      const { uid } = await newMember(EMAIL, PASSWORD);
      await adminDb().doc(`users/${uid}`).set({ id: uid, email: EMAIL, username: 'Me', profile: { name: 'Me', primaryGoal: 'endurance', customizedAt: '2026-12-20T00:00:00Z' }, templatesSeededAt: 'x', templatesSeedVersion: 2 });
      await adminDb().doc(`users/${uid}/workouts/w_shared`).set({ ...workout('w_shared', { name: 'Edited here', updatedAt: new Date().toISOString() }), userId: uid });
      await signIn(['aistudio', 'render']);
      expect((await cloudWorkouts(uid)).find(w => w.id === 'w_shared').name).toBe('Edited here');
      expect((await cloudAccount(uid)).profile).toMatchObject({ name: 'Me', primaryGoal: 'endurance' });
    });
    it.each([['a workout', { workout: 'w_studio' }], ['the chat', { chat: true }]])('if %s cannot be written it is not marked done, and the next sign-in finishes', async (_l, deny) => {
      await brokenRules(deny);
      const { app } = await signIn([]);
      const uid = await uidOf();
      await until('a notice', () => app.notices.some(n => /moving your data|previous version/i.test(n)), 20_000);
      expect(await sources(uid)).not.toContain('aistudio');
      expect(await cloudAccount(uid)).not.toHaveProperty('legacyServerImportedAt');
      await app.close();
      await realRules();
      const again = await signIn(['aistudio', 'render']);
      expect(await cloudIds(uid)).toEqual(['w_render', 'w_shared', 'w_studio']);
      expect((await again.app.api.getChatHistory())).toHaveLength(1);
    });
    it.each(['down', 'error500', 'html'] as const)('one old server %s: the other arrives, the missing one comes at the next sign-in, no duplicates', async mode => {
      render.mode = mode;
      const { app, uid } = await signIn(['aistudio']);
      expect(await cloudIds(uid)).toEqual(['w_shared', 'w_studio']);
      expect(app.notices.join()).toMatch(/nothing was lost|safe/i);
      await app.close();
      render.mode = 'ok';
      await signIn(['aistudio', 'render']);
      expect(await cloudIds(uid)).toEqual(['w_render', 'w_shared', 'w_studio']);
      expect((await cloudTemplates(uid)).filter(t => t.name === 'My Arm Day')).toHaveLength(1);
    });
    it('both servers down: a known member is told to try again, not "wrong password", and no account is made', async () => {
      studio.mode = render.mode = 'down';
      const app = await openApp(server.url);
      await expect(app.api.login({ email: EMAIL, password: PASSWORD })).rejects.toThrow();
      await expect(uidOf()).rejects.toThrow();
      const res = await fetch(`${server.url}/api/legacy/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
      expect(res.status).toBe(503);
    });
    it('signing in again later changes nothing', async () => {
      const { app, uid } = await signIn(['aistudio', 'render']);
      const before = JSON.stringify(await cloudWorkouts(uid));
      await app.close();
      const again = await openApp(server.url);
      await again.api.login({ email: EMAIL, password: PASSWORD });
      again.watch();
      await sleep(3000);
      expect(JSON.stringify(await cloudWorkouts(uid))).toBe(before);
    });
  });

  describe('nobody receives someone else\'s data', () => {
    it("an archive that belongs to a different email is refused", async () => {
      studio.exportsAs = 'other@example.test';
      const { app, uid } = await signIn([]);
      await until('Render to finish', async () => (await cloudIds(uid)).includes('w_render'), 20_000);
      await sleep(1000);
      expect(await cloudIds(uid)).toEqual(['w_render', 'w_shared']);
      expect(JSON.stringify(await cloudAccount(uid))).not.toContain('w_other_private');
      expect(await sources(uid)).not.toContain('aistudio');
      await app.close();
    });
    it('registering with a member\'s email and another password gives nothing', async () => {
      const app = await openApp(server.url);
      await app.api.register({ email: EMAIL, username: 'Mallory', password: 'my-own-pass' });
      const uid = await uidOf();
      await sleep(2500);
      expect(await cloudIds(uid)).toEqual([]);
      await expect(app.api.recheckPreviousVersion('guess123')).rejects.toThrow();
      expect(await cloudIds(uid)).toEqual([]);
    });
    it('the export route needs a valid sign-in, and an email account needs the old password', async () => {
      const post = (body: any, headers: any = {}) => fetch(`${server.url}/api/legacy/export`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
      expect((await post({ password: PASSWORD, email: EMAIL })).status).toBe(401);
      expect((await post({ password: PASSWORD }, { 'x-user-email': EMAIL, 'x-user-id': OLD_IDS.fourChars, Authorization: `Bearer made-up-token` })).status).toBe(401);
      const m = await newMember(EMAIL, 'another-pass');
      const app = await openApp(server.url);
      await app.signInQuietly(m.email, m.password);
      const Authorization = `Bearer ${await getIdToken(app.auth.currentUser!)}`;
      expect(await (await post({}, { Authorization })).json()).toMatchObject({ found: false, needsPassword: true });
      expect(JSON.stringify(await (await post({ password: 'wrong' }, { Authorization })).json())).not.toContain('w_studio');
    });
  });

  describe('M1 accounts opened with Google move by Google sign-in only', () => {
    const GINA = 'gina@example.test';
    const gina = (id = 'gX7kQ2googleuid') => ({ id, email: GINA, username: 'Gina', workouts: [oldWorkout('w_gina')] });

    if (privateTransferTests) privateTransferTests({ it, expect, openApp, sleep, uidOf, cloudIds, getIdToken, gina, GINA, url: () => server.url, addToStudio: a => studio.accounts.push(a) });
    else it.skip(NOT_TESTED, () => {});
    it('Google sign-in still brings everything', async () => {
      studio.accounts.push(gina());
      const app = await openApp(server.url);
      const uid = await app.google(GINA);
      await done(uid, 'aistudio', 'render');
      expect(await cloudIds(uid)).toEqual(['w_gina']);
    });
    it('Google sign-in also brings an old email account (sign-up id)', async () => {
      studio.accounts.push({ ...gina(OLD_IDS.current), password: 'oldpass1' } as any);
      const app = await openApp(server.url);
      const uid = await app.google(GINA);
      await done(uid, 'aistudio', 'render');
      expect(await cloudIds(uid)).toEqual(['w_gina']);
    });
    it.each(Object.entries(REFUSED_IDS))('%s: a password brings nothing, Google sign-in brings everything', async (_l, id) => {
      studio.accounts.push({ ...gina(id), password: 'oldpass1' } as any);
      const byPassword = await openApp(server.url);
      const err: any = await byPassword.api.login({ email: GINA, password: 'oldpass1' }).catch((e: any) => e);
      expect(err).toBeInstanceOf(Error);
      await expect(uidOf(GINA)).rejects.toThrow();
      await byPassword.close();
      const app = await openApp(server.url);
      const uid = await app.google(GINA);
      await done(uid, 'aistudio', 'render');
      expect(await cloudIds(uid)).toEqual(['w_gina']);
    });
    it('a password brings only the server where the account is an email account', async () => {
      studio.accounts.push(gina());
      render.accounts.push({ id: OLD_IDS.current, email: GINA, password: 'oldpass1', workouts: [oldWorkout('w_gina_render')] });
      const app = await openApp(server.url);
      await app.api.login({ email: GINA, password: 'oldpass1' });
      const uid = await uidOf(GINA);
      await until('the Render workout', async () => (await cloudIds(uid)).length > 0, 20_000);
      await sleep(1000);
      expect(await cloudIds(uid)).toEqual(['w_gina_render']);
    });
  });

  describe('M2 each transfer belongs to one person and one password', () => {
    const BEN = 'ben@example.test';
    const SLOW = 6000;
    const twoPeople = async () => {
      studio.accounts.push({ id: OLD_IDS.current, email: BEN, password: PASSWORD, workouts: [oldWorkout('w_ben')] });
      studio.slowFor = { email: EMAIL, ms: SLOW };
      const anna = await newMember(EMAIL, PASSWORD);
      const ben = await newMember(BEN, PASSWORD);
      const app = await openApp(server.url);
      return { anna, ben, app };
    };
    it("the next person's transfer starts at once, and only theirs reaches their account", async () => {
      const { anna, ben, app } = await twoPeople();
      await app.api.login({ email: EMAIL, password: PASSWORD });
      await until("Anna's transfer to be under way", () => studio.requests.some(r => r.body.email === EMAIL));
      await app.api.logout();
      app.notices.length = app.transfers.length = 0;
      await app.api.login({ email: BEN, password: PASSWORD });
      await until("Ben's workout", async () => (await cloudIds(ben.uid)).includes('w_ben'), SLOW - 1500);
      const shownToBen = app.transfers.length;
      await sleep(SLOW + 1500); // Anna's answer has arrived by now
      expect(await cloudIds(ben.uid)).toEqual(['w_ben']);
      expect(app.transfers.length).toBe(shownToBen);
      expect(app.notices).toEqual([]);
      expect((await cloudAccount(ben.uid)).legacyMovedIds).toEqual(['w_ben']);

      studio.slowFor = null;
      await app.close();
      await signIn(['aistudio', 'render']);
      expect(await cloudIds(anna.uid)).toEqual(['w_render', 'w_shared', 'w_studio']);
    }, 60_000);
    it('the same person signing out and straight back in still gets everything, once', async () => {
      const { anna, app } = await twoPeople();
      studio.slowFor!.ms = 2000;
      await app.api.login({ email: EMAIL, password: PASSWORD });
      await until('it to be under way', () => studio.requests.some(r => r.body.email === EMAIL));
      await app.api.logout();
      await app.api.login({ email: EMAIL, password: PASSWORD });
      await done(anna.uid, 'aistudio', 'render');
      expect(await cloudIds(anna.uid)).toEqual(['w_render', 'w_shared', 'w_studio']);
      expect((await cloudTemplates(anna.uid)).filter(t => t.name === 'My Arm Day')).toHaveLength(1);
    }, 60_000);
    it('"Bring Over Missing Workouts" uses the password just typed, even while an automatic run is going', async () => {
      studio.slowFor = { email: EMAIL, ms: 2500 };
      const app = await openApp(server.url);
      await app.api.register({ email: EMAIL, username: 'Olga', password: 'brand-new-pass' });
      const uid = await uidOf();
      await until('the automatic run', () => studio.requests.some(r => r.body.password === 'brand-new-pass'));
      await app.api.recheckPreviousVersion(PASSWORD);
      expect(await cloudIds(uid)).toEqual(['w_render', 'w_shared', 'w_studio']);
    }, 60_000);
  });

  describe('R5 passwords', () => {
    it('a short old password asks for a new one, then the data arrives', async () => {
      studio.accounts[1].password = render.accounts[1].password = 'abc';
      const app = await openApp(server.url);
      await expect(app.api.login({ email: EMAIL, password: 'abc' })).rejects.toMatchObject({ code: 'NEEDS_NEW_PASSWORD' });
      await expect(uidOf()).rejects.toThrow();
      await expect(app.api.login({ email: EMAIL, password: 'abc', newPassword: 'xyz' })).rejects.toThrow(/6 characters/);
      await app.api.login({ email: EMAIL, password: 'abc', newPassword: 'longer-one' });
      const uid = await uidOf();
      await done(uid, 'aistudio', 'render');
      expect(await cloudIds(uid)).toHaveLength(3);
      await app.close();
      const next = await openApp(server.url);
      expect(await next.signInQuietly(EMAIL, 'longer-one')).toBe(uid);
    });
    it.each(['wrongpass', 'abc', ''])('wrong password "%s" makes no account and never offers a new password', async password => {
      const app = await openApp(server.url);
      const err: any = await app.api.login({ email: EMAIL, password }).catch((e: any) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err.code).not.toBe('NEEDS_NEW_PASSWORD');
      await expect(uidOf()).rejects.toThrow();
    });
    it('guessing is limited: the 11th try in 15 minutes gets 429', async () => {
      const codes: number[] = [];
      for (let i = 0; i < 11; i++) codes.push((await fetch(`${server.url}/api/legacy/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: `guess${i}` }) })).status);
      expect(codes.slice(0, 10).every(c => c === 200)).toBe(true);
      expect(codes[10]).toBe(429);
    });
  });

  describe('R6 missing workouts, and deleted ones stay deleted', () => {
    it('"Bring Over Missing Workouts" adds only what was never moved', async () => {
      const { app, uid } = await signIn(['aistudio', 'render']);
      await app.api.deleteWorkout('w_shared');
      await until('the deletion', async () => !(await cloudIds(uid)).includes('w_shared'));
      studio.accounts[1].workouts!.push(oldWorkout('w_late'));
      render.accounts[1].workouts!.push(oldWorkout('w_late_render'));
      await expect(app.api.recheckPreviousVersion('wrongpass')).rejects.toThrow();
      await app.api.recheckPreviousVersion(PASSWORD);
      expect(await cloudIds(uid)).toEqual(['w_late', 'w_late_render', 'w_render', 'w_studio']);
      await app.api.recheckPreviousVersion(PASSWORD);
      expect(await cloudIds(uid)).toHaveLength(4);
    });
    it('a workout deleted here before the first sign-in transfer does not come back', async () => {
      const { uid } = await newMember(EMAIL, PASSWORD);
      await adminDb().doc(`users/${uid}`).set({ id: uid, email: EMAIL, username: 'Me', legacyMovedIds: ['w_shared'] });
      await signIn(['aistudio', 'render']);
      expect(await cloudIds(uid)).toEqual(['w_render', 'w_studio']);
      expect((await cloudAccount(uid)).legacyMovedIds).toContain('w_shared');
    });
    it('someone moved by the earlier build: AI Studio counts as done, Render still arrives', async () => {
      const { uid } = await newMember(EMAIL, PASSWORD);
      await adminDb().doc(`users/${uid}`).set({ id: uid, email: EMAIL, username: 'Me', legacyServerImportedAt: '2026-12-17T00:00:00Z', legacyMovedIds: ['w_studio', 'w_shared'] });
      await signIn([]);
      await until('Render workouts', async () => (await cloudIds(uid)).includes('w_render'), 20_000);
      expect(await cloudIds(uid)).toEqual(['w_render']); // w_studio and w_shared were moved, then deleted here
    });
    it('deleted on one server\'s copy, still on the other: stays deleted through every sign-in', async () => {
      render.mode = 'down';
      const first = await signIn(['aistudio']);
      await first.app.api.deleteWorkout('w_shared');
      await until('the deletion', async () => !(await cloudIds(first.uid)).includes('w_shared'));
      await first.app.close();
      render.mode = 'ok';
      await signIn(['aistudio', 'render']);
      expect(await cloudIds(first.uid)).toEqual(['w_render', 'w_studio']);
    });
    it('Google accounts recheck after 6 hours, not sooner', async () => {
      const storage = new MemoryStorage();
      const app = await openApp(server.url, storage);
      const uid = await app.google(EMAIL);
      await done(uid, 'aistudio', 'render');
      studio.accounts[1].workouts!.push(oldWorkout('w_late'));
      const asked = studio.requests.length;
      app.watch();
      await sleep(2500);
      expect(studio.requests.length).toBe(asked);
      const key = [...storage.data.keys()].find(k => k.includes('legacy_checked_at'))!;
      storage.setItem(key, String(Date.now() - 6.1 * 3_600_000));
      app.watch();
      await until('the late workout', async () => (await cloudIds(uid)).includes('w_late'), 20_000);
    });
  });

  describe('R7 workouts left on a device', () => {
    const device = (email: string, oldId: string = OLD_IDS.fourChars) => {
      const s = new MemoryStorage();
      s.setItem('training_intel_user_id', oldId);
      s.setItem('training_intel_user_email', email);
      s.setItem(`workouts_${oldId}`, JSON.stringify([oldWorkout('w_device'), oldWorkout('w_device_num', { startedAt: 1_760_000_000_000, completedAt: 1_760_003_600_000 }), getGuestShowcaseWorkouts()[0]]));
      return s;
    };
    const openAs = async (email: string, storage: MemoryStorage) => {
      const m = await newMember(email);
      const app = await openApp(server.url, storage);
      await app.signInQuietly(m.email, m.password);
      app.watch();
      await until('the device import to finish', async () => (await cloudAccount(m.uid))?.legacyImportedAt);
      return { app, uid: m.uid };
    };
    it('upload once, to the same person; deleted ones do not return', async () => {
      const storage = device('dora@example.test');
      const { app, uid } = await openAs('dora@example.test', storage);
      expect(await cloudIds(uid)).toEqual(['w_device', 'w_device_num']);
      expect((await cloudAccount(uid)).legacyMovedIds).toEqual(expect.arrayContaining(['w_device', 'w_device_num']));
      await app.api.deleteWorkout('w_device');
      await until('the deletion', async () => (await cloudIds(uid)).length === 1);
      app.watch();
      await sleep(1500);
      expect(await cloudIds(uid)).toEqual(['w_device_num']);
      expect(storage.getItem(`workouts_${OLD_IDS.fourChars}`)).toContain('w_device'); // the old copy is left alone
    });
    it('never go to a different person using that device', async () => {
      const { uid } = await openAs('eve@example.test', device('dora@example.test'));
      expect(await cloudIds(uid)).toEqual([]);
    });
    it('sample workouts of a guest never go to an account', async () => {
      const { uid } = await openAs('frank@example.test', device('frank@example.test', 'usr_guest_demo'));
      expect(await cloudIds(uid)).toEqual([]);
    });
  });
});
