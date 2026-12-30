// Publishes firestore.rules to one named database. Rules take effect for real users at once,
// so the project and database are always typed out: there is no default.
//   npm run deploy:rules -- --project my-project --database "(default)" [--print]
import { spawnSync } from 'child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { parseArgs } from 'util';

const { values } = parseArgs({
  options: { project: { type: 'string' }, database: { type: 'string' }, print: { type: 'boolean' } }
});
if (!values.project?.trim() || !values.database?.trim()) {
  console.error('Name both: npm run deploy:rules -- --project <project id> --database <database id, e.g. "(default)">');
  process.exit(1);
}

console.log(`Publishing firestore.rules to project "${values.project}", database "${values.database}".`);
if (values.print) process.exit(0); // --print: show the target without publishing

// A mistyped name must stop here, before anything is published.
const check = spawnSync('npx', ['firebase-tools', 'firestore:databases:get', values.database, '--project', values.project], { stdio: 'inherit' });
if (check.status !== 0) {
  console.error(`Couldn't confirm that database "${values.database}" exists in project "${values.project}". Nothing was published.`);
  process.exit(1);
}

const dir = mkdtempSync(path.join(tmpdir(), 'deploy-rules-'));
try {
  copyFileSync('firestore.rules', path.join(dir, 'firestore.rules'));
  const config = path.join(dir, 'firebase.json');
  writeFileSync(config, JSON.stringify({ firestore: [{ database: values.database, rules: 'firestore.rules' }] }));
  const run = spawnSync(
    'npx',
    ['firebase-tools', 'deploy', '--only', 'firestore:rules', '--project', values.project, '--config', config],
    { stdio: 'inherit' }
  );
  process.exitCode = run.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
