import {
  MuscleId,
  MuscleInfo,
  MuscleExposureData,
  MuscleFreshnessState,
  Exercise,
  Workout,
  PersonalRecord,
  TrainingRadar,
  AIWorkoutPlan,
  UserProfile
} from '../types';

export const MUSCLE_CATALOG: Record<MuscleId, MuscleInfo> = {
  chest_upper: {
    id: 'chest_upper',
    name: 'Upper Chest (Clavicular Head)',
    category: 'chest',
    view: 'front',
    description: 'Upper clavicular fibers of the pectoralis major. Primary driver in incline presses, incline flyes, and low-to-high cable crossovers for upper shelf mass.'
  },
  chest_mid: {
    id: 'chest_mid',
    name: 'Mid Chest (Sternal Head)',
    category: 'chest',
    view: 'front',
    description: 'Main sternocostal fibers of the pectoralis major responsible for horizontal adduction. Targeted by flat bench presses, dumbbell presses, and pec deck flyes.'
  },
  chest_lower: {
    id: 'chest_lower',
    name: 'Lower Chest (Abdominal Head)',
    category: 'chest',
    view: 'front',
    description: 'Lower abdominal/costal head of the pectoralis major. Targeted by parallel bar dips, decline pressing, and high-to-low cable flyes.'
  },
  pectoralis_major: {
    id: 'pectoralis_major',
    name: 'Chest (Pectoralis Major)',
    category: 'chest',
    view: 'front',
    description: 'Main chest muscle complex spanning clavicular, sternal, and abdominal heads.'
  },
  anterior_deltoid: {
    id: 'anterior_deltoid',
    name: 'Front Delts (Anterior Deltoid)',
    category: 'shoulders',
    view: 'front',
    description: 'Front shoulder muscle assisting in forward arm flexion and overhead pressing.'
  },
  lateral_deltoid: {
    id: 'lateral_deltoid',
    name: 'Side Delts (Lateral Deltoid)',
    category: 'shoulders',
    view: 'both',
    description: 'Side shoulder muscle responsible for arm abduction creating shoulder width and 3D delts.'
  },
  posterior_deltoid: {
    id: 'posterior_deltoid',
    name: 'Rear Delts (Posterior Deltoid)',
    category: 'shoulders',
    view: 'back',
    description: 'Rear shoulder muscle crucial for shoulder joint integrity, horizontal abduction, and posterior 3D caps.'
  },
  biceps: {
    id: 'biceps',
    name: 'Biceps (Biceps Brachii)',
    category: 'arms',
    view: 'front',
    description: 'Front arm muscle responsible for elbow flexion, forearm supination, and peak arm fullness.'
  },
  triceps: {
    id: 'triceps',
    name: 'Triceps (Triceps Brachii)',
    category: 'arms',
    view: 'back',
    description: 'Back arm muscle comprising lateral, long, and medial heads, responsible for elbow extension and 2/3 of arm size.'
  },
  forearms: {
    id: 'forearms',
    name: 'Forearms (Brachioradialis & Flexors)',
    category: 'arms',
    view: 'front',
    description: 'Flexors, extensors, and brachioradialis controlling wrist movement and crushing grip strength.'
  },
  rectus_abdominis: {
    id: 'rectus_abdominis',
    name: 'Abs (Rectus Abdominis)',
    category: 'core',
    view: 'front',
    description: 'Front core abdominal six-pack wall providing spinal flexion and anterior trunk stability.'
  },
  obliques: {
    id: 'obliques',
    name: 'Obliques (Internal & External Obliques)',
    category: 'core',
    view: 'front',
    description: 'Side core musculature driving trunk rotation, waist taper, and lateral flexion.'
  },
  rhomboids: {
    id: 'rhomboids',
    name: 'Upper Back & Traps',
    category: 'back',
    view: 'back',
    description: 'Upper back and trapezius complex powering scapular retraction, shrugs, horizontal rows, and neck/collar yoke thickness.'
  },
  latissimus_dorsi: {
    id: 'latissimus_dorsi',
    name: 'Lats & Back',
    category: 'back',
    view: 'back',
    description: 'Broadest muscle complex of the back creating the classic V-taper wing span through vertical pulls, pulldowns, rows, and deadlifts.'
  },
  spinal_erectors: {
    id: 'spinal_erectors',
    name: 'Lower Back (Erector Spinae)',
    category: 'back',
    view: 'back',
    description: 'Deep muscles running along the lumbar spine providing trunk extension, deadlift lockouts, and core bracing.'
  },
  gluteus: {
    id: 'gluteus',
    name: 'Glutes (Gluteus Maximus)',
    category: 'legs',
    view: 'back',
    description: 'Primary hip extensors and stabilizers driving sprinting, squatting, hip thrusting, and deadlifting power.'
  },
  quadriceps: {
    id: 'quadriceps',
    name: 'Quads (Quadriceps Femoris)',
    category: 'legs',
    view: 'front',
    description: 'Four-headed front thigh muscle group responsible for knee extension, squat depth, and leg sweep mass.'
  },
  hamstrings: {
    id: 'hamstrings',
    name: 'Hamstrings (Biceps Femoris)',
    category: 'legs',
    view: 'back',
    description: 'Posterior thigh muscles responsible for knee flexion, RDL hip hinge power, and hamstring sweep.'
  },
  calves: {
    id: 'calves',
    name: 'Calves (Gastrocnemius & Soleus)',
    category: 'legs',
    view: 'both',
    description: 'Lower leg muscles driving plantarflexion, jumping, diamond calf development, and ankle stabilization.'
  },
  adductors: {
    id: 'adductors',
    name: 'Inner Thighs (Adductor Complex)',
    category: 'legs',
    view: 'front',
    description: 'Inner thigh muscles providing hip adduction, deep squat stability, and inner leg fullness.'
  }
};

/**
 * Returns whether a muscle belongs to the arm group (biceps, triceps, forearms).
 */
export function isArmMuscle(muscleId: MuscleId): boolean {
  return muscleId === 'biceps' || muscleId === 'triceps' || muscleId === 'forearms';
}

/**
 * Extracts the user-friendly bro science name before the bracketed scientific name.
 * e.g. "Abs (Rectus Abdominis)" -> "Abs"
 *      "Lower Back (Spinal Erectors)" -> "Lower Back"
 */
export function getMuscleBroName(nameOrId: string): string {
  const catalogName = MUSCLE_CATALOG[nameOrId as MuscleId]?.name || nameOrId;
  const beforeBracket = catalogName.split('(')[0].trim();
  return beforeBracket || catalogName;
}

export const ALL_MUSCLE_IDS = Object.keys(MUSCLE_CATALOG) as MuscleId[];

/**
 * Calculate recency decay factor based on days passed.
 * Recency factor smoothly decays from 1.0 (recent/today) down to ~0.05 after 10+ days.
 */
export function getRecencyWeight(daysAgo: number): number {
  if (daysAgo < 0) return 1.0;
  if (daysAgo <= 1) return 1.0;
  if (daysAgo <= 2) return 0.85;
  if (daysAgo <= 3) return 0.65;
  if (daysAgo <= 5) return 0.40;
  if (daysAgo <= 7) return 0.20;
  if (daysAgo <= 10) return 0.08;
  return 0.03;
}

/**
 * Calculate Estimated 1RM using the validated Epley formula:
 * 1RM = Weight * (1 + Reps / 30)
 */
export function calculateEstimated1RM(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0;
  if (reps === 1) return weightKg;
  const e1rm = weightKg * (1 + reps / 30);
  return Math.round(e1rm * 10) / 10;
}

/**
 * Progressive Overload Evaluator
 * Evaluates previous performance and target parameters to give grounded, actionable targets.
 */
export function calculateProgressiveOverload(
  previousSets: Array<{ weightKg: number; reps: number }>,
  targetRepRange: { min: number; max: number } = { min: 8, max: 10 }
): {
  recommendedWeightKg: number;
  recommendedReps: number;
  strategy: 'increase_weight' | 'increase_reps' | 'maintain_and_consolidate' | 'deload_or_form';
  message: string;
  badge: string;
} {
  if (!previousSets || previousSets.length === 0) {
    return {
      recommendedWeightKg: 0,
      recommendedReps: targetRepRange.min,
      strategy: 'maintain_and_consolidate',
      message: 'Establish a baseline with solid form and controlled tempo.',
      badge: 'Baseline'
    };
  }

  const completedWorkingSets = previousSets.filter(s => s.reps > 0 && s.weightKg > 0);
  const completedBWWorkingSets = previousSets.filter(s => s.reps > 0 && (s.weightKg === 0 || !s.weightKg));

  if (completedWorkingSets.length === 0) {
    if (completedBWWorkingSets.length > 0) {
      const allHitTopReps = completedBWWorkingSets.every(s => s.reps >= targetRepRange.max);
      if (allHitTopReps) {
        return {
          recommendedWeightKg: 2.5,
          recommendedReps: targetRepRange.min,
          strategy: 'increase_weight',
          message: `Outstanding! You hit ${targetRepRange.max} reps across all bodyweight sets. Advance with a +2.5kg dip belt or push for ${targetRepRange.max + 2} bodyweight reps.`,
          badge: '+2.5kg / +2 Reps'
        };
      }
      const maxRepsHit = Math.max(...completedBWWorkingSets.map(s => s.reps));
      return {
        recommendedWeightKg: 0,
        recommendedReps: Math.min(targetRepRange.max, maxRepsHit + 1),
        strategy: 'increase_reps',
        message: `Bodyweight baseline established! Keep strict form and aim for +1 rep per set (target: ${Math.min(targetRepRange.max, maxRepsHit + 1)} reps).`,
        badge: '+1 Rep Target'
      };
    }
    return {
      recommendedWeightKg: previousSets[0]?.weightKg || 0,
      recommendedReps: targetRepRange.min,
      strategy: 'maintain_and_consolidate',
      message: 'Set initial working weight with good form.',
      badge: 'Target'
    };
  }

  const avgWeight =
    completedWorkingSets.reduce((sum, s) => sum + s.weightKg, 0) / completedWorkingSets.length;
  const allHitTopReps = completedWorkingSets.every(s => s.reps >= targetRepRange.max);

  if (allHitTopReps) {
    const bump = avgWeight >= 70 ? 2.5 : 1.25;
    const nextWeight = Math.round((avgWeight + bump) * 2) / 2;
    return {
      recommendedWeightKg: nextWeight,
      recommendedReps: targetRepRange.min,
      strategy: 'increase_weight',
      message: `You completed all sets at ${targetRepRange.max} reps! Advance weight by +${bump}kg and aim for ${targetRepRange.min} reps.`,
      badge: `+${bump}kg Target`
    };
  }

  const minRepsHit = completedWorkingSets.every(s => s.reps >= targetRepRange.min);
  if (minRepsHit) {
    const targetReps = Math.min(
      targetRepRange.max,
      Math.max(...completedWorkingSets.map(s => s.reps)) + 1
    );
    return {
      recommendedWeightKg: Math.round(avgWeight * 2) / 2,
      recommendedReps: targetReps,
      strategy: 'increase_reps',
      message: `Weight is dialed in. Keep ${Math.round(avgWeight)}kg and aim for +1 rep per set (target: ${targetReps} reps).`,
      badge: '+1 Rep Target'
    };
  }

  return {
    recommendedWeightKg: Math.round(avgWeight * 2) / 2,
    recommendedReps: targetRepRange.min,
    strategy: 'maintain_and_consolidate',
    message: `PR build at ${Math.round(avgWeight)}kg. Focus on clean tempo and reaching full ${targetRepRange.min} reps before adding load.`,
    badge: 'PR'
  };
}

/**
 * Formats time since training for a muscle or session.
 * For 0 days (i.e. trained today / < 24 hours ago), displays in hours (e.g. "4h ago" or "4 hours ago").
 * For 1+ days, displays in days (e.g. "1d ago" or "1 day ago", "2d ago" or "2 days ago").
 */
export function formatTimeSinceTraining(
  daysSinceTraining: number | null | undefined,
  lastTrainedAt?: string | null,
  referenceDate: Date = new Date(),
  compact: boolean = false
): string {
  if (daysSinceTraining === null || daysSinceTraining === undefined) {
    return 'Never';
  }

  const d = Math.floor(daysSinceTraining);
  if (d === 0) {
    let hours = 0;
    if (lastTrainedAt) {
      const ms = Math.max(0, referenceDate.getTime() - new Date(lastTrainedAt).getTime());
      hours = Math.max(1, Math.round(ms / (1000 * 60 * 60)));
    } else {
      hours = Math.max(1, Math.round(daysSinceTraining * 24));
    }

    if (compact) {
      return `${hours}h ago`;
    }
    return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  }

  if (compact) {
    return `${d}d ago`;
  }
  return d === 1 ? '1 day ago' : `${d} days ago`;
}

