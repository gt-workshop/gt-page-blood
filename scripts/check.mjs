// Runs all that has to be right before a merge, the quick parts first, and stops at the first mistake.
//
//   pnpm check                          everything
//   pnpm check types unit               only these parts
//   pnpm check --list                   only says which parts there are
//   pnpm check:changed                  what the changes since the last common commit with origin/main can break
//   pnpm check:changed --list           only says what that is
//   pnpm check --since HEAD~2 unit      the same since another commit, and only this part of it
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs, styleText } from 'node:util';
import { affected, changedFiles, readPackages } from './changed.mjs';

const pnpm = (...args) => ['pnpm', ...args];
const blood = (...args) => pnpm('check:blood', ...args);

/** The parts by name, with their commands. The tests of the packages get names if not all of them have to run. */
const PARTS = {
  types: {
    says: 'the types and the ownership of all Blood code',
    run: () => [blood('check')],
  },
  lint: {
    says: 'advice on all code, its format, and what messages say',
    run: () => [blood('lint'), pnpm('lint:js'), pnpm('check:errors')],
  },
  tools: {
    says: 'tests of our scripts and tools',
    run: () => [pnpm('test:tools')],
  },
  compiler: {
    says: 'tests in Blood of our compiler to JavaScript',
    run: () => [['tools/bloodjs/bloodjs', '--test']],
  },
  unit: {
    says: 'tests in Blood, which run natively',
    run: (names) => [blood('test', ...names)],
  },
  npm: {
    says: 'gt-grader: types, tests, size, quality and its packages',
    run: () => [
      pnpm('--filter', 'gt-grader', 'check'),
      pnpm('check:package'),
      ['node', 'scripts/compare-grader.mjs'],
    ],
  },
  web: {
    says: 'the websites: lint, types, production builds and tests',
    run: () => [pnpm('--filter', 'gt-page-web', 'check')],
  },
  app: {
    says: 'the app for computers: lint, types and tests of its packaging',
    run: () => [pnpm('--filter', 'gt-page-native', 'check')],
  },
  js: {
    says: 'tests in JavaScript, many of them beside the original',
    run: (names) => [blood('js', ...names)],
  },
};

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    list: { type: 'boolean' },
    changed: { type: 'boolean' },
    since: { type: 'string' },
  },
});
const root = fileURLToPath(new URL('..', import.meta.url));
const since = values.since ?? (values.changed && 'origin/main');
const needed = since && affected(changedFiles(root, since), readPackages(root));

/** The packages whose tests a part runs: none means all, and `undefined` that the part has nothing to do. */
function namesFor(part) {
  const what = needed ? needed[part] : true;
  if (Array.isArray(what)) return what.length ? what : undefined;
  return what ? [] : undefined;
}

const wanted = positionals.length ? positionals : Object.keys(PARTS);
const unknown = wanted.find((name) => !PARTS[name]);
if (unknown || values.list) {
  if (unknown) console.error(`There is no part ${unknown}. These are there:`);
  for (const [name, { says }] of Object.entries(PARTS)) {
    const names = namesFor(name);
    const which = names ? names.join(' ') : 'nothing to do';
    console.log(`  ${name.padEnd(8)} ${says}${which && `: ${which}`}`);
  }
  process.exit(unknown ? 1 : 0);
}

const clock = (ms) => {
  const seconds = Math.round(ms / 1000);
  return seconds < 60
    ? `${seconds} s`
    : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
};

const took = [];
const skipped = [];
let failed;
for (const name of wanted) {
  const names = namesFor(name);
  if (!names) skipped.push(name);
  if (!names || failed) continue;
  const started = performance.now();
  for (const words of PARTS[name].run(names)) {
    const command = words.join(' ');
    console.log(`\n${styleText('bold', name)} ${command}`);
    // On Windows only the shell finds `pnpm`. None of our names means anything to it.
    const options = { cwd: root, stdio: 'inherit', shell: true };
    const run = spawnSync(command, options);
    if (run.status === 0) continue;
    failed = name;
    break;
  }
  took.push(`  ${name.padEnd(8)} ${clock(performance.now() - started)}`);
}

console.log(['', ...took].join('\n'));
if (skipped.length)
  console.log(`  Nothing since ${since} can break ${skipped.join(', ')}.`);
if (failed) {
  console.error(`\n${failed} failed. \`pnpm check ${failed}\` runs it again.`);
  process.exitCode = 1;
}
