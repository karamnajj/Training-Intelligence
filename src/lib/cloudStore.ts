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
  waitForPendingWrites,
  arrayUnion,
  deleteField,
  getDocFromCache,
  updateDoc,
  runTransaction,
  FieldPath,
  DocumentData
} from 'firebase/firestore';
import {
  collection as directCollection,
  doc as directDoc,
  getDoc as getDocDirect,
  getDocs as getDocsDirect,
  runTransaction as runDirectTransaction
} from 'firebase/firestore/lite';
import { db, directDb } from './firebase';
import { Workout, WorkoutTemplate, UserProfile, AIMessage } from '../types';
import { isDemoWorkoutId, isGenuineWorkout } from './storageVault';
import { deserializeWorkout, normalizeDate, plain, serializeTemplate, serializeWorkout, toSafeId, withReadableDates } from './serialize';
import { DEFAULT_USER_PROFILE, WORKOUT_TEMPLATES } from './seedData';
import { sortWorkoutsNewestFirst } from './personalRecords';

export { toSafeId, serializeWorkout, deserializeWorkout, serializeTemplate };

const BATCH_LIMIT = 400;

const TEMPLATE_SEED_VERSION = 2;
const TEMPLATES_ADDED_IN_V2 = new Set(['template_arms_bicep_hypertrophy', 'template_back_wide_narrow_rows']);

function defaultTemplateFor(uid: string, t: WorkoutTemplate): WorkoutTemplate {
  return { ...t, id: `tpl_${uid.slice(0, 40)}_${t.id}`, userId: uid };
}

// ---------------------------------------------------------------------------
// Live subscriptions
// ---------------------------------------------------------------------------

export interface AthleteSnapshotHandlers {
  /** confirmedIds: workouts the cloud is known to have (or have had), not just saves waiting on this device */
  onWorkouts: (workouts: Workout[], fromCache: boolean, confirmedIds: string[]) => void;
  onTemplates: (templates: WorkoutTemplate[]) => void;
  onAccount: (account: { profile: UserProfile | null; username?: string } | null) => void;
  onError: (err: Error) => void;
}

export function subscribeToAthleteData(uid: string, h: AthleteSnapshotHandlers): () => void {
  type Entry = { id: string; data(): Record<string, any> | undefined };
  const workoutsIn = (docs: Entry[]) =>
    sortWorkoutsNewestFirst(
      docs.map(d => deserializeWorkout(d.id, d.data()!)).filter((w): w is Workout => Boolean(w) && !isDemoWorkoutId(w!.id))
    );
  const templatesIn = (docs: Entry[]) =>
    docs.map(d => ({ ...(d.data() as WorkoutTemplate), id: d.data()!.id || d.id }));
  const accountIn = (data: Record<string, any> | undefined) =>
    data ? { profile: data.profile ? { ...DEFAULT_USER_PROFILE, ...data.profile } : null, username: data.username } : null;

  const unsubs: Array<() => void> = [];
  let closed = false;
  // `db` throws on every call once it has stopped (see directDb), also when a listener is closed.
  // An error from here would take the whole page down, and the listener is gone either way.
  const close = () => {
    closed = true;
    for (const unsub of unsubs.splice(0)) {
      try {
        unsub();
      } catch (err) {
        console.warn('[Firestore] Already stopped while closing the live data:', err);
      }
    }
  };

  /** No live updates any more, but whoever signs in now still gets their own data, once. */
  const readOnce = async () => {
    const direct = directDb();
    const [workouts, templates, account] = await Promise.all([
      getDocsDirect(directCollection(direct, 'users', uid, 'workouts')),
      getDocsDirect(directCollection(direct, 'users', uid, 'templates')),
      getDocDirect(directDoc(direct, 'users', uid))
    ]);
    if (closed) return;
    h.onWorkouts(workoutsIn(workouts.docs), false, workouts.docs.map(d => d.id));
    h.onTemplates(templatesIn(templates.docs));
    h.onAccount(accountIn(account.data()));
    h.onError(new Error('this page can no longer sync. Finish any workout in progress, then reload the page'));
  };

  try {
    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, 'workouts'),
        { includeMetadataChanges: false },
        snap => {
          const confirmedIds = snap.docs.filter(d => !d.metadata.hasPendingWrites).map(d => d.id);
          h.onWorkouts(workoutsIn(snap.docs), snap.metadata.fromCache, confirmedIds);
        },
        err => h.onError(err)
      )
    );
    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, 'templates'),
        snap => h.onTemplates(templatesIn(snap.docs)),
        err => h.onError(err)
      )
    );
    unsubs.push(onSnapshot(doc(db, 'users', uid), snap => h.onAccount(accountIn(snap.data())), err => h.onError(err)));
  } catch (err) {
    console.error('[Firestore] Live data could not start:', err);
    close();
    closed = false;
    readOnce().catch(e => {
      if (!closed) h.onError(e);
    });
  }
  return close;
}

