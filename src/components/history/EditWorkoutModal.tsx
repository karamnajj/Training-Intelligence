import React, { useState, useMemo } from 'react';
import { Workout, WorkoutExercise, WorkoutSet, Exercise, MuscleId } from '../../types';
import { EXERCISES_MAP, isBodyweightExercise } from '../../lib/exerciseDatabase';
import { ExerciseSelectorModal } from '../workout/ExerciseSelectorModal';
import { Plus, Trash2, Trophy } from 'lucide-react';
import { SetRow, SetRowHeadings } from '../workout/SetRow';
import { countSets, withoutSet } from '../workout/removeSets';
import { Modal } from '../ui/Modal';
import { btn, field, iconBtn, label, muted, recordText, sectionTitle } from '../ui/styles';

interface EditWorkoutModalProps {
  workout: Workout;
  onSave: (updatedWorkout: Workout) => void;
  onClose: () => void;
  onDeleteWorkout?: (id: string) => void;
  previousWorkouts?: Workout[];
}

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
  const [dateTimeLocal, setDateTimeLocal] = useState(
    getInitialDateTimeLocal(workout.startedAt || workout.completedAt)
  );
  const [durationMinutes, setDurationMinutes] = useState(
    Math.max(5, Math.round((workout.durationSeconds || 3600) / 60))
  );
  const [workoutNotes, setWorkoutNotes] = useState(workout.notes || '');
  const [exercises, setExercises] = useState<WorkoutExercise[]>(() => {
    if (!workout.exercises) return [];
    return workout.exercises.map((ex: any, exIdx: number) => {
      let setsArr: any[] = [];
      if (Array.isArray(ex.sets)) {
        setsArr = [...ex.sets]; // edits stay in this window until saved
      } else if (ex.sets && typeof ex.sets === 'object') {
        setsArr = Object.values(ex.sets);
      } else if (typeof ex.sets === 'number') {
        setsArr = Array.from({ length: ex.sets }).map((_, sIdx) => ({
          id: `s_${exIdx}_${sIdx}`,
          setNumber: sIdx + 1,
          type: 'normal',
          weightKg: ex.weightKg || 0,
          reps: ex.reps || 0,
          completed: false
        }));
      }
      return {
        ...ex,
        sets: setsArr
      };
    });
  });

  const [showExerciseSelector, setShowExerciseSelector] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Recalculate totals
  const stats = useMemo(() => {
    let volume = 0;
    let completedSets = 0;
    const targetedMuscles = new Set<MuscleId>();

    exercises.forEach(ex => {
      const def = EXERCISES_MAP[ex.exerciseId];
      const setsArr = Array.isArray(ex.sets) ? ex.sets : [];
      setsArr.forEach(s => {
        if (s && s.completed && s.type !== 'warmup') {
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
      targetedMuscles: Array.from(targetedMuscles)
    };
  }, [exercises]);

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

  /** Takes the change, or asks first when it would leave the workout empty: only a clear yes deletes it */
  const keepOrAsk = (remaining: WorkoutExercise[]) => {
    if (countSets(remaining) === 0) setConfirmDelete(true);
    else setExercises(remaining);
  };

  const handleRemoveExercise = (exIdx: number) => keepOrAsk(exercises.filter((_, i) => i !== exIdx));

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
    setExercises(prev => {
      const updated = [...prev];
      updated[exIdx].sets[sIdx] = {
        ...updated[exIdx].sets[sIdx],
        ...updates
      };
      return updated;
    });
  };

  const handleAddSet = (exIdx: number) => {
    setExercises(prev => {
      const updated = [...prev];
      if (!Array.isArray(updated[exIdx].sets)) {
        updated[exIdx].sets = [];
      }
      const currentSets = updated[exIdx].sets;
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

  const handleRemoveSet = (exIdx: number, setIdx: number) =>
    keepOrAsk(withoutSet(exercises, exIdx, setIdx));

  const handleSave = () => {
    if (!workoutName.trim()) return;

    if (countSets(exercises) === 0) {
      setConfirmDelete(true);
      return;
    }

    const chosenDate = new Date(dateTimeLocal);
    const durationSec = durationMinutes * 60;
    const completedDate = new Date(chosenDate.getTime() + durationSec * 1000);

    const updatedWorkout: Workout = {
      ...workout,
      name: workoutName.trim(),
      startedAt: chosenDate.toISOString(),
      completedAt: completedDate.toISOString(),
      durationSeconds: durationSec,
      notes: workoutNotes.trim(),
      exercises: exercises,
      totalVolumeKg: stats.volume,
      totalSets: stats.completedSets,
      musclesTrained: stats.targetedMuscles
    };

    onSave(updatedWorkout);
    onClose();
  };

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
      onClose={onClose}
      bodyClassName="px-4 sm:px-5 pb-5"
      footer={
        <div className="flex items-center justify-end gap-2">
          <span className={`mr-auto text-sm tabular-nums ${muted}`}>
            {stats.completedSets} {stats.completedSets === 1 ? 'set' : 'sets'}, {stats.volume.toLocaleString()} kg
          </span>
          <button type="button" onClick={onClose} className={`${btn.quiet} min-h-11`}>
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
          const isBW = isBWCompatible ? (ex.isBodyweight ?? true) : false;
          return (
            <section key={ex.id || exIdx} className="py-4" aria-label={ex.exerciseName}>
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
                {(Array.isArray(ex.sets) ? ex.sets : []).map((s, sIdx) => (
                  <SetRow
                    key={s.id || sIdx}
                    set={s}
                    exerciseName={ex.exerciseName}
                    isBW={isBW}
                    record={s.isPR ? 'Personal record' : undefined}
                    onChange={updates => handleUpdateSet(exIdx, sIdx, updates)}
                    onRemove={() => handleRemoveSet(exIdx, sIdx)}
                  />
                ))}
              </div>
              <button type="button" onClick={() => handleAddSet(exIdx)} className={`${btn.quiet} mt-1.5 w-full`}>
                <Plus className="w-4 h-4" /> Add set
              </button>
            </section>
          );
        })}
      </div>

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
