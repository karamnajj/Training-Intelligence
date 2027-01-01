import React, { useState, useMemo } from 'react';
import { Workout, PersonalRecord } from '../../types';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine
} from 'recharts';
import { Trophy } from 'lucide-react';
import { calculateEstimated1RM } from '../../lib/muscleMath';
import { canonicalExerciseId } from '../../lib/exerciseDatabase';
import { Modal } from '../ui/Modal';
import { btn, muted, recordText, sectionTitle, segment, segments } from '../ui/styles';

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

  // Compute progression points across all workouts
  const progressionData = useMemo(() => {
    const pointsMap = new Map<string, ProgressionPoint>();
    const normTargetId = canonicalExerciseId(exerciseId.toLowerCase().trim());
    const normTargetName = exerciseName.toLowerCase().trim();

    // Scan through user's workouts
    for (const w of workouts) {
      if (!w.exercises || !Array.isArray(w.exercises)) continue;

      for (const ex of w.exercises) {
        const exId = canonicalExerciseId((ex.exerciseId || '').toLowerCase().trim());
        const exName = (ex.exerciseName || '').toLowerCase().trim();

        const isMatch =
          exId === normTargetId ||
          exName === normTargetName;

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

            const e1rm = calculateEstimated1RM(wVal, rVal);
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
          workoutName: w.name || 'Workout',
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
          workoutName: 'Personal record',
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

  const withUnit = (value: number) => (value > 0 ? `${value.toLocaleString()} ${preferredUnit}` : 'Bodyweight');
  const change = `${stats.weightDelta > 0 ? '+' : ''}${stats.weightDelta} ${preferredUnit}`;
  const metrics = [
    { id: 'weight', name: 'Heaviest set' },
    { id: '1rm', name: '1RM' },
    { id: 'volume', name: 'Total lifted' }
  ] as const;

  return (
    <Modal
      title={exerciseName}
      description={`${stats.totalSessions} ${stats.totalSessions === 1 ? 'workout' : 'workouts'} with this lift`}
      size="xl"
      onClose={onClose}
      dismissible
      titleId="progression-modal-title"
      closeId="close-progression-modal-btn"
      closeLabel="Close lift progress"
      footer={
        <div className="flex justify-end">
          <button id="close-progression-modal-bottom-btn" onClick={onClose} className={btn.secondary}>
            Close
          </button>
        </div>
      }
    >
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 tabular-nums">
        {[
          { name: 'First', value: withUnit(stats.initialWeight), detail: '' },
          { name: 'Latest', value: withUnit(stats.currentWeight), detail: '' },
          { name: 'Heaviest', value: withUnit(stats.maxWeight), detail: stats.max1RM > 0 ? `1RM about ${stats.max1RM} ${preferredUnit}` : '', record: true },
          { name: 'Change', value: change, detail: `${stats.pctChange > 0 ? '+' : ''}${stats.pctChange}%` }
        ].map(({ name, value, detail, record }) => (
          <div key={name}>
            <dt className={`text-sm ${muted}`}>{name}</dt>
            <dd className={`text-xl font-bold ${record ? recordText : ''}`}>{value}</dd>
            {detail && <dd className={`text-xs ${muted}`}>{detail}</dd>}
          </div>
        ))}
      </dl>

      {chartData.length === 0 ? (
        <div className="py-14 text-center">
          <p className="text-sm font-medium">No workouts with this lift yet</p>
          <p className={`text-sm ${muted}`}>Log it once and the chart starts here.</p>
        </div>
      ) : (
        <>
          {chartData.length === 1 ? (
            <p className={`mt-5 text-sm text-pretty ${muted}`}>One workout so far. The chart starts with your next one.</p>
          ) : (
            <>
              <div className={`${segments} mt-5`} role="group" aria-label="What the chart shows">
                {metrics.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={metricMode === m.id}
                    onClick={() => setMetricMode(m.id)}
                    className={segment(metricMode === m.id)}
                  >
                    {m.name}
                  </button>
                ))}
              </div>

              <div className={`mt-4 w-full h-60 sm:h-72 -ml-1 ${muted}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 20, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="currentColor" opacity={0.2} />
                    <XAxis dataKey="dateFormatted" tick={{ fontSize: 12, fill: 'currentColor' }} tickLine={false} axisLine={false} />
                    <YAxis
                      domain={yDomain}
                      width={48}
                      tick={{ fontSize: 12, fill: 'currentColor' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={v => Number(v).toLocaleString()}
                    />
                    <Tooltip
                      isAnimationActive={false}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const data = payload[0].payload as ProgressionPoint;
                        return (
                          <div className="p-3 min-w-44 rounded-xl shadow-lg border border-slate-700 bg-slate-900 text-slate-50 text-sm tabular-nums">
                            <p className="font-semibold">{data.fullDate}</p>
                            <p className="text-slate-300">{data.workoutName}</p>
                            <p className="mt-1.5">
                              {withUnit(data.weight)} × {data.reps}
                              {data.isPR && <span className="ml-2 font-semibold text-amber-400">Record</span>}
                            </p>
                            {data.estimated1RM > 0 && <p className="text-slate-300">1RM {withUnit(data.estimated1RM)}</p>}
                            {data.volume > 0 && <p className="text-slate-300">Total {withUnit(data.volume)}</p>}
                          </div>
                        );
                      }}
                    />
                    {stats.maxWeight > 0 && metricMode === 'weight' && (
                      <ReferenceLine
                        y={stats.maxWeight}
                        stroke="var(--color-amber-500)"
                        strokeDasharray="4 4"
                        label={{
                          value: `Record ${stats.maxWeight} ${preferredUnit}`,
                          position: 'insideBottomLeft',
                          fill: 'currentColor',
                          fontSize: 12
                        }}
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey={activeDataKey}
                      stroke="var(--color-blue-600)"
                      strokeWidth={2.5}
                      fill="var(--color-blue-600)"
                      fillOpacity={0.12}
                      isAnimationActive={false}
                      dot={{ r: 4, fill: 'var(--color-blue-600)', fillOpacity: 1, strokeWidth: 0 }}
                      activeDot={{ r: 6, fill: 'var(--color-blue-600)', strokeWidth: 0 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </>
          )}

          <h3 className={`${sectionTitle} mt-6`}>Every workout</h3>
          <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-800 text-sm tabular-nums">
            {[...progressionData].reverse().map((pt, idx) => (
              <li key={idx} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium wrap-anywhere">{pt.workoutName}</p>
                  <p className={muted}>{pt.dateFormatted}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold">
                    {pt.isPR && (
                      <Trophy className={`inline w-4 h-4 mr-1.5 align-[-3px] ${recordText}`} role="img" aria-label="Personal record" />
                    )}
                    {withUnit(pt.weight)} × {pt.reps}
                  </p>
                  <p className={muted}>
                    {[
                      pt.estimated1RM > 0 && `1RM ${withUnit(pt.estimated1RM)}`,
                      pt.volume > 0 && `total ${withUnit(pt.volume)}`
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
};