// ---------------------------------------------------------------------------
// Account bootstrap
// ---------------------------------------------------------------------------

/**
 * Creates the athlete's account doc + default templates the first time they sign in.
 * Only creates when the *server* confirms nothing exists, so a device that happens to be
 * offline can never overwrite an existing cloud profile with defaults.
 * Returns false if the server couldn't be reached; true means the account has a profile.
 */
export async function ensureAthleteAccount(
  uid: string,
  email: string,
  username: string,
  initialProfile?: Partial<UserProfile>
): Promise<boolean> {
  const ref = doc(db, 'users', uid);
  let snap;
  try {
    snap = await getDocFromServer(ref);
  } catch {
    return false; // offline: try again later
  }

  username = String(username || 'Athlete').slice(0, 100);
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
    // Checked again as it is written: a profile saved meanwhile must never be replaced by this one.
    await runTransaction(db, async tx => {
      const latest = await tx.get(ref);
      if (latest.data()?.profile) return;
      tx.set(
        ref,
        plain({ id: uid, email, username, profile, createdAt: latest.data()?.createdAt || now, updatedAt: now }),
        { merge: true }
      );
    });
  }

  // Each default template is offered once per account, so one the athlete deletes stays deleted.
  const seededBefore = Boolean(snap.data()?.templatesSeededAt);
  const seedVersion = Number(snap.data()?.templatesSeedVersion) || (seededBefore ? 1 : 0);
  if (seedVersion < TEMPLATE_SEED_VERSION) {
    const existing = await getDocsFromServer(collection(db, 'users', uid, 'templates'));
    const ids = new Set(existing.docs.map(d => d.id));
    const names = new Set(existing.docs.map(d => String(d.data().name || '').trim().toLowerCase()));
    const batch = writeBatch(db);
    for (const t of WORKOUT_TEMPLATES) {
      if (seededBefore && !TEMPLATES_ADDED_IN_V2.has(t.id)) continue;
      const mine = defaultTemplateFor(uid, t);
      const id = toSafeId(mine.id, 'tpl');
      if (ids.has(id) || ids.has(t.id) || names.has(t.name.trim().toLowerCase())) continue;
      batch.set(doc(db, 'users', uid, 'templates', id), serializeTemplate(uid, mine));
    }
    batch.set(
      ref,
      { templatesSeedVersion: TEMPLATE_SEED_VERSION, ...(seededBefore ? {} : { templatesSeededAt: now }) },
      { merge: true }
    );
    await batch.commit();
  }
  return true;
}

// ---------------------------------------------------------------------------
// Writes. These resolve once the server confirms; the local cache updates instantly.
// ---------------------------------------------------------------------------

/**
 * mustExist: for a workout the cloud already had. The save is then refused with 'not-found' if
 * another device deleted it, even when it waited in Firestore's offline queue meanwhile. A
 * plain save would bring the deleted workout back.
 */
