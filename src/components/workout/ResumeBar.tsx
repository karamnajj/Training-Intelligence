import React, { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import {
  ActiveWorkoutSession,
  claimRestAlarm,
  computeCurrentElapsedSeconds,
  getActiveWorkoutSession,
  restLeftSeconds
} from '../../lib/activeWorkoutStorage';
import { nativeHaptics } from '../../lib/nativeBridge';
import { btn, muted } from '../ui/styles';

/** "01:30", or "1:02:03" from an hour up */
export const clockText = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  const rest = `${pad(Math.floor((safe % 3600) / 60))}:${pad(safe % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
};

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx: AudioContext = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();
    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.15, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
      return osc;
    };
    playTone(880, ctx.currentTime, 0.2);
    playTone(1174.66, ctx.currentTime + 0.16, 0.4).onended = () => void ctx.close();
  } catch {
    // No sound on this device
  }
}

/**
 * The end-of-rest signal, for the open and the minimised workout alike: use it once, in App.
 * claimRestAlarm makes sure a rest signals only once, also after a reload.
 */
export function useRestSignal(ownerId: string | undefined): void {
  useEffect(() => {
    if (!ownerId) return;
    const check = () => {
      const session = getActiveWorkoutSession(ownerId);
      if (!session || !claimRestAlarm(session)) return;
      playChime();
      nativeHaptics.heavy();
      try {
        navigator.vibrate?.([150, 100, 250]);
      } catch {
        // No vibration on this device
      }
    };
    check();
    const interval = setInterval(check, 500);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, [ownerId]);
}

/** The way back to a workout that is running while another tab is open. It keeps its own time, so the page behind it doesn't redraw. */
export const ResumeBar: React.FC<{ ownerId: string; onResume: () => void }> = ({ ownerId, onResume }) => {
  const [session, setSession] = useState<ActiveWorkoutSession | null>(() => getActiveWorkoutSession(ownerId));
  useEffect(() => {
    const read = () => setSession(getActiveWorkoutSession(ownerId));
    read();
    const interval = setInterval(read, 500);
    return () => clearInterval(interval);
  }, [ownerId]);
  // Spoken only when it happens here, not each time the bar appears
  const sawRest = useRef(false);
  const left = session ? restLeftSeconds(session) : null;
  if (left) sawRest.current = true;
  if (!session) return null;

  const paused = !session.isTimerRunning;
  const amber = 'text-amber-700 dark:text-amber-400';
  return (
    <aside
      aria-label="Active workout in progress"
      className="fixed bottom-[calc(4rem+var(--safe-area-bottom))] md:bottom-6 inset-x-2 md:inset-x-0 mx-auto z-40 max-w-lg bg-white dark:bg-slate-800 p-2 pl-4 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold truncate">{session.name}</p>
        <p className={`flex items-center gap-3 text-xs tabular-nums whitespace-nowrap ${muted}`}>
          <span className={`flex items-center gap-1.5 ${paused ? amber : ''}`}>
            <span className={`w-2 h-2 rounded-full ${paused ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'}`} />
            <span className="sr-only">Workout time</span>
            {clockText(computeCurrentElapsedSeconds(session))}
            {/* Beside a rest there is no room for the word on a small phone; the colour stays */}
            {paused && <span className={left !== null ? 'sr-only' : ''}> paused</span>}
          </span>
          {left !== null && (
            <span
              className={`flex items-center gap-1 font-semibold ${
                left === 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : session.isRestPaused
                    ? amber
                    : 'text-blue-700 dark:text-blue-400'
              }`}
            >
              <Timer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {left === 0 ? 'Rest is over' : `Rest ${clockText(left)}${session.isRestPaused ? ' paused' : ''}`}
            </span>
          )}
        </p>
        <p role="status" className="sr-only">{left === 0 && sawRest.current ? 'Rest is over' : ''}</p>
      </div>
      <button type="button" onClick={onResume} className={`${btn.primary} shrink-0`}>
        Resume
      </button>
    </aside>
  );
};
