// What `bloodjs build` keeps, and how builds that run at the same time get along.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const kept = fileURLToPath(new URL('../kept.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-kept-'));
after(() => rmSync(dir, { recursive: true, force: true }));

// Stands for the compiler: it says when it starts and ends, and writes what it was asked for.
const log = join(dir, 'log');
const compiler = join(dir, 'compiler.mjs');
writeFileSync(
  compiler,
  `#!${process.execPath}
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const name = args[args.indexOf('--named') + 1];
appendFileSync(${JSON.stringify(log)}, \`start \${name}\\n\`);
await new Promise((done) => setTimeout(done, 300));
appendFileSync(${JSON.stringify(log)}, \`end \${name}\\n\`);
if (name === 'refused') { console.log('no such thing'); process.exit(3); }
const out = args[args.indexOf('-o') + 1];
mkdirSync(out, { recursive: true });
writeFileSync(out + '/made.js', name);
console.log('ok: built ' + name + ' -> ' + out);
`
);
chmodSync(compiler, 0o755);

const workspace = join(dir, 'workspace');
mkdirSync(join(workspace, 'demo'), { recursive: true });
writeFileSync(join(workspace, 'workspace.blood'), '');
writeFileSync(
  join(workspace, 'demo/package.blood'),
  'Package { name: "demo" }'
);

let count = 0;
async function build(name) {
  const out = join(dir, `out-${++count}`);
  const args = ['build', 'demo', '--named', name, '-o', out];
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [kept, compiler, ...args],
    { cwd: workspace, env: { ...process.env, GT_PAGE_CACHE: join(dir, 'c') } }
  );
  assert.equal(stdout, `ok: built ${name} -> ${out}\n`);
  return readFileSync(join(out, 'made.js'), 'utf8');
}
const steps = () => readFileSync(log, 'utf8').trim().split('\n');

test('builds that are equal run once, and only a few run at the same time', async () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'a', 'a', 'b'];
  assert.deepEqual(await Promise.all(names.map(build)), names);
  const all = steps();
  assert.deepEqual(
    all.filter((step) => step.startsWith('start')).sort(),
    ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => `start ${name}`)
  );
  let running = 0;
  let most = 0;
  for (const step of all)
    most = Math.max(most, (running += step.startsWith('start') ? 1 : -1));
  assert.ok(most <= 4, `${most} at once`);
  assert.equal(await build('a'), 'a');
  assert.equal(steps().length, all.length, 'it was built again');
});

test('a build that fails is over for those who wait for it too, and a lock whose process has gone holds nobody up', async () => {
  const before = steps().length;
  const both = await Promise.allSettled([build('refused'), build('refused')]);
  for (const { reason } of both) {
    assert.equal(reason.code, 3);
    assert.equal(reason.stdout, 'no such thing\n');
  }
  assert.equal(steps().length, before + 4, 'each says what is wrong itself');
  for (let i = 0; i < 4; i++)
    writeFileSync(join(dir, 'c/built', `turn-${i}.lock`), '2147483646');
  assert.equal(await build('g'), 'g');
});
