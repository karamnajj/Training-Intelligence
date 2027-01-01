import React, { useState, useEffect, useMemo } from 'react';
import { Workout, PersonalRecord } from '../../types';
import { isBodyweightExercise } from '../../lib/exerciseDatabase';
import { computeAllWorkoutsPRs } from '../../lib/prMath';
import { isSetDone, setsOf } from '../../lib/workoutCounts';
import { EditWorkoutModal } from './EditWorkoutModal';
import { ChevronDown, Pencil, Plus, RotateCcw, Search, Trash2, Trophy } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { btn, card, field, muted, pageTitle, recordText } from '../ui/styles';

interface HistoryViewProps {
  workouts: Workout[];
  personalRecords?: PersonalRecord[];
  onRepeatWorkout: (workout: Workout) => void;
  onUpdateWorkout: (workout: Workout) => void;
  onDeleteWorkout: (id: string) => void;
  onStartNewWorkout: () => void;
  onClearAllWorkouts?: () => void;
  onSync?: () => Promise<void>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  workouts,
  onRepeatWorkout,
  onUpdateWorkout,
  onDeleteWorkout,
  onStartNewWorkout,
  onClearAllWorkouts,
  onSync
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedWorkoutId, setExpandedWorkoutId] = useState<string | null>(
    workouts[0]?.id || null
  );
  const [editingWorkout, setEditingWorkout] = useState<Workout | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showClearConfirmModal, setShowClearConfirmModal] = useState(false);

  // Compute PR achievements chronologically across all workouts in logbook
  const workoutsPRMap = useMemo(() => computeAllWorkoutsPRs(workouts), [workouts]);

  // Auto-sync on view mount
  useEffect(() => {
    void onSync?.();
  }, []);

  const filteredWorkouts = workouts.filter(w => {
    const matchesName = w.name?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesExercises = w.exercises?.some(e =>
      e.exerciseName?.toLowerCase().includes(searchTerm.toLowerCase())
    );
    return matchesName || matchesExercises;
  });

  const toggleExpand = (id: string) => {
    setExpandedWorkoutId(prev => (prev === id ? null : id));
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className={pageTitle}>History</h1>
      <p className={`text-sm tabular-nums ${muted}`}>
        {workouts.length} {workouts.length === 1 ? 'workout' : 'workouts'}
      </p>

      <div className="relative mt-4">
        <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${muted}`} />
        <input
          type="search"
          placeholder="Search workouts or exercises"
          aria-label="Search workouts or exercises"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          className={`${field} pl-10`}
        />
      </div>

      <div className="mt-4 space-y-3">
        {filteredWorkouts.map(w => {
          const isExpanded = expandedWorkoutId === w.id;
          const workoutDate = new Date(w.startedAt || w.completedAt || Date.now()) // the start, as in the edit window;
          const prInfo = workoutsPRMap.get(w.id);
          const prCount = prInfo?.prCount || w.prCount || 0;

          return (
            <article key={w.id} className={`${card} overflow-hidden`}>
              {/* The button is the name, so the heading holds nothing else; it is stretched over the whole row */}
              <div className="relative p-4 flex items-start gap-3 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors duration-150">
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold wrap-anywhere">
                    <button
                      type="button"
                      onClick={() => toggleExpand(w.id)}
                      aria-expanded={isExpanded}
                      aria-describedby={`history-summary-${w.id}`}
                      className="block w-full text-left cursor-pointer after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-blue-500"
                    >
                      {w.name || 'Workout'}
                    </button>
                  </h2>
                  <div id={`history-summary-${w.id}`}>
                    <p className={`mt-0.5 text-sm ${muted}`}>
                      {workoutDate.toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: workoutDate.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
                      })}
                      , {workoutDate.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                    </p>
                    <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm tabular-nums text-slate-700 dark:text-slate-300">
                      <span>{Math.round((w.durationSeconds || 0) / 60)} min</span>
                      <span>{w.totalSets} {w.totalSets === 1 ? 'set' : 'sets'}</span>
                      <span>{w.totalVolumeKg?.toLocaleString()} kg</span>
                      {prCount > 0 && (
                        <span className={`inline-flex items-center gap-1 font-medium ${recordText}`}>
                          <Trophy className="w-3.5 h-3.5" />
                          {prCount} {prCount === 1 ? 'PR' : 'PRs'}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 mt-0.5 shrink-0 transition-transform duration-200 ${muted} ${isExpanded ? 'rotate-180' : ''}`}
                />
              </div>

              {isExpanded && (
                <div className="px-4 pb-3">
                  {w.notes && (
                    <p className={`mb-3 text-sm leading-relaxed whitespace-pre-line wrap-anywhere max-w-prose ${muted}`}>{w.notes}</p>
                  )}

                  <div className="md:columns-2 md:gap-8">
                    {w.exercises?.map((ex, i) => {
                      const rawSets: any[] = ex?.sets && typeof ex.sets === 'object'
                        ? Object.values(ex.sets)
                        : setsOf(ex).map((s, sIdx) => ({
                            ...s,
                            id: `s_${i}_${sIdx}`,
                            setNumber: sIdx + 1,
                            weightKg: (ex as any).suggestedWeightKg || s.weightKg,
                            reps: (ex as any).repMin || s.reps || 10
                          }));
                      const readableSets = rawSets.filter(s => s && typeof s === 'object');
                      const completedCount = readableSets.filter(isSetDone).length;
                      const skippedCount = readableSets.length - completedCount;
                      const isBWCompatible = isBodyweightExercise(ex.exerciseId, ex.exerciseName);

                      return (
                        <section key={ex.id || i} className="py-3 border-t border-slate-200 dark:border-slate-800 break-inside-avoid">
                          <div className="flex items-baseline justify-between gap-3">
                            <h3 className="text-sm font-semibold wrap-anywhere">{ex.exerciseName}</h3>
                            <span className={`shrink-0 text-xs tabular-nums ${muted}`}>
                              {completedCount} {completedCount === 1 ? 'set' : 'sets'}
                            </span>
                          </div>
                          <ol className="mt-1 text-sm tabular-nums">
                            {rawSets.map((s, sIdx) => {
                              // Skipped here, not filtered before: records are looked up by a set's place in the list
                              if (!isSetDone(s)) return null;
                              const setKey = s.id || `${ex.exerciseId}_${sIdx}`;
                              const setPRInfo = prInfo?.setPRs[setKey] || (s.isPR ? { isPR: true, prType: s.prType, detail: undefined } : undefined);
                              const weight = s.weightKg ?? 0;
                              const load = !isBWCompatible
                                ? `${weight} kg`
                                : weight > 0 && s.isBodyweight
                                ? `Bodyweight +${weight} kg`
                                : weight > 0
                                ? `${weight} kg`
                                : 'Bodyweight';
                              return (
                                <li key={s.id || sIdx} className="flex items-baseline gap-3 py-0.5">
                                  <span className={`w-4 shrink-0 ${muted}`}>{s.setNumber || sIdx + 1}</span>
                                  <span>
                                    {load} × {s.reps ?? 0}
                                    {s.type && s.type !== 'normal' && <span className={muted}>, {s.type}</span>}
                                  </span>
                                  {setPRInfo?.isPR && (
                                    <span
                                      className={`ml-auto inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${recordText}`}
                                      title={setPRInfo.detail || undefined}
                                    >
                                      <Trophy className="w-3 h-3" />
                                      {setPRInfo.prType === 'weight' ? 'Weight PR' : setPRInfo.prType === 'reps' ? 'Rep PR' : 'PR'}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                          {skippedCount > 0 && (
                            <p className={`text-sm tabular-nums ${muted}`}>
                              {skippedCount} {skippedCount === 1 ? 'set' : 'sets'} skipped
                            </p>
                          )}
                        </section>
                      );
                    })}
                  </div>

                  <div className="pt-3 flex flex-wrap items-center gap-1 border-t border-slate-200 dark:border-slate-800">
                    {confirmDeleteId === w.id ? (
                      <>
                        <p className="mr-auto pl-1 text-sm font-medium">Delete this workout?</p>
                        <button onClick={() => setConfirmDeleteId(null)} className={`${btn.quiet} min-h-11`}>
                          Cancel
                        </button>
                        <button
                          onClick={() => {
                            onDeleteWorkout(w.id);
                            setConfirmDeleteId(null);
                          }}
                          className={btn.danger}
                        >
                          Delete
                        </button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => onRepeatWorkout(w)} className={`${btn.secondary} max-[360px]:px-2.5`} title="Start a workout with these exercises and weights">
                          <RotateCcw className="w-4 h-4" /> Repeat
                        </button>
                        <button onClick={() => setEditingWorkout(w)} className={`${btn.quiet} min-h-11 max-[360px]:px-2`} title="Change the date, exercises or sets">
                          <Pencil className="w-4 h-4" /> Edit
                        </button>
                        <button onClick={() => setConfirmDeleteId(w.id)} className={`${btn.quiet} min-h-11 max-[360px]:px-2 ml-auto`} title="Delete workout">
                          <Trash2 className="w-4 h-4" /> Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </article>
          );
        })}

        {filteredWorkouts.length === 0 && (
          <div className="py-16 text-center">
            <h2 className="text-base font-semibold">{workouts.length === 0 ? 'No workouts yet' : 'No workouts match'}</h2>
            <p className={`mt-1 text-sm ${muted}`}>
              {workouts.length === 0 ? 'Finished workouts are kept here.' : 'Try another workout or exercise name.'}
            </p>
            {workouts.length === 0 && (
              <button onClick={onStartNewWorkout} className={`${btn.primary} mt-4`}>
                <Plus className="w-4 h-4" /> Blank workout
              </button>
            )}
          </div>
        )}
      </div>

      {onClearAllWorkouts && workouts.length > 0 && !searchTerm && (
        <div className="mt-8 flex justify-center">
          <button onClick={() => setShowClearConfirmModal(true)} className={btn.dangerQuiet}>
            Delete all workouts
          </button>
        </div>
      )}

      {editingWorkout && (
        <EditWorkoutModal
          workout={editingWorkout}
          onSave={updated => {
            onUpdateWorkout(updated);
            setEditingWorkout(null);
          }}
          onDeleteWorkout={onDeleteWorkout}
          previousWorkouts={workouts}
          onClose={() => setEditingWorkout(null)}
        />
      )}

      {showClearConfirmModal && (
        <Modal
          title={workouts.length === 1 ? 'Delete your workout?' : `Delete all ${workouts.length} workouts?`}
          description="They are removed from this device and the cloud, with their records and stats. This can't be undone."
          role="alertdialog"
          dismissible
          onClose={() => setShowClearConfirmModal(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowClearConfirmModal(false)} className={`${btn.secondary} max-sm:flex-1`}>
                Keep them
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowClearConfirmModal(false);
                  if (onClearAllWorkouts) onClearAllWorkouts();
                }}
                className={`${btn.danger} max-sm:flex-1`}
              >
                Delete all
              </button>
            </div>
          }
        />
      )}
    </div>
  );
};
