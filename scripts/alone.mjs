// Works on some packages, and the ones inside them, by themselves: their files as they are now, beside what
// they use as it was last committed. A mistake in another package, or in one that someone else is writing, can't get in the way.
//
//   pnpm alone json                            checks, lints and tests it, natively and as JavaScript
//   pnpm alone view,view.dom lint              one step for two packages
//   pnpm alone json blood test 'json.*' -k tag any command, in a folder that holds only what they need
//   pnpm alone json bloodjs build json --emit js --fast -o out
//   pnpm alone all test json view              all packages as they are now, and the tests of two of them
//
// The folder is ~/.cache/gt-page/alone/json. Change files in the repository, never there.
// Only as many of these run at a time as the computer has memory for. The others wait for their turn.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  globSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { driverFor, onlyDriver } from '../apps/native/build/driver.ts';
import { linuxCompiler } from '../apps/native/build/linux.ts';
import { layOut, lockWithout, useOurs } from '../tools/ui/ui.mjs';
import { needsTurn, takeTurn } from './turns.mjs';

const STEPS = ['check', 'lint', 'test', 'js'];
const root = fileURLToPath(new URL('..', import.meta.url));
const [names, ...command] = process.argv.slice(2);
if (!names) {
  console.error('Say which package: pnpm alone json');
  process.exit(1);
}
const isAll = names === 'all';
const named = isAll ? [] : names.split(',');
const cache = process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page');
const stages = join(cache, 'alone');
const stage = join(stages, checkout(), isAll ? 'all' : named.join('+'));

const [program, ...args] =
  !command.length || STEPS.includes(command[0])
    ? [process.execPath, 'scripts/check-blood.mjs', ...command, ...named]
    : command;
/** Whether it waits for its turn. What another one of these has started shares that, and GitHub's machines do one thing. */
const waits =
  needsTurn([program, ...args]) &&
  !process.env.GT_PAGE_HAS_TURN &&
  !process.env.CI;

/** Each checkout of the repository has folders of its own. Those of the first clone on a machine need no name. */
function checkout() {
  if (lstatSync(join(root, '.git')).isFile())
    return basename(dirname(join(root, '.')));
  const first = join(stages, 'first-clone');
  if (!existsSync(first)) {
    mkdirSync(stages, { recursive: true });
    writeFileSync(first, root);
  }
  if (readFileSync(first, 'utf8') === root) return '';
  return createHash('sha256').update(root).digest('hex').slice(0, 8);
}

const folder = (name) => `packages/${name.replaceAll('.', '/')}`;
function missing(name, where) {
  console.error(`There is no package ${name} in ${where}`);
  process.exit(1);
}
const git = (...args) =>
  execFileSync('git', args, { cwd: root, maxBuffer: 1 << 28 });
const lines = (buffer) => buffer.toString().split('\n').filter(Boolean);

/** What the packages need, by name, and the files of each with what is in them. */
const wanted = new Map();
/** Whether one of them draws in a window. Blood's `ui` then gives way to ours. */
let hasUi = false;
const packages = lines(
  git('ls-files', '-co', '--exclude-standard', 'packages/**/package.blood')
).map(dirname);
// Whoever has mistyped a name hears that before the wait for a turn.
for (const name of named)
  if (!packages.includes(folder(name))) missing(name, folder(name));
if (waits) await takeTurn(join(cache, 'turns'));
/** The packages to work on: the named ones and those inside them. */
const own = packages
  .filter(
    (dir) =>
      isAll || named.some((name) => `${dir}/`.startsWith(`${folder(name)}/`))
  )
  .map((dir) => dir.slice('packages/'.length).replaceAll('/', '.'));

/** The files of a folder, without the packages inside it. */
function files(dir, paths) {
  const inner = packages.filter((other) => other.startsWith(`${dir}/`));
  return paths.filter((path) => !inner.some((p) => path.startsWith(`${p}/`)));
}

