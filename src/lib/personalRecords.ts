import { Workout, PersonalRecord } from '../types';
import { calculateEstimated1RM } from './muscleMath';
import { canonicalExerciseId, EXERCISES_MAP, isBodyweightExercise } from './exerciseDatabase';

export function workoutTime(w: Workout): number {
  const t = w.completedAt || w.startedAt;
  return t ? new Date(t).getTime() || 0 : 0;
}

function setsOf(ex: any): any[] {
  if (Array.isArray(ex?.sets)) return ex.sets;
  if (ex?.sets && typeof ex.sets === 'object') return Object.values(ex.sets);
  if (typeof ex?.sets === 'number') {
    return Array.from({ length: ex.sets }).map(() => ({
      completed: true,
      weightKg: ex.suggestedWeightKg || ex.weightKg || 0,
      reps: ex.repMin || ex.reps || 0
    }));
  }
  return [];
}

/**
 * Personal records are derived from workout history rather than stored separately,
 * so they can never drift out of sync with the workouts they came from.
 * (Same rules the server used before the move to Firestore.)
 */
export function computePersonalRecords(workouts: Workout[]): PersonalRecord[] {
  const prMap = new Map<string, PersonalRecord>();
  const chronological = [...(workouts || [])].sort((a, b) => workoutTime(a) - workoutTime(b));

  for (const w of chronological) {
    for (const ex of w.exercises || []) {
      if (!ex?.exerciseId) continue;
      const exerciseId = canonicalExerciseId(ex.exerciseId);
      const validSets = setsOf(ex).filter(
        s =>
          s &&
          s.completed &&
          (Number(s.reps) || 0) > 0 &&
          ((Number(s.weightKg) || 0) > 0 ||
            s.isBodyweight ||
            isBodyweightExercise(ex.exerciseId, ex.exerciseName) ||
            Number(s.weightKg) === 0)
      );

      for (const s of validSets) {
        const weight = Number(s.weightKg) || 0;
        const reps = Number(s.reps) || 0;
        const e1rm = calculateEstimated1RM(weight, reps);
        const achievedAt = w.completedAt || w.startedAt || new Date().toISOString();
        const existing = prMap.get(exerciseId);

        if (!existing) {
          prMap.set(exerciseId, {
            exerciseId,
            // A renamed exercise shows its new library name; otherwise keep what was logged.
            exerciseName: exerciseId !== ex.exerciseId ? EXERCISES_MAP[exerciseId].name : ex.exerciseName || exerciseId,
            maxWeightKg: weight,
            maxReps: reps,
            estimated1RMKg: e1rm,
            achievedAt,
            workoutId: w.id
          });
        } else if (
          weight > existing.maxWeightKg ||
          (weight === existing.maxWeightKg && reps > existing.maxReps) ||
          e1rm > existing.estimated1RMKg
        ) {
          existing.maxWeightKg = weight;
          existing.maxReps = reps;
          existing.estimated1RMKg = e1rm;
          existing.achievedAt = achievedAt;
          existing.workoutId = w.id;
        }
      }
    }
  }

  return Array.from(prMap.values());
}

export function sortWorkoutsNewestFirst(workouts: Workout[]): Workout[] {
  return [...workouts].sort((a, b) => workoutTime(b) - workoutTime(a));
}
