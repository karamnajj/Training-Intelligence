import { Workout } from '../../types';
import { normalizePlanKey } from '../../lib/workoutRecommendation';

// Names without Latin letters or digits have no plan key, so those are compared as written
const planKey = (name: string | undefined) => normalizePlanKey(name) || (name || '').toLowerCase().trim();

/** The latest workouts that differ from the suggested one. "Push (Repeat)" is the same as "Push". */
export function recentAlternatives(workouts: Workout[], suggestedTitle: string | undefined) {
  const seen = new Set<string>([planKey(suggestedTitle)]);
  const list: Array<{ id: string; label: string; workout: Workout }> = [];
  for (const w of workouts) {
    if (!w.completedAt || (w.totalSets || 0) <= 0) continue;
    const key = planKey(w.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push({ id: w.id, label: w.name, workout: w });
    if (list.length >= 3) break;
  }
  return list;
}
