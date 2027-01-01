import { UserProfile } from '../types';

/** The goals to choose from, in order, with the words the app uses for them everywhere */
export const GOALS: ReadonlyArray<readonly [id: UserProfile['primaryGoal'], label: string]> = [
  ['hypertrophy', 'Build muscle'],
  ['strength', 'Get stronger'],
  ['endurance', 'Endurance'],
  ['recomposition', 'Lose fat and keep muscle'],
  ['general_fitness', 'General health']
];

/** The words for a stored goal. A profile without one is treated as building muscle, as in the rest of the app. */
export function goalLabel(goal: string | undefined): string {
  if (!goal) return GOALS[0][1];
  // The welcome page used to store "recomp"
  const id = goal === 'recomp' ? 'recomposition' : goal;
  const known = GOALS.find(([goalId]) => goalId === id);
  if (known) return known[1];
  const words = String(goal).replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const TRAINING_DAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/** "1 day a week", "4 days a week" */
export const daysAWeek = (days: number): string => `${days} ${Number(days) === 1 ? 'day' : 'days'} a week`;
