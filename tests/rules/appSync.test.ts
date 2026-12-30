/** The app's own save, setup and transfer code, run against the real rules in the emulator. */
import { readFileSync } from 'fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, disableNetwork, doc, enableNetwork, getDoc, getDocs, setDoc, waitForPendingWrites } from 'firebase/firestore';

const h = vi.hoisted(() => ({ db: null as any, auth: { currentUser: null as any }, createUser: null as any, signIn: null as any, google: null as any }));
vi.mock('../../src/lib/firebase', () => ({
  get db() { return h.db; },
  auth: h.auth,
  firebaseTargetName: 'emulator',
  signInWithGoogle: () => h.google(),
  signOutFromFirebase: async () => {}
}));

vi.mock('firebase/auth', async original => ({
  ...(await original<typeof import('firebase/auth')>()),
  createUserWithEmailAndPassword: (...args: any[]) => h.createUser(...args),
  signInWithEmailAndPassword: (...args: any[]) => h.signIn(...args),
  updateProfile: async () => {}
}));

import { api, isGuestMode } from '../../src/lib/api';
import * as cloud from '../../src/lib/cloudStore';
import { WORKOUT_TEMPLATES } from '../../src/lib/seedData';

const PENDING = 'training_intel_pending_workouts_v2';
let env: RulesTestEnvironment;
let store: Map<string, string>;
let uid: string;
let n = 0;
let oldServers: any;

const workout = (id: string, extra: object = {}): any => ({
  id,
  name: 'Push',
  startedAt: '2026-12-01T10:00:00.000Z',
  completedAt: '2026-12-01T11:00:00.000Z',
  durationSeconds: 3600,
  totalSets: 1,
  exercises: [{ id: 'we', exerciseId: 'lat_pulldown', exerciseName: 'Lat', sets: [{ id: 's', weightKg: 50, reps: 5, completed: true }] }],
  ...extra
});
const pending = () => JSON.parse(store.get(PENDING) || '{}');
const ids = async (name = 'workouts') => (await getDocs(collection(h.db, 'users', uid, name))).docs.map(d => d.id).sort();
const account = async () => (await getDoc(doc(h.db, 'users', uid))).data()!;
const source = (name: string, workouts: any[], extra: object = {}) =>
  ({ name, status: 'found', archive: { workouts, templates: [], user: { email: 'a@example.com' }, ...extra }, chatHistory: [] });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    // its own project: the rules tests clear theirs while these run
    projectId: 'demo-training-intel-sync',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') }
  });
});
afterAll(async () => env?.cleanup());

beforeEach(async () => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k)
  });
  vi.stubGlobal('fetch', new Proxy(fetch, {
    apply: (target, self, args: any) =>
      String(args[0]).includes('/legacy/export')
        ? Promise.resolve(new Response(JSON.stringify({ found: oldServers.some((s: any) => s.status === 'found'), sources: oldServers })))
        : Reflect.apply(target, self, args)
  }));
  uid = `user_${Date.now()}_${n++}`;
  h.db = env.authenticatedContext(uid, { email: 'a@example.com', email_verified: false }).firestore();
  h.auth.currentUser = {
    uid, email: 'a@example.com', isAnonymous: false, displayName: 'A', metadata: {},
    providerData: [{ providerId: 'password' }], getIdToken: async () => 'token'
  };
  await cloud.ensureAthleteAccount(uid, 'a@example.com', 'A');
});

