// Says what has failed in our tests, and how to play it again with the same seed. `pnpm check:blood` ends with that, and so do
// the website's tests. On GitHub it stands above the logs of a run, where night.mjs finds it.
import { existsSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const WEB = 'apps/web/';

/** The seeds that a failure names, as SEED=7 or as "seed 7". Two of them are enough to begin with. */
function seedsIn(text) {
  const found = Array.from(text.matchAll(/\bseed[= ](\d+)/gi), ([, n]) => n);
  return [...new Set(found)].slice(0, 2).join();
}

/** The package that a file is in, by the name that `pnpm alone` wants. */
function packageOf(path) {
  for (let at = dirname(path); at.startsWith('packages/'); at = dirname(at))
    if (existsSync(join(root, at, 'package.blood')))
      return at.slice('packages/'.length).replaceAll('/', '.');
}

/** The command that plays a file with tests again, or all native tests of its package. */
function commandFor(path, seed) {
  const isNative = path.endsWith('.blood');
  const name = packageOf(path);
  // Another Chrome than the one of every check, and more than it tries: see chrome.mts and seeds.mts in tools/bloodjs/test.
  // And what watches C code: see check-blood.mjs.
  const { CHROME, SANITIZER, TIMES } = process.env;
  let play = `node --test ${path}`;
  if (isNative) play = name ? 'test' : 'pnpm check unit';
  if (path.startsWith(WEB))
    play = `pnpm --filter gt-page-web exec node --test ${path.slice(WEB.length)}`;
  return [
    CHROME && !isNative && `CHROME=${CHROME.replace(/.* .*/, "'$&'")}`,
    TIMES && TIMES !== '1' && !isNative && `TIMES=${TIMES}`,
    SANITIZER && isNative && `SANITIZER=${SANITIZER}`,
    seed && `SEED=${seed}`,
    name && `pnpm alone ${name}`,
    play,
  ]
    .filter(Boolean)
    .join(' ');
}

/** For a command of GitHub's, in which these signs have a meaning. */
const escape = (text, signs) =>
  text.replace(signs, (sign) => encodeURIComponent(sign));
/**
 * What to say about failures, each with a name, the file and the line of the test, and the command that plays it again. What
 * one command brings back is said once, because GitHub shows ten errors of a step at most.
 */
export function tell(failures, isOnGitHub = !!process.env.GITHUB_ACTIONS) {
  const all = Map.groupBy(failures, ({ command }) => command);
  const said = Array.from(all, ([command, [{ name, path, line }, ...more]]) => {
    const title = more.length ? `${name}, and ${more.length} more` : name;
    if (!isOnGitHub) return `  ${title}\n    ${command}\n`;
    const [file, named] = [path, title].map((it) => escape(it, /[%\r\n:,]/g));
    const where = `file=${file},line=${line},title=${named}`;
    return `::error ${where}::${escape(command, /[%\r\n]/g)}\n`;
  });
  if (!said.length) return '';
  const start = isOnGitHub
    ? '\n'
    : '\nWhat failed, and how to play it again:\n';
  return start + said.join('');
}

/** What `blood test` says about the tests that failed. */
export function failedIn(output) {
  // Each test begins with a line that isn't indented, and ends with how Blood would play it again.
  const tests = output
    .replaceAll('\r\n', '\n')
    .matchAll(
      /^(\S.*) \(depth \d+, \w+\) \w+\n {2}(fail cases=[^]*?)\n {2}rerun: /gm
    );
  return Array.from(tests, ([, name, said]) => {
    // `std.test.assert_eq` only names a line of its own, but what a test is called begins with its package.
    const [, path = 'packages', line = 1] =
      /\b(packages\/[\w/]+\.blood):(\d+)/.exec(said) ?? [];
    const test = `packages/${name.replaceAll('.', '/')}.blood`;
    return { name, path, line, command: commandFor(test, seedsIn(said)) };
  });
}

/** A reporter for `node --test`, which says nothing as long as nothing fails. */
export default async function* again(events) {
  /** The seed that a file has printed, for its tests that don't name one. */
  const printed = new Map();
  const failures = [];
  const named = (file) => relative(root, file).replaceAll(sep, '/');
  for await (const { type, data } of events) {
    if (type !== 'test:stdout' && type !== 'test:fail') continue;
    // A test can be written in a module that several files share. Only such a file plays it.
    const played = named(data.entryFile ?? data.file);
    if (type === 'test:stdout') {
      const seed = /^SEED=(\d+)$/m.exec(data.message)?.[1];
      if (seed && !printed.has(played)) printed.set(played, seed);
      continue;
    }
    const { name, line } = data;
    const { error } = data.details;
    // Then something inside of it has failed, which is said already.
    if (error.failureType === 'subtestsFailed') continue;
    const said = `${error.cause?.message ?? error.message}\n${name}`;
    const path = named(data.file);
    failures.push({ name, path, line, played, seed: seedsIn(said) });
  }
  yield tell(
    failures.map(({ played, seed, ...where }) => ({
      ...where,
      command: commandFor(played, seed || printed.get(played)),
    }))
  );
}
