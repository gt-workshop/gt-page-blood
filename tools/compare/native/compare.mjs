// Plays the scenes of the original's app in a native window too, and says where the two differ.
//
//   pnpm compare:native                all scenes that a native window can play
//   pnpm compare:native looks sidebar  those whose name, or whose group's name, has one of these words
//   pnpm compare:native --list         only says which scenes there are, and which can't be played
//
// See ../README.md for the other options.
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism, homedir, loadavg, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { serveApp } from '../app/server.mjs';
import { openKept } from '../kept.mjs';
import { loadScenes } from '../scenes.mjs';
import { buildProgram } from './build.mjs';
import { openBrowser, playInChrome } from './chrome.mjs';
import { makeHome } from './home.mjs';
import { NotPlayed, person } from './person.mjs';
import { comparePictures } from './pictures.mjs';
import { below, called, comparePlaces, rectsOf } from './places.mjs';
import { NativeWindow } from './window.mjs';
import { World } from './world.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const { values: options, positionals: words } = parseArgs({
  allowPositionals: true,
  options: {
    pages: { type: 'string' },
    results: { type: 'string' },
    list: { type: 'boolean' },
    full: { type: 'boolean' },
    keep: { type: 'boolean' },
    fresh: { type: 'boolean' },
    without: { type: 'string', multiple: true },
    program: { type: 'string' },
    resources: { type: 'string' },
  },
});
/** Classes of elements that don't count in this run. */
const without = (options.without ?? []).flatMap((list) => list.split(','));

/** What a scene needs that a native window doesn't have yet, or never will. */
const WORLDS = [
  ...['phone', 'google', 'system', 'media'],
  ...['address', 'installers', 'scale'],
];
/** What a scene says about the app that counts for a native window too. */
const AROUND = ['files', 'hasBrowser', 'hasPort', 'isLocked'];
function missing(scene) {
  const needs = WORLDS.find((name) => scene[name]);
  if (needs) return needs;
  if (scene.clipboard === false) return 'clipboard';
  // The native app keeps files, and no browser counts how much room they have.
  const stored = typeof scene.stored === 'function' ? {} : scene.stored;
  for (const name of ['newer', 'full', 'space', 'session'])
    if (stored?.[name]) return `stored.${name}`;
  // An editor of somebody's own is a web page, which a native window can't show.
  if (scene.group.startsWith('saved editor')) return 'a saved editor';
  return Object.keys(scene.app ?? {}).find((name) => !AROUND.includes(name));
}

const plain = (text) =>
  text
    .toLowerCase()
    .replaceAll(/-| ›/g, ' ')
    .replaceAll(/ +/g, ' ');
const all = (await loadScenes()).filter(
  ({ name, group }) =>
    !words.length ||
    words.some((word) => plain(`${group} ${name}`).includes(plain(word)))
);
const scenes = all.filter((scene) => !missing(scene));
if (options.list) {
  for (const scene of all)
    console.log(
      `${scene.group} › ${scene.name}${missing(scene) ? `  (needs ${missing(scene)})` : ''}`
    );
  console.log(`\n${scenes.length} of ${all.length} scenes can be played`);
  process.exit();
}
if (!scenes.length) {
  console.error(
    `No scene that can be played is called “${words.join('” or “')}”.`
  );
  process.exit(1);
}

const results =
  options.results ??
  join(
    process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page'),
    'compare-native',
    basename(dirname(root)),
    'results'
  );
const file = (text) =>
  text
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '');
const home = mkdtempSync(join(tmpdir(), 'gt-page-native-'));
const built = options.program
  ? { program: options.program, resources: options.resources }
  : await buildProgram();
const app = await serveApp();
const source = (name) =>
  readFileSync(new URL(`${name}.mjs`, import.meta.url), 'utf8');
const kept = await openKept(
  app.url,
  { native: source('chrome') + source('read') },
  options.fresh
);

/** Plays a scene in a native window. Gives its captures, why it ended early, and what the program complained about. */
async function playNatively(scene, folder) {
  const captures = [];
  const windows = [];
  const stored =
    typeof scene.stored === 'function' ? await scene.stored() : scene.stored;
  const world = await new World(scene).open();
  const raw = { ...world.computer.settings, ...stored?.raw };
  makeHome(folder, { ...scene, stored: { ...stored, raw } });
  const steps = person({
    world,
    open() {
      const window = new NativeWindow({
        ...built,
        home: folder,
        size: scene.size ?? [1280, 800],
        world: world.url,
      });
      windows.push(window);
      return window;
    },
    async keep(name = scene.name, window) {
      const path = join(folder, `${captures.length}.png`);
      const { places } = await window.ask({ places: true, picture: path });
      captures.push({ name, places, picture: readFileSync(path) });
    },
  });
  let failure;
  try {
    await steps.wait(scene.opening ?? 1000);
    if (scene.play) await scene.play(steps);
    else await steps.capture();
  } catch (error) {
    failure = error;
  }
  await steps.close();
  world.close();
  const problems = windows.map(({ problems }) => problems).join('');
  return { captures, failure, problems };
}

/** Where everything is, as one text. */
const inWords = (places) =>
  places
    .map(([depth, tag, text, rect]) => {
      const at = rect?.map((value) => Number(value.toFixed(2))).join(' ');
      const name = tag
        ? [tag, ...text.split(' ')].join('.')
        : JSON.stringify(text);
      return `${'  '.repeat(depth)}${name}  ${at ?? '(nowhere)'}\n`;
    })
    .join('');

