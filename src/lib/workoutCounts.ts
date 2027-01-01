import { WorkoutExercise } from '../types';

/** A list as it is, or the values of an object that old data stored in its place. */
const listOf = (value: any): any[] =>
  Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : [];

/**
 * The sets of a stored exercise, whatever shape an older version saved: a list, an object of sets,
 * or only how many were done (3 or "3"). Empty entries are left out. A bare number becomes that
 * many done sets (at most 100), with the exercise's own weight and reps if it has them. A set
 * without a done mark is returned as it is: ask isSetDone. For reading only.
 */
export function setsOf(exercise: unknown): any[] {
  const { sets, weightKg, reps } = (exercise || {}) as { sets?: unknown; weightKg?: unknown; reps?: unknown };
  if (typeof sets === 'number' || typeof sets === 'string') {
    const count = Math.min(Math.floor(Number(sets)), 100);
    if (!(count > 0)) return [];
    return Array.from({ length: count }, () => ({
      completed: true, type: 'normal', weightKg: Number(weightKg) || 0, reps: Number(reps) || 0
    }));
  }
  return listOf(sets).filter(s => s && typeof s === 'object');
}

/** Done, or stored before sets had a done mark: completed is truthy, undefined or null. */
export function isSetDone(set: unknown): boolean {
  if (!set || typeof set !== 'object') return false;
  const { completed } = set as { completed?: unknown };
  return completed === undefined || completed === null || Boolean(completed);
}

/**
 * Weight times reps of the done sets of one exercise, without warm-ups. Every total worked out from
 * sets uses this. Not rounded: round the sum. A finished workout keeps showing its stored total.
 */
export function exerciseVolumeKg(exercise: unknown): number {
  return setsOf(exercise)
    .filter(s => isSetDone(s) && s.type !== 'warmup')
    .reduce((sum, s) => sum + (Number(s.weightKg) || 0) * (Number(s.reps) || 0), 0);
}

/** The exercises something was done for, a warm-up included */
export const exercisesWithDoneSets = (exercises: WorkoutExercise[]): WorkoutExercise[] =>
  (Array.isArray(exercises) ? exercises : []).filter(ex => setsOf(ex).some(isSetDone));

/**
 * Does this workout count for the streak, the week and the calendar? Only if something was done.
 * It stays in History either way.
 */
export function countsAsTraining(workout: unknown): boolean {
  if (!workout || typeof workout !== 'object') return false;
  const { exercises, totalSets } = workout as { exercises?: unknown; totalSets?: unknown };
  let hasReadableSet = false;
  for (const exercise of listOf(exercises)) {
    const sets = exercise?.sets;
    // Some old workouts stored only how many sets were done
    if ((typeof sets === 'number' || typeof sets === 'string') && Number(sets) > 0) return true;
    for (const set of listOf(sets)) {
      if (isSetDone(set)) return true;
      if (set && typeof set === 'object') hasReadableSet = true;
    }
  }
  return !hasReadableSet && Number(totalSets) > 0;
}
