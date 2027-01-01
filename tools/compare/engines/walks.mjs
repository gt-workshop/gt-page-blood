// What somebody does by chance in a library of documents: clicks, words, keys, drags, files and windows of other sizes.
// A number always gives the same walk. ./devices.mjs has what they do with a finger instead.
import { bullets, h, library, mdx, p, title, versions } from '../documents.mjs';
import { Dice, KEYS as IN_TEXT, locate, TYPED } from '../random.mjs';

const TITLES = [
  'Letter to Ada',
  'Groceries',
  'Plans for the garden',
  '',
  '',
  'a.md',
  'Notes.mdx',
  'Über uns',
  '川と海',
  'Year 10',
  'Year 2',
  'A very long title that says much more about the river than anybody wanted to know',
  '  Spaces  ',
  'Quotes “and” <tags> & more',
  'x',
];
const FOLDERS = [
  'Letters',
  'Letters/Old',
  'Letters/Éclair',
  'Travel',
  'Year 2',
  'Year 10',
  'Year 1',
  'Travel/2024',
  'Travel/2024/May',
  'A & B',
  'A folder with a very long name that cannot fit into the list',
  'zebra',
  'Äpfel',
];
const NAMES = [
  'River',
  'x',
  '',
  ' ',
  'a/b',
  'Letters',
  'letters',
  '.',
  '..',
  'Ünï “x” <b>',
  'Travel',
  'A name that is so long that it does not fit into any of these fields at all',
  '2024',
];
const KEYS = [
  ...['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home'],
  ...['End', 'Enter', 'Space', 'Escape', 'Escape', 'Tab', 'Tab', 'Shift+Tab'],
  ...['Alt+ArrowUp', 'Alt+ArrowDown', 'Alt+ArrowDown', 'PageDown'],
  'ControlOrMeta+z',
];
const FILES = [
  { name: 'rivers.md', text: '# Rivers\n\nHigh.\n' },
  { name: 'notes.txt', text: 'One\nTwo' },
  { name: 'broken.json', text: '{' },
  { name: 'guide.mdx', text: '<Note>\n\nHi.\n\n</Note>' },
];
const CONTENTS = [
  () => [p()],
  (name) => [title(name || 'A title'), p('The river was high.')],
  () => [
    ...[h(1, 'One'), p('a'), h(2, 'Two'), p('b'), h(3, 'Three')],
    ...[h(2, 'Two'), p('c')],
  ],
  () => [h(3, 'Deep'), h(1, ''), h(1, 'Last')],
  () => 'Bread, milk and two lemons.\n\nAnd snow.',
  () => [bullets('One', 'Two')],
  () => mdx(h(1, 'Guide'), p('Mind the gap.')),
];
const WINDOWS = [
  ...[
    [1280, 800],
    [1280, 800],
    [1440, 900],
    [1000, 700],
    [860, 700],
  ],
  ...[
    [1280, 420],
    [500, 800],
  ],
];
/**
 * How long somebody takes at least until the next key after something that can open a dialog, in milliseconds. The original
 * opens it a moment later, and what somebody types before that gets lost or into the document.
 */
const MOMENT = 200;
const LATER_WINDOWS = [
  ...[
    [1280, 800],
    [1000, 700],
    [700, 700],
    [1280, 420],
    [1100, 900],
  ],
];

/** A document, and the folder that it is in if that is there. */
function document(dice) {
  const name = dice.one(TITLES);
  return {
    title: name,
    content: dice.one(CONTENTS)(name),
    ...(dice.isLucky(0.3) && { importFormat: dice.one(['md', 'mdx', 'txt']) }),
    folder: dice.isLucky(0.6) ? dice.roll() : undefined,
    hasVersions: dice.isLucky(0.4),
    order: dice.roll(),
  };
}

/** The folders, each with the ones around it. */
function folders(dice) {
  if (dice.isLucky(0.35)) return [];
  const some = FOLDERS.filter(() => dice.isLucky(0.5));
  return some.filter((path) => {
    const parent = path.slice(0, Math.max(0, path.lastIndexOf('/')));
    return !parent || some.includes(parent);
  });
}

