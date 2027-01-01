// Builds small programs around the package, in a workspace of their own, which is there until the tests are done.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  copyPackages,
  workspaceOf,
} from '../../../tools/bloodjs/test/packages.mjs';

export const root = fileURLToPath(new URL('../../..', import.meta.url));
const caps =
  '[.Fs, .Net, .Process, .Env, .Stdio, .Tty, .Clock, .Random, .Scheduler]';

/**
 * A folder with the package `demo`, which has this source, the package `native`, which has `main`, and these packages of
 * ours with all that they use.
 */
export function workspace(source, uses, main) {
  const dir = mkdtempSync(join(tmpdir(), 'library-'));
  after(() => rmSync(dir, { recursive: true }));
  const { members, deps } = copyPackages(uses, dir, caps);
  const own = main ? ['demo', 'native'] : ['demo'];
  const files = {
    'workspace.blood': workspaceOf([...own, ...members]),
    'demo/package.blood': `Package { name: "demo", deps: [${deps}] }\n`,
    'demo/demo.blood': `namespace demo\n${source}`,
    ...(main && {
      'native/package.blood': `Package { name: "native", caps: ${caps}, deps: [Dep { name: "demo", caps: ${caps} }, ${deps}] }\n`,
      'native/main.blood': `namespace native\n${main}`,
    }),
  };
  for (const name of own) mkdirSync(join(dir, name));
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(dir, name), text);
  return dir;
}

/** Builds `demo` as fast JavaScript, in the folder `fast` of its workspace. */
export function buildFast(dir) {
  const compiler = execFileSync(
    join(root, 'tools/bloodjs/bloodjs'),
    ['--path'],
    { encoding: 'utf8' }
  ).trim();
  execFileSync(
    compiler,
    ['build', 'demo', '--emit', 'js', '--fast', '-o', 'fast'],
    {
      cwd: dir,
      env: { ...process.env, BLOOD_STD_STORE: join(dirname(compiler), 'std') },
      stdio: ['ignore', 'ignore', 'inherit'],
    }
  );
  return join(dir, 'fast');
}
