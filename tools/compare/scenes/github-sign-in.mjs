// Signing in to GitHub in the app with a code that is entered in the browser, and what can go wrong on the way.
import { few } from '../documents.mjs';
import { AT, connect, LIMIT, refusal, repo } from '../app/github.mjs';

export const covers = [
  'library/githubAccount.ts',
  'library/githubProtocol.ts',
  'workspace/GitHubOpen.tsx',
  'workspace/Connections.tsx',
  'workspace/ConnectionButton.tsx',
  'apps/desktop/src/github.ts',
  'apps/desktop/src/githubDevice.ts',
];

const stored = { documents: few() };
const manual = repo('ada/manual', { 'README.md': '# Manual\n\nBegin here.\n' });
const scene = (name, play, { github, ...more } = {}) => ({
  name,
  app: {},
  github: { repos: [manual], ...github },
  stored,
  play,
  ...more,
});

const start = ({ click }, options) =>
  click('button', 'Connect GitHub', options);
const json = (data) => ({
  type: 'application/json',
  text: JSON.stringify(data),
});
/** What GitHub may answer instead of a code. */
const NO_CODE = {
  'this build isn’t known to GitHub': json({ error: 'device_flow_disabled' }),
  'GitHub can’t be reached': { down: true },
  'GitHub is out of order': refusal(502, 'Bad gateway'),
  'there were too many attempts': refusal(429, 'Too many requests'),
  'the answer makes no sense': json({ user_code: 'nothing' }),
};
/** What GitHub may answer once the code was entered. */
const NO_ACCOUNT = {
  'the account can’t be read': refusal(401, 'Bad credentials'),
  'the account has asked too often': LIMIT,
  'the account is blocked': refusal(403, 'Forbidden'),
};

