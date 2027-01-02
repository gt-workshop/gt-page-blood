// Plays the scenes of the original's app in a native window too, and says where the two differ.
//
//   pnpm compare:native                all scenes that a native window can play
//   pnpm compare:native looks sidebar  those whose name, or whose group's name, has one of these words
//   pnpm compare:native --list         only says which scenes there are, and which can't be played
//   pnpm compare:native --random 20    so many scenes that chance makes up, or --random-google 20 with Google Docs
//
// See README.md for the other options.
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
import { buildApp } from '../app/build.mjs';
import { serveApp } from '../app/server.mjs';
import { openKept } from '../kept.mjs';
import { explore, recipe } from '../random.mjs';
import { loadScenes } from '../scenes.mjs';
import { HERE } from '../systems.mjs';
import { buildProgram, places as ready } from './build.mjs';
import { inWindow, openBrowser, playInChrome } from './chrome.mjs';
import { compareCopied } from './copied.mjs';
import { compareHeard, inWords as heardInWords, listen } from './heard.mjs';
import { makeHome } from './home.mjs';
import { NotPlayed, person } from './person.mjs';
import { comparePictures, readWhole } from './pictures.mjs';
import { below, called, comparePlaces, rectsOf } from './places.mjs';
import {
  firstDifference,
  followed,
  looksAlike,
  madeUp,
  noted,
} from './random.mjs';
import {
  callsOf,
  FEW,
  groupTable,
  isSlight,
  numbersOf,
  purposes,
  reasons,
  title,
  wordsFor,
} from './results.mjs';
import { NativeWindow, PREFERENCES } from './window.mjs';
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
    sample: { type: 'string' },
    part: { type: 'string' },
    build: { type: 'boolean' },
    built: { type: 'boolean' },
    heard: { type: 'boolean' },
    without: { type: 'string', multiple: true },
    program: { type: 'string' },
    resources: { type: 'string' },
    scale: { type: 'string', default: '2' },
    bars: { type: 'boolean' },
    random: { type: 'string' },
    'random-google': { type: 'string' },
    contrast: { type: 'string' },
  },
});
/** Whether both have scroll bars that stay, as with a mouse. Otherwise there are none. */
const hasBars = Boolean(options.bars);
/**
 * How many pixels both versions draw for each point. A Mac's own display has two and others have one. Windows can show
 * everything larger, such as 1.25 times, and so can people who zoom, with 2.4 after two steps on a Mac.
 */
const scale = Number(options.scale);
if (!(scale >= 0.5 && scale <= 4)) {
  console.error('A point can have half a pixel up to four here.');
  process.exit(1);
}
/** The contrast theme that the system has in every scene, whatever the scene says: the one for light pages or for dark ones. */
const { contrast } = options;
if (contrast && !['light', 'dark'].includes(contrast)) {
  console.error('The contrast themes here are light and dark.');
  process.exit(1);
}
/** Only makes what plays need, for other machines. */
if (options.build) {
  await buildProgram();
  await buildApp();
  process.exit();
}
/** Scenes leave elements out by selectors. */
const classIn = (selector) => selector.trim().replace(/^\./, '');
/** Classes of elements that don't count in this run. */
const without = (options.without ?? [])
  .flatMap((list) => list.split(','))
  .map(classIn);

/** What a scene needs that a native window doesn't have yet, or never will. */
const WORLDS = [
  ...['needs', 'phone', 'system'],
  ...['address', 'installers', 'scale'],
];
/** What a scene says about the app that counts for a native window too. */
const AROUND = [
  ...['files', 'hasBrowser', 'hasPort', 'isLocked'],
  ...['updates', 'shortcut'],
];
/** An address that the app has too: its safe mode. */
const SAFE = '/?safe=1';
function missing(scene) {
  const needs = WORLDS.find(
    (name) => scene[name] && ![SAFE, HERE].includes(scene[name])
  );
  if (needs) return needs === 'needs' ? scene.needs : needs;
  const isHeard = (name) => PREFERENCES.includes(name);
  if (!Object.keys(scene.media ?? {}).every(isHeard)) return 'media';
  // Only Windows tells pages of one. A Mac stands for it, but on Linux Chrome makes `Highlight` translucent, which nobody sees.
  const hasTheme =
    contrast || scene.media?.forcedColors || scene.group === 'contrast';
  if (HERE === 'linux' && hasTheme) return 'a contrast theme';
  // The website signs in with a window of Google's, and the app with the person's browser.
  if (scene.google && !scene.app && !scene.native) return 'Google’s own window';
  if (scene.clipboard === false) return 'clipboard';
  // Nothing of a native window is still on its way.
  if (scene.holds?.some((what) => /^(later )?scripts$/.test(what)))
    return 'parts that load later';
  // The native app keeps files, and no browser counts how much room they have.
  const stored = typeof scene.stored === 'function' ? {} : scene.stored;
  for (const name of ['newer', 'full', 'space'])
    if (stored?.[name]) return `stored.${name}`;
  return Object.keys(scene.app ?? {}).find((name) => !AROUND.includes(name));
}

