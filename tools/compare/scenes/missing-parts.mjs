// The connection is lost right after the first screen, so the parts of the program that load later can’t be loaded.
import { code, component, few, h, library, mdx, p } from '../documents.mjs';

export const covers = [
  'workspace/loadView.tsx',
  'workspace/Workspace.tsx',
  'library/documents.ts',
  'editor/clipboard.ts',
  'editor/jsxView.ts',
  'editor/Page.tsx',
  'grading/worker.ts',
];

const menu = { in: ['banner'] };
/** Chooses something in the menu of the open file. */
async function choose({ click }, name) {
  await click('button', /^Letter to Ada/, menu);
  await click('button', name, menu);
}
const row = (name) => ['button', name, { in: ['complementary'] }];

/** `play` begins without a connection. What the first screen needs is there. */
const scene = (name, play, documents = few()) => ({
  name,
  stored: { documents },
  opening: 0,
  async play(person) {
    await person.connect(false);
    await play(person);
  },
});

export const scenes = [
  scene('a dialog', async (person) => {
    const { click, connect, hold, release, capture } = person;
    await choose(person, 'Rename');
    await capture('it says so');
    await click('button', 'Try again');
    await capture('still not there');
    await hold('scripts');
    await connect(true);
    await click('button', 'Try again');
    await capture('tries again');
    await release('scripts');
    await capture('the connection is back');
  }),
  scene('a dialog that nobody waits for', async (person) => {
    const { connect, press, capture } = person;
    await choose(person, 'Rename');
    await press('Escape');
    await capture('closed');
    await connect(true);
    await choose(person, 'Rename');
    await capture('opened again');
  }),
  scene('the versions of a document', async ({ click, capture }) => {
    await click('button', 'Version history');
    await capture();
  }),
  scene('a file to import', async (person) => {
    person.bring({
      name: 'boats.md',
      text: '# Boats\n\nThree of them are **red**.',
    });
    await choose(person, 'Import document');
    await person.capture();
  }),
  scene('Markdown to paste', async ({ clickText, paste, capture }) => {
    await clickText('stayed in.', { side: 'end' });
    await paste('\n## Boats\n\n- One is **red**.\n', { plain: true });
    await capture();
  }),
  ...['Copy as MDX', 'Download MDX', 'Download Markdown'].map((kind) =>
    scene(`a document to take along: ${kind}`, async (person) => {
      await choose(person, kind);
      await person.capture();
    })
  ),
  scene(
    'the controls of a component',
    async ({ click, clickText, capture }) => {
      await click(...row(/^guide/));
      await capture('the document');
      await clickText('Mind the gap.');
      await capture('a click into it');
    },
    library(
      { title: 'Notes', content: 'The river was high.' },
      {
        title: 'guide.mdx',
        importFormat: 'mdx',
        content: mdx(
          h(1, 'Guide'),
          component('Note', 'kind="river"', p('Mind the gap.')),
          p('The end.')
        ),
      }
    )
  ),
  scene(
    'the source of a component',
    async ({ click, capture }) => {
      await click('button', 'Edit JSX source');
      await capture();
    },
    library({
      title: 'guide.mdx',
      importFormat: 'mdx',
      content: mdx(
        h(1, 'Guide'),
        component('Note', 'kind="river"', p('Mind the gap.')),
        p('The end.')
      ),
    })
  ),
  scene(
    'the checks and the colors of code',
    async ({ click, capture }) => {
      await click(...row(/^Everything/));
      await capture();
    },
    library(
      { title: 'Notes', content: 'The river was high.' },
      {
        title: 'Everything',
        content: [
          p('The letter was written by the keeper.'),
          code('yaml', 'very: The letter was written by the keeper.'),
          code('js', 'const boats = 3; // It was very cold.'),
        ],
      }
    )
  ),
];
