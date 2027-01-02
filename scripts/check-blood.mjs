// Checks, lints and tests the Blood packages, natively and as JavaScript. Lint advice counts as an
// error, apart from the codes a package is excused from below.
//
//   pnpm check:blood                   everything
//   pnpm check:blood lint              one step: check, lint, test or js
//   pnpm check:blood test json view    only these packages and the ones inside them
//   pnpm check:blood js --shard 1/3    a third of the tests in JavaScript
//   pnpm check:blood js --mac          only those that say something about a Mac
//   pnpm check:blood test --shard 1/2  half of the tests in Blood
//
// SANITIZER=asan pnpm check:blood test watches the C code of our packages while their tests run, and so does
// SANITIZER=asan pnpm alone host.native test. GitHub does that every night, as .github/workflows/random.yml says.
//
// It works in the folder that `pnpm alone all` lays out, because that has `ui` with our changes.
import { spawnSync } from 'node:child_process';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, homedir } from 'node:os';
import { delimiter, dirname } from 'node:path';
import { run as playFiles } from 'node:test';
import { spec } from 'node:test/reporters';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isGiven, seedOr } from '../tools/bloodjs/test/seeds.mts';
import again, { failedIn, tell } from './again.mjs';
import { lint as lintScripts } from './lint.mjs';

