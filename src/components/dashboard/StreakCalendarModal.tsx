import React, { useState, useMemo, useEffect } from 'react';
import { Workout, TrainingRadar } from '../../types';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { btn, iconBtn, muted } from '../ui/styles';

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

interface StreakCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  workouts: Workout[];
  streakDays: number;
  streakState?: TrainingRadar['streakState'];
  preferredUnit?: 'kg' | 'lbs';
}

function toLocalDateKey(dateInput: Date | string): string | null {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const StreakCalendarModal: React.FC<StreakCalendarModalProps> = ({
  isOpen,
  onClose,
  workouts,
  streakDays,
  streakState,
  preferredUnit = 'kg'
}) => {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today) || '', [today]);

  const [viewYear, setViewYear] = useState<number>(today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(today.getMonth()); // 0-11
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);

  // Reset to current month & today when opened
  useEffect(() => {
    if (isOpen) {
      const now = new Date();
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
      setSelectedDateKey(toLocalDateKey(now) || '');
    }
  }, [isOpen]);

  // Group workouts by local YYYY-MM-DD
  const workoutsByDate = useMemo(() => {
    const map = new Map<string, Workout[]>();
    for (const w of workouts) {
      const raw = w.completedAt || w.startedAt;
      if (!raw) continue;
      const key = toLocalDateKey(raw);
      if (!key) continue;
      const existing = map.get(key);
      if (existing) {
        existing.push(w);
      } else {
        map.set(key, [w]);
      }
    }
    return map;
  }, [workouts]);

  // Compute all-time active days and longest streak
  const { totalActiveDays, bestStreak } = useMemo(() => {
    const keys = Array.from(workoutsByDate.keys()).sort();
    if (keys.length === 0) return { totalActiveDays: 0, bestStreak: 0 };

    // Calculate longest streak using the same 1-rest-day-freeze rule
    const parseKey = (k: string) => {
      const [y, m, d] = k.split('-').map(Number);
      return new Date(y, m - 1, d);
    };
    const keySet = new Set(keys);
    let maxStreak = 1;
    let currentRun = 0;

    const first = parseKey(keys[0]);
    const last = parseKey(keys[keys.length - 1]);
    const cursor = new Date(first.getFullYear(), first.getMonth(), first.getDate());
    let consecutiveMissed = 0;

    while (cursor <= last) {
      const k = toLocalDateKey(cursor)!;
      if (keySet.has(k)) {
        currentRun++;
        consecutiveMissed = 0;
        if (currentRun > maxStreak) maxStreak = currentRun;
      } else {
        consecutiveMissed++;
        if (consecutiveMissed >= 2) {
          currentRun = 0;
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    return {
      totalActiveDays: keys.length,
      bestStreak: Math.max(maxStreak, streakDays)
    };
  }, [workoutsByDate, streakDays]);

  // Build Monday-first calendar cells for viewYear / viewMonth
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mon=0 .. Sun=6

    const cells: Array<{
      date: Date;
      dateKey: string;
      dayNumber: number;
      inCurrentMonth: boolean;
      trained: boolean;
      sessionCount: number;
      isToday: boolean;
    }> = [];

    // Leading days from previous month
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(viewYear, viewMonth, -i);
      const key = toLocalDateKey(d)!;
      const list = workoutsByDate.get(key) || [];
      cells.push({
        date: d,
        dateKey: key,
        dayNumber: d.getDate(),
        inCurrentMonth: false,
        trained: list.length > 0,
        sessionCount: list.length,
        isToday: key === todayKey
      });
    }

    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewYear, viewMonth, day);
      const key = toLocalDateKey(d)!;
      const list = workoutsByDate.get(key) || [];
      cells.push({
        date: d,
        dateKey: key,
        dayNumber: day,
        inCurrentMonth: true,
        trained: list.length > 0,
        sessionCount: list.length,
        isToday: key === todayKey
      });
    }

    // Trailing days to complete final week row (multiple of 7)
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const needed = 7 - remainder;
      for (let i = 1; i <= needed; i++) {
        const d = new Date(viewYear, viewMonth + 1, i);
        const key = toLocalDateKey(d)!;
        const list = workoutsByDate.get(key) || [];
        cells.push({
          date: d,
          dateKey: key,
          dayNumber: d.getDate(),
          inCurrentMonth: false,
          trained: list.length > 0,
          sessionCount: list.length,
          isToday: key === todayKey
        });
      }
    }

    return cells;
  }, [viewYear, viewMonth, workoutsByDate, todayKey]);

  const monthStats = useMemo(() => {
    let activeDays = 0;
    let totalSessions = 0;
    for (const c of calendarCells) {
      if (c.inCurrentMonth && c.trained) {
        activeDays++;
        totalSessions += c.sessionCount;
      }
    }
    return { activeDays, totalSessions };
  }, [calendarCells]);

  if (!isOpen) return null;

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric'
  });

  const isViewingCurrentMonth =
    viewYear === today.getFullYear() && viewMonth === today.getMonth();

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear(y => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(y => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth(m => m + 1);
    }
  };

  const handleJumpToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDateKey(todayKey);
  };

  const selectedWorkouts = workoutsByDate.get(selectedDateKey) || [];
  const selectedDateFormatted = (() => {
    if (!selectedDateKey) return '';
    const [y, m, d] = selectedDateKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
  })();

  const weekdayHeaders = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  return (
    <Modal
      title={`${streakDays}-day streak`}
      description={
        streakState?.workedOutToday
          ? 'You trained today.'
          : streakState?.isFrozen
          ? 'Yesterday was a rest day. Your streak is safe if you train today.'
          : streakDays > 0
          ? 'Train today to make it longer.'
          : 'Log a workout to start one.'
      }
      dismissible
      closeLabel="Close calendar"
      onClose={onClose}
    >
      <dl className="flex justify-between gap-3 pb-4 text-sm">
        {[
          ['This month', days(monthStats.activeDays)],
          ['Best streak', days(bestStreak)],
          ['All time', days(totalActiveDays)],
          ...(streakState?.nextMilestone ? [['Next goal', days(streakState.nextMilestone)]] : [])
        ].map(([name, value]) => (
          <div key={name}>
            <dt className={`text-xs ${muted}`}>{name}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-2 pb-1 -mx-2">
        <button type="button" onClick={handlePrevMonth} className={iconBtn} aria-label="Previous month">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">{monthLabel}</h3>
          {!isViewingCurrentMonth && (
            <button type="button" onClick={handleJumpToday} className={btn.link}>
              Today
            </button>
          )}
        </div>
        <button type="button" onClick={handleNextMonth} className={iconBtn} aria-label="Next month">
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <div className={`grid grid-cols-7 text-center text-xs ${muted}`} aria-hidden="true">
        {weekdayHeaders.map(day => (
          <span key={day} className="py-1.5">{day}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {calendarCells.map(cell => {
          const isSelected = cell.dateKey === selectedDateKey;
          const look = cell.trained
            ? cell.inCurrentMonth
              ? 'bg-blue-600 hover:bg-blue-700 text-white font-semibold'
              : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-400 font-medium'
            : cell.inCurrentMonth
            ? 'hover:bg-slate-100 dark:hover:bg-slate-800'
            : `hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400`;
          const ring = isSelected
            ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
            : cell.isToday
            ? 'ring-1 ring-slate-500 dark:ring-slate-400'
            : '';
          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => setSelectedDateKey(cell.dateKey)}
              aria-pressed={isSelected}
              aria-label={`${cell.date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}, ${
                cell.trained ? `${cell.sessionCount} workout${cell.sessionCount > 1 ? 's' : ''}` : 'no workout'
              }`}
              className={`relative h-10 rounded-xl flex items-center justify-center text-sm tabular-nums transition-colors duration-150 cursor-pointer ${look} ${ring}`}
            >
              {cell.dayNumber}
              {cell.sessionCount > 1 && cell.inCurrentMonth && (
                <span className="absolute bottom-1 w-1 h-1 rounded-full bg-current" />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 min-h-20">
        <h3 className="text-sm font-semibold">
          {selectedDateKey === todayKey ? `Today, ${selectedDateFormatted}` : selectedDateFormatted}
        </h3>
        {selectedWorkouts.length === 0 ? (
          <p className={`mt-1 text-sm ${muted}`}>No workout logged.</p>
        ) : (
          <ul className="mt-1 space-y-1.5">
            {selectedWorkouts.map(w => (
              <li key={w.id} className="text-sm">
                <span className="font-medium">{w.name || 'Workout'}</span>
                <span className={`block text-xs tabular-nums ${muted}`}>
                  {w.totalSets || 0} {w.totalSets === 1 ? 'set' : 'sets'}, {(w.totalVolumeKg || 0).toLocaleString()} {preferredUnit}
                  {w.durationSeconds > 0 && `, ${Math.max(1, Math.round(w.durationSeconds / 60))} min`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
};
