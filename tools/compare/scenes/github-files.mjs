// Files of a repository in the app: opening, creating, copying, refreshing, and going back to another target.
import { few, library } from '../documents.mjs';
import { AT, begin, LIMIT, refusal, remembered, repo } from '../app/github.mjs';

export const covers = [
  'workspace/GitHubOpen.tsx',
  'workspace/GitHubFiles.tsx',
  'workspace/GitHubTarget.tsx',
  'workspace/Workspace.tsx',
  'library/githubAccount.ts',
  'library/githubIntegration.ts',
  'library/githubTargets.ts',
  'apps/desktop/src/github.ts',
  'apps/desktop/src/githubTree.ts',
];

const FILES = {
  'README.md':
    '# Manual\n\nBegin with the [setup](docs/setup.md) or [something else](docs/nothing.md).\n',
  'docs/setup.md': '# Setup\n\nInstall the package.\n\n- One\n- Two\n',
  'docs/start.mdx':
    '# Start\n\nChoose a client.\n\n<Callout type="tip">Take your time.</Callout>\n',
  'src/index.ts': 'export {};\n',
};
const manual = repo('ada/manual', FILES, {
  branches: {
    'review/topic': { 'docs/setup.md': '# Setup\n\nInstall it first.\n' },
  },
  pulls: [{ number: 17, title: 'Update the setup', branch: 'review/topic' }],
});
const stored = {
  documents: few(),
  settings: { 'github-ada': remembered(manual) },
};
const scene = begin([manual], stored);
/** The same with a pull request instead of the usual branch. */
const withPull = {
  stored: {
    ...stored,
    settings: {
      'github-ada': remembered(manual, {
        branch: 'review/topic',
        pull: { repo: 'ada/manual', number: 17, title: 'Update the setup' },
      }),
    },
  },
};
/** The same with something else in the repository. */
const withFiles = (files, more) => ({
  github: { repos: [repo('ada/manual', files, more)] },
});

async function open({ click }, path = 'docs/setup.md') {
  await click('radio', path);
  await click('button', 'Open file');
}
async function write(person, text = ' Now.') {
  await person.clickText('Install the package.', { side: 'end' });
  await person.type(text);
}
/** The name of the document that is open, which opens its menu. */
const menu = ({ click }, name) => click('button', name, { in: ['banner'] });
/** Opens the list of files again, from the library. */
async function files({ click }) {
  await click('button', 'GitHub Settings');
  await click('button', 'Open from GitHub');
}
/** Turns to another branch of the repository. */
async function turnTo({ click, paste }, branch) {
  await click('button', 'GitHub Settings');
  await click('button', 'Repository settings');
  await click('textbox', 'Branch name', { times: 3 });
  await paste(branch);
  await click('button', 'Save settings');
}
async function create({ click, paste }, path) {
  await click('button', 'New GitHub file');
  await click('textbox', 'File path');
  await paste(path);
  await click('button', 'Create file');
}
const content = AT.in('ada/manual', '/contents/');

/** Files that can't be opened. */
const BROKEN = {
  'is too large': 'word '.repeat(220_000),
  'isn’t text': Buffer.from([0x23, 0x20, 0x41, 0, 1, 2]),
  'has other letters than UTF-8': Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a]),
  'is empty': '',
};
const FAILURES = {
  'nothing can be reached': { down: true },
  'the account has asked too often': LIMIT,
  'access is denied': refusal(403, 'Forbidden'),
};
/** Names for a new file. */
const PATHS = {
  'without a folder': 'ideas.md',
  'in a new folder': 'notes/2026/ideas.mdx',
  'without an ending': 'notes/ideas',
  'with another ending': 'notes/ideas.pdf',
  'outside of the repository': '../ideas.md',
  'that begins with a slash': '/ideas.md',
  'that is there already': 'docs/setup.md',
};

