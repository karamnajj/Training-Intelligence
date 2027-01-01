import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {
  Workout,
  WorkoutExercise,
  WorkoutSet,
  Exercise
} from '../../types';
import { EXERCISES_MAP, canonicalExerciseId, isBodyweightExercise } from '../../lib/exerciseDatabase';
import { lastPerformance } from '../../lib/lastPerformance';
import {
  ActiveWorkoutSession,
  getActiveWorkoutSession,
  saveActiveWorkoutSession,
  clearActiveWorkoutSession,
  computeCurrentElapsedSeconds,
  toDateTimeLocal,
  DEFAULT_INACTIVITY_TIMEOUT_MS,
  INACTIVITY_WARNING_BEFORE_MS,
  getSavedInactivityTimeoutMs,
  saveInactivityTimeoutMs,
  pauseSessionIfInactive,
  restLeftSeconds
} from '../../lib/activeWorkoutStorage';
import { SetPRInfo, checkActiveSetPR } from '../../lib/prMath';
import { isGenericWorkoutName, suggestWorkoutName } from '../../lib/workoutRecommendation';
import { exercisesWithDoneSets } from '../../lib/workoutCounts';
import { nativeHaptics } from '../../lib/nativeBridge';
import { ExerciseSelectorModal } from './ExerciseSelectorModal';
import { PlateCalculatorModal } from './PlateCalculatorModal';
import { SetRow, SetRowHeadings } from './SetRow';
import { RemovedSet, canUndoRemoveSet, countSets, removeSet, undoRemoveSet } from './removeSets';
import { hintFor } from './setValues';
import { aimFor, aimText } from './aimFor';
import { targetText } from './exerciseTarget';
import { finishedSeconds, finishExercises } from './finishWorkout';
import { RemovedExercise, removeExercise, restoreIndex, undoRemove } from './removeExercise';
import { swapExercise } from './swapExercise';
import { undoAfterSwap } from './undoAfterSwap';
import { clockText } from './ResumeBar';
import { UndoRow } from './UndoRow';
import { REST_CHOICES, kg, restText } from '../ui/format';
import { Modal } from '../ui/Modal';
import { Menu } from '../ui/Menu';
import { btn, card, field, iconBtn, label, muted, overlaySelect, recordText, sectionTitle, selectField } from '../ui/styles';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  ChevronDown,
  Disc,
  Loader2,
  MoreHorizontal,
  Pause,
  PersonStanding,
  Play,
  Plus,
  Settings2,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  X
} from 'lucide-react';

const sectionId = (exerciseId: string) => `exercise-${exerciseId}`;
const undoId = (item: RemovedExercise) => `undo-${item.exercise.id}`;
const undoSetId = (item: RemovedSet) => `undo-set-${item.set.id}`;
/** Breaks only between the minutes and the seconds */
const restLines = (seconds: number) => restText(seconds).replace(/(\d) /g, '$1\u00a0');

/** Where a removed set belongs among the sets as they are now */
const setPlace = (sets: WorkoutSet[], item: RemovedSet): number => {
  for (let i = sets.length - 1; i >= 0; i--) {
    if (item.aboveIds.includes(sets[i]?.id)) return i + 1;
  }
  return 0;
};

/** "62.5 kg × 5, was 60 kg", or nothing when the set is no record */
const recordLine = (set: WorkoutSet, record: SetPRInfo | null, isBW: boolean): string => {
  if (!record?.isPR) return '';
  const weight = Number(set.weightKg) || 0;
  const load = isBW && (set.isBodyweight || weight === 0) ? (weight > 0 ? `BW+${kg(weight)}` : 'BW') : kg(weight);
  const before = record.previousBest;
  const was = record.prType === 'weight' ? before?.weightKg && kg(before.weightKg) : before?.reps && `${before.reps} reps`;
  return `${load} × ${set.reps}${was ? `, was ${was}` : ''}`;
};

/** "set 2, 60 kg × 6", or only "set 2" when nothing was filled in */
const describeSet = (set: WorkoutSet, isBW: boolean): string => {
  const weight = Number(set.weightKg) || 0;
  const reps = Number(set.reps) || 0;
  const onlyBody = isBW && (set.isBodyweight ?? true);
  const load = onlyBody ? (weight > 0 ? `BW+${kg(weight)}` : reps > 0 ? 'BW' : '') : weight > 0 ? kg(weight) : '';
  const values = [load, reps > 0 ? String(reps) : ''].filter(Boolean).join(' × ');
  return `set ${set.setNumber}${values ? `, ${values}${reps > 0 && !load ? ' reps' : ''}` : ''}`;
};

interface ActiveWorkoutProps {
  /** Whose workout this is. Render with key={ownerId}, so a change of account starts afresh. */
  ownerId: string;
  initialWorkout?: Partial<Workout>;
  previousWorkouts: Workout[];
  onFinishWorkout: (workout: Workout) => void | Promise<void>;
  onCancelWorkout: () => void;
  onMinimize?: () => void;
  /** Android back asks this first: it closes a small popup of this screen, if one is open */
  closePopupRef?: React.RefObject<(() => boolean) | null>;
}

