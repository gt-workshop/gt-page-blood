import {
  component,
  few,
  h,
  library,
  marked,
  mdx,
  p,
  span,
  title,
} from '../documents.mjs';

export const covers = [
  'editor/MdxSource.tsx',
  'editor/mdxEdit.ts',
  'editor/markdown.ts',
  'editor/serializeMarkdown.ts',
  'editor/Surfaces.tsx',
  'editor/Page.tsx',
];

const guide = () =>
  library({
    title: 'guide.mdx',
    importFormat: 'mdx',
    content: mdx(
      h(1, 'Guide'),
      p('Press ', span('Kbd', '', 'Esc'), ' to stop.'),
      component(
        'Note',
        'kind="river"',
        p('Mind the ', marked('gap', 'strong'), '.')
      ),
      p('The end.')
    ),
  });
const insert = ['button', 'Insert JSX or edit MDX source'];
const dialog = { in: ['dialog'] };

export const scenes = [
  {
    name: 'a component is inserted',
    stored: { documents: few() },
    async play({ clickText, click, press, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await click(...insert);
      await capture('suggests one');
      await press('Mod+Enter');
      await capture('without a change');
    },
  },
  {
    name: 'a component is written',
    stored: { documents: guide() },
    async play({ clickText, click, type, capture }) {
      await clickText('The end.', { side: 'end' });
      await click(...insert);
      await type('<Tip>\n  Look **up**.\n\n  - One\n  - Two\n</Tip>');
      await capture('written');
      await click('button', 'Insert JSX', { ...dialog, nth: 0 });
      await capture('inserted');
    },
  },
  {
    name: 'tabs are inserted',
    stored: { documents: guide() },
    async play({ clickText, click, capture }) {
      await clickText('The end.', { side: 'end' });
      await click(...insert);
      await click('button', 'Tabs', dialog);
      await capture('suggests two');
      await click('button', 'Insert tabs', dialog);
      await capture('inserted');
    },
  },
  {
    name: 'the whole document is edited',
    stored: { documents: guide() },
    async play({ click, press, type, capture }) {
      await click(...insert);
      await click('button', 'Document source', dialog);
      await capture('its source');
      await press('Mod+ArrowDown');
      // No capital after a `>`: Chrome draws that sign higher then, until it lays the text out again.
      await type('\n\n## More\n\n<Note>new</Note>');
      await capture('changed');
      await click('button', 'Apply changes', dialog);
      await capture('applied');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'a document without components is edited',
    stored: {
      documents: library({
        content: [
          title('Letter'),
          p(
            'In ',
            marked('large', { type: 'font_size', attrs: { pt: 30 } }),
            ' letters.'
          ),
          p('The end.'),
        ],
      }),
    },
    async play({ click, write, capture }) {
      await click(...insert);
      await click('button', 'Document source', dialog);
      await capture('its source');
      await write(
        'textbox',
        'MDX source',
        '# Letter\n\nIn large letters.\n\nAnother end.'
      );
      await click('button', 'Apply changes', dialog);
      await capture('what did not change keeps its formats');
    },
  },
  {
    name: 'a component is edited',
    stored: { documents: guide() },
    async play({ click, press, write, capture }) {
      await click('button', 'Edit JSX source', { nth: 1 });
      await capture('its source');
      await write(
        'textbox',
        'MDX source',
        '<Note kind="lake">\n  Mind the *water*.\n</Note>'
      );
      await press('Mod+Enter');
      await capture('changed');
    },
  },
  {
    name: 'a component within a line is edited',
    stored: { documents: guide() },
    async play({ click, write, capture }) {
      await click('button', 'Edit JSX source', { nth: 0 });
      await capture('its source');
      await write('textbox', 'MDX source', '<Kbd>Esc</Kbd> and text');
      await click('button', 'Apply changes', dialog);
      await capture('more than one element');
      await write('textbox', 'MDX source', '<Kbd wide>F5</Kbd>');
      await click('button', 'Apply changes', dialog);
      await capture('changed');
    },
  },
  {
    name: 'a component without a source is deleted',
    stored: { documents: guide() },
    async play({ click, press, capture }) {
      await click('button', 'Edit JSX source', { nth: 1 });
      await press('Mod+a');
      await press('Backspace');
      await capture('the button says so');
      await click('button', 'Delete component', dialog);
      await capture('deleted');
    },
  },
  {
    name: 'source that is not valid',
    stored: { documents: guide() },
    async play({ click, write, type, capture }) {
      await click('button', 'Edit JSX source', { nth: 1 });
      await write('textbox', 'MDX source', '<Note>\n  Mind the {gap.\n');
      await click('button', 'Apply changes', dialog);
      await capture('says where');
      await type('x');
      await capture('the message goes away');
      await write('textbox', 'MDX source', '<A />\n\n<B />');
      await click('button', 'Apply changes', dialog);
      await capture('two elements');
      await write('textbox', 'MDX source', 'Only text');
      await click('button', 'Apply changes', dialog);
      await capture('no element');
    },
  },
  {
    name: 'changes are not lost by accident',
    stored: { documents: guide() },
    async play({ click, type, press, capture }) {
      await click('button', 'Edit JSX source', { nth: 1 });
      await type('x');
      await press('Escape');
      await capture('asks first');
      await click('button', 'Keep editing');
      await capture('goes on');
      await click('button', 'Cancel', dialog);
      await capture('asks again');
      await click('button', 'Discard');
      await capture('closed');
    },
  },
  {
    name: 'undo in the source',
    stored: { documents: few() },
    async play({ click, type, press, capture }) {
      await click(...insert);
      await type('<Tip>');
      await press('Mod+z');
      await capture('once');
      await press('Mod+z', { times: 2 });
      await capture('three times');
      await press('Shift+Mod+z');
      await capture('and one step forward');
    },
  },
  {
    name: 'the changes are taken back while it asks',
    stored: { documents: guide() },
    async play({ click, type, press, capture }) {
      await click('button', 'Edit JSX source', { nth: 1 });
      await type('x');
      await press('Escape');
      await press('Shift+Tab');
      await press('Backspace');
      await capture('still asks');
      await press('Escape');
      await capture('closed');
    },
  },
  {
    name: 'it closes at once without changes',
    stored: { documents: guide() },
    async play({ click, press, clickAt, capture }) {
      await click('button', 'Edit JSX source', { nth: 1 });
      await press('Escape');
      await capture('with Escape');
      await click(...insert);
      await click('button', 'Document source', dialog);
      await clickAt(20, 780);
      await capture('with a click beside it');
    },
  },
  {
    name: 'from a slash',
    stored: { documents: guide() },
    async play({ clickText, press, type, click, capture }) {
      await clickText('The end.', { side: 'end' });
      await press('Enter');
      await type('/jsx');
      await press('Enter');
      await capture('suggests one');
      await click('button', 'Insert JSX', { ...dialog, nth: 0 });
      await capture('takes the place of the line');
    },
  },
  {
    name: 'from a tag that is not valid',
    stored: { documents: guide() },
    async play({ clickText, press, type, capture }) {
      await clickText('The end.', { side: 'end' });
      await press('Enter');
      await type('<Note kind={>');
      await press('Enter');
      await capture();
    },
  },
  {
    name: 'Tab goes through it',
    stored: { documents: guide() },
    async play({ click, walk, capture }) {
      await click(...insert);
      await walk(8);
      await capture();
    },
  },
  {
    name: 'a long source',
    stored: {
      documents: library({
        title: 'long.mdx',
        importFormat: 'mdx',
        content: mdx(
          ...Array.from({ length: 60 }, (_, i) =>
            p(`Paragraph ${i + 1} of a rather long document. `.repeat(3))
          )
        ),
      }),
    },
    async play({ click, capture }) {
      await click(...insert);
      await click('button', 'Document source', dialog);
      await capture();
    },
  },
  {
    name: 'in a low window',
    size: [1000, 400],
    stored: { documents: guide() },
    async play({ click, capture }) {
      await click(...insert);
      await capture();
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored: { documents: guide() },
    async play({ tap, capture }) {
      await tap('button', 'Edit JSX source', { nth: 1 });
      await capture('a component');
      await tap('button', 'Cancel', dialog);
      await capture('closed');
    },
  },
  {
    name: 'dark',
    theme: 'dark',
    stored: { documents: guide() },
    async play({ click, capture }) {
      await click(...insert);
      await capture();
    },
  },
  {
    name: 'it does not load',
    native: { needs: 'parts that load later' },
    stored: { documents: few() },
    async play({ connect, click, press, capture }) {
      await connect(false);
      await click(...insert);
      await capture('says so');
      await click('button', 'Try again', dialog);
      await capture('still not');
      await connect(true);
      await click('button', 'Try again', dialog);
      await capture('loaded');
      await press('Escape');
      await capture('closed');
    },
  },
];
