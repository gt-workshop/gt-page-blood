import {
  br,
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
  numbers,
  p,
  quote,
  rule,
  source,
  span,
  title,
} from '../documents.mjs';

export const covers = [
  'src/workspace/WorkspaceShell.tsx',
  'src/workspace/Workspace.tsx',
  'src/workspace/saveStatus.ts',
  'src/workspace/Dialog.tsx',
  'src/workspace/SettingsDialog.tsx',
  'src/editor/Surfaces.tsx',
  'src/library/documents.ts',
  'src/library/documentName.ts',
  'src/library/markdown.ts',
  'src/editor/serializeMarkdown.ts',
];

// The outline lists the title too.
const file = ['button', 'Letter to Ada', { in: ['banner'] }];
const row = { in: ['banner'] };

/** A document with everything that a file can hold. */
const everything = () => [
  title('Everything'),
  h(1, 'First'),
  p(
    'Plain, ',
    marked('bold', 'strong'),
    ', ',
    marked('italic', 'em'),
    ', ',
    marked('both', 'strong', 'em'),
    ', ',
    marked('underlined', 'underline'),
    ', ',
    marked('struck', 'strike'),
    ', ',
    marked('code', 'code'),
    ', ',
    link('a link', 'https://example.com/a_(b)?c=1&d=2'),
    ' and ',
    marked('large', { type: 'font_size', attrs: { pt: 24 } }),
    '.'
  ),
  p('One line', br, 'and the next. Signs: * _ ` # < > [ ] \\ & { }'),
  h(2, 'Lists'),
  bullets('One', ['Two', bullets('Two and a half')], 'Three'),
  numbers('First', 'Second'),
  quote(p('Quoted.'), p('Twice.')),
  rule,
  code('js', 'const river = `high`;\n\nexport { river };'),
  code('', 'no language'),
  image('/landscape.svg', 'Mountains'),
  h(6, 'The last one'),
  p(),
  p('The end.'),
];

