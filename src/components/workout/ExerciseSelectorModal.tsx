import React, { useState, useMemo } from 'react';
import { Exercise, Workout, MuscleId } from '../../types';
import { EXERCISE_DATABASE, EXERCISES_MAP } from '../../lib/exerciseDatabase';
import { MUSCLE_CATALOG, getMuscleBroName } from '../../lib/muscleMath';
import { ArrowDownUp, Plus, Search, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { btn, chip, field, iconBtn, muted, selectField } from '../ui/styles';

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).replace(/_/g, ' ');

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
  title = 'Pick an exercise',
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
    { id: 'all', label: 'All equipment' },
    { id: 'smith_machine', label: 'Smith machine' },
    { id: 'barbell', label: 'Barbell' },
    { id: 'dumbbell', label: 'Dumbbell' },
    { id: 'cable', label: 'Cable' },
    { id: 'machine', label: 'Machine' },
    { id: 'bodyweight', label: 'Bodyweight' }
  ];

  // Build recency index: exerciseId -> most recent training info (EXCLUDING current workout!)
  const lastPerformedMap = useMemo(() => {
    const map = new Map<string, RecencyInfo>();

    // Filter out the workout currently being done
    const pastWorkouts = (previousWorkouts || []).filter(w => {
      if (!w || !w.id) return false;
      if (currentWorkoutId && w.id === currentWorkoutId) return false;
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
              ? 'today'
              : diffDays === 1
              ? 'yesterday'
              : diffDays < 7
              ? `${diffDays} days ago`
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
  }, [previousWorkouts, currentWorkoutId]);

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
    <Modal
      title={title}
      size="lg"
      tall
      dismissible
      titleId="exercise-selector-title"
      closeId="close-exercise-selector-btn"
      closeLabel="Close exercise selector"
      onClose={onClose}
      bodyClassName=""
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className={`text-sm tabular-nums ${muted}`}>
            {filteredExercises.length} {filteredExercises.length === 1 ? 'exercise' : 'exercises'}
          </span>
          <button id="close-exercise-selector-bottom-btn" onClick={onClose} className={btn.secondary}>
            Close
          </button>
        </div>
      }
    >
      <div className="sticky top-0 z-10 pb-3 space-y-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="relative mx-5">
          <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${muted}`} />
          <input
            type="text"
            placeholder="Search exercises"
            aria-label="Search exercises"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className={`${field} pl-10 pr-11`}
            autoFocus
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className={`${iconBtn} absolute right-0.5 top-1/2 -translate-y-1/2`}
              aria-label="Clear search"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto px-5 scrollbar-none" role="group" aria-label="Body part">
          {categories.map(cat => (
            <button
              key={cat}
              type="button"
              aria-pressed={selectedCategory === cat}
              onClick={() => {
                setSelectedCategory(cat);
                setSelectedSubMuscle('all');
              }}
              className={chip(selectedCategory === cat)}
            >
              {sentence(cat)}
            </button>
          ))}
        </div>

        {activeSubMuscles.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto px-5 scrollbar-none" role="group" aria-label="Muscle">
            {[{ id: 'all', name: `All ${selectedCategory}` }, ...activeSubMuscles].map(sm => (
              <button
                key={sm.id}
                type="button"
                aria-pressed={selectedSubMuscle === sm.id}
                onClick={() => setSelectedSubMuscle(sm.id)}
                className={chip(selectedSubMuscle === sm.id)}
              >
                {sm.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 mx-5">
          <select
            aria-label="Equipment"
            value={selectedEquipment}
            onChange={e => setSelectedEquipment(e.target.value)}
            className={`${selectField} min-h-10 flex-1 min-w-0`}
          >
            {equipments.map(eq => (
              <option key={eq.id} value={eq.id}>{eq.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortBy(prev => (prev === 'recency' ? 'name' : 'recency'))}
            className={`${btn.quiet} w-28`}
            title={sortBy === 'recency' ? 'Most recently done first. Tap for A to Z.' : 'In alphabetical order. Tap for most recent first.'}
          >
            <ArrowDownUp className="w-4 h-4" />
            {sortBy === 'recency' ? 'Recent' : 'A to Z'}
          </button>
        </div>
      </div>

      {filteredExercises.length > 0 ? (
        <ul className="px-2 py-2 divide-y divide-slate-200 dark:divide-slate-800">
          {filteredExercises.map(ex => {
            const rec = lastPerformedMap.get(ex.id);
            return (
              <li key={ex.id}>
                <button
                  type="button"
                  title={ex.description}
                  onClick={() => {
                    onSelect(ex);
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 focus-visible:-outline-offset-2 transition-colors duration-150 cursor-pointer"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{ex.name}</span>
                    <span className={`block mt-0.5 text-xs ${muted}`}>
                      {sentence(ex.equipment)}, {ex.mechanics.toLowerCase()}
                      {rec && (
                        <span className="text-blue-700 dark:text-blue-400">, last done {rec.dateFormatted}</span>
                      )}
                    </span>
                    <span className={`block mt-0.5 text-xs ${muted}`}>
                      {ex.muscles.map((m, i) => (
                        <React.Fragment key={m.muscleId}>
                          {i > 0 && ', '}
                          <span className={m.role === 'PRIMARY' ? 'font-medium text-slate-800 dark:text-slate-200' : ''}>
                            {getMuscleBroName(MUSCLE_CATALOG[m.muscleId]?.name || m.muscleId)}
                          </span>
                        </React.Fragment>
                      ))}
                    </span>
                  </span>
                  <Plus className="w-5 h-5 shrink-0 text-blue-600 dark:text-blue-400" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="px-5 py-14 text-center">
          <p className="text-sm font-semibold">No exercises match</p>
          <p className={`mt-1 text-sm ${muted}`}>Try another word, body part or equipment.</p>
        </div>
      )}
    </Modal>
  );
};
