import React from 'react';
import { WorkoutSet } from '../../types';
import { Check, ChevronDown, Trophy, X } from 'lucide-react';
import { repsHint, toggleDone, weightHint } from './setValues';
import { muted, overlaySelect, recordText } from '../ui/styles';

const SET_TYPES: [type: WorkoutSet['type'], name: string][] = [
  ['normal', 'Normal'],
  ['warmup', 'Warmup'],
  ['drop', 'Drop'],
  ['failure', 'Failure']
];

/** Number and type, weight, reps, done, remove */
const row = 'grid grid-cols-[3.75rem_minmax(0,1.5fr)_minmax(0,1fr)_2.75rem_1.75rem] gap-x-1.5 sm:gap-x-3 items-center';

export const SetRowHeadings: React.FC<{ isBW: boolean }> = ({ isBW }) => (
  <div className={`${row} pb-1 text-xs ${muted}`} aria-hidden="true">
    <span className="pl-1">Set</span>
    <span className="text-center">{isBW ? 'Added kg' : 'kg'}</span>
    <span className="text-center">Reps</span>
    <span className="text-center">Done</span>
  </div>
);

interface SetRowProps {
  set: WorkoutSet;
  exerciseName: string;
  /** The exercise can be done with bodyweight, and is set to that */
  isBW: boolean;
  /** The same set last time: a hint in empty fields, saved if they are still empty when the set is done */
  prevSet?: WorkoutSet;
  /** What record this set is, if any */
  record?: string;
  onChange: (updates: Partial<WorkoutSet>) => void;
  onRemove: () => void;
}

/** One set, editable with a thumb: used while training and when correcting a past workout. */
export const SetRow: React.FC<SetRowProps> = ({ set, exerciseName, isBW, prevSet, record, onChange, onRemove }) => {
  const setBW = isBW ? (set.isBodyweight ?? true) : false;
  const noWeight = set.weightKg === 0 || !set.weightKg;
  const name = `set ${set.setNumber} of ${exerciseName}`;
  const numberField = `w-full h-11 rounded-xl border bg-white dark:bg-slate-950 text-center text-base font-semibold tabular-nums text-slate-900 dark:text-white placeholder:font-normal placeholder:text-slate-500 dark:placeholder:text-slate-400 transition-colors duration-150 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/40 ${
    set.completed ? 'border-emerald-600/50 dark:border-emerald-500/40' : 'border-slate-300 dark:border-slate-700'
  }`;

  return (
    <div className={`${row} rounded-xl transition-colors duration-150 ${set.completed ? 'bg-emerald-50 dark:bg-emerald-950/40' : ''}`}>
      {/* The select lies over its label, so all of it can be tapped and no name is cut off */}
      <span className="relative h-11 flex flex-col justify-center pl-1 rounded-xl has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-blue-500">
        <span className="text-sm font-semibold leading-tight tabular-nums">{set.setNumber}</span>
        <span
          className={`flex items-center gap-0.5 text-xs leading-tight ${
            !set.type || set.type === 'normal' ? muted : 'font-medium text-blue-700 dark:text-blue-400'
          }`}
        >
          {SET_TYPES.find(([type]) => type === set.type)?.[1] || 'Normal'}
          <ChevronDown className="w-3 h-3 shrink-0" />
        </span>
        <select
          aria-label={`Type of ${name}`}
          value={set.type}
          onChange={e => onChange({ type: e.target.value as WorkoutSet['type'] })}
          className={overlaySelect}
        >
          {SET_TYPES.map(([type, label]) => (
            <option key={type} value={type}>{label}</option>
          ))}
        </select>
      </span>

      <div className="relative">
        <input
          type="number"
          inputMode="decimal"
          step="0.5"
          min="0"
          aria-label={`${setBW ? 'Added weight' : 'Weight'} in kg, ${name}`}
          value={noWeight ? '' : set.weightKg}
          onFocus={e => e.target.select()}
          onChange={e => {
            const val = parseFloat(e.target.value.replace(/^0+(?=\d)/, ''));
            onChange({ weightKg: isNaN(val) ? 0 : val });
          }}
          placeholder={setBW ? '+0' : `${weightHint(setBW, prevSet) ?? 'kg'}`}
          className={`${numberField} ${isBW ? 'pl-1 pr-10' : 'px-1'}`}
        />
        {/* Bodyweight or an outside weight, for this set only */}
        {isBW && (
          <button
            type="button"
            aria-pressed={setBW}
            aria-label={`Bodyweight, ${name}`}
            onClick={() =>
              onChange(
                !setBW || (set.weightKg ?? 0) > 0
                  ? { isBodyweight: true, weightKg: 0 }
                  : { isBodyweight: false, weightKg: prevSet?.weightKg && prevSet.weightKg > 0 ? prevSet.weightKg : 20 }
              )
            }
            className={`absolute right-0.5 inset-y-0.5 w-9 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
              setBW
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title={setBW && noWeight ? 'Bodyweight set. Tap to log an outside weight instead.' : 'Make this a bodyweight set'}
          >
            BW
          </button>
        )}
      </div>

      <input
        type="number"
        inputMode="numeric"
        min="1"
        aria-label={`Reps, ${name}`}
        value={set.reps === 0 || !set.reps ? '' : set.reps}
        onFocus={e => e.target.select()}
        onChange={e => {
          const val = parseInt(e.target.value.replace(/^0+(?=\d)/, ''), 10);
          onChange({ reps: isNaN(val) ? 0 : val });
        }}
        placeholder={`${repsHint(prevSet) ?? 'reps'}`}
        className={`${numberField} px-1`}
      />

      <button
        type="button"
        aria-label={`Done, ${name}`}
        aria-pressed={Boolean(set.completed)}
        onClick={() => onChange(toggleDone(set, setBW, prevSet))}
        className={`w-full h-11 rounded-xl border-2 flex items-center justify-center transition-colors duration-150 cursor-pointer ${
          set.completed
            ? 'bg-emerald-600 border-emerald-600 text-white'
            : 'border-slate-400 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-emerald-600 hover:text-emerald-700 dark:hover:border-emerald-500 dark:hover:text-emerald-400'
        }`}
      >
        <Check className="w-5 h-5 stroke-[2.5]" />
      </button>

      <button
        type="button"
        onClick={onRemove}
        className="w-full h-11 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors duration-150 cursor-pointer"
        aria-label={`Remove ${name}`}
        title="Remove set"
      >
        <X className="w-4 h-4" />
      </button>

      {record && (
        <p className={`col-span-full flex items-center gap-1.5 pl-1 pb-1.5 text-xs font-medium ${recordText}`}>
          <Trophy className="w-3.5 h-3.5 shrink-0" />
          {record}
        </p>
      )}
    </div>
  );
};