function add(name) {
  if (wanted.has(name)) return;
  const dir = folder(name);
  const content = new Map();
  wanted.set(name, content);
  const now = own.includes(name) ? working(dir) : committed(dir);
  for (const [path, data] of now) content.set(path, data);
  const path = `${dir}/package.blood`;
  const manifest = content.get(path)?.toString();
  if (!manifest) missing(name, `the last commit's ${dir}`);
  for (const [dep, other] of manifest.matchAll(
    /Dep\s*\{[^}]*?name:\s*"([^"]+)"[^}]*/g
  ))
    if (!dep.includes('source:')) add(other);
    else if (other === 'ui') hasUi = true;
  content.set(path, Buffer.from(useOurs(manifest)));
}

/** The files of a folder as they are now. */
function working(dir) {
  const paths = lines(git('ls-files', '-co', '--exclude-standard', dir));
  return files(dir, paths)
    .filter((path) => existsSync(join(root, path)))
    .map((path) => [path, readFileSync(join(root, path))]);
}

/** The files of a folder in the last commit. */
function committed(dir) {
  const paths = files(
    dir,
    lines(git('ls-tree', '-r', '--name-only', 'HEAD', dir))
  );
  if (!paths.length) return [];
  const input = paths.map((path) => `HEAD:${path}\n`).join('');
  const batch = execFileSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input,
    maxBuffer: 1 << 28,
  });
  let at = 0;
  return paths.map((path) => {
    const end = batch.indexOf(10, at);
    const size = Number(batch.subarray(at, end).toString().split(' ')[2]);
    at = end + 1 + size + 1;
    return [path, batch.subarray(end + 1, end + 1 + size)];
  });
}

/** Writes what changed, so that nothing else is built again. */
function put(path, data, mode) {
  const to = join(stage, path);
  if (existsSync(to) && readFileSync(to).equals(data)) return;
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, data, mode ? { mode } : undefined);
}

/**
 * Tests borrow from those of other packages, such as a browser that is ready for them, and name packages for a small
 * program of their own, as in `native(code, ['json', 'script'])`, or build a whole one: `['build', 'view.dom.trial', ..]`.
 * These have to be there too, as they were last committed.
 */
function addBorrowed() {
  const TEST = /\.test\.m?[jt]s$/;
  const IMPORT = /\b(?:from |import |import\()'(\.[^']+)'/g;
  const NAMES = /\[(?:\s*'[\w.]+',?)+\s*\]/g;
  const BUILT = /'build',\s*'([\w.]+)'/g;
  const paths = own.flatMap((name) => [...wanted.get(name).keys()]);
  const line = paths.filter((path) => TEST.test(path));
  const seen = new Set(line);
  // What they import is at the end of the line then, and what that imports after it.
  for (const path of line) {
    const code = contentOf(path).toString();
    for (const [, from] of code.matchAll(IMPORT)) {
      const to = posix.join(posix.dirname(path), from);
      const owner = ownerOf(to);
      if (!owner || seen.has(to)) continue;
      seen.add(to);
      add(owner);
      if (contentOf(to)) line.push(to);
    }
    for (const [list] of code.matchAll(NAMES)) {
      const names = list.match(/[\w.]+/g);
      if (names.every((name) => packages.includes(folder(name))))
        for (const name of names) add(name);
    }
    for (const [, name] of code.matchAll(BUILT)) {
      const owner = ownerOf(`${folder(name)}/`);
      if (owner) add(owner);
    }
  }
}
/** The name of the package that a file is in, which is the innermost one. */
function ownerOf(path) {
  const dirs = packages.filter((dir) => path.startsWith(`${dir}/`));
  const dir = dirs.toSorted((a, b) => b.length - a.length)[0];
  return dir?.slice('packages/'.length).replaceAll('/', '.');
}
const contentOf = (path) => wanted.get(ownerOf(path)).get(path);

