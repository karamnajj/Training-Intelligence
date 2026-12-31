import React, { useState, useEffect, useMemo, useCallback, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import {
  Workout,
  WorkoutExercise,
  WorkoutTemplate,
  UserProfile,
  PersonalRecord,
  MuscleExposureData,
  TrainingRadar,
  AIWorkoutPlan,
  MuscleId,
  Exercise
} from './types';
import { dropEmptyEntries } from './lib/dropEmptyEntries';
import { api, isGuestMode, toAuthUser, GUEST_USER, GUEST_USER_ID, SyncState } from './lib/api';
import { calculateMuscleExposures, buildTrainingRadar, generateRecommendedWorkoutSession } from './lib/muscleMath';
import { computePersonalRecords, sortWorkoutsNewestFirst } from './lib/personalRecords';
import { EXERCISES_MAP, isBodyweightExercise } from './lib/exerciseDatabase';
import { auth, subscribeToFirebaseAuth } from './lib/firebase';
import {
  getActiveWorkoutSession,
  clearActiveWorkoutSession,
  assertSessionOwner,
  assignSessionFromOlderVersion,
  isNewAccount,
  moveGuestSession,
  reclaimUnassignedSession,
  createAndSaveActiveSession,
  sessionToPartialWorkout,
  ActiveWorkoutSession
} from './lib/activeWorkoutStorage';

// Components
const dashboardScreen = createScreen(() => import('./components/dashboard/Dashboard').then(m => m.Dashboard));
const workoutScreen = createScreen(() => import('./components/workout/ActiveWorkout').then(m => m.ActiveWorkout));
const pickerScreen = createScreen(() => import('./components/workout/ExerciseSelectorModal').then(m => m.ExerciseSelectorModal));
const aiScreen = createScreen(() => import('./components/ai/AITrainer').then(m => m.AITrainer));
const historyScreen = createScreen(() => import('./components/history/HistoryView').then(m => m.HistoryView));
const analyticsScreen = createScreen(() => import('./components/analytics/AnalyticsView').then(m => m.AnalyticsView));
const templatesScreen = createScreen(() => import('./components/templates/TemplatesView').then(m => m.TemplatesView));
/** In the order they matter if the connection drops: logging and finishing a workout first */
const ALL_SCREENS: Screen<unknown>[] = [
  dashboardScreen, workoutScreen, historyScreen, pickerScreen, templatesScreen, analyticsScreen, aiScreen
];
import { ScreenSlot } from './components/screens/ScreenSlot';
import { Screen, checkRelease, createScreen, forgetReload, hasTypedText, preloadScreens, reloadOnce } from './components/screens/screenLoader';
import { ProfileModal } from './components/profile/ProfileModal';
import { AuthModal } from './components/auth/AuthModal';
import { WelcomeAuthView } from './components/auth/WelcomeAuthView';
import { ReplaceWorkoutModal } from './components/workout/ReplaceWorkoutModal';
import { hasLoggedOrEditedSets, rememberStartingSets } from './components/workout/workoutInProgress';
import { ThemePaletteModal } from './components/theme/ThemePaletteModal';
import { AuthUser } from './types';
import { formatAthleteName } from './lib/nameUtils';
import { initGA, trackPageView, trackWorkoutStarted, trackWorkoutCompleted } from './lib/analytics';
import { initNativeApp } from './lib/nativeBridge';
import { DEFAULT_USER_PROFILE } from './lib/seedData';
import { ThemePaletteId, getSavedThemePalette, applyThemePalette } from './lib/theme';
import {
  applyTrainingGoal,
  buildPlanFromPreviousWorkout,
  computeAdaptiveRecommendation,
  isGenericWorkoutName,
  readWorkoutPreference,
  recordWorkoutChoice,
  rememberLastSuggestedWorkout,
  suggestWorkoutName
} from './lib/workoutRecommendation';

// Icons
import {
  Activity,
  BarChart3,
  Bookmark,
  Calendar,
  ChevronDown,
  Cloud,
  CloudAlert,
  CloudCheck,
  CloudOff,
  Dumbbell,
  Loader2,
  LogOut,
  MessageCircle,
  Moon,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
  Users,
  X
} from 'lucide-react';
import { Menu } from './components/ui/Menu';
import { btn, iconBtn, muted } from './components/ui/styles';

const LOADING_NOTE = (text: string) => (
  <p role="status" className={`flex items-center justify-center gap-2 py-24 text-sm ${muted}`}>
    <Loader2 className="w-4 h-4 animate-spin" />
    {text}
  </p>
);
const SECTION_LOADING = LOADING_NOTE('Loading…');

type Tab = 'dashboard' | 'workout' | 'ai' | 'history' | 'analytics' | 'templates';

/** The five tabs, in the same order and with the same names on every width */
const TABS: { tab: Tab; name: string; icon: typeof Activity }[] = [
  { tab: 'dashboard', name: 'Body', icon: Activity },
  { tab: 'ai', name: 'Coach', icon: MessageCircle },
  { tab: 'templates', name: 'Routines', icon: Bookmark },
  { tab: 'history', name: 'History', icon: Calendar },
  { tab: 'analytics', name: 'Stats', icon: BarChart3 }
];

const SAVE_FAILED_PREFIX = "Couldn't save this workout";

const SYNC_STATUS: Record<SyncState, { label: string; icon: typeof Cloud; tone: string; title: string }> = {
  saved: { label: 'Synced', icon: CloudCheck, tone: '', title: 'Everything is saved to the cloud. Tap to sync now.' },
  saving: { label: 'Syncing...', icon: RefreshCw, tone: '', title: 'Saving your latest changes to the cloud.' },
  offline: { label: 'Offline', icon: CloudOff, tone: 'text-amber-700 dark:text-amber-400', title: 'You are offline. Changes are kept on this device and upload when you are back online.' },
  failed: { label: 'Not saved', icon: CloudAlert, tone: 'text-rose-700 dark:text-rose-400', title: 'Some changes have not reached the cloud yet. Tap to try again.' },
  guest: { label: 'Demo', icon: Cloud, tone: '', title: 'Guest demo data stays on this device only.' }
};

interface WorkoutStart {
  name: string;
  notes?: string;
  exercises: WorkoutExercise[];
  /** Analytics: name and source, when this kind of start is tracked */
  tracked?: [name: string, source: string];
  /** What the suggestions should learn from this start, if anything */
  choice?: Pick<Workout, 'name' | 'musclesTrained'>;
}

/** Who this tab is signed in as at this moment, which can be ahead of what is on screen. */
function signedInId(): string | null {
  if (isGuestMode()) return GUEST_USER_ID;
  return auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.uid : null;
}

export function App() {
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');

  // Authentication State
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const currentUserRef = useRef<AuthUser | null>(null);
  currentUserRef.current = currentUser;
  const [coachView, setCoachView] = useState<'chat' | 'tools'>('chat');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup' | 'switch'>('signin');

  // Application Data States (live from Firestore; PRs, muscles and radar are derived)
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const personalRecords = useMemo<PersonalRecord[]>(() => computePersonalRecords(workouts), [workouts]);
  const musclesData = useMemo<Record<MuscleId, MuscleExposureData> | null>(
    () => (currentUser ? calculateMuscleExposures(workouts, EXERCISES_MAP) : null),
    [workouts, currentUser]
  );
  const radar = useMemo<TrainingRadar | null>(
    () => (currentUser ? buildTrainingRadar(workouts, EXERCISES_MAP) : null),
    [workouts, currentUser]
  );
  const [authReady, setAuthReady] = useState(false);
  const [dataEpoch, setDataEpoch] = useState(0);
  const loadedForUserRef = useRef<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('saving');

  // Suggested workout, adapted to this athlete's history and choices (kept per account)
  const [preferenceVersion, setPreferenceVersion] = useState(0);
  const adaptiveRec = useMemo(() => {
    if (!radar || !musclesData) return null;
    return computeAdaptiveRecommendation(
      radar,
      musclesData,
      readWorkoutPreference(currentUser?.id),
      workouts,
      profile?.primaryGoal
    );
  }, [radar, musclesData, workouts, currentUser?.id, profile?.primaryGoal, preferenceVersion]);
  const recommendationRadar = adaptiveRec?.radar || radar;

  // Active workout staging state (restored as soon as we know who is signed in)
  const [activeWorkoutData, setActiveWorkoutData] = useState<Partial<Workout> | null>(null);

  // Snapshot of persisted workout session for floating resume banner across tabs
  const [persistedSession, setPersistedSession] = useState<ActiveWorkoutSession | null>(null);

  // Modals & Preferences
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showMobileWorkoutMenu, setShowMobileWorkoutMenu] = useState(false);
  const [showMusclePickerToStart, setShowMusclePickerToStart] = useState(false);
  // A start waiting for the athlete to decide about the workout already in progress
  const [pendingStart, setPendingStart] = useState<{ next: WorkoutStart; currentName: string } | null>(null);
  const [showPaletteModal, setShowPaletteModal] = useState(false);
  const [currentPalette, setCurrentPalette] = useState<ThemePaletteId>(() => getSavedThemePalette());
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isManualSyncing, setIsManualSyncing] = useState(false);

  // Re-attach the live data subscription (used after sign-in, restore, manual sync)
  const loadData = useCallback(async () => {
    setDataEpoch(e => e + 1);
  }, []);

  // 1. Who is signed in? Firebase restores the session by itself on every launch.
  const authReadyRef = useRef(false);
  const wasAnonymousRef = useRef(false); // a guest who hasn't signed out, even after a reload
  const adoptedByRef = useRef<string | null>(null);
  useEffect(() => {
    return subscribeToFirebaseAuth(fbUser => {
      const memberId = fbUser && !fbUser.isAnonymous ? fbUser.uid : null;
      if (!authReadyRef.current) {
        authReadyRef.current = true;
        assignSessionFromOlderVersion(memberId || (isGuestMode() ? GUEST_USER_ID : null));
      }
      if (fbUser && memberId) {
        const wasGuest = currentUserRef.current?.id === GUEST_USER_ID || wasAnonymousRef.current;
        if (wasGuest && isNewAccount(fbUser.metadata)) {
          moveGuestSession(GUEST_USER_ID, memberId);
          adoptedByRef.current = memberId;
        }
        reclaimUnassignedSession(memberId);
      }
      wasAnonymousRef.current = Boolean(fbUser?.isAnonymous);
      if (fbUser && !fbUser.isAnonymous) {
        try { localStorage.removeItem('training_intel_guest_mode'); } catch {}
        setCurrentUser(prev => (prev?.id === fbUser.uid ? prev : toAuthUser(fbUser)));
      } else if (isGuestMode()) {
        setCurrentUser(prev => (prev?.id === GUEST_USER_ID ? prev : GUEST_USER));
      } else {
        setCurrentUser(null);
      }
      setAuthReady(true);
    });
  }, []);

  // Each person has their own workout in progress. Whenever the account changes, here or in
  // another tab, put theirs on screen and the previous person's out of sight (it stays saved).
  const restoredOnLaunchRef = useRef(false);
  useLayoutEffect(() => {
    if (!authReady) return;
    const ownerId = currentUser?.id;
    if (ownerId && adoptedByRef.current === ownerId) {
      // The guest's open workout screen may have saved once more before it closed
      moveGuestSession(GUEST_USER_ID, ownerId);
      adoptedByRef.current = null;
    }
    const session = getActiveWorkoutSession(ownerId);
    const reopen = Boolean(session) && !restoredOnLaunchRef.current;
    restoredOnLaunchRef.current = true;
    setPersistedSession(session);
    setActiveWorkoutData(session ? sessionToPartialWorkout(session) : null);
    setPendingStart(null);
    setShowMusclePickerToStart(false);
    // A reload goes straight back to the workout; after signing in, the Resume banner offers it
    setActiveTab(tab => (reopen ? 'workout' : tab === 'workout' ? 'dashboard' : tab));
  }, [currentUser?.id, authReady]);

  // A different person: clear the last one's data before anything is drawn. The subscription below
  // fills it in again. A refresh for the same person never comes through here.
  const dataOwnerRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    const ownerId = currentUser?.id ?? null;
    if (dataOwnerRef.current === ownerId) return;
    // Messages belong to the person who was signed in; one that arrives during sign-in stays
    if (dataOwnerRef.current) setSyncNotice(null);
    dataOwnerRef.current = ownerId;
    setProfile(null);
    setWorkouts([]);
    setTemplates([]);
    setShowProfileModal(false);
    if (ownerId) setIsLoading(true);
  }, [currentUser?.id]);

  // 2. Stream that athlete's data (instant from the device cache, then live from the cloud)
  useEffect(() => {
    if (!currentUser) {
      loadedForUserRef.current = null;
      setIsLoading(!authReady);
      return;
    }
    // A refresh for the same athlete keeps the current screen; only a new athlete shows the spinner.
    // (Showing it on refresh unmounted History, whose auto-sync refreshed again: an endless flicker.)
    if (loadedForUserRef.current !== currentUser.id) setIsLoading(true);
    const unsubscribe = api.subscribeToData({
      onData: data => {
        // One damaged entry in an old record must not keep the app from opening
        setWorkouts(data.workouts.map(dropEmptyEntries));
        setTemplates(data.templates);
        if (data.profile) {
          setProfile(data.profile);
          const name = data.profile.name;
          if (name) setCurrentUser(prev => (prev && prev.username !== name ? { ...prev, username: name } : prev));
        }
        if (!data.loading) {
          loadedForUserRef.current = currentUser.id;
          setIsLoading(false);
        }
      },
      onError: err => {
        setSyncNotice(`Live sync problem: ${err.message}. Your data on this device is safe.`);
        setIsLoading(false);
      }
    });
    // Never leave the athlete on a spinner (e.g. first launch while offline)
    const spinnerGuard = setTimeout(() => setIsLoading(false), 8000);
    return () => {
      clearTimeout(spinnerGuard);
      unsubscribe();
    };
  }, [currentUser?.id, authReady, dataEpoch]);

  // 3. Surface any save the cloud rejected instead of failing silently
  useEffect(() => api.onSyncError(msg => setSyncNotice(msg)), []);
  useEffect(() => api.onTransferComplete(msg => setSyncNotice(msg)), []);

  // 4. What the cloud button shows: "Synced" only when the cloud has confirmed everything
  useEffect(() => api.onSyncState(setSyncState), [currentUser?.id]);

  // 5. Remember what was suggested, once the workouts on screen belong to this athlete
  useEffect(() => {
    const uid = currentUser?.id;
    const title = recommendationRadar?.suggestedFocusToday?.title;
    if (uid && title && loadedForUserRef.current === uid) rememberLastSuggestedWorkout(uid, title);
  }, [currentUser?.id, isLoading, recommendationRadar?.suggestedFocusToday?.title]);

  // Native Capacitor Bridge initialization (Android back button, status bar, splash screen)
  useEffect(() => {
    initNativeApp(() => {
      if (pendingStart) {
        setPendingStart(null);
        return true;
      }
      if (showProfileModal) {
        setShowProfileModal(false);
        return true;
      }
      if (showPaletteModal) {
        setShowPaletteModal(false);
        return true;
      }
      if (showMusclePickerToStart) {
        setShowMusclePickerToStart(false);
        return true;
      }
      if (showMobileWorkoutMenu) {
        setShowMobileWorkoutMenu(false);
        return true;
      }
      if (showAuthModal) {
        setShowAuthModal(false);
        return true;
      }
      if (activeTab === 'workout') {
        setPersistedSession(getActiveWorkoutSession(currentUser?.id));
        setActiveTab('dashboard');
        return true;
      }
      if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
        return true;
      }
      return false;
    });
  }, [pendingStart, showProfileModal, showPaletteModal, showMusclePickerToStart, showMobileWorkoutMenu, showAuthModal, activeTab, currentUser?.id]);


  // Fetch the screens that haven't been opened yet, so they also work offline
  useEffect(() => preloadScreens(ALL_SCREENS, forgetReload), []);
  const workoutScreenFailed = useSyncExternalStore(workoutScreen.subscribe, () => workoutScreen.get().failed);

  // A screen that can't be fetched while the server answers: usually a new release has replaced
  // the files this tab knows. Reload then, but only when that can't lose anything.
  const canReloadRef = useRef(false);
  canReloadRef.current = Boolean(
    currentUser &&
      currentUser.id !== GUEST_USER_ID && // the demo lives in this tab only
      syncState === 'saved' &&
      (!activeWorkoutData || getActiveWorkoutSession(currentUser.id))
  );
  const handleScreenFailed = useCallback(async (byHand: boolean) => {
    const release = await checkRelease();
    if (release === 'unreachable' || (release === 'same' && !byHand)) return;
    if (canReloadRef.current && !hasTypedText()) reloadOnce();
  }, []);

  // Google Analytics 4 (GA4) - Initialize tag on mount
  useEffect(() => {
    initGA();
  }, []);

  // Google Analytics 4 (GA4) - Track view changes
  useEffect(() => {
    const tabTitles: Record<string, string> = {
      dashboard: 'Dashboard',
      workout: 'Log Workout',
      ai: 'AI Coach',
      history: 'Workout History',
      analytics: 'Analytics & Overload',
      templates: 'Workout Templates'
    };
    setShowMobileWorkoutMenu(false); // so it isn't still open on coming back to this tab
    trackPageView(activeTab, `Training Intelligence | ${tabTitles[activeTab] || activeTab}`);
  }, [activeTab]);

  // Isolate scroll position per tab so scrolling in one page never scrolls another page
  const tabScrollPositions = React.useRef<Record<string, number>>({});
  const activeTabRef = React.useRef(activeTab);

  useEffect(() => {
    activeTabRef.current = activeTab;
    const handleScroll = () => {
      tabScrollPositions.current[activeTabRef.current] =
        window.scrollY || document.documentElement.scrollTop || 0;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeTab]);

  useEffect(() => {
    const targetY = tabScrollPositions.current[activeTab] || 0;
    window.scrollTo({ top: targetY, behavior: 'instant' });
    const rafId = requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'instant' });
    });
    return () => cancelAnimationFrame(rafId);
  }, [activeTab]);

  // Dark mode HTML class toggle
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Color palette theme sync. Closing the profile form also drops a palette that was only tried out.
  useEffect(() => {
    applyThemePalette(currentPalette);
  }, [currentPalette, showProfileModal]);

  // Sync palette from profile when profile loads
  useEffect(() => {
    if (profile?.themePalette && profile.themePalette !== currentPalette) {
      setCurrentPalette(profile.themePalette as ThemePaletteId);
    }
  }, [profile?.themePalette]);

  // Periodic check for active workout session to keep floating banner in sync
  useEffect(() => {
    const checkActiveSession = () => {
      setPersistedSession(getActiveWorkoutSession(currentUser?.id));
    };
    checkActiveSession();
    const interval = setInterval(checkActiveSession, 2000);
    return () => clearInterval(interval);
  }, [activeTab, currentUser?.id]);

  // Warn if user attempts to refresh or close tab during an ongoing workout
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const activeSession = getActiveWorkoutSession(currentUser?.id);
      if (activeSession && activeSession.id) {
        e.preventDefault();
        e.returnValue = 'You have a workout in progress. Reloading will resume your session.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [currentUser?.id]);

  // Workout launching helpers
  const resumeActiveWorkout = () => {
    const session = getActiveWorkoutSession(currentUser?.id);
    setPersistedSession(session);
    if (!session) return;
    setActiveWorkoutData(sessionToPartialWorkout(session));
    setActiveTab('workout');
  };

  // Every new workout starts here, so none can silently replace one with logged sets.
  // `replaceCurrent` is only for the athlete's answer in ReplaceWorkoutModal.
  const startWorkout = (next: WorkoutStart, replaceCurrent = false) => {
    if (!currentUser) return;
    const current = getActiveWorkoutSession(currentUser.id);
    if (current && !replaceCurrent && hasLoggedOrEditedSets(current)) {
      setPendingStart({ next, currentName: current.name });
      return;
    }
    if (next.choice) {
      const lastWorkout = workouts.find(w => !!w.completedAt && !isGenericWorkoutName(w.name));
      recordWorkoutChoice(
        currentUser.id,
        next.choice,
        recommendationRadar?.suggestedFocusToday?.title,
        lastWorkout?.name
      );
      setPreferenceVersion(v => v + 1);
    }
    if (next.tracked) trackWorkoutStarted(...next.tracked);
    const newSession = createAndSaveActiveSession({
      userId: currentUser.id,
      name: next.name,
      notes: next.notes,
      startedAt: new Date().toISOString(),
      exercises: next.exercises
    });
    rememberStartingSets(newSession);
    setPersistedSession(newSession);
    setActiveWorkoutData(sessionToPartialWorkout(newSession));
    setActiveTab('workout');
  };

  const handleStartBlankWorkout = () => {
    if (getActiveWorkoutSession(currentUser?.id)) {
      resumeActiveWorkout();
      return;
    }
    const name = `Workout #${workouts.length + 1}`;
    startWorkout({
      name,
      tracked: [name, 'blank'],
      exercises: []
    });
  };

  const handleStartRecommendedWorkout = () => {
    if (!recommendationRadar) return;
    const rec = recommendationRadar.suggestedFocusToday;

    // If the suggested workout matches one of the user's previous workouts, launch that exact plan name & exercise lineup
    const matchingWorkout = adaptiveRec?.meta?.matchingWorkout;
    const basePlan = matchingWorkout
      ? buildPlanFromPreviousWorkout(matchingWorkout, recommendationRadar, rec.title)
      : generateRecommendedWorkoutSession(recommendationRadar);
    const plan = applyTrainingGoal(basePlan, profile?.primaryGoal);
    handleStartGeneratedPlan(plan, [rec?.title || 'Recommended Split', 'recommended']);
  };

  const handleStartTemplate = (template: WorkoutTemplate) => {
    const exercises: WorkoutExercise[] = template.exercises.map((e, idx) => {
      const isBW = isBodyweightExercise(e.exerciseId, e.exerciseName);
      return {
        id: `we_${Date.now()}_${idx}`,
        exerciseId: e.exerciseId,
        exerciseName: e.exerciseName,
        targetRestSeconds: e.restSeconds,
        isBodyweight: isBW,
        sets: Array.from({ length: e.targetSets || e.sets || 3 }).map((_, sIdx) => ({
          id: `s_${Date.now()}_${idx}_${sIdx}`,
          setNumber: sIdx + 1,
          type: 'normal',
          weightKg: 0,
          reps: 0,
          isBodyweight: isBW,
          completed: false
        }))
      };
    });
    startWorkout({
      name: template.name,
      tracked: [template.name, template.id],
      choice: { name: template.name, musclesTrained: [] },
      exercises
    });
  };

  const handleStartGeneratedPlan = (plan: AIWorkoutPlan, tracked?: WorkoutStart['tracked']) => {
    const exercises: WorkoutExercise[] = plan.exercises.map((e, idx) => {
      const isBW = isBodyweightExercise(e.exerciseId, e.exerciseName);
      return {
        id: `we_${Date.now()}_${idx}`,
        exerciseId: e.exerciseId,
        exerciseName: e.exerciseName,
        targetRestSeconds: e.restSeconds,
        isBodyweight: isBW,
        sets: Array.from({ length: e.sets || 3 }).map((_, sIdx) => ({
          id: `s_${Date.now()}_${idx}_${sIdx}`,
          setNumber: sIdx + 1,
          type: 'normal',
          isBodyweight: isBW,
          weightKg: 0,
          reps: 0,
          completed: false
        }))
      };
    });
    startWorkout({
      name: plan.name,
      tracked,
      choice: { name: plan.name, musclesTrained: [] },
      notes: plan.rationale,
      exercises
    });
  };

  const handleStartExerciseWorkout = (exercise: Exercise) => {
    const isBW = isBodyweightExercise(exercise.id, exercise.name);
    const workoutName = `${exercise.name} Workout`;
    startWorkout({
      name: workoutName,
      tracked: [workoutName, 'custom_exercise'],
      exercises: [
        {
          id: `we_${Date.now()}_0`,
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          targetRestSeconds: 90,
          isBodyweight: isBW,
          sets: [
            {
              id: `s_${Date.now()}_0_0`,
              setNumber: 1,
              type: 'normal',
              isBodyweight: isBW,
              weightKg: 0,
              reps: 0,
              completed: false
            },
            {
              id: `s_${Date.now()}_0_1`,
              setNumber: 2,
              type: 'normal',
              isBodyweight: isBW,
              weightKg: 0,
              reps: 0,
              completed: false
            },
            {
              id: `s_${Date.now()}_0_2`,
              setNumber: 3,
              type: 'normal',
              isBodyweight: isBW,
              weightKg: 0,
              reps: 0,
              completed: false
            }
          ]
        }
      ]
    });
  };

  const handleRepeatWorkout = (workout: Workout) => {
    const exercises = (workout.exercises || []).map((e: any) => {
      const isBWCompatible = isBodyweightExercise(e.exerciseId, e.exerciseName);
      const isBW = isBWCompatible ? (e.isBodyweight ?? true) : false;
      const rawSets: any[] = Array.isArray(e.sets)
        ? e.sets
        : (typeof e.sets === 'number'
          ? Array.from({ length: e.sets }).map((_, sIdx) => ({
              id: `s_${Date.now()}_${sIdx}`,
              setNumber: sIdx + 1,
              type: 'normal',
              isBodyweight: isBW,
              weightKg: 0,
              reps: 0,
              completed: false
            }))
          : (e.sets && typeof e.sets === 'object'
            ? Object.values(e.sets)
            : []));
      return {
        ...e,
        isBodyweight: isBW,
        id: `we_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        sets: rawSets.map((s: any, sIdx: number) => {
          const setBW = isBW ? (s.isBodyweight ?? true) : false;
          // A repeat starts clean: last time's record badges don't carry over
          const { isPR: _isPR, prType: _prType, completedAt: _completedAt, ...rest } = s;
          return {
            ...rest,
            isBodyweight: setBW,
            weightKg: setBW && (s.weightKg === 0 || !s.weightKg) ? 0 : (s.weightKg ?? 0),
            reps: s.reps ?? 0,
            id: `s_${Date.now()}_${sIdx}_${Math.random().toString(36).substr(2, 4)}`,
            completed: false
          };
        })
      };
    });
    startWorkout({
      name: `${workout.name} (Repeat)`,
      choice: workout,
      exercises
    });
  };

  // Workout completion handler. Saves never block the UI: the change is applied on this
  // device immediately and uploaded in the background (with a local backup until confirmed).
  const handleFinishActiveWorkout = async (finishedWorkout: Workout) => {
    const ownerId = finishedWorkout.userId || '';
    // Auto-name blank sessions using previous workout names first, then concise split style
    const earlierWorkouts = workouts.filter(w => w.id !== finishedWorkout.id);
    if (isGenericWorkoutName(finishedWorkout.name) && Array.isArray(finishedWorkout.exercises) && finishedWorkout.exercises.length > 0) {
      finishedWorkout.name = suggestWorkoutName(finishedWorkout.exercises, earlierWorkouts, EXERCISES_MAP);
    }

    let saved: Workout;
    try {
      assertSessionOwner(ownerId, signedInId());
      saved = await api.saveWorkout(finishedWorkout);
    } catch (err: any) {
      // Keep the in-progress session so nothing is lost; the workout screen offers a retry.
      console.error('Could not save finished workout:', err);
      const nextStep = signedInId() === ownerId ? ' It is still open — please try finishing it again.' : '';
      setSyncNotice(`${SAVE_FAILED_PREFIX}: ${err?.message || 'unknown error'}.${nextStep}`);
      throw err;
    }

    // Learn from the completed workout (including when it wasn't the suggested one)
    const lastCompletedBefore = earlierWorkouts.find(w => !!w.completedAt && !isGenericWorkoutName(w.name));
    recordWorkoutChoice(
      ownerId,
      finishedWorkout,
      recommendationRadar?.suggestedFocusToday?.title,
      lastCompletedBefore?.name
    );
    setPreferenceVersion(v => v + 1);

    setWorkouts(prev => sortWorkoutsNewestFirst([saved, ...prev.filter(w => w.id !== saved.id)]));
    setSyncNotice(prev => (prev?.startsWith(SAVE_FAILED_PREFIX) ? null : prev));
    clearActiveWorkoutSession(ownerId, finishedWorkout.id);
    setPersistedSession(null);
    setActiveWorkoutData(null);
    setActiveTab('history');

    trackWorkoutCompleted(
      finishedWorkout.name,
      finishedWorkout.totalVolumeKg || 0,
      finishedWorkout.totalSets || 0,
      (finishedWorkout.durationSeconds || 0) / 60
    );
  };

  const handleUpdateWorkout = async (updatedWorkout: Workout) => {
    setWorkouts(prev => prev.map(w => (w.id === updatedWorkout.id ? updatedWorkout : w)));
    try {
      await api.saveWorkout(updatedWorkout);
    } catch (err: any) {
      setSyncNotice(`Couldn't update workout: ${err?.message || 'unknown error'}`);
    }
  };

  const handleManualSyncData = async () => {
    // Never reloads the screen: workouts stream live from the cloud.
    setIsManualSyncing(true);
    try {
      const res = await api.syncAllData().catch((err: any) => ({ success: false, message: err?.message }));
      if (!res.success && res.message) setSyncNotice(res.message);
    } finally {
      setTimeout(() => setIsManualSyncing(false), 600);
    }
  };

  const handleDeleteWorkout = async (id: string) => {
    setWorkouts(prev => prev.filter(w => w.id !== id));
    try {
      await api.deleteWorkout(id);
    } catch (err: any) {
      setSyncNotice(`Couldn't delete workout: ${err?.message || 'unknown error'}`);
    }
  };

  const handleClearAllWorkouts = async () => {
    setWorkouts([]);
    try {
      await api.clearAllWorkouts();
    } catch (err: any) {
      setSyncNotice(`Couldn't clear history: ${err?.message || 'unknown error'}`);
    }
  };

  const handleSaveTemplate = async (template: WorkoutTemplate) => {
    try {
      const saved = await api.saveTemplate(template);
      setTemplates(prev => [...prev.filter(t => t.id !== saved.id), saved]);
    } catch (err: any) {
      setSyncNotice(`Couldn't save template: ${err?.message || 'unknown error'}`);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      await api.deleteTemplate(id);
      setTemplates(prev => prev.filter(t => t.id !== id));
    } catch (err: any) {
      setSyncNotice(`Couldn't delete template: ${err?.message || 'unknown error'}`);
    }
  };

  /** Pass only the fields that changed. Rejects when they couldn't be saved. */
  const handleUpdateProfile = async (updated: Partial<UserProfile>) => {
    let p: UserProfile;
    try {
      p = await api.updateProfile({ ...updated, updatedAt: new Date().toISOString() });
    } catch (err) {
      applyThemePalette(currentPalette); // the form may be showing the one that was refused
      throw err;
    }
    setProfile(p);
    if (updated.themePalette) setCurrentPalette(updated.themePalette as ThemePaletteId);
    if (updated.name && currentUser) {
      setCurrentUser({ ...currentUser, username: updated.name });
    }
  };

  const handleResetData = async (mode: 'seed' | 'empty') => {
    try {
      await api.resetData(mode);
    } catch (err: any) {
      setSyncNotice(`Couldn't reset data: ${err?.message || 'unknown error'}`);
    }
  };

  // The profile that comes with a sign-in is only defaults, so it is ignored: the subscription
  // brings the real one, often before this runs. The same goes for the name once data has arrived.
  const handleAuthSuccess = (user: AuthUser) => {
    const signedIn = { ...user, username: formatAthleteName(user.username, user.email) };
    setCurrentUser(prev => (prev?.id === user.id && loadedForUserRef.current === user.id ? prev : signedIn));
  };

  // If the profile can't be reached, show the app with defaults instead of an endless spinner.
  // They are never put in `profile`, and api.updateProfile refuses changes until the real one loads.
  const shownProfile: UserProfile | null =
    profile ||
    (currentUser && !isLoading ? { ...DEFAULT_USER_PROFILE, id: `prof_${currentUser.id}`, name: currentUser.username } : null);

  const handleLogout = async () => {
    await api.logout();
    wasAnonymousRef.current = false;
    setCurrentUser(null);
    setProfile(null);
    setWorkouts([]);
    setTemplates([]);
  };


  // If in active workout mode, display full-screen ActiveWorkout screen
  const workoutSlot =
    activeTab === 'workout' && currentUser && activeWorkoutData?.userId === currentUser.id ? (
      <ScreenSlot
        screen={workoutScreen}
        onFailed={handleScreenFailed}
        loading={<div className="min-h-screen bg-slate-50 dark:bg-slate-950">{LOADING_NOTE('Loading workout…')}</div>}
      >
        {ActiveWorkout => <ActiveWorkout
          key={currentUser.id}
          ownerId={currentUser.id}
          initialWorkout={activeWorkoutData}
          previousWorkouts={workouts}
          onFinishWorkout={handleFinishActiveWorkout}
          onCancelWorkout={() => {
            // The workout screen has already removed this workout from the device
            setPersistedSession(null);
            setActiveWorkoutData(null);
            setActiveTab('dashboard');
          }}
          onMinimize={() => {
            setPersistedSession(getActiveWorkoutSession(currentUser?.id));
            setActiveTab('dashboard');
          }}
        />}
      </ScreenSlot>
    ) : null;
  // If it couldn't load, its message goes inside the page below, with the header and navigation
  if (workoutSlot && !workoutScreenFailed) return workoutSlot;

  // Welcome / Sign-in gate for unauthenticated users
  if (!isLoading && !currentUser) {
    return (
      <WelcomeAuthView
        onAuthSuccess={handleAuthSuccess}
        isDarkMode={isDarkMode}
        onToggleTheme={() => setIsDarkMode(!isDarkMode)}
      />
    );
  }

  const athleteName = formatAthleteName(currentUser?.username || profile?.name, currentUser?.email);
  const isGuest = currentUser?.id === GUEST_USER_ID;
  const sync = SYNC_STATUS[isManualSyncing ? 'saving' : syncState];
  const hasRunningWorkout = Boolean(persistedSession && persistedSession.userId === currentUser?.id);
  // The Body tab has these same actions on the page. With a workout running, the Resume bar is there instead.
  const isCoachChat = activeTab === 'ai' && coachView === 'chat';
  const showFloatingWorkoutButton = activeTab !== 'dashboard' && !hasRunningWorkout;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      <header className="sticky top-0 z-40 -mt-[var(--safe-area-top)] pt-[var(--safe-area-top)] bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-8 w-full">
        {/* From 768 to 1439 px the tabs get their own row */}
        <div className="max-w-[76rem] mx-auto py-2 flex items-center justify-between gap-2 sm:gap-4 min-w-0 md:max-[1440px]:flex-wrap md:max-[1440px]:gap-y-1">
          <button
            type="button"
            className="flex items-center gap-2.5 min-h-11 pr-1 rounded-xl cursor-pointer shrink-0"
            onClick={() => setActiveTab('dashboard')}
          >
            <span className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shrink-0">
              <Dumbbell className="w-5 h-5" />
            </span>
            <span className="text-base font-bold tracking-tight whitespace-nowrap">Training Intelligence</span>
          </button>

          <nav
            aria-label="Main"
            className="hidden md:flex md:max-[1440px]:order-last md:max-[1440px]:w-full md:max-[1440px]:-ml-3 items-center gap-1"
          >
            {TABS.map(({ tab, name, icon: Icon }) => (
              <button
                key={tab}
                id={`nav-${tab}-tab`}
                onClick={() => setActiveTab(tab)}
                aria-current={activeTab === tab ? 'page' : undefined}
                className={`flex items-center gap-2 min-h-10 px-3.5 rounded-xl text-sm font-medium transition-colors duration-150 cursor-pointer ${
                  activeTab === tab
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {name}
              </button>
            ))}
          </nav>

          {/* A long name is shortened, never the buttons beside it */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              id="cloud-sync-status-btn"
              onClick={handleManualSyncData}
              disabled={isManualSyncing}
              className={`${iconBtn} md:w-auto md:px-3 md:gap-2 ${sync.tone}`}
              title={sync.title}
              aria-label={`Cloud sync: ${sync.label}`}
            >
              <sync.icon className={`w-5 h-5 shrink-0 ${sync === SYNC_STATUS.saving ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline text-sm font-medium">{sync.label}</span>
            </button>

            <button
              id="global-start-workout-btn"
              onClick={handleStartBlankWorkout}
              className={`${btn.primary} min-h-10 max-sm:hidden shrink-0`}
              aria-label="Start workout"
            >
              <Plus className="w-4 h-4" />
              <span className="sm:max-md:hidden">Start workout</span>
            </button>

            <Menu
              id="account-menu-btn"
              label={`Account and settings, ${athleteName}`}
              buttonClassName="flex items-center gap-2 min-h-10 p-1 sm:pr-2 rounded-xl text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors duration-150 cursor-pointer"
              icon={
                <>
                  <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-400 flex items-center justify-center text-sm font-semibold shrink-0">
                    {athleteName.charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden sm:inline max-w-32 truncate">{athleteName}</span>
                  <ChevronDown className="hidden sm:block w-4 h-4 shrink-0" />
                </>
              }
              heading={
                <p className={`max-w-64 px-3 pt-2 pb-2 mb-1 border-b border-slate-200 dark:border-slate-700 text-sm truncate ${muted}`}>
                  {isGuest ? 'Guest demo' : currentUser?.email || athleteName}
                </p>
              }
              items={[
                {
                  id: 'athlete-profile-btn',
                  label: 'Profile and settings',
                  icon: <Settings className="w-4 h-4" />,
                  onSelect: () => setShowProfileModal(true)
                },
                {
                  id: 'color-palette-btn',
                  label: 'Color palette',
                  icon: <Palette className="w-4 h-4" />,
                  onSelect: () => setShowPaletteModal(true)
                },
                {
                  id: 'theme-toggle-btn',
                  label: isDarkMode ? 'Light mode' : 'Dark mode',
                  icon: isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
                  onSelect: () => setIsDarkMode(!isDarkMode)
                },
                {
                  id: 'athlete-account-btn',
                  label: isGuest ? 'Sign in or create account' : 'Account and switching',
                  icon: <Users className="w-4 h-4" />,
                  onSelect: () => {
                    setAuthModalMode('signin');
                    setShowAuthModal(true);
                  }
                },
                {
                  id: 'athlete-logout-btn',
                  label: isGuest ? 'Leave demo' : 'Sign out',
                  icon: <LogOut className="w-4 h-4" />,
                  onSelect: handleLogout
                }
              ]}
            />
          </div>
        </div>
      </header>

      {/* The space at the end lets the last control scroll clear of what floats above the tab bar */}
      <main
        className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 pt-4 sm:pt-8 md:pb-12 ${
          hasRunningWorkout ? 'pb-28 md:pb-28' : isCoachChat ? 'pb-4' : showFloatingWorkoutButton ? 'pb-24' : 'pb-6'
        }`}
      >
        {syncNotice && (
          <div role="alert" className="mb-4 py-1 pl-4 pr-1 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-900 text-sm text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span className="py-2">{syncNotice}</span>
            <button onClick={() => setSyncNotice(null)} className={iconBtn} aria-label="Dismiss" title="Dismiss">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {isLoading || !shownProfile || !musclesData || !radar ? (
          LOADING_NOTE('Loading your workouts…')
        ) : (
          <>
            {workoutSlot}
            {activeTab === 'dashboard' && (
              <ScreenSlot screen={dashboardScreen} loading={SECTION_LOADING} onFailed={handleScreenFailed}>
              {Dashboard => <Dashboard
                radar={recommendationRadar || radar}
                suggestedMeta={adaptiveRec?.meta}
                musclesData={musclesData}
                recentWorkouts={workouts}
                personalRecords={personalRecords}
                userProfile={shownProfile}
                onStartEmptyWorkout={handleStartBlankWorkout}
                onStartRecommendedWorkout={handleStartRecommendedWorkout}
                onStartExerciseWorkout={handleStartExerciseWorkout}
                onStartTemplate={tplId => {
                  const match = templates.find(t => t.id === tplId);
                  if (match) handleStartTemplate(match);
                }}
                onRepeatWorkout={handleRepeatWorkout}
                onNavigateToAI={() => setActiveTab('ai')}
                onNavigateToHistory={() => setActiveTab('history')}
                onNavigateToAnalytics={() => setActiveTab('analytics')}
                onOpenProfileModal={() => setShowProfileModal(true)}
              />}
              </ScreenSlot>
            )}

            {activeTab === 'ai' && (
              <ScreenSlot screen={aiScreen} loading={SECTION_LOADING} onFailed={handleScreenFailed}>
              {AITrainer => <AITrainer
                onViewChange={setCoachView}
                userProfile={shownProfile}
                radar={recommendationRadar || radar}
                musclesData={musclesData}
                onStartGeneratedWorkout={plan => handleStartGeneratedPlan(plan)}
                onSaveTemplate={plan => {
                  const tpl: WorkoutTemplate = {
                    id: `tpl_${Date.now()}`,
                    name: plan.name,
                    category: 'custom',
                    estimatedMinutes: plan.durationMinutes,
                    estimatedDurationMinutes: plan.durationMinutes,
                    targetMuscles: ['pectoralis_major', 'anterior_deltoid'],
                    exercises: plan.exercises.map(e => ({
                      exerciseId: e.exerciseId,
                      exerciseName: e.exerciseName,
                      sets: e.sets,
                      targetSets: e.sets,
                      repMin: e.repMin,
                      repMax: e.repMax,
                      restSeconds: e.restSeconds
                    }))
                  };
                  handleSaveTemplate(tpl);
                  setActiveTab('templates');
                }}
              />}
              </ScreenSlot>
            )}

            {activeTab === 'history' && (
              <ScreenSlot screen={historyScreen} loading={SECTION_LOADING} onFailed={handleScreenFailed}>
              {HistoryView => <HistoryView
                workouts={workouts}
                personalRecords={personalRecords}
                onRepeatWorkout={handleRepeatWorkout}
                onUpdateWorkout={handleUpdateWorkout}
                onDeleteWorkout={handleDeleteWorkout}
                onStartNewWorkout={handleStartBlankWorkout}
                onClearAllWorkouts={handleClearAllWorkouts}
                onSync={handleManualSyncData}
              />}
              </ScreenSlot>
            )}

            {activeTab === 'analytics' && (
              <ScreenSlot screen={analyticsScreen} loading={SECTION_LOADING} onFailed={handleScreenFailed}>
              {AnalyticsView => <AnalyticsView
                workouts={workouts}
                personalRecords={personalRecords}
                musclesData={musclesData}
                radar={radar}
                userProfile={shownProfile}
                onNavigateToAI={() => setActiveTab('ai')}
                onOpenProfileModal={() => setShowProfileModal(true)}
              />}
              </ScreenSlot>
            )}

            {activeTab === 'templates' && (
              <ScreenSlot screen={templatesScreen} loading={SECTION_LOADING} onFailed={handleScreenFailed}>
              {TemplatesView => <TemplatesView
                templates={templates}
                previousWorkouts={workouts}
                onStartTemplate={handleStartTemplate}
                onSaveTemplate={handleSaveTemplate}
                onDeleteTemplate={handleDeleteTemplate}
              />}
              </ScreenSlot>
            )}
          </>
        )}
      </main>

      {/* Floating Workout button and its menu (phones). In the chat it sits above the message box. */}
      {showFloatingWorkoutButton && (
        <div
          className={`md:hidden fixed right-4 z-40 flex flex-col items-end ${
            isCoachChat ? 'bottom-[calc(9.5rem+var(--safe-area-bottom))]' : 'bottom-[calc(4.5rem+var(--safe-area-bottom))]'
          }`}
        >
          {showMobileWorkoutMenu && (
            <>
              <div className="modal-backdrop fixed inset-0 bg-slate-950/60 z-40" onClick={() => setShowMobileWorkoutMenu(false)} />
              <div
                id="mobile-workout-popup-menu"
                className="modal-panel relative z-50 mb-3 w-72 p-2 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800"
              >
                <div className="flex items-center justify-between pl-3">
                  <h2 className="text-base font-semibold">Start a workout</h2>
                  <button
                    id="close-mobile-workout-popup-btn"
                    onClick={() => setShowMobileWorkoutMenu(false)}
                    className={iconBtn}
                    aria-label="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                {[
                  {
                    id: 'mobile-popup-ai-btn',
                    name: 'Suggested workout',
                    detail: recommendationRadar?.suggestedFocusToday?.title || 'Based on what has recovered',
                    icon: Sparkles,
                    onSelect: handleStartRecommendedWorkout
                  },
                  {
                    id: 'mobile-popup-blank-btn',
                    name: 'Blank workout',
                    detail: 'Add exercises as you go',
                    icon: Plus,
                    onSelect: handleStartBlankWorkout
                  },
                  {
                    id: 'mobile-popup-muscle-btn',
                    name: 'By muscle',
                    detail: 'Pick a muscle, then an exercise',
                    icon: Dumbbell,
                    onSelect: () => setShowMusclePickerToStart(true)
                  },
                  {
                    id: 'mobile-popup-routines-btn',
                    name: 'From a routine',
                    detail: 'Your saved plans',
                    icon: Bookmark,
                    onSelect: () => setActiveTab('templates')
                  }
                ].map(({ id, name, detail, icon: Icon, onSelect }) => (
                  <button
                    key={id}
                    id={id}
                    onClick={() => {
                      setShowMobileWorkoutMenu(false);
                      onSelect();
                    }}
                    className="w-full flex items-center gap-3 min-h-14 px-3 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 transition-colors duration-150 cursor-pointer"
                  >
                    <Icon className="w-5 h-5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{name}</span>
                      <span className={`block text-xs truncate ${muted}`}>{detail}</span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          <button
            id="mobile-floating-workout-btn"
            onClick={() => setShowMobileWorkoutMenu(!showMobileWorkoutMenu)}
            className={`${btn.primary} relative ${showMobileWorkoutMenu ? 'z-50' : ''} min-h-12 px-5 rounded-full! shadow-lg shadow-slate-950/30`}
            title="Start workout"
            aria-expanded={showMobileWorkoutMenu}
          >
            <Play className="w-4 h-4 fill-current" />
            Workout
          </button>
        </div>
      )}

      {/* Way back to a workout that is running while another tab is open */}
      {persistedSession && hasRunningWorkout && (
        <aside
          aria-label="Active workout in progress"
          className="fixed bottom-[calc(4rem+var(--safe-area-bottom))] md:bottom-6 inset-x-2 md:inset-x-0 mx-auto z-40 max-w-lg bg-white dark:bg-slate-800 p-2 pl-4 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{persistedSession.name}</p>
            <p className={`flex items-center gap-1.5 text-xs ${persistedSession.pausedByInactivity ? 'text-amber-700 dark:text-amber-400' : muted}`}>
              <span
                className={`w-2 h-2 rounded-full ${
                  persistedSession.pausedByInactivity ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
                }`}
              />
              {persistedSession.pausedByInactivity ? 'Paused, no activity' : 'Workout in progress'}
            </p>
          </div>
          <button onClick={resumeActiveWorkout} className={`${btn.primary} shrink-0`}>
            Resume
          </button>
        </aside>
      )}

      <nav
        aria-label="Main"
        className="md:hidden sticky bottom-0 z-40 -mb-[var(--safe-area-bottom)] pb-[var(--safe-area-bottom)] bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-1 grid grid-cols-5"
      >
        {TABS.map(({ tab, name, icon: Icon }) => (
          <button
            key={tab}
            id={`mobile-bottom-${tab}-btn`}
            onClick={() => setActiveTab(tab)}
            aria-current={activeTab === tab ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-14 rounded-xl text-xs transition-colors duration-150 cursor-pointer ${
              activeTab === tab
                ? 'text-blue-700 dark:text-blue-400 font-semibold'
                : 'text-slate-600 dark:text-slate-400 font-medium'
            }`}
          >
            <Icon className="w-5 h-5" />
            {name}
          </button>
        ))}
      </nav>

      {/* Theme Color Palette Selector Modal */}
      {showPaletteModal && (
        <ThemePaletteModal
          currentPalette={currentPalette}
          onSelectPalette={paletteId => {
            handleUpdateProfile({ themePalette: paletteId }).catch((err: any) => {
              setShowPaletteModal(false); // the notice is behind this window
              setSyncNotice(`Couldn't save profile: ${err?.message || 'unknown error'}`);
            });
          }}
          onClose={() => setShowPaletteModal(false)}
        />
      )}

      {/* Profile & Settings Modal */}
      {showProfileModal && shownProfile && (
        <ProfileModal
          key={currentUser?.id} // unsaved edits never carry over to another account
          profile={shownProfile}
          onSave={handleUpdateProfile}
          onResetData={handleResetData}
          onReloadData={loadData}
          onClose={() => setShowProfileModal(false)}
          isGuest={currentUser?.id === GUEST_USER_ID}
        />
      )}

      {/* Athlete Authentication & Switching Modal */}
      {showAuthModal && (
        <AuthModal
          currentUser={currentUser}
          currentProfile={profile}
          initialMode={authModalMode}
          onAuthSuccess={handleAuthSuccess}
          onLogout={handleLogout}
          onClose={() => setShowAuthModal(false)}
        />
      )}

      {/* Movement Criteria Selector Modal to pick muscle group & start workout */}
      {showMusclePickerToStart && (
        <ScreenSlot screen={pickerScreen} onFailed={handleScreenFailed} onClose={() => setShowMusclePickerToStart(false)}>
          {ExerciseSelectorModal => <ExerciseSelectorModal
            title="Pick an exercise to start with"
            previousWorkouts={workouts}
            onSelect={ex => {
              setShowMusclePickerToStart(false);
              handleStartExerciseWorkout(ex);
            }}
            onClose={() => setShowMusclePickerToStart(false)}
          />}
        </ScreenSlot>
      )}

      {/* Ask before a new workout replaces one that already has logged sets */}
      {pendingStart && (
        <ReplaceWorkoutModal
          currentName={pendingStart.currentName}
          newName={pendingStart.next.name}
          onResume={() => {
            setPendingStart(null);
            resumeActiveWorkout();
          }}
          onReplace={() => {
            setPendingStart(null);
            startWorkout(pendingStart.next, true);
          }}
          onClose={() => setPendingStart(null)}
        />
      )}
    </div>
  );
}

export default App;
