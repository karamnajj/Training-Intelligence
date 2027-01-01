import { Workout, WorkoutSet } from '../types';
import { canonicalExerciseId } from './exerciseDatabase';
import { workoutTime } from './personalRecords';
import { isSetDone } from './workoutCounts';

export interface LastPerformance {
  /** Done sets with reps, in order, warm-ups included */
  done: WorkoutSet[];
  /** Same positions as that workout's sets; undefined where the set was not done or has no reps */
  hints: Array<WorkoutSet | undefined>;
}

const nameKey = (name: unknown): string => (typeof name === 'string' ? name.trim().toLowerCase() : '');

/** The set if it was really done. Old data can hold numbers as text, and hints get saved, so they become numbers. */
function doneSet(set: any): WorkoutSet | undefined {
  if (!isSetDone(set) || !(Number(set.reps) > 0)) return undefined;
  if (typeof set.reps === 'number' && typeof set.weightKg === 'number') return set;
  return { ...set, reps: Number(set.reps), weightKg: Number(set.weightKg) || 0 };
}

/** What was done the last time this exercise was trained, by workout date. Null if it never was. */
export function lastPerformance(exerciseId: string, exerciseName: string, workouts: Workout[]): LastPerformance | null {
  const id = canonicalExerciseId(exerciseId);
  const name = nameKey(exerciseName);
  let latest: LastPerformance | null = null;
  let latestTime = -Infinity;

  for (const workout of Array.isArray(workouts) ? workouts : []) {
    for (const ex of Array.isArray(workout?.exercises) ? workout.exercises : []) {
      if (!ex || typeof ex !== 'object') continue;
      const matches = (ex.exerciseId && canonicalExerciseId(ex.exerciseId) === id) || (name && nameKey(ex.exerciseName) === name);
      if (!matches || !ex.sets || typeof ex.sets !== 'object') continue;
      const hints = (Array.isArray(ex.sets) ? Array.from(ex.sets) : Object.values(ex.sets)).map(doneSet);
      const done = hints.filter((s): s is WorkoutSet => s !== undefined);
      if (!done.length) continue;
      const time = workoutTime(workout);
      if (time > latestTime) {
        latest = { done, hints };
        latestTime = time;
      }
      break;
    }
  }
  return latest;
}