/** What the browser has kept from the time before. */
function stored(documents, { paths, look }) {
  const all = library(
    ...documents.map(({ title, content, importFormat }) => ({
      title,
      content,
      ...(importFormat && { importFormat }),
    }))
  );
  const files = paths.map((path) => ({ path, files: [] }));
  for (const [i, { folder }] of documents.entries())
    if (folder !== undefined && files.length)
      files[Math.floor(folder * files.length)].files.push(all[i].id);
  const inOrder = all.toSorted(
    (a, b) => documents[all.indexOf(a)].order - documents[all.indexOf(b)].order
  );
  return {
    documents: all,
    versions: all.flatMap((_, i) =>
      documents[i].hasVersions
        ? versions(i + 1, 'Before', 'It was a text.', 'And another.')
        : []
    ),
    settings: {
      ...(look.active !== undefined && {
        active: all[Math.floor(look.active * all.length)].id,
      }),
      ...(files.length && { 'document-folders': files }),
      ...(look.library !== undefined && { library: look.library }),
      ...(look.writing !== undefined && { writing: look.writing }),
      ...(look.isOrdered && { 'document-order': inOrder.map(({ id }) => id) }),
      ...(look.theme && { theme: look.theme }),
    },
  };
}

/** A place in the text, and what somebody writes or presses there. */
export const inText = (dice) => [
  dice.list(2, () => dice.roll()),
  dice.isLucky(0.5)
    ? { text: dice.one(TYPED) }
    : dice.weighted(
        IN_TEXT.map(([weight, keys, most]) => [
          weight,
          { keys, times: dice.upTo(most) },
        ])
      ),
];
/** One of a list, by a number from 0 to 1. */
export const one = (list, part) => list[Math.floor(part * list.length)];
export const look = (page) => page.evaluate(() => window.__hands.look());

const byMouse = (page) => ({
  page,
  press: ({ x, y }) => page.mouse.click(x, y),
});

/** Something that somebody does. What it is depends on what is there by then. */
function step(dice) {
  const [what, which, other] = dice.list(3, () => dice.roll());
  const written = inText(dice);
  return {
    name: 'something',
    async act(page) {
      const { things, isInField, hasDialog } = await look(page);
      if (isInField && what < 0.4) return fill(page, which, other < 0.7);
      if (what < 0.5 && things.length)
        return click(byMouse(page), one(things, which), other);
      if (what < 0.72 && !hasDialog) return write(byMouse(page), ...written);
      if (what < 0.9) {
        await page.keyboard.press(one(KEYS, which));
        return `press ${one(KEYS, which)}`;
      }
      const rows = things.filter(({ isRow }) => isRow);
      const goals = things.filter(({ isRow, isFolder }) => isRow || isFolder);
      if (what < 0.96 && !hasDialog && rows.length)
        return drag(page, one(rows, which), one(goals, other));
      if (what < 0.98) {
        const [width, height] = one(LATER_WINDOWS, which);
        await page.setViewportSize({ width, height });
        return `a window of ${width} × ${height}`;
      }
      await loadAgain(page, () => page.reload());
      return 'load the page again';
    },
  };
}

/** Writes a name into the field that has the focus, in front of what is there or instead of it. */
export async function fill(page, which, isInstead) {
  const name = one(NAMES, which);
  if (isInstead) await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(name);
  return `write ${JSON.stringify(name)}`;
}

/** Outside of a text, these keys are the way to the page before or after this one in Playwright's engine of Safari. */
const LEADS_AWAY = /Backspace$|^Mod\+Arrow(?:Left|Right)$/;
/** Clicks into the document, and writes or presses a key there. `press` does that with a mouse or a finger. */
export async function write({ page, press }, place, { text, keys, times }) {
  const point = await page.evaluate(locate, place);
  if (!point) return 'there is no text';
  const above = await page.evaluate((at) => window.__hands.above(at), point);
  if (above?.isAway) return 'something else covers the text';
  await press(point);
  await page.waitForTimeout(MOMENT);
  const where = above
    ? `after a click on ${JSON.stringify(above.name)}`
    : `at ${place.map((part) => `${Math.round(part * 100)} %`).join(', ')}`;
  if (text !== undefined) {
    // Something in front of the document takes a space or a new line for a click.
    for (const part of text.split(/(?<=[ \n])/)) {
      await page.keyboard.type(part);
      await takeTime(page);
    }
    return `type ${JSON.stringify(text)} ${where}`;
  }
  for (let i = 0; i < times; i++) {
    if (LEADS_AWAY.test(keys) && !(await isInText(page)))
      return `nobody can write ${where}`;
    await page.keyboard.press(keys.replace('Mod', 'ControlOrMeta'));
    await takeTime(page);
  }
  return `press ${keys} ${times} times ${where}`;
}