/**
 * Calculates effective muscle training exposure and freshness states from workout history.
 */
export function calculateMuscleExposures(
  workouts: Workout[],
  exercisesMap: Record<string, Exercise>,
  referenceDate: Date = new Date()
): Record<MuscleId, MuscleExposureData> {
  const result: Partial<Record<MuscleId, MuscleExposureData>> = {};

  // Initialize all muscles
  for (const muscleId of ALL_MUSCLE_IDS) {
    result[muscleId] = {
      muscleId,
      name: MUSCLE_CATALOG[muscleId].name,
      lastTrainedAt: null,
      daysSinceTraining: null,
      lastDirectTrainedAt: null,
      daysSinceDirectTraining: null,
      lastIndirectTrainedAt: null,
      daysSinceIndirectTraining: null,
      directSets7d: 0,
      indirectSets7d: 0,
      hasDirectTrainingRecently: false,
      isIndirectOnly: false,
      effectiveSets7d: 0,
      effectiveSets30d: 0,
      frequencyWeekly: 0,
      freshnessStatus: 'untrained',
      volumeScore: 0,
      recentExercises: [],
      recommendation: 'No recent training recorded. Fresh and primed for stimulus.'
    };
  }

  // Sort workouts newest first
  const completedWorkouts = workouts
    .filter(w => w.completedAt || w.startedAt)
    .sort((a, b) => {
      const dateA = new Date(a.completedAt || a.startedAt).getTime();
      const dateB = new Date(b.completedAt || b.startedAt).getTime();
      return dateB - dateA;
    });

  const muscleExerciseMap: Record<MuscleId, Map<string, { exerciseName: string; date: string; sets: number }>> = {} as any;
  ALL_MUSCLE_IDS.forEach(id => (muscleExerciseMap[id] = new Map()));

  for (const workout of completedWorkouts) {
    const workoutDate = new Date(workout.completedAt || workout.startedAt);
    const diffMs = referenceDate.getTime() - workoutDate.getTime();
    const daysAgo = Math.max(0, diffMs / (1000 * 60 * 60 * 24));
    const recencyWeight = getRecencyWeight(daysAgo);

    for (const exEntry of workout.exercises || []) {
      let exerciseDef = exercisesMap[exEntry.exerciseId];
      if (!exerciseDef) {
        const targetId = (exEntry.exerciseId || '').toLowerCase().trim();
        const targetName = (exEntry.exerciseName || '').toLowerCase().trim();
        const aliases: Record<string, string> = {
          barbell_squat: 'barbell_back_squat',
          squat: 'barbell_back_squat',
          back_squat: 'barbell_back_squat',
          front_squat: 'barbell_front_squat',
          bench_press: 'barbell_bench_press',
          flat_bench: 'barbell_bench_press',
          deadlift: 'barbell_deadlift',
          rdl: 'romanian_deadlift',
          pull_up: 'pullup',
          pull_ups: 'pullup',
          chin_up: 'chinup',
          lat_pull_down: 'lat_pulldown',
          calf_raise: 'standing_calf_raise',
          leg_press: 'leg_press_machine',
          tricep_curl: 'tricep_curl_dips_machine',
          tricep_dips: 'tricep_curl_dips_machine',
          dips_machine: 'tricep_curl_dips_machine',
          seated_dip_machine: 'tricep_curl_dips_machine',
          chest_supported_row: 'chest_supported_seated_back_row_narrow',
          chest_supported_seated_row: 'chest_supported_seated_back_row_narrow',
          chest_supported_seated_back_row: 'chest_supported_seated_back_row_narrow',
          chest_supported_seated_back_row_narrow: 'chest_supported_seated_back_row_narrow',
          chest_supported_seated_back_row_wide: 'chest_supported_seated_back_row_wide',
          seated_back_row: 'seated_cable_row_narrow',
          seated_back_row_narrow: 'seated_cable_row_narrow',
          seated_back_row_wide: 'seated_cable_row_wide',
          seated_cable_row: 'seated_cable_row_narrow',
          seated_row_narrow: 'seated_cable_row_narrow',
          seated_row_wide: 'seated_cable_row_wide',
          single_arm_seated_back_row: 'single_arm_seated_back_row',
          single_arm_seated_row: 'single_arm_seated_back_row',
          single_arm_cable_row: 'single_arm_seated_back_row',
          lower_back_extensions: 'lower_back_extensions',
          hyperextensions: 'lower_back_extensions',
          back_extensions: 'lower_back_extensions',
          standing_dumbbell_bicep_curl: 'standing_dumbbell_bicep_curl',
          standing_dumbbell_curl: 'standing_dumbbell_bicep_curl',
          dumbbell_bicep_curl: 'standing_dumbbell_bicep_curl',
          cable_bicep_curl: 'cable_bicep_curl',
          standing_cable_bicep_curl: 'cable_bicep_curl',
          back_supported_tricep_pushdown: 'back_supported_cable_tricep_pushdown',
          back_supported_pushdown: 'back_supported_cable_tricep_pushdown',
          single_arm_tricep_pushdown: 'single_arm_cable_tricep_pushdown',
          single_arm_cable_tricep_pushdown: 'single_arm_cable_tricep_pushdown',
          single_arm_pushdown: 'single_arm_cable_tricep_pushdown',
          one_arm_tricep_pushdown: 'single_arm_cable_tricep_pushdown',
          single_arm_cable_pushdown: 'single_arm_cable_tricep_pushdown'
        };
        const aliasKey = aliases[targetId] || aliases[targetName];
        if (aliasKey && exercisesMap[aliasKey]) {
          exerciseDef = exercisesMap[aliasKey];
        } else {
          exerciseDef = Object.values(exercisesMap).find(e => 
            e.id.toLowerCase() === targetId ||
            e.name.toLowerCase() === targetName ||
            (targetName && e.name.toLowerCase().includes(targetName)) ||
            (targetId && e.id.toLowerCase().includes(targetId))
          );
        }
      }
      if (!exerciseDef) continue;

      const rawSets = Array.isArray(exEntry?.sets)
        ? exEntry.sets
        : (exEntry?.sets && typeof exEntry.sets === 'object'
          ? Object.values(exEntry.sets)
          : (typeof exEntry?.sets === 'number'
            ? Array.from({ length: exEntry.sets }).map(() => ({ completed: true, type: 'normal' }))
            : []));
      const workingSets = (rawSets as any[]).filter(s => s && s.completed && s.type !== 'warmup').length;
      if (workingSets === 0) continue;

      // Expand contributions if chest_mid/chest_upper to also cover pectoralis_major
      const contributions = [...exerciseDef.muscles];
      const hasChest = exerciseDef.muscles.some(m => m.muscleId === 'chest_mid' || m.muscleId === 'chest_upper');
      if (hasChest && !exerciseDef.muscles.some(m => m.muscleId === 'pectoralis_major')) {
        contributions.push({ muscleId: 'pectoralis_major', role: 'PRIMARY', contributionFactor: 0.9 });
      }

      // Expand contributions for horizontal rows / upper back to also cover rhomboids if not explicitly listed
      const hasRowOrUpperBack = exerciseDef.movementPattern === 'pull_horizontal' || exerciseDef.muscles.some(m => (m.muscleId as any) === 'trapezius' || m.muscleId === 'rhomboids');
      if (hasRowOrUpperBack && !exerciseDef.muscles.some(m => m.muscleId === 'rhomboids')) {
        contributions.push({ muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 0.85 });
      }

      for (const contrib of contributions) {
        // Map trapezius directly into rhomboids (Upper Back)
        const muscleId = ((contrib.muscleId as any) === 'trapezius' ? 'rhomboids' : contrib.muscleId) as MuscleId;
        const target = result[muscleId];
        if (!target) continue;

        const isDirect = contrib.role === 'PRIMARY';

        // Record last trained date
        if (!target.lastTrainedAt || new Date(target.lastTrainedAt).getTime() < workoutDate.getTime()) {
          target.lastTrainedAt = workoutDate.toISOString();
          target.daysSinceTraining = Math.floor(daysAgo);
        }

        // Track direct vs indirect training
        if (isDirect) {
          if (!target.lastDirectTrainedAt || new Date(target.lastDirectTrainedAt).getTime() < workoutDate.getTime()) {
            target.lastDirectTrainedAt = workoutDate.toISOString();
            target.daysSinceDirectTraining = Math.floor(daysAgo);
          }
          if (daysAgo <= 7) {
            target.directSets7d = (target.directSets7d || 0) + workingSets;
          }
        } else {
          if (!target.lastIndirectTrainedAt || new Date(target.lastIndirectTrainedAt).getTime() < workoutDate.getTime()) {
            target.lastIndirectTrainedAt = workoutDate.toISOString();
            target.daysSinceIndirectTraining = Math.floor(daysAgo);
          }
          if (daysAgo <= 7) {
            target.indirectSets7d = (target.indirectSets7d || 0) + (workingSets * contrib.contributionFactor);
          }
        }

        // Effective sets contribution
        // If arm muscle and indirect synergist (e.g. triceps in bench or biceps in rows),
        // scale contribution down so indirect work does not saturate arm volume or delay recovery.
        const factor = (isArmMuscle(muscleId) && !isDirect)
          ? contrib.contributionFactor * 0.35
          : contrib.contributionFactor;
        const effectiveSets = workingSets * factor;

        if (daysAgo <= 7) {
          target.effectiveSets7d += effectiveSets;
        }
        if (daysAgo <= 30) {
          target.effectiveSets30d += effectiveSets;
        }

        // Volume score calculation
        target.volumeScore += effectiveSets * recencyWeight * 10;

        // Track exercise history
        const map = muscleExerciseMap[muscleId];
        const key = `${exerciseDef.name}_${workoutDate.toISOString().slice(0, 10)}`;
        if (map.has(key)) {
          map.get(key)!.sets += workingSets;
        } else if (map.size < 6) {
          map.set(key, {
            exerciseName: exerciseDef.name,
            date: workoutDate.toISOString(),
            sets: workingSets
          });
        }
      }
    }
  }

  // Refine final states and recovery recommendations for each muscle
  for (const muscleId of ALL_MUSCLE_IDS) {
    const data = result[muscleId]!;
    data.effectiveSets7d = Math.round(data.effectiveSets7d * 10) / 10;
    data.effectiveSets30d = Math.round(data.effectiveSets30d * 10) / 10;
    data.directSets7d = Math.round((data.directSets7d || 0) * 10) / 10;
    data.indirectSets7d = Math.round((data.indirectSets7d || 0) * 10) / 10;
    data.volumeScore = Math.min(100, Math.round(data.volumeScore));
    data.frequencyWeekly = Math.round((data.effectiveSets30d / 4.3) * 10) / 10;
    data.recentExercises = Array.from(muscleExerciseMap[muscleId].values());

    const isArm = isArmMuscle(muscleId);
    const hasDirectRecently = (data.directSets7d || 0) > 0 || (data.daysSinceDirectTraining !== null && data.daysSinceDirectTraining <= 3);
    data.hasDirectTrainingRecently = hasDirectRecently;
    data.isIndirectOnly = !hasDirectRecently && (data.daysSinceTraining !== null || (data.indirectSets7d || 0) > 0);

    const broName = getMuscleBroName(muscleId);

    if (data.daysSinceTraining === null) {
      data.freshnessStatus = 'untrained';
      data.recommendation = 'No logged sessions yet. Ready for direct activation.';
    } else if (isArm && data.isIndirectOnly) {
      // FAST ARM RECOVERY FOR SPLIT TRAINING (Arnold Split, Upper Anterior/Posterior splits):
      // Arms were NOT directly trained (only secondary assistance in chest pressing or back pulling).
      // They recover rapidly and NEVER turn red (high_recent_exposure) or orange (recently_trained)!
      const daysSinceIndirect = data.daysSinceIndirectTraining ?? data.daysSinceTraining ?? 99;

      if (daysSinceIndirect < 0.6) {
        // Trained earlier today as secondary synergist: light synergist fatigue only, never red!
        data.freshnessStatus = 'moderate';
        data.recommendation = `${broName} received indirect synergist assistance today (compound chest/back work). Synergist fatigue is minor; fully recovered and primed for your direct arm workout tomorrow!`;
      } else {
        // Next day or later (e.g. Day 2 Shoulders & Arms of Arnold split, or 24h+ later):
        // Synergist fatigue has fully cleared! Arms are fresh (green) and ready to train.
        data.freshnessStatus = 'fresh';
        data.recommendation = `${broName} recovered rapidly from indirect compound assistance (~${Math.max(1, Math.round(daysSinceIndirect))}d ago). Fresh, green, and primed for direct arm isolation today!`;
      }
    } else if (isArm && hasDirectRecently) {
      // Direct arm training occurred (curls, pushdowns, skull crushers, etc.)
      const daysSinceDirect = data.daysSinceDirectTraining ?? data.daysSinceTraining ?? 99;
      const timeDirectStr = formatTimeSinceTraining(daysSinceDirect, data.lastDirectTrainedAt, referenceDate, false);
      if (daysSinceDirect <= 0.8 && (data.directSets7d || 0) >= 6) {
        data.freshnessStatus = 'high_recent_exposure';
        data.recommendation = `${broName} underwent heavy direct isolation loading (~${timeDirectStr}). Allow full systemic recovery before high intensity.`;
      } else if (daysSinceDirect <= 2.2 || ((data.directSets7d || 0) >= 6 && daysSinceDirect <= 3.2)) {
        data.freshnessStatus = 'recently_trained';
        data.recommendation = `Moderate recovery phase (~${timeDirectStr}). Light accessory work or active recovery is suitable.`;
      } else if (daysSinceDirect <= 3.5 || data.effectiveSets7d >= 6) {
        data.freshnessStatus = 'moderate';
        data.recommendation = `Mostly recovered (~${timeDirectStr}). Primed for moderate to high volume direct arm training today.`;
      } else {
        data.freshnessStatus = 'fresh';
        data.recommendation = `Fully recovered & supercompensated (${timeDirectStr} since direct stimulus). Prime target for direct arm blast!`;
      }
    } else if (data.isIndirectOnly) {
      // Non-arm muscle that received ONLY indirect assistance (e.g. rear delts or lower back as secondary)
      const daysSinceIndirect = data.daysSinceIndirectTraining ?? data.daysSinceTraining ?? 99;
      if (daysSinceIndirect === 0) {
        data.freshnessStatus = 'recently_trained';
        data.recommendation = `${broName} assisted in compound movements today. Recovering fast without direct tissue trauma.`;
      } else if (daysSinceIndirect <= 1.5) {
        data.freshnessStatus = 'moderate';
        data.recommendation = `${broName} received indirect assistance (~1d ago). Synergist fatigue is mostly dissipated; ready for direct training.`;
      } else {
        data.freshnessStatus = 'fresh';
        data.recommendation = `Fully recovered & supercompensated (${daysSinceIndirect}d since assistance). Prime target for today's workout.`;
      }
    } else {
      // Standard direct loading for compound / main muscle groups (Chest, Lats, Quads, Hamstrings, Glutes, Delts, etc.)
      if (data.daysSinceTraining <= 0.8 && data.effectiveSets7d >= 6) {
        data.freshnessStatus = 'high_recent_exposure';
        const timeAgoStr = formatTimeSinceTraining(data.daysSinceTraining, data.lastTrainedAt, referenceDate, false);
        data.recommendation = `${broName} underwent heavy recent loading (~${timeAgoStr}). Allow full systemic recovery before high intensity.`;
      } else if (data.daysSinceTraining <= 2.2 || (data.effectiveSets7d >= 8 && data.daysSinceTraining <= 3.2)) {
        data.freshnessStatus = 'recently_trained';
        const timeAgoStr = formatTimeSinceTraining(data.daysSinceTraining, data.lastTrainedAt, referenceDate, false);
        data.recommendation = `Moderate recovery phase (~${timeAgoStr}). Light accessory work or active recovery is suitable.`;
      } else if (data.daysSinceTraining <= 4 || data.effectiveSets7d >= 4) {
        data.freshnessStatus = 'moderate';
        const timeAgoStr = formatTimeSinceTraining(data.daysSinceTraining, data.lastTrainedAt, referenceDate, false);
        data.recommendation = `Mostly recovered (~${timeAgoStr}). Primed for moderate to high volume training today.`;
      } else {
        data.freshnessStatus = 'fresh';
        const timeAgoStr = formatTimeSinceTraining(data.daysSinceTraining, data.lastTrainedAt, referenceDate, false);
        data.recommendation = `Fully recovered & supercompensated (${timeAgoStr} since stimulus). Prime target for today's training session.`;
      }
    }
  }

  return result as Record<MuscleId, MuscleExposureData>;
}

