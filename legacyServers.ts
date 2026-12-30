/**
 * Reads people's data from the previous versions of the app, for the transfer at first
 * sign-in. Node only (server.ts).
 *
 * Nothing is written to an old server except a normal sign-in and sign-out.
 */
import { createHash } from 'crypto';
import type { FirebaseTargetName } from './firebaseTarget';

export interface LegacyServer {
  name: string;
  url: string;
}

export interface LegacySource {
  name: string;
  status: 'found' | 'not-found' | 'unavailable';
  archive?: any;
  chatHistory?: any[];
}

export type LegacyIdentity =
  | { kind: 'google'; uid: string; email: string; displayName?: string }
  | { kind: 'password'; email: string; password: string };

const LIVE_DEFAULT =
  'aistudio=https://training-intelligence.ai.studio,render=https://training-intelligence-whjg.onrender.com';

/** The id the old servers give an account at email sign-up: usr_<time in ms>_<random>. Early ones are shorter. */
const SIGN_UP_ID = /^usr_\d{13}_[a-z0-9]{1,8}$/;

/**
 * LEGACY_EXCLUDED_HASHES is a comma list of SHA-256 hashes, set by the owner: sign-in values the
 * transfer leaves out. A production server with old servers configured doesn't start without it.
 */
export function resolveExcludedHashes(env: NodeJS.ProcessEnv, servers: LegacyServer[]): Set<string> {
  const entries = (env.LEGACY_EXCLUDED_HASHES || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
  entries.forEach((entry, i) => {
    // The entry itself is not repeated: this ends up in the log.
    if (!/^[0-9a-f]{64}$/.test(entry)) {
      throw new Error(`LEGACY_EXCLUDED_HASHES: entry ${i + 1} is not a SHA-256 hash. Use 64 hex characters each, separated by commas.`);
    }
  });
  if (entries.length === 0 && servers.length > 0 && env.NODE_ENV === 'production') {
    throw new Error('LEGACY_EXCLUDED_HASHES is not set. It is required when old servers are configured; to run without them, set LEGACY_SERVER_URLS to empty.');
  }
  return new Set(entries);
}

function isExcluded(value: string, excluded: ReadonlySet<string>): boolean {
  return excluded.has(createHash('sha256').update(value.trim()).digest('hex'));
}

/** All calls to one old server share this limit. A sleeping Render service is slow to wake. */
const PER_SERVER_TIMEOUT_MS = 60_000;

/**
 * LEGACY_SERVER_URLS is a comma list of name=url; empty turns the transfer off. The older
 * LEGACY_SERVER_URL still works for a single server. With neither set, only the live project
 * looks at the old servers, so a test site never copies real people's data by accident.
 */
export function resolveLegacyServers(env: NodeJS.ProcessEnv, target: FirebaseTargetName): LegacyServer[] {
  let list = env.LEGACY_SERVER_URLS;
  if (list === undefined && env.LEGACY_SERVER_URL !== undefined) {
    const url = env.LEGACY_SERVER_URL.trim();
    list = url ? `aistudio=${url}` : '';
  }
  if (list === undefined) list = target === 'live' ? LIVE_DEFAULT : '';

  const servers: LegacyServer[] = [];
  for (const entry of list.split(',').map(e => e.trim()).filter(Boolean)) {
    const match = /^([a-zA-Z0-9_-]{1,40})=(https?:\/\/\S+)$/.exec(entry);
    if (!match || servers.some(s => s.name === match[1])) {
      throw new Error(`LEGACY_SERVER_URLS has a bad entry: "${entry}". Use name=https://address, separated by commas, each name once.`);
    }
    servers.push({ name: match[1], url: match[2].replace(/\/+$/, '') });
  }
  return servers;
}

class LegacyUnavailableError extends Error {
  constructor(message: string, readonly routeMissing = false) {
    super(message);
  }
}

async function legacyRequest(
  server: LegacyServer,
  pathname: string,
  init: { method?: string; token?: string; body?: unknown; signal: AbortSignal }
): Promise<{ status: number; data: any }> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${server.url}${pathname}`, {
      method: init.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {})
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal
    });
    text = await res.text();
  } catch (err: any) {
    throw new LegacyUnavailableError(init.signal.aborted ? 'timed out' : String(err?.message || err));
  }
  if (res.status >= 500) throw new LegacyUnavailableError(`server error ${res.status}`);
  try {
    return { status: res.status, data: text ? JSON.parse(text) : null };
  } catch {
    // HTML instead of JSON: the old server is asleep, replaced, or has no such route
    throw new LegacyUnavailableError(`returned non-JSON (HTTP ${res.status})`, true);
  }
}

async function legacySignIn(
  server: LegacyServer,
  who: LegacyIdentity,
  excluded: ReadonlySet<string>,
  signal: AbortSignal
): Promise<string | null> {
  if (who.kind === 'password' && isExcluded(who.password, excluded)) return null;
  const { status, data } =
    who.kind === 'google'
      ? await legacyRequest(server, '/api/auth/google', {
          method: 'POST',
          body: { uid: who.uid, email: who.email, displayName: who.displayName },
          signal
        })
      : await legacyRequest(server, '/api/auth/login', {
          method: 'POST',
          body: { email: who.email, password: who.password },
          signal
        });
  if (status === 429) throw new LegacyUnavailableError('too many requests');
  if (status !== 200 || !data?.token) return null;
  const token = String(data.token);
  // A password only speaks for accounts made at email sign-up. Everyone else comes over with Google.
  if (who.kind === 'password' && !(typeof data.user?.id === 'string' && SIGN_UP_ID.test(data.user.id))) {
    legacySignOut(server, token);
    return null;
  }
  return token;
}

function legacySignOut(server: LegacyServer, token: string): void {
  legacyRequest(server, '/api/auth/logout', { method: 'POST', token, signal: AbortSignal.timeout(20_000) }).catch(() => {});
}

async function legacyDownload(server: LegacyServer, token: string, expectedEmail: string, signal: AbortSignal) {
  const exp = await legacyRequest(server, '/api/data/export', { token, signal });
  if (exp.status !== 200 || !exp.data || !Array.isArray(exp.data.workouts)) {
    throw new LegacyUnavailableError(`export failed (HTTP ${exp.status})`);
  }
  // Only ever pass on data that belongs to the person asking.
  const email = String(exp.data.user?.email || '').trim().toLowerCase();
  if (email !== expectedEmail.trim().toLowerCase()) {
    throw new LegacyUnavailableError('export belongs to a different account, refused');
  }
  const chat = await legacyRequest(server, '/api/ai/chat-history', { token, signal }).catch(err => {
    if (err instanceof LegacyUnavailableError && err.routeMissing) return null; // a version without saved chat
    throw err; // otherwise try again later rather than quietly losing the chat
  });
  legacySignOut(server, token);
  return { archive: exp.data, chatHistory: Array.isArray(chat?.data?.history) ? chat!.data.history : [] };
}

/** Does this email + password match an account on any old server? Answers as soon as one accepts. */
export function verifyOnLegacyServers(
  servers: LegacyServer[],
  email: string,
  password: string,
  excluded: ReadonlySet<string> = new Set(),
  timeoutMs = PER_SERVER_TIMEOUT_MS
): Promise<'valid' | 'invalid' | 'unavailable'> {
  return new Promise(resolve => {
    let left = servers.length;
    let someoneSilent = false;
    if (left === 0) resolve('invalid');
    for (const server of servers) {
      legacySignIn(server, { kind: 'password', email, password }, excluded, AbortSignal.timeout(timeoutMs))
        .then(token => {
          if (token) resolve('valid');
        })
        .catch(err => {
          someoneSilent = true;
          console.warn(`[Legacy] ${server.name} verify unavailable:`, err?.message);
        })
        .finally(() => {
          if (--left === 0) resolve(someoneSilent ? 'unavailable' : 'invalid');
        });
    }
  });
}

/** This person's data from every old server, each reported separately. */
export function exportFromLegacyServers(
  servers: LegacyServer[],
  who: LegacyIdentity,
  excluded: ReadonlySet<string> = new Set(),
  timeoutMs = PER_SERVER_TIMEOUT_MS
): Promise<LegacySource[]> {
  return Promise.all(
    servers.map(async (server): Promise<LegacySource> => {
      const { name } = server;
      const signal = AbortSignal.timeout(timeoutMs);
      try {
        const token = await legacySignIn(server, who, excluded, signal);
        if (!token) return { name, status: 'not-found' };
        return { name, status: 'found', ...(await legacyDownload(server, token, who.email, signal)) };
      } catch (err: any) {
        console.warn(`[Legacy] ${name} export unavailable:`, err?.message);
        return { name, status: 'unavailable' };
      }
    })
  );
}
