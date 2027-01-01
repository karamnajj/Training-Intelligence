import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Workout, WorkoutExercise, WorkoutSet, Exercise, MuscleId } from '../../types';
import { EXERCISES_MAP, isBodyweightExercise } from '../../lib/exerciseDatabase';
import { ExerciseSelectorModal } from '../workout/ExerciseSelectorModal';
import { Plus, Trash2, Trophy } from 'lucide-react';
import { SetRow, SetRowHeadings } from '../workout/SetRow';
import { RemovedSet, countSets, removeSet, undoRemoveSet } from '../workout/removeSets';
import { RemovedExercise, removeExercise, restoreIndex, undoRemove } from '../workout/removeExercise';
import { UndoRow } from '../workout/UndoRow';
import { exerciseVolumeKg } from '../../lib/workoutCounts';
import { Modal } from '../ui/Modal';
import { useDiscardQuestion } from '../ui/useDiscardQuestion';
import { kg } from '../ui/format';
import { editedTimes } from './editedTimes';
import { exercisesToSave, isUntouched, openExercises } from './storedSets';
import { btn, field, iconBtn, label, muted, recordText, sectionTitle } from '../ui/styles';

interface EditWorkoutModalProps {
  workout: Workout;
  onSave: (updatedWorkout: Workout) => void;
  onClose: () => void;
  onDeleteWorkout?: (id: string) => void;
  previousWorkouts?: Workout[];
}

const sectionId = (exercise: WorkoutExercise) => `edit-exercise-${exercise.id}`;
const undoExerciseId = (item: RemovedExercise) => `edit-undo-${item.exercise.id}`;
const undoSetId = (item: RemovedSet) => `edit-undo-${item.exerciseId}-${item.set.id}`;

/** Where a removed set belongs now: just below the last set that was above it */
const placeOf = (sets: WorkoutSet[], item: RemovedSet) =>
  sets.reduce((place, s, i) => (item.aboveIds.includes(s.id) ? i + 1 : place), 0);

/** What the window shows of an exercise. Two that give the same text look the same to the person editing. */
const shownValues = (ex: WorkoutExercise) =>
  JSON.stringify([
    ex.exerciseId,
    ex.exerciseName,
    ex.isBodyweight ?? true,
    (ex.sets || []).map(s => [
      s.type || 'normal',
      Number(s.weightKg) || 0,
      Number(s.reps) || 0,
      Boolean(s.completed),
      s.isBodyweight ?? ex.isBodyweight ?? true
    ])
  ]);