export const scenes = [
  scene('signing in', async (person) => {
    const { capture, hold, release, wait, github } = person;
    await hold(AT.code);
    await start(person);
    await capture('connecting');
    await release(AT.code);
    await capture('the code');
    await wait(5000);
    await capture('waiting for the browser');
    github.allow();
    await wait(5000);
    await capture('its repositories');
  }),
  scene('signing in with the keyboard', async (person) => {
    const { capture, find, press, wait, github } = person;
    await find('button', 'Connect GitHub').focus();
    await press('Enter');
    await capture('the code');
    await press('Tab', { times: 3 });
    await capture('further on');
    github.allow();
    await wait(5000);
    await capture('its repositories');
    await press('Escape');
    await capture('closed');
  }),
  scene('copying the code', async (person) => {
    await start(person);
    await person.click('button', 'Copy GitHub sign-in code');
    await person.capture();
  }),
  scene('selecting the code', async (person) => {
    await start(person);
    await person.clickText('WXYZ-ABCD');
    await person.capture();
  }),
  scene(
    'copying the code without permission',
    async (person) => {
      await start(person);
      await person.click('button', 'Copy GitHub sign-in code');
      await person.capture();
    },
    { clipboard: false }
  ),
  scene('the link to GitHub beside the code', async (person) => {
    await start(person);
    await person.click('link', 'Enter this code on GitHub');
    await person.capture();
  }),
  scene('giving up while the code is on its way', async (person) => {
    const { capture, click, hold, release } = person;
    await hold(AT.code);
    await start(person);
    await click('button', 'Cancel');
    await capture('given up');
    await release(AT.code);
    await capture('the code comes anyway');
  }),
  scene('giving up beside the code', async (person) => {
    await start(person);
    await person.click('button', 'Cancel');
    await person.capture('given up');
    await person.wait(10_000);
    await person.capture('later');
    await start(person);
    await person.capture('again');
  }),
  scene('saying no in the browser', async (person) => {
    await start(person);
    person.github.deny();
    await person.wait(5000);
    await person.capture('refused');
    await person.click('button', 'Try again');
    await person.capture('a new code');
  }),
  scene('a code that gets too old', async (person) => {
    const { answer, capture, wait } = person;
    const code = {
      device_code: 'test-device',
      user_code: 'WXYZ-ABCD',
      verification_uri: 'https://github.com/login/device',
      expires_in: 12,
      interval: 5,
    };
    answer(AT.code, json(code));
    await start(person);
    await wait(10_000);
    await capture('still waiting');
    await wait(5000);
    await capture('too late');
    answer(AT.code);
    await person.click('button', 'Try again');
    await capture('a new code');
  }),
  scene('GitHub says that the code is too old', async (person) => {
    await start(person);
    person.answer(AT.token, json({ error: 'expired_token' }));
    await person.wait(5000);
    await person.capture();
  }),
  scene('GitHub wants to be asked less often', async (person) => {
    const { answer, capture, wait, github } = person;
    await start(person);
    answer(AT.token, json({ error: 'slow_down' }));
    await wait(5000);
    answer(AT.token);
    github.allow();
    await wait(5000);
    await capture('five seconds later');
    await wait(5000);
    await capture('ten seconds later');
  }),
  scene('the connection fails while the code is entered', async (person) => {
    await start(person);
    person.answer(AT.token, { down: true });
    await person.wait(5000);
    await person.capture();
  }),
  ...Object.entries(NO_CODE).map(([name, answer]) =>
    scene(name, async (person) => {
      person.answer(AT.code, answer);
      await start(person);
      await person.capture();
    })
  ),
  ...Object.entries(NO_ACCOUNT).map(([name, answer]) =>
    scene(name, async (person) => {
      person.answer('https://api.github.com/user', answer);
      await connect(person);
      await person.capture();
    })
  ),
  scene('trying again after an error', async (person) => {
    const { answer, capture, click } = person;
    answer(AT.code, { down: true });
    await start(person);
    answer(AT.code);
    await click('button', 'Try again');
    await capture();
  }),
  scene('writing goes on while the code is entered', async (person) => {
    const { capture, clickText, type, wait, github } = person;
    await start(person);
    await clickText('The river was high', { side: 'end' });
    await type(' and brown');
    await capture('writing');
    github.allow();
    await wait(5000);
    await capture('signed in');
  }),
  scene('signing in while another dialog is open', async (person) => {
    const { capture, click, wait, github } = person;
    await start(person);
    await click('button', 'Settings');
    github.allow();
    await wait(5000);
    await capture('signed in');
    await click('button', 'Close');
    await capture('closed');
  }),
  scene('signing in while the library is closed', async (person) => {
    const { capture, click, wait, github } = person;
    await start(person);
    await click('button', 'Toggle library');
    await capture('the code stays');
    github.allow();
    await wait(5000);
    await capture('signed in');
  }),
  scene('the page is loaded again after signing in', async (person) => {
    await connect(person);
    await person.press('Escape');
    await person.capture('signed in');
    await person.reload();
    await person.capture('signed out');
  }),
  scene('disconnecting', async (person) => {
    const { capture, click, press } = person;
    await connect(person);
    await press('Escape');
    await click('button', 'GitHub Settings');
    await capture('its settings');
    await click('button', 'Disconnect GitHub');
    await capture('disconnected');
  }),
  scene(
    'signing in in the dark',
    async (person) => {
      await start(person);
      await person.capture('the code');
      person.github.allow();
      await person.wait(5000);
      await person.capture('its repositories');
    },
    { theme: 'dark' }
  ),
  scene(
    'signing in in a small window',
    async (person) => {
      const { capture, click, wait, github } = person;
      await click('button', 'Toggle library');
      await start(person);
      await capture('the code');
      github.allow();
      await wait(5000);
      await capture('its repositories');
    },
    { size: [420, 640] }
  ),
  scene(
    'an account without repositories',
    async (person) => {
      const { capture, click, answer, github } = person;
      await connect(person);
      await capture('nothing to choose');
      await click('button', 'Refresh repositories');
      await capture('still nothing');
      await click('link', 'Choose repositories on GitHub');
      await capture('GitHub opens');
      github.repos[0].isHidden = false;
      await person.comeBack();
      await capture('back from GitHub');
      answer(AT.repos);
    },
    { github: { repos: [{ ...manual, isHidden: true }] } }
  ),
];
