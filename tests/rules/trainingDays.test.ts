/** TI-4 F51: the real rules accept a profile of 1 and of 7 training days, from its owner only. */
import { readFileSync } from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { DEFAULT_USER_PROFILE } from '../../src/lib/seedData';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-training-intel-days', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(async () => env?.cleanup());

const db = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: false }).firestore();

describe('TI-4 F51 training days under the real rules', () => {
  it.each([1, 7])('%i can be saved in a new account and changed to in an old one', async days => {
    const account = (trainingDaysPerWeek: number) => ({
      id: `ann${days}`, email: `ann${days}@example.test`, username: 'Ann',
      profile: { ...DEFAULT_USER_PROFILE, primaryGoal: 'recomposition', trainingDaysPerWeek }
    });
    const mine = doc(db(`ann${days}`), `users/ann${days}`);
    await assertSucceeds(setDoc(mine, account(days)));
    await assertSucceeds(setDoc(mine, account(4)));
    await assertSucceeds(setDoc(mine, account(days), { merge: true }));
    expect((await getDoc(mine)).data()?.profile.trainingDaysPerWeek).toBe(days);
    await assertFails(setDoc(doc(db('ben'), `users/ann${days}`), account(days)));
  });
});
