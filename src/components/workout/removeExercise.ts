import { WorkoutExercise } from '../../types';

export interface RemovedExercise {
  exercise: WorkoutExercise;
  /** Ids of the exercises that were above it, removed ones that can still come back included */
  aboveIds: string[];
}

/** Where it belongs in the list as it is now: just after the last exercise that was above it; 0 if none is left. */
export function restoreIndex(exercises: WorkoutExercise[], removed: RemovedExercise): number {
  for (let i = exercises.length - 1; i >= 0; i--) {
    if (removed.aboveIds.includes(exercises[i]?.id)) return i + 1;
  }
  return 0;
}

/** The list without one exercise, and what is needed to put it back. `pending` are the ones that still offer Undo. */
export function removeExercise(
  exercises: WorkoutExercise[],
  index: number,
  pending: RemovedExercise[] = []
): { exercises: WorkoutExercise[]; removed: RemovedExercise } {
  return {
    exercises: exercises.filter((_, i) => i !== index),
    removed: {
      exercise: exercises[index],
      aboveIds: [
        ...exercises.slice(0, Math.max(0, index)).map(e => e?.id),
        ...pending.filter(p => restoreIndex(exercises, p) <= index).map(p => p.exercise?.id)
      ].filter(Boolean)
    }
  };
}

/** Puts it back into the list as it is now, so edits made since then stay. Twice gives it back once. */
export function undoRemove(exercises: WorkoutExercise[], removed: RemovedExercise): WorkoutExercise[] {
  const { exercise } = removed;
  if (!exercise || exercises.some(e => e === exercise || (exercise.id && e?.id === exercise.id))) return exercises;
  const at = restoreIndex(exercises, removed);
  return [...exercises.slice(0, at), exercise, ...exercises.slice(at)];
}
