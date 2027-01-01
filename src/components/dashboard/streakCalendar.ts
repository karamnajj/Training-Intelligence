import { Workout } from '../../types';
import { countsAsTraining } from '../../lib/workoutCounts';

/** The day on this device, as YYYY-MM-DD. Null for a date that cannot be read. */
export function toLocalDateKey(date: Date | string): string | null {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Every workout, by the day it was done. */
export function workoutsByDay(workouts: Workout[]): Map<string, Workout[]> {
  const days = new Map<string, Workout[]>();
  for (const w of workouts || []) {
    const date = w?.completedAt || w?.startedAt;
    const key = date ? toLocalDateKey(date) : null;
    if (!key) continue;
    const sameDay = days.get(key);
    if (sameDay) sameDay.push(w);
    else days.set(key, [w]);
  }
  return days;
}

/** The days that count as training, with the workouts that make them count. */
export const trainingDays = (workouts: Workout[]): Map<string, Workout[]> =>
  workoutsByDay((workouts || []).filter(countsAsTraining));

/** All-time active days and the longest streak, with the same rule as the streak: one rest day does not end it. */
export function calendarTotals(
  days: Map<string, Workout[]>,
  currentStreak: number
): { totalActiveDays: number; bestStreak: number } {
  const keys = Array.from(days.keys()).sort();
  if (keys.length === 0) return { totalActiveDays: 0, bestStreak: 0 };

  const parseKey = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    // Noon, because where clocks change at midnight a day can start at 1:00
    return new Date(y, m - 1, d, 12);
  };
  const last = parseKey(keys[keys.length - 1]);
  let best = 1;
  let run = 0;
  let missed = 0;
  for (const cursor = parseKey(keys[0]); cursor <= last; cursor.setDate(cursor.getDate() + 1)) {
    if (days.has(toLocalDateKey(cursor)!)) {
      run++;
      missed = 0;
      best = Math.max(best, run);
    } else if (++missed >= 2) {
      run = 0;
    }
  }
  return { totalActiveDays: keys.length, bestStreak: Math.max(best, currentStreak) };
}
