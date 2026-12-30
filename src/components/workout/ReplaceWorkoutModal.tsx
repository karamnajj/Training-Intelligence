import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ReplaceWorkoutModalProps {
  currentName: string;
  newName: string;
  onResume: () => void;
  onReplace: () => void;
  onClose: () => void;
}

export const ReplaceWorkoutModal: React.FC<ReplaceWorkoutModalProps> = ({
  currentName,
  newName,
  onResume,
  onReplace,
  onClose
}) => {
  // Close on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="replace-workout-title"
        aria-describedby="replace-workout-text"
        onClick={e => e.stopPropagation()}
      >
        <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/60 flex items-center justify-center text-rose-600 dark:text-rose-400">
          <AlertTriangle className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <h3 id="replace-workout-title" className="text-lg font-bold text-slate-900 dark:text-white">
            Workout in Progress
          </h3>
          <p id="replace-workout-text" className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            You have already logged sets in <strong>{currentName}</strong>. Starting <strong>{newName}</strong> will discard
            that workout and permanently clear its sets, reps, and time.
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 flex-wrap">
          <button
            id="replace-workout-btn"
            type="button"
            onClick={onReplace}
            className="px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 font-semibold text-xs hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
          >
            Discard & Start New
          </button>
          <button
            id="resume-current-workout-btn"
            type="button"
            autoFocus
            onClick={onResume}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md shadow-blue-500/20 transition-all active:scale-[0.98] cursor-pointer"
          >
            Resume Workout
          </button>
        </div>
      </div>
    </div>
  );
};
