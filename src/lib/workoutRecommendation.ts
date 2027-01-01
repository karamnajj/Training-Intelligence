import { AIWorkoutPlan, Exercise, MuscleExposureData, MuscleId, TrainingRadar, UserProfile, Workout, WorkoutExercise } from '../types';
import { isBodyweightExercise } from './exerciseDatabase';
import { stillRecovering } from './muscleMath';
import { goalLabel } from './profileChoices';

export type WorkoutFocus = 'push' | 'pull' | 'legs' | 'core' | 'arms' | 'upper';

export interface WorkoutPreference {
  counts: Partial<Record<WorkoutFocus, number>>;
  planCounts?: Record<string, number>;
  overrides?: Record<string, Record<string, number>>;
  lastOverrideTarget?: Record<string, string>;
  transitions?: Record<string, Record<string, number>>;
  lastSuggestedName?: string;
}

export interface LearnedWorkoutPlan {
  key: string;
  name: string;
  count: number;
  muscles: MuscleId[];
  exerciseIds: string[];
  recentWorkout: Workout;
  lastPerformedAt: number;
}

export interface SuggestedWorkoutMeta {
  planName: string;
  source: 'learned_override' | 'rotation' | 'habit' | 'recovery';
  sourceLabel: string;
  matchingWorkout: Workout | null;
  alternatives: LearnedWorkoutPlan[];
}

/** The app's own suggestions had other titles before. What was learned about them is stored under those. */
const OLD_TITLE_KEYS: Record<string, string | undefined> = {
  'lower body quad & posterior': 'lower body quad & posterior hypertrophy',
  'shoulders & arms': 'shoulders & arms hypertrophy delts & arms blast'
};

const STORAGE_PREFIX = 'training_intel_workout_preferences_v1_';

const FOCUS_MUSCLES: Record<WorkoutFocus, MuscleId[]> = {
  push: ['chest_upper', 'chest_mid', 'chest_lower', 'pectoralis_major', 'anterior_deltoid', 'lateral_deltoid', 'triceps'],
  pull: ['posterior_deltoid', 'biceps', 'forearms', 'rhomboids', 'latissimus_dorsi'],
  arms: ['biceps', 'triceps', 'forearms', 'lateral_deltoid'],
  upper: ['chest_upper', 'chest_mid', 'chest_lower', 'latissimus_dorsi', 'rhomboids', 'anterior_deltoid', 'lateral_deltoid', 'posterior_deltoid', 'biceps', 'triceps'],
  legs: ['gluteus', 'quadriceps', 'hamstrings', 'calves', 'adductors', 'spinal_erectors'],
  core: ['rectus_abdominis', 'obliques']
};

