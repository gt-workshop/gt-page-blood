import {
  br,
  bullets,
  code,
  component,
  h,
  library,
  link,
  marked,
  mdx,
  p,
  quote,
  title,
} from '../documents.mjs';

export const covers = [
  'editor/LinkPopover.tsx',
  'editor/OpenLink.tsx',
  'editor/links.ts',
  'editor/autolink.ts',
  'editor/textChanges.ts',
  'editor/headings.ts',
  'editor/Page.tsx',
];

const NOTES = 'https://example.com/notes';
const text = () =>
  library({
    title: 'Rivers',
    content: [
      p('See the ', link('field notes', NOTES), ' about the river.'),
      p('Nobody has lived there for years.'),
    ],
  });
/** A paragraph with two links. */
const two = () =>
  library(
    {
      title: 'Rivers',
      content: [
        p(
          'See the ',
          link('field notes', NOTES),
          ' and the ',
          link('map', 'https://example.com/map'),
          '.'
        ),
        p('Nobody has lived there for years.'),
      ],
    },
    { title: 'Groceries', content: 'Bread and milk.' }
  );
const guide = (...blocks) =>
  library({ title: 'guide.mdx', importFormat: 'mdx', content: mdx(...blocks) });
const edit = async ({ clickText, click }) => {
  await clickText('field notes');
  await click('button', 'Edit link');
};

