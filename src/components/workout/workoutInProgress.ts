import { WorkoutExercise, WorkoutSet } from '../../types';
import { ActiveWorkoutSession } from '../../lib/activeWorkoutStorage';

// How each set looked when the workout started. Repeats start with last time's numbers filled
// in, so a number alone doesn't mean the athlete has entered anything yet.
const startingSetsKey = (session: ActiveWorkoutSession) => `training_intel_active_starting_sets_v1:${session.userId}`;

const describeSet = (s: WorkoutSet) => `${s.type || 'normal'}|${Number(s.weightKg) || 0}|${Number(s.reps) || 0}`;
const UNTOUCHED_SET = 'normal|0|0';

const allSets = (exercises: WorkoutExercise[] | undefined): WorkoutSet[] =>
  (exercises || []).flatMap(e => (Array.isArray(e?.sets) ? e.sets : [])).filter(Boolean);

export function rememberStartingSets(session: ActiveWorkoutSession): void {
  try {
    const sets = Object.fromEntries(allSets(session.exercises).map(s => [s.id, describeSet(s)]));
    localStorage.setItem(startingSetsKey(session), JSON.stringify({ sessionId: session.id, sets }));
  } catch {
    // Without this record any filled-in set counts as edited, which only means asking more often.
  }
}

/** True once the athlete has ticked off a set or changed its weight, reps or type. */
export function hasLoggedOrEditedSets(session: ActiveWorkoutSession): boolean {
  let starting: Record<string, string> = {};
  try {
    const saved = JSON.parse(localStorage.getItem(startingSetsKey(session)) || 'null');
    if (saved?.sessionId === session.id && saved.sets) starting = saved.sets;
  } catch {
    // Same as above: fall back to asking.
  }
  return allSets(session.exercises).some(s => s.completed || describeSet(s) !== (starting[s.id] ?? UNTOUCHED_SET));
}
