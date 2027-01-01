import { few, h, id, library, p, title, versions } from '../documents.mjs';

export const covers = [
  'workspace/Dialog.tsx',
  'library/versions.ts',
  'library/storage.ts',
  'library/documentName.ts',
];

const history = ['button', 'Version history'];
const dialog = { in: ['dialog'] };
const letter = () =>
  versions(
    1,
    'Letter to Ada',
    [
      title('Letter to Ada'),
      p('Dear Ada,'),
      p('The river was high this morning. Nobody was there.'),
    ],
    [title('Letter to Ada'), p('Dear Ada,')],
    [title('A letter'), p('Dear')]
  );

export const scenes = [
  {
    name: 'none yet',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click(...history);
      await capture('says so');
      await click('button', 'Save snapshot', dialog);
      await capture('the first one is saved');
      await click('button', 'Save snapshot', dialog);
      await capture('nothing to save');
      await click('button', 'Close', dialog);
      await capture('closed');
    },
  },
  {
    name: 'a version is saved after a change',
    stored: { documents: few(), versions: letter() },
    async play({ clickText, type, click, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await type(' All day.');
      await click(...history);
      await click('button', 'Save snapshot', dialog);
      await capture();
    },
  },
  {
    // The browser undoes what was typed last, even while the dialog is in front of it.
    name: 'the text changes behind them',
    stored: { documents: few() },
    native: {
      differs:
        'Nobody gets to what is behind a dialog in the window. Chrome undoes what was typed there all the same.',
    },
    async play({ clickText, type, click, press, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await type(' All day. Then the sun came out.');
      await click(...history);
      await click('button', 'Save snapshot', dialog);
      await press('Mod+z');
      await capture('what it has and the text has no more');
    },
  },
  {
    name: 'an earlier version comes back',
    stored: { documents: few(), versions: letter() },
    async play({ click, press, capture }) {
      await click(...history);
      await capture('which ones there are');
      await click('button', 'Restore', { ...dialog, nth: 1 });
      await capture('restored');
      await press('Mod+z');
      await capture('undo knows nothing of it');
      await click(...history);
      await capture('the last draft is kept');
    },
  },
  {
    name: 'a version with another name comes back',
    stored: { documents: few(), versions: letter() },
    async play({ click, capture }) {
      await click(...history);
      await click('button', 'Restore', { ...dialog, nth: 2 });
      await capture();
    },
  },
  {
    name: 'what tells them apart',
    stored: {
      documents: library({
        title: 'Plans',
        content: [
          title('Plans'),
          h(2, 'Spring'),
          p('Dig the beds in March. Plant beans in May. Water them.'),
          p('Ask Ada for seeds.'),
        ],
      }),
      versions: versions(
        1,
        'Plans',
        [
          title('Plans'),
          h(2, 'Spring'),
          p('Dig the beds in March. Plant beans in June. Water them.'),
          p('Ask Ada for seeds.'),
        ],
        [title('Plans'), h(2, 'Spring'), p('Dig the beds in March.')],
        [title('Plans'), h(2, 'Autumn'), p('Rake leaves.')],
        [title('Plans')],
        [p()],
        [
          title('Plans'),
          p(
            'A long text that goes on and on until nobody can read all of it in one line, so that it has to end somewhere.'
          ),
        ],
        [
          title('Plans'),
          h(2, 'Spring'),
          p('Dig the beds in March. Plant beans in May. Water them.'),
          p('Ask Ada for seeds.'),
        ]
      ),
    },
    async play({ click, capture }) {
      await click(...history);
      await capture();
    },
  },
  {
    name: 'as many as there can be',
    stored: {
      documents: few(),
      versions: versions(
        1,
        'Letter to Ada',
        ...Array.from({ length: 25 }, (_, i) => `Draft number ${25 - i}.`)
      ),
    },
    async play({ click, press, scroll, walk, capture }) {
      await click(...history);
      await capture('a list that scrolls');
      await click('button', 'Save snapshot', dialog);
      await scroll({ x: 640, y: 420 }, 5000);
      await capture('the oldest one goes');
      // To the button of the last one, from which these keys go through all of them.
      await walk(2, { back: true });
      await press('Home');
      await press('ArrowDown', { times: 2 });
      await capture('with the arrow keys');
    },
  },
  {
    name: 'from the file menu, with the keyboard',
    stored: { documents: few(), versions: letter() },
    async play({ click, find, press, walk, capture }) {
      await click('button', /^Letter to Ada/, { in: ['banner'] });
      await find('button', 'Version history', { nth: 0 }).focus();
      await press('Enter');
      await walk(6);
      await capture('Tab goes round');
      await press('Escape');
      await capture('closed');
    },
  },
  {
    name: 'of a document that is not the newest',
    stored: {
      settings: { active: id(2) },
      documents: few(),
      versions: versions(2, 'Groceries', 'Bread.'),
    },
    async play({ click, capture }) {
      await click(...history);
      await click('button', 'Restore', dialog);
      await capture();
    },
  },
  {
    name: 'in a low window',
    size: [1000, 360],
    stored: { documents: few(), versions: letter() },
    async play({ click, capture }) {
      await click(...history);
      await capture();
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored: { documents: few(), versions: letter() },
    async play({ tap, capture }) {
      await tap('button', /^Letter to Ada/, { in: ['banner'] });
      await tap('button', 'Version history', { nth: -1 });
      await capture();
    },
  },
  {
    name: 'dark',
    theme: 'dark',
    stored: { documents: few(), versions: letter() },
    async play({ click, capture }) {
      await click(...history);
      await capture();
    },
  },
];
