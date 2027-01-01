// Plays the same scenes in the original and in the new version, and says where they differ.
//
//   pnpm compare:app                  all scenes
//   pnpm compare:app toolbar          those whose name, or whose group's name, has that word
//   pnpm compare:app sidebar top-bar  those that have one of these words
//   pnpm compare:app --list           only says which scenes there are
//
// See README.md for the other options and how to write a scene.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, homedir, loadavg } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { serveApp, serveOurs } from './app/server.mjs';
import { openBrowser } from './browser.mjs';
import { compare } from './difference.mjs';
import { openKept } from './kept.mjs';
import { original } from './original.mjs';
import { play } from './play.mjs';
import { explore, randomScene, randomScenes, recipe } from './random.mjs';
import { loadScenes } from './scenes.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

const { values: options, positionals: words } = parseArgs({
  allowPositionals: true,
  options: {
    original: { type: 'string', default: original.url },
    new: { type: 'string', default: 'http://localhost:9463' },
    same: { type: 'boolean' },
    pages: { type: 'string' },
    results: { type: 'string' },
    list: { type: 'boolean' },
    full: { type: 'boolean' },
    keep: { type: 'boolean' },
    without: { type: 'string', multiple: true },
    unchecked: { type: 'boolean' },
    fresh: { type: 'boolean' },
    random: { type: 'string' },
  },
});
original.url = options.original;
const { unchecked } = options;
/** Parts of the page that don't count in this run, as one selector. */
const without = options.without?.join(', ');

// `top-bar` is the name of a file, and the group is called “top bar”.
// A name may be copied from a report, where › stands behind the group.
const plain = (text) =>
  text
    .toLowerCase()
    .replaceAll(/-| ›/g, ' ')
    .replaceAll(/ +/g, ' ');
const scenes = (await loadScenes()).filter(({ name, group }) =>
  words.length
    ? words.some((word) => plain(`${group} ${name}`).includes(plain(word)))
    : !options.random
);
for (const word of words) {
  const number = /^random (\d+)$/.exec(plain(word))?.[1];
  if (number) scenes.push(randomScene(Number(number)));
}
if (options.random) scenes.push(...randomScenes(Number(options.random)));
if (!scenes.length) {
  console.error(
    `No scene is called “${words.join('” or “')}”. --list shows all.`
  );
  process.exit(1);
}
if (options.list) {
  let last;
  for (const { group, name } of scenes) {
    if (group !== last) console.log(`\n${group}`);
    last = group;
    console.log(`  ${name}`);
  }
  console.log(`\n${scenes.length} scenes`);
  process.exit();
}

const results =
  options.results ??
  join(
    process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page'),
    'compare',
    basename(dirname(root))
  );
const isForApp = scenes.some((scene) => scene.app);
const app = isForApp && (await serveApp());
const ours = options.same ? app : isForApp && (await serveOurs());
const sides = [
  {
    name: 'original',
    url: options.original,
    app,
    start: 'pnpm original:build:web && pnpm original:preview',
  },
  {
    name: 'new',
    url: options.same ? options.original : options.new,
    app: ours,
    start: 'pnpm dev',
  },
];
const isForWeb = scenes.some((scene) => !scene.app);
for (const { name, url, start } of isForWeb ? sides : []) {
  const isThere = await fetch(url).then(
    (response) => response.ok,
    () => false
  );
  if (!isThere) {
    console.error(
      `Nothing answers at ${url}, where the ${name} version should be. \`${start}\` starts it.`
    );
    process.exit(1);
  }
}

/** What the original showed in earlier runs. With --same, both sides have to play. */
const kept = options.same
  ? undefined
  : await openKept(options.original, { without, unchecked }, options.fresh);

// As many browsers as the machine has room for, since others may work on it too.
const room = Math.round(availableParallelism() - loadavg()[0]);
const pages = Number(options.pages ?? Math.max(4, Math.min(10, room)));
const file = (text) =>
  text
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '');

/** A capture as one text. */
const inWords = ({ parts }) =>
  Object.entries(parts)
    .filter(([, lines]) => lines.length)
    .map(([name, lines]) => `# ${name}\n${lines.join('\n')}\n`)
    .join('\n');

/** Why a play ended early. If something never came, what that was. */
function why({ message }) {
  const [first, ...more] = message.split('\n').map((line) => line.trim());
  const awaited = more.find((line) => line.startsWith('- waiting for'));
  return awaited ? `${first.replace(/\.$/, '')} ${awaited.slice(2)}` : first;
}

