// Pushing the edits of a repository's files in the app: after a review or on a schedule, and what can come in between.
import { few, library } from '../documents.mjs';
import { AT, begin, LIMIT, refusal, remembered, repo } from '../app/github.mjs';

export const covers = [
  'workspace/GitHubFiles.tsx',
  'workspace/GitHubPush.tsx',
  'workspace/Connections.tsx',
  'workspace/useGitHubSync.ts',
  'workspace/saveStatus.ts',
  'library/githubSync.ts',
  'library/githubChanges.ts',
  'apps/desktop/src/githubPush.ts',
];

const SETUP = '# Setup\n\nInstall the package.\n\n- One\n- Two\n';
const lines = (count, name) =>
  Array.from({ length: count }, (_, i) => name(i + 1));
const FILES = {
  'README.md': '# Manual\n\nBegin here.\n',
  'docs/setup.md': SETUP,
  'docs/windows.md': '# Windows\r\n\r\nOpen the door.\r\n\r\nClose it.\r\n',
  'docs/mark.md': '\uFEFF# Mark\n\nOpen the door.\n\n\n\nClose it.',
  'docs/empty.md': '',
  'docs/long.md': `# Long\n\n${lines(40, (i) => `Line ${i}.`).join('\n\n')}\n`,
  'docs/start.mdx':
    '# Start\n\nChoose a client.\n\n<Callout type="tip">Take your time.</Callout>\n',
};
const manual = repo('ada/manual', FILES, {
  branches: {
    'review/topic': { 'docs/setup.md': '# Setup\n\nInstall the package.\n' },
  },
  pulls: [
    { number: 17, title: 'Update the setup', branch: 'review/topic' },
    { number: 18, title: 'From a fork', branch: 'topic', from: 'bo/manual' },
  ],
});
const fork = repo('bo/manual', FILES, {
  branches: { topic: { 'docs/setup.md': '# Setup\n\nInstall the package.\n' } },
});
const begun = (more) => ({
  documents: few(),
  settings: { 'github-ada': remembered(manual, more) },
});
const scene = begin([manual, fork], begun());
const OWN = { branch: 'ada/gt-page/0123456789ab', base: 'main' };
/** The same with another branch, pull request or schedule. */
const withTarget = (more) => ({ stored: begun(more) });
const pull = (number, more) => ({
  pull: { repo: 'ada/manual', number, title: 'Update the setup' },
  branch: 'review/topic',
  ...more,
});

/** Opens a file from the list of files. */
async function open({ click }, path = 'docs/setup.md') {
  await click('radio', path);
  await click('button', 'Open file');
}
async function openNext(person, path) {
  await person.click('button', 'GitHub Settings');
  await person.click('button', 'Open from GitHub');
  await open(person, path);
}
async function write(person, text = ' Now.', after = 'the package.') {
  await person.clickText(after, { side: 'end' });
  await person.type(text);
}
async function review({ click }) {
  await click('button', 'GitHub Settings');
  await click('button', 'Review and push');
}
const push = ({ click }, options) => click('button', 'Push changes', options);
/** Opens the file, writes into it and goes to the review. */
async function prepare(person) {
  await open(person);
  await write(person);
  await review(person);
}
const create = async ({ click, paste }, path) => {
  await click('button', 'New GitHub file');
  await click('textbox', 'File path');
  await paste(path);
  await click('button', 'Create file');
};
const git = AT.in('ada/manual', '/git/');
const refs = AT.in('ada/manual', '/git/refs');
const MINUTE = 60_000;

/** What GitHub may say to a push. */
const REFUSED = {
  'somebody else was faster': [
    refs,
    refusal(422, 'Update is not a fast forward'),
  ],
  'the branch is protected': [refs, refusal(403, 'Protected branch')],
  'I may only read': [
    AT.in('ada/manual', '/git/trees'),
    (question) =>
      question.method === 'POST'
        ? refusal(403, 'Resource not accessible by integration')
        : undefined,
  ],
  'the account has asked too often': [git, LIMIT],
  'the sign-in isn’t valid any more': [git, refusal(401, 'Bad credentials')],
  'nothing can be reached': [git, { down: true }],
};

