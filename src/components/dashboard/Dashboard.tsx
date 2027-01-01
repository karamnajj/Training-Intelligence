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
import { daysAWeek, goalLabel } from '../../lib/profileChoices';
import { getRecoveryPercentage, MUSCLE_CATALOG } from '../../lib/muscleMath';
import { ExerciseSelectorModal } from '../workout/ExerciseSelectorModal';
import { BarChart3, Dumbbell, Flame, MessageCircle, Play, Plus, RotateCcw, Snowflake } from 'lucide-react';
import { aboveTabBar, btn, card, docked, muted } from '../ui/styles';
import { StreakCalendarModal } from './StreakCalendarModal';
import { recentAlternatives } from './recentAlternatives';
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
  /** The Resume bar is showing: Start then keeps its place in the page instead of staying above the tab bar */
  workoutRunning?: boolean;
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
  recentWorkouts = [],
  onRepeatWorkout,
  workoutRunning = false
}) => {
  const [selectorModalConfig, setSelectorModalConfig] = useState<{
    isOpen: boolean;
    initialCategory?: string;
    initialMuscleId?: MuscleId;
  } | null>(null);
  const [muscleCardOpen, setMuscleCardOpen] = useState(false);
  const [isStreakCalendarOpen, setIsStreakCalendarOpen] = useState(false);

  // Calculate average recovery readiness score across all muscles 
  const overallRecoveryScore = useMemo(() => {
    const list = Object.values(musclesData || {}) as MuscleExposureData[];
    if (list.length === 0) return 100;
    const scores = list.map(m => getRecoveryPercentage(m));
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    return Math.max(0, Math.min(100, avg));
  }, [musclesData]);

  const goal = goalLabel(userProfile.primaryGoal);
  // It can include muscles that are still at 70%, so it is not called recovered
  const source = suggestedMeta?.sourceLabel === 'Recovery pick' ? 'Based on recovery' : suggestedMeta?.sourceLabel;
  const streakDays = radar?.streakDays ?? 0;
  const workedOutToday = radar?.streakState?.workedOutToday;
  const isFrozen = radar?.streakState?.isFrozen;
  const alternatives = useMemo(() => {
    if (suggestedMeta?.alternatives && suggestedMeta.alternatives.length > 0) {
      return suggestedMeta.alternatives.map(plan => ({
        id: plan.recentWorkout.id,
        label: plan.name,
        workout: plan.recentWorkout
      }));
    }
    return recentAlternatives(recentWorkouts, radar?.suggestedFocusToday?.title);
  }, [suggestedMeta, recentWorkouts, radar?.suggestedFocusToday?.title]);

  return (
    <div className="max-w-5xl mx-auto w-full">
      <div className="flex items-center justify-between gap-3 mb-4 sm:mb-6">
        <div className="min-w-0">
          <h1 className="text-xl font-bold truncate">
            <button
              type="button"
              onClick={onOpenProfileModal}
              title="Open your profile"
              className="max-w-full truncate rounded-lg cursor-pointer hover:text-blue-700 dark:hover:text-blue-400 transition-colors duration-150"
            >
              {userProfile.name}
            </button>
          </h1>
          <p className={`text-sm tabular-nums ${muted}`}>
            <span className="font-medium text-slate-900 dark:text-white">{overallRecoveryScore}% recovered</span>
            <span className="max-[360px]:hidden">, goal {daysAWeek(userProfile.trainingDaysPerWeek || 4)}</span>
            <span className="hidden sm:inline">, {goal.charAt(0).toLowerCase() + goal.slice(1)}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsStreakCalendarOpen(true)}
          title={
            workedOutToday
              ? 'You trained today. See your streak calendar'
              : isFrozen
              ? 'Rest day: your streak is safe if you train today'
              : 'See your streak calendar'
          }
          aria-label={`View training streak calendar (${streakDays} ${streakDays === 1 ? 'day' : 'days'})`}
          className={`${btn.secondary} px-3! shrink-0 tabular-nums`}
        >
          {isFrozen && !workedOutToday ? (
            <Snowflake className="w-4 h-4 text-sky-700 dark:text-sky-400" />
          ) : (
            <Flame className={`w-4 h-4 text-orange-600 dark:text-orange-400 ${workedOutToday ? 'fill-current' : ''}`} />
          )}
          {streakDays} {streakDays === 1 ? 'day' : 'days'}
        </button>
      </div>

      {/* On phones these wrappers are `contents`: a sticky box can't leave its own grid cell, and Start has to
          stay in view along the whole page */}
      <div className="max-md:contents md:grid md:gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12 md:items-start">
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
          onCardToggle={setMuscleCardOpen}
          workoutRunning={workoutRunning}
        />

        <div className="max-md:contents md:space-y-3">
          <section
            className={`${card} sm:p-5 max-md:contents md:flex md:flex-col`}
            aria-labelledby="suggested-workout-title"
          >
            {/* On a phone this stays above the tab bar until its own place scrolls into view. While a workout runs
                the Resume bar is there instead, and while a muscle is chosen its card is. */}
            <div
              className={`${card} p-3 mt-4 md:contents ${
                workoutRunning || muscleCardOpen ? '' : `${docked} ${aboveTabBar}`
              }`}
            >
              <div className="md:order-1">
                <p className={`text-xs truncate md:text-sm md:whitespace-normal ${muted}`}>
                  Suggested for today
                  {source && <span>, {source.charAt(0).toLowerCase() + source.slice(1)}</span>}
                </p>
                <h2
                  id="suggested-workout-title"
                  className="mt-0.5 text-base font-bold max-md:leading-snug max-md:line-clamp-3 md:text-xl md:text-balance wrap-anywhere"
                >
                  {radar.suggestedFocusToday.title}
                </h2>
              </div>
              <button
                id="fitbod-start-workout-main-btn"
                onClick={onStartRecommendedWorkout}
                className={`${btn.primary} mt-2 md:mt-4 md:order-3 w-full min-h-12 text-base`}
              >
                <Play className="w-4 h-4 fill-current" />
                Start workout
              </button>
            </div>

            <div className={`${card} p-4 mt-3 md:contents`}>
              <p className={`md:mt-1.5 md:order-2 text-sm leading-relaxed ${muted}`}>{radar.suggestedFocusToday.rationale}</p>

              {alternatives.length > 0 && onRepeatWorkout && (
                <div className="mt-5 pt-4 md:order-4 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-semibold">Or repeat a recent one</h3>
                  <ul className="mt-1 -mx-2">
                    {alternatives.map(alt => (
                      <li key={alt.id}>
                        <button
                          type="button"
                          onClick={() => onRepeatWorkout(alt.workout)}
                          className="w-full min-h-11 px-2 py-1.5 flex items-center gap-3 rounded-xl text-sm font-medium text-left text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 transition-colors duration-150 cursor-pointer"
                        >
                          <RotateCcw className={`w-4 h-4 shrink-0 ${muted}`} />
                          <span className="min-w-0 wrap-anywhere">{alt.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>

          <div className="grid grid-cols-3 gap-2 max-md:mt-3">
            <button
              id="fitbod-blank-workout-btn"
              onClick={onStartEmptyWorkout}
              className={`${btn.secondary} px-2!`}
              title="Start with no exercises and add them as you go"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Blank
            </button>
            <button
              id="fitbod-muscle-criteria-btn"
              onClick={() => setSelectorModalConfig({ isOpen: true, initialCategory: 'all' })}
              className={`${btn.secondary} px-2!`}
              title="Pick a muscle and an exercise to start with"
            >
              <Dumbbell className="w-4 h-4 shrink-0 max-[340px]:hidden" />
              By muscle
            </button>
            <button onClick={onNavigateToAnalytics || onNavigateToAI} className={`${btn.secondary} px-2!`}>
              {onNavigateToAnalytics ? (
                <>
                  <BarChart3 className="w-4 h-4 shrink-0" /> Stats
                </>
              ) : (
                <>
                  <MessageCircle className="w-4 h-4 shrink-0" /> Coach
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Movement Criteria Selector Modal for Starting a Workout */}
      {selectorModalConfig?.isOpen && (
        <ExerciseSelectorModal
          title={
            selectorModalConfig.initialMuscleId
              ? `Start with ${MUSCLE_CATALOG[selectorModalConfig.initialMuscleId]?.name || selectorModalConfig.initialMuscleId}`
              : 'Pick an exercise to start with'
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
        preferredUnit="kg"
      />
    </div>
  );
};