/**
 * On Linux, no system has what a window needs: the library that draws it, which becomes a part of the program, and a driver for
 * computers without a graphics card. So tests open their windows with those that the app brings along.
 */
function windowsOnLinux() {
  const computer = `linux-${process.arch}`;
  return {
    BLOOD_CC: linuxCompiler(computer),
    ...onlyDriver(driverFor(computer)),
  };
}
/** Whether the command plays tests in Blood, as `check-blood.mjs` also does without the name of a step. */
const playsTests =
  args.includes('test') ||
  (args[0] === 'scripts/check-blood.mjs' &&
    !args.some((arg) => STEPS.includes(arg)));

// `js` is there for the tests that build a small program.
for (const name of [...named, ...own, 'js']) add(name);
// Blood looks at all packages that are there, and no test in Blood borrows anything.
if (!['check', 'lint', 'test'].includes(command[0])) addBorrowed();
const expected = new Set();
for (const content of wanted.values())
  for (const [path, data] of content) {
    expected.add(path);
    put(path, data);
  }
for (const found of globSync('packages/**/*', { cwd: stage })) {
  const at = join(stage, found);
  // Windows divides paths in its own way.
  const path = found.replaceAll('\\', '/');
  if (!expected.has(path) && lstatSync(at).isFile()) rmSync(at);
}
for (const dir of ['tools/bloodjs', 'tools/ui'])
  for (const [path, data] of isAll ? working(dir) : committed(dir))
    put(path, data, path.endsWith('/bloodjs') ? 0o755 : undefined);
// Some tests compare a page with the original's as this does.
for (const [path, data] of working('tools/compare')) put(path, data);
for (const path of [
  ...['blood-lint.json', '.oxlintrc.json', '.oxfmtrc.json'],
  ...['again', 'check-blood', 'lint'].map((name) => `scripts/${name}.mjs`),
  ...globSync('*.md', { cwd: root }),
])
  put(path, readFileSync(join(root, path)));
// Blood's own `ui` may only be in there for a package that says it uses it.
const lock = readFileSync(join(root, 'package.lock'), 'utf8');
const manifests = Array.from(wanted, ([name, content]) =>
  content.get(`${folder(name)}/package.blood`)
);
put('package.lock', Buffer.from(lockWithout(lock, manifests.join('\n'))));
if (hasUi) layOut(join(stage, 'ui'));
// Tests compare with the original's libraries, which are installed here, and take texts from all of these. A pattern
// that finds no file is no error, so a folder that is missing here only makes them compare less. Its link leads nowhere
// then, and is there already the next time.
for (const path of ['node_modules', 'apps', 'npm'])
  if (!lstatSync(join(stage, path), { throwIfNoEntry: false }))
    symlinkSync(join(root, path), join(stage, path));
const toolchain = readFileSync(join(root, 'workspace.blood'), 'utf8').match(
  /toolchain: "[^"]+"/
)[0];
const members = [...wanted.keys()].map((name) => `"${folder(name)}"`);
if (hasUi) members.push('"ui/*"');
put(
  'workspace.blood',
  Buffer.from(`Workspace { ${toolchain}, members: [${members.join(', ')}] }\n`)
);

const PATH = [
  join(stage, 'tools/bloodjs'),
  process.env.PATH,
  `${homedir()}/.blood/bin`,
].join(delimiter);
const run = spawnSync(program, args, {
  cwd: stage,
  env: {
    ...(process.platform === 'linux' &&
      hasUi &&
      playsTests &&
      windowsOnLinux()),
    ...process.env,
    PATH,
    ...(waits && { GT_PAGE_HAS_TURN: '1' }),
  },
  stdio: 'inherit',
});
if (run.error) console.error(run.error.message);
// What a build wrote to a path that isn't absolute.
if (!run.status && existsSync(join(stage, 'out')))
  console.error(`out is ${join(stage, 'out')}`);
process.exit(run.status ?? 1);
