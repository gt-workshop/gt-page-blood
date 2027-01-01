// A whole repository as a workspace in the library of the app: its tree of files, search, and starting over.
import { few } from '../documents.mjs';
import { AT, begin, LIMIT, refusal, remembered, repo } from '../app/github.mjs';

export const covers = [
  'workspace/GitHubProject.tsx',
  'workspace/GitHubTree.tsx',
  'workspace/GitHubDialogs.tsx',
  'workspace/githubProject.css',
  'workspace/githubTree.css',
  'library/githubProject.ts',
  'library/githubPaths.ts',
  'library/githubWorkspace.ts',
  'apps/desktop/src/githubTree.ts',
];

const FILES = {
  'README.md': '# Manual\n\nBegin with the [setup](docs/setup.md).\n',
  'changes.markdown': '# Changes\n\nNone so far.\n',
  'docs/setup.md': '# Setup\n\nInstall the package.\n',
  'docs/guide/start.mdx': '# Start\n\nChoose a client.\n',
  'docs/guide/part-2.md': '# Part 2\n\nWait.\n',
  'docs/guide/part-10.md': '# Part 10\n\nWait longer.\n',
  'src/index.ts': 'export {};\n',
  'zebra/notes.md': '# Zebras\n\nThey have stripes.\n',
};
const manual = repo('ada/manual', FILES);
const site = repo(
  'rivers/site',
  { 'index.md': '# Rivers\n\nThe river was high.\n' },
  { isPublic: true, branch: 'trunk' }
);
const OWN = 'ada/gt-page/0123456789ab';
const project = (more) =>
  remembered(manual, { branch: OWN, base: 'main', project: true, ...more });
const begun = (more) => ({
  documents: few(),
  settings: {
    'github-ada': project(more),
    'github-ada/projects': [project(more)],
  },
});
/** Scenes that begin in the workspace. */
const scene = begin([manual, site], begun());
/** Scenes that begin with the list of repositories. */
const fresh = begin([manual, site], { documents: few() });
const tree = AT.in('ada/manual', '/git/trees/');
const content = AT.in('ada/manual', '/contents/');

const row = ({ click }, name, options) => click('treeitem', name, options);
/** Opens folders on the way to a file, and the file. */
async function open(person, ...names) {
  for (const name of names) await row(person, name);
}
const SETUP = ['docs', 'setup.md'];
async function write(person, text = ' Now.') {
  await person.clickText('Install the package.', { side: 'end' });
  await person.type(text);
}
async function importing({ click }, name = /^ada\/manual/) {
  await click('button', 'Import repository');
  await click('radio', name);
  await click('button', 'Import repository');
}
const many = Object.fromEntries(
  Array.from({ length: 2000 }, (_, i) => [
    `translations/en/chapter-${i + 1}.md`,
    `# Chapter ${i + 1}\n`,
  ])
);
const FAILURES = {
  'nothing can be reached': { down: true },
  'the account has asked too often': LIMIT,
  'the repository is gone': refusal(404, 'Not Found'),
};

