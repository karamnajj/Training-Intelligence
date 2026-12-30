/** TI-1 which old accounts a password can move, and that Google sign-in moves them all. No emulators needed. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'crypto';
import { exportFromLegacyServers, resolveExcludedHashes, verifyOnLegacyServers } from '../legacyServers';
import { OLD_IDS, REFUSED_IDS, TestOldServer, oldWorkout, type OldServer } from './qa-old-server';

const EMAIL = 'gina@example.test';
const PASSWORD = 'oldpass1';
let old: OldServer;
const servers = () => [{ name: 'aistudio', url: old.url }];
const hold = (id: string, password = PASSWORD) => {
  old.accounts = [{ id, email: EMAIL, password, workouts: [oldWorkout('w_gina')] }];
};
const byPassword = async (password = PASSWORD, excluded?: Set<string>) => {
  const [source] = await exportFromLegacyServers(servers(), { kind: 'password', email: EMAIL, password }, excluded);
  return { verify: await verifyOnLegacyServers(servers(), EMAIL, password, excluded), status: source.status, ids: (source.archive?.workouts || []).map((w: any) => w.id) };
};
const byGoogle = async () => {
  const [source] = await exportFromLegacyServers(servers(), { kind: 'google', uid: 'a-new-google-uid', email: EMAIL });
  return (source.archive?.workouts || []).map((w: any) => w.id);
};
const MOVED = { verify: 'valid', status: 'found', ids: ['w_gina'] };
const REFUSED = { verify: 'invalid', status: 'not-found', ids: [] };

beforeEach(async () => { old = await new TestOldServer([]).start(); });
afterEach(() => old.stop());

describe('M1, M7 which accounts a password moves', () => {
  it.each(Object.entries(OLD_IDS))('sign-up id, %s: moves', async (_l, id) => {
    hold(id);
    expect(await byPassword()).toEqual(MOVED);
    expect(await byPassword('wrongpass')).toEqual(REFUSED);
  });
  it.each([
    ...Object.entries(REFUSED_IDS),
    ['no random part', 'usr_1789000000000_'],
    ['nine characters', 'usr_1789000000000_abcdefghi'],
    ['twelve digits', 'usr_178900000000_k3z9'],
    ['capitals', 'usr_1789000000000_K3Z9'],
    ['something after it', 'usr_1789000000000_k3z9_x'],
    ['something before it', 'x_usr_1789000000000_k3z9'],
    ['a line break after it', 'usr_1789000000000_k3z9\n']
  ])('%s: refused', async (_l, id) => {
    hold(id);
    expect(await byPassword()).toEqual(REFUSED);
  });
  it.each([...Object.entries(OLD_IDS), ...Object.entries(REFUSED_IDS)])('Google sign-in moves everything: %s', async (_l, id) => {
    hold(id);
    expect(await byGoogle()).toEqual(['w_gina']);
  });
});

describe('LEGACY_EXCLUDED_HASHES', () => {
  const VALUE = 'an-invented-value';
  const hash = (v: string) => createHash('sha256').update(v).digest('hex');
  const env = (v?: string) => ({ NODE_ENV: 'production', ...(v === undefined ? {} : { LEGACY_EXCLUDED_HASHES: v }) }) as NodeJS.ProcessEnv;
  const listed = () => resolveExcludedHashes(env(`${hash('another-one')}, ${hash(VALUE)}`), servers());

  it.each([VALUE, ` ${VALUE} `])('a listed value ("%s") brings nothing and is never sent on; Google sign-in still works', async typed => {
    hold(OLD_IDS.current, VALUE);
    expect(await byPassword(typed, listed())).toEqual(REFUSED);
    expect(old.count('/api/auth/login')).toBe(0);
    expect(await byGoogle()).toEqual(['w_gina']);
  });
  it('other passwords are not affected', async () => {
    hold(OLD_IDS.current);
    expect(await byPassword(PASSWORD, listed())).toEqual(MOVED);
  });
  it('is required in production when there are old servers, and only then', () => {
    expect(() => resolveExcludedHashes(env(), servers())).toThrow(/LEGACY_EXCLUDED_HASHES/);
    expect(() => resolveExcludedHashes(env(''), servers())).toThrow(/LEGACY_EXCLUDED_HASHES/);
    expect(resolveExcludedHashes(env(), []).size).toBe(0);
  });
  it('a bad entry stops the start without being repeated in the message', () => {
    const message = (() => { try { resolveExcludedHashes(env(`${hash(VALUE)},typed-by-mistake`), servers()); return ''; } catch (e) { return (e as Error).message; } })();
    expect(message).toMatch(/LEGACY_EXCLUDED_HASHES/);
    expect(message).not.toContain('typed-by-mistake');
  });
});
