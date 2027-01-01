// Signing in to ChatGPT in the app: through the browser and back, the window that offers the fixes, and what can go
// wrong on the way.
import { few } from '../documents.mjs';
import { AT, json, refusal } from '../app/openai.mjs';

export const covers = [
  'library/chatgpt.ts',
  'library/connectionPage.server.ts',
  'remix/chatgpt-auth.server.ts',
  'workspace/ChatGPTConnection.tsx',
  'workspace/ConnectionActions.tsx',
  'workspace/ConnectionButton.tsx',
  'workspace/ConnectionSetup.tsx',
  'workspace/connectionPage.ts',
  'workspace/useChatGPT.ts',
  'workspace/useConnectionSetup.ts',
  'apps/desktop/src/chatgpt.ts',
  'apps/desktop/src/loopback.ts',
];

const scene = (name, play, { app = {}, chatgpt = {}, ...more } = {}) => ({
  name,
  app,
  chatgpt,
  stored: { documents: few() },
  play,
  ...more,
});

const start = ({ click }) => click('button', 'Connect ChatGPT');
/** For scenes in which somebody does something in that page, which no native window shows. */
const inBrowser = { native: { needs: 'the page in the browser' } };
/** Goes through the sign-in up to the window that offers the fixes. */
async function signIn(person, how) {
  await start(person);
  await person.chatgpt.allow(how);
  await person.wait(1000);
}

/** What OpenAI may answer when GT Page asks for its token. */
const NO_TOKEN = {
  'OpenAI doesn’t know the code': refusal(400, 'invalid_grant'),
  'OpenAI is out of order': refusal(503),
  'OpenAI can’t be reached': { down: true },
  'the token makes no sense': json({ access_token: 'two words' }),
  'the token isn’t JSON': 'nothing of use',
};
/** What else the browser may bring back. */
const NO_SIGN_IN = {
  'the sign-in fails in the browser': { code: '', error: 'server_error' },
  'there is no code': { code: '' },
  'another server answers': { iss: 'https://elsewhere.example' },
  'GT Page gets no name of its own': { client_id: 'nothing' },
};

