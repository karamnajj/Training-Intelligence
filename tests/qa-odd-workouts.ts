/** Old workout shapes used by the QA unit, rules and transfer tests. */
import { oldWorkout } from './qa-old-server';

export const MS = Date.parse('2026-10-05T09:30:00.000Z');

/** Old shapes a person's history may hold. Each must still be in History after one save. */
export const ODD_WORKOUTS: Array<[string, any]> = [
  ['number dates', oldWorkout('w_num', { startedAt: MS, completedAt: MS + 3_600_000 })],
  ['digit-only text dates', oldWorkout('w_digits', { startedAt: String(MS), completedAt: String(MS + 3_600_000) })],
  ['{seconds} dates', oldWorkout('w_secs', { startedAt: { seconds: MS / 1000, nanoseconds: 0 }, completedAt: { seconds: MS / 1000 + 3600 } })],
  ['{_seconds} dates', oldWorkout('w_usecs', { startedAt: { _seconds: MS / 1000, _nanoseconds: 0 }, completedAt: { _seconds: MS / 1000 + 3600 } })],
  ['only a finish date', oldWorkout('w_end', { startedAt: undefined })],
  ['only a start date', oldWorkout('w_start', { completedAt: undefined })],
  ['a broken start date', oldWorkout('w_badstart', { startedAt: 'not a date' })],
  ['numbers as text', oldWorkout('w_text', { durationSeconds: '3600', totalVolumeKg: '1500', totalSets: '3' })],
  ['numbers far over the limits', oldWorkout('w_huge', { durationSeconds: 9e9, totalVolumeKg: 9e12, totalSets: 99_999 })],
  ['negative numbers', oldWorkout('w_neg', { durationSeconds: -5, totalVolumeKg: -1, totalSets: -2 })],
  ['no muscles or totals', oldWorkout('w_bare', { musclesTrained: undefined, durationSeconds: undefined, totalVolumeKg: undefined, totalSets: undefined })],
  ['holes in exercises and sets', oldWorkout('w_holes', { exercises: [null, 'text', { id: 'we', exerciseId: 'barbell_bench_press', exerciseName: 'Bench', sets: [null, { id: 's', weightKg: 80, reps: 5, completed: true }] }], musclesTrained: [null, 'chest_mid', 7] })],
  ['an id with unsafe characters', oldWorkout('w/2026.10 05')],
  ['a very long name and notes', oldWorkout('w_long', { name: 'x'.repeat(5000), notes: 'n'.repeat(50_000) })],
  ['many unknown fields', oldWorkout('w_extra', Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`old_${i}`, i])))],
  ['old extras', oldWorkout('w_rating', { rating: 4, prCount: 2, rpeAverage: 8.5, mood: 'good', createdAt: '2026-10-05T09:30:00.000Z' })]
];
