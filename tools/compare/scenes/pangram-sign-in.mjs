// Signing in to Pangram in the app: through the browser and back, the window that offers the checks, and what can go
// wrong on the way.
import { few } from '../documents.mjs';
import { json, refusal } from '../app/openai.mjs';
import { AT, SERVER } from '../app/pangram.mjs';

export const covers = [
  'library/pangram.ts',
  'library/pangramProtocol.ts',
  'library/connectionPage.server.ts',
  'workspace/PangramConnection.tsx',
  'workspace/ConnectionSetup.tsx',
  'workspace/usePangram.ts',
  'workspace/useConnectionSetup.ts',
  'apps/desktop/src/pangram.ts',
  'apps/desktop/src/pangramAuth.ts',
];

const scene = (name, play, { app = {}, pangram = {}, ...more } = {}) => ({
  name,
  app,
  pangram,
  stored: { documents: few() },
  play,
  ...more,
});

const start = ({ click }) => click('button', 'Connect Pangram');
/** Goes through the sign-in up to the window that offers the checks. */
async function signIn(person, result) {
  await start(person);
  await person.pangram.allow(result);
  await person.wait(1000);
}
const CHECKS = ['switch', 'Check documents automatically'];

/** What can be wrong before the browser opens. */
const NO_START = {
  'Pangram can’t be reached': [AT.place, { down: true }],
  'the sign-in server is out of order': [AT.server, refusal(503)],
  'Pangram names another server': [
    AT.place,
    json({
      resource: AT.check,
      authorization_servers: ['https://elsewhere.example'],
    }),
  ],
  'the sign-in server sends people elsewhere': [
    AT.server,
    json({
      ...SERVER,
      authorization_endpoint: 'https://elsewhere.example/authorize',
    }),
  ],
  'the sign-in server makes no sense': [AT.server, 'nothing of use'],
};
/** What else the browser may bring back. */
const NO_SIGN_IN = {
  'there is no code': { code: '' },
  'another server answers': { iss: 'https://elsewhere.example' },
  'the answer belongs to another sign-in': { state: 'another' },
};
/** What the server may answer when GT Page asks for its token. */
const NO_TOKEN = {
  'the server doesn’t know the code': json({ error: 'invalid_grant' }, 400),
  'the server is out of order': refusal(503),
  'the server can’t be reached': { down: true },
  'the token makes no sense': json({
    access_token: 'two words',
    token_type: 'Bearer',
    expires_in: 3600,
  }),
  'the token isn’t JSON': 'nothing of use',
};
/** What may happen when GT Page needs another name, because its own page doesn't say who it is. */
const OTHER_NAMES = {
  'the page about GT Page is missing': { status: 404 },
  'the page about GT Page says something else': json({ client_name: 'Other' }),
  'the page about GT Page can’t be reached': { down: true },
};