export function isGenericWorkoutName(name: string | null | undefined): boolean {
  if (!name) return true;
  const trimmed = name.trim();
  if (!trimmed) return true;
  return /^(workout\s*#?\d*|logged workout|blank session|custom workout|new workout|untitled|session\s*#?\d*)$/i.test(trimmed);
}

/** The plain name. Repeating "Push" used to save it as "Push (Repeat)"; it is still the "Push" plan. */
export function repeatName(name: string | null | undefined): string {
  const full = (name || '').trim();
  return full.replace(/(\s*\(repeat\))+$/i, '').trim() || full;
}

/**
 * Normalize user workout names into stable grouping keys so casing/typos/conjunctions
 * like "Chest and Back" vs "Chest & Back" or "uppper posterior" vs "Upper posterior"
 * consolidate into the user's preferred canonical plan name.
 */
export function normalizePlanKey(name: string | null | undefined): string {
  if (!name) return '';
  let s = repeatName(name.toLowerCase().trim());
  // Strip recommendation suffixes appended by older versions
  s = s.replace(/\s*[—-]\s*(your preferred focus|recommended|today's focus).*$/i, '').trim();
  // Fix common keyboard typos
  s = s
    .replace(/\bupp+er\b/g, 'upper')
    .replace(/\banter+i+or\b/g, 'anterior')
    .replace(/\bposter+i+or\b/g, 'posterior')
    .replace(/\barma\b/g, 'arms')
    .replace(/\bbicepts?\b/g, 'biceps')
    .replace(/\btricepts?\b/g, 'triceps')
    .replace(/\band\b/g, '&')
    .replace(/\s*&\s*/g, ' & ')
    .replace(/[^a-z0-9& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Merge exact synonyms only when unambiguous
  if (s === 'lower body') s = 'lower';
  return s;
}

function getWorkoutTimestamp(workout: Pick<Workout, 'completedAt' | 'startedAt'>): number {
  const t = new Date(workout.completedAt || workout.startedAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

function getWorkoutExerciseIds(workout: Pick<Workout, 'exercises'>): string[] {
  if (!Array.isArray(workout.exercises)) return [];
  const ids = new Set<string>();
  for (const ex of workout.exercises) {
    if (ex?.exerciseId) ids.add(String(ex.exerciseId).toLowerCase());
  }
  return Array.from(ids);
}

/**
 * Build canonical list of the user's real workout plans from their history,
 * ordered by frequency and recency.
 */
export function extractLearnedWorkoutPlans(completedWorkouts: Workout[]): LearnedWorkoutPlan[] {
  const valid = (completedWorkouts || [])
    .filter(w => w && !!w.completedAt && Array.isArray(w.exercises) && w.exercises.length > 0 && !isGenericWorkoutName(repeatName(w.name)))
    .sort((a, b) => getWorkoutTimestamp(b) - getWorkoutTimestamp(a));

  const groups = new Map<string, {
    nameCounts: Map<string, number>;
    muscleCounts: Map<MuscleId, number>;
    exerciseCounts: Map<string, number>;
    count: number;
    recentWorkout: Workout;
    lastPerformedAt: number;
  }>();

  for (const w of valid) {
    const key = normalizePlanKey(w.name);
    if (!key) continue;

    let entry = groups.get(key);
    if (!entry) {
      entry = {
        nameCounts: new Map(),
        muscleCounts: new Map(),
        exerciseCounts: new Map(),
        count: 0,
        recentWorkout: w,
        lastPerformedAt: getWorkoutTimestamp(w)
      };
      groups.set(key, entry);
    }

    entry.count++;
    const cleanDisplay = repeatName(w.name);
    entry.nameCounts.set(cleanDisplay, (entry.nameCounts.get(cleanDisplay) || 0) + 1);

    for (const m of (w.musclesTrained || [])) {
      entry.muscleCounts.set(m, (entry.muscleCounts.get(m) || 0) + 1);
    }
    for (const exId of getWorkoutExerciseIds(w)) {
      entry.exerciseCounts.set(exId, (entry.exerciseCounts.get(exId) || 0) + 1);
    }
  }

  const plans: LearnedWorkoutPlan[] = [];
  for (const [key, entry] of groups.entries()) {
    // Pick the user's most frequently used exact spelling (preferring capitalized if tied)
    let bestName = repeatName(entry.recentWorkout.name);
    let bestScore = -1;
    for (const [rawName, cnt] of entry.nameCounts.entries()) {
      const capBonus = /^[A-Z]/.test(rawName) ? 0.25 : 0;
      const ampBonus = rawName.includes('&') ? 0.1 : 0;
      const score = cnt + capBonus + ampBonus;
      if (score > bestScore) {
        bestScore = score;
        bestName = rawName;
      }
    }

    const muscles = Array.from(entry.muscleCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([m]) => m);

    const exerciseIds = Array.from(entry.exerciseCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);

    plans.push({
      key,
      name: bestName,
      count: entry.count,
      muscles,
      exerciseIds,
      recentWorkout: entry.recentWorkout,
      lastPerformedAt: entry.lastPerformedAt
    });
  }

  plans.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return b.lastPerformedAt - a.lastPerformedAt;
  });

  return plans;
}

export function getWorkoutFocus(workout: Pick<Workout, 'name' | 'musclesTrained'>): WorkoutFocus | null {
  const scores: Record<WorkoutFocus, number> = { push: 0, pull: 0, arms: 0, upper: 0, legs: 0, core: 0 };
  for (const muscle of workout.musclesTrained || []) {
    for (const focus of Object.keys(FOCUS_MUSCLES) as WorkoutFocus[]) {
      if (FOCUS_MUSCLES[focus].includes(muscle)) scores[focus]++;
    }
  }
  const name = (workout.name || '').toLowerCase();
  if (/leg|lower|squat|hamstring|glute|quad/.test(name)) return 'legs';
  if (/\barm|\bbicep|\btricep|\barma/.test(name)) return 'arms';
  if (/upper/.test(name)) return 'upper';
  if (/pull|back|lat|row/.test(name)) return 'pull';
  if (/push|chest|shoulder|pec/.test(name)) return 'push';
  if (/core|abs|abdominal/.test(name)) return 'core';

  const coreFocuses: WorkoutFocus[] = ['push', 'pull', 'arms', 'legs', 'core'];
  const maxScore = Math.max(...coreFocuses.map(f => scores[f]));
  const leading = coreFocuses.filter(focus => scores[focus] === maxScore && maxScore > 0);
  if (leading.length === 1) return leading[0];
  return null;
}

export function readWorkoutPreference(userId: string | null | undefined): WorkoutPreference {
  if (!userId || typeof localStorage === 'undefined') return { counts: {} };
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + encodeURIComponent(userId));
    if (!raw) return { counts: {} };
    const parsed = JSON.parse(raw) as WorkoutPreference;
    return {
      counts: parsed?.counts || {},
      planCounts: parsed?.planCounts || {},
      overrides: parsed?.overrides || {},
      lastOverrideTarget: parsed?.lastOverrideTarget || {},
      transitions: parsed?.transitions || {},
      lastSuggestedName: parsed?.lastSuggestedName
    };
  } catch {
    return { counts: {} };
  }
}

function saveWorkoutPreference(userId: string, pref: WorkoutPreference): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + encodeURIComponent(userId), JSON.stringify(pref));
  } catch {
    // Recommendation learning is an enhancement; workout logging must never depend on it.
  }
}

