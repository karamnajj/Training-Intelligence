import { MuscleId, Workout, WorkoutExercise, WorkoutSet } from '../../types';
import { EXERCISES_MAP, isBodyweightExercise } from '../../lib/exerciseDatabase';
import { getMuscleBroName } from '../../lib/muscleMath';
import { checkActiveSetPR } from '../../lib/prMath';
import { exerciseVolumeKg, isSetDone } from '../../lib/workoutCounts';

/** What the finish window shows. The saved workout uses the same numbers. */
export interface FinishSummary {
  /** Without warm-ups; saved as totalSets */
  setsDone: number;
  warmupsDone: number;
  /** Warm-ups included */
  setsNotDone: number;
  /** Rounded; without warm-ups; saved as totalVolumeKg */
  volumeKg: number;
  /** Saved as musclesTrained */
  muscles: MuscleId[];
  /** Each name once */
  muscleNames: string[];
  /** One per record set; the length is saved as prCount */
  records: Array<{ exerciseName: string; text: string }>;
}

const listOf = (value: any): any[] =>
  Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : [];
const isObject = (value: any) => Boolean(value) && typeof value === 'object';

/** The record check reads every exercise of every workout, and old data can hold gaps and names that are not text */
const readable = (workouts: Workout[]): Workout[] =>
  listOf(workouts).filter(isObject).map(w => ({
    ...w,
    exercises: listOf(w.exercises)
      .filter(isObject)
      .map(ex => (typeof ex.exerciseName === 'string' ? ex : { ...ex, exerciseName: '' }))
  }));

function recordText(set: WorkoutSet, ex: WorkoutExercise): string {
  const weight = Number(set.weightKg) || 0;
  const isBW = isBodyweightExercise(ex.exerciseId, ex.exerciseName) && (set.isBodyweight || weight === 0);
  return `${isBW ? (weight > 0 ? `BW+${weight} kg` : 'BW') : `${weight} kg`} × ${Number(set.reps)}`;
}

/** The exercises to save (records marked, targets taken off) and what the finish window shows about them. */
export function finishExercises(
  exercises: WorkoutExercise[],
  previousWorkouts: Workout[]
): { exercises: WorkoutExercise[]; summary: FinishSummary } {
  const history = readable(previousWorkouts);
  const muscles = new Set<MuscleId>();
  const records: FinishSummary['records'] = [];
  let setsDone = 0;
  let warmupsDone = 0;
  let setsNotDone = 0;
  let volume = 0;

  const finished = listOf(exercises).filter(isObject).map((ex: WorkoutExercise) => {
    // A target is guidance for the workout in progress. It must never reach a saved workout.
    const { target, ...saved } = ex;
    const sets: WorkoutSet[] = listOf(ex.sets);
    volume += exerciseVolumeKg(ex);
    return {
      ...saved,
      sets: sets.map((s, n) => {
        if (!isObject(s)) return s;
        if (!isSetDone(s)) {
          setsNotDone++;
          return s;
        }
        if (s.type === 'warmup') {
          warmupsDone++;
        } else {
          setsDone++;
          EXERCISES_MAP[ex.exerciseId]?.muscles?.forEach(m => muscles.add(m.muscleId));
        }
        const before = sets.slice(0, n).filter(isSetDone);
        const record = checkActiveSetPR(s, ex.exerciseId, String(ex.exerciseName || ''), history, before);
        if (!record.isPR) return s;
        records.push({ exerciseName: ex.exerciseName, text: recordText(s, ex) });
        return { ...s, isPR: true, prType: record.prType };
      })
    };
  });

  return {
    exercises: finished,
    summary: {
      setsDone,
      warmupsDone,
      setsNotDone,
      volumeKg: Math.round(volume),
      muscles: [...muscles],
      muscleNames: [...new Set([...muscles].map(getMuscleBroName))],
      records
    }
  };
}

/** Seconds to save, at least 60 */
export const finishedSeconds = (elapsedSeconds: number): number =>
  Math.max(60, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 60);
