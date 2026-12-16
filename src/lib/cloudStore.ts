/**
 * Cloud data layer: every signed-in athlete's data lives in Firestore under users/{uid}.
 *
 *   users/{uid}                     -> account doc { id, email, username, profile, ... }
 *   users/{uid}/workouts/{id}       -> one doc per workout
 *   users/{uid}/templates/{id}      -> one doc per template
 *   users/{uid}/chat/history        -> AI coach conversation { messages }
 *
 * Firestore's on-device cache (see firebase.ts) makes writes apply locally at once and
 * sync when online, so nothing here needs to wait for the network.
 */
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  setDoc,
  deleteDoc,
  writeBatch,
  DocumentData
} from 'firebase/firestore';
import { db } from './firebase';
import { Workout, WorkoutTemplate, UserProfile, AIMessage } from '../types';
import { isGenuineWorkout } from './storageVault';
import { DEFAULT_USER_PROFILE, WORKOUT_TEMPLATES } from './seedData';
import { sortWorkoutsNewestFirst } from './personalRecords';

const SAFE_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const BATCH_LIMIT = 400;

export function toSafeId(id: string, prefix = 'w'): string {
  const raw = String(id || '').trim();
  if (SAFE_ID.test(raw)) return raw;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Drops undefined / functions and turns NaN into null so Firestore never rejects a write. */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value ?? null));
}

function finiteNumber(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function normalizeDate(val: any): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string' && val.trim()) return val;
  if (typeof val.toDate === 'function') {
    try { return val.toDate().toISOString(); } catch {}
  }
  if (typeof val.seconds === 'number') return new Date(val.seconds * 1000).toISOString();
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString();
  return undefined;
}

// ---------------------------------------------------------------------------
// Serialisation (must satisfy firestore.rules)
// ---------------------------------------------------------------------------

export function serializeWorkout(uid: string, workout: Workout): Record<string, any> {
  const id = toSafeId(workout.id, 'w');
  const out: Record<string, any> = {
    id,
    userId: uid,
    name: String(workout.name || 'Workout Session').trim().slice(0, 120) || 'Workout Session',
    startedAt: String(workout.startedAt || workout.completedAt || new Date().toISOString()),
    updatedAt: new Date().toISOString()
  };
  if (workout.completedAt) out.completedAt = String(workout.completedAt);
  const duration = finiteNumber(workout.durationSeconds);
  if (duration !== undefined) out.durationSeconds = duration;
  const volume = finiteNumber(workout.totalVolumeKg);
  if (volume !== undefined) out.totalVolumeKg = volume;
  const sets = finiteNumber(workout.totalSets);
  if (sets !== undefined) out.totalSets = sets;
  if (workout.notes) out.notes = String(workout.notes).slice(0, 2000);
  out.exercises = plain(Array.isArray(workout.exercises) ? workout.exercises : []).slice(0, 100);
  if (Array.isArray(workout.musclesTrained)) out.musclesTrained = plain(workout.musclesTrained).slice(0, 50);

  // Carry any other simple top-level fields the app stores on workouts (e.g. rating, mood)
  // (fields with a type enforced by firestore.rules are handled above and never copied raw)
  const typedFields = new Set([
    'id', 'userId', 'name', 'startedAt', 'completedAt', 'durationSeconds', 'totalVolumeKg',
    'totalSets', 'notes', 'exercises', 'musclesTrained', 'createdAt', 'updatedAt'
  ]);
  for (const [k, v] of Object.entries(workout)) {
    if (typedFields.has(k) || k in out || v === undefined || v === null) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 2000);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}

export function deserializeWorkout(id: string, data: DocumentData): Workout | null {
  const w: any = { ...data, id: data.id || id };
  w.startedAt = normalizeDate(data.startedAt) || normalizeDate(data.completedAt);
  w.completedAt = normalizeDate(data.completedAt);
  if (!w.completedAt) delete w.completedAt;
  if (!Array.isArray(w.exercises)) w.exercises = [];
  return isGenuineWorkout(w) ? (w as Workout) : null;
}

