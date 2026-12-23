import React, { useState, useMemo, useEffect } from 'react';
import { Workout, TrainingRadar } from '../../types';
import {
  Flame,
  ChevronLeft,
  ChevronRight,
  X,
  Dumbbell,
  Clock,
  Layers,
  Award
} from 'lucide-react';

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

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Training Streak Calendar"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/25 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5 text-orange-500 fill-orange-500" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight tabular-nums leading-tight">
                {streakDays} {streakDays === 1 ? 'Day' : 'Days'} Streak
              </h2>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {streakState?.workedOutToday
                  ? 'Workout logged today'
                  : streakState?.isFrozen
                  ? 'Rest day freeze protecting streak'
                  : streakDays > 0
                  ? 'Train today to extend your streak'
                  : 'Log a workout to start your streak'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close calendar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Metrics Strip */}
        <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="py-2.5 px-3 text-center">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              This Month
            </span>
            <span className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
              {monthStats.activeDays} {monthStats.activeDays === 1 ? 'day' : 'days'}
            </span>
          </div>
          <div className="py-2.5 px-3 text-center">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Best Streak
            </span>
            <span className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
              {bestStreak} {bestStreak === 1 ? 'day' : 'days'}
            </span>
          </div>
          <div className="py-2.5 px-3 text-center">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              All-Time Active
            </span>
            <span className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
              {totalActiveDays} {totalActiveDays === 1 ? 'day' : 'days'}
            </span>
          </div>
        </div>

        {/* Calendar Body */}
        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto">
          {/* Month Navigator */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                {monthLabel}
              </span>
              {!isViewingCurrentMonth && (
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Today
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {weekdayHeaders.map(day => (
              <div
                key={day}
                className="text-[10px] font-bold uppercase tracking-wider text-slate-400 py-1"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map(cell => {
              const isSelected = cell.dateKey === selectedDateKey;

              // Visual rule: Trained days are vividly colored; non-trained days remain uncolored
              let cellClasses = '';
              if (cell.trained) {
                if (cell.inCurrentMonth) {
                  cellClasses =
                    cell.sessionCount > 1
                      ? 'bg-orange-600 text-white font-bold shadow-xs hover:bg-orange-500'
                      : 'bg-orange-500 text-white font-bold shadow-xs hover:bg-orange-400';
                } else {
                  cellClasses =
                    'bg-orange-500/35 text-white/90 font-semibold hover:bg-orange-500/50';
                }
              } else {
                cellClasses = cell.inCurrentMonth
                  ? 'bg-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 font-medium'
                  : 'bg-transparent text-slate-300 dark:text-slate-700 hover:bg-slate-100/50 dark:hover:bg-slate-800/30 font-normal';
              }

              const ringClass = isSelected
                ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 dark:ring-offset-slate-900'
                : cell.isToday && !cell.trained
                ? 'ring-1 ring-slate-400 dark:ring-slate-500 font-bold'
                : cell.isToday && cell.trained
                ? 'ring-2 ring-orange-300 dark:ring-orange-400/70'
                : '';

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(cell.dateKey)}
                  title={`${cell.dateKey}${cell.trained ? ` • ${cell.sessionCount} workout${cell.sessionCount > 1 ? 's' : ''}` : ' • Rest day'}`}
                  className={`relative h-9 sm:h-10 rounded-xl flex flex-col items-center justify-center text-xs tabular-nums transition-all cursor-pointer select-none ${cellClasses} ${ringClass}`}
                >
                  <span>{cell.dayNumber}</span>
                  {cell.sessionCount > 1 && cell.inCurrentMonth && (
                    <span className="absolute bottom-1 w-1 h-1 rounded-full bg-white/90" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Clean Legend */}
          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-orange-500 inline-block" />
                Trained
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm border border-slate-300 dark:border-slate-700 inline-block" />
                No workout
              </span>
            </div>
            {streakState?.nextMilestone && (
              <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                <Award className="w-3 h-3 text-amber-500" />
                Next goal: {streakState.nextMilestone}d
              </span>
            )}
          </div>
        </div>

        {/* Selected Day Details Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {selectedDateFormatted}
              {selectedDateKey === todayKey ? ' (Today)' : ''}
            </span>
            {selectedWorkouts.length > 0 && (
              <span className="text-[11px] font-bold text-orange-600 dark:text-orange-400 tabular-nums">
                {selectedWorkouts.length} {selectedWorkouts.length === 1 ? 'session' : 'sessions'}
              </span>
            )}
          </div>

          {selectedWorkouts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No workout logged on this day.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-28 overflow-y-auto">
              {selectedWorkouts.map(w => {
                const mins = Math.max(1, Math.round((w.durationSeconds || 0) / 60));
                return (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Dumbbell className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {w.name || 'Workout Session'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      <span className="flex items-center gap-1">
                        <Layers className="w-3 h-3" />
                        {w.totalSets || 0}s
                      </span>
                      <span>{(w.totalVolumeKg || 0).toLocaleString()} {preferredUnit}</span>
                      {w.durationSeconds > 0 && (
                        <span className="flex items-center gap-0.5">
                          <Clock className="w-3 h-3" />
                          {mins}m
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
