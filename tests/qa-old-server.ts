/**
 * Stand-in for the two old servers. It is strict: a password must match exactly, and only a
 * token it issued itself opens an account.
 *
 * By hand:  npx tsx tests/qa-old-server.ts 4601 4602
 *   4601 plays AI Studio, 4602 plays Render. Sign in with old.member@example.test / oldpass1.
 */
import { randomUUID } from 'crypto';
import http from 'http';
import type { AddressInfo } from 'net';
import { existsSync } from 'fs';
import path from 'path';
import { WORKOUT_TEMPLATES } from '../src/lib/seedData';

export interface OldAccount {
  id: string;
  email: string;
  password?: string;
  username?: string;
  profile?: any;
  workouts?: any[];
  templates?: any[];
  chatHistory?: any[];
}

/** Ids the old apps gave at email sign-up: usr_<time>_<random>, the random part being 4, 6 or 8 characters. */
export const OLD_IDS = {
  fourChars: 'usr_1789000000000_k3z9',
  sixChars: 'usr_1789300000000_q7x2mw',
  current: 'usr_1790500000000_3fa91c7e',
  other: 'usr_1789100000000_77ab01cd'
} as const;
/** Invented ids that do not have that shape. These accounts move with Google sign-in. */
export const REFUSED_IDS = {
  'words instead of a time': 'usr_some_words',
  'no prefix': 'gX7kQ2googleuid0123456789abc'
} as const;

export type OldServerMode = 'ok' | 'error500' | 'html' | 'hang' | 'down';

export class OldServer {
  mode: OldServerMode = 'ok';
  /** Answer every export with this person's archive, whoever asked */
  exportsAs: string | null = null;
  /** Wait this long before answering anything about this person's email */
  slowFor: { email: string; ms: number } | null = null;
  requests: Array<{ method: string; path: string; body: any }> = [];
  accounts: OldAccount[];
  port = 0;
  protected sessions = new Map<string, string>();
  private server: http.Server;

  constructor(accounts: OldAccount[]) {
    this.accounts = accounts;
    this.server = http.createServer((req, res) => void this.handle(req, res));
  }

  async start(port = 0): Promise<this> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, '127.0.0.1', () => resolve());
    });
    this.port = (this.server.address() as AddressInfo).port;
    return this;
  }

  get url() {
    return `http://127.0.0.1:${this.port}`;
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise<void>(r => this.server.close(() => r()));
  }

  /** Everything but sign-in, sign-out and reading would change the old app. */
  get writes() {
    const allowed = new Set(['POST /api/auth/login', 'POST /api/auth/google', 'POST /api/auth/logout']);
    return this.requests.filter(r => r.method !== 'GET' && !allowed.has(`${r.method} ${r.path}`));
  }

  count(path: string) {
    return this.requests.filter(r => r.path === path).length;
  }

  protected byEmail(email: unknown) {
    const wanted = String(email || '').trim().toLowerCase();
    return this.accounts.find(a => a.email.toLowerCase() === wanted);
  }

  protected newToken(_account: OldAccount): string {
    return randomUUID();
  }

  protected checkPassword(account: OldAccount, given: string): boolean {
    return account.password !== undefined && account.password === given;
  }

  protected findCaller(token: string): OldAccount | undefined {
    return this.accounts.find(a => a.id === this.sessions.get(token));
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const path = (req.url || '').split('?')[0];
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body: any = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {}
    this.requests.push({ method: req.method || 'GET', path, body });

    if (this.mode === 'down') return void req.socket.destroy();
    if (this.mode === 'hang') return;
    if (this.mode === 'html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return void res.end('<!doctype html><title>Starting</title>');
    }
    const json = (status: number, data: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (this.mode === 'error500') return json(500, { error: 'broken' });

    if (this.slowFor && String(body.email || '').trim().toLowerCase() === this.slowFor.email) {
      await new Promise(r => setTimeout(r, this.slowFor!.ms));
      if (res.destroyed) return;
    }
    const signIn = (a: OldAccount) => {
      const token = this.newToken(a);
      this.sessions.set(token, a.id);
      json(200, { success: true, token, user: { id: a.id, email: a.email, username: a.username }, profile: a.profile });
    };

    if (path === '/api/auth/login') {
      if (!body.email || !body.password) return json(400, { error: 'Email and password are required' });
      const a = this.byEmail(body.email);
      if (!a || !this.checkPassword(a, String(body.password).trim())) return json(401, { error: 'Invalid email or password' });
      return signIn(a);
    }
    if (path === '/api/auth/google') {
      if (!body.uid || !body.email) return json(400, { error: 'UID and email are required' });
      let a = this.accounts.find(x => x.id === body.uid) || this.byEmail(body.email);
      if (!a) {
        // an unknown Google user gets a new account with the default templates
        a = { id: body.uid, email: String(body.email).trim().toLowerCase(), workouts: [], templates: WORKOUT_TEMPLATES.map(t => ({ ...t, id: `tpl_${body.uid}_${t.id}`, userId: body.uid })) };
        this.accounts.push(a);
      }
      if (body.displayName) a.username = body.displayName;
      return signIn(a);
    }
    const token = (req.headers.authorization || '').slice(7);
    if (path === '/api/auth/logout') {
      this.sessions.delete(token);
      return json(200, { success: true });
    }
    const caller = (this.exportsAs && this.byEmail(this.exportsAs)) || this.findCaller(token);
    if (path === '/api/data/export') {
      if (!caller) return json(401, { error: 'Unauthorized. Please sign in.' });
      return json(200, {
        version: '1.0.0',
        exportedAt: new Date().toISOString(),
        appName: 'Training Intelligence',
        user: { id: caller.id, username: caller.username || 'Athlete', email: caller.email, createdAt: '2026-06-01T00:00:00.000Z' },
        profile: caller.profile,
        workouts: caller.workouts || [],
        templates: caller.templates || [],
        personalRecords: []
      });
    }
    if (path === '/api/ai/chat-history') return json(200, { success: true, history: caller?.chatHistory || [] });
    json(404, { error: 'Not found' });
  }
}

