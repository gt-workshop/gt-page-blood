// Checks, lints and tests the Blood packages, natively and as JavaScript. Lint advice counts as an
// error, apart from the codes a package is excused from below.
//
//   node scripts/check-blood.mjs              everything
//   node scripts/check-blood.mjs lint         one step: check, lint, test or js
//   node scripts/check-blood.mjs test json    only these packages and the ones inside them
import { spawnSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { availableParallelism, homedir } from 'node:os';
import { delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';

// Blood can't see that the JavaScript in the body of a binding waits or throws.
const UNSEEN = ['unused_needs', 'unused_fails'];
const BINDING = /^[^\n]*\{\s*(?:js\.)?(?:expr|import|construct|value)\(/;
const EXCUSED = {
  // `js.later` has no JavaScript in its body, and waits all the same.
  'packages/js/': ['unmarked_copy', 'unused_needs'],
};

// Each file of tests builds programs, which takes several cores, and others may use this machine too.
const AT_ONCE = `--test-concurrency=${Math.max(2, Math.floor(availableParallelism() / 4))}`;

const cwd = fileURLToPath(new URL('..', import.meta.url));
// Where the Blood installer puts it, for shells that don't have it on their path.
const PATH = `${process.env.PATH}${delimiter}${homedir()}/.blood/bin`;
const env = { ...process.env, PATH };

function blood(...args) {
  const options = { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28 };
  const run = spawnSync('blood', args, options);
  if (run.error)
    throw new Error('Install Blood first: https://blood-lang.org', {
      cause: run.error,
    });
  return run;
}

function pass(name, run) {
  if (run.status !== 0) {
    console.error(run.stdout + run.stderr);
    console.error(`blood ${name} failed`);
    process.exit(1);
  }
  const last = run.stdout.trim().split('\n').at(-1);
  console.log(`blood ${name}: ${last || 'ok'}`);
}

/** Whether a piece of advice is about a function that stands for JavaScript. */
function isBinding(advice) {
  const [path, line] = advice.split(':');
  const text = readFileSync(`${cwd}${path}`, 'utf8').split('\n');
  return BINDING.test(text.slice(Number(line) - 1).join('\n'));
}

const STEPS = ['check', 'lint', 'test', 'js'];
const [step, ...rest] = process.argv.slice(2);
const only = STEPS.includes(step) ? step : undefined;
/** The packages to look at, or none for all of them. */
const names = only || !step ? rest : [step, ...rest];
const folders = names.map((name) => `packages/${name.replaceAll('.', '/')}/`);

const steps = {
  check: () => pass('check', blood('check')),
  lint() {
    const run = blood('lint');
    const found = (run.stdout + run.stderr)
      .split('\n')
      .filter((line) => line.includes(' lint['));
    const kept = found.filter((line) => {
      if (folders.length && !folders.some((path) => line.startsWith(path)))
        return false;
      const code = line.match(/ lint\[(\w+)\]/)[1];
      if (UNSEEN.includes(code) && isBinding(line)) return false;
      return !Object.entries(EXCUSED).some(
        ([path, codes]) => line.startsWith(path) && codes.includes(code)
      );
    });
    if (kept.length || run.status > 1 || (run.status && !found.length)) {
      console.error(kept.join('\n') || run.stdout + run.stderr);
      console.error(`blood lint: ${kept.length} to fix`);
      process.exit(1);
    }
    console.log('blood lint: ok');
  },
  test() {
    const tested = names.filter((_, i) =>
      globSync(`${folders[i]}**/*.blood`, { cwd }).some((path) =>
        /^test "/m.test(readFileSync(`${cwd}${path}`, 'utf8'))
      )
    );
    if (names.length && !tested.length) return;
    const which = tested.map((name) => `${name}.*`);
    // Without this, Blood refuses to run more than 500 tests at once.
    pass('test', blood('test', '--all-reaching', ...which));
  },
  // What our compiler makes of the packages, against JavaScript's own answers.
  js() {
    const tests = globSync(
      folders.length
        ? folders.map((path) => `${path}**/test/*.test.mjs`)
        : [
            'tools/bloodjs/test/*.test.mjs',
            'tools/ui/*.test.mjs',
            'packages/**/test/*.test.mjs',
          ],
      { cwd }
    );
    if (!tests.length) return;
    const run = spawnSync(process.execPath, ['--test', AT_ONCE, ...tests], {
      cwd,
      env,
      stdio: 'inherit',
    });
    if (run.status !== 0) process.exit(1);
  },
};

for (const [name, run] of Object.entries(steps))
  if (!only || only === name) run();
