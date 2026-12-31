import { Workout } from '../types';

const isEntry = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Leaves out exercises and sets that hold nothing (null), which would stop a screen from opening.
 * For the copy on screen only. Saving a workout leaves the same entries out (serializeWorkout).
 */
export function dropEmptyEntries(workout: Workout): Workout {
  const { exercises } = workout;
  if (!Array.isArray(exercises)) return workout;
  const damaged = exercises.some(e => !isEntry(e) || (Array.isArray(e.sets) && !e.sets.every(isEntry)));
  if (!damaged) return workout;
  return {
    ...workout,
    exercises: exercises
      .filter(isEntry)
      .map(e => (Array.isArray(e.sets) && !e.sets.every(isEntry) ? { ...e, sets: e.sets.filter(isEntry) } : e))
  };
}
