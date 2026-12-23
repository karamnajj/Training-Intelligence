import React, { useState, useMemo, useEffect } from 'react';
import { Exercise, Workout, MuscleId } from '../../types';
import { EXERCISE_DATABASE, EXERCISES_MAP } from '../../lib/exerciseDatabase';
import { MUSCLE_CATALOG } from '../../lib/muscleMath';
import { getActiveWorkoutSession } from '../../lib/activeWorkoutStorage';
import { Search, X, Dumbbell, Filter, Check, Clock, Calendar, Sparkles, ArrowDownUp } from 'lucide-react';

interface ExerciseSelectorModalProps {
  onSelect: (exercise: Exercise) => void;
  onClose: () => void;
  title?: string;
  excludeExerciseIds?: string[];
  previousWorkouts?: Workout[];
  currentWorkoutId?: string;
  initialCategory?: string;
  initialMuscleId?: MuscleId;
}

interface RecencyInfo {
  timestamp: number;
  dateFormatted: string;
  daysAgo: number;
  workoutName: string;
}

export const ExerciseSelectorModal: React.FC<ExerciseSelectorModalProps> = ({
  onSelect,
  onClose,
  title = 'Select Exercise',
  excludeExerciseIds = [],
  previousWorkouts,
  currentWorkoutId,
  initialCategory = 'all',
  initialMuscleId
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [selectedSubMuscle, setSelectedSubMuscle] = useState<string>(initialMuscleId || 'all');
  const [selectedEquipment, setSelectedEquipment] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recency' | 'name'>('recency');

  // Fallback state if workouts were not passed as props
  const [localWorkouts, setLocalWorkouts] = useState<Workout[]>([]);

  // Close on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Load workouts from localStorage if not passed via props
  useEffect(() => {
    if (previousWorkouts && previousWorkouts.length > 0) return;
    try {
      const uid = localStorage.getItem('training_intel_user_id') || 'default';
      const raw =
        localStorage.getItem(`training_intel_workouts_${uid}`) ||
        localStorage.getItem('training_intel_workouts') ||
        localStorage.getItem('workouts');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setLocalWorkouts(parsed);
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }, [previousWorkouts]);

  const categories = ['all', 'chest', 'back', 'legs', 'shoulders', 'arms', 'core'];

  // Sub-muscles mapped to categories for refined criteria selection
  const categorySubMuscles: Record<string, Array<{ id: MuscleId; name: string }>> = {
    chest: [
      { id: 'chest_upper', name: 'Upper Chest' },
      { id: 'chest_mid', name: 'Mid Chest' },
      { id: 'chest_lower', name: 'Lower Chest' }
    ],
    back: [
      { id: 'latissimus_dorsi', name: 'Lats' },
      { id: 'rhomboids', name: 'Upper Back & Traps' },
      { id: 'spinal_erectors', name: 'Lower Back' }
    ],
    legs: [
      { id: 'quadriceps', name: 'Quads' },
      { id: 'hamstrings', name: 'Hamstrings' },
      { id: 'gluteus', name: 'Glutes' },
      { id: 'calves', name: 'Calves' }
    ],
    shoulders: [
      { id: 'lateral_deltoid', name: 'Side Delts' },
      { id: 'anterior_deltoid', name: 'Front Delts' },
      { id: 'posterior_deltoid', name: 'Rear Delts' }
    ],
    arms: [
      { id: 'triceps', name: 'Triceps' },
      { id: 'biceps', name: 'Biceps' },
      { id: 'forearms', name: 'Forearms' }
    ],
    core: [
      { id: 'rectus_abdominis', name: 'Abs' },
      { id: 'obliques', name: 'Obliques' }
    ]
  };

  const equipments = [
    { id: 'all', label: 'All Equipment' },
    { id: 'smith_machine', label: 'Smith Machine' },
    { id: 'barbell', label: 'Barbell' },
    { id: 'dumbbell', label: 'Dumbbell' },
    { id: 'cable', label: 'Cable' },
    { id: 'machine', label: 'Machine' },
    { id: 'bodyweight', label: 'Bodyweight' }
  ];

  // Workouts pool to extract recency, strictly excluding the active/current workout session
  const workoutsToUse = previousWorkouts && previousWorkouts.length > 0 ? previousWorkouts : localWorkouts;

  // Build recency index: exerciseId -> most recent training info (EXCLUDING current workout!)
  const lastPerformedMap = useMemo(() => {
    const map = new Map<string, RecencyInfo>();
    const activeSession = getActiveWorkoutSession();
    const excludedId = currentWorkoutId || activeSession?.id;

    // Filter out the workout currently being done
    const pastWorkouts = (workoutsToUse || []).filter(w => {
      if (!w || !w.id) return false;
      if (excludedId && w.id === excludedId) return false;
      return true;
    });

    const now = Date.now();

    for (const w of pastWorkouts) {
      const dateStr = w.completedAt || w.startedAt || (w as any).date;
      if (!dateStr) continue;
      const t = new Date(dateStr).getTime();
      if (isNaN(t) || t === 0) continue;

      for (const ex of w.exercises || []) {
        const rawId = (ex.exerciseId || '').toLowerCase().trim();
        const rawName = (ex.exerciseName || '').toLowerCase().trim();

        // Resolve canonical database exercise definition
        const def =
          EXERCISES_MAP[rawId] ||
          Object.values(EXERCISES_MAP).find(
            e => e.name.toLowerCase() === rawName || e.id.toLowerCase() === rawId
          );

        const targetId = def ? def.id : rawId;
        if (!targetId) continue;

        const existing = map.get(targetId);
        if (!existing || t > existing.timestamp) {
          const diffDays = Math.max(0, Math.floor((now - t) / (1000 * 60 * 60 * 24)));
          const dateObj = new Date(t);
          const dateFormatted =
            diffDays === 0
              ? 'Today'
              : diffDays === 1
              ? 'Yesterday'
              : diffDays < 7
              ? `${diffDays}d ago`
              : dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

          map.set(targetId, {
            timestamp: t,
            dateFormatted,
            daysAgo: diffDays,
            workoutName: w.name || 'Past Workout'
          });
        }
      }
    }

    return map;
  }, [workoutsToUse, currentWorkoutId]);

  // Filtered and sorted exercises based on criteria and recency
  const filteredExercises = useMemo(() => {
    const searchTrimmed = search.trim().toLowerCase();
    const searchClean = searchTrimmed.replace(/[-_()]/g, ' ').replace(/\s+/g, ' ');
    const searchWords = searchClean.split(' ').filter(Boolean);

    const matches = EXERCISE_DATABASE.filter(ex => {
      if (excludeExerciseIds.includes(ex.id)) return false;

      const nameClean = ex.name.toLowerCase().replace(/[-_()]/g, ' ');
      const descClean = ex.description.toLowerCase().replace(/[-_()]/g, ' ');
      const equipClean = ex.equipment.toLowerCase().replace(/[-_()]/g, ' ');
      const categoryClean = ex.category.toLowerCase();
      const muscleNames = ex.muscles.map(m => (MUSCLE_CATALOG[m.muscleId]?.name || '').toLowerCase()).join(' ');

      const matchesSearch =
        !searchTrimmed ||
        ex.name.toLowerCase().includes(searchTrimmed) ||
        nameClean.includes(searchClean) ||
        searchWords.every(word =>
          nameClean.includes(word) ||
          descClean.includes(word) ||
          equipClean.includes(word) ||
          categoryClean.includes(word) ||
          muscleNames.includes(word)
        );

      const matchesCategory = selectedCategory === 'all' || ex.category === selectedCategory;

      const matchesSubMuscle =
        selectedSubMuscle === 'all' ||
        ex.muscles.some(m => m.muscleId === selectedSubMuscle);

      const matchesEquipment =
        selectedEquipment === 'all' ||
        ex.equipment === selectedEquipment ||
        (selectedEquipment === 'machine' && ex.equipment === 'smith_machine');

      return matchesSearch && matchesCategory && matchesSubMuscle && matchesEquipment;
    });

    // Sort from most recent exercise (excluding current workout) or alphabetically
    return matches.sort((a, b) => {
      if (sortBy === 'recency') {
        const timeA = lastPerformedMap.get(a.id)?.timestamp || 0;
        const timeB = lastPerformedMap.get(b.id)?.timestamp || 0;

        // Exercises done more recently in past workouts appear first!
        if (timeB !== timeA) {
          return timeB - timeA;
        }

        // Secondary sort: Alphabetical
        return a.name.localeCompare(b.name);
      } else {
        return a.name.localeCompare(b.name);
      }
    });
  }, [
    search,
    selectedCategory,
    selectedSubMuscle,
    selectedEquipment,
    sortBy,
    excludeExerciseIds,
    lastPerformedMap
  ]);

  const activeSubMuscles = categorySubMuscles[selectedCategory] || [];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 pt-[max(env(safe-area-inset-top),4rem)] pb-[max(env(safe-area-inset-bottom),2rem)] bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[min(88vh,calc(100dvh-5rem))] overflow-hidden my-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exercise-selector-title"
        onClick={e => e.stopPropagation()}
      >
        {/* Header with Safe Padding & Big Close Button */}
        <div className="sticky top-0 z-10 p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Dumbbell className="w-5 h-5" />
            </div>
            <div>
              <h3 id="exercise-selector-title" className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {filteredExercises.length} movement{filteredExercises.length === 1 ? '' : 's'} available • Sorted by most recent
              </p>
            </div>
          </div>
          <button
            id="close-exercise-selector-btn"
            onClick={onClose}
            className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-200 active:scale-95 transition-all shadow-xs shrink-0 cursor-pointer"
            aria-label="Close exercise selector"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Filter Controls */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          {/* Search bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search exercise by name or gear (e.g., 'single arm tricep', 'bench', 'lat pulldown')..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs sm:text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              autoFocus
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Muscle Group Criteria Tabs */}
          <div>
            <div className="flex items-center justify-between mb-1.5 px-0.5">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Muscle Group Criteria:
              </span>
              {/* Sort Toggle */}
              <button
                type="button"
                onClick={() => setSortBy(prev => (prev === 'recency' ? 'name' : 'recency'))}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <ArrowDownUp className="w-3 h-3" />
                <span>{sortBy === 'recency' ? 'Recent first' : 'A–Z'}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
              {categories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSelectedSubMuscle('all');
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer text-xs ${
                    selectedCategory === cat
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-750'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Sub-Muscle Specific Criteria (if category selected) */}
          {activeSubMuscles.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs pt-0.5">
              <button
                type="button"
                onClick={() => setSelectedSubMuscle('all')}
                className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap transition-all text-[11px] cursor-pointer ${
                  selectedSubMuscle === 'all'
                    ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900 shadow-2xs font-bold'
                    : 'bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                All {selectedCategory}
              </button>
              {activeSubMuscles.map(sm => (
                <button
                  key={sm.id}
                  type="button"
                  onClick={() => setSelectedSubMuscle(sm.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap transition-all text-[11px] cursor-pointer ${
                    selectedSubMuscle === sm.id
                      ? 'bg-blue-600 text-white shadow-2xs font-bold'
                      : 'bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {sm.name}
                </button>
              ))}
            </div>
          )}

          {/* Equipment Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none text-xs">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider shrink-0 pl-0.5">
              Gear:
            </span>
            {equipments.map(eq => (
              <button
                key={eq.id}
                type="button"
                onClick={() => setSelectedEquipment(eq.id)}
                className={`px-2.5 py-0.5 rounded-md font-medium whitespace-nowrap transition-all text-[11px] cursor-pointer ${
                  selectedEquipment === eq.id
                    ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900 font-bold shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                {eq.label}
              </button>
            ))}
          </div>
        </div>

        {/* Exercise List (Sorted from Most Recent) */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 overscroll-contain">
          {filteredExercises.length > 0 ? (
            filteredExercises.map(ex => {
              const rec = lastPerformedMap.get(ex.id);
              return (
                <div
                  key={ex.id}
                  onClick={() => {
                    onSelect(ex);
                    onClose();
                  }}
                  className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 hover:bg-blue-50/70 dark:hover:bg-blue-950/20 border border-slate-200/80 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-800/60 cursor-pointer transition-all flex items-center justify-between gap-3 group select-none shadow-2xs"
                >
                  <div className="space-y-1.5 pr-2 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {ex.name}
                      </h4>
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {ex.equipment.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] uppercase font-medium px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        {ex.mechanics}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 leading-relaxed">
                      {ex.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {/* Recency Badge: Shows when this exercise was last performed, excluding current workout */}
                      {rec ? (
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300/40 dark:border-emerald-800/40 px-2 py-0.5 rounded-md flex items-center gap-1 shadow-2xs">
                          <Clock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span>Last performed: {rec.dateFormatted}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 italic">
                          Not yet logged
                        </span>
                      )}

                      {/* Primary target muscles */}
                      {ex.muscles.map(m => (
                        <span
                          key={m.muscleId}
                          className={`text-[10px] px-1.5 py-0.2 rounded-md ${
                            m.role === 'PRIMARY'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 font-semibold'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {MUSCLE_CATALOG[m.muscleId]?.name || m.muscleId}
                        </span>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 border border-blue-200/60 dark:border-blue-900/40 group-hover:bg-blue-600 group-hover:text-white transition-all shrink-0 cursor-pointer shadow-2xs"
                  >
                    Add +
                  </button>
                </div>
              );
            })
          ) : (
            <div className="text-center py-14 text-slate-400">
              <Dumbbell className="w-10 h-10 mx-auto opacity-30 mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                No matching exercises found for this criteria.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Try selecting "All" or switching the equipment filter.
              </p>
            </div>
          )}
        </div>

        {/* Modal Footer with Close Button */}
        <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {sortBy === 'recency' ? 'Chronologically sorted from your most recent workout' : 'Alphabetically sorted (A–Z)'}
          </span>
          <button
            id="close-exercise-selector-bottom-btn"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 bg-slate-100 dark:bg-slate-800 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
