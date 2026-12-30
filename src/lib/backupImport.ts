import { Workout, WorkoutTemplate, UserProfile, TrainingDataArchive } from '../types';
import { isDemoWorkoutId, isGenuineWorkout } from './storageVault';
import { toSafeId, withReadableDates } from './serialize';

export interface ImportPlan {
  workoutsToWrite: Workout[];
  templatesToWrite: WorkoutTemplate[];
  profileToWrite: UserProfile | null;
  stats: {
    inBackup: number;
    added: number;
    updated: number;
    alreadyUpToDate: number;
    skippedNotAWorkout: number;
    templatesAdded: number;
    profileRestored: boolean;
  };
}

function completedSets(w: Workout): number {
  let n = 0;
  for (const ex of w.exercises || []) {
    const sets: any[] = Array.isArray((ex as any)?.sets) ? (ex as any).sets : [];
    n += sets.filter(s => s && s.completed).length;
  }
  return n;
}

function time(v: unknown): number {
  const t = typeof v === 'string' ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
}

/** true if the backup copy should replace the copy already in the cloud */
function backupIsNewer(backup: Workout, current: Workout): boolean {
  const bu = time((backup as any).updatedAt);
  const cu = time((current as any).updatedAt);
  if (bu && cu && bu !== cu) return bu > cu;
  // Every save here is dated. An undated copy is from an older version, so it can't be newer.
  if (cu && !bu) return false;
  const bs = completedSets(backup);
  const cs = completedSets(current);
  return bs > cs;
}

/**
 * Works out what a backup adds to an account without ever losing anything:
 * - workouts missing from the account are added;
 * - a workout in both keeps whichever copy is newer (or has more completed sets);
 * - templates are added unless one with the same id or name already exists;
 * - the profile is restored only over one the app auto-created and nobody has edited.
 */
export function planBackupImport(
  archive: TrainingDataArchive,
  current: { workouts: Workout[]; templates: WorkoutTemplate[]; profile: UserProfile | null }
): ImportPlan {
  const byId = new Map(current.workouts.map(w => [toSafeId(w.id), w]));
  const raw = Array.isArray(archive.workouts) ? archive.workouts : [];
  const stats: ImportPlan['stats'] = {
    inBackup: raw.length,
    added: 0,
    updated: 0,
    alreadyUpToDate: 0,
    skippedNotAWorkout: 0,
    templatesAdded: 0,
    profileRestored: false
  };

  const workoutsToWrite: Workout[] = [];
  const seen = new Set<string>();
  for (const stored of raw) {
    const w = withReadableDates(stored);
    if (!isGenuineWorkout(w) || isDemoWorkoutId(w.id)) {
      stats.skippedNotAWorkout++;
      continue;
    }
    const id = toSafeId(w.id);
    if (seen.has(id)) continue;
    seen.add(id);
    const existing = byId.get(id);
    if (!existing) {
      workoutsToWrite.push(w);
      stats.added++;
    } else if (backupIsNewer(w, existing)) {
      workoutsToWrite.push(w);
      stats.updated++;
    } else {
      stats.alreadyUpToDate++;
    }
  }

  const templateIds = new Set(current.templates.map(t => toSafeId(t.id, 'tpl')));
  const templateNames = new Set(current.templates.map(t => (t.name || '').trim().toLowerCase()));
  const templatesToWrite: WorkoutTemplate[] = [];
  for (const t of Array.isArray(archive.templates) ? archive.templates : []) {
    if (!t || !t.name) continue;
    const name = t.name.trim().toLowerCase();
    if (templateIds.has(toSafeId(t.id, 'tpl')) || templateNames.has(name)) continue;
    templateNames.add(name);
    templatesToWrite.push(t);
  }
  stats.templatesAdded = templatesToWrite.length;

  let profileToWrite: UserProfile | null = null;
  // Only replace a profile the app created automatically and the athlete never edited.
  const p: any = current.profile || {};
  const replaceable = Boolean(p.autoCreatedAt) && !p.customizedAt;
  if (archive.profile && typeof archive.profile === 'object' && replaceable) {
    const { id: _id, updatedAt: _u, autoCreatedAt: _a, ...fields } = archive.profile as any;
    profileToWrite = {
      ...(current.profile || {}),
      ...fields,
      id: current.profile?.id || archive.profile.id,
      name: fields.name || current.profile?.name || 'Athlete',
      customizedAt: new Date().toISOString()
    } as UserProfile;
    stats.profileRestored = true;
  }

  return { workoutsToWrite, templatesToWrite, profileToWrite, stats };
}

export function describeImport(stats: ImportPlan['stats']): string {
  const parts = [
    `${stats.added} workouts added`,
    stats.updated ? `${stats.updated} updated to the newer copy` : '',
    stats.alreadyUpToDate ? `${stats.alreadyUpToDate} were already here` : '',
    stats.skippedNotAWorkout ? `${stats.skippedNotAWorkout} entries skipped (not workout sessions)` : '',
    `${stats.templatesAdded} templates added`,
    stats.profileRestored ? 'profile restored' : ''
  ].filter(Boolean);
  return `Backup had ${stats.inBackup} workouts: ${parts.join(', ')}.`;
}
