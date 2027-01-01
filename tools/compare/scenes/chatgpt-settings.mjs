// The settings of ChatGPT in the app: its models, the switch for the fixes and the way out, also when OpenAI fails.
import { few } from '../documents.mjs';
import { AT, json, refusal } from '../app/openai.mjs';

export const covers = [
  'library/chatgpt.ts',
  'library/chatgptDefaults.ts',
  'library/chatgptModels.ts',
  'remix/chatgpt-auth.server.ts',
  'remix/chatgpt-edit.server.ts',
  'workspace/ChatGPTConnection.tsx',
  'workspace/ConnectionActions.tsx',
  'workspace/useChatGPT.ts',
  'editor/Surfaces.tsx',
  'apps/desktop/src/chatgpt.ts',
];

/** Somebody who has signed in earlier, unless `kept` says otherwise. */
const scene = (name, play, { kept, chatgpt, app = {}, ...more } = {}) => ({
  name,
  app,
  chatgpt: { kept: { ...kept }, ...chatgpt },
  stored: { documents: few() },
  play,
  ...more,
});

const open = ({ click }) => click('button', 'ChatGPT Settings');
const opened = async (person) => {
  await open(person);
  await person.capture();
};
const FIXES = ['switch', 'Suggest fixes automatically'];

/** What OpenAI may answer instead of its models. */
const NO_MODELS = {
  'the plan is used up': refusal(429),
  'OpenAI is busy': refusal(503),
  'the account isn’t allowed to': refusal(403),
  'OpenAI doesn’t understand': refusal(400),
  'OpenAI is out of order': refusal(500),
  'OpenAI can’t be reached': { down: true },
  'the list makes no sense': json({ models: 'none' }),
  'the list isn’t JSON': 'nothing of use',
};
/** Lists of models, with the account's own choice. */
const LISTS = {
  'models of other names': {
    models: ['Ada 1', 'Ada 2', 'Babbage', 'Curie', 'Da Vinci'],
    main: 'curie',
  },
  'no model of the medium cost': {
    models: ['GPT-6.3-Astra', 'GPT-6.1-Terra', 'GPT-6-Luna'],
    main: 'gpt-6.1-terra',
  },
  'the account prefers an expensive model': { main: 'gpt-6.3-astra' },
  'older releases and special ones': {
    models: [
      'GPT-5.9-Sol',
      'GPT-6-Sol',
      'GPT-6-Sol-Mini',
      'GPT-6.10-Sol',
      'GPT-6.2-Sol',
      { slug: 'gpt-7-sol', display_name: 'GPT-7-Sol', visibility: 'hide' },
    ],
  },
  'a single model': { models: ['GPT-6-Luna'] },
  'no model at all': { models: [] },
  'a model with a very long name': {
    models: [
      {
        slug: 'ada',
        display_name: `Ada ${'with an extraordinarily long name '.repeat(4)}`,
        visibility: 'list',
      },
      'Babbage',
    ],
  },
};

