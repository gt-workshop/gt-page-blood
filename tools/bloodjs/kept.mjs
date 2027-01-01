// Builds a program, or copies what an equal build has made before. Tests and servers ask for the same programs again and
// again, and most of what these are made from stays the same. What nobody has asked for in three hours goes.
// Only a few builds run at the same time on a computer, since a large program takes more than a gigabyte, and who wants
// what somebody else is building waits for that.
//
//   node tools/bloodjs/kept.mjs COMPILER build page.web.main --emit js --fast -o DIR
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { homedir, totalmem } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchPackages } from './fetch.mjs';

const cache = join(
  process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page'),
  'built'
);
const UNUSED_MS = 3 * 60 * 60 * 1000;
/** A container can have less than its computer. Node says 0 where nothing is set. */
const MEMORY = Math.min(totalmem(), process.constrainedMemory() || Infinity);
/** How many builds may run at the same time. */
const AT_ONCE = Math.max(1, Math.min(4, Math.floor(MEMORY / 2 ** 32)));
/** Longer than any build takes. */
const STUCK_MS = 20 * 60 * 1000;
/** How often what ours has checked is trimmed, and how many GB of it may stay. */
const TRIM_MS = 10 * 60 * 1000;
const MOST_GB = 20;
/** Stands for the folder that somebody asked for. */
const OUT = '\0';
/** What a build is called where it is kept. On Windows, Blood adds an ending to the name of a program that has none. */
const MADE = process.platform === 'win32' ? 'out.exe' : 'out';

/**
 * Builds in the workspace `cwd`, as `compiler` with `args` would. Gives what the compiler says, or fails as it does, with
 * all that it has said.
 */
export function build(compiler, args, { cwd = process.cwd() } = {}) {
  const at = args.indexOf('-o') + 1;
  if (!at) return run(compiler, args, cwd);
  const out = resolve(cwd, args[at]);
  const key = digest(compiler, args.toSpliced(at, 1), cwd);
  const kept = join(cache, key);
  if (!existsSync(kept)) {
    mkdirSync(cache, { recursive: true });
    const isMade = () => existsSync(kept);
    alone([`${key}.lock`], isMade, () =>
      alone(TURNS, isMade, () => make(compiler, args, at, cwd, kept))
    );
    forget();
    trim(compiler);
  }
  const now = new Date();
  utimesSync(kept, now, now);
  mkdirSync(dirname(out), { recursive: true });
  cpSync(join(kept, MADE), out, {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
  });
  return readFileSync(join(kept, 'said'), 'utf8').replaceAll(OUT, args[at]);
}

function make(compiler, args, at, cwd, kept) {
  const own = mkdtempSync(join(cache, 'new-'));
  try {
    const made = join(own, MADE);
    const said = run(compiler, args.toSpliced(at, 1, made), cwd);
    writeFileSync(join(own, 'said'), said.replaceAll(made, OUT));
    renameSync(own, kept);
  } catch (problem) {
    rmSync(own, { recursive: true, force: true });
    // Somebody else may have made the same in the meantime.
    if (!existsSync(kept)) throw problem;
  }
}