export async function saveWorkout(uid: string, workout: Workout, mustExist = false): Promise<Workout> {
  const data = serializeWorkout(uid, workout);
  const ref = doc(db, 'users', uid, 'workouts', data.id);
  if (mustExist) {
    // Same result as replacing the document: fields it no longer has are removed.
    const before = await getDocFromCache(ref).catch(() => null);
    const changes: Record<string, any> = { ...data };
    for (const key of Object.keys(before?.data() || {})) if (!(key in data)) changes[key] = deleteField();
    const { id, ...rest } = changes;
    const more = Object.entries(rest).flatMap(([key, value]) => [new FieldPath(key), value]);
    await updateDoc(ref, new FieldPath('id'), id, ...more);
  } else {
    await setDoc(ref, data);
  }
  return { ...workout, id: data.id, userId: uid };
}

/**
 * Saves a workout without this device's cache or queue. Resolves only once the cloud has it, and a
 * try that arrives late can't replace a newer copy: the cloud refuses it if the workout changed since.
 * mustExist: as in saveWorkout. notBefore: an earlier change may still be queued on this device; if
 * the cloud has nothing from then or later, this is refused with 'earlier-change', because that
 * change would land on top of it. check: throws when this save is no longer wanted.
 */
export async function saveWorkoutDirect(
  uid: string,
  workout: Workout,
  { mustExist, notBefore, check }: { mustExist: boolean; notBefore?: string; check: () => void }
): Promise<void> {
  const data = serializeWorkout(uid, workout);
  const direct = directDb();
  const ref = directDoc(direct, 'users', uid, 'workouts', data.id);
  await runDirectTransaction(direct, async tx => {
    const snap = await tx.get(ref);
    check();
    if (mustExist && !snap.exists()) throw Object.assign(new Error('Deleted on another device'), { code: 'not-found' });
    const inCloud = Date.parse(normalizeDate(snap.data()?.updatedAt) || '') || 0;
    if (notBefore && inCloud < Date.parse(notBefore)) {
      throw Object.assign(new Error('An earlier change is still waiting'), { code: 'earlier-change' });
    }
    tx.set(ref, data);
  });
}

/**
 * Whether the cloud has a workout, and when that copy was last saved.
 * Asks the server; throws if it can't be reached. A write still queued on this device shows
 * up in reads before the cloud has accepted it, so wait for the cloud's answer first.
 */
export async function fetchWorkoutStatus(uid: string, workoutId: string): Promise<{ exists: boolean; updatedAt?: string }> {
  const ref = doc(db, 'users', uid, 'workouts', toSafeId(workoutId));
  let snap = await getDocFromServer(ref);
  if (snap.metadata.hasPendingWrites) {
    await waitForPendingWrites(db);
    snap = await getDocFromServer(ref);
  }
  return { exists: snap.exists(), updatedAt: normalizeDate(snap.data()?.updatedAt) };
}

export async function saveWorkouts(uid: string, workouts: Workout[]): Promise<number> {
  let written = 0;
  const commits: Promise<void>[] = []; // all queued before waiting, so none is lost if the app closes offline
  for (let i = 0; i < workouts.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const w of workouts.slice(i, i + BATCH_LIMIT)) {
      if (!isGenuineWorkout(w)) continue;
      const data = serializeWorkout(uid, w);
      batch.set(doc(db, 'users', uid, 'workouts', data.id), data);
      written++;
    }
    commits.push(batch.commit());
  }
  await Promise.all(commits);
  return written;
}

export async function deleteWorkout(uid: string, workoutId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'workouts', toSafeId(workoutId)));
}