const plain = (text) =>
  text
    .toLowerCase()
    .replaceAll(/-| ›/g, ' ')
    .replaceAll(/ +/g, ' ');
const withContrast = (scene) => ({
  ...scene,
  media: { ...scene.media, forcedColors: 'active', colorScheme: contrast },
});
const written = (await loadScenes())
  .map(inWindow)
  .filter(({ name, group }) =>
    words.length
      ? words.some((word) => plain(`${group} ${name}`).includes(plain(word)))
      : !options.random && !options['random-google']
  );
const all = [
  ...written,
  ...madeUp(words.map(plain), options.random, options['random-google']),
].map((scene) => (contrast ? withContrast(scene) : scene));
let scenes = all.filter((scene) => !missing(scene));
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
if (options.sample) {
  const groups = Map.groupBy(scenes, ({ group }) => group);
  scenes = [...groups.values()].flatMap((own) => {
    const step = Math.max(1, own.length / Number(options.sample));
    return own.filter((_, i) => i % step < 1);
  });
}
if (options.part) {
  const [part, of] = options.part.split('/').map(Number);
  scenes = scenes.filter((_, i) => i % of === part - 1);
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
  : options.built
    ? ready
    : await buildProgram();
const app = await serveApp();
const source = (name) =>
  readFileSync(new URL(`${name}.mjs`, import.meta.url), 'utf8');
const kept = await openKept(
  app.url,
  {
    native: ['chrome', 'electron', 'electron/window', 'read']
      .map(source)
      .join(''),
    heard: options.heard && source('heard'),
    ...(scale !== 2 && { scale }),
    ...(hasBars && { hasBars }),
    ...(contrast && { contrast }),
  },
  options.fresh
);

/** What a window has copied, as the browser says it. */
const byType = (copied) =>
  copied ? { 'text/plain': copied.text, 'text/html': copied.html } : undefined;
/** Plays a scene in a native window. Gives its captures, why it ended early, and what the program complained about. */
async function playNatively(scene, folder) {
  const captures = [];
  const windows = [];
  /** What was copied before, so that the next capture only has what is new. */
  let known;
  const stored =
    typeof scene.stored === 'function' ? await scene.stored() : scene.stored;
  const world = await new World(scene, folder).open();
  const raw = { ...world.computer.settings, ...stored?.raw };
  makeHome(folder, { ...scene, stored: { ...stored, raw } });
  const size = scene.size ?? [1280, 800];
  const media = { ...scene.media };
  const steps = person({
    world,
    size,
    media,
    open(address = scene.address) {
      const window = new NativeWindow({
        ...built,
        home: folder,
        size,
        world: world.url,
        scale,
        hasBars,
        isSafe: address === SAFE,
        isHeard: options.heard,
        media,
      });
      windows.push(window);
      return window;
    },
    async keep(name = scene.name, window) {
      if (options.heard) {
        const { heard } = await window.ask({ heard: true });
        captures.push({ name, heard });
        return;
      }
      const path = join(folder, `${captures.length}.png`);
      const { places, message, copied, pointer } = await window.ask({
        places: true,
        message: true,
        copied: true,
        pointer: true,
        picture: path,
      });
      const isNew = JSON.stringify(copied) !== JSON.stringify(known);
      known = copied;
      const picture = await readWhole(path, () =>
        window.ask({ picture: path })
      );
      captures.push({
        ...{ name, places, message, picture, pointer },
        ...{ copied: byType(copied), isNew },
      });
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

/** What to say about what was copied before a moment. Somebody can copy the same again, which is only known of Chrome. */
const compareCopies = ({ copied: theirs }, { copied: ours, isNew }, open) =>
  compareCopied(theirs, theirs || isNew ? ours : undefined, open);

/** Where the files of one moment are. */
const pathOf = (scene, number, { name }) =>
  [file(scene.group), file(scene.name), `${number}-${file(name)}`].join('/');

/** What a screen reader hears at one moment, compared. */
function compareSounds(scene, number, a, b) {
  const { said, count, moved } = compareHeard(a, b.heard);
  const path = pathOf(scene, number, a);
  const isSame = !said.length;
  if (!isSame || options.keep) {
    const keep = (kind, content) =>
      writeFileSync(join(results, `${path}.${kind}`), content);
    mkdirSync(dirname(join(results, path)), { recursive: true });
    const [original, native] = heardInWords(a, b.heard);
    keep('differences.txt', `${said.join('\n')}\n`);
    keep('original.txt', original);
    keep('native.txt', native);
  }
  return {
    ...{ group: scene.group, scene: scene.name, moment: a.name },
    ...{ isSame, why: scene.differs, path },
    ...{ said, count, moved, share: 0, areas: [] },
  };
}

/** What somebody sees at one moment, compared. `copies` is what there is to say about what was copied. */
function compareLooks(scene, number, a, b, copies) {
  const { differs: why, without: own = '' } = scene;
  const classes = [...without, ...own.split(',').map(classIn)].filter(Boolean);
  const places = comparePlaces(a.places, b.places, classes);
  const [theirs, ours] = [a, b].map(({ message }) => message ?? '');
  if (theirs !== ours)
    places.said.push(
      `The message beside a field says “${ours}” and should say “${theirs}”`
    );
  if (a.pointer && b.pointer && a.pointer !== b.pointer)
    places.said.push(
      `The pointer is “${b.pointer}” and should be “${a.pointer}”`
    );
  places.said.push(...copies);
  const pictures = comparePictures(a.picture, b.picture, {
    without: rectsOf(places.tree, classes),
    scale,
  });
  const path = pathOf(scene, number, a);
  const isSame = !places.said.length && !pictures.areas.length;
  if (!isSame || options.keep) {
    const keep = (kind, content) =>
      writeFileSync(join(results, `${path}.${kind}`), content);
    mkdirSync(dirname(join(results, path)), { recursive: true });
    keep('original.png', a.picture);
    keep('native.png', b.picture.file);
    if (pictures.picture) keep('difference.png', pictures.picture());
    // The report shows these, and has no time to cut them out of all the large ones.
    if (pictures.areas.length)
      for (const [kind, part] of pictures.parts())
        keep(`${kind}.part.png`, part);
    keep('differences.txt', `${places.said.join('\n')}\n`);
    keep('original.txt', inWords(a.places));
    keep('native.txt', inWords(b.places));
    if (copies.length)
      for (const [side, { copied }] of Object.entries({
        original: a,
        native: b,
      }))
        keep(`${side}.copied.txt`, Object.values(copied ?? {}).join('\n\n'));
  }
  return {
    group: scene.group,
    scene: scene.name,
    moment: a.name,
    ...{ isSame, why, path },
    ...{ said: places.said, count: places.count, moved: places.moved },
    share: pictures.share,
    areas: pictures.areas.map(({ count, rect: [x, y, w, h] }) => {
      const at = below(places.tree, x + w / 2, y + h / 2);
      return { count, rect: [x, y, w, h], at: at && called(at) };
    }),
  };
}
/** Says what differs, if it isn't on purpose. */
function tell(one) {
  if (one.isSame || (one.why && !options.full)) return;
  const most = options.full ? Infinity : 6;
  const some = (lines, what) => [
    ...lines.slice(0, most),
    ...(lines.length > most
      ? [`… and ${lines.length - most} more ${what}`]
      : []),
  ];
  const { places, pixels } = wordsFor(one);
  const lines = [
    ...some(places, 'places'),
    ...some(pixels, 'areas'),
    join(
      results,
      `${one.path}.${options.heard ? 'differences.txt' : 'difference.png'}`
    ),
  ];
  console.log(
    `\n${title(one)}\n${lines.map((line) => `  ${line}`).join('\n')}`
  );
}

const moments = [];
/** Scenes that couldn't be played to the end, by the reason. */
const stopped = [];
async function compareScene(scene, browser, number) {
  const folder = join(home, String(number));
  if (scene.isRandom) {
    const found = await explore(scene, (one) => playBoth(one, browser, folder));
    return report(found.scene, ...found.both, browser);
  }
  let original = kept?.find(scene);
  if (!original) {
    original = await playInChrome(
      ...[scene, app, await browser()],
      options.heard && listen
    );
    kept?.keep(scene, original);
  }
  const native = await playNatively(scene, folder);
  rmSync(folder, { recursive: true, force: true });
  await report(scene, original, native, browser);
}
/** Whether nobody would notice a difference between two moments. */
const isAlike = options.heard
  ? (a, b) => !compareHeard(a, b.heard).said.length
  : (a, b) => looksAlike(a, b, scale);
/** Plays a scene that chance has made up. Gives both plays, and the first moment that differs. */
async function playBoth(scene, browser, folder) {
  const notes = [];
  const original = await playInChrome(
    ...[noted(scene, notes), app, await browser()],
    options.heard && listen
  );
  const native = await playNatively(followed(scene, notes), folder);
  rmSync(folder, { recursive: true, force: true });
  if (native.problems) native.failure ??= new Error(native.problems);
  const at = firstDifference(original, native, isAlike);
  return { both: [original, native], at };
}
/** Compares both plays of a scene, and says what differs. */
async function report(scene, original, native, browser) {
  const openPage = async () =>
    (await browser()).browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
  const own = [];
  for (const [i, theirs] of original.captures.entries()) {
    const ours = native.captures[i];
    if (!ours) break;
    own.push(
      options.heard
        ? compareSounds(scene, i + 1, theirs, ours)
        : compareLooks(
            ...[scene, i + 1, theirs, ours],
            await compareCopies(theirs, ours, openPage)
          )
    );
  }
  moments.push(...own);
  // Chance is no help to find what nobody would notice.
  const odd = own.filter((one) => !(scene.isRandom && isSlight(one)));
  odd.forEach(tell);
  const { failure, problems } = native;
  const where = { group: scene.group, scene: scene.name };
  if (problems)
    console.log(`\n${title(where)}\n  The program says: ${problems}`);
  const isOdd = failure || original.failure || odd.some((one) => !one.isSame);
  if (scene.isRandom && isOdd)
    for (const line of recipe(scene, original.captures))
      console.log(`  ${line}`);
  if (!failure && !original.failure) return;
  const isUnplayed = failure instanceof NotPlayed;
  const why = original.failure
    ? `The original stopped: ${original.failure.split('\n')[0]}`
    : failure.message.split('\n')[0];
  stopped.push({ ...where, why, isUnplayed });
  if (!isUnplayed) console.log(`\n${title(where)}\n  ${why}`);
}

const started = performance.now();
const room = Math.round(availableParallelism() - loadavg()[0]);
/** How many scenes play at a time. Programs on Linux and Windows would take the clipboard from each other. */
const pages = Number(
  options.pages ?? (HERE === 'mac' ? Math.max(3, Math.min(8, room)) : 1)
);
const tasks = [...scenes.entries()];
async function lane() {
  // What the original shows is mostly known already, and then nobody needs a browser.
  let opened;
  const browser = () => (opened ??= openBrowser(scale, hasBars));
  for (let task; (task = tasks.shift()); ) {
    const [number, scene] = task;
    try {
      await compareScene(scene, browser, number);
    } catch (error) {
      const where = { group: scene.group, scene: scene.name };
      stopped.push({ ...where, why: error.message.split('\n')[0] });
      console.log(`\n${title(where)}\n  ${error.stack}`);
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

const seconds = Math.round((performance.now() - started) / 1000);
// For ./together.mjs, which puts the results of several runs into one report.
mkdirSync(results, { recursive: true });
writeFileSync(
  join(results, 'results.json'),
  JSON.stringify(
    {
      ...{ part: options.part, isHeard: options.heard },
      ...{ scenes: scenes.length, seconds, moments, stopped },
    },
    undefined,
    1
  )
);
const total = numbersOf(moments, stopped);
const calls = callsOf(options.heard);
const { head, rows } = groupTable(moments, stopped, calls);
const wide = Math.max(...[head, ...rows].map(([group]) => group.length));
const inColumns = ([group, ...numbers]) =>
  [
    group.padEnd(wide),
    ...numbers.map((one, i) => String(one).padStart(head[i + 1].length)),
  ]
    .join('   ')
    .trimEnd();
console.log(`\n${[head, ...rows].map(inColumns).join('\n')}`);
console.log(
  `\n${total.same} of ${total.moments} moments ${calls.same.toLowerCase()}, in ${scenes.length} scenes and ${seconds} s.` +
    (total.slight
      ? `\n${total.slight} more hardly differ: nothing is elsewhere, and fewer than ${FEW} pixels are different.`
      : '') +
    `\n${total.count} ${calls.things.toLowerCase()}, of which ${total.moved} are ${calls.others.toLowerCase()}.` +
    (options.heard
      ? ''
      : `\nPixels that differ: ${total.middle.toFixed(3)}% in the middle, ${total.most.toFixed(3)}% at most.`)
);
for (const [why, those] of reasons(stopped.filter((one) => one.isUnplayed)))
  console.log(`${those.length} scenes stopped early: ${why}`);
for (const about of purposes(moments)) console.log(`On purpose: ${about}`);
if (without.length) console.log(`Left out of this run: ${without.join(', ')}`);
process.exitCode =
  total.same + total.meant < total.moments || stopped.length ? 1 : 0;
