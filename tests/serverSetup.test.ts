import { spawnSync } from 'child_process';
import { createHash } from 'crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import committed from '../firebase-applet-config.json';
import { applyFirebaseTarget, firebaseTargetTag, resolveFirebaseTarget, resolveServerFirebaseTarget } from '../firebaseTarget';
import { exportFromLegacyServers, resolveExcludedHashes, resolveLegacyServers, verifyOnLegacyServers } from '../legacyServers';

const other = { projectId: 'demo-other', appId: 'a', apiKey: 'k', authDomain: 'd', firestoreDatabaseId: '(default)' };
const env = (e: Record<string, string>) => e as NodeJS.ProcessEnv;

describe('Firebase project switch', () => {
  it('uses the committed project unless APP_FIREBASE_CONFIG names another', () => {
    expect(resolveFirebaseTarget(env({}))).toMatchObject({ name: 'live', config: { projectId: committed.projectId } });
    expect(resolveFirebaseTarget(env({ APP_FIREBASE_CONFIG: JSON.stringify(other) }))).toEqual({ name: 'test', config: other });
    expect(resolveFirebaseTarget(env({ VITE_USE_FIREBASE_EMULATORS: 'true' })).name).toBe('emulator');
    expect(resolveFirebaseTarget(env({ FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' })).name).toBe('emulator');
  });

  it('stops on a bad, partial or contradicted setting', () => {
    expect(() => resolveFirebaseTarget(env({ APP_FIREBASE_CONFIG: '{nope' }))).toThrow(/APP_FIREBASE_CONFIG/);
    const { firestoreDatabaseId: _, ...partial } = other;
    expect(() => resolveFirebaseTarget(env({ APP_FIREBASE_CONFIG: JSON.stringify(partial) }))).toThrow(/firestoreDatabaseId/);
    expect(() =>
      resolveFirebaseTarget(env({ APP_FIREBASE_CONFIG: JSON.stringify(other), FIREBASE_PROJECT_ID: committed.projectId }))
    ).toThrow(/Delete FIREBASE_PROJECT_ID/);
  });

  it('a production server must be told its project', () => {
    expect(() => resolveServerFirebaseTarget(env({ NODE_ENV: 'production', APP_FIREBASE_CONFIG: '' }))).toThrow(/APP_FIREBASE_CONFIG is not set/);
    expect(resolveServerFirebaseTarget(env({ NODE_ENV: 'production', APP_FIREBASE_CONFIG: JSON.stringify(other) })).name).toBe('test');
    expect(resolveServerFirebaseTarget(env({})).name).toBe('live');
  });

  it('publishing rules needs a named project and database', () => {
    const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/deploy-rules.mjs', '--print', ...args], { encoding: 'utf8' });
    expect(run().status).toBe(1);
    expect(run('--project', 'demo-x').status).toBe(1);
    expect(run('--project', 'demo-x', '--database', '(default)').stdout).toContain('"demo-x", database "(default)"');
  });

  it.each([['missing', 1, 1], ['there', 0, 2]])('rules are only published once the database is confirmed (%s)', (_l, answer, calls) => {
    // A stand-in npx, alone on the PATH, writes down what it is asked and contacts nothing.
    const bin = mkdtempSync(path.join(tmpdir(), 'fake-npx-'));
    try {
      const log = path.join(bin, 'log');
      writeFileSync(path.join(bin, 'npx'), `#!/bin/sh\necho "$@" >> "${log}"\ncase "$2" in firestore:databases:get) exit ${answer};; esac\n`);
      chmodSync(path.join(bin, 'npx'), 0o755);
      const run = spawnSync(process.execPath, ['scripts/deploy-rules.mjs', '--project', 'demo-x', '--database', 'named'], { encoding: 'utf8', env: { PATH: bin } });
      const asked = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
      expect(asked).toHaveLength(calls);
      expect(asked[0]).toBe('firebase-tools firestore:databases:get named --project demo-x');
      if (calls === 2) expect(asked[1]).toMatch(/^firebase-tools deploy --only firestore:rules --project demo-x /);
      expect(run.status).toBe(answer);
      if (answer) expect(run.stderr).toMatch(/Nothing was published/);
    } finally {
      rmSync(bin, { recursive: true, force: true });
    }
  });

  it("replaces the page's project and can't be broken out of", () => {
    const nasty = { name: 'test' as const, config: { ...other, apiKey: "</script>$&$'" } };
    const page = `<head>${firebaseTargetTag(resolveFirebaseTarget(env({})))}</head>`;
    const out = applyFirebaseTarget(page, nasty);
    expect(out).not.toContain(committed.projectId);
    expect(out.match(/<\/script>/g)).toHaveLength(1);
    expect(JSON.parse(/<script[^>]*>(.*)<\/script>/.exec(out)![1])).toEqual(nasty);
    expect(() => applyFirebaseTarget('<head></head>', nasty)).toThrow();
  });
});

describe('old servers', () => {
  const open: Server[] = [];
  afterEach(() => open.splice(0).forEach(s => s.close()));

  async function standIn(name: string, opts: { exportEmail?: string; status?: number; chat?: number; accountId?: string | null } = {}) {
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', c => (body += c));
      req.on('end', () => {
        const json = (status: number, data: unknown) => res.writeHead(status).end(JSON.stringify(data));
        if (opts.status) return json(opts.status, {});
        if (req.url === '/api/auth/login') {
          const ok = JSON.parse(body).password === 'right';
          return json(ok ? 200 : 401, ok ? { token: 't', user: { id: opts.accountId === undefined ? 'usr_1767000000000_0a1b2c3d' : opts.accountId } } : {});
        }
        if (req.url === '/api/auth/google') return json(200, { token: 't', user: { id: 'g123' } });
        if (req.url === '/api/data/export') return json(200, { user: { email: opts.exportEmail ?? 'A@example.com' }, workouts: [{ id: name }] });
        if (req.url === '/api/ai/chat-history') return json(opts.chat ?? 200, { history: [{ id: 'm' }] });
        json(200, {});
      });
    });
    open.push(server);
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    return { name, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
  }

  it('are only used by default on the live project', () => {
    expect(resolveLegacyServers(env({}), 'live').map(s => s.name)).toEqual(['aistudio', 'render']);
    expect(resolveLegacyServers(env({}), 'test')).toEqual([]);
    expect(resolveLegacyServers(env({ LEGACY_SERVER_URLS: '' }), 'live')).toEqual([]);
    expect(resolveLegacyServers(env({ LEGACY_SERVER_URL: 'http://localhost:1/' }), 'live')).toEqual([{ name: 'aistudio', url: 'http://localhost:1' }]);
    expect(() => resolveLegacyServers(env({ LEGACY_SERVER_URLS: 'http://localhost:1' }), 'live')).toThrow(/LEGACY_SERVER_URLS/);
  });

  it('accept a password if any one accepts it, and never call silence a wrong password', async () => {
    const up = await standIn('up');
    const down = await standIn('down', { status: 503 });
    expect(await verifyOnLegacyServers([down, up], 'a@example.com', 'right')).toBe('valid');
    expect(await verifyOnLegacyServers([up], 'a@example.com', 'wrong')).toBe('invalid');
    expect(await verifyOnLegacyServers([up, down], 'a@example.com', 'wrong')).toBe('unavailable');
  });

  it.each([
    ['g123'], [null], [''], ['usr_'], ['usr_someone'], ['usr_a_example_com'], ['usr_1767000000000'],
    ['usr_1767000000000_'], ['usr_1767000000000_0a1b2c3dd'], ['usr_1767000000000_0A1B2C3D'], ['usr_1767000000000_ab_cd'],
    ['usr_176700000000_0a1b2c3d'], ['x_usr_1767000000000_0a1b2c3d'], ['usr_1767000000000_0a1b2c3d\n']
  ])('a password only brings over accounts made at email sign-up (id %j)', async accountId => {
    const server = await standIn('s', { accountId });
    expect(await verifyOnLegacyServers([server], 'a@example.com', 'right')).toBe('invalid');
    const byPassword = await exportFromLegacyServers([server], { kind: 'password', email: 'a@example.com', password: 'right' });
    expect(byPassword).toEqual([{ name: 's', status: 'not-found' }]);
    const byGoogle = await exportFromLegacyServers([server], { kind: 'google', uid: 'g123', email: 'a@example.com' });
    expect(byGoogle[0].status).toBe('found');
  });

  it.each([['usr_1757500000000_k3x9'], ['usr_1757900000000_z8q1mw'], ['usr_1767000000000_0a1b2c3d']])('a password brings over an email sign-up (id %s)', async accountId => {
    const server = await standIn('s', { accountId });
    expect(await verifyOnLegacyServers([server], 'a@example.com', 'right')).toBe('valid');
    expect((await exportFromLegacyServers([server], { kind: 'password', email: 'a@example.com', password: 'right' }))[0].status).toBe('found');
  });

  it('values on the excluded list are left out on both routes, and no old server is asked', async () => {
    const value = 'invented-for-this-test';
    const hash = createHash('sha256').update(value).digest('hex');
    let contacted = 0;
    const server = createServer((_req, res) => { contacted++; res.writeHead(401).end('{}'); });
    open.push(server);
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    const old = [{ name: 's', url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }];
    const excluded = resolveExcludedHashes(env({ LEGACY_EXCLUDED_HASHES: ` ${'0'.repeat(64)}, ${hash.toUpperCase()} ,` }), old);
    for (const password of [value, ` ${value} `]) {
      expect(await verifyOnLegacyServers(old, 'a@example.com', password, excluded)).toBe('invalid');
      expect(await exportFromLegacyServers(old, { kind: 'password', email: 'a@example.com', password }, excluded)).toEqual([{ name: 's', status: 'not-found' }]);
    }
    expect(contacted).toBe(0);
    await verifyOnLegacyServers(old, 'a@example.com', 'another', excluded);
    expect(contacted).toBe(1);
  });

  it('a production server with old servers needs the excluded list; a bad entry always stops it', () => {
    const old = [{ name: 's', url: 'http://localhost:1' }];
    const hash = 'a'.repeat(64);
    for (const e of [{}, { LEGACY_EXCLUDED_HASHES: '' }, { LEGACY_EXCLUDED_HASHES: ' , ' }]) {
      expect(() => resolveExcludedHashes(env({ NODE_ENV: 'production', ...e }), old)).toThrow(/LEGACY_EXCLUDED_HASHES is not set/);
    }
    expect(resolveExcludedHashes(env({ NODE_ENV: 'production', LEGACY_EXCLUDED_HASHES: hash }), old)).toEqual(new Set([hash]));
    expect(resolveExcludedHashes(env({ NODE_ENV: 'production' }), [])).toEqual(new Set());
    expect(resolveExcludedHashes(env({}), old)).toEqual(new Set());
    const bad = () => resolveExcludedHashes(env({ LEGACY_EXCLUDED_HASHES: `${hash},typed-by-mistake` }), old);
    expect(bad).toThrow(/entry 2/);
    expect(bad).not.toThrow(/typed-by-mistake/);
  });

  it('report each server separately and refuse data of another account', async () => {
    const servers = [
      await standIn('good'),
      await standIn('stranger', { exportEmail: 'owner@example.com' }),
      await standIn('down', { status: 500 }),
      await standIn('chatdown', { chat: 500 })
    ];
    const out = await exportFromLegacyServers(servers, { kind: 'password', email: 'a@example.com', password: 'right' });
    expect(out.map(s => [s.name, s.status, Boolean(s.archive)])).toEqual([
      ['good', 'found', true],
      ['stranger', 'unavailable', false],
      ['down', 'unavailable', false],
      ['chatdown', 'unavailable', false]
    ]);
    expect(out[0].chatHistory).toHaveLength(1);
  });
});