const TURNS = Array.from({ length: AT_ONCE }, (_, i) => `turn-${i}.lock`);
/** Does `work` while this process holds one of the locks, or nothing when `isMade` says so before one is free. */
function alone(names, isMade, work) {
  const since = Date.now();
  let hasSaid = false;
  for (;;) {
    if (isMade()) return;
    for (const name of names) {
      const lock = join(cache, name);
      if (!take(lock)) continue;
      try {
        if (!isMade()) work();
      } finally {
        rmSync(lock, { force: true });
      }
      return;
    }
    if (!hasSaid && Date.now() - since > 5000) {
      hasSaid = true;
      console.error('bloodjs: waiting until another build is done');
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}
/** A lock is a file with the process that holds it. One whose process has gone is free. */
function take(lock) {
  try {
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
    return true;
  } catch (problem) {
    if (problem.code !== 'EEXIST') throw problem;
  }
  try {
    const owner = Number(readFileSync(lock, 'utf8'));
    if (Date.now() - statSync(lock).mtimeMs > STUCK_MS || !isAlive(owner))
      rmSync(lock, { force: true });
  } catch {
    // It has just become free.
  }
  return false;
}
/** Whether a process is still there. */
export function isAlive(pid) {
  // Its owner hasn't written it yet.
  if (!pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (problem) {
    return problem.code !== 'ESRCH';
  }
}

/** Ours is in a folder that is named after its sources, with the library of Blood that it was built with. */
const isOurs = (compiler) => compiler.includes('/');
/**
 * Where ours finds the library and keeps what it has checked. The store of Blood holds 10 GB for the whole computer, and large
 * native builds soon push the checks of ours out of it, after which a build takes a minute instead of a second. The packages
 * stay where Blood has fetched them to.
 */
function places(compiler) {
  const env = process.env;
  const caches = env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return {
    BLOOD_STD_STORE: join(dirname(compiler), 'std'),
    ...(!env.BLOOD_CACHE_DIR && {
      BLOOD_CACHE_DIR: join(homedir(), '.cache/gt-page/checked'),
      BLOOD_PKG_CACHE: env.BLOOD_PKG_CACHE || join(caches, 'blood/v1/pkgs'),
    }),
  };
}
/** What the compiler says on a new computer, or when the lock file names other packages than before. */
const MISSES_PACKAGES = /run blood pkg fetch/;
function run(compiler, args, cwd, hasFetched = false) {
  const { error, status, signal, stdout, stderr } = spawnSync(compiler, args, {
    ...{ cwd, encoding: 'utf8', maxBuffer: 1 << 28 },
    env: isOurs(compiler)
      ? { ...process.env, ...places(compiler) }
      : process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (error) throw error;
  if (status !== 0) {
    if (!hasFetched && MISSES_PACKAGES.test(stderr)) {
      mkdirSync(cache, { recursive: true });
      const isMade = () => false;
      alone(['packages.lock'], isMade, () => fetchPackages(cwd));
      return run(compiler, args, cwd, true);
    }
    const what = `${args.join(' ')} ended with ${signal ?? status}`;
    const said = { status, stdout, stderr };
    throw Object.assign(new Error(`${what}\n${stdout}${stderr}`), said);
  }
  process.stderr.write(stderr);
  return stdout;
}

/** Lets go of what nobody asks for any more. */
function forget() {
  const since = Date.now() - UNUSED_MS;
  for (const name of readdirSync(cache)) {
    const path = join(cache, name);
    try {
      if (statSync(path).mtimeMs < since) rmSync(path, { recursive: true });
    } catch {
      // Somebody else was faster.
    }
  }
}

/**
 * Lets go of what was checked in folders that are gone, such as those of tests, and of the oldest beyond the limit. By itself,
 * Blood only does that once a native build has written something, which ours never do.
 */
function trim(compiler) {
  if (!isOurs(compiler) || process.env.BLOOD_CACHE_DIR) return;
  const last = join(cache, 'trimmed');
  if (existsSync(last) && Date.now() - statSync(last).mtimeMs < TRIM_MS) return;
  writeFileSync(last, '');
  // Nobody has to hear of it when that fails: the next one tries again.
  spawnSync(compiler, ['cache', 'prune', '--max-gb', String(MOST_GB)], {
    env: { ...process.env, ...places(compiler) },
    stdio: 'ignore',
  });
}

/** Stands for everything that a build is made from. */
function digest(compiler, args, cwd) {
  const all = createHash('sha256').update(JSON.stringify(args));
  all.update(isOurs(compiler) ? compiler : version(compiler));
  for (const name of ['workspace.blood', 'package.lock']) {
    const path = join(cwd, name);
    all.update(existsSync(path) ? readFileSync(path) : '-');
  }
  for (const dir of needed(args[1], cwd))
    for (const path of sources(dir))
      all.update(`${relative(cwd, path)}\n`).update(readFileSync(path));
  return all.digest('hex').slice(0, 32);
}
const versions = new Map();
function version(compiler) {
  if (!versions.has(compiler))
    versions.set(compiler, execFileSync(compiler, ['--version']).toString());
  return versions.get(compiler);
}

/** The folders of the package that has this entry, and of all that it uses. */
function needed(entry, cwd) {
  const places = new Map();
  for (const dir of packagesIn(cwd)) {
    const manifest = readFileSync(join(dir, 'package.blood'), 'utf8');
    const [, name] = /\bname:\s*"([^"]+)"/.exec(manifest) ?? [];
    const uses = [...manifest.matchAll(/Dep\s*\{[^}]*?name:\s*"([^"]+)"/g)];
    places.set(name, { dir, uses: uses.map(([, used]) => used) });
  }
  let first = entry;
  while (first && !places.has(first))
    first = first.slice(0, Math.max(0, first.lastIndexOf('.')));
  const found = new Set();
  const visit = (name) => {
    const place = places.get(name);
    // Blood's own packages are in the lock file.
    if (!place || found.has(place.dir)) return;
    found.add(place.dir);
    place.uses.forEach(visit);
  };
  visit(first);
  if (!found.size) throw new Error(`There is no package with ${entry}`);
  return [...found].sort();
}
/** All packages below a folder. */
function packagesIn(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'package.blood') found.push(dir);
    if (isWorth(entry)) packagesIn(join(dir, entry.name), found);
  }
  return found;
}
const isWorth = (entry) =>
  entry.isDirectory() &&
  !entry.name.startsWith('.') &&
  entry.name !== 'node_modules';
/** The files that a package is made from: all but its tests, and not those of a package inside of it. */
function sources(dir, found = []) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = join(dir, entry.name);
    if (entry.isFile() && !/_tests\.blood$|\.md$|\.mjs$/.test(entry.name))
      found.push(path);
    if (
      isWorth(entry) &&
      entry.name !== 'test' &&
      !existsSync(join(path, 'package.blood'))
    )
      sources(path, found);
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [compiler, ...args] = process.argv.slice(2);
  try {
    process.stdout.write(build(compiler, args));
  } catch (problem) {
    if (typeof problem.status !== 'number') throw problem;
    process.stdout.write(problem.stdout);
    process.stderr.write(problem.stderr);
    process.exitCode = problem.status;
  }
}