export const ActiveWorkout: React.FC<ActiveWorkoutProps> = ({
  ownerId,
  initialWorkout,
  previousWorkouts: allWorkouts,
  onFinishWorkout,
  onCancelWorkout,
  onMinimize,
  closePopupRef
}) => {
  // Retrieve saved active workout session if present
  const savedSession = useMemo(() => getActiveWorkoutSession(ownerId), []);

  // Stable workout ID & start timestamp
  const workoutIdRef = useRef<string>(
    savedSession?.id || initialWorkout?.id || `workout_${Date.now()}`
  );
  const workoutStartedAtRef = useRef<string>(
    savedSession?.startedAt || initialWorkout?.startedAt || new Date().toISOString()
  );

  // Live sync can list this workout while it is still being saved; it never counts as "previous"
  const previousWorkouts = useMemo(
    () => (allWorkouts || []).filter(w => w.id !== workoutIdRef.current),
    [allWorkouts]
  );

  // Workout Metadata State
  const [workoutName, setWorkoutName] = useState<string>(() => {
    return savedSession?.name || initialWorkout?.name || 'Live Workout Session';
  });
  /** Typed by hand, so it is kept even if it looks like an automatic one */
  const [nameTyped, setNameTyped] = useState<boolean>(savedSession?.nameTyped || false);
  const typeName = (name: string) => {
    setWorkoutName(name);
    setNameTyped(true);
  };
  const [workoutNotes, setWorkoutNotes] = useState<string>(() => {
    return savedSession?.notes ?? initialWorkout?.notes ?? '';
  });
  
  // Date and Time State
  const [workoutDateTime, setWorkoutDateTime] = useState<string>(() => {
    if (savedSession?.workoutDateTime) return savedSession.workoutDateTime;
    const startIso = savedSession?.startedAt || initialWorkout?.startedAt;
    return startIso ? toDateTimeLocal(new Date(startIso)) : toDateTimeLocal(new Date());
  });
  const [showDatePickerModal, setShowDatePickerModal] = useState(false);
  /** Open when set: asked for with the Discard button, or because a removal would leave nothing */
  const [discardQuestion, setDiscardQuestion] = useState<'asked' | 'empty' | null>(null);

  // Exercises State
  const [exercises, setExercises] = useState<WorkoutExercise[]>(() => {
    if (savedSession?.exercises && savedSession.exercises.length > 0) {
      return savedSession.exercises;
    }
    return initialWorkout?.exercises ? [...initialWorkout.exercises] : [];
  });

  // High-Precision Workout Timer State (immune to phone sleep, background tab throttling, and reload)
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(() => {
    if (savedSession !== null && savedSession.isTimerRunning !== undefined) {
      return savedSession.isTimerRunning;
    }
    return true;
  });

  const getInitialElapsedSeconds = () => {
    if (savedSession) {
      return computeCurrentElapsedSeconds(savedSession);
    }
    if (initialWorkout?.durationSeconds && initialWorkout.durationSeconds > 0) {
      return initialWorkout.durationSeconds;
    }
    if (initialWorkout?.startedAt) {
      const diff = Math.floor((Date.now() - new Date(initialWorkout.startedAt).getTime()) / 1000);
      if (diff > 0 && diff < 86400) return diff;
    }
    return 0;
  };

  const initialElapsed = getInitialElapsedSeconds();
  const accumulatedSecondsRef = useRef<number>(
    savedSession ? savedSession.accumulatedSeconds : initialElapsed
  );
  const lastResumedAtRef = useRef<number>(
    savedSession
      ? (savedSession.isTimerRunning ? (savedSession.lastResumedAt || Date.now()) : 0)
      : Date.now()
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(initialElapsed);

  // Toggle workout timer pause/resume
  const toggleWorkoutTimer = () => {
    if (isTimerRunning) {
      const currentSlice = lastResumedAtRef.current
        ? Math.max(0, Math.floor((Date.now() - lastResumedAtRef.current) / 1000))
        : 0;
      accumulatedSecondsRef.current = Math.max(0, accumulatedSecondsRef.current + currentSlice);
      lastResumedAtRef.current = 0;
      setElapsedSeconds(accumulatedSecondsRef.current);
      setShowInactivityWarning(false);
      setIsTimerRunning(false);
    } else {
      lastResumedAtRef.current = Date.now();
      lastActivityAtRef.current = lastResumedAtRef.current;
      setShowInactivityWarning(false);
      setAutoPausedForInactivity(false);
      setIsTimerRunning(true);
    }
  };

  // Rest Timer State. Seconds left; 0: rest is over, until it is closed or a new one starts; null: no rest
  const [restTimerSeconds, setRestTimerSeconds] = useState<number | null>(() =>
    savedSession ? restLeftSeconds(savedSession) : null
  );
  const [restTimerTotal, setRestTimerTotal] = useState<number>(savedSession?.restTimerTotal || 90);
  const [isRestPaused, setIsRestPaused] = useState<boolean>(savedSession?.isRestPaused || false);
  const restOver = restTimerSeconds === 0;
  const restRunning = restTimerSeconds !== null && !restOver;

  const restEndTimestampRef = useRef<number | null>(savedSession?.restEndTimestamp ?? null);
  const restPausedRemainingRef = useRef<number | null>(savedSession?.restPausedRemaining ?? null);
  /** The set that started this rest; un-ticking it stops the rest. Null when started by hand. */
  const restSetIdRef = useRef<string | null>(savedSession?.restSetId ?? null);

  // Modals
  const [showExerciseSelector, setShowExerciseSelector] = useState(false);
  /** Taken out on this screen and still offering Undo. Never stored: a reload keeps them removed. */
  const [removed, setRemoved] = useState<RemovedExercise[]>([]);
  const [removedSets, setRemovedSets] = useState<RemovedSet[]>([]);
  const [removalNews, setRemovalNews] = useState('');
  /** Element to focus once the list has been redrawn, because the one that had the focus is gone */
  const focusNextRef = useRef<string | null>(null);
  const [substitutingExerciseIndex, setSubstitutingExerciseIndex] = useState<number | null>(null);
  const [showPlateCalculator, setShowPlateCalculator] = useState(false);
  const [plateCalcInitialWeight, setPlateCalcInitialWeight] = useState<number>(60);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [isSavingWorkout, setIsSavingWorkout] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const [showTimerSettings, setShowTimerSettings] = useState(false);
  const [inactivityTimeoutMs, setInactivityTimeoutMs] = useState<number>(savedSession?.inactivityTimeoutMs || getSavedInactivityTimeoutMs());
  const [showInactivityWarning, setShowInactivityWarning] = useState(false);
  const [inactivitySecondsLeft, setInactivitySecondsLeft] = useState<number>(Math.ceil(INACTIVITY_WARNING_BEFORE_MS / 1000));
  const [autoPausedForInactivity, setAutoPausedForInactivity] = useState<boolean>(savedSession?.pausedByInactivity || false);
  const lastActivityAtRef = useRef<number>(savedSession?.lastActivityAt || Date.now());
  const lastActivityPersistRef = useRef<number>(0);
  const timerSettingsRef = useRef<HTMLDivElement | null>(null);
  const closeTimerSettings = () => {
    // Back to its button, not lost with the popup
    timerSettingsRef.current?.querySelector('button')?.focus({ preventScroll: true });
    setShowTimerSettings(false);
  };
  useEffect(() => {
    if (!closePopupRef) return;
    closePopupRef.current = () => {
      if (!showTimerSettings) return false;
      closeTimerSettings();
      return true;
    };
    return () => {
      closePopupRef.current = null;
    };
  }, [showTimerSettings, closePopupRef]);

  // Synchronize state to persistent localStorage
  const syncToStorage = useCallback(() => {
    const session: ActiveWorkoutSession = {
      id: workoutIdRef.current,
      userId: ownerId,
      name: workoutName,
      nameTyped,
      notes: workoutNotes,
      startedAt: workoutStartedAtRef.current,
      workoutDateTime,
      exercises,
      accumulatedSeconds: accumulatedSecondsRef.current,
      lastResumedAt: isTimerRunning ? (lastResumedAtRef.current || Date.now()) : null,
      isTimerRunning,
      lastActivityAt: lastActivityAtRef.current,
      inactivityTimeoutMs,
      pausedByInactivity: autoPausedForInactivity,
      restTimerSeconds,
      restTimerTotal,
      restEndTimestamp: restEndTimestampRef.current,
      isRestPaused,
      restPausedRemaining: restPausedRemainingRef.current,
      restSetId: restSetIdRef.current,
      updatedAt: Date.now()
    };
    saveActiveWorkoutSession(session);
  }, [
    workoutName,
    nameTyped,
    workoutNotes,
    workoutDateTime,
    exercises,
    isTimerRunning,
    inactivityTimeoutMs,
    autoPausedForInactivity,
    restTimerSeconds,
    restTimerTotal,
    isRestPaused
  ]);

  // Persist whenever active state updates
  useEffect(() => {
    syncToStorage();
  }, [syncToStorage]);

  const pauseForInactivity = useCallback(() => {
    if (!isTimerRunning) return;
    const now = Date.now();
    const stored = getActiveWorkoutSession(ownerId);
    const normalized = stored ? pauseSessionIfInactive(stored, now) : null;
    if (normalized && !normalized.isTimerRunning) {
      accumulatedSecondsRef.current = normalized.accumulatedSeconds;
    } else {
      const pauseAt = Math.max(lastResumedAtRef.current, lastActivityAtRef.current + inactivityTimeoutMs);
      accumulatedSecondsRef.current += Math.max(0, Math.floor((pauseAt - lastResumedAtRef.current) / 1000));
    }
    lastResumedAtRef.current = 0;
    setElapsedSeconds(accumulatedSecondsRef.current);
    setIsTimerRunning(false);
    setShowInactivityWarning(false);
    setAutoPausedForInactivity(true);
    if (stored) {
      saveActiveWorkoutSession({
        ...stored,
        accumulatedSeconds: accumulatedSecondsRef.current,
        lastResumedAt: null,
        isTimerRunning: false,
        pausedByInactivity: true,
        lastActivityAt: lastActivityAtRef.current,
        inactivityTimeoutMs,
        updatedAt: now
      });
    }
  }, [isTimerRunning, inactivityTimeoutMs]);

  // Close timer settings popover when clicking outside or on Escape
  useEffect(() => {
    if (!showTimerSettings) return;
    const handleOutside = (e: PointerEvent) => {
      if (timerSettingsRef.current && !timerSettingsRef.current.contains(e.target as Node)) {
        setShowTimerSettings(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTimerSettings();
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showTimerSettings]);

  // Workout interaction resets idleness; a passive rest countdown does not.
  useEffect(() => {
    const markActivity = (e: Event) => {
      if (!isTimerRunning) return;
      // The warning's own buttons decide for themselves; hiding it here would swallow "Pause Now"
      if (e.target instanceof Element && e.target.closest('[data-inactivity-banner]')) return;
      const now = Date.now();
      lastActivityAtRef.current = now;
      setShowInactivityWarning(false);
      if (now - lastActivityPersistRef.current >= 1500) {
        lastActivityPersistRef.current = now;
        syncToStorage();
      }
    };
    const checkInactivity = () => {
      if (!isTimerRunning) return;
      const idleMs = Date.now() - lastActivityAtRef.current;
      const remainingMs = inactivityTimeoutMs - idleMs;
      if (remainingMs <= 0) {
        pauseForInactivity();
      } else if (remainingMs <= INACTIVITY_WARNING_BEFORE_MS) {
        setShowInactivityWarning(true);
        setInactivitySecondsLeft(Math.max(1, Math.ceil(remainingMs / 1000)));
      } else {
        setShowInactivityWarning(false);
      }
    };
    document.addEventListener('pointerdown', markActivity, true);
    document.addEventListener('keydown', markActivity, true);
    document.addEventListener('visibilitychange', checkInactivity);
    window.addEventListener('focus', checkInactivity);
    const interval = window.setInterval(checkInactivity, 1000);
    checkInactivity();
    return () => {
      document.removeEventListener('pointerdown', markActivity, true);
      document.removeEventListener('keydown', markActivity, true);
      document.removeEventListener('visibilitychange', checkInactivity);
      window.removeEventListener('focus', checkInactivity);
      window.clearInterval(interval);
    };
  }, [isTimerRunning, inactivityTimeoutMs, pauseForInactivity, syncToStorage]);

  // Periodic 3-second heartbeat to keep wall-clock time fresh
  useEffect(() => {
    const timer = setInterval(() => {
      syncToStorage();
    }, 3000);
    return () => clearInterval(timer);
  }, [syncToStorage]);

  // Flush persistence on page unload / refresh / backgrounding
  useEffect(() => {
    const handleSave = () => syncToStorage();
    window.addEventListener('beforeunload', handleSave);
    window.addEventListener('pagehide', handleSave);
    document.addEventListener('visibilitychange', handleSave);
    return () => {
      window.removeEventListener('beforeunload', handleSave);
      window.removeEventListener('pagehide', handleSave);
      document.removeEventListener('visibilitychange', handleSave);
    };
  }, [syncToStorage]);

  // Only re-initialize if an entirely DIFFERENT workout ID is passed from outside
  const lastInitialWorkoutIdRef = useRef<string | undefined>(initialWorkout?.id);
  useEffect(() => {
    if (initialWorkout && initialWorkout.id && initialWorkout.id !== lastInitialWorkoutIdRef.current) {
      lastInitialWorkoutIdRef.current = initialWorkout.id;
      workoutIdRef.current = initialWorkout.id;
      if (initialWorkout.name) setWorkoutName(initialWorkout.name);
      if (initialWorkout.notes !== undefined) setWorkoutNotes(initialWorkout.notes || '');
      if (initialWorkout.startedAt) {
        workoutStartedAtRef.current = initialWorkout.startedAt;
        setWorkoutDateTime(toDateTimeLocal(new Date(initialWorkout.startedAt)));
      }
      if (Array.isArray(initialWorkout.exercises)) {
        setExercises(initialWorkout.exercises);
      }
      if (initialWorkout.durationSeconds && initialWorkout.durationSeconds > 0) {
        accumulatedSecondsRef.current = initialWorkout.durationSeconds;
        lastResumedAtRef.current = Date.now();
        setElapsedSeconds(initialWorkout.durationSeconds);
      }
    }
  }, [initialWorkout]);

  // Workout Timer Effect: High-precision wall-clock synchronization (capped at inactivity cutoff)
  useEffect(() => {
    const updateElapsed = () => {
      if (!isTimerRunning) {
        setElapsedSeconds(accumulatedSecondsRef.current);
        return;
      }
      if (!lastResumedAtRef.current) {
        lastResumedAtRef.current = Date.now();
      }
      const cutoff = Math.min(Date.now(), lastActivityAtRef.current + inactivityTimeoutMs);
      const currentSlice = Math.max(0, Math.floor((cutoff - lastResumedAtRef.current) / 1000));
      setElapsedSeconds(accumulatedSecondsRef.current + currentSlice);
    };

    updateElapsed();

    if (!isTimerRunning) return;

    const interval = setInterval(updateElapsed, 500);

    const handleSync = () => {
      updateElapsed();
    };

    document.addEventListener('visibilitychange', handleSync);
    window.addEventListener('focus', handleSync);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, [isTimerRunning, inactivityTimeoutMs]);

  // Rest countdown, by the wall clock. The sound at the end comes from App, which also hears it when minimised.
  useEffect(() => {
    if (!restRunning || isRestPaused) return;

    const checkRestCountdown = () => {
      if (!restEndTimestampRef.current) return;
      setRestTimerSeconds(Math.max(0, Math.ceil((restEndTimestampRef.current - Date.now()) / 1000)));
    };

    checkRestCountdown();
    const interval = setInterval(checkRestCountdown, 250);
    document.addEventListener('visibilitychange', checkRestCountdown);
    window.addEventListener('focus', checkRestCountdown);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', checkRestCountdown);
      window.removeEventListener('focus', checkRestCountdown);
    };
  }, [restRunning, isRestPaused]);

  const startRestTimer = (seconds: number, startedBySetId: string | null = null) => {
    const safeSec = Math.max(1, Math.round(seconds));
    setRestTimerTotal(safeSec);
    setRestTimerSeconds(safeSec);
    setIsRestPaused(false);
    restPausedRemainingRef.current = null;
    restSetIdRef.current = startedBySetId;
    restEndTimestampRef.current = Date.now() + safeSec * 1000;
  };

  const addRestSeconds = (extraSeconds: number) => {
    if (!restRunning || restTimerSeconds === null) {
      startRestTimer(extraSeconds, restSetIdRef.current);
      return;
    }
    if (isRestPaused) {
      const newRemaining = Math.max(1, (restPausedRemainingRef.current || restTimerSeconds) + extraSeconds);
      restPausedRemainingRef.current = newRemaining;
      setRestTimerSeconds(newRemaining);
    } else {
      restEndTimestampRef.current = (restEndTimestampRef.current || Date.now() + restTimerSeconds * 1000) + extraSeconds * 1000;
      setRestTimerSeconds(Math.max(1, Math.ceil((restEndTimestampRef.current - Date.now()) / 1000)));
    }
    setRestTimerTotal(prev => prev + extraSeconds);
  };

  const toggleRestPause = () => {
    if (restTimerSeconds === null || restTimerSeconds <= 0) return;
    if (!isRestPaused) {
      const remaining = restEndTimestampRef.current
        ? Math.max(1, Math.ceil((restEndTimestampRef.current - Date.now()) / 1000))
        : restTimerSeconds;
      restPausedRemainingRef.current = remaining;
      setRestTimerSeconds(remaining);
      setIsRestPaused(true);
    } else {
      const remaining = restPausedRemainingRef.current || restTimerSeconds;
      restEndTimestampRef.current = Date.now() + remaining * 1000;
      restPausedRemainingRef.current = null;
      setIsRestPaused(false);
    }
  };

  const dismissRestTimer = () => {
    setRestTimerSeconds(null);
    setIsRestPaused(false);
    restEndTimestampRef.current = null;
    restPausedRemainingRef.current = null;
    restSetIdRef.current = null;
  };

  // The Rest button in the header and the rest bar replace each other: the focus goes along
  const restFocusRef = useRef<string | null>(null);
  useEffect(() => {
    const id = restFocusRef.current;
    restFocusRef.current = null;
    if (id) document.getElementById(id)?.focus({ preventScroll: true });
  }, [restRunning, restOver]);

  // Last time each exercise was really done, for its hints and advice. The clock redraws this
  // screen twice a second, so it is only looked up when the workout or the history changes.
  const lastTimes = useMemo(
    () => exercises.map(ex => lastPerformance(ex.exerciseId, ex.exerciseName, previousWorkouts)),
    [exercises, previousWorkouts]
  );

  useEffect(() => {
    const id = focusNextRef.current;
    focusNextRef.current = null;
    const el = id && document.getElementById(id);
    if (!el) return;
    el.focus({ preventScroll: true });
    (el.closest('[data-undo-row]') || el).scrollIntoView({ block: 'nearest' });
  }, [exercises, removed, removedSets]);

  // Find all-time PR for an exercise across ALL previous workouts and completed sets in current session
  const getExercisePR = (exerciseId: string, exerciseName: string, isBWMode: boolean) => {
    const normName = (exerciseName || '').trim().toLowerCase();
    const targetId = canonicalExerciseId(exerciseId);
    let bestWeight = 0;
    let bestRepsAtMaxWeight = 0;
    let bestBwReps = 0;
    let hasData = false;

    const inspectSets = (setsArr: WorkoutSet[]) => {
      for (const s of setsArr) {
        if (!s || !s.completed || s.type === 'warmup') continue;
        const wt = Number(s.weightKg) || 0;
        const rp = Number(s.reps) || 0;
        if (rp <= 0) continue;
        hasData = true;
        const sBW = isBWMode && Boolean(s.isBodyweight || wt === 0);
        if (!sBW && wt > 0) {
          if (wt > bestWeight || (wt === bestWeight && rp > bestRepsAtMaxWeight)) {
            bestWeight = wt;
            bestRepsAtMaxWeight = rp;
          }
        } else if (rp > bestBwReps) {
          bestBwReps = rp;
        }
      }
    };

    for (const w of previousWorkouts || []) {
      if (w.id === workoutIdRef.current) continue;
      for (const e of w.exercises || []) {
        const idMatches = canonicalExerciseId(e.exerciseId) === targetId;
        const nameMatches = Boolean(normName && e.exerciseName?.trim().toLowerCase() === normName);
        if (!idMatches && !nameMatches) continue;
        if (Array.isArray(e.sets)) inspectSets(e.sets);
      }
    }

    const currentEx = exercises.find(e => e.exerciseId === exerciseId);
    if (currentEx && Array.isArray(currentEx.sets)) {
      inspectSets(currentEx.sets);
    }

    if (!hasData) return null;
    if (bestWeight > 0) {
      return { label: `${kg(bestWeight)} × ${bestRepsAtMaxWeight}` };
    }
    if (bestBwReps > 0) {
      return { label: `BW × ${bestBwReps}` };
    }
    return null;
  };

  // Exercise Management
  const handleAddExercise = (selected: Exercise) => {
    const isBW = selected.equipment === 'bodyweight' || isBodyweightExercise(selected.id, selected.name, selected.equipment);

    if (substitutingExerciseIndex !== null) {
      // Sets already done stay under the exercise they were done with
      const index = substitutingExerciseIndex;
      const newId = `we_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      const swapped = swapExercise(exercises, index, selected, newId);
      if (swapped !== exercises) {
        focusNextRef.current = sectionId(swapped.some(e => e.id === newId) ? newId : exercises[index]?.id);
        setExercises(prev => swapExercise(prev, index, selected, newId));
        if (swapped.some(e => e.id === newId)) setRemoved(prev => undoAfterSwap(prev, exercises[index].id, newId));
        // Swapped away completely: its removed sets belonged to the other lift
        setRemovedSets(prev => prev.filter(item => canUndoRemoveSet(swapped, item)));
      }
      setSubstitutingExerciseIndex(null);
    } else {
      // Add new exercise - leave weightKg and reps empty (0) for user to input
      const newEx: WorkoutExercise = {
        id: `we_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        exerciseId: selected.id,
        exerciseName: selected.name,
        targetRestSeconds: 90,
        isBodyweight: isBW,
        sets: [
          {
            id: `s_${Date.now()}_1`,
            setNumber: 1,
            type: 'normal',
            weightKg: 0,
            reps: 0,
            isBodyweight: isBW,
            completed: false
          },
          {
            id: `s_${Date.now()}_2`,
            setNumber: 2,
            type: 'normal',
            weightKg: 0,
            reps: 0,
            isBodyweight: isBW,
            completed: false
          },
          {
            id: `s_${Date.now()}_3`,
            setNumber: 3,
            type: 'normal',
            weightKg: 0,
            reps: 0,
            isBodyweight: isBW,
            completed: false
          }
        ]
      };
      setExercises(prev => [...prev, newEx]);
    }
    setShowExerciseSelector(false);
  };

  /** Removes it and offers Undo, or asks first when nothing would be left: only a clear yes discards the workout */
  const handleRemoveExercise = (index: number) => {
    const name = exercises[index]?.exerciseName;
    if (countSets(exercises.filter((_, i) => i !== index)) === 0) {
      setDiscardQuestion('empty');
      return;
    }
    const result = removeExercise(exercises, index, removed);
    focusNextRef.current = undoId(result.removed);
    setExercises(result.exercises);
    setRemoved(prev => [...prev, result.removed]);
    setRemovedSets(prev => prev.filter(item => canUndoRemoveSet(result.exercises, item)));
    setRemovalNews(`Removed ${name}. Undo is available.`);
  };

  const handleUndoRemove = (item: RemovedExercise) => {
    focusNextRef.current = sectionId(item.exercise.id);
    setExercises(prev => undoRemove(prev, item));
    setRemoved(prev => prev.filter(r => r !== item));
    setRemovalNews(`${item.exercise.exerciseName} is back.`);
  };

  const handleDismissRemoved = (item: RemovedExercise) => {
    const next = exercises[Math.min(restoreIndex(exercises, item), exercises.length - 1)];
    focusNextRef.current = next ? sectionId(next.id) : null;
    setRemoved(prev => prev.filter(r => r !== item));
    setRemovalNews('');
  };

  const handleAddSet = (exerciseIndex: number) => {
    const newId = `s_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    setExercises(prev =>
      prev.map((ex, i) => {
        if (i !== exerciseIndex) return ex;
        const sets = Array.isArray(ex.sets) ? ex.sets : [];
        const def = EXERCISES_MAP[ex.exerciseId];
        const isBW = isBodyweightExercise(ex.exerciseId, ex.exerciseName, def?.equipment) && (ex.isBodyweight ?? true);
        return {
          ...ex,
          sets: [
            ...sets,
            {
              id: newId,
              setNumber: sets.length + 1,
              type: 'normal',
              isBodyweight: isBW && (sets[sets.length - 1]?.isBodyweight ?? true),
              weightKg: 0,
              reps: 0,
              completed: false
            }
          ]
        };
      })
    );
    nativeHaptics.light();
  };

  const handleToggleExerciseBodyweight = (exerciseIndex: number) => {
    setExercises(prev => {
      const updated = [...prev];
      const target = updated[exerciseIndex];
      const def = EXERCISES_MAP[target.exerciseId];
      const isBWCompatible = isBodyweightExercise(target.exerciseId, target.exerciseName, def?.equipment);
      if (!isBWCompatible) return prev;

      const currentIsBW = target.isBodyweight ?? true;
      const nextIsBW = !currentIsBW;

      updated[exerciseIndex] = {
        ...target,
        isBodyweight: nextIsBW,
        sets: (target.sets || []).map(s => ({
          ...s,
          isBodyweight: nextIsBW,
          weightKg: nextIsBW ? 0 : (s.weightKg || 0)
        }))
      };
      return updated;
    });
  };

  const handleUpdateSet = (
    exerciseIndex: number,
    setIndex: number,
    updates: Partial<WorkoutSet>
  ) => {
    const changes = updates.completed === true ? { ...updates, completedAt: new Date().toISOString() } : updates;
    setExercises(prev =>
      prev.map((ex, i) =>
        i === exerciseIndex ? { ...ex, sets: ex.sets.map((s, n) => (n === setIndex ? { ...s, ...changes } : s)) } : ex
      )
    );
    const set = exercises[exerciseIndex]?.sets[setIndex];
    if (updates.completed === true) {
      startRestTimer(exercises[exerciseIndex]?.targetRestSeconds || 90, set?.id || null);
      nativeHaptics.medium();
    } else if (updates.completed === false && set?.id && restSetIdRef.current === set.id) {
      dismissRestTimer();
    }
  };

  /** Removes it and offers Undo. Without its last set the exercise goes too, and then that is what Undo brings back. */
  const handleRemoveSet = (exerciseIndex: number, setIndex: number) => {
    if (countSets([exercises[exerciseIndex]]) <= 1) {
      handleRemoveExercise(exerciseIndex);
      return;
    }
    const result = removeSet(exercises, exerciseIndex, setIndex, removedSets);
    focusNextRef.current = undoSetId(result.removed);
    setExercises(result.exercises);
    setRemovedSets(prev => [...prev, result.removed]);
    setRemovalNews(`Removed set ${result.removed.set.setNumber} of ${exercises[exerciseIndex].exerciseName}. Undo is available.`);
  };

  const handleUndoRemoveSet = (item: RemovedSet) => {
    focusNextRef.current = `set-${item.set.id}`;
    setExercises(prev => undoRemoveSet(prev, item));
    setRemovedSets(prev => prev.filter(r => r !== item));
    setRemovalNews('The set is back.');
  };

  const handleDismissRemovedSet = (item: RemovedSet) => {
    const sets = exercises.find(e => e.id === item.exerciseId)?.sets || [];
    const next = sets[Math.min(setPlace(sets, item), sets.length - 1)];
    focusNextRef.current = next ? `set-${next.id}` : null;
    setRemovedSets(prev => prev.filter(r => r !== item));
    setRemovalNews('');
  };

  const handleUpdateExerciseRest = (exerciseIndex: number, restSeconds: number) => {
    setExercises(prev => {
      const updated = [...prev];
      updated[exerciseIndex] = {
        ...updated[exerciseIndex],
        targetRestSeconds: restSeconds
      };
      return updated;
    });
  };

  // What finishing now would save. The finish window shows these same numbers.
  const { exercises: finalExercises, summary } = useMemo(
    () => finishExercises(exercises, previousWorkouts),
    [exercises, previousWorkouts]
  );
  const somethingDone = summary.setsDone + summary.warmupsDone > 0;

  /** Named after what was done; while nothing is, after everything in the list */
  const suggestName = () => {
    const done = exercisesWithDoneSets(exercises);
    return suggestWorkoutName(done.length > 0 ? done : exercises, previousWorkouts, EXERCISES_MAP);
  };
  const nameIsAutomatic = isGenericWorkoutName(workoutName) && !(nameTyped && workoutName.trim());

  const discardNow = () => {
    clearActiveWorkoutSession(ownerId, workoutIdRef.current);
    onCancelWorkout();
  };
  const handleDiscard = () => {
    const nothingToLose =
      exercises.length === 0 && !workoutNotes.trim() && removed.length === 0 && removedSets.length === 0;
    if (nothingToLose) discardNow();
    else setDiscardQuestion('asked');
  };

  // Finish Workout
  const handleCompleteWorkout = async () => {
    if (isSubmittingRef.current || !somethingDone) return;
    isSubmittingRef.current = true;
    setIsSavingWorkout(true);
    setSaveError(null);

    try {
      nativeHaptics.success();
      const rawStart = new Date(workoutDateTime);
      const chosenStartDate = isNaN(rawStart.getTime()) ? new Date() : rawStart;
      const durationSeconds = finishedSeconds(elapsedSeconds);
      const completedDate = new Date(chosenStartDate.getTime() + durationSeconds * 1000);

      const resolvedName = nameIsAutomatic ? suggestName() : workoutName.trim();

      const finalWorkout: Workout = {
        id: workoutIdRef.current,
        userId: ownerId,
        name: resolvedName,
        startedAt: chosenStartDate.toISOString(),
        completedAt: completedDate.toISOString(),
        durationSeconds: durationSeconds,
        notes: workoutNotes,
        totalVolumeKg: summary.volumeKg,
        totalSets: summary.setsDone,
        musclesTrained: summary.muscles,
        exercises: finalExercises,
        prCount: summary.records.length
      };

      await Promise.resolve(onFinishWorkout(finalWorkout));

      // Only once it is saved: a failed save is nothing to celebrate
      try {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
          disableForReducedMotion: true
        });
      } catch {
        // ignore
      }
    } catch (err: any) {
      console.error('[ActiveWorkout] Failed to save workout:', err);
      setSaveError(
        err?.name === 'NotKeptError'
          ? `Your workout is not saved: ${err.message}, then try again.`
          : 'Could not save your workout. Please try again.'
      );
      isSubmittingRef.current = false;
      setIsSavingWorkout(false);
    }
  };

  /** Undo for what was removed from this place in the list */
  const undoRows = (place: number) =>
    removed
      .filter(item => restoreIndex(exercises, item) === place)
      .sort((a, b) =>
        b.aboveIds.includes(a.exercise.id) ? -1 : a.aboveIds.includes(b.exercise.id) ? 1 : 0
      )
      .map(item => (
        <UndoRow
          key={undoId(item)}
          id={undoId(item)}
          text={`Removed ${item.exercise.exerciseName}`}
          undoLabel={`Undo, put back ${item.exercise.exerciseName}`}
          dismissLabel={`Dismiss undo for ${item.exercise.exerciseName}`}
          onUndo={() => handleUndoRemove(item)}
          onDismiss={() => handleDismissRemoved(item)}
        />
      ));

  /** The same among the sets of one exercise */
  const undoSetRows = (ex: WorkoutExercise, isBW: boolean, place: number) =>
    removedSets
      .filter(item => item.exerciseId === ex.id && setPlace(ex.sets, item) === place)
      .sort((a, b) => (b.aboveIds.includes(a.set.id) ? -1 : a.aboveIds.includes(b.set.id) ? 1 : 0))
      .map(item => (
        <UndoRow
          key={undoSetId(item)}
          id={undoSetId(item)}
          inSets
          text={`Removed ${describeSet(item.set, isBW)}`}
          undoLabel={`Undo, put back ${describeSet(item.set, isBW)} of ${ex.exerciseName}`}
          dismissLabel={`Dismiss undo for ${describeSet(item.set, isBW)} of ${ex.exerciseName}`}
          onUndo={() => handleUndoRemoveSet(item)}
          onDismiss={() => handleDismissRemovedSet(item)}
        />
      ));

  const parsedDate = new Date(workoutDateTime);
  const dateLabel = `${parsedDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}, ${parsedDate.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  const finishRows: { name: string; value: string; lines?: string[]; warn?: boolean }[] = [
    {
      name: 'Sets done',
      value: summary.setsDone > 0 ? String(summary.setsDone) : `Only warm-ups (${summary.warmupsDone})`
    },
    ...(summary.setsNotDone > 0 ? [{ name: 'Sets not done', value: String(summary.setsNotDone), warn: true }] : []),
    { name: 'Weight lifted', value: `${summary.volumeKg.toLocaleString()} kg` },
    ...(summary.records.length > 0
      ? [{
          name: 'Records',
          value: String(summary.records.length),
          lines: summary.records.map(r => `${r.exerciseName}, ${r.text}`)
        }]
      : []),
    { name: 'Duration', value: `${Math.round(finishedSeconds(elapsedSeconds) / 60)} min` },
    ...(summary.muscleNames.length > 0 ? [{ name: 'Muscles worked', value: summary.muscleNames.join(', ') }] : []),
    { name: 'Date', value: dateLabel }
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <h1 className="sr-only">{workoutName.trim() || 'Workout'}</h1>
      <header className="sticky top-0 z-40 -mt-[var(--safe-area-top)] pt-[calc(0.5rem+var(--safe-area-top))] pb-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-x-1 sm:gap-x-2 gap-y-1">
          {onMinimize && (
            <button
              type="button"
              onClick={onMinimize}
              className={`${iconBtn} w-11 h-11 order-1 -ml-1`}
              title="Back to the app. The workout keeps running."
              aria-label="Minimize workout"
            >
              <ChevronDown className="w-6 h-6" />
            </button>
          )}
          <input
            type="text"
            value={workoutName}
            onChange={e => typeName(e.target.value)}
            className="order-2 flex-1 basis-0 min-w-0 h-11 px-2 rounded-lg bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-950 focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-base max-[359px]:text-sm max-[359px]:px-1 font-semibold truncate transition-colors duration-150"
            placeholder="Workout name"
            aria-label="Workout name"
          />

          <div className="order-4 sm:order-3 w-full sm:w-auto flex items-center gap-1">
            <button
              onClick={toggleWorkoutTimer}
              className={`${btn.quiet} min-h-11 max-sm:mr-auto tabular-nums ${isTimerRunning ? '' : 'text-amber-700 dark:text-amber-400'}`}
              title={isTimerRunning ? 'Pause workout clock' : 'Resume workout clock'}
              aria-label={`${isTimerRunning ? 'Pause' : 'Resume'} workout clock, ${clockText(elapsedSeconds)}`}
            >
              {isTimerRunning ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0 fill-current" />}
              <span>{clockText(elapsedSeconds)}</span>
              {!isTimerRunning && <span className="font-medium max-[360px]:sr-only">Paused</span>}
            </button>

            {!restRunning && (
              <button
                id="start-rest-btn"
                type="button"
                onClick={() => {
                  restFocusRef.current = 'pause-rest-btn';
                  startRestTimer(90);
                }}
                className={`${btn.quiet} min-h-11`}
                title={`Start a rest of ${restText(90)}`}
              >
                <Timer className={`w-4 h-4 shrink-0 ${isTimerRunning ? 'max-[360px]:hidden' : 'max-[419px]:hidden'}`} />
                Rest
              </button>
            )}

            <button
              onClick={() => {
                setPlateCalcInitialWeight(60);
                setShowPlateCalculator(true);
              }}
              className={`${btn.quiet} min-h-11`}
              title="Work out which plates to load"
            >
              <Disc className={`w-4 h-4 shrink-0 ${isTimerRunning ? 'max-[360px]:hidden' : 'max-[419px]:hidden'}`} />
              Plates
            </button>

            <div
              ref={timerSettingsRef}
              className="relative"
            >
              <button
                type="button"
                onClick={() => setShowTimerSettings(value => !value)}
                className={`${iconBtn} w-11 h-11`}
                title="Workout timer auto-pause settings"
                aria-label="Workout timer auto-pause settings"
                aria-expanded={showTimerSettings}
              >
                <Settings2 className="w-5 h-5" />
              </button>

              {showTimerSettings && (
                <div className="modal-panel absolute right-0 top-full mt-2 z-50 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 shadow-xl">
                  <div className="flex items-start justify-between gap-2">
                    <label htmlFor="workout-inactivity-timeout" className="pt-2 text-sm font-semibold">
                      Pause the clock when idle for
                    </label>
                    <button
                      type="button"
                      onClick={closeTimerSettings}
                      className={`${iconBtn} w-11 h-11 -mt-1 -mr-2`}
                      aria-label="Close timer settings"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <select
                    id="workout-inactivity-timeout"
                    value={inactivityTimeoutMs}
                    onChange={event => {
                      const value = Number(event.target.value);
                      setInactivityTimeoutMs(value);
                      saveInactivityTimeoutMs(value);
                      lastActivityAtRef.current = Date.now();
                      setShowInactivityWarning(false);
                    }}
                    className={`${selectField} mt-2`}
                  >
                    {[15, 20, 30, 45, 60].map(minutes => (
                      <option key={minutes} value={minutes * 60000}>
                        {minutes} minutes{minutes * 60000 === DEFAULT_INACTIVITY_TIMEOUT_MS ? ' (default)' : ''}
                      </option>
                    ))}
                  </select>
                  <p className={`mt-2 text-xs ${muted}`}>
                    For when you forget to finish. You get a warning 5 minutes before, and your sets are always saved.
                  </p>
                </div>
              )}
            </div>
          </div>

          <button
            id="finish-workout-btn"
            onClick={() => {
              if (somethingDone && nameIsAutomatic) setWorkoutName(suggestName());
              setShowFinishModal(true);
            }}
            disabled={exercises.length === 0}
            title={exercises.length === 0 ? 'Add an exercise first' : undefined}
            className={`${btn.primary} order-3 sm:order-4 shrink-0`}
          >
            Finish
          </button>
        </div>

        {(showInactivityWarning || autoPausedForInactivity) && (
          <div
            className="max-w-3xl mx-auto mt-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 px-3 py-2 text-sm flex flex-wrap items-center justify-between gap-2"
            data-inactivity-banner
            role="status"
            aria-live="polite"
          >
            <span className="tabular-nums">
              {autoPausedForInactivity
                ? `Clock paused after ${inactivityTimeoutMs / 60000} minutes without activity. Your workout is saved.`
                : `Still training? The clock pauses in ${clockText(inactivitySecondsLeft)}.`}
            </span>
            <div className="flex items-center gap-2 shrink-0 ml-auto">
              {autoPausedForInactivity ? (
                <button type="button" onClick={toggleWorkoutTimer} className={btn.primary}>
                  Resume clock
                </button>
              ) : (
                <>
                  <button type="button" onClick={toggleWorkoutTimer} className={`${btn.quiet} min-h-11`}>
                    Pause now
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      lastActivityAtRef.current = Date.now();
                      setShowInactivityWarning(false);
                      syncToStorage();
                    }}
                    className={btn.primary}
                  >
                    Keep going
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-3 sm:px-6 pt-2 pb-8 space-y-4">
        {/* When, and what has been done so far */}
        <div className={`flex flex-wrap items-center justify-between gap-x-4 px-1 text-sm ${muted}`}>
          <button
            id="workout-date-btn"
            type="button"
            onClick={() => setShowDatePickerModal(true)}
            className="inline-flex items-center gap-1.5 min-h-10 rounded-lg font-medium hover:text-slate-900 dark:hover:text-white transition-colors duration-150 cursor-pointer"
            title="Change workout date and time"
          >
            <Calendar className="w-4 h-4" />
            {dateLabel}
          </button>
          {/* Always its own line on a phone: it would drop there, and push the sets down, once the numbers grow */}
          <p className="flex gap-3 max-sm:w-full tabular-nums">
            <span>
              <strong className="font-semibold text-slate-900 dark:text-white">{summary.setsDone}</strong>{' '}
              {summary.setsDone === 1 ? 'set' : 'sets'}
            </span>
            <span>
              <strong className="font-semibold text-slate-900 dark:text-white">{summary.volumeKg.toLocaleString()}</strong> kg
            </span>
            <span>
              <strong className="font-semibold text-slate-900 dark:text-white">{summary.muscles.length}</strong>{' '}
              {summary.muscles.length === 1 ? 'muscle' : 'muscles'}
            </span>
          </p>
        </div>

        {exercises.length === 0 && (
          <div className="py-12 text-center">
            <h2 className={sectionTitle}>No exercises yet</h2>
            <p className={`mt-1 text-sm ${muted}`}>Add your first one to start logging sets.</p>
          </div>
        )}

        {exercises.flatMap((ex, exIdx) => {
          const def = EXERCISES_MAP[ex.exerciseId];
          const isBWCompatible = isBodyweightExercise(ex.exerciseId, ex.exerciseName, def?.equipment);
          const isBW = isBWCompatible ? (ex.isBodyweight ?? true) : false;
          const last = lastTimes[exIdx];
          const aim = last && aimFor({ done: last.done, equipment: def?.equipment, isBW, target: ex.target });
          const exercisePR = getExercisePR(ex.exerciseId, ex.exerciseName, isBW);
          const currentSets = Array.isArray(ex.sets) ? ex.sets : [];
          const restSeconds = ex.targetRestSeconds || 90;
          const restChoices = [...new Set([...REST_CHOICES, restSeconds])].sort((a, b) => a - b);
          const records = currentSets.map((set, setIdx) =>
            set.completed
              ? checkActiveSetPR(
                  set, ex.exerciseId, ex.exerciseName, previousWorkouts,
                  currentSets.slice(0, setIdx).filter(ps => ps && ps.completed)
                )
              : null
          );
          const newRecord = currentSets
            .map((set, setIdx) => recordLine(set, records[setIdx], isBW))
            .filter(Boolean)
            .pop();

          return [
            ...undoRows(exIdx),
            <section
              key={`${ex.id || exIdx}:${ex.exerciseId}`}
              id={sectionId(ex.id)}
              tabIndex={-1}
              className={`${card} p-3 sm:p-4 scroll-my-32 focus-visible:outline-2 focus-visible:outline-blue-500`}
              aria-label={ex.exerciseName}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 pl-1">
                  <h2 className="text-base font-semibold leading-snug wrap-anywhere">{ex.exerciseName}</h2>
                  <p className={`text-sm first-letter:uppercase ${muted}`}>
                    {def?.category || 'Strength'},{' '}
                    {def?.equipment ? def.equipment.replace(/_/g, ' ') : isBW ? 'bodyweight' : 'barbell'}
                  </p>
                  {ex.target && <p className="text-sm font-medium">Target {targetText(ex.target)}</p>}
                </div>
                <Menu
                  label={`More options for ${ex.exerciseName}`}
                  icon={<MoreHorizontal className="w-5 h-5" />}
                  items={[
                    {
                      label: 'Swap exercise',
                      icon: <ArrowLeftRight className="w-4 h-4" />,
                      onSelect: () => {
                        setSubstitutingExerciseIndex(exIdx);
                        setShowExerciseSelector(true);
                      }
                    },
                    ...(isBWCompatible
                      ? [{
                          label: isBW ? 'Use outside weight' : 'Use bodyweight',
                          icon: <PersonStanding className="w-4 h-4" />,
                          onSelect: () => handleToggleExerciseBodyweight(exIdx)
                        }]
                      : []),
                    {
                      label: 'Plate calculator',
                      icon: <Disc className="w-4 h-4" />,
                      onSelect: () => {
                        setPlateCalcInitialWeight(currentSets[0]?.weightKg || 60);
                        setShowPlateCalculator(true);
                      }
                    },
                    {
                      label: 'Remove exercise',
                      icon: <Trash2 className="w-4 h-4" />,
                      danger: true,
                      onSelect: () => handleRemoveExercise(exIdx)
                    }
                  ]}
                />
              </div>

              {/* The record has its own line from the start, so ticking a set never moves the rows below */}
              <div className={`mt-2 px-1 space-y-0.5 text-sm tabular-nums ${muted}`}>
                {last && (
                  <p>
                    Last time{' '}
                    <span className="text-slate-900 dark:text-slate-200">
                      {last.done.map(s => {
                        const isBWSet = isBW && (s.isBodyweight || s.weightKg === 0);
                        if (isBWSet) {
                          return s.weightKg > 0 ? `BW+${s.weightKg}×${s.reps}` : `BW×${s.reps}`;
                        }
                        return `${s.weightKg}×${s.reps}`;
                      }).join(', ')}
                    </span>
                  </p>
                )}
                <div className="sm:flex sm:gap-x-4 max-sm:space-y-0.5">
                  <p className={`flex items-center gap-1.5 min-w-0 ${exercisePR ? recordText : ''}`}>
                    <Trophy className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate first-letter:uppercase" title="Your personal record">
                      {newRecord
                        ? <><span className="max-[374px]:hidden">New </span>record {newRecord}</>
                        : exercisePR ? `PR ${exercisePR.label}` : 'No record yet'}
                    </span>
                  </p>
                  {aim && (
                    <p className="flex items-center gap-1.5 whitespace-nowrap text-blue-700 dark:text-blue-400">
                      <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                      Aim for {aimText(aim)}
                    </p>
                  )}
                </div>
              </div>

              {/* Sets */}
              <div className="mt-3">
                <SetRowHeadings isBW={isBW} />
                <div className="space-y-1.5">
                  {currentSets.map((set, setIdx) => {
                    const pr = records[setIdx];
                    return (
                      <React.Fragment key={set.id || setIdx}>
                        {undoSetRows(ex, isBW, setIdx)}
                        <SetRow
                          set={set}
                          exerciseName={ex.exerciseName}
                          isBW={isBW}
                          prevSet={hintFor(currentSets, setIdx, last?.hints || [])}
                          record={pr?.isPR ? pr.detail || (pr.prType === 'weight' ? 'Weight PR' : 'Rep PR') : undefined}
                          onChange={updates => handleUpdateSet(exIdx, setIdx, updates)}
                          onRemove={() => handleRemoveSet(exIdx, setIdx)}
                        />
                      </React.Fragment>
                    );
                  })}
                  {undoSetRows(ex, isBW, currentSets.length)}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" onClick={() => handleAddSet(exIdx)} className={`${btn.secondary} flex-1`}>
                    <Plus className="w-4 h-4" /> Add set
                  </button>
                  {/* The select lies over its own label, so the whole pill opens it and nothing is cut off */}
                  <span className="relative inline-flex items-center gap-1.5 min-h-11 px-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium whitespace-nowrap text-slate-700 dark:text-slate-300 transition-colors duration-150 has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-blue-500">
                    <Timer className="w-4 h-4" />
                    <span className="max-[374px]:sr-only">Rest</span> {restText(restSeconds)}
                    <ChevronDown className="w-3.5 h-3.5" />
                    <select
                      aria-label={`Target rest time for ${ex.exerciseName}`}
                      value={restSeconds}
                      onChange={e => handleUpdateExerciseRest(exIdx, parseInt(e.target.value) || 90)}
                      className={overlaySelect}
                      title="Rest countdown after each set"
                    >
                      {restChoices.map(sec => (
                        <option key={sec} value={sec}>Rest {restText(sec)}</option>
                      ))}
                    </select>
                  </span>
                </div>
              </div>
            </section>
          ];
        })}
        {undoRows(exercises.length)}
        {/* Always here, so a screen reader hears it change */}
        <p role="status" className="sr-only">{removalNews}</p>

        <button
          id="add-exercise-to-workout-btn"
          type="button"
          onClick={() => {
            setSubstitutingExerciseIndex(null);
            setShowExerciseSelector(true);
          }}
          className={`${exercises.length === 0 ? btn.primary : btn.secondary} w-full min-h-12`}
        >
          <Plus className="w-5 h-5" /> Add exercise
        </button>

        <div className="pt-2">
          <label htmlFor="workout-notes" className={`${label} px-1`}>Notes</label>
          <textarea
            id="workout-notes"
            rows={3}
            value={workoutNotes}
            onChange={e => setWorkoutNotes(e.target.value)}
            placeholder="How it felt, what to change next time"
            className={`${field} py-2.5 leading-relaxed [field-sizing:content] min-h-24 max-h-72`}
          />
        </div>

        <div className="flex justify-center pt-2">
          <button type="button" onClick={handleDiscard} className={btn.dangerQuiet}>
            Discard workout
          </button>
        </div>
      </main>

      {/* Rest countdown: at the bottom, where a thumb reaches it between sets */}
      {restTimerSeconds !== null && (
        <div
          className="sticky bottom-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 px-3 sm:px-6 -mb-[var(--safe-area-bottom)] pb-[max(0.5rem,var(--safe-area-bottom))] shadow-[0_-8px_24px_rgb(2_6_23/0.18)]"
          role="group"
          aria-label="Rest timer"
        >
          <div className="max-w-3xl mx-auto">
            <div className="h-1 -mx-3 sm:mx-0 bg-slate-200 dark:bg-slate-800 overflow-hidden" aria-hidden="true">
              <div
                className={`h-full origin-left transition-transform duration-250 ease-linear ${restOver ? 'bg-emerald-500' : 'bg-blue-600'}`}
                style={{
                  transform: `scaleX(${restOver ? 1 : Math.min(1, (restTimerSeconds || 0) / Math.max(1, restTimerTotal))})`
                }}
              />
            </div>
            <div className="flex items-center gap-1 sm:gap-2 pt-2">
              {restOver ? (
                <p role="status" className="flex-1 min-w-0 flex items-center gap-2 pl-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  <Check className="w-5 h-5 shrink-0" />
                  Rest is over
                </p>
              ) : (
                <>
                  <button
                    id="pause-rest-btn"
                    type="button"
                    onClick={toggleRestPause}
                    className={`${iconBtn} w-11 h-11`}
                    title={isRestPaused ? 'Resume rest countdown' : 'Pause rest countdown'}
                    aria-label={isRestPaused ? 'Resume rest countdown' : 'Pause rest countdown'}
                  >
                    {isRestPaused ? <Play className="w-5 h-5 fill-current" /> : <Pause className="w-5 h-5" />}
                  </button>
                  <p className="flex-1 min-w-0 leading-none">
                    <span className="text-2xl font-bold tabular-nums">{clockText(restTimerSeconds || 0)}</span>
                    <span className={`ml-2 text-sm ${muted}`}>{isRestPaused ? 'Paused' : 'Rest'}</span>
                  </p>
                </>
              )}
              <button onClick={() => addRestSeconds(30)} className={`${btn.secondary} px-3`} title="Add 30 seconds">
                +30 s
              </button>
              <button
                type="button"
                onClick={() => {
                  restFocusRef.current = 'start-rest-btn';
                  dismissRestTimer();
                }}
                className={`${btn.quiet} min-h-11`}
                title="Dismiss rest countdown"
              >
                {restOver ? 'Close' : 'Skip'}
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-7 gap-1">
              {REST_CHOICES.map(sec => {
                const on = restTimerTotal === sec && !restOver;
                return (
                  <button
                    key={sec}
                    onClick={() => startRestTimer(sec)}
                    aria-pressed={on}
                    className={`min-h-11 rounded-lg text-sm max-sm:text-xs leading-tight font-medium tabular-nums transition-colors duration-150 cursor-pointer ${
                      on
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                    title={`Start a rest of ${restText(sec)}`}
                  >
                    {restLines(sec)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {showDatePickerModal && (
        <Modal
          title="Date and time"
          description="Change this if you are logging a workout you did earlier."
          size="sm"
          dismissible
          onClose={() => setShowDatePickerModal(false)}
          footer={
            <button onClick={() => setShowDatePickerModal(false)} className={`${btn.primary} w-full`}>
              Done
            </button>
          }
        >
          <label htmlFor="workout-datetime" className={label}>Started at</label>
          <input
            id="workout-datetime"
            type="datetime-local"
            value={workoutDateTime}
            onChange={e => setWorkoutDateTime(e.target.value)}
            className={field}
          />
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setWorkoutDateTime(toDateTimeLocal(new Date()))} className={`${btn.secondary} flex-1`}>
              Now
            </button>
            <button
              type="button"
              onClick={() => setWorkoutDateTime(toDateTimeLocal(new Date(Date.now() - 24 * 60 * 60 * 1000)))}
              className={`${btn.secondary} flex-1`}
            >
              Yesterday
            </button>
          </div>
        </Modal>
      )}

      {showFinishModal && !somethingDone && (
        <Modal
          title="No sets marked done"
          description="Tap the check mark on the sets you did, then finish. Nothing you typed is lost."
          dismissible
          onClose={() => setShowFinishModal(false)}
          footer={
            // Discard is not where the next window has its own Discard, so a double tap can't answer that one
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowFinishModal(false);
                  setDiscardQuestion('asked');
                }}
                className={`${btn.dangerQuiet} min-h-11 flex-1`}
              >
                Discard
              </button>
              <button type="button" onClick={() => setShowFinishModal(false)} className={`${btn.primary} flex-1`}>
                Keep training
              </button>
            </div>
          }
        />
      )}

      {showFinishModal && somethingDone && (
        <Modal
          title="Finish workout"
          dismissible
          closeDisabled={isSavingWorkout}
          onClose={() => setShowFinishModal(false)}
          footer={
            <>
              {saveError && (
                <p role="alert" className="mb-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 text-sm">
                  {saveError}
                </p>
              )}
              <div className="flex gap-2">
                <button onClick={() => setShowFinishModal(false)} disabled={isSavingWorkout} className={`${btn.secondary} flex-1`}>
                  Keep training
                </button>
                <button
                  id="confirm-finish-workout-btn"
                  onClick={handleCompleteWorkout}
                  disabled={isSavingWorkout}
                  className={`${btn.primary} flex-1`}
                >
                  {isSavingWorkout ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving...
                  </>
                ) : (
                  'Save workout'
                )}
              </button>
            </div>
            </>
          }
        >
          <label htmlFor="finish-workout-name" className={label}>Name</label>
          <div className="flex gap-2">
            <input
              id="finish-workout-name"
              type="text"
              value={workoutName}
              disabled={isSavingWorkout}
              onChange={e => typeName(e.target.value)}
              className={field}
              placeholder="For example, chest and back"
            />
            {exercises.length > 0 && (
              <button
                type="button"
                disabled={isSavingWorkout}
                onClick={() => {
                  setWorkoutName(suggestName());
                  setNameTyped(false);
                }}
                className={btn.secondary}
                title="Name it after the muscles you trained"
              >
                Suggest
              </button>
            )}
          </div>

          <dl className="mt-4 divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {finishRows.map(({ name, value, lines, warn }) => (
              <div key={name} className="py-2.5">
                <div className="flex justify-between gap-4">
                  <dt className={`shrink-0 ${warn ? 'text-amber-700 dark:text-amber-400' : muted}`}>{name}</dt>
                  <dd className={`font-semibold tabular-nums text-right ${warn ? 'text-amber-700 dark:text-amber-400' : ''}`}>
                    {value}
                  </dd>
                </div>
                {lines?.map((line, i) => (
                  <dd key={i} className={`mt-1 tabular-nums ${recordText}`}>{line}</dd>
                ))}
              </div>
            ))}
          </dl>
        </Modal>
      )}

      {showExerciseSelector && (
        <ExerciseSelectorModal
          onSelect={handleAddExercise}
          onClose={() => {
            setShowExerciseSelector(false);
            setSubstitutingExerciseIndex(null);
          }}
          title={substitutingExerciseIndex !== null ? 'Swap exercise' : 'Add exercise'}
          previousWorkouts={previousWorkouts}
          currentWorkoutId={workoutIdRef.current}
        />
      )}

      {showPlateCalculator && (
        <PlateCalculatorModal
          initialWeight={plateCalcInitialWeight}
          unit="kg"
          onClose={() => setShowPlateCalculator(false)}
        />
      )}

      {discardQuestion && (
        <Modal
          title={`Discard ${workoutName.trim() || 'this workout'}?`}
          description={`${discardQuestion === 'empty' ? 'Nothing would be left in this workout. ' : ''}Its sets, reps and time are deleted. This can't be undone.`}
          size="sm"
          role="alertdialog"
          dismissible
          onClose={() => setDiscardQuestion(null)}
          footer={
            <div className="flex gap-2">
              <button type="button" onClick={() => setDiscardQuestion(null)} className={`${btn.secondary} flex-1`}>
                Keep training
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscardQuestion(null);
                  discardNow();
                }}
                className={`${btn.danger} flex-1`}
              >
                Discard workout
              </button>
            </div>
          }
        />
      )}
    </div>
  );
};
