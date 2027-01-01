import { readFileSync } from 'node:fs';
import {
  code,
  component,
  few,
  h,
  library,
  marked,
  mdx,
  p,
  source,
  span,
} from '../documents.mjs';

export const covers = [
  'editor/jsxView.ts',
  'editor/MdxControls.tsx',
  'editor/MdxDocControls.tsx',
  'editor/mdxDocs.ts',
  'editor/mdxProps.ts',
  'editor/reveal.ts',
  'editor/mdx.css',
  'editor/mdxDocs.css',
];

const guide = (...blocks) =>
  library({ title: 'guide.mdx', importFormat: 'mdx', content: mdx(...blocks) });
const note = () =>
  guide(
    p('Before it.'),
    component('Note', 'kind="river" wide', p('Mind the gap.'), p('Twice.')),
    p('After it.')
  );
const menu = ['button', 'Component actions'];
const lines = (count) =>
  Array.from({ length: count }, (_, i) => p(`Line ${i + 1}.`));
/** Far more components than can be seen at once. */
const many = () =>
  guide(
    ...Array.from({ length: 20 }, (_, i) => [
      h(2, `Part ${i + 1}`),
      component('Accordion', 'title="More"', ...lines(4)),
      component('Callout', `title="Mind ${i + 1}"`, p('The gap.')),
      component(
        'Tabs',
        '',
        component('Tab', 'value="One"', p('Row.')),
        component('Tab', 'value="Two"', ...lines(3))
      ),
    ]).flat()
  );

/** A film of a second in four colors, with a bar that goes through it. */
const river = readFileSync(
  new URL('../../../packages/videos/native/test/short.mp4', import.meta.url)
);
/** A browser asks for parts of a film and only goes to others when it gets a part. This one is the whole. */
const film = {
  status: 206,
  type: 'video/mp4',
  text: river,
  headers: { 'content-range': `bytes 0-${river.length - 1}/${river.length}` },
};
/** What the browser draws into a video. Nobody else knows what is in there, so it's found by its place. */
const played = (name, media) => ({
  name,
  media,
  sites: { 'https://example.com/river.mp4': film },
  stored: {
    documents: guide(
      component('Video', 'src="https://example.com/river.mp4"'),
      p('The end.')
    ),
  },
  async play({ find, click, clickAt, move, press, watch, capture }) {
    const play = ['button', 'Play video from example.com'];
    const { x, y, width } = await find(...play).boundingBox();
    const [right, bottom] = [x + width, y + (width * 9) / 16];
    const row = bottom - 48;
    await click(...play);
    await watch();
    await capture('has come to its end');
    await move(right - 120, row);
    await watch();
    await capture('the mouse is on the sound');
    await clickAt(right - 24, row);
    await watch();
    await capture('its menu');
    await clickAt(right - 104, bottom - 97);
    await watch();
    await capture('its speeds');
    await press('Escape');
    await watch();
    await capture('closed with Escape');
    await clickAt(x + width / 2, bottom - 12);
    await watch();
    await capture('in the middle');
    await clickAt(right - 24, row);
    await watch();
    await clickAt(right - 104, bottom - 51);
    await watch();
    await capture('floats in a window of its own');
    await clickAt(right - 24, row);
    await watch();
    await capture('its menu while it floats');
    await clickAt(right - 104, bottom - 51);
    await watch();
    await clickAt(right - 72, row);
    await watch();
    await capture('fills the window');
  },
});

