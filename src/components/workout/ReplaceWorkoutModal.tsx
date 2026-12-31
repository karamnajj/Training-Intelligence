import React from 'react';
import { Modal } from '../ui/Modal';
import { btn } from '../ui/styles';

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
}) => (
  <Modal
    title="You have a workout in progress"
    titleId="replace-workout-title"
    descriptionId="replace-workout-text"
    description={
      <>
        <strong className="font-semibold text-slate-900 dark:text-white">{currentName}</strong> already has logged sets.
        Starting <strong className="font-semibold text-slate-900 dark:text-white">{newName}</strong> deletes them, and
        that can't be undone.
      </>
    }
    role="alertdialog"
    dismissible
    onTop
    onClose={onClose}
    footer={
      <div className="flex flex-wrap justify-end gap-2">
        <button id="replace-workout-btn" type="button" onClick={onReplace} className={`${btn.dangerQuiet} min-h-11 max-sm:flex-1`}>
          Discard and start new
        </button>
        <button
          id="resume-current-workout-btn"
          type="button"
          autoFocus
          onClick={onResume}
          className={`${btn.primary} max-sm:flex-1`}
        >
          Resume workout
        </button>
      </div>
    }
  />
);