// Blood can't see that the JavaScript in the body of a binding waits or throws.
const UNSEEN = ['unused_needs', 'unused_fails'];
const BINDING = /^[^\n]*\{\s*(?:js\.)?(?:expr|import|construct|value)\(/;
const EXCUSED = {
  // `js.later` has no JavaScript in its body, and waits all the same.
  'packages/js/': ['unmarked_copy', 'unused_needs'],
};

// The JavaScript tests in these compare a window of ours with Chrome on a Mac. Other systems have other fonts, keys and rules
// for the mouse, and without a graphics processor Chrome scales pictures in another way. Or they try what only a Mac does.
const ON_A_MAC = [
  'packages/app/native/test/bars.test.mjs',
  'packages/app/native/test/keys.test.mjs',
  'packages/app/native/test/menus.test.mjs',
  'packages/app/native/test/services.test.mjs',
  'packages/doc/native/paper/',
  'packages/fields/',
  'packages/lines/',
  'packages/page/native/',
  'packages/paint/native/photos/',
  'packages/spelling/',
  'packages/view/native/',
  'tools/ui/',
];
// These ask Chrome what keys and the mouse do on the system that they run on. Every check plays them on a Mac and on Ubuntu, and
// Windows plays them at night.
const ON_EACH = ['packages/doc/native/test/', 'packages/typing/'];
// How many minutes the tests in some folders take at GitHub: first those in Blood, on a Mac, and then files in JavaScript, one
// after the other. In any other folder, each file counts as half a minute. So only what takes long needs a line here.
const MINUTES = {
  'packages/access': 2,
  'packages/doc': 3,
  'packages/page': 4,
  'packages/view': 3,
  'packages/chars/test': 4,
  'packages/doc/decorations/test': 2.5,
  'packages/doc/markdown/test': 2.5,
  'packages/doc/native/paper/test': 4,
  'packages/doc/native/test': 5,
  'packages/doc/test': 2.5,
  'packages/doc/web/test': 12,
  'packages/page/native/test': 5,
  'packages/paint/native/photos/test': 3,
  'packages/script/test': 4,
  'packages/view/native/test': 12,
  'tools/bloodjs/test': 7,
  'tools/ui': 1,
};
const isIn = (folders) => (path) => folders.some((f) => path.startsWith(f));
const needsMac = isIn(ON_A_MAC);
const isMac = process.platform === 'darwin';

/**
 * Hardly any test shows what C code does wrong, but these see it as soon as it happens: `asan` memory that is used after its end
 * or that nobody lets go of, `ubsan` numbers that don't fit, and `tsan` threads that touch the same at once.
 */
const { SANITIZER } = process.env;
const WATCH = SANITIZER ? [`--${SANITIZER}`] : [];
// What does some of that on purpose: libraries of others, and tests that end without closing their window, so that what it has for
// screen readers stays. GLib and what draws are only built without `tsan`, which then can't see how their threads wait for each other.
const LEFT_OUT = {
  asan: [
    'leak:libsecret-1.so',
    'leak:libfontconfig.so',
    'leak:access.native.link',
  ],
  tsan: [
    'race:libglib-2.0.so',
    'race:libgio-2.0.so',
    'race:Metal.framework',
    'race:wgpu_core',
  ],
};

// So many tests may open no window on a machine of GitHub. A few need one that people see.
const UNSEEN_AT_MOST = 30;

// Each file of tests builds programs, which takes several cores, and others may use this machine too.
const AT_ONCE = Math.max(2, Math.floor(availableParallelism() / 4));

const cwd = fileURLToPath(new URL('..', import.meta.url));
// Where the Blood installer puts it, for shells that don't have it on their path.
const PATH = `${process.env.PATH}${delimiter}${homedir()}/.blood/bin`;
const env = {
  // Blood gives a test 30 seconds, and a busy machine can need more for some.
  BLOOD_TEST_TIMEOUT_MS: SANITIZER ? '300000' : '120000',
  ...(SANITIZER && options(SANITIZER)),
  ...process.env,
  PATH,
};

/** What a sanitizer reads from the environment. */
function options(sanitizer) {
  const list = `${cwd}left-out-${sanitizer}`;
  writeFileSync(list, (LEFT_OUT[sanitizer] ?? []).join('\n'));
  // To name functions it would start the system's `atos` on a Mac, for which macOS asks whoever sits there for a password.
  const symbolize = `symbolize=${isMac ? 0 : 1}`;
  // What reads PDF files on a Mac looks for numbers in texts that have no end.
  const strings = `strict_string_checks=${isMac ? 0 : 1}`;
  return {
    ASAN_OPTIONS: `${symbolize}:detect_stack_use_after_return=1:${strings}`,
    LSAN_OPTIONS: `suppressions=${list}`,
    TSAN_OPTIONS: `${symbolize}:suppressions=${list}`,
    UBSAN_OPTIONS: `${symbolize}:print_stacktrace=1`,
  };
}

function blood(...args) {
  const options = { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28 };
  const run = spawnSync('blood', args, options);
  if (run.error)
    throw new Error('Install Blood first, as README.md says', {
      cause: run.error,
    });
  return run;
}

class Failed extends Error {}
/** Ends everything, but only once all is said: `process.exit` cuts off what a pipe had no room for. */
function fail() {
  process.exitCode = 1;
  throw new Failed();
}

function pass(name, run) {
  if (run.status !== 0) {
    const said = run.stdout + run.stderr;
    console.error(said);
    console.error(`blood ${name} failed`);
    console.log(tell(failedIn(said)));
    fail();
  }
  const last = run.stdout.trim().split('\n').at(-1);
  console.log(`blood ${name}: ${last || 'ok'}`);
  const unseen = run.stdout.split('There are no windows here').length - 1;
  if (process.env.CI && unseen > UNSEEN_AT_MOST) {
    console.error(`${unseen} tests could open no window and were left out`);
    fail();
  }
}

/** Whether a piece of advice is about a function that stands for JavaScript. */
function isBinding(advice) {
  const [path, line] = advice.split(':');
  const text = readFileSync(`${cwd}${path}`, 'utf8').split('\n');
  return BINDING.test(text.slice(Number(line) - 1).join('\n'));
}

/** Blood gives a test that takes a seed those from 0 to 7. This plays only these tests, with the ones that somebody asks for. */
function tryOtherSeeds() {
  const places = folders.length ? folders : ['packages/'];
  const tests = globSync(
    places.map((path) => `${path}**/*.blood`),
    { cwd }
  ).flatMap((path) => {
    const text = readFileSync(`${cwd}${path}`, 'utf8');
    const [, namespace] = /^namespace (\S+)/m.exec(text) ?? [];
    return Array.from(
      text.matchAll(/^test "(.*)" \(seed: /gm),
      ([, name]) => `${namespace}.${name}`
    );
  });
  if (!tests.length) return;
  const seeds = isGiven
    ? ['--seed', `${seedOr(0)}`]
    : ['--seeds', `${seedOr(0)}:8`];
  pass('test', blood('test', ...WATCH, ...seeds, ...tests));
}

const STEPS = ['check', 'lint', 'test', 'js'];
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { shard: { type: 'string' }, mac: { type: 'boolean' } },
});
const [step, ...rest] = positionals;
const only = STEPS.includes(step) ? step : undefined;
/** The packages to look at, or none for all of them. */
const names = only || !step ? rest : [step, ...rest];
// The others have no C code.
if (SANITIZER && !names.length)
  for (const path of globSync('packages/*/native/package.blood', { cwd }))
    names.push(`${path.split(/[\\/]/)[1]}.native`);
const folders = names.map((name) => `packages/${name.replaceAll('.', '/')}/`);

/** The files and folders that fit, in order. Windows divides paths in its own way. */
const find = (patterns) =>
  globSync(patterns, { cwd })
    .map((path) => path.replaceAll('\\', '/'))
    .toSorted();
/** Whether there is a test in Blood in a folder. */
const hasTests = (folder) =>
  find(`${folder}/**/*.blood`).some((path) =>
    /^test "/m.test(readFileSync(`${cwd}${path}`, 'utf8'))
  );
/**
 * What `--shard` leaves of folders or files, such as a third of the work for 1/3, or all. What takes longest comes first, and
 * the files of a folder stay together, because they use the same programs.
 */
function share(all) {
  const [part, parts] = (values.shard ?? '1/1').split('/').map(Number);
  if (!(part >= 1 && part <= parts))
    throw new Error(`--shard takes a part such as 1/3, not ${values.shard}`);
  const folderOf = (path) => (path.endsWith('.mjs') ? dirname(path) : path);
  const groups = Object.entries(Object.groupBy(all, folderOf))
    .map(([folder, paths]) => ({
      paths,
      minutes: MINUTES[folder] ?? paths.length / 2,
    }))
    .toSorted((a, b) => b.minutes - a.minutes);
  const dealt = Array.from({ length: parts }, () => ({
    paths: [],
    minutes: 0,
  }));
  for (const { paths, minutes } of groups) {
    const least = dealt.reduce((a, b) => (b.minutes < a.minutes ? b : a));
    least.paths.push(...paths);
    least.minutes += minutes;
  }
  return dealt[part - 1].paths;
}

const steps = {
  check: () => pass('check', blood('check')),
  lint() {
    const run = blood('lint');
    const found = (run.stdout + run.stderr)
      .split('\n')
      .filter((line) => line.includes(' lint['));
    // `ui` with our changes lies beside the packages.
    const places = folders.length ? folders : ['packages/'];
    const kept = found.filter((line) => {
      if (!places.some((path) => line.startsWith(path))) return false;
      const code = line.match(/ lint\[(\w+)\]/)[1];
      if (UNSEEN.includes(code) && isBinding(line)) return false;
      return !Object.entries(EXCUSED).some(
        ([path, codes]) => line.startsWith(path) && codes.includes(code)
      );
    });
    if (kept.length || run.status > 1 || (run.status && !found.length)) {
      console.error(kept.join('\n') || run.stdout + run.stderr);
      console.error(`blood lint: ${kept.length} to fix`);
      fail();
    }
    console.log('blood lint: ok');
    // Without names, `pnpm lint:js` has looked at these files.
    if (folders.length && !lintScripts(folders)) {
      console.error(`pnpm lint:fix ${folders.join(' ')} puts much of it right`);
      fail();
    }
  },
  test() {
    if (env.SEED || env.SEEDS) return tryOtherSeeds();
    let which = names
      .filter((_, i) => hasTests(folders[i]))
      .map((name) => `${name}.*`);
    // A folder only stands for the tests in it, and a name also for those of other packages that use this one.
    if (values.shard)
      which = share(
        (names.length ? folders : find('packages/*')).filter(hasTests)
      );
    if (!which.length && (names.length || values.shard)) return;
    // Without this, Blood refuses to run more than 500 tests at once.
    pass('test', blood('test', ...WATCH, '--all-reaching', ...which));
  },
  // What our compiler makes of the packages, against JavaScript's own answers.
  js() {
    const found = find(
      folders.length
        ? folders.map((path) => `${path}**/test/*.test.mjs`)
        : [
            // Whether the patches of `ui` fit is a test of the checkout itself, with those of the other tools.
            'tools/{bloodjs/test/*,ui/!(ui)}.test.mjs',
            'packages/**/test/*.test.mjs',
          ]
    );
    const onMac = found.filter(needsMac);
    const elsewhere = found.filter((path) => !needsMac(path));
    if (!values.mac && !isMac && onMac.length)
      console.log(`Only a Mac can run ${onMac.join(', ')}`);
    const aboutMac = found.filter(
      (path) => needsMac(path) || isIn(ON_EACH)(path)
    );
    const tests = share(values.mac ? aboutMac : isMac ? found : elsewhere);
    if (!tests.length) return;
    // `node --test` would play them in the order of their names.
    const events = playFiles({ files: tests, cwd, env, concurrency: AT_ONCE });
    for (const reporter of [spec, again])
      events.compose(reporter).pipe(process.stdout);
    events.on('test:summary', ({ success }) => {
      if (!success) process.exitCode = 1;
    });
  },
};

try {
  for (const [name, run] of Object.entries(steps))
    if (!only || only === name) run();
} catch (error) {
  if (!(error instanceof Failed)) throw error;
}
