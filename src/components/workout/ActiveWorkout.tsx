import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {
  Workout,
  WorkoutExercise,
  WorkoutSet,
  Exercise,
  MuscleId
} from '../../types';
import { EXERCISES_MAP, canonicalExerciseId, isBodyweightExercise } from '../../lib/exerciseDatabase';
import {
  calculateProgressiveOverload
} from '../../lib/muscleMath';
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
  pauseSessionIfInactive
} from '../../lib/activeWorkoutStorage';
import { checkActiveSetPR } from '../../lib/prMath';
import { isGenericWorkoutName, suggestWorkoutName } from '../../lib/workoutRecommendation';
import { nativeHaptics } from '../../lib/nativeBridge';
import { ExerciseSelectorModal } from './ExerciseSelectorModal';
import { PlateCalculatorModal } from './PlateCalculatorModal';
import { SetRow, SetRowHeadings } from './SetRow';
import { countSets, withoutSet } from './removeSets';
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

const REST_CHOICES = [30, 60, 90, 120, 180, 300];
const restLabel = (seconds: number) =>
  seconds >= 120 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds}s`;

interface ActiveWorkoutProps {
  /** Whose workout this is. Render with key={ownerId}, so a change of account starts afresh. */
  ownerId: string;
  initialWorkout?: Partial<Workout>;
  previousWorkouts: Workout[];
  onFinishWorkout: (workout: Workout) => void | Promise<void>;
  onCancelWorkout: () => void;
  onMinimize?: () => void;
}

export const ActiveWorkout: React.FC<ActiveWorkoutProps> = ({
  ownerId,
  initialWorkout,
  previousWorkouts: allWorkouts,
  onFinishWorkout,
  onCancelWorkout,
  onMinimize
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

  // Rest Timer State
  const getInitialRestSeconds = () => {
    if (savedSession?.restEndTimestamp) {
      if (savedSession.isRestPaused && savedSession.restPausedRemaining) {
        return savedSession.restPausedRemaining;
      }
      const msLeft = savedSession.restEndTimestamp - Date.now();
      const secLeft = Math.ceil(msLeft / 1000);
      return secLeft > 0 ? secLeft : null;
    }
    return savedSession?.restTimerSeconds ?? null;
  };

  const [restTimerSeconds, setRestTimerSeconds] = useState<number | null>(getInitialRestSeconds);
  const [restTimerTotal, setRestTimerTotal] = useState<number>(savedSession?.restTimerTotal || 90);
  const [isRestPaused, setIsRestPaused] = useState<boolean>(savedSession?.isRestPaused || false);
  const [restCompletedNotice, setRestCompletedNotice] = useState<boolean>(false);

  const restEndTimestampRef = useRef<number | null>(savedSession?.restEndTimestamp ?? null);
  const restPausedRemainingRef = useRef<number | null>(savedSession?.restPausedRemaining ?? null);

  // Modals
  const [showExerciseSelector, setShowExerciseSelector] = useState(false);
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

  // Synchronize state to persistent localStorage
  const syncToStorage = useCallback(() => {
    const session: ActiveWorkoutSession = {
      id: workoutIdRef.current,
      userId: ownerId,
      name: workoutName,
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
      updatedAt: Date.now()
    };
    saveActiveWorkoutSession(session);
  }, [
    workoutName,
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

  // Close timer settings popover when clicking outside
  useEffect(() => {
    if (!showTimerSettings) return;
    const handleOutside = (e: PointerEvent) => {
      if (timerSettingsRef.current && !timerSettingsRef.current.contains(e.target as Node)) {
        setShowTimerSettings(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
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

  // Audio chime player for rest completion
  const playTimerChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.15, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration);
      };
      playTone(880, ctx.currentTime, 0.2);
      playTone(1174.66, ctx.currentTime + 0.16, 0.4);
    } catch {
      // audio context fallback
    }
  };

  // Rest Timer Countdown Effect: Wall-clock driven, immune to re-renders
  const isRestActive = restTimerSeconds !== null;
  useEffect(() => {
    if (!isRestActive || isRestPaused) return;

    const checkRestCountdown = () => {
      if (!restEndTimestampRef.current) return;
      const msLeft = restEndTimestampRef.current - Date.now();
      const secondsLeft = Math.ceil(msLeft / 1000);

      if (secondsLeft <= 0) {
        setRestTimerSeconds(0);
        restEndTimestampRef.current = null;
        setRestCompletedNotice(true);
        playTimerChime();
        nativeHaptics.heavy();
        try {
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate([150, 100, 250]);
          }
        } catch {
          // ignore
        }
      } else {
        setRestTimerSeconds(secondsLeft);
      }
    };

    checkRestCountdown();
    const interval = setInterval(checkRestCountdown, 250);

    const handleSync = () => {
      checkRestCountdown();
    };

    document.addEventListener('visibilitychange', handleSync);
    window.addEventListener('focus', handleSync);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleSync);
      window.removeEventListener('focus', handleSync);
    };
  }, [isRestActive, isRestPaused]);

  // Auto-dismiss rest completion banner after 5 seconds
  useEffect(() => {
    if (!restCompletedNotice) return;
    const timeout = setTimeout(() => {
      setRestCompletedNotice(false);
      setRestTimerSeconds(null);
    }, 5000);
    return () => clearTimeout(timeout);
  }, [restCompletedNotice]);

  const startRestTimer = (seconds: number) => {
    if (seconds <= 0) {
      dismissRestTimer();
      return;
    }
    const safeSec = Math.round(seconds);
    setRestTimerTotal(safeSec);
    setRestTimerSeconds(safeSec);
    setIsRestPaused(false);
    setRestCompletedNotice(false);
    restPausedRemainingRef.current = null;
    restEndTimestampRef.current = Date.now() + safeSec * 1000;
  };

  const addRestSeconds = (extraSeconds: number) => {
    setRestCompletedNotice(false);
    if (restTimerSeconds === null) {
      startRestTimer(extraSeconds);
      return;
    }
    if (isRestPaused) {
      const newRemaining = Math.max(1, (restPausedRemainingRef.current || restTimerSeconds) + extraSeconds);
      restPausedRemainingRef.current = newRemaining;
      setRestTimerSeconds(newRemaining);
      setRestTimerTotal(prev => prev + extraSeconds);
    } else {
      if (restEndTimestampRef.current) {
        restEndTimestampRef.current += extraSeconds * 1000;
      } else {
        restEndTimestampRef.current = Date.now() + (restTimerSeconds + extraSeconds) * 1000;
      }
      setRestTimerTotal(prev => prev + extraSeconds);
      const remaining = Math.max(1, Math.ceil((restEndTimestampRef.current - Date.now()) / 1000));
      setRestTimerSeconds(remaining);
    }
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
    setRestCompletedNotice(false);
    setIsRestPaused(false);
    restEndTimestampRef.current = null;
    restPausedRemainingRef.current = null;
  };

  const formatTime = (totalSeconds: number) => {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Find previous performance for progressive overload (excluding current workout)
  const getPreviousPerformance = (exerciseId: string, exerciseName: string) => {
    const normName = (exerciseName || '').trim().toLowerCase();
    const targetId = canonicalExerciseId(exerciseId);
    for (const w of previousWorkouts) {
      if (w.id === workoutIdRef.current) continue;
      const match = w.exercises?.find(
        e => canonicalExerciseId(e.exerciseId) === targetId || (normName && e.exerciseName?.trim().toLowerCase() === normName)
      );
      if (match && Array.isArray(match.sets) && match.sets.length > 0) {
        return match;
      }
    }
    return null;
  };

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
      return { label: `${bestWeight}kg × ${bestRepsAtMaxWeight}` };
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
      // Substitute existing exercise
      setExercises(prev => {
        const updated = [...prev];
        updated[substitutingExerciseIndex] = {
          ...updated[substitutingExerciseIndex],
          exerciseId: selected.id,
          exerciseName: selected.name,
          isBodyweight: isBW,
          sets: (updated[substitutingExerciseIndex].sets || []).map(s => ({
            ...s,
            isBodyweight: isBW,
            weightKg: isBW ? 0 : (s.weightKg || 0),
            reps: s.reps || 0
          }))
        };
        return updated;
      });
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

  /** Takes the change, or asks first when it would leave the workout empty: only a clear yes discards it */
  const keepOrAsk = (remaining: WorkoutExercise[]) => {
    if (countSets(remaining) === 0) setDiscardQuestion('empty');
    else setExercises(remaining);
  };

  const handleRemoveExercise = (index: number) => keepOrAsk(exercises.filter((_, i) => i !== index));

  const handleAddSet = (exerciseIndex: number) => {
    setExercises(prev => {
      const updated = [...prev];
      if (!Array.isArray(updated[exerciseIndex].sets)) {
        updated[exerciseIndex].sets = [];
      }
      const currentSets = updated[exerciseIndex].sets;
      const lastSet = currentSets[currentSets.length - 1];
      const newSetNumber = currentSets.length + 1;
      const def = EXERCISES_MAP[updated[exerciseIndex].exerciseId];
      const isBWCompatible = isBodyweightExercise(updated[exerciseIndex].exerciseId, updated[exerciseIndex].exerciseName, def?.equipment);
      const isBW = isBWCompatible ? (updated[exerciseIndex].isBodyweight ?? true) : false;
      const lastSetIsBW = lastSet ? (lastSet.isBodyweight ?? isBW) : isBW;

      currentSets.push({
        id: `s_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        setNumber: newSetNumber,
        type: 'normal',
        isBodyweight: isBW ? lastSetIsBW : false,
        weightKg: 0,
        reps: 0,
        completed: false
      });
      nativeHaptics.light();
      return updated;
    });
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
    setExercises(prev => {
      const updated = [...prev];
      const currentSet = { ...updated[exerciseIndex].sets[setIndex], ...updates };

      if (updates.completed === true) {
        currentSet.completedAt = new Date().toISOString();
        const targetRest = updated[exerciseIndex].targetRestSeconds || 90;
        startRestTimer(targetRest);
        if (currentSet.isPR) {
          nativeHaptics.success();
        } else {
          nativeHaptics.medium();
        }
      }

      updated[exerciseIndex].sets[setIndex] = currentSet;
      return updated;
    });
  };

  const handleRemoveSet = (exerciseIndex: number, setIndex: number) =>
    keepOrAsk(withoutSet(exercises, exerciseIndex, setIndex));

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

  // Calculated totals
  const stats = useMemo(() => {
    let volume = 0;
    let completedSets = 0;
    const targetedMuscles = new Set<MuscleId>();

    exercises.forEach(ex => {
      const def = EXERCISES_MAP[ex.exerciseId];
      const setsArr = Array.isArray(ex?.sets) ? ex.sets : [];
      setsArr.forEach(s => {
        if (s.completed && s.type !== 'warmup') {
          volume += (s.weightKg || 0) * (s.reps || 0);
          completedSets++;
          if (def?.muscles) {
            def.muscles.forEach(m => targetedMuscles.add(m.muscleId));
          }
        }
      });
    });

    return {
      volume: Math.round(volume),
      completedSets,
      musclesCount: targetedMuscles.size,
      targetedMuscles: Array.from(targetedMuscles)
    };
  }, [exercises]);

  // Compute live PR count for the current session
  const totalSessionPRs = useMemo(() => {
    let count = 0;
    exercises.forEach(ex => {
      const setsArr = Array.isArray(ex?.sets) ? ex.sets : [];
      setsArr.forEach((s, sIdx) => {
        if (s && s.completed) {
          const prior = setsArr.slice(0, sIdx).filter(ps => ps && ps.completed);
          const pr = checkActiveSetPR(s, ex.exerciseId, ex.exerciseName, previousWorkouts, prior);
          if (pr.isPR) count++;
        }
      });
    });
    return count;
  }, [exercises, previousWorkouts]);

  // Finish Workout
  const handleCompleteWorkout = async () => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSavingWorkout(true);
    setSaveError(null);

    try {
      nativeHaptics.success();
      const rawStart = new Date(workoutDateTime);
      const chosenStartDate = isNaN(rawStart.getTime()) ? new Date() : rawStart;
      const durationSeconds = Math.max(60, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 60);
      const completedDate = new Date(chosenStartDate.getTime() + durationSeconds * 1000);

      const finalExercises = exercises.map(ex => {
        const sets = Array.isArray(ex.sets) ? ex.sets : [];
        return {
          ...ex,
          sets: sets.map((s, sIdx) => {
            if (!s || !s.completed) return s;
            const prior = sets.slice(0, sIdx).filter(ps => ps && ps.completed);
            const pr = checkActiveSetPR(s, ex.exerciseId, ex.exerciseName, previousWorkouts, prior);
            if (pr.isPR) {
              return {
                ...s,
                isPR: true,
                prType: pr.prType
              };
            }
            return s;
          })
        };
      });

      const rawName = workoutName.trim();
      const resolvedName =
        isGenericWorkoutName(rawName) && finalExercises.length > 0
          ? suggestWorkoutName(finalExercises, previousWorkouts, EXERCISES_MAP)
          : (rawName || 'Upper');

      const finalWorkout: Workout = {
        id: workoutIdRef.current,
        userId: ownerId,
        name: resolvedName,
        startedAt: chosenStartDate.toISOString(),
        completedAt: completedDate.toISOString(),
        durationSeconds: durationSeconds,
        notes: workoutNotes,
        totalVolumeKg: stats.volume,
        totalSets: stats.completedSets,
        musclesTrained: stats.targetedMuscles,
        exercises: finalExercises,
        prCount: totalSessionPRs
      };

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

      await Promise.resolve(onFinishWorkout(finalWorkout));
    } catch (err) {
      console.error('[ActiveWorkout] Failed to save workout:', err);
      setSaveError('Could not save your workout. Please try again.');
      isSubmittingRef.current = false;
      setIsSavingWorkout(false);
    }
  };

  const parsedDate = new Date(workoutDateTime);
  const dateLabel = `${parsedDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}, ${parsedDate.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  const restIsOn = restTimerSeconds !== null || restCompletedNotice;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="sticky top-0 z-40 -mt-[var(--safe-area-top)] pt-[calc(0.5rem+var(--safe-area-top))] pb-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-x-1 sm:gap-x-2 gap-y-1">
          {onMinimize && (
            <button
              type="button"
              onClick={onMinimize}
              className={`${iconBtn} order-1 -ml-1`}
              title="Back to the app. The workout keeps running."
              aria-label="Minimize workout"
            >
              <ChevronDown className="w-6 h-6" />
            </button>
          )}
          <input
            type="text"
            value={workoutName}
            onChange={e => setWorkoutName(e.target.value)}
            className="order-2 flex-1 basis-0 min-w-0 h-11 px-2 rounded-lg bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-950 focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-base max-[359px]:text-sm max-[359px]:px-1 font-semibold truncate transition-colors duration-150"
            placeholder="Workout name"
            aria-label="Workout name"
          />

          <div className="order-4 sm:order-3 w-full sm:w-auto flex items-center gap-1">
            <button
              onClick={toggleWorkoutTimer}
              className={`${btn.quiet} max-sm:mr-auto tabular-nums ${isTimerRunning ? '' : 'text-amber-700 dark:text-amber-400'}`}
              title={isTimerRunning ? 'Pause workout clock' : 'Resume workout clock'}
              aria-label={`${isTimerRunning ? 'Pause' : 'Resume'} workout clock, ${formatTime(elapsedSeconds)}`}
            >
              {isTimerRunning ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0 fill-current" />}
              <span>{formatTime(elapsedSeconds)}</span>
              {!isTimerRunning && <span className="font-medium max-[360px]:sr-only">Paused</span>}
            </button>

            <button
              onClick={() => {
                if (restTimerSeconds === null && !restCompletedNotice) {
                  startRestTimer(90);
                } else if (restTimerSeconds !== null) {
                  toggleRestPause();
                }
              }}
              className={btn.quiet}
              title={restTimerSeconds === null ? 'Start a 90 second rest' : isRestPaused ? 'Resume rest' : 'Pause rest'}
            >
              <Timer className="w-4 h-4 shrink-0 max-[360px]:hidden" />
              Rest
            </button>

            <button
              onClick={() => {
                setPlateCalcInitialWeight(60);
                setShowPlateCalculator(true);
              }}
              className={btn.quiet}
              title="Work out which plates to load"
            >
              <Disc className="w-4 h-4 shrink-0 max-[360px]:hidden" />
              Plates
            </button>

            <div ref={timerSettingsRef} className="relative">
              <button
                type="button"
                onClick={() => setShowTimerSettings(value => !value)}
                className={iconBtn}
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
                      onClick={() => setShowTimerSettings(false)}
                      className={`${iconBtn} -mt-1 -mr-2`}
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
              if (exercises.length === 0) {
                setShowExerciseSelector(true);
                return;
              }
              if (isGenericWorkoutName(workoutName) && exercises.length > 0) {
                setWorkoutName(suggestWorkoutName(exercises, previousWorkouts, EXERCISES_MAP));
              }
              setShowFinishModal(true);
            }}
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
                : `Still training? The clock pauses in ${formatTime(inactivitySecondsLeft)}.`}
            </span>
            <div className="flex items-center gap-2 shrink-0 ml-auto">
              {autoPausedForInactivity ? (
                <button type="button" onClick={toggleWorkoutTimer} className={btn.primary}>
                  Resume clock
                </button>
              ) : (
                <>
                  <button type="button" onClick={toggleWorkoutTimer} className={btn.quiet}>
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
          <p className="flex gap-3 tabular-nums">
            <span>
              <strong className="font-semibold text-slate-900 dark:text-white">{stats.completedSets}</strong>{' '}
              {stats.completedSets === 1 ? 'set' : 'sets'}
            </span>
            <span>
              <strong className="font-semibold text-slate-900 dark:text-white">{stats.volume.toLocaleString()}</strong> kg
            </span>
            <span>
              <strong className="font-semibold text-slate-900 dark:text-white">{stats.musclesCount}</strong>{' '}
              {stats.musclesCount === 1 ? 'muscle' : 'muscles'}
            </span>
          </p>
        </div>

        {exercises.length === 0 && (
          <div className="py-12 text-center">
            <h2 className={sectionTitle}>No exercises yet</h2>
            <p className={`mt-1 text-sm ${muted}`}>Add your first one to start logging sets.</p>
          </div>
        )}

        {exercises.map((ex, exIdx) => {
          const def = EXERCISES_MAP[ex.exerciseId];
          const isBWCompatible = isBodyweightExercise(ex.exerciseId, ex.exerciseName, def?.equipment);
          const isBW = isBWCompatible ? (ex.isBodyweight ?? true) : false;
          const prev = getPreviousPerformance(ex.exerciseId, ex.exerciseName);
          const prevSets = Array.isArray(prev?.sets) ? prev.sets : [];
          // Only for the "Last time" line: hints match sets by position, so they need the full list
          const prevDone = prevSets.filter(s => s && s.completed !== false);
          const overloadAdvice = prev && prevSets.length > 0
            ? calculateProgressiveOverload(prevSets.map(s => ({ weightKg: s.weightKg, reps: s.reps })))
            : null;
          const exercisePR = getExercisePR(ex.exerciseId, ex.exerciseName, isBW);
          const currentSets = Array.isArray(ex.sets) ? ex.sets : [];
          const restSeconds = ex.targetRestSeconds || 90;

          return (
            <section key={ex.id || exIdx} className={`${card} p-3 sm:p-4`} aria-label={ex.exerciseName}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 pl-1">
                  <h2 className="text-base font-semibold leading-snug wrap-anywhere">{ex.exerciseName}</h2>
                  <p className={`text-sm first-letter:uppercase ${muted}`}>
                    {def?.category || 'Strength'},{' '}
                    {def?.equipment ? def.equipment.replace(/_/g, ' ') : isBW ? 'bodyweight' : 'barbell'}
                  </p>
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

              {(prevDone.length > 0 || exercisePR) && (
                <div className={`mt-2 px-1 space-y-0.5 text-sm tabular-nums ${muted}`}>
                  {prevDone.length > 0 && (
                    <p>
                      Last time{' '}
                      <span className="text-slate-900 dark:text-slate-200">
                        {prevDone.map(s => {
                          const isBWSet = isBW && (s.isBodyweight || s.weightKg === 0);
                          if (isBWSet) {
                            return s.weightKg > 0 ? `BW+${s.weightKg}×${s.reps}` : `BW×${s.reps}`;
                          }
                          return `${s.weightKg}×${s.reps}`;
                        }).join(', ')}
                      </span>
                    </p>
                  )}
                  <p className="flex flex-wrap gap-x-4">
                    {exercisePR && (
                      <span className={`inline-flex items-center gap-1.5 ${recordText}`} title="Your personal record">
                        <Trophy className="w-3.5 h-3.5 shrink-0" />
                        PR {exercisePR.label}
                      </span>
                    )}
                    {overloadAdvice && overloadAdvice.strategy !== 'maintain_and_consolidate' && (
                      <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400" title={overloadAdvice.badge}>
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        Aim for {isBW && overloadAdvice.recommendedWeightKg === 0 ? 'BW' : `${overloadAdvice.recommendedWeightKg}kg`} × {overloadAdvice.recommendedReps}
                      </span>
                    )}
                  </p>
                </div>
              )}

              {/* Sets */}
              <div className="mt-3">
                <SetRowHeadings isBW={isBW} />
                <div className="space-y-1.5">
                  {currentSets.map((set, setIdx) => {
                    const priorSetsCompleted = currentSets.slice(0, setIdx).filter(ps => ps && ps.completed);
                    const pr = set.completed
                      ? checkActiveSetPR(set, ex.exerciseId, ex.exerciseName, previousWorkouts, priorSetsCompleted)
                      : null;
                    return (
                      <SetRow
                        key={set.id || setIdx}
                        set={set}
                        exerciseName={ex.exerciseName}
                        isBW={isBW}
                        prevSet={prevSets[setIdx]}
                        record={pr?.isPR ? pr.detail || (pr.prType === 'weight' ? 'Weight PR' : 'Rep PR') : undefined}
                        onChange={updates => handleUpdateSet(exIdx, setIdx, updates)}
                        onRemove={() => handleRemoveSet(exIdx, setIdx)}
                      />
                    );
                  })}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" onClick={() => handleAddSet(exIdx)} className={`${btn.secondary} flex-1`}>
                    <Plus className="w-4 h-4" /> Add set
                  </button>
                  {/* The select lies over its own label, so the whole pill opens it and nothing is cut off */}
                  <span className="relative inline-flex items-center gap-1.5 min-h-11 px-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium whitespace-nowrap text-slate-700 dark:text-slate-300 transition-colors duration-150 has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-blue-500">
                    <Timer className="w-4 h-4" />
                    Rest {restLabel(restSeconds)}
                    <ChevronDown className="w-3.5 h-3.5" />
                    <select
                      aria-label={`Target rest time for ${ex.exerciseName}`}
                      value={restSeconds}
                      onChange={e => handleUpdateExerciseRest(exIdx, parseInt(e.target.value) || 90)}
                      className={overlaySelect}
                      title="Rest countdown after each set"
                    >
                      {REST_CHOICES.map(sec => (
                        <option key={sec} value={sec}>Rest {restLabel(sec)}</option>
                      ))}
                    </select>
                  </span>
                </div>
              </div>
            </section>
          );
        })}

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
          <button type="button" onClick={() => setDiscardQuestion('asked')} className={btn.dangerQuiet}>
            Discard workout
          </button>
        </div>
      </main>

      {/* Rest countdown: at the bottom, where a thumb reaches it between sets */}
      {restIsOn && (
        <div
          className="sticky bottom-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 px-3 sm:px-6 -mb-[var(--safe-area-bottom)] pb-[max(0.5rem,var(--safe-area-bottom))] shadow-[0_-8px_24px_rgb(2_6_23/0.18)]"
          role="group"
          aria-label="Rest timer"
        >
          <div className="max-w-3xl mx-auto">
            <div className="h-1 -mx-3 sm:mx-0 bg-slate-200 dark:bg-slate-800 overflow-hidden" aria-hidden="true">
              <div
                className={`h-full origin-left transition-transform duration-250 ease-linear ${restCompletedNotice ? 'bg-emerald-500' : 'bg-blue-600'}`}
                style={{
                  transform: `scaleX(${restCompletedNotice ? 1 : Math.min(1, (restTimerSeconds || 0) / Math.max(1, restTimerTotal))})`
                }}
              />
            </div>
            <div className="flex items-center gap-1 sm:gap-2 pt-2">
              {restCompletedNotice ? (
                <p role="status" className="flex-1 min-w-0 flex items-center gap-2 pl-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  <Check className="w-5 h-5 shrink-0" />
                  Rest over, next set
                </p>
              ) : (
                <>
                  <button
                    onClick={toggleRestPause}
                    className={`${iconBtn} w-11 h-11`}
                    title={isRestPaused ? 'Resume rest countdown' : 'Pause rest countdown'}
                    aria-label={isRestPaused ? 'Resume rest countdown' : 'Pause rest countdown'}
                  >
                    {isRestPaused ? <Play className="w-5 h-5 fill-current" /> : <Pause className="w-5 h-5" />}
                  </button>
                  <p className="flex-1 min-w-0 leading-none">
                    <span className="text-2xl font-bold tabular-nums">{formatTime(restTimerSeconds || 0)}</span>
                    <span className={`ml-2 text-sm ${muted}`}>{isRestPaused ? 'Paused' : 'Rest'}</span>
                  </p>
                </>
              )}
              <button onClick={() => addRestSeconds(30)} className={`${btn.secondary} px-3`} title="Add 30 seconds">
                +30s
              </button>
              <button onClick={dismissRestTimer} className={`${btn.quiet} min-h-11`} title="Dismiss rest countdown">
                {restCompletedNotice ? 'Close' : 'Skip'}
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-6 gap-1">
              {REST_CHOICES.map(sec => {
                const on = restTimerTotal === sec && !restCompletedNotice;
                return (
                  <button
                    key={sec}
                    onClick={() => startRestTimer(sec)}
                    aria-pressed={on}
                    className={`min-h-10 rounded-lg text-sm font-medium tabular-nums transition-colors duration-150 cursor-pointer ${
                      on
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                    title={`Start a rest of ${sec >= 120 ? `${sec / 60} minutes` : `${sec} seconds`}`}
                  >
                    {restLabel(sec)}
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

      {showFinishModal && (
        <Modal
          title="Finish workout"
          dismissible
          closeDisabled={isSavingWorkout}
          onClose={() => setShowFinishModal(false)}
          footer={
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
          }
        >
          <label htmlFor="finish-workout-name" className={label}>Name</label>
          <div className="flex gap-2">
            <input
              id="finish-workout-name"
              type="text"
              value={workoutName}
              disabled={isSavingWorkout}
              onChange={e => setWorkoutName(e.target.value)}
              className={field}
              placeholder="For example, chest and back"
            />
            {exercises.length > 0 && (
              <button
                type="button"
                disabled={isSavingWorkout}
                onClick={() => setWorkoutName(suggestWorkoutName(exercises, previousWorkouts, EXERCISES_MAP))}
                className={btn.secondary}
                title="Name it after the muscles you trained"
              >
                Suggest
              </button>
            )}
          </div>

          <dl className="mt-4 divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {[
              ['Date', dateLabel],
              ['Sets done', String(stats.completedSets)],
              ['Weight lifted', `${stats.volume.toLocaleString()} kg`]
            ].map(([name, value]) => (
              <div key={name} className="flex justify-between gap-4 py-2.5">
                <dt className={muted}>{name}</dt>
                <dd className="font-semibold tabular-nums text-right">{value}</dd>
              </div>
            ))}
          </dl>

          {saveError && (
            <p role="alert" className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 text-sm">
              {saveError}
            </p>
          )}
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
                  clearActiveWorkoutSession(ownerId, workoutIdRef.current);
                  onCancelWorkout();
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
