import React from 'react';
import { MuscleId, MuscleExposureData } from '../../types';
import {
  MUSCLE_CATALOG,
  getMuscleBroName,
  isArmMuscle,
  formatTimeSinceTraining,
  getRecoveryPercentage
} from '../../lib/muscleMath';
import { RECOVERY_LOOK } from './recoveryLook';
import { Modal } from '../ui/Modal';

interface MuscleDetailModalProps {
  muscleId: MuscleId | null;
  muscleData: MuscleExposureData | null;
  onClose: () => void;
  onSelectForWorkout?: (muscleId: MuscleId) => void;
}

export const MuscleDetailModal: React.FC<MuscleDetailModalProps> = ({
  muscleId,
  muscleData,
  onClose,
  onSelectForWorkout
}) => {
  if (!muscleId || !muscleData) return null;

  const info = MUSCLE_CATALOG[muscleId];
  const look = RECOVERY_LOOK[muscleData.freshnessStatus];
  const untrained = muscleData.freshnessStatus === 'untrained';
  const onlyHelped = isArmMuscle(muscleId) && muscleData.isIndirectOnly;
  const shortName = getMuscleBroName(info.name);
  const scientificName = info.name.match(/\(([^)]+)\)/)?.[1];

  const facts = [
    {
      label: 'Last trained',
      value: formatTimeSinceTraining(muscleData.daysSinceTraining, muscleData.lastTrainedAt, new Date(), false)
    },
    {
      label: 'Sets this week',
      value: muscleData.effectiveSets7d,
      note:
        typeof muscleData.directSets7d === 'number'
          ? `${muscleData.directSets7d} direct, ${muscleData.indirectSets7d || 0} helping`
          : undefined
    },
    { label: 'Sets in 30 days', value: muscleData.effectiveSets30d },
    { label: 'Times a week', value: muscleData.frequencyWeekly }
  ];

  return (
    <Modal
      title={shortName}
      titleId="muscle-title"
      description={scientificName}
      onClose={onClose}
      dismissible
      closeId="close-muscle-modal-btn"
      closeLabel="Close muscle details"
      footer={
        <div className="flex gap-2">
          <button
            id="close-muscle-modal-bottom-btn"
            onClick={onClose}
            className="h-11 px-4 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            Close
          </button>
          {onSelectForWorkout && (
            <button
              id="plan-workout-with-muscle-btn"
              onClick={() => {
                onSelectForWorkout(muscleId);
                onClose();
              }}
              className="flex-1 h-11 px-4 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              Train {shortName}
            </button>
          )}
        </div>
      }
    >
        <div className="space-y-5">
          <p className={`flex items-center gap-2 text-sm font-semibold ${look.textClass}`}>
            <span className={`w-3 h-3 rounded-full shrink-0 ${look.dotClass}`} />
            {untrained ? look.label : `${getRecoveryPercentage(muscleData)}% recovered`}
          </p>
          <div>
            <p className="text-base text-slate-900 dark:text-white leading-relaxed">{muscleData.recommendation}</p>
            {onlyHelped && (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                It only helped in other lifts this time, so it recovers faster and can still get its own arm day.
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-4 py-4 border-y border-slate-200 dark:border-slate-800">
            {facts.map(fact => (
              <div key={fact.label}>
                <dt className="text-xs text-slate-600 dark:text-slate-400">{fact.label}</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {fact.value}
                  {fact.note && (
                    <span className="block text-xs font-normal text-slate-600 dark:text-slate-400">{fact.note}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>

          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Recent exercises</h4>
            {muscleData.recentExercises && muscleData.recentExercises.length > 0 ? (
              <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-800">
                {muscleData.recentExercises.map((ex, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0 text-slate-900 dark:text-slate-100">{ex.exerciseName}</span>
                    <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-400">
                      {ex.sets} {ex.sets === 1 ? 'set' : 'sets'},{' '}
                      {new Date(ex.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Nothing logged for this muscle yet. Exercises you do for it will show up here.
              </p>
            )}
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{info.description}</p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Recovery is an estimate from the sets you logged and how long ago you did them.
          </p>
        </div>
    </Modal>
  );
};
