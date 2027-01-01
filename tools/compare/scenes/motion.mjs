import { few, id, mixed } from '../documents.mjs';

export const covers = [
  'workspace/Spinner.tsx',
  'editor/surfaces.css',
  'editor/page.css',
  'editor/Surfaces.tsx',
  'editor/Page.tsx',
  'workspace/host.css',
  'workspace/spinner.css',
  'workspace/Workspace.tsx',
];

const file = 'https://example.com/docs/rivers.md';
const row = (name) => [
  'button',
  name,
  { in: ['navigation', 'Documents'], nth: 0 },
];

/**
 * What moves, each as a name, a step that begins it, what leads to it, and why it differs if that is on purpose. The
 * step gets `{ time: 0 }`, so that the moments after it can be looked at.
 */
const MOVES = [
  [
    'the menu of the file opens',
    ({ click }, now) =>
      click('button', 'The harbor', { in: ['banner'], ...now }),
  ],
  [
    'the menu of the file closes',
    ({ press }, now) => press('Escape', now),
    ({ click }) => click('button', 'The harbor', { in: ['banner'] }),
  ],
  [
    'the menu of a word opens',
    ({ clickText }, now) => clickText('afternoon', { button: 'right', ...now }),
  ],
  [
    'the card of a link opens',
    ({ clickText }, now) => clickText('the plan', now),
  ],
  [
    'the font sizes open',
    ({ click }, now) => click('combobox', 'Font size', now),
  ],
  ['the grade opens', ({ click }, now) => click('button', /^Readability/, now)],
  [
    'the library closes',
    ({ click }, now) => click('button', 'Toggle library', now),
  ],
  [
    'the library opens',
    ({ click }, now) => click('button', 'Toggle library', now),
    ({ click }) => click('button', 'Toggle library'),
  ],
  [
    'the notes open',
    ({ click }, now) => click('button', 'Toggle writing suggestions', now),
    ({ click }) => click('button', 'Toggle writing suggestions'),
  ],
  ['a dialog opens', ({ click }, now) => click('button', 'New folder', now)],
  [
    'a rule is switched off',
    ({ click }, now) => click('switch', 'Passive voice', now),
    async ({ click }) => {
      await click('button', /^Readability/);
      await click('button', 'Manage rules');
    },
  ],
  [
    'the theme changes',
    ({ click }, now) => click('button', 'Toggle theme', now),
  ],
  [
    'a document is dropped further up',
    ({ drop }, now) => drop(now),
    ({ drag }) => drag(row(/^Plans/), row(/^The harbor/), { drop: false }),
  ],
  [
    'a document is dropped further down',
    ({ drop }, now) => drop(now),
    ({ drag }) => drag(row(/^The harbor/), row(/^Plans/), { drop: false }),
    'In the original, the rows that made room jump up by one row at the drop and slide back to where they already were. That is a fault, which only Chrome shows: the stylesheet lets rows move only while somebody drags.',
  ],
  [
    'a drag is given up',
    ({ press }, now) => press('Escape', now),
    ({ drag }) => drag(row(/^The harbor/), row(/^Plans/), { drop: false }),
  ],
  // The last step before these two sends one row back, which is still on its way when the drag ends.
  [
    'a document comes back and is dropped at once',
    ({ drop }, now) => drop(now),
    ({ drag }) =>
      drag(
        row(/^Plans/),
        { x: 100, y: 296 },
        { over: [row(/^The harbor/)], drop: false, time: 0 }
      ),
  ],
  [
    'a drag comes back and is given up at once',
    ({ press }, now) => press('Escape', now),
    ({ drag }) =>
      drag(
        row(/^The harbor/),
        { x: 100, y: 320 },
        { over: [row(/^Plans/)], drop: false, time: 0 }
      ),
  ],
  [
    'a document moves down with the keyboard',
    ({ press }, now) => press('Alt+ArrowDown', now),
    ({ find }) => find(...row(/^The harbor/)).focus(),
  ],
];
const MOMENTS = [
  [0, 'at once'],
  [40, 'after 40 ms'],
  [80, 'after 80 ms'],
  [200, 'at the end'],
];
/** Looks at each of these moments. `what` says what happens, if more than one thing does in a scene. */
async function watch({ wait, capture }, what) {
  let now = 0;
  for (const [at, moment] of MOMENTS) {
    if (at > now) await wait(at - now);
    now = at;
    await capture(what ? `${what}, ${moment}` : moment);
  }
}

export const scenes = [
  ...MOVES.flatMap(([name, begin, before, differs]) =>
    [
      [name, { differs }],
      [`${name}, without motion`, { media: { reducedMotion: 'reduce' } }],
    ].map(([name, more]) => ({
      name,
      stored: { documents: mixed() },
      ...more,
      async play(person) {
        await before?.(person);
        await begin(person, { time: 0 });
        await watch(person);
      },
    }))
  ),
  {
    name: 'the others make room for a dragged document',
    stored: { documents: few() },
    async play({ drag, wait, drop, capture }) {
      await drag(row(/^Plans/), row(/^Letter/), { drop: false, time: 0 });
      await capture('on its way');
      await wait(200);
      await capture('over its place');
      await drop({ time: 0 });
      await capture('let go');
    },
  },
  {
    name: 'a dragged document leaves its list and comes back',
    stored: {
      documents: few(),
      settings: {
        'document-folders': [
          { path: 'Letters', files: [id(1)] },
          { path: 'Travel', files: [] },
        ],
      },
    },
    async play(person) {
      const { drag, hover, press } = person;
      const now = { time: 0 };
      await drag(row(/^Plans/), row(/^Groceries/), { drop: false });
      await hover('button', 'Travel', now);
      await watch(person, 'over a folder');
      await hover(...row(/^Groceries/), now);
      await watch(person, 'back');
      await hover(...row(/^Letter/), now);
      await watch(person, 'in another list');
      await press('Escape', now);
      await watch(person, 'given up');
    },
  },
  ...[
    ['the marked words of a note fade', {}],
    [
      'the marked words of a note fade, without motion',
      { media: { reducedMotion: 'reduce' } },
    ],
  ].map(([name, more]) => ({
    name,
    ...more,
    stored: { documents: mixed() },
    async play({ click, wait, capture }) {
      const notes = { in: ['region', 'Suggestions'] };
      await click('article', undefined, { ...notes, nth: 0, time: 0 });
      await capture('marked');
      await wait(2600);
      await capture('a little less');
      await wait(200);
      await capture('still less');
      await wait(300);
      await capture('no more');
    },
  })),
  {
    name: 'waiting for a website',
    address: `/${file}`,
    sites: { [file]: '# Rivers' },
    holds: [file],
    opening: 300,
    stored: { documents: few() },
    async play({ wait, capture }) {
      await capture('after 0.3 s');
      await wait(300);
      await capture('after 0.6 s');
      await wait(600);
      await capture('after 1.2 s');
    },
  },
  {
    name: 'waiting for a website, without motion',
    address: `/${file}`,
    sites: { [file]: '# Rivers' },
    holds: [file],
    opening: 600,
    media: { reducedMotion: 'reduce' },
    stored: { documents: few() },
  },
];
