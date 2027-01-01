// The settings of Pangram in the app: the switch for the checks, stopping one, and the way out, also when Pangram or the
// keychain fails.
import { few } from '../documents.mjs';
import { json, refusal } from '../app/openai.mjs';
import { AT } from '../app/pangram.mjs';

export const covers = [
  'library/pangram.ts',
  'library/pangramProtocol.ts',
  'workspace/PangramConnection.tsx',
  'workspace/ConnectionActions.tsx',
  'workspace/usePangram.ts',
  'editor/Surfaces.tsx',
  'apps/desktop/src/pangram.ts',
  'apps/desktop/src/pangramAuth.ts',
];

/** What Pangram finds in the letter that is open. */
const RIVER = { 'The river was high this morning': 0.9569 };
/** Somebody who has signed in earlier, unless `kept` says otherwise. */
const scene = (name, play, { kept, app = {}, ...more } = {}) => ({
  name,
  app,
  pangram: { finds: RIVER, kept: { ...kept } },
  stored: { documents: few() },
  play,
  ...more,
});
const isOff = { kept: { enabled: false } };

const open = ({ click }) => click('button', 'Pangram Settings');
const opened = async (person) => {
  await open(person);
  await person.capture();
};
const CHECKS = ['switch', 'Check documents automatically'];
const save = ({ click }) => click('button', 'Save changes');

/** What Pangram may answer instead of confirming the end. */
const NO_END = {
  'Pangram doesn’t confirm the end': refusal(503),
  'Pangram refuses the end': json({ error: 'invalid_request' }, 400),
  'Pangram can’t be reached at the end': { down: true },
};