/**
 * Record what the user actually chose/completed.
 * If a recommendation was active and the user picked a DIFFERENT workout instead,
 * record an override so future suggestions adapt to what the user usually picks.
 */
export function recordWorkoutChoice(
  userId: string | null | undefined,
  workout: Pick<Workout, 'name' | 'musclesTrained'>,
  recommendedName?: string | null,
  previousWorkoutName?: string | null
): void {
  if (!userId || typeof localStorage === 'undefined') return;
  const chosenKey = normalizePlanKey(workout.name);
  const focus = getWorkoutFocus(workout);
  if (!chosenKey && !focus) return;

  const current = readWorkoutPreference(userId);
  const next: WorkoutPreference = {
    counts: { ...(current.counts || {}) },
    planCounts: { ...(current.planCounts || {}) },
    overrides: { ...(current.overrides || {}) },
    lastOverrideTarget: { ...(current.lastOverrideTarget || {}) },
    transitions: { ...(current.transitions || {}) },
    lastSuggestedName: current.lastSuggestedName
  };

  if (focus) {
    next.counts[focus] = (next.counts[focus] || 0) + 1;
  }

  if (chosenKey && !isGenericWorkoutName(repeatName(workout.name))) {
    next.planCounts![chosenKey] = (next.planCounts![chosenKey] || 0) + 1;

    // Record override if user skipped the suggested workout for a different one
    const refRec = recommendedName || current.lastSuggestedName;
    const recKey = normalizePlanKey(refRec);
    if (recKey && recKey !== chosenKey && !isGenericWorkoutName(repeatName(refRec))) {
      const bucket = { ...(next.overrides![recKey] || {}) };
      bucket[chosenKey] = (bucket[chosenKey] || 0) + 1;
      next.overrides![recKey] = bucket;
      next.lastOverrideTarget![recKey] = chosenKey;
    }

    // Record sequence transition: previousWorkout -> chosenWorkout
    const prevKey = normalizePlanKey(previousWorkoutName);
    if (prevKey && prevKey !== chosenKey && !isGenericWorkoutName(previousWorkoutName)) {
      const tBucket = { ...(next.transitions![prevKey] || {}) };
      tBucket[chosenKey] = (tBucket[chosenKey] || 0) + 1;
      next.transitions![prevKey] = tBucket;
    }
  }

  saveWorkoutPreference(userId, next);
}

export function rememberLastSuggestedWorkout(userId: string | null | undefined, name: string | null | undefined): void {
  if (!userId || !name || typeof localStorage === 'undefined') return;
  if (isGenericWorkoutName(name)) return;
  const current = readWorkoutPreference(userId);
  if (current.lastSuggestedName === name) return;
  saveWorkoutPreference(userId, { ...current, lastSuggestedName: name });
}

