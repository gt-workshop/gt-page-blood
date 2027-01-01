// Making a pull request from a workspace in the app, and what comes after it.
import { few } from '../documents.mjs';
import { AT, begin, LIMIT, refusal, remembered, repo } from '../app/github.mjs';

export const covers = [
  'workspace/GitHubPull.tsx',
  'workspace/GitHubPush.tsx',
  'workspace/GitHubFiles.tsx',
  'workspace/GitHubProject.tsx',
  'workspace/githubCommit.css',
  'library/githubTargets.ts',
  'apps/desktop/src/githubPull.ts',
  'apps/desktop/src/githubPush.ts',
];

const FILES = {
  'README.md': '# Manual\n\nBegin here.\n',
  'setup.md': '# Setup\n\nInstall the package.\n',
};
const OWN = 'ada/gt-page/0123456789ab';
const pulls = [
  { number: 19, title: 'An old idea', branch: 'x', state: 'closed' },
];
const manual = repo('ada/manual', FILES, { pulls });
/** The repository after a first push, and after the pull request. */
const pushed = repo('ada/manual', FILES, {
  pulls,
  branches: { [OWN]: { 'setup.md': '# Setup\n\nInstall it first.\n' } },
});
const published = {
  ...pushed,
  pulls: [...pulls, { number: 20, title: 'Setup', branch: OWN }],
};
const begun = (more) => {
  const project = remembered(manual, {
    branch: OWN,
    base: 'main',
    project: true,
    ...more,
  });
  return {
    documents: few(),
    settings: { 'github-ada': project, 'github-ada/projects': [project] },
  };
};
const scene = begin([manual], begun());
const afterPush = {
  stored: begun({ base: undefined }),
  github: { repos: [pushed] },
};
const afterPull = {
  stored: begun({ base: undefined, published: 20 }),
  github: { repos: [published] },
};

const aside = { in: ['complementary'] };
const make = ({ click }, options) =>
  click('button', 'Create pull request', { ...aside, ...options });
const publish = ({ click }, options) =>
  click('button', 'Push and create', options);
async function write(person, text = ' Now.') {
  const { click, clickText, type } = person;
  await click('treeitem', 'setup.md');
  await clickText('Install', { side: 'start' });
  await person.press('Mod+ArrowRight');
  await type(text);
}
const all = AT.in('ada/manual', '/pulls');
const refs = AT.in('ada/manual', '/git/refs');
/** Answers only what would make a pull request. */
const toMaking = (answer) => (question) =>
  question.method === 'POST' ? answer : undefined;

const REFUSED = {
  'I may not make any': refusal(403, 'Resource not accessible by integration'),
  'nothing can be reached': { down: true },
  'the account has asked too often': LIMIT,
  'GitHub has nothing to compare': refusal(422, 'Validation Failed'),
};

