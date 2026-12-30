/**
 * Screens are fetched after start, so the app opens quickly. A fetch can fail (offline, or a new
 * release has replaced the files), and unlike React.lazy this can be tried again.
 */
export interface Screen<C> {
  /** The same object until something changes */
  get(): ScreenState<C>;
  /** Fetches the screen unless it is already here. Never rejects: false means it failed. */
  load(): Promise<boolean>;
  subscribe(listener: () => void): () => void;
}

export interface ScreenState<C> {
  component: C | null;
  /** Stays true while trying again, until the screen is here */
  failed: boolean;
}

export function createScreen<C>(fetchScreen: () => Promise<C>): Screen<C> {
  let state: ScreenState<C> = { component: null, failed: false };
  let running: Promise<boolean> | null = null;
  const listeners = new Set<() => void>();
  const set = (next: ScreenState<C>) => {
    state = next;
    listeners.forEach(l => l());
  };
  const attempt = async () => {
    try {
      const component = await fetchScreen();
      set({ component, failed: false });
      return true;
    } catch (err) {
      console.warn('[Screens] Could not load a screen:', err);
      if (!state.failed) set({ component: null, failed: true });
      return false;
    } finally {
      running = null;
    }
  };
  return {
    get: () => state,
    load: () => (state.component ? Promise.resolve(true) : (running ??= attempt())),
    subscribe: listener => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }
  };
}

/**
 * Fetches every screen in the background, so all of them work if the connection drops later.
 * Tries again with growing pauses, and at once when the connection returns.
 */
export function preloadScreens(screens: Screen<unknown>[], onAllLoaded: () => void, startAfterMs = 1500): () => void {
  let timer: ReturnType<typeof setTimeout>;
  let pause = 15_000;
  let running = false;
  let stopped = false;

  const run = async () => {
    clearTimeout(timer);
    if (running || stopped) return;
    running = true;
    let missing = 0;
    for (const screen of screens) {
      if (!(await screen.load())) missing++;
    }
    running = false;
    if (stopped) return;
    if (missing === 0) {
      window.removeEventListener('online', onOnline);
      onAllLoaded();
      return;
    }
    timer = setTimeout(run, pause);
    pause = Math.min(pause * 2, 600_000);
  };
  const onOnline = () => {
    pause = 15_000;
    void run();
  };

  window.addEventListener('online', onOnline);
  timer = setTimeout(run, startAfterMs);
  return () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener('online', onOnline);
  };
}

/** Compares this page with the one on the server. A new release has different file names. */
export async function checkRelease(): Promise<'same' | 'new' | 'unreachable'> {
  const ours = document.querySelector('script[type="module"][src]')?.getAttribute('src');
  try {
    const res = await fetch('/index.html', { cache: 'no-store' });
    const html = res.ok ? await res.text() : '';
    if (!ours || !html.includes('id="root"')) return 'unreachable';
    return html.includes(ours) ? 'same' : 'new';
  } catch {
    return 'unreachable';
  }
}

const RELOADED_KEY = 'training_intel_reloaded_for_screens';

/** Reloads the page, but only once until every screen has loaded, so it can never loop. */
export function reloadOnce(): boolean {
  try {
    if (sessionStorage.getItem(RELOADED_KEY)) return false;
    sessionStorage.setItem(RELOADED_KEY, '1');
    if (!sessionStorage.getItem(RELOADED_KEY)) return false;
  } catch {
    return false; // can't remember it, so can't rule out a loop
  }
  window.location.reload();
  return true;
}

export function forgetReload(): void {
  try { sessionStorage.removeItem(RELOADED_KEY); } catch {}
}

const NOT_TYPED = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'hidden', 'color']);

/** Whether any box on the page holds text a reload would lose. */
export function hasTypedText(): boolean {
  return [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].some(
    box => !NOT_TYPED.has(box.type) && box.value.trim() !== ''
  );
}
