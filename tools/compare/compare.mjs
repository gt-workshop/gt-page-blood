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
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildApp } from './app/build.mjs';
import { buildOurs, serveApp, serveOurs } from './app/server.mjs';
import { openBrowser } from './browser.mjs';
import { on } from './devices.mjs';
import { compare } from './difference.mjs';
import { get } from './get.mjs';
import { openKept } from './kept.mjs';
import { known } from './known.mjs';
import { original } from './original.mjs';
import { play } from './play.mjs';
import { touchScene } from './random-finger.mjs';
import { googleScene } from './random-google.mjs';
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
    'random-google': { type: 'string' },
    on: { type: 'string', multiple: true },
    part: { type: 'string' },
    build: { type: 'boolean' },
    built: { type: 'boolean' },
  },
});
original.url = options.original;
const { unchecked } = options;
if (options.build) {
  await buildApp();
  buildOurs();
  process.exit();
}
/** Parts of the page that don't count in this run, as one selector. */
const without = options.without?.join(', ');

// `top-bar` is the name of a file, and the group is called “top bar”.
// A name may be copied from a report, where › stands behind the group.
const plain = (text) =>
  text
    .toLowerCase()
    .replaceAll(/-| ›/g, ' ')
    .replaceAll(/ +/g, ' ');
let scenes = (await loadScenes()).filter(({ name, group }) =>
  words.length
    ? words.some((word) => plain(`${group} ${name}`).includes(plain(word)))
    : !options.random && !options['random-google']
);
if (options.on) scenes = options.on.flatMap((name) => on(name, scenes));
for (const word of words) {
  const [, name, number] =
    /^random (?:on a ([a-z ]+) )?(\d+)$/.exec(plain(word)) ?? [];
  if (name) scenes.push(touchScene(Number(number), name));
  else if (number) scenes.push(randomScene(Number(number)));
  const [, google] = /^random google (\d+)$/.exec(plain(word)) ?? [];
  if (google) scenes.push(googleScene(Number(google)));
}
if (options.random)
  for (const name of options.on ?? [undefined])
    scenes.push(
      ...randomScenes(
        Number(options.random),
        name && ((number) => touchScene(number, name))
      )
    );
if (options['random-google'])
  scenes.push(...randomScenes(Number(options['random-google']), googleScene));