export const scenes = [
  scene('opening the settings', async (person) => {
    const { capture, hold, hover, press, release } = person;
    await hover('button', 'ChatGPT Settings');
    await hold(AT.models);
    await open(person);
    await capture('loading');
    await release(AT.models);
    await capture('loaded');
    await press('Escape');
    await capture('closed');
  }),
  scene('giving up while the models load', async (person) => {
    const { capture, hold, press, release } = person;
    await hold(AT.models);
    await open(person);
    await press('Escape');
    await capture('given up');
    await release(AT.models);
    await capture('the models come anyway');
  }),
  scene('a second click while the models load', async (person) => {
    const { capture, hold, release } = person;
    await hold(AT.models);
    await open(person);
    await person.clickText('ChatGPT Settings');
    await release(AT.models);
    await capture();
  }),
  scene('choosing a model', async (person) => {
    const { capture, click } = person;
    await open(person);
    await click('radio', /^GPT-6.3-Astra/);
    await capture('chosen');
    await click('button', 'Save changes');
    await capture('saved');
    await open(person);
    await capture('opened again');
    await click('radio', /^Automatic/);
    await click('button', 'Save changes');
    await open(person);
    await capture('automatic again');
  }),
  scene('choosing a model with the keyboard', async (person) => {
    const { capture, find, press } = person;
    await find('button', 'ChatGPT Settings').focus();
    await press('Enter');
    await capture('opened');
    await press('Tab');
    await capture('at the usage');
    await press('Tab');
    await capture('at the models');
    await press('ArrowDown', { times: 2 });
    await capture('further down');
    await press('ArrowUp', { times: 3 });
    await capture('around the top');
    await press('Enter');
    await capture('saved');
  }),
  scene('changing nothing in the end', async (person) => {
    const { capture, click } = person;
    await open(person);
    await click('radio', /^GPT-6.3-Astra/);
    await click(...FIXES);
    await capture('changed');
    await click('radio', /^Automatic/);
    await click(...FIXES);
    await capture('back');
  }),
  scene('cancelling', async (person) => {
    const { capture, click } = person;
    await open(person);
    await click(...FIXES);
    await click('button', 'Cancel');
    await capture('closed');
    await open(person);
    await capture('opened again');
  }),
  scene('switching the fixes off', async (person) => {
    const { capture, click } = person;
    await open(person);
    await click(...FIXES);
    await capture('switched off');
    await click('button', 'Save changes');
    await open(person);
    await capture('opened again');
  }),
  scene(
    'switching the fixes on',
    async (person) => {
      const { capture, click } = person;
      await open(person);
      await click(...FIXES);
      await click('button', 'Save changes');
      await capture();
    },
    { kept: { enabled: false } }
  ),
  scene('saving fails', async (person) => {
    const { capture, click, host } = person;
    await open(person);
    await click(...FIXES);
    host.isLocked = true;
    await click('button', 'Save changes');
    await capture('the keychain is locked');
    host.isLocked = false;
    await click('button', 'Save changes');
    await capture('unlocked');
  }),
  scene('looking at the usage', async (person) => {
    await open(person);
    await person.click('link', /^Manage usage/);
    await person.capture();
  }),
  scene('disconnecting', async (person) => {
    const { capture, click, hold, release } = person;
    await hold(AT.revoke);
    await open(person);
    await click('button', 'Disconnect ChatGPT');
    await capture('disconnecting');
    await release(AT.revoke);
    await capture('disconnected');
  }),
  scene(
    'OpenAI doesn’t confirm the end',
    async (person) => {
      const { answer, capture, click, wait } = person;
      answer(AT.revoke, refusal(503));
      await open(person);
      await click('button', 'Disconnect ChatGPT', { time: 100 });
      await capture('the first try');
      await wait(3000);
      await capture('no confirmation');
      await click('button', 'Connect ChatGPT');
      await capture('signing in again');
    },
    // Between the three tries.
    { native: { needs: 'a pause of its tasks, which takes real time' } }
  ),
  scene('OpenAI refuses the end', async (person) => {
    person.answer(AT.revoke, refusal(400));
    await open(person);
    await person.click('button', 'Disconnect ChatGPT');
    await person.capture();
  }),
  ...Object.entries(NO_MODELS).map(([name, answer]) =>
    scene(name, async (person) => {
      const { capture, click } = person;
      person.answer(AT.models, answer);
      await open(person);
      await capture('no models');
      person.answer(AT.models);
      await click('button', 'Reload models');
      await capture('loaded again');
    })
  ),
  scene('the models take too long', async (person) => {
    const { capture, hold, wait } = person;
    await hold(AT.models);
    await open(person);
    await wait(6000);
    await capture('still loading');
    await wait(2000);
    await capture('too late');
  }),
  scene('changing the switch without models', async (person) => {
    const { answer, capture, click } = person;
    answer(AT.models, refusal(503));
    await open(person);
    await click(...FIXES);
    await click('button', 'Save changes');
    await capture();
  }),
  scene('the session has ended', async (person) => {
    const { capture, chatgpt, click } = person;
    chatgpt.end();
    await open(person);
    await capture('signed out');
    await click('button', 'Connect ChatGPT');
    await capture('signing in again');
  }),
  ...Object.entries(LISTS).map(([name, chatgpt]) =>
    scene(name, opened, { chatgpt })
  ),
  scene('a model of an older release is saved', opened, {
    kept: { model: 'gpt-6-sol' },
  }),
  scene('the model that is automatic is saved', opened, {
    kept: { model: 'gpt-6.2-sol' },
  }),
  scene('the saved model is gone', opened, { kept: { model: 'gpt-4-gone' } }),
  scene(
    'keeping a model that is gone',
    async (person) => {
      const { capture, click } = person;
      await open(person);
      await click(...FIXES);
      await click('button', 'Save changes');
      await open(person);
      await capture();
    },
    { kept: { model: 'gpt-4-gone' } }
  ),
  scene('the token is about to expire', opened, { kept: { expires: 30_000 } }),
  scene(
    'the token can’t be renewed',
    async (person) => {
      person.chatgpt.end();
      await opened(person);
    },
    { kept: { expires: -1000 } }
  ),
  scene(
    'OpenAI is busy when the token expires',
    async (person) => {
      const { answer, capture, click } = person;
      answer(AT.token, refusal(503));
      await open(person);
      await capture('not renewed');
      answer(AT.token);
      await click('button', 'Reload models');
      await capture('renewed');
    },
    { kept: { expires: -1000 } }
  ),
  scene(
    'the plan doesn’t allow it any longer',
    async (person) => {
      person.chatgpt.scope = 'openid profile';
      await opened(person);
    },
    { kept: { expires: -1000 } }
  ),
  scene('opening the app again', async (person) => {
    const { capture, restart } = person;
    await capture('open');
    await restart();
    await capture('open again');
  }),
  scene(
    'opening the app again without the fixes',
    async (person) => {
      const { capture, press, restart } = person;
      await capture('open');
      await open(person);
      await capture('the settings');
      await press('Escape');
      await restart();
      await capture('open again');
    },
    { kept: { enabled: false } }
  ),
  scene(
    'opening the app with a locked keychain',
    async (person) => {
      const { capture, click, host } = person;
      await capture('open');
      await click('button', 'Connect ChatGPT');
      await capture('locked');
      host.isLocked = false;
      await click('button', 'Connect ChatGPT');
      await capture('unlocked');
    },
    { app: { isLocked: true } }
  ),
  scene(
    'opening the app with a locked keychain and without the fixes',
    async (person) => {
      const { capture, host } = person;
      await capture('open');
      await open(person);
      await capture('locked');
      host.isLocked = false;
      await open(person);
      await capture('unlocked');
    },
    { app: { isLocked: true }, kept: { enabled: false } }
  ),
  scene(
    'what was saved can’t be read',
    async (person) => {
      const { capture, click } = person;
      await capture('open');
      await click('button', 'ChatGPT Settings');
      await capture('unreadable');
    },
    {
      app: {
        files: {
          '/chatgpt.enc': 'nothing of use',
          '/chatgpt.startup': 'paused',
        },
      },
    }
  ),
  scene(
    'signed in before the plan could be used',
    async (person) => {
      const { capture, click } = person;
      await capture('open');
      await click('button', 'Connect ChatGPT');
      await capture('signing in again');
    },
    { kept: { scopes: 'openid profile' } }
  ),
  scene('in safe mode', undefined, { address: '/?safe=1' }),
  scene('in the dark', opened, { theme: 'dark' }),
  scene('with forced colors', opened, { media: { forcedColors: 'active' } }),
  scene('in a small window', async (person) => {
    const { capture, press, resize, scroll } = person;
    await open(person);
    await press('Escape');
    await open(person);
    await resize(420, 360);
    await capture('the top');
    await scroll(['dialog', 'ChatGPT Settings'], 400);
    await capture('the end');
  }),
];
