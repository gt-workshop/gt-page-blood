import { component, mixed, mdx, h, library, p, span } from '../documents.mjs';

export const covers = [
  'workspace/host.css',
  'workspace/appearance.js',
  'editor/page.css',
  'editor/surfaces.css',
  'editor/mdx.css',
  'editor/mdxDocs.css',
];

const row = ['button', 'More actions for “Groceries”'];
const inLibrary = { in: ['complementary'] };
const LOOKS = [
  ['in the dark', { theme: 'dark' }],
  ['with high contrast', { media: { forcedColors: 'active' } }],
  [
    'with high contrast in the dark',
    { theme: 'dark', media: { forcedColors: 'active', colorScheme: 'dark' } },
  ],
];
const folders = {
  'document-folders': [
    { path: 'Letters', files: [] },
    { path: 'Travel', files: [] },
  ],
};
const components = () =>
  library({
    title: 'Components',
    content: mdx(
      h(2, 'Components'),
      component('Callout', 'type="warning"', p('The ice is thin.')),
      component('Card', 'title="Boats" href="/boats"', p('Three of them.')),
      component(
        'Tabs',
        '',
        component('Tab', 'title="North"', p('The cold one.')),
        component('Tab', 'title="South"', p('The warm one.'))
      ),
      component(
        'Steps',
        '',
        component('Step', 'title="Measure"', p('Twice.')),
        component('Step', 'title="Cut"', p('Once.'))
      ),
      p('With a ', span('Badge', 'color="green"', 'new'), ' in the text.'),
      component('Map', 'zoom={3}', p('Nobody knows this one.'))
    ),
  });

const PLAYS = {
  'the page': {
    async play({ select, scroll, capture }) {
      await capture('at rest');
      await select('repaired', 'The plan'.toLowerCase());
      await capture('with selected words');
      await scroll({ x: 640, y: 400 }, 3000);
      await capture('at the end');
    },
  },
  menus: {
    async play({ click, clickText, press, capture }) {
      await click('button', 'The harbor', { in: ['banner'] });
      await capture('of the file');
      await press('Escape');
      await click(...row);
      await capture('of a document');
      await press('Escape');
      await click('combobox', 'Text style');
      await capture('text styles');
      await press('Escape');
      await clickText('afternoon', { button: 'right' });
      await capture('of a word');
      await press('ArrowDown');
      await capture('with a chosen row');
    },
  },
  'cards and panels': {
    async play({ click, clickText, capture }) {
      await clickText('the plan');
      await capture('a link');
      await click('button', 'Edit link');
      await capture('a link that is edited');
      await clickText('very cold');
      await capture('a note');
      await click('button', /^Readability/);
      await capture('the grade');
      await click('button', 'Manage rules');
      await capture('the rules');
    },
  },
  dialogs: {
    async play({ click, press, capture }) {
      await click(...row);
      await click('button', 'Rename', inLibrary);
      await capture('a name');
      await press('Escape');
      await click(...row);
      await click('button', 'Delete', inLibrary);
      await capture('a question');
      await press('Escape');
      await click(...row);
      await click('button', 'Move', inLibrary);
      await click('radio', 'Travel');
      await capture('a choice');
      await press('Escape');
      await click('button', 'New folder');
      await press('Enter');
      await capture('a mistake');
      await press('Escape');
      await click('button', 'Settings');
      await capture('Settings');
    },
  },
  components: {
    stored: () => ({ documents: components() }),
    async play({ clickText, hoverText, capture }) {
      await capture('at rest');
      await clickText('The ice');
      await capture('one that is edited');
      await hoverText('Three of them');
      await capture('the mouse is over one');
    },
  },
};

export const scenes = LOOKS.flatMap(([look, more]) =>
  Object.entries(PLAYS).map(([name, { stored, play }]) => ({
    name: `${name} ${look}`,
    stored: stored?.() ?? { documents: mixed(), settings: folders },
    play,
    ...more,
  }))
);
