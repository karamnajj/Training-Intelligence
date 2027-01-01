import { describe, expect, it } from 'vitest';
import { calendarTotals, toLocalDateKey, trainingDays, workoutsByDay } from '../src/components/dashboard/streakCalendar';

const on = (day: number, completed = true): any => ({
  id: `w_${day}_${completed}`,
  completedAt: new Date(2026, 11, day, 12).toISOString(),
  exercises: [{ exerciseId: 'squat', sets: [{ weightKg: 60, reps: 8, completed }] }]
});

describe('TI-3 F2 calendar', () => {
  it('F2d marks only the day with something done, and still lists the other workout', () => {
    const workouts = [on(30, false), on(29)];
    const days = trainingDays(workouts);
    expect([...days.keys()]).toEqual(['2026-12-29']);
    expect(calendarTotals(days, 1)).toEqual({ totalActiveDays: 1, bestStreak: 1 });
    expect([...workoutsByDay(workouts).keys()]).toEqual(['2026-12-30', '2026-12-29']);
  });

  it('F2d on a day with both, only the one with something done makes it count', () => {
    const workouts = [on(29, false), on(29)];
    expect(trainingDays(workouts).get('2026-12-29')).toEqual([workouts[1]]);
    expect(workoutsByDay(workouts).get('2026-12-29')).toHaveLength(2);
  });

  it('one rest day keeps a streak, two end it, and the current streak is never above the best', () => {
    const days = trainingDays([1, 2, 4, 7, 8].map(day => on(day)));
    expect(calendarTotals(days, 0)).toEqual({ totalActiveDays: 5, bestStreak: 3 });
    expect(calendarTotals(days, 6).bestStreak).toBe(6);
    expect(calendarTotals(new Map(), 0)).toEqual({ totalActiveDays: 0, bestStreak: 0 });
  });

  it('B3 the best streak is right where clocks change at midnight', () => {
    const zone = process.env.TZ;
    process.env.TZ = 'Africa/Cairo';
    try {
      // The clock goes from 0:00 to 1:00 on 24 April 2026
      expect(new Date(2026, 3, 24, 0).getHours()).toBe(1);
      const days = new Map([22, 23, 24, 25, 26].map(d => [`2026-04-${d}`, [on(1)]]));
      expect(calendarTotals(days, 0)).toEqual({ totalActiveDays: 5, bestStreak: 5 });
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('skips workouts and dates it cannot read', () => {
    expect(toLocalDateKey('not a date')).toBeNull();
    expect(workoutsByDay([null, {}, { startedAt: 'x' }, on(3)] as any).size).toBe(1);
    expect(trainingDays(undefined as any).size).toBe(0);
  });
});