/**
 * Builds the comprehensive Training Radar insight & today's training opportunities.
 */
export function buildTrainingRadar(
  workouts: Workout[],
  exercisesMap: Record<string, Exercise>
): TrainingRadar {
  const exposures = calculateMuscleExposures(workouts, exercisesMap);
  const exposureList = Object.values(exposures);

  const highExposureMuscles = exposureList.filter(
    m => m.freshnessStatus === 'high_recent_exposure' || m.freshnessStatus === 'recently_trained'
  );

  const recoveredMuscles = exposureList.filter(
    m => m.freshnessStatus === 'fresh' && m.daysSinceTraining !== null
  );

  const neglectedMuscles = exposureList
    .filter(
      m => m.freshnessStatus === 'untrained' || (m.daysSinceTraining !== null && m.daysSinceTraining >= 6)
    )
    .sort((a, b) => {
      // Untrained always first
      if (a.freshnessStatus === 'untrained' && b.freshnessStatus !== 'untrained') return -1;
      if (b.freshnessStatus === 'untrained' && a.freshnessStatus !== 'untrained') return 1;
      // Then longest since last trained
      const daysA = a.daysSinceTraining ?? 999;
      const daysB = b.daysSinceTraining ?? 999;
      if (daysB !== daysA) return daysB - daysA;
      // Then lowest 30d volume
      return a.effectiveSets30d - b.effectiveSets30d;
    });

  // 7-day stats
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const recentWorkouts = workouts.filter(w => {
    const d = new Date(w.completedAt || w.startedAt);
    return d >= sevenDaysAgo;
  });

  const weeklyWorkoutsCount = recentWorkouts.length;
  const weeklyVolumeKg = recentWorkouts.reduce((sum, w) => sum + (w.totalVolumeKg || 0), 0);
  const weeklyTotalSets = recentWorkouts.reduce((sum, w) => sum + (w.totalSets || 0), 0);

  // Calculate push vs pull volume
  let pushSets = 0;
  let pullSets = 0;
  let legSets = 0;
  let upperSets = 0;

  for (const w of recentWorkouts) {
    for (const ex of (w.exercises || [])) {
      const def = exercisesMap[ex.exerciseId];
      if (!def) continue;
      const rawSets = Array.isArray(ex?.sets)
        ? ex.sets
        : (ex?.sets && typeof ex.sets === 'object'
          ? Object.values(ex.sets)
          : (typeof ex?.sets === 'number'
            ? Array.from({ length: ex.sets }).map(() => ({ completed: true }))
            : []));
      const count = (rawSets as any[]).filter(s => s && s.completed).length;
      if (def.movementPattern.startsWith('push')) pushSets += count;
      if (def.movementPattern.startsWith('pull')) pullSets += count;
      if (['squat', 'hinge', 'lunge'].includes(def.movementPattern)) legSets += count;
      if (['chest', 'back', 'shoulders', 'arms'].includes(def.category)) upperSets += count;
    }
  }

  const pushPullRatio = pullSets === 0 ? (pushSets > 0 ? 2 : 1) : Math.round((pushSets / pullSets) * 100) / 100;
  const upperLowerRatio = legSets === 0 ? (upperSets > 0 ? 2 : 1) : Math.round((upperSets / legSets) * 100) / 100;

  // --- CLASSIFY MUSCLE RECOVERY & UNTRAINED STATES ---
  // A muscle is "red" on the body diagram if its freshness status is 'high_recent_exposure'.
  // If an arm muscle was only indirectly involved as a synergist, it is NEVER flagged as red fatigued!
  const isRedFatigued = (mId: MuscleId): boolean => {
    const exp = exposures[mId];
    if (!exp) return false;
    if (isArmMuscle(mId) && exp.isIndirectOnly) {
      return false;
    }
    return exp.freshnessStatus === 'high_recent_exposure';
  };

  // A muscle is "untrained" if it has never been trained in the logbook (0 sets, daysSinceTraining === null)
  const isUntrained = (mId: MuscleId): boolean => {
    const exp = exposures[mId];
    if (!exp) return true;
    return exp.freshnessStatus === 'untrained' || exp.daysSinceTraining === null || exp.effectiveSets30d === 0;
  };

  const allUntrainedMuscles = ALL_MUSCLE_IDS.filter(id => isUntrained(id));

  // Define anatomical groupings
  const legMuscles: MuscleId[] = ['quadriceps', 'hamstrings', 'gluteus', 'calves', 'adductors'];
  const pullMuscles: MuscleId[] = ['latissimus_dorsi', 'rhomboids', 'posterior_deltoid', 'biceps', 'spinal_erectors'];
  const pushMuscles: MuscleId[] = ['chest_mid', 'chest_upper', 'chest_lower', 'pectoralis_major', 'anterior_deltoid', 'lateral_deltoid', 'triceps'];
  const armMuscles: MuscleId[] = ['lateral_deltoid', 'posterior_deltoid', 'anterior_deltoid', 'biceps', 'triceps', 'forearms'];
  const coreMuscles: MuscleId[] = ['rectus_abdominis', 'obliques'];

  // Check untrained status by anatomical region (filtering out any fatigued muscles)
  const untrainedLegs = legMuscles.filter(m => isUntrained(m) && !isRedFatigued(m));
  const untrainedPull = pullMuscles.filter(m => isUntrained(m) && !isRedFatigued(m));
  const untrainedPush = pushMuscles.filter(m => isUntrained(m) && !isRedFatigued(m));
  const untrainedCore = coreMuscles.filter(m => isUntrained(m) && !isRedFatigued(m));

  // Determine Today's Prime Target based on sports-science recovery and split balance
  let suggestedFocusMuscles: MuscleId[] = [];
  let suggestedTitle = 'Full Body Hypertrophy';
  let suggestedRationale = 'Balanced stimulus across prime movement patterns.';
  let estDuration = 50;

  if (allUntrainedMuscles.length > 0) {
    // RULE 1: UNTRAINED MUSCLES HAVE ABSOLUTE TOP PRIORITY
    // Prioritize major movement anchors that have 0 history
    const hasUntrainedMajorLegs = untrainedLegs.some(m => ['quadriceps', 'gluteus', 'hamstrings'].includes(m));
    const hasUntrainedMajorPull = untrainedPull.some(m => ['latissimus_dorsi', 'biceps'].includes(m));
    const hasUntrainedMajorPush = untrainedPush.some(m => ['chest_mid', 'chest_upper', 'triceps'].includes(m));

    if (hasUntrainedMajorLegs) {
      // Focus on untrained lower body + any untrained core / calves
      const targetList = Array.from(new Set([...untrainedLegs, ...untrainedCore]));
      suggestedFocusMuscles = targetList.filter(m => !isRedFatigued(m));
      suggestedTitle = 'Prime Target: Untrained Lower Body & Core';
      suggestedRationale = `You have not yet trained your lower body (${untrainedLegs.map(m => MUSCLE_CATALOG[m]?.name || m).slice(0, 3).join(', ')}). Activating these groups today establishes foundational systemic power and prevents muscular imbalances.`;
      estDuration = 55;
    } else if (hasUntrainedMajorPull) {
      // Focus on untrained upper back / pull + any untrained core
      const targetList = Array.from(new Set([...untrainedPull, ...untrainedCore]));
      suggestedFocusMuscles = targetList.filter(m => !isRedFatigued(m));
      suggestedTitle = 'Prime Target: Untrained Posterior Chain & Pull';
      suggestedRationale = `You have no logged history for upper body pulling. Targeting your Latissimus Dorsi, Upper Back, and Biceps today is essential for developing structural pulling strength and posture.`;
      estDuration = 50;
    } else if (hasUntrainedMajorPush) {
      // Focus on untrained push + any untrained core
      const targetList = Array.from(new Set([...untrainedPush, ...untrainedCore]));
      suggestedFocusMuscles = targetList.filter(m => !isRedFatigued(m));
      suggestedTitle = 'Prime Target: Untrained Upper Body Push';
      suggestedRationale = `You have no logged history for upper body pressing. Stimulating your Pectorals, Deltoids, and Triceps today will build foundational pushing strength and upper body pressing mass.`;
      estDuration = 50;
    } else {
      // Major compound pillars have been touched, but specific muscles (e.g. calves, core, forearms, rear delts, adductors) have NEVER been trained!
      const allCleanUntrained = allUntrainedMuscles.filter(m => !isRedFatigued(m));

      // Pair with the single cleanest, longest-rested compound muscle group
      const pillarOptions = [
        { name: 'Lower Body', muscles: legMuscles },
        { name: 'Upper Body Pull', muscles: pullMuscles },
        { name: 'Upper Body Push', muscles: pushMuscles }
      ];

      const scoredPillars = pillarOptions.map(p => {
        const cleanMuscles = p.muscles.filter(m => !isRedFatigued(m));
        const daysList = cleanMuscles.map(m => exposures[m]?.daysSinceTraining ?? 99);
        const minDays = daysList.length > 0 ? Math.min(...daysList) : 0;
        const avgDays = daysList.length > 0 ? daysList.reduce((a, b) => a + b, 0) / daysList.length : 0;
        const hasRed = p.muscles.some(m => isRedFatigued(m));
        return { ...p, cleanMuscles, minDays, avgDays, hasRed };
      });

      const availablePillars = scoredPillars.filter(p => !p.hasRed && p.cleanMuscles.length > 0);
      availablePillars.sort((a, b) => b.minDays - a.minDays);

      const companionPillar = availablePillars[0] || scoredPillars.sort((a, b) => b.avgDays - a.avgDays)[0];
      const companionMuscles = (companionPillar ? companionPillar.cleanMuscles : []).filter(m => !isRedFatigued(m));

      const combined = Array.from(new Set([...allCleanUntrained, ...companionMuscles]));
      suggestedFocusMuscles = combined.filter(m => !isRedFatigued(m));

      const untrainedNames = allCleanUntrained.map(m => MUSCLE_CATALOG[m]?.name || m).slice(0, 3).join(', ');
      suggestedTitle = `Prime Target: Untrained ${allCleanUntrained.length === 1 ? MUSCLE_CATALOG[allCleanUntrained[0]]?.name || 'Muscles' : 'Gaps'} & ${companionPillar?.name || 'Recovery'}`;
      suggestedRationale = `The highlighted muscles (${untrainedNames}) have 0 recorded sets in your training history. Today's session prioritizes them alongside your fully rested ${companionPillar?.name || 'movement patterns'} to eliminate structural weak points.`;
      estDuration = 45;
    }
  } else {
    // RULE 2: ALL MUSCLES HAVE BEEN TRAINED AT LEAST ONCE - ROTATE TO LONGEST RESTED
    const pillars = [
      {
        id: 'legs',
        name: 'Lower Body',
        allMuscles: ['quadriceps', 'hamstrings', 'gluteus', 'calves', 'adductors'] as MuscleId[],
        title: 'Lower Body Quad & Posterior Hypertrophy',
        duration: 55
      },
      {
        id: 'shoulders_arms',
        name: 'Shoulders & Arms',
        allMuscles: ['lateral_deltoid', 'posterior_deltoid', 'biceps', 'triceps', 'forearms'] as MuscleId[],
        title: 'Shoulders & Arms Hypertrophy (Delts & Arms Blast)',
        duration: 50
      },
      {
        id: 'pull',
        name: 'Upper Body Pull',
        allMuscles: ['latissimus_dorsi', 'rhomboids', 'posterior_deltoid', 'biceps', 'spinal_erectors'] as MuscleId[],
        title: 'Posterior Chain Pull & Rear Delts',
        duration: 50
      },
      {
        id: 'push',
        name: 'Upper Body Push',
        allMuscles: ['chest_mid', 'chest_upper', 'anterior_deltoid', 'lateral_deltoid', 'triceps'] as MuscleId[],
        title: 'Upper Body Push & Shoulder Width',
        duration: 50
      }
    ];

    const pillarEvaluations = pillars.map(p => {
      let minDays: number = 999;
      let hasRed = false;

      for (const mId of p.allMuscles) {
        if (isRedFatigued(mId)) {
          hasRed = true;
        }
        const exp = exposures[mId];
        // For arm muscles, direct training is what determines direct fatigue recovery
        const days = (isArmMuscle(mId) && exp?.isIndirectOnly)
          ? (exp?.daysSinceDirectTraining ?? 999)
          : (exp?.daysSinceTraining ?? 999);
        if (days < minDays) minDays = days;
      }

      return {
        pillar: p,
        hasRed,
        minDays,
        cleanMuscles: p.allMuscles.filter(m => !isRedFatigued(m))
      };
    });

    // Exclude any pillar that has red/fatigued muscles or was trained in the last 48 hours
    const fullyRecovered = pillarEvaluations.filter(e => !e.hasRed && e.minDays >= 2 && e.cleanMuscles.length > 0);

    if (fullyRecovered.length > 0) {
      fullyRecovered.sort((a, b) => b.minDays - a.minDays);
      const selected = fullyRecovered[0];
      const daysText = selected.minDays >= 999
        ? 'never'
        : selected.minDays === 0
        ? formatTimeSinceTraining(0, null, new Date(), false)
        : selected.minDays === 1
        ? 'yesterday'
        : `${selected.minDays} days ago`;

      suggestedFocusMuscles = selected.cleanMuscles;
      suggestedTitle = selected.pillar.title;
      suggestedRationale = `${selected.pillar.name} was last trained ${daysText} and is fully recovered. Prime opportunity for progressive overload while your recently trained muscle groups supercompensate.`;
      estDuration = selected.pillar.duration;
    } else {
      // All 3 compound pillars have recent training fatigue. Look for non-fatigued secondary muscles (e.g. core, calves, arms)
      const nonFatiguedMuscles = ALL_MUSCLE_IDS.filter(m => !isRedFatigued(m));
      if (nonFatiguedMuscles.length > 0) {
        suggestedFocusMuscles = nonFatiguedMuscles.slice(0, 5);
        suggestedTitle = 'Active Recovery & Core Stabilization';
        suggestedRationale = 'Your major compound pressing, pulling, and leg drivers are actively repairing from high recent stimulus. Today focus on core stability, mobility, and active recovery.';
        estDuration = 35;
      } else {
        suggestedFocusMuscles = [];
        suggestedTitle = 'Systemic Rest & Recovery Day';
        suggestedRationale = 'High systemic fatigue detected across all kinetic chains. Complete rest is recommended today to facilitate central nervous system recovery and muscle protein synthesis.';
        estDuration = 0;
      }
    }
  }

  // HARD INVARIANT SANITIZATION: ABSOLUTELY ZERO RED MUSCLES ALLOWED IN PRIME TARGET
  suggestedFocusMuscles = suggestedFocusMuscles.filter(mId => !isRedFatigued(mId));

  // --- STREAK & CONSISTENCY CALCULATION WITH REST DAY FREEZE ---
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Set of all distinct training dates formatted YYYY-MM-DD
  const trainedDatesSet = new Set<string>();
  for (const w of workouts) {
    const raw = w.completedAt || w.startedAt;
    if (!raw) continue;
    const d = new Date(raw);
    if (isNaN(d.getTime())) continue;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    trainedDatesSet.add(`${y}-${m}-${day}`);
  }

  const getDayAtOffset = (offsetDays: number): { date: Date; dateStr: string } => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return { date: d, dateStr: `${y}-${m}-${day}` };
  };

  const todayStr = getDayAtOffset(0).dateStr;
  const workedOutToday = trainedDatesSet.has(todayStr);

  let streak = 0;
  let isFrozen = false;
  let freezeReason = '';
  let restDaysInStreak = 0;
  const frozenRestDateStrs = new Set<string>();

  if (trainedDatesSet.size > 0) {
    let startOffset = 999;

    if (workedOutToday) {
      streak = 1;
      startOffset = 1; // Check yesterday backwards
    } else {
      const yesterdayStr = getDayAtOffset(1).dateStr;
      const dayBeforeYesterdayStr = getDayAtOffset(2).dateStr;

      if (trainedDatesSet.has(yesterdayStr)) {
        // User worked out yesterday; streak is active from yesterday
        streak = 1;
        startOffset = 2; // Yesterday was counted, check 2 days ago backwards
      } else if (trainedDatesSet.has(dayBeforeYesterdayStr)) {
        // Missed yesterday, but worked out 2 days ago!
        // Allow user to miss one day as a rest day freeze.
        // The streak doesn't increase, but doesn't go away either.
        streak = 1;
        isFrozen = true;
        freezeReason = 'Streak protected by Rest Day Freeze. Log today to extend your streak!';
        restDaysInStreak = 1;
        frozenRestDateStrs.add(yesterdayStr);
        startOffset = 3; // Day before yesterday was counted, check 3 days ago backwards
      } else {
        // Both yesterday and 2 days ago were missed -> streak broke
        streak = 0;
      }
    }

    if (startOffset < 365) {
      let currOffset = startOffset;
      while (currOffset < 365) {
        const currDayStr = getDayAtOffset(currOffset).dateStr;
        if (trainedDatesSet.has(currDayStr)) {
          streak++;
          currOffset++;
        } else {
          // Check if previous day was trained (allowing 1 rest day freeze)
          const prevDayStr = getDayAtOffset(currOffset + 1).dateStr;
          if (trainedDatesSet.has(prevDayStr)) {
            restDaysInStreak++;
            frozenRestDateStrs.add(currDayStr);
            streak++; // Day before was trained
            currOffset += 2;
          } else {
            // Two consecutive missed days: streak chain ends
            break;
          }
        }
      }
    }
  }

  // Compute 7-day current week breakdown (Mon to Sun)
  const currentDayOfWeek = today.getDay(); // 0 = Sun, 1 = Mon ...
  const distanceToMonday = (currentDayOfWeek + 6) % 7;
  const mondayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - distanceToMonday);

  const dayLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const daysThisWeek = dayLabels.map((dayName, idx) => {
    const d = new Date(mondayDate.getFullYear(), mondayDate.getMonth(), mondayDate.getDate() + idx);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dStr = `${y}-${m}-${day}`;
    const isToday = dStr === todayStr;
    const trained = trainedDatesSet.has(dStr);
    const isRestDayFreeze = !trained && frozenRestDateStrs.has(dStr);

    return {
      dayName,
      dateStr: dStr,
      trained,
      isToday,
      isRestDayFreeze
    };
  });

  // Milestones: 3, 5, 7, 10, 14, 21, 30, 60, 90
  const milestones = [3, 5, 7, 10, 14, 21, 30, 60, 90];
  const nextMilestone = milestones.find(m => m > streak) || (streak + 5);
  const daysToMilestone = Math.max(1, nextMilestone - streak);

  let streakMessage = '';
  if (workedOutToday) {
    streakMessage = streak > 1
      ? `🔥 ${streak}-Day Streak Locked In! Rest day freeze ready if needed tomorrow.`
      : `🔥 1-Day Streak Ignited! First session complete. Rest day freeze protects your momentum!`;
  } else if (isFrozen) {
    streakMessage = `❄️ ${streak}-Day Streak Frozen (Rest Day)! Your streak is protected. Log today to extend it to ${streak + 1} days!`;
  } else if (streak > 0) {
    streakMessage = `⚡ ${streak}-Day Streak Active! Log today's session to extend your streak to ${streak + 1} days (or take a rest day freeze)!`;
  } else {
    streakMessage = `🎯 Start your consistency streak today! Rest days won't break your momentum.`;
  }

  return {
    summary: `Training Radar detected ${highExposureMuscles.length} fatigued muscle groups and ${recoveredMuscles.length + neglectedMuscles.length} fresh opportunities.`,
    suggestedFocusToday: {
      muscles: suggestedFocusMuscles,
      title: suggestedTitle,
      rationale: suggestedRationale,
      estimatedDurationMinutes: estDuration
    },
    highExposureMuscles,
    recoveredMuscles,
    neglectedMuscles,
    pushPullRatio,
    upperLowerRatio,
    weeklyWorkoutsCount,
    weeklyVolumeKg,
    weeklyTotalSets,
    streakDays: streak,
    streakState: {
      currentStreak: streak,
      workedOutToday,
      isFrozen,
      freezeReason,
      restDaysInStreak,
      streakMessage,
      daysThisWeek,
      nextMilestone,
      daysToMilestone
    }
  };
}

