// Text beside the document that somebody selects and copies: in dialogs, messages, earlier versions, comments and
// changes. Each capture after a copy has what is on the clipboard then.
import { begin as beginWithGitHub, repo } from '../app/github.mjs';
import {
  bullets,
  few,
  h,
  library,
  mdx,
  p,
  title,
  versions,
} from '../documents.mjs';
import {
  begin as beginWithGoogle,
  comment,
  file,
  line,
  run,
} from '../google.mjs';

export const covers = [
  'editor/Surfaces.tsx',
  'editor/surfaces.css',
  'editor/page.css',
  'workspace/host.css',
  'workspace/Dialog.tsx',
  'workspace/GoogleComments.tsx',
  'workspace/GitHubCommit.tsx',
];

const copy = ({ press }) => press('Mod+c');
/** Copies what is selected, and shows it with what is on the clipboard then. */
async function copied(person, moment) {
  await copy(person);
  await person.capture(moment);
}

const plans = {
  documents: library({
    title: 'Plans',
    content: [title('Plans'), p('Dig the beds in March.')],
  }),
  versions: versions(
    1,
    'Plans',
    [
      title('Plans'),
      h(2, 'Spring'),
      p('Dig the beds in March. Plant beans in June.'),
    ],
    [title('Plans'), h(2, 'Spring'), p('Dig the beds.')],
    [title('Plans'), h(2, 'Autumn'), p('Rake leaves.')]
  ),
};
const inVersions = { within: '.versions' };

const river = file(
  'river',
  'Rivers',
  [
    line('Rivers', { style: 'HEADING_1' }),
    line([
      'The river was ',
      run('high in March', {}, { comments: ['high'] }),
      '.',
    ]),
  ],
  {
    comments: [
      comment('high', 'Ada Park', 'How high was it?\nAnd for how long?', {
        quote: 'high in March',
        minutes: 3000,
        replies: [
          comment('high-1', 'Sam Lee', 'About two meters.', { minutes: 2900 }),
        ],
      }),
    ],
  }
);
const withComments = beginWithGoogle([river], { documents: few() });
const inComments = { within: '.google-comments' };

const SETUP = '# Setup\n\nInstall  the package.\n\n* One\n* Two\n';
const manual = repo('ada/manual', { 'docs/setup.md': SETUP });
/** A file of the repository in which a line has been changed, and one is new. */
const setup = library({
  title: 'setup',
  importFormat: 'md',
  githubUrl: 'https://github.com/ada/manual/blob/main/docs/setup.md',
  githubSource: SETUP,
  githubAccess: 'private',
  content: mdx(
    h(1, 'Setup'),
    p('Install  the package. Now.'),
    bullets('One', 'Two', 'Three')
  ),
});
const withReview = beginWithGitHub([manual], { documents: setup });
const inChanges = { within: '.github-diff' };

export const scenes = [
  {
    name: 'the question of a dialog',
    stored: { documents: few() },
    async play(person) {
      const { click, clickText, press, select } = person;
      await click('button', /^Letter to Ada/, { in: ['banner'] });
      await click('button', 'Delete', { in: ['banner'] });
      const inDialog = { within: 'dialog' };
      await select('Delete', 'undo', inDialog);
      await copied(person, 'from its title into its text');
      await clickText('Delete', { ...inDialog, times: 3 });
      await copied(person, 'its title, with three clicks');
      await press('Mod+a');
      await copied(person, 'everything');
      await press('Escape');
      await person.capture('closed');
    },
  },
  {
    name: 'earlier versions',
    stored: plans,
    async play(person) {
      const { click, clickText, press, select } = person;
      await click('button', 'Version history');
      await select('Plant beans', 'Rake', inVersions);
      await copied(person, 'from one to another');
      await clickText('beans', { ...inVersions, times: 2 });
      await copied(person, 'a word');
      await clickText('beans', { ...inVersions, times: 3 });
      await copied(person, 'all that one says');
      await clickText('Rake', { ...inVersions, holding: ['Shift'] });
      await copied(person, 'as far as a click with Shift');
      await press('Mod+a');
      await copied(person, 'everything');
      await clickText('Dig', inVersions);
      await person.capture('nothing any more');
    },
  },
  {
    name: 'earlier versions in the dark',
    theme: 'dark',
    stored: plans,
    async play(person) {
      await person.click('button', 'Version history');
      await person.select('Plant beans', 'Rake', inVersions);
      await copied(person, 'from one to another');
    },
  },
  withComments('comments', async (person) => {
    const { click, clickText, select } = person;
    await click('button', 'Comments', { in: ['banner'] });
    await select('high was it', 'two meters', inComments);
    await copied(person, 'from a question into its answer');
    await clickText('long', { ...inComments, times: 2 });
    await copied(person, 'a word');
    await clickText('long', { ...inComments, times: 3 });
    await copied(person, 'a line');
    await select('How high', 'was', inComments);
    await copied(person, 'a part of a line');
  }),
  withReview('changes to a file', async (person) => {
    const { click, clickText, select } = person;
    await person.press('Escape');
    await click('button', /^setup/, { in: ['banner'] });
    await click('button', 'Review and commit');
    await select('package', 'One', inChanges);
    await copied(person, 'from line to line');
    await clickText('Three', { ...inChanges, times: 2 });
    await copied(person, 'a word');
    await clickText('Three', { ...inChanges, times: 3 });
    await copied(person, 'a line');
    await select('Install', 'package', inChanges);
    await copied(person, 'several spaces');
    await click('button', 'Commit changes');
    await person.press('Mod+a');
    await copied(person, 'the answer, with a link');
  }),
  {
    name: 'a message',
    stored: { documents: few() },
    async play(person) {
      await person.click('button', /^Letter to Ada/, { in: ['banner'] });
      await person.click('button', 'Copy as MDX');
      // It goes away by itself.
      const atOnce = { time: 0 };
      await person.select('MDX', 'copied', { within: '.warning', ...atOnce });
      await person.press('Mod+c', atOnce);
      await person.capture();
    },
  },
];