/** Both captures of one moment, compared, in words and in numbers. */
function compareOne(scene, number, a, b) {
  const where = `${scene.group} › ${scene.name} › ${a.name}`;
  const places = comparePlaces(a.places, b.places, without);
  const hidden = rectsOf(places.tree, without);
  const pictures = comparePictures(a.picture, b.picture, { without: hidden });
  const isSame = !places.said.length && !pictures.areas.length;
  const said = [];
  const path = join(
    results,
    file(scene.group),
    file(scene.name),
    `${number}-${file(a.name)}`
  );
  if (!isSame || options.keep) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.original.png`, a.picture);
    writeFileSync(`${path}.native.png`, b.picture);
    if (pictures.picture)
      writeFileSync(`${path}.difference.png`, pictures.picture());
    writeFileSync(`${path}.differences.txt`, `${places.said.join('\n')}\n`);
    writeFileSync(`${path}.original.txt`, inWords(a.places));
    writeFileSync(`${path}.native.txt`, inWords(b.places));
  }
  if (!isSame) {
    const most = options.full ? Infinity : 6;
    said.push('', where);
    said.push(...places.said.slice(0, most).map((line) => `  ${line}`));
    if (places.said.length > most)
      said.push(`  … and ${places.said.length - most} more places`);
    for (const { count, rect } of pictures.areas.slice(0, most)) {
      const at = below(
        places.tree,
        rect[0] + rect[2] / 2,
        rect[1] + rect[3] / 2
      );
      said.push(
        `  ${count} pixels differ in ${rect.join(' ')}${at ? `, at ${called(at)}` : ''}`
      );
    }
    if (pictures.areas.length > most)
      said.push(`  … and ${pictures.areas.length - most} more areas`);
    said.push(`  ${path}.difference.png`);
  }
  return {
    where,
    isSame,
    said,
    count: places.count,
    moved: places.moved,
    share: pictures.share,
    areas: pictures.areas.length,
  };
}

const moments = [];
/** Scenes that couldn't be played to the end, by the reason. */
const stopped = [];
async function compareScene(scene, browser, number) {
  const folder = join(home, String(number));
  let original = kept?.find(scene);
  if (!original) {
    original = await playInChrome(scene, app, await browser());
    kept?.keep(scene, original);
  }
  const native = await playNatively(scene, folder);
  rmSync(folder, { recursive: true, force: true });
  for (const [i, capture] of original.captures.entries()) {
    if (!native.captures[i]) break;
    const one = compareOne(scene, i + 1, capture, native.captures[i]);
    moments.push(one);
    if (one.said.length) console.log(one.said.join('\n'));
  }
  const { failure, problems } = native;
  const where = `${scene.group} › ${scene.name}`;
  if (problems) console.log(`\n${where}\n  The program says: ${problems}`);
  if (!failure && !original.failure) return;
  const isUnplayed = failure instanceof NotPlayed;
  const why = original.failure
    ? `The original stopped: ${original.failure.split('\n')[0]}`
    : failure.message.split('\n')[0];
  stopped.push({ where, why, isUnplayed });
  if (!isUnplayed) console.log(`\n${where}\n  ${why}`);
}

const started = performance.now();
const room = Math.round(availableParallelism() - loadavg()[0]);
const pages = Number(options.pages ?? Math.max(3, Math.min(8, room)));
const tasks = [...scenes.entries()];
async function lane() {
  // What the original shows is mostly known already, and then nobody needs a browser.
  let opened;
  const browser = () => (opened ??= openBrowser());
  for (let task; (task = tasks.shift()); ) {
    const [number, scene] = task;
    try {
      await compareScene(scene, browser, number);
    } catch (error) {
      stopped.push({
        where: `${scene.group} › ${scene.name}`,
        why: error.message,
      });
      console.log(`\n${scene.group} › ${scene.name}\n  ${error.stack}`);
    }
  }
  if (opened) await (await opened).browser.close();
}
await Promise.all(
  Array.from({ length: Math.min(pages, tasks.length) }, () => lane())
);
app.close();
kept?.tidy();
rmSync(home, { recursive: true, force: true });

mkdirSync(results, { recursive: true });
writeFileSync(
  join(results, 'summary.json'),
  JSON.stringify(
    { moments: moments.map(({ said: _, ...one }) => one), stopped },
    undefined,
    1
  )
);
const sum = (of) => moments.reduce((total, one) => total + of(one), 0);
const shares = moments
  .map(({ share }) => share * 100)
  .toSorted((a, b) => a - b);
const median = shares[Math.floor(shares.length / 2)] ?? 0;
const seconds = ((performance.now() - started) / 1000).toFixed(0);
console.log(
  `\n${sum(({ isSame }) => Number(isSame))} of ${moments.length} moments look the same, in ${scenes.length} scenes and ${seconds} s.` +
    `\n${sum(({ count }) => count)} boxes and texts, of which ${sum(({ moved }) => moved)} are elsewhere.` +
    `\nPixels that differ: ${median.toFixed(3)}% in the middle, ${(shares.at(-1) ?? 0).toFixed(3)}% at most.`
);
const unplayed = Map.groupBy(
  stopped.filter(({ isUnplayed }) => isUnplayed),
  ({ why }) => why
);
for (const [why, those] of unplayed)
  console.log(`${those.length} scenes stopped early: ${why}`);
if (without.length) console.log(`Left out of this run: ${without.join(', ')}`);
process.exitCode =
  moments.some(({ isSame }) => !isSame) || stopped.length ? 1 : 0;
