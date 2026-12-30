import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkRelease, createScreen, forgetReload, hasTypedText, preloadScreens, reloadOnce
} from '../src/components/screens/screenLoader';
import { recentAlternatives } from '../src/components/dashboard/recentAlternatives';

let online: Array<() => void>;
let store: Map<string, string>;
const reload = vi.fn();
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  reload.mockReset();
  online = [];
  store = new Map();
  vi.stubGlobal('window', {
    addEventListener: (_: string, l: () => void) => void online.push(l),
    removeEventListener: (_: string, l: () => void) => void (online = online.filter(x => x !== l)),
    location: { reload }
  });
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k)
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('loading screens', () => {
  it('fetches once, however often it is asked', async () => {
    const fetchScreen = vi.fn(async () => 'History');
    const screen = createScreen(fetchScreen);
    expect(await Promise.all([screen.load(), screen.load()])).toEqual([true, true]);
    await screen.load();
    expect(fetchScreen).toHaveBeenCalledTimes(1);
    expect(screen.get()).toEqual({ component: 'History', failed: false });
  });

  it('a failed screen can be tried again, and stays marked as failed until it is here', async () => {
    const fetchScreen = vi.fn(async () => 'History').mockRejectedValueOnce(new Error('offline'));
    const screen = createScreen(fetchScreen);
    expect(await screen.load()).toBe(false);
    expect(screen.get().failed).toBe(true);
    const again = screen.load();
    expect(screen.get().failed).toBe(true);
    expect(await again).toBe(true);
    expect(screen.get()).toEqual({ component: 'History', failed: false });
  });

  it('the background fetch skips past a failure and tries again when the connection returns', async () => {
    vi.useFakeTimers();
    let offline = true;
    const a = createScreen(async () => { if (offline) throw new Error('offline'); return 'A'; });
    const b = createScreen(async () => 'B');
    const done = vi.fn();
    preloadScreens([a, b], done);
    await vi.advanceTimersByTimeAsync(2000);
    expect([a.get().failed, b.get().component]).toEqual([true, 'B']);
    expect(done).not.toHaveBeenCalled();
    offline = false;
    online.forEach(l => l());
    await vi.advanceTimersByTimeAsync(0);
    expect(a.get().component).toBe('A');
    expect(done).toHaveBeenCalledTimes(1);
    expect(online).toHaveLength(0);
  });

  it('the background fetch also tries again by itself, less and less often, and can be stopped', async () => {
    vi.useFakeTimers();
    const fetchScreen = vi.fn(async () => { throw new Error('gone'); });
    const stop = preloadScreens([createScreen(fetchScreen)], vi.fn());
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(fetchScreen.mock.calls.length).toBeGreaterThan(3);
    expect(fetchScreen.mock.calls.length).toBeLessThan(15);
    stop();
    const before = fetchScreen.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(fetchScreen).toHaveBeenCalledTimes(before);
  });
});

describe('recovering after a new release', () => {
  const page = (src: string) => `<script type="module" crossorigin src="${src}"></script><div id="root"></div>`;
  const serve = (answer: () => Promise<any>) => {
    vi.stubGlobal('document', { querySelector: () => ({ getAttribute: () => '/assets/index-OLD.js' }) });
    vi.stubGlobal('fetch', vi.fn(answer));
  };
  it('tells a new release from the same one and from no answer', async () => {
    serve(async () => ({ ok: true, text: async () => page('/assets/index-NEW.js') }));
    expect(await checkRelease()).toBe('new');
    serve(async () => ({ ok: true, text: async () => page('/assets/index-OLD.js') }));
    expect(await checkRelease()).toBe('same');
    serve(async () => { throw new TypeError('offline'); });
    expect(await checkRelease()).toBe('unreachable');
    serve(async () => ({ ok: true, text: async () => 'Sign in to this Wi-Fi' }));
    expect(await checkRelease()).toBe('unreachable');
  });

  it('reloads once, and not again until every screen has loaded', () => {
    expect([reloadOnce(), reloadOnce(), reloadOnce()]).toEqual([true, false, false]);
    expect(reload).toHaveBeenCalledTimes(1);
    forgetReload();
    expect(reloadOnce()).toBe(true);
  });

  it('never reloads when it could not remember having done so', () => {
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    expect(reloadOnce()).toBe(false);
    vi.stubGlobal('sessionStorage', undefined);
    expect(reloadOnce()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('notices typed text, but not buttons, ticks or empty boxes', () => {
    const boxes = (...list: any[]) => vi.stubGlobal('document', { querySelectorAll: () => list });
    boxes({ type: 'text', value: ' ' }, { type: 'checkbox', value: 'on' });
    expect(hasTypedText()).toBe(false);
    boxes({ type: 'textarea', value: 'knee hurts' });
    expect(hasTypedText()).toBe(true);
  });
});

describe('"Pick a different workout instead"', () => {
  const w = (id: string, name: string): any => ({ id, name, completedAt: '2026-12-01T10:00:00Z', totalSets: 5 });
  const labels = (list: any[], suggested: string) => recentAlternatives(list, suggested).map(a => a.label);
  it('leaves out repeats of the suggested workout and of each other', () => {
    expect(labels([w('1', 'Push (Repeat)'), w('2', 'Pull'), w('3', 'pull (Repeat)'), w('4', 'Legs')], 'Push')).toEqual(['Pull', 'Legs']);
  });
  it('keeps names written in other alphabets', () => {
    expect(labels([w('1', 'صدر'), w('2', 'ظهر')], 'صدر')).toEqual(['ظهر']);
  });
});
