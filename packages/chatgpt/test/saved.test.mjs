// The names of saved fixes and how long they stay, compared with the original's.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createFixCache } from '../../../apps/desktop/src/fixCache.ts';
import { builtInChecks } from '../../../apps/page/src/editor/checks.ts';
import { chatGPTDefaults } from '../../../apps/page/src/library/chatgptDefaults.ts';
import * as prompts from '../../../apps/page/src/remix/prompts.server.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { below, pick, seed } from './random.mjs';

const { checked, fast } = await build(
  `
pub fn scope(profile: str) -> str fails { chatgpt.Trouble } {
    let p = chatgpt.Profile.read(profile)?
    if p.active is .Some(c) { chatgpt.scope_of(p, c) } else { "nobody" }
}
pub fn rewrite(profile: str) -> str fails { chatgpt.Trouble } { chatgpt.Profile.read(profile)?.write() }
pub fn key(p: chatgpt.Passage, config: str) -> str { chatgpt.key_of(p, config) }

pub fn empty() -> chatgpt.Cache { chatgpt.Cache {} }
pub fn put(mut c: chatgpt.Cache, key: str, fix: Option<chatgpt.Draft>) needs { std.sys.Clock } { c.put(key, fix.clone()) }
pub fn get(mut c: chatgpt.Cache, key: str) -> Option<chatgpt.Reply> needs { std.sys.Clock } { c.get(key) }
pub fn write(c: chatgpt.Cache) -> str { c.write() }
pub fn read(text: str) -> chatgpt.Cache needs { std.sys.Clock } { chatgpt.Cache.read(text) }`,
  ['chatgpt']
);

/** How the original makes its names. */
const digest = (parts) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');

test('fixes get the same names, which depend on the same things', () => {
  const version = digest([
    1,
    prompts.fixes,
    prompts.review,
    builtInChecks.map(({ id, description }) => [id, description]),
  ]);
  const active = {
    clientId: 'oaiapp_1',
    subject: 'abc',
    idToken: 'a',
    accessToken: 'b',
    expiresAt: 5,
    scopes: ['resource.invoke', 'chatgpt.tokens.use.direct'],
  };
  for (const model of ['', 'gpt-6-sol']) {
    // What the original has saved, which ours can read.
    const profile = {
      hostId: 'urn:uuid:' + randomUUID(),
      account: { clientId: 'oaiapp_1', subject: 'abc' },
      active,
      model,
      enabled: true,
    };
    const wanted = digest([
      version,
      profile.hostId,
      active.clientId,
      active.subject,
      model || ['automatic', chatGPTDefaults.suggestedFixes],
    ]);
    for (const { scope, rewrite } of [fast, checked]) {
      assert.equal(scope(JSON.stringify(profile)), wanted);
      assert.deepEqual(JSON.parse(rewrite(JSON.stringify(profile))), {
        ...profile,
        reconsent: false,
        cacheKey: '',
        build: '',
      });
    }
  }
  for (let round = 0; round < 500; round += 1) {
    const some = () =>
      pick(['', 'a', '"é\\', '😀 b', 'c\u2028']).repeat(below(4));
    const passage = { before: some(), text: some(), after: some() };
    const check = pick(builtInChecks).id;
    const sentence = pick([undefined, 0, -5, 123456789]);
    const config = some();
    const { text, before, after } = passage;
    const wanted = digest([config, check, text, before, after, sentence]);
    for (const { key } of [fast, checked])
      assert.equal(key({ ...passage, check, sentence }, config), wanted);
  }
});

const day = 24 * 60 * 60 * 1000;

test('the same fixes stay', async (t) => {
  let now = Date.UTC(2026, 0, 1);
  t.mock.timers.enable({ apis: ['Date'], now });
  const clock = { now: () => 0, wall: () => ({ ns: now * 1e6 }), sleep() {} };
  const directory = mkdtempSync(join(tmpdir(), 'gt-fixes-'));
  t.after(() => rmSync(directory, { recursive: true }));
  const safeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (text) => Buffer.from(text),
    decryptStringAsync: async (data) => ({ result: data.toString() }),
  };
  const scope = 'a'.repeat(64);
  const restart = () => createFixCache({ directory, safeStorage });
  let theirs = restart();
  let ours = [fast, checked].map((version) => version.empty());
  let files = ours.map(() => '[]');
  const both = (work) => [fast, checked].map((version, i) => work(version, i));
  const name = () =>
    pick([below(40), below(2100)])
      .toString(16)
      .padStart(64, '0');
  const fix = () =>
    pick([
      { replacement: null },
      { replacement: '' },
      { replacement: `b${below(9)}` },
      { replacement: 'é', original: 'a é' },
    ]);
  let [found, missing] = [0, 0];
  for (let round = 0; round < 800; round += 1) {
    const kind = below(20);
    const note = `seed ${seed}, round ${round}`;
    if (kind < 8) {
      const entries = Array.from({ length: pick([1, 3, 8]) }, () => ({
        key: name(),
        fix: fix(),
      }));
      if (!below(150))
        for (let n = 0; n < 2100; n += 1)
          entries.push({ key: n.toString(16).padStart(64, '0'), fix: fix() });
      await theirs.put(scope, entries);
      both(({ put, write }, i) => {
        for (const { key, fix } of entries)
          put(ours[i], key, fix.replacement === null ? undefined : fix, clock);
        files[i] = write(ours[i]);
      });
    } else if (kind < 17) {
      const keys = Array.from({ length: 1 + below(32) }, name);
      const wanted = (await theirs.get(scope, keys)).map((fix) => {
        if (!fix) return undefined;
        if (fix.replacement === null) return { $: 'Nothing', isDecided: true };
        return { $: 'Approved', draft: fix };
      });
      const count = wanted.filter(Boolean).length;
      found += count;
      missing += wanted.length - count;
      both(({ get }, i) => {
        const got = keys.map((key) => get(ours[i], key, clock));
        assert.deepEqual(
          JSON.parse(JSON.stringify(got)),
          JSON.parse(JSON.stringify(wanted)),
          note
        );
      });
    } else if (kind === 17) {
      t.mock.timers.setTime((now += pick([1000, day, 9 * day, 29 * day])));
    } else if (kind === 18) {
      theirs = restart();
      ours = both(({ read }, i) => read(files[i], clock));
    } else if (!below(10)) {
      await theirs.clear();
      ours = both(({ empty }) => empty());
      files = files.map(() => '[]');
    }
  }
  assert.ok(found > 200 && missing > 200, `seed ${seed}: ${found} ${missing}`);
});
