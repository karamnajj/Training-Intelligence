import { WorkoutExercise, WorkoutSet } from '../../types';

export const countSets = (exercises: WorkoutExercise[]): number =>
  exercises.reduce((sum, e) => sum + (Array.isArray(e.sets) ? e.sets.length : 0), 0);

/** The exercises without one set: later sets are renumbered, and that exercise goes too if it was its last. The others stay as they are, whatever they hold. */
export const withoutSet = (exercises: WorkoutExercise[], exerciseIndex: number, setIndex: number): WorkoutExercise[] =>
  exercises
    .map((e, i) =>
      i === exerciseIndex
        ? { ...e, sets: (Array.isArray(e.sets) ? e.sets : []).filter((_, n) => n !== setIndex).map((s, n) => ({ ...s, setNumber: n + 1 })) }
        : e
    )
    .filter((e, i) => i !== exerciseIndex || e.sets.length > 0);

export interface RemovedSet {
  /** The id of the exercise in this workout, not its id in the exercise list */
  exerciseId: string;
  set: WorkoutSet;
  /** Ids of the sets that were above it, removed ones that can still come back included */
  aboveIds: string[];
  /** Which exercise it was done with: a swap can keep the id above and put another exercise there */
  ofExercise?: string;
}

/** Just after the last set that was above it; 0 if none is left. */
function restoreIndex(sets: WorkoutSet[], removed: RemovedSet): number {
  for (let i = sets.length - 1; i >= 0; i--) {
    if (removed.aboveIds.includes(sets[i]?.id)) return i + 1;
  }
  return 0;
}

const inOrder = (sets: WorkoutSet[]) => sets.map((s, n) => ({ ...s, setNumber: n + 1 }));

/** Undo finds sets by id, and old data can lack them or hold one twice */
function withOwnIds(sets: WorkoutSet[]): WorkoutSet[] {
  const seen = new Set<string>();
  return sets.map((s, n) => {
    if (!s) return s;
    const id = s.id && !seen.has(s.id) ? s.id : `s_${Date.now()}_${n}_${Math.random().toString(36).slice(2, 7)}`;
    seen.add(id);
    return id === s.id ? s : { ...s, id };
  });
}

/**
 * The exercises without one set, as withoutSet gives them, and what is needed to put it back.
 * `pending` are the sets that still offer Undo. An exercise goes with its last set, and then only
 * undoRemove of removeExercise can bring it back: use removeExercise for a last set.
 */
export function removeSet(
  exercises: WorkoutExercise[],
  exerciseIndex: number,
  setIndex: number,
  pending: RemovedSet[] = []
): { exercises: WorkoutExercise[]; removed: RemovedSet } {
  const exercise = exercises[exerciseIndex];
  const sets = withOwnIds(Array.isArray(exercise?.sets) ? exercise.sets : []);
  return {
    exercises: withoutSet(exercises.map((e, i) => (i === exerciseIndex ? { ...e, sets } : e)), exerciseIndex, setIndex),
    removed: {
      exerciseId: exercise?.id,
      ofExercise: exercise?.exerciseId,
      set: sets[setIndex],
      aboveIds: [
        ...sets.slice(0, Math.max(0, setIndex)).map(s => s?.id),
        ...pending.filter(p => p.exerciseId === exercise?.id && restoreIndex(sets, p) <= setIndex).map(p => p.set?.id)
      ].filter(Boolean)
    }
  };
}

/** Is its exercise still there? If not (removed, or swapped for another one), its Undo should go. */
export const canUndoRemoveSet = (exercises: WorkoutExercise[], removed: RemovedSet): boolean =>
  exercises.some(e => isItsExercise(e, removed));

const isItsExercise = (e: WorkoutExercise, removed: RemovedSet) =>
  Boolean(e) && e.id === removed.exerciseId && (removed.ofExercise === undefined || e.exerciseId === removed.ofExercise);

/** Puts it back into its exercise as it is now, so edits made since then stay. Twice gives it back once. */
export function undoRemoveSet(exercises: WorkoutExercise[], removed: RemovedSet): WorkoutExercise[] {
  const index = exercises.findIndex(e => isItsExercise(e, removed));
  if (index < 0 || !removed.set) return exercises;
  const sets = Array.isArray(exercises[index].sets) ? exercises[index].sets : [];
  if (sets.some(s => s?.id === removed.set.id)) return exercises;
  const at = restoreIndex(sets, removed);
  const restored = inOrder([...sets.slice(0, at), removed.set, ...sets.slice(at)]);
  return exercises.map((e, i) => (i === index ? { ...e, sets: restored } : e));
}
