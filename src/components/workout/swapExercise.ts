import { Exercise, WorkoutExercise, WorkoutSet } from '../../types';
import { canonicalExerciseId, isBodyweightExercise } from '../../lib/exerciseDatabase';

/**
 * Swaps an exercise in a running workout. Sets already done were done with the old exercise, so
 * they stay under it, and the new one goes directly below with the sets that are left, empty.
 */
export function swapExercise(
  exercises: WorkoutExercise[],
  index: number,
  to: Pick<Exercise, 'id' | 'name' | 'equipment'>,
  newId: string
): WorkoutExercise[] {
  const old = exercises[index];
  if (!old || canonicalExerciseId(old.exerciseId) === canonicalExerciseId(to.id)) return exercises;

  const isBodyweight = to.equipment === 'bodyweight' || isBodyweightExercise(to.id, to.name, to.equipment);
  const sets: WorkoutSet[] = (old.sets && typeof old.sets === 'object' ? Object.values(old.sets) : []).filter(
    s => s && typeof s === 'object'
  );
  const done = sets.filter(s => s.completed);
  const left: Array<Partial<WorkoutSet>> = sets.filter(s => !s.completed);

  const { target, ...rest } = old;
  const swapped = {
    exerciseId: to.id,
    exerciseName: to.name,
    isBodyweight,
    sets: (left.length ? left : [{}]).map((s, n) => ({
      id: s.id || `s_${newId}_${n}`,
      setNumber: n + 1,
      type: s.type || ('normal' as const),
      weightKg: 0,
      reps: 0,
      isBodyweight,
      completed: false
    })),
    // The rep range still applies; the suggested weight was for the other lift
    ...(target && { target: { repMin: target.repMin, repMax: target.repMax } })
  };

  const replacement: WorkoutExercise[] = done.length
    ? [
        { ...old, sets: done.map((s, n) => ({ ...s, setNumber: n + 1 })) },
        {
          id: newId,
          ...(old.targetRestSeconds !== undefined && { targetRestSeconds: old.targetRestSeconds }),
          ...swapped
        }
      ]
    : [{ ...rest, ...swapped }];
  return [...exercises.slice(0, index), ...replacement, ...exercises.slice(index + 1)];
}
