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

let count = 0;
/**
 * Both builds of the namespace `demo`, and the code and the types of the fast one. The code can use `js` and these
 * packages of ours, by name.
 */
export async function build(source, uses = []) {
  const cwd = join(dir, `p${count++}`);
  mkdirSync(join(cwd, 'demo'), { recursive: true });
  const deps = ['js', ...uses];
  const folder = (name) => name.replaceAll('.', '/');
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
  const [checked, fast] = [await run('checked'), await run('fast', '--fast')];
  return {
    checked,
    fast,
    text: readFileSync(join(cwd, 'fast/demo.js'), 'utf8'),
    types: readFileSync(join(cwd, 'fast/demo.d.ts'), 'utf8'),
  };
}
