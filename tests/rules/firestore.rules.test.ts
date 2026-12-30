import { readFileSync } from 'fs';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  RulesTestEnvironment
} from '@firebase/rules-unit-testing';
import { arrayUnion, doc, setDoc, getDoc, deleteDoc, collection, getDocs, query, where } from 'firebase/firestore';

import { serializeTemplate, serializeWorkout } from '../../src/lib/serialize';
import { DEFAULT_USER_PROFILE, WORKOUT_TEMPLATES } from '../../src/lib/seedData';

let env: RulesTestEnvironment;

const workout = {
  id: 'w_1734300000000_ab12',
  name: 'Push Day',
  startedAt: '2026-12-01T10:00:00.000Z',
  completedAt: '2026-12-01T11:00:00.000Z',
  durationSeconds: 3600,
  totalSets: 1,
  exercises: [{ id: 'we_1', exerciseId: 'barbell_bench_press', exerciseName: 'Bench', sets: [{ id: 's_1', weightKg: 100, reps: 5, completed: true }] }]
} as any;

const accountDoc = (uid: string) => ({
  id: uid,
  email: `${uid}@example.com`,
  username: 'Alice',
  profile: { ...DEFAULT_USER_PROFILE, id: `prof_${uid}`, name: 'Alice' },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z'
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-training-intel',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') }
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => env.clearFirestore());

describe('account documents', () => {
  it('lets a user create and read their own account', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertSucceeds(setDoc(doc(db, 'users/alice'), accountDoc('alice')));
    await assertSucceeds(getDoc(doc(db, 'users/alice')));
  });

  it("blocks reading or writing someone else's account", async () => {
    const alice = env.authenticatedContext('alice').firestore();
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'users/bob'), accountDoc('bob')));
    await assertFails(getDoc(doc(alice, 'users/bob')));
    await assertFails(setDoc(doc(alice, 'users/bob'), accountDoc('bob')));
  });

  it('blocks signed-out access', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anon, 'users/alice')));
  });

  it('allows the merge writes the app makes (templatesSeededAt, legacyImportedAt)', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await setDoc(doc(db, 'users/alice'), accountDoc('alice'));
    await assertSucceeds(setDoc(doc(db, 'users/alice'), { templatesSeededAt: 'x', legacyImportedAt: 'y' }, { merge: true }));
  });
});

describe('workouts', () => {
  it('accepts workouts exactly as the app serialises them', async () => {
    const db = env.authenticatedContext('alice').firestore();
    const data = serializeWorkout('alice', workout);
    await assertSucceeds(setDoc(doc(db, `users/alice/workouts/${data.id}`), data));
    // edit + delete
    await assertSucceeds(setDoc(doc(db, `users/alice/workouts/${data.id}`), serializeWorkout('alice', { ...workout, name: 'Edited' })));
    await assertSucceeds(deleteDoc(doc(db, `users/alice/workouts/${data.id}`)));
  });

  it('accepts an oversized workout after the app trims it', async () => {
    const db = env.authenticatedContext('alice').firestore();
    const big = { ...workout, name: 'x'.repeat(300), notes: 'n'.repeat(9000), exercises: Array.from({ length: 140 }, () => workout.exercises[0]) };
    const data = serializeWorkout('alice', big);
    await assertSucceeds(setDoc(doc(db, `users/alice/workouts/${data.id}`), data));
  });

  it("blocks writing into another user's workouts or forging userId", async () => {
    const db = env.authenticatedContext('alice').firestore();
    const data = serializeWorkout('bob', workout);
    await assertFails(setDoc(doc(db, `users/bob/workouts/${data.id}`), data));
    await assertFails(setDoc(doc(db, `users/alice/workouts/${data.id}`), data));
    await assertFails(getDocs(collection(db, 'users/bob/workouts')));
  });
});

describe('templates', () => {
  it('accepts the default templates the app seeds for new accounts', async () => {
    const db = env.authenticatedContext('alice').firestore();
    for (const t of WORKOUT_TEMPLATES) {
      const id = `tpl_alice_${t.id}`;
      const data = JSON.parse(JSON.stringify({ ...t, id, userId: 'alice', updatedAt: '2026-12-01T00:00:00.000Z' }));
      await assertSucceeds(setDoc(doc(db, `users/alice/templates/${id}`), data));
    }
  });
});

describe('AI chat history', () => {
  const messages = [{ id: 'm1', sender: 'user', timestamp: '2026-12-01T00:00:00Z', text: 'Hi coach' }];

  it('lets a user save and read their chat', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertSucceeds(setDoc(doc(db, 'users/alice/chat/history'), { messages, updatedAt: 'now' }));
    await assertSucceeds(getDoc(doc(db, 'users/alice/chat/history')));
  });

  it("blocks other users' chats, other doc ids and oversized histories", async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertFails(setDoc(doc(db, 'users/bob/chat/history'), { messages, updatedAt: 'now' }));
    await assertFails(setDoc(doc(db, 'users/alice/chat/other'), { messages, updatedAt: 'now' }));
    await assertFails(setDoc(doc(db, 'users/alice/chat/history'), { messages: Array(101).fill(messages[0]), updatedAt: 'now' }));
  });
});

