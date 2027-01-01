import { ExerciseTarget, MuscleId, WorkoutExercise } from '../../types';
import { EXERCISE_DATABASE, EXERCISES_MAP, canonicalExerciseId, isBodyweightExercise } from '../../lib/exerciseDatabase';

const toNumber = (value: unknown): number =>
  typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;

/** The target of a routine or plan, or undefined when it gives no usable rep range. */
export function makeTarget(from: { repMin?: unknown; repMax?: unknown; suggestedWeightKg?: unknown }): ExerciseTarget | undefined {
  const ends = [from?.repMin, from?.repMax].map(end => Math.round(toNumber(end)));
  if (!ends.every(end => Number.isFinite(end) && end >= 1)) return undefined;
  const weightKg = toNumber(from.suggestedWeightKg);
  return {
    repMin: Math.min(...ends),
    repMax: Math.max(...ends),
    ...(Number.isFinite(weightKg) && weightKg > 0 && { weightKg })
  };
}

/** "5 to 6 reps", "8 reps", "1 rep", "5 to 6 reps, 60 kg" */
export function targetText({ repMin, repMax, weightKg }: ExerciseTarget): string {
  const reps = repMin === repMax ? `${repMax} ${repMax === 1 ? 'rep' : 'reps'}` : `${repMin} to ${repMax} reps`;
  return weightKg ? `${reps}, ${weightKg} kg` : reps;
}

export interface PlanItem {
  exerciseId: string;
  exerciseName: string;
  targetSets?: number;
  sets?: number;
  restSeconds?: number;
  repMin?: unknown;
  repMax?: unknown;
  suggestedWeightKg?: unknown;
}

/** A plan comes from an AI or an old file, so an impossible number of sets is ignored */
const setCount = (item: PlanItem): number =>
  [item.targetSets, item.sets].map(n => Math.floor(toNumber(n))).find(n => n >= 1 && n <= 100) ?? 3;

/** Exercises for a new workout from a routine or a plan: empty sets, with the target. */
export function exercisesFromPlan(items: PlanItem[]): WorkoutExercise[] {
  const now = Date.now();
  return (Array.isArray(items) ? items : []).filter(Boolean).map((item, idx) => {
    const isBodyweight = isBodyweightExercise(item.exerciseId, item.exerciseName);
    const target = makeTarget(item);
    return {
      id: `we_${now}_${idx}`,
      exerciseId: item.exerciseId,
      exerciseName: item.exerciseName,
      targetRestSeconds: item.restSeconds,
      isBodyweight,
      ...(target && { target }),
      sets: Array.from({ length: setCount(item) }, (_, n) => ({
        id: `s_${now}_${idx}_${n}`,
        setNumber: n + 1,
        type: 'normal' as const,
        weightKg: 0,
        reps: 0,
        isBodyweight,
        completed: false
      }))
    };
  });
}

/** The muscles these exercises train, each once, for a new routine. An exercise the app doesn't know adds none. */
export function targetMusclesOf(exercises: Array<{ exerciseId: string; exerciseName?: string }>): MuscleId[] {
  const muscles = (Array.isArray(exercises) ? exercises : []).flatMap(item => {
    const id = String(item?.exerciseId ?? '');
    const name = String(item?.exerciseName ?? '').trim().toLowerCase();
    const known =
      EXERCISES_MAP[id] || EXERCISES_MAP[canonicalExerciseId(id)] || EXERCISE_DATABASE.find(e => e.name.toLowerCase() === name);
    return (known?.muscles || []).map(m => m.muscleId);
  });
  return [...new Set(muscles)];
}
