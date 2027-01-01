// Runs one Blood program twice, natively and as JavaScript, and compares what both say after each step. The app and the
// website are made from the same code by two compilers, and both have to do the same.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import {
  closeSync,
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { copyPackages, folder, workspaceOf } from './packages.mjs';
import { showAll } from './shown.mjs';

const packages = fileURLToPath(new URL('../../../packages', import.meta.url));
const kept = fileURLToPath(new URL('../kept.mjs', import.meta.url));
const compiler = fileURLToPath(new URL('../bloodjs', import.meta.url));
/** What to provide for `std.tasks.Tasks`. */
export const IN_ORDER = 'std.tasks.Tasks.Deterministic';
const caps =
  '[.Fs, .Net, .Process, .Env, .Stdio, .Tty, .Clock, .Random, .Scheduler]';

/** What a program says goes through these. Each line is written at once, so one that stops has said how far it came. */
const said = `namespace twins
pub shareable service Out {
    /// Begins a step, and says what happens in it.
    fn step(doing: str)
    /// Something that is so now, by name.
    fn say(what: str, text: str)
}
pub layer Lines: Out needs { std.sys.Stdio } {
    let steps: std.sync.Mutex<u64> = std.sync.Mutex.new(0u64)
    fn step(doing: str) { write("#\${std.sync.Mutex.with(steps, |mut n: u64| -> u64 { n += 1; n })}", doing) }
    fn say(what: str, text: str) { write(what, text) }
}
priv fn write(what: str, text: str) needs { std.sys.Stdio } {
    std.sys.Stdio.write_out("$what \${text.replace("\\\\", "\\\\\\\\").replace("\\n", "\\\\n")}\\n") ?? ()
}
`;

/** Reads the seed, how many steps to make, and what the test gives besides. Later layers can need those before them. */
const main = (layers = []) => `
pub fn main() -> () needs { std.sys.Stdio } fails { std.sys.IoError, std.Malformed, std.Overflow } {
    let asked = std.sys.Stdio.read_all_bytes(1000000000)?.to_str()?.splitn(" ", 3)
    let seed = std.text.parse_u64(asked[0])?
    let steps = std.text.parse_u64(asked[1])?
    let r = std.rand.seeded(seed)
    ${['twins.Lines', layers].flat().reduceRight((inner, own) => `provide { ${own} } { ${inner} }`, 'play(mut r, steps, asked[2])')}
}
`;
const words = new URL('words.mjs', import.meta.url);
const inNode = (
  space
) => `Object.assign(globalThis, { IS_APP: process.argv[2] !== 'website' });
await import('${words}');
const { main } = await import('./fast/${folder(space)}.js');
const { stdio } = await import('./fast/blood-runtime.js');
await main(stdio);
`;

/**
 * Takes a file of Blood: its `namespace`, in one of our packages or in `demo`, and a function
 *
 *     pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out } { .. }
 *
 * It does as many steps as it is told and chooses what to do with `r`. `twins.Out.step(..)` says what comes next, and
 * `twins.Out.say("state", "$state")` what has to be the same after it. `twins.Out.say("problem", ..)` is for what must
 * never be so. Gives a function that plays both builds with the same seed. It fails at the first difference, and at the
 * first problem. When lines are different on purpose, its `alike` takes one and gives what has to be the same. Natively
 * everything is the app, which can do more than a website. With `isWebsite` the JavaScript plays alone, as a website, and
 * only a problem counts. Gives all that was said.
 *
 * - `uses`: our packages that the file needs, besides its own.
 * - `layers`: what to provide for `play`, such as `page.Desk`. It may use `seed`. In a list, each can need the ones
 *   before it, and takes the place of what they have for the same service.
 * - `tests`: files of tests that the file uses too, such as `page/person_tests.blood`, or whole folders of them.
 * - `shown`: lets `"$x"` write every type of ours. It holds the types that can't be written as they are, with what to
 *   write instead, where `x` is the value: `{ 'json.Value': 'x.write()' }`.
 * - `open`: functions of our packages that aren't public and that the file calls anyway, by their whole names.
 */
