// Choosing a repository of GitHub in the app, and the settings that say where the edits go and how often.
import { few } from '../documents.mjs';
import { AT, begin, LIMIT, refusal, repo } from '../app/github.mjs';

export const covers = [
  'workspace/GitHubOpen.tsx',
  'workspace/GitHubSettings.tsx',
  'workspace/GitHubTarget.tsx',
  'workspace/GitHubDialogs.tsx',
  'library/githubTargets.ts',
  'library/githubWorkspace.ts',
  'editor/Surfaces.tsx',
  'apps/desktop/src/github.ts',
];

const stored = { documents: few() };
const manual = repo(
  'ada/manual',
  {
    'README.md': '# Manual\n\nBegin here.\n',
    'docs/setup.md': '# Setup\n\nInstall the package.\n',
    'docs/start.mdx': '# Start\n\nChoose a client.\n\n<Example />\n',
    'src/index.ts': 'export {};\n',
  },
  {
    branches: {
      'review/topic': { 'docs/setup.md': '# Setup\n\nInstall it first.\n' },
      'no-words': { 'src/index.ts': 'export const a = 1;\n' },
    },
    pulls: [
      { number: 17, title: 'Update the setup', branch: 'review/topic' },
      { number: 18, title: 'Only code', branch: 'no-words' },
      {
        number: 19,
        title: 'An old idea',
        branch: 'review/topic',
        state: 'closed',
      },
    ],
  }
);
const site = repo(
  'rivers/site',
  { 'index.md': '# Rivers\n\nThe river was high.\n' },
  { isPublic: true, branch: 'trunk' }
);
const code = repo('ada/code', { 'main.c': 'int main() {}\n' });
const scene = begin([manual, site, code], stored);
const ROW = {
  manual: /^ada\/manual/,
  site: /^rivers\/site/,
  code: /^ada\/code/,
};

const many = (count, name) =>
  Array.from({ length: count }, (_, i) => name(i + 1));
const crowd = many(120, (number) =>
  repo(`ada/project-${number}`, { 'README.md': `# Project ${number}\n` })
);

/** From the list of repositories to the settings of one. */
async function choose({ click }, row = ROW.manual) {
  await click('radio', row);
  await click('button', 'Choose repository');
}
const save = ({ click }, options) => click('button', 'Save settings', options);
/** From there on to the list of its files. */
async function settle(person, row) {
  await choose(person, row);
  await save(person);
}
/** Opens the settings of the repository again, from the library. */
async function settingsAgain({ click, press }) {
  await press('Escape');
  await click('button', 'GitHub Settings');
  await click('button', 'Repository settings');
}
/** Writes something into the field that the lookup has. */
async function look(person, address) {
  const { click, paste, press } = person;
  await click('button', 'Enter repository or PR URL');
  await click('textbox', 'Repository or pull request');
  await paste(address);
  await press('Enter');
}
const pull = async (person, value) => {
  const { click, paste } = person;
  await click('radio', 'Pull request');
  await click('textbox', 'Pull request URL or number');
  await paste(value);
  await save(person);
};
const FAILURES = {
  'nothing can be reached': { down: true },
  'the account has asked too often': LIMIT,
  'the sign-in isn’t valid any more': refusal(401, 'Bad credentials'),
  'GitHub is out of order': refusal(502, 'Bad gateway'),
};

/** What people may enter instead of a repository. */
const ADDRESSES = {
  'a repository by its name': 'rivers/site',
  'a repository by its address': 'https://github.com/rivers/site?tab=readme',
  'a repository in other letters': 'ADA/Manual',
  'a pull request by its address': 'https://github.com/ada/manual/pull/17',
  'the files of a pull request':
    'https://github.com/ada/manual/pull/17/files#diff-1',
  'a pull request that is closed': 'https://github.com/ada/manual/pull/19',
  'a pull request that isn’t there': 'https://github.com/ada/manual/pull/404',
  'a repository that isn’t there': 'ada/nothing',
  'only a name': 'manual',
  'an address of another website': 'https://example.com/ada/manual',
  'a pull request without the whole address': 'ada/manual/pull/17',
};
/** What people may enter as a pull request of one repository. */
const PULLS = {
  'by its number': '17',
  'by its number with a sign': '#17',
  'by its address': 'https://github.com/ada/manual/pull/17/files',
  'of another repository': 'https://github.com/rivers/site/pull/17',
  'that is closed': '19',
  'without a number': 'the first one',
  zero: '0',
  'without Markdown files': '18',
};

