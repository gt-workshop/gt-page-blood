import { code, few, h, id, library, p, title } from '../documents.mjs';
import { savedEditor } from '../editor.mjs';
import * as google from '../google.mjs';

export const covers = [
  'remix/Frame.tsx',
  'remix/frameShell.ts',
  'remix/revisions.ts',
  'remix/useRevisions.ts',
  'remix/compiler.ts',
  'workspace/Workspace.tsx',
  'editor/pageDocument.ts',
];

/** Somebody who has the editor of GT Page as one of their own. */
const withEditor = (more = {}) =>
  saved(() => savedEditor(), { documents: few(), ...more });
const saved = (editor, more) => async () => ({
  ...more,
  raw: { 'gt-page-build': await editor() },
});

const buttons = (answers) => `
  export default function Page({ doc, ...page }) {
    return <main>
      <h1>{doc.title}</h1>
      ${Object.entries(answers)
        .map(
          ([name, answer]) =>
            `<button onClick={() => page.${answer}}>${name}</button>`
        )
        .join('\n')}
    </main>;
  }`;
/** A small editor with a button for everything that it says to GT Page. */
const withButtons = (answers, more) =>
  saved(() => savedEditor({ 'Page.tsx': buttons(answers) }), {
    documents: few(),
    ...more,
  });

const inside = (page) => page.frameLocator('.custom-frame');
/** Clicks something in the editor. */
async function press({ page, wait }, role, name) {
  await inside(page).getByRole(role, { name, exact: true }).click();
  await wait(1000);
}
/** Puts the caret at the end of a paragraph in the editor. */
async function goTo({ page, press, wait }, text) {
  await inside(page).getByText(text).first().click();
  await wait(1000);
  await press('End');
}

const file = (name) => ['button', name, { in: ['banner'] }];
const row = { in: ['banner'] };
const named = (name) => ['button', `${name} · GT Page document`];