export function twins(
  source,
  uses = [],
  { layers, tests = [], shown, open = [] } = {}
) {
  const [, space] = /^namespace ([\w.]+)/m.exec(source);
  const dir = mkdtempSync(join(tmpdir(), 'twins-'));
  after(() => rmSync(dir, { recursive: true }));
  const home = packageOf(space);
  const { members, deps } = copyPackages(
    [...uses, ...(home ? [home, ...ours(forTests(home))] : []), 'js'],
    dir,
    caps
  );
  const put = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  const all = ['twins', ...members];
  if (home) addTo(join(dir, folder(home), 'package.blood'));
  else {
    all.push('demo');
    put(
      'demo/package.blood',
      `Package { name: "demo", caps: ${caps}, deps: [Dep { name: "twins", caps: [.Stdio] }, ${deps}] }\n`
    );
  }
  put('workspace.blood', workspaceOf(all));
  put(
    'twins/package.blood',
    'Package { name: "twins", caps: [.Stdio], deps: [] }\n'
  );
  put('twins/twins.blood', said);
  addTests(tests, put);
  put(`${folder(space)}/twins_play.blood`, `${source}\n${main(layers)}`);
  if (shown) showAll(dir, shown);
  openAll(dir, open);
  put('run.mjs', inNode(space));

  const entry = `${space}.main`;
  const build = (with_, ...args) =>
    promisify(execFile)(process.execPath, [kept, with_, 'build', ...args], {
      cwd: dir,
      maxBuffer: 1 << 28,
    });
  const own = execFileSync(compiler, ['--path'], { encoding: 'utf8' }).trim();
  const builds = Promise.all([
    build('blood', entry, '--dev', '-o', 'program'),
    build(own, entry, '--emit', 'js', '--fast', '-o', 'fast'),
  ]);
  // Whoever plays hears of a failure.
  builds.catch(() => {});

  return async ({
    seed,
    steps,
    given = '',
    seconds = 300,
    alike,
    isWebsite = false,
  }) => {
    await builds;
    const place = mkdtempSync(join(dir, 'run-'));
    const asked = join(place, 'asked.txt');
    writeFileSync(asked, `${seed} ${steps} ${given}`);
    const run = (command, args, name) =>
      hear(command, args, { asked, to: join(place, name), seconds });
    const program = [join(dir, 'run.mjs'), isWebsite ? 'website' : 'app'];
    const [js, native] = await Promise.all([
      run(process.execPath, program, 'javascript.txt'),
      isWebsite ? undefined : run(join(dir, 'program'), [], 'native.txt'),
    ]);
    if (process.env.KEEP)
      cpSync(place, process.env.KEEP, { recursive: true, force: true });
    const problem = compare(native, js, alike);
    if (problem)
      assert.fail(`With the seed ${seed} and ${steps} steps, ${problem}`);
    return (native ?? js).text;
  };

  /** Lets a package of ours be built with its tests and with what these may do and use. */
  function addTo(path) {
    const more = ['Dep { name: "twins", caps: [.Stdio] }', forTests(home)];
    const text = readFileSync(path, 'utf8')
      .replace(/^ *test_(caps|deps): .*\n/gm, '')
      .replace(/caps: \[[^\]]*\]/g, `caps: ${caps}`)
      .replace(/deps: \[/, `deps: [${more.filter(Boolean).join(', ')}, `);
    writeFileSync(path, text);
  }
}