async function deleteCollection(uid: string, name: string, keep?: (d: DocumentData, id: string) => boolean): Promise<number> {
  const snap = await getDocs(collection(db, 'users', uid, name));
  const targets = snap.docs.filter(d => !keep || !keep(d.data(), d.id));
  const commits: Promise<void>[] = []; // all queued before waiting, so none is lost if the app closes offline
  for (let i = 0; i < targets.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    targets.slice(i, i + BATCH_LIMIT).forEach(d => batch.delete(d.ref));
    commits.push(batch.commit());
  }
  await Promise.all(commits);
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
  let movedIds: string[] = [];
  if (sameAthlete && oldUid !== 'usr_guest_demo') {
    const suffix = oldUid.replace(/[^a-zA-Z0-9_-]/g, '_');
    const [legacyWorkouts, legacyProfile] = await Promise.all([
      readLegacy(`workouts_${suffix}`),
      readLegacy(`profile_${suffix}`)
    ]);

    const cloud = await getDocsFromServer(collection(db, 'users', uid, 'workouts'));
    const cloudIds = new Set(cloud.docs.map(d => d.id));
    // Ids brought in before and no longer in the cloud were deleted here: leave them deleted.
    const moved = new Set<string>(Array.isArray(account.data()?.legacyMovedIds) ? account.data()!.legacyMovedIds : []);
    const onDevice: Workout[] = (Array.isArray(legacyWorkouts) ? legacyWorkouts : [])
      .map(withReadableDates)
      .filter((w: any) => isGenuineWorkout(w) && !isDemoWorkoutId(w.id));
    const missing = onDevice.filter(w => !cloudIds.has(toSafeId(w.id)) && !moved.has(toSafeId(w.id)));
    if (missing.length > 0) imported = await saveWorkouts(uid, missing);
    movedIds = onDevice.map(w => toSafeId(w.id));

    if (legacyProfile && typeof legacyProfile === 'object' && !account.data()?.profile) {
      await saveProfile(uid, email, { ...DEFAULT_USER_PROFILE, ...legacyProfile });
    }
  }

  await setDoc(
    accountRef,
    { legacyImportedAt: new Date().toISOString(), ...(movedIds.length ? { legacyMovedIds: arrayUnion(...movedIds) } : {}) },
    { merge: true }
  );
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
  /** old server name -> when its transfer finished */
  legacyServerSources: Record<string, string>;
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
  const data: DocumentData = account.exists() ? account.data() : {};
  let legacyServerSources: Record<string, string> = data.legacyServerSources || {};
  if (Object.keys(legacyServerSources).length === 0 && data.legacyServerImportedAt) {
    legacyServerSources = { aistudio: data.legacyServerImportedAt }; // moved before there was more than one
  }
  return {
    workouts: list,
    templates: templates.docs.map(d => ({ ...(d.data() as WorkoutTemplate), id: d.data().id || d.id })),
    profile: data.profile ? ({ ...DEFAULT_USER_PROFILE, ...data.profile } as UserProfile) : null,
    legacyServerSources,
    legacyMovedIds: Array.isArray(data.legacyMovedIds) ? data.legacyMovedIds.filter((x: unknown) => typeof x === 'string') : [],
    hasChat: Boolean(chat?.exists() && Array.isArray(chat.data().messages) && chat.data().messages.length > 0)
  };
}

/**
 * Records a finished transfer from one old server. movedIds lists every workout it had, so a
 * later re-check adds only workouts that are new there and never brings back one the athlete
 * deleted here. Ids are only ever added to the list: other imports write to it too.
 */
export async function markLegacySourceImported(
  uid: string,
  source: string,
  summary: Record<string, number | boolean>,
  movedIds: string[],
  firstTime: boolean
): Promise<void> {
  const now = new Date().toISOString();
  await setDoc(
    doc(db, 'users', uid),
    {
      legacyServerCheckedAt: now,
      ...(firstTime
        ? { legacyServerSources: { [source]: now }, legacyServerImport: { [source]: summary } }
        : { legacyServerRecheck: { [source]: summary } }),
      // From before there was more than one old server, when it meant this one was done
      ...(firstTime && source === 'aistudio' ? { legacyServerImportedAt: now } : {}),
      ...(movedIds.length ? { legacyMovedIds: arrayUnion(...movedIds) } : {})
    },
    { merge: true }
  );
}
