// What a saved editor gets from GT Page, and everything that it may ask for or do wrong. ./saved-editor.mjs plays the
// one of GT Page itself.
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
const mine = () => ({ documents: few(), ...withEditor() });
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
    name: 'what it gets',
    stored: mine(),
    async play({ click, capture }) {
      await capture('with a document');
      await click('button', /^Groceries/, { in: ['complementary'] });
      await capture('with another one');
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
  ...[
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
  {
    name: 'it sends a block that nobody knows',
    stored: mine(),
    async play({ click, capture }) {
      await click('button', 'Send something unknown', inside);
      await capture('it says so');
      await click('button', 'Restore default editor', { in: ['alert'] });
      await capture('with the one of GT Page');
    },
  },
  does(
    'it changes the settings',
    'Count fewer sentences as hard',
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
    name: 'everything in one of its fields is selected',
    stored: mine(),
    async play({ write, press, capture }) {
      await write('textbox', 'Notes', 'The river is cold.', inside);
      await press('Mod+a');
      await capture();
    },
  },
  {
    name: 'it breaks a moment later',
    stored: mine(),
    async play({ click, capture }) {
      await click('button', 'Fail a moment later', inside);
      await capture('it says so');
      await click('button', 'Dismiss');
      await capture('dismissed');
    },
  },
  ...[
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
