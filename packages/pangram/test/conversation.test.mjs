// The conversation with Pangram's server, compared with the original's: the same requests and pauses, and the same
// passages or trouble in the end, whatever the server says.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPangram } from '../../../apps/desktop/src/pangramMcp.ts';
import { PangramError } from '../../../apps/page/src/library/pangramProtocol.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { conversation } from './pangram.mjs';
import { call, ourNet, reply, skipPauses, theirNet } from './servers.mjs';
import { USES, below, mood, pick, prose, seed } from './texts.mjs';

const { fast, folder } = await build(
  `
pub fn perform(move job: pangram.Job) -> pangram.Msg
    needs {
        host.Net, host.Secrets, host.Settings, host.Accounts, host.Browser, host.Visits, pangram.Memory, std.sys.Clock, std.sys.Random, std.tasks.Tasks
    } {
    pangram.perform(move job) { _ => host.Page.guarded(200, "text/html", "") }
}`,
  USES,
  { onlyFast: true }
);

/** What the original makes of it, as ours says it. */
async function theirs(token, text) {
  try {
    const ranges = await checkPangram(
      token,
      text,
      new AbortController().signal
    );
    return { ranges };
  } catch (error) {
    return { trouble: error instanceof PangramError ? error.code : 'failed' };
  }
}
async function ours(token, text, net) {
  const job = { $: 'Check', run: 7, pass: { token }, text, waitMs: 90_000 };
  const { _0: done } = await call(fast.perform, [job], { net });
  assert.equal(done.$ + done.run, 'Checked7');
  if (done.found.$ === 'Err')
    return { trouble: done.found.error.toLowerCase() };
  const sure = (confidence) => confidence?._0 ?? confidence;
  return {
    ranges: done.found.value.map((p) => ({
      start: p.from,
      end: p.to,
      confidence: sure(p.confidence),
    })),
  };
}

test('the same server gets the same questions, and its answers mean the same', async (t) => {
  let replies;
  let next;
  // Nobody is there when all has been said.
  const answer = () => replies[next++];
  const asked = theirNet(t, answer);
  const { pauses, limits } = skipPauses(t, 750);
  const seen = {};
  for (let round = 0; round < 5000; round += 1) {
    mood.calm = pick([1, 4, 30]);
    const text = prose(1 + below(25));
    const token = pick(['token', '~!x']);
    replies = conversation(text);
    asked.length = pauses.length = limits.length = next = 0;
    const wanted = await theirs(token, text);
    const theirPauses = pauses.splice(0);
    next = 0;
    const mine = await ourNet(folder, answer);
    const got = await ours(token, text, mine.net);
    const note = `seed ${seed}, round ${round}: ${JSON.stringify(text)} ${JSON.stringify(replies.map((r) => r && { ...r, body: String(r.body), pieces: r.pieces?.length }))}`;
    assert.deepEqual(
      JSON.parse(JSON.stringify(got)),
      JSON.parse(JSON.stringify(wanted)),
      note
    );
    // The limit is for the whole check, and the original sets it with its first question.
    assert.equal(asked[0].wait, 120_000);
    asked[0].wait = undefined;
    assert.deepEqual(mine.asked, asked, note);
    assert.deepEqual(pauses, theirPauses, note);
    assert.deepEqual(limits, [90_000], note);
    const kind = wanted.trouble ?? (pauses.length ? 'found later' : 'found');
    seen[kind] = (seen[kind] ?? 0) + 1;
  }
  t.diagnostic(JSON.stringify(seen));
  // All that can happen has to happen. The rarest of these usually comes up some 20 times.
  for (const kind of [
    'found',
    'found later',
    'expired',
    'credits',
    'access',
    'limit',
    'invalid',
    'unverified',
    'failed',
  ])
    assert.ok(seen[kind] >= 5, `seed ${seed}: ${kind} in ${seen[kind]} rounds`);
});

/** What both make of the same replies. */
async function bothOf(t, replies) {
  let next = 0;
  const answer = () => replies[next++];
  theirNet(t, answer);
  const wanted = await theirs('token', 'Hello there.');
  next = 0;
  const got = await ours(
    'token',
    'Hello there.',
    (await ourNet(folder, answer)).net
  );
  return { wanted, got };
}

test('an answer may have four megabytes', async (t) => {
  const hello = Buffer.from(
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      result: { protocolVersion: '2025-11-25' },
    })
  );
  for (const [size, trouble] of [
    [4194304, 'expired'],
    [4194305, 'unverified'],
  ]) {
    const long = Buffer.concat([hello, Buffer.alloc(size - hello.length, ' ')]);
    const { wanted, got } = await bothOf(t, [reply(200, long), reply(401)]);
    assert.deepEqual([wanted, got], [{ trouble }, { trouble }]);
  }
});

test('only the start of a refusal counts', async (t) => {
  const seen = { limit: 0, failed: 0 };
  for (const [unit, sizes] of [
    ['x', 2010],
    ['é', 2010],
    ['🦊', 1000],
    ['"', 1000],
    ['\n', 1000],
    ['\u0001', 330],
  ])
    for (let size = sizes; size < sizes + 40; size += 1) {
      const error = { message: `${unit.repeat(size)} rate limit` };
      const { wanted, got } = await bothOf(t, [
        reply(200, { jsonrpc: '2.0', id: 1, error }),
      ]);
      assert.deepEqual(got, wanted, `${JSON.stringify(unit)} ${size} times`);
      seen[wanted.trouble] += 1;
    }
  assert.ok(seen.limit > 60 && seen.failed > 60, JSON.stringify(seen));
});
