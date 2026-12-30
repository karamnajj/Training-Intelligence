/**
 * How workouts and templates are written to and read from Firestore.
 *
 * Pure: no Firebase import, so the app, the tests and Node scripts all share one copy.
 * What these functions produce must satisfy firestore.rules.
 */
import { Workout, WorkoutTemplate } from '../types';
import { isGenuineWorkout } from './storageVault';

const SAFE_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_EXTRA_WORKOUT_FIELDS = 30;
const MAX_TEMPLATE_FIELDS = 60;

export function toSafeId(id: string, prefix = 'w'): string {
  const raw = String(id || '').trim();
  if (SAFE_ID.test(raw)) return raw;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Drops undefined / functions and turns NaN into null so Firestore never rejects a write. */
export function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value ?? null));
}

function clampedNumber(v: unknown, max: number): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : undefined;
}

function isObject(v: unknown): v is Record<string, any> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function epochToIso(n: number): string | undefined {
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const d = new Date(n < 1e11 ? n * 1000 : n); // below 1e11 it can only be seconds
  return isNaN(d.getTime()) ? undefined : d.toISOString();
}

/**
 * Any date shape an old version stored, as a string every screen can read.
 * Readable strings are kept as they are; anything unreadable gives undefined.
 */
export function normalizeDate(val: any): string | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'number') return epochToIso(val);
  if (typeof val === 'string') {
    const s = val.trim();
    if (/^\d{9,}$/.test(s)) return epochToIso(Number(s));
    const d = new Date(s);
    if (!s || isNaN(d.getTime())) return undefined;
    return s.length <= 64 ? s : d.toISOString();
  }
  if (typeof val !== 'object') return undefined;
  if (val instanceof Date) return isNaN(val.getTime()) ? undefined : val.toISOString();
  if (typeof val.toDate === 'function') {
    try { return val.toDate().toISOString(); } catch { return undefined; }
  }
  const seconds = typeof val.seconds === 'number' ? val.seconds : val._seconds;
  return typeof seconds === 'number' ? epochToIso(seconds) : undefined;
}

/** The same record with its dates readable. Do this before isGenuineWorkout, which rejects odd date shapes. */
export function withReadableDates<T>(raw: T): T {
  if (!isObject(raw)) return raw;
  const w: any = { ...raw };
  for (const field of ['startedAt', 'completedAt', 'createdAt', 'updatedAt']) {
    if (!(field in w)) continue;
    const iso = normalizeDate(w[field]);
    if (iso) w[field] = iso;
    else delete w[field];
  }
  if (!w.startedAt && w.completedAt) w.startedAt = w.completedAt;
  return w;
}

const TYPED_WORKOUT_FIELDS = new Set([
  'id', 'userId', 'name', 'startedAt', 'completedAt', 'durationSeconds', 'totalVolumeKg',
  'totalSets', 'notes', 'exercises', 'musclesTrained', 'createdAt', 'updatedAt'
]);

export function serializeWorkout(uid: string, workout: Workout): Record<string, any> {
  const source: any = workout;
  const completedAt = normalizeDate(source.completedAt);
  const createdAt = normalizeDate(source.createdAt);
  const out: Record<string, any> = {
    id: toSafeId(workout.id, 'w'),
    userId: uid,
    name: String(workout.name || 'Workout Session').trim().slice(0, 120) || 'Workout Session',
    startedAt: normalizeDate(source.startedAt) || completedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (completedAt) out.completedAt = completedAt;
  if (createdAt) out.createdAt = createdAt;
  const duration = clampedNumber(workout.durationSeconds, 864_000);
  if (duration !== undefined) out.durationSeconds = duration;
  const volume = clampedNumber(workout.totalVolumeKg, 10_000_000);
  if (volume !== undefined) out.totalVolumeKg = volume;
  const sets = clampedNumber(workout.totalSets, 1000);
  if (sets !== undefined) out.totalSets = sets;
  if (workout.notes) out.notes = String(workout.notes).slice(0, 2000);
  out.exercises = plain(Array.isArray(workout.exercises) ? workout.exercises : [])
    .filter(isObject)
    .slice(0, 100)
    .map((ex: any) => (Array.isArray(ex.sets) ? { ...ex, sets: ex.sets.filter(isObject) } : ex));
  if (Array.isArray(workout.musclesTrained)) {
    out.musclesTrained = workout.musclesTrained.filter(m => typeof m === 'string').slice(0, 50);
  }

  // Carry any other simple top-level fields the app stores on workouts (e.g. rating, mood).
  let extras = 0;
  for (const [k, v] of Object.entries(source)) {
    if (extras >= MAX_EXTRA_WORKOUT_FIELDS) break;
    if (!k || k.startsWith('__') || TYPED_WORKOUT_FIELDS.has(k)) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 2000);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else continue;
    extras++;
  }
  return out;
}

export function deserializeWorkout(id: string, data: Record<string, any>): Workout | null {
  const w: any = withReadableDates({ ...data, id: data.id || id });
  if (!Array.isArray(w.exercises)) w.exercises = [];
  return isGenuineWorkout(w) ? (w as Workout) : null;
}

export function serializeTemplate(uid: string, t: WorkoutTemplate): Record<string, any> {
  const { id: _id, userId: _userId, name: _name, exercises, updatedAt: _updatedAt, ...rest } = plain(t) as any;
  const out: Record<string, any> = {
    id: toSafeId(t.id, 'tpl'),
    userId: uid,
    name: String(t.name || 'Template').trim().slice(0, 120) || 'Template',
    exercises: (Array.isArray(exercises) ? exercises : []).filter(isObject).slice(0, 50),
    updatedAt: new Date().toISOString()
  };
  const textLimits: Record<string, number> = { description: 1000, category: 64, splitType: 64, createdAt: 64 };
  for (const [k, v] of Object.entries(rest)) {
    if (Object.keys(out).length >= MAX_TEMPLATE_FIELDS) break;
    if (!k || k.startsWith('__')) continue;
    if (!(k in textLimits)) out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, textLimits[k]);
  }
  return out;
}
