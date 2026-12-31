import React, { useState } from 'react';
import { calculateBarbellPlates } from '../../lib/muscleMath';
import { Modal } from '../ui/Modal';
import { btn, chip, field, label, muted } from '../ui/styles';

interface PlateCalculatorModalProps {
  initialWeight?: number;
  unit?: 'kg' | 'lbs';
  onClose: () => void;
}

export const PlateCalculatorModal: React.FC<PlateCalculatorModalProps> = ({
  initialWeight = 60,
  unit = 'kg',
  onClose
}) => {
  const [targetWeight, setTargetWeight] = useState<number>(initialWeight);
  const [barWeight, setBarWeight] = useState<number>(unit === 'kg' ? 20 : 45);

  const { platesPerSide, actualWeight, remainder } = calculateBarbellPlates(targetWeight, unit, barWeight);
  const heaviest = Math.max(...platesPerSide.map(p => p.weight), 1);

  return (
    <Modal
      title="Plate calculator"
      dismissible
      onClose={onClose}
      footer={
        <button onClick={onClose} className={`${btn.primary} w-full`}>
          Done
        </button>
      }
    >
      <label htmlFor="plate-target-weight" className={label}>Total weight, bar included ({unit})</label>
      <input
        id="plate-target-weight"
        type="number"
        inputMode="decimal"
        step="0.5"
        min={barWeight}
        value={targetWeight || ''}
        onFocus={e => e.target.select()}
        onChange={e => setTargetWeight(parseFloat(e.target.value) || 0)}
        className={`${field} text-xl sm:text-xl font-semibold tabular-nums`}
      />
      <div className="mt-2 grid grid-cols-5 gap-1.5">
        {[60, 80, 100, 120, 140].map(w => (
          <button key={w} type="button" onClick={() => setTargetWeight(w)} className={`${chip(targetWeight === w)} px-0! tabular-nums`}>
            {w}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Bar</span>
        <div className="flex gap-1.5">
          {[20, 15, 10].map(b => (
            <button
              key={b}
              type="button"
              onClick={() => setBarWeight(b)}
              aria-pressed={barWeight === b}
              className={`${chip(barWeight === b)} tabular-nums`}
            >
              {b} {unit}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
        <h3 className="text-sm font-medium text-slate-700 dark:text-slate-300">Load on each side</h3>
        {platesPerSide.length > 0 ? (
          <div className="mt-3 flex items-center justify-center min-h-36">
            {/* One end of the bar, plates in the order they go on */}
            <span className="w-10 h-2 rounded-l-sm bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
            <span className="w-2 h-7 rounded-sm bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
            <ul className="flex items-center gap-1 px-1">
              {platesPerSide.map(p => (
                <li
                  key={p.weight}
                  className="flex flex-col items-center justify-center min-w-12 px-2 rounded-lg bg-blue-600 text-white tabular-nums"
                  style={{ height: `${4.5 + 4.5 * Math.sqrt(p.weight / heaviest)}rem` }}
                >
                  <span className="text-base font-bold">{p.weight}</span>
                  <span className="text-sm font-medium">× {p.count}</span>
                </li>
              ))}
            </ul>
            <span className="w-6 h-3 rounded-r-sm bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
          </div>
        ) : (
          <p className={`py-8 text-center text-sm ${muted}`}>Nothing. The empty bar is {barWeight} {unit}.</p>
        )}
        <p className={`mt-3 text-center text-sm tabular-nums ${muted}`}>
          Bar {barWeight} + plates {actualWeight - barWeight} ={' '}
          <strong className="font-semibold text-slate-900 dark:text-white">{actualWeight} {unit}</strong>
        </p>
        {remainder > 0 && (
          <p className="mt-1 text-center text-sm text-amber-800 dark:text-amber-300">
            {remainder} {unit} short: standard plates can't get closer.
          </p>
        )}
      </div>
    </Modal>
  );
};
