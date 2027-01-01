import React, { useLayoutEffect, useState } from 'react';
import { MuscleId, MuscleExposureData, MuscleFreshnessState } from '../../types';
import { BodyMapSVG } from './BodyMapSVG';
import { MuscleDetailModal } from './MuscleDetailModal';
import { RECOVERY_LOOK } from './recoveryLook';
import {
  MUSCLE_CATALOG,
  formatTimeSinceTraining,
  getMuscleBroName,
  getRecoveryPercentage,
  getEffectiveMuscleData
} from '../../lib/muscleMath';
import { ChevronRight, Dumbbell, X } from 'lucide-react';
import { aboveResumeBar, aboveTabBar, docked } from '../ui/styles';

type BodyView = 'front' | 'back' | 'both';

interface BodyMapProps {
  musclesData: Record<MuscleId, MuscleExposureData>;
  onTrainMuscle?: (muscleId: MuscleId) => void;
  className?: string;
  defaultView?: BodyView;
  hideHeader?: boolean;
  /** A muscle's card is open or not. On a phone it then has the place above the tab bar. */
  onCardToggle?: (open: boolean) => void;
  /** The Resume bar is showing, so the card stays above that */
  workoutRunning?: boolean;
}

const VIEWS: Array<{ id: BodyView; label: string }> = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'both', label: 'Both' }
];

const HINT = 'Tap a muscle to see how recovered it is';

const KEY_ORDER: MuscleFreshnessState[] = [
  'high_recent_exposure',
  'recently_trained',
  'moderate',
  'fresh',
  'untrained'
];

