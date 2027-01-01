import {
  address,
  bullets,
  component,
  image,
  library,
  mdx,
  p,
  picture,
  png,
  quote,
} from '../documents.mjs';
import { dawn, mist } from '../foreign.mjs';
import { film } from '../moving.mjs';

export const covers = [
  'editor/imageDrag.ts',
  'editor/drag.ts',
  'editor/pageDocument.ts',
  'editor/Toolbar.tsx',
  'editor/clipboard.ts',
  'editor/page.css',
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

/** Boats that come and go on the water, in a picture of this format. Its file can end too early. */
const boats = (format, end) => {
  // A WebP can't bring back what was there.
  const after = format === 'webp' ? 'stays' : 'brings back';
  const file = film(format, 240, 120, [
    { at: [0, 0, 240, 120], color: [70, 130, 220] },
    {
      at: [20, 16, 90, 60],
      color: [220, 60, 60],
      line: 9,
      after: 'leaves a hole',
    },
    { at: [150, 20, 60, 70], color: [60, 160, 90], after },
    { at: [80, 50, 100, 50], color: [240, 190, 40], line: 12 },
  ]);
  const bytes = file.subarray(0, end);
  return image(address(`image/${format}`, bytes), 'Boats');
};
const harbor = (...boats) =>
  library({
    title: 'Rivers',
    content: [p('Above the boats.'), ...boats, p('Below the boats.')],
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
          boats('webp', -9),
          p('Text.'),
        ],
      }),
    },
    native: {
      differs:
        'Chrome only pretends to have a sharp screen here, and then makes its blurred sign for a broken image larger',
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
  ...['GIF', 'PNG', 'WebP'].map((format) => ({
    name: `a ${format} that moves`,
    stored: { documents: harbor(boats(format.toLowerCase())) },
    async play({ wait, click, press, capture }) {
      // A browser plays it in its own time, which is over long before a picture is taken.
      await wait(1000);
      await capture('its last frame stays');
      await click('img', 'Boats');
      await capture('selected');
      await press('ArrowDown');
      await capture('left again');
    },
  })),
  {
    name: 'a PNG that moves and ends too early',
    stored: { documents: harbor(boats('png', -150)) },
    async play({ wait, capture }) {
      await wait(1000);
      await capture('the upper half of its last frame is there');
    },
  },
  {
    // The original takes no file that says it is one. What is in the others is up to the browser.
    name: 'an AVIF with the name of another format',
    stored: {
      documents: library({
        title: 'Rivers',
        content: [
          p('Above the dawn.'),
          image(address('image/png', dawn()), 'Dawn'),
          p('Between them.'),
          image(address('image/jpeg', mist(1)), 'Mist'),
          p('Below the mist.'),
        ],
      }),
    },
    async play({ click, press, bring, clickText, capture }) {
      await capture('both are there');
      await click('img', 'Dawn');
      await capture('selected');
      await press('Backspace');
      await clickText('Between', { side: 'end' });
      bring({ name: 'dawn.webp', type: 'image/webp', bytes: dawn(3) });
      await click('button', 'Insert image');
      await capture('another one from a file');
    },
  },
  {
    name: 'a press that does not move an image',
    stored: { documents: text() },
    async play({ drag, drop, press, capture }) {
      const at = (x, y) => [...mountains, { at: { x, y } }];
      await drag(at(20, 20), at(22, 21), { drop: false });
      await capture('hardly any way');
      await drop();
      await capture('let go');
      await press('ArrowLeft');
      await capture('the caret is before it');
    },
  },
  {
    name: 'an image is dragged with Shift',
    stored: { documents: text() },
    async play({ keyDown, keyUp, drag, drop, capture }) {
      await keyDown('Shift');
      await drag(mountains, { text: 'The last paragraph.' }, { drop: false });
      await capture('on its way');
      await drop();
      await keyUp('Shift');
      await capture('moved');
    },
  },
  {
    name: 'someone types while an image is moved',
    stored: { documents: text() },
    async play({ drag, drop, type, press, capture }) {
      await drag(mountains, { text: 'The last paragraph.' }, { drop: false });
      await type('x');
      await capture('a letter takes its place');
      await drop();
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'the page scrolls up while an image is moved',
    size: [1280, 480],
    stored: {
      documents: library({
        content: [
          ...Array.from({ length: 24 }, (_, i) => p(`Paragraph ${i + 1}.`)),
          image(picture(360, 120), 'Mountains'),
          p('The last.'),
        ],
      }),
    },
    async play({ drag, drop, wait, capture }) {
      await drag(mountains, { x: 500, y: 150 }, { drop: false });
      await wait(500);
      await capture('up');
      await drop();
      await capture('dropped');
    },
  },
  {
    name: 'an image moves through components',
    stored: {
      documents: library({
        title: 'guide.mdx',
        importFormat: 'mdx',
        content: mdx(
          p('Above it.'),
          image(picture(360, 120), 'Mountains'),
          // On the middle of a single line, a fraction of a pixel would say on which side of it the image lands.
          component(
            'Callout',
            'type="tip"',
            p(
              'Mind the gap. It is wider where the platform has a bend, and the doors at both ends of the train open there as well.'
            )
          ),
          component(
            'Tabs',
            '',
            component('Tab', 'title="One"', p('The first.')),
            component('Tab', 'title="Two"', p('The second.'))
          ),
          p('Below it.')
        ),
      }),
    },
    async play({ drag, drop, press, capture }) {
      // The upper half of “Mind the gap.”. Its middle is as near to what is above it as to what is below.
      await drag(mountains, { x: 331, y: 495 }, { drop: false });
      await capture('over a callout');
      await drop();
      await capture('in the callout');
      await drag(mountains, { text: 'The first.' });
      await capture('in a tab');
      await drag(mountains, { text: 'Below it.' });
      await capture('out again');
      await press('Mod+z', { times: 3 });
      await press('Mod+Shift+z', { times: 2 });
      await capture('undone and done again');
    },
  },
  {
    name: 'an image moves in the dark',
    theme: 'dark',
    stored: { documents: text() },
    async play({ drag, drop, capture }) {
      await drag(mountains, { text: 'A quote.' }, { drop: false });
      await capture('on its way');
      await drop();
      await capture('moved');
    },
  },
  {
    name: 'a finger on an image',
    phone: true,
    stored: { documents: text() },
    async play({ touch, capture }) {
      await touch(mountains);
      await capture('a touch');
      await touch(mountains, { to: { x: 200, y: 200 } });
      await capture('a swipe');
    },
  },
];