const isInText = (page) => page.evaluate(() => window.__hands.isInText());
/** Waits for what a key has opened, unless it has written something. */
async function takeTime(page) {
  if (!(await isInText(page))) await page.waitForTimeout(MOMENT);
}

const reach = (page, { index }) =>
  page.evaluate((at) => window.__hands.reach(at), index);

/** Clicks one of the things that somebody can press. If that asks for a file, `part` says for which one. */
export async function click({ page, press }, thing, part) {
  const file = one(FILES, part);
  if (thing.name === 'Import document')
    page.once('filechooser', (chooser) =>
      chooser.setFiles({
        name: file.name,
        mimeType: 'text/plain',
        buffer: Buffer.from(file.text),
      })
    );
  const at = await reach(page, thing);
  const act = () => press(at);
  if (thing.name === 'Refresh GT Page') await loadAgain(page, act);
  else await act();
  return `click the ${thing.tag} ${JSON.stringify(thing.name)}`;
}

async function drag(page, from, to) {
  const start = await reach(page, from);
  const end = await page.evaluate((at) => window.__hands.middle(at), to.index);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2);
  await page.mouse.move(end.x, end.y + 4);
  // At an edge, the list scrolls for as long as it can.
  const scrolled = () =>
    page.evaluate(() => document.querySelector('.nav-scroll').scrollTop);
  for (let was = -1, now = 0; was !== now; ) {
    was = now;
    await page.waitForTimeout(200);
    now = await scrolled();
  }
  await page.mouse.up();
  return `drag ${JSON.stringify(from.name)} to ${JSON.stringify(to.name)}`;
}

/** Does what loads the page again, and waits until the new one is there. */
export async function loadAgain(page, act) {
  await page.evaluate(() => (window.isOld = true));
  await act();
  await page.waitForFunction(
    () => !window.isOld && document.querySelector('.ProseMirror')
  );
}

/** A walk that can lose single documents, its `blocks`, and steps. */
const build = (number, more, blocks, steps) => ({
  number,
  blocks,
  steps,
  size: more.size,
  device: more.device,
  look: [
    `a window of ${more.size.join(' × ')}`,
    more.look.theme,
    more.paths.length && `folders ${more.paths.join(', ')}`,
  ]
    .filter(Boolean)
    .join(', '),
  stored: stored(
    blocks.length ? blocks : [{ title: '', content: [p()] }],
    more
  ),
  with: (changed) =>
    build(number, more, changed.blocks ?? blocks, changed.steps ?? steps),
});

/** The walk with this number, on a computer or on one of the `DEVICES` in ./devices.mjs. */
export function walk(number, length, device) {
  const dice = new Dice(number);
  const maybe = (share, value) => (dice.isLucky(share) ? value() : undefined);
  const more = {
    device,
    size: dice.one(device?.sizes ?? WINDOWS),
    paths: folders(dice),
    look: {
      active: maybe(0.8, () => dice.roll()),
      library: maybe(0.2, () => dice.isLucky(0.5)),
      writing: maybe(0.3, () => dice.isLucky(0.5)),
      isOrdered: dice.isLucky(0.3),
      theme: maybe(0.2, () => 'dark'),
    },
  };
  const documents = dice.list(dice.one([1, 2, 3, 5, 8, 14, 30]), () =>
    document(dice)
  );
  const steps = dice.list(length, device?.step ?? step);
  return build(number, more, documents, steps);
}
