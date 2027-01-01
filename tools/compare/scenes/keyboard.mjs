import { few, library, mixed, p } from '../documents.mjs';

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
const lines = () =>
  library({
    content: Array.from({ length: 60 }, (_, i) =>
      p(`Line ${i} of a long text.`)
    ),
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
    name: 'Tab out of the text and back',
    stored: { documents: lines() },
    async play({ clickText, press, type, capture }) {
      await clickText('Line 0 of a long text.');
      await press('ArrowDown', { times: 30 });
      await capture('in the middle');
      await press('Tab');
      await press('Shift+Tab');
      await capture('nothing has moved');
      await type('x');
      await capture('goes on there');
    },
  },
  {
    name: 'Tab back to a caret that was scrolled away',
    stored: { documents: lines() },
    async play({ clickText, press, scroll, capture }) {
      await clickText('Line 0 of a long text.');
      await press('ArrowDown', { times: 30 });
      await scroll({ x: 640, y: 400 }, -700);
      await press('Tab');
      await capture('somewhere else');
      await press('Shift+Tab');
      await capture('it comes to the middle');
      await scroll({ x: 640, y: 400 }, 900);
      await press('Shift+Tab');
      await press('Tab');
      await capture('from below too');
    },
  },
  {
    // Chrome only does that with a caret.
    name: 'Tab back to selected text that was scrolled away',
    stored: { documents: lines() },
    async play({ clickText, press, scroll, capture }) {
      await clickText('Line 0 of a long text.');
      await press('ArrowDown', { times: 30 });
      await press('Shift+ArrowDown', { times: 3 });
      await scroll({ x: 640, y: 400 }, -700);
      await press('Shift+Tab');
      await press('Tab');
      await capture('nothing has moved');
    },
  },
  {
    // The browser puts its caret at the start of the text, and ProseMirror takes it back.
    name: 'Tab into the text from a field',
    stored: { documents: lines() },
    async play({ clickText, press, click, walk, type, capture }) {
      await clickText('Line 0 of a long text.');
      await press('ArrowDown', { times: 30 });
      await click('combobox', 'Font size');
      await walk(14);
      await capture('the caret is at the lower edge');
      await type('x');
      await capture('goes on there');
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
