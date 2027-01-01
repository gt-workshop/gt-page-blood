// Builds a small program with `--fast` and without. The checked build says what the answers of the
// other should be.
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
import { fileURLToPath, pathToFileURL } from 'node:url';

const compiler = execFileSync(
  fileURLToPath(new URL('../bloodjs', import.meta.url)),
  ['--path'],
  { encoding: 'utf8' }
).trim();
const env = { ...process.env, BLOOD_STD_STORE: join(dirname(compiler), 'std') };
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-'));
after(() => rmSync(dir, { recursive: true }));

const packages = fileURLToPath(new URL('../../../packages', import.meta.url));

const folder = (name) => name.replaceAll('.', '/');

/** These packages and all packages of ours that they use. */
function withTheirs(names, all = new Set()) {
  for (const name of names) {
    if (all.has(name)) continue;
    all.add(name);
    const manifest = readFileSync(
      join(packages, folder(name), 'package.blood'),
      'utf8'
    );
    const deps = [
      ...manifest.matchAll(/Dep\s*\{[^}]*?name:\s*"([^"]+)"[^}]*/g),
    ];
    withTheirs(
      deps.filter(([dep]) => !dep.includes('source:')).map(([, dep]) => dep),
      all
    );
  }
  return all;
}

let count = 0;
/**
 * Both builds of the namespace `demo`, and the code and the types of the fast one. The code can use `js`, these packages
 * of ours, by name, and what they use. A few functions of Blood's own, such as those behind `urls.encode`, have no checked build:
 * then ask for the fast one alone.
 */
export async function build(source, uses = [], { onlyFast = false } = {}) {
  const cwd = join(dir, `p${count++}`);
  mkdirSync(join(cwd, 'demo'), { recursive: true });
  const deps = [...withTheirs(['js', ...uses])];
  for (const dep of deps)
    cpSync(join(packages, folder(dep)), join(cwd, folder(dep)), {
      recursive: true,
    });
  // Blood's own packages, such as `crypto`, have to be locked.
  cpSync(join(packages, '../package.lock'), join(cwd, 'package.lock'));
  const members = ['demo', ...deps].map((name) => `"${folder(name)}"`);
  writeFileSync(
    join(cwd, 'workspace.blood'),
    `Workspace { members: [${members.join(', ')}] }\n`
  );
  const wants = deps
    .map((name) => `Dep { name: "${name}", caps: [.Scheduler] }`)
    .join(', ');
  writeFileSync(
    join(cwd, 'demo/package.blood'),
    `Package { name: "demo", deps: [${wants}] }\n`
  );
  writeFileSync(join(cwd, 'demo/demo.blood'), `namespace demo\n${source}`);
  const run = async (out, ...flags) => {
    execFileSync(
      compiler,
      ['build', 'demo', '--emit', 'js', ...flags, '-o', out],
      { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] }
    );
    return import(pathToFileURL(join(cwd, out, 'demo.js')).href);
  };
  const checked = onlyFast ? undefined : await run('checked');
  const fast = await run('fast', '--fast');
  return {
    checked,
    fast,
    text: readFileSync(join(cwd, 'fast/demo.js'), 'utf8'),
    types: readFileSync(join(cwd, 'fast/demo.d.ts'), 'utf8'),
  };
}
