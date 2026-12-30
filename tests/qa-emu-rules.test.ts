/** TI-1 database rules: R8, R9, R10, R11, C1-C5, X3. Run with `node tests/qa-run.mjs`. */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { initializeTestEnvironment, assertSucceeds, assertFails, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, deleteDoc, collection, collectionGroup, query, where, limit, writeBatch, updateDoc } from 'firebase/firestore';
import { EMULATORS, PROJECT, workout } from './qa-support';
import { ODD_WORKOUTS } from './qa-odd-workouts';
import { DEFAULT_USER_PROFILE, WORKOUT_TEMPLATES, getGuestShowcaseWorkouts } from '../src/lib/seedData';
vi.mock('../src/lib/firebase', () => ({ db: {}, auth: {}, firebaseTargetName: 'emulator' }));
import { serializeWorkout } from '../src/lib/cloudStore';

const NOW = '2026-12-27T00:00:00.000Z';
const account = (uid: string, extra: any = {}) => ({
  id: uid, email: `${uid}@example.test`, username: 'Tester', createdAt: NOW, updatedAt: NOW,
  profile: { ...DEFAULT_USER_PROFILE, id: `prof_${uid}`, name: 'Tester', autoCreatedAt: NOW, customizedAt: NOW }, ...extra
});
/** What the code on `main` sends (src/lib/firebase.ts there), field for field. */
const mainWorkout = (uid: string, id: string) => ({
  id, userId: uid, name: 'Push', startedAt: NOW, completedAt: NOW, updatedAt: NOW, durationSeconds: 3600, totalVolumeKg: 500, totalSets: 1, notes: 'x', musclesTrained: ['chest_mid'],
  exercises: [{ id: 'we_1', exerciseId: 'barbell_bench_press', exerciseName: 'Bench', targetRestSeconds: 90, isBodyweight: false, notes: 'n', sets: [{ id: 's_1', setNumber: 1, type: 'normal', weightKg: 100, reps: 5, completed: true, isPR: true, prType: 'weight', rpe: 8 }] }]
});
const mainTemplate = (uid: string, id: string) => ({ id, userId: uid, name: 'T', description: '', category: 'push', exercises: [], updatedAt: NOW });
const mainRecord = (uid: string, id: string) => ({ id, userId: uid, exerciseId: id, exerciseName: 'Bench', maxWeightKg: 100, maxReps: 5, estimated1RMKg: 116, achievedAt: NOW, workoutId: 'w_1', updatedAt: NOW });

