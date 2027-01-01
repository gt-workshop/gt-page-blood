import {
  br,
  bullets,
  code,
  few,
  h,
  library,
  link,
  marked,
  numbers,
  p,
  quote,
  title,
} from '../documents.mjs';

export const covers = [
  'editor/Page.tsx',
  'editor/schema.ts',
  'editor/pageDocument.ts',
  'editor/linked.ts',
  'library/documentName.ts',
];

const text = () =>
  library({
    title: 'Rivers',
    content: [
      p('The river runs past the old mill.'),
      p('Nobody has lived there for years.'),
    ],
  });

const LONG =
  'The river was very cold, and nobody had expected to see the old boats there before the evening came, because all of them had been sold.';
/**
 * Lines that somebody has broken by hand, as in many files. Where somebody writes, the original makes one line of those around
 * it, but no further than up to the next mark, and there are some over each long sentence.
 */
const BROKEN = [
  `We walk home.\nIt rains. ${LONG} They eat bread.\n`,
  marked('The choir sings\nall night', 'strong'),
  ' and we read\n',
  link('what Ann\nwrote', 'https://example.com/ann'),
  ' in ',
  marked('ann.txt', 'code'),
  `.\nIt snows. ${LONG} They sing.\nWe sleep.`,
];

export const scenes = [
  {
    name: 'in an empty document',
    stored: { documents: library({}) },
    async play({ type, press, capture }) {
      await capture('asks to start');
      await type('Rain');
      await capture('a word');
      await press('Enter');
      await type('More rain.');
      await capture('a second paragraph');
      await press('Backspace', { times: 15 });
      await capture('empty again');
    },
  },
  {
    name: 'Enter splits a paragraph and Backspace joins it',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('past', { side: 'start' });
      await press('Enter');
      await capture('split');
      await press('Backspace');
      await capture('joined');
      await press('Delete', { times: 5 });
      await capture('deleted forward');
      await press('Mod+ArrowRight');
      await press('Delete');
      await capture('joined with the next one');
    },
  },
  {
    name: 'Shift+Enter does nothing',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('past', { side: 'start' });
      await press('Shift+Enter');
      await capture();
    },
  },
  {
    name: 'lines within a paragraph',
    stored: {
      documents: library({
        content: [p('The first line', br, 'the second', br, br, 'the last')],
      }),
    },
    async play({ clickText, press, type, capture }) {
      await clickText('the second', { side: 'start' });
      await press('Mod+ArrowLeft');
      await type('and ');
      await capture('typed in the second line');
      await press('Mod+ArrowLeft');
      await press('Backspace');
      await capture('joined with the first');
      await press('ArrowDown');
      await capture('in the empty line');
    },
  },
  ...[
    ['a paragraph', p(BROKEN)],
    ['a list', bullets(p(BROKEN))],
    ['a quotation', quote(p(BROKEN))],
  ].map(([where, block]) => ({
    name: `in ${where} with lines broken by hand`,
    stored: { documents: library({ content: [block] }) },
    async play({ clickText, press, type, capture }) {
      await clickText('We sleep', { side: 'end' });
      await type('x');
      await capture('a letter');
      await press('Backspace');
      await capture('erased');
      await type(' ');
      await capture('a space');
      await clickText('It rains', { side: 'start' });
      await press('Backspace');
      await capture('two lines joined');
      await clickText('sings', { side: 'end' });
      await type('x');
      await capture('a letter in bold');
      await clickText('what Ann', { side: 'end' });
      await type('x');
      await capture('a letter in a link');
      await clickText('ann.txt', { side: 'end' });
      await type('x');
      await capture('a letter in code');
      await clickText('It snows', { side: 'end' });
      await press('Enter');
      await capture('two blocks');
    },
  })),
  {
    name: 'Enter after a heading',
    stored: {
      documents: library({ content: [title('Rivers'), h(2, 'The mill')] }),
    },
    async play({ clickText, press, type, capture }) {
      await clickText('The mill', { side: 'end' });
      await press('Enter');
      await type('It is old.');
      await capture('normal text');
      await clickText('The mill', { side: 'start' });
      await press('Enter');
      await capture('an empty heading before it');
      await clickText('Rivers', { side: 'end' });
      await press('Enter');
      await type('Below the title.');
      await capture('normal text below a title');
    },
  },
  {
    name: 'Backspace at the start of a heading',
    stored: {
      documents: library({ content: [h(2, 'The mill'), p('It is old.')] }),
    },
    async play({ clickText, press, capture }) {
      await clickText('The mill', { side: 'start' });
      await press('Mod+ArrowLeft');
      await press('Backspace');
      await capture('nothing before it');
      await clickText('It is old.', { side: 'start' });
      await press('Mod+ArrowLeft');
      await press('Backspace');
      await capture('the text joins the heading');
    },
  },
  {
    name: 'shortcuts for headings and normal text',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('river');
      await press('Mod+Alt+1');
      await capture('a large heading');
      await press('Mod+Alt+2');
      await capture('a smaller one');
      await press('Mod+Alt+0');
      await capture('normal text');
    },
  },
  {
    name: 'shortcuts for marks',
    stored: { documents: text() },
    async play({ select, press, capture }) {
      await select('river');
      await press('Mod+b');
      await press('Mod+i');
      await press('Mod+u');
      await capture('three marks');
      await press('Mod+Shift+.');
      await press('Mod+Shift+.');
      await capture('and two points larger');
      await press('Mod+Shift+,');
      await capture('one point smaller');
    },
  },
  {
    name: 'a list grows, goes deeper and ends',
    stored: { documents: library({ content: [bullets('Bread', 'Milk')] }) },
    async play({ clickText, press, type, capture }) {
      await clickText('Milk', { side: 'end' });
      await press('Enter');
      await type('Two lemons');
      await capture('a new item');
      await press('Tab');
      await capture('one level deeper');
      await press('Enter');
      await type('Three');
      await press('Shift+Tab');
      await capture('back to the first level');
      await press('Enter');
      await capture('an empty item');
      await press('Enter');
      await capture('ends the list');
      await type('After the list');
      await capture('normal text');
    },
  },
  {
    name: 'Backspace at the start of an item',
    stored: {
      documents: library({
        content: [numbers('One', 'Two', 'Three'), p('After')],
      }),
    },
    async play({ clickText, press, capture }) {
      await clickText('Two', { side: 'start' });
      await press('Mod+ArrowLeft');
      await press('Backspace');
      await capture('once');
      await press('Backspace');
      await capture('twice');
      await clickText('After', { side: 'start' });
      await press('Mod+ArrowLeft');
      await press('Backspace');
      await capture('the text after the list');
    },
  },
  {
    name: 'an item is split in the middle',
    stored: {
      documents: library({ content: [numbers('One and two', 'Three')] }),
    },
    async play({ clickText, press, capture }) {
      await clickText('and', { side: 'start' });
      await press('Enter');
      await capture('split');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'deep lists',
    stored: {
      documents: library({
        content: [
          bullets([
            'One',
            bullets([
              'Two',
              bullets(['Three', numbers('Four', ['Five', numbers('Six')])]),
            ]),
          ]),
          numbers(...Array.from({ length: 11 }, (_, i) => `Number ${i + 1}`)),
        ],
      }),
    },
  },
  {
    name: 'Enter leaves a quote',
    stored: { documents: library({ content: [quote(p('Said once.'))] }) },
    async play({ clickText, press, type, capture }) {
      await clickText('Said once.', { side: 'end' });
      await press('Enter');
      await type('Said twice.');
      await capture('a second paragraph in it');
      await press('Enter');
      await press('Enter');
      await type('Outside.');
      await capture('after it');
    },
  },
  {
    name: 'Enter and arrows in a code block',
    stored: { documents: library({ content: [code('', 'one\ntwo')] }) },
    async play({ clickText, press, type, capture }) {
      await clickText('two', { side: 'end' });
      await press('Enter');
      await type('  three');
      await capture('a new line');
      await press('ArrowDown');
      await capture('the arrow leaves it');
      await press('Mod+Enter');
      await type('After the code.');
      await capture('a paragraph after it');
    },
  },
  {
    name: 'the whole document is selected and replaced',
    stored: { documents: few() },
    async play({ clickText, press, type, capture }) {
      await clickText('river');
      await press('Mod+a');
      await capture('selected');
      await type('N');
      await capture('one letter');
      await type('ew text');
      await press('Mod+z');
      await capture('undone');
      await press('Mod+z');
      await capture('undone twice');
    },
  },
  {
    name: 'everything is selected from outside of the document',
    stored: { documents: few() },
    async play({ click, press, capture }) {
      await click('button', 'Toggle writing suggestions');
      await press('Mod+a');
      await capture('selected');
      await press('Backspace');
      await capture('deleted');
    },
  },
  {
    name: 'everything is replaced from outside of the document',
    stored: { documents: few() },
    async play({ click, press, type, paste, capture }) {
      const selectAll = async () => {
        await click('button', 'Toggle writing suggestions');
        await press('Mod+a');
      };
      await selectAll();
      await press('Mod+x');
      await capture('cut');
      await selectAll();
      await press('Mod+v');
      await capture('pasted again');
      await selectAll();
      await type('New text');
      await capture('typed over');
      await press('Mod+z');
      await capture('undone');
      await selectAll();
      await paste('# A heading\n\nand *text*');
      await capture('pasted over');
    },
  },
  {
    name: 'everything in a field or a dialog is selected there',
    stored: { documents: few() },
    async play({ clickText, click, press, type, capture }) {
      await clickText('river', { times: 2 });
      await press('Mod+k');
      await type('example.com/river');
      await press('Mod+a');
      await capture('an address');
      await press('Escape');
      await click('button', 'Settings');
      await press('Mod+a');
      await capture('in a dialog');
    },
  },
  {
    name: 'undo goes back step by step',
    stored: { documents: text() },
    async play({ clickText, type, wait, press, capture }) {
      await clickText('mill.', { side: 'end' });
      await type(' One.');
      await wait(2000);
      await type(' Two.');
      await press('Mod+b');
      await type(' Three.');
      await press('Mod+z');
      await capture('once');
      await press('Mod+z');
      await capture('twice');
      await press('Mod+Shift+z');
      await capture('and forward');
      await press('Mod+y');
      await capture('with the other shortcut');
    },
  },
  {
    name: 'undo while a button beside the text has the focus',
    stored: { documents: text() },
    async play({ clickText, type, wait, click, press, capture }) {
      await clickText('mill.', { side: 'end' });
      await type(' One.');
      await wait(2000);
      await type(' Two.');
      await click('button', 'Toggle library');
      await press('Mod+z');
      await capture('once');
      await press('Mod+z');
      await capture('twice');
    },
  },
  {
    name: 'a change in the text ends what can be done again',
    stored: { documents: text() },
    async play({ clickText, type, press, capture }) {
      await clickText('mill.', { side: 'end' });
      await type(' One.');
      await press('Mod+z');
      await type('x');
      await press('Mod+Shift+z');
      await capture();
    },
  },
  {
    name: 'a double click selects a word and a third click the paragraph',
    stored: { documents: text() },
    async play({ clickText, capture }) {
      await clickText('river', { times: 2 });
      await capture('a word');
      await clickText('lived', { times: 3 });
      await capture('a paragraph');
    },
  },
  {
    name: 'the caret moves with the keyboard',
    stored: {
      documents: library({
        content: [
          p(
            'A long paragraph that fills more than one line of the page, so that the arrow keys have somewhere to go and the caret has to keep its place in each of the lines.'
          ),
          p('The last one.'),
        ],
      }),
    },
    async play({ clickText, press, capture }) {
      await clickText('fills', { side: 'start' });
      await press('ArrowDown');
      await capture('one line down');
      await press('Alt+ArrowRight');
      await capture('a word further');
      await press('Mod+ArrowRight');
      await capture('the end of the line');
      await press('Shift+Alt+ArrowLeft', { times: 2 });
      await capture('two words selected');
      await press('Mod+ArrowDown');
      await capture('the end of the document');
      await press('Mod+Shift+ArrowUp');
      await capture('everything before it selected');
    },
  },
  {
    name: 'words are deleted with the keyboard',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('mill.', { side: 'end' });
      await press('Alt+Backspace');
      await capture('a word');
      await press('Mod+Backspace');
      await capture('the line');
    },
  },
  {
    name: 'a click below the text puts the caret at the end',
    stored: { documents: text() },
    async play({ clickAt, capture }) {
      await clickAt(600, 600);
      await capture('far below');
      await clickAt(960, 155);
      await capture('beside the first paragraph');
    },
  },
  {
    name: 'an input method writes Japanese',
    stored: { documents: text() },
    async play({ clickText, compose, press, capture }) {
      await clickText('mill.', { side: 'end' });
      await compose('か', 'かわ', '川');
      await capture('a word');
      await press('Enter');
      await compose('み', 'みず', '水');
      await capture('another one');
    },
  },
  {
    // The size in the toolbar is that of the letters at the caret, which are smaller in code.
    name: 'an input method writes in code',
    stored: { documents: text() },
    async play({ clickText, click, compose, capture }) {
      await clickText('mill.', { side: 'end' });
      await click('button', /^Inline code/);
      await compose('n', 'ni', '你');
      await capture('the first word');
      await compose('h', 'hao', '好');
      await capture('the next one');
    },
  },
  {
    name: 'Greek and Russian words in an English text',
    stored: { documents: text() },
    async play({ clickText, type, press, capture }) {
      await clickText('past', { side: 'start' });
      await type('мимо ');
      await capture('a Russian word');
      await press('Mod+i');
      await type('Ταξίδι ');
      await capture('a slanted Greek word');
      await press('Mod+i');
      await press('Backspace', { times: 12 });
      await capture('only English again');
    },
  },
  {
    name: 'signs that not every font has',
    stored: { documents: text() },
    async play({ clickText, type, capture }) {
      await clickText('mill.', { side: 'end' });
      await type(
        ' № 5, ₽20, x ∈ ℝ, H₂O, ⅔, ✓ ☐ ◐ ⌘K, x̂ and ṽ, Łódź, İzmir, Việt.'
      );
      await capture();
    },
  },
  {
    name: 'text from right to left',
    stored: {
      documents: library({
        content: [
          title('رسالة'),
          p('كان النهر عاليا هذا الصباح.'),
          p('And some English.'),
        ],
      }),
    },
    async play({ clickText, press, type, capture }) {
      await capture('at rest');
      await clickText('هذا');
      await press('Mod+ArrowRight');
      await type(' نعم');
      await capture('typed');
    },
  },
  {
    name: 'small pictures and accents',
    stored: {
      documents: library({ content: [p('👩‍👩‍👧 and 🇳🇴 and é and ﷺ.')] }),
    },
    async play({ clickText, press, capture }) {
      await clickText(' and 🇳🇴', { side: 'start' });
      await press('Backspace');
      await capture('a family is one character');
    },
  },
  {
    name: 'several spaces and tabs',
    stored: { documents: text() },
    async play({ clickText, type, press, capture }) {
      await clickText('mill.', { side: 'end' });
      await type('   three   spaces');
      await capture('spaces');
      await press('Tab');
      await capture('Tab leaves the text or stays');
    },
  },
  {
    name: 'a long word and a long line',
    stored: {
      documents: library({
        content: [
          p(`https://example.com/${'path/'.repeat(40)}end`),
          p(`A${'a'.repeat(300)}`),
          code('', `let long = ${'1 + '.repeat(60)}1`),
        ],
      }),
    },
  },
  {
    name: 'the page follows the caret',
    size: [1280, 420],
    stored: { documents: text() },
    async play({ clickText, press, type, capture }) {
      await clickText('for years.', { side: 'end' });
      await press('Enter', { times: 12 });
      await type('Down here.');
      await capture('down');
      await press('Mod+ArrowUp');
      await capture('and up again');
    },
  },
  {
    name: 'the name follows the first words until it is fixed',
    stored: { documents: library({}) },
    async play({ type, press, click, capture }) {
      await type('One two three four five six seven eight');
      await capture('six words');
      await press('Enter');
      await press('Mod+Alt+1');
      await type('A heading');
      await capture('a heading does not count after a text');
      await click('combobox', 'Text style');
      await press('Escape');
      await capture('the list opens and closes');
    },
  },
  {
    name: 'marks end where they should',
    stored: {
      documents: library({
        content: [
          p(
            'See ',
            marked('bold', 'strong'),
            ' and ',
            marked('code', 'code'),
            ' here'
          ),
        ],
      }),
    },
    async play({ clickText, press, type, capture }) {
      await clickText('bold', { side: 'end' });
      await type('er');
      await capture('bold goes on');
      await clickText('code', { side: 'end' });
      await type('x');
      await capture('code goes on');
      await press('ArrowRight');
      await type('y');
      await capture('after it');
    },
  },
];
