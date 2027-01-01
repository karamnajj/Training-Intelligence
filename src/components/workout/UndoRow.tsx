import React from 'react';
import { X } from 'lucide-react';
import { btn, card, iconBtn, muted } from '../ui/styles';

/** Stands where something was removed and offers to put it back. `id` is on the Undo button, for the focus. */
export const UndoRow: React.FC<{
  id: string;
  /** What was removed, such as "Removed bench press" */
  text: string;
  /** The full action for screen readers, starting with the visible word "Undo" */
  undoLabel: string;
  dismissLabel: string;
  onUndo: () => void;
  onDismiss: () => void;
  /** Among the sets of an exercise: no box of its own, and as high as the set it replaces */
  inSets?: boolean;
}> = ({ id, text, undoLabel, dismissLabel, onUndo, onDismiss, inSets = false }) => (
  <div
    data-undo-row
    className={`flex items-center scroll-my-32 ${inSets ? 'gap-1 min-h-11 pl-1' : `${card} gap-2 p-2 pl-4`}`}
  >
    <p className={`min-w-0 flex-1 text-sm wrap-anywhere ${inSets ? `leading-tight ${muted}` : ''}`}>{text}</p>
    <button type="button" id={id} onClick={onUndo} className={btn.secondary} aria-label={undoLabel}>
      Undo
    </button>
    <button type="button" onClick={onDismiss} className={`${iconBtn} w-11 h-11`} aria-label={dismissLabel} title="Dismiss">
      <X className="w-4 h-4" />
    </button>
  </div>
);