describe('signing in from the guest demo', () => {
  const routes: Array<[string, () => Promise<any>]> = [
    ['email sign-in', () => api.login({ email: 'a@example.com', password: 'secret1' })],
    ['sign-up', () => api.register({ email: 'a@example.com', username: 'A', password: 'secret1' })],
    ['Google', () => api.loginWithGoogle()]
  ];
  it.each(routes)('%s: a failed attempt leaves the demo working, a successful one ends it', async (_name, attempt) => {
    oldServers = [];
    const user = h.auth.currentUser;
    h.auth.currentUser = null;
    store.set('training_intel_guest_mode', '1');
    let shown: string[] = [];
    const stop = api.subscribeToData({ onData: d => (shown = d.workouts.map(w => w.id)) });

    h.signIn = h.createUser = h.google = async () => { throw Object.assign(new Error('x'), { code: 'auth/network-request-failed' }); };
    await expect(attempt()).rejects.toThrow();
    expect(isGuestMode()).toBe(true);
    await api.saveWorkout(workout('demo_1'));
    expect(shown).toContain('demo_1');
    stop();

    h.signIn = h.createUser = async () => ({ user: (h.auth.currentUser = user) });
    h.google = async () => (h.auth.currentUser = user);
    await attempt();
    expect(isGuestMode()).toBe(false);
    expect(await ids()).toEqual([]);
  });
});

