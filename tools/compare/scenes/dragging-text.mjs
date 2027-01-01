// Marked text that is dragged to another place, and what is dragged into the document from another program.
import {
  bullets,
  code,
  h,
  library,
  link,
  marked,
  p,
  quote,
} from '../documents.mjs';

export const covers = [
  'editor/Page.tsx',
  'editor/schema.ts',
  'editor/clipboard.ts',
];

const text = () =>
  library({
    title: 'Rivers',
    content: [
      h(1, 'Two rivers'),
      p('The river runs past the old mill.'),
      p(
        'Nobody has ',
        marked('lived', 'strong'),
        ' there for ',
        link('years', 'https://example.com/years'),
        '.'
      ),
      bullets('Bread', 'Milk'),
      quote(p('A quote.')),
      code('js', 'let boats = 3;'),
      p('The last paragraph.'),
    ],
  });

const scene = (name, play) => ({
  name,
  stored: { documents: text() },
  play,
});
const end = (words) => ({ text: words, side: 'end' });

export const scenes = [
  scene(
    'to another paragraph',
    async ({ select, drag, drop, press, capture }) => {
      await select('old mill');
      await drag({ text: 'old mill' }, end('The last'), { drop: false });
      await capture('on its way');
      await drop();
      await capture('there');
      await press('Mod+z');
      await capture('undone');
    }
  ),
  scene('within its paragraph', async ({ select, drag, type, capture }) => {
    await select(' old');
    await drag({ text: 'old' }, end('runs'));
    await capture('there');
    await type('!');
    await capture('somebody writes on');
  }),
  scene('to the end of its paragraph', async ({ select, drag, capture }) => {
    await select('river ');
    await drag({ text: 'river ' }, end('mill.'));
    await capture();
  }),
  scene('with Alt, which leaves it there too', async (person) => {
    const { select, drag, press, capture } = person;
    await select('old mill');
    await drag({ text: 'old mill' }, end('The last'), { holding: ['Alt'] });
    await capture('there twice');
    await press('Mod+z');
    await capture('undone');
  }),
  scene('with its marks and its link', async ({ select, drag, capture }) => {
    await select('lived', 'years');
    await drag({ text: 'there for' }, end('The river'));
    await capture();
  }),
  scene('two paragraphs into a list', async ({ select, drag, capture }) => {
    await select('The river', 'years');
    await drag({ text: 'past the' }, end('Bread'));
    await capture();
  }),
  scene('an item out of its list', async ({ select, drag, capture }) => {
    await select('Milk');
    await drag({ text: 'Milk' }, end('The river'));
    await capture();
  }),
  scene('into a quote', async ({ select, drag, capture }) => {
    await select('the old mill.');
    await drag({ text: 'old mill' }, end('A quote.'));
    await capture();
  }),
  scene('into code', async ({ select, drag, capture }) => {
    await select('lived', 'years');
    await drag({ text: 'there for' }, end('let boats'));
    await capture();
  }),
  scene('code into a paragraph', async ({ select, drag, capture }) => {
    await select('boats = 3;');
    await drag({ text: 'boats' }, end('The last'));
    await capture();
  }),
  scene('a heading below the next paragraph', async (person) => {
    const { clickText, drag, capture } = person;
    await clickText('Two rivers', { times: 3 });
    await capture('marked');
    await drag({ text: 'Two rivers' }, end('mill.'));
    await capture('there');
  }),
  scene('to where it was', async ({ select, drag, press, capture }) => {
    await select('the old mill');
    await drag({ text: 'the old' }, { text: 'mill' });
    await capture('nothing has changed');
    await press('Mod+z');
    await capture('undone');
  }),
  scene('beside the document', async ({ select, drag, capture }) => {
    await select('old mill');
    await drag({ text: 'old mill' }, ['button', 'New document']);
    await capture();
  }),
  scene('below the text', async ({ select, drag, capture }) => {
    await select('old mill');
    await drag({ text: 'old mill' }, { x: 700, y: 700 });
    await capture();
  }),
  scene('and given up', async ({ select, drag, press, drop, capture }) => {
    await select('old mill');
    await drag({ text: 'old mill' }, end('The last'), { drop: false });
    await press('Escape');
    await capture('given up');
    await drop();
    await capture('let go');
  }),
  scene('a text from another program', async ({ dragIn, type, capture }) => {
    await dragIn(
      { text: 'green ' },
      { text: 'mill', side: 'start' },
      { drop: false }
    );
    await capture('on its way');
    await dragIn({ text: 'green ' }, { text: 'mill', side: 'start' });
    await capture('there');
    await type('and small ');
    await capture('somebody writes on');
  }),
  scene(
    'two lines from another program',
    async ({ dragIn, press, capture }) => {
      await dragIn(
        { text: 'Eggs\n\n## Boats\n\n- One is **red**.' },
        end('Milk')
      );
      await capture('there');
      await press('Mod+z');
      await capture('undone');
    }
  ),
  scene('a part of a website', async ({ dragIn, capture }) => {
    await dragIn(
      {
        html: '<h2>Boats</h2><p>One is <b>red</b>, see <a href="https://example.com/boats">all of them</a>.</p>',
        text: 'Boats\n\nOne is red, see all of them.',
      },
      end('The last paragraph.')
    );
    await capture();
  }),
  scene('a link from another program', async ({ dragIn, capture }) => {
    await dragIn(
      {
        text: 'https://example.com/boats',
        html: '<a href="https://example.com/boats">All boats</a>',
      },
      end('The river')
    );
    await capture();
  }),
];
