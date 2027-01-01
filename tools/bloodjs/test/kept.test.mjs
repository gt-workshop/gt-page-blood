// What `bloodjs build` keeps, and how builds that run at the same time get along.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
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

// Stands for the compiler: it says when it starts and ends, and writes what it was asked for. It never manages to trim.
const log = join(dir, 'log');
const trims = join(dir, 'trims');
const fetched = join(dir, 'fetched');
const compiler = join(dir, 'compiler.mjs');
writeFileSync(
  compiler,
  `#!${process.execPath}
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === 'cache') {
  appendFileSync(${JSON.stringify(trims)}, \`\${args.join(' ')} in \${process.env.BLOOD_CACHE_DIR}\\n\`);
  process.exit(1);
}
const name = args[args.indexOf('--named') + 1];
appendFileSync(${JSON.stringify(log)}, \`start \${name}\\n\`);
await new Promise((done) => setTimeout(done, 300));
appendFileSync(${JSON.stringify(log)}, \`end \${name}\\n\`);
if (name === 'new' && !existsSync(${JSON.stringify(fetched)}) || name === 'hopeless') {
  console.error('error: package.lock: abi: missing or invalid package provenance receipt for abi; run blood pkg fetch');
  process.exit(1);
}
if (name === 'refused') { console.log('no such thing'); console.error('as this'); process.exit(3); }
const out = args[args.indexOf('-o') + 1];
mkdirSync(out, { recursive: true });
const { BLOOD_CACHE_DIR, BLOOD_PKG_CACHE } = process.env;
writeFileSync(out + '/made.js', name === 'places' ? BLOOD_CACHE_DIR + ' ' + BLOOD_PKG_CACHE : name);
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
async function build(name, env = process.env) {
  const out = join(dir, `out-${++count}`);
  const args = ['build', 'demo', '--named', name, '-o', out];
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [kept, compiler, ...args],
    { cwd: workspace, env: { ...env, GT_PAGE_CACHE: join(dir, 'c') } }
  );
  assert.equal(stdout, `ok: built ${name} -> ${out}\n`);
  return readFileSync(join(out, 'made.js'), 'utf8');
}
const steps = () => readFileSync(log, 'utf8').trim().split('\n');

test('builds that are equal run once, and only a few run at the same time', async () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'a', 'a', 'b'];
  assert.deepEqual(await Promise.all(names.map((name) => build(name))), names);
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
    assert.equal(reason.stderr, 'as this\n');
  }
  assert.equal(steps().length, before + 4, 'each says what is wrong itself');
  for (let i = 0; i < 4; i++)
    writeFileSync(join(dir, 'c/built', `turn-${i}.lock`), '2147483646');
  assert.equal(await build('g'), 'g');
});

test('what was checked is kept apart from native builds, unless somebody has chosen a place', async () => {
  const { BLOOD_CACHE_DIR, BLOOD_PKG_CACHE, XDG_CACHE_HOME, ...env } =
    process.env;
  const home = join(dir, 'home');
  const own = `${home}/.cache/gt-page/checked ${home}/.cache/blood/v1/pkgs`;
  const chosen = { ...env, HOME: home, BLOOD_CACHE_DIR: '/chosen' };
  assert.equal(await build('places', { ...env, HOME: home }), own);
  rmSync(join(dir, 'c/built'), { recursive: true });
  assert.equal(await build('places', chosen), '/chosen undefined');
});

test('what was checked is trimmed after a build, but not after each one, and never in a place that somebody has chosen', async () => {
  const { BLOOD_CACHE_DIR, ...env } = process.env;
  const home = { ...env, HOME: join(dir, 'home') };
  const said = () => readFileSync(trims, 'utf8').trim().split('\n');
  const last = join(dir, 'c/built/trimmed');
  rmSync(last, { force: true });
  writeFileSync(trims, '');
  await build('h', { ...home, BLOOD_CACHE_DIR: '/chosen' });
  assert.deepEqual(said(), ['']);
  await build('i', home);
  const trimmed = `cache prune --max-gb 20 in ${home.HOME}/.cache/gt-page/checked`;
  assert.deepEqual(said(), [trimmed]);
  await build('j', home);
  assert.deepEqual(said(), [trimmed], 'it was trimmed again at once');
  const before = new Date(Date.now() - 11 * 60 * 1000);
  utimesSync(last, before, before);
  await build('i', home);
  assert.deepEqual(said(), [trimmed], 'a copy trims nothing');
  await build('k', home);
  assert.deepEqual(said(), [trimmed, trimmed]);
});

test('a new computer gets the packages of Blood by itself, from where the installer has put Blood', async () => {
  const home = join(dir, 'new-home');
  const blood = join(home, '.blood/bin/blood');
  mkdirSync(join(home, '.blood/bin'), { recursive: true });
  writeFileSync(
    blood,
    `#!${process.execPath}
require('node:fs').appendFileSync(${JSON.stringify(fetched)}, process.argv.slice(2).join(' ') + '\\n');
console.log('pkg: 17 verified dependencies');
`
  );
  chmodSync(blood, 0o755);
  const env = { ...process.env, HOME: home, PATH: join(dir, 'nothing') };
  const all = ['new', 'new', 'new'].map((name) => build(name, env));
  assert.deepEqual(await Promise.all(all), ['new', 'new', 'new']);
  const said = () => readFileSync(fetched, 'utf8').trim().split('\n');
  assert.deepEqual(said(), ['pkg fetch']);
  await assert.rejects(build('hopeless', env), /run blood pkg fetch/);
  assert.deepEqual(said(), ['pkg fetch', 'pkg fetch'], 'once is enough');
});