export const scenes = [
  scene('making one', async (person) => {
    const { capture, click, hold, release, type } = person;
    await write(person);
    await make(person);
    await capture('the dialog');
    await click('textbox', 'Description (optional)');
    await type('Short.');
    await click('checkbox', 'Create as draft');
    await capture('filled in');
    await hold(refs);
    await hold(all);
    await publish(person);
    await capture('pushing');
    await release(refs);
    await capture('creating');
    await release(all);
    await capture('made');
    await click('button', 'Done');
    await capture('closed');
  }),
  scene('making one with the keyboard', async (person) => {
    const { capture, press, walk, find } = person;
    await write(person);
    await make(person);
    await walk(8);
    await capture('through the dialog');
    await find('textbox', 'Pull request title').focus();
    await press('Enter');
    await capture('made');
    await press('Escape');
    await capture('closed');
  }),
  scene('from several files', async (person) => {
    const { capture, click, type, press, clickText } = person;
    await write(person);
    await click('treeitem', 'README.md');
    await clickText('Begin', { side: 'start' });
    await press('Mod+ArrowRight');
    await type(' Or there.');
    await make(person);
    await capture('the dialog');
    await publish(person);
    await capture('made');
  }),
  scene('without a title', async (person) => {
    const { capture, click, press, type } = person;
    await write(person);
    await make(person);
    await click('textbox', 'Pull request title');
    await press('Mod+a');
    await press('Backspace');
    await capture('empty');
    await type('  ');
    await capture('only spaces');
  }),
  scene('with a title of my own', async (person) => {
    const { capture, press, write: fill } = person;
    await write(person);
    await make(person);
    await fill('textbox', 'Pull request title', 'Clearer');
    await capture('the title');
    await press('Escape');
    await capture('the question');
    await person.click('button', 'Keep editing');
    await publish(person);
    await capture('made');
  }),
  scene('edits that were undone', async (person) => {
    await write(person, '!');
    await person.press('Backspace');
    await make(person);
    await person.capture();
  }),
  scene(
    'after an earlier push',
    async (person) => {
      const { capture, click } = person;
      await capture('the library');
      await make(person);
      await capture('the dialog');
      await click('button', 'Create pull request', { in: ['alertdialog'] });
      await capture('made');
    },
    afterPush
  ),
  scene(
    'after an earlier push, with more edits',
    async (person) => {
      await person.click('treeitem', 'README.md');
      await person.clickText('Begin here.', { side: 'end' });
      await person.type(' Now.');
      await make(person);
      await person.capture('the dialog');
      await publish(person);
      await person.capture('made');
    },
    afterPush
  ),
  scene(
    'one that somebody has made already',
    async (person) => {
      await make(person);
      person.github.repos[0].pulls.push({
        number: 21,
        title: 'Mine',
        branch: OWN,
        base: 'main',
        state: 'open',
      });
      await person.click('button', 'Create pull request', {
        in: ['alertdialog'],
      });
      await person.capture();
    },
    afterPush
  ),
  ...Object.entries(REFUSED).map(([name, answer]) =>
    scene(`refused after the push: ${name}`, async (person) => {
      const { capture, click } = person;
      await write(person);
      await make(person);
      person.answer(all, toMaking(answer));
      await publish(person);
      await capture('refused');
      person.answer(all);
      await click('button', 'Create pull request', { in: ['alertdialog'] });
      await capture('tried again');
    })
  ),
  scene('the push fails', async (person) => {
    await write(person);
    await make(person);
    person.answer(refs, refusal(403, 'Forbidden'));
    await publish(person);
    await person.capture('refused');
    person.answer(refs);
    await publish(person);
    await person.capture('tried again');
  }),
  scene('the repository has another main branch now', async (person) => {
    await write(person);
    await make(person);
    person.github.rename('ada/manual', { branch: 'trunk' });
    await publish(person);
    await person.capture();
  }),
  scene(
    'in a public repository',
    async (person) => {
      await write(person);
      await make(person);
      await person.capture();
    },
    {
      stored: begun({
        source: { name: 'ada/manual', branch: 'main', private: false },
      }),
      github: { repos: [{ ...manual, isPublic: true }] },
    }
  ),
  scene(
    'pushing to it later',
    async (person) => {
      const { capture, click } = person;
      await click('treeitem', 'README.md');
      await person.clickText('Begin here.', { side: 'end' });
      await person.type(' Now.');
      await capture('the library');
      await click('button', 'Review and push', aside);
      await capture('the review');
      await click('button', 'Push changes');
      await capture('pushed');
    },
    afterPull
  ),
  scene(
    'pushing to it once it’s closed',
    async (person) => {
      const { capture, click, github } = person;
      await click('treeitem', 'README.md');
      await person.clickText('Begin here.', { side: 'end' });
      await person.type(' Now.');
      await click('button', 'Review and push', aside);
      github.change('ada/manual', 20, { state: 'closed' });
      await click('button', 'Push changes');
      await capture('refused');
      await click('button', 'Cancel');
      await capture('the library');
    },
    afterPull
  ),
  scene(
    'looking at it on GitHub',
    async (person) => {
      await person.click('link', 'View pull request #20');
      await person.capture();
    },
    afterPull
  ),
  scene(
    'the dialog in the dark',
    async (person) => {
      await write(person);
      await make(person);
      await person.capture();
    },
    { theme: 'dark' }
  ),
  scene(
    'the dialog in a low window',
    async (person) => {
      await write(person);
      await make(person);
      await person.capture();
    },
    { size: [1280, 480] }
  ),
];
