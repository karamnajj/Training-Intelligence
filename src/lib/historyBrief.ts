import { PersonalRecord, Workout } from '../types';

const oneDecimal = (kg: number) => Math.round(kg * 10) / 10;

const day = (iso?: string) => {
  const d = new Date(iso || '');
  return isNaN(d.getTime()) ? 'unknown date' : d.toISOString().slice(0, 10);
};

/**
 * Plain-text summary of the athlete's logged training for the AI prompt: recent sessions
 * with each exercise's sets and best set, plus personal records. Kept compact (sessions are
 * capped) so long histories don't blow the token budget. Always in kg, as everything is stored.
 */
export function buildHistoryBrief(
  user: { workouts: Workout[]; totalWorkouts: number; personalRecords: PersonalRecord[] },
  maxSessions = 40
): string {
  const sessions = (user.workouts || []).filter(Boolean).slice(0, maxSessions).map(w => {
    const exercises = (Array.isArray(w.exercises) ? w.exercises : []).map(ex => {
      const sets = (Array.isArray(ex?.sets) ? ex.sets : []).filter(s => s && s.completed !== false);
      const name = ex?.exerciseName || (ex as any)?.name || ex?.exerciseId || 'Exercise';
      if (!sets.length) return `${name} (no sets logged)`;
      const best = sets.reduce((a, b) => ((Number(b.weightKg) || 0) > (Number(a.weightKg) || 0) ? b : a), sets[0]);
      const weight = Number(best.weightKg) || 0;
      const top = weight > 0 ? `${oneDecimal(weight)}kg x ${Number(best.reps) || 0}` : `${Number(best.reps) || 0} reps`;
      return `${name} ${sets.length} sets (best ${top})`;
    });
    const minutes = Math.round((Number(w.durationSeconds) || 0) / 60);
    const volume = Number(w.totalVolumeKg) || 0;
    const meta = [minutes ? `${minutes} min` : '', volume ? `${oneDecimal(volume)}kg volume` : ''].filter(Boolean).join(', ');
    return `- ${day(w.completedAt || w.startedAt)} ${w.name || 'Workout'}${meta ? ` (${meta})` : ''}: ${exercises.join('; ') || 'no exercises'}`;
  });
  const prs = (user.personalRecords || [])
    .filter(Boolean)
    .sort((a, b) => (Number(b.estimated1RMKg) || 0) - (Number(a.estimated1RMKg) || 0))
    .slice(0, 30)
    .map(p => `- ${p.exerciseName}: ${oneDecimal(Number(p.maxWeightKg) || 0)}kg x ${Number(p.maxReps) || 0} (est. 1RM ${oneDecimal(Number(p.estimated1RMKg) || 0)}kg, ${day(p.achievedAt)})`);
  const shown = sessions.length;
  const lines = [
    `TRAINING HISTORY (${shown} most recent of ${user.totalWorkouts} logged sessions, newest first, weights in kg):`,
    shown ? sessions.join('\n') : '- No workouts logged yet.',
    '',
    'PERSONAL RECORDS:',
    prs.length ? prs.join('\n') : '- None yet.'
  ];
  return lines.join('\n');
}
