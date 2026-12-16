import { readFileSync } from 'fs';
import { describe, it, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  RulesTestEnvironment
} from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';

vi.mock('../../src/lib/firebase', () => ({ db: {}, auth: {} }));
import { serializeWorkout } from '../../src/lib/cloudStore';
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
