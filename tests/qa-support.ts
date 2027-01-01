/** Shared helpers for the QA emulator tests. Invented accounts and local addresses only. */
import './qa-no-network.cjs';
import { spawn, ChildProcess } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { createServer } from 'net';
import path from 'path';
import { vi } from 'vitest';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  initializeAuth,
  inMemoryPersistence,
  connectAuthEmulator,
  signInWithEmailAndPassword,
  signInWithCredential,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  Auth
} from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, terminate, Firestore } from 'firebase/firestore';
import { connectFirestoreEmulator as connectLiteEmulator, initializeFirestore as initializeLite } from 'firebase/firestore/lite';
import { initializeApp as initializeAdmin, getApps as adminApps } from 'firebase-admin/app';
import { getAuth as adminAuthFor } from 'firebase-admin/auth';
import { getFirestore as adminDbFor } from 'firebase-admin/firestore';

export const PROJECT = 'demo-training-intel-qa';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '';
export const EMULATORS = process.env.QA_EMULATORS === '1' && Boolean(FS_HOST && AUTH_HOST);
if (EMULATORS && ![FS_HOST, AUTH_HOST].every(h => /^(127\.0\.0\.1|localhost):\d+$/.test(h))) {
  throw new Error('QA tests run on local emulators only');
}

export const WEB_CONFIG = {
  projectId: PROJECT,
  appId: '1:1:web:qa',
  apiKey: 'qa-fake-key',
  authDomain: `${PROJECT}.firebaseapp.com`,
  firestoreDatabaseId: '(default)'
};

export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export async function until<T>(what: string, fn: () => T | Promise<T>, ms = 12_000): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  let last: unknown;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v as NonNullable<T>;
      last = v;
    } catch (e) {
      last = e;
    }
    if (Date.now() > end) throw new Error(`Timed out waiting for: ${what} (last: ${last instanceof Error ? last.message : JSON.stringify(last)})`);
    await sleep(60);
  }
}

// ---------------------------------------------------------------------------
// Emulator admin access: skips the rules, to look at or plant documents
// ---------------------------------------------------------------------------

const admin = () => adminApps().find(a => a.name === 'qa') || initializeAdmin({ projectId: PROJECT }, 'qa');
export const adminAuth = () => adminAuthFor(admin());
export const adminDb = () => adminDbFor(admin());
export const cloudWorkouts = async (uid: string): Promise<any[]> =>
  (await adminDb().collection(`users/${uid}/workouts`).get()).docs.map(d => ({ docId: d.id, ...d.data() }));
export const cloudIds = async (uid: string) => (await cloudWorkouts(uid)).map(w => w.docId).sort();
export const cloudTemplates = async (uid: string): Promise<any[]> =>
  (await adminDb().collection(`users/${uid}/templates`).get()).docs.map(d => d.data());
export const cloudAccount = async (uid: string): Promise<any> => (await adminDb().doc(`users/${uid}`).get()).data();

export async function setRules(content: string) {
  const res = await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}:securityRules`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } })
  });
  if (!res.ok) throw new Error(`Rules refused by the emulator: ${await res.text()}`);
}

/** The rules that will ship. QA_OWNER_RULES=1 swaps in plain owner-only ones, to tell an app fault from a rules fault. */
export const realRules = () => (process.env.QA_OWNER_RULES ? brokenRules({}) : setRules(readFileSync('firestore.rules', 'utf8')));

/** The owner may do anything, except that the writes named here fail. */
export const brokenRules = (deny: { workout?: string; chat?: boolean; allWrites?: boolean }) =>
  setRules(`rules_version = '2';
service cloud.firestore { match /databases/{db}/documents {
  function own(u) { return request.auth != null && request.auth.uid == u; }
  match /users/{u} { allow read: if own(u); allow write: if own(u) && ${!deny.allWrites}; }
  match /users/{u}/workouts/{id} { allow read: if own(u); allow write: if own(u) && ${!deny.allWrites} && id != '${deny.workout || '-'}'; }
  match /users/{u}/templates/{id} { allow read: if own(u); allow write: if own(u) && ${!deny.allWrites}; }
  match /users/{u}/chat/{id} { allow read: if own(u); allow write: if own(u) && ${!deny.allWrites && !deny.chat}; }
} }`);

export async function wipe() {
  await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}

/** Password-reset messages the Auth emulator would have sent. */
export async function resetMessages(): Promise<any[]> {
  const res = await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/oobCodes`);
  return ((await res.json()) as any).oobCodes || [];
}

// ---------------------------------------------------------------------------
// The built server
// ---------------------------------------------------------------------------

export const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as any;
      s.close(() => resolve(port));
    });
  });

export interface RunningServer {
  url: string;
  output: () => string;
  stop: () => Promise<void>;
}

