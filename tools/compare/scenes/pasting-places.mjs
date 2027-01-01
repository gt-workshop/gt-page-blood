import {
  bullets,
  code,
  component,
  h,
  image,
  library,
  link,
  marked,
  mdx,
  numbers,
  p,
  picture,
  quote,
  span,
  title,
} from '../documents.mjs';
import { pictureOfSite } from '../programs.mjs';

export const covers = [
  'src/editor/clipboard.ts',
  'src/editor/links.ts',
  'src/editor/schema.ts',
];

const LINES = 'One line\nand another\n\nA new paragraph';
const BLOCKS = {
  html: '<h2>Lakes</h2><p>They are <em>still</em>.</p>',
  text: 'Lakes\nThey are still.',
};
const document = (...content) => ({ documents: library({ content }) });

export const scenes = [
  {
    name: 'in a list',
    stored: document(
      bullets('Bread', ['Fruit', numbers('Apples', 'Pears')]),
      p('After.')
    ),
    async play({ clickText, paste, capture }) {
      await clickText('Bread', { side: 'end' });
      await paste(' and butter');
      await capture('a few words');
      await paste(LINES);
      await capture('several lines');
      await clickText('Apples', { side: 'end' });
      await paste({
        html: '<ul><li>Red</li><li>Green</li></ul>',
        text: 'Red\nGreen',
      });
      await capture('a list');
      await clickText('Pears', { side: 'start' });
      await paste('- Markdown\n- in a list');
      await capture('a list in Markdown');
    },
  },
  {
    name: 'in a quote',
    stored: document(quote(p('Quoted text.'), p('More of it.')), p('After.')),
    async play({ clickText, paste, press, capture }) {
      await clickText('Quoted text.', { side: 'end' });
      await paste(LINES);
      await capture('several lines');
      await paste(BLOCKS);
      await capture('a heading and a paragraph');
      await clickText('More of it.', { side: 'end' });
      await press('Enter');
      await paste('> Another quote');
      await capture('a quote in Markdown');
    },
  },
  {
    name: 'in a heading',
    stored: document(h(2, 'The river'), p('Text.')),
    async play({ clickText, paste, press, capture }) {
      await clickText('The ', { side: 'end' });
      await paste({ html: '<b>wide </b>', text: 'wide ' });
      await capture('a bold word');
      await clickText('river', { side: 'end' });
      await paste(LINES);
      await capture('several lines');
      await press('Mod+z');
      await paste('### Smaller');
      await capture('a heading in Markdown');
    },
  },
  {
    name: 'in a link',
    stored: document(
      p('See the ', link('field notes', 'https://example.com/a'), ' here.')
    ),
    async play({ clickText, select, paste, press, capture }) {
      await clickText('field', { side: 'end' });
      await paste(' and river');
      await capture('a few words');
      await paste('https://example.com/b');
      await capture('an address');
      await press('Mod+z');
      await select('river');
      await paste('https://example.com/c');
      await capture('an address over a part of it');
    },
  },
  {
    name: 'over several blocks',
    stored: document(
      h(2, 'The river'),
      p('Some text about it.'),
      bullets('First', 'Second', 'Third'),
      p('After.')
    ),
    async play({ select, paste, press, capture }) {
      await select('text', 'Second');
      await paste('a word');
      await capture('a word');
      await press('Mod+z');
      await capture('undone');
      await paste(BLOCKS);
      await capture('a heading and a paragraph');
      await press('Mod+z');
      await paste('https://example.com/a');
      await capture('an address');
    },
  },
  {
    name: 'over a picture',
    stored: document(
      p('Above.'),
      image('/landscape.svg', 'Mountains'),
      p('Below.')
    ),
    async play({ click, paste, press, capture }) {
      await click('img', 'Mountains');
      await paste('a word');
      await capture('a word');
      await press('Mod+z');
      await click('img', 'Mountains');
      await paste(BLOCKS);
      await capture('a heading and a paragraph');
      await press('Mod+z');
      await click('img', 'Mountains');
      await paste({
        html: `<img src="${picture(60, 40)}" alt="Small">`,
        text: '',
      });
      await capture('another picture goes after it');
    },
  },
  {
    name: 'a picture again and again',
    stored: document(
      p('Above.'),
      image('/landscape.svg', 'Mountains'),
      p('Below.')
    ),
    async play({ click, press, clickText, capture }) {
      await click('img', 'Mountains');
      await press('Mod+c');
      await press('Mod+v');
      await capture('after itself');
      await press('Mod+v');
      await press('Mod+z');
      await capture('each is undone by itself');
      await clickText('Below.', { side: 'end' });
      await press('Mod+v');
      await capture('after a paragraph');
      await clickText('Above.');
      await press('Mod+v');
      await capture('within one');
    },
  },
  {
    name: 'in components',
    stored: {
      documents: library({
        title: 'guide.mdx',
        importFormat: 'mdx',
        content: mdx(
          component('Callout', 'type="tip"', p('Mind the gap.')),
          p('Press ', span('Kbd', '', 'Esc'), ' to leave.')
        ),
      }),
    },
    async play({ clickText, select, paste, capture }) {
      await clickText('Mind the gap.', { side: 'end' });
      await paste(LINES);
      await capture('several lines');
      await paste('- One\n- Two');
      await capture('a list in Markdown');
      await select('Esc');
      await paste('Enter');
      await capture('a word in a line');
      await clickText('Enter', { side: 'end' });
      await paste(BLOCKS);
      await capture('blocks in a line');
    },
  },
  {
    name: 'a part of the document somewhere else',
    stored: document(
      title('Rivers'),
      bullets('First', 'Second', 'Third'),
      h(2, 'The north'),
      code('js', 'let river;'),
      p('Text.')
    ),
    async play({ select, clickText, press, capture }) {
      await select('irst', 'Second');
      await press('Mod+c');
      await clickText('Text.', { side: 'end' });
      await press('Mod+v');
      await capture('items of a list after a paragraph');
      await clickText('The north', { side: 'end' });
      await press('Mod+v');
      await capture('in a heading');
      await clickText('river;', { side: 'end' });
      await press('Mod+v');
      await capture('in a code block');
      await clickText('Rivers', { side: 'end' });
      await press('Mod+v');
      await capture('in a title');
    },
  },
  {
    name: 'what is cut',
    stored: document(
      p('The river runs past the old mill.'),
      bullets('First', 'Second', 'Third'),
      image('/landscape.svg', 'Mountains'),
      p('Below.')
    ),
    async play({ select, click, clickText, press, capture }) {
      await select('old mill');
      await press('Mod+x');
      await capture('words');
      await select('First', 'econd');
      await press('Mod+x');
      await capture('items of a list');
      await clickText('Below.', { side: 'end' });
      await press('Mod+v');
      await capture('which are pasted again');
      await click('img', 'Mountains');
      await press('Mod+x');
      await capture('a picture');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'at both ends of the document',
    stored: document(p('Only this.')),
    async play({ clickText, press, paste, capture }) {
      await clickText('Only');
      await press('Mod+ArrowUp');
      await paste('# Rivers\n\n');
      await capture('a heading before everything');
      await press('Mod+ArrowDown');
      await paste('\n\n---\n\n```js\nlet a;\n```');
      await capture('a divider and code after everything');
    },
  },
  {
    name: 'and typing after it',
    stored: document(p('The river.')),
    async play({ clickText, type, press, paste, capture }) {
      await clickText('The ', { side: 'end' });
      await paste({ html: '<b>wide</b>', text: 'wide' });
      await type('st');
      await capture('after a bold word');
      await paste({
        html: '<a href="https://example.com/a">link</a>',
        text: 'link',
      });
      await type('ed ');
      await capture('after a link');
      await press('Mod+z');
      await capture('undone');
      await press('Mod+z');
      await capture('undone twice');
    },
  },
  {
    name: 'nothing that a document takes, over a bold word',
    stored: document(p('The ', marked('wide', 'strong'), ' river.')),
    async play({ select, paste, type, capture }) {
      await select('wide');
      await paste(pictureOfSite);
      await capture('the word is gone');
      await type('long');
      await capture('and the next one is not bold');
    },
  },
  {
    name: 'other scripts',
    stored: document(p('The river.')),
    async play({ clickText, paste, type, press, capture }) {
      await clickText('The ', { side: 'end' });
      await paste('👩‍👩‍👧 Grüße 漢字 ');
      await capture('a text');
      await paste({ html: '<p>مرحبا <b>🌊🏔️</b></p>', text: 'مرحبا 🌊🏔️' });
      await capture('with formatting');
      await type('x');
      await press('Backspace', { times: 2 });
      await capture('the last character deleted');
    },
  },
];
