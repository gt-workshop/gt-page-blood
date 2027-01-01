// The connection is lost, so the parts of the program that load later can’t be loaded. ./components.mjs has the same for
// the controls of a component, and ./source-editor.mjs for the editor of its source.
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

/** `play` begins without a connection. What loads by itself after the first screen is there. */
const scene = (name, play) => ({
  name,
  native: { needs: 'parts that load later' },
  stored: { documents: few() },
  async play(person) {
    await person.connect(false);
    await play(person);
  },
});

/**
 * Nobody has a dialog yet. The original loads one when someone asks for it. The new version loads them right after its
 * first screen with everything else that this can do without, so here it has lost the connection before that. The grade
 * belongs to the same part, and isn't there either until the connection is back.
 */
const dialog = (name, play) => ({
  ...scene(name, play),
  lacks: /\/rest-/,
  without: '.stats-slot',
});

export const scenes = [
  dialog('a dialog', async (person) => {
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
  dialog('a dialog that nobody waits for', async (person) => {
    const { connect, press, capture } = person;
    await choose(person, 'Rename');
    await press('Escape');
    await capture('closed');
    await connect(true);
    await choose(person, 'Rename');
    await capture('opened again');
  }),
  dialog('the versions of a document', async ({ click, capture }) => {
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
  {
    ...scene('a command of the menu', async (person) => {
      const { connect, capture } = person;
      await choose(person, 'Duplicate');
      await capture('it says so');
      await connect(true);
      await choose(person, 'Duplicate');
      await capture('the connection is back');
    }),
    isCutOff: true,
    differs:
      'The original has every command from the start. In the new version most of them come right after the first screen.',
  },
];