describe('saving the profile', () => {
  const real = { name: 'Anna Real', primaryGoal: 'strength', birthday: '1990-01-01', bodyweightKg: 61 };
  const seed = () => setDoc(doc(h.db, 'users', uid), { profile: real, username: 'Anna Real' }, { merge: true });
  const stored = async () => (await account()).profile;

  it('is refused with a message until the person\'s own profile has loaded', async () => {
    oldServers = [];
    await seed();
    const before = await stored();

    // a guest edits the demo profile, then signs in
    const user = h.auth.currentUser;
    h.auth.currentUser = null;
    store.set('training_intel_guest_mode', '1');
    api.subscribeToData({ onData: () => {} })();
    await api.updateProfile({ name: 'Demo Edit' });
    store.delete('training_intel_guest_mode');
    h.auth.currentUser = user;

    await expect(api.updateProfile({ weightUnit: 'lbs' })).rejects.toThrow(/hasn't loaded yet/);
    let shown: any;
    const stop = api.subscribeToData({ onData: d => (shown = d.profile) });
    await expect(api.updateProfile({ weightUnit: 'lbs' })).rejects.toThrow(/hasn't loaded yet/);
    expect(await stored()).toEqual(before);

    await vi.waitFor(() => expect(shown).toMatchObject(real));
    await api.updateProfile({ weightUnit: 'lbs' });
    await vi.waitFor(async () => expect(await stored()).toMatchObject({ ...real, weightUnit: 'lbs' }));
    stop();
  });

  it('never uses the last person\'s profile for the next one', async () => {
    oldServers = [];
    await seed();
    let shown: any;
    const stop = api.subscribeToData({ onData: d => (shown = d.profile) });
    await vi.waitFor(() => expect(shown).toMatchObject(real));
    uid = `${uid}_ben`;
    h.db = env.authenticatedContext(uid, { email: 'b@example.com' }).firestore();
    h.auth.currentUser = { ...h.auth.currentUser, uid, email: 'b@example.com', displayName: 'Ben' };
    await expect(api.updateProfile({ weightUnit: 'lbs' })).rejects.toThrow(/hasn't loaded yet/);
    stop();
    const stopBen = api.subscribeToData({ onData: d => (shown = d.profile) });
    await vi.waitFor(async () => expect((await account())?.profile?.name).toBe('Ben'));
    await vi.waitFor(() => expect(shown?.name).toBe('Ben'));
    await vi.waitFor(() => api.updateProfile({ weightUnit: 'lbs' }));
    await vi.waitFor(async () => expect((await stored()).weightUnit).toBe('lbs'));
    expect(await stored()).not.toHaveProperty('birthday', real.birthday);
    stopBen();
  });
});

describe('what is typed at sign-up', () => {
  const typed = { email: 'New@Example.com', username: 'New Tester', password: 'secret1', primaryGoal: 'strength', experienceLevel: 'advanced', trainingDaysPerWeek: 6, weightUnit: 'lbs' as const };
  const kept = { name: 'New Tester', primaryGoal: 'strength', experienceLevel: 'advanced', trainingDaysPerWeek: 6, weightUnit: 'lbs', preferredUnit: 'lbs' };
  const listeners: Array<() => void> = [];
  const open = (onData: (d: any) => void = () => {}) => listeners.push(api.subscribeToData({ onData }));
  /** Firebase signs the person in, and the app's listener runs, before register() continues. */
  const firebaseCreates = (delay = 0) => {
    const user = { ...h.auth.currentUser, uid: `${uid}_new`, email: 'new@example.com', displayName: null };
    h.auth.currentUser = null;
    h.createUser = async () => {
      uid = user.uid;
      h.db = env.authenticatedContext(uid, { email: user.email, email_verified: false }).firestore();
      h.auth.currentUser = user;
      open();
      await new Promise(r => setTimeout(r, delay));
      return { user };
    };
  };
  beforeEach(() => { oldServers = []; });
  afterEach(() => { listeners.splice(0).forEach(stop => stop()); vi.restoreAllMocks(); });

  it.each([[0], [400]])('is kept when the app is already listening (register continues after %i ms)', async delay => {
    firebaseCreates(delay);
    await api.register(typed);
    const data = await account();
    expect(data.profile).toMatchObject(kept);
    expect(data.username).toBe('New Tester');
    expect(store.has('training_intel_sign_up_v1')).toBe(false);
  });

  it('survives a failed profile save and a restart', async () => {
    firebaseCreates();
    const notices: string[] = [];
    const stop = api.onSyncError(m => notices.push(m));
    const spy = vi.spyOn(cloud, 'ensureAthleteAccount').mockRejectedValue(new Error('refused'));
    await expect(api.register(typed)).resolves.toMatchObject({ success: true });
    stop();
    expect(notices.join()).toMatch(/keep trying/);
    spy.mockRestore();
    listeners.splice(0).forEach(s => s());
    let shown: any;
    open(d => (shown = d.profile));
    await vi.waitFor(async () => expect((await account())?.profile).toMatchObject(kept), 5000);
    await vi.waitFor(() => expect(shown).toMatchObject(kept));
  });

  it('never touches an account that already exists', async () => {
    const before = (await account()).profile;
    const user = h.auth.currentUser;
    h.createUser = async () => { throw Object.assign(new Error('x'), { code: 'auth/email-already-in-use' }); };
    await expect(api.register({ ...typed, email: 'a@example.com' })).rejects.toThrow(/already exists/);
    expect(store.has('training_intel_sign_up_v1')).toBe(false);
    h.auth.currentUser = user;
    await cloud.ensureAthleteAccount(uid, 'a@example.com', 'New Tester', { primaryGoal: 'strength' } as any);
    expect((await account()).profile).toEqual(before);
  });
});

describe('default templates', () => {
  it('are all added at first, and one deleted later stays deleted', async () => {
    const all = await ids('templates');
    expect(all).toHaveLength(WORKOUT_TEMPLATES.length);
    await cloud.deleteTemplate(uid, all[0]);
    await cloud.ensureAthleteAccount(uid, 'a@example.com', 'A');
    expect(await ids('templates')).toHaveLength(all.length - 1);
  });

  it('an existing account gets only the two new ones, once', async () => {
    for (const id of await ids('templates')) await cloud.deleteTemplate(uid, id);
    await env.withSecurityRulesDisabled(async c => {
      const { templatesSeedVersion: _, ...old } = await account();
      await setDoc(doc(c.firestore(), 'users', uid), old);
    });
    await cloud.ensureAthleteAccount(uid, 'a@example.com', 'A');
    const added = await ids('templates');
    expect(added.map(id => id.replace(/^tpl_.*_template/, 'template'))).toEqual(['template_arms_bicep_hypertrophy', 'template_back_wide_narrow_rows']);
    for (const id of added) await cloud.deleteTemplate(uid, id);
    await cloud.ensureAthleteAccount(uid, 'a@example.com', 'A');
    expect(await ids('templates')).toEqual([]);
  });
});

describe('finished workouts waiting for the cloud', () => {
  it('are cleared once saved, and the state says so', async () => {
    const states: string[] = [];
    const stop = api.onSyncState(s => states.push(s));
    await api.saveWorkout(workout('w1'));
    expect(pending()[`${uid}:w1`].pendingSavedAt).toBeTruthy();
    expect((await api.syncAllData()).success).toBe(true);
    stop();
    expect(states.at(-1)).toBe('saved');
    expect(pending()).toEqual({});
    expect(await ids()).toEqual(['w1']);
    expect((await getDoc(doc(h.db, 'users', uid, 'workouts', 'w1'))).data()).not.toHaveProperty('pendingSavedAt');
  });

  it('a save check that overlaps signing in is not reported as a failed save', async () => {
    await api.saveWorkout(workout('w1'));
    const check = api.syncAllData(); // History opens before the new sign-in is connected
    const stop = api.subscribeToData({ onData: () => {} });
    expect(await check).toMatchObject({ success: true });
    stop();

    await api.saveWorkout(workout('w2'));
    const left = api.syncAllData();
    api.subscribeToData({ onData: () => {} })();
    h.auth.currentUser = null; // signed out meanwhile
    expect(await left).toEqual({ success: false });
  });

  it('are kept, and reported, when the cloud refuses them', async () => {
    const errors: string[] = [];
    const stop = api.onSyncError(m => errors.push(m));
    const allowed = h.db;
    h.db = env.authenticatedContext('someone_else').firestore();
    await api.saveWorkout(workout('w1'));
    expect((await api.syncAllData()).success).toBe(false);
    expect(Object.keys(pending())).toEqual([`${uid}:w1`]);
    expect(errors.length).toBeGreaterThan(0);
    let state = '';
    api.onSyncState(s => (state = s))();
    expect(state).toBe('failed');
    h.db = allowed;
    expect((await api.syncAllData()).success).toBe(true);
    expect(await ids()).toEqual(['w1']);
    stop();
  });

  it('never overwrite a newer copy in the cloud', async () => {
    await cloud.saveWorkout(uid, workout('w1', { name: 'Newer edit' }));
    store.set(PENDING, JSON.stringify({ [`${uid}:w1`]: { ...workout('w1', { name: 'Old copy' }), pendingSavedAt: '2026-01-01T00:00:00.000Z' } }));
    expect((await api.syncAllData()).success).toBe(true);
    expect((await getDoc(doc(h.db, 'users', uid, 'workouts', 'w1'))).data()!.name).toBe('Newer edit');
  });

  it('do not come back after the workout is deleted', async () => {
    store.set(PENDING, JSON.stringify({ [`${uid}:w1`]: { ...workout('w1'), pendingSavedAt: new Date().toISOString() } }));
    await api.deleteWorkout('w1');
    await api.syncAllData();
    expect(await ids()).toEqual([]);
  });
});

describe('workouts waiting on this device, on screen', () => {
  const EARLY = '2026-12-10T00:00:00.000Z';
  const LATE = '2026-12-20T00:00:00.000Z';
  const wait = (id: string, extra: object = {}, owner = uid) =>
    store.set(PENDING, JSON.stringify({ ...pending(), [`${owner}:${id}`]: { ...workout(id), pendingSavedAt: LATE, ...extra } }));
  const inCloud = (id: string, extra: object) => setDoc(doc(h.db, 'users', uid, 'workouts', cloud.toSafeId(id)), workout(cloud.toSafeId(id), { userId: uid, ...extra }));
  const stops: Array<() => void> = [];
  afterEach(async () => {
    stops.splice(0).forEach(stop => stop());
    await enableNetwork(h.db);
  });
  /** Everything the screens were given, newest last. */
  const open = () => {
    const seen: any[][] = [];
    stops.push(api.subscribeToData({ onData: d => { if (!d.loading) seen.push(d.workouts); } }));
    return { seen, now: () => seen.at(-1)?.map(w => `${w.id}:${w.name}`) };
  };

  it('are shown after a reload while the cloud is unreachable, and once only when they land', async () => {
    wait('odd/id', { name: 'Offline', cloudConfirmed: false });
    wait('w_theirs', {}, 'someone_else');
    const safe = cloud.toSafeId('odd/id');
    await disableNetwork(h.db);
    const screen = open();
    await vi.waitFor(() => expect(screen.now()).toEqual([`${safe}:Offline`]));
    expect(api.getPersonalRecords().length).toBeGreaterThan(0);
    await enableNetwork(h.db);
    expect((await api.syncAllData()).success).toBe(true);
    expect(Object.keys(pending())).toEqual(['someone_else:w_theirs']);
    expect(await ids()).toEqual([safe]);
    await vi.waitFor(() => expect(screen.now()).toEqual([`${safe}:Offline`]));
    for (const list of screen.seen) {
      expect(list.length).toBeLessThanOrEqual(1);
      for (const w of list) {
        expect(w).not.toHaveProperty('pendingSavedAt');
        expect(w).not.toHaveProperty('cloudConfirmed');
      }
    }
  });

  it('the newer copy wins, whichever side it is on', async () => {
    await inCloud('w_a', { name: 'Cloud', updatedAt: EARLY });
    await inCloud('w_b', { name: 'Cloud', updatedAt: '2026-12-25T00:00:00.000Z' });
    stops.push(api.subscribeToData({ onData: () => {} })); // keeps them on the device
    await api.syncAllData();
    await disableNetwork(h.db);
    wait('w_a', { name: 'Waiting' });
    wait('w_b', { name: 'Waiting' });
    const screen = open();
    await vi.waitFor(() => expect([...(screen.now() || [])].sort()).toEqual(['w_a:Waiting', 'w_b:Cloud']));
  });

  it('one deleted here leaves the screen at once and stays away', async () => {
    wait('w1');
    wait('w2');
    await disableNetwork(h.db);
    const screen = open();
    await vi.waitFor(() => expect(screen.now()).toHaveLength(2));
    await api.deleteWorkout('w1');
    await vi.waitFor(() => expect(screen.now()).toEqual(['w2:Push']));
    void api.clearAllWorkouts().catch(() => {});
    await vi.waitFor(() => expect(screen.now()).toEqual([]));
  });

  it('one deleted on another device is not shown once the cloud has answered', async () => {
    await inCloud('w_other', { updatedAt: EARLY });
    wait('w1', { cloudConfirmed: true });
    const screen = open();
    await vi.waitFor(() => expect(screen.now()).toEqual(['w_other:Push']));
    await api.syncAllData();
    expect(screen.now()).toEqual(['w_other:Push']);
    expect(pending()).toEqual({});
  });

  it('unreachable at first, then found deleted elsewhere: it is shown, then goes', async () => {
    wait('w1', { cloudConfirmed: true });
    await disableNetwork(h.db);
    const screen = open();
    await vi.waitFor(() => expect(screen.now()).toEqual(['w1:Push']));
    await enableNetwork(h.db);
    await api.syncAllData();
    await vi.waitFor(() => expect(screen.now()).toEqual([]));
    expect(await ids()).toEqual([]);
  });

  it('one the cloud refuses stays in History', async () => {
    const screen = open();
    await vi.waitFor(() => expect(screen.now()).toEqual([]));
    const allowed = h.db;
    h.db = env.authenticatedContext('someone_else').firestore();
    await api.saveWorkout(workout('w1'));
    await api.syncAllData();
    h.db = allowed;
    expect(Object.keys(pending())).toEqual([`${uid}:w1`]);
    const later = open();
    await vi.waitFor(() => expect(later.now()).toEqual(['w1:Push']));
  });
});

describe('a pending change to a workout deleted on another device', () => {
  const entry = (extra: object = {}) =>
    store.set(PENDING, JSON.stringify({ [`${uid}:w1`]: { ...workout('w1'), pendingSavedAt: '2026-12-20T00:00:00.000Z', ...extra } }));
  const deleteElsewhere = () =>
    env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(), 'users', uid, 'workouts', 'w1')));

  it('never confirmed: it is uploaded', async () => {
    entry({ cloudConfirmed: false });
    expect((await api.syncAllData()).success).toBe(true);
    expect(await ids()).toEqual(['w1']);
    expect(pending()).toEqual({});
  });

  it('confirmed before and now gone: it stays deleted, and the athlete is told', async () => {
    const notices: string[] = [];
    const stop = api.onSyncError(m => notices.push(m));
    entry({ cloudConfirmed: true });
    expect((await api.syncAllData()).success).toBe(true);
    stop();
    expect(await ids()).toEqual([]);
    expect(pending()).toEqual({});
    expect(notices.join()).toMatch(/deleted on another device/);
  });

  it('the cloud cannot be read: the copy is kept, then dropped or uploaded once it can', async () => {
    entry({ cloudConfirmed: true });
    await disableNetwork(h.db);
    expect((await api.syncAllData()).success).toBe(false);
    expect(Object.keys(pending())).toEqual([`${uid}:w1`]);
    await enableNetwork(h.db);
    expect((await api.syncAllData()).success).toBe(true);
    expect(await ids()).toEqual([]);
  });

  it('saved by an older version, with no record: it is uploaded', async () => {
    store.set(PENDING, JSON.stringify({ [`${uid}:w1`]: workout('w1') }));
    expect((await api.syncAllData()).success).toBe(true);
    expect(await ids()).toEqual(['w1']);
  });

  it("an edit waiting in Firestore's own offline queue does not bring it back either", async () => {
    await api.saveWorkout(workout('w1', { mood: 'ok' }));
    await api.syncAllData();
    await disableNetwork(h.db);
    await api.saveWorkout(workout('w1', { name: 'Edited offline' }));
    expect(pending()[`${uid}:w1`].cloudConfirmed).toBe(true);
    await deleteElsewhere();
    await enableNetwork(h.db);
    expect((await api.syncAllData()).success).toBe(true);
    expect(await ids()).toEqual([]);
    expect(pending()).toEqual({});
  });

  it('a second offline edit after a reload still remembers the cloud had it', async () => {
    entry({ cloudConfirmed: true });
    await disableNetwork(h.db);
    await api.saveWorkout(workout('w1', { name: 'Again' }));
    expect(pending()[`${uid}:w1`]).toMatchObject({ name: 'Again', cloudConfirmed: true });
    await enableNetwork(h.db);
    await api.syncAllData();
    expect(await ids()).toEqual([]);
  });

  it('a normal edit still replaces the whole workout', async () => {
    await api.saveWorkout(workout('w1', { mood: 'ok', 'odd.key': 1 }));
    await api.syncAllData();
    await api.saveWorkout(workout('w1', { name: 'Edited', 'odd.key': 2 }));
    expect((await api.syncAllData()).success).toBe(true);
    const data = (await getDoc(doc(h.db, 'users', uid, 'workouts', 'w1'))).data()!;
    expect(data).toMatchObject({ name: 'Edited', 'odd.key': 2 });
    expect(data).not.toHaveProperty('mood');
    expect(data).not.toHaveProperty('cloudConfirmed');
  });
});