export const oldWorkout = (id: string, extra: any = {}, sets = 3): any => ({
  id,
  name: 'Chest & Back',
  startedAt: '2026-11-01T10:00:00.000Z',
  completedAt: '2026-11-01T11:00:00.000Z',
  durationSeconds: 3600,
  totalVolumeKg: 1500,
  totalSets: sets,
  musclesTrained: ['chest_mid'],
  exercises: [
    {
      id: `we_${id}`,
      exerciseId: 'barbell_bench_press',
      exerciseName: 'Barbell Bench Press',
      sets: Array.from({ length: sets }, (_, i) => ({ id: `s_${id}_${i}`, setNumber: i + 1, type: 'normal', weightKg: 100, reps: 5, completed: true }))
    }
  ],
  ...extra
});

/**
 * Some checks need a second stand-in that stays on the QA machine, out of git. It is used for
 * every transfer test when it is there; without it those checks report NOT TESTED.
 */
const PRIVATE_FILE = path.resolve('tickets/TI-1-private-old-server.ts');
const loaded = !process.env.QA_STRICT_ONLY && existsSync(PRIVATE_FILE) ? await import(/* @vite-ignore */ PRIVATE_FILE) : null;
export const TestOldServer: typeof OldServer = loaded?.extend(OldServer) ?? OldServer;
export const privateTransferTests: ((helpers: Record<string, any>) => void) | null = loaded?.transferTests ?? null;
/** More made-up sign-ins our own server must refuse */
export const privateTokens: (uid: string) => string[] = loaded?.privateTokens ?? (() => []);
export const NOT_TESTED = 'NOT TESTED: needs the private stand-in, which is not on this machine';

if (process.argv[1]?.endsWith('qa-old-server.ts')) {
  const [a = '4601', b = '4602'] = process.argv.slice(2);
  const member = { email: 'old.member@example.test', password: 'oldpass1', username: 'Old Member' };
  const other = { id: OLD_IDS.other, email: 'other@example.test', password: 'otherpass', workouts: [oldWorkout('w_other_private')] };
  const chatHistory = [{ id: 'm1', sender: 'user', timestamp: '2026-11-01T00:00:00Z', text: 'Old chat' }];
  const studio = new TestOldServer([other, { id: OLD_IDS.fourChars, ...member, workouts: [oldWorkout('w_studio'), oldWorkout('w_shared')], chatHistory }]);
  const render = new TestOldServer([other, { id: OLD_IDS.sixChars, ...member, workouts: [oldWorkout('w_render'), oldWorkout('w_shared')] }]);
  void Promise.all([studio.start(Number(a)), render.start(Number(b))]).then(() => console.log(`LEGACY_SERVER_URLS=aistudio=${studio.url},render=${render.url}`));
}