export const scenes = [
  {
    name: 'of an unknown kind',
    stored: { documents: note() },
    async play({ hoverText, clickText, hover, capture }) {
      await capture('at rest');
      await hoverText('Mind the gap.');
      await capture('the mouse is over it');
      await hover('button', 'Edit JSX source');
      await capture('the mouse is over a button');
      await clickText('Mind the gap.');
      await capture('the caret is in it');
    },
  },
  {
    name: 'is selected and deleted',
    stored: { documents: note() },
    async play({ click, clickText, press, capture }) {
      await click('button', 'Select or drag component');
      await capture('with its handle');
      await press('Backspace');
      await capture('deleted');
      await press('Mod+z');
      await clickText('Twice.');
      await press('Escape');
      await capture('with Escape');
      await press('Escape');
      await capture('another Escape changes nothing');
    },
  },
  {
    name: 'is dragged with its handle',
    stored: { documents: note() },
    async play({ drag, drop, capture }) {
      await drag(
        ['button', 'Select or drag component'],
        { text: 'After it.', side: 'end' },
        { drop: false }
      );
      await capture('on its way');
      await drop();
      await capture('moved');
    },
  },
  {
    name: 'the menu of a component',
    stored: { documents: note() },
    async play({ click, press, capture }) {
      await click(...menu);
      await capture('open');
      await press('ArrowDown', { times: 2 });
      await capture('the second row');
      await press('Escape');
      await capture('closed');
      await click(...menu);
      await click('button', 'Delete');
      await capture('deleted');
    },
  },
  {
    name: 'text is written in it',
    stored: { documents: note() },
    async play({ clickText, press, type, capture }) {
      await clickText('Twice.', { side: 'end' });
      await press('Enter');
      await type('Thrice.');
      await capture('a new paragraph');
      await press('Enter');
      await press('Enter');
      await capture('Enter does not leave it');
      await clickText('Mind', { side: 'start' });
      await press('Mod+ArrowLeft');
      await press('Backspace');
      await capture('Backspace at its start');
    },
  },
  {
    name: 'callouts of every kind',
    size: [1280, 1000],
    stored: {
      documents: guide(
        ...['info', 'warn', 'warning', 'error', 'success', 'tip', 'other'].map(
          (type) =>
            component(
              'Callout',
              `type="${type}" title="The ${type} one"`,
              p(`What a ${type} says.`)
            )
        ),
        component('Callout', '', p('Without a title and a kind.')),
        component('Callout', 'title="Only a title"', p()),
        component('Callout', 'title={title}', p('A title that is code.'))
      ),
    },
  },
  {
    name: 'a callout is renamed',
    stored: {
      documents: guide(
        component('Callout', 'type="tip" title="Mind"', p('The gap.'))
      ),
    },
    async play({ hoverText, click, type, press, capture }) {
      await hoverText('The gap.');
      await click(...menu);
      await capture('its menu');
      await click('button', 'Rename');
      await capture('asks for the name');
      await type('Mind & "watch"');
      await press('Enter');
      await capture('renamed');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'a name is not changed after all',
    stored: {
      documents: guide(
        component('Callout', 'type="tip" title="Mind"', p('The gap.'))
      ),
    },
    async play({ click, clickText, type, press, capture }) {
      const rename = async () => {
        await click(...menu);
        await click('button', 'Rename');
      };
      await rename();
      await type('Other');
      await press('Escape');
      await capture('with Escape');
      await rename();
      await press('Backspace');
      await press('Enter');
      await capture('an empty name');
      await rename();
      await type('Other');
      await clickText('The gap.');
      await capture('with a click beside it');
    },
  },
  {
    name: 'accordions open and close',
    stored: {
      documents: guide(
        component(
          'Accordions',
          '',
          component('Accordion', 'title="Closed"', p('Behind the first.')),
          component(
            'Accordion',
            'title="Open" defaultOpen',
            p('Behind the second.')
          ),
          component('Accordion', 'title="With a list"', p('It was very cold.'))
        ),
        p('The end.')
      ),
    },
    async play({ click, find, press, capture }) {
      await capture('at rest');
      await click('button', 'Closed');
      await capture('opened');
      await find('button', 'Open').focus();
      await press('Enter');
      await capture('closed with the keyboard');
      await click('button', /^Intensifiers “very”/);
      await capture('a note opens the one that it is in');
    },
  },
  {
    name: 'files and folders',
    stored: {
      documents: guide(
        component(
          'Files',
          '',
          component(
            'Folder',
            'name="docs" defaultOpen',
            component('File', 'name="index.mdx"'),
            component('Folder', 'name="deep"', component('File', 'name="a.md"'))
          ),
          component('File', 'name="package.json"')
        )
      ),
    },
    async play({ click, type, press, capture }) {
      await capture('at rest');
      await click('button', 'deep');
      await capture('a folder opens');
      await click('button', 'package.json');
      await capture('the menu of a file');
      await click('button', 'Rename');
      await type('package.yaml');
      await press('Enter');
      await capture('renamed');
      await click('button', 'docs');
      await capture('a folder closes');
    },
  },
  {
    name: 'cards',
    stored: {
      documents: guide(
        component(
          'Cards',
          '',
          component(
            'Card',
            'title="A website" href="https://example.com/a" description="What it is about."'
          ),
          component('Card', 'title="A file" href="./other.mdx"', p('Inside.')),
          component('Card', 'title="No link"')
        ),
        component('Card', 'title="On its own" description="Alone."')
      ),
    },
    async play({ click, type, press, hover, capture }) {
      await capture('at rest');
      await hover('link', 'A website');
      await capture('the mouse is over a link');
      await click('link', 'A website');
      await capture('opens a window');
      await click('button', 'What it is about.');
      await capture('a description is edited');
      await type('Rivers.');
      await press('Enter');
      await capture('changed');
    },
  },
  {
    name: 'a video',
    sites: { 'https://example.com/river.mp4': { down: true } },
    stored: {
      documents: guide(
        component('Video', 'src="https://example.com/river.mp4"'),
        component('Video', 'src="./river.mp4"'),
        p('The end.')
      ),
    },
    async play({ click, capture }) {
      await capture('at rest');
      await click('button', 'Play video from example.com');
      await capture('does not play');
    },
  },
  played('a film'),
  played('a film in the dark', { colorScheme: 'dark' }),
  {
    name: 'within a line',
    stored: {
      documents: guide(
        p('Press ', span('Kbd', '', 'Esc'), ' or ', span('Kbd', 'wide', 'F5')),
        h(2, 'With ', span('Badge', 'color="red"', 'new'), ' in it')
      ),
    },
    async play({ clickText, type, press, capture }) {
      await capture('at rest');
      await clickText('Esc', { side: 'end' });
      await type('ape');
      await capture('written in');
      await press('Escape');
      await capture('selected with Escape');
    },
  },
  {
    name: 'selected with the text around them',
    stored: {
      documents: guide(
        p('Press ', span('Kbd', '', 'Esc'), ' or ', span('Kbd', 'wide', 'F5')),
        p('One ', span('Icon', 'name="gear"'), ' without text')
      ),
    },
    async play({ clickText, press, select, capture }) {
      await clickText('Press', { side: 'start' });
      for (let i = 1; i <= 7; i++) await press('Shift+ArrowRight');
      await capture('as far as the first letter in one');
      // The name of a component only counts when the selection begins in front of it.
      await select('Esc', 'F5');
      await capture('from the text in one to that in another');
      await press('Mod+a');
      await capture('everything');
    },
  },
  {
    name: 'the cursor beside those in a line',
    stored: {
      documents: guide(
        p(
          'a ',
          span('Kbd', '', 'up'),
          ' b ',
          span('Icon', 'name="gear"'),
          ' c'
        ),
        p('a ', marked('down', 'code'), ' b')
      ),
    },
    async play({ clickText, press, capture }) {
      await clickText('a', { side: 'start' });
      for (let i = 1; i <= 21; i++) {
        await press('ArrowRight');
        await capture(`${i} to the right`);
      }
    },
  },
  {
    name: 'in each other',
    stored: {
      documents: guide(
        component(
          'Outer',
          '',
          p('Outside.'),
          component(
            'Inner',
            'deep',
            p('Inside.'),
            code('js', 'let river;'),
            component('Empty', '')
          )
        ),
        component('', '', p('In a fragment.'))
      ),
    },
    async play({ clickText, press, capture }) {
      await capture('at rest');
      await clickText('Inside.');
      await press('Escape');
      await capture('the inner one is selected');
    },
  },
  {
    name: 'Tab goes to controls that are out of sight',
    stored: {
      documents: guide(
        ...[1, 2, 3].flatMap((i) => [
          ...lines(8),
          component('Note', `n="${i}"`, p(`Note ${i}.`)),
        ]),
        ...lines(20)
      ),
    },
    async play({ clickText, press, scroll, capture }) {
      // In Chrome, they only get their controls when they come into sight, and keep them.
      await scroll({ x: 640, y: 400 }, 1000);
      await scroll({ x: 640, y: 400 }, -1000);
      await clickText('Line 1.');
      for (let i = 1; i <= 3; i++) {
        await press('Tab');
        await capture(`the first control of number ${i}`);
        await press('Tab', { times: 3 });
      }
      await press('Shift+Tab', { times: 4 });
      await capture('back at the last control of number 2');
    },
  },
  {
    name: 'Tab passes over what is closed',
    stored: {
      documents: guide(
        component(
          'Accordions',
          '',
          ...['One', 'Two'].map((title) =>
            component(
              'Accordion',
              `title="${title}"`,
              component('Note', '', p(`In ${title}.`))
            )
          )
        ),
        p('The end.')
      ),
    },
    async play({ click, press, capture }) {
      // What was open once keeps its controls.
      await click('button', 'One');
      await click('button', 'One');
      for (const where of ['the menu of One', 'Two', 'the menu of Two']) {
        await press('Tab');
        await capture(`at ${where}`);
      }
      await press('Shift+Tab', { times: 3 });
      await capture('back at One');
    },
  },
  {
    name: 'a menu near the lower edge',
    stored: {
      documents: guide(
        ...lines(11),
        component('Callout', 'title="Mind"', p('The gap.')),
        ...lines(6),
        component('Files', '', component('File', 'name="package.json"')),
        ...lines(20)
      ),
    },
    async play({ click, press, scroll, capture }) {
      await click(...menu);
      await capture('of a callout');
      await press('Escape');
      await scroll({ x: 640, y: 400 }, 330);
      await click('button', 'package.json');
      await capture('of a file');
    },
  },
  {
    name: 'a card leads to a heading that is hidden',
    stored: {
      documents: guide(
        component(
          'Cards',
          '',
          component('Card', 'title="Down the river" href="#the-river"'),
          component('Card', 'title="To the sea" href="#the-sea"')
        ),
        ...lines(30),
        component(
          'Accordion',
          'title="Water"',
          component(
            'Tabs',
            '',
            component('Tab', 'value="Lakes"', p('They stay.')),
            component('Tab', 'value="Rivers"', h(2, 'The river'), p('It runs.'))
          )
        ),
        ...lines(30)
      ),
    },
    async play({ click, scroll, capture }) {
      // Nothing is hidden before the accordion comes into sight for the first time. Then it closes over the heading.
      await click('button', 'Down the river');
      await capture('that nobody has seen yet');
      await scroll({ x: 640, y: 400 }, -30_000);
      await click('button', 'Down the river');
      await capture('opens all that it is in');
    },
  },
  {
    name: 'their controls come on the way down',
    stored: { documents: many() },
    async play({ scroll, capture }) {
      await scroll({ x: 640, y: 400 }, 900, { times: 3 });
      await capture();
    },
  },
  {
    name: 'their controls come on the way up',
    stored: { documents: many() },
    native: {
      differs:
        'The original wants them 400 pixels early, but its `rootMargin` has no effect because the page scrolls inside of an element. So components fold once somebody sees them there, and before that in the window.',
    },
    async play({ scroll, capture }) {
      const middle = { x: 640, y: 400 };
      await scroll(middle, 30_000);
      await capture('at the end');
      await scroll(middle, -2000);
      await capture('on the way up');
    },
  },
  {
    name: 'the caret goes through them',
    stored: {
      documents: guide(
        p('Before them.'),
        component('Callout', 'title="Mind"', p('The gap.')),
        component('Accordion', 'title="Closed"', p('Behind it.')),
        component(
          'Tabs',
          '',
          component('Tab', 'value="One"', p('Row.')),
          component('Tab', 'value="Two"', p('Walk.'))
        ),
        component('Empty', ''),
        p('After them.')
      ),
    },
    async play({ clickText, press, capture }) {
      await clickText('Before them.', { side: 'end' });
      await press('ArrowDown');
      await capture('into a callout');
      await press('ArrowDown');
      await capture('past what is closed');
      await press('ArrowRight', { times: 7 });
      await capture('letter by letter');
      await press('ArrowDown', { times: 3 });
      await capture('to the end');
      await press('Shift+ArrowUp', { times: 3 });
      await capture('back with Shift');
    },
  },
  {
    name: 'familiar names with other contents',
    stored: {
      documents: guide(
        component('Cards', '', p('Only text.')),
        component('Files', '', component('Note', '', p('No file.'))),
        component('Accordion', '', p('Without a title.')),
        component('Callout', '{...props}', p('With a spread.')),
        component('Folder', 'name={name}', p('A name that is code.'))
      ),
    },
  },
  {
    name: 'source in an older draft',
    stored: {
      documents: guide(
        p('Before it.'),
        source('<Note kind="old">\n  Mind the **gap**.\n</Note>'),
        source('<Broken'),
        source('{river.height}'),
        source("export const river = 'high';"),
        p('After it.')
      ),
    },
  },
  {
    name: 'typed with a slash or a tag',
    stored: { documents: guide(p('Text.')) },
    async play({ clickText, press, type, capture }) {
      await clickText('Text.', { side: 'end' });
      await press('Enter');
      await type('<Note kind="new">');
      await press('Enter');
      await capture('a component');
      await press('Mod+z');
      await capture('undone');
      await press('Mod+a');
      await type('/tabs');
      await press('Enter');
      await capture('tabs');
    },
  },
  {
    name: 'typed in a document without components',
    stored: { documents: few() },
    async play({ clickText, press, type, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await press('Enter');
      await type('<River />');
      await press('Enter');
      await capture('becomes an MDX document');
      await type('a <b>');
      await press('Enter');
      await capture('a line with other text stays text');
    },
  },
  {
    name: 'dark',
    theme: 'dark',
    stored: {
      documents: guide(
        component('Callout', 'type="warn" title="Mind"', p('The gap.')),
        component('Note', 'kind="river"', p('The gap.')),
        component(
          'Cards',
          '',
          component('Card', 'title="One" href="https://example.com"')
        ),
        p('Press ', span('Kbd', '', 'Esc'), '.')
      ),
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored: {
      documents: guide(
        component('Note', 'kind="river" wide', p('Mind the gap.')),
        component(
          'Cards',
          '',
          component('Card', 'title="One" description="A card."'),
          component('Card', 'title="Two"')
        )
      ),
    },
    async play({ tap, capture }) {
      await capture('at rest');
      await tap('button', 'Component actions', { nth: 0 });
      await capture('its menu');
    },
  },
  {
    name: 'their editor does not load',
    native: { needs: 'parts that load later' },
    stored: {
      documents: guide(...lines(40), component('Note', '', p('Mind the gap.'))),
    },
    async play({ connect, scroll, capture }) {
      // The component comes near only now. In a document that is opened now, the original couldn't check the writing either.
      await connect(false);
      await scroll({ text: 'Line 1.' }, 5000);
      await capture();
    },
  },
];