function getMusclesRecoveryScore(
  muscles: MuscleId[],
  musclesData: Partial<Record<MuscleId, MuscleExposureData>>
): number {
  if (!muscles || muscles.length === 0) return 75;
  const scores = muscles.map(id => {
    const muscle = musclesData[id];
    if (!muscle || muscle.freshnessStatus === 'fresh' || muscle.freshnessStatus === 'untrained') return 100;
    if (muscle.freshnessStatus === 'moderate') return 72;
    if (muscle.freshnessStatus === 'recently_trained') return 35;
    return 10;
  });
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

/**
 * Build historical transition counts straight from chronological completed workouts.
 * Example: after "Arms" the user usually does "Chest & Back".
 */
function buildHistoryTransitionCounts(completedWorkouts: Workout[]): Record<string, Record<string, number>> {
  const chrono = (completedWorkouts || [])
    .filter(w => w && !!w.completedAt && !isGenericWorkoutName(repeatName(w.name)))
    .sort((a, b) => getWorkoutTimestamp(a) - getWorkoutTimestamp(b));

  const map: Record<string, Record<string, number>> = {};
  for (let i = 1; i < chrono.length; i++) {
    const prevKey = normalizePlanKey(chrono[i - 1].name);
    const currKey = normalizePlanKey(chrono[i].name);
    if (!prevKey || !currKey || prevKey === currKey) continue;
    if (!map[prevKey]) map[prevKey] = {};
    map[prevKey][currKey] = (map[prevKey][currKey] || 0) + 1;
  }
  return map;
}

function formatMuscleNames(muscles: MuscleId[]): string {
  const labels: Partial<Record<MuscleId, string>> = {
    chest_upper: 'upper chest',
    chest_mid: 'chest',
    chest_lower: 'lower chest',
    pectoralis_major: 'chest',
    latissimus_dorsi: 'lats',
    rhomboids: 'upper back',
    anterior_deltoid: 'front delts',
    lateral_deltoid: 'side delts',
    posterior_deltoid: 'rear delts',
    biceps: 'biceps',
    triceps: 'triceps',
    forearms: 'forearms',
    quadriceps: 'quads',
    hamstrings: 'hamstrings',
    gluteus: 'glutes',
    calves: 'calves',
    adductors: 'adductors',
    spinal_erectors: 'lower back',
    rectus_abdominis: 'abs',
    obliques: 'obliques'
  };
  const uniq: string[] = [];
  for (const m of muscles) {
    const label = labels[m];
    if (label && !uniq.includes(label)) uniq.push(label);
    if (uniq.length >= 3) break;
  }
  return uniq.join(', ');
}

/**
 * Full adaptive recommendation combining:
 * 1. Explicit user overrides (when we suggested X and user kept picking Y instead)
 * 2. User's actual workout rotation from history (e.g. Arms -> Chest & Back -> Arms)
 * 3. Recovery readiness across muscle groups
 * 4. Goal-aware rationale
 */
export function computeAdaptiveRecommendation(
  radar: TrainingRadar,
  musclesData: Partial<Record<MuscleId, MuscleExposureData>>,
  preference: WorkoutPreference,
  completedWorkouts: Workout[] = [],
  primaryGoal?: UserProfile['primaryGoal']
): { radar: TrainingRadar; meta: SuggestedWorkoutMeta } {
  const sortedCompleted = (completedWorkouts || [])
    .filter(w => w && !!w.completedAt && (w.totalSets || 0) > 0)
    .sort((a, b) => getWorkoutTimestamp(b) - getWorkoutTimestamp(a));

  const plans = extractLearnedWorkoutPlans(sortedCompleted);
  const planByKey = new Map(plans.map(p => [p.key, p]));

  const lastWorkout = sortedCompleted.find(w => !isGenericWorkoutName(repeatName(w.name))) || sortedCompleted[0];
  const lastKey = lastWorkout ? normalizePlanKey(lastWorkout.name) : '';
  const historyTransitions = buildHistoryTransitionCounts(sortedCompleted);
  const baseTitle = radar.suggestedFocusToday.title;
  const baseKey = normalizePlanKey(baseTitle);
  const goalSuffix = primaryGoal ? ` Your goal: ${goalLabel(primaryGoal).toLowerCase()}.` : '';
  /** Whether these muscles are ready: "recovered" only when all of them are at 100% */
  const readiness = (muscles: MuscleId[]): string =>
    muscles.length ? ` ${stillRecovering(muscles, musclesData) || 'All of it is recovered.'}` : '';

  /** Up to 3 other plans: never the suggested one, whether matched as a plan or by the name shown. */
  const alternativesTo = (shownName: string, planKey?: string): LearnedWorkoutPlan[] => {
    const shownKey = normalizePlanKey(shownName);
    const shown = repeatName(shownName).toLowerCase();
    return plans
      .filter(p => p.key !== planKey && p.key !== shownKey && p.name.trim().toLowerCase() !== shown)
      .slice(0, 3);
  };

  let chosenPlan: LearnedWorkoutPlan | null = null;
  let source: SuggestedWorkoutMeta['source'] = 'recovery';
  let sourceLabel = 'Recovery pick';
  let rationale = `${radar.suggestedFocusToday.rationale}${goalSuffix}`;

  const pickBestFromCounts = (
    countsMap: Record<string, number> | undefined,
    excludeKey?: string,
    requireFreshness = true
  ): LearnedWorkoutPlan | null => {
    if (!countsMap) return null;
    const ranked = Object.entries(countsMap)
      .filter(([k, cnt]) => cnt > 0 && k !== excludeKey && planByKey.has(k))
      .map(([k, cnt]) => {
        const plan = planByKey.get(k)!;
        const recov = getMusclesRecoveryScore(plan.muscles, musclesData);
        return { plan, cnt, recov };
      })
      .filter(item => !requireFreshness || item.recov >= 40)
      .sort((a, b) => {
        const scoreA = a.cnt * 20 + a.recov * 0.4;
        const scoreB = b.cnt * 20 + b.recov * 0.4;
        return scoreB - scoreA;
      });
    return ranked[0]?.plan || null;
  };

  // Compute rotation candidate from history + learned transitions
  const mergedTransitions: Record<string, number> = { ...(historyTransitions[lastKey] || {}) };
  for (const [k, cnt] of Object.entries(preference.transitions?.[lastKey] || {})) {
    mergedTransitions[k] = (mergedTransitions[k] || 0) + cnt;
  }

  const rotationCandidate = lastKey ? pickBestFromCounts(mergedTransitions, lastKey, true) : null;

  // 1. Check explicit override: if we recommended base/rotation and user skipped it for another workout
  const overrideTargets = [baseKey, OLD_TITLE_KEYS[baseKey], rotationCandidate?.key || ''].filter(Boolean);
  for (const targetKey of overrideTargets) {
    const overrideBucket = preference.overrides?.[targetKey];
    if (!overrideBucket) continue;
    const topOverride = Object.entries(overrideBucket)
      .filter(([k, cnt]) => k !== targetKey && k !== lastKey && cnt > 0 && planByKey.has(k))
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        const lastTarget = preference.lastOverrideTarget?.[targetKey];
        if (a[0] === lastTarget) return -1;
        if (b[0] === lastTarget) return 1;
        return 0;
      })[0];

    if (topOverride) {
      const overridePlan = planByKey.get(topOverride[0])!;
      const recov = getMusclesRecoveryScore(overridePlan.muscles, musclesData);
      if (recov >= 35) {
        chosenPlan = overridePlan;
        source = 'learned_override';
        sourceLabel = 'Learned from your choices';
        const musclesStr = formatMuscleNames(overridePlan.muscles);
        rationale = `You picked ${overridePlan.name} instead of the previous suggestion ${topOverride[1]} time${topOverride[1] === 1 ? '' : 's'}, so your plan adapted.${musclesStr ? ` Targets ${musclesStr}.` : ''}${readiness(overridePlan.muscles)}${goalSuffix}`;
        break;
      }
    }
  }

  // 2. Otherwise use the user's real workout rotation (e.g., after Arms -> Chest & Back)
  if (!chosenPlan && rotationCandidate && lastWorkout) {
    chosenPlan = rotationCandidate;
    source = 'rotation';
    sourceLabel = 'Next in your split';
    const musclesStr = formatMuscleNames(rotationCandidate.muscles);
    const transCount = mergedTransitions[rotationCandidate.key] || 1;
    rationale = `After ${repeatName(lastWorkout.name)}, you usually train ${rotationCandidate.name} (${transCount} time${transCount === 1 ? '' : 's'} in your history).${musclesStr ? ` Targets ${musclesStr}.` : ''}${readiness(rotationCandidate.muscles)}${goalSuffix}`;
  }

  // 3. Otherwise pick the user's most-picked recovered plan (excluding what they just did yesterday/last)
  if (!chosenPlan && plans.length > 0) {
    const habitCounts: Record<string, number> = {};
    for (const p of plans) {
      habitCounts[p.key] = p.count + (preference.planCounts?.[p.key] || 0);
    }
    const habitCandidate = pickBestFromCounts(habitCounts, lastKey, true) || pickBestFromCounts(habitCounts, undefined, true);
    if (habitCandidate) {
      chosenPlan = habitCandidate;
      source = 'habit';
      sourceLabel = 'From your routine';
      const musclesStr = formatMuscleNames(habitCandidate.muscles);
      rationale = `${habitCandidate.name} is one of your go-to workouts.${musclesStr ? ` Targets ${musclesStr}.` : ''}${readiness(habitCandidate.muscles)}${goalSuffix}`;
    }
  }

  // Fallback: map legacy focus override if user has no named history yet
  if (!chosenPlan) {
    const restFocus = /rest|recovery/i.test(baseTitle);
    const baseFocus = getWorkoutFocus({ name: baseTitle, musclesTrained: [] });
    const focusCandidates = (Object.keys(preference.counts || {}) as WorkoutFocus[])
      .filter(focus => (preference.counts[focus] || 0) >= 2 && focus !== baseFocus)
      .sort((a, b) => (preference.counts[b] || 0) - (preference.counts[a] || 0));

    const preferredFocus = restFocus
      ? undefined
      : focusCandidates.find(focus => getMusclesRecoveryScore(FOCUS_MUSCLES[focus], musclesData) >= 65);

    if (preferredFocus) {
      const titles: Record<WorkoutFocus, string> = {
        push: 'Push',
        pull: 'Pull',
        arms: 'Arms',
        upper: 'Upper',
        legs: 'Legs',
        core: 'Core'
      };
      const cleanName = titles[preferredFocus];
      const nextRadar: TrainingRadar = {
        ...radar,
        suggestedFocusToday: {
          ...radar.suggestedFocusToday,
          title: cleanName,
          muscles: FOCUS_MUSCLES[preferredFocus],
          rationale: `You've chosen ${cleanName} workouts most often recently.${readiness(FOCUS_MUSCLES[preferredFocus])}${goalSuffix}`
        }
      };
      return {
        radar: nextRadar,
        meta: {
          planName: cleanName,
          source: 'habit',
          sourceLabel: 'Learned from your choices',
          matchingWorkout: null,
          alternatives: alternativesTo(cleanName)
        }
      };
    }

    return {
      radar: {
        ...radar,
        suggestedFocusToday: {
          ...radar.suggestedFocusToday,
          rationale
        }
      },
      meta: {
        planName: radar.suggestedFocusToday.title,
        source: 'recovery',
        sourceLabel: 'Recovery pick',
        matchingWorkout: null,
        alternatives: alternativesTo(baseTitle)
      }
    };
  }

  // Build distinct alternative plans excluding the primary suggestion
  const alternatives = alternativesTo(chosenPlan.name, chosenPlan.key);

  const avgDuration = Math.max(
    30,
    Math.min(120, Math.round((chosenPlan.recentWorkout.durationSeconds || 3000) / 60))
  );

  const nextRadar: TrainingRadar = {
    ...radar,
    suggestedFocusToday: {
      ...radar.suggestedFocusToday,
      title: chosenPlan.name,
      muscles: chosenPlan.muscles.length > 0 ? chosenPlan.muscles : radar.suggestedFocusToday.muscles,
      rationale,
      estimatedDurationMinutes: avgDuration
    }
  };

  return {
    radar: nextRadar,
    meta: {
      planName: chosenPlan.name,
      source,
      sourceLabel,
      matchingWorkout: chosenPlan.recentWorkout,
      alternatives
    }
  };
}

