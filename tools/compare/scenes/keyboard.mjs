import { few, mixed } from '../documents.mjs';

export const covers = [
  'workspace/WorkspaceShell.tsx',
  'workspace/Workspace.tsx',
  'workspace/DocumentList.tsx',
  'workspace/DocumentTree.tsx',
  'editor/Toolbar.tsx',
  'editor/Surfaces.tsx',
  'editor/WritingNotes.tsx',
  'editor/pageDocument.ts',
];

const stored = () => ({
  documents: mixed(),
  settings: { 'document-folders': [{ path: 'Letters', files: [] }] },
});
const inLibrary = { in: ['complementary'] };

export const scenes = [
  {
    name: 'Tab goes through the whole page',
    stored: stored(),
    async play({ walk, capture }) {
      for (let part = 1; part <= 5; part++) {
        await walk(12);
        await capture(`after ${part * 12} times`);
      }
    },
  },
  {
    name: 'Shift+Tab goes back from the end',
    stored: stored(),
    async play({ walk, capture }) {
      for (let part = 1; part <= 5; part++) {
        await walk(12, { back: true });
        await capture(`after ${part * 12} times`);
      }
    },
  },
  {
    name: 'Tab goes through the library over the page',
    size: [1000, 700],
    stored: stored(),
    async play({ click, walk, capture }) {
      await click('button', 'Toggle library');
      await walk(20);
      await capture();
    },
  },
  {
    name: 'Tab on a phone with a keyboard',
    phone: true,
    stored: stored(),
    async play({ walk, capture }) {
      await walk(24);
      await capture();
    },
  },
  ...[
    ['Rename', 6],
    ['Move', 6],
    ['Delete', 4],
  ].map(([command, times]) => ({
    name: `Tab stays in a dialog: ${command.toLowerCase()}`,
    stored: stored(),
    async play({ click, walk, capture }) {
      await click('button', 'More actions for “Groceries”');
      await click('button', command, inLibrary);
      await walk(times);
      await capture('forwards');
      await walk(times, { back: true });
      await capture('backwards');
    },
  })),
  {
    name: 'the focus goes back to where a dialog came from',
    stored: stored(),
    async play({ find, press, capture }) {
      await find('button', 'New folder').focus();
      await press('Enter');
      await press('Escape');
      await capture('a button');
      await find('button', 'More actions for “Groceries”').focus();
      await press('Enter');
      await press('ArrowDown');
      await press('Enter');
      await capture('a dialog of a menu');
      await press('Escape');
      await capture('the menu');
    },
  },
  {
    name: 'everything is selected without the focus in the text',
    stored: stored(),
    async play({ click, press, capture }) {
      await click('button', 'Toggle library');
      await press('Mod+a');
      await capture('the whole document');
      await press('Backspace');
      await capture('deleted');
      await press('Mod+z');
      await capture('and back');
    },
  },
  {
    name: 'everything is selected in a field',
    stored: stored(),
    async play({ click, press, capture }) {
      await click('button', 'New folder');
      await press('a');
      await press('Mod+a');
      await capture();
    },
  },
  {
    name: 'the keys of Windows',
    system: 'windows',
    stored: { documents: few() },
    async play({ select, press, capture }) {
      await select('boats');
      await press('Mod+b');
      await press('Mod+i');
      await capture('bold and italic');
      await press('Mod+z');
      await press('Mod+y');
      await capture('undone and done again');
      await press('Mod+k');
      await capture('a link');
    },
  },
  {
    name: 'keys of a Mac on Windows do nothing',
    system: 'windows',
    stored: { documents: few() },
    async play({ select, press, capture }) {
      await select('boats');
      await press('Meta+b');
      await capture();
    },
  },
];
