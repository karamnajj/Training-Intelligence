import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Workout,
  WorkoutExercise,
  WorkoutTemplate,
  UserProfile,
  PersonalRecord,
  MuscleExposureData,
  TrainingRadar,
  AIWorkoutPlan,
  MuscleId
} from './types';
import { api, isGuestMode, toAuthUser, GUEST_USER, GUEST_USER_ID } from './lib/api';
import { calculateMuscleExposures, buildTrainingRadar, generateRecommendedWorkoutSession } from './lib/muscleMath';
import { computePersonalRecords, sortWorkoutsNewestFirst } from './lib/personalRecords';
import { EXERCISES_MAP, isBodyweightExercise } from './lib/exerciseDatabase';
import { subscribeToFirebaseAuth } from './lib/firebase';
import {
  getActiveWorkoutSession,
  clearActiveWorkoutSession,
  createAndSaveActiveSession,
  sessionToPartialWorkout,
  ActiveWorkoutSession
} from './lib/activeWorkoutStorage';

// Components
const Dashboard = React.lazy(() => import('./components/dashboard/Dashboard').then(module => ({ default: module.Dashboard })));
const ActiveWorkout = React.lazy(() => import('./components/workout/ActiveWorkout').then(module => ({ default: module.ActiveWorkout })));
const AITrainer = React.lazy(() => import('./components/ai/AITrainer').then(module => ({ default: module.AITrainer })));
const HistoryView = React.lazy(() => import('./components/history/HistoryView').then(module => ({ default: module.HistoryView })));
const AnalyticsView = React.lazy(() => import('./components/analytics/AnalyticsView').then(module => ({ default: module.AnalyticsView })));
const TemplatesView = React.lazy(() => import('./components/templates/TemplatesView').then(module => ({ default: module.TemplatesView })));
import { ProfileModal } from './components/profile/ProfileModal';
import { AuthModal } from './components/auth/AuthModal';
import { WelcomeAuthView } from './components/auth/WelcomeAuthView';
import { ThemePaletteModal } from './components/theme/ThemePaletteModal';
import { AuthUser } from './types';
import { formatAthleteName } from './lib/nameUtils';
import { initGA, trackPageView, trackWorkoutStarted, trackWorkoutCompleted } from './lib/analytics';
import { initNativeApp } from './lib/nativeBridge';
import { ThemePaletteId, getSavedThemePalette, applyThemePalette } from './lib/theme';

// Icons
import {
  Activity,
  Bot,
  Calendar,
  BarChart3,
  BookmarkPlus,
  Play,
  Settings,
  Dumbbell,
  Sun,
  Moon,
  Sparkles,
  User,
  Users,
  LogOut,
  Palette,
  X
} from 'lucide-react';

