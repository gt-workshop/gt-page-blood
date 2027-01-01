// Single files that were opened with their link in the app, and committed one by one.
import { AT, begin, connect, LIMIT, refusal, repo } from '../app/github.mjs';
import {
  bullets,
  few,
  h,
  image,
  library,
  link,
  mdx,
  p,
} from '../documents.mjs';
import { encode } from '../picture.mjs';

export const covers = [
  'workspace/GitHubCommit.tsx',
  'workspace/GitHubDialogs.tsx',
  'workspace/useDocumentLinks.ts',
  'workspace/Workspace.tsx',
  'library/github.ts',
  'library/githubReview.ts',
  'library/githubChanges.ts',
  'library/githubIntegration.ts',
  'library/githubAccount.ts',
  'apps/desktop/src/github.ts',
];

const SETUP = '# Setup\n\nInstall the package.\n\n* One\n* Two\n';
const LONG = Array.from({ length: 12 }, (_, i) => `Step ${i + 1}.\n\n`).join(
  ''
);
const FILES = {
  'README.md': '# Manual\n\nBegin with the [setup](docs/setup.md).\n',
  'docs/setup.md': SETUP,
  'docs/start.mdx':
    '# Start\n\nSee the [setup](setup.md), the [end](end) or [nothing](nothing.md).\n',
  'docs/end.mdx': '# End\n\nThat was all.\n',
  'docs/steps.md': `# Steps\n\n${LONG}Done.\n`,
};
const manual = repo('ada/manual', FILES, {
  branches: {
    'review/topic': { 'docs/setup.md': '# Setup\n\nInstall it first.\n' },
  },
});
const notes = repo('ada/notes', { 'today.md': SETUP }, { isPublic: true });
const repos = [manual, notes];

const at = (path, name = 'ada/manual', branch = 'main') =>
  `https://github.com/${name}/blob/${branch}/${path}`;
/** A file of the repository that was opened before, with its original. */
const draft = (path, blocks, more) =>
  library({
    title: path.split('/').at(-1).split('.')[0],
    importFormat: path.split('.').at(-1),
    githubUrl: at(path),
    githubSource: FILES[path],
    githubAccess: 'private',
    content: mdx(...blocks),
    ...more,
  })[0];
const setup = (text = 'Install the package.', more) =>
  draft('docs/setup.md', [h(1, 'Setup'), p(text), bullets('One', 'Two')], more);
