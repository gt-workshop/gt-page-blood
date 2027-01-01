// Builds small programs around the package, in a workspace of their own, which is there until the tests are done.
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../..', import.meta.url));
/** The package with everything that it uses. */
export const library = [
  ...['chars', 'doc', 'host', 'json', 'library', 'segments', 'texts', 'urls'],
];
const folder = (name) => name.replaceAll('.', '/');

/** A package with everything that it uses, as its files say. */
export function withDeps(name, found = new Set()) {
  if (found.has(name)) return [...found];
  found.add(name);
  const file = join(root, 'packages', folder(name), 'package.blood');
  const deps = readFileSync(file, 'utf8').matchAll(/Dep \{([^}]*)\}/g);
  for (const [, dep] of deps)
    if (!dep.includes('source:')) withDeps(dep.match(/name: "(.+?)"/)[1], found);
  return [...found];
}
const caps =
  '[.Fs, .Net, .Process, .Env, .Stdio, .Tty, .Clock, .Random, .Scheduler]';

/**
 * A folder with the package `demo`, which has this source, the package `native`, which has `main`, and the packages of
 * ours that they use.
 */
export function workspace(source, uses, main) {
  const dir = mkdtempSync(join(tmpdir(), 'library-'));
  after(() => rmSync(dir, { recursive: true }));
  for (const name of uses)
    cpSync(join(root, 'packages', folder(name)), join(dir, folder(name)), {
      recursive: true,
    });
  const own = main ? ['demo', 'native'] : ['demo'];
  const members = [...own, ...uses].map((name) => `"${folder(name)}"`);
  const deps = uses.map((name) => `Dep { name: "${name}", caps: ${caps} }`);
  const files = {
    'workspace.blood': `Workspace { members: [${members.join(', ')}] }\n`,
    'demo/package.blood': `Package { name: "demo", deps: [${deps.join(', ')}] }\n`,
    'demo/demo.blood': `namespace demo\n${source}`,
    ...(main && {
      'native/package.blood': `Package { name: "native", caps: ${caps}, deps: [Dep { name: "demo", caps: ${caps} }, ${deps.join(', ')}] }\n`,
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
