import { few, mixed } from '../documents.mjs';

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
 * What moves, each as a name, a step that begins it, what leads to it, and more for the scene. The step gets
 * `{ time: 0 }`, so that the moments after it can be looked at.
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
    ({ click }, now) => click('switch', 'Adverbs', now),
    async ({ click }) => {
      await click('button', /^Readability/);
      await click('button', 'Manage rules');
    },
  ],
  [
    'the theme changes',
    ({ click }, now) => click('button', 'Toggle theme', now),
  ],
];
const MOMENTS = [
  [0, 'at once'],
  [40, 'after 40 ms'],
  [80, 'after 80 ms'],
  [200, 'at the end'],
];

export const scenes = [
  ...MOVES.flatMap(([name, begin, before]) =>
    [
      [name, {}],
      [`${name}, without motion`, { media: { reducedMotion: 'reduce' } }],
    ].map(([name, more]) => ({
      name,
      stored: { documents: mixed() },
      ...more,
      async play(person) {
        await before?.(person);
        await begin(person, { time: 0 });
        let now = 0;
        for (const [at, moment] of MOMENTS) {
          if (at > now) await person.wait(at - now);
          now = at;
          await person.capture(moment);
        }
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
    name: 'the marked words of a note fade',
    stored: { documents: mixed() },
    async play({ click, wait, capture }) {
      await click('article', undefined, { nth: 0, time: 0 });
      await capture('marked');
      await wait(2600);
      await capture('a little less');
      await wait(200);
      await capture('still less');
      await wait(300);
      await capture('no more');
    },
  },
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
