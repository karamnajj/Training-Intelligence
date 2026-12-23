import React, { useState } from 'react';
import { MuscleId, MuscleExposureData } from '../../types';
import { BodyMapSVG } from './BodyMapSVG';
import { MuscleDetailModal } from './MuscleDetailModal';
import {
  MUSCLE_CATALOG,
  FRESHNESS_COLORS,
  formatTimeSinceTraining,
  getRecoveryPercentage,
  getEffectiveMuscleData
} from '../../lib/muscleMath';
import { Dumbbell, ChevronRight, X } from 'lucide-react';

interface BodyMapProps {
  musclesData: Record<MuscleId, MuscleExposureData>;
  onTrainMuscle?: (muscleId: MuscleId) => void;
  className?: string;
  defaultView?: 'front' | 'back' | 'both';
  hideHeader?: boolean;
}

export const BodyMap: React.FC<BodyMapProps> = ({
  musclesData,
  onTrainMuscle,
  className = '',
  defaultView = 'both',
  hideHeader = false
}) => {
  const [activeView, setActiveView] = useState<'front' | 'back' | 'both'>(defaultView);
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleId | null>(null);
  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleId | null>(null);
  const [modalMuscle, setModalMuscle] = useState<MuscleId | null>(null);

  const activeMuscleId = hoveredMuscle || selectedMuscle;
  const activeData = activeMuscleId ? getEffectiveMuscleData(activeMuscleId, musclesData) : null;
  const activeInfo = activeMuscleId ? MUSCLE_CATALOG[activeMuscleId] : null;

  const recoveryPct = getRecoveryPercentage(activeData);

  const handleSelectMuscle = (id: MuscleId) => {
    // If clicking on already selected muscle, toggle/declick off!
    if (selectedMuscle === id) {
      setSelectedMuscle(null);
      setModalMuscle(null);
    } else {
      setSelectedMuscle(id);
      setModalMuscle(id);
    }
  };

  return (
    <div className={`relative flex flex-col items-center w-full ${className}`}>
      {/* 1. Fitbod Perspective Toggle Control */}
      <div className="w-full flex items-center justify-between gap-3 mb-3">
        {!hideHeader && (
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Muscle Recovery Status
            </span>
          </div>
        )}

        {/* Minimalist Segmented View Switcher */}
        <div className="mx-auto sm:ml-auto sm:mr-0 inline-flex items-center bg-slate-200/60 dark:bg-slate-800/80 p-1 rounded-2xl border border-slate-300/40 dark:border-slate-700/60 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveView('front')}
            className={`px-4 py-1.5 rounded-xl transition-all cursor-pointer ${
              activeView === 'front'
                ? 'bg-white dark:bg-slate-700 text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Front
          </button>
          <button
            type="button"
            onClick={() => setActiveView('back')}
            className={`px-4 py-1.5 rounded-xl transition-all cursor-pointer ${
              activeView === 'back'
                ? 'bg-white dark:bg-slate-700 text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => setActiveView('both')}
            className={`px-3.5 py-1.5 rounded-xl transition-all cursor-pointer ${
              activeView === 'both'
                ? 'bg-white dark:bg-slate-700 text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Dual
          </button>
        </div>
      </div>

      {/* 2. Fitbod High-Precision Body Canvas */}
      <div
        className="w-full flex items-center justify-center py-2 relative"
        onClick={() => {
          setSelectedMuscle(null);
          setHoveredMuscle(null);
        }}
      >
        <div className="w-full max-w-2xl flex flex-col md:flex-row items-center justify-center gap-8 md:gap-12">
          {(activeView === 'front' || activeView === 'both') && (
            <div className="w-full max-w-[270px] sm:max-w-[290px] md:max-w-[240px] flex flex-col items-center">
              <span className="text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-2 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                Front View
              </span>
              <BodyMapSVG
                view="front"
                musclesData={musclesData}
                selectedMuscle={selectedMuscle}
                hoveredMuscle={hoveredMuscle}
                onHoverMuscle={setHoveredMuscle}
                onSelectMuscle={handleSelectMuscle}
              />
            </div>
          )}

          {(activeView === 'back' || activeView === 'both') && (
            <div className="w-full max-w-[270px] sm:max-w-[290px] md:max-w-[240px] flex flex-col items-center">
              <span className="text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-2 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                Back View
              </span>
              <BodyMapSVG
                view="back"
                musclesData={musclesData}
                selectedMuscle={selectedMuscle}
                hoveredMuscle={hoveredMuscle}
                onHoverMuscle={setHoveredMuscle}
                onSelectMuscle={handleSelectMuscle}
              />
            </div>
          )}
        </div>
      </div>

      {/* 3. Floating Fitbod Muscle Inspector Card */}
      <div className="w-full max-w-lg mt-3">
        {activeMuscleId && activeData && activeInfo ? (
          <div
            onClick={() => setModalMuscle(activeMuscleId)}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg flex items-center justify-between gap-3 cursor-pointer hover:border-blue-500/60 transition-all animate-in fade-in duration-200"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shrink-0 shadow-xs"
                style={{
                  backgroundColor: `${FRESHNESS_COLORS[activeData.freshnessStatus].fill}20`,
                  color: FRESHNESS_COLORS[activeData.freshnessStatus].fill
                }}
              >
                {recoveryPct}%
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                    {activeInfo.name}
                  </h4>
                  <span
                    className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: `${FRESHNESS_COLORS[activeData.freshnessStatus].fill}20`,
                      color: FRESHNESS_COLORS[activeData.freshnessStatus].fill
                    }}
                  >
                    {FRESHNESS_COLORS[activeData.freshnessStatus].label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  Last trained: {formatTimeSinceTraining(activeData.daysSinceTraining, activeData.lastTrainedAt, new Date(), true)} • {activeData.effectiveSets7d} sets (7d)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onTrainMuscle && (
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    onTrainMuscle(activeMuscleId);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1 shadow-sm transition-all"
                >
                  <Dumbbell className="w-3.5 h-3.5" />
                  <span>Train</span>
                </button>
              )}
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setSelectedMuscle(null);
                  setHoveredMuscle(null);
                  setModalMuscle(null);
                }}
                className="w-7 h-7 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Deselect muscle"
                aria-label="Deselect muscle"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-2xl bg-slate-100/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-600" />
            <span>Hover or tap any muscle group to inspect live biological recovery</span>
          </div>
        )}
      </div>

      {/* 4. Fitbod Recovery Status Legend */}
      <div className="flex items-center justify-center gap-4 mt-4 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-xs shadow-emerald-500/50" />
          <span className="font-semibold text-slate-700 dark:text-slate-300">Recovered (100%)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shadow-xs shadow-amber-500/50" />
          <span className="font-semibold text-slate-700 dark:text-slate-300">Moderate (70%)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-orange-500 shadow-xs shadow-orange-500/50" />
          <span className="font-semibold text-slate-700 dark:text-slate-300">Recently Trained (40%)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-xs shadow-rose-500/50" />
          <span className="font-semibold text-slate-700 dark:text-slate-300">Fatigued (20%)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-400 dark:bg-slate-600" />
          <span className="font-semibold text-slate-700 dark:text-slate-300">Untrained</span>
        </div>
      </div>

      {/* Modal Detail View on Click */}
      {modalMuscle && (
        <MuscleDetailModal
          muscleId={modalMuscle}
          muscleData={getEffectiveMuscleData(modalMuscle, musclesData) || musclesData[modalMuscle]}
          onClose={() => {
            setModalMuscle(null);
            setSelectedMuscle(null);
          }}
          onSelectForWorkout={onTrainMuscle}
        />
      )}
    </div>
  );
};
