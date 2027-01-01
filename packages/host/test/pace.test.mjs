// The pace of requests, compared with the original's for the same requests at the same times.
import assert from 'node:assert/strict';
import timers from 'node:timers/promises';
import { test } from 'node:test';
import { createRequestLimit } from '../../../apps/desktop/src/requestLimit.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

const { checked, fast } = await build(
  `
priv layer At(ms: u64): std.sys.Clock {
    fn now() -> u64 { ms * 1000000 }
    fn wall() -> std.time.Timestamp { std.time.Timestamp { ns: 0 } }
    fn zone_offset(_t: std.time.Timestamp) -> i64 fails { std.sys.IoError } { 0 }
    fn sleep(_d: std.time.Duration) {}
}
/// How long each request waits, when one is asked for this many milliseconds after the last was sent.
pub fn waits(per_minute: u32, gaps: Vec<u32>) -> Vec<u32> {
    let pace = host.Pace.new(per_minute)
    let out: Vec<u32> = []
    let now: u64 = 0
    for gap in gaps {
        now = now + gap.to_u64()
        let ms = provide { At(now) } { pace.wait() }
        now = now + ms.to_u64()
        out.push(ms)
        provide { At(now) } { pace.record() }
    }
    out
}`,
  ['host']
);

test('requests wait as long as in the original', async (t) => {
  let now = 0;
  let waited = 0;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(timers, 'setTimeout', async (ms) => {
    now += ms;
    waited += ms;
  });
  const seed = seedOr(1);
  let state = seed;
  const below = (n) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
  for (let round = 0; round < 50; round += 1) {
    const perMinute = 1 + below(30);
    const gaps = Array.from({ length: 200 }, () => below(6000));
    const limit = createRequestLimit(perMinute);
    const expected = [];
    for (const gap of gaps) {
      now += gap;
      waited = 0;
      await limit.wait(new AbortController().signal);
      expected.push(waited);
      limit.record();
    }
    assert.deepEqual(fast.waits(perMinute, gaps), expected, `seed ${seed}`);
    assert.deepEqual(checked.waits(perMinute, gaps), expected, `seed ${seed}`);
  }
});