export function App() {
  // Navigation Tabs: If user reloads or page refreshes with an active workout, restore straight to workout!
  const initialActiveSession = useMemo(() => getActiveWorkoutSession(), []);

  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'workout' | 'ai' | 'history' | 'analytics' | 'templates'
  >(() => {
    if (initialActiveSession && initialActiveSession.id) {
      return 'workout';
    }
    return 'dashboard';
  });

  // Authentication State
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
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

  // Active workout staging state (restores saved workout data immediately on reload)
  const [activeWorkoutData, setActiveWorkoutData] = useState<Partial<Workout> | null>(() => {
    if (initialActiveSession && initialActiveSession.id) {
      return sessionToPartialWorkout(initialActiveSession);
    }
    return null;
  });

  // Snapshot of persisted workout session for floating resume banner across tabs
  const [persistedSession, setPersistedSession] = useState<ActiveWorkoutSession | null>(() => getActiveWorkoutSession());

  // Modals & Preferences
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showMobileWorkoutMenu, setShowMobileWorkoutMenu] = useState(false);
  const [showPaletteModal, setShowPaletteModal] = useState(false);
  const [currentPalette, setCurrentPalette] = useState<ThemePaletteId>(() => getSavedThemePalette());
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [isLoading, setIsLoading] = useState(true);

  // Re-attach the live data subscription (used after sign-in, restore, manual sync)
  const loadData = useCallback(async () => {
    setDataEpoch(e => e + 1);
  }, []);

  // 1. Who is signed in? Firebase restores the session by itself on every launch.
  useEffect(() => {
    return subscribeToFirebaseAuth(fbUser => {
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

  // 2. Stream that athlete's data (instant from the device cache, then live from the cloud)
  useEffect(() => {
    if (!currentUser) {
      loadedForUserRef.current = null;
      setProfile(null);
      setWorkouts([]);
      setTemplates([]);
      setIsLoading(!authReady);
      return;
    }
    // A refresh for the same athlete keeps the current screen; only a new athlete shows the spinner.
    // (Showing it on refresh unmounted History, whose auto-sync refreshed again: an endless flicker.)
    const sameAthlete = loadedForUserRef.current === currentUser.id;
    if (!sameAthlete) setIsLoading(true);
    const unsubscribe = api.subscribeToData({
      onData: data => {
        setWorkouts(data.workouts);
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

  // Native Capacitor Bridge initialization (Android back button, status bar, splash screen)
  useEffect(() => {
    initNativeApp(() => {
      if (showProfileModal) {
        setShowProfileModal(false);
        return true;
      }
      if (showPaletteModal) {
        setShowPaletteModal(false);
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
        setPersistedSession(getActiveWorkoutSession());
        setActiveTab('dashboard');
        return true;
      }
      if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
        return true;
      }
      return false;
    });
  }, [showProfileModal, showMobileWorkoutMenu, showAuthModal, activeTab]);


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
    trackPageView(activeTab, `Training Intelligence | ${tabTitles[activeTab] || activeTab}`);
  }, [activeTab]);

  // Dark mode HTML class toggle
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Color palette theme sync
  useEffect(() => {
    applyThemePalette(currentPalette);
  }, [currentPalette]);

  // Sync palette from profile when profile loads
  useEffect(() => {
    if (profile?.themePalette && profile.themePalette !== currentPalette) {
      setCurrentPalette(profile.themePalette as ThemePaletteId);
    }
  }, [profile?.themePalette]);

  // Periodic check for active workout session to keep floating banner in sync
  useEffect(() => {
    const checkActiveSession = () => {
      setPersistedSession(getActiveWorkoutSession());
    };
    checkActiveSession();
    const interval = setInterval(checkActiveSession, 2000);
    return () => clearInterval(interval);
  }, [activeTab]);

  // Warn if user attempts to refresh or close tab during an ongoing workout
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const activeSession = getActiveWorkoutSession();
      if (activeSession && activeSession.id) {
        e.preventDefault();
        e.returnValue = 'You have a workout in progress. Reloading will resume your session.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Workout launching helpers
  const handleStartBlankWorkout = () => {
    const existing = getActiveWorkoutSession();
    if (existing && existing.id) {
      setActiveWorkoutData(sessionToPartialWorkout(existing));
      setActiveTab('workout');
      return;
    }
    const name = `Workout #${workouts.length + 1}`;
    trackWorkoutStarted(name, 'blank');
    const newSession = createAndSaveActiveSession({
      name,
      startedAt: new Date().toISOString(),
      exercises: []
    });
    setPersistedSession(newSession);
    setActiveWorkoutData(sessionToPartialWorkout(newSession));
    setActiveTab('workout');
  };

  const handleStartRecommendedWorkout = () => {
    if (!radar) return;
    const rec = radar.suggestedFocusToday;
    trackWorkoutStarted(rec?.title || 'Recommended Split', 'recommended');

    // Instantly generate customized, anatomically aligned workout session
    const plan = generateRecommendedWorkoutSession(radar);
    handleStartGeneratedPlan(plan);
  };

  const handleStartTemplate = (template: WorkoutTemplate) => {
    trackWorkoutStarted(template.name, template.id);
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
    const newSession = createAndSaveActiveSession({
      name: template.name,
      startedAt: new Date().toISOString(),
      exercises
    });
    setPersistedSession(newSession);
    setActiveWorkoutData(sessionToPartialWorkout(newSession));
    setActiveTab('workout');
  };

  const handleStartGeneratedPlan = (plan: AIWorkoutPlan) => {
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
    const newSession = createAndSaveActiveSession({
      name: plan.name,
      notes: plan.rationale,
      startedAt: new Date().toISOString(),
      exercises
    });
    setPersistedSession(newSession);
    setActiveWorkoutData(sessionToPartialWorkout(newSession));
    setActiveTab('workout');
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
          return {
            ...s,
            isBodyweight: setBW,
            weightKg: setBW && (s.weightKg === 0 || !s.weightKg) ? 0 : (s.weightKg ?? 0),
            reps: s.reps ?? 0,
            id: `s_${Date.now()}_${sIdx}_${Math.random().toString(36).substr(2, 4)}`,
            completed: false
          };
        })
      };
    });
    const newSession = createAndSaveActiveSession({
      name: `${workout.name} (Repeat)`,
      startedAt: new Date().toISOString(),
      exercises
    });
    setPersistedSession(newSession);
    setActiveWorkoutData(sessionToPartialWorkout(newSession));
    setActiveTab('workout');
  };

  // Workout completion handler. Saves never block the UI: the change is applied on this
  // device immediately and uploaded in the background (with a local backup until confirmed).
  const handleFinishActiveWorkout = async (finishedWorkout: Workout) => {
    const activeUserId = currentUser?.id || '';
    if (activeUserId && !finishedWorkout.userId) {
      finishedWorkout.userId = activeUserId;
    }

    setWorkouts(prev => sortWorkoutsNewestFirst([finishedWorkout, ...prev.filter(w => w.id !== finishedWorkout.id)]));

    trackWorkoutCompleted(
      finishedWorkout.name,
      finishedWorkout.totalVolumeKg || 0,
      finishedWorkout.totalSets || 0,
      (finishedWorkout.durationSeconds || 0) / 60
    );

    try {
      await api.saveWorkout(finishedWorkout);
      clearActiveWorkoutSession();
      setPersistedSession(null);
      setActiveWorkoutData(null);
      setActiveTab('history');
    } catch (err: any) {
      // Keep the in-progress session so nothing is lost; tell the athlete why.
      console.error('Could not save finished workout:', err);
      setSyncNotice(`Couldn't save this workout: ${err?.message || 'unknown error'}. It is still open — please try finishing it again.`);
    }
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
    const res = await api.syncAllData().catch((err: any) => ({ success: false, message: err?.message }));
    if (!res.success && res.message) setSyncNotice(res.message);
    // No reload needed: workouts stream live from the cloud.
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

  const handleUpdateProfile = async (updated: Partial<UserProfile>) => {
    try {
      if (updated.themePalette) {
        setCurrentPalette(updated.themePalette as ThemePaletteId);
        applyThemePalette(updated.themePalette as ThemePaletteId);
      }
      const p = await api.updateProfile({ ...updated, updatedAt: new Date().toISOString() });
      setProfile(p);
      if (updated.name && currentUser) {
        setCurrentUser({ ...currentUser, username: updated.name });
      }
    } catch (err: any) {
      setSyncNotice(`Couldn't save profile: ${err?.message || 'unknown error'}`);
    }
  };

  const handleResetData = async (mode: 'seed' | 'empty') => {
    try {
      await api.resetData(mode);
    } catch (err: any) {
      setSyncNotice(`Couldn't reset data: ${err?.message || 'unknown error'}`);
    }
  };

  const handleAuthSuccess = async (user: AuthUser, userProf: UserProfile) => {
    const cleanUserName = formatAthleteName(user.username, user.email);
    setCurrentUser({ ...user, username: cleanUserName });
    setProfile({ ...userProf, name: formatAthleteName(userProf.name, user.email) });
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    setProfile(null);
    setWorkouts([]);
    setTemplates([]);
  };


  // If in active workout mode, display full-screen ActiveWorkout screen
  if (activeTab === 'workout') {
    return (
      <React.Suspense fallback={<div className="min-h-screen flex items-center justify-center text-slate-500">Loading workout…</div>}>
        <ActiveWorkout
          initialWorkout={activeWorkoutData || undefined}
          previousWorkouts={workouts}
          onFinishWorkout={handleFinishActiveWorkout}
          onCancelWorkout={() => {
            clearActiveWorkoutSession();
            setPersistedSession(null);
            setActiveWorkoutData(null);
            setActiveTab('dashboard');
          }}
          onMinimize={() => {
            setPersistedSession(getActiveWorkoutSession());
            setActiveTab('dashboard');
          }}
        />
      </React.Suspense>
    );
  }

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

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200">
      {/* Top Main Navigation Header */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-8 py-2.5 sm:py-3.5 w-full overflow-hidden">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-4 min-w-0">
          {/* Logo & App Title */}
          <div
            className="flex items-center gap-2 sm:gap-3 cursor-pointer select-none shrink-0"
            onClick={() => setActiveTab('dashboard')}
          >
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/25 shrink-0">
              <Dumbbell className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1 sm:gap-1.5">
                <span className="text-sm sm:text-base font-black tracking-tight text-slate-900 dark:text-white truncate">
                  Training Intelligence
                </span>
                <span className="hidden xs:inline px-1 sm:px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 font-bold text-[9px] sm:text-[10px] uppercase">
                  AI Pro
                </span>
              </div>
              <p className="hidden md:block text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Anatomical Hypertrophy & Overload System
              </p>
            </div>
          </div>

          {/* Center Navigation Tabs (Desktop) */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-100 dark:bg-slate-800/70 p-1 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 text-xs font-semibold">
            <button
              id="nav-dashboard-tab"
              onClick={() => setActiveTab('dashboard')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'dashboard'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Activity className="w-4 h-4 text-blue-500" />
              Body Map & Radar
            </button>

            <button
              id="nav-ai-tab"
              onClick={() => setActiveTab('ai')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'ai'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Bot className="w-4 h-4 text-purple-500" />
              AI Coach
            </button>

            <button
              id="nav-history-tab"
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'history'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-4 h-4 text-emerald-500" />
              History
            </button>

            <button
              id="nav-analytics-tab"
              onClick={() => setActiveTab('analytics')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'analytics'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4 text-amber-500" />
              Analytics & PRs
            </button>

            <button
              id="nav-templates-tab"
              onClick={() => setActiveTab('templates')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all ${
                activeTab === 'templates'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BookmarkPlus className="w-4 h-4 text-indigo-500" />
              Routines
            </button>
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Athlete Account / Switch Button */}
            <button
              id="athlete-account-btn"
              onClick={() => {
                setAuthModalMode('signin');
                setShowAuthModal(true);
              }}
              className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700/80 text-xs font-bold text-slate-800 dark:text-slate-200 transition-all shrink-0"
              title="Athlete Account & Profile Switching"
            >
              <div className="w-5 h-5 rounded-md bg-blue-600 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                {formatAthleteName(currentUser?.username || profile?.name, currentUser?.email).charAt(0).toUpperCase()}
              </div>
              <span className="hidden sm:inline max-w-[80px] sm:max-w-[120px] truncate">
                {formatAthleteName(currentUser?.username || profile?.name, currentUser?.email)}
              </span>
              <Users className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
            </button>

            {/* Quick Log Button (Tablet/Desktop only; Mobile has floating bottom action) */}
            <button
              id="global-start-workout-btn"
              onClick={handleStartBlankWorkout}
              className="hidden sm:flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md shadow-blue-500/20 transition-all active:scale-[0.98] shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start Workout</span>
            </button>

            {/* Color Palette Theme Switcher */}
            <button
              onClick={() => setShowPaletteModal(true)}
              className="p-1.5 sm:p-2 rounded-xl text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Change Color Palette"
              aria-label="Color Palette"
            >
              <Palette className="w-4 h-4" />
            </button>

            {/* Dark / Light Mode Toggle */}
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-1.5 sm:p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Toggle theme"
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Settings & Profile Modal */}
            <button
              id="athlete-profile-btn"
              onClick={() => setShowProfileModal(true)}
              className="p-1.5 sm:p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Athlete profile settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Logout Button */}
            <button
              id="athlete-logout-btn"
              onClick={handleLogout}
              className="p-1.5 sm:p-2 rounded-xl text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Body Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-8 pb-28 md:pb-8">
        {syncNotice && (
          <div role="alert" className="mb-4 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200 flex items-start justify-between gap-3">
            <span>{syncNotice}</span>
            <button onClick={() => setSyncNotice(null)} className="shrink-0 font-bold" aria-label="Dismiss">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {isLoading || !profile || !musclesData || !radar ? (
          <div className="flex flex-col items-center justify-center py-24 space-y-4 text-center">
            <Sparkles className="w-10 h-10 text-blue-500 animate-spin" />
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">
              Synchronizing Anatomical Models...
            </h3>
            <p className="text-xs text-slate-500">
              Calculating recovery decay rates and progressive overload recommendations.
            </p>
          </div>
        ) : (
          <React.Suspense fallback={<div className="flex items-center justify-center py-24 text-sm text-slate-500">Loading section…</div>}>
            {activeTab === 'dashboard' && (
              <Dashboard
                radar={radar}
                musclesData={musclesData}
                recentWorkouts={workouts}
                personalRecords={personalRecords}
                userProfile={profile}
                onStartEmptyWorkout={handleStartBlankWorkout}
                onStartRecommendedWorkout={handleStartRecommendedWorkout}
                onStartTemplate={tplId => {
                  const match = templates.find(t => t.id === tplId);
                  if (match) handleStartTemplate(match);
                }}
                onRepeatWorkout={handleRepeatWorkout}
                onNavigateToAI={() => setActiveTab('ai')}
                onNavigateToHistory={() => setActiveTab('history')}
                onNavigateToAnalytics={() => setActiveTab('analytics')}
              />
            )}

            {activeTab === 'ai' && (
              <AITrainer
                radar={radar}
                musclesData={musclesData}
                onStartGeneratedWorkout={handleStartGeneratedPlan}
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
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                workouts={workouts}
                personalRecords={personalRecords}
                onRepeatWorkout={handleRepeatWorkout}
                onUpdateWorkout={handleUpdateWorkout}
                onDeleteWorkout={handleDeleteWorkout}
                onStartNewWorkout={handleStartBlankWorkout}
                onClearAllWorkouts={handleClearAllWorkouts}
                onSync={handleManualSyncData}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsView
                workouts={workouts}
                personalRecords={personalRecords}
                musclesData={musclesData}
                radar={radar}
                userProfile={profile}
                onNavigateToAI={() => setActiveTab('ai')}
                onOpenProfileModal={() => setShowProfileModal(true)}
              />
            )}

            {activeTab === 'templates' && (
              <TemplatesView
                templates={templates}
                onStartTemplate={handleStartTemplate}
                onSaveTemplate={handleSaveTemplate}
                onDeleteTemplate={handleDeleteTemplate}
              />
            )}
          </React.Suspense>
        )}
      </main>

      {/* Mobile Floating Workout Action Button (Pop-up down to the right) */}
      <div className="md:hidden fixed bottom-20 right-4 z-40 flex flex-col items-end">
        {showMobileWorkoutMenu && (
          <>
            {/* Click-outside dismissal backdrop */}
            <div
              className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs z-40"
              onClick={() => setShowMobileWorkoutMenu(false)}
            />

            {/* Quick Workout Pop-up Menu */}
            <div
              id="mobile-workout-popup-menu"
              className="relative z-50 mb-3 w-64 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2"
            >
              <div className="flex items-center justify-between px-1 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Start Workout
                  </span>
                </div>
                <button
                  id="close-mobile-workout-popup-btn"
                  onClick={() => setShowMobileWorkoutMenu(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Blank Workout */}
              <button
                id="mobile-popup-blank-btn"
                onClick={() => {
                  setShowMobileWorkoutMenu(false);
                  handleStartBlankWorkout();
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-slate-800 dark:text-slate-100 text-xs font-semibold text-left transition-colors border border-blue-200/60 dark:border-blue-800/40"
              >
                <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </div>
                <div>
                  <div className="font-bold text-blue-700 dark:text-blue-400">Blank Session</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Log custom exercises live</div>
                </div>
              </button>

              {/* AI Recommended Hypertrophy Plan */}
              <button
                id="mobile-popup-ai-btn"
                onClick={() => {
                  setShowMobileWorkoutMenu(false);
                  handleStartRecommendedWorkout();
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/50 text-slate-800 dark:text-slate-100 text-xs font-semibold text-left transition-colors border border-purple-200/60 dark:border-purple-800/40"
              >
                <div className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-purple-700 dark:text-purple-400">AI Hypertrophy Plan</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Recovery-targeted workout</div>
                </div>
              </button>

              {/* Saved Routines */}
              <button
                id="mobile-popup-routines-btn"
                onClick={() => {
                  setShowMobileWorkoutMenu(false);
                  setActiveTab('templates');
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold text-left transition-colors border border-slate-200/60 dark:border-slate-700/50"
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <BookmarkPlus className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-indigo-700 dark:text-indigo-400">Saved Routines</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">PPL, Upper/Lower, custom</div>
                </div>
              </button>
            </div>
          </>
        )}

        {/* Floating Action Trigger Button (Bottom Right) */}
        <button
          id="mobile-floating-workout-btn"
          onClick={() => setShowMobileWorkoutMenu(!showMobileWorkoutMenu)}
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-500 active:scale-95 text-white shadow-xl shadow-blue-600/35 border border-blue-400/30 transition-all font-bold text-xs"
          title="Start workout"
        >
          <Play className={`w-4 h-4 fill-current transition-transform duration-200 ${showMobileWorkoutMenu ? 'rotate-90' : ''}`} />
          <span>Workout</span>
        </button>
      </div>

      {/* Floating Active Workout Banner if session is running and user navigated away */}
      {persistedSession && (
        <aside
          aria-label="Active workout in progress"
          className="fixed bottom-16 md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-lg bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur-md text-white p-3 sm:p-3.5 rounded-2xl shadow-2xl border border-blue-500/50 flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shrink-0 shadow-md shadow-blue-500/30">
              <Dumbbell className="w-4 h-4 text-white animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase font-black tracking-wider text-blue-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping inline-block" />
                Workout in Progress
              </div>
              <div className="font-bold text-xs sm:text-sm text-white truncate">
                {persistedSession.name}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                const sess = getActiveWorkoutSession();
                if (sess) setActiveWorkoutData(sessionToPartialWorkout(sess));
                setActiveTab('workout');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md shadow-blue-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Resume
            </button>
          </div>
        </aside>
      )}

      {/* Mobile Bottom Fixed Navigation Bar (5 Primary Tab Modes) */}
      <nav className="md:hidden sticky bottom-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 py-1.5 px-2 grid grid-cols-5 items-center text-xs">
        <button
          id="mobile-bottom-dashboard-btn"
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition-colors ${
            activeTab === 'dashboard'
              ? 'text-blue-600 dark:text-blue-400 font-bold'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Activity className="w-5 h-5 mb-0.5" />
          <span className="text-[10px]">Body</span>
        </button>

        <button
          id="mobile-bottom-ai-btn"
          onClick={() => setActiveTab('ai')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition-colors relative ${
            activeTab === 'ai'
              ? 'text-purple-600 dark:text-purple-400 font-bold'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Bot className="w-5 h-5 mb-0.5" />
          <span className="text-[10px]">AI Coach</span>
          <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-purple-500 ring-2 ring-white dark:ring-slate-900 animate-pulse" />
        </button>

        <button
          id="mobile-bottom-templates-btn"
          onClick={() => setActiveTab('templates')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition-colors ${
            activeTab === 'templates'
              ? 'text-indigo-600 dark:text-indigo-400 font-bold'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <BookmarkPlus className="w-5 h-5 mb-0.5" />
          <span className="text-[10px]">Routines</span>
        </button>

        <button
          id="mobile-bottom-history-btn"
          onClick={() => setActiveTab('history')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition-colors ${
            activeTab === 'history'
              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Calendar className="w-5 h-5 mb-0.5" />
          <span className="text-[10px]">History</span>
        </button>

        <button
          id="mobile-bottom-analytics-btn"
          onClick={() => setActiveTab('analytics')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition-colors ${
            activeTab === 'analytics'
              ? 'text-amber-600 dark:text-amber-400 font-bold'
              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <BarChart3 className="w-5 h-5 mb-0.5" />
          <span className="text-[10px]">Stats</span>
        </button>
      </nav>

      {/* Theme Color Palette Selector Modal */}
      {showPaletteModal && (
        <ThemePaletteModal
          currentPalette={currentPalette}
          onSelectPalette={paletteId => {
            setCurrentPalette(paletteId);
            if (profile) {
              handleUpdateProfile({ themePalette: paletteId });
            }
          }}
          onClose={() => setShowPaletteModal(false)}
        />
      )}

      {/* Profile & Settings Modal */}
      {showProfileModal && profile && (
        <ProfileModal
          profile={profile}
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
    </div>
  );
}

export default App;
