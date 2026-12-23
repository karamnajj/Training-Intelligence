import React, { useState, useMemo } from 'react';
import {
  TrainingRadar,
  MuscleExposureData,
  Workout,
  PersonalRecord,
  UserProfile,
  MuscleId,
  Exercise
} from '../../types';
import { BodyMap } from '../bodymap/BodyMap';
import { getRecoveryPercentage, MUSCLE_CATALOG } from '../../lib/muscleMath';
import { ExerciseSelectorModal } from '../workout/ExerciseSelectorModal';
import {
  Play,
  Plus,
  Flame,
  Sparkles,
  ArrowRight,
  Activity,
  Layers,
  Calendar,
  Dumbbell
} from 'lucide-react';
import { StreakCalendarModal } from './StreakCalendarModal';
import { SuggestedWorkoutMeta } from '../../lib/workoutRecommendation';

interface DashboardProps {
  radar: TrainingRadar;
  suggestedMeta?: SuggestedWorkoutMeta;
  musclesData: Record<MuscleId, MuscleExposureData>;
  userProfile: UserProfile;
  onStartEmptyWorkout: () => void;
  onStartRecommendedWorkout: () => void;
  onStartExerciseWorkout?: (exercise: Exercise) => void;
  onNavigateToAI: () => void;
  onOpenProfileModal?: () => void;
  recentWorkouts?: Workout[];
  personalRecords?: PersonalRecord[];
  onStartTemplate?: (templateId: string) => void;
  onRepeatWorkout?: (workout: Workout) => void;
  onNavigateToHistory?: () => void;
  onNavigateToAnalytics?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  radar,
  suggestedMeta,
  musclesData,
  userProfile,
  onStartEmptyWorkout,
  onStartRecommendedWorkout,
  onStartExerciseWorkout,
  onNavigateToAI,
  onOpenProfileModal,
  onNavigateToAnalytics,
  onNavigateToHistory,
  recentWorkouts = [],
  personalRecords = [],
  onRepeatWorkout
}) => {
  const [selectorModalConfig, setSelectorModalConfig] = useState<{
    isOpen: boolean;
    initialCategory?: string;
    initialMuscleId?: MuscleId;
  } | null>(null);
  const [isStreakCalendarOpen, setIsStreakCalendarOpen] = useState(false);

  // Calculate average recovery readiness score across all muscles (Fitbod style)
  const overallRecoveryScore = useMemo(() => {
    const list = Object.values(musclesData || {}) as MuscleExposureData[];
    if (list.length === 0) return 100;
    const scores = list.map(m => getRecoveryPercentage(m));
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    return Math.max(0, Math.min(100, avg));
  }, [musclesData]);

  const streakDays = radar?.streakDays ?? 0;
  const workedOutToday = radar?.streakState?.workedOutToday;
  const isFrozen = radar?.streakState?.isFrozen;
  const recentAlternatives = useMemo(() => {
    if (suggestedMeta?.alternatives && suggestedMeta.alternatives.length > 0) {
      return suggestedMeta.alternatives.map(plan => ({
        id: plan.recentWorkout.id,
        label: plan.name,
        workout: plan.recentWorkout
      }));
    }
    const seen = new Set<string>();
    const list: Array<{ id: string; label: string; workout: Workout }> = [];
    for (const w of recentWorkouts) {
      if (!w.completedAt || (w.totalSets || 0) <= 0) continue;
      const key = (w.name || '').toLowerCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({ id: w.id, label: w.name, workout: w });
      if (list.length >= 3) break;
    }
    return list;
  }, [suggestedMeta, recentWorkouts]);

  return (
    <div className="flex flex-col items-center max-w-4xl mx-auto w-full animate-in fade-in duration-300 pb-16">
      {/* ============================================================ */}
      {/* 1. TOP FITBOD HEADER BAR: STREAK & ATHLETE RECOVERY VIBE      */}
      {/* ============================================================ */}
      <div className="w-full flex items-center justify-between py-2 sm:py-3 mb-2 px-1">
        {/* Left: Athlete Identity & Overall Readiness */}
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenProfileModal}
            className="w-10 h-10 rounded-2xl bg-blue-600 text-white font-black text-sm flex items-center justify-center shadow-md shadow-blue-500/20 hover:scale-105 active:scale-95 transition-all cursor-pointer shrink-0"
            title="Open Profile Settings"
          >
            {userProfile.name?.charAt(0) || 'A'}
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                {userProfile.name}
              </h1>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60">
                {userProfile.primaryGoal || 'Hypertrophy'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <span className="flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {overallRecoveryScore}% Recovered
              </span>
              <span>•</span>
              <span>Target: {userProfile.trainingDaysPerWeek || 4}d/wk</span>
            </div>
          </div>
        </div>

        {/* Right: Signature Interactive Streak Flame Badge */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsStreakCalendarOpen(true)}
            title="View training streak calendar"
            aria-label={`View training streak calendar (${streakDays} ${streakDays === 1 ? 'day' : 'days'})`}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl border transition-all cursor-pointer hover:scale-[1.03] active:scale-[0.98] ${
              workedOutToday
                ? 'bg-amber-500/10 dark:bg-amber-950/40 border-amber-500/30 text-amber-600 dark:text-amber-400 shadow-sm hover:border-amber-500/50'
                : 'bg-slate-100 dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/80'
            }`}
          >
            <Flame
              className={`w-4 h-4 ${
                workedOutToday
                  ? 'text-orange-500 fill-orange-500'
                  : 'text-orange-500 fill-orange-500'
              }`}
            />
            <span className="text-xs sm:text-sm font-black tracking-tight tabular-nums">
              {streakDays} {streakDays === 1 ? 'Day' : 'Days'}
            </span>

            {workedOutToday && (
              <span className="w-2 h-2 rounded-full bg-emerald-500" title="Workout logged today" />
            )}

            {isFrozen && !workedOutToday && (
              <span
                className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-300/40"
                title="Rest day freeze active"
              >
                ❄️
              </span>
            )}

            <Calendar className="w-3.5 h-3.5 opacity-55 ml-0.5" />
          </button>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 2. THE MAIN STAGE: FITBOD CENTERPIECE BODY MAP                */}
      {/* ============================================================ */}
      <div className="w-full flex flex-col items-center justify-center my-2 sm:my-4">
        <BodyMap
          musclesData={musclesData}
          onTrainMuscle={mId => {
            const cat = MUSCLE_CATALOG[mId]?.category || 'all';
            setSelectorModalConfig({
              isOpen: true,
              initialMuscleId: mId,
              initialCategory: cat
            });
          }}
          defaultView="both"
          hideHeader={false}
          className="max-w-2xl"
        />
      </div>

      {/* ============================================================ */}
      {/* 3. FITBOD MINIMALIST BOTTOM WORKOUT LAUNCH DOCK               */}
      {/* ============================================================ */}
      <div className="w-full max-w-xl mt-6 px-2 flex flex-col gap-3">
        <section className="rounded-2xl border border-blue-500/20 bg-white dark:bg-slate-900/80 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />
              <h2 className="text-xs font-black uppercase tracking-wider text-blue-600 dark:text-blue-300 truncate">
                Suggested next workout
              </h2>
            </div>
            {suggestedMeta?.sourceLabel && (
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                {suggestedMeta.sourceLabel}
              </span>
            )}
          </div>
          <p className="font-extrabold text-base text-slate-900 dark:text-white">{radar.suggestedFocusToday.title}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{radar.suggestedFocusToday.rationale}</p>
          {recentAlternatives.length > 0 && onRepeatWorkout && (
            <div className="mt-3 border-t border-slate-200 dark:border-slate-700 pt-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">Pick a different workout instead</p>
              <div className="flex flex-wrap gap-2">
                {recentAlternatives.map(alt => (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() => onRepeatWorkout(alt.workout)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-300 transition-colors cursor-pointer"
                  >
                    {alt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
        {/* Primary Workout CTA Button */}
        <button
          id="fitbod-start-workout-main-btn"
          onClick={onStartRecommendedWorkout}
          className="w-full py-4 px-6 rounded-2xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white font-black text-sm uppercase tracking-wider flex items-center justify-between shadow-xl shadow-blue-600/25 transition-all cursor-pointer border border-blue-400/20"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center text-white">
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </div>
            <div className="text-left">
              <div className="font-extrabold text-sm text-white">
                Start Workout
              </div>
              <div className="text-[10px] text-blue-100 font-semibold tracking-normal">
                {radar.suggestedFocusToday.title}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-bold text-white bg-white/15 px-3 py-1 rounded-xl">
            <span>Launch</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </button>

        {/* Secondary Clean Actions Row */}
        <div className="grid grid-cols-3 gap-2">
          <button
            id="fitbod-blank-workout-btn"
            onClick={onStartEmptyWorkout}
            className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/90 dark:hover:bg-slate-700/90 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-200/60 dark:border-slate-700/60 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-blue-500" />
            <span className="truncate">Blank Session</span>
          </button>

          <button
            id="fitbod-muscle-criteria-btn"
            onClick={() => setSelectorModalConfig({ isOpen: true, initialCategory: 'all' })}
            className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/90 dark:hover:bg-slate-700/90 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-200/60 dark:border-slate-700/60 transition-all cursor-pointer"
            title="Choose workout by muscle group criteria"
          >
            <Dumbbell className="w-3.5 h-3.5 text-blue-500" />
            <span className="truncate">By Muscle</span>
          </button>

          {onNavigateToAnalytics ? (
            <button
              onClick={onNavigateToAnalytics}
              className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/90 dark:hover:bg-slate-700/90 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-200/60 dark:border-slate-700/60 transition-all cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5 text-blue-500" />
              <span className="truncate">Analytics</span>
            </button>
          ) : (
            <button
              onClick={onNavigateToAI}
              className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/90 dark:hover:bg-slate-700/90 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-200/60 dark:border-slate-700/60 transition-all cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-500" />
              <span className="truncate">AI Coach</span>
            </button>
          )}
        </div>
      </div>

      {/* Movement Criteria Selector Modal for Starting a Workout */}
      {selectorModalConfig?.isOpen && (
        <ExerciseSelectorModal
          title={
            selectorModalConfig.initialMuscleId
              ? `Start ${MUSCLE_CATALOG[selectorModalConfig.initialMuscleId]?.name || selectorModalConfig.initialMuscleId} Workout`
              : 'Choose Exercise to Start Workout'
          }
          initialCategory={selectorModalConfig.initialCategory || 'all'}
          initialMuscleId={selectorModalConfig.initialMuscleId}
          previousWorkouts={recentWorkouts}
          onSelect={ex => {
            setSelectorModalConfig(null);
            if (onStartExerciseWorkout) {
              onStartExerciseWorkout(ex);
            } else {
              onStartEmptyWorkout();
            }
          }}
          onClose={() => setSelectorModalConfig(null)}
        />
      )}

      {/* Interactive Training Streak Mini Calendar Modal */}
      <StreakCalendarModal
        isOpen={isStreakCalendarOpen}
        onClose={() => setIsStreakCalendarOpen(false)}
        workouts={recentWorkouts}
        streakDays={streakDays}
        streakState={radar.streakState}
        preferredUnit={userProfile.preferredUnit || userProfile.weightUnit || 'kg'}
      />
    </div>
  );
};