/**
 * Barbell Plate Calculator
 * Calculates weight breakdown per side for standard 20kg (45lb) olympic barbell.
 */
export function calculateBarbellPlates(
  targetWeight: number,
  unit: 'kg' | 'lbs' = 'kg',
  barWeight: number = unit === 'kg' ? 20 : 45
): {
  platesPerSide: Array<{ weight: number; count: number }>;
  actualWeight: number;
  remainder: number;
} {
  const availablePlates =
    unit === 'kg' ? [25, 20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5];

  if (targetWeight <= barWeight) {
    return { platesPerSide: [], actualWeight: barWeight, remainder: 0 };
  }

  let weightNeededPerSide = (targetWeight - barWeight) / 2;
  const platesPerSide: Array<{ weight: number; count: number }> = [];

  for (const plate of availablePlates) {
    if (weightNeededPerSide >= plate) {
      const count = Math.floor(weightNeededPerSide / plate);
      platesPerSide.push({ weight: plate, count });
      weightNeededPerSide -= count * plate;
    }
  }

  const calculatedSide = platesPerSide.reduce((sum, p) => sum + p.weight * p.count, 0);
  const actualWeight = barWeight + calculatedSide * 2;
  const remainder = Math.round((targetWeight - actualWeight) * 10) / 10;

  return { platesPerSide, actualWeight, remainder };
}

