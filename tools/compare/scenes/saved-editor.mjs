import { few, h, library, p } from '../documents.mjs';
import { inside, savedEditor, withEditor } from '../saved-editor.mjs';

export const covers = [
  'remix/Frame.tsx',
  'remix/frameShell.ts',
  'remix/useRevisions.ts',
  'remix/revisions.ts',
  'remix/useRules.ts',
  'workspace/Workspace.tsx',
  'workspace/appearance.js',
  'editor/pageDocument.ts',
];

const file = ['button', /^Letter to Ada/, { in: ['banner'] }];
const menu = { in: ['banner'] };
const mine = () => ({ documents: few(), ...withEditor() });
/** An editor that says which one it is, so that two of them can be told apart. */
const another = (id, words) =>
  savedEditor({
    id,
    js: savedEditor().js.replace('An editor of my own', words),
  });

/** A scene for things that the editor does, one after the other. */
const does = (name, ...acts) => ({
  name,
  stored: mine(),
  async play({ click, capture }) {
    for (const act of acts) {
      await click('button', act, inside);
      await capture(act.toLowerCase());
    }
  },
});

export const scenes = [
  {
    name: 'it’s there instead of the one of GT Page',
    stored: mine(),
    async play({ click, capture }) {
      await capture('with a document');
      await click('button', /^Groceries/, { in: ['complementary'] });
      await capture('with another one');
      await click('button', /^Groceries/, menu);
      await capture('the menu of the file');
    },
  },
  {
    name: 'before the program is there',
    stored: mine(),
    holds: ['scripts'],
    opening: 0,
    async play({ release, capture }) {
      await capture('as the server sends it');
      await release('scripts');
      await capture('started');
    },
  },
  { name: 'in the dark', theme: 'dark', stored: mine() },
  { name: 'in a narrow window', size: [420, 700], stored: mine() },
  {
    name: 'in the app',
    app: {},
    stored: mine(),
    async play({ click, capture }) {
      await capture('with a document');
      await click('button', 'Ask another computer', inside);
      await capture('what it can’t reach');
      await click('button', 'Fail', inside);
      await capture('it breaks');
    },
  },
  {
    name: 'the one of GT Page comes back',
    stored: mine(),
    async play({ click, reload, capture }) {
      await click(...file);
      await click('button', 'Restore default editor', menu);
      await capture('back');
      await reload();
      await capture('after the page loads again');
    },
  },
  {
    name: 'the editor before it comes back',
    stored: {
      documents: few(),
      ...withEditor(
        another('editor-2', 'The newer one'),
        another('editor-1', 'The older one')
      ),
    },
    async play({ click, capture }) {
      await click(...file);
      await capture('the menu of the file');
      await click('button', 'Undo editor change', menu);
      await capture('the older one');
      await click(...file);
      await capture('no other change to undo');
    },
  },
  {
    name: 'the first change of the editor is undone',
    stored: { documents: few(), ...withEditor(savedEditor(), null) },
    async play({ click, capture }) {
      await click(...file);
      await click('button', 'Undo editor change', menu);
      await capture();
    },
  },
  {
    name: 'a change of another tab can’t be undone here',
    stored: {
      documents: few(),
      ...withEditor(),
      session: { 'gt-page-previous-build': 'editor-7\nnull' },
    },
    async play({ click, capture }) {
      await click(...file);
      await capture('the menu of the file');
    },
  },
  {
    name: 'another tab has saved another editor meanwhile',
    stored: mine(),
    async play({ page, click, capture }) {
      const other = JSON.stringify(another('editor-9', 'The one of the tab'));
      await page.evaluate(
        (other) => localStorage.setItem('gt-page-build', other),
        other
      );
      await click(...file);
      await click('button', 'Restore default editor', menu);
      await capture('it says so');
      await click('button', 'Dismiss');
      await capture('dismissed');
    },
  },
  {
    name: 'an editor for an older form of documents',
    stored: {
      documents: few(),
      ...withEditor(savedEditor({ documentVersion: 3 })),
    },
    async play({ click, capture }) {
      await capture('it says so');
      await click('button', 'Dismiss');
      await capture('dismissed');
      await click(...file);
      await capture('the menu of the file');
      await click('button', 'Restore default editor', menu);
      await capture('gone');
    },
  },
  ...[
    ['that isn’t JSON', { raw: { 'gt-page-build': '{"id": "editor-1"' } }],
    ['without a program', withEditor(savedEditor({ js: undefined }))],
    ['that is empty', { raw: { 'gt-page-build': 'null' } }],
  ].map(([name, kept]) => ({
    name: `an editor ${name}`,
    stored: { documents: few(), ...kept },
    async play({ click, capture }) {
      await capture('with the one of GT Page');
      await click(...file);
      await capture('the menu of the file');
    },
  })),
  {
    name: 'in safe mode',
    address: '/?safe=1',
    stored: mine(),
    async play({ click, capture }) {
      await capture('with the one of GT Page');
      await click(...file);
      await capture('the menu of the file');
    },
  },
  does('it changes the document', 'Change the title', 'Change the text'),
  {
    name: 'the document is changed around it',
    stored: mine(),
    async play({ click, type, press, capture }) {
      await click('button', 'More actions for “Letter to Ada”');
      await click('button', 'Rename', { in: ['complementary'] });
      await type('Letter to Grace');
      await press('Enter');
      await capture('renamed');
      await click('button', 'Change the title', inside);
      await capture('renamed by the editor');
    },
  },
  ...[
    'Send a number as the title',
    'Send a paragraph as the document',
    'Send something unknown',
    'Send a change without a change',
    'Send broken settings',
  ].map((act) => ({
    name: `it does wrong: ${act.toLowerCase()}`,
    stored: mine(),
    async play({ click, capture }) {
      await click('button', act, inside);
      await capture('it says so');
      await click('button', 'Restore default editor', { in: ['alert'] });
      await capture('with the one of GT Page');
    },
  })),
  does(
    'it changes the settings',
    'Count fewer sentences as hard',
    'Open or close the notes',
    'Make the notes wider',
    'Give the notes their own width',
    'Send a word as the width'
  ),
  does('it has code colored', 'Color some code', 'Color what is no code'),
  {
    name: 'it has the rules run',
    stored: {
      ...mine(),
      rules: [
        {
          id: 'rivers',
          name: 'Rivers',
          description: 'Say which one it is.',
          color: '#0a7d4f',
          source: `function detect(text: string) {
  return [...text.matchAll(/river/gi)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}`,
        },
      ],
    },
    async play({ click, capture }) {
      await click('button', 'Run the rules', inside);
      await capture('what they find');
      await click('button', 'Run the rules on a number', inside);
      await capture('nothing');
    },
  },
  does('there are no rules', 'Run the rules'),
  {
    name: 'it gets what changes in GT Page',
    stored: {
      documents: library({
        title: 'With headings',
        content: [h(2, 'The first part'), p('Text.'), h(2, 'The second part')],
      }),
      ...withEditor(),
    },
    async play({ click, clickText, capture }) {
      await capture('at first');
      await click('button', 'Toggle theme');
      await capture('dark');
      await clickText('The second part', { within: 'aside' });
      await capture('a heading of the outline');
    },
  },
  {
    name: 'selecting everything',
    stored: mine(),
    async play({ click, press, capture }) {
      await click('button', 'Toggle library');
      await press('Mod+a');
      await capture('the editor does it');
      await click('textbox', 'Notes', inside);
      await press('Mod+a');
      await capture('in a field of the editor');
    },
  },
  {
    name: 'a new document has the focus in it',
    stored: mine(),
    async play({ click, capture }) {
      await click('button', 'New document');
      await capture();
    },
  },
  ...['Fail', 'Fail a moment later'].map((act) => ({
    name: `it breaks: ${act.toLowerCase()}`,
    stored: mine(),
    async play({ click, capture }) {
      await click('button', act, inside);
      await capture('it says so');
      await click('button', 'Dismiss');
      await capture('dismissed');
    },
  })),
  ...[
    ['when it starts', 'throw new Error("No")'],
    ['with a program that isn’t one', 'const = 3'],
    ['without a page', 'globalThis.React = {}'],
  ].map(([name, js]) => ({
    name: `it breaks ${name}`,
    stored: { documents: few(), ...withEditor(savedEditor({ js })) },
    async play({ click, capture }) {
      await capture('it says so');
      await click('button', 'Restore default editor', { in: ['alert'] });
      await capture('with the one of GT Page');
    },
  })),
  does(
    'what it can’t reach',
    'Ask another computer',
    'Look into the storage',
    'Open a window',
    'Go somewhere else'
  ),
];