// Email/password users never verify their address: nothing may depend on it.
const member = (uid = 'alice') =>
  env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: false }).firestore();

describe('unverified members', () => {
  it('can save an account with every setup and transfer marker', async () => {
    const ref = doc(member(), 'users/alice');
    await assertSucceeds(setDoc(ref, accountDoc('alice')));
    for (const marker of [
      { templatesSeededAt: 'x', templatesSeedVersion: 2 },
      { legacyImportedAt: 'x', legacyMovedIds: arrayUnion('w1') },
      { legacyServerImportedAt: 'x', legacyServerCheckedAt: 'x', legacyServerSources: { aistudio: 'x' }, legacyServerImport: { aistudio: { added: 1 } } },
      { legacyServerCheckedAt: 'x', legacyServerRecheck: { render: { added: 0 } }, legacyMovedIds: arrayUnion('w2') }
    ]) {
      await assertSucceeds(setDoc(ref, marker, { merge: true }));
    }
  });

  it('cannot write unknown or mistyped account fields, or someone else\'s id', async () => {
    const ref = doc(member(), 'users/alice');
    await assertFails(setDoc(ref, { ...accountDoc('alice'), isAdmin: true }));
    await assertFails(setDoc(ref, { ...accountDoc('alice'), id: 'bob' }));
    await assertSucceeds(setDoc(ref, accountDoc('alice')));
    await assertFails(setDoc(ref, { isAdmin: true }, { merge: true }));
    await assertFails(setDoc(ref, { legacyMovedIds: 'w1' }, { merge: true }));
  });

  it('can save a workout with a PR count and edit one from an older version', async () => {
    const db = member();
    const path = `users/alice/workouts/${workout.id}`;
    // an old doc: no userId, plus fields this version has never heard of
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), { ...workout, createdAt: workout.startedAt, mood: 'ok', old: { a: 1 } }));
    const edited = serializeWorkout('alice', { ...workout, createdAt: workout.startedAt, prCount: 2, mood: 'ok' });
    await assertSucceeds(setDoc(doc(db, path), edited));
    await assertSucceeds(setDoc(doc(db, path), serializeWorkout('alice', workout))); // createdAt dropped
    await assertSucceeds(deleteDoc(doc(db, path)));
  });

  it('are refused a workout that would break the app', async () => {
    const db = member();
    const good = serializeWorkout('alice', workout);
    const ref = doc(db, `users/alice/workouts/${good.id}`);
    await assertFails(setDoc(ref, { ...good, id: 'other' }));
    await assertFails(setDoc(ref, { ...good, startedAt: 5 }));
    await assertFails(setDoc(ref, { ...good, totalSets: 1001 }));
    await assertFails(setDoc(ref, { ...good, ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`x${i}`, i])) }));
  });

  it('can save and edit templates exactly as the app serialises them', async () => {
    for (const t of WORKOUT_TEMPLATES) {
      const data = serializeTemplate('alice', t);
      const ref = doc(member(), `users/alice/templates/${data.id}`);
      await assertSucceeds(setDoc(ref, data));
      await assertSucceeds(setDoc(ref, serializeTemplate('alice', { ...t, name: 'Mine' })));
    }
  });
});

describe('listing', () => {
  it.each(['workouts', 'templates', 'personalRecords'])('%s: the whole list for the owner, nothing for anyone else', async name => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), `users/alice/${name}/old`), { id: 'old' })); // no userId
    await assertSucceeds(getDocs(collection(member(), `users/alice/${name}`)));
    await assertFails(getDocs(collection(member('bob'), `users/alice/${name}`)));
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), `users/alice/${name}`)));
  });
});

describe('the previous version, which shares the live database', () => {
  it('can still save and list', async () => {
    const db = member();
    await assertSucceeds(setDoc(doc(db, 'users/alice'), { id: 'alice', email: 'a@example.com', username: 'A', updatedAt: 'x' }, { merge: true }));
    const { updatedAt, ...w } = serializeWorkout('alice', workout);
    await assertSucceeds(setDoc(doc(db, `users/alice/workouts/${w.id}`), { ...w, updatedAt }, { merge: true }));
    await assertSucceeds(getDocs(query(collection(db, 'users/alice/workouts'), where('userId', '==', 'alice'))));
    const record = { id: 'r1', userId: 'alice', exerciseId: 'squat', maxWeightKg: 100, maxReps: 5, estimated1RMKg: 116, updatedAt: 'x' };
    await assertSucceeds(setDoc(doc(db, 'users/alice/personalRecords/r1'), record));
    await assertSucceeds(setDoc(doc(db, 'users/alice/personalRecords/r1'), { ...record, maxWeightKg: 110 }, { merge: true }));
  });
});

describe('everything else', () => {
  it('is refused', async () => {
    const db = member();
    await assertFails(getDoc(doc(db, 'dataMove/alice')));
    await assertFails(setDoc(doc(db, 'dataMove/alice'), { targetUid: 'alice' }));
    await assertFails(setDoc(doc(db, 'test/connection'), { a: 1 }));
    await assertFails(getDocs(collection(db, 'users')));
  });
});