export const scenes = [
  {
    name: 'a click shows where a link goes',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('field notes');
      await capture('shown');
      await press('Escape');
      await capture('Escape closes it');
      await clickText('field notes');
      await clickText('Nobody');
      await capture('a click beside it closes it too');
    },
  },
  {
    name: 'a link in a quotation that comes first',
    stored: {
      documents: library({
        content: [quote(p('See the ', link('field notes', NOTES), '.'))],
      }),
    },
    async play({ clickText, capture }) {
      await clickText('field notes');
      await capture('shown below it');
    },
  },
  {
    name: 'the caret moves into a link and out again',
    stored: { documents: text() },
    async play({ clickText, press, capture }) {
      await clickText('field', { side: 'start' });
      await press('Escape');
      await press('ArrowLeft', { times: 2 });
      await capture('before it');
      await press('ArrowRight', { times: 3 });
      await capture('in it');
      await press('ArrowRight', { times: 12 });
      await capture('after it');
    },
  },
  {
    name: 'a link is copied',
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('field notes');
      await click('button', 'Copy link');
      await capture();
    },
  },
  {
    name: 'a link cannot be copied',
    clipboard: false,
    stored: { documents: text() },
    async play({ clickText, click, capture }) {
      await clickText('field notes');
      await click('button', 'Copy link');
      await capture('shows the address to copy by hand');
    },
  },
  {
    name: 'the address of a link changes',
    stored: { documents: text() },
    async play({ clickText, click, type, press, capture }) {
      await edit({ clickText, click });
      await capture('asks for it');
      await type('example.org/new');
      await capture('a new address');
      await press('Enter');
      await capture('changed');
    },
  },
  {
    name: 'the text of a link changes',
    stored: { documents: text() },
    async play({ clickText, click, write, press, capture }) {
      await edit({ clickText, click });
      await write('textbox', 'Text', 'field book');
      await capture('a new text');
      await click('button', 'Apply link');
      await capture('changed');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'the text of a link with several formats changes',
    stored: {
      documents: library({
        content: [
          p(
            'Read ',
            link('the ', NOTES),
            marked('whole', 'strong', {
              type: 'link',
              attrs: { href: NOTES },
            }),
            link(' story', NOTES),
            ' first.'
          ),
        ],
      }),
    },
    async play({ clickText, click, write, capture }) {
      await clickText('whole');
      await capture('all of it is one link');
      await click('button', 'Edit link');
      await write('textbox', 'Text', 'the whole long story');
      await click('button', 'Apply link');
      await capture('the formats stay');
    },
  },
  {
    name: 'a link without a text shows its address',
    stored: { documents: text() },
    async play({ clickText, click, write, press, capture }) {
      await edit({ clickText, click });
      await write('textbox', 'Text', 'x');
      await press('Backspace');
      await capture('the field is empty');
      await click('button', 'Apply link');
      await capture('applied');
    },
  },
  {
    name: 'addresses that are not possible',
    stored: { documents: text() },
    async play({ clickText, click, type, press, capture }) {
      await edit({ clickText, click });
      await press('Backspace');
      await capture('nothing');
      await type('javascript:alert(1)');
      await press('Enter');
      await capture('a script');
      await type('x');
      await capture('the message goes away');
      await press('Mod+a');
      await type('two words');
      await press('Enter');
      await capture('two words');
    },
  },
  {
    name: 'editing a link ends without a change',
    stored: { documents: text() },
    async play({ clickText, click, type, press, capture }) {
      await edit({ clickText, click });
      await type('example.org');
      await press('Escape');
      await capture('with Escape');
      await edit({ clickText, click });
      await type('example.org');
      await click('button', 'Cancel');
      await capture('with Cancel');
      await edit({ clickText, click });
      await type('example.org');
      await clickText('Nobody');
      await capture('with a click beside it');
    },
  },
  {
    name: 'a link is removed',
    stored: { documents: text() },
    async play({ clickText, click, press, capture }) {
      await clickText('field notes');
      await click('button', 'Remove link');
      await capture('removed');
      await press('Mod+z');
      await edit({ clickText, click });
      await click('button', 'Remove link');
      await capture('from the form');
    },
  },
  {
    name: 'a selection becomes a link with the keyboard',
    stored: { documents: text() },
    async play({ select, press, type, capture }) {
      await select('lived there');
      await press('Mod+k');
      await capture('asks for the address');
      await type('someone@example.com');
      await press('Enter');
      await capture('a link to write to someone');
    },
  },
  {
    name: 'a link is added at the caret',
    stored: { documents: text() },
    async play({ clickText, click, type, capture }) {
      await clickText('years.', { side: 'end' });
      await click('button', 'Link');
      await capture('asks for both');
      await type('example.com/mill');
      await click('button', 'Apply link');
      await capture('added');
    },
  },
  {
    name: 'the button for links while its pop-up is open',
    stored: { documents: text() },
    async play({ select, clickText, click, capture }) {
      await select('lived there');
      await click('button', 'Link');
      await click('button', 'Link');
      await capture('over a selection');
      await clickText('years.', { side: 'end' });
      await click('button', 'Link');
      await click('button', 'Link');
      await capture('at the caret');
    },
  },
  {
    name: 'a link over two paragraphs',
    stored: { documents: text() },
    async play({ select, click, type, press, capture }) {
      await select('the river', 'Nobody has');
      await click('button', 'Link');
      await capture('has no field for the text');
      await type('example.com');
      await press('Enter');
      await capture('added');
    },
  },
  {
    name: 'a link over several lines of a paragraph',
    stored: {
      documents: library({ content: [p('One line', br, 'another line.')] }),
    },
    async play({ select, press, capture }) {
      await select('line', 'another');
      await press('Mod+k');
      await capture();
    },
  },
  {
    name: 'there are no links in code',
    stored: {
      documents: library({ content: [code('', 'let river'), p('Text')] }),
    },
    async play({ clickText, press, capture }) {
      await clickText('river');
      await press('Mod+k');
      await capture();
    },
  },
  {
    name: 'a link opens in a new window',
    stored: { documents: text() },
    async play({ clickText, click, press, capture }) {
      await clickText('field notes', { holding: ['Mod'] });
      await capture('with a click and a key');
      await clickText('field notes');
      await press('Alt+Enter');
      await capture('with the keyboard');
      await clickText('field notes');
      await click('link', 'Open link');
      await capture('from the pop-up');
    },
  },
  {
    name: 'links to headings and files in an MDX document',
    size: [1280, 420],
    stored: {
      documents: library({
        title: 'guide.mdx',
        importFormat: 'mdx',
        content: mdx(
          h(1, 'Guide'),
          p('Go to ', link('the end', '#the-end'), ' or to '),
          p(link('nowhere', '#nowhere'), ' or '),
          p(link('another file', './other.md'), '.'),
          ...Array.from({ length: 12 }, (_, i) => p(`Paragraph ${i + 1}.`)),
          h(2, 'The end'),
          p('That was it.')
        ),
      }),
    },
    async play({ clickText, click, type, press, capture }) {
      await clickText('nowhere');
      await capture('a heading that is not there');
      await press('Escape');
      await clickText('another file');
      await capture('a file that cannot be found from here');
      await click('button', 'Edit link');
      await type('../up.mdx#part');
      await press('Enter');
      await capture('its address can change');
      await clickText('the end');
      await capture('a heading');
      await click('button', 'Open link');
      await capture('goes there');
    },
  },
  {
    name: 'an address becomes a link after a space',
    stored: { documents: text() },
    async play({ clickText, type, press, capture }) {
      await clickText('years.', { side: 'end' });
      await type(' Read example.com/mill');
      await capture('not yet');
      await type(' ');
      await capture('now');
      await press('Mod+z');
      await capture('undo takes only the link away');
      await type('or https://example.org/b');
      await press('Enter');
      await capture('Enter does the same');
    },
  },
  {
    name: 'addresses in sentences',
    stored: { documents: library({}) },
    async play({ type, capture }) {
      await type('(See https://example.org/wiki/Name_(film)), “example.com”, ');
      await type('me@example.com; www.example.com/a?b=c&d=e#f. ');
      await capture();
    },
  },
  {
    name: 'words that are not addresses',
    stored: { documents: library({}) },
    async play({ type, capture }) {
      await type(
        'readme.md 1.5 a@b end.Next etc. e.g. http:// ftp://example.com '
      );
      await capture();
    },
  },
  {
    name: 'a long address',
    stored: {
      documents: library({
        content: [
          p('A ', link('link', `https://example.com/${'long/'.repeat(40)}`)),
        ],
      }),
    },
    async play({ clickText, click, capture }) {
      await clickText('link');
      await capture('shown');
      await click('button', 'Edit link');
      await capture('edited');
    },
  },
  {
    name: 'a link near the bottom of the window',
    size: [1280, 400],
    stored: {
      documents: library({
        content: [
          ...Array.from({ length: 4 }, (_, i) => p(`Paragraph ${i + 1}.`)),
          p('The ', link('low link', NOTES), '.'),
          ...Array.from({ length: 12 }, (_, i) => p(`Paragraph ${i + 6}.`)),
        ],
      }),
    },
    async play({ clickText, click, scroll, capture }) {
      await clickText('low link');
      await capture('opens above it');
      await scroll({ x: 900, y: 300 }, 30);
      await capture('follows the page');
      await click('button', 'Edit link');
      await capture('leaves room for a message');
      await scroll({ x: 900, y: 300 }, 400);
      await capture('the link is out of sight');
    },
  },
  {
    name: 'a link goes out of sight',
    size: [1280, 440],
    stored: {
      documents: library({
        content: [
          p('The ', link('first link', NOTES), '.'),
          ...Array.from({ length: 20 }, (_, i) => p(`Paragraph ${i + 2}.`)),
        ],
      }),
    },
    async play({ clickText, scroll, capture }) {
      await clickText('first link');
      await scroll({ x: 900, y: 300 }, 400);
      await capture('closes what it showed');
    },
  },
  {
    name: 'a link near the right edge of the window',
    size: [560, 600],
    stored: {
      documents: library({
        content: [
          p(
            'A paragraph that is long enough to put the next ',
            link('link', NOTES),
            ' near the edge.'
          ),
        ],
      }),
    },
    async play({ clickText, click, capture }) {
      await clickText('link');
      await capture('shown');
      await click('button', 'Edit link');
      await capture('edited');
    },
  },
  {
    name: 'a link that nobody can open',
    stored: {
      documents: library({
        content: [p('An ', link('old link', 'ftp://example.com/file'), '.')],
      }),
    },
    async play({ clickText, press, capture }) {
      await clickText('old link');
      await capture('only shows its address');
      await press('Alt+Enter');
      await capture('the keyboard does not open it either');
    },
  },
  {
    name: 'Tab goes through the pop-up of a link',
    stored: { documents: text() },
    async play({ clickText, walk, capture }) {
      await clickText('field notes');
      await walk(6);
      await capture();
    },
  },
  {
    name: 'an address is written while the document has other text',
    stored: { documents: library({ content: [p('See  for more.')] }) },
    async play({ clickText, type, capture }) {
      await clickText('See ', { side: 'end' });
      await type('example.com ');
      await capture('a link in the middle');
    },
  },
  {
    name: 'one link after the other',
    stored: { documents: two() },
    async play({ clickText, click, type, capture }) {
      await clickText('field notes');
      await clickText('field notes');
      await capture('the same one again');
      await clickText('map');
      await capture('the other one');
      await click('button', 'Edit link');
      await type('example.org');
      await clickText('field notes');
      await capture('a click while the form is open');
      await type('x');
      await capture('typing closes it');
    },
  },
  {
    name: 'a link that runs over the end of a line',
    size: [560, 600],
    stored: {
      documents: library({
        content: [
          p(
            'A paragraph that is long enough for ',
            link('a link with a text that needs two lines', NOTES),
            ' and for more.'
          ),
        ],
      }),
    },
    async play({ clickText, click, capture }) {
      await clickText('needs');
      await capture('shown');
      await click('button', 'Edit link');
      await capture('edited');
    },
  },
  {
    name: 'a text is selected over links',
    stored: { documents: two() },
    async play({ select, clickText, capture }) {
      await select('notes', 'and');
      await capture('from a link');
      await select('See', 'field');
      await capture('up to a link');
      await clickText('notes', { times: 2 });
      await capture('with a double click');
      await clickText('Nobody');
      await clickText('notes', { holding: ['Shift'] });
      await capture('with Shift');
    },
  },
  {
    name: 'writing beside a link and in it',
    stored: { documents: two() },
    async play({ clickText, type, press, capture }) {
      await clickText('field notes', { side: 'end' });
      await type('x');
      await capture('after it');
      await clickText('field notes', { side: 'start' });
      await type('x');
      await capture('before it');
      await clickText('notes', { side: 'start' });
      await type('x');
      await capture('in it');
      await press('Enter');
      await capture('in two halves');
    },
  },
  {
    name: 'addresses in a title, headings, lists, quotes and code',
    stored: {
      documents: library({
        content: [
          title('Title'),
          h(2, 'Heading'),
          bullets('Item'),
          quote(p('Quote')),
          p(marked('word', 'code')),
          code('', 'block'),
        ],
      }),
    },
    async play({ clickText, type, capture }) {
      const texts = ['Title', 'Heading', 'Item', 'Quote', 'word', 'block'];
      for (const text of texts) {
        await clickText(text, { side: 'end' });
        await type(' example.com ');
      }
      await capture();
    },
  },
  {
    name: 'other parts of the page while a link is shown',
    stored: { documents: two() },
    async play({ clickText, click, resize, press, capture }) {
      await clickText('field notes');
      await resize(1100, 500);
      await capture('a smaller window');
      await click('button', 'Bold (⌘B)');
      await capture('a button of the toolbar');
      await clickText('map');
      await press('Mod+k');
      await capture('the key of links');
      await press('Escape');
      await clickText('map');
      await click('button', 'Groceries · GT Page document');
      await capture('another document');
    },
  },
  {
    name: 'links in an MDX document open with a key',
    size: [1280, 420],
    stored: {
      documents: guide(
        h(1, 'Guide'),
        p('Go to ', link('the end', '#the-end'), ' or to '),
        p(link('nowhere', '#nowhere'), ' or '),
        p(link('another file', './other.md'), '.'),
        ...Array.from({ length: 12 }, (_, i) => p(`Paragraph ${i + 1}.`)),
        h(2, 'The end'),
        p('That was it.')
      ),
    },
    async play({ clickText, press, capture }) {
      await clickText('nowhere', { holding: ['Mod'] });
      await capture('a heading that is not there');
      await clickText('another file', { holding: ['Mod'] });
      await capture('a file that cannot be found from here');
      await clickText('the end', { holding: ['Mod'] });
      await capture('a heading');
      await clickText('the end');
      await press('Alt+Enter');
      await capture('with the keyboard');
    },
  },
  {
    name: 'a link to a heading in a closed accordion',
    stored: {
      documents: guide(
        p('Here is ', link('the answer', '#the-answer'), '.'),
        component(
          'Accordions',
          '',
          component('Accordion', 'title="One"', p('Nothing here.')),
          component('Accordion', 'title="Two"', h(2, 'The answer'), p('42.'))
        )
      ),
    },
    async play({ clickText, click, capture }) {
      await clickText('the answer');
      await click('button', 'Open link');
      await capture();
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored: { documents: two() },
    async play({ touch, tap, capture }) {
      await touch({ text: 'field notes' });
      await capture('a touch puts the caret there');
      await tap('button', 'Link');
      await capture('edited');
      await tap('button', 'Cancel');
      await capture('left as it was');
    },
  },
  {
    name: 'dark',
    theme: 'dark',
    stored: { documents: two() },
    async play({ clickText, click, type, press, capture }) {
      await clickText('map');
      await capture('shown');
      await click('button', 'Edit link');
      await type('two words');
      await press('Enter');
      await capture('a message');
    },
  },
];