export function getSuggestedWorkoutRadar(
  radar: TrainingRadar,
  musclesData: Partial<Record<MuscleId, MuscleExposureData>>,
  preference: WorkoutPreference,
  completedWorkouts: Workout[] = [],
  primaryGoal?: UserProfile['primaryGoal']
): TrainingRadar {
  return computeAdaptiveRecommendation(radar, musclesData, preference, completedWorkouts, primaryGoal).radar;
}

/**
 * Build a ready-to-log workout session using the user's most recent matching workout
 * when one exists (preserving their exact plan name and exercise choices).
 */
export function buildPlanFromPreviousWorkout(
  matchingWorkout: Workout,
  radar: TrainingRadar,
  overrideName?: string
): AIWorkoutPlan {
  const planName = (overrideName || matchingWorkout.name || radar.suggestedFocusToday.title).trim();
  const durationMinutes = Math.max(
    30,
    Math.min(120, Math.round((matchingWorkout.durationSeconds || 3000) / 60))
  );

  const exercises = (matchingWorkout.exercises || []).map((ex: WorkoutExercise) => {
    const rawSets = Array.isArray(ex.sets) ? ex.sets : [];
    const workingSets = rawSets.filter(s => s && s.type !== 'warmup');
    const setCount = Math.max(1, Math.min(8, workingSets.length || rawSets.length || 3));
    const avgReps = workingSets.length > 0
      ? Math.round(workingSets.reduce((sum, s) => sum + (Number(s.reps) || 10), 0) / workingSets.length)
      : 10;

    return {
      exerciseId: ex.exerciseId,
      exerciseName: ex.exerciseName,
      sets: setCount,
      repMin: Math.max(4, avgReps - 1),
      repMax: Math.max(6, avgReps + 2),
      rir: 1,
      restSeconds: ex.targetRestSeconds || 90,
      coachingNote: `From your last ${planName} session — beat your previous reps or load by a small step.`
    };
  });

  return {
    name: planName,
    targetFocus: planName,
    durationMinutes,
    rationale: radar.suggestedFocusToday.rationale,
    warmupTip: 'Do 2 quick ramp-up sets on your first lift before jumping into working weight.',
    exercises
  };
}

