import {
  bullets,
  code,
  few,
  h,
  image,
  library,
  marked,
  p,
  png,
  quote,
  title,
} from '../documents.mjs';

export const covers = [
  'editor/Toolbar.tsx',
  'editor/Surfaces.tsx',
  'editor/textStyle.ts',
  'editor/fontSize.ts',
];

const text = () =>
  library({
    title: 'Rivers',
    content: [
      p('The river runs past the old mill.'),
      p('Nobody has lived there for years.'),
    ],
  });
const size = (pt) => ({ type: 'font_size', attrs: { pt } });

export const scenes = [
  {
    name: 'at rest in a short document',
    stored: { documents: text() },
  },
  {
    name: 'the size follows the width of the window',
    size: [1280, 800],
    stored: {
      documents: library({
        content: [title('Rivers'), p('The river runs past the old mill.')],
      }),
    },
    async play({ resize, clickText, capture }) {
      await capture('a title');
      await resize(600, 700);
      await capture('a title in a narrow window');
      await clickText('mill.', { side: 'end' });
      await capture('text in a narrow window');
      await resize(1280, 800);
      await capture('text in a wide window');
    },
  },
  {
    // These are 24.4992 points. The original rounds them to two decimals first, and so to 25 in the end.
    name: 'a size in a narrow window that is nearly half a point',
    size: [640, 800],
    stored: {
      documents: library({ content: [title(marked('Rivers', 'code'), ' 1')] }),
    },
    async play({ clickText, click, capture }) {
      await clickText('Rivers');
      await capture('in code');
      await click('button', 'Increase font size');
      await capture('a point larger');
    },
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
      await click('button', 'Italic (⌘I)');
      await type(' and cold');
      await capture('one is off again');
    },
  },
  {
    name: 'every mark on one word',
    stored: { documents: text() },
    async play({ select, click, capture }) {
      await select('river');
      for (const name of [
        'Bold (⌘B)',
        'Italic (⌘I)',
        'Underline (⌘U)',
        'Strikethrough',
        'Inline code',
      ])
        await click('button', name);
      await capture();
    },
  },
  {
    name: 'a mark over two paragraphs',
    stored: { documents: text() },
    async play({ select, click, capture }) {
      await select('old mill', 'Nobody has');
      await click('button', 'Bold (⌘B)');
      await capture('bold');
      await select('The river', 'for years.');
      await capture('a selection that is partly bold');
      await click('button', 'Bold (⌘B)');
      await capture('all of it');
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
      await click('button', 'Decrease font size');
      await capture('one less');
    },
  },
  {
    name: 'font size with the keyboard',
    stored: { documents: text() },
    async play({ select, click, press, type, capture }) {
      await select('river');
      await click('combobox', 'Font size');
      await press('ArrowDown', { times: 2 });
      await capture('two rows down');
      await press('Enter');
      await capture('chosen');
      await click('combobox', 'Font size');
      await type('3');
      await capture('a digit looks for a size');
      await type('3.5');
      await press('Enter');
      await capture('a size that is not in the list');
    },
  },
  {
    name: 'a font size that is not possible',
    stored: { documents: text() },
    async play({ select, click, press, type, capture }) {
      await select('river');
      await click('combobox', 'Font size');
      await press('Mod+a');
      await type('900');
      await press('Enter');
      await capture('says what is possible');
      await press('Escape');
      await capture('given up');
    },
  },
  {
    name: 'the smallest and the largest font size',
    stored: {
      documents: library({
        content: [
          p(marked('tiny', size(1)), ' and some text'),
          p(marked('Big', size(400))),
        ],
      }),
    },
    async play({ clickText, capture }) {
      await clickText('tiny', { side: 'start' });
      await capture('the smallest');
      await clickText('Big');
      await capture('the largest');
    },
  },
  {
    name: 'a selection with several font sizes',
    stored: {
      documents: library({
        content: [p('Small ', marked('and large', size(30)), ' again')],
      }),
    },
    async play({ select, click, capture }) {
      await select('Small', 'again');
      await capture('has no number');
      await click('button', 'Increase font size');
      await capture('each grows by one');
    },
  },
  {
    // Most of it was never on the screen.
    name: 'all of a long document in larger letters',
    stored: {
      documents: library({
        content: [
          ...Array.from({ length: 60 }, (_, i) =>
            p(`Line ${i} of a long text.`)
          ),
          p(marked('Slanted', { type: 'em' }), ' at the end.'),
        ],
      }),
    },
    async play({ clickText, press, click, capture }) {
      await clickText('Line 0 of a long text.');
      await press('Mod+a');
      await capture('everything has one size');
      await click('button', 'Increase font size');
      await press('ArrowRight');
      await capture('it grows down to the end');
    },
  },
  {
    name: 'font size for the text that comes next',
    stored: { documents: text() },
    async play({ clickText, click, type, press, capture }) {
      await clickText('mill.', { side: 'end' });
      await click('combobox', 'Font size');
      await click('option', '30');
      await type(' Big');
      await press('Enter');
      await type('still big');
      await capture('stays in the next paragraph');
    },
  },
  {
    name: 'text styles in the list',
    stored: { documents: text() },
    async play({ select, click, capture }) {
      await select('river');
      await click('combobox', 'Text style');
      await capture('open');
      await click('option', 'Title');
      await capture('a title');
      await click('combobox', 'Text style');
      await click('option', 'Heading 3');
      await capture('a heading');
      await click('combobox', 'Text style');
      await click('option', 'Code block');
      await capture('code');
      await click('combobox', 'Text style');
      await click('option', 'Normal text');
      await capture('normal again');
    },
  },
  {
    name: 'text styles with the keyboard',
    stored: { documents: text() },
    async play({ select, find, press, capture }) {
      await select('river');
      await find('combobox', 'Text style').focus();
      await press('Enter');
      await capture('open');
      await press('ArrowDown', { times: 2 });
      await press('Enter');
      await capture('chosen');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'a text style without a selection',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('river');
      await click('combobox', 'Text style');
      await click('option', 'Heading 2');
      await capture('changes nothing in a line with text');
    },
  },
  {
    name: 'every heading',
    stored: {
      documents: library({
        content: [
          title('A title'),
          ...[1, 2, 3, 4, 5, 6].map((level) => h(level, `Heading ${level}`)),
          p('Normal text'),
        ],
      }),
    },
    async play({ clickText, capture }) {
      await capture('at rest');
      await clickText('Heading 4');
      await capture('in the fourth');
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
      await click('button', 'Block quote');
      await capture('plain again');
    },
  },
  {
    name: 'a numbered list of two paragraphs',
    stored: { documents: text() },
    async play({ select, click, capture }) {
      await select('The river', 'for years.');
      await click('button', 'Numbered list');
      await capture('numbers');
      await click('button', 'Bulleted list');
      await capture('bullets change nothing at the top of a list');
      await click('button', 'Numbered list');
      await capture('plain again');
    },
  },
  {
    name: 'a divider',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('mill.', { side: 'end' });
      await click('button', 'Divider');
      await capture();
    },
  },
  {
    name: 'an image from a file',
    stored: { documents: text() },
    async play({ clickText, bring, click, capture }) {
      await clickText('mill.', { side: 'end' });
      bring({
        name: 'blue.png',
        type: 'image/png',
        bytes: png(300, 120),
      });
      await click('button', 'Insert image');
      await capture();
    },
  },
  {
    name: 'files that are not images',
    stored: { documents: text() },
    async play({ clickText, bring, click, capture }) {
      await clickText('mill.', { side: 'end' });
      bring({ name: 'notes.txt', type: 'text/plain', text: 'no image' });
      await click('button', 'Insert image');
      await capture('another kind');
      await click(
        'button',
        'GT Page can’t insert this image format. Choose a PNG, JPG, WebP or GIF. ×'
      );
      await capture('the message is gone');
      bring({
        name: 'huge.png',
        type: 'image/png',
        bytes: Buffer.alloc(8_000_001),
      });
      await click('button', 'Insert image');
      await capture('too large');
    },
  },
  {
    name: 'no file is chosen',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('mill.', { side: 'end' });
      await click('button', 'Insert image');
      await capture();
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
          bullets('An item'),
          quote(p('A quote')),
          code('js', 'let code'),
          image('/landscape.svg', 'Mountains'),
        ],
      }),
    },
    async play({ clickText, click, capture }) {
      await clickText('A heading');
      await capture('in a heading');
      await clickText('bold');
      await capture('in bold');
      await clickText('code');
      await capture('in code');
      await clickText('An item');
      await capture('in a list');
      await clickText('A quote');
      await capture('in a quote');
      await clickText('let code');
      await capture('in a code block');
      await click('img', 'Mountains');
      await capture('on an image');
    },
  },
  {
    name: 'the mouse is over its buttons',
    stored: { documents: text() },
    async play({ hover, capture }) {
      await hover('button', 'Bold (⌘B)');
      await capture('bold');
      await hover('combobox', 'Text style');
      await capture('the text style');
      await hover('button', 'Undo (⌘Z)');
      await capture('one that cannot be used');
    },
  },
  {
    name: 'Tab goes through its buttons',
    stored: { documents: text() },
    async play({ find, walk, capture }) {
      await find('button', 'Toggle writing suggestions').focus();
      await walk(36);
      await capture('forward');
      await walk(4, { back: true });
      await capture('and back');
    },
  },
  {
    name: 'its last buttons are shown, and then another document',
    size: [420, 600],
    stored: { documents: few() },
    async play({ clickText, click, capture }) {
      const open = async (name) => {
        await click('button', 'Toggle library');
        await click('button', name, { in: ['complementary'] });
      };
      await open(/^Groceries/);
      await clickText('Bread');
      await click('button', 'Block quote');
      await capture('further to the side');
      // The app has read this one already. While it reads one, it has no toolbar.
      await open(/^Letter to Ada/);
      await capture('begins at its start');
    },
  },
];
