/** TI-3 F6g: a workout started from a routine or an AI plan, finished, and offered to the real rules. */
import { readFileSync } from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { serializeWorkout } from '../../src/lib/serialize';
import { isGenuineWorkout } from '../../src/lib/storageVault';
import { EXERCISES_MAP } from '../../src/lib/exerciseDatabase';
import { WORKOUT_TEMPLATES } from '../../src/lib/seedData';
import { exercisesFromPlan } from '../../src/components/workout/exerciseTarget';
import { swapExercise } from '../../src/components/workout/swapExercise';
import { finishExercises, finishedSeconds } from '../../src/components/workout/finishWorkout';

const SAVED_BY_7D9AC50 = {
  workout: ['id', 'userId', 'name', 'startedAt', 'completedAt', 'updatedAt', 'durationSeconds', 'notes', 'totalVolumeKg', 'totalSets', 'musclesTrained', 'exercises', 'prCount'],
  exercise: ['id', 'exerciseId', 'exerciseName', 'targetRestSeconds', 'isBodyweight', 'sets'],
  set: ['id', 'setNumber', 'type', 'weightKg', 'reps', 'isBodyweight', 'completed', 'completedAt', 'isPR', 'prType']
};
const extra = (objects: any[], known: string[]) => [...new Set(objects.flatMap(o => Object.keys(o)))].filter(k => !known.includes(k));

const aiPlan = Array.from({ length: 6 }, (_, i) => ({
  exerciseId: ['barbell_back_squat', 'pull_ups', 'incline_dumbbell_press'][i % 3], exerciseName: `Lift ${i}`, sets: 4, repMin: 5, repMax: 6,
  suggestedWeightKg: 60, restSeconds: 120, rir: 2, coachingNote: 'Slow down'
}));

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-training-intel-finished', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(async () => env?.cleanup());

describe('TI-3 F6g the finished workout under the real rules', () => {
  const plans: Array<[string, any[]]> = [...WORKOUT_TEMPLATES.map((t): [string, any[]] => [`routine ${t.name}`, t.exercises]), ['AI plan with weights', aiPlan]];
  it.each(plans)('%s', async (_name, items) => {
    const uid = 'ann';
    const running = exercisesFromPlan(items).map(e => ({
      ...e, sets: e.sets.map((s, i) => (i ? s : { ...s, weightKg: 60, reps: 5, completed: true, completedAt: new Date().toISOString() }))
    }));
    expect(running.some(e => e.target)).toBe(true);
    const { exercises, summary } = finishExercises(swapExercise(running, 0, EXERCISES_MAP.leg_extension, 'we_new'), []);
    const now = new Date().toISOString();
    const record = serializeWorkout(uid, {
      id: `workout_${Date.now()}`, userId: uid, name: 'Done', startedAt: now, completedAt: now, durationSeconds: finishedSeconds(1), notes: 'ok',
      totalVolumeKg: summary.volumeKg, totalSets: summary.setsDone, musclesTrained: summary.muscles, exercises, prCount: summary.records.length
    });
    expect(extra([record], SAVED_BY_7D9AC50.workout)).toEqual([]);
    expect(extra(record.exercises, SAVED_BY_7D9AC50.exercise)).toEqual([]);
    expect(extra(record.exercises.flatMap((e: any) => e.sets), SAVED_BY_7D9AC50.set)).toEqual([]);
    expect(isGenuineWorkout(record as any)).toBe(true);

    const mine = env.authenticatedContext(uid, { email: 'ann@example.test', email_verified: false }).firestore();
    const path = `users/${uid}/workouts/${record.id}`;
    await assertSucceeds(setDoc(doc(mine, path), record));
    expect((await getDoc(doc(mine, path))).data()).toEqual(record);
    const other = env.authenticatedContext('ben', { email: 'ben@example.test', email_verified: false }).firestore();
    await assertFails(getDoc(doc(other, path)));
    await assertFails(setDoc(doc(other, path), record));
  });
});
