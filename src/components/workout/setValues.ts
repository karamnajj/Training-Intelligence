import { WorkoutSet } from '../../types';

type LastTime = Pick<WorkoutSet, 'weightKg' | 'reps'> | undefined;

/** Last time's weight, shown as a hint in an empty field. A bodyweight set has none: empty means +0. */
export const weightHint = (isBodyweight: boolean, lastTime: LastTime): number | null =>
  !isBodyweight && lastTime && lastTime.weightKg > 0 ? lastTime.weightKg : null;

/** Last time's reps, shown as a hint in an empty field */
export const repsHint = (lastTime: LastTime): number | null =>
  lastTime && lastTime.reps > 0 ? lastTime.reps : null;

/**
 * What tapping Done changes. Marking a set done saves the hints its empty fields show, so what
 * was on the screen is what gets logged. Typed values stay, and un-ticking only un-ticks.
 */
export function toggleDone(
  set: Pick<WorkoutSet, 'weightKg' | 'reps' | 'completed'>,
  isBodyweight: boolean,
  lastTime: LastTime
): Partial<WorkoutSet> {
  if (set.completed) return { completed: false };
  const weightKg = set.weightKg ? null : weightHint(isBodyweight, lastTime);
  const reps = set.reps ? null : repsHint(lastTime);
  return {
    completed: true,
    ...(weightKg !== null && { weightKg }),
    ...(reps !== null && { reps })
  };
}
