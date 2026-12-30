import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { Screen } from './screenLoader';

interface ScreenSlotProps<C> {
  screen: Screen<C>;
  children: (component: C) => React.ReactNode;
  loading?: React.ReactNode;
  /** Called when the screen can't be loaded: reloads the page if that helps and loses nothing. */
  onFailed: (byHand: boolean) => Promise<void>;
  /** For a screen shown in a window: the message is shown in one too, with a close button. */
  onClose?: () => void;
}

/** Shows a screen once it has loaded, or a message with "Try again" where it would have been. */
export function ScreenSlot<C>({ screen, children, loading = null, onFailed, onClose }: ScreenSlotProps<C>) {
  const { component } = useSyncExternalStore(screen.subscribe, screen.get);
  const [trying, setTrying] = useState(true);
  const [triedByHand, setTriedByHand] = useState(false);
  const mounted = useRef(false);

  const load = async (byHand: boolean) => {
    setTrying(true);
    if (!(await screen.load()) && mounted.current) await onFailed(byHand);
    if (!mounted.current) return;
    setTrying(false);
    if (byHand) setTriedByHand(true);
  };

  useEffect(() => {
    mounted.current = true;
    if (!screen.get().component) void load(false);
    return () => {
      mounted.current = false;
    };
  }, [screen]);

  if (component) return <>{children(component)}</>;
  if (trying && !triedByHand) return <>{loading}</>;

  const message = (
    <div role="alert" className="w-full max-w-md mx-auto p-4 rounded-2xl bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <span>
          This page couldn't load. Check your connection and try again.
          {triedByHand && ' If it keeps happening, reload the app.'}
        </span>
        {onClose && (
          <button onClick={onClose} className="shrink-0 font-bold" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      <button
        onClick={() => load(true)}
        disabled={trying}
        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-all disabled:opacity-60"
      >
        {trying ? 'Trying...' : 'Try again'}
      </button>
    </div>
  );
  return onClose ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">{message}</div>
  ) : (
    <div className="py-16">{message}</div>
  );
}