export const scenes = [
  scene('loading the repositories', async (person) => {
    const { click, hold, release, capture } = person;
    await person.press('Escape');
    await click('button', 'GitHub Settings');
    await hold(AT.repos);
    await click('button', 'Open from GitHub');
    await capture('loading');
    await release(AT.repos);
    await capture('loaded');
  }),
  scene('giving up while the repositories load', async (person) => {
    const { click, hold, release, capture } = person;
    await person.press('Escape');
    await click('button', 'GitHub Settings');
    await hold(AT.repos);
    await click('button', 'Open from GitHub');
    await click('button', 'Cancel');
    await capture('given up');
    await release(AT.repos);
    await capture('they come anyway');
  }),
  ...Object.entries(FAILURES).map(([name, answer]) =>
    scene(`the list doesn’t come: ${name}`, async (person) => {
      const { click, capture } = person;
      await person.press('Escape');
      await click('button', 'GitHub Settings');
      person.answer(AT.repos, answer);
      await click('button', 'Open from GitHub');
      await capture('an error');
      person.answer(AT.repos);
      await click('button', 'Try again');
      await capture('tried again');
    })
  ),
  scene('choosing with the keyboard', async (person) => {
    const { press, capture } = person;
    await press('ArrowDown');
    await capture('the next one');
    await press('ArrowUp');
    await press('Enter');
    await capture('its settings');
    await press('Escape');
    await capture('closed');
  }),
  scene(
    'many repositories',
    async (person) => {
      const { click, capture, hold, release, type } = person;
      await capture('the first ones');
      await hold(AT.repos);
      await click('button', 'More repositories');
      await capture('loading more');
      await release(AT.repos);
      await capture('all');
      await click('searchbox', 'Search');
      await type('119');
      await capture('one found');
      await person.press('Enter');
      await capture('its settings');
    },
    { github: { repos: crowd } }
  ),
  scene(
    'more repositories don’t come',
    async (person) => {
      person.answer(AT.repos, { down: true });
      await person.click('button', 'More repositories');
      await person.capture();
    },
    { github: { repos: crowd } }
  ),
  ...Object.entries(ADDRESSES).map(([name, address]) =>
    scene(`entering ${name}`, async (person) => {
      await look(person, address);
      await person.capture();
    })
  ),
  scene('looking up a repository', async (person) => {
    const { click, hold, release, capture, type } = person;
    await click('button', 'Enter repository or PR URL');
    await capture('the field');
    await click('textbox', 'Repository or pull request');
    await type('rivers/site');
    await hold(AT.in('rivers/site'));
    await click('button', 'Continue');
    await capture('checking');
    await release(AT.in('rivers/site'));
    await capture('its settings');
  }),
  scene('correcting an address', async (person) => {
    const { capture, type } = person;
    await look(person, 'manual');
    await capture('an error');
    await type('x');
    await capture('the error is gone');
  }),
  scene('closing the lookup with something in it', async (person) => {
    const { click, capture, press, type } = person;
    await click('button', 'Enter repository or PR URL');
    await click('textbox', 'Repository or pull request');
    await type('ada');
    await press('Escape');
    await capture();
  }),
  scene('the settings of a repository', async (person) => {
    const { click, capture } = person;
    await choose(person);
    await capture('a new branch');
    await click('radio', 'Manually');
    await capture('manually');
    await click('radio', 'Existing branch');
    await capture('an existing branch');
    await click('radio', 'Pull request');
    await capture('a pull request');
    await click('button', 'Change repository');
    await capture('back to the list');
  }),
  scene('the settings of a public repository', async (person) => {
    await choose(person, ROW.site);
    await person.capture();
  }),
  scene('the settings with the keyboard', async (person) => {
    const { press, walk, capture } = person;
    await choose(person);
    await walk(6);
    await capture('through the fields');
    await press('Shift+Tab', { times: 3 });
    await press('ArrowDown');
    await capture('another choice');
    await press('Enter');
    await capture('saved');
  }),
  scene('saving a new branch', async (person) => {
    await settle(person);
    await person.capture('its files');
    await settingsAgain(person);
    await person.capture('its settings');
    await person.click('radio', 'Every 15 minutes');
    await person.capture('changed');
    await save(person);
    await person.capture('saved');
  }),
  scene('saving an existing branch', async (person) => {
    const { click, capture, hold, release, paste, press } = person;
    await choose(person);
    await click('radio', 'Existing branch');
    await click('textbox', 'Branch name', { times: 3 });
    await paste('review/topic');
    await click('radio', 'Every minute');
    await hold(AT.in('ada/manual', '/git/'));
    await save(person);
    await capture('saving');
    await release(AT.in('ada/manual', '/git/'));
    await capture('its files');
    await settingsAgain(person);
    await capture('its settings');
    await click('textbox', 'Branch name', { times: 3 });
    await press('Backspace');
    await capture('without a name');
  }),
  scene('a branch that isn’t there', async (person) => {
    const { click, capture, paste } = person;
    await choose(person);
    await click('radio', 'Existing branch');
    await click('textbox', 'Branch name', { times: 3 });
    await paste('nothing');
    await save(person);
    await capture('missing');
    await click('textbox', 'Branch name', { times: 3 });
    await paste('.. /x');
    await save(person);
    await capture('not a name');
  }),
  scene('choosing from the branches', async (person) => {
    const { click, capture, hold, release } = person;
    await choose(person);
    await click('radio', 'Existing branch');
    await hold(AT.in('ada/manual', '/branches'));
    await click('button', 'Browse branches');
    await capture('loading');
    await release(AT.in('ada/manual', '/branches'));
    await capture('all branches');
    await click('radio', 'review/topic');
    await capture('chosen');
    await click('button', 'Use branch');
    await capture('back in the settings');
    await click('button', 'Browse branches');
    await capture('the usual one and the chosen one');
  }),
  scene('the branches don’t come', async (person) => {
    await choose(person);
    await person.click('radio', 'Existing branch');
    person.answer(AT.in('ada/manual', '/branches'), LIMIT);
    await person.click('button', 'Browse branches');
    await person.capture();
  }),
  scene(
    'many branches',
    async (person) => {
      const { click, capture, hold, release } = person;
      const more = AT.in('ada/busy', '/branches');
      await choose(person, /^ada\/busy/);
      await click('radio', 'Existing branch');
      await click('button', 'Browse branches');
      await capture('the first ones');
      await hold(more);
      await click('button', 'More branches');
      await capture('loading more');
      await release(more);
      await capture('all');
      await click('searchbox', 'Search');
      await person.type('118');
      await capture('one found');
      await person.press('Enter');
      await capture('used');
    },
    {
      github: {
        repos: [
          repo(
            'ada/busy',
            { 'README.md': '# Busy\n' },
            {
              branches: Object.fromEntries(
                many(120, (number) => [`topic-${number}`, {}])
              ),
            }
          ),
        ],
      },
    }
  ),
  scene('more branches don’t come', async (person) => {
    const { click, capture } = person;
    const branches = AT.in('ada/manual', '/branches');
    const first = many(100, (number) => ({ name: `topic-${number}` }));
    await choose(person);
    await click('radio', 'Existing branch');
    person.answer(branches, {
      type: 'application/json',
      text: JSON.stringify(first),
    });
    await click('button', 'Browse branches');
    person.answer(branches, { down: true });
    await click('button', 'More branches');
    await capture();
  }),
  scene('a repository without branches', async (person) => {
    await choose(person);
    await person.click('radio', 'Existing branch');
    person.answer(AT.in('ada/manual', '/branches'), {
      type: 'application/json',
      text: '[]',
    });
    await person.click('button', 'Browse branches');
    await person.capture();
  }),
  ...Object.entries(PULLS).map(([name, value]) =>
    scene(`a pull request ${name}`, async (person) => {
      await choose(person);
      await pull(person, value);
      await person.capture();
    })
  ),
  scene('the settings of a pull request', async (person) => {
    await choose(person);
    await pull(person, '17');
    await settingsAgain(person);
    await person.capture('its settings');
    await person.click('radio', 'New writing branch');
    await person.capture('a new branch instead');
  }),
  scene('a schedule doesn’t go along to another branch', async (person) => {
    const { click, capture, paste } = person;
    await choose(person);
    await click('radio', 'Existing branch');
    await click('radio', 'Every minute');
    await capture('every minute');
    await click('textbox', 'Branch name', { times: 3 });
    await paste('review/topic');
    await capture('manually');
  }),
  scene('the settings of GitHub with a repository', async (person) => {
    const { click, capture, press } = person;
    await settle(person);
    await press('Escape');
    await click('button', 'GitHub Settings');
    await capture('all there is');
    await click('button', 'Repository settings');
    await capture('of the repository');
  }),
  scene(
    'settings that can’t be kept',
    async (person) => {
      await choose(person);
      await person.page.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException('Full', 'QuotaExceededError');
        };
      });
      await save(person);
      await person.capture();
    },
    { native: { needs: 'a browser’s storage, which can be full' } }
  ),
  scene('the last repository comes back after a sign-in', async (person) => {
    const { click, press, capture, wait, github } = person;
    await settle(person);
    await press('Escape');
    await click('button', 'GitHub Settings');
    await click('button', 'Disconnect GitHub');
    await click('button', 'Connect GitHub');
    github.allow();
    await wait(5000);
    await capture();
  }),
  scene(
    'the settings of a repository in a small window',
    async (person) => {
      await choose(person);
      await person.capture('a new branch');
      await person.click('radio', 'Existing branch');
      await person.click('button', 'Browse branches');
      await person.capture('the branches');
    },
    { size: [1080, 420] }
  ),
  scene(
    'the settings of a repository in the dark',
    async (person) => {
      await choose(person);
      await person.capture('a new branch');
      await person.click('radio', 'Existing branch');
      await person.click('button', 'Browse branches');
      await person.capture('the branches');
    },
    { theme: 'dark' }
  ),
];