export const scenes = [
  {
    name: 'shows a document',
    stored: withEditor(),
    async play({ click, capture }) {
      await capture('the first one');
      await click(...named('Groceries'));
      await capture('another one');
    },
  },
  {
    name: 'somebody writes in it',
    stored: withEditor(),
    async play({ reload, capture, type, ...steps }) {
      await goTo(steps, 'The river was high');
      await type(' It rained, and was very cold.');
      await capture('written');
      await reload();
      await capture('still there after the page loads again');
    },
  },
  {
    name: 'an empty document takes the focus',
    stored: withEditor(),
    async play({ click, type, capture }) {
      await click('button', 'New document');
      await capture('empty');
      await type('# Winter');
      await capture('written');
    },
  },
  {
    name: 'its document gets another name',
    stored: withEditor(),
    async play({ click, type, press, capture }) {
      await click(...file('Letter to Ada'));
      await click('button', 'Rename', row);
      await type('For Ada');
      await press('Enter');
      await capture();
    },
  },
  {
    name: 'its document leads to headings',
    size: [1280, 500],
    stored: withEditor({
      documents: library({
        title: 'Rivers',
        content: [
          title('Rivers'),
          ...['Spring', 'Summer', 'Autumn'].flatMap((name) => [
            h(2, name),
            p(`In ${name.toLowerCase()} the river is quiet. `.repeat(20)),
          ]),
        ],
      }),
    }),
    async play({ click, capture }) {
      await click('button', 'Autumn');
      await capture('goes there');
      await click('button', 'Spring');
      await capture('and back');
      await click('button', 'Spring');
      await capture('twice to the same one');
    },
  },
  {
    name: 'its writing notes are closed and opened',
    stored: withEditor({
      documents: library(
        { title: 'Letter', content: 'The letter was written by Ada.' },
        { title: 'Groceries', content: 'The bread was made by Bo.' }
      ),
    }),
    async play({ click, reload, capture, ...steps }) {
      const notes = ['button', 'Toggle writing suggestions'];
      await capture('open');
      await click(...notes);
      await capture('closed');
      await reload();
      await capture('still closed after the page loads again');
      await click(...named('Groceries'));
      await click(...notes);
      await capture('open again in another document');
      await press(steps, 'button', 'Dismiss comment');
      await capture('read one');
    },
  },
  {
    name: 'its window becomes smaller',
    stored: withEditor(),
    async play({ resize, capture }) {
      await resize(1000, 700);
      await capture('without the library');
      await resize(600, 700);
      await capture('small');
    },
  },
  {
    name: 'its settings of the checks',
    stored: withEditor({
      documents: library({
        title: 'Letter',
        content: 'The letter was written by Ada. It was very, very long.',
      }),
    }),
    async play({ capture, reload, ...steps }) {
      await press(steps, 'button', /^Readability/);
      await press(steps, 'button', 'Manage rules');
      await press(steps, 'switch', 'Passive voice');
      await capture('one is off');
      await reload();
      await capture('still off after the page loads again');
    },
  },
  {
    name: 'it colors code',
    stored: withEditor({
      documents: library({
        title: 'Code',
        content: [
          code('js', 'const river = `high`;\nexport { river };'),
          code('', 'no language'),
          code('css', 'p { color: red }'),
        ],
      }),
    }),
  },
  {
    name: 'it uses the saved rules',
    stored: withEditor({
      documents: library({
        title: 'Rivers',
        content: 'The river runs past the old mill. A river is a river.',
      }),
      rules: [
        {
          id: 'rivers',
          name: 'Rivers',
          description: 'Say which one it is.',
          color: '#0a7d4f',
          source: `function detect(text: string) {
  return [...text.matchAll(/river/g)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}`,
        },
        {
          id: 'broken',
          name: 'Broken',
          description: 'It doesn’t work.',
          color: '#c0392b',
          source: 'function detect(text) {',
        },
      ],
    }),
    async play({ capture, type, ...steps }) {
      await capture('at rest');
      await goTo(steps, 'The river runs');
      await type(' Then the river rose.');
      await capture('after somebody wrote');
      await press(steps, 'button', /^Readability/);
      await capture('their groups');
      await press(steps, 'button', 'Manage rules');
      await capture('among the rules');
      await press(steps, 'switch', 'Rivers');
      await capture('one is off');
    },
  },
  {
    name: 'everything is selected with a key',
    stored: withEditor(),
    async play({ find, press, type, capture }) {
      await press('Mod+a');
      await capture('from the page around it');
      await type('New');
      await capture('and replaced');
      await find(...file('Letter to Ada')).focus();
      await press('Mod+a');
      await capture('from a button');
    },
  },
  {
    name: 'in the dark',
    theme: 'dark',
    stored: withEditor(),
    async play({ click, capture }) {
      await capture('dark');
      await click('button', 'Toggle theme');
      await capture('light');
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored: withEditor(),
  },
  {
    name: 'a picture and its fonts',
    stored: withEditor({
      documents: library({
        title: 'Mountains',
        content: [
          p('Look:'),
          {
            type: 'image',
            attrs: { src: '/landscape.svg', alt: 'Mountains', title: null },
          },
        ],
      }),
    }),
  },
  {
    name: 'the file menu',
    stored: withEditor(),
    async play({ click, reload, capture }) {
      await click(...file('Letter to Ada'));
      await capture('offers the editor of GT Page');
      await click('button', 'Restore default editor', row);
      await capture('which opens');
      await click(...file('Letter to Ada'));
      await capture('and offers nothing more');
      await reload();
      await capture('also after the page loads again');
    },
  },
  {
    name: 'a document in Google Docs opens without it',
    stored: withEditor(),
    google: {
      files: [
        google.file('river', 'Rivers', [
          google.line('Rivers', { style: 'HEADING_1' }),
          google.line('The river was high in March.'),
        ]),
      ],
    },
    address: google.link('river'),
    async play(person) {
      await google.connect(person);
      await person.capture('in the editor of GT Page');
      await person.click(...named('Groceries'));
      await person.capture('another document in theirs');
    },
  },
  {
    name: 'its last change is undone',
    stored: async () => {
      const before = await savedEditor(
        { 'Page.tsx': buttons({ Before: 'onPanel(false)' }) },
        { id: 'before' }
      );
      return {
        documents: few(),
        raw: { 'gt-page-build': await savedEditor() },
        session: { 'gt-page-previous-build': `their-editor\n${before}` },
      };
    },
    async play({ click, capture }) {
      await click(...file('Letter to Ada'));
      await capture('the menu offers it');
      await click('button', 'Undo editor change', row);
      await capture('the one before it');
      await click(...file('Letter to Ada'));
      await capture('without another one');
    },
  },
  {
    name: 'its first change is undone',
    stored: async () => ({
      documents: few(),
      raw: { 'gt-page-build': await savedEditor() },
      session: { 'gt-page-previous-build': 'their-editor\nnull' },
    }),
    async play({ click, capture }) {
      await click(...file('Letter to Ada'));
      await click('button', 'Undo editor change', row);
      await capture();
    },
  },
  {
    name: 'another tab has changed it',
    stored: withEditor(),
    async play({ page, click, capture }) {
      await page.evaluate(() => {
        const now = JSON.parse(localStorage.getItem('gt-page-build'));
        const other = JSON.stringify({ ...now, id: 'other', js: '' });
        localStorage.setItem('gt-page-build', other);
      });
      await click(...file('Letter to Ada'));
      await click('button', 'Restore default editor', row);
      await capture('so this one can’t');
      await click('button', 'Dismiss');
      await capture('read');
    },
  },
  {
    name: 'it is too old',
    stored: async () => ({
      documents: few(),
      raw: {
        'gt-page-build': await savedEditor(undefined, { documentVersion: 3 }),
      },
    }),
    async play({ click, capture }) {
      await capture('says so');
      await click(...file('Letter to Ada'));
      await capture('the menu');
      await click('button', 'Dismiss');
      await capture('read');
      await click(...file('Letter to Ada'));
      await click('button', 'Restore default editor', row);
      await capture('gone');
    },
  },
  {
    name: 'it can’t be read',
    stored: { documents: few(), raw: { 'gt-page-build': '{"id":"half' } },
    async play({ click, capture }) {
      await click(...file('Letter to Ada'));
      await capture();
    },
  },
  {
    name: 'it never starts',
    stored: saved(
      () =>
        savedEditor({ 'Page.tsx': 'throw new Error("No"); export default 1' }),
      { documents: few() }
    ),
    async play({ click, capture }) {
      await capture('says so');
      await click('button', 'Restore default editor');
      await capture('without it');
    },
  },
  {
    name: 'it stops working',
    stored: withButtons({ Stop: 'nothing.at.all' }),
    async play({ click, capture, ...steps }) {
      await press(steps, 'button', 'Stop');
      await capture('says so');
      await click('button', 'Dismiss');
      await capture('read');
    },
  },
  {
    name: 'what it says is wrong',
    stored: withButtons({
      Title: 'onChange({ title: 7 })',
      Nothing: 'onChange({})',
      Paragraph: 'onChange({ content: { type: "paragraph" } })',
      Unknown: 'onChange({ content: { type: "castle" } })',
      Empty: 'onChange({ content: { type: "doc", content: [] } })',
      Settings: 'onSettings({ target: 1 })',
      Good: 'onChange({ title: "Good" })',
    }),
    async play({ click, capture, ...steps }) {
      for (const name of [
        'Title',
        'Nothing',
        'Paragraph',
        'Unknown',
        'Empty',
        'Settings',
      ]) {
        await press(steps, 'button', name);
        await capture(name);
        await click('button', 'Dismiss');
      }
      await press(steps, 'button', 'Good');
      await capture('Good');
    },
  },
  {
    name: 'it hides and shows the writing notes',
    stored: withButtons({
      Hide: 'onPanel(false)',
      Show: 'onPanel(true)',
      Wide: 'onWritingWidth(400)',
      Usual: 'onWritingWidth(null)',
    }),
    async play({ capture, ...steps }) {
      for (const name of ['Hide', 'Show', 'Wide', 'Usual']) {
        await press(steps, 'button', name);
        await capture(name);
      }
    },
  },
  {
    name: 'a document that only an account can read',
    stored: withEditor({
      documents: library(
        { title: 'Private', content: 'Only for us.', githubAccess: 'private' },
        { title: 'Ours', content: 'For everybody.' }
      ),
    }),
    async play({ click, capture }) {
      await capture('opens in the editor of GT Page');
      await click(...named('Ours'));
      await capture('another one in theirs');
      await click(...named('Private'));
      await capture('and back');
    },
  },
  {
    name: 'an earlier version of its document comes back',
    stored: withEditor({
      versions: [
        {
          ...few()[0],
          id: id(1),
          content: { type: 'doc', content: [p('As it was before.')] },
          updatedAt: Date.parse('2026-01-15T12:30:00Z'),
        },
      ],
    }),
    async play({ click, capture }) {
      await click('button', 'Version history');
      await click('button', 'Restore', { in: ['dialog'] });
      await capture();
    },
  },
  {
    name: 'none in safe mode',
    address: '/?safe=1',
    stored: withEditor(),
    async play({ click, capture }) {
      await click(...file('Letter to Ada'));
      await capture();
    },
  },
];
