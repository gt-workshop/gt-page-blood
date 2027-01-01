// Scenes as those of ./random.mjs, in which somebody writes in a document of Google Docs with the app. It has what only
// these documents have: suggestions, chips, pictures, tables and comments. Somebody else writes in it meanwhile.
import { few, png } from './documents.mjs';
import {
  chip,
  comment,
  file,
  grid,
  line,
  openInApp,
  section,
  tab,
  walk,
} from './google.mjs';
import {
  build,
  clickingOne,
  Dice,
  SENTENCES,
  shown,
  step,
  where,
  WORDS,
} from './random.mjs';

const ID = 'made-up';
const PHOTO = 'https://lh3.googleusercontent.com/boat';
const sites = { [PHOTO]: { type: 'image/png', text: png(160, 80) } };
const embedded = (embeddedObject) => ({
  inlineObjectProperties: { embeddedObject },
});
const inlineObjects = {
  photo: embedded({
    description: 'A boat',
    imageProperties: { contentUri: PHOTO },
    size: {
      width: { magnitude: 90, unit: 'PT' },
      height: { magnitude: 45, unit: 'PT' },
    },
  }),
  drawing: embedded({ embeddedDrawingProperties: {} }),
};

/** What stands in a line and isn't text. */
const CHIPS = [
  chip('person', { personProperties: { name: 'Ada', email: 'a@b.c' } }),
  chip('richLink', { richLinkProperties: { title: 'A map' } }),
  chip('dateElement', {
    dateElementProperties: { displayText: 'May 1, 2026' },
  }),
  chip('dropdown', { dropdownProperties: { displayValue: 'Draft' } }),
  chip('equation'),
  chip('footnoteReference', { footnoteId: 'f1', footnoteNumber: '1' }),
  chip('inlineObjectElement', { inlineObjectId: 'photo' }),
  chip('inlineObjectElement', { inlineObjectId: 'drawing' }),
];
const THREADS = [
  comment('c1', 'Ada Park', 'Is this right?', {
    quote: 'boats',
    minutes: 3000,
    replies: [
      comment('c1-1', 'Me', 'I think so.', { minutes: 100, mine: true }),
    ],
  }),
  comment('c2', 'Me', 'All of them?\nEven the ferry?', {
    quote: 'really good',
    minutes: 50,
    mine: true,
  }),
  comment('c3', 'Sam Lee', 'Or not at all.', {
    quote: 'a',
    minutes: 9000,
    resolved: true,
  }),
];
const LOOKS = [
  { bold: true },
  { italic: true },
  { underline: true },
  { strikethrough: true },
  { fontSize: { magnitude: 18, unit: 'PT' } },
  { link: { url: 'https://example.com/boats' } },
];

/** Some words or something else in a line, with its look and what is going on with it. */
function piece(dice) {
  const what = dice.weighted([
    [7, { text: dice.one([...SENTENCES, ...WORDS]) + ' ' }],
    [2, dice.one(CHIPS)],
    [0.4, { text: '\v' }],
  ]);
  return {
    ...what,
    style: Object.assign({}, ...LOOKS.filter(() => dice.isLucky(0.09))),
    ...dice.weighted([
      [8, {}],
      [1, { inserted: dice.one(['s1', 's2']) }],
      [1, { deleted: dice.one(['s1', 's2']) }],
    ]),
    ...(dice.isLucky(0.2) && {
      comments: THREADS.map(({ id }) => id).filter(() => dice.isLucky(0.4)),
    }),
  };
}
const pieces = (dice) => dice.list(dice.upTo(4), piece);

/** A block, as what ./google.mjs makes one of: `{ pieces, style, list, level }`, or `{ rows }` of cells of blocks. */
function block(dice, isInCell = false) {
  const make = dice.weighted([
    [7, () => ({ pieces: pieces(dice) })],
    [1, () => ({ pieces: [] })],
    [2, () => ({ pieces: pieces(dice), style: `HEADING_${dice.upTo(6)}` })],
    [0.5, () => ({ pieces: [dice.one(SENTENCES)], style: 'SUBTITLE' })],
    [
      2.5,
      () => ({
        pieces: pieces(dice),
        list: dice.one(['bullets', 'numbers']),
        level: dice.upTo(3) - 1,
      }),
    ],
    [0.4, () => ({ pieces: [chip('horizontalRule')] })],
    [0.2, () => ({ pieces: [chip('pageBreak')] })],
    [isInCell ? 0 : 3, () => table(dice)],
  ]);
  return make();
}
function table(dice) {
  const columns = dice.upTo(4);
  const cell = () => dice.list(dice.upTo(2), () => block(dice, true));
  return {
    rows: dice.list(dice.upTo(4), () => dice.list(columns, cell)),
  };
}
const made = ({ rows, pieces: parts, ...more }) =>
  rows
    ? grid(...rows.map((row) => row.map((one) => one.map(made))))
    : line(parts, more);