export const scenes = [
  scene('the files of a branch', async (person) => {
    const { click, capture, hold, release } = person;
    const tree = AT.in('ada/manual', '/git/trees/');
    await capture('the files');
    await person.press('Escape');
    await hold(tree);
    await files(person);
    await capture('loading');
    await release(tree);
    await capture('loaded');
    await click('button', 'Cancel');
    await capture('closed');
  }),
  scene('opening a file', async (person) => {
    const { click, capture, hold, release } = person;
    await click('radio', 'docs/setup.md');
    await hold(content);
    await click('button', 'Open file');
    await capture('opening');
    await release(content);
    await capture('opened');
    await menu(person, /^setup/);
    await capture('its menu');
  }),
  scene('opening a file with the keyboard', async (person) => {
    await person.press('ArrowDown', { times: 2 });
    await person.press('Enter');
    await person.capture();
  }),
  scene('opening a file with components', async (person) => {
    await open(person, 'docs/start.mdx');
    await person.capture();
  }),
  ...Object.entries(BROKEN).map(([name, bytes]) =>
    scene(
      `a file that ${name}`,
      async (person) => {
        await open(person, 'strange.md');
        await person.capture();
      },
      withFiles({ 'strange.md': bytes })
    )
  ),
  ...Object.entries(FAILURES).map(([name, answer]) =>
    scene(`a file can’t be opened: ${name}`, async (person) => {
      person.answer(content, answer);
      await open(person);
      await person.capture('an error');
      person.answer(content);
      await person.click('button', 'Open file');
      await person.capture('tried again');
    })
  ),
  scene('the files don’t come', async (person) => {
    const { click, capture } = person;
    const tree = AT.in('ada/manual', '/git/trees/');
    await person.press('Escape');
    person.answer(tree, { down: true });
    await files(person);
    await capture('an error');
    person.answer(tree);
    await click('button', 'Try again');
    await capture('tried again');
  }),
  scene('a file that was deleted meanwhile', async (person) => {
    person.github.push('ada/manual', 'main', { 'docs/setup.md': null });
    await open(person);
    await person.capture();
  }),
  scene(
    'a branch without Markdown files',
    async (person) => {
      await person.capture();
    },
    withFiles({ 'main.c': 'int main() {}\n' })
  ),
  scene(
    'a branch with many files',
    async (person) => {
      const { click, capture, type, press } = person;
      await capture('the first ones');
      await click('searchbox', 'Search');
      await type('chapter 17');
      await capture('found');
      await press('Enter');
      await capture('opened');
    },
    withFiles(
      Object.fromEntries(
        Array.from({ length: 300 }, (_, i) => [
          `book/chapter-${i + 1}.md`,
          `# Chapter ${i + 1}\n`,
        ])
      )
    )
  ),
  scene(
    'a repository that is too large for one list',
    async (person) => {
      await person.capture('the files');
      await open(person);
      await person.capture('opened');
    },
    withFiles({ ...FILES, 'docs/more/deep.md': '# Deep\n' }, { isLarge: true })
  ),
  scene('a file that is open already', async (person) => {
    const { capture, click } = person;
    await open(person);
    await write(person);
    await click('button', /^Letter to Ada/, { in: ['complementary'] });
    await files(person);
    await open(person);
    await capture('with my edits');
  }),
  scene('a file that is open already has changed on GitHub', async (person) => {
    const { capture, click, github } = person;
    await open(person);
    await click('button', /^Letter to Ada/, { in: ['complementary'] });
    github.push('ada/manual', 'main', {
      'docs/setup.md': '# Setup\n\nBuy the package.\n',
    });
    await files(person);
    await open(person);
    await capture('the latest version');
  }),
  scene(
    'the files of a pull request',
    async (person) => {
      await person.capture('the files');
      await open(person);
      await person.capture('opened');
      await menu(person, /^setup/);
      await person.capture('its menu');
    },
    withPull
  ),
  scene(
    'a file of a pull request beside another branch',
    async (person) => {
      const { click, capture, press } = person;
      await open(person);
      await click('button', 'GitHub Settings');
      await click('button', 'Repository settings');
      await click('radio', 'Existing branch');
      await click('textbox', 'Branch name', { times: 3 });
      await person.paste('main');
      await click('button', 'Save settings');
      await press('Escape');
      await menu(person, /^setup/);
      await click('button', 'Switch GitHub target');
      await capture('the question');
      await click('button', 'Use this target');
      await capture('the pull request again');
    },
    withPull
  ),
  scene('a link to another page of the repository', async (person) => {
    const { capture } = person;
    await open(person, 'README.md');
    await person.clickText('setup', { holding: ['Mod'] });
    await capture('opened');
    await menu(person, /^setup/);
    await capture('its menu');
  }),
  scene('a link to a page that isn’t there', async (person) => {
    await open(person, 'README.md');
    await person.clickText('something else', { holding: ['Mod'] });
    await person.capture();
  }),
  scene('a new file', async (person) => {
    const { click, capture, hold, release, type } = person;
    await click('button', 'New GitHub file');
    await capture('the field');
    await click('textbox', 'File path');
    await type('notes/ideas.md');
    await hold(content);
    await click('button', 'Create file');
    await capture('checking');
    await release(content);
    await capture('created');
  }),
  ...Object.entries(PATHS).map(([name, path]) =>
    scene(`a new file ${name}`, async (person) => {
      await create(person, path);
      await person.capture();
    })
  ),
  scene('a new file that was made here before', async (person) => {
    await create(person, 'notes/ideas.md');
    await person.click('button', 'GitHub Settings');
    await create(person, 'notes/ideas.md');
    await person.capture('an error');
    await person.type('x');
    await person.capture('the error is gone');
  }),
  scene('a new file can’t be checked', async (person) => {
    person.answer(content, { down: true });
    await create(person, 'notes/ideas.md');
    await person.capture();
  }),
  scene('a copy of a document of mine', async (person) => {
    const { click, capture, press } = person;
    await press('Escape');
    await menu(person, /^Letter to Ada/);
    await capture('the menu');
    await click('button', 'Save a copy to GitHub');
    await capture('the name');
    await click('button', 'Create file');
    await capture('the copy');
  }),
  scene(
    'a copy of a document with a slash in its name',
    async (person) => {
      await person.press('Escape');
      await menu(person, /^This\/That/);
      await person.click('button', 'Save a copy to GitHub');
      await person.capture();
    },
    {
      stored: {
        ...stored,
        documents: library({
          title: 'This/That',
          content: 'Two things.',
          importFormat: 'mdx',
        }),
      },
    }
  ),
  scene('refreshing a file', async (person) => {
    const { click, capture, hold, release, github } = person;
    await open(person);
    await write(person);
    github.push('ada/manual', 'main', {
      'docs/setup.md': '# Setup\n\nBuy the package.\n',
    });
    await menu(person, /^setup/);
    await click('button', 'Refresh from GitHub');
    await capture('the question');
    await hold(content);
    await click('button', 'Keep copy and refresh');
    await capture('refreshing');
    await release(content);
    await capture('refreshed');
    await click('button', /^setup \(copy\)/, { in: ['complementary'] });
    await capture('the copy');
  }),
  scene('refreshing fails', async (person) => {
    const { click, capture } = person;
    await open(person);
    await menu(person, /^setup/);
    await click('button', 'Refresh from GitHub');
    person.answer(content, { down: true });
    await click('button', 'Keep copy and refresh');
    await capture('an error');
    person.answer(content);
    await click('button', 'Keep copy and refresh');
    await capture('tried again');
  }),
  scene('a file of another branch', async (person) => {
    const { click, capture, press } = person;
    await open(person);
    await write(person);
    await turnTo(person, 'review/topic');
    await press('Escape');
    await capture('inactive');
    await menu(person, /^setup/);
    await capture('its menu');
    await click('button', 'Switch GitHub target');
    await capture('the question');
    await click('button', 'Use this target');
    await capture('active again');
  }),
  scene('the other branch is gone', async (person) => {
    const { click, capture, press, github } = person;
    await press('Escape');
    await turnTo(person, 'review/topic');
    await open(person);
    await turnTo(person, 'main');
    await press('Escape');
    github.repos[0].git.branches.delete('review/topic');
    await menu(person, /^setup/);
    await click('button', 'Switch GitHub target');
    await click('button', 'Use this target');
    await capture();
  }),
  scene('a file of another account', async (person) => {
    const { click, capture, github, wait } = person;
    await open(person);
    await click('button', 'GitHub Settings');
    await click('button', 'Disconnect GitHub');
    await capture('signed out');
    await menu(person, /^setup/);
    await capture('its menu');
    github.login = 'bo';
    await click('button', 'Connect GitHub', { in: ['banner'] });
    github.allow();
    await wait(5000);
    await capture('signed in as somebody else');
    await click('button', 'Use this target');
    await capture('refused');
  }),
  scene('back to a file after signing in again', async (person) => {
    const { click, capture, github, wait } = person;
    await open(person);
    await click('button', 'GitHub Settings');
    await click('button', 'Disconnect GitHub');
    await menu(person, /^setup/);
    await click('button', 'Connect GitHub', { in: ['banner'] });
    github.allow();
    await wait(5000);
    await capture();
  }),
  scene('deleting a file here', async (person) => {
    const { click, capture } = person;
    await open(person);
    await menu(person, /^setup/);
    await click('button', 'Delete');
    await capture('the question');
    await click('button', 'Delete', { in: ['alertdialog'] });
    await capture('deleted');
  }),
  scene('renaming a file here', async (person) => {
    const { click, capture, press, type } = person;
    await open(person);
    await menu(person, /^setup/);
    await click('button', 'Rename');
    await capture('the field');
    await type('Getting ready');
    await press('Enter');
    await capture('renamed');
  }),
  scene('duplicating a file', async (person) => {
    await open(person);
    await menu(person, /^setup/);
    await person.click('button', 'Duplicate');
    await person.capture('the copy');
    await menu(person, /^setup \(copy\)/);
    await person.capture('its menu');
  }),
];