export const BodyMap: React.FC<BodyMapProps> = ({
  musclesData,
  onTrainMuscle,
  className = '',
  defaultView = 'both',
  hideHeader = false,
  onCardToggle,
  workoutRunning = false
}) => {
  const [activeView, setActiveView] = useState<BodyView>(defaultView);
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleId | null>(null);
  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleId | null>(null);
  const [modalMuscle, setModalMuscle] = useState<MuscleId | null>(null);

  const activeMuscleId = hoveredMuscle || selectedMuscle;
  const activeData = activeMuscleId ? getEffectiveMuscleData(activeMuscleId, musclesData) : null;
  const activeLook = activeData ? RECOVERY_LOOK[activeData.freshnessStatus] : null;

  const cardOpen = Boolean(activeMuscleId && activeData && activeLook);
  // Before the screen is painted, so the card and what it replaces never show together
  useLayoutEffect(() => onCardToggle?.(cardOpen), [cardOpen]);

  const clearSelection = () => {
    setSelectedMuscle(null);
    setHoveredMuscle(null);
  };

  const shownViews: Array<'front' | 'back'> = activeView === 'both' ? ['front', 'back'] : [activeView];

  return (
    <div className={`w-full md:flex md:flex-col [--muscle-card:5rem] max-[359px]:[--muscle-card:6rem] ${className}`}>
      <div className="flex items-center justify-between gap-3 md:mb-4">
        {!hideHeader && (
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Muscle recovery</h2>
        )}
        <div
          role="group"
          aria-label="Body view"
          className="ml-auto inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1 text-sm font-medium"
        >
          {VIEWS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeView === id}
              onClick={() => setActiveView(id)}
              className={`h-9 px-3.5 rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${
                activeView === id
                  ? 'bg-white dark:bg-slate-600 text-slate-950 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* On phones the hint is up here, because the Start card covers the place of the muscle card */}
      <p className={`md:hidden my-1 text-center text-xs text-slate-600 dark:text-slate-400 ${cardOpen ? 'invisible' : ''}`}>
        {HINT}
      </p>

      {/* From tablet width the muscle card is above the figures, and they shrink to fit the window's height */}
      <div className="flex justify-center gap-3 sm:gap-8 md:order-2" onClick={clearSelection}>
        {shownViews.map(view => (
          <figure key={view} className={`w-full ${
              activeView === 'both'
                ? 'max-w-[270px] md:max-w-[max(9.5rem,min(270px,calc((100dvh-26rem)*0.4255)))]'
                : 'max-w-[290px] md:max-w-[max(9.5rem,min(290px,calc((100dvh-26rem)*0.4255)))]'
            }`}>
            <BodyMapSVG
              view={view}
              musclesData={musclesData}
              selectedMuscle={selectedMuscle}
              hoveredMuscle={hoveredMuscle}
              onHoverMuscle={setHoveredMuscle}
              onSelectMuscle={id => setSelectedMuscle(current => (current === id ? null : id))}
            />
            {activeView === 'both' && (
              <figcaption className="md:mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                {view === 'front' ? 'Front' : 'Back'}
              </figcaption>
            )}
          </figure>
        ))}
      </div>

      {/* Choosing a muscle never moves the page. From tablet width this keeps its height without one. On
          phones it lies over the legend, taking no room of its own, and stays in view above the tab bar. */}
      <div
        className={`md:order-1 md:mb-3 min-h-[var(--muscle-card)] flex items-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${
          cardOpen
            ? `max-md:mt-3 max-md:-mb-[calc(var(--muscle-card)+0.75rem)] ${docked} ${workoutRunning ? aboveResumeBar : aboveTabBar}`
            : 'max-md:hidden'
        }`}
      >
        {activeMuscleId && activeData && activeLook ? (
          <div className="w-full min-w-0 flex items-center gap-1 p-2">
            <button
              type="button"
              onClick={() => setModalMuscle(activeMuscleId)}
              title="See muscle details"
              className="flex-1 min-w-0 min-h-11 px-2 py-1 flex items-center gap-1 rounded-xl text-left cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              <span className="min-w-0 flex-1" aria-live="polite">
                <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                  {getMuscleBroName(MUSCLE_CATALOG[activeMuscleId].name)}
                </span>
                <span className={`block text-xs font-semibold tabular-nums ${activeLook.textClass}`}>
                  {activeData.freshnessStatus === 'untrained'
                    ? 'No recent sets'
                    : `${getRecoveryPercentage(activeData)}% recovered`}
                </span>
                {activeData.freshnessStatus !== 'untrained' && (
                  <span className="block text-xs text-slate-600 dark:text-slate-400">
                    {formatTimeSinceTraining(activeData.daysSinceTraining, activeData.lastTrainedAt, new Date(), true)},{' '}
                    {activeData.effectiveSets7d} sets this week
                  </span>
                )}
              </span>
              <ChevronRight className="w-4 h-4 max-[359px]:hidden shrink-0 text-slate-500 dark:text-slate-400" />
            </button>
            {onTrainMuscle && (
              <button
                type="button"
                onClick={() => onTrainMuscle(activeMuscleId)}
                className="h-11 px-4 shrink-0 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
              >
                <Dumbbell className="w-4 h-4 max-[359px]:hidden" />
                Train
              </button>
            )}
            <button
              type="button"
              onClick={clearSelection}
              aria-label="Clear muscle"
              title="Clear muscle"
              className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <p className="w-full px-4 text-center text-sm text-slate-600 dark:text-slate-400">
            {HINT}
          </p>
        )}
      </div>

      <ul
        aria-label="What the colours mean"
        className={`mt-7 md:mt-4 md:order-3 max-md:min-h-[calc(var(--muscle-card)-1rem)] grid grid-cols-5 max-[359px]:grid-cols-[repeat(5,auto)] content-start gap-1 text-center text-xs leading-tight text-slate-600 dark:text-slate-300 ${
          cardOpen ? 'max-md:invisible' : ''
        }`}
      >
        {KEY_ORDER.map(state => (
          <li key={state} className="flex flex-col items-center gap-1">
            <span className={`w-3 h-3 rounded-full ${RECOVERY_LOOK[state].dotClass}`} />
            <span>{RECOVERY_LOOK[state].label}</span>
            <span className="tabular-nums text-slate-500 dark:text-slate-400">{RECOVERY_LOOK[state].level}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 md:order-4 text-center text-xs text-balance text-slate-600 dark:text-slate-400">
        The percentages are an estimate from how hard and how recently each muscle was trained. 100% is ready to train hard.
      </p>

      {modalMuscle && (
        <MuscleDetailModal
          muscleId={modalMuscle}
          muscleData={getEffectiveMuscleData(modalMuscle, musclesData) || musclesData[modalMuscle]}
          onClose={() => setModalMuscle(null)}
          onSelectForWorkout={onTrainMuscle}
        />
      )}
    </div>
  );
};