/** The document with these blocks. Behind a table, and at the end, Google always has a line. */
function holding(blocks, { details }) {
  const body = [...blocks, { pieces: [] }].flatMap((one, i, all) =>
    one.rows && all[i + 1].rows ? [one, { pieces: [] }] : [one]
  );
  const only = tab('t.1', 'Tab 1', body.map(made), {
    inlineObjects,
    ...details,
  });
  return {
    app: {},
    sites,
    stored: { documents: few() },
    google: { files: [file(ID, 'Boats', [only], { comments: THREADS })] },
  };
}
const DETAILS = {
  headers: { h1: section(line('Boats of the south')) },
  footnotes: { f1: section(line('They were seen in May.')) },
};

/** A place for somebody else: in which line, and how far into it, both as a part of 1. */
function locateIn({ files }, [part, along]) {
  const [{ id: tabId, body }] = files.find(({ id }) => id === ID).tabs;
  const lines = [];
  walk(body, 1, (one) => lines.push(one));
  const one = lines[Math.floor(part * lines.length)];
  const index = one.start + Math.floor(along * (one.line.letters.length + 1));
  return { tabId, index, ...one };
}
/** Somebody else changes the document with the requests that `make` gives for a place. */
const changing = (spot, make) => (person) => {
  const requests = make(locateIn(person.google, spot));
  if (!requests) return 'nothing is there';
  person.google.change(ID, requests);
  return undefined;
};

/** What only these documents have, and everything beside them. */
const THINGS =
  '.ProseMirror :is(.google-comment, .google-object, .google-image, .google-insert, .google-delete)';
const PANEL = '.google-comments :is(button, textarea)';
const among =
  (selector) =>
  ({ page }) =>
    page.locator(`${selector}:visible`);

/** What somebody does, or somebody else, as `{ name, act }`. */
function doing(dice) {
  const spot = [dice.roll(), dice.roll()];
  const part = dice.roll();
  const time = dice.one([0, 300, 1000, 3000]);
  const words = dice.one([...WORDS.map((one) => `${one} `), 'It rained.\n']);
  const count = dice.upTo(20);
  return dice.weighted([
    [12, () => step(dice)],
    [
      3,
      () => ({
        name: `somebody else writes ${shown(words)} at ${where(spot)}`,
        act: changing(spot, ({ tabId, index }) => [
          { insertText: { location: { tabId, index }, text: words } },
        ]),
      }),
    ],
    [
      2,
      () => ({
        name: `somebody else takes away ${count} letters at ${where(spot)}`,
        act: changing(spot, ({ tabId, index: startIndex, end }) => {
          const endIndex = Math.min(startIndex + count, end - 1);
          return (
            endIndex > startIndex && [
              {
                deleteContentRange: { range: { tabId, startIndex, endIndex } },
              },
            ]
          );
        }),
      }),
    ],
    [
      3,
      () => ({
        name: 'something of Google’s',
        act: clickingOne(among(THINGS), part, time),
      }),
    ],
    [
      2,
      () => ({
        name: 'the comments',
        act: async (person) => {
          const panel = person.page.locator(PANEL);
          const isOpen = await panel.count();
          const from = isOpen ? PANEL : 'button[aria-label="Comments"]';
          return clickingOne(among(from), part, time)(person);
        },
      }),
    ],
    [2, () => ({ name: 'wait', act: ({ wait }) => wait(4000) })],
  ])();
}

/** The scene with this number. */
export function googleScene(number) {
  const dice = new Dice(number);
  const theme = dice.isLucky(0.3) ? 'dark' : undefined;
  const details = dice.isLucky(0.3) ? DETAILS : undefined;
  const look = {
    group: 'random google',
    what: 'a document of Google Docs',
    scene: { size: [1280, 800], theme },
    hold: (blocks) => holding(blocks, { details }),
    open: (person) => openInApp(person, ID),
  };
  const blocks = dice.list(2 + dice.upTo(5), () => block(dice));
  const steps = dice.list(4 + dice.upTo(8), () => doing(dice));
  return build(number, look, blocks, steps);
}
