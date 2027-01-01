import { WorkoutExercise, WorkoutSet } from '../../types';
import { isSetDone, setsOf } from '../../lib/workoutCounts';

/**
 * The sets of a stored exercise as a list the edit window can show, whatever shape an old version
 * gave them. Sets that count as done are marked done, so they stay done when something is edited.
 * Reps or a weight that were never stored stay empty: they are not made up.
 */
export const editableSets = (exercise: WorkoutExercise, index = 0): WorkoutSet[] =>
  setsOf(exercise).map((s, n) => ({
    ...s,
    id: s.id || `s_${index}_${n}`,
    setNumber: s.setNumber || n + 1,
    ...(isSetDone(s) && { completed: true })
  }));

/** Each exercise as the edit window shows it, with the stored one it came from */
export type OpenedExercises = Map<WorkoutExercise, WorkoutExercise>;

/** The id, or a new one if it is missing or was seen before. Undo finds things by id. */
function ownId(id: unknown, seen: Set<unknown>, fallback: string): string {
  let own = id ? String(id) : fallback;
  for (let n = 2; seen.has(own); n++) own = `${id || fallback}_${n}`;
  seen.add(own);
  return own;
}

export const openExercises = (stored: WorkoutExercise[] | undefined): OpenedExercises => {
  const exerciseIds = new Set<unknown>();
  const setIds = new Set<unknown>();
  return new Map((Array.isArray(stored) ? stored : []).filter(ex => ex && typeof ex === 'object').map((ex, i) => {
    const original = ex as WorkoutExercise;
    const opened = {
      ...original,
      id: ownId(original.id, exerciseIds, `we_${i}`),
      sets: editableSets(original, i).map((s, n) => ({ ...s, id: ownId(s.id, setIds, `s_${i}_${n}`) }))
    };
    return [opened, original];
  }));
};

/** Nothing was added, removed or changed. Every edit makes a new exercise object, so the same object means untouched. */
export const isUntouched = (edited: WorkoutExercise[], opened: OpenedExercises): boolean =>
  edited.length === opened.size && edited.every(ex => opened.has(ex));

/** What to save: an exercise nobody touched goes back exactly as it was stored */
export const exercisesToSave = (edited: WorkoutExercise[], opened: OpenedExercises): WorkoutExercise[] =>
  edited.map(ex => opened.get(ex) ?? ex);
