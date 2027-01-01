import {
  bullets,
  code,
  component,
  few,
  h,
  image,
  library,
  link,
  marked,
  mdx,
  p,
  rule,
  source,
  span,
  title,
} from '../documents.mjs';

export const covers = [
  'editor/EditorMenu.tsx',
  'editor/Surfaces.tsx',
  'editor/context.ts',
  'editor/clipboard.ts',
];

const text = () =>
  library({
    title: 'Rivers',
    content: [
      p('The river runs past the ', marked('old mill', 'strong'), '.'),
      p('See the ', link('field notes', 'https://example.com/notes'), '.'),
      p('Nobody has lived there for years.'),
    ],
  });
const right = { button: 'right' };

export const scenes = [
  {
    name: 'on a word',
    stored: { documents: text() },
    async play({ clickText, clickAt, press, capture }) {
      await clickText('river', right);
      await capture('selects it');
      await press('Escape');
      await capture('closed with Escape');
      await clickText('lived', right);
      await clickAt(900, 600);
      await capture('closed with a click beside it');
    },
  },
  {
    name: 'on a selection',
    stored: { documents: text() },
    async play({ select, clickText, press, capture }) {
      await select('river', 'past');
      await clickText('runs', right);
      await capture('keeps it');
      await press('Escape');
      await clickText('lived', right);
      await capture('on a word beside it');
    },
  },
  {
    name: 'beside the text of a line',
    stored: { documents: text() },
    async play({ clickAt, capture }) {
      await clickAt(900, 182, right);
      await capture('selects no word');
    },
  },
  {
    name: 'on a link',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('field notes', right);
      await capture('selects all of it');
      await click('menuitem', 'Open link');
      await capture('opened');
      await clickText('field notes', right);
      await click('menuitem', 'Copy link');
      await capture('copied');
      await clickText('field notes', right);
      await click('menuitem', 'Edit link');
      await capture('edited');
    },
  },
  {
    name: 'a link is removed',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('field notes', right);
      await click('menuitem', 'Remove link');
      await capture();
    },
  },
  {
    name: 'a word becomes a link',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('lived', right);
      await click('menuitem', 'Insert link');
      await capture();
    },
  },
  {
    name: 'on an image and a divider',
    stored: {
      documents: library({
        content: [
          p('Above.'),
          rule,
          image('/landscape.svg', 'Mountains'),
          p('Below.'),
        ],
      }),
    },
    async play({ click, clickText, capture }) {
      await click('img', 'Mountains', right);
      await capture('an image');
      await click('menuitem', 'Delete image');
      await capture('the image is gone');
      await click('separator', undefined, {
        ...right,
        in: ['textbox', 'Document body'],
      });
      await capture('a divider');
      await click('menuitem', 'Delete divider');
      await clickText('Below.');
      await capture('both are gone');
    },
  },
  {
    name: 'on a passage with a suggestion',
    stored: {
      documents: library({
        content: [p('The letter was written by the keeper, very quickly.')],
      }),
    },
    async play({ clickText, click, capture }) {
      await clickText('written', right);
      await capture('offers the suggestion');
      await click('menuitem', 'Show writing suggestion');
      await capture('shows it');
    },
  },
  {
    name: 'in an empty document',
    stored: { documents: library({}) },
    async play({ clickAt, capture }) {
      await clickAt(400, 182, right);
      await capture();
    },
  },
  {
    name: 'in a code block',
    stored: {
      documents: library({ content: [code('js', 'let river = 1'), p('Text')] }),
    },
    async play({ clickText, capture }) {
      await clickText('river', right);
      await capture();
    },
  },
  {
    name: 'with the keyboard',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('river');
      await press('Shift+F10');
      await capture('opens at the caret');
      await press('ArrowDown', { times: 2 });
      await capture('two rows down');
      await press('End');
      await capture('the last row');
      await press('ArrowDown');
      await press('ArrowUp');
      await press('Home');
      await capture('the first row');
      await press('Tab');
      await capture('Tab closes it');
      await press('Mod+Shift+\\');
      await capture('another shortcut');
    },
  },
  {
    name: 'with the keyboard on a selection',
    native: { needs: 'a key for menus, which Blood’s `ui` doesn’t know' },
    stored: { documents: text() },
    async play({ select, press, capture }) {
      await select('river', 'past');
      await press('ContextMenu');
      await capture('opens at its end');
      await press('Enter');
      await capture('cuts it');
    },
  },
  {
    name: 'on Windows',
    system: 'windows',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('field notes');
      await press('Escape');
      await press('Control+Shift+x');
      await capture();
    },
  },
  {
    name: 'near the corner of the window',
    size: [1280, 620],
    stored: {
      documents: library({
        content: [
          ...Array.from({ length: 12 }, (_, i) => p(`Paragraph ${i + 1}.`)),
          p(`${'word '.repeat(60)}end`),
        ],
      }),
    },
    async play({ clickText, scroll, capture }) {
      await scroll({ text: 'Paragraph 3.' }, 2000);
      await clickText('Paragraph 12.', right);
      await capture('has no room below');
    },
  },
  {
    name: 'scrolling closes it',
    size: [1280, 500],
    stored: {
      documents: library({
        content: Array.from({ length: 30 }, (_, i) => p(`Paragraph ${i + 1}.`)),
      }),
    },
    async play({ clickText, scroll, resize, capture }) {
      await clickText('Paragraph 2.', right);
      await scroll({ x: 900, y: 300 }, 200);
      await capture('the page moved');
      await clickText('Paragraph 9.', right);
      await resize(1200, 500);
      await capture('another width of the window does not');
    },
  },
  {
    name: 'cut and paste',
    stored: { documents: text() },
    async play({ select, clickText, click, press, capture }) {
      await select('old mill');
      await clickText('mill', right);
      await click('menuitem', 'Cut');
      await capture('cut');
      await clickText('years.', { side: 'end' });
      await press('Shift+F10');
      await click('menuitem', 'Paste');
      await capture('pasted');
      await press('Shift+F10');
      await click('menuitem', 'Paste without formatting');
      await capture('pasted without formatting');
    },
  },
  {
    name: 'other formats are pasted',
    stored: { documents: text() },
    async play({ clickText, press, paste, click, capture }) {
      const pasteFromMenu = async (item = 'Paste') => {
        await press('Shift+F10');
        await click('menuitem', item);
      };
      await clickText('years.', { side: 'end' });
      await paste({
        html: '<p>A <b>bold</b> word</p><ul><li>and a list</li></ul>',
        text: 'A bold word\nand a list',
      });
      await pasteFromMenu();
      await capture('with formatting');
      await pasteFromMenu('Paste without formatting');
      await capture('without formatting');
      await paste('\n\n## A *heading*\n\nand text');
      await pasteFromMenu();
      await capture('Markdown');
      await pasteFromMenu('Paste without formatting');
      await capture('Markdown as it is');
      await paste('https://example.com/mill');
      await clickText('lived', right);
      await click('menuitem', 'Paste');
      await capture('an address over a word');
    },
  },
  {
    name: 'on several blocks',
    stored: {
      documents: library({
        content: [
          title('Rivers'),
          p('Some text about them.'),
          bullets('First', 'Second', 'Third'),
          code('js', 'let river;'),
        ],
      }),
    },
    async play({ select, clickText, click, press, capture }) {
      await select('text', 'Second');
      await clickText('about', right);
      await capture('keeps the selection');
      await click('menuitem', 'Cut');
      await capture('cut');
      await clickText('Rivers', right);
      await capture('on the title');
      await click('menuitem', 'Paste');
      await capture('pasted over its word');
      await press('Mod+a');
      await clickText('Third', right);
      await capture('everything is selected');
      await click('menuitem', 'Delete');
      await capture('and deleted');
    },
  },
  {
    name: 'on components',
    stored: {
      documents: library({
        title: 'guide.mdx',
        importFormat: 'mdx',
        content: mdx(
          source('import { River } from "./river"'),
          component('Callout', 'type="tip"', p('Mind the gap.')),
          p('Press ', span('Kbd', '', 'Esc'), ' to leave.'),
          p('After.')
        ),
      }),
    },
    async play({ clickText, click, capture }) {
      await clickText('gap', right);
      await capture('a word in one');
      await click('menuitem', 'Cut');
      await clickText('Esc', right);
      await capture('one within a line');
      await click('menuitem', 'Paste');
      await capture('pasted there');
      await clickText('import', right);
      await capture('source');
    },
  },
  {
    name: 'copy and delete',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('mill', right);
      await click('menuitem', 'Copy');
      await capture('copied');
      await clickText('lived', right);
      await click('menuitem', 'Delete');
      await capture('deleted');
    },
  },
  {
    name: 'the clipboard is not allowed',
    clipboard: false,
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('river', right);
      await click('menuitem', 'Paste');
      await capture('pasting');
      await clickText('river', right);
      await capture('opening the menu again');
      await click('menuitem', 'Paste without formatting');
      await capture('pasting without formatting');
      await clickText('field notes', right);
      await click('menuitem', 'Copy link');
      await capture('copying a link');
    },
  },
  {
    name: 'an empty clipboard',
    stored: { documents: text() },
    async play({ paste, press, clickText, click, capture }) {
      await clickText('years.', { side: 'end' });
      await paste({ 'application/x-river': 'nothing to see' });
      await capture('with the keyboard');
      await press('Shift+F10');
      await click('menuitem', 'Paste');
      await capture('from the menu');
    },
  },
  {
    name: 'formatting is cleared',
    stored: {
      documents: library({
        content: [
          h(2, 'A ', marked('bold', 'strong'), ' heading'),
          p(
            marked('Every', 'strong', 'em'),
            ' ',
            marked('kind', 'underline', 'strike'),
            ' of ',
            marked('mark', { type: 'font_size', attrs: { pt: 30 } }),
            ' and ',
            marked('code', 'code'),
            ' and a ',
            link('link', 'https://example.com'),
            '.'
          ),
        ],
      }),
    },
    async play({ press, clickText, click, capture }) {
      await clickText('Every');
      await press('Mod+a');
      await clickText('kind', right);
      await capture('can be cleared');
      await click('menuitem', 'Clear formatting');
      await capture('cleared');
      await clickText('kind', right);
      await capture('there is nothing to clear');
    },
  },
  {
    name: 'undo, redo and select all',
    stored: { documents: few() },
    async play({ clickText, type, click, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await type(' Rain.');
      await clickText('boats', right);
      await click('menuitem', 'Undo');
      await capture('undone');
      await clickText('boats', right);
      await capture('can be done again');
      await click('menuitem', 'Redo');
      await clickText('boats', right);
      await click('menuitem', 'Select all');
      await capture('everything is selected');
    },
  },
  {
    name: 'dark',
    theme: 'dark',
    stored: { documents: text() },
    async play({ clickText, capture }) {
      await clickText('field notes', right);
      await capture();
    },
  },
];