export const EditWorkoutModal: React.FC<EditWorkoutModalProps> = ({
  workout,
  onSave,
  onClose,
  onDeleteWorkout,
  previousWorkouts
}) => {
  // Convert startedAt to local YYYY-MM-DDTHH:mm string for datetime-local input
  const getInitialDateTimeLocal = (isoString?: string) => {
    const d = isoString ? new Date(isoString) : new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  const [workoutName, setWorkoutName] = useState(workout.name || 'Workout');
  const [shownTimes] = useState(() => ({
    dateTimeLocal: getInitialDateTimeLocal(workout.startedAt || workout.completedAt),
    minutes: Math.max(5, Math.round((workout.durationSeconds || 3600) / 60))
  }));
  const [dateTimeLocal, setDateTimeLocal] = useState(shownTimes.dateTimeLocal);
  const [durationMinutes, setDurationMinutes] = useState(shownTimes.minutes);
  const [workoutNotes, setWorkoutNotes] = useState(workout.notes || '');
  // Edits stay in this window until saved. Every edit makes a new exercise object: that is how an
  // exercise nobody touched is recognised, and saved exactly as it was stored.
  const [opened] = useState(() => openExercises(workout.exercises));
  const [exercises, setExercises] = useState<WorkoutExercise[]>(() => [...opened.keys()]);
  // Nothing edited, or everything put back as it was
  const untouched = useMemo(() => {
    if (isUntouched(exercises, opened)) return true;
    const before = [...opened.keys()];
    return exercises.length === before.length && exercises.every((ex, i) => ex === before[i] || shownValues(ex) === shownValues(before[i]));
  }, [exercises, opened]);

  // Taken out in this window and still offering Undo
  const [removedExercises, setRemovedExercises] = useState<RemovedExercise[]>([]);
  const [removedSets, setRemovedSets] = useState<RemovedSet[]>([]);
  const [removalNews, setRemovalNews] = useState('');
  /** Element to focus once the list has been redrawn, because the one that had the focus is gone */
  const focusNextRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = focusNextRef.current && document.getElementById(focusNextRef.current);
    focusNextRef.current = null;
    if (!el) return;
    el.focus({ preventScroll: true });
    (el.closest('[data-undo-row]') || el).scrollIntoView({ block: 'nearest' });
  }, [exercises, removedExercises, removedSets]);

  const [showExerciseSelector, setShowExerciseSelector] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Recalculate totals
  const stats = useMemo(() => {
    let completedSets = 0;
    const targetedMuscles = new Set<MuscleId>();

    exercises.forEach(ex => {
      const def = EXERCISES_MAP[ex.exerciseId];
      const setsArr = Array.isArray(ex.sets) ? ex.sets : [];
      setsArr.forEach(s => {
        if (s && s.completed && s.type !== 'warmup') {
          completedSets++;
          if (def?.muscles) {
            def.muscles.forEach(m => targetedMuscles.add(m.muscleId));
          }
        }
      });
    });

    return {
      volume: Math.round(exercises.reduce((sum, ex) => sum + exerciseVolumeKg(ex), 0)),
      completedSets,
      targetedMuscles: Array.from(targetedMuscles)
    };
  }, [exercises]);

  const shownSets = untouched ? Number(workout.totalSets ?? stats.completedSets) || 0 : stats.completedSets;
  const shownVolume = untouched ? Number(workout.totalVolumeKg ?? stats.volume) || 0 : stats.volume;

  const handleAddExercise = (ex: Exercise) => {
    const isBW = ex.equipment === 'bodyweight' || isBodyweightExercise(ex.id, ex.name, ex.equipment);

    setExercises(prev => [
      ...prev,
      {
        id: `we_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        exerciseId: ex.id,
        exerciseName: ex.name,
        isBodyweight: isBW,
        sets: [
          {
            id: `s_${Date.now()}_1`,
            setNumber: 1,
            type: 'normal',
            isBodyweight: isBW,
            weightKg: 0,
            reps: 0,
            completed: false
          },
          {
            id: `s_${Date.now()}_2`,
            setNumber: 2,
            type: 'normal',
            isBodyweight: isBW,
            weightKg: 0,
            reps: 0,
            completed: false
          },
          {
            id: `s_${Date.now()}_3`,
            setNumber: 3,
            type: 'normal',
            isBodyweight: isBW,
            weightKg: 0,
            reps: 0,
            completed: false
          }
        ]
      }
    ]);
  };

  /** Removes it and offers Undo, or asks first when nothing would be left: only a clear yes deletes the workout */
  const handleRemoveExercise = (exIdx: number) => {
    if (countSets(exercises.filter((_, i) => i !== exIdx)) === 0) {
      setConfirmDelete(true);
      return;
    }
    const result = removeExercise(exercises, exIdx, removedExercises);
    focusNextRef.current = undoExerciseId(result.removed);
    setExercises(result.exercises);
    setRemovedExercises(prev => [...prev, result.removed]);
    setRemovedSets(prev => prev.filter(item => item.exerciseId !== result.removed.exercise.id));
    setRemovalNews(`Removed ${result.removed.exercise.exerciseName}. Undo is available.`);
  };

  const handleUndoExercise = (item: RemovedExercise) => {
    focusNextRef.current = sectionId(item.exercise);
    setExercises(prev => undoRemove(prev, item));
    setRemovedExercises(prev => prev.filter(r => r !== item));
    setRemovalNews(`${item.exercise.exerciseName} is back.`);
  };

  const handleDismissExercise = (item: RemovedExercise) => {
    const next = exercises[Math.min(restoreIndex(exercises, item), exercises.length - 1)];
    focusNextRef.current = next ? sectionId(next) : null;
    setRemovedExercises(prev => prev.filter(r => r !== item));
  };

  const handleToggleExerciseBodyweight = (exIdx: number) => {
    setExercises(prev => {
      const updated = [...prev];
      const target = updated[exIdx];
      const def = EXERCISES_MAP[target.exerciseId];
      const isBWCompatible = isBodyweightExercise(target.exerciseId, target.exerciseName, def?.equipment);
      if (!isBWCompatible) return prev;

      const currentIsBW = target.isBodyweight ?? true;
      const nextIsBW = !currentIsBW;

      updated[exIdx] = {
        ...target,
        isBodyweight: nextIsBW,
        sets: (target.sets || []).map((s: any) => ({
          ...s,
          isBodyweight: nextIsBW,
          weightKg: nextIsBW ? 0 : (s.weightKg && s.weightKg !== 0 ? s.weightKg : 20)
        }))
      };
      return updated;
    });
  };

  const handleUpdateSet = (
    exIdx: number,
    sIdx: number,
    updates: Partial<WorkoutSet>
  ) => {
    setExercises(prev =>
      prev.map((ex, i) =>
        i === exIdx ? { ...ex, sets: ex.sets.map((s, n) => (n === sIdx ? { ...s, ...updates } : s)) } : ex
      )
    );
  };

  const handleAddSet = (exIdx: number) => {
    setExercises(prev => {
      const updated = [...prev];
      const currentSets = [...updated[exIdx].sets];
      updated[exIdx] = { ...updated[exIdx], sets: currentSets };
      const lastSet = currentSets[currentSets.length - 1];
      const def = EXERCISES_MAP[updated[exIdx].exerciseId];
      const isBWCompatible = isBodyweightExercise(updated[exIdx].exerciseId, updated[exIdx].exerciseName, def?.equipment);
      const isBW = isBWCompatible ? (updated[exIdx].isBodyweight ?? true) : false;
      const lastSetIsBW = lastSet ? (lastSet.isBodyweight ?? isBW) : isBW;

      currentSets.push({
        id: `s_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        setNumber: currentSets.length + 1,
        type: 'normal',
        isBodyweight: isBW ? lastSetIsBW : false,
        weightKg: 0,
        reps: 0,
        completed: false
      });
      return updated;
    });
  };

  const handleRemoveSet = (exIdx: number, setIdx: number) => {
    // Without its last set the exercise goes too, and Undo then brings both back
    if (countSets([exercises[exIdx]]) <= 1) {
      handleRemoveExercise(exIdx);
      return;
    }
    const result = removeSet(exercises, exIdx, setIdx, removedSets);
    focusNextRef.current = undoSetId(result.removed);
    setExercises(result.exercises);
    setRemovedSets(prev => [...prev, result.removed]);
    setRemovalNews(`Removed ${setName(result.removed, exercises[exIdx])} of ${exercises[exIdx].exerciseName}. Undo is available.`);
  };

  const handleUndoSet = (item: RemovedSet, ex: WorkoutExercise) => {
    focusNextRef.current = `set-${item.set.id}`;
    setExercises(prev => undoRemoveSet(prev, item));
    setRemovedSets(prev => prev.filter(r => r !== item));
    setRemovalNews(`${setName(item, ex)} of ${ex.exerciseName} is back.`);
  };

  const isBodyweightMode = (ex: WorkoutExercise) =>
    isBodyweightExercise(ex.exerciseId, ex.exerciseName, EXERCISES_MAP[ex.exerciseId]?.equipment) && (ex.isBodyweight ?? true);

  /** "set 2, 60 kg × 6", or only "set 2" when nothing was filled in; worded as in the running workout */
  const setName = ({ set: s }: RemovedSet, ex: WorkoutExercise) => {
    const weight = Number(s.weightKg) || 0;
    const reps = Number(s.reps) || 0;
    const onlyBody = isBodyweightMode(ex) && (s.isBodyweight ?? true);
    const load = onlyBody ? (weight > 0 ? `BW+${kg(weight)}` : reps > 0 ? 'BW' : '') : weight > 0 ? kg(weight) : '';
    const values = [load, reps > 0 && (load ? reps : `${reps} reps`)].filter(Boolean).join(' × ');
    return `set ${s.setNumber}${values && `, ${values}`}`;
  };

  const exerciseUndoRows = (place: number) =>
    removedExercises
      .filter(item => restoreIndex(exercises, item) === place)
      .sort((a, b) => (b.aboveIds.includes(a.exercise.id) ? -1 : a.aboveIds.includes(b.exercise.id) ? 1 : 0))
      .map(item => (
        <div key={undoExerciseId(item)} className="py-3">
          <UndoRow
            id={undoExerciseId(item)}
            text={`Removed ${item.exercise.exerciseName}`}
            undoLabel={`Undo, put back ${item.exercise.exerciseName}`}
            dismissLabel={`Dismiss undo for ${item.exercise.exerciseName}`}
            onUndo={() => handleUndoExercise(item)}
            onDismiss={() => handleDismissExercise(item)}
            inSets
          />
        </div>
      ));

  const setUndoRows = (ex: WorkoutExercise, place: number) =>
    removedSets
      .filter(item => item.exerciseId === ex.id && placeOf(ex.sets, item) === place)
      .sort((a, b) => (b.aboveIds.includes(a.set.id) ? -1 : a.aboveIds.includes(b.set.id) ? 1 : 0))
      .map(item => (
        <UndoRow
          key={undoSetId(item)}
          id={undoSetId(item)}
          text={`Removed ${setName(item, ex)}`}
          undoLabel={`Undo, put back ${setName(item, ex)} of ${ex.exerciseName}`}
          dismissLabel={`Dismiss undo for ${setName(item, ex)} of ${ex.exerciseName}`}
          inSets
          onUndo={() => handleUndoSet(item, ex)}
          onDismiss={() => {
            focusNextRef.current = sectionId(ex);
            setRemovedSets(prev => prev.filter(r => r !== item));
          }}
        />
      ));

  const handleSave = () => {
    if (!workoutName.trim()) return;

    if (!untouched && countSets(exercises) === 0) {
      setConfirmDelete(true);
      return;
    }

    const updatedWorkout: Workout = {
      ...workout,
      name: workoutName.trim(),
      ...editedTimes(workout, shownTimes, { dateTimeLocal, minutes: durationMinutes }),
      notes: workoutNotes.trim(),
      // Untouched sets keep their stored totals too: an old workout can hold totals its sets don't add up to
      ...(!untouched && {
        exercises: exercisesToSave(exercises, opened),
        totalVolumeKg: stats.volume,
        totalSets: stats.completedSets,
        musclesTrained: stats.targetedMuscles
      })
    };

    onSave(updatedWorkout);
    onClose();
  };

  const changed =
    !untouched ||
    workoutName.trim() !== (workout.name || 'Workout').trim() ||
    workoutNotes.trim() !== (workout.notes || '').trim() ||
    dateTimeLocal !== shownTimes.dateTimeLocal ||
    durationMinutes !== shownTimes.minutes;
  const { tryToClose, question } = useDiscardQuestion(changed, onClose);

  // Quick Preset Handlers
  const handleSetToday = () => {
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    setDateTimeLocal(
      `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
        now.getHours()
      )}:${pad(now.getMinutes())}`
    );
  };

  const handleSetYesterday = () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const pad = (n: number) => n.toString().padStart(2, '0');
    setDateTimeLocal(
      `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(
        yesterday.getDate()
      )}T12:00`
    );
  };

  return (
    <Modal
      title="Edit workout"
      size="lg"
      onClose={tryToClose}
      bodyClassName="px-4 sm:px-5 pb-5"
      footer={
        <div className="flex items-center justify-end gap-2">
          <span className={`mr-auto text-sm tabular-nums ${muted}`}>
            {shownSets} {shownSets === 1 ? 'set' : 'sets'}, {shownVolume.toLocaleString()} kg
          </span>
          <button type="button" onClick={tryToClose} className={`${btn.quiet} min-h-11`}>
            Cancel
          </button>
          <button type="button" onClick={handleSave} disabled={!workoutName.trim() || !dateTimeLocal} className={btn.primary}>
            Save
          </button>
        </div>
      }
    >
      {(workout.prCount ?? 0) > 0 && (
        <p className={`mb-3 flex items-center gap-1.5 text-sm font-medium ${recordText}`}>
          <Trophy className="w-4 h-4" />
          {workout.prCount} personal {workout.prCount === 1 ? 'record' : 'records'} in this workout
        </p>
      )}
      <label htmlFor="edit-workout-name" className={label}>Name</label>
      <input
        id="edit-workout-name"
        type="text"
        value={workoutName}
        onChange={e => setWorkoutName(e.target.value)}
        className={field}
      />

      <div className="mt-4 grid sm:grid-cols-[2fr_1fr] gap-4">
        <div>
          <label htmlFor="edit-workout-date" className={label}>Started at</label>
          <input
            id="edit-workout-date"
            type="datetime-local"
            value={dateTimeLocal}
            onChange={e => setDateTimeLocal(e.target.value)}
            aria-describedby={dateTimeLocal ? undefined : 'edit-workout-date-missing'}
            className={field}
          />
          {!dateTimeLocal && (
            <p id="edit-workout-date-missing" role="alert" className="mt-1 text-sm text-rose-700 dark:text-rose-400">
              Choose a date to save
            </p>
          )}
          <div className="mt-1 flex gap-1">
            <button type="button" onClick={handleSetToday} className={btn.quiet}>Now</button>
            <button type="button" onClick={handleSetYesterday} className={btn.quiet}>Yesterday</button>
          </div>
        </div>
        <div>
          <label htmlFor="edit-workout-minutes" className={label}>Minutes</label>
          <input
            id="edit-workout-minutes"
            type="number"
            inputMode="numeric"
            min="5"
            max="360"
            value={durationMinutes}
            onFocus={e => e.target.select()}
            onChange={e => setDurationMinutes(Math.max(1, parseInt(e.target.value) || 45))}
            className={`${field} tabular-nums`}
          />
        </div>
      </div>

      <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
        {exercises.map((ex, exIdx) => {
          const def = EXERCISES_MAP[ex.exerciseId];
          const isBWCompatible = isBodyweightExercise(ex.exerciseId, ex.exerciseName, def?.equipment);
          const isBW = isBodyweightMode(ex);
          const sets = Array.isArray(ex.sets) ? ex.sets : [];
          return [
            ...exerciseUndoRows(exIdx),
            <section
              key={ex.id || exIdx}
              id={sectionId(ex)}
              tabIndex={-1}
              className="py-4 rounded-xl"
              aria-label={ex.exerciseName}
            >
              <div className="flex items-center gap-2 mb-2">
                <h3 className={`${sectionTitle} flex-1 min-w-0 wrap-anywhere pl-1`}>{ex.exerciseName}</h3>
                {isBWCompatible && (
                  <button
                    type="button"
                    onClick={() => handleToggleExerciseBodyweight(exIdx)}
                    className={btn.quiet}
                    title={isBW ? 'Log this exercise with an outside weight' : 'Log this exercise as bodyweight'}
                  >
                    {isBW ? 'Use weight' : 'Use bodyweight'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRemoveExercise(exIdx)}
                  className={iconBtn}
                  aria-label={`Remove ${ex.exerciseName}`}
                  title="Remove exercise"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <SetRowHeadings isBW={isBW} />
              <div className="space-y-1.5">
                {sets.map((s, sIdx) => [
                  ...setUndoRows(ex, sIdx),
                  <SetRow
                    key={s.id || sIdx}
                    set={s}
                    exerciseName={ex.exerciseName}
                    isBW={isBW}
                    record={s.isPR ? 'Personal record' : undefined}
                    onChange={updates => handleUpdateSet(exIdx, sIdx, updates)}
                    onRemove={() => handleRemoveSet(exIdx, sIdx)}
                  />
                ])}
                {setUndoRows(ex, sets.length)}
              </div>
              <button type="button" onClick={() => handleAddSet(exIdx)} className={`${btn.quiet} mt-1.5 w-full`}>
                <Plus className="w-4 h-4" /> Add set
              </button>
            </section>
          ];
        })}
        {exerciseUndoRows(exercises.length)}
      </div>
      {/* Always here, so a screen reader hears it change */}
      <p role="status" className="sr-only">{removalNews}</p>

      <button type="button" onClick={() => setShowExerciseSelector(true)} className={`${btn.secondary} mt-4 w-full`}>
        <Plus className="w-4 h-4" /> Add exercise
      </button>

      <label htmlFor="edit-workout-notes" className={`${label} mt-4`}>Notes</label>
      <textarea
        id="edit-workout-notes"
        rows={3}
        value={workoutNotes}
        onChange={e => setWorkoutNotes(e.target.value)}
        className={`${field} py-2.5 leading-relaxed`}
      />

      {showExerciseSelector && (
        <ExerciseSelectorModal
          title="Add exercise"
          onSelect={handleAddExercise}
          onClose={() => setShowExerciseSelector(false)}
          previousWorkouts={previousWorkouts}
          currentWorkoutId={workout.id}
        />
      )}

      {question}

      {confirmDelete && (
        <Modal
          title={`Delete ${workoutName.trim() || workout.name || 'this workout'}?`}
          description="Nothing would be left in this workout, so it would be deleted from your history. This can't be undone."
          size="sm"
          role="alertdialog"
          onTop
          dismissible
          onClose={() => setConfirmDelete(false)}
          footer={
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmDelete(false)} className={`${btn.secondary} flex-1`}>
                Keep workout
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteWorkout?.(workout.id);
                  onClose();
                }}
                className={`${btn.danger} flex-1`}
              >
                Delete workout
              </button>
            </div>
          }
        />
      )}
    </Modal>
  );
};
