// The steps of a sign-in, compared with the original's for whatever its servers say: the same requests, names, pages
// and tokens.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PangramRefreshError,
  begin,
  exchange,
  metadataUri,
  refresh,
  register,
  validCredentials,
} from '../../../apps/desktop/src/pangramAuth.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { Shared, call, ourNet, theirNet } from './servers.mjs';
import { signinReply } from './signins.mjs';
import { USES, maybe, mood, odd, pick, seed } from './texts.mjs';

const { fast, folder } = await build(
  `
pub fn perform(move job: pangram.Job) -> pangram.Msg
    needs { host.Net, host.Secrets, host.Settings, host.Browser, host.Visits, pangram.Memory, std.sys.Clock, std.sys.Random, std.tasks.Tasks } {
    pangram.perform(move job) { _ => host.Page.guarded(200, "text/html", "") }
}`,
  USES,
  { onlyFast: true }
);

const shared = new Shared(signinReply);
const NOW = Date.UTC(2027, 0, 1) + 123;
const clock = {
  now: () => 5e9,
  wall: () => ({ ns: BigInt(NOW) * 1_000_000n }),
  sleep() {},
};
const SAVED = {
  clientId: 'client_saved',
  accessToken: 'access',
  refreshToken: 'refresh',
  expires: NOW + 3_600_000,
};

/** Ours with what it keeps on the computer. */
async function computer(settings = {}, account) {
  const kept = new Map(Object.entries(settings));
  const secrets = new Map(
    account ? [['pangram', JSON.stringify(account)]] : []
  );
  const opened = [];
  const { asked, net } = await ourNet(folder, shared.answer);
  const services = {
    net,
    clock,
    random: shared,
    settings: {
      get: (name) => kept.get(name),
      set: (name, text) => void kept.set(name, text),
      remove: (name) => void kept.delete(name),
    },
    secrets: {
      get: (name) => secrets.get(name),
      getQuietly: (name) => secrets.get(name),
      set: (name, text) => void secrets.set(name, text),
      remove: (name) => void secrets.delete(name),
    },
    browser: { open: (url) => void opened.push(url) },
    visits: { listen() {} },
    memory: { takeAccount: () => true, leaveAccount() {} },
  };
  const perform = async (job) => (await call(fast.perform, [job], services))._0;
  const saved = () =>
    secrets.has('pangram') ? JSON.parse(secrets.get('pangram')) : undefined;
  return { perform, asked, opened, kept, saved };
}
/** Without what is missing. */
const plain = (value) =>
  JSON.parse(JSON.stringify(value, (_, v) => v ?? undefined));

/** Goes through many rounds, and says what the servers answered in one that fails. */
async function rounds(t, count, one) {
  const requests = theirNet(t, shared.answer);
  shared.mockChance(t);
  t.mock.method(Date, 'now', () => NOW);
  const seen = {};
  for (let round = 0; round < count; round += 1) {
    mood.calm = pick([1, 5, 30]);
    shared.newStep();
    requests.length = 0;
    try {
      const kind = await one(requests);
      seen[kind] = (seen[kind] ?? 0) + 1;
    } catch (error) {
      console.log(`seed ${seed}, round ${round}:\n${shared.show()}`);
      throw error;
    }
  }
  t.diagnostic(JSON.stringify(seen));
  return seen;
}

test('the same name for GT Page, and the same page to sign in on', async (t) => {
  const seen = await rounds(t, 2500, async (requests) => {
    const last = pick([
      undefined,
      'client_last',
      `client_${'x'.repeat(128)}`,
      'client_',
      'client_ü',
      'client_a\n',
      `client_${'x'.repeat(129)}`,
      metadataUri,
      'x',
      '',
    ]);
    let wanted = {};
    try {
      const name = await register(undefined, last);
      wanted = { name, page: begin(name).url };
    } catch {
      wanted = { trouble: 'Login' };
    }
    shared.turn();
    const ours = await computer(
      last === undefined ? {} : { 'pangram-client': last }
    );
    const { $: kind, _0: begun } = await ours.perform('Begin');
    assert.equal(kind, 'Begun');
    assert.deepEqual(
      begun.$ === 'Ok'
        ? { name: begun.value.client, page: ours.opened[0] }
        : { trouble: begun.error },
      wanted
    );
    assert.deepEqual(ours.asked, requests);
    const { name = metadataUri } = wanted;
    assert.equal(
      ours.kept.get('pangram-client'),
      name === metadataUri ? last : name
    );
    return (
      wanted.trouble ??
      (name === metadataUri ? 'described' : name === last ? 'kept' : 'new')
    );
  });
  for (const kind of ['Login', 'described', 'kept', 'new'])
    assert.ok(seen[kind] > 50, `seed ${seed}: ${JSON.stringify(seen)}`);
});