export const scenes = [
  scene('signing in', async (person) => {
    const { capture, chatgpt, click, wait } = person;
    await start(person);
    await capture('in the browser');
    await wait(3000);
    await chatgpt.allow();
    await wait(1000);
    await capture('the offer');
    await click('button', 'Done');
    await capture('ready');
  }),
  scene('signing in with the keyboard', async (person) => {
    const { capture, chatgpt, find, press, wait } = person;
    await find('button', 'Connect ChatGPT').focus();
    await press('Enter');
    await capture('in the browser');
    await chatgpt.allow();
    await wait(1000);
    await capture('the offer');
    await press('Tab');
    await capture('one further');
    await press('Tab', { times: 2 });
    await capture('three further');
    await press('Escape');
    await capture('ready');
  }),
  scene('signing in without the fixes', async (person) => {
    const { capture, click } = person;
    await signIn(person);
    await click('switch', 'Suggest fixes automatically');
    await capture('switched off');
    await click('button', 'Done');
    await capture('ready');
  }),
  scene('switching the fixes off and on again', async (person) => {
    const { capture, press } = person;
    await signIn(person);
    await person.find('switch', 'Suggest fixes automatically').focus();
    await press('Space', { times: 2 });
    await capture('on again');
    await press('Enter');
    await capture('after the Enter key');
  }),
  scene('a click beside the offer', async (person) => {
    await signIn(person);
    await person.clickAt(300, 600);
    await person.capture();
  }),
  scene('disconnecting in the offer', async (person) => {
    await signIn(person);
    await person.click('button', 'Disconnect ChatGPT');
    await person.capture();
  }),
  scene('the fixes can’t be switched on', async (person) => {
    const { capture, click, host } = person;
    await signIn(person);
    host.isLocked = true;
    await click('button', 'Done');
    await capture();
  }),
  scene('giving up', async (person) => {
    const { capture, chatgpt, click, wait } = person;
    await start(person);
    await click('button', 'Cancel ChatGPT sign-in');
    await capture('given up');
    await chatgpt.allow();
    await wait(2000);
    await capture('finished in the browser anyway');
  }),
  scene('giving up with the keyboard', async (person) => {
    const { capture, find, press } = person;
    await find('button', 'Connect ChatGPT').focus();
    await press('Enter');
    await press('Escape');
    await capture('after the Escape key');
    await press('Tab');
    await capture('at the cross');
    await press('Enter');
    await capture('given up');
  }),
  scene('declining', async (person) => {
    const { capture, chatgpt, click, wait } = person;
    await start(person);
    await chatgpt.deny();
    await wait(1000);
    await capture('declined');
    await click('button', 'Connect ChatGPT');
    await capture('once more');
  }),
  ...Object.entries(NO_SIGN_IN).map(([name, result]) =>
    scene(name, async (person) => {
      await signIn(person, { result });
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
  scene('OpenAI takes its time', async (person) => {
    const { capture, chatgpt, hold, release, wait } = person;
    await hold(AT.token);
    await start(person);
    const allowed = chatgpt.allow();
    await wait(1000);
    await capture('waiting for the token');
    await release(AT.token);
    await allowed;
    await wait(1000);
    await capture('the offer');
  }),
  scene('OpenAI takes too long', async (person) => {
    const { capture, chatgpt, hold, wait } = person;
    await hold(AT.token);
    await start(person);
    const allowed = chatgpt.allow();
    await wait(17_000);
    await allowed;
    await capture();
  }),
  scene('the signature is wrong', async (person) => {
    person.answer(AT.keys, json({ keys: [] }));
    await signIn(person);
    await person.capture();
  }),
  scene('the plan isn’t allowed', async (person) => {
    const { capture, chatgpt, wait } = person;
    await signIn(person, { hasPlan: false });
    await capture('refused');
    await start(person);
    await capture('asking again');
    await chatgpt.allow();
    await wait(1000);
    await capture('the offer');
  }),
  scene('the answer belongs to another sign-in', async (person) => {
    const { capture, chatgpt, wait } = person;
    await signIn(person, { result: { state: 'another' } });
    await capture('still waiting');
    await chatgpt.allow();
    await wait(1000);
    await capture('the right answer');
  }),
  scene('the sign-in takes more than ten minutes', async (person) => {
    const { capture, chatgpt, sleep, wait } = person;
    await start(person);
    await sleep(601_000);
    await capture('too late');
    await chatgpt.allow();
    await wait(1000);
    await capture('finished in the browser anyway');
  }),
  scene('the page is loaded again meanwhile', async (person) => {
    const { capture, chatgpt, reload, wait } = person;
    await start(person);
    await reload();
    await capture('loaded');
    await chatgpt.allow();
    await wait(1000);
    await capture('finished in the browser anyway');
  }),
  scene('the library is closed meanwhile', async (person) => {
    const { capture, chatgpt, click, wait } = person;
    await start(person);
    await click('button', 'Toggle library');
    await chatgpt.allow();
    await wait(1000);
    await capture('the offer');
    await click('button', 'Done');
    await capture('ready');
  }),
  scene('another window is open meanwhile', async (person) => {
    const { capture, chatgpt, click, press, wait } = person;
    await start(person);
    await click('button', 'Settings');
    await chatgpt.allow();
    await wait(1000);
    await capture('the offer');
    await press('Escape');
    await capture('after the Escape key');
  }),
  scene('writing meanwhile', async (person) => {
    const { capture, chatgpt, clickText, press, type, wait } = person;
    await start(person);
    await clickText('The river was high', { within: '.ProseMirror' });
    await type('So ');
    await chatgpt.allow();
    await wait(1000);
    await capture('the offer');
    await press('Escape');
    await capture('ready');
  }),
  scene('the keychain is locked', async (person) => {
    const { capture, host } = person;
    host.isLocked = true;
    await start(person);
    await capture('locked');
    host.isLocked = false;
    await start(person);
    await capture('unlocked');
  }),
  scene('the keychain is locked before the sign-in ends', async (person) => {
    const { capture, chatgpt, host, wait } = person;
    await start(person);
    host.isLocked = true;
    await chatgpt.allow();
    await wait(1000);
    await capture();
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
    'signing in again',
    async (person) => {
      const { capture, chatgpt, hover, wait } = person;
      await capture('the earlier account');
      await hover('button', 'Connect ChatGPT');
      await start(person);
      await capture('in the browser');
      await chatgpt.allow();
      await wait(1000);
      await capture('the offer');
    },
    { chatgpt: { kept: { signedOut: true } } }
  ),
  scene(
    'signing in as somebody else by mistake',
    async (person) => {
      await start(person);
      await person.chatgpt.allow({
        as: { email: 'eve@example.com', subject: 'person-eve' },
      });
      await person.wait(1000);
      await person.capture();
    },
    { chatgpt: { kept: { signedOut: true } } }
  ),
  scene(
    'signing in with another account',
    async (person) => {
      const { capture, chatgpt, click, wait } = person;
      await start(person);
      await click('button', 'Cancel ChatGPT sign-in');
      await click('button', 'Use another account');
      await capture('in the browser');
      await chatgpt.allow({
        as: { email: 'eve@example.com', subject: 'person-eve' },
      });
      await wait(1000);
      await capture('the offer');
      await click('button', 'Done');
      await capture('ready');
    },
    { chatgpt: { kept: { signedOut: true } } }
  ),
  scene(
    'the page in the browser',
    async (person) => {
      await start(person);
      await person.visit(
        person.chatgpt.back(),
        async ({ capture, click, press }) => {
          await capture('connected');
          await press('Tab', { times: 2 });
          await press('Enter');
          await capture('about the picture');
          await press('Escape');
          await click('button', 'Return to GT Page');
          await capture('after returning');
        }
      );
      await person.capture('back in the app');
    },
    inBrowser
  ),
  scene(
    'the page in the browser in the dark',
    async (person) => {
      await start(person);
      await person.visit(person.chatgpt.back());
    },
    { media: { colorScheme: 'dark' } }
  ),
  scene('the page in the browser after declining', async (person) => {
    await start(person);
    await person.visit(person.chatgpt.back({ error: 'access_denied' }));
    await person.capture('back in the app');
  }),
  scene(
    'the page in the browser in a small window',
    async (person) => {
      await start(person);
      await person.visit(person.chatgpt.back(), async ({ capture, resize }) => {
        await resize(420, 640);
        await capture();
      });
    },
    inBrowser
  ),
  ...[
    ['in the dark', { theme: 'dark' }],
    ['with forced colors', { media: { forcedColors: 'active' } }],
  ].map(([name, more]) =>
    scene(
      name,
      async (person) => {
        const { capture, chatgpt, wait } = person;
        await start(person);
        await capture('in the browser');
        await chatgpt.allow();
        await wait(1000);
        await capture('the offer');
      },
      more
    )
  ),
  scene('in a small window', async (person) => {
    const { capture, chatgpt, resize, wait } = person;
    await start(person);
    await resize(420, 360);
    await chatgpt.allow();
    await wait(1000);
    await capture();
  }),
];
