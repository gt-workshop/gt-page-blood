import {
  bullets,
  image,
  library,
  p,
  picture,
  png,
  quote,
} from '../documents.mjs';

export const covers = [
  'src/editor/imageDrag.ts',
  'src/editor/drag.ts',
  'src/editor/pageDocument.ts',
  'src/editor/Toolbar.tsx',
  'src/editor/clipboard.ts',
  'src/editor/page.css',
];

const mountains = ['img', 'Mountains'];
const text = () =>
  library({
    title: 'Rivers',
    content: [
      p('Above the image.'),
      image(picture(360, 120), 'Mountains'),
      p('Below the image.'),
      quote(p('A quote.')),
      bullets('An item.'),
      p('The last paragraph.'),
    ],
  });

export const scenes = [
  {
    name: 'a click selects an image',
    stored: { documents: text() },
    async play({ click, press, capture }) {
      await click(...mountains);
      await capture('selected');
      await press('Backspace');
      await capture('deleted');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'the arrow keys go over an image',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('Above the image.', { side: 'end' });
      await press('ArrowRight');
      await capture('onto it');
      await press('ArrowRight');
      await capture('past it');
      await press('ArrowUp');
      await capture('up from the line below');
      await press('ArrowDown');
      await capture('and down');
    },
  },
  {
    name: 'typing with an image selected',
    stored: { documents: text() },
    async play({ click, type, press, capture }) {
      await click(...mountains);
      await press('Enter');
      await capture('Enter');
      await press('Mod+z');
      await click(...mountains);
      await type('x');
      await capture('a letter');
    },
  },
  {
    name: 'an image moves between paragraphs',
    stored: { documents: text() },
    async play({ drag, drop, press, capture }) {
      await drag(mountains, { text: 'The last paragraph.' }, { drop: false });
      await capture('on its way');
      await drop();
      await capture('moved');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'an image moves into a quote and a list',
    stored: { documents: text() },
    async play({ drag, drop, capture }) {
      await drag(mountains, { text: 'A quote.' }, { drop: false });
      await capture('over the quote');
      await drop();
      await capture('in the quote');
      await drag(mountains, { text: 'An item.' });
      await capture('in the list');
    },
  },
  {
    name: 'an image goes back where it was',
    stored: { documents: text() },
    async play({ drag, drop, press, capture }) {
      await drag(mountains, { text: 'Above the image.' }, { drop: false });
      await capture('over the text above it');
      await press('Escape');
      await capture('Escape ends it');
      await drop();
      await drag(mountains, { x: 100, y: 600 }, { drop: false });
      await capture('over the library');
      await drop();
      await capture('dropped there');
    },
  },
  {
    name: 'the page scrolls while an image is moved',
    size: [1280, 480],
    stored: {
      documents: library({
        content: [
          p('The first.'),
          image(picture(360, 120), 'Mountains'),
          ...Array.from({ length: 24 }, (_, i) => p(`Paragraph ${i + 1}.`)),
        ],
      }),
    },
    async play({ drag, drop, wait, capture }) {
      await drag(mountains, { x: 500, y: 470 }, { drop: false });
      await wait(1000);
      await capture('down');
      await drop();
      await capture('dropped');
    },
  },
  {
    name: 'images of every size',
    stored: {
      documents: library({
        content: [
          image(picture(40, 40), 'Small'),
          image(picture(1600, 200, [40, 160, 90]), 'Wide'),
          image(picture(200, 900, [220, 120, 60]), 'Tall'),
        ],
      }),
    },
  },
  {
    name: 'images that cannot be shown',
    stored: {
      documents: library({
        content: [
          image('data:image/png;base64,AAAA', 'Something broken'),
          image('data:image/png;base64,AAAA'),
          image('https://example.com/river.png', 'Somewhere else'),
          p('Text.'),
        ],
      }),
    },
  },
  {
    name: 'an image is copied and pasted',
    stored: { documents: text() },
    async play({ click, clickText, press, capture }) {
      await click(...mountains);
      await press('Mod+c');
      await capture('copied');
      await press('Mod+v');
      await capture('pasted after itself');
      await clickText('The last', { side: 'end' });
      await press('Mod+v');
      await capture('pasted in a paragraph');
      await press('Mod+v');
      await capture('and again');
    },
  },
  {
    name: 'an image is pasted from a website',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText('The last', { side: 'end' });
      await paste({
        html: `<p>One <img src="${picture(60, 30)}" alt="Inside"> two</p><img src="https://example.com/river.png" alt="Far away">`,
        text: 'One two',
      });
      await capture();
    },
  },
  {
    name: 'several images from files',
    stored: { documents: text() },
    async play({ clickText, bring, click, capture }) {
      await clickText('Above', { side: 'end' });
      bring({
        name: 'green “river”.webp',
        type: 'image/webp',
        bytes: png(90, 60, [40, 160, 90]),
      });
      await click('button', 'Insert image');
      await capture('splits the paragraph');
      bring({ name: 'red.gif', type: 'image/gif', bytes: png(90, 60) });
      await click('button', 'Insert image');
      await capture('another one takes its place');
    },
  },
];
