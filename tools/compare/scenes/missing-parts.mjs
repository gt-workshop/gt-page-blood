// The connection is lost right after the first screen, so the parts of the program that load later can’t be loaded.
// ./components.mjs has the same for the controls of a component, and ./source-editor.mjs for the editor of its source.
import { few } from '../documents.mjs';

export const covers = [
  'workspace/loadView.tsx',
  'workspace/Workspace.tsx',
  'library/documents.ts',
  'editor/clipboard.ts',
];

const menu = { in: ['banner'] };
/** Chooses something in the menu of the open file. */
async function choose({ click }, name) {
  await click('button', /^Letter to Ada/, menu);
  await click('button', name, menu);
}

/** `play` begins without a connection. What the first screen needs is there. */
const scene = (name, play) => ({
  name,
  differs:
    'The new version loads everything else in one piece right behind its first screen, and has one message for when that fails.',
  stored: { documents: few() },
  isCutOff: true,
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
    await paste('\n## Boats\n\n- One is **red**.\n');
    await capture();
  }),
  ...['Copy as MDX', 'Download MDX', 'Download Markdown'].map((kind) =>
    scene(`a document to take along: ${kind}`, async (person) => {
      await choose(person, kind);
      await person.capture();
    })
  ),
];
