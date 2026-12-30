/** TI-1 checks on the code itself: X1, X2, the parts of main that must stay out, and release settings. */
import { describe, it, expect } from 'vitest';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
const tracked = [...new Set(git('ls-files', '-z'))];
const untracked = git('ls-files', '-z', '--others', '--exclude-standard');
const read = (f: string) => readFileSync(f, 'utf8');
const source = [...tracked, ...untracked].filter(f => /^(src\/.*|server|firebaseTarget|vite\.config)\.?.*\.(ts|tsx)$/.test(f) && existsSync(f));
const uses = (re: RegExp, files = source) => files.filter(f => re.test(read(f)));

describe('X1, X2 repository', () => {
  it('has no conflict markers', () => {
    const text = [...tracked, ...untracked].filter(f => existsSync(f) && !/\.(png|jpe?g|ico|jar|webp|woff2?|gif|lockb)$/i.test(f) && !f.startsWith('tests/qa-') && !f.startsWith('tickets/'));
    expect(text.filter(f => /^(<{7} |>{7} |={7}$)/m.test(read(f)))).toEqual([]);
  });
  it('tracks no user data, server bundle, secrets or builds', () => {
    expect(tracked.filter(f => /(^|\/)(data\/|server\.cjs|\.env$|\.env\.(?!example)|database\.json|serviceAccount|service-account)|^dist\//i.test(f))).toEqual([]);
  });
  it('ignores the places such files would appear', () => {
    for (const f of ['data/database.json', 'data/move-reports/x.json', '.env', 'dist/server.cjs', 'android/app/src/main/assets/public/data/database.json', 'android/app/src/main/assets/public/server.cjs', 'ios/App/App/public/data/database.json', 'ios/App/App/public/server.cjs']) {
      expect(() => execFileSync('git', ['check-ignore', '-q', '--no-index', f]), f).not.toThrow();
    }
  });
});

describe('C2, C6, C7, C11, C14: what must not come back from main', () => {
  it('no server data routes, polling, copies on the side or stored records', () => {
    expect(uses(/\/api\/workouts|mergeWorkoutLists|syncWorkoutsBiDirectional|BroadcastChannel/)).toEqual([]);
    expect(uses(/\w+(To|From)Firestore\(/)).toEqual([]);
    expect(uses(/writeFileSync|database\.json|userAccounts/, ['server.ts'])).toEqual([]);
  });
  it('the server trusts no user id or email header', () => {
    expect(uses(/x-user-id|x-user-email/i)).toEqual([]);
  });
  it("the old app's identity keys are only read", () => {
    // storageVault.saveUser still writes them; it is main's and must stay uncalled, like its workout functions.
    expect(uses(/setItem\(\s*['"`]training_intel_user_(id|email)/).filter(f => f !== 'src/lib/storageVault.ts')).toEqual([]);
    const called = new Set(source.flatMap(f => [...read(f).matchAll(/storageVault\.(\w+)\(/g)].map(m => m[1])));
    expect([...called].filter(fn => !['createArchive', 'downloadArchive', 'parseArchive'].includes(fn))).toEqual([]);
  });
  it('the exercise picker does not read workouts saved on the device', () => {
    expect(uses(/localStorage|localWorkouts/, ['src/components/workout/ExerciseSelectorModal.tsx'])).toEqual([]);
  });
});

describe('one Firebase project switch', () => {
  it('the app takes its project only from the page', () => {
    expect(uses(/firebase-applet-config|VITE_FIREBASE_/, source.filter(f => f.startsWith('src/')))).toEqual([]);
  });
  it('render.yaml: its own branch, no automatic deploys, no old project variables', () => {
    const y = read('render.yaml');
    expect(y).toMatch(/branch:\s*team\/release/);
    expect(y).toMatch(/autoDeploy:\s*(false|no)|autoDeployTrigger:\s*["']?off/);
    expect(y).not.toMatch(/FIREBASE_PROJECT_ID|VITE_FIREBASE_/);
    expect(read('.env.example')).not.toMatch(/^\s*(FIREBASE_PROJECT_ID|VITE_FIREBASE_\w+)=\S/m);
  });
  describe('deploying rules', () => {
    // Always with --print and without a PATH, so nothing can be published from here
    const run = (...args: string[]) => {
      const r = spawnSync(process.execPath, ['scripts/deploy-rules.mjs', '--print', ...args], { encoding: 'utf8', env: { PATH: '' } });
      return { code: r.status, out: r.stdout, err: r.stderr };
    };
    it('npm run deploy:rules is that script, with no target filled in', () => {
      expect(JSON.parse(read('package.json')).scripts['deploy:rules']).toBe('node scripts/deploy-rules.mjs');
    });
    it.each([
      ['neither', []],
      ['only the project', ['--project', 'demo-x']],
      ['only the database', ['--database', '(default)']],
      ['a blank project', ['--project', ' ', '--database', '(default)']],
      ['a blank database', ['--project', 'demo-x', '--database', '']]
    ])('refuses with %s', (_l, args) => {
      const r = run(...args);
      expect(r.code).toBe(1);
      expect(r.out).toBe('');
      expect(r.err).toMatch(/--project.*--database/);
    });
    it('--print names the target it was given and stops there', () => {
      const r = run('--project', 'demo-x', '--database', '(default)');
      expect(r).toMatchObject({ code: 0, err: '' });
      expect(r.out.trim().split('\n')).toEqual([expect.stringMatching(/"demo-x".*"\(default\)"/)]);
    });
  });
  it('no "Test site" strip (coordinator decision 1)', () => {
    expect(uses(/Test site/i)).toEqual([]);
  });
});
