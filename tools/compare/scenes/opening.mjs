import { code, few, h, id, library, marked, p, title } from '../documents.mjs';

export const covers = [
  'routes/__root.tsx',
  'routes/_editor.tsx',
  'workspace/WorkspaceShell.tsx',
  'workspace/Workspace.tsx',
  'workspace/appearance.js',
  'library/storage.ts',
  'library/documents.ts',
  'library/settings.ts',
  'library/order.ts',
];

/** Documents of earlier versions of the app. The oldest ones kept the title apart from the text. */
const older = () =>
  library(
    {
      title: 'No version',
      content: 'The first form.',
      formatVersion: undefined,
    },
    { title: 'Second', content: 'The second form.', formatVersion: 2 },
    { title: 'Third', content: 'The third form.', formatVersion: 3 }
  );

export const scenes = [
  {
    name: 'for the first time',
    async play({ click, capture }) {
      await capture('an empty document');
      await click('button', 'The shape of language · GT Page document');
      await capture('the first example');
      await click('button', 'Field notes · GT Page document');
      await capture('the second example');
      await click('button', 'Welcome to GT Page · GT Page document');
      await capture('the third example');
    },
  },
  {
    name: 'before the program is there',
    stored: { documents: few() },
    holds: ['scripts'],
    opening: 0,
    async play({ release, capture }) {
      await capture('as the server sends it');
      await release('scripts');
      await capture('started');
    },
  },
  {
    name: 'before the program is there, for the first time',
    differs:
      'Somebody new can write before the program of the new version is there. The original shows its frame alone until then, and every key is lost.',
    holds: ['scripts'],
    opening: 0,
    async play({ type, press, release, capture }) {
      await capture('a page to write on');
      await type('We walk to the lake.\nThe sun is low');
      await capture('with some words');
      await release('scripts');
      await capture('started');
      await type(', and the water is cold.');
      await press('Mod+z');
      await capture('goes on');
    },
  },
  {
    name: 'before the program is there, in the dark and in safe mode',
    stored: { documents: few() },
    holds: ['scripts'],
    opening: 0,
    theme: 'dark',
    address: '/?safe=1',
  },
  {
    name: 'with saved documents',
    stored: { documents: few() },
  },
  {
    name: 'with the document that was open last',
    stored: { documents: few(), settings: { active: id(2) } },
  },
  {
    name: 'with a document that is gone',
    stored: { documents: few(), settings: { active: id(9) } },
  },
  {
    name: 'with an order that someone gave the documents',
    stored: {
      documents: few(),
      settings: { 'document-order': [id(3), id(1), id(2)] },
    },
  },
  {
    name: 'with an order that misses a new document',
    stored: {
      documents: few(),
      settings: { 'document-order': [id(3), id(2), id(8)] },
    },
  },
  {
    name: 'with documents of earlier versions',
    stored: { documents: older() },
    async play({ click, clickText, type, capture }) {
      await capture('without a number');
      await clickText('The first form.', { side: 'end' });
      await type(' Now new.');
      await capture('saved in the new form');
      await click('button', 'Second · GT Page document');
      await capture('the second form');
    },
  },
  {
    // The new version loads the letters of these languages only when a text has some.
    name: 'with a document in Greek and Russian',
    stored: {
      documents: library({
        content: [
          title('Ταξίδι στην Ελλάδα'),
          p('Η πόλη is old. Τα σπίτια and the sea: Καλημέρα, κόσμε.'),
          h(2, 'Дорога домой'),
          p(
            'Привет, мир. Она сказала «Та», ',
            marked('и ушла', 'em'),
            ' ',
            marked('быстро', 'strong'),
            '.'
          ),
          code('js', "const город = 'Москва'; // ночь"),
        ],
      }),
    },
    async play({ click, capture }) {
      await capture('the first time');
      await click('button', 'Refresh GT Page');
      await capture('the next time');
    },
  },
  {
    name: 'with a document of a later version',
    stored: {
      documents: library({
        title: 'Later',
        content: 'From later.',
        formatVersion: 5,
      }),
    },
  },
  {
    name: 'with a broken document',
    stored: {
      documents: library({ title: 'Broken', content: { type: 'nothing' } }),
    },
  },
  {
    name: 'with one broken document among others',
    stored: {
      documents: [
        ...few(),
        {
          ...library({
            title: 'Broken',
            content: { type: 'doc', content: [] },
          })[0],
          id: id(4),
        },
      ],
    },
  },
  {
    name: 'with a document that has an unknown block',
    differs:
      'The original shows the bare page of its router, and the new version says that it couldn’t read the document.',
    stored: {
      documents: library({
        title: 'Unknown',
        content: [p('Before.'), { type: 'chart', content: [] }],
      }),
    },
  },
  {
    name: 'with a database of a later version',
    stored: { documents: few(), newer: true },
  },
  {
    name: 'with broken settings',
    stored: {
      documents: few(),
      raw: {
        'gt-page-settings': '{',
        'gt-page-library-width': '"wide"',
        'gt-page-document-folders': '{"path":1}',
        'gt-page-document-order': '"first"',
        'gt-page-theme': 'purple',
      },
    },
  },
  {
    name: 'with settings that are not allowed',
    stored: {
      documents: few(),
      settings: {
        settings: { target: { hard: 20, veryHard: 3 }, disabled: [1] },
        'library-width': 4000,
        'writing-width': 10,
      },
    },
  },
  {
    name: 'with the sidebars that were hidden last',
    stored: { documents: few(), settings: { library: false, writing: false } },
  },
  {
    name: 'on a device without space',
    stored: { full: true },
  },
  {
    name: 'in safe mode',
    address: '/?safe=1',
    stored: {
      documents: few(),
      rules: [
        {
          id: 'boats',
          name: 'Boats',
          description: 'Names every boat.',
          color: '#336699',
          source:
            'return [...text.matchAll(/boats/g)].map((m) => ({ start: m.index, end: m.index + 5 }))',
        },
      ],
    },
  },
  {
    name: 'at an address that is not there',
    address: '/nowhere',
  },
  {
    name: 'again after a click on the name of the app',
    stored: { documents: few() },
    async play({ click, clickText, type, capture }) {
      await click('button', 'Groceries · GT Page document');
      await clickText('two lemons.', { side: 'end' });
      await type(' And tea.');
      await click('button', 'Refresh GT Page');
      await capture('opens where it was');
    },
  },
  {
    name: 'with a very long name',
    stored: {
      documents: library({
        content: [
          title(
            'A title that goes on and on, far past the width of the sidebar and of the bar at the top, and then some more'
          ),
          h(
            1,
            'Another heading that is much too long for the outline in the sidebar'
          ),
          p('Short text.'),
        ],
      }),
    },
  },
];
