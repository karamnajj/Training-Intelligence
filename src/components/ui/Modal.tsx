import React, { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { iconBtn } from './styles';

interface ModalProps {
  title: React.ReactNode;
  /** One line under the title */
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** Buttons that stay in view while the content scrolls */
  footer?: React.ReactNode;
  onClose: () => void;
  /** Escape and a tap outside also close it. Leave off where that would lose what someone typed. */
  dismissible?: boolean;
  closeDisabled?: boolean;
  closeId?: string;
  titleId?: string;
  descriptionId?: string;
  closeLabel?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  role?: 'dialog' | 'alertdialog';
  /** Above other open windows */
  onTop?: boolean;
  /** Keeps its height while the content changes, such as a list being filtered */
  tall?: boolean;
  bodyClassName?: string;
}

const WIDTH = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-2xl', xl: 'sm:max-w-3xl' };
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

/** Open windows, the last one in front: only that one answers to the keyboard */
const open: Array<React.RefObject<{ onClose: () => void; closeDisabled: boolean }>> = [];

/**
 * What the X of the front window does, for Android's back button. True when a window was open:
 * back then has nothing else to do, even if that window can't be closed at this moment.
 */
export function closeFrontWindow(): boolean {
  const front = open[open.length - 1]?.current;
  if (!front) return false;
  if (!front.closeDisabled) front.onClose();
  return true;
}

/** A window over the app: a sheet at the bottom of a phone, centred on anything wider. */
export const Modal: React.FC<ModalProps> = ({
  title,
  description,
  children,
  footer,
  onClose,
  dismissible = false,
  closeDisabled = false,
  closeId,
  titleId,
  descriptionId,
  closeLabel = 'Close',
  size = 'md',
  role = 'dialog',
  onTop = false,
  tall = false,
  bodyClassName = 'px-5 pb-5'
}) => {
  const id = useId();
  const titledBy = titleId || `${id}-title`;
  const describedBy = descriptionId || `${id}-text`;
  // Read while first rendering: later, an autoFocus field in the window already has the focus
  const [focusedBefore] = useState(() => document.activeElement as HTMLElement | null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pressedOutside = useRef(false);
  const latest = useRef({ onClose, closeDisabled, canDismiss: false });
  latest.current = { onClose, closeDisabled, canDismiss: dismissible && !closeDisabled };

  useEffect(() => {
    open.push(latest);
    const panel = panelRef.current;
    // Leaves an autoFocus field alone
    if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== latest || !panel) return;
      if (e.key === 'Escape' && latest.current.canDismiss) {
        latest.current.onClose();
      } else if (e.key === 'Tab') {
        const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
        const first = items[0];
        const last = items[items.length - 1];
        const at = document.activeElement;
        if (!first) return;
        if (e.shiftKey ? at === first || at === panel : at === last) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (!panel.contains(at)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(latest), 1);
      // Leaves the focus alone if it has already moved on, such as into a window opened from this one
      const at = document.activeElement;
      const isOurs = !at || at === document.body || panel?.contains(at);
      if (isOurs && focusedBefore?.isConnected) focusedBefore.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div
      className={`modal-backdrop fixed inset-0 ${onTop ? 'z-[90]' : 'z-[80]'} flex items-end sm:items-center justify-center sm:p-6 pt-[calc(var(--safe-area-top)+1.5rem)] bg-slate-950/60`}
      // A text selection that ends outside the window is not a tap outside it
      onPointerDown={e => {
        pressedOutside.current = e.target === e.currentTarget;
      }}
      onClick={e => {
        e.stopPropagation();
        if (e.target === e.currentTarget && pressedOutside.current && latest.current.canDismiss) onClose();
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titledBy}
        aria-describedby={description ? describedBy : undefined}
        tabIndex={-1}
        className={`modal-panel w-full ${WIDTH[size]} max-h-full sm:max-h-[min(48rem,100%)] ${tall ? 'h-full' : ''} flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 max-sm:border-x-0 max-sm:border-b-0 shadow-2xl focus:outline-hidden`}
      >
        <div className="flex items-start justify-between gap-3 pl-5 pr-3 pt-3 pb-3 shrink-0">
          <div className="min-w-0 pt-1.5">
            <h2 id={titledBy} className="text-lg leading-snug font-semibold wrap-anywhere">
              {title}
            </h2>
            {description && (
              <p id={describedBy} className="mt-1 text-sm text-slate-600 dark:text-slate-400 wrap-anywhere">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            id={closeId}
            onClick={onClose}
            disabled={closeDisabled}
            className={iconBtn}
            aria-label={closeLabel}
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${bodyClassName} ${footer ? '' : 'mb-[var(--safe-area-bottom)]'}`}
        >
          {children}
        </div>
        {footer && (
          <div className="shrink-0 px-5 pt-3 pb-[max(0.75rem,var(--safe-area-bottom))] border-t border-slate-200 dark:border-slate-800">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
