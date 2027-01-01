import { mixed } from '../documents.mjs';

export const covers = [
  'workspace/host.css',
  'editor/page.css',
  'editor/surfaces.css',
  'editor/Surfaces.tsx',
  'workspace/Workspace.tsx',
];

const library = { in: ['complementary'] };
const folders = ['Letters', 'Recipes', 'School', 'Travel', 'Work'];
/** A scene on a phone. Everything in it is done with a finger. */
const scene = (name, play, more = {}) => ({
  name,
  phone: true,
  stored: {
    documents: mixed(),
    settings: {
      'document-folders': folders.map((path) => ({ path, files: [] })),
    },
  },
  play,
  ...more,
});
const atRest = async ({ scroll, capture }) => {
  await capture('at the top');
  await scroll({ x: 180, y: 250 }, 3000);
  await capture('at the end');
};

export const scenes = [
  scene('upright', atRest),
  scene('on its side', atRest, { size: [844, 390] }),
  scene('a small one', atRest, { size: [320, 568] }),
  scene('in the dark', atRest, { theme: 'dark' }),
  scene('one with Android', atRest, { system: 'android' }),
  scene('it’s turned while somebody writes', async (person) => {
    const { touch, resize, type, capture } = person;
    await touch({ text: 'cold' });
    await type('ish');
    await resize(844, 390);
    await capture('on its side');
    await resize(390, 844);
    await capture('upright again');
  }),
  scene('the library opens and closes', async ({ tap, capture }) => {
    await tap('button', 'Toggle library');
    await capture('open');
    await tap('button', 'Close library', { at: { x: 350, y: 300 } });
    await capture('closed beside it');
    await tap('button', 'Toggle library');
    await tap('button', /^Groceries/, library);
    await capture('closed for a document');
  }),
  scene('the menu of a document', async ({ tap, capture }) => {
    await tap('button', 'Toggle library');
    await tap('button', 'More actions for “Groceries”');
    await capture('open');
    await tap('button', 'Rename', library);
    await capture('a name');
    await tap('button', 'Cancel');
    await tap('button', 'More actions for “Groceries”');
    await tap('button', 'Delete', library);
    await capture('a question');
  }),
  scene('the folder to move to', async ({ tap, capture }) => {
    await tap('button', 'Toggle library');
    await tap('button', 'More actions for “Groceries”');
    await tap('button', 'Move', library);
    await capture('the list');
    await tap('radio', 'Travel');
    await capture('chosen');
  }),
  scene('a new folder', async ({ tap, type, capture }) => {
    await tap('button', 'Toggle library');
    await tap('button', 'New folder');
    await type('a/b');
    await tap('button', 'Create');
    await capture('not with this name');
  }),
  scene('Settings', async ({ tap, capture }) => {
    await tap('button', 'Toggle library');
    await tap('button', 'Settings');
    await capture();
  }),
  scene('the menu of the file', async ({ tap, capture }) => {
    await tap('button', 'The harbor', { in: ['banner'] });
    await capture('open');
    await tap('button', 'Version history', { in: ['banner'] });
    await capture('the versions');
  }),
  scene('the toolbar', async ({ touch, tap, capture }) => {
    await touch({ text: 'roof' });
    await tap('combobox', 'Text style');
    await capture('styles');
    await tap('option', 'Heading 3');
    await capture('a heading');
    await tap('button', 'Numbered list');
    await capture('its far end');
  }),
  scene('a link', async ({ touch, tap, capture }) => {
    await touch({ text: 'the plan' });
    await capture('the first tap');
    await touch({ text: 'the plan' });
    await capture('the second tap');
    await tap('button', 'Edit link');
    await capture('edited');
  }),
  scene('the grade', async ({ tap, scroll, capture }) => {
    await tap('button', /^Readability/);
    await capture('at the top');
    await tap('button', 'Manage rules');
    await capture('the rules');
    await scroll({ x: 200, y: 400 }, 3000);
    await capture('at the end');
  }),
  scene('the notes', async ({ tap, touch, capture }) => {
    await tap('button', 'Toggle writing suggestions');
    await capture('open');
    await touch({ text: 'very cold' });
    await capture('one of them');
  }),
];
