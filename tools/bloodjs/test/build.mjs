// Builds a small program with `--fast` and without. The checked build says what the answers of the
// other should be.
import { execFileSync } from 'node:child_process';
import {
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
import { copyPackages, folder, workspaceOf } from './packages.mjs';

const compiler = execFileSync(
  fileURLToPath(new URL('../bloodjs', import.meta.url)),
  ['--path'],
  { encoding: 'utf8' }
).trim();
const env = { ...process.env, BLOOD_STD_STORE: join(dirname(compiler), 'std') };
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-'));
after(() => rmSync(dir, { recursive: true }));

let count = 0;
/**
 * Both builds of the namespace `demo`, and the code and the types of the fast one. The code can use `js`, these packages
 * of ours, by name, and what they use. A few functions of Blood's own, such as `std.url.encode_component`, have no checked
 * build: then ask for the fast one alone.
 *
 * `more` holds other namespaces of the same package, `{ 'demo.parts': 'pub fn ..' }`, and `entry` is what to build: all
 * of `demo`, or one of its functions. `folder` has the files of the fast build, and `said` is what the compiler said.
 */
export async function build(
  source,
  uses = [],
  { onlyFast = false, more = {}, entry = 'demo' } = {}
) {
  const cwd = join(dir, `p${count++}`);
  mkdirSync(join(cwd, 'demo'), { recursive: true });
  const { members, deps } = copyPackages(['js', ...uses], cwd, '[.Scheduler]');
  writeFileSync(
    join(cwd, 'workspace.blood'),
    workspaceOf(['demo', ...members])
  );
  writeFileSync(
    join(cwd, 'demo/package.blood'),
    `Package { name: "demo", deps: [${deps}] }\n`
  );
  for (const [name, code] of Object.entries({ demo: source, ...more })) {
    const file = join(cwd, folder(name), `${name.split('.').at(-1)}.blood`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `namespace ${name}\n${code}`);
  }
  let said;
  const run = async (out, ...flags) => {
    said = execFileSync(
      compiler,
      ['build', entry, '--emit', 'js', ...flags, '-o', out],
      { cwd, env, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }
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
    folder: join(cwd, 'fast'),
    said,
  };
}
