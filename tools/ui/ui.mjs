// Blood's `ui` with our changes, which are the patches beside this file. `pnpm alone` uses it in place of Blood's own.
//
//   node tools/ui/ui.mjs DIR     puts it into a new folder, with a Git commit for each patch, to look at or to change
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  globSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchPackages } from '../bloodjs/fetch.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const cache =
  process.env.BLOOD_PKG_CACHE ?? join(homedir(), '.cache/blood/v1/pkgs');
const patches = globSync('*.patch', { cwd: here }).sort();
const read = (path) => readFileSync(path, 'utf8');

/** `ui` and the packages inside it: a workspace has to own all of a name or nothing of it. */
const ENTRY =
  /^ {4}LockedDep \{\n {6}name: "(ui(?:\.\w+)?)"\n[^]*?hash: "blake3:(\w+)"[^]*?^ {4}\}\n/gm;
/** What only tests use, such as `tls`. Blood refuses a package in the lock file that nobody asks for. */
const FOR_TESTS =
  /^ {4}LockedDep \{\n {6}name: "([\w.]+)"\n(?: {6}.*\n)*? {6}test_only: true\n(?: {6}.*\n)* {4}\}\n/gm;
const IS_UI = /name: "ui(\.\w+)?"/;

/** Puts our `ui` into a folder, one folder for each package, unless it is there already. */
export function layOut(to, { commits = false } = {}) {
  const lock = read(join(root, 'package.lock'));
  const found = [...lock.matchAll(ENTRY)];
  const key = createHash('sha256')
    .update(found.map(([, name, hash]) => name + hash).join())
    .update(patches.map((patch) => read(join(here, patch))).join())
    .update(read(join(here, 'ui.mjs')))
    .digest('hex');
  const made = `${to}.made`;
  if (existsSync(made) && read(made) === key) return;
  if (found.some(([, , hash]) => !existsSync(join(cache, hash))))
    fetchPackages(root);
  rmSync(to, { recursive: true, force: true });
  for (const [, name, hash] of found) {
    const isNeeded = (path) => !/_tests\.blood$|smoke_mac\.m$/.test(path);
    cpSync(join(cache, hash), join(to, name), {
      recursive: true,
      filter: isNeeded,
    });
    const manifest = join(to, name, 'package.blood');
    const text = read(manifest);
    rmSync(manifest);
    writeFileSync(manifest, fetchOthers(text));
  }
  if (commits) commit(to, 'Blood');
  for (const patch of patches) {
    apply(patch, to, lock);
    if (commits) commit(to, patch);
  }
  writeFileSync(made, key);
}

/** In Blood's repository the packages that `ui` uses sit beside it. Here they come from Blood. */
function fetchOthers(manifest) {
  return manifest
    .replace(/^ *test_deps: .*\n/m, '')
    .replace(/Dep \{ name: "\w+"(?=\s*\})/g, '$&, source: .Blood');
}

function apply(patch, to, lock) {
  // Without this Git takes the paths to start at a repository that the folder is in.
  const env = { ...process.env, GIT_CEILING_DIRECTORIES: dirname(to) };
  const options = { cwd: to, env, encoding: 'utf8' };
  const run = spawnSync('git', ['apply', join(here, patch)], options);
  if (run.status === 0) return;
  const version = lock.match(/name: "ui"\n[^]*?ref: "refs\/tags\/(.+?)"/)[1];
  console.error(
    `The ui of Blood ${version} has changed in a place that tools/ui/${patch} changes too. ` +
      `tools/ui/README.md says how to renew the patch.\n${run.stderr || run.error}`
  );
  process.exit(1);
}

function commit(to, message) {
  const git = (...args) => execFileSync('git', args, { cwd: to });
  git('init', '-q');
  git('add', '-Af');
  const who = ['-c', 'user.name=ui', '-c', 'user.email=ui@localhost'];
  git(...who, 'commit', '-qm', message);
}

/** A manifest that takes `ui` from its own workspace. */
export function useOurs(manifest) {
  return manifest.replace(/Dep \{[^}]*\}/g, (dep) =>
    IS_UI.test(dep)
      ? dep.replace(/, (source: \.Blood|allow_callbacks: \[[^\]]*\])/g, '')
      : dep
  );
}

/**
 * The lock file of a workspace that has our `ui`. What only `ui` asked for before is now asked for by the workspace
 * itself, which Blood marks with a `ref`. What is there for the tests of some package stays only if these manifests
 * name it.
 */
export function lockWithout(lock, manifests = '') {
  const ref = lock.match(/name: "ui"\n[^]*?( {6}ref: .+\n)/)?.[1];
  const asked = [...lock.matchAll(ENTRY)]
    .flatMap(([entry]) => entry.match(/^ {6}deps: \[(.*)\]/m)?.[1].split(', '))
    .filter(Boolean);
  const ofUi = new RegExp(
    `( {6}name: (?:${asked.join('|')})\\n(?: {6}.*\\n)*? {6}version: .+\\n)(?! {6}ref: )`,
    'g'
  );
  return lock
    .replace(ENTRY, '')
    .replace(FOR_TESTS, (entry, name) =>
      manifests.includes(`"${name}"`) ? entry : ''
    )
    .replace(ofUi, `$1${ref}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [to] = process.argv.slice(2);
  if (!to) throw new Error('Say where: node tools/ui/ui.mjs DIR');
  if (existsSync(to)) throw new Error(`${to} is there already`);
  layOut(resolve(to), { commits: true });
}