test('the same tokens for a code', async (t) => {
  const seen = await rounds(t, 2500, async (requests) => {
    const client = pick([metadataUri, 'client_a']);
    const { state, verifier } = begin(client);
    const code = pick(['abc', 'a/b+c=&', 'x'.repeat(16384)]);
    shared.turn();
    const wanted = await exchange(client, verifier, code).catch(
      () => undefined
    );
    shared.turn();
    const ours = await computer();
    const granted = await ours.perform({
      $: 'Exchange',
      visit: 3,
      attempt: { client, state, verifier },
      code,
    });
    assert.equal(granted.$ + granted.visit, 'Granted3');
    const { account } = granted;
    if (wanted) assert.deepEqual(plain(account.value), plain(wanted));
    else assert.deepEqual(account, { $: 'Err', error: 'Login' });
    assert.deepEqual(ours.asked, requests);
    return wanted ? 'in' : 'out';
  });
  assert.ok(
    seen.in > 500 && seen.out > 200,
    `seed ${seed}: ${JSON.stringify(seen)}`
  );
});

test('the same new tokens for a check, when the last ones are about to end', async (t) => {
  const seen = await rounds(t, 2500, async (requests) => {
    const left = pick([-5, 0, 59_999, 60_000, 60_001, 3_600_000]);
    const saved = { ...SAVED, expires: NOW + left, automatic: 'this build' };
    if (maybe(20)) delete saved.refreshToken;
    let trouble;
    // This is what the original's main process makes of it.
    let account = saved;
    if (left <= 60_000)
      try {
        account = { ...(await refresh(saved)), automatic: saved.automatic };
      } catch (error) {
        trouble = error instanceof PangramRefreshError ? 'Expired' : 'Failed';
        if (trouble === 'Expired') account = undefined;
      }
    shared.turn();
    const ours = await computer(
      { 'pangram-account': 'yes', 'pangram-automatic': 'this build' },
      saved
    );
    const { $: kind, pass } = await ours.perform({
      $: 'Unlock',
      run: 1,
      build: 'this build',
    });
    assert.equal(kind, 'Unlocked');
    assert.deepEqual(
      pass,
      trouble
        ? { $: 'Err', error: trouble }
        : { $: 'Ok', value: { token: account.accessToken } }
    );
    assert.deepEqual(ours.saved(), account && plain(account));
    assert.deepEqual(
      [...ours.kept.keys()],
      account ? ['pangram-account', 'pangram-automatic'] : []
    );
    assert.deepEqual(ours.asked, requests);
    return trouble ?? (account === saved ? 'same' : 'new');
  });
  for (const kind of ['Expired', 'Failed', 'same', 'new'])
    assert.ok(seen[kind] > 30, `seed ${seed}: ${JSON.stringify(seen)}`);
});

test('the same saved tokens are what they should be', async (t) => {
  const TOKENS = [
    '',
    'a b',
    'ü',
    'a\n',
    '~!',
    'x'.repeat(16384),
    'x'.repeat(16385),
    5,
    true,
    {},
    [],
  ];
  const seen = await rounds(t, 2000, async () => {
    const saved = {
      ...SAVED,
      clientId: odd(4, SAVED.clientId, [
        metadataUri,
        `${metadataUri}?`,
        'client_',
        'client_ü',
        'x',
        5,
        undefined,
      ]),
      accessToken: odd(4, SAVED.accessToken, [...TOKENS, undefined]),
      refreshToken: odd(4, SAVED.refreshToken, [...TOKENS, undefined]),
      expires: odd(4, SAVED.expires, [
        0,
        -1,
        1.5,
        2 ** 53,
        2 ** 53 - 1,
        String(SAVED.expires),
        undefined,
        true,
      ]),
    };
    const isSound = validCredentials(saved);
    const ours = await computer({}, { ...saved, automatic: 'this build' });
    const { pass } = await ours.perform({
      $: 'Unlock',
      run: 1,
      build: 'another one',
    });
    assert.deepEqual(
      pass,
      { $: 'Err', error: isSound ? 'Access' : 'Storage' },
      JSON.stringify(saved)
    );
    return isSound ? 'sound' : 'not sound';
  });
  assert.ok(
    seen.sound > 200 && seen['not sound'] > 200,
    `seed ${seed}: ${JSON.stringify(seen)}`
  );
});