/** What a package of ours writes down to use in its tests only. */
function forTests(name) {
  const path = join(packages, folder(name), 'package.blood');
  return /^ *test_deps: \[(.*)\]$/m.exec(readFileSync(path, 'utf8'))?.[1];
}
/** The names of our own packages among dependencies. Blood's say where they come from. */
const ours = (deps = '') =>
  [...deps.matchAll(/Dep \{ name: "([^"]+)"([^}]*)\}/g)]
    .filter(([, , more]) => !more.includes('source:'))
    .map(([, name]) => name);

/** Makes functions public in the copies of our packages. */
function openAll(dir, names) {
  for (const path of names.length ? globSync(`${dir}/**/*.blood`) : []) {
    const text = readFileSync(path, 'utf8');
    const space = /^namespace ([\w.]+)/m.exec(text)?.[1];
    const open = text.replaceAll(/^(?:priv )?fn (\w+)/gm, (own, name) =>
      names.includes(`${space}.${name}`) ? `pub fn ${name}` : own
    );
    if (open !== text) writeFileSync(path, open);
  }
}

/** The package of ours that holds a namespace, if one does. */
export function packageOf(space) {
  for (
    let name = space;
    name;
    name = name.slice(0, Math.max(0, name.lastIndexOf('.')))
  )
    if (existsSync(join(packages, folder(name), 'package.blood'))) return name;
}

/** Adds the tests that the program uses, as ordinary files whose names it can use too. The others stay behind. */
function addTests(tests, put) {
  const inFolder = (own) =>
    globSync(`${own}/**/*_tests.blood`, { cwd: packages });
  const names = tests.flatMap((own) =>
    own.endsWith('.blood') ? own : inFolder(own)
  );
  for (const name of names)
    put(
      name.replace(/\.blood$/, '_too.blood'),
      readFileSync(join(packages, name), 'utf8')
        .replaceAll(/^priv /gm, '')
        // Threads do things in any order. These tasks do them one after another.
        .replaceAll('std.tasks.PoolTasks', IN_ORDER)
    );
}

/** Runs a program to its end, and gives what it said and why it stopped. */
async function hear(command, args, { asked, to, seconds }) {
  const [input, output] = [openSync(asked), openSync(to, 'w')];
  const child = spawn(command, args, {
    stdio: [input, output, 'pipe'],
    timeout: seconds * 1000,
  });
  let complaint = '';
  child.stderr.setEncoding('utf8').on('data', (text) => (complaint += text));
  const [status, signal] = await new Promise((done, failed) =>
    child.on('error', failed).on('close', (...how) => done(how))
  );
  closeSync(input);
  closeSync(output);
  const why =
    signal === 'SIGTERM'
      ? `was still at work after ${seconds} seconds`
      : status || signal
        ? `stopped with ${signal ?? status}: ${complaint.trim().slice(0, 2000)}`
        : undefined;
  return { text: readFileSync(to, 'utf8'), why };
}

/** Says where two runs part, or nothing when they say the same to their end. Without a native one, only problems count. */
function compare(native, js, alike = (line) => line) {
  const both = [
    ['the native program', native],
    ['JavaScript', js],
  ];
  const stops = both.flatMap(([who, run]) =>
    run?.why ? [`${who} ${run.why}`] : []
  );
  const b = js.text.split('\n');
  const a = native?.text.split('\n') ?? b;
  const same = (line = '') => alike(withoutPlaces(line));
  const isProblem = (line) => line.startsWith('problem ');
  const at = a.findIndex(
    (line, i) => isProblem(line) || (line !== b[i] && same(line) !== same(b[i]))
  );
  if (at < 0) return stops.join('\n') || undefined;
  const isStep = (line) => line.startsWith('#');
  const before = a.slice(0, at).filter(isStep);
  const where = before.length ? `in step ${before.at(-1)}` : 'at the start';
  return [
    ...(isProblem(a[at])
      ? [`something is wrong ${where}`, a[at].slice(0, 2000)]
      : [`the two part ${where}`, ...parted(same(a[at]), same(b[at]))]),
    ...stops,
    ...(before.length > 1 ? ['Before that:', ...before.slice(-6, -1)] : []),
  ].join('\n');
}

// Places in a text are bytes natively and units of UTF-16 in JavaScript. Beside a text that isn't plain ASCII these fields
// say nothing, so a program says itself what lies there.
const PLACES = /\b(from|to|at|start|end|pos|anchor|head|offset|size): \d+/g;
const withoutPlaces = (line) =>
  /[^\0-\x7f]/.test(line) ? line.replaceAll(PLACES, '$1: _') : line;

/** The first place where two lines differ, with what is around it. */
function parted(a, b, around = 160) {
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  const from = Math.max(0, at - around);
  const part = (line) =>
    `${from ? '…' : ''}${line.slice(from, at + around)}${line.length > at + around ? '…' : ''}`;
  const name = (line) => line.slice(0, line.indexOf(' '));
  const is = name(a) === name(b) ? `${name(a)}, after ${at} characters` : '';
  return [
    ...(is ? [is] : []),
    `  natively:   ${part(a) || '(nothing)'}`,
    `  JavaScript: ${part(b) || '(nothing)'}`,
  ];
}