/** Starts dist/server.cjs. It gets none of this shell's settings and cannot reach the internet. */
export async function startServer(env: Record<string, string> = {}, cwd = process.cwd()): Promise<RunningServer> {
  if (!existsSync(path.join(cwd, 'dist/server.cjs'))) throw new Error('No dist/server.cjs: run `npm run build` first');
  const port = await freePort();
  let out = '';
  const child: ChildProcess = spawn(process.execPath, ['-r', path.resolve('tests/qa-no-network.cjs'), 'dist/server.cjs'], {
    cwd,
    env: {
      PATH: process.env.PATH || '',
      HOME: process.env.HOME || '',
      NODE_ENV: 'production',
      PORT: String(port),
      APP_FIREBASE_CONFIG: JSON.stringify(WEB_CONFIG),
      FIREBASE_PROJECT_ID: PROJECT, // the same project, so .env cannot supply another one
      VITE_USE_FIREBASE_EMULATORS: 'true',
      FIREBASE_AUTH_EMULATOR_HOST: AUTH_HOST || '127.0.0.1:9',
      GEMINI_API_KEY: '',
      LEGACY_SERVER_URL: '',
      LEGACY_SERVER_URLS: '',
      LEGACY_EXCLUDED_HASHES: '0'.repeat(64), // matches nothing
      ...env
    }
  });
  child.stdout!.on('data', d => (out += d));
  child.stderr!.on('data', d => (out += d));
  let exited = false;
  const gone = new Promise<void>(r =>
    child.on('exit', () => {
      exited = true;
      r();
    })
  );
  const stop = async () => {
    if (!exited) child.kill('SIGKILL');
    await gone;
  };
  const url = `http://127.0.0.1:${port}`;
  try {
    await until('the server to answer', async () => exited || (await fetch(`${url}/api/health`)).ok, 20_000);
  } catch (e) {
    await stop();
    throw new Error(`${(e as Error).message}\n${out}`);
  }
  if (exited) throw new Error(`SERVER_EXITED\n${out}`);
  return { url, output: () => out, stop };
}

// ---------------------------------------------------------------------------
// A "device": the app's own api.ts on its own storage and Firebase connection
// ---------------------------------------------------------------------------

export class MemoryStorage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, String(v));
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  clear() {
    this.data.clear();
  }
}

export const useStorage = (s: MemoryStorage) => {
  Object.defineProperty(globalThis, 'localStorage', { value: s, configurable: true, writable: true });
};

export interface Device {
  api: any;
  db: Firestore;
  auth: Auth;
  storage: MemoryStorage;
  /** messages shown in the app's red banner */
  notices: string[];
  /** "Moved your data" messages */
  transfers: string[];
  latest: () => any;
  ids: () => string[];
  /** what App.tsx does once signed in */
  watch: () => void;
  signInQuietly: (email: string, password: string) => Promise<string>;
  google: (email: string) => Promise<string>;
  close: () => Promise<void>;
}

let counter = 0;
const openDevices = new Set<Device>();

/** Opens the app. Pass an earlier device's storage to act out closing and reopening it. */
export async function openApp(serverUrl = 'http://127.0.0.1:9', storage = new MemoryStorage()): Promise<Device> {
  useStorage(storage);
  const app = initializeApp(WEB_CONFIG, `qa-device-${++counter}`);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  const [host, port] = FS_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  const direct = initializeLite(app, { ignoreUndefinedProperties: true });
  connectLiteEmulator(direct, host, Number(port));

  vi.resetModules();
  vi.stubEnv('VITE_API_BASE_URL', `${serverUrl}/api`);
  vi.doMock('../src/lib/firebase', () => ({
    app,
    db,
    directDb: () => direct,
    auth,
    firebaseTargetName: 'emulator',
    signInWithGoogle: async () => {
      throw new Error('use device.google()');
    },
    signOutFromFirebase: () => signOut(auth),
    subscribeToFirebaseAuth: (cb: any) => onAuthStateChanged(auth, cb),
    waitForFirebaseAuth: async () => auth.currentUser
  }));
  const { api } = (await import('../src/lib/api')) as any;

  let data: any = null;
  let stopWatching: (() => void) | undefined;
  const d: Device = {
    api,
    db,
    auth,
    storage,
    notices: [],
    transfers: [],
    latest: () => data,
    ids: () => (data?.workouts || []).map((w: any) => w.id).sort(),
    watch: () => {
      stopWatching?.();
      stopWatching = api.subscribeToData({
        onData: (x: any) => {
          data = x;
        },
        onError: (e: any) => d.notices.push(`LISTEN ${e.message}`)
      });
    },
    signInQuietly: async (email, password) => (await signInWithEmailAndPassword(auth, email, password)).user.uid,
    google: async email => {
      const token = JSON.stringify({ sub: `google-${email}`, email, email_verified: true, name: 'Gina Google' });
      const { user } = await signInWithCredential(auth, GoogleAuthProvider.credential(token));
      await api.loginWithGoogle();
      return user.uid;
    },
    close: async () => {
      openDevices.delete(d);
      stopWatching?.();
      await terminate(db).catch(() => {});
      await deleteApp(app).catch(() => {});
    }
  };
  api.onSyncError((m: string) => d.notices.push(m));
  api.onTransferComplete((m: string) => d.transfers.push(m));
  openDevices.add(d);
  return d;
}

export const closeAll = async () => {
  for (const d of [...openDevices]) await d.close();
};

/** An email/password member with an unverified address, which is what every email user is. */
export async function newMember(email = `member${++counter}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}@example.test`, password = 'secret123') {
  const u = await adminAuth().createUser({ email, password, emailVerified: false });
  return { uid: u.uid, email, password };
}

export const workout = (id: string, extra: any = {}): any => ({
  id,
  name: 'Push Day',
  startedAt: '2026-12-01T10:00:00.000Z',
  completedAt: '2026-12-01T11:00:00.000Z',
  durationSeconds: 3600,
  totalVolumeKg: 500,
  totalSets: 1,
  musclesTrained: ['chest_mid'],
  exercises: [
    {
      id: `we_${id}`,
      exerciseId: 'barbell_bench_press',
      exerciseName: 'Barbell Bench Press',
      sets: [{ id: `s_${id}`, setNumber: 1, type: 'normal', weightKg: 100, reps: 5, completed: true }]
    }
  ],
  ...extra
});