describe.skipIf(!EMULATORS)('firestore.rules', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
  });
  afterAll(async () => env?.cleanup());
  beforeEach(async () => env.clearFirestore());

  // Compat and modular Firestore types differ only on paper here.
  const as = (uid: string, token: any = { email: `${uid}@example.test`, email_verified: false }) => env.authenticatedContext(uid, token).firestore() as any;
  const plant = (path: string, data: any) => env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore() as any, path), data); });

  describe('R8, C1: an unverified email user can save', () => {
    it.each([['unverified', { email_verified: false }], ['no such field in the sign-in', {}], ['verified', { email_verified: true }]])('%s', async (_l, token) => {
      const db = as('alice', token);
      await assertSucceeds(setDoc(doc(db, 'users/alice'), account('alice')));
      await assertSucceeds(setDoc(doc(db, 'users/alice'), { profile: account('alice').profile, username: 'New', updatedAt: NOW }, { merge: true }));
      const data = serializeWorkout('alice', workout('w_1'));
      await assertSucceeds(setDoc(doc(db, 'users/alice/workouts/w_1'), data));
      await assertSucceeds(setDoc(doc(db, 'users/alice/workouts/w_1'), { ...data, name: 'Edited' }));
      await assertSucceeds(deleteDoc(doc(db, 'users/alice/workouts/w_1')));
      const t = { ...WORKOUT_TEMPLATES[0], id: 'tpl_1', userId: 'alice', updatedAt: NOW };
      await assertSucceeds(setDoc(doc(db, 'users/alice/templates/tpl_1'), t));
      await assertSucceeds(setDoc(doc(db, 'users/alice/templates/tpl_1'), { ...t, name: 'Edited' }));
      await assertSucceeds(deleteDoc(doc(db, 'users/alice/templates/tpl_1')));
      await assertSucceeds(setDoc(doc(db, 'users/alice/chat/history'), { messages: [], updatedAt: NOW }));
    });
  });

  describe('R9, C3, C5: everything the app writes is accepted', () => {
    it('workout with PR count, rating and other extras', async () => {
      const data = serializeWorkout('alice', workout('w_1', { prCount: 3, rpeAverage: 8, rating: 5, mood: 'good', createdAt: NOW }));
      expect(data).toMatchObject({ prCount: 3, rating: 5 });
      await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/workouts/w_1'), data));
    });
    it.each(ODD_WORKOUTS)('old workout with %s', async (_l, w) => {
      const data = serializeWorkout('alice', w);
      await assertSucceeds(setDoc(doc(as('alice'), `users/alice/workouts/${data.id}`), data));
    });
    it.each(ODD_WORKOUTS)('editing one already stored raw, with %s', async (_l, w) => {
      const data = serializeWorkout('alice', w);
      await plant(`users/alice/workouts/${data.id}`, JSON.parse(JSON.stringify(w))); // no userId, unsafe id, anything
      await assertSucceeds(getDocs(collection(as('alice'), 'users/alice/workouts')));
      await assertSucceeds(setDoc(doc(as('alice'), `users/alice/workouts/${data.id}`), data));
      await assertSucceeds(deleteDoc(doc(as('alice'), `users/alice/workouts/${data.id}`)));
    });
    it('an edit that drops createdAt and other old fields', async () => {
      const { createdAt: _c, prCount: _p, ...edited } = serializeWorkout('alice', workout('w_1', { createdAt: NOW, prCount: 1 }));
      await plant('users/alice/workouts/w_1', { ...edited, createdAt: NOW, prCount: 1 });
      await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/workouts/w_1'), edited));
    });
    it('every default template, with estimated minutes, and an edit of one', async () => {
      for (const t of WORKOUT_TEMPLATES) {
        const id = `tpl_alice_${t.id}`;
        const data = JSON.parse(JSON.stringify({ estimatedMinutes: 45, estimatedDurationMinutes: 45, targetMuscles: ['biceps'], ...t, id, userId: 'alice', updatedAt: NOW }));
        await assertSucceeds(setDoc(doc(as('alice'), `users/alice/templates/${id}`), data));
        await assertSucceeds(setDoc(doc(as('alice'), `users/alice/templates/${id}`), { ...data, estimatedMinutes: 50 }));
      }
    });
    it('first-sign-in setup in one batch', async () => {
      const db = as('alice');
      await assertSucceeds(setDoc(doc(db, 'users/alice'), account('alice'), { merge: true }));
      const batch = writeBatch(db);
      for (const t of WORKOUT_TEMPLATES) batch.set(doc(db, `users/alice/templates/tpl_alice_${t.id}`), JSON.parse(JSON.stringify({ ...t, id: `tpl_alice_${t.id}`, userId: 'alice', updatedAt: NOW })));
      batch.set(doc(db, 'users/alice'), { templatesSeededAt: NOW, templatesSeedVersion: 2 }, { merge: true });
      await assertSucceeds(batch.commit());
    });
    it('transfer, recheck and device-import markers', async () => {
      const db = as('alice');
      await setDoc(doc(db, 'users/alice'), account('alice'));
      for (const marker of [
        { legacyImportedAt: NOW },
        { legacyServerImportedAt: NOW, legacyServerCheckedAt: NOW, legacyServerImport: { added: 3, profileRestored: true }, legacyMovedIds: ['w_1'] },
        { legacyServerRecheck: { added: 0 }, legacyServerCheckedAt: NOW },
        { legacyServerSources: { aistudio: NOW, render: NOW }, legacyMovedIds: Array.from({ length: 2000 }, (_, i) => `w_${i}`) }
      ]) await assertSucceeds(setDoc(doc(db, 'users/alice'), marker, { merge: true }));
    });
    it('chat of 100 messages, not 101; only the history document', async () => {
      const messages = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, sender: 'user', timestamp: NOW, text: 'hi' }));
      const db = as('alice');
      await assertSucceeds(setDoc(doc(db, 'users/alice/chat/history'), { messages: messages(100), updatedAt: NOW }));
      await assertFails(setDoc(doc(db, 'users/alice/chat/history'), { messages: messages(101), updatedAt: NOW }));
      await assertFails(setDoc(doc(db, 'users/alice/chat/other'), { messages: [], updatedAt: NOW }));
    });
    it('rubbish is still refused: 61 fields, over-limit numbers, forged id or owner', async () => {
      const good = serializeWorkout('alice', workout('w_1'));
      const put = (extra: any) => setDoc(doc(as('alice'), 'users/alice/workouts/w_1'), { ...good, ...extra });
      await assertFails(put(Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`f${i}`, i]))));
      await assertFails(put({ totalSets: 1001 }));
      await assertFails(put({ durationSeconds: -1 }));
      await assertFails(put({ userId: 'bob' }));
      await assertFails(put({ id: 'w_2' }));
    });
  });

  describe('R10, C4: History loads', () => {
    beforeEach(async () => {
      for (const u of ['alice', 'bob']) {
        await plant(`users/${u}`, account(u));
        await plant(`users/${u}/workouts/w_1`, serializeWorkout(u, workout('w_1')));
        await plant(`users/${u}/workouts/w_no_owner`, workout('w_no_owner'));
        await plant(`users/${u}/templates/tpl_1`, mainTemplate(u, 'tpl_1'));
        await plant(`users/${u}/chat/history`, { messages: [], updatedAt: NOW });
        await plant(`users/${u}/personalRecords/bench`, mainRecord(u, 'bench'));
      }
    });
    it("the app's unfiltered listing works, including old documents without userId", async () => {
      expect((await getDocs(collection(as('alice'), 'users/alice/workouts'))).size).toBe(2);
      expect((await getDocs(collection(as('alice'), 'users/alice/templates'))).size).toBe(1);
    });
    it("main's filtered listing works too (X3)", async () => {
      for (const [name, n] of [['workouts', 500], ['templates', 200], ['personalRecords', 300]] as const) {
        await assertSucceeds(getDocs(query(collection(as('alice'), `users/alice/${name}`), where('userId', '==', 'alice'), limit(n))));
      }
    });
    it('R11: nobody else can read, list, change or delete any of it', async () => {
      const strangers: Array<[string, any]> = [
        ['bob', as('bob')],
        ['verified bob', as('bob', { email: 'bob@example.test', email_verified: true })],
        ["bob claiming alice's email", as('bob', { email: 'alice@example.test', email_verified: true })],
        ['guest', as('anon1', { firebase: { sign_in_provider: 'anonymous' } })],
        ['signed out', env.unauthenticatedContext().firestore()]
      ];
      for (const [who, db] of strangers) {
        for (const p of ['users/alice', 'users/alice/workouts/w_1', 'users/alice/templates/tpl_1', 'users/alice/chat/history', 'users/alice/personalRecords/bench']) {
          await assertFails(getDoc(doc(db, p))).catch(e => { throw new Error(`${who} read ${p}: ${e.message}`); });
          await assertFails(setDoc(doc(db, p), { name: 'hacked' }, { merge: true })).catch(e => { throw new Error(`${who} wrote ${p}: ${e.message}`); });
          await assertFails(deleteDoc(doc(db, p))).catch(e => { throw new Error(`${who} deleted ${p}: ${e.message}`); });
        }
        for (const c of ['workouts', 'templates', 'personalRecords', 'chat']) {
          await assertFails(getDocs(collection(db, `users/alice/${c}`)));
          await assertFails(getDocs(query(collection(db, `users/alice/${c}`), where('userId', '==', 'alice'))));
          await assertFails(getDocs(collectionGroup(db, c)));
        }
        await assertFails(getDocs(collection(db, 'users')));
      }
    });
    it('cannot take over an existing account document or plant one for someone else', async () => {
      await assertFails(setDoc(doc(as('bob'), 'users/alice'), account('bob')));
      await assertFails(setDoc(doc(as('bob'), 'users/carol'), account('carol')));
      await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { id: 'bob' }));
    });
    it('the move ledger and unknown paths are closed to everyone', async () => {
      for (const p of ['dataMove/alice', 'dataMove/alice/items/workout_w_1', 'secrets/x', 'users/alice/unknown/x']) {
        await assertFails(getDoc(doc(as('alice'), p)));
        await assertFails(setDoc(doc(as('alice'), p), { a: 1 }));
      }
      await assertFails(setDoc(doc(as('alice'), 'test/connection'), { a: 1 }));
    });
  });

  describe("X3: main's app still works on the same database", () => {
    const merge = (db: any, path: string, data: any) => setDoc(doc(db, path), data, { merge: true });
    it.each([['Google (verified)', { email_verified: true }], ['email (unverified)', { email_verified: false }]])('new documents, %s', async (_l, token) => {
      const db = as('alice', token);
      await assertSucceeds(merge(db, 'users/alice', { id: 'alice', email: 'alice@example.test', username: 'Alice', updatedAt: NOW }));
      await assertSucceeds(merge(db, 'users/alice', { id: 'alice', email: 'alice@example.test', username: 'Alice', profile: account('alice').profile, updatedAt: NOW }));
      await assertSucceeds(merge(db, 'users/alice/workouts/w_1', mainWorkout('alice', 'w_1')));
      await assertSucceeds(merge(db, 'users/alice/templates/tpl_1', mainTemplate('alice', 'tpl_1')));
      await assertSucceeds(merge(db, 'users/alice/personalRecords/bench', mainRecord('alice', 'bench')));
      await assertSucceeds(merge(db, 'users/alice/personalRecords/bench', { ...mainRecord('alice', 'bench'), maxWeightKg: 110 }));
      await assertSucceeds(deleteDoc(doc(db, 'users/alice/workouts/w_1')));
    });
    it('main edits what we wrote, and we edit what main wrote', async () => {
      const db = as('alice', { email_verified: true });
      await assertSucceeds(setDoc(doc(db, 'users/alice'), account('alice', { templatesSeededAt: NOW, legacyMovedIds: ['w_1'], legacyServerSources: { aistudio: NOW } })));
      await assertSucceeds(merge(db, 'users/alice', { id: 'alice', email: 'a@example.test', username: 'A', profile: account('alice').profile, updatedAt: NOW }));
      const ours = serializeWorkout('alice', workout('w_1', { prCount: 2, rating: 4, createdAt: NOW }));
      await assertSucceeds(setDoc(doc(db, 'users/alice/workouts/w_1'), ours));
      await assertSucceeds(merge(db, 'users/alice/workouts/w_1', mainWorkout('alice', 'w_1')));
      await assertSucceeds(setDoc(doc(db, 'users/alice/workouts/w_1'), ours));
    });
  });

  it('F28: sample workouts are ordinary data to the rules, so hiding them is the app\'s job', async () => {
    const demo = getGuestShowcaseWorkouts()[0];
    await assertSucceeds(setDoc(doc(as('alice'), `users/alice/workouts/${demo.id}`), serializeWorkout('alice', demo)));
  });
});