it('clearing more than 400 workouts offline queues every delete at once', async () => {
  const many = Array.from({ length: 450 }, (_, i) => workout(`w${i}`));
  await cloud.saveWorkouts(uid, many);
  await ids(); // the device now has them all
  const stop = cloud.subscribeToAthleteData(uid, { onWorkouts: () => {}, onTemplates: () => {}, onAccount: () => {}, onError: () => {} });
  await ids();
  await disableNetwork(h.db);
  const cleared = cloud.deleteAllWorkouts(uid);
  await vi.waitFor(async () => expect(await ids()).toEqual([]), 5000);
  await enableNetwork(h.db);
  expect(await cleared).toBe(450);
  stop();
});

describe('restoring a backup file', () => {
  const OLD = '2026-01-10T10:00:00.000Z';
  const backup = (...workouts: any[]) => JSON.stringify({
    version: '1.0.0', appName: 'Training Intelligence', user: {}, profile: { name: 'From backup' },
    templates: [{ id: 'tpl_mine', name: 'My Arm Day', exercises: [] }], personalRecords: [], workouts
  });
  const january = () => backup(workout('w_1', { name: 'January copy', updatedAt: OLD }), workout('w_2', { updatedAt: OLD }));
  const inCloud = async (id: string) => (await getDoc(doc(h.db, 'users', uid, 'workouts', id))).data();

  it('before the first load, never replaces a newer cloud copy', async () => {
    await cloud.saveWorkout(uid, workout('w_1', { name: 'Newer in the cloud' }));
    await api.logout(); // nothing loaded, as right after opening the app
    const res = await api.importBackup(january());
    expect(res.message).toMatch(/1 workouts added.*1 were already here/);
    expect((await inCloud('w_1'))!.name).toBe('Newer in the cloud');
    expect(await ids()).toEqual(['w_1', 'w_2']);
    expect(await ids('templates')).toContain('tpl_mine');
  });

  it('offline with nothing stored on the device, is refused and writes nothing, also once back online', async () => {
    // Saved by another device, so this one has no copy of it.
    const other = env.authenticatedContext(uid, { email: 'a@example.com', email_verified: false }).firestore();
    await setDoc(doc(other, 'users', uid, 'workouts', 'w_1'), workout('w_1', { userId: uid, name: 'Newer in the cloud', updatedAt: '2026-12-20T10:00:00.000Z' }));
    await api.logout();
    await disableNetwork(h.db);
    let outcome = '';
    try {
      outcome = await api.importBackup(january()).then(r => `imported: ${r.message}`, e => `refused: ${e.message}`);
    } finally {
      await enableNetwork(h.db);
    }
    await waitForPendingWrites(h.db);
    expect((await inCloud('w_1'))!.name).toBe('Newer in the cloud');
    expect(await ids()).toEqual(['w_1']);
    expect(await ids('templates')).not.toContain('tpl_mine');
    expect(outcome).toMatch(/^refused: .*nothing was changed/i);
  }, 40_000);

  it('a cloud copy newer than the one on screen is kept', async () => {
    await cloud.saveWorkout(uid, workout('w_1', { name: 'On screen' }));
    let shown: string[] = [];
    const stop = api.subscribeToData({ onData: d => (shown = d.workouts.map(w => w.name)) });
    await vi.waitFor(() => expect(shown).toEqual(['On screen']));
    stop(); // the screen no longer follows the cloud
    const between = new Date(Date.now() + 1000).toISOString();
    await setDoc(doc(h.db, 'users', uid, 'workouts', 'w_1'), workout('w_1', { userId: uid, name: 'Newest', updatedAt: new Date(Date.now() + 60_000).toISOString() }));
    await api.importBackup(backup(workout('w_1', { name: 'From the file', updatedAt: between })));
    expect((await inCloud('w_1'))!.name).toBe('Newest');
  });

  it('a finished workout still waiting on this device is not replaced by the older file', async () => {
    store.set(PENDING, JSON.stringify({ [`${uid}:w_1`]: { ...workout('w_1', { name: 'Waiting here' }), pendingSavedAt: '2026-12-20T10:00:00.000Z' } }));
    await api.importBackup(january());
    expect(await ids()).toEqual(['w_2']);
    await api.syncAllData();
    expect((await inCloud('w_1'))!.name).toBe('Waiting here');
  });

  it('writes nothing if the person signs out while the cloud is being read', async () => {
    const run = api.importBackup(january());
    await api.logout();
    await expect(run).rejects.toThrow(/nothing was changed/i);
    expect(await ids()).toEqual([]);
  });
});