/**
 * Smart workout naming:
 * Priority 1: Match against the user's previous canonical workout names (by exercise overlap + muscle overlap).
 * Priority 2: Produce a concise split name sticking to the user's plan style (Push, Pull, Upper, Upper anterior,
 *             Upper posterior, Chest & Back, Arms, Legs, Lower, Core, Full Body) — never verbose marketing titles.
 */
export function suggestWorkoutName(
  exercises: Array<Pick<WorkoutExercise, 'exerciseId' | 'exerciseName'>>,
  previousWorkouts: Workout[],
  exercisesMap: Record<string, Exercise>
): string {
  const activeExIds = new Set(
    (exercises || []).map(e => String(e?.exerciseId || '').toLowerCase()).filter(Boolean)
  );
  if (activeExIds.size === 0) return 'Upper';

  const muscleSet = new Set<MuscleId>();
  const muscleHits = new Map<MuscleId, number>();
  for (const ex of exercises || []) {
    const def = exercisesMap[ex.exerciseId];
    if (!def) continue;
    for (const m of def.muscles || []) {
      muscleSet.add(m.muscleId);
      const weight = m.role === 'PRIMARY' ? 2 : 1;
      muscleHits.set(m.muscleId, (muscleHits.get(m.muscleId) || 0) + weight);
    }
  }

  // Priority 1: Match user's previous real workout plan names
  const plans = extractLearnedWorkoutPlans(previousWorkouts);
  if (plans.length > 0) {
    let bestPlan: LearnedWorkoutPlan | null = null;
    let bestScore = 0;

    for (const plan of plans) {
      const planExSet = new Set(plan.exerciseIds);
      let exOverlap = 0;
      for (const id of activeExIds) {
        if (planExSet.has(id)) exOverlap++;
      }
      const exScore = activeExIds.size > 0 ? exOverlap / activeExIds.size : 0;

      const planMuscleSet = new Set(plan.muscles);
      let muscleOverlap = 0;
      for (const m of muscleSet) {
        if (planMuscleSet.has(m)) muscleOverlap++;
      }
      const muscleUnion = new Set([...muscleSet, ...planMuscleSet]).size;
      const muscleJaccard = muscleUnion > 0 ? muscleOverlap / muscleUnion : 0;

      // Slight boost for plans the user repeats often
      const freqBoost = Math.min(0.12, plan.count * 0.015);
      const total = exScore * 0.65 + muscleJaccard * 0.35 + freqBoost;

      if (total > bestScore) {
        bestScore = total;
        bestPlan = plan;
      }
    }

    if (bestPlan && bestScore >= 0.38) {
      return bestPlan.name;
    }
  }

  // Priority 2: Concise plan-style fallback based on muscles actually trained
  const scoreGroup = (ids: MuscleId[]) =>
    ids.reduce((sum, id) => sum + (muscleHits.get(id) || 0), 0);

  const chest = scoreGroup(['chest_upper', 'chest_mid', 'chest_lower', 'pectoralis_major']);
  const back = scoreGroup(['latissimus_dorsi', 'rhomboids']);
  const frontDelt = scoreGroup(['anterior_deltoid']);
  const sideDelt = scoreGroup(['lateral_deltoid']);
  const rearDelt = scoreGroup(['posterior_deltoid']);
  const biceps = scoreGroup(['biceps', 'forearms']);
  const triceps = scoreGroup(['triceps']);
  const arms = biceps + triceps;
  const legs = scoreGroup(['quadriceps', 'hamstrings', 'gluteus', 'calves', 'adductors']);
  const core = scoreGroup(['rectus_abdominis', 'obliques']);

  const anterior = chest + frontDelt;
  const posterior = back + rearDelt;
  const upper = anterior + posterior + sideDelt + arms;

  if (legs > 0 && upper > 0 && Math.min(legs, upper) >= Math.max(legs, upper) * 0.5) return 'Full Body';
  if (legs > upper && legs >= 2) return 'Legs';
  if (core > 0 && upper === 0 && legs === 0) return 'Core';
  if (arms >= 3 && chest <= 1 && back <= 1 && legs === 0) return 'Arms';
  if (chest >= 2 && back >= 2 && legs === 0) return 'Chest & Back';
  if (anterior >= 3 && posterior <= 1 && legs === 0) return back === 0 && biceps === 0 ? 'Upper anterior' : 'Push';
  if (posterior >= 3 && anterior <= 1 && legs === 0) return chest === 0 && triceps === 0 ? 'Upper posterior' : 'Pull';
  if (chest >= 2 && (triceps >= 1 || frontDelt >= 1) && back === 0) return 'Push';
  if (back >= 2 && biceps >= 1 && chest === 0) return 'Pull';
  if (upper > 0 && legs === 0) return 'Upper';
  return 'Workout';
}

