import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Modal } from '../ui/Modal';
import { btn } from '../ui/styles';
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

  const text = `Check your connection and try again.${triedByHand ? ' If it keeps happening, reload the app.' : ''}`;
  const tryAgain = (
    <button onClick={() => load(true)} disabled={trying} className={btn.primary}>
      {trying ? 'Trying...' : 'Try again'}
    </button>
  );
  return onClose ? (
    <Modal
      title="This page couldn't load"
      description={text}
      role="alertdialog"
      size="sm"
      onClose={onClose}
      footer={<div className="flex justify-end">{tryAgain}</div>}
    />
  ) : (
    <div role="alert" className="max-w-sm mx-auto px-4 py-16 text-center">
      <p className="text-base font-semibold">This page couldn't load</p>
      <p className="mt-1 mb-4 text-sm text-slate-600 dark:text-slate-400">{text}</p>
      {tryAgain}
    </div>
  );
}