if (!scenes.length) {
  console.error(
    `No scene is called “${words.join('” or “')}”. --list shows all.`
  );
  process.exit(1);
}
// If there are fewer scenes than parts, some parts have none, and nothing to say.
if (options.part) {
  const [part, of] = options.part.split('/').map(Number);
  scenes = scenes.filter((_, i) => i % of === part - 1);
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
const ours = options.same ? app : isForApp && (await serveOurs(options.built));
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
  const isThere = await get(url).then(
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

/** Why a scene may differ, if somebody has written that down for it, or for what chance and fingers find again and again. */
const reasonFor = (scene, original, moments) =>
  (!original.failure && scene.differs) ||
  ((scene.isRandom || scene.device) && known(scene, moments)) ||
  undefined;

/** Both plays of a scene, compared: what each moment that differs has to say, and its pictures by their names. */
function report(scene, [original, other]) {
  const folder = join(results, file(scene.group), file(scene.name));
  rmSync(folder, { recursive: true, force: true });
  const full = `${scene.group} › ${scene.name}`;
  const moments = [];
  function add(moment, made, parts) {
    mkdirSync(folder, { recursive: true });
    const said = [];
    const pictures = {};
    moments.push({ scene: full, moment, recipe: made, parts, said, pictures });
    return {
      say: (...lines) => said.push(...lines),
      show(name, path, picture) {
        writeFileSync(path, picture);
        pictures[name] = path;
      },
    };
  }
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
    const made = scene.isRandom && recipe(scene, original.captures);
    const { say, show } = add(name, made || undefined, difference?.parts);
    if (difference) {
      say(...difference.said);
      writeFileSync(`${path}.differences.txt`, difference.full.join('\n'));
      if (options.full) say(...difference.full.map((line) => `  ${line}`));
    } else say(`The ${a ? 'new' : 'original'} version never got here.`);
    if (a) show('original', `${path}.original.png`, a.picture);
    if (b) show('new', `${path}.new.png`, b.picture);
    if (difference?.picture)
      show('difference', `${path}.difference.png`, difference.picture.shown);
  }
  const different = moments.length;
  const failures = [
    ['original', original],
    ['new', other],
  ].flatMap(([side, { failure }]) =>
    failure ? [{ side, reason: why(failure), picture: failure.picture }] : []
  );
  // Not everything that somebody can do with a mouse can be done on a phone.
  const hasEnded =
    scene.device &&
    !different &&
    failures.length === 2 &&
    failures[0].reason === failures[1].reason;
  if (failures.length && !hasEnded) {
    const [first, second] = failures;
    const { say, show } = add();
    if (first.reason === second?.reason)
      say(`Both versions stopped: ${first.reason}`);
    else
      for (const { side, reason } of failures)
        say(`The ${side} version stopped: ${reason}`);
    for (const { side, picture } of failures)
      if (picture) show(side, join(folder, `stopped.${side}.png`), picture);
  }
  return {
    moments,
    different,
    captures: count,
    hasEnded: hasEnded && failures[0].reason,
    failed: !hasEnded && (original.failure || other.failure),
    // With --same, the original plays twice, and may never differ.
    reason: options.same ? undefined : reasonFor(scene, original, moments),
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

/** Every moment that differs, and the scenes that do so on purpose, by their group and the reason. */
const found = [];
const meant = new Map();
/** Scenes that can't go on on a device, in both versions alike. What they showed until then is the same. */
const ended = [];

function count(scene, result) {
  const { moments, different, captures, failed, reason, hasEnded } = result;
  totals.captures += captures;
  if (hasEnded) ended.push(`${scene.group} › ${scene.name}: ${hasEnded}`);
  const isSame = !different && !failed;
  // On a phone, a scene may not get as far as to what differs.
  if (reason && isSame && !scene.device)
    moments.push({
      scene: `${scene.group} › ${scene.name}`,
      said: ['It’s the same now, so it needs no `differs` any more.'],
      pictures: {},
    });
  if (isSame) totals.scenes++;
  else if (reason) {
    const about = `${scene.group}: ${reason}`;
    meant.set(about, (meant.get(about) ?? 0) + 1);
    if (!options.full) return;
  } else if (failed) totals.failed++;
  else totals.different++;
  for (const one of moments) {
    const { scene: full, moment, recipe: made = [], said, pictures } = one;
    console.log(`\n${[full, moment].filter(Boolean).join(' › ')}`);
    for (const line of [...made, ...said]) console.log(`  ${line}`);
    for (const [name, path] of Object.entries(pictures))
      console.log(`  ${name.padEnd(14)}${path}`);
  }
  found.push(...moments);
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
      const { scene, both } = await explore(task.scene, playBoth);
      count(scene, report(scene, both));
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
  ended.length && `${ended.length} of these can’t be played to their end there`,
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
if (ended.length && options.full) {
  console.log('Ended in both versions at the same step:');
  for (const one of ended) console.log(`  ${one}`);
}
if (without) console.log(`Left out of this run: ${without}`);
if (unchecked) console.log('All writing checks were off in this run.');
process.exitCode = totals.different || totals.failed ? 1 : 0;

// For ./together.mjs, which puts the results of several runs into one report.
mkdirSync(results, { recursive: true });
writeFileSync(
  join(results, 'results.json'),
  JSON.stringify({
    scenes: scenes.length,
    same: totals.scenes,
    different: totals.different,
    failed: totals.failed,
    captures: totals.captures,
    seconds: Number(seconds),
    part: options.part,
    meant: [...meant],
    ended,
    found: found.map((one) => ({
      ...one,
      pictures: Object.fromEntries(
        Object.entries(one.pictures).map(([name, path]) => [
          name,
          relative(results, path),
        ])
      ),
    })),
  })
);