export function applyTrainingGoal(plan: AIWorkoutPlan, goal?: UserProfile['primaryGoal']): AIWorkoutPlan {
  if (goal === 'strength') {
    return {
      ...plan,
      rationale: `${plan.rationale} Adjusted for your goal to get stronger: use lower reps and longer rests.`,
      exercises: plan.exercises.map(exercise => ({ ...exercise, repMin: 3, repMax: 6, restSeconds: Math.max(exercise.restSeconds, 150) }))
    };
  }
  if (goal === 'endurance') {
    return {
      ...plan,
      rationale: `${plan.rationale} Adjusted for your endurance goal: use higher reps and shorter rests.`,
      exercises: plan.exercises.map(exercise => ({ ...exercise, repMin: 12, repMax: 20, restSeconds: Math.min(exercise.restSeconds, 60) }))
    };
  }
  return plan;
}

export function getSuggestedWorkoutStartName(
  targetFocus: string,
  previousWorkouts: Workout[]
): string {
  const plans = extractLearnedWorkoutPlans(previousWorkouts);
  const key = normalizePlanKey(targetFocus);
  const exact = plans.find(p => p.key === key);
  if (exact) return exact.name;
  return targetFocus.trim();
}

export function cloneExercisesForActiveWorkout(workout: Workout): WorkoutExercise[] {
  return (workout.exercises || []).map((e: any) => {
    const isBWCompatible = isBodyweightExercise(e.exerciseId, e.exerciseName);
    const isBW = isBWCompatible ? (e.isBodyweight ?? true) : false;
    const rawSets: any[] = Array.isArray(e.sets) ? e.sets : [];
    return {
      ...e,
      isBodyweight: isBW,
      id: `we_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sets: rawSets.map((s: any, sIdx: number) => {
        const setBW = isBW ? (s.isBodyweight ?? true) : false;
        return {
          ...s,
          id: `s_${Date.now()}_${sIdx}_${Math.random().toString(36).slice(2, 5)}`,
          setNumber: sIdx + 1,
          isBodyweight: setBW,
          weightKg: setBW && (s.weightKg === 0 || !s.weightKg) ? 0 : (s.weightKg ?? 0),
          completed: false,
          isPR: false,
          prType: undefined
        };
      })
    };
  });
}