function serializeTemplate(uid: string, t: WorkoutTemplate): Record<string, any> {
  const out: Record<string, any> = plain(t);
  out.id = toSafeId(t.id, 'tpl');
  out.userId = uid;
  out.name = String(t.name || 'Template').trim().slice(0, 120) || 'Template';
  if (typeof out.description === 'string') out.description = out.description.slice(0, 1000);
  if (typeof out.category === 'string') out.category = out.category.slice(0, 64);
  if (typeof out.splitType === 'string') out.splitType = out.splitType.slice(0, 64);
  if (Array.isArray(out.exercises)) out.exercises = out.exercises.slice(0, 50);
  out.updatedAt = new Date().toISOString();
  return out;
}

function defaultTemplatesFor(uid: string): WorkoutTemplate[] {
  return WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_${uid.slice(0, 40)}_${t.id}`, userId: uid }));
}

// ---------------------------------------------------------------------------
// Live subscriptions
// ---------------------------------------------------------------------------

export interface AthleteSnapshotHandlers {
  onWorkouts: (workouts: Workout[], fromCache: boolean) => void;
  onTemplates: (templates: WorkoutTemplate[]) => void;
  onAccount: (account: { profile: UserProfile | null; username?: string } | null) => void;
  onError: (err: Error) => void;
}

export function subscribeToAthleteData(uid: string, h: AthleteSnapshotHandlers): () => void {
  const unsubs = [
    onSnapshot(
      collection(db, 'users', uid, 'workouts'),
      { includeMetadataChanges: false },
      snap => {
        const list: Workout[] = [];
        snap.forEach(d => {
          const w = deserializeWorkout(d.id, d.data());
          if (w) list.push(w);
        });
        h.onWorkouts(sortWorkoutsNewestFirst(list), snap.metadata.fromCache);
      },
      err => h.onError(err)
    ),
    onSnapshot(
      collection(db, 'users', uid, 'templates'),
      snap => h.onTemplates(snap.docs.map(d => ({ ...(d.data() as WorkoutTemplate), id: d.data().id || d.id }))),
      err => h.onError(err)
    ),
    onSnapshot(
      doc(db, 'users', uid),
      snap => {
        if (!snap.exists()) {
          h.onAccount(null);
          return;
        }
        const data = snap.data();
        h.onAccount({
          profile: data.profile ? { ...DEFAULT_USER_PROFILE, ...data.profile } : null,
          username: data.username
        });
      },
      err => h.onError(err)
    )
  ];
  return () => unsubs.forEach(u => u());
}

// ---------------------------------------------------------------------------
// Account bootstrap
// ---------------------------------------------------------------------------

/**
 * Creates the athlete's account doc + default templates the first time they sign in.
 * Only creates when the *server* confirms nothing exists, so a device that happens to be
 * offline can never overwrite an existing cloud profile with defaults.
 */
export async function ensureAthleteAccount(
  uid: string,
  email: string,
  username: string,
  initialProfile?: Partial<UserProfile>
): Promise<void> {
  const ref = doc(db, 'users', uid);
  let snap;
  try {
    snap = await getDocFromServer(ref);
  } catch {
    return; // offline: try again next time the app opens
  }

  const now = new Date().toISOString();
  if (!snap.exists() || !snap.data()?.profile) {
    const profile: UserProfile = {
      ...DEFAULT_USER_PROFILE,
      ...(initialProfile || {}),
      id: `prof_${uid}`,
      name: username,
      updatedAt: now,
      autoCreatedAt: now // created by the app, not edited by the athlete yet
    } as UserProfile;
    await setDoc(
      ref,
      plain({ id: uid, email, username, profile, createdAt: snap.data()?.createdAt || now, updatedAt: now }),
      { merge: true }
    );
  }

  if (!snap.exists() || !snap.data()?.templatesSeededAt) {
    const existingTemplates = await getDocsFromServer(collection(db, 'users', uid, 'templates')).catch(() => null);
    if (existingTemplates && existingTemplates.empty) {
      const batch = writeBatch(db);
      for (const t of defaultTemplatesFor(uid)) {
        batch.set(doc(db, 'users', uid, 'templates', toSafeId(t.id, 'tpl')), serializeTemplate(uid, t));
      }
      batch.set(ref, { templatesSeededAt: now }, { merge: true });
      await batch.commit();
    } else if (existingTemplates) {
      await setDoc(ref, { templatesSeededAt: now }, { merge: true });
    }
  }
}

// ---------------------------------------------------------------------------
// Writes. These resolve once the server confirms; the local cache updates instantly.
// ---------------------------------------------------------------------------

export async function saveWorkout(uid: string, workout: Workout): Promise<Workout> {
  const data = serializeWorkout(uid, workout);
  await setDoc(doc(db, 'users', uid, 'workouts', data.id), data);
  return { ...workout, id: data.id, userId: uid };
}

export async function saveWorkouts(uid: string, workouts: Workout[]): Promise<number> {
  let written = 0;
  for (let i = 0; i < workouts.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const w of workouts.slice(i, i + BATCH_LIMIT)) {
      if (!isGenuineWorkout(w)) continue;
      const data = serializeWorkout(uid, w);
      batch.set(doc(db, 'users', uid, 'workouts', data.id), data);
      written++;
    }
    await batch.commit();
  }
  return written;
}

export async function deleteWorkout(uid: string, workoutId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'workouts', toSafeId(workoutId)));
}

async function deleteCollection(uid: string, name: string, keep?: (d: DocumentData, id: string) => boolean): Promise<number> {
  const snap = await getDocs(collection(db, 'users', uid, name));
  const targets = snap.docs.filter(d => !keep || !keep(d.data(), d.id));
  for (let i = 0; i < targets.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    targets.slice(i, i + BATCH_LIMIT).forEach(d => batch.delete(d.ref));
    await batch.commit();
  }
  return targets.length;
}

export function deleteAllWorkouts(uid: string): Promise<number> {
  return deleteCollection(uid, 'workouts');
}

/** Removes docs in the workouts collection that are not real workout sessions. */
export function deleteInvalidWorkouts(uid: string): Promise<number> {
  return deleteCollection(uid, 'workouts', (data, id) => deserializeWorkout(id, data) !== null);
}

export async function saveTemplate(uid: string, template: WorkoutTemplate): Promise<WorkoutTemplate> {
  const data = serializeTemplate(uid, template);
  await setDoc(doc(db, 'users', uid, 'templates', data.id), data);
  return data as WorkoutTemplate;
}

export async function deleteTemplate(uid: string, templateId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'templates', toSafeId(templateId, 'tpl')));
}

export async function saveProfile(uid: string, email: string, profile: UserProfile): Promise<void> {
  const now = new Date().toISOString();
  await setDoc(
    doc(db, 'users', uid),
    plain({
      id: uid,
      email: email || '',
      username: String(profile.name || 'Athlete').slice(0, 100),
      profile: { ...profile, updatedAt: now },
      updatedAt: now
    }),
    { merge: true }
  );
}

// ---------------------------------------------------------------------------
// AI coach chat history
// ---------------------------------------------------------------------------

const MAX_CHAT_MESSAGES = 100;

export async function getChatHistory(uid: string): Promise<AIMessage[]> {
  const snap = await getDoc(doc(db, 'users', uid, 'chat', 'history'));
  const messages = snap.exists() ? snap.data().messages : null;
  return Array.isArray(messages) ? messages : [];
}

export async function saveChatHistory(uid: string, messages: AIMessage[]): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'chat', 'history'), {
    messages: plain(messages.slice(-MAX_CHAT_MESSAGES)),
    updatedAt: new Date().toISOString()
  });
}

// ---------------------------------------------------------------------------
// One-time import of data saved on this device by the old version of the app
// ---------------------------------------------------------------------------

const LEGACY_IDB = { name: 'training_intel_vault_v1', store: 'athlete_store' };

function legacyIdbGet(key: string): Promise<any> {
  return new Promise(resolve => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(LEGACY_IDB.name);
      req.onerror = () => resolve(null);
      req.onupgradeneeded = () => {
        // The old vault never existed on this device: don't leave an empty one behind.
        req.transaction?.abort();
        resolve(null);
      };
      req.onsuccess = () => {
        try {
          const dbh = req.result;
          if (!dbh.objectStoreNames.contains(LEGACY_IDB.store)) return resolve(null);
          const get = dbh.transaction(LEGACY_IDB.store, 'readonly').objectStore(LEGACY_IDB.store).get(key);
          get.onsuccess = () => resolve(get.result ?? null);
          get.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

function legacyLocalGet(key: string): any {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function readLegacy(key: string): Promise<any> {
  return (await legacyIdbGet(key)) ?? legacyLocalGet(key);
}

/**
 * Finds workouts/profile the old app saved on this device for the same person
 * (matched by old user id == Firebase uid, or by the same email), and uploads any that
 * the cloud doesn't already have. Runs once per account; never overwrites cloud data.
 */
export async function importLegacyDeviceData(uid: string, email: string): Promise<number> {
  const accountRef = doc(db, 'users', uid);
  let account;
  try {
    account = await getDocFromServer(accountRef);
  } catch {
    return 0; // offline: retry later
  }
  if (account.exists() && account.data()?.legacyImportedAt) return 0;

  const oldUid = (localStorage.getItem('training_intel_user_id') || '').trim();
  const oldEmail = (localStorage.getItem('training_intel_user_email') || '').trim().toLowerCase();
  const sameAthlete = Boolean(oldUid) && (oldUid === uid || (oldEmail !== '' && oldEmail === email.toLowerCase()));

  let imported = 0;
  if (sameAthlete && oldUid !== 'usr_guest_demo') {
    const suffix = oldUid.replace(/[^a-zA-Z0-9_-]/g, '_');
    const [legacyWorkouts, legacyProfile] = await Promise.all([
      readLegacy(`workouts_${suffix}`),
      readLegacy(`profile_${suffix}`)
    ]);

    const cloud = await getDocsFromServer(collection(db, 'users', uid, 'workouts'));
    const cloudIds = new Set(cloud.docs.map(d => d.id));
    const missing = (Array.isArray(legacyWorkouts) ? legacyWorkouts : []).filter(
      (w: any) => isGenuineWorkout(w) && !cloudIds.has(toSafeId(w.id))
    );
    if (missing.length > 0) imported = await saveWorkouts(uid, missing);

    if (legacyProfile && typeof legacyProfile === 'object' && !account.data()?.profile) {
      await saveProfile(uid, email, { ...DEFAULT_USER_PROFILE, ...legacyProfile });
    }
  }

  await setDoc(accountRef, { legacyImportedAt: new Date().toISOString() }, { merge: true });
  return imported;
}

// ---------------------------------------------------------------------------
// Transfer from the old AI Studio server (see /api/legacy/* in server.ts)
// ---------------------------------------------------------------------------

/** Reads the account straight from the server (not the device cache) so merges see the truth. */
export async function fetchAccountFromServer(uid: string): Promise<{
  workouts: Workout[];
  templates: WorkoutTemplate[];
  profile: UserProfile | null;
  legacyServerImportedAt: string | null;
  legacyMovedIds: string[];
  hasChat: boolean;
}> {
  const [account, workouts, templates, chat] = await Promise.all([
    getDocFromServer(doc(db, 'users', uid)),
    getDocsFromServer(collection(db, 'users', uid, 'workouts')),
    getDocsFromServer(collection(db, 'users', uid, 'templates')),
    getDocFromServer(doc(db, 'users', uid, 'chat', 'history')).catch(() => null)
  ]);
  const list: Workout[] = [];
  workouts.forEach(d => {
    const w = deserializeWorkout(d.id, d.data());
    if (w) list.push(w);
  });
  const data = account.exists() ? account.data() : {};
  return {
    workouts: list,
    templates: templates.docs.map(d => ({ ...(d.data() as WorkoutTemplate), id: d.data().id || d.id })),
    profile: data.profile ? ({ ...DEFAULT_USER_PROFILE, ...data.profile } as UserProfile) : null,
    legacyServerImportedAt: data.legacyServerImportedAt || null,
    legacyMovedIds: Array.isArray(data.legacyMovedIds) ? data.legacyMovedIds.filter((x: unknown) => typeof x === 'string') : [],
    hasChat: Boolean(chat?.exists() && Array.isArray(chat.data().messages) && chat.data().messages.length > 0)
  };
}

/**
 * Records a finished transfer. movedIds lists every workout ever brought over, so a later
 * re-check adds only workouts that are new on the previous version and never brings back
 * one the athlete deleted here.
 */
export async function markLegacyServerImported(
  uid: string,
  summary: Record<string, number | boolean>,
  movedIds: string[] = [],
  recheck = false
): Promise<void> {
  const now = new Date().toISOString();
  await setDoc(
    doc(db, 'users', uid),
    recheck
      ? { legacyServerCheckedAt: now, legacyServerRecheck: summary, legacyMovedIds: movedIds }
      : { legacyServerImportedAt: now, legacyServerCheckedAt: now, legacyServerImport: summary, legacyMovedIds: movedIds },
    { merge: true }
  );
}
