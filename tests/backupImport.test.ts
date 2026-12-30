import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/lib/firebase', () => ({ db: {}, auth: {} }));
import { planBackupImport, describeImport } from '../src/lib/backupImport';
import { DEFAULT_USER_PROFILE, WORKOUT_TEMPLATES } from '../src/lib/seedData';

const workout = (id: string, sets: number, extra: any = {}) => ({
  id,
  name: id,
  startedAt: '2026-11-01T10:00:00.000Z',
  completedAt: '2026-11-01T11:00:00.000Z',
  exercises: [{ id: `we_${id}`, exerciseId: 'barbell_bench_press', exerciseName: 'Bench', sets: Array.from({ length: sets }, (_, i) => ({ id: `s_${i}`, weightKg: 100, reps: 5, completed: true })) }],
  ...extra
}) as any;

// Same shape as the old server's /api/data/export
const oldExport = (workouts: any[], profile: any = { ...DEFAULT_USER_PROFILE, id: 'prof_usr_1', name: 'Karam', primaryGoal: 'strength' }) => ({
  version: '1.0.0',
  exportedAt: '2026-12-16T00:00:00.000Z',
  appName: 'Training Intelligence',
  user: { id: 'usr_1', username: 'Karam', email: 'k@example.test', createdAt: '2026-06-01' },
  profile,
  workouts,
  templates: WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_usr_1_${t.id}` })).concat([{ ...WORKOUT_TEMPLATES[0], id: 'tpl_custom', name: 'My Arm Day' }]),
  personalRecords: []
}) as any;

const freshAccount = () => ({
  workouts: [],
  templates: WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_newuid_${t.id}` })),
  profile: { ...DEFAULT_USER_PROFILE, id: 'prof_newuid', name: 'Karam', autoCreatedAt: '2026-12-16' } as any
});

describe('planBackupImport', () => {
  it('moves every workout from an old export into a new account', () => {
    const backup = oldExport(Array.from({ length: 92 }, (_, i) => workout(`w_${i}`, 3)));
    const plan = planBackupImport(backup, freshAccount());
    expect(plan.workoutsToWrite).toHaveLength(92);
    expect(plan.stats).toMatchObject({ inBackup: 92, added: 92, updated: 0, skippedNotAWorkout: 0 });
  });

  it('never replaces a cloud workout with an older or smaller copy', () => {
    const cloud = { ...freshAccount(), workouts: [workout('w_1', 5, { updatedAt: '2026-12-10T00:00:00Z' })] };
    const plan = planBackupImport(oldExport([workout('w_1', 3, { updatedAt: '2026-12-01T00:00:00Z' })]), cloud);
    expect(plan.workoutsToWrite).toHaveLength(0);
    expect(plan.stats.alreadyUpToDate).toBe(1);
  });

  it('takes the backup copy when it is newer', () => {
    const cloud = { ...freshAccount(), workouts: [workout('w_1', 3, { updatedAt: '2026-12-01T00:00:00Z' })] };
    const plan = planBackupImport(oldExport([workout('w_1', 3, { updatedAt: '2026-12-10T00:00:00Z' })]), cloud);
    expect(plan.stats.updated).toBe(1);
  });

  it('keeps a dated cloud copy over an undated old one, however many sets that has', () => {
    const cloud = { ...freshAccount(), workouts: [workout('w_1', 3, { updatedAt: '2026-12-10T00:00:00Z' })] };
    const undated = workout('w_1', 5);
    delete (undated as any).updatedAt;
    expect(planBackupImport(oldExport([undated]), cloud).workoutsToWrite).toEqual([]);
  });

  it('falls back to completed-set count when there are no timestamps', () => {
    const cloud = { ...freshAccount(), workouts: [workout('w_1', 2)] };
    expect(planBackupImport(oldExport([workout('w_1', 4)]), cloud).stats.updated).toBe(1);
    expect(planBackupImport(oldExport([workout('w_1', 1)]), cloud).stats.alreadyUpToDate).toBe(1);
  });

  it('adds custom templates but not duplicates of the defaults', () => {
    const plan = planBackupImport(oldExport([]), freshAccount());
    expect(plan.templatesToWrite.map(t => t.name)).toEqual(['My Arm Day']);
  });

  it('restores the old profile over an auto-created one', () => {
    const plan = planBackupImport(oldExport([]), freshAccount());
    expect(plan.profileToWrite).toMatchObject({ primaryGoal: 'strength', id: 'prof_newuid' });
    expect((plan.profileToWrite as any).customizedAt).toBeTruthy();
  });

  it('never overwrites a profile the athlete already had or edited', () => {
    const existingGoogleUser = { ...freshAccount(), profile: { ...DEFAULT_USER_PROFILE, name: 'K', primaryGoal: 'endurance' } as any };
    expect(planBackupImport(oldExport([]), existingGoogleUser).profileToWrite).toBeNull();
    const edited = { ...freshAccount(), profile: { ...freshAccount().profile, customizedAt: '2026-12-16' } };
    expect(planBackupImport(oldExport([]), edited).profileToWrite).toBeNull();
  });

  it('counts non-workout entries instead of silently dropping them', () => {
    const plan = planBackupImport(oldExport([workout('w_ok', 1), { id: 'tpl_x', name: 'not a workout' }]), freshAccount());
    expect(plan.stats).toMatchObject({ added: 1, skippedNotAWorkout: 1 });
    expect(describeImport(plan.stats)).toContain('1 entries skipped');
  });

  it('importing the same file twice changes nothing the second time', () => {
    const backup = oldExport([workout('w_1', 3), workout('w_2', 3)]);
    const first = planBackupImport(backup, freshAccount());
    const after = { workouts: first.workoutsToWrite, templates: [...freshAccount().templates, ...first.templatesToWrite], profile: first.profileToWrite };
    const second = planBackupImport(backup, after);
    expect(second.workoutsToWrite).toHaveLength(0);
    expect(second.templatesToWrite).toHaveLength(0);
    expect(second.profileToWrite).toBeNull();
  });
});