/** Both plays of a scene, compared, in words. */
function report(scene, [original, other]) {
  const folder = join(results, file(scene.group), file(scene.name));
  rmSync(folder, { recursive: true, force: true });
  const said = [];
  let different = 0;
  const count = Math.max(original.captures.length, other.captures.length);
  for (let i = 0; i < count; i++) {
    const a = original.captures[i];
    const b = other.captures[i];
    const difference = a && b && compare(a, b);
    const name = (a ?? b).name;
    const path = join(folder, `${i + 1}-${file(name)}`);
    if (options.keep) {
      mkdirSync(folder, { recursive: true });
      for (const [side, capture] of [
        ['original', a],
        ['new', b],
      ])
        if (capture) writeFileSync(`${path}.${side}.txt`, inWords(capture));
      if (a) writeFileSync(`${path}.original.png`, a.picture);
    }
    if (a && b && !difference) continue;
    different++;
    mkdirSync(folder, { recursive: true });
    said.push('', `${scene.group} › ${scene.name} › ${name}`);
    if (scene.isRandom)
      said.push(...recipe(scene, original.captures).map((one) => `  ${one}`));
    if (difference) {
      said.push(...difference.said.map((line) => `  ${line}`));
      writeFileSync(`${path}.differences.txt`, difference.full.join('\n'));
      if (options.full)
        said.push(...difference.full.map((line) => `    ${line}`));
    } else said.push(`  The ${a ? 'new' : 'original'} version never got here.`);
    for (const [side, capture] of [
      ['original', a],
      ['new', b],
    ]) {
      if (!capture) continue;
      writeFileSync(`${path}.${side}.png`, capture.picture);
      said.push(`  ${side.padEnd(14)}${path}.${side}.png`);
    }
    if (difference?.picture) {
      writeFileSync(`${path}.difference.png`, difference.picture.shown);
      said.push(`  ${'difference'.padEnd(14)}${path}.difference.png`);
    }
  }
  const failures = [
    ['original', original],
    ['new', other],
  ].flatMap(([side, { failure }]) =>
    failure ? [{ side, reason: why(failure), picture: failure.picture }] : []
  );
  if (failures.length) {
    const [first, second] = failures;
    said.push('', `${scene.group} › ${scene.name}`);
    if (first.reason === second?.reason)
      said.push(`  Both versions stopped: ${first.reason}`);
    else
      for (const { side, reason } of failures)
        said.push(`  The ${side} version stopped: ${reason}`);
    mkdirSync(folder, { recursive: true });
    for (const { side, picture } of failures) {
      if (!picture) continue;
      const path = join(folder, `stopped.${side}.png`);
      writeFileSync(path, picture);
      said.push(`  ${side.padEnd(14)}${path}`);
    }
  }
  return {
    said,
    different,
    captures: count,
    failed: original.failure || other.failure,
    // With --same, the original plays twice, and may never differ.
    isMeant: Boolean(scene.differs && !options.same && !original.failure),
  };
}

const started = performance.now();
const tasks = scenes.flatMap((scene) =>
  scene.isRandom ? [{ scene }] : sides.map((_, index) => ({ scene, index }))
);
const plays = new Map(scenes.map((scene) => [scene, []]));
const totals = { scenes: 0, captures: 0, different: 0, failed: 0, kept: 0 };

const isSame = ([a, b]) =>
  !a.failure &&
  !b.failure &&
  a.captures.length === b.captures.length &&
  a.captures.every((capture, i) => !compare(capture, b.captures[i]));

/** Scenes that differ on purpose, by their group and the reason. */
const meant = new Map();

function count(scene, { said, different, captures, failed, isMeant }) {
  totals.captures += captures;
  const isSame = !different && !failed;
  if (isMeant && isSame)
    said.push(
      '',
      `${scene.group} › ${scene.name}`,
      '  It’s the same now, so it needs no `differs` any more.'
    );
  if (isSame) totals.scenes++;
  else if (isMeant) {
    const about = `${scene.group}: ${scene.differs}`;
    meant.set(about, (meant.get(about) ?? 0) + 1);
    if (!options.full) return;
  } else if (failed) totals.failed++;
  else totals.different++;
  if (said.length) console.log(said.join('\n'));
}

const hosts = ['localhost', ...sides.map(({ url }) => new URL(url).hostname)];
async function lane() {
  const own = await openBrowser([...new Set(hosts)]);
  const playIn = (scene, index) => {
    const side = sides[index];
    return play(scene, scene.app ? { ...side, ...side.app } : side, {
      ...own,
      without,
      unchecked,
    });
  };
  async function playOriginal(scene) {
    const shown = await playIn(scene, 0);
    kept?.keep(scene, shown);
    return shown;
  }
  /** Both versions of a scene, and the first moment that differs. */
  async function playBoth(scene) {
    const both = [await playIn(scene, 0), await playIn(scene, 1)];
    if (isSame(both)) return { both };
    const [a, b] = both.map(({ captures }) => captures);
    const at = a.findIndex((one, i) => !b[i] || compare(one, b[i]));
    return { both, at: at < 0 ? a.length : at };
  }
  for (let task; (task = tasks.shift()); ) {
    if (task.scene.isRandom) {
      const found = await explore(task.scene, playBoth);
      count(found.scene, report(found.scene, found.both));
      continue;
    }
    const { scene, index } = task;
    const both = plays.get(scene);
    both[index] = index
      ? await playIn(scene, index)
      : (kept?.find(scene) ?? (await playOriginal(scene)));
    if (!both[0] || !both[1]) continue;
    plays.delete(scene);
    // Only what the original shows now can say that something differs.
    if (both[0].isKept && !isSame(both)) both[0] = await playOriginal(scene);
    if (both[0].isKept) totals.kept++;
    count(scene, report(scene, both));
  }
  await own.browser.close();
}
await Promise.all(
  Array.from({ length: Math.min(pages, tasks.length) }, () => lane())
);

for (const one of new Set([app, ours])) if (one) one.close();
kept?.tidy();

const seconds = ((performance.now() - started) / 1000).toFixed(1);
const onPurpose = [...meant.values()].reduce((sum, one) => sum + one, 0);
const parts = [
  `${totals.scenes} of ${scenes.length} scenes are the same`,
  totals.different && `${totals.different} differ`,
  totals.failed && `${totals.failed} stopped early`,
  onPurpose && `${onPurpose} differ on purpose`,
].filter(Boolean);
console.log(
  `\n${parts.join(', ')}. ${totals.captures} captures of each version in ${seconds} s.`
);
if (totals.kept)
  console.log(
    `What the original shows in ${totals.kept} of them is from an earlier run.`
  );
if (onPurpose) {
  console.log('On purpose, and --full shows how:');
  for (const [about, number] of meant) console.log(`  ${number} in ${about}`);
}
if (without) console.log(`Left out of this run: ${without}`);
if (unchecked) console.log('All writing checks were off in this run.');
process.exitCode = totals.different || totals.failed ? 1 : 0;
