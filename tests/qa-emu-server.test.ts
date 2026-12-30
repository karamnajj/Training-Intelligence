/** TI-1 the built server: Firebase project switch, R1, R11, R12, R21, F24, X2. Needs `npm run build` first. */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import http from 'http';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { getIdToken, signInAnonymously } from 'firebase/auth';
import { EMULATORS, PROJECT, RunningServer, WEB_CONFIG, closeAll, newMember, openApp, startServer, wipe, workout } from './qa-support';
import { privateTokens } from './qa-old-server';

const OTHER = { ...WEB_CONFIG, projectId: 'demo-other-project', authDomain: 'demo-other-project.firebaseapp.com' };
/** Clears the older variables: '' keeps .env from supplying them. */
const only = (config: any) => ({ APP_FIREBASE_CONFIG: typeof config === 'string' ? config : JSON.stringify(config), FIREBASE_PROJECT_ID: '', VITE_FIREBASE_PROJECT_ID: '', VITE_FIREBASE_FIRESTORE_DATABASE_ID: '' });
const readTag = (html: string) => JSON.parse(/<script[^>]*id="ti-firebase-target"[^>]*>([\s\S]*?)<\/script>/.exec(html)![1]);

describe.skipIf(!EMULATORS)('the built server', () => {
  let dir: string;
  const running: RunningServer[] = [];
  const up = async (env: Record<string, string> = {}, cwd = dir) => { const s = await startServer(env, cwd); running.push(s); return s; };

  beforeAll(() => { if (!existsSync('dist/server.cjs')) throw new Error('Run `npm run build` first'); });
  // Each test gets a copy of the release folder, so planted files and rewritten pages never touch the real one.
  beforeEach(async () => {
    await wipe();
    dir = mkdtempSync(path.join(tmpdir(), 'qa-app-'));
    cpSync('dist', path.join(dir, 'dist'), { recursive: true });
    cpSync('firebase-applet-config.json', path.join(dir, 'firebase-applet-config.json'));
    symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'));
  });
  afterEach(async () => {
    await closeAll();
    for (const s of running.splice(0)) await s.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  const token = async (guest = false) => {
    const app = await openApp();
    if (guest) return getIdToken((await signInAnonymously(app.auth)).user);
    const m = await newMember();
    await app.signInQuietly(m.email, m.password);
    return getIdToken(app.auth.currentUser!);
  };
  const post = (s: RunningServer, route: string, body: any, headers: Record<string, string> = {}) =>
    fetch(`${s.url}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

  describe('server and browser always use the same Firebase project', () => {
    it.each(['/', '/index.html', '/history/some/page'])('the page at %s names the project the server uses, whatever the build used', async route => {
      for (const config of [WEB_CONFIG, OTHER]) {
        const s = await up(only(config));
        const health: any = await (await fetch(`${s.url}/api/health`)).json();
        const res = await fetch(`${s.url}${route}`);
        const tag = readTag(await res.text());
        expect(health.firebase).toEqual({ target: 'emulator', projectId: config.projectId, firestoreDatabaseId: '(default)' });
        expect(tag.config).toMatchObject(config);
        expect(tag.name).toBe('emulator');
        expect(res.headers.get('cache-control')).toMatch(/no-cache/);
      }
    });
    it('either emulator switch moves both sides', async () => {
      for (const env of [{ VITE_USE_FIREBASE_EMULATORS: 'true', FIREBASE_AUTH_EMULATOR_HOST: '' }, { VITE_USE_FIREBASE_EMULATORS: '' }]) {
        const s = await up({ ...only(WEB_CONFIG), ...env });
        expect(((await (await fetch(`${s.url}/api/health`)).json()) as any).firebase.target).toBe('emulator');
        expect(readTag(await (await fetch(s.url)).text()).name).toBe('emulator');
      }
    });
    it('without an emulator a different project is "test", never "live"', async () => {
      const s = await up({ ...only(OTHER), VITE_USE_FIREBASE_EMULATORS: '', FIREBASE_AUTH_EMULATOR_HOST: '' });
      expect(((await (await fetch(`${s.url}/api/health`)).json()) as any).firebase).toMatchObject({ target: 'test', projectId: OTHER.projectId });
    });
    it('refuses to start in production when APP_FIREBASE_CONFIG is not set, and names it', async () => {
      for (const emulator of [{ VITE_USE_FIREBASE_EMULATORS: '', FIREBASE_AUTH_EMULATOR_HOST: '' }, {}]) {
        await expect(up({ ...only(''), ...emulator })).rejects.toThrow(/SERVER_EXITED[\s\S]*APP_FIREBASE_CONFIG/);
      }
    });
    it('given the committed project, server and page both say so', async () => {
      const committed = JSON.parse(readFileSync('firebase-applet-config.json', 'utf8'));
      const s = await up({ ...only(committed), VITE_USE_FIREBASE_EMULATORS: '', FIREBASE_AUTH_EMULATOR_HOST: '' });
      const health: any = await (await fetch(`${s.url}/api/health`)).json();
      expect(health.firebase).toEqual({ target: 'live', projectId: committed.projectId, firestoreDatabaseId: committed.firestoreDatabaseId });
      expect(readTag(await (await fetch(s.url)).text()).config).toMatchObject({ projectId: committed.projectId, firestoreDatabaseId: committed.firestoreDatabaseId });
    });
    it.each([['not JSON', '{nope'], ['an empty object', '{}'], ...Object.keys(WEB_CONFIG).map(k => [`no ${k}`, JSON.stringify({ ...WEB_CONFIG, [k]: undefined })])])('refuses to start with %s', async (_l, config) => {
      await expect(up(only(config))).rejects.toThrow(/SERVER_EXITED[\s\S]*APP_FIREBASE_CONFIG/);
    });
    it.each(['FIREBASE_PROJECT_ID', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_FIRESTORE_DATABASE_ID'])('refuses to start when an old %s disagrees, and names it', async name => {
      await expect(up({ ...only(WEB_CONFIG), [name]: 'something-else' })).rejects.toThrow(new RegExp(`SERVER_EXITED[\\s\\S]*${name}`));
    });
    it('refuses to start when the built page has no project tag', async () => {
      const page = path.join(dir, 'dist/index.html');
      writeFileSync(page, readFileSync(page, 'utf8').replace(/<script[^>]*id="ti-firebase-target"[\s\S]*?<\/script>/, ''));
      await expect(up()).rejects.toThrow(/SERVER_EXITED/);
    });
    it('a page left open from another project gets 401', async () => {
      const t = await token();
      expect((await post(await up(only(WEB_CONFIG)), '/api/ai/workout', {}, bearer(t))).status).toBe(200);
      expect((await post(await up(only(OTHER)), '/api/ai/workout', {}, bearer(t))).status).toBe(401);
    });
    it("the app's firebase.ts takes the project from the page, and stops if it is missing", async () => {
      const load = async (text: string | null) => {
        vi.resetModules();
        vi.doUnmock('../src/lib/firebase');
        const el = text === null ? null : { textContent: text, innerHTML: text };
        vi.stubGlobal('document', { getElementById: (id: string) => (id === 'ti-firebase-target' ? el : null), querySelector: (q: string) => (q.includes('ti-firebase-target') ? el : null) });
        return (await import('../src/lib/firebase')) as any;
      };
      try {
        await expect(load(null)).rejects.toThrow();
        await expect(load('{bad')).rejects.toThrow();
        await expect(load(JSON.stringify({ name: 'emulator', config: { projectId: 'x' } }))).rejects.toThrow();
        const m = await load(JSON.stringify({ name: 'emulator', config: OTHER }));
        expect(m.app.options.projectId).toBe(OTHER.projectId);
        expect(m.db._databaseId ?? m.db.toJSON().databaseId).toMatchObject({ projectId: OTHER.projectId, database: '(default)' });
        expect(m.firebaseTargetName).toBe('emulator');
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('R11 AI needs a real sign-in', () => {
    it.each(['/api/ai/chat', '/api/ai/workout'])('%s: 401 without one, whatever the headers say', async route => {
      const s = await up();
      const m = await newMember();
      const part = (o: any) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const now = Math.floor(Date.now() / 1000);
      const forged = `${part({ alg: 'none', typ: 'JWT' })}.${part({ aud: 'x', iss: 'https://securetoken.google.com/x', sub: m.uid, uid: m.uid, iat: now, exp: now + 3600 })}.`;
      for (const headers of [{}, { 'x-user-id': m.uid }, { 'x-user-id': m.uid, 'x-user-email': m.email }, bearer(m.uid), bearer('made-up-token'), ...privateTokens(m.uid).map(bearer), bearer(forged), { Authorization: 'Bearer ' }] as any[]) {
        const res = await post(s, route, { message: 'hi', userId: m.uid, context: {} }, headers);
        expect(res.status, JSON.stringify(headers)).toBe(401);
      }
    });
    it('the old account and data routes are gone', async () => {
      const s = await up();
      for (const r of ['/api/workouts', '/api/data/export', '/api/auth/me', '/api/auth/users', '/api/profile', '/api/templates', '/api/ai/chat-history']) {
        expect((await fetch(`${s.url}${r}`, { headers: { 'x-user-id': 'someone' } })).status, r).toBe(404);
      }
    });
  });

  describe('R12, R21, F24 AI coach (stand-in for Gemini)', () => {
    let prompts: string[];
    let gemini: http.Server;
    let reply: (() => string) | null;
    beforeEach(async () => {
      prompts = [];
      reply = () => 'Good work.';
      gemini = http.createServer(async (req, res) => {
        let raw = '';
        for await (const c of req) raw += c;
        prompts.push(raw);
        if (!reply) return; // hangs
        const body = { candidates: [{ content: { role: 'model', parts: [{ text: reply() }] }, finishReason: 'STOP' }] };
        const stream = (req.url || '').includes('stream');
        res.writeHead(200, { 'Content-Type': stream ? 'text/event-stream' : 'application/json' });
        res.end(stream ? `data: ${JSON.stringify(body)}\n\n` : JSON.stringify(body));
      });
      await new Promise<void>(r => gemini.listen(0, '127.0.0.1', () => r()));
    });
    afterEach(() => { gemini.closeAllConnections(); gemini.close(); });
    const withAI = () => up({ GEMINI_API_KEY: 'qa-not-a-key', GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${(gemini.address() as any).port}` });
    const history = (n: number) => Array.from({ length: n }, (_, i) => {
      const at = new Date(Date.now() - (i + 1) * 86_400_000).toISOString();
      return workout(`w_${i}`, { name: `QASESSION${i}X`, startedAt: at, completedAt: at });
    });
    const context = (n: number) => ({ username: 'Alice', profile: {}, workouts: history(n), totalWorkouts: n, personalRecords: [{ exerciseId: 'barbell_bench_press', exerciseName: 'QARECORDLIFT', maxWeightKg: 142.5, maxReps: 3, estimated1RMKg: 150, achievedAt: '2026-12-01T00:00:00Z', workoutId: 'w_1' }] });
    const mentioned = () => new Set(prompts[0].match(/QASESSION\d+X/g) || []).size;

    it('chat sees the 40 newest sessions and the records', async () => {
      const res = await post(await withAI(), '/api/ai/chat', { message: 'How am I doing?', conversationHistory: [], context: context(60) }, bearer(await token()));
      expect(res.status).toBe(200);
      expect(prompts.length).toBeGreaterThan(0);
      expect(mentioned()).toBe(40);
      expect(prompts[0]).toContain('QASESSION0X');
      expect(prompts[0]).toContain('QARECORDLIFT');
      expect(prompts[0]).toContain('142.5');
    });
    it('the workout generator sees up to 12 and the person\'s own workout names', async () => {
      reply = () => JSON.stringify({ name: 'Mega Hypertrophy Power Blast Protocol', targetFocus: 'x', durationMinutes: 45, rationale: 'r', warmupTip: 'w', exercises: [{ exerciseId: 'barbell_bench_press', exerciseName: 'Bench', sets: 3, repMin: 5, repMax: 8, restSeconds: 90, coachingNote: 'n' }] });
      const workouts = history(30).map(w => ({ ...w, name: 'Monster Chest' }));
      const plan: any = await (await post(await withAI(), '/api/ai/workout', { focus: 'Chest', context: { ...context(0), workouts, totalWorkouts: 30 } }, bearer(await token()))).json();
      expect((prompts[0].match(/\d{4}-\d{2}-\d{2} Monster Chest/g) || []).length).toBe(12);
      expect(plan.name).toBe('Monster Chest');
    });
    it('an AI that never answers ends in an error within its limit, not a hang', async () => {
      reply = null;
      const s = await withAI();
      const t = await token();
      const start = Date.now();
      const [chat, plan] = await Promise.all([post(s, '/api/ai/chat', { message: 'hi', context: {} }, bearer(t)), post(s, '/api/ai/workout', { context: {} }, bearer(t))]);
      expect(Date.now() - start).toBeLessThan(75_000);
      expect(chat.headers.get('content-type')).toMatch(/json/);
      expect(plan.status).toBe(200); // built-in plan
      expect(((await plan.json()) as any).exercises.length).toBeGreaterThan(0);
    }, 100_000);
  });

  it('F24 no Gemini key: a short split name stays, a long one becomes the person\'s own or a short one', async () => {
    const s = await up();
    const t = await token();
    const ask = async (focus: string, workouts: any[]) => (await (await post(s, '/api/ai/workout', { focus, context: { workouts } }, bearer(t))).json()) as any;
    const LONG = 'Heavy Chest Hypertrophy Power Session';
    const fresh = await ask(LONG, []);
    expect(fresh.exercises.length).toBeGreaterThan(0);
    expect(fresh.name.split(/\s+/).length).toBeLessThanOrEqual(3);
    const own = fresh.exercises.map((e: any, i: number) => ({ id: `we_${i}`, exerciseId: e.exerciseId, exerciseName: e.exerciseName, sets: [{ id: 's', weightKg: 50, reps: 8, completed: true }] }));
    const history = [workout('w_1', { name: 'Monster Day', exercises: own }), workout('w_2', { name: 'Monster Day', exercises: own })];
    expect((await ask(LONG, history)).name).toBe('Monster Day');
    expect((await ask('Chest', [])).name).toBe('Chest');
    expect((await ask('Chest', history)).name).toBe('Chest'); // main's naming, kept by the coordinator
  });
  it('odd input does not break the AI routes', async () => {
    const s = await up();
    const t = await token();
    for (const body of [{}, { context: null }, { context: { workouts: 'x' } }, { context: { workouts: [null, {}, { id: 'x', exercises: null }], personalRecords: [null] } }]) {
      expect((await post(s, '/api/ai/workout', body, bearer(t))).status).toBe(200);
    }
  });
  it('R21 limits: a member gets 12 a minute, a guest 5, and one person\'s limit is not another\'s', async () => {
    const s = await up();
    const burst = async (t: string, n: number) => { const codes: number[] = []; for (let i = 0; i < n; i++) codes.push((await post(s, '/api/ai/workout', { context: {} }, bearer(t))).status); return codes; };
    expect(await burst(await token(), 13)).toEqual([...Array(12).fill(200), 429]);
    expect(await burst(await token(true), 6)).toEqual([...Array(5).fill(200), 429]);
    expect(await burst(await token(), 1)).toEqual([200]);
  });

  it('X2 never serves data or server code, however the address is written', async () => {
    const SECRET = 'QA-SECRET-DATA';
    for (const p of ['data', 'dist/data']) { mkdirSync(path.join(dir, p), { recursive: true }); writeFileSync(path.join(dir, p, 'database.json'), SECRET); }
    writeFileSync(path.join(dir, 'dist/server.cjs.map'), SECRET);
    const s = await up();
    const raw = (p: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      const u = new URL(s.url);
      http.get({ host: u.hostname, port: u.port, path: p }, r => { let b = ''; r.on('data', d => (b += d)); r.on('end', () => resolve({ status: r.statusCode!, body: b })); }).on('error', reject);
    });
    for (const p of ['/data/database.json', '/data', '/data/', '/DATA/database.json', '/%64ata/database.json', '/data%2Fdatabase.json', '//data/database.json', '/./data/database.json', '/assets/../data/database.json', '/assets/%2e%2e/data/database.json', '/../data/database.json', '/%2e%2e/data/database.json', '/data\\database.json', '/data%5Cdatabase.json', '/%2564ata/database.json',
      '/server.cjs', '/SERVER.CJS', '/server%2Ecjs', '/%73erver.cjs', '/server.cjs.map', '//server.cjs', '/server.cjs/', '/.env', '/server.ts', '/%', '/data/%00']) {
      const { status, body } = await raw(p);
      expect(body, p).not.toContain(SECRET);
      expect(body, p).not.toMatch(/require\("express"\)|GEMINI_API_KEY/);
      expect([400, 403, 404].includes(status) || (status < 400 && (status >= 300 || body.includes('<div id="root">'))), `${p} gave ${status}`).toBe(true);
    }
  });

  it('R1 the server keeps no user file, and a restart changes nothing', async () => {
    const files = () => (readdirSync(dir, { recursive: true }) as string[]).filter(f => !f.startsWith('node_modules')).sort();
    const before = files();
    const s = await up();
    const t = await token();
    await post(s, '/api/ai/workout', { context: { workouts: [workout('w_1')] } }, bearer(t));
    await post(s, '/api/legacy/verify', { email: 'a@example.test', password: 'secret123' });
    await s.stop();
    const again = await up();
    expect((await post(again, '/api/ai/workout', { context: {} }, bearer(t))).status).toBe(200); // still signed in
    expect(files()).toEqual(before);
    expect(PROJECT).toMatch(/^demo-/);
  });
});
