import { WorkoutSet } from '../../types';

export type LastTime = Pick<WorkoutSet, 'weightKg' | 'reps'> | undefined;

/** Last time's weight, shown as a hint in an empty field. A bodyweight set has none: empty means +0. */
export const weightHint = (isBodyweight: boolean, lastTime: LastTime): number | null =>
  !isBodyweight && lastTime && lastTime.weightKg > 0 ? lastTime.weightKg : null;

/** Last time's reps, shown as a hint in an empty field */
export const repsHint = (lastTime: LastTime): number | null =>
  lastTime && lastTime.reps > 0 ? lastTime.reps : null;

/**
 * What the empty fields of a set hint: last time's values, until the user departs from last time's
 * weight. From there on the weight entered in the nearest set above carries down. Reps never do,
 * warm-ups and working sets don't look at each other, and a drop set's lower weight only carries
 * to another drop set. `lastTime` has the same positions as `sets`.
 */
export function hintFor(sets: WorkoutSet[], index: number, lastTime: LastTime[]): LastTime {
  const own = lastTime?.[index];
  const looksAt = (from: WorkoutSet, to: WorkoutSet) =>
    (from.type === 'warmup') === (to?.type === 'warmup') && (from.type !== 'drop' || to?.type === 'drop');
  for (let i = index - 1; i >= 0; i--) {
    const weightKg = Number(sets[i]?.weightKg) || 0;
    if (weightKg <= 0 || !looksAt(sets[i], sets[index])) continue;
    const asLastTime = weightKg === Number(lastTime?.[i]?.weightKg);
    if (asLastTime && own && Number(own.weightKg) > 0) return own;
    return { weightKg, reps: own?.reps ?? 0 };
  }
  return own;
}

const hasReps = (set: Pick<WorkoutSet, 'reps'>) => Number(set.reps) > 0;

/**
 * What tapping Done changes, or null when reps are missing: nothing may change then. Marking a
 * set done saves the hints its empty fields show, so what was on the screen is what gets logged.
 * Typed values stay, and un-ticking only un-ticks.
 */
export function toggleDone(
  set: Pick<WorkoutSet, 'weightKg' | 'reps' | 'completed'>,
  isBodyweight: boolean,
  lastTime: LastTime
): Partial<WorkoutSet> | null {
  if (set.completed) return { completed: false };
  const weightKg = set.weightKg ? null : weightHint(isBodyweight, lastTime);
  const reps = hasReps(set) ? null : repsHint(lastTime);
  if (!hasReps(set) && reps === null) return null;
  return {
    completed: true,
    ...(weightKg !== null && { weightKg }),
    ...(reps !== null && { reps })
  };
}

/**
 * What leaving the Reps field changes, or null for nothing. Clearing the reps of a done set makes
 * it not done. A set saved long ago as done with 0 reps had none to clear, so it is left alone.
 */
export function afterRepsEdit(
  set: Pick<WorkoutSet, 'reps' | 'completed'>,
  repsOnFocus: number
): { completed: false } | null {
  return set.completed && !hasReps(set) && repsOnFocus > 0 ? { completed: false } : null;
}
