/** TI-1: old and oddly shaped workouts, demo data, backups. No emulator needed. */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/lib/firebase', () => ({ db: {}, auth: {}, firebaseTargetName: 'emulator' }));
import { serializeWorkout, deserializeWorkout, toSafeId } from '../src/lib/cloudStore';
import { planBackupImport } from '../src/lib/backupImport';
import * as vault from '../src/lib/storageVault';
import { DEFAULT_USER_PROFILE, getGuestShowcaseWorkouts } from '../src/lib/seedData';
import { oldWorkout } from './qa-old-server';
import { MS, ODD_WORKOUTS } from './qa-odd-workouts';

const roundTrip = (w: any) => deserializeWorkout(toSafeId(w.id), serializeWorkout('uid', w));
describe('old and oddly shaped workouts (R9, C5, "old docs are read as they are")', () => {
  it.each(ODD_WORKOUTS)('%s: still in History after a save, inside the limits', (_label, w) => {
    const out = serializeWorkout('uid', w);
    expect(() => JSON.stringify(out)).not.toThrow();
    expect(typeof out.startedAt).toBe('string');
    expect(Number.isNaN(Date.parse(out.startedAt))).toBe(false);
    if ('completedAt' in out) expect(Number.isNaN(Date.parse(out.completedAt))).toBe(false);
    for (const [key, max] of [['durationSeconds', 864_000], ['totalVolumeKg', 10_000_000], ['totalSets', 1000]] as const) {
      if (key in out) {
        expect(out[key]).toBeGreaterThanOrEqual(0);
        expect(out[key]).toBeLessThanOrEqual(max);
      }
    }
    expect(out.exercises.every((e: any) => e && typeof e === 'object')).toBe(true);
    expect((out.musclesTrained || []).every((m: any) => typeof m === 'string')).toBe(true);
    expect(Object.keys(out).length).toBeLessThanOrEqual(60);

    const back = roundTrip(w)!;
    expect(back).not.toBeNull();
    const done = back.exercises.flatMap((e: any) => (Array.isArray(e.sets) ? e.sets : [])).filter((s: any) => s?.completed);
    expect(done.length).toBeGreaterThan(0);
  });

  it('keeps the real date of numeric-date workouts, whether saved or only read', () => {
    for (const label of ['number dates', 'digit-only text dates', '{seconds} dates', '{_seconds} dates']) {
      const w = ODD_WORKOUTS.find(([l]) => l === label)![1];
      expect(Date.parse(roundTrip(w)!.completedAt!), label).toBe(MS + 3_600_000);
      expect(Date.parse(deserializeWorkout(w.id, { ...w })!.completedAt!), `${label}, read only`).toBe(MS + 3_600_000);
    }
  });
  it('keeps createdAt, PR count and rating', () => {
    expect(serializeWorkout('uid', ODD_WORKOUTS.find(([l]) => l === 'old extras')![1])).toMatchObject({ createdAt: '2026-10-05T09:30:00.000Z', prCount: 2, rating: 4, rpeAverage: 8.5 });
  });
  it('saving twice gives the same workout (no drift on each edit)', () => {
    for (const [label, w] of ODD_WORKOUTS) {
      const once = serializeWorkout('uid', w);
      const { updatedAt: _a, ...first } = once;
      const { updatedAt: _b, ...second } = serializeWorkout('uid', once as any);
      expect(second, label).toEqual(first);
    }
  });
});

describe('F28, C9 demo data stays in the demo', () => {
  const isDemoWorkoutId = (vault as any).isDemoWorkoutId;
  it('recognises every sample workout by id', () => {
    for (const w of getGuestShowcaseWorkouts()) expect(isDemoWorkoutId(w.id), w.id).toBe(true);
    for (const id of ['workout_seed_9', 'wkt_seed_1', 'alex_showcase_x']) expect(isDemoWorkoutId(id)).toBe(true);
  });
  it('a real workout with a demo name is real; odd ids do not throw', () => {
    for (const id of ['workout_1734300000000', 'w_1', '', null, undefined, 5]) expect(isDemoWorkoutId(id)).toBe(false);
  });
});

describe('R20 backups', () => {
  const file = (workouts: any[]): any => ({ version: '1.0.0', exportedAt: '', appName: 'Training Intelligence', user: { id: 'u', username: 'A', email: 'a@example.test' }, profile: DEFAULT_USER_PROFILE, workouts, templates: [], personalRecords: [] });
  const empty = () => ({ workouts: [] as any[], templates: [], profile: null });

  it('an old-version file parses and adds every real workout', () => {
    const archive = vault.storageVault.parseArchive(JSON.stringify(file([oldWorkout('w_1'), oldWorkout('w_2')])))!;
    expect(planBackupImport(archive, empty()).stats.added).toBe(2);
  });
  it('numeric-date workouts are added, not skipped', () => {
    const dated = ODD_WORKOUTS.filter(([l]) => l.includes('dates')).map(([, w]) => w);
    const plan = planBackupImport(vault.storageVault.parseArchive(JSON.stringify(file(dated)))!, empty());
    expect(plan.stats).toMatchObject({ added: dated.length, skippedNotAWorkout: 0 });
  });
  it('demo ids are skipped; a real workout with a demo name is not', () => {
    const demoName = getGuestShowcaseWorkouts()[0].name;
    const plan = planBackupImport(file([getGuestShowcaseWorkouts()[0], oldWorkout('w_mine', { name: demoName })]), empty());
    expect(plan.workoutsToWrite.map(w => w.id)).toEqual(['w_mine']);
    expect(plan.stats.skippedNotAWorkout).toBe(1);
  });
  it('never replaces a newer copy', () => {
    const current = { ...empty(), workouts: [oldWorkout('w_1', { name: 'Edited here', updatedAt: '2026-12-20T00:00:00Z' })] };
    expect(planBackupImport(file([oldWorkout('w_1', { updatedAt: '2026-12-01T00:00:00Z' }, 9)]), current).workoutsToWrite).toEqual([]);
  });
  it('rubbish files are refused, not half-imported', () => {
    for (const bad of ['', '{', 'null', '[]', '{"workouts":"x"}']) expect(vault.storageVault.parseArchive(bad), bad).toBeNull();
  });
});