const start = draft('docs/start.mdx', [
  h(1, 'Start'),
  p(
    'See the ',
    link('setup', 'setup.md'),
    ', the ',
    link('end', 'end'),
    ' or ',
    link('nothing', 'nothing.md'),
    '.'
  ),
]);
const edited = setup('Install the package. Now.');
/** A picture that can't be kept in fewer bytes. */
const NOISE = Buffer.from(
  Array.from({ length: 200 * 200 * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : (i * i * 7919 + i * 104_729) >>> 9
  )
);
const withPicture = draft('docs/setup.md', [
  h(1, 'Setup'),
  p(
    image(
      `data:image/png;base64,${encode({ width: 200, height: 200, pixels: NOISE }).toString('base64')}`
    )
  ),
]);

/** Opens a link by pasting it into a document. */
async function paste(person, address) {
  await person.clickText('Dear Ada,', { side: 'end' });
  await person.paste(address);
}
const menu = ({ click }, name = /^setup/) =>
  click('button', name, { in: ['banner'] });
async function review(person, name) {
  await menu(person, name);
  await person.click('button', 'Review and commit');
}
const follow = async ({ clickText, click }, text) => {
  await clickText(text);
  await click('button', /^Open/);
};

/** Selects lines of the changes, as somebody does who wants to copy them. */
async function selectChanges({ select, capture }) {
  await select('Setup', 'Now.', { within: '.github-diff' });
  await capture();
}

const signedIn = begin(repos, { documents: few() });
/** Nobody wants the repositories here, which are offered after the sign-in. */
const scene = (name, play, more) =>
  signedIn(
    name,
    async (person) => {
      await person.press('Escape');
      await play(person);
    },
    more
  );
/** A scene that begins with an edited file and its review. */
const reviewing = (name, play, { documents = [edited], ...more } = {}) =>
  scene(
    name,
    async (person) => {
      await review(person);
      await play(person);
    },
    { stored: { documents }, ...more }
  );
/** The same before anybody has signed in. */
const signedOut = (name, play, documents = few(), more) => ({
  name,
  app: {},
  github: { repos },
  stored: { documents },
  play,
  ...more,
});
const contents = AT.in('ada/manual', '/contents/');
/** An answer for questions of one method. */
const only = (method, answer) => (question) =>
  question.method === method ? answer : undefined;

const READING = {
  'nothing can be reached': { down: true },
  'the account has asked too often': LIMIT,
  'the file is gone': refusal(404, 'Not Found'),
  'GitHub has a problem': { status: 502, text: 'Bad gateway' },
  'GitHub doesn’t allow it': refusal(403, 'Resource not accessible'),
};
const WRITING = {
  'nothing can be reached': { down: true },
  'the account has asked too often': LIMIT,
  'GitHub doesn’t allow it': refusal(403, 'Resource not accessible'),
  'the branch is protected': refusal(
    409,
    'Repository rule violations found\n\nChanges must be made through a pull request.'
  ),
  'GitHub doesn’t accept it': refusal(422, 'Validation Failed'),
};

export const scenes = [
  // ---- Opening
  scene('a private file is pasted', async (person) => {
    const { capture, hold, release } = person;
    await hold(contents);
    await paste(person, at('docs/setup.md'));
    await capture('asks');
    await release(contents);
    await capture('opened');
    await menu(person);
    await capture('its menu');
  }),
  scene('a public file is pasted', async (person) => {
    await paste(person, at('today.md', 'ada/notes'));
    await menu(person, /^today/);
    await person.capture();
  }),
  scene('a file on a branch with a slash', async (person) => {
    await paste(person, at('docs/setup.md', 'ada/manual', 'review/topic'));
    await person.capture();
  }),
  scene('the same file again', async (person) => {
    await paste(person, at('docs/setup.md'));
    await person.clickText('Install the package.', { side: 'end' });
    await person.type('!');
    await person.click('button', /^Letter to Ada/, { in: ['complementary'] });
    await paste(person, at('docs/setup.md'));
    await person.capture();
  }),
  scene('giving up while a private file opens', async (person) => {
    await person.hold(contents);
    await paste(person, at('docs/setup.md'));
    await person.click('button', 'Cancel');
    await person.release(contents);
    await person.capture();
  }),
  scene('a file without access', async (person) => {
    await paste(person, 'https://github.com/eve/secret/blob/main/plan.md');
    await person.capture('the message');
    await person.click('button', 'Dismiss');
    await person.capture('dismissed');
  }),
  ...Object.entries(READING).map(([why, answer]) =>
    scene(`a private file can’t be opened ${why}`, async (person) => {
      await person.answer(contents, answer);
      await paste(person, at('docs/setup.md'));
      await person.capture();
    })
  ),
  signedOut('a private file before the sign-in', async (person) => {
    const { capture, click } = person;
    await paste(person, at('docs/setup.md'));
    await capture('the message');
    await click('button', 'Connect GitHub', { in: ['alert'] });
    await capture('the code');
    person.github.allow();
    await person.wait(5000);
    await capture('opened');
  }),
  signedOut(
    'a private file before a sign-in that is refused',
    async (person) => {
      await paste(person, at('docs/setup.md'));
      await person.click('button', 'Connect GitHub', { in: ['alert'] });
      person.github.deny();
      await person.wait(5000);
      await person.capture('refused');
      await person.click('button', 'Cancel');
      await person.capture('given up');
    }
  ),
  signedOut('a sign-in beside the message', async (person) => {
    const { capture, click, github, press, wait } = person;
    await paste(person, at('docs/setup.md'));
    await click('button', 'Connect GitHub', { in: ['complementary'] });
    github.allow();
    await wait(5000);
    await press('Escape');
    await capture('the message');
    await click('button', 'Open from GitHub');
    await capture('the repositories');
  }),
  signedOut('another document during the sign-in', async (person) => {
    await paste(person, at('docs/setup.md'));
    await person.click('button', 'Connect GitHub', { in: ['alert'] });
    await person.click('button', /^Groceries/, { in: ['complementary'] });
    await person.capture('the sign-in goes on');
    person.github.allow();
    await person.wait(5000);
    await person.capture('nothing opens');
  }),

  // ---- Links in a file
  scene(
    'a link to another private file',
    async (person) => {
      const { capture, clickText } = person;
      await clickText('setup', { within: '.ProseMirror' });
      await capture('where it goes');
      await person.click('button', /^Open/);
      await capture('opened');
    },
    { stored: { documents: [start] } }
  ),
  scene(
    'a link without the ending of the file',
    async (person) => {
      await follow(person, 'end');
      await person.capture();
    },
    { stored: { documents: [start] } }
  ),
  scene(
    'a link to a private file that isn’t there',
    async (person) => {
      await follow(person, 'nothing');
      await person.capture();
    },
    { stored: { documents: [start] } }
  ),
  signedOut(
    'a link in a private file before the sign-in',
    async (person) => {
      await follow(person, 'setup');
      await person.capture('the message');
      await person.click('button', 'Connect GitHub', { in: ['alert'] });
      person.github.allow();
      await person.wait(5000);
      await person.capture('opened');
    },
    [start]
  ),

  // ---- The review
  scene(
    'an edit',
    async (person) => {
      const { capture, click, hold, release } = person;
      await menu(person);
      await capture('the menu');
      await hold(contents);
      await click('button', 'Review and commit');
      await capture('asks for the latest version');
      await release(contents);
      await capture('the review');
      await hold(contents);
      await click('button', 'Commit changes');
      await capture('commits');
      await release(contents);
      await capture('committed');
      await click('link', 'View commit on GitHub');
      await capture('looks at it');
      await click('button', 'Done');
      await capture('afterwards');
    },
    { stored: { documents: [edited] } }
  ),
  scene(
    'giving up while it asks for the latest version',
    async (person) => {
      await person.hold(contents);
      await review(person);
      await person.click('button', 'Cancel');
      await person.release(contents);
      await person.capture();
    },
    { stored: { documents: [edited] } }
  ),
  scene(
    'with the keyboard',
    async (person) => {
      const { capture, press, walk } = person;
      await review(person);
      await walk(4);
      // A browser has a toolbar that Tab goes through too, and an app is one further.
      await person.find('textbox', 'Commit message').focus();
      await capture('the message');
      await press('ArrowRight');
      await person.type(' again');
      await press('Enter');
      await capture('committed');
      await press('Enter');
      await capture('afterwards');
    },
    { stored: { documents: [edited] } }
  ),
  reviewing('the whole file', async ({ capture, clickText }) => {
    await clickText('Full file after commit');
    await capture();
  }),
  reviewing('a message of my own', async (person) => {
    const { capture, click, paste: insert, press } = person;
    await click('textbox', 'Commit message', { times: 3 });
    await insert('Say when');
    await press('Escape');
    await capture('the question');
    await press('Escape');
    await click('button', 'Commit changes');
    await capture('committed');
  }),
  reviewing('no message', async (person) => {
    const { capture, click, press } = person;
    await click('textbox', 'Commit message', { times: 3 });
    await press('Backspace');
    await capture('empty');
    await person.type(' ');
    await capture('only a space');
  }),
  reviewing('closed without a commit', async (person) => {
    await person.click('button', 'Cancel');
    await person.capture();
  }),
  reviewing('in the dark', ({ capture }) => capture(), { theme: 'dark' }),
  reviewing('a part of the changes is selected', selectChanges),
  reviewing('a part of them is selected in the dark', selectChanges, {
    theme: 'dark',
  }),
  reviewing('in a small window', async ({ capture, resize }) => {
    await resize(420, 360);
    await capture();
  }),
  reviewing(
    'changes in many places',
    async ({ capture, scroll }) => {
      await capture('the beginning');
      await scroll(['alertdialog'], 1000);
      await capture('further down');
    },
    {
      documents: [
        draft(
          'docs/steps.md',
          [
            h(1, 'Steps'),
            ...Array.from({ length: 12 }, (_, i) =>
              p(
                i === 1 || i === 10
                  ? `Step ${i + 1}, slowly.`
                  : `Step ${i + 1}.`
              )
            ),
            p('Done.'),
            p('Really.'),
          ],
          { title: 'setup' }
        ),
      ],
    }
  ),
  reviewing(
    'nothing to commit',
    async (person) => {
      await person.capture('the dialog');
      await person.click('button', 'Done');
      await person.capture('afterwards');
    },
    { documents: [setup()] }
  ),
  reviewing(
    'somebody made the same change',
    async (person) => {
      await person.capture('the dialog');
      await person.click('button', 'Done');
      await person.capture('afterwards');
    },
    {
      github: {
        repos: [
          repo('ada/manual', {
            'docs/setup.md': SETUP.replace('package.', 'package. Now.'),
          }),
        ],
      },
    }
  ),

  // ---- Somebody else changed it
  reviewing(
    'somebody made another change',
    async (person) => {
      const { capture, click } = person;
      await capture('the dialog');
      await click('button', 'Open latest version');
      await capture('the latest version');
      await click('button', /^setup \(copy\)/, { in: ['complementary'] });
      await menu(person);
      await capture('my edits in a copy');
    },
    {
      github: {
        repos: [repo('ada/manual', { 'docs/setup.md': '# Setup\n\nWait.\n' })],
      },
    }
  ),
  reviewing('somebody changes it during my review', async (person) => {
    const { capture, click, github } = person;
    github.push('ada/manual', 'main', {
      'docs/setup.md': '# Setup\n\nWait.\n',
    });
    await click('button', 'Commit changes');
    await capture('refused');
    await click('button', 'Check again');
    await capture('the latest version');
    await click('button', 'Cancel');
    await capture('closed');
  }),
  reviewing(
    'no room for the copy',
    async (person) => {
      await person.capture('the dialog');
      await person.click('button', 'Open latest version');
      await person.capture('refused');
    },
    {
      // There's room for the file, but not for another one. Chrome sometimes counts 20 KB more or less than at other times.
      stored: { documents: [withPicture], space: 435_000 },
      github: {
        repos: [repo('ada/manual', { 'docs/setup.md': '# Setup\n\nWait.\n' })],
      },
    }
  ),

  // ---- A file from before originals were kept
  reviewing(
    'a draft without its original',
    async (person) => {
      const { capture, click } = person;
      await capture('the review');
      await click('checkbox');
      await capture('confirmed');
      await click('button', 'Commit changes');
      await capture('committed');
    },
    { documents: [setup('Install it.', { githubSource: undefined })] }
  ),
  reviewing(
    'a draft without its original, and another change',
    async (person) => {
      const { answer, capture, click, github } = person;
      await click('checkbox');
      await answer(contents, only('PUT', { down: true }));
      await click('button', 'Commit changes');
      await answer(contents);
      github.push('ada/manual', 'main', {
        'docs/setup.md': '# Setup\n\nWait.\n',
      });
      await click('button', 'Check again');
      await capture('has to be confirmed again');
    },
    { documents: [setup('Install it.', { githubSource: undefined })] }
  ),

  // ---- Problems
  ...Object.entries(READING).map(([why, answer]) =>
    scene(
      `no review ${why}`,
      async (person) => {
        await person.answer(contents, answer);
        await review(person);
        await person.capture('refused');
        await person.answer(contents);
        await person.click('button', 'Check again');
        await person.capture('tried again');
      },
      { stored: { documents: [edited] } }
    )
  ),
  ...Object.entries(WRITING).map(([why, answer]) =>
    reviewing(`no commit ${why}`, async (person) => {
      await person.answer(contents, only('PUT', answer));
      await person.click('button', 'Commit changes');
      await person.capture('refused');
      await person.answer(contents);
      await person.click('button', 'Check again');
      await person.capture('checked again');
    })
  ),
  reviewing('the answer to a commit gets lost', async (person) => {
    const { answer, capture, click, github } = person;
    await answer(contents, ({ method }) => {
      if (method !== 'PUT') return undefined;
      github.push('ada/manual', 'main', {
        'docs/setup.md': SETUP.replace('package.', 'package. Now.'),
      });
      return { down: true };
    });
    await click('button', 'Commit changes');
    await capture('not sure');
    await click('button', 'Check again');
    await capture('it arrived');
  }),
  scene(
    'the session ends before a review',
    async (person) => {
      person.github.end();
      await review(person);
      await person.capture('refused');
      await person.click('button', 'Cancel');
      await menu(person);
      await person.capture('the menu');
    },
    { stored: { documents: [edited] } }
  ),
  reviewing('the session ends during a review', async (person) => {
    person.github.end();
    await person.click('button', 'Commit changes');
    await person.capture('refused');
    await person.click('button', 'Check again');
    await person.capture('checked again');
  }),
  signedOut(
    'the menu before the sign-in',
    async (person) => {
      const { capture, click, github, wait } = person;
      await menu(person);
      await capture('the menu');
      await click('button', 'Connect GitHub', { in: ['banner'] });
      github.allow();
      await wait(5000);
      await capture('the review');
    },
    [edited]
  ),
  signedOut(
    'a public file without an account',
    async (person) => {
      await connect(person);
      await person.press('Escape');
      await review(person, /^today/);
      await person.capture('the review');
      await person.click('button', 'Commit changes');
      await person.capture('committed');
    },
    library({
      title: 'today',
      importFormat: 'md',
      githubUrl: at('today.md', 'ada/notes'),
      githubSource: SETUP,
      content: mdx(h(1, 'Setup'), p('Install the package! '), bullets('One')),
    })
  ),
];
