import React, { useState, useMemo, useEffect } from 'react';
import {
  Workout,
  PersonalRecord,
  WorkoutSet
} from '../../types';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine
} from 'recharts';
import {
  X,
  TrendingUp,
  Award,
  Calendar,
  Layers,
  Dumbbell,
  CheckCircle2,
  Sparkles,
  ArrowUpRight,
  Flame
} from 'lucide-react';
import { getThemePrimaryHex, getSavedThemePalette } from '../../lib/theme';

interface ExerciseWeightProgressionModalProps {
  exerciseId: string;
  exerciseName: string;
  currentPR?: PersonalRecord;
  workouts: Workout[];
  preferredUnit?: 'kg' | 'lbs';
  onClose: () => void;
}

interface ProgressionPoint {
  workoutId: string;
  workoutName: string;
  date: Date;
  dateFormatted: string;
  fullDate: string;
  weight: number;
  reps: number;
  estimated1RM: number;
  volume: number;
  setsCount: number;
  isPR?: boolean;
}

export const ExerciseWeightProgressionModal: React.FC<ExerciseWeightProgressionModalProps> = ({
  exerciseId,
  exerciseName,
  currentPR,
  workouts,
  preferredUnit = 'kg',
  onClose
}) => {
  const [metricMode, setMetricMode] = useState<'weight' | '1rm' | 'volume'>('weight');

  // Close on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const themeColor = useMemo(() => {
    const pal = getSavedThemePalette();
    return getThemePrimaryHex(pal) || '#3b82f6';
  }, []);

  // Compute progression points across all workouts
  const progressionData = useMemo(() => {
    const pointsMap = new Map<string, ProgressionPoint>();
    const normTargetId = exerciseId.toLowerCase().trim();
    const normTargetName = exerciseName.toLowerCase().trim();

    // Scan through user's workouts
    for (const w of workouts) {
      if (!w.exercises || !Array.isArray(w.exercises)) continue;

      for (const ex of w.exercises) {
        const exId = (ex.exerciseId || '').toLowerCase().trim();
        const exName = (ex.exerciseName || '').toLowerCase().trim();

        const isMatch =
          exId === normTargetId ||
          exName === normTargetName ||
          (normTargetId.includes('seated') && normTargetId.includes('row') && exId.includes('seated') && exId.includes('row')) ||
          (normTargetId.includes('bicep') && normTargetId.includes('curl') && exId.includes('bicep') && exId.includes('curl') && exName === normTargetName);

        if (!isMatch) continue;

        const rawSets: any[] = Array.isArray(ex?.sets)
          ? ex.sets
          : (ex?.sets && typeof ex.sets === 'object'
            ? Object.values(ex.sets)
            : (typeof ex?.sets === 'number'
              ? Array.from({ length: ex.sets }).map(() => ({ completed: true, weightKg: (ex as any).suggestedWeightKg || (ex as any).weightKg || 0, reps: (ex as any).repMin || (ex as any).reps || 10 }))
              : []));

        let maxWeight = 0;
        let topReps = 0;
        let best1RM = 0;
        let volumeKg = 0;
        let completedSetsCount = 0;

        for (const s of rawSets) {
          if (!s) continue;
          const isCompleted = s.completed !== false;
          const isWarmup = s.type === 'warmup';

          if (isCompleted && !isWarmup) {
            completedSetsCount++;
            const wVal = Number(s.weightKg) || Number(s.weight) || 0;
            const rVal = Number(s.reps) || 0;
            volumeKg += wVal * rVal;

            if (wVal > maxWeight || (wVal === maxWeight && rVal > topReps)) {
              maxWeight = wVal;
              topReps = rVal;
            }

            // Brzycki 1RM formula
            const e1rm = rVal > 1 && wVal > 0
              ? Math.round((wVal / (1.0278 - 0.0278 * Math.min(rVal, 12))) * 10) / 10
              : wVal;
            if (e1rm > best1RM) {
              best1RM = e1rm;
            }
          }
        }

        // If no non-warmup completed sets were found, check all sets
        if (completedSetsCount === 0 && rawSets.length > 0) {
          for (const s of rawSets) {
            const wVal = Number(s?.weightKg) || Number(s?.weight) || 0;
            const rVal = Number(s?.reps) || 0;
            if (wVal > maxWeight) {
              maxWeight = wVal;
              topReps = rVal;
            }
          }
        }

        const dateStr = w.completedAt || w.startedAt || (w as any).date || new Date().toISOString();
        const dateObj = new Date(dateStr);

        const point: ProgressionPoint = {
          workoutId: w.id,
          workoutName: w.name || 'Workout Session',
          date: dateObj,
          dateFormatted: dateObj.toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric'
          }),
          fullDate: dateObj.toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric'
          }),
          weight: maxWeight,
          reps: topReps,
          estimated1RM: best1RM || maxWeight,
          volume: volumeKg,
          setsCount: completedSetsCount
        };

        const existing = pointsMap.get(w.id);
        if (!existing || point.weight >= existing.weight) {
          pointsMap.set(w.id, point);
        }
      }
    }

    // If currentPR is available, verify it's represented in the points
    if (currentPR && currentPR.maxWeightKg > 0) {
      const prDate = new Date(currentPR.achievedAt || new Date());
      let hasMatchingPRPoint = false;

      for (const pt of pointsMap.values()) {
        const timeDiff = Math.abs(pt.date.getTime() - prDate.getTime());
        if (timeDiff < 24 * 60 * 60 * 1000 && Math.abs(pt.weight - currentPR.maxWeightKg) < 0.5) {
          hasMatchingPRPoint = true;
          pt.isPR = true;
          break;
        }
      }

      if (!hasMatchingPRPoint) {
        pointsMap.set('pr_milestone_' + currentPR.exerciseId, {
          workoutId: currentPR.workoutId || 'pr_milestone',
          workoutName: 'Verified Personal Record',
          date: prDate,
          dateFormatted: prDate.toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric'
          }),
          fullDate: prDate.toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric'
          }),
          weight: currentPR.maxWeightKg,
          reps: currentPR.maxReps,
          estimated1RM: currentPR.estimated1RMKg,
          volume: currentPR.maxWeightKg * currentPR.maxReps,
          setsCount: 1,
          isPR: true
        });
      }
    }

    const sorted = Array.from(pointsMap.values()).sort(
      (a, b) => a.date.getTime() - b.date.getTime()
    );

    // Mark the all-time peak weight point as PR if none was marked
    if (sorted.length > 0 && !sorted.some(p => p.isPR)) {
      let maxPt = sorted[0];
      for (const p of sorted) {
        if (p.weight > maxPt.weight) {
          maxPt = p;
        }
      }
      maxPt.isPR = true;
    }

    return sorted;
  }, [workouts, exerciseId, exerciseName, currentPR]);

  // Derived statistics
  const stats = useMemo(() => {
    if (progressionData.length === 0) {
      return {
        initialWeight: currentPR?.maxWeightKg || 0,
        currentWeight: currentPR?.maxWeightKg || 0,
        maxWeight: currentPR?.maxWeightKg || 0,
        max1RM: currentPR?.estimated1RMKg || 0,
        weightDelta: 0,
        pctChange: 0,
        totalSessions: currentPR ? 1 : 0
      };
    }

    const first = progressionData[0];
    const latest = progressionData[progressionData.length - 1];
    let peakWeight = 0;
    let peak1RM = 0;

    for (const p of progressionData) {
      if (p.weight > peakWeight) peakWeight = p.weight;
      if (p.estimated1RM > peak1RM) peak1RM = p.estimated1RM;
    }

    const delta = latest.weight - first.weight;
    const pct = first.weight > 0 ? (delta / first.weight) * 100 : 0;

    return {
      initialWeight: first.weight,
      currentWeight: latest.weight,
      maxWeight: peakWeight,
      max1RM: peak1RM,
      weightDelta: Math.round(delta * 10) / 10,
      pctChange: Math.round(pct * 10) / 10,
      totalSessions: progressionData.length
    };
  }, [progressionData, currentPR]);

  // Chart data keyed for Recharts
  const chartData = useMemo(() => {
    return progressionData.map(p => ({
      ...p,
      displayWeight: p.weight,
      display1RM: p.estimated1RM,
      displayVolume: p.volume
    }));
  }, [progressionData]);

  const activeDataKey =
    metricMode === 'weight'
      ? 'displayWeight'
      : metricMode === '1rm'
      ? 'display1RM'
      : 'displayVolume';

  const activeUnitLabel =
    metricMode === 'volume' ? preferredUnit : preferredUnit;

  // Safe Y-axis bounds
  const yDomain = useMemo(() => {
    if (chartData.length === 0) return [0, 100];
    const values = chartData.map(d => Number(d[activeDataKey]) || 0).filter(v => v > 0);
    if (values.length === 0) return [0, 100];
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (min === max) {
      return [Math.max(0, Math.floor(min * 0.8)), Math.ceil(max * 1.2) || 10];
    }
    const padding = (max - min) * 0.15;
    return [Math.max(0, Math.floor(min - padding)), Math.ceil(max + padding)];
  }, [chartData, activeDataKey]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 pt-[max(env(safe-area-inset-top),4.5rem)] pb-[max(env(safe-area-inset-bottom),2rem)] bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto flex flex-col max-h-[min(90vh,calc(100dvh-5.5rem))]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="progression-modal-title"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="sticky top-0 z-10 px-5 py-4 sm:px-6 sm:py-5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="p-1 rounded-lg bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400">
                <TrendingUp className="w-4 h-4" />
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Weight Progression Graph
              </span>
              {currentPR && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <Award className="w-3 h-3" /> PR: {currentPR.maxWeightKg} {preferredUnit}
                </span>
              )}
            </div>
            <h2 id="progression-modal-title" className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              {exerciseName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Historical working weights logged on the Y axis over session dates on the X axis.
            </p>
          </div>

          <button
            id="close-progression-modal-btn"
            onClick={onClose}
            className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-200 active:scale-95 transition-all shadow-xs shrink-0 cursor-pointer"
            aria-label="Close weight progression graph"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-6 overflow-y-auto flex-1 overscroll-contain">
          {/* Key Metric Highlights Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> Initial Weight
              </span>
              <p className="mt-1 text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                {stats.initialWeight > 0 ? `${stats.initialWeight} ${preferredUnit}` : 'Bodyweight'}
              </p>
              <span className="text-[10px] text-slate-400">First recorded</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Dumbbell className="w-3.5 h-3.5 text-blue-500" /> Current Weight
              </span>
              <p className="mt-1 text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                {stats.currentWeight > 0 ? `${stats.currentWeight} ${preferredUnit}` : 'Bodyweight'}
              </p>
              <span className="text-[10px] text-slate-400">Latest working set</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30">
              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                <Award className="w-3.5 h-3.5" /> Peak Max Lifted
              </span>
              <p className="mt-1 text-lg sm:text-xl font-black text-amber-600 dark:text-amber-300">
                {stats.maxWeight > 0 ? `${stats.maxWeight} ${preferredUnit}` : 'Bodyweight'}
              </p>
              <span className="text-[10px] text-amber-600/80 dark:text-amber-400/80">
                e1RM: {stats.max1RM} {preferredUnit}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/30">
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5" /> Net Progression
              </span>
              <p className="mt-1 text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                {stats.weightDelta >= 0 ? `+${stats.weightDelta}` : stats.weightDelta} {preferredUnit}
              </p>
              <span className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80">
                {stats.pctChange >= 0 ? `+${stats.pctChange}%` : `${stats.pctChange}%`} growth ({stats.totalSessions} sessions)
              </span>
            </div>
          </div>

          {/* Metric Selector & Chart Header */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Graph Metric:
                </span>
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setMetricMode('weight')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      metricMode === 'weight'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Max Weight ({preferredUnit})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetricMode('1rm')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      metricMode === '1rm'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Est. 1RM ({preferredUnit})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetricMode('volume')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      metricMode === 'volume'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Session Volume
                  </button>
                </div>
              </div>

              <span className="text-xs text-slate-500 dark:text-slate-400">
                Showing {chartData.length} data point{chartData.length === 1 ? '' : 's'}
              </span>
            </div>

            {/* The Graph Itself */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              {chartData.length === 0 ? (
                <div className="py-16 text-center text-slate-400">
                  <Dumbbell className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    No workout sessions recorded for {exerciseName} yet.
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Complete your next workout with this movement to start plotting your weight progression graph!
                  </p>
                </div>
              ) : (
                <div className="w-full h-72 sm:h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={chartData}
                      margin={{ top: 15, right: 15, left: -10, bottom: 5 }}
                    >
                      <defs>
                        <linearGradient id="progressionGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={themeColor} stopOpacity={0.4} />
                          <stop offset="95%" stopColor={themeColor} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>

                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                      />

                      <XAxis
                        dataKey="dateFormatted"
                        stroke="currentColor"
                        className="text-slate-400 text-[11px] font-medium"
                        tickLine={false}
                        axisLine={{ stroke: '#cbd5e1', strokeWidth: 1 }}
                      />

                      <YAxis
                        domain={yDomain}
                        stroke="currentColor"
                        className="text-slate-400 text-[11px] font-medium"
                        tickLine={false}
                        axisLine={{ stroke: '#cbd5e1', strokeWidth: 1 }}
                        unit={` ${activeUnitLabel}`}
                      />

                      <Tooltip
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const data = payload[0].payload as ProgressionPoint;
                            return (
                              <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl rounded-xl text-xs space-y-1.5 min-w-[200px]">
                                <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-1">
                                  <span className="font-bold text-slate-900 dark:text-white">
                                    {data.fullDate}
                                  </span>
                                  {data.isPR && (
                                    <span className="px-1.5 py-0.5 rounded-sm bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[10px] font-black uppercase">
                                      PR
                                    </span>
                                  )}
                                </div>
                                <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                                  {data.workoutName}
                                </p>
                                <div className="space-y-1 pt-0.5">
                                  <div className="flex justify-between items-center">
                                    <span className="text-slate-500 dark:text-slate-400">Max Weight:</span>
                                    <span className="font-bold text-slate-900 dark:text-white">
                                      {data.weight > 0 ? `${data.weight} ${preferredUnit}` : 'Bodyweight'}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className="text-slate-500 dark:text-slate-400">Reps @ Weight:</span>
                                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                                      {data.reps} reps
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className="text-slate-500 dark:text-slate-400">Estimated 1RM:</span>
                                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                                      {data.estimated1RM} {preferredUnit}
                                    </span>
                                  </div>
                                  {data.volume > 0 && (
                                    <div className="flex justify-between items-center text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-1">
                                      <span>Session Volume:</span>
                                      <span>{data.volume.toLocaleString()} {preferredUnit}</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />

                      {stats.maxWeight > 0 && metricMode === 'weight' && (
                        <ReferenceLine
                          y={stats.maxWeight}
                          stroke="#f59e0b"
                          strokeDasharray="4 4"
                          strokeWidth={1.5}
                          label={{
                            value: `PR: ${stats.maxWeight} ${preferredUnit}`,
                            position: 'top',
                            fill: '#f59e0b',
                            fontSize: 10,
                            fontWeight: 700
                          }}
                        />
                      )}

                      <Area
                        type="monotone"
                        dataKey={activeDataKey}
                        stroke={themeColor}
                        strokeWidth={3}
                        fillOpacity={1}
                        fill="url(#progressionGradient)"
                        dot={{
                          r: 4,
                          fill: '#ffffff',
                          stroke: themeColor,
                          strokeWidth: 2
                        }}
                        activeDot={{
                          r: 6,
                          fill: themeColor,
                          stroke: '#ffffff',
                          strokeWidth: 2
                        }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              {chartData.length === 1 && (
                <div className="mt-3 p-2.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/40 text-xs text-blue-800 dark:text-blue-300 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>
                    1 verified record logged! Complete more workouts with {exerciseName} to view your multi-session trend line climb.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Historical Logged Sessions Breakdown Table */}
          {progressionData.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-500" />
                Logged Session Timeline ({progressionData.length})
              </h3>
              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase tracking-wider font-semibold">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Workout Session</th>
                      <th className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">Max Weight</th>
                      <th className="py-2.5 px-3">Reps Achieved</th>
                      <th className="py-2.5 px-3 text-blue-600 dark:text-blue-400 font-bold">Estimated 1RM</th>
                      <th className="py-2.5 px-3">Total Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...progressionData].reverse().map((pt, idx) => (
                      <tr
                        key={idx}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 font-medium whitespace-nowrap">
                          {pt.dateFormatted}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          {pt.isPR && (
                            <span title="Personal Record">
                              <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            </span>
                          )}
                          <span className="truncate max-w-[160px] sm:max-w-[220px]">
                            {pt.workoutName}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-black text-slate-900 dark:text-white whitespace-nowrap">
                          {pt.weight > 0 ? `${pt.weight} ${preferredUnit}` : 'Bodyweight'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {pt.reps} reps
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                          {pt.estimated1RM > 0 ? `${pt.estimated1RM} ${preferredUnit}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                          {pt.volume > 0 ? `${pt.volume.toLocaleString()} ${preferredUnit}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {stats.totalSessions} session{stats.totalSessions === 1 ? '' : 's'} logged for this exercise
          </span>
          <button
            id="close-progression-modal-bottom-btn"
            onClick={onClose}
            className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 shadow-sm transition-all cursor-pointer active:scale-95"
          >
            Close Graph
          </button>
        </div>
      </div>
    </div>
  );
};
