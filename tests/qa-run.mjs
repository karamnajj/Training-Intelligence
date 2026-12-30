// Runs the QA emulator tests on free ports with a throwaway emulator config.
//   node tests/qa-run.mjs                     all tests/qa-emu-*.test.ts
//   node tests/qa-run.mjs tests/qa-emu-rules  only matching files
// Build first (npm run build): the server tests run dist/server.cjs, the file that ships.
import { spawn } from 'child_process';
import { mkdtempSync, writeFileSync, copyFileSync, rmSync } from 'fs';
import { createServer } from 'net';
import { tmpdir } from 'os';
import path from 'path';

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const root = process.cwd();
const dir = mkdtempSync(path.join(tmpdir(), 'qa-emulators-'));
const [auth, firestore, hub, logging, websocketPort] = await Promise.all(Array.from({ length: 5 }, freePort));
copyFileSync(path.join(root, 'firestore.rules'), path.join(dir, 'firestore.rules'));
const host = '127.0.0.1';
writeFileSync(
  path.join(dir, 'firebase.json'),
  JSON.stringify({
    firestore: { rules: 'firestore.rules' },
    emulators: {
      ui: { enabled: false },
      auth: { host, port: auth },
      firestore: { host, port: firestore, websocketPort },
      hub: { host, port: hub },
      logging: { host, port: logging }
    }
  })
);

const files = process.argv.slice(2);
const wanted = (files.length ? files : ['tests/qa-emu-']).map(f => JSON.stringify(f)).join(' ');
const vitest = `cd ${JSON.stringify(root)} && QA_EMULATORS=1 npx vitest run --no-file-parallelism ${wanted}`;
const child = spawn(path.join(root, 'node_modules/.bin/firebase'), ['emulators:exec', '--only', 'auth,firestore', '--project', 'demo-training-intel-qa', vitest], {
  cwd: dir,
  stdio: 'inherit',
  env: { ...process.env, CI: '1' }
});
child.on('exit', code => {
  rmSync(dir, { recursive: true, force: true });
  process.exit(code ?? 1);
});