export const scenes = [
  fresh('importing a repository', async (person) => {
    const { click, capture, hold, release } = person;
    await click('button', 'Import repository');
    await capture('the list');
    await click('radio', /^ada\/manual/);
    await hold(tree);
    await click('button', 'Import repository');
    await capture('loading');
    await release(tree);
    await capture('its files');
  }),
  fresh('importing a repository by its address', async (person) => {
    const { click, capture, paste } = person;
    await click('button', 'Import repository');
    await click('button', 'Enter repository or PR URL');
    await click('textbox', 'Repository or pull request');
    await paste('https://github.com/rivers/site');
    await click('button', 'Continue');
    await capture();
  }),
  fresh('importing from the settings of GitHub', async (person) => {
    const { click, press, capture } = person;
    await press('Escape');
    await click('button', 'GitHub Settings');
    await importing(person);
    await capture();
  }),
  ...Object.entries(FAILURES).map(([name, answer]) =>
    fresh(`its files don’t come: ${name}`, async (person) => {
      person.answer(tree, answer);
      await importing(person);
      await person.capture('an error');
      person.answer(tree);
      await person.click('button', 'Refresh file list');
      await person.capture('tried again');
    })
  ),
  scene('opening files', async (person) => {
    const { capture, hold, release } = person;
    await capture('closed folders');
    await row(person, 'docs');
    await capture('an open folder');
    await hold(content);
    await row(person, 'setup.md');
    await capture('loading');
    await release(content);
    await capture('opened');
    await open(person, 'guide', 'part-2.md');
    await capture('another one');
    await row(person, 'docs');
    await capture('the folder is closed again');
  }),
  scene('a file can’t be opened', async (person) => {
    person.answer(content, { down: true });
    await open(person, ...SETUP);
    await person.capture('an error');
    person.answer(content);
    await row(person, 'setup.md');
    await person.capture('tried again');
  }),
  scene('opening another file before the first one comes', async (person) => {
    const { capture, hold, release } = person;
    await row(person, 'docs');
    await hold(content);
    await row(person, 'setup.md');
    await row(person, 'README.md');
    await capture('loading');
    await release(content);
    await capture('the second one');
  }),
  scene('edited files', async (person) => {
    const { capture, click } = person;
    await open(person, ...SETUP);
    await write(person);
    await capture('one change');
    await open(person, 'README.md');
    await capture('another file');
    await row(person, /^docs/);
    await capture('in a closed folder');
    await click('button', 'Back to Library');
    await capture('the library');
  }),
  scene('the tree with the keyboard', async (person) => {
    const { capture, press, find } = person;
    await find('treeitem', 'docs').focus();
    await press('ArrowRight');
    await capture('an open folder');
    await press('ArrowRight');
    await press('ArrowDown');
    await capture('further down');
    await press('ArrowLeft');
    await capture('back to the folder');
    await press('ArrowLeft');
    await press('End');
    await capture('the last one');
    await press('ArrowDown');
    await press('Enter');
    await capture('opened');
    await press('Home');
    await press('ArrowUp');
    await capture('the first one');
  }),
  scene('searching for files', async (person) => {
    const { capture, click, press, type } = person;
    await click('searchbox', 'Search files');
    await type('guide');
    await capture('found');
    await type(' 2');
    await capture('two words');
    await press('Enter');
    await capture('opened');
    await press('Escape');
    await capture('the tree again');
  }),
  scene('searching for a file that isn’t there', async (person) => {
    await person.click('searchbox', 'Search files');
    await person.type('tiger');
    await person.capture();
  }),
  scene('from the search into what was found', async (person) => {
    const { capture, click, press, type } = person;
    await click('searchbox', 'Search files');
    await type('part');
    await press('ArrowDown');
    await press('ArrowDown');
    await capture('the second one');
    await press('Escape');
    await capture('back in the field');
  }),
  scene(
    'a repository with many files',
    async (person) => {
      const { capture, click, press, scroll, type } = person;
      await open(person, 'translations', 'en');
      await capture('the first ones');
      await scroll(['tree', 'Repository files'], 20_000);
      await capture('further down');
      await click('searchbox', 'Search files');
      await type('99');
      await capture('found');
      await press('ArrowDown');
      await press('End');
      await capture('the last one');
      await press('Enter');
      await capture('opened');
    },
    { github: { repos: [repo('ada/manual', { ...FILES, ...many })] } }
  ),
  scene(
    'a repository that is too large for one list',
    async (person) => {
      await open(person, 'docs', 'guide');
      await person.capture();
    },
    { github: { repos: [repo('ada/manual', FILES, { isLarge: true })] } }
  ),
  scene(
    'a repository without Markdown files',
    async (person) => {
      await person.capture();
    },
    { github: { repos: [repo('ada/manual', { 'main.c': 'int a;\n' })] } }
  ),
  scene('the list of files is read again', async (person) => {
    const { capture, click, github, hold, release } = person;
    github.push('ada/manual', 'main', {
      'docs/new.md': '# New\n',
      'zebra/notes.md': null,
    });
    await hold(tree);
    await click('button', 'Refresh file list');
    await capture('loading');
    await release(tree);
    await capture('the new list');
  }),
  scene('the list of files can’t be read again', async (person) => {
    person.answer(tree, { down: true });
    await person.click('button', 'Refresh file list');
    await person.capture();
  }),
  scene('a new file', async (person) => {
    const { capture, click, paste } = person;
    await click('button', 'New GitHub file');
    await click('textbox', 'File path');
    await paste('ideas/one.md');
    await click('button', 'Create file');
    await capture();
  }),
  scene('a copy of a document of mine', async (person) => {
    const { capture, click } = person;
    await click('button', /^Letter to Ada/, { in: ['banner'] });
    await click('button', 'Save a copy to GitHub');
    await click('button', 'Create file');
    await capture();
  }),
  scene('following a link to another file', async (person) => {
    await open(person, 'README.md');
    await person.clickText('setup', { holding: ['Mod'] });
    await person.capture();
  }),
  scene('back to the library and into the workspace again', async (person) => {
    const { capture, click } = person;
    await click('button', 'Back to Library');
    await capture('the library');
    await click('button', 'GitHub Settings');
    await capture('the settings of GitHub');
    await click('button', 'Open workspace');
    await capture('the workspace');
  }),
  scene('another repository, and back', async (person) => {
    const { capture, click } = person;
    await open(person, ...SETUP);
    await click('button', 'Switch repository');
    await capture('the list');
    await click('radio', /^rivers\/site/);
    await click('button', 'Import repository');
    await capture('the other one');
    await click('button', 'Switch repository');
    await click('radio', /^ada\/manual/);
    await capture('both are there');
    await click('button', 'Import repository');
    await capture('the first one');
  }),
  scene('a file of the workspace opened from the library', async (person) => {
    const { capture, click } = person;
    await open(person, 'docs', 'guide', 'start.mdx');
    await click('button', 'Back to Library');
    await click('button', /^Letter to Ada/, { in: ['complementary'] });
    await click('button', 'GitHub Settings');
    await click('button', 'Open workspace');
    await capture('nothing is chosen');
    await click('button', 'Back to Library');
    await click('button', /^start/, { in: ['complementary'] });
    await click('button', 'GitHub Settings');
    await click('button', 'Open workspace');
    await capture('the file is chosen');
  }),
  scene('pushing from the workspace', async (person) => {
    const { capture, click } = person;
    await open(person, ...SETUP);
    await write(person);
    await click('button', 'Review and push', { in: ['complementary'] });
    await capture('the review');
    await click('button', 'Push changes');
    await click('button', 'Done');
    await capture('pushed');
  }),
  scene('the settings of the repository', async (person) => {
    const { capture, click } = person;
    await click('button', 'Back to Library');
    await click('button', 'GitHub Settings');
    await click('button', 'Repository settings');
    await capture();
  }),
  scene('disconnecting and signing in again', async (person) => {
    const { capture, click, github, wait } = person;
    await click('button', 'Back to Library');
    await click('button', 'GitHub Settings');
    await click('button', 'Disconnect GitHub');
    await capture('disconnected');
    await click('button', 'Connect GitHub');
    github.allow();
    await wait(5000);
    await capture('the workspace');
  }),
  scene(
    'a workspace after its pull request',
    async (person) => {
      const { capture, click, hover } = person;
      await capture('published');
      await hover('button', 'New workspace');
      await click('button', 'New workspace');
      await capture('a new branch');
    },
    {
      stored: begun({ base: undefined, published: 20 }),
      github: {
        repos: [
          repo('ada/manual', FILES, {
            branches: { [OWN]: { 'docs/setup.md': '# Setup\n\nDone.\n' } },
            pulls: [{ number: 20, title: 'Setup', branch: OWN }],
          }),
        ],
      },
    }
  ),
  scene(
    'the workspace in a narrow library',
    async (person) => {
      await open(person, ...SETUP);
      await person.capture();
    },
    {
      stored: {
        ...begun(),
        settings: { ...begun().settings, 'library-width': 200 },
      },
    }
  ),
  scene(
    'the workspace in the dark',
    async (person) => {
      await open(person, ...SETUP);
      await write(person);
      await person.capture();
    },
    { theme: 'dark' }
  ),
  scene(
    'the workspace in a low window',
    async (person) => {
      await open(person, 'docs', 'guide');
      await person.capture('its start');
      await person.scroll(['treeitem', 'docs'], 400);
      await person.capture('further down');
    },
    { size: [1280, 480] }
  ),
];