export const scenes = [
  scene('one file', async (person) => {
    const { click, capture, hold, release } = person;
    await prepare(person);
    await capture('the review');
    await click('textbox', 'Commit message');
    await person.type('!');
    await capture('another message');
    await hold(refs);
    await push(person);
    await capture('pushing');
    await release(refs);
    await capture('pushed');
    await click('button', 'Done');
    await capture('closed');
  }),
  scene('with the keyboard', async (person) => {
    const { capture, press, walk } = person;
    await prepare(person);
    await walk(5);
    await capture('through the dialog');
    await person.find('textbox', 'Commit message').focus();
    await press('Enter');
    await capture('pushed');
    await press('Enter');
    await capture('closed');
  }),
  scene('the whole file after the commit', async (person) => {
    await prepare(person);
    await person.clickText('Full file after commit', { within: 'dialog' });
    await person.capture();
  }),
  scene('several files and a new one', async (person) => {
    const { capture } = person;
    await open(person);
    await write(person);
    await openNext(person, 'README.md');
    await write(person, ' Or there.', 'Begin here.');
    await person.click('button', 'GitHub Settings');
    await create(person, 'notes/ideas.md');
    await person.type('Beans.');
    await review(person);
    await capture('the review');
    await push(person);
    await capture('pushed');
  }),
  scene('a new file without text', async (person) => {
    await create(person, 'notes/ideas.md');
    await review(person);
    await person.capture('the review');
    await push(person);
    await person.capture('pushed');
  }),
  scene('nothing to push', async (person) => {
    await open(person);
    await review(person);
    await person.capture();
  }),
  scene('edits that were undone', async (person) => {
    await open(person);
    await write(person, '!');
    await person.press('Backspace');
    await person.capture('undone');
    await review(person);
    await person.capture('the review');
  }),
  scene('without a message', async (person) => {
    const { click, press, capture } = person;
    await prepare(person);
    await click('textbox', 'Commit message');
    await press('Mod+a');
    await press('Backspace');
    await capture();
  }),
  scene('closing with a message of my own', async (person) => {
    const { click, press, capture, type } = person;
    await prepare(person);
    await click('textbox', 'Commit message');
    await type(' again');
    await press('Escape');
    await capture('the question');
    await press('Escape');
    await capture('back');
    await click('button', 'Cancel');
    await capture('again');
    await click('button', 'Discard');
    await capture('closed');
  }),
  scene('the same text is on GitHub already', async (person) => {
    await prepare(person);
    person.github.push('ada/manual', 'main', {
      'docs/setup.md': SETUP.replace('package.', 'package. Now.'),
    });
    await push(person);
    await person.capture();
  }),
  scene('a file that somebody else has changed', async (person) => {
    const { capture, click, github } = person;
    await open(person);
    await write(person);
    github.push('ada/manual', 'main', {
      'docs/setup.md': '# Setup\n\nBuy the package.\n',
    });
    await review(person);
    await push(person);
    await capture('refused');
    await click('button', 'Cancel');
    await capture('closed');
  }),
  scene('a file that somebody else has deleted', async (person) => {
    await prepare(person);
    person.github.push('ada/manual', 'main', { 'docs/setup.md': null });
    await push(person);
    await person.capture();
  }),
  scene('a new file that somebody else has made too', async (person) => {
    await create(person, 'notes/ideas.md');
    await person.type('Beans.');
    await review(person);
    person.github.push('ada/manual', 'main', { 'notes/ideas.md': 'Mine.\n' });
    await push(person);
    await person.capture();
  }),
  scene('somebody else has changed another file', async (person) => {
    await prepare(person);
    person.github.push('ada/manual', 'main', { 'README.md': '# Mine\n' });
    await push(person);
    await person.capture();
  }),
  ...Object.entries(REFUSED).map(([name, [address, answer]]) =>
    scene(`refused: ${name}`, async (person) => {
      await prepare(person);
      person.answer(address, answer);
      await push(person);
      await person.capture('refused');
      person.answer(address);
      await push(person);
      await person.capture('tried again');
    })
  ),
  scene(
    'the first push to a new branch',
    async (person) => {
      const { capture, click } = person;
      await prepare(person);
      await capture('the review');
      await push(person);
      await capture('pushed');
      await click('button', 'Done');
      await write(person, ' Wait.', 'Now.');
      await review(person);
      await capture('the next review');
    },
    withTarget(OWN)
  ),
  scene(
    'the answer to the first push gets lost',
    async (person) => {
      await prepare(person);
      const { git: theirs } = person.github.repos[0];
      person.answer(refs, ({ body }) => {
        theirs.branches.set(OWN.branch, JSON.parse(body).sha);
        return { down: true };
      });
      await push(person);
      await person.capture();
    },
    withTarget(OWN)
  ),
  scene(
    'the name of the new branch is taken',
    async (person) => {
      await prepare(person);
      person.github.repos[0].git.push(OWN.branch, {}, { from: 'main' });
      await push(person);
      await person.capture();
    },
    withTarget(OWN)
  ),
  scene(
    'to a pull request',
    async (person) => {
      await prepare(person);
      await person.capture('the review');
      await push(person);
      await person.capture('pushed');
    },
    withTarget(pull(17))
  ),
  scene(
    'to a pull request from a fork',
    async (person) => {
      await prepare(person);
      await person.capture('the review');
      await push(person);
      await person.capture('pushed');
    },
    withTarget(pull(18, { repo: 'bo/manual', branch: 'topic' }))
  ),
  scene(
    'to a pull request that was closed meanwhile',
    async (person) => {
      await prepare(person);
      person.github.change('ada/manual', 17, { state: 'closed' });
      await push(person);
      await person.capture();
    },
    withTarget(pull(17))
  ),
  scene(
    'to a pull request that has another branch now',
    async (person) => {
      await prepare(person);
      person.github.change('ada/manual', 17, { branch: 'main' });
      await push(person);
      await person.capture();
    },
    withTarget(pull(17))
  ),
  scene('a file with the line endings of Windows', async (person) => {
    await open(person, 'docs/windows.md');
    await write(person, ' Wait.', 'Open the door.');
    await review(person);
    await person.capture();
    await push(person);
    await person.capture('pushed');
  }),
  scene('a file with a mark at its start and wide gaps', async (person) => {
    await open(person, 'docs/mark.md');
    await write(person, ' Wait.', 'Open the door.');
    await review(person);
    await person.capture();
    await push(person);
    await person.capture('pushed');
  }),
  scene('a file that was empty', async (person) => {
    await open(person, 'docs/empty.md');
    await person.type('Yes.');
    await review(person);
    await person.capture();
  }),
  scene('a file with components', async (person) => {
    await open(person, 'docs/start.mdx');
    await write(person, ' Or two.', 'Choose a client.');
    await review(person);
    await person.capture();
  }),
  scene('changes far apart in a long file', async (person) => {
    await open(person, 'docs/long.md');
    await write(person, ' First.', 'Line 2.');
    await write(person, ' Last.', 'Line 39.');
    await review(person);
    await person.capture('the start');
    await person.scroll({ x: 640, y: 400 }, 600);
    await person.capture('further down');
  }),
  scene(
    'more files than one push may have',
    async (person) => {
      await person.press('Escape');
      await review(person);
      await person.capture();
    },
    {
      stored: {
        ...begun(),
        documents: library(
          ...lines(51, (i) => ({
            title: `page-${i}`,
            content: `Page ${i}`,
            importFormat: 'md',
            githubUrl: `https://github.com/ada/manual/blob/main/page-${i}.md`,
            githubAccess: 'private',
            githubDirty: true,
            githubTarget: {
              ...remembered(manual),
              interval: undefined,
              path: `page-${i}.md`,
            },
          }))
        ),
      },
    }
  ),
  scene('leaving while a push is on its way', async (person) => {
    await prepare(person);
    await person.hold(refs);
    await push(person);
    await person.reload();
    await person.release(refs);
    await person.capture();
  }),
  scene(
    'every five minutes',
    async (person) => {
      const { capture, hold, release, wait } = person;
      await open(person);
      await write(person);
      await capture('waiting');
      await hold(refs);
      await wait(5 * MINUTE);
      await capture('pushing');
      await release(refs);
      await capture('pushed');
      await wait(5 * MINUTE);
      await capture('nothing more to push');
    },
    withTarget({ interval: 5 })
  ),
  scene(
    'every minute, to a new branch',
    async (person) => {
      const { capture, wait } = person;
      await open(person);
      await write(person);
      await wait(MINUTE);
      await capture('pushed');
      await write(person, ' Wait.', 'Now.');
      await wait(MINUTE);
      await capture('pushed again');
    },
    withTarget({ ...OWN, interval: 1 })
  ),
  scene(
    'writing goes on during a scheduled push',
    async (person) => {
      const { capture, hold, release, wait } = person;
      await open(person);
      await write(person);
      await hold(refs);
      await wait(MINUTE);
      await person.type(' Wait.');
      await release(refs);
      await capture('more to push');
      await wait(MINUTE);
      await capture('all pushed');
    },
    withTarget({ interval: 1 })
  ),
  scene(
    'a scheduled push fails',
    async (person) => {
      const { answer, capture, wait } = person;
      await open(person);
      await write(person);
      answer(git, { down: true });
      await wait(MINUTE);
      await capture('failed');
      answer(git);
      await wait(MINUTE);
      await capture('pushed after all');
    },
    withTarget({ interval: 1 })
  ),
  scene(
    'a scheduled push meets a change of somebody else',
    async (person) => {
      const { capture, github, wait, click } = person;
      await open(person);
      await write(person);
      github.push('ada/manual', 'main', {
        'docs/setup.md': '# Setup\n\nBuy the package.\n',
      });
      await wait(MINUTE);
      await capture('failed');
      await click('button', /^setup/, { in: ['banner'] });
      await click('button', 'Refresh from GitHub');
      await click('button', 'Keep copy and refresh');
      await capture('refreshed');
    },
    withTarget({ interval: 1 })
  ),
  scene(
    'no scheduled push while a dialog is open',
    async (person) => {
      const { capture, click, press, wait } = person;
      await open(person);
      await write(person);
      await click('button', 'GitHub Settings');
      await wait(MINUTE);
      await capture('not yet');
      await press('Escape');
      await wait(MINUTE);
      await capture('now');
    },
    withTarget({ interval: 1 })
  ),
  scene(
    'undone edits leave nothing for a scheduled push',
    async (person) => {
      const { capture, press, wait } = person;
      await open(person);
      await write(person, '!');
      await press('Backspace');
      await capture('waiting');
      await wait(MINUTE);
      await capture('nothing to push');
    },
    withTarget({ interval: 1 })
  ),
  scene(
    'disconnecting during a scheduled push',
    async (person) => {
      const { capture, click, hold, release, wait } = person;
      await open(person);
      await write(person);
      await hold(refs);
      await wait(MINUTE);
      await click('button', 'Settings');
      await capture('meanwhile');
      await click('button', 'Close');
      await release(refs);
      await click('button', 'GitHub Settings');
      await click('button', 'Disconnect GitHub');
      await capture('disconnected');
    },
    withTarget({ interval: 1 })
  ),
  scene(
    'the review in the dark',
    async (person) => {
      await prepare(person);
      await person.capture();
    },
    { theme: 'dark' }
  ),
  scene(
    'the review in a small window',
    async (person) => {
      await prepare(person);
      await person.capture();
    },
    { size: [1080, 420] }
  ),
];
