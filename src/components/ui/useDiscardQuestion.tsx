import React, { useState } from 'react';
import { Modal } from './Modal';
import { btn } from './styles';

/**
 * Asks "Discard changes?" before a window with a form closes, but only when something in it really
 * changed. Use `tryToClose` wherever the window can be closed without saving, and put `question`
 * inside the window.
 */
export function useDiscardQuestion(changed: boolean, close: () => void) {
  const [asking, setAsking] = useState(false);
  const keepEditing = () => setAsking(false);
  return {
    tryToClose: () => (changed ? setAsking(true) : close()),
    question: asking && (
      <Modal
        title="Discard changes?"
        description="What you changed here has not been saved."
        size="sm"
        role="alertdialog"
        onTop
        dismissible
        onClose={keepEditing}
        footer={
          <div className="flex gap-2">
            <button type="button" onClick={keepEditing} className={`${btn.secondary} flex-1`}>
              Keep editing
            </button>
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                close();
              }}
              className={`${btn.danger} flex-1`}
            >
              Discard
            </button>
          </div>
        }
      />
    )
  };
}
