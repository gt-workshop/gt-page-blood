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
const early = (name, play) => ({
  ...scene(name, play),
  lacks: /\/rest-/,
  without: '.stats-slot',
});

export const scenes = [
  early('a dialog', async (person) => {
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
  early('a dialog that nobody waits for', async (person) => {
    const { connect, press, capture } = person;
    await choose(person, 'Rename');
    await press('Escape');
    await capture('closed');
    await connect(true);
    await choose(person, 'Rename');
    await capture('opened again');
  }),
  early('the versions of a document', async ({ click, capture }) => {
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
  // Whatever changes the text, opens another document or gives the focus to a field is there from the start in both versions.
  {
    name: 'a document is duplicated, and gets a folder and a link',
    stored: { documents: few() },
    lacks: /\/rest-/,
    without: '.stats-slot',
    async play(person) {
      await choose(person, 'Duplicate');
      await person.capture('duplicated');
      await person.click('button', 'New folder');
      await person.type('Recipes');
      await person.press('Enter');
      await person.capture('a folder');
      await person.select('boats');
      await person.press('Mod+k');
      await person.type('example.com');
      await person.press('Enter');
      await person.capture('a link');
    },
  },
  {
    ...scene('a copy as MDX', async (person) => {
      await choose(person, 'Copy as MDX');
      await person.capture('it says so');
      await person.connect(true);
      await choose(person, 'Copy as MDX');
      await person.capture('the connection is back');
    }),
    isCutOff: true,
    differs:
      'The original only misses what writes MDX, and says that it can’t copy. The new version misses more, and says that a part of it didn’t load.',
  },
];
