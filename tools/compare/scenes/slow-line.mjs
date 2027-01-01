// The line is slow. Somebody already works while the later parts of the program are still on their way, and nothing of
// that may get lost or land in the wrong place. What is there in the meantime may differ, so each scene is captured once
// everything has arrived.
import { few } from '../documents.mjs';

export const covers = [
  'workspace/Workspace.tsx',
  'workspace/loadView.tsx',
  'library/Library.tsx',
  'editor/Page.tsx',
  'editor/Toolbar.tsx',
];

const scene = (name, play) => ({
  name,
  stored: { documents: few() },
  holds: ['later scripts'],
  async play(person) {
    await play(person);
    await person.release('later scripts');
    await person.capture('everything has arrived');
  },
});
const menu = { in: ['banner'] };
const open = (title) => ['button', `${title} · GT Page document`];

export const scenes = [
  scene('a new document is written at once', async ({ click, type }) => {
    await click('button', 'New document');
    await type('Bread and milk.');
  }),
  scene('a click into a new document', async ({ click, clickAt, type }) => {
    await click('button', 'New document');
    await clickAt(620, 180);
    await type('Bread and milk.');
  }),
  scene('two new documents', async ({ click, type }) => {
    await click('button', 'New document');
    await type('Bread.');
    await click('button', 'New document');
    await type('Milk.');
  }),
  scene('a component for a new document', async ({ click }) => {
    await click('button', 'New document');
    await click('button', 'Insert JSX or edit MDX source');
  }),
  scene('another document is opened', async (person) => {
    await person.click(...open('Groceries'));
    await person.clickText('lemons.', { side: 'end' });
    await person.type(' And bread.');
  }),
  scene('a document is opened after a new one', async (person) => {
    await person.click('button', 'New document');
    await person.click(...open('Groceries'));
    await person.clickText('lemons.', { side: 'end' });
    await person.type(' And bread.');
  }),
  scene('the document is duplicated', async ({ click, type }) => {
    await click('button', 'Letter to Ada', menu);
    await click('button', 'Duplicate', menu);
    await type('Bread and milk.');
  }),
  scene('a new name for the document', async ({ click, type, press }) => {
    await click('button', 'Letter to Ada', menu);
    await click('button', 'Rename', menu);
    await type('Boats');
    await press('Enter');
  }),
  scene('a folder', async ({ click, type }) => {
    await click('button', 'New folder');
    await type('Recipes');
  }),
  {
    name: 'two dialogs',
    stored: { documents: few() },
    holds: ['later scripts'],
    async play({ click, press, release, see, capture }) {
      await click('button', 'Insert JSX or edit MDX source');
      await press('Escape');
      await click('button', 'Version history');
      await release('later scripts');
      // The one whose scripts arrive last is in front, and that can be either of them.
      await see('dialog', 'Insert JSX');
      await see('dialog', 'Version history');
      await press('Escape');
      await press('Escape');
      await capture('both were there, and are closed');
    },
  },
  scene('words are bold, and others are a list', async (person) => {
    await person.select('boats');
    await person.press('Mod+b');
    await person.clickText('stayed in.', { side: 'end' });
    await person.press('Enter');
    await person.click('button', 'Bulleted list');
    await person.type('One');
  }),
  scene('undo', async ({ clickText, type, press }) => {
    await clickText('stayed in.', { side: 'end' });
    await type(' All of them.');
    await press('Mod+z');
    await type(' Some.');
  }),
  scene('Markdown is pasted', async ({ clickText, paste, type }) => {
    await clickText('stayed in.', { side: 'end' });
    await paste('\n## Boats\n\n- One is **red**.\n');
    await type(' The end.');
  }),
  scene('a link', async ({ select, press, type }) => {
    await select('boats');
    await press('Mod+k');
    await type('example.com');
    await press('Enter');
  }),
  scene('a text style', async ({ clickText, choose, type }) => {
    await clickText('The river', { side: 'start' });
    await choose('combobox', 'Text style', 'Heading 2');
    await type('So: ');
  }),
];
