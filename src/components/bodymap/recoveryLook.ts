import { MuscleFreshnessState } from '../../types';

/** One name, colour and level per recovery state, shared by the diagram, its key and the muscle details. */
export interface RecoveryLook {
  label: string;
  /** Shown in the key; untrained muscles have nothing to recover from */
  level: string;
  fillClass: string;
  dotClass: string;
  textClass: string;
}

export const RECOVERY_LOOK: Record<MuscleFreshnessState, RecoveryLook> = {
  fresh: {
    label: 'Recovered',
    level: '100%',
    fillClass: 'fill-[#2fb98a]',
    dotClass: 'bg-[#2fb98a]',
    textClass: 'text-emerald-700 dark:text-emerald-400'
  },
  moderate: {
    label: 'Almost there',
    level: '70%',
    fillClass: 'fill-[#f2cf4a]',
    dotClass: 'bg-[#f2cf4a]',
    textClass: 'text-yellow-800 dark:text-yellow-400'
  },
  recently_trained: {
    label: 'Recovering',
    level: '40%',
    fillClass: 'fill-[#ee7f33]',
    dotClass: 'bg-[#ee7f33]',
    textClass: 'text-orange-700 dark:text-orange-400'
  },
  high_recent_exposure: {
    label: 'Fatigued',
    level: '20%',
    fillClass: 'fill-[#d9432f]',
    dotClass: 'bg-[#d9432f]',
    textClass: 'text-red-700 dark:text-red-400'
  },
  untrained: {
    label: 'Not trained',
    level: 'Rested',
    fillClass: 'fill-slate-400 dark:fill-slate-500',
    dotClass: 'bg-slate-400 dark:bg-slate-500',
    textClass: 'text-slate-600 dark:text-slate-300'
  }
};