export const scenes = [
  {
    name: 'the file menu with the mouse',
    stored: { documents: few() },
    async play({ click, press, capture }) {
      await click(...file);
      await capture('open');
      await press('Escape');
      await capture('closed again');
    },
  },
  {
    name: 'the file menu with the keyboard',
    stored: { documents: few() },
    async play({ find, press, capture }) {
      await find(...file).focus();
      await press('ArrowDown');
      await capture('the first row');
      await press('ArrowDown', { times: 2 });
      await capture('the third row');
      await press('End');
      await capture('the last row');
      await press('ArrowDown');
      await capture('round to the first');
      await press('ArrowUp');
      await capture('round to the last');
      await press('Home');
      await press('Tab');
      await capture('Tab leaves it');
    },
  },
  {
    name: 'the file menu closes with a click beside it',
    stored: { documents: few() },
    async play({ click, clickText, capture }) {
      await click(...file);
      await clickText('boats');
      await capture();
    },
  },
  {
    name: 'a document is renamed',
    stored: { documents: few() },
    async play({ click, type, press, capture }) {
      await click(...file);
      await click('button', 'Rename', row);
      await capture('asks for the name');
      await type('For Ada');
      await press('Enter');
      await capture('renamed');
    },
  },
  {
    name: 'the name is taken away again',
    stored: { documents: few() },
    async play({ click, press, capture }) {
      await click('button', 'Groceries · GT Page document');
      await click('button', 'Groceries', row);
      await click('button', 'Rename', row);
      await press('Backspace');
      await capture('suggests one');
      await click('button', 'Rename', { in: ['dialog'] });
      await capture('named after its text');
    },
  },
  {
    name: 'a dialog closes in every way',
    stored: { documents: few() },
    async play({ click, clickAt, press, type, capture }) {
      const open = async () => {
        await click(...file);
        await click('button', 'Rename', row);
        await type('Other');
      };
      await open();
      await press('Escape');
      await capture('with Escape');
      await open();
      await click('button', 'Cancel');
      await capture('with Cancel');
      await open();
      await clickAt(40, 700);
      await capture('with a click beside it');
    },
  },
  {
    name: 'Tab stays in a dialog',
    stored: { documents: few() },
    async play({ click, walk, capture }) {
      await click(...file);
      await click('button', 'Rename', row);
      await walk(5);
      await walk(2, { back: true });
      await capture();
    },
  },
  {
    name: 'a document is copied',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click(...file);
      await click('button', 'Duplicate');
      await capture();
    },
  },
  {
    name: 'a document is moved into a folder',
    stored: {
      documents: few(),
      settings: { 'document-folders': [{ path: 'Letters', files: [] }] },
    },
    async play({ click, press, capture }) {
      await click(...file);
      await click('button', 'Move', row);
      await capture('asks where to');
      await press('ArrowDown');
      await press('Enter');
      await capture('moved');
    },
  },
  {
    name: 'a document is deleted',
    stored: { documents: few() },
    async play({ click, press, capture }) {
      await click(...file);
      await click('button', 'Delete', row);
      await capture('asks first');
      await press('Enter');
      await capture('Enter gives up');
      await click(...file);
      await click('button', 'Delete', row);
      await click('button', 'Delete', { in: ['alertdialog'] });
      await capture('deleted');
    },
  },
  {
    name: 'the only document is deleted',
    stored: { documents: few().slice(0, 1) },
    async play({ click, capture }) {
      await click(...file);
      await click('button', 'Delete', row);
      await click('button', 'Delete', { in: ['alertdialog'] });
      await capture('an empty one takes its place');
    },
  },
  {
    name: 'a document is copied as MDX',
    stored: {
      documents: library({ title: 'Everything', content: everything() }),
    },
    async play({ click, wait, capture }) {
      await click('button', 'Everything', row);
      await click('button', 'Copy as MDX');
      await capture('copied');
      await wait(1500);
      await capture('the message is gone');
    },
  },
  {
    name: 'copying is not allowed',
    clipboard: false,
    stored: { documents: few() },
    async play({ click, capture }) {
      await click(...file);
      await click('button', 'Copy as MDX');
      await capture('says so');
      await click('button', 'Dismiss');
      await capture('dismissed');
    },
  },
  {
    name: 'a document is downloaded',
    stored: {
      documents: library({ title: 'Everything', content: everything() }),
    },
    async play({ click, capture }) {
      await click('button', 'Everything', row);
      await click('button', 'Download MDX');
      await capture('as MDX');
      await click('button', 'Everything', row);
      await click('button', 'Download Markdown');
      await capture('as Markdown');
    },
  },
  {
    name: 'a document with components is downloaded',
    stored: {
      documents: library({
        title: 'Guide.mdx',
        importFormat: 'mdx',
        content: mdx(
          source("import { River } from './river'"),
          h(1, 'Guide'),
          component(
            'Callout',
            'type="tip" title="Mind the gap"',
            p('Step over it.')
          ),
          component(
            'Tabs',
            'items={["Boat", "Foot"]}',
            component('Tab', 'value="Boat"', p('Row.')),
            component('Tab', 'value="Foot"', code('sh', 'walk --fast'))
          ),
          p('Press ', span('Kbd', '', 'Esc'), ' to stop.'),
          source('{river.height}')
        ),
      }),
    },
    async play({ click, capture }) {
      await click('button', 'Guide.mdx MDX', row);
      await click('button', 'Download MDX');
      await capture('as MDX');
      await click('button', 'Guide.mdx MDX', row);
      await click('button', 'Download Markdown');
      await capture('as Markdown');
    },
  },
  {
    name: 'a file has a menu of its own kind',
    stored: {
      documents: library({
        title: 'guide',
        content: 'From GitHub.',
        githubUrl: 'https://github.com/river/docs/blob/main/guide.md',
      }),
    },
    async play({ click, capture }) {
      await click('button', 'guide MD', row);
      await capture('open');
      await click('button', 'View on GitHub');
      await capture('goes to GitHub');
    },
  },
  {
    name: 'the library is hidden and shown',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click('button', 'Toggle library');
      await capture('hidden');
      await click('button', 'Toggle library');
      await capture('shown');
    },
  },
  {
    name: 'the suggestions are hidden and shown',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click('button', 'Toggle writing suggestions');
      await capture('hidden');
      await click('button', 'Toggle writing suggestions');
      await capture('shown');
    },
  },
  {
    name: 'the theme changes',
    stored: { documents: few() },
    async play({ click, hover, capture }) {
      await hover('button', 'Toggle theme');
      await capture('over the button');
      await click('button', 'Toggle theme');
      await capture('dark');
      await click('button', 'Toggle theme');
      await capture('light again');
    },
  },
  {
    name: 'the settings',
    stored: { documents: few() },
    async play({ click, walk, press, capture }) {
      await click('button', 'Settings');
      await capture('open');
      await walk(5);
      await capture('the links in order');
      await press('Escape');
      await capture('closed');
      await click('button', 'Settings');
      await click('link', 'Terms of Service', { in: ['dialog'] });
      await click('button', 'Close');
      await capture('closed with its button');
    },
  },
  {
    name: 'a draft is saved while someone types',
    stored: { documents: few() },
    async play({ clickText, type, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await type(' It rained.', { time: 0 });
      await capture('right after the last key');
      await type(' All day.');
      await capture('a second later');
    },
  },
  {
    name: 'a draft that is too large for the device',
    stored: { documents: few(), space: 120_000 },
    async play({ clickText, paste, click, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await paste(' It rained all day.'.repeat(8000));
      await capture('says so');
      await click('button', 'Dismiss');
      await capture('dismissed');
    },
  },
  {
    name: 'settings that cannot be saved',
    stored: { documents: few(), full: true },
    async play({ click, type, press, capture }) {
      await click('button', 'Toggle theme');
      await capture('the theme');
      await click('button', 'Dismiss');
      await click('button', 'New folder');
      await type('Letters');
      await press('Enter');
      await capture('a folder');
    },
  },
  {
    name: 'other languages and signs in a name',
    stored: {
      documents: library(
        { title: '“Ölçü” & <b>größe</b>', content: 'Signs.' },
        {
          title: '山の上の古い道について書いたとても長い題名のある文書',
          content: '山。',
        },
        { title: 'رسالة إلى آدا', content: 'الجسر.' },
        { title: '👩‍👩‍👧 🇳🇴 é', content: 'Small pictures.' }
      ),
    },
    async play({ click, capture }) {
      await capture('the first');
      await click(
        'button',
        '山の上の古い道について書いたとても長い題名のある文書 · GT Page document'
      );
      await capture('the second');
      await click('button', 'رسالة إلى آدا · GT Page document');
      await capture('the third');
    },
  },
  {
    name: 'shortcuts on Windows',
    system: 'windows',
    stored: { documents: few() },
    async play({ clickText, press, hover, capture }) {
      await hover('button', 'Link');
      await capture('at rest');
      await clickText('boats', { button: 'right' });
      await capture('the menu of the text');
      await press('Escape');
      await press('Mod+b');
      await capture('bold');
    },
  },
  {
    name: 'at rest on Linux',
    system: 'linux',
    stored: { documents: few() },
  },
];