/**
 * Color mapping for muscle freshness states
 */
export const FRESHNESS_COLORS: Record<
  MuscleFreshnessState,
  { fill: string; stroke: string; label: string; textClass: string; badgeClass: string }
> = {
  high_recent_exposure: {
    fill: '#ef4444', // Red / Crimson
    stroke: '#b91c1c',
    label: 'High Recent Exposure',
    textClass: 'text-rose-600 dark:text-rose-400',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
  },
  recently_trained: {
    fill: '#f97316', // Orange
    stroke: '#f97316',
    label: 'Recently Trained',
    textClass: 'text-orange-600 dark:text-orange-400',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800'
  },
  moderate: {
    fill: '#eab308', // Yellow / Gold
    stroke: '#a16207',
    label: 'Moderate Recovery',
    textClass: 'text-yellow-600 dark:text-yellow-400',
    badgeClass: 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/40 dark:text-yellow-300 dark:border-yellow-800'
  },
  fresh: {
    fill: '#10b981', // Emerald / Cyan
    stroke: '#047857',
    label: 'Fresh / Ready',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
  },
  untrained: {
    fill: '#94a3b8', // Slate Gray
    stroke: '#64748b',
    label: 'No Recent Training',
    textClass: 'text-slate-500 dark:text-slate-400',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
  }
};

/**
 * Standard recovery percentage calculated from muscle freshness state
 */
export function getRecoveryPercentage(data?: MuscleExposureData | null): number {
  if (!data) return 100;
  if (data.freshnessStatus === 'fresh' || data.freshnessStatus === 'untrained') return 100;
  if (data.freshnessStatus === 'moderate') return 70;
  if (data.freshnessStatus === 'recently_trained') return 40;
  if (data.freshnessStatus === 'high_recent_exposure') return 20;
  return 100;
}

/**
 * Resolve effective muscle data for diagrams and inspector cards
 * Ensures back complex (lats & spinal erectors) stay synchronized
 */
export function getEffectiveMuscleData(
  id: MuscleId,
  musclesData: Record<MuscleId, MuscleExposureData>
): MuscleExposureData | undefined {
  return musclesData[id];
}

/**
 * Instant local workout session synthesizer based on current anatomical radar and recovery state.
 * Guarantees zero latency and instantaneous 1-tap launching for "Start Today's Focus".
 */
export function generateRecommendedWorkoutSession(radar: TrainingRadar): AIWorkoutPlan {
  const targetFocus = radar.suggestedFocusToday.title;
  const f = targetFocus.toLowerCase();
  let exercises: any[] = [];
  const duration = radar.suggestedFocusToday.estimatedDurationMinutes || 50;

  if (f.includes('lower') || f.includes('quad') || f.includes('leg') || f.includes('squat') || f.includes('hamstring') || f.includes('glute')) {
    exercises = [
      {
        exerciseId: 'barbell_back_squat',
        exerciseName: 'Barbell Back Squat',
        sets: 4,
        repMin: 5,
        repMax: 6,
        rir: 2,
        restSeconds: 180,
        coachingNote: 'Solid intra-abdominal brace; hit parallel depth with knees tracking over mid-foot.'
      },
      {
        exerciseId: 'romanian_deadlift',
        exerciseName: 'Romanian Deadlift (RDL)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Pure hip hinge; maximize hamstring stretch with a neutral spine.'
      },
      {
        exerciseId: 'leg_extension',
        exerciseName: 'Seated Leg Extension',
        sets: 3,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 90,
        coachingNote: 'Hold peak contraction 1s at top to maximize rectus femoris stress.'
      },
      {
        exerciseId: 'standing_calf_raise',
        exerciseName: 'Standing Calf Raise',
        sets: 4,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 60,
        coachingNote: '2-second deep eccentric stretch at the bottom of every rep.'
      }
    ];
  } else if (f.includes('arm') || f.includes('bicep')) {
    exercises = [
      {
        exerciseId: 'standing_dumbbell_bicep_curl',
        exerciseName: 'Standing Dumbbell Bicep Curl',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 1,
        restSeconds: 90,
        coachingNote: 'Supinate wrists at the apex and squeeze bicep peaks with strict form.'
      },
      {
        exerciseId: 'cable_bicep_curl',
        exerciseName: 'Cable Bicep Curl (Standing)',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 75,
        coachingNote: 'Continuous cable tension from full bottom stretch to peak contraction.'
      },
      {
        exerciseId: 'incline_dumbbell_curl',
        exerciseName: 'Incline Dumbbell Curl',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 90,
        coachingNote: 'Deep eccentric stretch on the long head of the bicep.'
      },
      {
        exerciseId: 'triceps_rope_pushdown',
        exerciseName: 'Cable Triceps Pushdown',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 90,
        coachingNote: 'Lock out triceps with upper arms pinned securely against torso.'
      }
    ];
  } else if (f.includes('pull') || f.includes('rear delt') || f.includes('back') || f.includes('lat')) {
    exercises = [
      {
        exerciseId: 'seated_cable_row_narrow',
        exerciseName: 'Seated Cable Row (Narrow Grip)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'V-bar grip pulled tight to the belly button for deep lat engagement.'
      },
      {
        exerciseId: 'seated_cable_row_wide',
        exerciseName: 'Seated Cable Row (Wide Grip)',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 2,
        restSeconds: 90,
        coachingNote: 'Wide bar pulled to lower chest with flared elbows for upper back and rear delts.'
      },
      {
        exerciseId: 'lat_pulldown',
        exerciseName: 'Lat Pulldown (Wide/Neutral Grip)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Drive elbows down into your back pockets with a 1s controlled pause at sternum.'
      },
      {
        exerciseId: 'standing_dumbbell_bicep_curl',
        exerciseName: 'Standing Dumbbell Bicep Curl',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 1,
        restSeconds: 90,
        coachingNote: 'Strict form with full elbow extension and supination.'
      },
      {
        exerciseId: 'cable_bicep_curl',
        exerciseName: 'Cable Bicep Curl (Standing)',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 75,
        coachingNote: 'Smooth continuous cable resistance throughout entire curl arc.'
      }
    ];
  } else if (f.includes('push') || f.includes('chest') || f.includes('shoulder')) {
    exercises = [
      {
        exerciseId: 'barbell_bench_press',
        exerciseName: 'Barbell Bench Press (Flat)',
        sets: 3,
        repMin: 6,
        repMax: 8,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Retract and depress scapulae; smooth touch on mid-lower sternum.'
      },
      {
        exerciseId: 'incline_dumbbell_press',
        exerciseName: 'Incline Dumbbell Bench Press',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Focus on upper clavicular stretch at the bottom of each rep.'
      },
      {
        exerciseId: 'dumbbell_lateral_raise',
        exerciseName: 'Dumbbell Lateral Raise',
        sets: 4,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 75,
        coachingNote: 'Lead with elbows in the scapular plane with controlled negative.'
      },
      {
        exerciseId: 'triceps_rope_pushdown',
        exerciseName: 'Cable Triceps Pushdown',
        sets: 3,
        repMin: 10,
        repMax: 12,
        rir: 1,
        restSeconds: 90,
        coachingNote: 'Push down through full elbow extension with upper arms pinned at sides; works with any handle.'
      }
    ];
  } else {
    // Balanced Compound Full Body
    exercises = [
      {
        exerciseId: 'barbell_back_squat',
        exerciseName: 'Barbell Back Squat',
        sets: 3,
        repMin: 6,
        repMax: 8,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Solid brace, descend under control.'
      },
      {
        exerciseId: 'barbell_bench_press',
        exerciseName: 'Barbell Bench Press (Flat)',
        sets: 3,
        repMin: 6,
        repMax: 8,
        rir: 2,
        restSeconds: 150,
        coachingNote: 'Smooth descent to sternum, explosive press.'
      },
      {
        exerciseId: 'lat_pulldown',
        exerciseName: 'Lat Pulldown (Wide/Neutral Grip)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Drive elbows down into torso.'
      },
      {
        exerciseId: 'romanian_deadlift',
        exerciseName: 'Romanian Deadlift (RDL)',
        sets: 3,
        repMin: 8,
        repMax: 10,
        rir: 2,
        restSeconds: 120,
        coachingNote: 'Pure hip hinge with flat back.'
      }
    ];
  }

  // If focus includes core muscles and not yet in exercises, append a dedicated core finisher
  if (radar.suggestedFocusToday.muscles.some(m => m === 'rectus_abdominis' || m === 'obliques')) {
    if (!exercises.some(e => e.exerciseId === 'hanging_leg_raise' || e.exerciseId === 'cable_woodchop')) {
      exercises.push({
        exerciseId: 'hanging_leg_raise',
        exerciseName: 'Hanging Leg Raise',
        sets: 3,
        repMin: 10,
        repMax: 15,
        rir: 1,
        restSeconds: 60,
        coachingNote: 'Posteric pelvic tilt at the top; controlled 2-second negative without swinging.'
      });
    }
  }

  // If focus includes calves and not yet in exercises, append calf raises
  if (radar.suggestedFocusToday.muscles.some(m => m === 'calves')) {
    if (!exercises.some(e => e.exerciseId === 'standing_calf_raise' || e.exerciseId === 'seated_calf_raise')) {
      exercises.push({
        exerciseId: 'standing_calf_raise',
        exerciseName: 'Standing Calf Raise',
        sets: 3,
        repMin: 12,
        repMax: 15,
        rir: 1,
        restSeconds: 60,
        coachingNote: '2-second deep eccentric stretch at the bottom of every rep.'
      });
    }
  }

  return {
    name: targetFocus,
    targetFocus: targetFocus,
    durationMinutes: duration,
    rationale: radar.suggestedFocusToday.rationale,
    warmupTip: '5 min dynamic mobility + 2 progressive warmup sets before first working movement.',
    exercises
  };
}

export interface CoachInsightData {
  category: 'recovery' | 'overload' | 'readiness' | 'volume_balance' | 'momentum' | 'celebration' | 'checkin';
  badge: string;
  badgeType: 'emerald' | 'blue' | 'amber' | 'purple';
  title: string;
  summary: string;
  actionItem: string;
  statsPills: { label: string; value: string }[];
}

