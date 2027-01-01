// Scenes that chance makes up: a document, and what somebody does with it. They look for what nobody has thought of.
// Each has a number, which always gives the same scene. Every moment is compared, and the first one that differs counts.
import {
  br,
  bullets,
  code,
  component,
  h,
  image,
  library,
  link,
  marked,
  mdx,
  numbers,
  p,
  picture,
  quote,
  rule,
  source,
  span,
  title,
} from './documents.mjs';
import { KEY } from './person.mjs';

/** Makes the same choices for the same number. */
export class Dice {
  #state;
  constructor(number) {
    this.#state = number;
  }
  /** From 0 to just below 1. */
  roll() {
    this.#state = (this.#state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(this.#state ^ (this.#state >>> 15), this.#state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  }
  /** From 1 to `most`. */
  upTo(most) {
    return 1 + Math.floor(this.roll() * most);
  }
  one(list) {
    return list[Math.floor(this.roll() * list.length)];
  }
  isLucky(share) {
    return this.roll() < share;
  }
  list(length, make) {
    return Array.from({ length }, () => make(this));
  }
  /** One of several `[weight, value]`. */
  weighted(list) {
    let left = this.roll() * list.reduce((all, [weight]) => all + weight, 0);
    return list.find(([weight]) => (left -= weight) < 0)[1];
  }
}

export const SENTENCES = [
  'The river was very cold.',
  'Two boats were repaired by Sam.',
  'We really hope so.',
  'In order to leave, they waited.',
  'Bread, milk and two lemons.',
  'It was “quoted” in Zürich – at a café.',
  '家 is a house, and 👩‍👩‍👧 live there.',
  'Although it rained for most of the morning, the people who had come from the other side of the river to see the old boats stayed until the evening and talked about the years when the harbor was full.',
];
export const WORDS = [
  'boats',
  'really good',
  'a',
  'was written',
  'Ada’s',
  'über',
];
/** In the order in which the original keeps them. */
const MARKS = ['em', 'strong', 'underline', 'strike', 'code'];

/** Plain and marked pieces take turns, because the original joins two that look the same. */
function line(dice, isMdx) {
  const pieces = [dice.one(SENTENCES)];
  for (let more = dice.upTo(3) - 1; more; more--) {
    const words = dice.one(WORDS);
    const first = dice.upTo(MARKS.length) - 1;
    const marks = MARKS.filter(
      (_, i) => i === first || (i > first && dice.isLucky(0.2))
    );
    pieces.push(
      ' ',
      dice.weighted([
        [5, marked(words, ...marks)],
        [2, link(words, 'https://example.com/boats')],
        [1, br],
        [1, marked(words, { type: 'font_size', attrs: { pt: 18 } })],
        [isMdx ? 2 : 0, span('Kbd', 'wide', words)],
      ]),
      dice.one([' and more.', ', ', ' ' + dice.one(SENTENCES)])
    );
  }
  // Two plain texts beside each other are one.
  return pieces.reduce((joined, piece) => {
    if (typeof piece === 'string' && typeof joined.at(-1) === 'string')
      joined.push(joined.pop() + piece);
    else joined.push(piece);
    return joined;
  }, []);
}

const PROGRAMS = [
  ['js', "const boats = ['red', 2]; // very old"],
  ['', 'plain\n  text'],
  ['json', '{ "boats": "were sold", "count": 2 }'],
  ['yaml', 'boats:\n  - very old\n  - new'],
  ['python', 'def boats():\n    return None'],
];

function block(dice, isMdx, depth = 0) {
  const inside = () =>
    dice.list(dice.upTo(2), () => block(dice, isMdx, depth + 1));
  const items = () =>
    dice.list(dice.upTo(3), () => [
      p(line(dice, isMdx)),
      ...(depth < 2 && dice.isLucky(0.25)
        ? [bullets(...dice.list(dice.upTo(2), () => dice.one(SENTENCES)))]
        : []),
    ]);
  const isDeep = depth > 1;
  const make = dice.weighted([
    [7, () => p(line(dice, isMdx))],
    [1, () => p()],
    [2, () => h(dice.upTo(4), line(dice, isMdx))],
    [isDeep ? 0 : 1, () => quote(...inside())],
    [isDeep ? 0 : 1.5, () => bullets(...items())],
    [isDeep ? 0 : 1, () => numbers(...items())],
    [1, () => code(...dice.one(PROGRAMS))],
    [0.5, () => image(picture(120, 40), 'A boat')],
    [0.7, () => rule],
    [isMdx && !isDeep ? 2 : 0, () => component('Note', 'deep', ...inside())],
    [isMdx ? 0.7 : 0, () => source('export const boats = 2;')],
  ]);
  return make();
}

/**
 * Where something is in the document: in which block, and how far into its text, both as a part of 1. The document
 * scrolls there. Runs in the page.
 */
export function locate([part, along]) {
  const editor = document.querySelector('.ProseMirror');
  const blocks = [
    ...(editor?.querySelectorAll('p, h1, h2, h3, h4, h5, h6, pre') ?? []),
  ].filter((one) => one.checkVisibility());
  const block = blocks[Math.floor(part * blocks.length)];
  if (!block) return undefined;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const texts = [];
  let length = 0;
  while (walker.nextNode()) {
    texts.push({ node: walker.currentNode, from: length });
    length += walker.currentNode.data.length;
  }
  const at = Math.floor(along * (length + 1));
  const text = texts.findLast(({ from }) => from <= Math.min(at, length - 1));
  const range = document.createRange();
  const point = () => {
    const box = block.getBoundingClientRect();
    if (!text) return { x: box.left + 2, y: box.top + box.height / 2 };
    const offset = at - text.from;
    const isEnd = offset >= text.node.data.length;
    range.setStart(text.node, isEnd ? offset - 1 : offset);
    range.setEnd(text.node, isEnd ? offset : offset + 1);
    const [rect = box] = range.getClientRects();
    range.setStart(block, 0);
    return {
      x: isEnd ? rect.right - 0.3 : rect.left + 0.3,
      y: (rect.top + rect.bottom) / 2,
      isAfterComponent: !!range.cloneContents().querySelector('.jsx-inline'),
    };
  };
  const isSeen = ({ x, y }) =>
    block.contains(document.elementFromPoint(x, y) ?? null);
  const now = point();
  if (isSeen(now)) return now;
  block.scrollIntoView({ block: 'center' });
  return { ...point(), hasScrolled: true };
}

/** Where that is for somebody. A component gets its controls once it can be seen, and what is behind them moves. */
export async function placeOf({ page, wait }, spot) {
  const place = await page.evaluate(locate, spot);
  if (!place?.hasScrolled) return place;
  await wait(0);
  return page.evaluate(locate, spot);
}

/** What somebody can press, as `[how likely, keys, how often at most]`. */
export const KEYS = [
  [4, 'Enter', 2],
  [6, 'Backspace', 5],
  [3, 'Delete', 4],
  [2, 'ArrowLeft', 8],
  [2, 'ArrowRight', 8],
  [2, 'ArrowUp', 4],
  [2, 'ArrowDown', 4],
  [2, 'Shift+ArrowRight', 12],
  [2, 'Shift+ArrowLeft', 12],
  [2, 'Shift+ArrowDown', 3],
  [1, 'Shift+ArrowUp', 3],
  [1, 'Alt+ArrowRight', 3],
  [1, 'Alt+Shift+ArrowLeft', 3],
  [1, 'Mod+ArrowRight', 1],
  [1, 'Mod+ArrowLeft', 1],
  [1, 'Mod+ArrowDown', 1],
  [1, 'Mod+ArrowUp', 1],
  [1, 'Mod+Shift+ArrowDown', 1],
  [1, 'Alt+Backspace', 2],
  [1, 'Mod+Backspace', 1],
  [2, 'Tab', 2],
  [2, 'Shift+Tab', 2],
  [0.5, 'Shift+Enter', 1],
  [1, 'Mod+Enter', 1],
  [2, 'Escape', 1],
  [1, 'Mod+b', 2],
  [1, 'Mod+i', 1],
  [1, 'Mod+u', 1],
  [1, 'Mod+Shift+.', 3],
  [0.5, 'Mod+Shift+,', 3],
  [1, 'Mod+Alt+1', 1],
  [0.5, 'Mod+Alt+2', 1],
  [1, 'Mod+Alt+0', 1],
  [4, 'Mod+z', 4],
  [2, 'Mod+Shift+z', 3],
  [1, 'Mod+a', 1],
  [1, 'Mod+k', 1],
  [1, 'Mod+c', 1],
  [1, 'Mod+x', 1],
];
export const TYPED = [
  'The boats are very old. ',
  'really ',
  'a',
  ' ',
  '# ',
  '## ',
  '- ',
  '1. ',
  '> ',
  '```',
  '---',
  '**bold** ',
  '*it* ',
  '`code` ',
  '~~gone~~ ',
  '[Ada](https://ada.example) ',
  'https://ada.example ',
  '"quoted" and it\'s ',
  'so -- well... ',
  'one\n',
  'one\n\ntwo',
  '<Note>',
  '家👍 ',
];
/** What an input method shows one after the other, and what it writes at the end. */
export const COMPOSED = [
  ['か', 'かわ', '川'],
  ['n', 'ni', '你'],
  ['´', 'é'],
];
const SIZES = [
  [1280, 800],
  [1000, 600],
  [640, 800],
];
export const PASTED = [
  'plain words',
  'two\nlines\n\nand a third',
  '## Boats\n\n- One is **red**.\n- Two\n\n> Quoted',
  '```js\nlet boats = 1;\n```',
  'https://example.com/boats',
  {
    text: 'A bold link',
    html: '<p>A <b>bold</b> <a href="https://b.example/">link</a></p>',
  },
  {
    text: 'Boats\nOne\nTwo\nDeep',
    html: '<h2>Boats</h2><ul><li>One</li><li>Two<ol><li>Deep</li></ol></li></ul>',
  },
  { text: 'let a = 1;\n', html: '<pre><code>let a = 1;\n</code></pre>' },
  { text: 'Quoted', html: '<blockquote><p>Quoted</p></blockquote>' },
  { text: '1\t2', html: '<table><tr><td>1</td><td>2</td></tr></table>' },
];

/** What somebody can click. Links beside the document lead away from the page. */
const CONTROLS = [
  'button',
  'select',
  'input:not([type=file])',
  'textarea',
  '[role=menuitem]',
  '.ProseMirror a',
]
  .map((one) => `${one}:visible`)
  .join(', ');
/** What can be open in front of the page. */
const IN_FRONT = 'dialog[open], :popover-open, .menu:not([inert]):visible';

export const shown = (text) => JSON.stringify(text).slice(0, 40);
const percent = (part) => `${Math.round(part * 100)} %`;
export const where = ([part, along]) =>
  `${percent(part)} of the blocks, ${percent(along)} of its text`;

/**
 * Notes that somebody has clicked into the text, and tells whether anybody has. Each document has a title of its own, and a
 * page that was loaded again knows nothing of it. Both run in the page.
 */
const noteClick = () => {
  window.__still.clicked = document.title;
};
const wasClicked = () => window.__still.clicked === document.title;

/**
 * Whether somebody is in the text without ever having clicked there, such as after a button of the toolbar. In the original,
 * Chrome leaves the cursor in front of what comes next then: after Enter in front of a title, one goes on writing in the line
 * above it. The new version puts the cursor where it belongs.
 */
const isLeftBehind = async ({ page }) =>
  !(await page.evaluate(wasClicked)) &&
  page.evaluate(() => Boolean(document.activeElement?.isContentEditable));

/** Whether a button is at this point. Runs in the page. */
const isOnButton = ({ x, y }) =>
  Boolean(document.elementFromPoint(x, y)?.closest('button'));

/** Whether a space or Enter would press the button for a divider then, see `clickOne`. */
const isOnDivider = async ({ page }) =>
  !(await page.evaluate(wasClicked)) &&
  page.evaluate(() => document.activeElement?.ariaLabel === 'Divider');

/**
 * Whether a button of a note has the focus. What is pasted then still goes into the text. While that is checked, nobody can
 * dismiss the note, so Chrome takes the focus from its button a moment later, unless the checks are done by then.
 */
const isOnNote = async ({ page }) =>
  page.evaluate(() =>
    Boolean(document.activeElement?.closest('.margin-notes'))
  );

/** Clicks the element at this part of a list, also if it's disabled. Says what it was called. */
async function clickOne({ clickAt, page }, found, part, options) {
  const all = await found.all();
  const one = all[Math.floor(part * all.length)];
  if (!one) return 'there is none';
  await one.evaluate((element) =>
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  );
  const box = await one.boundingBox();
  if (!box) return 'it can’t be seen';
  const name = await one.evaluate(
    (element) =>
      element.ariaLabel ||
      element.labels?.[0]?.textContent ||
      element.textContent ||
      element.placeholder ||
      element.title ||
      element.localName
  );
  // The original writes what comes next in front of the line then, and not where the caret is.
  if (name === 'Divider' && !(await page.evaluate(wasClicked)))
    return 'a divider where nobody is';
  await clickAt(box.x + box.width / 2, box.y + box.height / 2, options);
  return shown(name.replaceAll(/\s+/g, ' ').trim());
}

/**
 * Whether the focus is where people write. Input methods do nothing elsewhere, such as in an open list, but the one of
 * Chrome's tools would write where somebody was before. Runs in the page.
 */
function canWrite() {
  const at = document.activeElement;
  return Boolean(
    at?.isContentEditable ||
    at?.matches('textarea, input:not([type=range], [type=checkbox])')
  );
}

/** A point in the text that is marked, if there is any. Runs in the page. */
function inMarked() {
  const { isCollapsed, rangeCount } = getSelection();
  if (isCollapsed || !rangeCount) return undefined;
  const [{ x, y, width, height } = {}] = getSelection()
    .getRangeAt(0)
    .getClientRects();
  const point = { x: x + width / 2, y: y + height / 2 };
  return width > 4 && document.elementFromPoint(point.x, point.y)
    ? point
    : undefined;
}

// What somebody does, with a mouse or with a finger. After each of these, `time` passes.
export const typing = (text, time) => async (person) => {
  if (/\s/.test(text) && (await isOnDivider(person)))
    return 'not at the button for a divider';
  const lines = text.split('\n');
  for (const [i, line] of lines.entries()) {
    if (i && (await isLeftBehind(person)))
      return 'no Enter before a click into the text';
    const isLast = i === lines.length - 1;
    await person.type(i ? `\n${line}` : line, { time: isLast ? time : 0 });
  }
};
export const pressing = (keys, times, time) => async (person) => {
  for (let left = times; left > 0; left--) {
    // Enter in a field, such as the font size, can lead into the text, so this is asked each time.
    if (keys.endsWith('Enter')) {
      if (await isLeftBehind(person)) return 'not before a click into the text';
      if (await isOnDivider(person)) return 'not at the button for a divider';
    }
    await person.press(keys, { time: left > 1 ? KEY : time });
  }
};
export const pasting = (content, options) => async (person) => {
  if (await isLeftBehind(person)) return 'not before a click into the text';
  if (await isOnNote(person)) return 'not from a note';
  await person.paste(content, options);
};
/**
 * Clicks at a place in the text, if there is any. The name of a component opens a dialog there. What a second click would
 * meet depends on how long the original needs to load it.
 */
export const clicking = (spot, options) => async (person) => {
  const point = await placeOf(person, spot);
  if (!point) return;
  const isOnce =
    options.times > 1 && (await person.page.evaluate(isOnButton, point));
  const how = isOnce ? { ...options, times: 1 } : options;
  await person.clickAt(point.x, point.y, how);
  await person.page.evaluate(noteClick);
  return isOnce ? 'only once at a button' : undefined;
};
/** Clicks one of the elements that `among` gives. */
export const clickingOne = (among, part, time) => async (person) =>
  clickOne(person, await among(person), part, { time });
/** Everything that can be clicked, or only what is in front of the page, if there is something. */
export const controls =
  (isInFront) =>
  async ({ page }) => {
    const open = page.locator(IN_FRONT).last();
    const from = isInFront && (await open.count()) ? open : page;
    return from.locator(CONTROLS);
  };
export async function loading({ page, reload }) {
  await reload();
  await settle(page);
}

/**
 * Loads all fonts, and lets the browser set the text anew. Otherwise Chrome keeps how wide and how high something was before
 * its font or its style had come, and they come at another time in each version.
 */
const settle = (page) =>
  page.evaluate(async () => {
    const all = [...document.fonts];
    await Promise.all(all.map((font) => font.load().catch(() => {})));
    const root = document.documentElement;
    root.style.fontKerning = 'none';
    root.getBoundingClientRect();
    root.style.removeProperty('font-kerning');
    if (!root.getAttribute('style')) root.removeAttribute('style');
  });

/** What somebody does, as `{ name, act }`. What `act` gives is added to the name. */
export function step(dice) {
  const time = dice.one([0, 50, 300, 1000, 1000, 1000]);
  const spot = [dice.roll(), dice.roll()];
  const part = dice.roll();
  return dice.weighted([
    [
      8,
      () => {
        const text = dice.one(TYPED);
        return { name: `type ${shown(text)}`, act: typing(text, time) };
      },
    ],
    [
      12,
      () => {
        const [, keys, most] = dice.weighted(KEYS.map((key) => [key[0], key]));
        const times = dice.upTo(most);
        return {
          name: `press ${keys}${times > 1 ? ` ${times} times` : ''}`,
          act: pressing(keys, times, time),
        };
      },
    ],
    [
      7,
      () => {
        const times = dice.weighted([
          [8, 1],
          [1, 2],
          [1, 3],
        ]);
        const holding = dice.isLucky(0.15) ? ['Shift'] : undefined;
        const how = ['', 'twice ', 'three times '][times - 1];
        return {
          name: `click ${how}${holding ? 'with Shift ' : ''}at ${where(spot)}`,
          act: clicking(spot, { times, holding, time }),
        };
      },
    ],
    [
      3,
      () => {
        const to = [dice.isLucky(0.5) ? spot[0] : dice.roll(), dice.roll()];
        return {
          name: `drag from ${where(spot)} to ${where(to)}`,
          async act(person) {
            const from = await placeOf(person, spot);
            const end = await placeOf(person, to);
            if (from && end) await person.drag(from, end, { time });
          },
        };
      },
    ],
    [
      4,
      () => ({
        name: 'the toolbar',
        act: clickingOne(
          ({ find }) => find('toolbar').getByRole('button'),
          part,
          time
        ),
      }),
    ],
    [
      2,
      () => ({
        name: `the menu at ${where(spot)}`,
        async act(person) {
          const point = await placeOf(person, spot);
          if (!point) return 'there is none';
          // The original marks the wrong letters there.
          if (point.isAfterComponent) return 'not behind a component';
          await person.clickAt(point.x, point.y, { button: 'right' });
          return clickOne(person, person.find('menuitem'), part, { time });
        },
      }),
    ],
    [
      4,
      () => {
        const isPlain = dice.isLucky(0.15);
        const content = dice.isLucky(0.3) ? undefined : dice.one(PASTED);
        const what = content ? shown(content.html ?? content) : 'what is there';
        return {
          name: `paste ${what}${isPlain ? ' without its looks' : ''}`,
          act: pasting(content, { plain: isPlain, time }),
        };
      },
    ],
    [
      1,
      () => ({
        name: 'a note',
        act: clickingOne(
          ({ find }) => find('region', 'Suggestions').getByRole('article'),
          part,
          time
        ),
      }),
    ],
    [
      6,
      () => {
        const isInFront = dice.isLucky(0.8);
        return {
          name: 'anything',
          act: clickingOne(controls(isInFront), part, time),
        };
      },
    ],
    [
      2,
      () => ({
        name: `drag what is marked to ${where(spot)}`,
        async act(person) {
          const to = await placeOf(person, spot);
          const from = await person.page.evaluate(inMarked);
          if (!from || !to) return 'nothing is marked';
          await person.drag(from, to, { time });
        },
      }),
    ],
    [
      1,
      () => {
        const texts = dice.one(COMPOSED);
        return {
          name: `write ${shown(texts.join(' → '))} with an input method`,
          async act({ page, compose }) {
            if (!(await page.evaluate(canWrite)))
              return 'nobody can write here';
            await compose(...texts);
          },
        };
      },
    ],
    [
      1,
      () => {
        const size = dice.one(SIZES);
        return {
          name: `a window of ${size.join(' × ')}`,
          act: ({ resize }) => resize(...size, { time }),
        };
      },
    ],
    [
      1,
      () => ({
        name: 'load the page again',
        act: loading,
      }),
    ],
    [
      1,
      () => ({
        name: 'undo everything',
        act: ({ press }) => press('Mod+z', { times: 12, time }),
      }),
    ],
    [1, () => ({ name: 'wait', act: ({ wait }) => wait(3000) })],
  ])();
}

/** The documents of a scene, the first of which has these blocks. */
const keeping = (blocks, { isMdx }) => ({
  stored: {
    documents: library(
      isMdx
        ? {
            title: 'notes.mdx',
            importFormat: 'mdx',
            content: mdx(...(blocks.length ? blocks : [p()])),
          }
        : { title: 'Notes', content: blocks.length ? blocks : [p()] },
      { title: 'Groceries', content: 'Bread, milk and two lemons.' }
    ),
    settings: { 'document-folders': [{ path: 'Letters', files: [] }] },
  },
});

/**
 * A scene that can lose single blocks and steps. The new version shows a letter first, and what is around the document
 * one frame later, so there is a `pause` after each step. A `look` of another sort has its own `group`, says `what` the
 * document is, makes the scene that can `hold` the blocks, and tells how somebody gets to `open` it.
 */
export const build = (number, look, blocks, steps, pause = 100) => ({
  group: look.group ?? (look.device ? `random on a ${look.device}` : 'random'),
  name: String(number),
  isRandom: true,
  blocks,
  steps,
  look: [
    look.what ?? (look.isMdx ? 'an MDX document' : 'a document'),
    look.device
      ? `a ${look.device}`
      : `a window of ${look.scene.size.join(' × ')}`,
    look.scene.theme,
  ]
    .filter(Boolean)
    .join(', '),
  ...look.scene,
  ...(look.hold ?? keeping)(blocks, look),
  async play(person) {
    await look.open?.(person);
    await settle(person.page);
    await person.capture('at first');
    for (const { name, act } of steps) {
      const what = await act(person);
      await person.wait(pause);
      await person.capture(what ? `${name}: ${what}` : name);
    }
  },
  /** The same scene, with only these blocks or steps, or with another pause. */
  with: (changed) =>
    build(
      number,
      look,
      changed.blocks ?? blocks,
      changed.steps ?? steps,
      changed.pause ?? pause
    ),
});

/** The scene with this number. On a device, its `name`, what it is and the `step` of somebody with a finger are given. */
export function randomScene(number, on) {
  const dice = new Dice(number);
  const isMdx = dice.isLucky(0.3);
  const size = dice.isLucky(0.8) ? SIZES[0] : dice.one(SIZES);
  const scene = {
    ...(on ? { device: on.device } : { size }),
    theme: dice.isLucky(0.1) ? 'dark' : undefined,
    google: false,
  };
  const blocks = [
    ...(!isMdx && dice.isLucky(0.7) ? [title('Notes')] : []),
    ...dice.list(dice.upTo(5), () => block(dice, isMdx)),
  ];
  const steps = dice.list(4 + dice.upTo(10), on?.step ?? step);
  return build(number, { isMdx, scene, device: on?.name }, blocks, steps);
}

/** As many scenes as somebody wants, which are others each time. `make` gives the one with a number. */
export function randomScenes(count, make = (number) => randomScene(number)) {
  const first = Math.floor(Math.random() * 1_000_000);
  return Array.from({ length: count }, (_, i) => make(first + i));
}

/** Another pause, after which nothing happens at the same time as with the usual one. */
const OTHER_PAUSE = 140;

/** Half of a number, a quarter, and so on down to one. */
function halves(number) {
  const half = Math.ceil(number / 2);
  return half > 1 ? [half, ...halves(half)] : [1];
}

/**
 * Plays a scene with `playBoth`, which gives both plays and the first moment that differs, if there is one. Then leaves
 * out every step and block that isn't needed to see a difference. Gives the scene that remains, and its plays.
 *
 * What ends one frame later in one version than in the other, such as a color that fades for three seconds, differs if a
 * moment is right in between. Nobody sees that, so a difference only counts if it's there with another pause too.
 */
export async function explore(scene, playBoth) {
  /** Nothing counts any more after the first difference. */
  async function play(one) {
    const { both, at } = await playBoth(one);
    if (at === undefined) return { scene: one, both };
    return {
      isOdd: true,
      scene: one.with({ steps: one.steps.slice(0, at) }),
      both: both.map(({ captures, failure }) => ({
        captures: captures.slice(0, at + 1),
        failure: at < captures.length ? undefined : failure,
      })),
    };
  }
  let found = await play(scene);
  if (!found.isOdd) return found;
  const later = await play(scene.with({ pause: OTHER_PAUSE }));
  if (!later.isOdd) return later;
  /** Whether the two still differ with these steps or blocks. */
  async function isEnough(part) {
    const shorter = await play(found.scene.with(part));
    if (shorter.isOdd) found = shorter;
    return shorter.isOdd;
  }
  // What happened long before mostly has nothing to do with it.
  const { steps } = found.scene;
  for (let last = 1; last < steps.length; last *= 2)
    if (await isEnough({ steps: steps.slice(-last) })) break;
  for (const kind of ['steps', 'blocks']) {
    // The two differ after the last step, so that one is needed.
    const needed = kind === 'steps' ? 1 : 0;
    for (const size of halves(found.scene[kind].length - needed))
      for (let end = found.scene[kind].length - needed; end > 0; end -= size) {
        const all = found.scene[kind];
        const from = Math.max(0, end - size);
        if (from < all.length)
          await isEnough({ [kind]: all.toSpliced(from, end - from) });
      }
  }
  return found;
}

/** What a scene begins with and what happens in it, in lines. `captures` are those of a play, which say it exactly. */
export const recipe = ({ look, blocks, steps }, captures) => [
  look,
  ...blocks.map((one) => `a block     ${JSON.stringify(one)}`),
  ...steps.map(({ name }, i) => `a step      ${captures[i + 1]?.name ?? name}`),
];