describe('transfer from two old servers', () => {
  it('merges them, writes a shared workout once, and marks each one done', async () => {
    oldServers = [
      source('aistudio', [workout('both', { updatedAt: '2026-12-01T00:00:00.000Z', name: 'Older' }), workout('a')]),
      source('render', [workout('both', { updatedAt: '2026-12-05T00:00:00.000Z', name: 'Newer' }), workout('b')])
    ];
    await api.recheckPreviousVersion('pw');
    expect(await ids()).toEqual(['a', 'b', 'both']);
    expect((await getDoc(doc(h.db, 'users', uid, 'workouts', 'both'))).data()!.name).toBe('Newer');
    const data = await account();
    expect(Object.keys(data.legacyServerSources).sort()).toEqual(['aistudio', 'render']);
    expect([...data.legacyMovedIds].sort()).toEqual(['a', 'b', 'both']);
  });

  it('a silent server stays unmarked and is brought over later; a deleted workout stays deleted', async () => {
    oldServers = [source('aistudio', [workout('a')]), { name: 'render', status: 'unavailable' }];
    expect(await api.recheckPreviousVersion('pw')).toMatch(/didn't answer/);
    expect(Object.keys((await account()).legacyServerSources)).toEqual(['aistudio']);
    await deleteDoc(doc(h.db, 'users', uid, 'workouts', 'a'));
    oldServers = [source('aistudio', [workout('a'), workout('new')]), source('render', [workout('a'), workout('b')])];
    await api.recheckPreviousVersion('pw');
    expect(await ids()).toEqual(['b', 'new']);
  });

  it('drops ids already moved by other means even on the very first run', async () => {
    await setDoc(doc(h.db, 'users', uid), { legacyMovedIds: ['a'] }, { merge: true });
    oldServers = [source('aistudio', [workout('a'), workout('b')])];
    await api.recheckPreviousVersion('pw');
    expect(await ids()).toEqual(['b']);
  });

  it('runs for the next person, and with a newly typed password, while another run is waiting', async () => {
    const asked: string[] = [];
    let release: () => void = () => {};
    const waiting = new Promise<void>(r => (release = r));
    vi.stubGlobal('fetch', async (url: any, init: any) => {
      const token = init.headers.Authorization;
      const { password } = JSON.parse(init.body);
      asked.push(`${token} ${password}`);
      if (password === 'slow') await waiting;
      return new Response(JSON.stringify({ found: true, sources: [source('aistudio', [workout(`from_${password}`)])] }));
    });
    const messages: string[] = [];
    const stop = api.onTransferComplete(m => messages.push(m));

    const first = api.recheckPreviousVersion('slow').catch(() => 'dropped');
    const same = api.recheckPreviousVersion('slow').catch(() => 'dropped');
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    const anna = uid;
    await api.logout();

    uid = `${anna}_ben`;
    h.db = env.authenticatedContext(uid, { email: 'b@example.com' }).firestore();
    h.auth.currentUser = { uid, email: 'b@example.com', isAnonymous: false, metadata: {}, providerData: [], getIdToken: async () => 'ben' };
    await api.recheckPreviousVersion('ben');
    expect(asked).toEqual(['Bearer token slow', 'Bearer ben ben']);
    expect(await ids()).toEqual(['from_ben']);
    release();
    expect(await Promise.all([first, same])).toEqual(['dropped', 'dropped']);
    expect(messages).toHaveLength(1);

    // the same person again: a different password runs too, after the one in progress
    const [a, b] = [api.recheckPreviousVersion('one'), api.recheckPreviousVersion('two')];
    await Promise.all([a, b]);
    expect(asked.slice(2)).toEqual(['Bearer ben one', 'Bearer ben two']);
    expect(await ids()).toEqual(['from_ben', 'from_one', 'from_two']);
    stop();
  });

  it('goes by how a person with both Google and a password signed in this time', async () => {
    Object.assign(h.auth.currentUser, {
      providerData: [{ providerId: 'google.com' }, { providerId: 'password' }],
      getIdTokenResult: async () => ({ signInProvider: 'password' })
    });
    const stop = api.subscribeToData({ onData: () => {} });
    await vi.waitFor(() => expect(api.usesGoogleSignIn()).toBe(false));
    stop();
  });

  it('is not marked done when a write fails, and succeeds next time', async () => {
    oldServers = [source('aistudio', [workout('a')], { templates: [{ id: 't', name: 'Mine', exercises: [] }] })];
    const spy = vi.spyOn(cloud, 'saveTemplate').mockRejectedValueOnce(new Error('refused'));
    await expect(api.recheckPreviousVersion('pw')).rejects.toThrow('refused');
    expect((await account()).legacyServerSources).toBeUndefined();
    spy.mockRestore();
    await api.recheckPreviousVersion('pw');
    expect((await account()).legacyServerSources).toHaveProperty('aistudio');
    expect(await ids('templates')).toContain('t');
  });
});