export function calculateAthleteAge(birthday?: string): number | null {
  if (!birthday) return null;
  const b = new Date(birthday);
  if (isNaN(b.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) {
    age--;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function isAthleteBirthdayToday(birthday?: string): boolean {
  if (!birthday) return false;
  const b = new Date(birthday);
  if (isNaN(b.getTime())) return false;
  const now = new Date();
  return b.getDate() === now.getDate() && b.getMonth() === now.getMonth();
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pickVariant<T>(options: T[], seedStr: string): T {
  if (options.length === 0) throw new Error('pickVariant requires non-empty array');
  return options[hashSeed(seedStr) % options.length];
}

function formatGoalName(goal?: UserProfile['primaryGoal']): string {
  switch (goal) {
    case 'strength':
      return 'Strength';
    case 'endurance':
      return 'Endurance';
    case 'recomposition':
      return 'Recomposition';
    case 'general_fitness':
      return 'General Fitness';
    case 'hypertrophy':
    default:
      return 'Hypertrophy';
  }
}

function estimateSet1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round((weightKg * (36 / (37 - Math.min(35, reps)))) * 10) / 10;
}

/**
 * Generates a deeply personalized, non-repetitive AI Coach insight tailored to the athlete's
 * actual session history, PR deltas, PR streaks, goal, age, and recovery curve across every state.
 */
export function generateCoachInsight(
  radar: TrainingRadar,
  musclesData: Record<MuscleId, MuscleExposureData>,
  workouts: Workout[] = [],
  personalRecords: PersonalRecord[] = [],
  userProfile?: UserProfile
): CoachInsightData {
  const sortedWorkouts = [...workouts]
    .filter(w => w.completedAt || w.startedAt)
    .sort((a, b) => new Date(b.completedAt || b.startedAt).getTime() - new Date(a.completedAt || a.startedAt).getTime());

  const lastWorkout = sortedWorkouts[0];
  const now = new Date();
  const athleteName = userProfile?.name?.trim() || 'Athlete';
  const firstName = athleteName.split(' ')[0];
  const athleteAge = calculateAthleteAge(userProfile?.birthday);
  const isBirthday = isAthleteBirthdayToday(userProfile?.birthday);
  const unit = userProfile?.preferredUnit || userProfile?.weightUnit || 'kg';
  const goal = userProfile?.primaryGoal || 'hypertrophy';
  const goalName = formatGoalName(goal);
  const experience = userProfile?.experienceLevel || 'intermediate';
  const weeklyTarget = userProfile?.trainingDaysPerWeek || 4;
  const weeklyCount = radar.weeklyWorkoutsCount || 0;
  const streakDays = radar.streakDays || 0;
  const dayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

  // 0. If no workouts logged yet (tailored to goal, schedule & age)
  if (!lastWorkout) {
    const goalCue =
      goal === 'strength'
        ? 'heavy compound progression and neural readiness'
        : goal === 'endurance'
        ? 'work capacity and high-rep muscular stamina'
        : goal === 'recomposition'
        ? 'high-tension stimulus paired with steady weekly volume'
        : 'mechanical tension and optimal weekly set volume';

    return {
      category: 'readiness',
      badge: `${goalName} Onboarding`,
      badgeType: 'emerald',
      title: `Ready for Day One, ${firstName}`,
      summary: `Your ${weeklyTarget}-day/week ${goalName.toLowerCase()} profile is calibrated${athleteAge ? ` for age-${athleteAge} recovery kinetics` : ''}. Log your first session so I can start tracking ${goalCue} and personal records.`,
      actionItem: `Open with ${radar.suggestedFocusToday.title} (~${radar.suggestedFocusToday.estimatedDurationMinutes}m) to establish your baseline numbers.`,
      statsPills: [
        { label: 'Goal', value: goalName },
        { label: 'Schedule', value: `${weeklyTarget}d / week` },
        { label: 'First Focus', value: radar.suggestedFocusToday.title.split(' ')[0] }
      ]
    };
  }

  // Lifetime & trailing metrics for richer personalization
  const totalTonnageKg = sortedWorkouts.reduce((sum, w) => sum + (Number(w.totalVolumeKg) || 0), 0);
  const priorWorkouts = sortedWorkouts.slice(1, 7);
  const avgPriorVolumeKg =
    priorWorkouts.length > 0
      ? Math.round(priorWorkouts.reduce((sum, w) => sum + (Number(w.totalVolumeKg) || 0), 0) / priorWorkouts.length)
      : 0;

  // 1. HIGHEST PRIORITY: Birthday Celebration (personalized with training milestones)
  if (isBirthday) {
    const topPR = [...personalRecords].sort((a, b) => (b.estimated1RMKg || 0) - (a.estimated1RMKg || 0))[0];
    const tonnageDisplay =
      totalTonnageKg >= 1000
        ? `${(totalTonnageKg / 1000).toFixed(1)}t`
        : `${totalTonnageKg.toLocaleString()} ${unit}`;

    const birthdayTitles = [
      `Happy Birthday, ${firstName}! 🎂`,
      `Birthday Gains Mode, ${firstName} 🎉`,
      `Another Year Stronger, ${firstName}! 🎈`
    ];
    const birthdaySummaries = [
      `${sortedWorkouts.length} logged sessions and ${tonnageDisplay} moved to date—your consistency speaks for itself${topPR ? `, topped by your ${topPR.maxWeightKg} ${unit} ${topPR.exerciseName}` : ''}. Enjoy today however you like!`,
      `Wishing you a massive birthday, ${firstName}! You've built a ${sortedWorkouts.length}-workout foundation${streakDays > 0 ? ` and a live ${streakDays}-day streak` : ''}. Hit some fun lifts or celebrate completely guilt-free.`
    ];

    return {
      category: 'celebration',
      badge: 'Happy Birthday! 🎂',
      badgeType: 'purple',
      title: pickVariant(birthdayTitles, `bday-${now.getFullYear()}-${firstName}`),
      summary: pickVariant(birthdaySummaries, `bday-sum-${sortedWorkouts.length}`),
      actionItem: `Zero pressure today—if you train, pick your favorite movement (${topPR ? topPR.exerciseName : radar.suggestedFocusToday.title}) and keep it fun.`,
      statsPills: [
        { label: 'Workouts', value: `${sortedWorkouts.length} logged` },
        { label: 'Lifetime Load', value: tonnageDisplay },
        { label: 'Milestone', value: athleteAge ? `Age ${athleteAge}` : 'Birthday' }
      ]
    };
  }

  const lastDate = new Date(lastWorkout.completedAt || lastWorkout.startedAt);
  const diffMs = Math.max(0, now.getTime() - lastDate.getTime());
  const hoursAgo = Math.max(1, Math.round(diffMs / (1000 * 60 * 60)));
  const daysAgo = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const timeSinceString =
    daysAgo === 0
      ? hoursAgo === 1
        ? '1 hour ago'
        : `${hoursAgo} hours ago`
      : daysAgo === 1
      ? 'yesterday'
      : `${daysAgo} days ago`;

  const fatiguedNames = radar.highExposureMuscles.slice(0, 3).map(m => getMuscleBroName(m.muscleId));
  const recoveredNames = radar.recoveredMuscles.slice(0, 3).map(m => getMuscleBroName(m.muscleId));
  const neglectedNames = radar.neglectedMuscles.slice(0, 2).map(m => getMuscleBroName(m.muscleId));
  const lastVolKg = Math.round(Number(lastWorkout.totalVolumeKg) || 0);
  const lastDurationMin = Math.max(1, Math.round((lastWorkout.durationSeconds || 0) / 60));
  const lastSets = lastWorkout.totalSets || (lastWorkout.exercises || []).reduce((acc, ex) => acc + (ex.sets?.filter(s => s.completed)?.length || 0), 0);

  const volDiffPct =
    avgPriorVolumeKg > 0 && lastVolKg > 0
      ? Math.round(((lastVolKg - avgPriorVolumeKg) / avgPriorVolumeKg) * 100)
      : null;

  // Helper: check whether a workout had any PR
  const workoutHasPR = (w: Workout): boolean => {
    if (personalRecords.some(p => p.workoutId === w.id)) return true;
    return (w.exercises || []).some(ex => (ex.sets || []).some(s => s && s.completed && s.isPR));
  };

  // Count consecutive recent workouts with a PR
  let prStreakWorkouts = 0;
  for (const w of sortedWorkouts) {
    if (workoutHasPR(w)) prStreakWorkouts++;
    else break;
  }

  // 2. CHECK FOR RECENT PR SMASH (Personalized by PR count, previous-best delta, PR streak, & goal)
  interface EnrichedPR {
    exerciseId: string;
    exerciseName: string;
    weightKg: number;
    reps: number;
    e1rm: number;
    prevBestWeightKg: number | null;
    prevBestRepsAtSameOrHigher: number | null;
    prevBest1RM: number | null;
  }

  const prMap = new Map<string, EnrichedPR>();

  const findPreviousBest = (exerciseId: string, exerciseName: string) => {
    let prevWeight = 0;
    let prev1RM = 0;
    let prevRepsAtSame = 0;
    for (let i = 1; i < sortedWorkouts.length; i++) {
      const w = sortedWorkouts[i];
      for (const ex of w.exercises || []) {
        if (ex.exerciseId !== exerciseId && ex.exerciseName !== exerciseName) continue;
        for (const s of ex.sets || []) {
          if (!s || !s.completed || s.type === 'warmup') continue;
          const wt = Number(s.weightKg) || 0;
          const rp = Number(s.reps) || 0;
          if (wt > prevWeight) prevWeight = wt;
          if (rp > prevRepsAtSame && wt > 0) prevRepsAtSame = rp;
          const est = estimateSet1RM(wt, rp);
          if (est > prev1RM) prev1RM = est;
        }
      }
    }
    return {
      prevWeight: prevWeight > 0 ? prevWeight : null,
      prev1RM: prev1RM > 0 ? prev1RM : null,
      prevReps: prevRepsAtSame > 0 ? prevRepsAtSame : null
    };
  };

  for (const pr of personalRecords) {
    if (pr.workoutId === lastWorkout.id) {
      const prev = findPreviousBest(pr.exerciseId, pr.exerciseName);
      const e1rm = pr.estimated1RMKg || estimateSet1RM(pr.maxWeightKg, pr.maxReps);
      prMap.set(pr.exerciseId || pr.exerciseName, {
        exerciseId: pr.exerciseId,
        exerciseName: pr.exerciseName,
        weightKg: pr.maxWeightKg,
        reps: pr.maxReps,
        e1rm,
        prevBestWeightKg: prev.prevWeight,
        prevBestRepsAtSameOrHigher: prev.prevReps,
        prevBest1RM: prev.prev1RM
      });
    }
  }

  if (prMap.size === 0 && Array.isArray(lastWorkout.exercises)) {
    for (const ex of lastWorkout.exercises) {
      const prSets = (ex.sets || []).filter(s => s && s.completed && s.isPR);
      if (prSets.length === 0) continue;
      const bestSet = prSets.reduce((best, s) => {
        const curE1 = estimateSet1RM(Number(s.weightKg) || 0, Number(s.reps) || 0);
        const bestE1 = estimateSet1RM(Number(best.weightKg) || 0, Number(best.reps) || 0);
        return curE1 >= bestE1 ? s : best;
      }, prSets[0]);
      const wt = Number(bestSet.weightKg) || 0;
      const rp = Number(bestSet.reps) || 0;
      const prev = findPreviousBest(ex.exerciseId, ex.exerciseName);
      prMap.set(ex.exerciseId || ex.exerciseName, {
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        weightKg: wt,
        reps: rp,
        e1rm: estimateSet1RM(wt, rp),
        prevBestWeightKg: prev.prevWeight,
        prevBestRepsAtSameOrHigher: prev.prevReps,
        prevBest1RM: prev.prev1RM
      });
    }
  }

  const workoutPRs = Array.from(prMap.values()).sort((a, b) => b.e1rm - a.e1rm);

  if (workoutPRs.length > 0 && daysAgo <= 2) {
    const topPR = workoutPRs[0];
    const secondPR = workoutPRs[1];
    const weightLabel = topPR.weightKg > 0 ? `${topPR.weightKg} ${unit}` : 'Bodyweight';
    const prSeed = `pr-${lastWorkout.id}-${sortedWorkouts.length}-${workoutPRs.map(p => p.exerciseId).join(',')}`;

    const weightJump =
      topPR.prevBestWeightKg !== null && topPR.weightKg > topPR.prevBestWeightKg
        ? Math.round((topPR.weightKg - topPR.prevBestWeightKg) * 10) / 10
        : null;
    const e1rmJump =
      topPR.prevBest1RM !== null && topPR.e1rm > topPR.prevBest1RM
        ? Math.round((topPR.e1rm - topPR.prevBest1RM) * 10) / 10
        : null;

    const deltaClause = weightJump
      ? ` (+${weightJump} ${unit} heavier than your previous ${topPR.prevBestWeightKg} ${unit} best)`
      : e1rmJump
      ? `, pushing your est. 1RM up +${e1rmJump} ${unit} to ${topPR.e1rm} ${unit}`
      : '';

    const recoveryGoalCue =
      goal === 'strength'
        ? `Keep CNS fatigue low tomorrow so heavy neural output stays sharp for your next ${weeklyTarget}d/wk block.`
        : goal === 'hypertrophy'
        ? `Prioritize 7–9h sleep and protein tonight—mechanical tension only turns into tissue when you recover.`
        : `Lock in hydration and steady protein today to bank the adaptation from ${lastWorkout.name || 'that session'}.`;

    const nextTargetMuscle = recoveredNames.length > 0 ? recoveredNames.slice(0, 2).join(' & ') : radar.suggestedFocusToday.title;

    // Build tailored, non-repeating variants depending on what actually happened
    const candidates: CoachInsightData[] = [];

    // Variant A: Multi-PR sweep if 2+ PRs hit in one workout
    if (workoutPRs.length >= 2 && secondPR) {
      candidates.push({
        category: 'overload',
        badge: `${workoutPRs.length}x PR Session`,
        badgeType: 'emerald',
        title: `${firstName}, ${workoutPRs.length} New Records in ${lastWorkout.name || 'One Session'}`,
        summary: `You swept ${topPR.exerciseName} (${weightLabel} × ${topPR.reps}) and ${secondPR.exerciseName} (${secondPR.weightKg > 0 ? `${secondPR.weightKg} ${unit}` : 'BW'} × ${secondPR.reps}) ${timeSinceString}${lastVolKg > 0 ? ` across ${lastVolKg.toLocaleString()} ${unit} total volume` : ''}.`,
        actionItem: `With ${workoutPRs.length} peak efforts logged, rotate fresh focus onto ${nextTargetMuscle} next.`,
        statsPills: [
          { label: 'Top PR', value: `${topPR.exerciseName.split(' ')[0]} ${weightLabel}` },
          { label: 'PRs Hit', value: `${workoutPRs.length} lifts` },
          { label: 'Est. 1RM', value: topPR.e1rm > 0 ? `${topPR.e1rm} ${unit}` : `${topPR.reps} reps` }
        ]
      });
    }

    // Variant B: Consecutive PR Streak across workouts (explicitly prevents "PR every workout" repetition!)
    if (prStreakWorkouts >= 2) {
      candidates.push({
        category: 'overload',
        badge: `${prStreakWorkouts}-Session PR Run`,
        badgeType: 'emerald',
        title: `${prStreakWorkouts} Straight Workouts With a PR`,
        summary: `${topPR.exerciseName} hit ${weightLabel} × ${topPR.reps} ${timeSinceString}${deltaClause}. That makes ${prStreakWorkouts} consecutive sessions setting a benchmark without stalling.`,
        actionItem:
          prStreakWorkouts >= 4
            ? `Momentum is high, ${firstName}—keep rep quality strict on ${topPR.exerciseName} and don't skip warm-up ramps next week.`
            : `${recoveryGoalCue}`,
        statsPills: [
          { label: 'PR Streak', value: `${prStreakWorkouts} sessions` },
          { label: 'Peak Lift', value: `${weightLabel} × ${topPR.reps}` },
          { label: 'Weekly Pace', value: `${weeklyCount}/${weeklyTarget} logged` }
        ]
      });
    }

    // Variant C: Specific weight / est. 1RM jump comparison
    if (weightJump || e1rmJump) {
      candidates.push({
        category: 'overload',
        badge: weightJump ? `+${weightJump} ${unit} PR` : `+${e1rmJump} ${unit} e1RM`,
        badgeType: 'emerald',
        title: `${topPR.exerciseName} Climbed to ${weightLabel} × ${topPR.reps}`,
        summary: `Your ${lastWorkout.name || 'last session'} (${timeSinceString}) broke past your prior ${topPR.exerciseName} ceiling${deltaClause}${volDiffPct !== null && volDiffPct >= 5 ? `, with overall session tonnage ${volDiffPct}% above your recent average` : ''}.`,
        actionItem: `Next time you program ${topPR.exerciseName}, aim to consolidate ${weightLabel} for +1 clean rep before bumping weight again.`,
        statsPills: [
          { label: 'New Best', value: `${weightLabel} × ${topPR.reps}` },
          { label: 'Gain', value: weightJump ? `+${weightJump} ${unit}` : `+${e1rmJump} ${unit} 1RM` },
          { label: 'Est. 1RM', value: topPR.e1rm > 0 ? `${topPR.e1rm} ${unit}` : 'BW Peak' }
        ]
      });
    }

    // Variant D: Rep-range / volume density PR angle
    candidates.push({
      category: 'overload',
      badge: topPR.reps >= 10 ? 'High-Rep PR' : 'Strength Benchmark',
      badgeType: 'emerald',
      title: `${topPR.exerciseName}: ${weightLabel} × ${topPR.reps} Locked In`,
      summary: `Strong ${goalName.toLowerCase()} execution ${timeSinceString}—${topPR.reps} quality reps at ${weightLabel} across ${lastSets} total working sets${streakDays > 1 ? ` while keeping your ${streakDays}-day streak alive` : ''}.`,
      actionItem: `${recoveredNames.length > 0 ? `${nextTargetMuscle} are fresh next` : recoveryGoalCue}`,
      statsPills: [
        { label: 'PR Set', value: `${weightLabel} × ${topPR.reps}` },
        { label: 'Session Vol', value: `${lastVolKg.toLocaleString()} ${unit}` },
        { label: 'Est. 1RM', value: topPR.e1rm > 0 ? `${topPR.e1rm} ${unit}` : `${topPR.reps} reps` }
      ]
    });

    // Variant E: Streak + Recovery handoff angle
    candidates.push({
      category: 'overload',
      badge: 'New Benchmark 🏆',
      badgeType: 'emerald',
      title: `Breakthrough on ${topPR.exerciseName}, ${firstName}`,
      summary: `Hitting ${weightLabel} × ${topPR.reps} ${timeSinceString}${lastDurationMin > 0 ? ` inside a ${lastDurationMin}-minute ${lastWorkout.name || 'session'}` : ''} shows your ${goalName.toLowerCase()} work is converting into measurable strength.`,
      actionItem: fatiguedNames.length > 0
        ? `Let ${fatiguedNames.slice(0, 2).join(' & ')} recharge; pivot to ${radar.suggestedFocusToday.title} when you're back.`
        : recoveryGoalCue,
      statsPills: [
        { label: 'Top Lift', value: `${weightLabel} × ${topPR.reps}` },
        { label: 'Duration', value: `${lastDurationMin}m` },
        { label: 'Streak', value: `${streakDays}d` }
      ]
    });

    return pickVariant(candidates, prSeed);
  }

  // 3. CHECK FOR SIGNIFICANTLY LIGHTER WEIGHTS / AUTOREGULATION CHECK-IN (Personalized & Non-Repetitive)
  let underperformedExercise: {
    name: string;
    actualWeight: number;
    expectedWeight: number;
    actualReps: number;
    dropPercent: number;
  } | null = null;

  if (Array.isArray(lastWorkout.exercises) && daysAgo <= 3) {
    for (const ex of lastWorkout.exercises) {
      const historicalPR = personalRecords.find(p => p.exerciseId === ex.exerciseId);
      if (historicalPR && historicalPR.maxWeightKg >= 20 && historicalPR.workoutId !== lastWorkout.id) {
        const topSet = (ex.sets || [])
          .filter(s => s && s.completed && s.type !== 'warmup' && !s.isBodyweight)
          .reduce((max, s) => ((Number(s.weightKg) || 0) > (Number(max?.weightKg) || 0) ? s : max), null as any);

        if (topSet && Number(topSet.weightKg) > 0) {
          const actualWeight = Number(topSet.weightKg);
          const expectedWeight = historicalPR.maxWeightKg;
          const dropPercent = Math.round(((expectedWeight - actualWeight) / expectedWeight) * 100);

          if (dropPercent >= 25 && (!underperformedExercise || dropPercent > underperformedExercise.dropPercent)) {
            underperformedExercise = {
              name: ex.exerciseName,
              actualWeight,
              expectedWeight,
              actualReps: Number(topSet.reps) || 0,
              dropPercent
            };
          }
        }
      }
    }
  }

  if (underperformedExercise) {
    const u = underperformedExercise;
    const isHighRepPump = u.actualReps >= 12;
    const isHighFrequencyWeek = weeklyCount >= weeklyTarget;
    const checkinSeed = `checkin-${lastWorkout.id}-${u.name}-${dayKey}`;

    const variants: CoachInsightData[] = isHighRepPump
      ? [
          {
            category: 'checkin',
            badge: 'Volume Phase Note',
            badgeType: 'blue',
            title: `Controlled ${u.actualReps}-Rep Work on ${u.name}`,
            summary: `You used ${u.actualWeight} ${unit} × ${u.actualReps} ${timeSinceString} (${u.dropPercent}% below your ${u.expectedWeight} ${unit} max). Pushing higher reps at lighter load builds great hypertrophy stimulus without joint wear.`,
            actionItem: `Keep eccentric tempo slow on lighter days; when you return to heavier sets, aim for ${Math.round(u.expectedWeight * 0.85)} ${unit}.`,
            statsPills: [
              { label: 'Top Set', value: `${u.actualWeight} ${unit} × ${u.actualReps}` },
              { label: 'All-Time Best', value: `${u.expectedWeight} ${unit}` },
              { label: 'Focus', value: 'Rep Quality' }
            ]
          },
          {
            category: 'checkin',
            badge: 'Tempo & Tension',
            badgeType: 'blue',
            title: `${u.name}: Light Load, High Density`,
            summary: `Logging ${u.actualReps} reps at ${u.actualWeight} ${unit} ${timeSinceString} shifts stress cleanly into muscular endurance and joint-friendly ${goalName.toLowerCase()} volume.`,
            actionItem: `Track whether soreness rebounds faster this week—if joints feel great, ramp weight back up by 5–10% next session.`,
            statsPills: [
              { label: 'Load vs Max', value: `-${u.dropPercent}%` },
              { label: 'Reps Hit', value: `${u.actualReps} reps` },
              { label: 'Weekly Pace', value: `${weeklyCount}/${weeklyTarget}d` }
            ]
          }
        ]
      : [
          {
            category: 'checkin',
            badge: 'Smart Autoregulation',
            badgeType: 'amber',
            title: `Load Check on ${u.name}`,
            summary: `Top set on ${u.name} was ${u.actualWeight} ${unit} × ${u.actualReps} ${timeSinceString} vs your ${u.expectedWeight} ${unit} record.${isHighFrequencyWeek ? ` With ${weeklyCount} sessions already logged this week, backing off weight prevents systemic burnout.` : ' Adjusting load on lower-energy days keeps form crisp.'}`,
            actionItem: `Prioritize sleep and thorough ramp-up sets next session; test ${Math.round(u.expectedWeight * 0.85)} ${unit} only if warm-ups feel snappy.`,
            statsPills: [
              { label: 'Session Top', value: `${u.actualWeight} ${unit}` },
              { label: 'Best Max', value: `${u.expectedWeight} ${unit}` },
              { label: 'Weekly Load', value: `${weeklyCount}/${weeklyTarget}d` }
            ]
          },
          {
            category: 'checkin',
            badge: 'Readiness Check',
            badgeType: 'amber',
            title: `Pacing ${u.name}, ${firstName}`,
            summary: `Dropping ${u.dropPercent}% below your ${u.expectedWeight} ${unit} peak on ${u.name} ${timeSinceString} is a smart call if grip, joints, or sleep weren't 100%. Long-term progress rewards consistency over ego lifting.`,
            actionItem: recoveredNames.length > 0
              ? `Give ${u.name} an extra day to bounce back and lean into ${recoveredNames.slice(0, 2).join(' & ')} next.`
              : `Take a clean recovery day or light mobility work before loading heavy again.`,
            statsPills: [
              { label: 'Adjustment', value: `-${u.dropPercent}%` },
              { label: 'Goal', value: goalName },
              { label: 'Approach', value: 'Joint-Safe' }
            ]
          }
        ];

    return pickVariant(variants, checkinSeed);
  }

  // 4. Case: Workout was very recent (< 18 hours ago) — Personalized with volume comparison, duration, & split handoff
  if (daysAgo === 0 || hoursAgo < 18) {
    const recoverySeed = `rec-${lastWorkout.id}-${hoursAgo}-${sortedWorkouts.length}`;
    const volComparisonText =
      volDiffPct !== null
        ? volDiffPct >= 10
          ? ` (${volDiffPct}% higher volume than your recent average)`
          : volDiffPct <= -10
          ? ` (${Math.abs(volDiffPct)}% lighter—great active-recovery pacing)`
          : ` (right in line with your ${avgPriorVolumeKg.toLocaleString()} ${unit} average)`
        : '';

    const fatigueFocus = fatiguedNames.length > 0 ? fatiguedNames.slice(0, 2).join(' & ') : 'the muscles you just trained';
    const freshTargets = recoveredNames.length > 0 ? recoveredNames.slice(0, 2).join(' & ') : radar.suggestedFocusToday.title;

    const recoveryVariants: CoachInsightData[] = [
      {
        category: 'recovery',
        badge: `Trained ${hoursAgo}h ago`,
        badgeType: 'amber',
        title: `Post-Session Recovery: ${lastWorkout.name || 'Latest Lift'}`,
        summary: `You moved ${lastVolKg.toLocaleString()} ${unit} across ${lastSets} sets ${timeSinceString}${volComparisonText}. ${fatigueFocus} are actively repairing right now.`,
        actionItem: recoveredNames.length > 0
          ? `If you train again tomorrow, target fresh ${freshTargets} while letting ${fatigueFocus} rest.`
          : `Take a rest day or light walk so protein synthesis catches up before your next lift.`,
        statsPills: [
          { label: 'Volume', value: `${lastVolKg.toLocaleString()} ${unit}` },
          { label: 'Delta vs Avg', value: volDiffPct !== null ? `${volDiffPct >= 0 ? '+' : ''}${volDiffPct}%` : `${lastSets} sets` },
          { label: 'Ready Next', value: recoveredNames[0] || radar.suggestedFocusToday.title.split(' ')[0] }
        ]
      },
      {
        category: 'recovery',
        badge: `${streakDays > 0 ? `${streakDays}d Streak Active` : `Logged ${hoursAgo}h Ago`}`,
        badgeType: 'amber',
        title: `${lastSets} Working Sets Banked, ${firstName}`,
        summary: `That ${lastDurationMin}-minute ${lastWorkout.name || 'session'} pushed weekly volume to ${radar.weeklyVolumeKg.toLocaleString()} ${unit} (${weeklyCount}/${weeklyTarget} weekly target).${athleteAge && athleteAge >= 35 ? ' At your profile age, quality sleep tonight boosts tissue repair significantly.' : ' Hydrate and hit your protein target tonight.'}`,
        actionItem: `Tomorrow's best lane is ${radar.suggestedFocusToday.title} (~${radar.suggestedFocusToday.estimatedDurationMinutes}m) or an earned rest freeze.`,
        statsPills: [
          { label: 'Duration', value: `${lastDurationMin}m` },
          { label: 'Weekly Pace', value: `${weeklyCount}/${weeklyTarget}d` },
          { label: 'Fatigued', value: fatiguedNames[0] || 'Recovering' }
        ]
      },
      {
        category: 'recovery',
        badge: 'Anatomical Handoff',
        badgeType: 'blue',
        title: `${fatigueFocus} Recharging`,
        summary: `After ${lastVolKg.toLocaleString()} ${unit} ${timeSinceString}, ${fatigueFocus} need ~36–48h to supercompensate for ${goalName.toLowerCase()}, while ${freshTargets} sit near 100% readiness.`,
        actionItem: `Keep ${fatigueFocus} off heavy load next session; queue up ${radar.suggestedFocusToday.title}.`,
        statsPills: [
          { label: 'Last Load', value: `${lastVolKg.toLocaleString()} ${unit}` },
          { label: 'Fresh Muscles', value: `${radar.recoveredMuscles.length} ready` },
          { label: 'Next Lane', value: radar.suggestedFocusToday.title.split(' ')[0] }
        ]
      }
    ];

    return pickVariant(recoveryVariants, recoverySeed);
  }

  // 5. Case: Imbalance check (Push vs Pull) — Personalized with ratio & specific pulling targets
  if (radar.pushPullRatio > 1.5 && radar.weeklyWorkoutsCount >= 2) {
    const balanceSeed = `bal-${lastWorkout.id}-${dayKey}-${Math.round(radar.pushPullRatio * 10)}`;
    const pullFocus = neglectedNames.length > 0 ? neglectedNames.join(' & ') : 'Lats, Rhomboids & Rear Delts';

    const balanceVariants: CoachInsightData[] = [
      {
        category: 'volume_balance',
        badge: `Push:Pull ${radar.pushPullRatio}x`,
        badgeType: 'blue',
        title: `Rebalance Your Frame With Pulling, ${firstName}`,
        summary: `Pressing volume is outpacing pulling ${radar.pushPullRatio}:1 over the past 7 days. Prioritizing ${pullFocus} protects your shoulder capsules and thickens your upper back.`,
        actionItem: `Open today's session with a heavy row or pulldown (${radar.suggestedFocusToday.title}).`,
        statsPills: [
          { label: 'Push : Pull', value: `${radar.pushPullRatio}:1` },
          { label: 'Priority', value: neglectedNames[0] || 'Upper Back' },
          { label: 'Last Lift', value: timeSinceString }
        ]
      },
      {
        category: 'volume_balance',
        badge: 'Posture & Balance',
        badgeType: 'blue',
        title: `Pulling Opportunity Ready`,
        summary: `You've trained ${weeklyCount} times this week with a ${radar.pushPullRatio}x push skew. Adding 6–8 controlled pulling sets for ${pullFocus} today will bring your symmetry right back into the sweet spot.`,
        actionItem: `Focus on ${radar.suggestedFocusToday.title} and squeeze scapular retraction on every row.`,
        statsPills: [
          { label: 'Ratio', value: `${radar.pushPullRatio}:1` },
          { label: 'Target', value: 'Pull Volume' },
          { label: 'Est. Time', value: `~${radar.suggestedFocusToday.estimatedDurationMinutes}m` }
        ]
      }
    ];

    return pickVariant(balanceVariants, balanceSeed);
  }

  // 6. Case: Prime recovery window (1-3 days ago) — Personalized with streak state, weekly pace, & progression cue
  if (daysAgo >= 1 && daysAgo <= 3) {
    const readinessSeed = `ready-${lastWorkout.id}-${dayKey}-${daysAgo}`;
    const primeMuscles = recoveredNames.length > 0 ? recoveredNames.slice(0, 3).join(', ') : radar.suggestedFocusToday.title;
    const isFrozen = Boolean(radar.streakState?.isFrozen);
    const sessionsRemaining = Math.max(0, weeklyTarget - weeklyCount);

    // Find a recent exercise matching today's target muscles to give a concrete progression target
    const targetMuscleSet = new Set(radar.suggestedFocusToday.muscles);
    let suggestedProgressionCue = '';
    for (const pr of personalRecords) {
      if (sortedWorkouts.some(w => (w.exercises || []).some(e => e.exerciseId === pr.exerciseId && w.musclesTrained?.some(m => targetMuscleSet.has(m))))) {
        if (pr.maxWeightKg > 0) {
          suggestedProgressionCue = `Aim to challenge your ${pr.exerciseName} best (${pr.maxWeightKg} ${unit} × ${pr.maxReps}).`;
        }
        break;
      }
    }

    const readinessVariants: CoachInsightData[] = [
      {
        category: 'readiness',
        badge: isFrozen ? 'Freeze Active ❄️' : 'Prime Window ⚡',
        badgeType: 'emerald',
        title: isFrozen
          ? `Protect Your ${streakDays}d Streak: ${radar.suggestedFocusToday.title}`
          : `Go Time: ${radar.suggestedFocusToday.title}`,
        summary: isFrozen
          ? `Your ${streakDays}-day streak is protected by a rest freeze after training ${timeSinceString}. ${primeMuscles} are 100% primed for today's ${goalName.toLowerCase()} work.`
          : `${daysAgo === 1 ? 'One day off' : `${daysAgo} days since ${lastWorkout.name || 'your last lift'}`} leaves ${primeMuscles} completely fresh. You're at ${weeklyCount}/${weeklyTarget} sessions this week.`,
        actionItem: suggestedProgressionCue || `Launch ${radar.suggestedFocusToday.title} (~${radar.suggestedFocusToday.estimatedDurationMinutes}m) to stay on track.`,
        statsPills: [
          { label: 'Fresh Target', value: recoveredNames[0] || radar.suggestedFocusToday.title.split(' ')[0] },
          { label: 'Weekly Pace', value: `${weeklyCount}/${weeklyTarget}d` },
          { label: 'Streak', value: isFrozen ? `${streakDays}d (Frozen)` : `${streakDays}d` }
        ]
      },
      {
        category: 'readiness',
        badge: sessionsRemaining === 0 ? 'Weekly Goal Hit' : `${sessionsRemaining} Left This Week`,
        badgeType: 'emerald',
        title: `${primeMuscles.split(',')[0]} Are at Peak Readiness`,
        summary: sessionsRemaining === 0
          ? `You've already hit all ${weeklyTarget} planned sessions this week, ${firstName}! With ${timeSinceString} since your last workout, any work on ${primeMuscles} is pure bonus progress.`
          : `Only ${sessionsRemaining} more ${sessionsRemaining === 1 ? 'session' : 'sessions'} needed to hit your ${weeklyTarget}-day target. ${primeMuscles} have recovered fully since ${lastWorkout.name || 'your last workout'}.`,
        actionItem: `Target ${radar.suggestedFocusToday.title} (~${radar.suggestedFocusToday.estimatedDurationMinutes}m)—focus on adding +1 rep to your top working sets.`,
        statsPills: [
          { label: 'Last Trained', value: timeSinceString },
          { label: 'Goal Focus', value: goalName },
          { label: 'Readiness', value: 'Peak' }
        ]
      },
      {
        category: 'readiness',
        badge: 'Supercompensation',
        badgeType: 'emerald',
        title: `Fresh Muscle Window Open for ${firstName}`,
        summary: `After ${lastVolKg.toLocaleString()} ${unit} ${timeSinceString}, fatigue has cleared from ${primeMuscles}${neglectedNames.length > 0 ? ` and ${neglectedNames[0]} could use direct stimulus` : ''}.`,
        actionItem: suggestedProgressionCue || `Hit ${radar.suggestedFocusToday.title} today while neural drive is high.`,
        statsPills: [
          { label: 'Rested', value: `${daysAgo}d` },
          { label: 'Suggested', value: radar.suggestedFocusToday.title.split(' ')[0] },
          { label: 'Duration', value: `~${radar.suggestedFocusToday.estimatedDurationMinutes}m` }
        ]
      }
    ];

    return pickVariant(readinessVariants, readinessSeed);
  }

  // 7. Case: Long rest (> 3 days) — Differentiate 4–6 days vs 7+ days and tailor to experience & goal
  const momentumSeed = `mom-${lastWorkout.id}-${dayKey}-${daysAgo}`;
  const isExtendedBreak = daysAgo >= 7;
  const momentumVariants: CoachInsightData[] = isExtendedBreak
    ? [
        {
          category: 'momentum',
          badge: `${daysAgo}d Reset`,
          badgeType: 'purple',
          title: `Clean Slate Return, ${firstName}`,
          summary: `It's been ${daysAgo} days since ${lastWorkout.name || 'your last session'}. Your joints and nervous system are completely de-fatigued—start back cleanly without rushing to max failure on day one.`,
          actionItem: `Run ${radar.suggestedFocusToday.title} at RPE 7–8 (2–3 reps in reserve) to rebuild groove without crippling soreness.`,
          statsPills: [
            { label: 'Days Off', value: `${daysAgo} days` },
            { label: 'Intensity Cue', value: 'RPE 7–8' },
            { label: 'Re-Entry', value: radar.suggestedFocusToday.title.split(' ')[0] }
          ]
        },
        {
          category: 'momentum',
          badge: 'Fresh Start',
          badgeType: 'purple',
          title: `Zero Fatigue, Full Tank Ready`,
          summary: `After ${daysAgo} days away, systemic fatigue is at zero. One focused ${lastDurationMin > 0 ? `${Math.min(45, lastDurationMin)}-minute` : '40-minute'} ${goalName.toLowerCase()} session today will restart your momentum immediately.`,
          actionItem: `Keep it simple: 3–4 crisp movements in ${radar.suggestedFocusToday.title} and leave the gym feeling energized.`,
          statsPills: [
            { label: 'Break', value: `${daysAgo} days` },
            { label: 'Freshness', value: '100%' },
            { label: 'Level', value: experience.charAt(0).toUpperCase() + experience.slice(1) }
          ]
        }
      ]
    : [
        {
          category: 'momentum',
          badge: `${daysAgo}d Super-Rested`,
          badgeType: 'purple',
          title: `Fully Charged After ${daysAgo} Days Off`,
          summary: `Your body has completely cleared residual fatigue from ${lastWorkout.name || 'your last session'} (${lastVolKg.toLocaleString()} ${unit}). ${recoveredNames.length > 0 ? `${recoveredNames.slice(0, 2).join(' & ')} are primed for top-end output.` : 'You are ready for a strong comeback.'}`,
          actionItem: `Channel this freshness into ${radar.suggestedFocusToday.title} (~${radar.suggestedFocusToday.estimatedDurationMinutes}m)—prime day to chase a PR.`,
          statsPills: [
            { label: 'Rest Period', value: `${daysAgo} days` },
            { label: 'Freshness', value: '100% Fresh' },
            { label: 'Target', value: radar.suggestedFocusToday.title.split(' ')[0] }
          ]
        },
        {
          category: 'momentum',
          badge: 'Momentum Reboot',
          badgeType: 'purple',
          title: `Day ${daysAgo}: High Strength Potential Today`,
          summary: `Four to six days of rest often unlocks peak force output, ${firstName}. With ${sortedWorkouts.length} workouts under your belt, your coordination stays intact while soreness is gone.`,
          actionItem: `Warm up thoroughly and tackle ${radar.suggestedFocusToday.title} with crisp, explosive concentric reps.`,
          statsPills: [
            { label: 'Rest Window', value: `${daysAgo} days` },
            { label: 'Goal', value: goalName },
            { label: 'Target', value: radar.suggestedFocusToday.title.split(' ')[0] }
          ]
        }
      ];

  return pickVariant(momentumVariants, momentumSeed);
}

