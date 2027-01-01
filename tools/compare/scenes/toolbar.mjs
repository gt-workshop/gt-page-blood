import { h, library, marked, p } from '../documents.mjs';

export const covers = [
  'src/editor/Toolbar.tsx',
  'src/editor/textStyle.ts',
  'src/editor/fontSize.ts',
];

const text = () =>
  library({
    title: 'Rivers',
    content: [
      p('The river runs past the old mill.'),
      p('Nobody has lived there for years.'),
    ],
  });

export const scenes = [
  {
    name: 'at rest in a short document',
    stored: { documents: text() },
  },
  {
    name: 'bold turns on and off for a selection',
    stored: { documents: text() },
    async play({ select, click, capture }) {
      await select('river');
      await capture('selected');
      await click('button', 'Bold (⌘B)');
      await capture('bold');
      await click('button', 'Bold (⌘B)');
      await capture('plain again');
    },
  },
  {
    name: 'marks turn on for the text that comes next',
    stored: { documents: text() },
    async play({ clickText, click, type, capture }) {
      await clickText('mill.', { side: 'end' });
      await click('button', 'Italic (⌘I)');
      await click('button', 'Underline (⌘U)');
      await capture('two are on');
      await type(' Wet');
      await capture('typed');
    },
  },
  {
    name: 'undo and redo',
    stored: { documents: text() },
    async play({ select, click, capture }) {
      await select('old mill');
      await click('button', 'Strikethrough');
      await click('button', 'Undo (⌘Z)');
      await capture('undone');
      await click('button', 'Redo (⇧⌘Z)');
      await capture('done again');
    },
  },
  {
    name: 'font size with the buttons and the list',
    stored: { documents: text() },
    async play({ select, click, capture }) {
      await select('river');
      await click('button', 'Increase font size');
      await capture('larger');
      await click('combobox', 'Font size');
      await capture('list');
      await click('option', '24');
      await capture('24 points');
    },
  },
  {
    name: 'lists and quotes',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('river');
      await click('button', 'Bulleted list');
      await capture('bullets');
      await click('button', 'Bulleted list');
      await click('button', 'Block quote');
      await capture('quote');
    },
  },
  {
    name: 'shows what is at the caret',
    stored: {
      documents: library({
        title: 'Marks',
        content: [
          h(2, 'A heading'),
          p(
            'Plain and ',
            marked('bold', 'strong'),
            ' and ',
            marked('code', 'code'),
            '.'
          ),
        ],
      }),
    },
    async play({ clickText, capture }) {
      await clickText('A heading');
      await capture('in a heading');
      await clickText('bold');
      await capture('in bold');
      await clickText('code');
      await capture('in code');
    },
  },
];
