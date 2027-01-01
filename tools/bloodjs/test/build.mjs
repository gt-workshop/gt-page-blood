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
import { build as make } from '../kept.mjs';
import { copyPackages, folder, workspaceOf } from './packages.mjs';

const compiler = execFileSync(
  fileURLToPath(new URL('../bloodjs', import.meta.url)),
  ['--path'],
  { encoding: 'utf8' }
).trim();
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-'));
after(() => rmSync(dir, { recursive: true }));

let count = 0;
/**
 * Both builds of the namespace `demo`, and the code and the types of the fast one. The code can use `js`, these packages
 * of ours, by name, and what they use. A few functions of Blood's own, such as `std.url.encode_component`, have no checked
 * build: then ask for the fast one alone.
 *
 * `more` holds other namespaces of the same package, `{ 'demo.parts': 'pub fn ..' }`, and `packages` others with names
 * below it, `{ 'demo.native': { code: 'pub fn ..', isUsed: false } }`. `entry` is what to build: all of `demo`, or one of
 * its functions. `folder` has the files of the fast build, and `said` is what the compiler said.
 */
export async function build(
  source,
  uses = [],
  { onlyFast = false, more = {}, packages = {}, entry = 'demo' } = {}
) {
  const cwd = join(dir, `p${count++}`);
  const { members, deps } = copyPackages(['js', ...uses], cwd, '[.Scheduler]');
  const put = (path, text) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
  };
  const putCode = (name, code) =>
    put(
      `${folder(name)}/${name.split('.').at(-1)}.blood`,
      `namespace ${name}\n${code}`
    );
  put(
    'workspace.blood',
    workspaceOf(['demo', ...members, ...Object.keys(packages)])
  );
  const own = [deps];
  for (const [name, { code, isUsed }] of Object.entries(packages)) {
    if (isUsed) own.push(`Dep { name: "${name}" }`);
    put(`${folder(name)}/package.blood`, `Package { name: "${name}" }\n`);
    putCode(name, code);
  }
  put(
    'demo/package.blood',
    `Package { name: "demo", deps: [${own.join(', ')}] }\n`
  );
  for (const [name, code] of Object.entries({ demo: source, ...more }))
    putCode(name, code);
  let said;
  const run = async (out, ...flags) => {
    const args = ['build', entry, '--emit', 'js', ...flags, '-o', out];
    said = make(compiler, args, { cwd });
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
