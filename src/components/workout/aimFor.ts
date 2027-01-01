import { ExerciseTarget, WorkoutSet } from '../../types';
import { isSetDone } from '../../lib/workoutCounts';
import { kg } from '../ui/format';
import { makeTarget } from './exerciseTarget';

export interface Aim {
  weightKg: number;
  reps: number;
  bodyweight: boolean;
}

const DEFAULT_RANGE: ExerciseTarget = { repMin: 8, repMax: 10 };

/** The next weight a gym usually has above this one. The steps are the table in ticket TI-3, F7. */
export function nextWeightUp(weightKg: number, equipment: string | undefined, bodyweight: boolean): number {
  const nextMultiple = (step: number) => (Math.floor(weightKg / step + 1e-9) + 1) * step;
  if (!bodyweight && equipment === 'dumbbell') {
    if (weightKg < 10) return nextMultiple(1);
    return nextMultiple(weightKg % 2.5 === 0 ? 2.5 : 2);
  }
  if (!bodyweight && (equipment === 'machine' || equipment === 'cable')) return nextMultiple(weightKg < 40 ? 2.5 : 5);
  return nextMultiple(2.5);
}

/** What to try this time, from what was done last time. Null when there is nothing sensible to say. */
export function aimFor({ done, equipment, isBW, target }: {
  done: WorkoutSet[];
  equipment?: string;
  isBW: boolean;
  target?: ExerciseTarget;
}): Aim | null {
  // The plan already says which weight to use
  if (target?.weightKg) return null;

  const sets = (Array.isArray(done) ? done : [])
    .filter(s => isSetDone(s) && s.type !== 'warmup' && Number(s.reps) > 0)
    .map(s => ({ weight: Number(s.weightKg) || 0, reps: Number(s.reps), isBodyweight: Boolean(s.isBodyweight) }));
  if (!sets.length) return null;

  const weightKg = Math.max(...sets.map(s => s.weight));
  const top = sets.filter(s => s.weight === weightKg);
  const best = Math.max(...top.map(s => s.reps));
  const bodyweight = isBW && top.every(s => s.isBodyweight || s.weight === 0);
  if (weightKg <= 0) return bodyweight ? { weightKg: 0, reps: best + 1, bodyweight } : null;

  const { repMin, repMax } = (target && makeTarget(target)) || DEFAULT_RANGE;
  if (top.every(s => s.reps >= repMax)) {
    return { weightKg: nextWeightUp(weightKg, equipment, bodyweight), reps: repMin, bodyweight };
  }
  if (top.every(s => s.reps >= repMin && s.reps <= repMax)) {
    return { weightKg, reps: Math.min(best + 1, repMax), bodyweight };
  }
  return null;
}

/** "62.5 kg × 8", "BW × 9", "BW+12.5 kg × 8" */
export function aimText({ weightKg, reps, bodyweight }: Aim): string {
  const weight = bodyweight ? (weightKg > 0 ? `BW+${kg(weightKg)}` : 'BW') : kg(weightKg);
  return `${weight} × ${reps}`;
}
