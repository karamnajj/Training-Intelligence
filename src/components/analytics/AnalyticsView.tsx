import React, { useState, useMemo } from 'react';
import {
  Workout,
  PersonalRecord,
  MuscleExposureData,
  TrainingRadar,
  MuscleId,
  UserProfile
} from '../../types';
import { MUSCLE_CATALOG, getMuscleBroName, generateCoachInsight, calculateAthleteAge } from '../../lib/muscleMath';
import { getThemePrimaryHex, getSavedThemePalette, ThemePaletteId } from '../../lib/theme';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  Award,
  TrendingUp,
  Activity,
  Layers,
  Calendar,
  Filter,
  BarChart3,
  Flame,
  Search,
  X,
  Sparkles,
  ArrowRight,
  Cake,
  LineChart as LineChartIcon,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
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

  const themeAccentColor = useMemo(() => {
    const pal = (userProfile?.themePalette as ThemePaletteId) || getSavedThemePalette();
    return getThemePrimaryHex(pal);
  }, [userProfile?.themePalette]);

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

  const movementBalanceData = [
    { name: 'Push Volume', value: pushVol || 1, color: '#3b82f6' },
    { name: 'Pull Volume', value: pullVol || 1, color: '#10b981' },
    { name: 'Legs Volume', value: legsVol || 1, color: '#8b5cf6' }
  ];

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

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-300">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          Performance Analytics & Strength Records
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
          Quantitative tracking across training tonnage, anatomical stimulus distribution, and estimated 1RMs.
        </p>
      </div>

      {/* AI Trainer Coach Insight Card */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> AI Coach Insight
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
              coachInsight.badgeType === 'emerald'
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                : coachInsight.badgeType === 'amber'
                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                : coachInsight.badgeType === 'purple'
                ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/25'
                : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/25'
            }`}>
              {coachInsight.badge}
            </span>
            {athleteAge !== null ? (
              <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/40 text-[10px] font-bold flex items-center gap-1">
                <Calendar className="w-2.5 h-2.5" /> Age {athleteAge}
              </span>
            ) : onOpenProfileModal ? (
              <button
                onClick={onOpenProfileModal}
                className="px-2 py-0.5 rounded-full bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/25 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                title="Add your birthday in Athlete Settings to calibrate biological recovery kinetics"
              >
                <Cake className="w-2.5 h-2.5" /> + Birthday
              </button>
            ) : null}
          </div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Live Telemetry
          </span>
        </div>

        <div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
            {coachInsight.title?.replace(/\*{1,3}([^*]+?)\*{1,3}/g, '$1').replace(/\*/g, '')}
          </h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {coachInsight.summary?.replace(/\*{1,3}([^*]+?)\*{1,3}/g, '$1').replace(/\*/g, '')}
          </p>
        </div>

        {/* Practical Action Item */}
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 text-xs font-medium text-slate-700 dark:text-slate-200">
          <span className="font-bold text-blue-600 dark:text-blue-400 mr-1">Next:</span>
          {coachInsight.actionItem?.replace(/\*{1,3}([^*]+?)\*{1,3}/g, '$1').replace(/\*/g, '')}
        </div>

        {/* Quick Metrics Strip */}
        <div className="grid grid-cols-3 gap-1.5 pt-0.5 text-center">
          {coachInsight.statsPills.map((pill, idx) => (
            <div key={idx} className="p-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-700/40">
              <span className="text-[9px] font-medium text-slate-400 block uppercase tracking-wider">{pill.label}</span>
              <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate block tabular-nums">{pill.value}</span>
            </div>
          ))}
        </div>

        {onNavigateToAI && (
          <div className="flex items-center justify-end pt-1 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={onNavigateToAI}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              Discuss Full Strategy with AI Coach <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Top Key Training Vitals & Metrics Banner */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* 1. Habit Streak (Interactive — opens Streak Mini Calendar) */}
        <button
          type="button"
          onClick={() => setIsStreakCalendarOpen(true)}
          title="Click to open training streak calendar"
          className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-orange-400/60 dark:hover:border-orange-500/40 shadow-xs flex flex-col justify-between text-left transition-all cursor-pointer group active:scale-[0.99]"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-orange-500 fill-orange-500" /> Streak
            </span>
            {radar.streakState?.workedOutToday ? (
              <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                Today ✓
              </span>
            ) : radar.streakState?.isFrozen ? (
              <span className="text-[9px] font-bold text-sky-600 dark:text-sky-400 bg-sky-500/10 border border-sky-500/20 px-1.5 py-0.5 rounded flex items-center gap-0.5">
                ❄️ Frozen
              </span>
            ) : (
              <Calendar className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-500 transition-colors" />
            )}
          </div>
          <p className="mt-1.5 text-xl font-black text-slate-900 dark:text-white tabular-nums">
            {radar.streakDays}{' '}
            <span className="text-xs font-medium text-slate-400">days</span>
          </p>
          <div className="flex items-center gap-1 mt-2">
            {(radar.streakState?.daysThisWeek || []).map((day, idx) => (
              <div
                key={idx}
                title={`${day.dayName}: ${day.trained ? 'Trained' : day.isRestDayFreeze ? 'Rest Day (Streak Frozen)' : 'Rest'}${day.isToday ? ' (Today)' : ''}`}
                className={`w-2.5 h-1.5 rounded-full transition-colors ${
                  day.trained
                    ? 'bg-orange-500'
                    : day.isRestDayFreeze
                    ? 'bg-sky-400 dark:bg-sky-500'
                    : day.isToday
                    ? 'bg-orange-400/40 ring-1 ring-orange-500'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
          <span className="text-[10px] font-semibold text-orange-600/80 dark:text-orange-400/80 mt-2 flex items-center gap-1 group-hover:underline">
            View calendar <ArrowRight className="w-2.5 h-2.5" />
          </span>
        </button>

        {/* 2. Frequency */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-emerald-500" /> 7D Frequency
          </span>
          <p className="mt-1.5 text-xl font-black text-slate-900 dark:text-white">
            {radar.weeklyWorkoutsCount}{' '}
            <span className="text-xs font-medium text-slate-400">/ {userProfile?.trainingDaysPerWeek || 4}d</span>
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block truncate">
            Target: {userProfile?.trainingDaysPerWeek || 4} days/wk
          </span>
        </div>

        {/* 3. Weekly Volume */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-blue-500" /> Weekly Load
          </span>
          <p className="mt-1.5 text-xl font-black text-slate-900 dark:text-white">
            {radar.weeklyVolumeKg.toLocaleString()}{' '}
            <span className="text-xs font-medium text-slate-400">kg</span>
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block truncate">
            {radar.weeklyTotalSets} effective sets
          </span>
        </div>

        {/* 4. Push / Pull Ratio */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-purple-500" /> Push / Pull
          </span>
          <p className="mt-1.5 text-xl font-black text-blue-600 dark:text-blue-400">
            {radar.pushPullRatio}x
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block truncate">
            {radar.pushPullRatio >= 0.8 && radar.pushPullRatio <= 1.3
              ? 'Balanced'
              : radar.pushPullRatio > 1.3
              ? 'Push dominant'
              : 'Pull dominant'}
          </span>
        </div>

        {/* 5. Lifetime Tonnage */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-slate-400" /> Total Tonnage
          </span>
          <p className="mt-1.5 text-xl font-black text-slate-900 dark:text-white">
            {workouts.reduce((acc, w) => acc + (w.totalVolumeKg || 0), 0).toLocaleString()}{' '}
            <span className="text-xs font-medium text-slate-400">kg</span>
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block truncate">
            {workouts.length} total workouts
          </span>
        </div>

        {/* 6. Personal Records */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-amber-500" /> Records (PRs)
          </span>
          <p className="mt-1.5 text-xl font-black text-amber-500">
            {personalRecords.length}
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block truncate">
            Verified 1RM records
          </span>
        </div>
      </div>

      {/* Chart Row 1: Volume Progression & Movement Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Volume Over Time (2 cols) */}
        <div className="lg:col-span-2 p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-blue-500" />
                Training Volume Progression (kg)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total load lifted per session over your recent workout timeline.
              </p>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full pt-4">
            {volumeChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={volumeChartData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '12px',
                      border: '1px solid #334155',
                      color: '#fff',
                      fontSize: '12px'
                    }}
                  />
                  <Bar dataKey="volumeKg" fill={themeAccentColor} radius={[6, 6, 0, 0]} name="Volume (kg)" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Log at least one workout to display volume charts.
              </div>
            )}
          </div>
        </div>

        {/* Push vs Pull Distribution (1 col) */}
        <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-purple-500" />
              Volume Distribution
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Structural balance between Push, Pull, and Lower-body loading.
            </p>
          </div>

          <div className="h-48 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={movementBalanceData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {movementBalanceData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            {movementBalanceData.map(item => (
              <div key={item.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {item.value.toLocaleString()} kg
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Chart Row 2: 7-Day Sets per Muscle Group */}
      <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-emerald-500" />
            7-Day Effective Sets per Muscle Group
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Scientifically optimal hypertrophy volume benchmark is 10–20 hard sets per muscle per week.
          </p>
        </div>

        <div className="h-64 sm:h-72 w-full pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={muscleVolumeData}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-30} textAnchor="end" height={60} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderRadius: '12px',
                  border: '1px solid #334155',
                  color: '#fff',
                  fontSize: '12px'
                }}
              />
              <Bar dataKey="sets7d" fill="#10b981" radius={[4, 4, 0, 0]} name="7-Day Effective Sets" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Personal Records Table (Compact & Collapsible) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Verified Personal Records</span>
                <span className="text-xs font-semibold text-slate-400 tabular-nums">
                  ({filteredPRs.length})
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Click any lift to view its weight progression graph.
              </p>
            </div>
          </div>

          {/* Compact Search, Filter & Sort Controls */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px] sm:w-48">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={prSearchQuery}
                onChange={e => setPrSearchQuery(e.target.value)}
                placeholder="Search lifts..."
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
              {prSearchQuery && (
                <button
                  type="button"
                  onClick={() => setPrSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              value={selectedExerciseForPR}
              onChange={e => setSelectedExerciseForPR(e.target.value)}
              aria-label="Filter by movement"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 max-w-[160px]"
            >
              <option value="all">All ({personalRecords.length})</option>
              {prExerciseOptions.map(opt => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>

            <select
              value={prSortBy}
              onChange={e => setPrSortBy(e.target.value as '1rm' | 'recent' | 'weight')}
              aria-label="Sort personal records"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            >
              <option value="1rm">Top Est. 1RM</option>
              <option value="recent">Most Recent</option>
              <option value="weight">Heaviest Load</option>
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
                className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 flex items-center gap-1 shrink-0 transition-all cursor-pointer active:scale-95"
                title="View weight progression graph for selected movement"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Graph</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact Bounded Leaderboard Table */}
        <div className={`overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800/80 ${isPRTableExpanded || hasActivePRFilter ? 'max-h-[300px] overflow-y-auto' : ''}`}>
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/95 backdrop-blur-xs">
              <tr className="border-b border-slate-200 dark:border-slate-700/80 text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider font-semibold">
                <th className="py-2 px-3">Exercise</th>
                <th className="py-2 px-2.5">Best Set</th>
                <th className="py-2 px-2.5 font-bold text-blue-600 dark:text-blue-400">Est. 1RM</th>
                <th className="py-2 px-3 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {visiblePRs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    <p className="text-xs font-medium">No personal records match your filter.</p>
                    {hasActivePRFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          setPrSearchQuery('');
                          setSelectedExerciseForPR('all');
                        }}
                        className="mt-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                visiblePRs.map((pr, idx) => {
                  const unit = userProfile?.preferredUnit || 'kg';
                  return (
                    <tr
                      key={`${pr.exerciseId}-${idx}`}
                      onClick={() => setSelectedPRForProgression(pr)}
                      className="hover:bg-blue-50/60 dark:hover:bg-blue-950/20 cursor-pointer transition-colors group select-none"
                      title={`Click to view ${pr.exerciseName} weight progression graph`}
                    >
                      <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-bold text-slate-400 tabular-nums w-4 shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {pr.exerciseName}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-2.5 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {pr.maxWeightKg === 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            BW × {pr.maxReps}
                          </span>
                        ) : (
                          `${pr.maxWeightKg} ${unit} × ${pr.maxReps}`
                        )}
                      </td>
                      <td className="py-2 px-2.5 font-mono font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap tabular-nums">
                        {pr.maxWeightKg === 0 ? (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans font-medium">
                            {pr.maxReps} reps
                          </span>
                        ) : (
                          `${pr.estimated1RMKg} ${unit}`
                        )}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <span>
                            {new Date(pr.achievedAt).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric'
                            })}
                          </span>
                          <TrendingUp className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Compact Show More / Collapse Footer */}
        {!hasActivePRFilter && filteredPRs.length > DEFAULT_PR_VISIBLE && (
          <div className="flex items-center justify-between pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              Showing {visiblePRs.length} of {filteredPRs.length} records
            </span>
            <button
              type="button"
              onClick={() => setIsPRTableExpanded(prev => !prev)}
              className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {isPRTableExpanded ? (
                <>
                  <span>Show top {DEFAULT_PR_VISIBLE}</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span>Show all {filteredPRs.length}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Exercise Weight Progression Graph Modal */}
      {selectedPRForProgression && (
        <ExerciseWeightProgressionModal
          exerciseId={selectedPRForProgression.exerciseId}
          exerciseName={selectedPRForProgression.exerciseName}
          currentPR={selectedPRForProgression}
          workouts={workouts}
          preferredUnit={userProfile?.preferredUnit || 'kg'}
          onClose={() => setSelectedPRForProgression(null)}
        />
      )}

      {/* Interactive Training Streak Mini Calendar Modal */}
      <StreakCalendarModal
        isOpen={isStreakCalendarOpen}
        onClose={() => setIsStreakCalendarOpen(false)}
        workouts={workouts}
        streakDays={radar.streakDays}
        streakState={radar.streakState}
        preferredUnit={userProfile?.preferredUnit || userProfile?.weightUnit || 'kg'}
      />
    </div>
  );
};
