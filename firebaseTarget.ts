/**
 * Decides which Firebase project this app uses. Node only (server.ts and vite.config.ts).
 *
 * The one switch is APP_FIREBASE_CONFIG: one line of JSON with the same shape as
 * firebase-applet-config.json. Unset means that committed file, except on a production
 * server, which refuses to start without it. The choice travels to the
 * browser inside the page (see firebaseTargetTag), so server and app cannot disagree.
 */
import committedConfig from './firebase-applet-config.json';

export interface FirebaseWebConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  /** "(default)" must be written out */
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

export type FirebaseTargetName = 'live' | 'test' | 'emulator';

export interface FirebaseTarget {
  name: FirebaseTargetName;
  config: FirebaseWebConfig;
}

export const FIREBASE_TAG_ID = 'ti-firebase-target';

const REQUIRED = ['projectId', 'appId', 'apiKey', 'authDomain', 'firestoreDatabaseId'] as const;
const OPTIONAL = ['storageBucket', 'messagingSenderId', 'measurementId'] as const;

function readConfig(raw: unknown, source: string): FirebaseWebConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${source} must be a JSON object with ${REQUIRED.join(', ')}.`);
  }
  const values = raw as Record<string, unknown>;
  const text = (key: string) => (typeof values[key] === 'string' ? (values[key] as string).trim() : '');
  const missing = REQUIRED.filter(key => !text(key));
  if (missing.length > 0) {
    throw new Error(`${source} is missing ${missing.join(', ')}. Nothing is filled in from elsewhere.`);
  }
  const config: Record<string, string> = {};
  for (const key of [...REQUIRED, ...OPTIONAL]) if (text(key)) config[key] = text(key);
  return config as unknown as FirebaseWebConfig;
}

/** Throws, naming the variable to fix, rather than ever guessing a project. */
export function resolveFirebaseTarget(env: NodeJS.ProcessEnv): FirebaseTarget {
  const override = (env.APP_FIREBASE_CONFIG || '').trim();
  let config: FirebaseWebConfig;
  if (override) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(override);
    } catch {
      throw new Error('APP_FIREBASE_CONFIG is not valid JSON.');
    }
    config = readConfig(parsed, 'APP_FIREBASE_CONFIG');
  } else {
    config = readConfig(committedConfig, 'firebase-applet-config.json');
  }

  // Older variables no longer choose anything. One that disagrees is a mistake worth stopping for.
  const retired: Array<[string, string]> = [
    ['FIREBASE_PROJECT_ID', config.projectId],
    ['VITE_FIREBASE_PROJECT_ID', config.projectId],
    ['VITE_FIREBASE_FIRESTORE_DATABASE_ID', config.firestoreDatabaseId]
  ];
  for (const [name, expected] of retired) {
    const value = (env[name] || '').trim();
    if (value && value !== expected) {
      throw new Error(
        `${name} is "${value}" but this app is set to use "${expected}". Delete ${name}: only APP_FIREBASE_CONFIG chooses the project.`
      );
    }
  }

  const emulator =
    env.VITE_USE_FIREBASE_EMULATORS === 'true' || Boolean((env.FIREBASE_AUTH_EMULATOR_HOST || '').trim());
  const name = emulator ? 'emulator' : config.projectId === committedConfig.projectId ? 'live' : 'test';
  return { name, config };
}

/** The running server's project. On a hosted site it must be named, never assumed. */
export function resolveServerFirebaseTarget(env: NodeJS.ProcessEnv): FirebaseTarget {
  if (env.NODE_ENV === 'production' && !(env.APP_FIREBASE_CONFIG || '').trim()) {
    throw new Error(
      'APP_FIREBASE_CONFIG is not set. Set it to the Firebase web config, as one line of JSON, so this site cannot start on the wrong project.'
    );
  }
  return resolveFirebaseTarget(env);
}

export function firebaseTargetTag(t: FirebaseTarget): string {
  const json = JSON.stringify({ name: t.name, config: t.config }).replace(/</g, '\\u003c');
  return `<script type="application/json" id="${FIREBASE_TAG_ID}">${json}</script>`;
}

/** Swaps the project a page was built with for the one this server runs on. */
export function applyFirebaseTarget(html: string, t: FirebaseTarget): string {
  const existing = new RegExp(`<script[^>]*\\bid="${FIREBASE_TAG_ID}"[^>]*>[\\s\\S]*?</script>`);
  if (!existing.test(html)) {
    throw new Error(`The built page has no "${FIREBASE_TAG_ID}" tag. Run "npm run build" again.`);
  }
  return html.replace(existing, () => firebaseTargetTag(t));
}
