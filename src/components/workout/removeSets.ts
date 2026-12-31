import { WorkoutExercise } from '../../types';

export const countSets = (exercises: WorkoutExercise[]): number =>
  exercises.reduce((sum, e) => sum + (Array.isArray(e.sets) ? e.sets.length : 0), 0);

/** The exercises without one set: later sets are renumbered, and an exercise with no sets left goes too */
export const withoutSet = (exercises: WorkoutExercise[], exerciseIndex: number, setIndex: number): WorkoutExercise[] =>
  exercises
    .map((e, i) =>
      i === exerciseIndex
        ? { ...e, sets: (Array.isArray(e.sets) ? e.sets : []).filter((_, n) => n !== setIndex).map((s, n) => ({ ...s, setNumber: n + 1 })) }
        : e
    )
    .filter(e => Array.isArray(e.sets) && e.sets.length > 0);
