import { Workout } from '../../types';

/**
 * The start, end and duration to save after an edit: nothing when neither was changed in the window,
 * so a rename leaves them as they were stored. What was not changed keeps its stored value, because the
 * window shows it rounded to minutes.
 */
export function editedTimes(
  workout: Pick<Workout, 'startedAt' | 'durationSeconds'>,
  shown: { dateTimeLocal: string; minutes: number },
  edited: { dateTimeLocal: string; minutes: number }
): Partial<Pick<Workout, 'startedAt' | 'completedAt' | 'durationSeconds'>> {
  const dateChanged = edited.dateTimeLocal !== shown.dateTimeLocal;
  const minutesChanged = edited.minutes !== shown.minutes;
  if (!dateChanged && !minutesChanged) return {};

  const start = new Date(!dateChanged && workout.startedAt ? workout.startedAt : edited.dateTimeLocal);
  const durationSeconds = !minutesChanged && workout.durationSeconds > 0 ? workout.durationSeconds : edited.minutes * 60;
  return {
    startedAt: start.toISOString(),
    completedAt: new Date(start.getTime() + durationSeconds * 1000).toISOString(),
    durationSeconds
  };
}