export const scenes = [
  scene('signing in', async (person) => {
    const { capture, click, pangram, wait } = person;
    await start(person);
    await capture('in the browser');
    await wait(3000);
    await pangram.allow();
    await wait(1000);
    await capture('the offer');
    await click('button', 'Done');
    await wait(3000);
    await capture('ready');
  }),
  scene('signing in with the keyboard', async (person) => {
    const { capture, find, pangram, press, wait } = person;
    await find('button', 'Connect Pangram').focus();
    await press('Enter');
    await capture('in the browser');
    await pangram.allow();
    await wait(1000);
    await capture('the offer');
    await press('Escape');
    await capture('ready');
  }),
  scene('the first steps take their time', async (person) => {
    const { capture, hold, release } = person;
    await hold(AT.server);
    await start(person);
    await capture('connecting');
    await release(AT.server);
    await capture('in the browser');
  }),
  scene('signing in without the checks', async (person) => {
    const { capture, click } = person;
    await signIn(person);
    await click(...CHECKS);
    await capture('switched off');
    await click('button', 'Done');
    await capture('ready');
    await click('button', 'Pangram Settings');
    await capture('the settings');
  }),
  scene('disconnecting in the offer', async (person) => {
    await signIn(person);
    await person.click('button', 'Disconnect Pangram');
    await person.capture();
  }),
  scene('the checks can’t be switched on', async (person) => {
    const { capture, click, host } = person;
    await signIn(person);
    host.isLocked = true;
    await click('button', 'Done');
    await capture('closed');
    await click('button', 'Pangram Settings');
    await capture('the settings');
  }),
  scene('giving up', async (person) => {
    const { capture, click, pangram, wait } = person;
    await start(person);
    await click('button', 'Cancel Pangram sign-in');
    await capture('given up');
    await pangram.allow();
    await wait(1000);
    await capture('finished in the browser anyway');
  }),
  scene('giving up before the browser opens', async (person) => {
    const { capture, click, hold, release } = person;
    await hold(AT.server);
    await start(person);
    await person.clickText('Connect Pangram');
    await capture('a second click');
    await click('button', 'Toggle library');
    await release(AT.server);
    await capture('the library is closed');
  }),
  scene('declining', async (person) => {
    const { capture, click, pangram, wait } = person;
    await start(person);
    await pangram.deny();
    await wait(1000);
    await capture('declined');
    await click('button', 'Connect Pangram');
    await capture('once more');
  }),
  ...Object.entries(NO_START).map(([name, answer]) =>
    scene(name, async (person) => {
      person.answer(...answer);
      await start(person);
      await person.capture();
    })
  ),
  ...Object.entries(NO_SIGN_IN).map(([name, result]) =>
    scene(name, async (person) => {
      await signIn(person, result);
      await person.capture();
    })
  ),
  ...Object.entries(NO_TOKEN).map(([name, answer]) =>
    scene(name, async (person) => {
      person.answer(AT.token, answer);
      await signIn(person);
      await person.capture();
    })
  ),
  ...Object.entries(OTHER_NAMES).map(([name, answer]) =>
    scene(name, async (person) => {
      const { capture } = person;
      person.answer(AT.about, answer);
      await signIn(person);
      await capture();
    })
  ),
  scene('the page about GT Page is slow', async (person) => {
    const { capture, hold, wait } = person;
    await hold(AT.about);
    await start(person);
    await capture('waiting for it');
    await wait(2000);
    await capture('without it');
  }),
  scene(
    'GT Page got a name of its own earlier',
    async (person) => {
      person.answer(AT.about, { status: 404 });
      await signIn(person);
      await person.capture();
    },
    { app: { files: { '/pangram-client': 'client_earlier' } } }
  ),
  scene('GT Page gets no name of its own', async (person) => {
    person.answer(AT.about, { status: 404 });
    person.answer(AT.register, refusal(403));
    await start(person);
    await person.capture();
  }),
  scene('the sign-in takes more than ten minutes', async (person) => {
    const { capture, pangram, sleep, wait } = person;
    await start(person);
    await sleep(601_000);
    await capture('too late');
    await pangram.allow();
    await wait(1000);
    await capture('finished in the browser anyway');
  }),
  scene('the page is loaded again meanwhile', async (person) => {
    const { capture, pangram, reload, wait } = person;
    await start(person);
    await reload();
    await capture('loaded');
    await pangram.allow();
    await wait(1000);
    await capture('finished in the browser anyway');
  }),
  scene('the keychain is locked', async (person) => {
    const { capture, host, pangram, wait } = person;
    host.isLocked = true;
    await start(person);
    await capture('in the browser');
    await pangram.allow();
    await wait(1000);
    await capture('locked');
  }),
  scene(
    'there is no browser',
    async (person) => {
      await start(person);
      await person.capture();
    },
    { app: { hasBrowser: false } }
  ),
  scene(
    'another program has the port',
    async (person) => {
      await start(person);
      await person.capture();
    },
    { app: { hasPort: false } }
  ),
  scene(
    'signing in to ChatGPT at the same time',
    async (person) => {
      const { capture, chatgpt, click, host, pangram, wait } = person;
      await start(person);
      const back = pangram.back();
      await click('button', 'Connect ChatGPT');
      await capture('two in the browser');
      await chatgpt.allow();
      await host.browse(back);
      await wait(1000);
      await capture('the first offer');
      await click('button', 'Done');
      await capture('the second offer');
      await click('button', 'Done');
      await capture('ready');
    },
    { chatgpt: {} }
  ),
  scene('the page in the browser', async (person) => {
    const { capture, pangram, visit } = person;
    await start(person);
    await visit(pangram.back());
    await capture('back in the app');
  }),
  scene('the page in the browser after declining', async (person) => {
    const { capture, pangram, visit } = person;
    await start(person);
    await visit(pangram.back({ error: 'access_denied' }));
    await capture('back in the app');
  }),
  ...[
    ['in the dark', { theme: 'dark' }],
    ['with forced colors', { media: { forcedColors: 'active' } }],
  ].map(([name, more]) =>
    scene(
      name,
      async (person) => {
        const { capture, pangram, wait } = person;
        await start(person);
        await capture('in the browser');
        await pangram.allow();
        await wait(1000);
        await capture('the offer');
      },
      more
    )
  ),
];