export const scenes = [
  scene('opening the settings', async (person) => {
    const { capture, hover, press } = person;
    await capture('before');
    await hover('button', 'Pangram Settings');
    await open(person);
    await capture('open');
    await press('Escape');
    await capture('closed');
  }),
  scene('with the keyboard', async (person) => {
    const { capture, find, press, walk } = person;
    await find('button', 'Pangram Settings').focus();
    await press('Enter');
    await capture('open');
    await walk(5);
    await capture('around the window');
    await find(...CHECKS).focus();
    await press('Space');
    await capture('switched off');
    await walk(3);
    await capture('around it once more');
    await find(...CHECKS).focus();
    await press('Enter');
    await capture('after Enter');
  }),
  scene('switching the checks off', async (person) => {
    const { capture, click } = person;
    await open(person);
    await click(...CHECKS);
    await capture('switched off');
    await save(person);
    await capture('saved');
    await open(person);
    await capture('opened again');
  }),
  scene(
    'switching the checks on',
    async (person) => {
      const { capture, click } = person;
      await capture('before');
      await open(person);
      await click(...CHECKS);
      await capture('switched on');
      await save(person);
      await capture('saved');
    },
    isOff
  ),
  scene('off and on again', async (person) => {
    const { capture, click } = person;
    await open(person);
    await click(...CHECKS);
    await save(person);
    await open(person);
    await click(...CHECKS);
    await save(person);
    await capture('nothing is asked again');
  }),
  scene('changing nothing in the end', async (person) => {
    const { capture, click } = person;
    await open(person);
    await click(...CHECKS);
    await click(...CHECKS);
    await capture();
  }),
  scene('cancelling', async (person) => {
    const { capture, click } = person;
    await open(person);
    await click(...CHECKS);
    await click('button', 'Cancel');
    await capture('closed');
    await open(person);
    await capture('opened again');
  }),
  scene('saving fails', async (person) => {
    const { capture, click, host } = person;
    await open(person);
    await click(...CHECKS);
    host.isLocked = true;
    await save(person);
    await capture('the keychain is locked');
    await click(...CHECKS);
    await capture('changed back');
    await click(...CHECKS);
    host.isLocked = false;
    await save(person);
    await capture('unlocked');
  }),
  scene(
    'stopping a check',
    async (person) => {
      const { capture, click, release } = person;
      await open(person);
      await capture('it checks');
      await click('button', 'Cancel check');
      await capture('stopped');
      await release(AT.check);
      await person.press('Escape');
      await capture('an answer comes anyway');
    },
    { holds: [AT.check] }
  ),
  scene(
    'a check ends while the settings are open',
    async (person) => {
      const { capture, find, release } = person;
      await open(person);
      await find('button', 'Cancel check').focus();
      await capture('it checks');
      await release(AT.check);
      await capture('done');
    },
    { holds: [AT.check] }
  ),
  scene(
    'switching off during a check',
    async (person) => {
      const { capture, click, release } = person;
      await open(person);
      await click(...CHECKS);
      await save(person);
      await capture('saved');
      await release(AT.check);
      await capture('an answer comes anyway');
    },
    { holds: [AT.check] }
  ),
  scene('disconnecting', async (person) => {
    const { capture, click, hold, release } = person;
    await hold(AT.revoke);
    await open(person);
    await click('button', 'Disconnect Pangram');
    await capture('disconnecting');
    await release(AT.revoke);
    await capture('disconnected');
  }),
  scene(
    'disconnecting during a check',
    async (person) => {
      const { capture, click, release } = person;
      await open(person);
      await click('button', 'Disconnect Pangram');
      await capture('disconnected');
      await release(AT.check);
      await capture('an answer comes anyway');
    },
    { holds: [AT.check] }
  ),
  ...Object.entries(NO_END).map(([name, answer]) =>
    scene(name, async (person) => {
      const { capture, click } = person;
      person.answer(AT.revoke, answer);
      await open(person);
      await click('button', 'Disconnect Pangram');
      await capture('no confirmation');
      await click('button', 'Connect Pangram');
      await capture('signing in again');
    })
  ),
  scene('the end takes too long', async (person) => {
    const { capture, click, hold, wait } = person;
    await hold(AT.revoke);
    await open(person);
    await click('button', 'Disconnect Pangram');
    await wait(3000);
    await capture('still disconnecting');
    await wait(1000);
    await capture('too late');
  }),
  scene('opening the app again', async (person) => {
    const { capture, restart } = person;
    await restart();
    await capture('everything is checked again');
  }),
  scene('loading the page again', async (person) => {
    const { capture, reload } = person;
    await reload();
    await capture('nothing is asked again');
  }),
  scene(
    'opening the app again without the checks',
    async (person) => {
      const { capture, restart } = person;
      await restart();
      await capture('open again');
      await open(person);
      await capture('the settings');
    },
    isOff
  ),
  scene(
    'opening the app with a locked keychain',
    async (person) => {
      const { capture, click, host } = person;
      await capture('open');
      await open(person);
      await capture('the settings');
      host.isLocked = false;
      await click(...CHECKS);
      await save(person);
      await capture('unlocked');
    },
    { app: { isLocked: true } }
  ),
  scene(
    'opening the app with a locked keychain and without the checks',
    opened,
    { app: { isLocked: true }, ...isOff }
  ),
  scene(
    'what was saved can’t be read',
    async (person) => {
      const { capture, click } = person;
      await open(person);
      await capture('the settings');
      await click('button', 'Disconnect Pangram');
      await capture('disconnected');
    },
    { app: { files: { '/pangram.enc': 'nothing of use' } } }
  ),
  scene(
    'the switch was set with another keychain',
    async (person) => {
      const { capture } = person;
      await capture('open');
      await open(person);
      await capture('the settings');
    },
    { app: { files: { '/pangram.startup': 'active:another' } } }
  ),
  scene(
    'the file of the switch says more than the account',
    async (person) => {
      const { capture } = person;
      await capture('open');
      await open(person);
      await capture('the settings');
    },
    { ...isOff, app: { files: { '/pangram.startup': 'active:test' } } }
  ),
  scene('in safe mode', undefined, { address: '/?safe=1' }),
  scene('in the dark', opened, { theme: 'dark' }),
  scene('with forced colors', opened, { media: { forcedColors: 'active' } }),
  scene('in a small window', async (person) => {
    const { capture, resize, scroll } = person;
    await open(person);
    await resize(420, 360);
    await capture('the top');
    await scroll(['dialog', 'Pangram Settings'], 400);
    await capture('the end');
  }),
];
