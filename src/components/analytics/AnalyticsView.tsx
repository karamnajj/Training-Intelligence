import React, { useState, useMemo } from 'react';
import {
  Workout,
  PersonalRecord,
  MuscleExposureData,
  TrainingRadar,
  MuscleId,
  UserProfile
} from '../../types';
import { getMuscleBroName, generateCoachInsight, calculateAthleteAge } from '../../lib/muscleMath';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { ArrowRight, ChevronRight, Flame, Search, Snowflake, TrendingUp, X } from 'lucide-react';
import { plainText } from '../ui/format';
import { btn, card, field, iconBtn, muted, pageTitle, recordText, sectionTitle, selectField } from '../ui/styles';
import { chartTooltip } from './chartStyle';
import { ExerciseWeightProgressionModal } from './ExerciseWeightProgressionModal';
import { StreakCalendarModal } from '../dashboard/StreakCalendarModal';

interface AnalyticsViewProps {
  workouts: Workout[];
  personalRecords: PersonalRecord[];
  musclesData: Record<MuscleId, MuscleExposureData>;
  radar: TrainingRadar;
  userProfile?: UserProfile;
  onNavigateToAI?: () => void;
  onOpenProfileModal?: () => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  workouts,
  personalRecords,
  musclesData,
  radar,
  userProfile,
  onNavigateToAI,
  onOpenProfileModal
}) => {
  const [selectedExerciseForPR, setSelectedExerciseForPR] = useState<string>('all');
  const [prSearchQuery, setPrSearchQuery] = useState<string>('');
  const [prSortBy, setPrSortBy] = useState<'1rm' | 'recent' | 'weight'>('1rm');
  const [isPRTableExpanded, setIsPRTableExpanded] = useState<boolean>(false);
  const [selectedPRForProgression, setSelectedPRForProgression] = useState<PersonalRecord | null>(null);
  const [isStreakCalendarOpen, setIsStreakCalendarOpen] = useState<boolean>(false);

  const athleteAge = useMemo(
    () => calculateAthleteAge(userProfile?.birthday),
    [userProfile?.birthday]
  );

  const coachInsight = useMemo(
    () => generateCoachInsight(radar, musclesData, workouts, personalRecords, userProfile),
    [radar, musclesData, workouts, personalRecords, userProfile]
  );

  // Prepare Volume Over Time data (Last 10 workouts)
  const volumeChartData = workouts
    .slice(0, 10)
    .reverse()
    .map(w => ({
      date: new Date(w.completedAt || w.startedAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric'
      }),
      volumeKg: w.totalVolumeKg || 0,
      sets: w.totalSets || 0,
      name: w.name
    }));

  // Prepare Muscle 7-Day Exposure Bar Data
  const muscleVolumeData = (Object.values(musclesData) as MuscleExposureData[])
    .map(m => ({
      name: getMuscleBroName(m.muscleId),
      sets7d: m.effectiveSets7d,
      sets30d: m.effectiveSets30d,
      status: m.freshnessStatus
    }))
    .sort((a, b) => b.sets7d - a.sets7d);

  // Push vs Pull vs Legs ratio calculated from workouts
  let pushVol = 0;
  let pullVol = 0;
  let legsVol = 0;

  for (const w of workouts) {
    for (const ex of w.exercises || []) {
      const exName = (ex.exerciseName || ex.exerciseId || '').toLowerCase();
      const rawSets: any[] = Array.isArray(ex?.sets)
        ? ex.sets
        : (ex?.sets && typeof ex.sets === 'object'
          ? Object.values(ex.sets)
          : (typeof ex?.sets === 'number'
            ? Array.from({ length: ex.sets }).map(() => ({ completed: true, weightKg: (ex as any).suggestedWeightKg || (ex as any).weightKg || 0, reps: (ex as any).repMin || (ex as any).reps || 10 }))
            : []));
      const exVol = rawSets.reduce(
        (sum, s) => sum + (s && s.completed && s.type !== 'warmup' ? (Number(s.weightKg) || 0) * (Number(s.reps) || 0) : 0),
        0
      );
      if (
        exName.includes('press') ||
        exName.includes('push') ||
        exName.includes('chest') ||
        exName.includes('tricep') ||
        exName.includes('lateral raise') ||
        exName.includes('dip')
      ) {
        pushVol += exVol;
      } else if (
        exName.includes('row') ||
        exName.includes('pull') ||
        exName.includes('chin') ||
        exName.includes('lat') ||
        exName.includes('bicep') ||
        exName.includes('curl') ||
        exName.includes('face pull')
      ) {
        pullVol += exVol;
      } else {
        legsVol += exVol;
      }
    }
  }

  const splitTotal = pushVol + pullVol + legsVol;
  const split = [
    { name: 'Push', value: pushVol },
    { name: 'Pull', value: pullVol },
    { name: 'Legs and other', value: legsVol }
  ];
  const mostSets = Math.max(20, ...muscleVolumeData.map(m => m.sets7d));

  // Filtered & sorted PR list
  const filteredPRs = useMemo(() => {
    const matches = personalRecords.filter(pr => {
      const matchesExercise = selectedExerciseForPR === 'all' || pr.exerciseId === selectedExerciseForPR;
      const query = prSearchQuery.trim().toLowerCase();
      const matchesSearch = !query ||
        (pr.exerciseName && pr.exerciseName.toLowerCase().includes(query)) ||
        (pr.exerciseId && pr.exerciseId.toLowerCase().includes(query));
      return matchesExercise && matchesSearch;
    });

    return [...matches].sort((a, b) => {
      if (prSortBy === 'recent') {
        return new Date(b.achievedAt).getTime() - new Date(a.achievedAt).getTime();
      }
      if (prSortBy === 'weight') {
        return (b.maxWeightKg || 0) - (a.maxWeightKg || 0) || (b.maxReps || 0) - (a.maxReps || 0);
      }
      return (b.estimated1RMKg || 0) - (a.estimated1RMKg || 0);
    });
  }, [personalRecords, selectedExerciseForPR, prSearchQuery, prSortBy]);

  const DEFAULT_PR_VISIBLE = 5;
  const hasActivePRFilter = prSearchQuery.trim().length > 0 || selectedExerciseForPR !== 'all';
  const visiblePRs = useMemo(() => {
    if (isPRTableExpanded || hasActivePRFilter) return filteredPRs;
    return filteredPRs.slice(0, DEFAULT_PR_VISIBLE);
  }, [filteredPRs, isPRTableExpanded, hasActivePRFilter]);

  // Unique exercise list for PR filtering
  const prExerciseOptions = Array.from(
    new Map(personalRecords.map(pr => [pr.exerciseId, pr.exerciseName])).entries()
  ).map(([id, name]) => ({ id, name }));

  const daysGoal = userProfile?.trainingDaysPerWeek || 4;
  const figures: { name: string; value: string; detail: string }[] = [
    { name: 'Workouts, last 7 days', value: `${radar.weeklyWorkoutsCount}`, detail: `goal ${daysGoal}` },
    { name: 'Lifted, last 7 days', value: `${radar.weeklyVolumeKg.toLocaleString()} kg`, detail: `${radar.weeklyTotalSets} sets` },
    {
      name: 'Push to pull',
      value: `${radar.pushPullRatio}`,
      detail:
        radar.pushPullRatio >= 0.8 && radar.pushPullRatio <= 1.3
          ? 'balanced'
          : radar.pushPullRatio > 1.3
          ? 'more pushing'
          : 'more pulling'
    },
    {
      name: 'Lifted, all time',
      value: `${workouts.reduce((acc, w) => acc + (w.totalVolumeKg || 0), 0).toLocaleString()} kg`,
      detail: `${workouts.length} ${workouts.length === 1 ? 'workout' : 'workouts'}`
    }
  ];

  return (
    <div className="space-y-6">
      <h1 className={pageTitle}>Stats</h1>

      <div className="grid lg:grid-cols-2 gap-6 items-stretch">
        {/* Streak and the numbers behind it */}
        <section className={`${card} overflow-hidden flex flex-col`} aria-label="Summary">
          <button
            type="button"
            onClick={() => setIsStreakCalendarOpen(true)}
            title="Open the streak calendar"
            className="w-full p-4 sm:p-5 flex flex-wrap items-center gap-3 text-left cursor-pointer rounded-t-2xl hover:bg-slate-50 dark:hover:bg-slate-800/50 focus-visible:-outline-offset-2 transition-colors duration-150"
          >
            <span className="flex-1 min-w-0 max-sm:basis-[80%]">
              <span className="flex items-center gap-2 text-xl font-bold tabular-nums">
                {radar.streakState?.isFrozen && !radar.streakState?.workedOutToday ? (
                  <Snowflake className="w-5 h-5 shrink-0 text-sky-700 dark:text-sky-400" />
                ) : (
                  <Flame className={`w-5 h-5 shrink-0 text-orange-600 dark:text-orange-400 ${radar.streakState?.workedOutToday ? 'fill-current' : ''}`} />
                )}
                {radar.streakDays}-day streak
              </span>
              <span className={`block text-sm ${muted}`}>
                {radar.streakState?.workedOutToday
                  ? 'You trained today'
                  : radar.streakState?.isFrozen
                  ? 'Safe if you train today'
                  : radar.streakDays > 0
                  ? 'Train today to make it longer'
                  : 'Log a workout to start one'}
              </span>
            </span>
            <span className="flex gap-1.5 max-sm:order-last max-sm:basis-full">
              {(radar.streakState?.daysThisWeek || []).map((day, idx) => (
                <span
                  key={idx}
                  title={`${day.dayName}: ${day.trained ? 'trained' : day.isRestDayFreeze ? 'rest day, streak kept' : 'no workout'}${day.isToday ? ' (today)' : ''}`}
                  className={`max-sm:flex-1 sm:w-7 h-8 rounded-lg flex items-center justify-center text-xs font-medium ${
                    day.trained
                      ? 'bg-blue-600 text-white'
                      : day.isRestDayFreeze
                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                      : `bg-slate-200/60 dark:bg-slate-800 ${muted}`
                  } ${day.isToday ? 'ring-1 ring-slate-500 dark:ring-slate-400' : ''}`}
                >
                  {day.dayName.charAt(0)}
                </span>
              ))}
            </span>
            <ChevronRight className={`w-4 h-4 shrink-0 ${muted}`} />
          </button>
          <dl className="flex-1 px-4 sm:px-5 pb-2 border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
            {figures.map(({ name, value, detail }) => (
              <div key={name} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                <dt className={`min-w-0 ${muted}`}>{name}</dt>
                <dd className="shrink-0 text-right tabular-nums">
                  <span className={`mr-2 ${muted}`}>{detail}</span>
                  <span className="text-base font-semibold">{value}</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* What the coach makes of it */}
        <section className={`${card} p-4 sm:p-5 flex flex-col`} aria-labelledby="coach-insight-title">
          <p className={`text-sm ${muted}`}>From your coach: {plainText(coachInsight.badge)}</p>
          <h2 id="coach-insight-title" className={`${sectionTitle} mt-0.5`}>{plainText(coachInsight.title)}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">{plainText(coachInsight.summary)}</p>
          <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <strong className="font-semibold text-slate-900 dark:text-white">Next: </strong>
            {plainText(coachInsight.actionItem)}
          </p>
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {coachInsight.statsPills.map((pill, idx) => (
              <div key={idx}>
                <dt className={`text-xs ${muted}`}>{plainText(pill.label)}</dt>
                <dd className="font-semibold tabular-nums">{plainText(String(pill.value))}</dd>
              </div>
            ))}
            {athleteAge !== null && (
              <div>
                <dt className={`text-xs ${muted}`}>Age</dt>
                <dd className="font-semibold tabular-nums">{athleteAge}</dd>
              </div>
            )}
          </dl>
          <div className="mt-auto pt-3 -mb-2 flex flex-wrap items-center gap-x-5">
            {onNavigateToAI && (
              <button onClick={onNavigateToAI} className={btn.link}>
                Ask the coach <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {athleteAge === null && onOpenProfileModal && (
              <button onClick={onOpenProfileModal} className={btn.link} title="Your age makes the recovery estimates more accurate">
                Add your birthday
              </button>
            )}
          </div>
        </section>
      </div>

      <div className="grid lg:grid-cols-[2fr_1fr] gap-6">
        <section className={`${card} p-4 sm:p-5 min-w-0`} aria-labelledby="volume-title">
          <h2 id="volume-title" className={sectionTitle}>Weight lifted per workout</h2>
          <p className={`text-sm ${muted}`}>In kg, your last {Math.max(volumeChartData.length, 1) === 1 ? 'workout' : `${volumeChartData.length} workouts`}</p>
          <div className={`mt-4 h-56 sm:h-64 -ml-2 ${muted}`}>
            {volumeChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={volumeChartData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="currentColor" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: 'currentColor' }} tickLine={false} axisLine={false} />
                  <YAxis width={48} tick={{ fontSize: 12, fill: 'currentColor' }} tickLine={false} axisLine={false} tickFormatter={v => Number(v).toLocaleString()} />
                  <Tooltip
                    {...chartTooltip}
                    formatter={(value: any) => [`${Number(value).toLocaleString()} kg`, 'Lifted']}
                    labelFormatter={(date, items) => (items?.[0]?.payload?.name ? `${items[0].payload.name}, ${date}` : date)}
                  />
                  <Bar dataKey="volumeKg" fill="var(--color-blue-600)" radius={[6, 6, 0, 0]} maxBarSize={56} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="h-full flex items-center justify-center text-sm">Your first workout starts this chart.</p>
            )}
          </div>
        </section>

        <section className={`${card} p-4 sm:p-5`} aria-labelledby="split-title">
          <h2 id="split-title" className={sectionTitle}>Push, pull and legs</h2>
          <p className={`text-sm ${muted}`}>Where the weight went, all time</p>
          <dl className="mt-4 space-y-4">
            {split.map(({ name, value }) => (
              <div key={name}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <dt className="font-medium">{name}</dt>
                  <dd className={`tabular-nums ${muted}`}>
                    {Math.round(value).toLocaleString()} kg
                    <span className="inline-block w-11 text-right font-semibold text-slate-900 dark:text-white">
                      {splitTotal > 0 ? Math.round((value / splitTotal) * 100) : 0}%
                    </span>
                  </dd>
                </div>
                <div className="mt-1.5 h-2.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden" aria-hidden="true">
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${splitTotal > 0 ? (value / splitTotal) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className={`${card} p-4 sm:p-5`} aria-labelledby="sets-title">
        <h2 id="sets-title" className={sectionTitle}>Sets per muscle, last 7 days</h2>
        <p className={`text-sm ${muted}`}>
          Most people grow best on 10 to 20 hard sets a week,{' '}
          <span className="inline-block align-middle w-4 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-700" aria-hidden="true" /> the marked range.
        </p>
        <ul className="mt-3 md:columns-2 md:gap-10">
          {muscleVolumeData.map(m => (
            <li
              key={m.name}
              className="grid grid-cols-[8.5rem_1fr_2.25rem] items-center gap-2 py-1 text-sm break-inside-avoid"
              title={`${m.name}: ${m.sets7d} sets in 7 days, ${m.sets30d} in 30 days`}
            >
              <span className="truncate">{m.name}</span>
              <span className="relative h-2.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden" aria-hidden="true">
                <span
                  className="absolute inset-y-0 bg-slate-300 dark:bg-slate-700"
                  style={{ left: `${(10 / mostSets) * 100}%`, width: `${(10 / mostSets) * 100}%` }}
                />
                <span className="absolute inset-y-0 left-0 rounded-full bg-blue-600" style={{ width: `${(m.sets7d / mostSets) * 100}%` }} />
              </span>
              <span className="text-right font-semibold tabular-nums">{m.sets7d}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${card} p-4 sm:p-5`} aria-labelledby="records-title">
        <h2 id="records-title" className={sectionTitle}>
          Personal records <span className={`font-normal tabular-nums ${muted}`}>{filteredPRs.length}</span>
        </h2>
        <p className={`text-sm ${muted}`}>Tap a lift to see its progress. 1RM is the most you could likely lift once.</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto sm:flex-1">
            <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${muted}`} />
            <input
              type="text"
              value={prSearchQuery}
              onChange={e => setPrSearchQuery(e.target.value)}
              placeholder="Search lifts"
              aria-label="Search lifts"
              className={`${field} pl-10 pr-11`}
            />
            {prSearchQuery && (
              <button
                type="button"
                onClick={() => setPrSearchQuery('')}
                className={`${iconBtn} absolute right-0.5 top-1/2 -translate-y-1/2`}
                title="Clear search"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <select
            value={selectedExerciseForPR}
            onChange={e => setSelectedExerciseForPR(e.target.value)}
            aria-label="Filter by exercise"
            className={`${selectField} flex-1 min-w-0 sm:max-w-48`}
          >
            <option value="all">All lifts</option>
            {prExerciseOptions.map(opt => (
              <option key={opt.id} value={opt.id}>{opt.name}</option>
            ))}
          </select>
          <select
            value={prSortBy}
            onChange={e => setPrSortBy(e.target.value as '1rm' | 'recent' | 'weight')}
            aria-label="Sort personal records"
            className={`${selectField} flex-1 min-w-0 sm:max-w-40`}
          >
            <option value="1rm">Best 1RM</option>
            <option value="recent">Newest</option>
            <option value="weight">Heaviest</option>
          </select>
          {selectedExerciseForPR !== 'all' && (
            <button
              type="button"
              onClick={() => {
                const match = personalRecords.find(p => p.exerciseId === selectedExerciseForPR);
                if (match) {
                  setSelectedPRForProgression(match);
                } else {
                  const opt = prExerciseOptions.find(o => o.id === selectedExerciseForPR);
                  setSelectedPRForProgression({
                    exerciseId: selectedExerciseForPR,
                    exerciseName: opt?.name || selectedExerciseForPR,
                    maxWeightKg: 0,
                    maxReps: 0,
                    estimated1RMKg: 0,
                    achievedAt: new Date().toISOString(),
                    workoutId: ''
                  });
                }
              }}
              className={`${btn.secondary} max-sm:w-full`}
              title="See the progress of this lift"
            >
              <TrendingUp className="w-4 h-4" /> Progress
            </button>
          )}
        </div>

        {visiblePRs.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium">{personalRecords.length === 0 ? 'No records yet' : 'No lifts match'}</p>
            {hasActivePRFilter ? (
              <button
                type="button"
                onClick={() => {
                  setPrSearchQuery('');
                  setSelectedExerciseForPR('all');
                }}
                className={btn.link}
              >
                Show all lifts
              </button>
            ) : (
              <p className={`text-sm ${muted}`}>Finish a workout and your best sets show up here.</p>
            )}
          </div>
        ) : (
          <table className="mt-3 w-full text-left text-sm tabular-nums">
            <thead>
              <tr className={`text-xs ${muted}`}>
                <th className="py-2 pr-2 font-medium">Lift</th>
                <th className="py-2 px-2 font-medium text-right">Best set</th>
                <th className="py-2 pl-2 font-medium text-right">1RM</th>
                <th className="py-2 pl-4 font-medium text-right max-sm:hidden">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
              {visiblePRs.map((pr, idx) => {
                const date = new Date(pr.achievedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                return (
                  <tr
                    key={`${pr.exerciseId}-${idx}`}
                    onClick={() => setSelectedPRForProgression(pr)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors duration-150"
                  >
                    <td className="pr-2">
                      <button
                        type="button"
                        className="w-full min-h-12 py-2 text-left font-medium cursor-pointer rounded-lg"
                        aria-label={`${pr.exerciseName}, see progress`}
                      >
                        {pr.exerciseName}
                        <span className={`block text-xs font-normal sm:hidden ${muted}`}>{date}</span>
                      </button>
                    </td>
                    <td className={`px-2 text-right whitespace-nowrap ${muted}`}>
                      {pr.maxWeightKg === 0 ? `BW × ${pr.maxReps}` : `${pr.maxWeightKg} kg × ${pr.maxReps}`}
                    </td>
                    <td className={`pl-2 text-right whitespace-nowrap font-semibold ${pr.maxWeightKg === 0 ? '' : recordText}`}>
                      {pr.maxWeightKg === 0 ? `${pr.maxReps} reps` : `${pr.estimated1RMKg} kg`}
                    </td>
                    <td className={`pl-4 text-right whitespace-nowrap max-sm:hidden ${muted}`}>{date}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {!hasActivePRFilter && filteredPRs.length > DEFAULT_PR_VISIBLE && (
          <button type="button" onClick={() => setIsPRTableExpanded(prev => !prev)} className={`${btn.quiet} mt-2 w-full`} aria-expanded={isPRTableExpanded}>
            {isPRTableExpanded ? `Show the top ${DEFAULT_PR_VISIBLE}` : `Show all ${filteredPRs.length}`}
          </button>
        )}
      </section>

      {selectedPRForProgression && (
        <ExerciseWeightProgressionModal
          exerciseId={selectedPRForProgression.exerciseId}
          exerciseName={selectedPRForProgression.exerciseName}
          currentPR={selectedPRForProgression}
          workouts={workouts}
          preferredUnit="kg"
          onClose={() => setSelectedPRForProgression(null)}
        />
      )}

      <StreakCalendarModal
        isOpen={isStreakCalendarOpen}
        onClose={() => setIsStreakCalendarOpen(false)}
        workouts={workouts}
        streakDays={radar.streakDays}
        streakState={radar.streakState}
        preferredUnit="kg"
      />
    </div>
  );
};
